import type { VideoAPI, VideoPlayOptions } from './card-sdk';
import type { UnpackedCard } from './vnes-loader';


export interface VideoController extends VideoAPI {
  dispose(): void;
}


export function createVideoController(
  canvas: HTMLCanvasElement,
  fsProvider: UnpackedCard['fs']
): VideoController {
  let activeVideo: HTMLVideoElement | null = null;
  let activeOverlay: HTMLElement | null = null;
  let activeCleanup: (() => void) | null = null;
  let activeResolve: ((reason: 'ended' | 'skipped') => void) | null = null;


  const stopInternal = (reason: 'ended' | 'skipped' = 'skipped') => {
    activeCleanup?.();
    activeCleanup = null;


    if (activeVideo) {
      activeVideo.pause();
      activeVideo.src = '';
      activeVideo.remove();
      activeVideo = null;
    }
    if (activeOverlay) {
      activeOverlay.remove();
      activeOverlay = null;
    }


    const res = activeResolve;
    activeResolve = null;
    res?.(reason);
  };


  return {
    play(assetPath: string, opts?: VideoPlayOptions): Promise<'ended' | 'skipped'> {
      stopInternal('skipped');


      return new Promise((resolve) => {
        activeResolve = resolve;
        const url = fsProvider.getBlobUrl(assetPath);


        const rect = canvas.getBoundingClientRect();
        const overlay = document.createElement('div');
        overlay.style.cssText = `
          position: fixed;
          left: ${rect.left}px;
          top: ${rect.top}px;
          width: ${rect.width}px;
          height: ${rect.height}px;
          background: #000;
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 45;
        `;


        const video = document.createElement('video');
        video.src = url;
        video.loop = Boolean(opts?.loop);
        video.volume = Math.max(0, Math.min(1, opts?.volume ?? 1));
        video.playsInline = true;
        video.style.cssText = 'max-width: 100%; max-height: 100%; object-fit: contain;';


        overlay.appendChild(video);
        document.body.appendChild(overlay);
        activeOverlay = overlay;
        activeVideo = video;


        const skippable = opts?.skippable ?? true;
        const onSkipKey = (e: KeyboardEvent) => {
          if (skippable && ['Space', 'Enter', 'Escape', 'KeyZ', 'KeyX'].includes(e.code)) {
            e.preventDefault();
            stopInternal('skipped');
          }
        };
        const onSkipClick = () => {
          if (skippable) stopInternal('skipped');
        };
        const onEnded = () => stopInternal('ended');
        const onError = () => stopInternal('ended');


        window.addEventListener('keydown', onSkipKey);
        overlay.addEventListener('pointerdown', onSkipClick);
        video.addEventListener('ended', onEnded);
        video.addEventListener('error', onError);


        activeCleanup = () => {
          window.removeEventListener('keydown', onSkipKey);
          overlay.removeEventListener('pointerdown', onSkipClick);
          video.removeEventListener('ended', onEnded);
          video.removeEventListener('error', onError);
          // 播完立即释放大视频文件的 Blob 内存
          fsProvider.releaseBlobUrl(assetPath);
        };


        void video.play().catch(() => {
          stopInternal('ended');
        });
      });
    },


    stop(): void {
      stopInternal('skipped');
    },


    isPlaying(): boolean {
      return activeVideo !== null && !activeVideo.paused;
    },


    dispose(): void {
      stopInternal('skipped');
    },
  };
}