import type { AudioAPI, ChipWave, SoundId, SynthOptions, ChipChannel, ChipNote, ChipTrackData, ChipTrackId } from './card-sdk';
import type { UnpackedCard } from './vnes-loader';

export interface AudioController extends AudioAPI {
  /** 卸载卡带时停止所有声音并清理监听 */
  dispose(): void;
}

/** 统一成契约格式之后的音轨：channels 一定是数组 */
type NormalizedChipTrack = ChipTrackData & { channels: ChipChannel[] };

/** 旧版音轨编辑器的紧凑格式（channels 是 { ch1: [...], ch2: [...] } }）里，各声道对应的波形 */
const LEGACY_CHANNEL_WAVES: Record<string, ChipWave> = {
  ch1: 'square',
  ch2: 'square',
  ch3: 'triangle',
  ch4: 'noise',
};

// 音名里的「-」只是音轨编辑器用的分隔符（C-4 就是中音 C，261.63 Hz），不是负号；真正的负八度写成 C--1
const NOTE_NAME_REGEX = /^([A-Ga-g])([#b]?)-?(-?\d)$/;
const NOTE_SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 把音符换成 MIDI 编号：数字原样返回；音名（如 "C-4"、"C#4"、"Bb3"）按 C-4 = 60 换算；无法识别时回退到 60 */
function noteToMidi(note: number | string): number {
  if (typeof note === 'number') return note;
  const m = NOTE_NAME_REGEX.exec(note.trim());
  if (!m) return 60;
  const base = NOTE_SEMITONE[m[1].toUpperCase()] ?? 0;
  const accidental = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  return 12 * (Number(m[3]) + 1) + base + accidental;
}

/**
 * 把音轨数据统一成 card-sdk.d.ts 里的 ChipTrackData（channels 为数组）。
 * 兼容旧版音轨编辑器写出的紧凑格式：channels 是 { ch1: ['C-4', '---', ...] }，数组下标就是步号，总步数写在 steps 里。
 */
export function normalizeChipTrack(raw: ChipTrackData): NormalizedChipTrack {
  const source = raw.channels as unknown;
  const channels: ChipChannel[] = [];
  let legacySteps = 0;
  if (Array.isArray(source)) {
    for (const ch of source) {
      if (ch && Array.isArray(ch.notes)) channels.push(ch);
    }
  } else if (source && typeof source === 'object') {
    legacySteps = Number((raw as unknown as Record<string, unknown>).steps) || 0;
    for (const [name, value] of Object.entries(source as Record<string, unknown>)) {
      if (!Array.isArray(value)) continue;
      const notes: ChipNote[] = [];
      value.forEach((item, step) => {
        if (typeof item === 'string') {
          if (item && item !== '---') notes.push({ step, dur: 1, note: item });
        } else if (item && typeof item === 'object' && typeof (item as ChipNote).step === 'number') {
          notes.push(item as ChipNote);
        }
      });
      channels.push({ name, wave: LEGACY_CHANNEL_WAVES[name] ?? 'square', notes });
    }
  }
  const totalSteps = Number(raw.totalSteps) || legacySteps || 64;
  return { ...raw, totalSteps, channels };
}

export function createAudioController(fsProvider: UnpackedCard['fs']): AudioController {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();

  const masterGain = ctx.createGain();
  masterGain.gain.value = 1;
  masterGain.connect(ctx.destination);

  const bgmGain = ctx.createGain();
  bgmGain.gain.value = 1;
  bgmGain.connect(masterGain);
  const chipBgmGain = ctx.createGain();
  chipBgmGain.gain.value = 1;
  chipBgmGain.connect(masterGain);

  let masterVolume = 1;
  let nextId = 1;

  interface SfxRecord {
    type: 'buffer';
    buffer: AudioBuffer;
  }
  interface StreamRecord {
    type: 'stream';
    url: string;
  }
  const sounds = new Map<SoundId, SfxRecord | StreamRecord>();
  const chipTracks = new Map<ChipTrackId, NormalizedChipTrack>();

  let activeBgmEl: HTMLAudioElement | null = null;
  let activeBgmSource: MediaElementAudioSourceNode | null = null;
  let bgmFadeTimer: number | null = null;
  let chipSeqTimer: number | null = null;
  let chipFadeTimer: number | null = null;

  // 预生成 1 秒白噪声缓冲，供 playSynth({ wave: 'noise' }) 复用
  const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const noiseData = noiseBuffer.getChannelData(0);
  for (let i = 0; i < noiseData.length; i++) {
    noiseData[i] = Math.random() * 2 - 1;
  }

  // 移动端（iOS Safari / Android WebView）首次交互自动解锁 AudioContext
  const unlockAudio = () => {
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    try {
      const silent = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // 忽略解锁阶段的偶发异常
    }
    if (ctx.state === 'running') {
      removeUnlockListeners();
    }
  };

  const removeUnlockListeners = () => {
    window.removeEventListener('pointerdown', unlockAudio, true);
    window.removeEventListener('touchstart', unlockAudio, true);
    window.removeEventListener('keydown', unlockAudio, true);
  };

  window.addEventListener('pointerdown', unlockAudio, { capture: true, passive: true });
  window.addEventListener('touchstart', unlockAudio, { capture: true, passive: true });
  window.addEventListener('keydown', unlockAudio, { capture: true, passive: true });

  const stopActiveBgmImmediate = () => {
    if (bgmFadeTimer !== null) {
      clearTimeout(bgmFadeTimer);
      bgmFadeTimer = null;
    }
    if (activeBgmEl) {
      activeBgmEl.pause();
      activeBgmEl.currentTime = 0;
      activeBgmEl = null;
    }
    if (activeBgmSource) {
      activeBgmSource.disconnect();
      activeBgmSource = null;
    }
  };

  const midiToFreq = (midi: number): number => {
    return 440 * Math.pow(2, (midi - 69) / 12);
  };

  const scheduleChipNote = (
    startTime: number,
    stepSec: number,
    ch: ChipChannel,
    n: ChipNote,
    targetGain: GainNode,
    trackVol = 1,
  ): void => {
    const noteTime = startTime + n.step * stepSec;
    const dur = Math.max(0.01, (n.dur ?? 1) * stepSec);
    const vol = Math.max(0.0001, Math.min(1, (n.vel ?? 1) * (ch.volume ?? 1) * trackVol * 0.25));
    const noteGain = ctx.createGain();
    const attack = Math.max(0, Math.min(ch.attackSec ?? 0, dur * 0.5));
    const release = Math.max(0, Math.min(ch.releaseSec ?? 0, dur * 0.5));
    if (attack > 0) {
      noteGain.gain.setValueAtTime(0.0001, noteTime);
      noteGain.gain.linearRampToValueAtTime(vol, noteTime + attack);
    } else {
      noteGain.gain.setValueAtTime(vol, noteTime);
    }
    if (release > 0) {
      noteGain.gain.setValueAtTime(vol, noteTime + dur - release);
      noteGain.gain.linearRampToValueAtTime(0.0001, noteTime + dur);
    } else {
      // 没写 releaseSec 时保持原来的听感：整个音长内指数衰减
      noteGain.gain.exponentialRampToValueAtTime(0.0001, noteTime + dur);
    }
    noteGain.connect(targetGain);
    if (ch.wave === 'noise') {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;
      src.connect(noteGain);
      src.start(noteTime);
      src.stop(noteTime + dur);
      return;
    }
    const osc = ctx.createOscillator();
    osc.type = ch.wave === 'triangle' || ch.wave === 'sawtooth' || ch.wave === 'sine' ? ch.wave : 'square';
    osc.frequency.setValueAtTime(midiToFreq(noteToMidi(n.note)), noteTime);
    if (n.slideTo !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(midiToFreq(noteToMidi(n.slideTo)), noteTime + dur);
    }
    osc.connect(noteGain);
    osc.start(noteTime);
    osc.stop(noteTime + dur);
  };

  const stopChipBgmImmediate = () => {
    if (chipFadeTimer !== null) {
      clearTimeout(chipFadeTimer);
      chipFadeTimer = null;
    }
    if (chipSeqTimer !== null) {
      clearInterval(chipSeqTimer);
      chipSeqTimer = null;
    }
    chipBgmGain.gain.cancelScheduledValues(ctx.currentTime);
    chipBgmGain.gain.setValueAtTime(0, ctx.currentTime);
  };

  return {
    async load(assetPath: string, stream = false): Promise<SoundId> {
      const id = nextId++;
      if (stream) {
        const url = fsProvider.getBlobUrl(assetPath);
        sounds.set(id, { type: 'stream', url });
        return id;
      }

      const rawBytes = fsProvider.getBytes(assetPath);
      const arrayBuf = rawBytes.slice().buffer;
      const buffer = await ctx.decodeAudioData(arrayBuf);
      sounds.set(id, { type: 'buffer', buffer });
      return id;
    },

    unload(sound: SoundId): void {
      sounds.delete(sound);
    },

    playSfx(sound: SoundId, opts): void {
      const rec = sounds.get(sound);
      if (!rec) return;

      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      if (rec.type === 'stream') {
        const el = new Audio(rec.url);
        el.volume = Math.max(0, Math.min(1, (opts?.volume ?? 1) * masterVolume));
        el.playbackRate = opts?.pitch ?? 1;
        void el.play();
        return;
      }

      const src = ctx.createBufferSource();
      src.buffer = rec.buffer;
      src.playbackRate.value = Math.max(0.25, Math.min(4, opts?.pitch ?? 1));

      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, opts?.volume ?? 1));

      if (typeof ctx.createStereoPanner === 'function' && opts?.pan !== undefined) {
        const panner = ctx.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, opts.pan));
        src.connect(gain);
        gain.connect(panner);
        panner.connect(masterGain);
      } else {
        src.connect(gain);
        gain.connect(masterGain);
      }

      src.start(0);
    },

    playBgm(sound: SoundId, opts): void {
      const rec = sounds.get(sound);
      if (!rec) return;

      stopActiveBgmImmediate();

      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const targetVol = Math.max(0, Math.min(1, opts?.volume ?? 0.8));
      const fadeIn = Math.max(0, opts?.fadeInSec ?? 0);
      const now = ctx.currentTime;

      bgmGain.gain.cancelScheduledValues(now);
      if (fadeIn > 0) {
        bgmGain.gain.setValueAtTime(0.0001, now);
        bgmGain.gain.linearRampToValueAtTime(targetVol, now + fadeIn);
      } else {
        bgmGain.gain.setValueAtTime(targetVol, now);
      }

      if (rec.type === 'stream') {
        const el = new Audio(rec.url);
        el.loop = opts?.loop ?? true;
        const mediaSrc = ctx.createMediaElementSource(el);
        mediaSrc.connect(bgmGain);
        activeBgmEl = el;
        activeBgmSource = mediaSrc;
        void el.play();
      } else {
        // 若用户未设 stream=true 直接拿短音频当 BGM，也做兼容支持
        const src = ctx.createBufferSource();
        src.buffer = rec.buffer;
        src.loop = opts?.loop ?? true;
        src.connect(bgmGain);
        src.start(0);
        activeBgmEl = {
          pause: () => {
            try { src.stop(); } catch { /* ignore */ }
            src.disconnect();
          },
          set currentTime(_v: number) {},
        } as unknown as HTMLAudioElement;
      }
    },

    stopBgm(fadeOutSec = 0): void {
      if (!activeBgmEl) return;
      if (fadeOutSec <= 0) {
        stopActiveBgmImmediate();
        return;
      }
      const now = ctx.currentTime;
      bgmGain.gain.cancelScheduledValues(now);
      bgmGain.gain.setValueAtTime(bgmGain.gain.value, now);
      bgmGain.gain.linearRampToValueAtTime(0.0001, now + fadeOutSec);

      bgmFadeTimer = window.setTimeout(() => {
        stopActiveBgmImmediate();
      }, fadeOutSec * 1000);
    },

    async loadChipTrack(pathOrData: string | ChipTrackData): Promise<ChipTrackId> {
      const id = nextId++;
      const data: ChipTrackData = typeof pathOrData === 'string' ? await fsProvider.readJson(pathOrData) : pathOrData;
      chipTracks.set(id, normalizeChipTrack(data));
      return id;
    },

    unloadChipTrack(track: ChipTrackId): void {
      chipTracks.delete(track);
    },

    playChipBgm(track: ChipTrackId, opts?: { volume?: number; loop?: boolean; fadeInSec?: number }): void {
      const data = chipTracks.get(track);
      if (!data) return;
      stopChipBgmImmediate();
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const targetVol = Math.max(0, Math.min(1, opts?.volume ?? 0.8));
      const fadeIn = Math.max(0, opts?.fadeInSec ?? 0);
      const now = ctx.currentTime;
      chipBgmGain.gain.cancelScheduledValues(now);
      if (fadeIn > 0) {
        chipBgmGain.gain.setValueAtTime(0.0001, now);
        chipBgmGain.gain.linearRampToValueAtTime(targetVol, now + fadeIn);
      } else {
        chipBgmGain.gain.setValueAtTime(targetVol, now);
      }
      const bpm = data.bpm || 120;
      const stepSec = 60 / bpm / (data.stepsPerBeat || 4);
      const totalSteps = data.totalSteps || 64;
      const loop = opts?.loop ?? true;
      // 播到 loopEndStep 就回到 loopStartStep；没写 loopEndStep 时以 totalSteps 为结尾
      const loopStart = Math.max(0, Math.min(totalSteps - 1, data.loopStartStep ?? 0));
      const loopEnd = Math.max(loopStart + 1, Math.min(totalSteps, data.loopEndStep ?? totalSteps));
      let currentStep = 0;
      let nextScheduleTime = ctx.currentTime + 0.05;
      const lookahead = 0.1;
      chipSeqTimer = window.setInterval(() => {
        while (nextScheduleTime < ctx.currentTime + lookahead) {
          for (const ch of data.channels) {
            for (const n of ch.notes) {
              if (n.step === currentStep) {
                scheduleChipNote(nextScheduleTime, stepSec, ch, { ...n, step: 0 }, chipBgmGain);
              }
            }
          }
          nextScheduleTime += stepSec;
          currentStep++;
          if (currentStep >= loopEnd) {
            if (loop) {
              currentStep = loopStart;
            } else {
              stopChipBgmImmediate();
              break;
            }
          }
        }
      }, 25);
    },

    stopChipBgm(fadeOutSec = 0): void {
      if (chipSeqTimer === null) return;
      if (fadeOutSec <= 0) {
        stopChipBgmImmediate();
        return;
      }
      const now = ctx.currentTime;
      chipBgmGain.gain.cancelScheduledValues(now);
      chipBgmGain.gain.setValueAtTime(chipBgmGain.gain.value, now);
      chipBgmGain.gain.linearRampToValueAtTime(0.0001, now + fadeOutSec);
      chipFadeTimer = window.setTimeout(() => {
        stopChipBgmImmediate();
      }, fadeOutSec * 1000);
    },

    playChipSfx(track: ChipTrackId, opts?: { volume?: number }): void {
      const data = chipTracks.get(track);
      if (!data) return;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const bpm = data.bpm || 120;
      const stepSec = 60 / bpm / (data.stepsPerBeat || 4);
      const now = ctx.currentTime;
      const vol = Math.max(0, Math.min(1, opts?.volume ?? 1));
      for (const ch of data.channels) {
        for (const n of ch.notes) {
          scheduleChipNote(now, stepSec, ch, n, masterGain, vol);
        }
      }
    },

    playSynth(opts: SynthOptions): void {
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const now = ctx.currentTime;
      const dur = Math.max(0.02, Math.min(3, opts.durationSec));
      const vol = Math.max(0.001, Math.min(1, opts.volume ?? 0.5));

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      gain.connect(masterGain);

      if (opts.wave === 'noise') {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuffer;
        src.loop = true;
        src.connect(gain);
        src.start(now);
        src.stop(now + dur);
        return;
      }

      const osc = ctx.createOscillator();
      osc.type = opts.wave;
      const startFreq = Math.max(20, opts.freqStart);
      osc.frequency.setValueAtTime(startFreq, now);
      if (opts.freqEnd !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), now + dur);
      }
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + dur);
    },

    setMasterVolume(volume: number): void {
      masterVolume = Math.max(0, Math.min(1, volume));
      masterGain.gain.setValueAtTime(masterVolume, ctx.currentTime);
    },

    getMasterVolume(): number {
      return masterVolume;
    },

    dispose(): void {
      removeUnlockListeners();
      stopActiveBgmImmediate();
      stopChipBgmImmediate();
      sounds.clear();
      chipTracks.clear();
      void ctx.close();
    },
  };
}
