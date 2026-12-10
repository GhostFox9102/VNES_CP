// ============================================================================
// CardSDK v1.0 — 跨端游戏卡带标准契约 (640x360 / WebGL2 2D)
// 适用环境：PC (Electron/Tauri)、Android (Capacitor)、iOS (HTTPS PWA)
// ============================================================================

/** 卡带与扩展包共享协议选项（参考 GitHub License 与 Creative Commons 4.0） */
export type CardLicense =
  | 'MIT'
  | 'Apache-2.0'
  | 'GPL-3.0'
  | 'AGPL-3.0'
  | 'CC-BY-4.0'
  | 'CC-BY-SA-4.0'
  | 'CC-BY-NC-4.0'
  | 'CC-BY-NC-SA-4.0'
  | 'CC0-1.0'
  | 'Proprietary';

/** 卡带白名单项配置 */
export interface CardWhitelistEntry {
  /** 简短标识符（英文字母与数字组合） */
  cid: string;
  /** 最低兼容版本号（语义化版本，如 "1.0.0"） */
  minVersion: string;
}

/** 卡带 manifest.json 元信息规范 */
export interface CardManifest {
  /** 全局唯一标识（反向域名格式，如 "com.dev.mygame"），用于隔离存档 */
  id: string;
  cid?: string;
  /** 游戏显示名称 */
  name: string;
  /** 语义化版本号（必填，打包硬约束，如 "1.0.0"） */
  version: string;
  /** 开发者签名（必填，打包硬约束） */
  author: string;
  license?: CardLicense;
  encrypted?: boolean;
  /** 目标 SDK 版本，当前固定为 "1.0" */
  sdkVersion: '1.0';
  /** 逻辑画布分辨率，黄金档推荐 { width: 640, height: 360 } */
  resolution: {
    width: number;
    height: number;
  };
  /** 屏幕方向偏好，移动端适配器据此自动旋转或锁定视图 */
  orientation: 'landscape' | 'portrait' | 'auto';
  /** 移动端虚拟手柄布局预设 */
  virtualPad: 'none' | 'dpad' | 'dpad_ab' | 'full';
  /** 卡带入口脚本路径，默认为 "game.js" */
  entry?: string;
  allowedExtras?: CardWhitelistEntry[];
}

/** 外挂扩展包 extra-manifest.json 元信息规范 (.extracard) */
export interface ExtraCardManifest {
  /** 扩展包唯一标识 */
  id: string;
  cid?: string;
  /** 绑定的目标卡带 manifest.id（传入 "*" 表示通用素材包） */
  targetCardId?: string;
  /** 扩展包名称 */
  name: string;
  version: string;
  author: string;
  license?: CardLicense;
  /** 覆盖优先级，数字越大越优先，默认 10 */
  priority?: number;
  type?: 'skin' | 'audio' | 'video' | 'dlc';
  allowedCards?: CardWhitelistEntry[];
}

// ----------------------------------------------------------------------------
// 1. 生命周期与确定性随机数 (Root & RNG)
// ----------------------------------------------------------------------------

export interface CardGameLifecycle {
  /** 资源预加载与初始化（适配器会等待 Promise 完成后再进入主循环） */
  onInit(): void | Promise<void>;
  /** 逻辑更新，dt 为上一帧耗时（秒），适配器会限制最大步长防止切后台穿模 */
  onUpdate(dt: number): void;
  /** 渲染回调，每帧在 onUpdate 之后调用 */
  onRender(): void;
  /** 切到后台或窗口失焦时触发（可选） */
  onPause?(): void;
  /** 回到前台时触发（可选） */
  onResume?(): void;
}

export interface CardEnvInfo {
  readonly sdkVersion: '1.0';
  /** 当前运行端是否以触控为主（可用于动态切换 UI 提示文案，如“点击”vs“按空格”） */
  readonly isTouchDevice: boolean;
  /** 当前实时帧率 */
  readonly fps: number;
  /** 游戏启动以来的累计运行时间（秒） */
  readonly elapsedSec: number;
  /** 当前加载卡带的清单信息（只读） */
  readonly manifest: Readonly<CardManifest>;
  readonly mountedExtras?: readonly ExtraCardManifest[];
}

export interface RngAPI {
  /** 设置随机种子（传入相同种子可 100% 复现随机序列） */
  setSeed(seed: number | string): void;
  /** 返回 [0, 1) 区间的随机浮点数 */
  float(): number;
  /** 返回 [min, max] 闭区间的随机整数 */
  int(min: number, max: number): number;
  /** 按概率返回布尔值，probability 取值 0.0 ~ 1.0 */
  chance(probability: number): boolean;
  /** 从非空数组中随机抽取一个元素 */
  pick<T>(list: readonly T[]): T;
}

// ----------------------------------------------------------------------------
// 2. 虚拟屏幕、相机与基础绘图 (GFX)
// ----------------------------------------------------------------------------

export type BlendMode = 'normal' | 'add' | 'multiply';

export interface TextDrawOptions {
  /** 已通过 loadFont 加载的字体名，不传则使用适配器内置默认字体 */
  font?: string;
  /** 字号（逻辑像素），默认 16 */
  size?: number;
  /** 颜色（如 "#ffffff"），默认 "#ffffff" */
  color?: string;
  align?: 'left' | 'center' | 'right';
  baseline?: 'top' | 'middle' | 'bottom';
  /** 描边颜色，不传则不描边 */
  outlineColor?: string;
  /** 描边宽度（逻辑像素），默认 1 */
  outlineWidth?: number;
  alpha?: number;
}

export interface GfxAPI {
  /** 逻辑屏幕宽度（默认 640） */
  readonly width: number;
  /** 逻辑屏幕高度（默认 360） */
  readonly height: number;

  /** 用指定颜色清空当前渲染目标（如 "#000000"） */
  clear(colorHex: string): void;

  /** 设置 2D 相机（cx, cy 为镜头中心对应的世界坐标） */
  setCamera(x: number, y: number, zoom?: number, rotationRad?: number): void;
  /** 重置为单位相机（用于绘制固定在屏幕上的 HUD / UI） */
  resetCamera(): void;

  /** 设置混合模式，'add' 适合发光与粒子特效 */
  setBlendMode(mode: BlendMode): void;

  fillRect(x: number, y: number, w: number, h: number, color: string, alpha?: number): void;
  strokeRect(x: number, y: number, w: number, h: number, color: string, lineWidth?: number, alpha?: number): void;
  fillCircle(x: number, y: number, r: number, color: string, alpha?: number): void;
  strokeCircle(x: number, y: number, r: number, color: string, lineWidth?: number, alpha?: number): void;
  drawLine(x1: number, y1: number, x2: number, y2: number, color: string, lineWidth?: number, alpha?: number): void;

  /** 从卡带 assets/ 加载字体文件（.ttf / .woff2）并注册别名 */
  loadFont(fontName: string, assetPath: string): Promise<void>;
  drawText(text: string, x: number, y: number, opts?: TextDrawOptions): void;
  /** 测量单行文本在当前字号下的逻辑像素宽高 */
  measureText(text: string, opts?: Pick<TextDrawOptions, 'font' | 'size'>): { width: number; height: number };
}
// ----------------------------------------------------------------------------
// 2B. 轻量复古 3D 渲染通道 (GFX3D — 对标 PS1/NDS 低模与体素网格)
// ----------------------------------------------------------------------------

export type MeshId = number;

export interface MeshData {
  /** 顶点坐标 [x, y, z, ...] */
  positions: Float32Array | number[];
  /** 法线 [nx, ny, nz, ...]（可选，不传默认朝上 [0, 1, 0]） */
  normals?: Float32Array | number[];
  /** 顶点颜色 [r, g, b, ...]（范围 0~1，可选，不传默认全白） */
  colors?: Float32Array | number[];
  /** 纹理坐标 [u, v, ...]（可选） */
  uvs?: Float32Array | number[];
  /** 三角形索引（支持超过 65535 顶点的大地形/体素网格） */
  indices?: Uint16Array | Uint32Array | number[];
}

export interface MeshDrawOptions {
  x?: number; y?: number; z?: number;
  /** 欧拉角旋转（弧度） */
  rx?: number; ry?: number; rz?: number;
  sx?: number; sy?: number; sz?: number;
  tint?: string;
  alpha?: number;
}

export interface Gfx3DAPI {
  /** 开启 3D 深度测试阶段（自动冲刷之前的 2D 背景绘制） */
  begin3D(clearDepth?: boolean): void;
  /** 结束 3D 阶段并恢复 2D 模式（之后可继续叠加绘制 2D HUD / UI） */
  end3D(): void;

  /** 设置 3D 透视相机 */
  setCamera3D(
    eye: [number, number, number],
    target: [number, number, number],
    up?: [number, number, number],
    fovDeg?: number,
    near?: number,
    far?: number
  ): void;

  /** 设置平行日光方向与环境光强度 */
  setLight3D(dir: [number, number, number], ambient?: number, lightColor?: string): void;

  createMesh(data: MeshData, texture?: TextureId): MeshId;
  createBoxMesh(w?: number, h?: number, d?: number, colorHex?: string): MeshId;
  destroyMesh(mesh: MeshId): void;
  drawMesh(mesh: MeshId, opts?: MeshDrawOptions): void;
}


// ----------------------------------------------------------------------------
// 3. 精灵、图集与离屏缓冲 (Sprite)
// ----------------------------------------------------------------------------

export type TextureId = number;
export type TargetId = number;

export interface SpriteDrawOptions {
  /** 图集裁剪起点 X（像素），不传则绘制整张纹理 */
  srcX?: number;
  /** 图集裁剪起点 Y（像素） */
  srcY?: number;
  /** 图集裁剪宽度（像素） */
  srcW?: number;
  /** 图集裁剪高度（像素） */
  srcH?: number;
  scaleX?: number;
  scaleY?: number;
  /** 旋转角度（弧度） */
  rotation?: number;
  /** 锚点 X（0~1，默认 0.5 居中） */
  anchorX?: number;
  /** 锚点 Y（0~1，默认 0.5 居中） */
  anchorY?: number;
  /** 乘法染色（如 "#ff4444" 变红，默认 "#ffffff" 原色） */
  tint?: string;
  /** 透明度 0.0 ~ 1.0 */
  alpha?: number;
  flipX?: boolean;
  flipY?: boolean;
}

export interface SpriteAPI {
  /** 从卡带内加载图片（smooth=false 时启用像素画邻近采样） */
  loadTexture(assetPath: string, smooth?: boolean): Promise<TextureId>;
  unloadTexture(tex: TextureId): void;
  getTextureSize(tex: TextureId): { width: number; height: number };

  /** 绘制精灵或图集切片（底层自动合批） */
  draw(tex: TextureId, x: number, y: number, opts?: SpriteDrawOptions): void;

  /** 创建离屏渲染缓冲（可用于动态光照遮罩、残影或小地图） */
  createRenderTarget(w: number, h: number): TargetId;
  /** 切换当前绘制目标，传入 null 切回主屏幕 */
  setRenderTarget(target: TargetId | null): void;
  /** 将离屏缓冲作为纹理画到当前目标上 */
  drawRenderTarget(target: TargetId, x: number, y: number, opts?: Omit<SpriteDrawOptions, 'srcX' | 'srcY' | 'srcW' | 'srcH'>): void;
  destroyRenderTarget(target: TargetId): void;
}

// ----------------------------------------------------------------------------
// 4. Shader 与全屏后处理 (Shader)
// ----------------------------------------------------------------------------

export type ShaderId = number;
export type BuiltinPostEffect = 'crt' | 'vignette' | 'chromatic' | 'pixelate';
export type UniformValue = number | [number, number] | [number, number, number] | [number, number, number, number];

export interface ShaderAPI {
  /**
   * 编译自定义 GLSL ES 3.00 片段着色器（直接写函数体即可；不支持 ES 1.00 的 gl_FragColor / texture2D / varying 写法）。
   * 适配器自动注入：sampler2D u_texture、vec2 u_resolution、float u_time、in vec2 v_uv、in vec4 v_color（合批时为顶点色，用作后处理时恒为白色）。
   */
  create(fragmentGlsl: string): ShaderId;
  destroy(shader: ShaderId): void;

  /** 对后续精灵绘制启用局部自定义 Shader（需配合 end() 使用） */
  begin(shader: ShaderId, uniforms?: Record<string, UniformValue>): void;
  end(): void;

  /** 设置全屏后处理特效链（传空数组清除） */
  setPostProcess(effects: Array<{
    effect: ShaderId | BuiltinPostEffect;
    uniforms?: Record<string, UniformValue>;
  }>): void;
}

// ----------------------------------------------------------------------------
// 5. 音频与程序化音效合成 (Audio)
// ----------------------------------------------------------------------------

export type SoundId = number;
export type ChipTrackId = number;
export type ChipWave = 'square' | 'sawtooth' | 'triangle' | 'sine' | 'noise';

export interface SynthOptions {
  wave: ChipWave;
  /** 起始频率（Hz），如 440 */
  freqStart: number;
  /** 结束频率（Hz），不传则保持恒定频率 */
  freqEnd?: number;
  /** 持续时间（秒），建议 0.03 ~ 1.5 */
  durationSec: number;
  /** 音量 0.0 ~ 1.0，默认 0.5 */
  volume?: number;
}

export interface ChipNote {
  step: number;
  dur?: number;
  note: number | string;
  vel?: number;
  slideTo?: number | string;
}

export interface ChipChannel {
  name?: string;
  wave: ChipWave;
  volume?: number;
  attackSec?: number;
  releaseSec?: number;
  notes: ChipNote[];
}

/** 芯片音轨数据。channels 是声道数组；运行时另外兼容旧版音轨编辑器的紧凑写法 { steps, channels: { ch1: ['C-4', '---', ...] } } */
export interface ChipTrackData {
  version?: number | string;
  bpm: number;
  stepsPerBeat?: number;
  totalSteps: number;
  loopStartStep?: number;
  loopEndStep?: number;
  channels: ChipChannel[];
}

export interface AudioAPI {
  /** 加载卡带内音频文件，长背景音乐建议 stream = true */
  load(assetPath: string, stream?: boolean): Promise<SoundId>;
  unload(sound: SoundId): void;
  loadChipTrack(pathOrData: string | ChipTrackData): Promise<ChipTrackId>;
  unloadChipTrack(track: ChipTrackId): void;

  /** 播放短音效（支持并发与音高/声道调节） */
  playSfx(sound: SoundId, opts?: {
    volume?: number;
    pitch?: number;
    pan?: number;
  }): void;

  /** 播放背景音乐（同一时间仅活跃一首） */
  playBgm(sound: SoundId, opts?: {
    volume?: number;
    loop?: boolean;
    fadeInSec?: number;
  }): void;
  stopBgm(fadeOutSec?: number): void;
  playChipBgm(track: ChipTrackId, opts?: { volume?: number; loop?: boolean; fadeInSec?: number }): void;
  stopChipBgm(fadeOutSec?: number): void;

  /** 零资源程序化合成复古音效 */
  playSynth(opts: SynthOptions): void;
  playChipSfx(track: ChipTrackId, opts?: { volume?: number }): void;

  setMasterVolume(volume: number): void;
  getMasterVolume(): number;
}

// ----------------------------------------------------------------------------
// 6. 跨端输入抽象 (Input)
// ----------------------------------------------------------------------------

export type VirtualButton =
  | 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'
  | 'A' | 'B' | 'X' | 'Y'
  | 'L1' | 'R1' | 'L2' | 'R2'
  | 'L3' | 'R3'
  | 'START' | 'SELECT';

export interface PointerState {
  /** 换算后的逻辑 X 坐标（0 ~ resolution.width） */
  readonly x: number;
  /** 换算后的逻辑 Y 坐标（0 ~ resolution.height） */
  readonly y: number;
  readonly isDown: boolean;
  readonly isJustPressed: boolean;
  readonly isJustReleased: boolean;
}

export type GamepadBrand = 'xbox' | 'playstation' | 'nintendo' | 'generic' | 'none';

export interface GamepadInfo {
  readonly connected: boolean;
  readonly brand: GamepadBrand;
  readonly name: string;
}

export interface InputAPI {
  /** 按键是否处于按住状态 */
  isDown(btn: VirtualButton, playerIndex?: number): boolean;
  /** 按键是否在当前帧刚按下 */
  isJustPressed(btn: VirtualButton, playerIndex?: number): boolean;
  /** 按键是否在当前帧刚松开 */
  isJustReleased(btn: VirtualButton, playerIndex?: number): boolean;

  /** 获取虚拟十字键归一化方向向量（范围 -1 ~ 1） */
  getAxis(playerIndex?: number): { x: number; y: number };
  getRightAxis(playerIndex?: number): { x: number; y: number };
  getGamepadInfo(playerIndex?: number): GamepadInfo;
  rumble(intensity?: number, durationMs?: number, playerIndex?: number): void;

  /** 获取主指针状态（PC 鼠标左键 / 手机单指触控，坐标已对齐 640x360） */
  getPointer(): PointerState;

  /** 弹出跨端系统文本输入框（如角色起名、输入种子），取消返回 null */
  promptText(title: string, defaultValue?: string): Promise<string | null>;
}

// ----------------------------------------------------------------------------
// 7. 卡带只读文件系统与跨端存档 (FS & Storage)
// ----------------------------------------------------------------------------

export interface FsAPI {
  exists(assetPath: string): boolean;
  readText(assetPath: string): Promise<string>;
  readJson<T = unknown>(assetPath: string): Promise<T>;
}

export interface StorageAPI {
  /** 保存可序列化数据（按 manifest.id 隔离，各端自动路由至本地文件或 IndexedDB） */
  save<T = unknown>(key: string, data: T): Promise<void>;
  load<T = unknown>(key: string): Promise<T | null>;
  remove(key: string): Promise<void>;
  keys(): Promise<string[]>;
  clear(): Promise<void>;
}

// ----------------------------------------------------------------------------
// 8. 扩展媒体与过场视频 (Video)
// ----------------------------------------------------------------------------

export interface VideoPlayOptions {
  /** 是否允许玩家点击画面或按 A/B/START 跳过，默认 true */
  skippable?: boolean;
  /** 是否循环播放，默认 false */
  loop?: boolean;
  /** 音量 0.0 ~ 1.0，默认 1.0 */
  volume?: number;
}

export interface VideoAPI {
  /**
   * 播放卡带或 .extracard 中的视频文件（自动居中对齐 640x360 画布区域）。
   * 播放完毕或被玩家跳过后自动销毁底层节点并释放临时内存。
   */
  play(assetPath: string, opts?: VideoPlayOptions): Promise<'ended' | 'skipped'>;
  stop(): void;
  isPlaying(): boolean;
}

// ----------------------------------------------------------------------------
// 9. 可选扩展：运行器托管 P2P 联机端口 (Net)
// ----------------------------------------------------------------------------

export interface NetAPI {
  /** 当前是否处于联机房间中 */
  readonly isConnected: boolean;
  /** 当前端是否为房主（1P） */
  readonly isHost: boolean;
  /** 本机玩家编号（0 为房主，1, 2... 为客机） */
  readonly localPlayerIndex: number;

  /** 发送可序列化数据给指定玩家（不传 targetIndex 则广播给全员） */
  send(data: unknown, targetIndex?: number): void;
  /** 监听来自其他端的数据，返回取消订阅函数 */
  onMessage(handler: (fromIndex: number, data: unknown) => void): () => void;
  /** 监听房间内在线玩家数变化，返回取消订阅函数 */
  onPeerChange(handler: (peerCount: number) => void): () => void;
}

// ----------------------------------------------------------------------------
// 10. 轻量 2D 物理引擎 (Physics)
// ----------------------------------------------------------------------------

export type BodyId = number;

export interface PhysicsBodyOptions {
  /** 中心点逻辑坐标 X */
  x: number;
  /** 中心点逻辑坐标 Y */
  y: number;
  shape: 'rect' | 'circle' | 'polygon';
  w?: number;
  h?: number;
  r?: number;
  /** 多边形顶点局部坐标 [x1, y1, x2, y2, ...]（如三角形） */
  vertices?: number[];
  /** 初始旋转角度（弧度） */
  rotation?: number;
  /** 是否锁定旋转（如平台跳跃角色） */
  fixedRotation?: boolean;
  /** 连续碰撞检测 CCD（防止高速运动穿模） */
  ccd?: boolean;
  /** 静态刚体（墙壁/地板设 true） */
  isStatic?: boolean;
  /** 传感器模式（仅触发碰撞事件，不产生位置阻挡与反弹） */
  isSensor?: boolean;
  /** 弹性系数 0.0 ~ 1.0，默认 0.2 */
  restitution?: number;
  /** 线性空气阻尼，默认 0 */
  drag?: number;
  mass?: number;
  tag?: string;
}

export interface PhysicsBodyState {
  readonly id: BodyId;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly rotation: number;
  readonly angVel: number;
  readonly shape: 'rect' | 'circle' | 'polygon';
  readonly w: number;
  readonly h: number;
  readonly r: number;
  readonly isStatic: boolean;
  readonly isSensor: boolean;
  readonly tag?: string;
}

export interface RaycastResult {
  readonly hit: boolean;
  readonly bodyId?: BodyId;
  readonly x?: number;
  readonly y?: number;
  readonly tag?: string;
}

export interface PhysicsAPI {
  /** 重置物理世界并设置全局重力（如 0, 400） */
  reset(gravityX?: number, gravityY?: number): void;
  createBody(opts: PhysicsBodyOptions): BodyId;
  removeBody(id: BodyId): void;
  getBody(id: BodyId): PhysicsBodyState | null;
  setPosition(id: BodyId, x: number, y: number): void;
  setVelocity(id: BodyId, vx: number, vy: number): void;
  applyImpulse(id: BodyId, ix: number, iy: number): void;
  /** 以固定步长 (1/60s) 步进模拟 */
  step(dt: number): void;
  onCollision(cb: (aId: BodyId, bId: BodyId, aTag?: string, bTag?: string) => void): () => void;
  raycast(x1: number, y1: number, x2: number, y2: number, ignoreTag?: string): RaycastResult;
}

// ----------------------------------------------------------------------------
// 11. 程序化世界生成内核 (World — 对接 HexGenEditor 一核四线)
// ----------------------------------------------------------------------------

export type HexGenPipeline = 'P1' | 'P2' | 'P3' | 'P4';

export interface HexGenBlueprint {
  profile?: HexGenPipeline;
  in?: string;
  s?: string;
  r?: number;
  n: Array<{ i: number; t: string; x?: number; y?: number; p?: Record<string, unknown> }>;
  w: Array<[number, string, number, string]>;
}

export interface HexGenEvalOptions {
  size?: number;
  seed?: string;
  cx?: number;
  cy?: number;
  useMargin?: boolean;
  maxRetries?: number;
}

export interface HexGenScatterItem {
  x: number;
  y: number;
  kind: 'wood' | 'ore_pool' | 'meat' | 'tree' | 'rock' | 'ruin';
  reserve?: number;
  inWater?: boolean;
  radius?: number;
}

/** P3 横版关卡瓦片图（tiles 取值：0 空气、1 石壁、2 单向平台、3 梯子、4 尖刺、5 锁门、6 钥匙） */
export interface HexGenSideGrid {
  readonly w: number;
  readonly h: number;
  readonly tiles: Uint8Array;
  readonly spawn: { x: number; y: number };
  readonly boss: { x: number; y: number };
  readonly keyPos: { x: number; y: number } | null;
}

export interface HexGenWorldResult {
  readonly profile: HexGenPipeline;
  readonly size: number;
  readonly hexSeed: string;
  readonly height: Float32Array;
  readonly biome: Uint8Array;
  readonly moisture: Float32Array;
  readonly temp: Float32Array;
  readonly river: Float32Array;
  readonly road: Float32Array;
  readonly scatter: HexGenScatterItem[];
  readonly voxelData?: Uint8Array;
  readonly voxelSize?: number;
  readonly sideGrid?: HexGenSideGrid;
}

export interface WorldAPI {
  hashStringToHex64(str: string): string;
  extractHexSlice(hexClean: string, start: number, len?: number): { seed: number; scalar: number };
  splitMix32(a: number): number;
  hash2D(seed: number, ix: number, iy: number): number;

  evaluate(blueprintOrPath: string | HexGenBlueprint, opts?: HexGenEvalOptions): Promise<HexGenWorldResult>;
  bakeBiomeTexture(world: HexGenWorldResult): Promise<TextureId>;
  buildTerrainMesh(world: HexGenWorldResult, opts?: { scaleXZ?: number; scaleY?: number }): MeshId;
  buildVoxelMesh(world: HexGenWorldResult, opts?: { voxelScale?: number }): MeshId;
}

// ----------------------------------------------------------------------------
// 全局唯一入口挂载
// ----------------------------------------------------------------------------

export interface CardSDKInterface {
  readonly env: CardEnvInfo;
  readonly rng: RngAPI;
  readonly gfx: GfxAPI;
  readonly gfx3d: Gfx3DAPI;
  readonly sprite: SpriteAPI;
  readonly shader: ShaderAPI;
  readonly audio: AudioAPI;
  readonly input: InputAPI;
  readonly fs: FsAPI;
  readonly storage: StorageAPI;
  readonly video: VideoAPI;
  readonly net?: NetAPI;
  readonly physics: PhysicsAPI;
  readonly world: WorldAPI;

  /** 注册并启动当前卡带游戏 */
  registerGame(lifecycle: CardGameLifecycle): void;
}

declare global {
  const CardSDK: CardSDKInterface;
}
