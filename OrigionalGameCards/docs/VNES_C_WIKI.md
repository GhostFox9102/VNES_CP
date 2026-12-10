VNES & Cards Developer Wiki (CardSDK v1.0)
适用对象：具备编程基础与游戏开发素养、希望直接阅读标准接口文档来开发 .card 卡带游戏的工程师。
类型契约源文件：src/card-sdk.d.ts（推荐在开发时直接通过 /// <reference> 引入以获得完整 IDE 智能提示）。


________________


1. Quick Start（5 分钟跑通第一张卡带）
1.1 创建卡带源码目录
新建一个目录 my-game/，结构如下：


my-game/
├── manifest.json   # 卡带元数据与硬件需求声明
├── game.ts         # 游戏入口（也可用 game.js）
└── assets/         # 可选静态资源（png/webp/ogg/mp3/ttf/json）
1.2 编写 manifest.json


{
  "id": "com.studio.mygame",
  "name": "My First Card",
  "author": "YourStudio",
  "version": "1.0.0",
  "license": "MIT",
  "sdkVersion": "1.0",
  "resolution": { "width": 640, "height": 360 },
  "orientation": "landscape",
  "virtualPad": "dpad_ab",
  "entry": "game.ts"
}
注：author（开发者签名）与语义化 version（如 1.0.0）为打包必填硬约束，同时支持在 license 中选择 MIT、Apache-2.0、GPL-3.0、AGPL-3.0、CC-BY-4.0、CC-BY-SA-4.0、CC-BY-NC-4.0、CC-BY-NC-SA-4.0、CC0-1.0 或 Proprietary。
1.3 编写最小可运行 game.ts
/// <reference path="../src/card-sdk.d.ts" />


let x = 320;
let y = 180;


CardSDK.registerGame({
  async onInit() {
    CardSDK.rng.setSeed('SEED-01');
    CardSDK.shader.setPostProcess([{ effect: 'vignette' }]);
  },
  onUpdate(dt: number) {
    const axis = CardSDK.input.getAxis();
    x += axis.x * 160 * dt;
    y += axis.y * 160 * dt;
    if (CardSDK.input.isJustPressed('A')) {
      CardSDK.audio.playSynth({ wave: 'square', freqStart: 440, freqEnd: 880, durationSec: 0.1 });
    }
  },
  onRender() {
    CardSDK.gfx.clear('#0f172a');
    CardSDK.gfx.fillCircle(x, y, 12, '#38bdf8');
  },
});
1.4 打包与运行



# 1. 在 VNES_CP/OrigionalGameCards 根目录打包卡带（内置静态安检）
npm run pack:card ./my-game ./dist/mygame.card


# 2. 启动本地播放器
npm run dev

打开浏览器后，将生成的 mygame.card 拖入页面即可运行。


________________


2. 核心运行机制与沙箱约定
2.1 沙箱隔离红线
卡带代码在独立函数作用域中执行，且跨端必须零修改运行，因此严禁访问宿主环境 API（vnes-pack.mjs 会在打包阶段直接拦截以下写法）：


* 禁止使用 window、document、localStorage、sessionStorage、fetch、XMLHttpRequest。
* 禁止使用 Math.random()（统一使用 CardSDK.rng，保证随机逻辑跨端与种子可复现）。
* 禁止使用 export default（统一在入口末尾调用 CardSDK.registerGame(...)）。
2.2 生命周期与帧步长
1. onInit()：支持 async/await，适配器会等待其 Promise 完成后再启动主循环。所有 loadTexture、loadFont、audio.load、shader.create 必须在此阶段完成。
2. onUpdate(dt)：dt 单位为秒，适配器已内置 Math.min(dt, 0.05) 钳制，防止切后台或卡顿导致物理穿模。
3. onRender()：每帧紧随 onUpdate 执行，底层基于 WebGL2 自动合批（MAX_VERTICES = 16384）。
4. onPause() / onResume()：页面切后台或失焦时自动触发。
2.3 坐标系与 2D 相机
* 逻辑分辨率：默认 640 × 360，原点 (0, 0) 在左上角，+X 向右，+Y 向下。
* 相机空间 vs 屏幕空间：
   * 调用 CardSDK.gfx.setCamera(cx, cy, zoom, rot) 后，世界坐标 (cx, cy) 会对齐到屏幕正中心。
   * 绘制血条、分数、小地图等 HUD 时，务必调用 CardSDK.gfx.resetCamera() 切回屏幕坐标。


________________


3. CardSDK API 实战速查
3.1 精灵图集与离屏缓冲（CardSDK.sprite）
// 加载像素画（smooth = false 开启邻近采样，保持硬边缘锐利）
const atlas = await CardSDK.sprite.loadTexture('assets/sprites.png', false);


// 从图集切片绘制（16x16 切片，支持染色与水平翻转）
CardSDK.sprite.draw(atlas, player.x, player.y, {
  srcX: 32, srcY: 0, srcW: 16, srcH: 16,
  scaleX: 2, scaleY: 2,
  tint: player.isHit ? '#ff5555' : '#ffffff',
  flipX: player.facing < 0,
});


// 离屏缓冲：适用于静态大地图烘焙或 2D 动态光照遮罩
const lightLayer = CardSDK.sprite.createRenderTarget(640, 360);
CardSDK.sprite.setRenderTarget(lightLayer);
CardSDK.gfx.clear('#000000');
// ...绘制光源...
CardSDK.sprite.setRenderTarget(null); // 切回主屏幕
CardSDK.sprite.drawRenderTarget(lightLayer, 320, 180, { alpha: 0.7 });
* 内置默认像素字体：SDK 内置 'VNESPixel'（基于 Fusion Pixel Font 12px，遵循 SIL OFL 1.1，完整支持简繁中文、英文与标点）。在 drawText 中使用 12 的整数倍字号（如 12、24、36）可呈现极致锐利的像素文字，且无需在 .card 中额外打包字体资源。
3.1B 轻量复古 3D 通道（CardSDK.gfx3d）


// 开启 3D 渲染通道绘制复古多边形网格
CardSDK.gfx3d.begin3D();
CardSDK.gfx3d.setCamera3D([0, 5, -10], [0, 0, 0], [0, 1, 0], 60);
CardSDK.gfx3d.setLight3D([0.5, 1.0, -0.5], 0.35, '#ffffff');
CardSDK.gfx3d.drawMesh(cubeMesh, { x: 0, y: 0, z: 0, ry: angle, tint: '#38bdf8' });
CardSDK.gfx3d.end3D();


// 叠加 2D HUD UI
CardSDK.gfx.resetCamera();
CardSDK.gfx.drawText('SCORE: 1200', 16, 20, { font: 'VNESPixel', size: 12, color: '#ffffff' });
3.2 跨端输入抽象（CardSDK.input）
* 16 键现代手柄映射：UP、DOWN、LEFT、RIGHT、A、B、X、Y、L1、R1、L2、R2、L3、R3、START、SELECT（统一映射 PC 键盘、Web Gamepad 与移动端虚拟按键）。所有按键查询接口（如 isDown、isJustPressed）均支持传入可选参数 playerIndex（默认 0）。
* 逻辑指针：CardSDK.input.getPointer() 返回已自动剔除屏幕黑边并换算到 0..640 × 0..360 内的 { x, y, isDown, isJustPressed, isJustReleased }。
* 双摇杆、多玩家与振动反馈 API 示例：
* // 1P / 2P 本地双人移动与双摇杆瞄准
const p1Move = CardSDK.input.getAxis(0);         // 左摇杆/十字键/WASD
const p1Aim  = CardSDK.input.getRightAxis(0);    // 右摇杆瞄准
const p2Move = CardSDK.input.getAxis(1);         // 2P 独立控制


// 自动侦测手柄品牌以显示动态按键 UI 提示（如 A/B/X/Y vs ✕/○/□/△）
const pad = CardSDK.input.getGamepadInfo(0);     // 返回 { connected: boolean, brand: 'xbox' | 'playstation' | 'nintendo' | 'generic' | 'none', name: string }
const confirmBtnName = pad.brand === 'playstation' ? '✕' : (pad.brand === 'nintendo' ? 'B' : 'A');


// 触觉振动反馈（轻重强度 0.0~1.0，持续毫秒数，玩家编号）
CardSDK.input.rumble(0.8, 200, 0);
* 跨端文本输入：const seed = await CardSDK.input.promptText('请输入随机种子', 'VNES-2026');
3.3 音频与合成器（CardSDK.audio）
// 短音效（解码常驻内存，支持 pitch 与 pan 调节）
const hitSfx = await CardSDK.audio.load('assets/hit.ogg', false);
CardSDK.audio.playSfx(hitSfx, { volume: 0.8, pitch: CardSDK.rng.float() * 0.2 + 0.9, pan: -0.3 });


// 长背景音乐（务必设 stream = true，避免移动端内存溢出）
const bgm = await CardSDK.audio.load('assets/bgm.mp3', true);
CardSDK.audio.playBgm(bgm, { volume: 0.6, loop: true, fadeInSec: 1.5 });


// 零资源程序化复古音效
CardSDK.audio.playSynth({ wave: 'sawtooth', freqStart: 600, freqEnd: 120, durationSec: 0.18 });
3.4 虚拟只读文件与持久化存档（CardSDK.fs / CardSDK.storage）
const levels = await CardSDK.fs.readJson<LevelData[]>('assets/levels.json');
await CardSDK.storage.save('save_slot_1', { hp: 100, floor: 5 });
const save = await CardSDK.storage.load<{ hp: number; floor: number }>('save_slot_1');
3.5 扩展媒体与过场视频（CardSDK.video）
if (await CardSDK.fs.exists('assets/video/intro.mp4')) {
  // 播放全屏过场视频；播放完毕或跳过时底层会自动释放 Blob URL 避免内存泄漏
  await CardSDK.video.play('assets/video/intro.mp4', { skippable: true });
}
3.6 外挂扩展包、资料片与 MOD（.extracard Overlay VFS）
支持通过 .extracard 包动态挂载 DLC 或 MOD。扩展包根目录包含 extra-manifest.json：
* {
  "id": "com.studio.mygame.dlc1",
  "author": "YourStudio",
  "license": "MIT",
  "targetCardId": "com.studio.mygame",
  "name": "Expansion Pack 1",
  "version": "1.0.0",
  "priority": 10,
  "type": "dlc"
}
* Overlay VFS 优先级决议：按 priority 由高到低覆盖，相同相对路径的资源优先读取高优先级 .extracard，最后回落到底包 .card。
* 已挂载检查：可通过只读变量 CardSDK.env.mountedExtras 查询当前所有生效的扩展包清单及其元数据。
* 典藏版卡带专属主题皮肤：.card 或 .extracard 可在内包含 assets/vnesr-theme.json（格式与规范见 VNESR_PC/THEME_GUIDE.md 中的 .vnestheme.json）；当玩家在 VNESR_PC 运行器中启用「允许卡带附带主题」时，插入卡带即可自动换上该游戏定制的掌机/主机外壳皮肤。
3.7 可选 P2P 联机端口（CardSDK.net）
网络联机由运行器全权托管（例如 VNESR_PC 内置局域网/虚拟局域网 TCP 房间或未来 WebRTC），严格保持卡带在沙箱环境内运行，无需自行处理底层网络套接字。
if (CardSDK.net?.isConnected) {
  if (CardSDK.net.isHost) {
    CardSDK.net.send({ type: 'seed', seed: 'MATCH-2026' });
  }
  CardSDK.net.onMessage((fromIndex, msg) => {
    // 处理来自其他玩家的输入帧或状态同步
  });
}
3.8 轻量 2D 物理引擎（CardSDK.physics）
* 底层引擎与架构：底座基于 WebAssembly 版本的 Rapier2D（@dimforge/rapier2d-compat，遵循 Apache-2.0 开源协议），由运行器宿主统一内置，零卡带体积开销（Zero cartridge bundle size overhead）。支持工业级任意多边形/三角网格碰撞体、刚体全自由度旋转约束以及连续碰撞检测（CCD）防穿模。




// 重置物理世界（设置重力加速度 gx, gy）
CardSDK.physics.reset(0, 480);


// 1. 创建静态多边形/三角斜坡刚体
const slope = CardSDK.physics.createBody({
  isStatic: true,
  shape: 'polygon',
  vertices: [-40, 20, 40, 20, 40, -20],
  x: 200, y: 300,
});


// 2. 创建启用 CCD（连续碰撞检测）的高速动态旋转方块
const box = CardSDK.physics.createBody({
  shape: 'rect',
  w: 24, h: 24,
  x: 200, y: 100,
  restitution: 0.6,
  ccd: true, // 开启防穿模
});


// 3. 平台跳跃角色：锁定旋转（fixedRotation）
const player = CardSDK.physics.createBody({
  shape: 'rect',
  w: 16, h: 32,
  x: 100, y: 100,
  fixedRotation: true, // 禁止翻滚倒地
});


// 施加瞬时冲量
CardSDK.physics.applyImpulse(box, 80, -150);


// 在 onUpdate(dt) 中推进物理步长
CardSDK.physics.step(dt);


// 在 onRender() 中读取刚体状态并绘制
const body = CardSDK.physics.getBody(box);
if (body) {
  CardSDK.gfx.fillRect(body.x - 12, body.y - 12, 24, 24, '#f59e0b');
}

3.9 程序化世界生成（CardSDK.world — 对接 HexGenEditor 四大管线）
提供一站式程序化世界生成与管线化渲染能力，深度对接 HexGenEditor 导出的配置与算法：
* P1 / 2D 平面世界：基于 bakeBiomeTexture 烘焙生物群系大地图纹理并配合 CardSDK.sprite.draw 绘制。
* P2 / 3D 高度场地形：通过 buildTerrainMesh 生成顶点网格并结合 CardSDK.gfx3d 渲染。
* P3 / 2D 侧视横版：利用 sideGrid 生成洞穴/地表瓦片，并一键桥接到 CardSDK.physics 刚体碰撞。
* P4 / 3D 体素微缩世界：通过 buildVoxelMesh 提取表面剔除（Face Culling）体素网格并在 CardSDK.gfx3d 中呈现。


// --- P1: 2D 平面世界 (evaluate + bakeBiomeTexture) ---
const world1 = await CardSDK.world.evaluate('assets/maps/world.hexgen.json');
const p1Texture = await CardSDK.world.bakeBiomeTexture(world1);
CardSDK.sprite.draw(p1Texture, 0, 0, { scaleX: 2, scaleY: 2 });


// --- P2: 3D 高度场地形 (buildTerrainMesh + gfx3d) ---
const terrainMesh = CardSDK.world.buildTerrainMesh(world1, { scaleXZ: 1, scaleY: 12 });
CardSDK.gfx3d.begin3D();
CardSDK.gfx3d.drawMesh(terrainMesh, { tint: '#4ade80' });
CardSDK.gfx3d.end3D();


// --- P3: 2D 侧视横版 (sideGrid + CardSDK.physics) ---
const sideWorld = await CardSDK.world.evaluate('assets/maps/cave-side.hexgen.json');
const grid = sideWorld.sideGrid;
if (grid) {
  for (let ty = 0; ty < grid.h; ty++) {
    for (let tx = 0; tx < grid.w; tx++) {
      if (grid.tiles[ty * grid.w + tx] === 1) {
        CardSDK.physics.createBody({ isStatic: true, shape: 'rect', x: tx * 16 + 8, y: ty * 16 + 8, w: 16, h: 16 });
      }
    }
  }
}


// --- P4: 3D 体素微缩世界 (buildVoxelMesh + gfx3d) ---
const voxelMesh = CardSDK.world.buildVoxelMesh(await CardSDK.world.evaluate('assets/maps/cave.hexgen.json'));
CardSDK.gfx3d.begin3D();
CardSDK.gfx3d.drawMesh(voxelMesh, {});
CardSDK.gfx3d.end3D();

________________
4. GLSL ES 3.00 Shader 编写规范（CardSDK.shader）
适配器会自动为片段着色器注入以下内置变量，开发者只需编写核心逻辑体（若传入完整 #version 300 es 代码则按原样编译）：


* uniform sampler2D u_texture; — 当前绑定纹理或上一级后处理画面
* uniform vec2 u_resolution; — 当前渲染目标像素尺寸
* uniform float u_time; — 游戏累计运行秒数
* in vec2 v_uv; — 纹理坐标 (0.0 ~ 1.0)
* out vec4 fragColor; — 输出像素颜色


示例：编写一个水波纹全屏滤镜


const waveShader = CardSDK.shader.create(`
  vec2 uv = v_uv;
  uv.x += sin(uv.y * 25.0 + u_time * 4.0) * 0.005;
  fragColor = texture(u_texture, uv);
`);


CardSDK.shader.setPostProcess([
  { effect: waveShader },
  { effect: 'crt' }, // 可与内置 'crt' / 'vignette' / 'chromatic' / 'pixelate' 串联
]);

________________


5. 调试与多端发布流程
1. 快速原型调试：运行 npm run dev，在浏览器打开 index.html；可直接把编译后的单文件 JS 粘贴进顶部「粘贴代码试玩」弹窗做热调试。
2. 正式打包 .card：执行 npm run pack:card <游戏目录> <输出.card>，vnes-pack.mjs 会用 esbuild 打包为单文件 IIFE 并压缩为 .card（建议总体积控制在 <= 100 MB）；同时支持打包 .extracard 以及通过 --password <pwd> 对核心脚本进行 AES-256-GCM 加密。
3. 发布运行器外壳：执行 npm run build 生成 dist/ 静态产物（已配置 base: './'）：
   * iOS 端：直接将 dist/ 部署至任意 HTTPS 静态托管（如 Cloudflare Pages / GitHub Pages），Safari 打开即可添加到主屏幕作为 PWA 使用。
   * PC / Android 端：将 dist/ 分别套入 Electron / Tauri 与 Capacitor 工程，并按需注入 NativeStorageBridge 即可（注：/VNES_CP/VNESR_PC/ 用于 Windows/PC Runner & MCP Workbench，/VNES_CP/VNESR_PE/ 用于移动端 PE Runner，生成的 .card 成品存放在 /VNES_CP/GameCards/ 目录）。
5.1 VNESR_PC 桌面工作台特性
* 内置本地 MCP Server：提供 http://127.0.0.1:3900/mcp 接口，支持文件树浏览、静态语法安检（Lint）、热重载、控制台日志监听、.card 导出以及 640×360 高清截图截取。
* 1P/2P 本地双人设备路由与映射：完整支持「P1手柄+P2手柄」、「P1键盘+P2手柄」及「P1手柄+P2键盘」自由路由分配，支持运行时按键重映射。
* 声明式主题系统：支持通过 .vnestheme.json 自定义掌机与主机外壳皮肤（详见 VNESR_PC/THEME_GUIDE.md）。
* 内嵌 HexGenEditor (HGE) 世界编辑器：内置视图切换标签栏（HGE 编辑器），支持在可视化界面中一键将 .hexgen.json 蓝图通过 postMessage/IPC 保存至卡带的 assets/maps/ 目录；同时向本地 AI Agent 暴露 vnesr_list_hexgen_blueprints 等 MCP 检索工具。
________________


免责声明
VNES_CP（Virtual NES & Cards Project）仅提供开源卡带标准、运行器与工具链框架。开发者在使用 AI 辅助编程或外部素材进行卡带制作与分发时，应当自行审查代码与资源的版权及开源协议合规性；本团队与本项目不对个人开发者在 AI 辅助开发过程中违规拷贝、复制他人受版权保护的代码或素材所引发的任何法律责任承担连带责任。