import type { GamepadBrand, GamepadInfo, InputAPI, PointerState, VirtualButton } from './card-sdk';

export type LocalCoopMode = 'auto' | 'p1_pad_p2_pad' | 'p1_key_p2_pad' | 'p1_pad_p2_key';

interface PadInfo {
  id: string;
  index: number;
  brand: GamepadBrand;
  connected: boolean;
}

export interface InputController extends InputAPI {
  /** 在每帧 onUpdate 之前调用：采集本帧边缘状态与手柄输入 */
  beginFrame(): void;
  /** 在每帧结束时调用：清空单帧触发标记 */
  endFrame(): void;
  /** 根据卡带 manifest.virtualPad 挂载或更新移动端虚拟手柄 */
  setVirtualPad(mode: 'none' | 'dpad' | 'dpad_ab' | 'full', container?: HTMLElement): void;
  /** 设置指定玩家的按键映射 */
  setKeyMap(map: Record<string, VirtualButton>, playerIndex?: number): void;
  /** 获取指定玩家当前的按键映射副本 */
  getKeyMap(playerIndex?: number): Record<string, VirtualButton>;
  /** 重置指定玩家的按键映射为默认设置 */
  resetKeyMap(playerIndex?: number): void;
  /** 设置双人合作/本地输入路由模式 */
  setCoopMode(mode: LocalCoopMode): void;
  /** 获取当前双人输入路由模式 */
  getCoopMode(): LocalCoopMode;
  /** 卸载事件监听与虚拟手柄 DOM */
  dispose(): void;
}

const DEFAULT_KEY_MAP: Record<string, VirtualButton> = {
  ArrowUp: 'UP',
  KeyW: 'UP',
  ArrowDown: 'DOWN',
  KeyS: 'DOWN',
  ArrowLeft: 'LEFT',
  KeyA: 'LEFT',
  ArrowRight: 'RIGHT',
  KeyD: 'RIGHT',
  KeyZ: 'A',
  KeyJ: 'A',
  Space: 'A',
  KeyX: 'B',
  KeyK: 'B',
  KeyC: 'X',
  KeyU: 'X',
  KeyV: 'Y',
  KeyI: 'Y',
  KeyQ: 'L1',
  KeyE: 'R1',
  Digit1: 'L2',
  Digit2: 'R2',
  KeyF: 'L3',
  KeyG: 'R3',
  Enter: 'START',
  ShiftLeft: 'SELECT',
  ShiftRight: 'SELECT',
};

const P2_KEY_MAP: Record<string, VirtualButton> = {
  Numpad8: 'UP',
  Numpad5: 'DOWN',
  Numpad4: 'LEFT',
  Numpad6: 'RIGHT',
  Numpad1: 'A',
  Numpad0: 'B',
};

export function createInputController(
  canvas: HTMLCanvasElement,
  logicalWidth = 640,
  logicalHeight = 360
): InputController {
  let coopMode: LocalCoopMode = 'auto';
  let p1KeyMap: Record<string, VirtualButton> = { ...DEFAULT_KEY_MAP };
  let p2KeyMap: Record<string, VirtualButton> = { ...P2_KEY_MAP };
  const keyState = new Set<VirtualButton>();
  const touchButtons = new Set<VirtualButton>();
  const gamepadButtons = new Set<VirtualButton>();

  let prevButtons = new Set<VirtualButton>();
  let currButtons = new Set<VirtualButton>();
  const p2KeyState = new Set<VirtualButton>();
  const p2GamepadButtons = new Set<VirtualButton>();
  let p2PrevButtons = new Set<VirtualButton>();
  let p2CurrButtons = new Set<VirtualButton>();
  let p2PadAxisX = 0;
  let p2PadAxisY = 0;
  let p2PadRightAxisX = 0;
  let p2PadRightAxisY = 0;
  let p2GamepadInfo: PadInfo | null = null;
  let p2GamepadRef: Gamepad | null = null;

  // 指针状态（已换算至 640x360 逻辑坐标）
  let ptrX = logicalWidth / 2;
  let ptrY = logicalHeight / 2;
  let ptrRawDown = false;
  let ptrCurrDown = false;
  let ptrPrevDown = false;
  let padRightAxisX = 0;
  let padRightAxisY = 0;
  let p1GamepadInfo: PadInfo | null = null;
  let p1GamepadRef: Gamepad | null = null;
  let padAxisX = 0;
  let padAxisY = 0;

  let virtualPadEl: HTMLElement | null = null;

  const updatePointerFromClient = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    ptrX = Math.max(0, Math.min(logicalWidth, nx * logicalWidth));
    ptrY = Math.max(0, Math.min(logicalHeight, ny * logicalHeight));
  };

  /** 焦点在文本输入控件里时（工作台的输入框、promptText 的命名框），按键是打给输入框的，不能当成游戏按键 */
  const isTypingTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof HTMLElement)) return false;
    if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true;
    if (target instanceof HTMLInputElement) {
      return !['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit'].includes(target.type);
    }
    return false;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;
    const btn = p1KeyMap[e.code];
    if (btn) {
      keyState.add(btn);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
    }
    const p2Btn = p2KeyMap[e.code];
    if (p2Btn) p2KeyState.add(p2Btn);
  };

  const onKeyUp = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;
    const btn = p1KeyMap[e.code];
    if (btn) keyState.delete(btn);
    const p2Btn = p2KeyMap[e.code];
    if (p2Btn) p2KeyState.delete(p2Btn);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    updatePointerFromClient(e.clientX, e.clientY);
    ptrRawDown = true;
  };

  const onPointerMove = (e: PointerEvent) => {
    updatePointerFromClient(e.clientX, e.clientY);
  };

  const onPointerUp = (e: PointerEvent) => {
    updatePointerFromClient(e.clientX, e.clientY);
    ptrRawDown = false;
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);

  // 窗口失焦时收不到 keyup，按住的键会一直卡住；失焦时直接清空按键状态
  const onBlur = () => {
    keyState.clear();
    p2KeyState.clear();
  };
  window.addEventListener('blur', onBlur);

  /** 轮询标准 Web Gamepad API */
  const pollGamepads = () => {
    const detectBrand = (id: string): GamepadBrand => {
      if (/sony|dualsense|dualshock|playstation|054c/i.test(id)) return 'playstation';
      if (/nintendo|switch|joy-con|pro controller|057e/i.test(id)) return 'nintendo';
      if (/xbox|microsoft|xinput|045e/i.test(id)) return 'xbox';
      return 'generic';
    };
    gamepadButtons.clear();
    padAxisX = 0;
    padAxisY = 0;
    padRightAxisX = 0;
    padRightAxisY = 0;
    p1GamepadInfo = null;
    p1GamepadRef = null;
    p2GamepadButtons.clear();
    p2PadAxisX = 0;
    p2PadAxisY = 0;
    p2PadRightAxisX = 0;
    p2PadRightAxisY = 0;
    p2GamepadInfo = null;
    p2GamepadRef = null;
    if (typeof navigator.getGamepads !== 'function') return;

    const connectedPads = Array.from(navigator.getGamepads() ?? []).filter(
      (p): p is Gamepad => Boolean(p && p.connected)
    );

    let p1Pad: Gamepad | null = null;
    let p2Pad: Gamepad | null = null;
    if (coopMode === 'auto' || coopMode === 'p1_pad_p2_pad') {
      p1Pad = connectedPads[0] ?? null;
      p2Pad = connectedPads[1] ?? null;
    } else if (coopMode === 'p1_key_p2_pad') {
      p1Pad = null;
      p2Pad = connectedPads[0] ?? null;
    } else if (coopMode === 'p1_pad_p2_key') {
      p1Pad = connectedPads[0] ?? null;
      p2Pad = null;
    }

    const processPad = (pad: Gamepad, isP2: boolean) => {
      const targetButtons = isP2 ? p2GamepadButtons : gamepadButtons;
      if (pad.buttons[12]?.pressed) targetButtons.add('UP');
      if (pad.buttons[13]?.pressed) targetButtons.add('DOWN');
      if (pad.buttons[14]?.pressed) targetButtons.add('LEFT');
      if (pad.buttons[15]?.pressed) targetButtons.add('RIGHT');
      if (pad.buttons[0]?.pressed) targetButtons.add('A');
      if (pad.buttons[1]?.pressed) targetButtons.add('B');
      if (pad.buttons[2]?.pressed) targetButtons.add('X');
      if (pad.buttons[3]?.pressed) targetButtons.add('Y');
      if (pad.buttons[4]?.pressed) targetButtons.add('L1');
      if (pad.buttons[5]?.pressed) targetButtons.add('R1');
      if (pad.buttons[6]?.pressed) targetButtons.add('L2');
      if (pad.buttons[7]?.pressed) targetButtons.add('R2');
      if (pad.buttons[9]?.pressed) targetButtons.add('START');
      if (pad.buttons[8]?.pressed) targetButtons.add('SELECT');
      if (pad.buttons[10]?.pressed) targetButtons.add('L3');
      if (pad.buttons[11]?.pressed) targetButtons.add('R3');

      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      const rx = pad.axes[2] ?? 0;
      const ry = pad.axes[3] ?? 0;

      const info: PadInfo = {
        id: pad.id,
        index: pad.index,
        brand: detectBrand(pad.id),
        connected: pad.connected,
      };

      if (isP2) {
        if (Math.abs(ax) > 0.25) p2PadAxisX = ax;
        if (Math.abs(ay) > 0.25) p2PadAxisY = ay;
        if (Math.abs(rx) > 0.25) p2PadRightAxisX = rx;
        if (Math.abs(ry) > 0.25) p2PadRightAxisY = ry;
        p2GamepadRef = pad;
        p2GamepadInfo = info;
      } else {
        if (Math.abs(ax) > 0.25) padAxisX = ax;
        if (Math.abs(ay) > 0.25) padAxisY = ay;
        if (Math.abs(rx) > 0.25) padRightAxisX = rx;
        if (Math.abs(ry) > 0.25) padRightAxisY = ry;
        p1GamepadRef = pad;
        p1GamepadInfo = info;
      }
    };

    if (p1Pad) processPad(p1Pad, false);
    if (p2Pad) processPad(p2Pad, true);
  };

  const removeVirtualPad = () => {
    virtualPadEl?.remove();
    virtualPadEl = null;
    touchButtons.clear();
  };

  const setVirtualPad = (
    mode: 'none' | 'dpad' | 'dpad_ab' | 'full',
    container: HTMLElement = document.body
  ) => {
    removeVirtualPad();
    if (mode === 'none') return;

    const root = document.createElement('div');
    root.style.cssText =
      'position:fixed;inset:0;pointer-events:none;z-index:50;user-select:none;-webkit-user-select:none;';

    const makeBtn = (label: string, btn: VirtualButton, style: string) => {
      const el = document.createElement('div');
      el.textContent = label;
      el.style.cssText = `position:fixed;display:flex;align-items:center;justify-content:center;
        border-radius:50%;background:rgba(255,255,255,0.18);border:1px solid rgba(255,255,255,0.35);
        color:#fff;font:bold 14px sans-serif;pointer-events:auto;touch-action:none;${style}`;
      const press = (e: PointerEvent) => {
        e.preventDefault();
        e.stopPropagation();
        el.setPointerCapture?.(e.pointerId);
        touchButtons.add(btn);
        el.style.background = 'rgba(255,255,255,0.4)';
      };
      const release = (e: PointerEvent) => {
        e.preventDefault();
        touchButtons.delete(btn);
        el.style.background = 'rgba(255,255,255,0.18)';
      };
      el.addEventListener('pointerdown', press);
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      root.appendChild(el);
    };

    // 左侧十字方向键
    makeBtn('▲', 'UP', 'left:66px;bottom:112px;width:48px;height:48px;');
    makeBtn('▼', 'DOWN', 'left:66px;bottom:20px;width:48px;height:48px;');
    makeBtn('◀', 'LEFT', 'left:20px;bottom:66px;width:48px;height:48px;');
    makeBtn('▶', 'RIGHT', 'left:112px;bottom:66px;width:48px;height:48px;');

    // 右侧动作键
    if (mode === 'dpad_ab' || mode === 'full') {
      makeBtn('A', 'A', 'right:24px;bottom:76px;width:54px;height:54px;');
      makeBtn('B', 'B', 'right:86px;bottom:34px;width:54px;height:54px;');
    }
    if (mode === 'full') {
      makeBtn('X', 'X', 'right:86px;bottom:118px;width:48px;height:48px;');
      makeBtn('Y', 'Y', 'right:142px;bottom:76px;width:48px;height:48px;');
      makeBtn('SEL', 'SELECT', 'left:50%;bottom:16px;transform:translateX(-64px);width:52px;height:26px;border-radius:13px;font-size:11px;');
      makeBtn('STA', 'START', 'left:50%;bottom:16px;transform:translateX(12px);width:52px;height:26px;border-radius:13px;font-size:11px;');
      makeBtn('L1', 'L1', 'left:20px;bottom:172px;width:50px;height:28px;border-radius:14px;font-size:12px;');
      makeBtn('L2', 'L2', 'left:80px;bottom:172px;width:50px;height:28px;border-radius:14px;font-size:12px;');
      makeBtn('R1', 'R1', 'right:20px;bottom:172px;width:50px;height:28px;border-radius:14px;font-size:12px;');
      makeBtn('R2', 'R2', 'right:80px;bottom:172px;width:50px;height:28px;border-radius:14px;font-size:12px;');
    }

    container.appendChild(root);
    virtualPadEl = root;
  };

  return {
    beginFrame() {
      pollGamepads();
      prevButtons = currButtons;
      const p1Keys = coopMode === 'p1_pad_p2_pad' ? [] : (coopMode === 'p1_pad_p2_key' ? [] : keyState);
      const p2Keys = coopMode === 'p1_pad_p2_key' ? keyState : p2KeyState;
      currButtons = new Set<VirtualButton>([
        ...p1Keys,
        ...touchButtons,
        ...gamepadButtons,
      ]);
      p2PrevButtons = p2CurrButtons;
      p2CurrButtons = new Set<VirtualButton>([
        ...p2Keys,
        ...p2GamepadButtons,
      ]);
      ptrPrevDown = ptrCurrDown;
      ptrCurrDown = ptrRawDown;
    },
    endFrame() {
      // 保留 currButtons 供下一帧比较，无需额外清空
    },
    isDown(btn: VirtualButton, playerIndex = 0): boolean {
      if (playerIndex === 1) return p2CurrButtons.has(btn);
      return currButtons.has(btn);
    },
    isJustPressed(btn: VirtualButton, playerIndex = 0): boolean {
      if (playerIndex === 1) return p2CurrButtons.has(btn) && !p2PrevButtons.has(btn);
      return currButtons.has(btn) && !prevButtons.has(btn);
    },
    isJustReleased(btn: VirtualButton, playerIndex = 0): boolean {
      if (playerIndex === 1) return !p2CurrButtons.has(btn) && p2PrevButtons.has(btn);
      return !currButtons.has(btn) && prevButtons.has(btn);
    },
    getAxis(playerIndex = 0): { x: number; y: number } {
      const buttons = playerIndex === 1 ? p2CurrButtons : currButtons;
      const axisX = playerIndex === 1 ? p2PadAxisX : padAxisX;
      const axisY = playerIndex === 1 ? p2PadAxisY : padAxisY;
      let x = (buttons.has('RIGHT') ? 1 : 0) - (buttons.has('LEFT') ? 1 : 0);
      let y = (buttons.has('DOWN') ? 1 : 0) - (buttons.has('UP') ? 1 : 0);
      if (x === 0 && y === 0) {
        x = axisX;
        y = axisY;
      } else if (x !== 0 && y !== 0) {
        const inv = 1 / Math.SQRT2;
        x *= inv;
        y *= inv;
      }
      return { x, y };
    },
    getRightAxis(playerIndex = 0): { x: number; y: number } {
      const x = playerIndex === 1 ? p2PadRightAxisX : padRightAxisX;
      const y = playerIndex === 1 ? p2PadRightAxisY : padRightAxisY;
      return { x, y };
    },
    getGamepadInfo(playerIndex = 0): GamepadInfo {
      const info = playerIndex === 1 ? p2GamepadInfo : p1GamepadInfo;
      if (info && info.connected) {
        return { connected: true, brand: info.brand, name: info.id };
      }
      return { connected: false, brand: 'none', name: '' };
    },
    rumble(intensity = 0.6, durationMs = 150, playerIndex = 0): void {
      const pad = playerIndex === 1 ? p2GamepadRef : p1GamepadRef;
      (pad as any)?.vibrationActuator?.playEffect?.('dual-rumble', {
        startDelay: 0,
        duration: durationMs,
        weakMagnitude: intensity,
        strongMagnitude: intensity,
      });
    },
    getPointer(): PointerState {
      return {
        x: ptrX,
        y: ptrY,
        isDown: ptrCurrDown,
        isJustPressed: ptrCurrDown && !ptrPrevDown,
        isJustReleased: !ptrCurrDown && ptrPrevDown,
      };
    },
    promptText(title: string, defaultValue = ''): Promise<string | null> {
      return new Promise((resolve) => {
        const overlay = document.createElement('div');
        overlay.style.cssText =
          'position:fixed;inset:0;background:rgba(0,0,0,0.65);display:flex;align-items:center;justify-content:center;z-index:9999;';
        overlay.innerHTML = `
          <div style="background:#1e1e24;color:#fff;padding:16px;border-radius:10px;width:min(320px,88vw);font-family:sans-serif;">
            <div data-role="title" style="font-size:14px;margin-bottom:10px;"></div>
            <input type="text" style="width:100%;box-sizing:border-box;padding:8px;border-radius:6px;border:1px solid #444;background:#111;color:#fff;margin-bottom:12px;" />
            <div style="display:flex;justify-content:flex-end;gap:8px;">
              <button data-act="cancel" style="padding:6px 12px;border-radius:6px;border:none;background:#444;color:#fff;">取消</button>
              <button data-act="ok" style="padding:6px 12px;border-radius:6px;border:none;background:#3b82f6;color:#fff;">确定</button>
            </div>
          </div>`;
        const titleEl = overlay.querySelector('[data-role="title"]') as HTMLElement;
        const inputEl = overlay.querySelector('input') as HTMLInputElement;
        titleEl.textContent = title;
        inputEl.value = defaultValue;

        const close = (val: string | null) => {
          overlay.remove();
          resolve(val);
        };
        overlay.querySelector('[data-act="cancel"]')?.addEventListener('click', () => close(null));
        overlay.querySelector('[data-act="ok"]')?.addEventListener('click', () => close(inputEl.value));
        inputEl.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') close(inputEl.value);
          if (e.key === 'Escape') close(null);
        });
        document.body.appendChild(overlay);
        inputEl.focus();
      });
    },
    setVirtualPad,
    setCoopMode(mode: LocalCoopMode): void {
      coopMode = mode;
      keyState.clear();
      p2KeyState.clear();
      touchButtons.clear();
      gamepadButtons.clear();
      p2GamepadButtons.clear();
      prevButtons.clear();
      currButtons.clear();
      p2PrevButtons.clear();
      p2CurrButtons.clear();
    },
    getCoopMode(): LocalCoopMode {
      return coopMode;
    },
    dispose() {
      removeVirtualPad();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    },
    setKeyMap(map: Record<string, VirtualButton>, playerIndex = 0): void {
      if (playerIndex === 1) {
        p2KeyMap = { ...map };
      } else {
        p1KeyMap = { ...map };
      }
      keyState.clear();
      p2KeyState.clear();
    },
    getKeyMap(playerIndex = 0): Record<string, VirtualButton> {
      return playerIndex === 1 ? { ...p2KeyMap } : { ...p1KeyMap };
    },
    resetKeyMap(playerIndex = 0): void {
      this.setKeyMap(playerIndex === 1 ? DEFAULT_KEY_MAP : DEFAULT_KEY_MAP, playerIndex);
      if (playerIndex === 1) {
        p2KeyMap = { ...P2_KEY_MAP };
      } else {
        p1KeyMap = { ...DEFAULT_KEY_MAP };
      }
      keyState.clear();
      p2KeyState.clear();
    },
  };
}
