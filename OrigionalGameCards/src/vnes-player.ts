import type { CardEnvInfo, CardGameLifecycle, CardSDKInterface, ExtraCardManifest, NetAPI, VirtualButton } from './card-sdk';
import { createAudioController, type AudioController } from './vnes-audio';
import { createInputController, type InputController, type LocalCoopMode } from './vnes-input';
import { unpackCardFile, unpackCardFileAsync, type UnpackedCard } from './vnes-loader';
import { createWebGL2Renderer, type RendererController } from './vnes-renderer';
import { createVideoController, type VideoController } from './vnes-video';
import { createRngAPI } from './vnes-rng';
import { createStorageAPI, type NativeStorageBridge } from './vnes-storage';
import { createPhysicsController, type PhysicsController } from './vnes-physics';
import { createWorldController } from './vnes-hexgen';

/** 加载途中用户弹出或换了别的卡带时，还在进行的 mount() 以这个错误结束；调用方应当当作「已取消」而不是报错 */
export class MountCancelledError extends Error {
  constructor() {
    super('[VNES_CP] 卡带挂载已取消');
    this.name = 'MountCancelledError';
  }
}

export class VnesConsolePlayer {
  private card: UnpackedCard | null = null;
  private lifecycle: CardGameLifecycle | null = null;
  private renderer: RendererController | null = null;
  private audio: AudioController | null = null;
  private video: VideoController | null = null;
  private physics: PhysicsController | null = null;
  private input: InputController | null = null;
  private rafId: number | null = null;
  private isPaused = false;
  private lastTimeMs = 0;
  private elapsedSec = 0;
  private fps = 60;
  private fpsFrames = 0;
  private fpsTimerMs = 0;
  private cleanupEvents: (() => void) | null = null;
  private customKeyMaps: Record<number, Record<string, VirtualButton>> = {};
  private coopMode: LocalCoopMode = 'auto';
  private onError: ((err: unknown) => void) | null = null;
  /** 每次 eject() / mount() 自增；还在 await 的旧 mount() 发现它变了就放弃收尾 */
  private mountToken = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly nativeStorage?: NativeStorageBridge,
    private readonly net?: NetAPI
  ) {}

  /** 插入并运行 .card 卡带 */
  async mount(cardBuffer: ArrayBuffer | Uint8Array, extraBuffers: Array<ArrayBuffer | Uint8Array> = [], password?: string): Promise<CardEnvInfo['manifest']> {
    this.eject();
    const token = ++this.mountToken;

    const card = await unpackCardFileAsync(cardBuffer, extraBuffers, async () => password ?? window.prompt('该卡带已加密，请输入解锁密码：') ?? '');
    if (token !== this.mountToken) {
      card.fs.dispose();
      throw new MountCancelledError();
    }
    this.card = card;
    const { width, height } = card.manifest.resolution;

    let input: InputController | null = null;
    let renderer: RendererController | null = null;
    let audio: AudioController | null = null;
    let video: VideoController | null = null;
    let physics: PhysicsController | null = null;
    let assigned = false;

    const releaseLocals = () => {
      input?.dispose();
      renderer?.dispose();
      audio?.dispose();
      video?.dispose();
      physics?.dispose();
      card.fs.dispose();
    };

    try {
      input = createInputController(this.canvas, width, height);
      for (const [idxStr, map] of Object.entries(this.customKeyMaps)) {
        input.setKeyMap(map, Number(idxStr));
      }
      input.setCoopMode(this.coopMode);
      renderer = createWebGL2Renderer(this.canvas, card.fs, width, height);
      audio = createAudioController(card.fs);
      video = createVideoController(this.canvas, card.fs);
      const storage = createStorageAPI(card.manifest.id, this.nativeStorage);
      const rng = createRngAPI();
      physics = createPhysicsController();
      const world = createWorldController(card.fs, renderer.sprite, renderer.gfx3d);

      await physics.init();
      if (token !== this.mountToken) throw new MountCancelledError();

      this.input = input;
      this.renderer = renderer;
      this.audio = audio;
      this.video = video;
      this.physics = physics;
      assigned = true;

      const isTouchDevice = window.matchMedia('(pointer: coarse)').matches;
      if (isTouchDevice) {
        input.setVirtualPad(card.manifest.virtualPad);
      }

      const self = this;
      const env: CardEnvInfo = {
        sdkVersion: '1.0',
        isTouchDevice,
        get fps() {
          return self.fps;
        },
        get elapsedSec() {
          return self.elapsedSec;
        },
        manifest: Object.freeze({ ...card.manifest }),
        mountedExtras: Object.freeze([...card.mountedExtras]),
      };

      const reg: { lifecycle: CardGameLifecycle | null } = { lifecycle: null };
      const sdk: CardSDKInterface = {
        env,
        rng,
        gfx: renderer.gfx,
        gfx3d: renderer.gfx3d,
        sprite: renderer.sprite,
        shader: renderer.shader,
        audio,
        physics,
        world,
        video,
        input,
        fs: card.fs,
        storage,
        net: this.net,
        registerGame(lifecycle) {
          reg.lifecycle = lifecycle;
        },
      };

      const runEntry = new Function('CardSDK', `"use strict";\n${card.entryCode}`);
      runEntry(sdk);

      if (!reg.lifecycle) {
        throw new Error('[VNES_CP] 卡带未调用 CardSDK.registerGame()');
      }

      this.lifecycle = reg.lifecycle;
      this.elapsedSec = 0;
      this.fps = 60;
      this.fpsFrames = 0;
      this.fpsTimerMs = 0;
      this.isPaused = false;

      await this.lifecycle.onInit();
      if (token !== this.mountToken) {
        throw new MountCancelledError();
      }

      const onVis = () => {
        if (document.hidden) this.pause();
        else this.resume();
      };
      document.addEventListener('visibilitychange', onVis);
      this.cleanupEvents = () => document.removeEventListener('visibilitychange', onVis);

      this.startLoop();
      return card.manifest;
    } catch (err) {
      if (!assigned) {
        releaseLocals();
        if (this.card === card) this.card = null;
      }
      if (token === this.mountToken) this.eject();
      throw err;
    }
  }

  pause(): void {
    if (this.isPaused) return;
    this.isPaused = true;
    this.lifecycle?.onPause?.();
  }

  resume(): void {
    if (!this.isPaused) return;
    this.isPaused = false;
    this.lastTimeMs = performance.now();
    this.lifecycle?.onResume?.();
  }

  setKeyMap(map: Record<string, VirtualButton>, playerIndex = 0): void {
    this.customKeyMaps[playerIndex] = map;
    this.input?.setKeyMap(map, playerIndex);
  }

  resetKeyMap(playerIndex = 0): void {
    delete this.customKeyMaps[playerIndex];
    this.input?.resetKeyMap(playerIndex);
  }

  setCoopMode(mode: LocalCoopMode): void {
    this.coopMode = mode;
    this.input?.setCoopMode(mode);
  }

  getCoopMode(): LocalCoopMode {
    return this.coopMode;
  }

  /** 注册主循环异常回调（供工作台把卡带的运行时错误写入日志） */
  setErrorHandler(cb: (err: unknown) => void): void {
    this.onError = cb;
  }

  /** 当前已挂载的扩展包清单 */
  get mountedExtras(): readonly ExtraCardManifest[] {
    return this.card?.mountedExtras ?? [];
  }

  /** 弹出卡带并释放全部图形、音频、输入与 Blob 资源 */
  eject(): void {
    this.mountToken++; // 让还在 await 的 mount() 作废
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.cleanupEvents?.();
    this.cleanupEvents = null;

    this.input?.dispose();
    this.renderer?.dispose();
    this.audio?.dispose();
    this.video?.dispose();
    this.physics?.dispose();
    this.card?.fs.dispose();

    this.input = null;
    this.renderer = null;
    this.audio = null;
    this.video = null;
    this.physics = null;
    this.card = null;
    this.lifecycle = null;
  }

  private startLoop(): void {
    this.lastTimeMs = performance.now();
    const tick = (nowMs: number) => {
      this.rafId = requestAnimationFrame(tick);
      if (this.isPaused || !this.lifecycle || !this.renderer || !this.input) return;

      const rawDtMs = nowMs - this.lastTimeMs;
      this.lastTimeMs = nowMs;
      const dt = Math.min(Math.max(rawDtMs / 1000, 0), 0.05);
      this.elapsedSec += dt;

      this.fpsFrames++;
      this.fpsTimerMs += rawDtMs;
      if (this.fpsTimerMs >= 1000) {
        this.fps = Math.round((this.fpsFrames * 1000) / this.fpsTimerMs);
        this.fpsFrames = 0;
        this.fpsTimerMs = 0;
      }

      this.input.beginFrame();
      this.renderer.beginFrame(this.elapsedSec);
      try {
        this.lifecycle.onUpdate(dt);
        this.lifecycle.onRender();
      } catch (err) {
        this.onError?.(err);
      } finally {
        this.renderer.endFrame();
        this.input.endFrame();
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  async readMountedAssetText(assetPath: string): Promise<string | null> {
    if (!this.card || !this.card.fs.exists(assetPath)) return null;
    return this.card.fs.readText(assetPath);
  }
}
