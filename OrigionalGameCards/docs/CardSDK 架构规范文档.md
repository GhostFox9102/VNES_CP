项目名称：虚拟红白机＆卡带项目（Virtual NES & Cards Project，简称 VNES_CP）
立项日期：2026年12月8日
文档用途：CardSDK v1.0 跨端游戏卡带与适配器总架构规范


CardSDK 总架构规范与实施清单（v1.0 黄金档）
项目精神宣言：新复古主义（Neo-Retroism）× 玩法本质主义（Just For Fun）
在 AR/VR 与脑机接口尚未大规模普及之前，平面硬件上的基础玩法原型已接近穷举极限。VNES_CP 拒绝无止境的写实美术与渲染拟真内卷，主张结合现代 AI 辅助开发、高性能 PC/手机算力与红白机时代的像素美学及性能压榨哲学，以轻量化、高纯粹度的复古载体，回归游戏开发最初的初衷——表达创意，讲述故事，Just For Fun。
一、 总体分层架构
整套系统分为卡带层（平台无关）与适配器层（分端实现），两者之间仅通过全局唯一的 CardSDK 对象通信：


* 卡带层（.card 文件）：本质为标准 ZIP 包，内含 manifest.json、编译后的单文件 game.js 及 assets/ 资源目录。卡带代码严禁直接访问 document、window、localStorage、fetch 或任何 Node/原生 API。
* 适配器核心层（Web Runtime）：PC（Electron/Tauri）、Android（Capacitor/WebView）、iOS（HTTPS PWA）三端共用同一套前端核心，负责 .card 解包、虚拟资源映射、WebGL2 合批渲染、Web Audio 混音、虚拟手柄 UI 与生命周期调度。
* 分端原生桥接层（Platform Bridge）：仅负责极少量的平台差异——PC/Android 的本地文件读写、存档持久化路径，以及 iOS 端的 IndexedDB 存储适配。
二、 性能基准与 .card 卡带包规范
* 性能对标：NDS / PSP 时代画面体量 + 现代 PC 独立游戏算法算力（640x360 逻辑分辨率、WebGL2 2D 自动合批、单卡带体积 <= 100MB）。
* 目录结构：
   * manifest.json：卡带元信息与硬件需求声明
   * game.js：打包后的单文件游戏逻辑
   * assets/：图片 (.png/.webp)、音频 (.ogg/.mp3)、字体 (.ttf/.woff2)、数据 (.json)


字段
	类型
	说明
	id
	string
	全局唯一标识（如 com.dev.mygame），用于隔离存档目录
	name / version
	string
	游戏显示名称与语义化版本号
	sdkVersion
	string
	目标 SDK 版本，当前固定为 "1.0"
	resolution
	{ width, height }
	逻辑画布分辨率，黄金档默认为 640x360
	orientation
	'landscape' | 'portrait' | 'auto'
	屏幕方向偏好，移动端据此自动旋转或锁定视图
	virtualPad
	'none' | 'dpad' | 'dpad_ab' | 'full'
	移动端虚拟手柄布局预设
	entry
	string
	卡带入口脚本路径，默认为 "game.js"
	* .extracard 扩展包规范：用于存放高清贴图、语音包、过场视频与 MOD 等非核心或大体积资源。通过内置 extra-manifest.json 声明 targetCardId（目标卡带 ID）与 priority（挂载优先级），采用 Overlay VFS 机制同名覆盖基础卡带中的对应资源。针对过场视频及大型音频等媒体文件，实施按需懒加载（Lazy Load）与播完即释（Auto-free）策略，确保内存可控。
三、 CardSDK 核心功能模块清单
条目 1：生命周期与随机种子（CardSDK & CardSDK.rng）
* 生命周期注册：registerGame({ onInit, onUpdate, onRender, onPause, onResume })，由适配器统一驱动并限制最大 dt。
* 确定性随机数（rng）：内置可设种子的伪随机数生成器（setSeed、float、int、chance、pick），支持随机算法游戏复现与种子分享。
* 环境只读状态（env）：isTouchDevice、fps、elapsedSec、manifest。
条目 2：虚拟屏幕与基础绘图（CardSDK.gfx）
* 画面自适应：将 640x360 画布按比例居中铺满各端屏幕，四周填充黑边。
* 2D 相机与混合模式：setCamera(x, y, zoom, rotation)、resetCamera()、setBlendMode('normal' | 'add' | 'multiply')。
* 几何与文本：clear、fillRect、strokeRect、fillCircle、strokeCircle、drawLine、loadFont、drawText、measureText。
条目 2B：轻量复古 3D 渲染通道（CardSDK.gfx3d）
* Low-Poly / Voxel 3D 通道：WebGL2 渲染器内置轻量 3D 渲染管线，提供 begin3D()、end3D()、setCamera3D(eye, target, up, fov) 与 setLight3D(dir, ambient, lightColor) 控制能力。
* 网格管理与超量顶点支持：提供 createMesh、createBoxMesh 与 drawMesh，基于 WebGL2 32 位顶点索引全面支持 >65535 顶点的大型网格，专用于驱动 HexGen 3D 大地图地形生成与 Field3D 体素渲染。
* 统一后处理管线：3D 渲染结果无缝输出至同一 640x360 离屏画布，与 2D 内容共同经历后续的全屏后处理管线（支持 crt、vignette 等内置滤镜），保持整体纯正复古质感。
条目 3：精灵、图集与离屏缓冲（CardSDK.sprite）
* 纹理管理：loadTexture(path, smooth?)、unloadTexture(id)、getTextureSize(id)。
* 自动合批绘制：draw(texId, x, y, opts)，支持图集切片、缩放、旋转、锚点、染色（tint）、透明度与镜像翻转。
* 离屏渲染目标：createRenderTarget(w, h)、setRenderTarget(id | null)、drawRenderTarget(id, x, y)、destroyRenderTarget(id)。
条目 4：Shader 与全屏后处理（CardSDK.shader）
* 自定义片段着色器：create(fragmentGlsl)、destroy(id)，适配器自动注入 u_time、u_resolution、u_texture、v_uv。
* 局部与全屏管线：begin(shader, uniforms) / end()；setPostProcess(effects) 支持内置滤镜（crt、vignette、chromatic、pixelate）或自定义全屏 Shader。
条目 5：音频与程序化合成（CardSDK.audio）
* 资源播放：load(path, stream?)、unload(id)、playSfx(id, { volume, pitch, pan })、playBgm / stopBgm（支持淡入淡出与循环）。
* 零资源音效合成器：playSynth({ wave, freqStart, freqEnd, durationSec, volume })。
* 移动端解锁机制：在首次用户交互时自动唤醒 AudioContext。
条目 6：跨端输入抽象（CardSDK.input）
* 逻辑按键：标准虚拟按键集（UP/DOWN/LEFT/RIGHT、A/B/X/Y、START/SELECT），提供 isDown、isJustPressed、isJustReleased、getAxis。
* 归一化指针：getPointer() 返回对齐 640x360 逻辑坐标系的 (x, y, isDown, isJustPressed, isJustReleased)。
* 文本输入：promptText(title, defaultValue?) 异步拉起跨端输入框。
条目 7：虚拟文件系统与跨端存档（CardSDK.fs & CardSDK.storage）
* 卡带只读资源（fs）：exists、readText、readJson。
* 持久化存档（storage）：save、load、remove、keys、clear，按 manifest.id 隔离，PC 写本地文件，Android 写沙盒，iOS 写 IndexedDB。
条目 8：扩展媒体与过场视频（CardSDK.video）
* 视频播放控制：play(assetPath, opts)、stop()、isPlaying()，支持异步等待播放结束或跳过。
* 优雅降级设计约定：遵循“有扩展包则播视频、无扩展包则自动降级”的设计理念。若未挂载包含对应视频的 .extracard 扩展包，play() 将平滑触发降级回调或静默结束，由卡带回退执行点阵动画/立绘静态帧等基础逻辑。
条目 9（可选扩展）：本地双打与托管 P2P 联机（Input playerIndex & CardSDK.net）
* 本地同屏双打：通过 CardSDK.input 的可选 playerIndex 参数（默认 0 为 1P，1 为 2P），支持 PC 键盘与多手柄本地双人同乐。
* 运行器托管 P2P 端口（CardSDK.net）：卡带侧仅保留按需调用的抽象通信端口（isConnected、isHost、localPlayerIndex、send、onMessage、onPeerChange），彻底不触碰外网 API 以守住沙箱安全。底层如何建立连接（如 PC 局域网/虚拟局域网直连、或无服务器 WebRTC 邀请码握手）完全交由 VNESR 运行器与玩家自行处理，配合 CardSDK.rng.setSeed 可实现极低带宽的确定性同步。
条目 10：轻量 2D 物理引擎（CardSDK.physics）
* 零依赖固定步长引擎：VNESR 运行器内置零依赖的固定时间步长（1/60s）2D 物理引擎，卡带无需额外打包第三方物理库，确保卡带体积极小且对 AI 辅助生成代码极度友好。
* 刚体与碰撞特性：支持矩形与圆形刚体（rect/circle bodies）、静态碰撞墙体（static walls）以及触发器（sensors）；完整支持弹性碰撞恢复系数（elastic restitution）、冲量施加（impulses）、碰撞事件回调（collision callbacks）与射线检测（raycasting）。
四、 按条实施路线图
* 阶段 1（契约先行）：完成 card-sdk.d.ts 类型声明与 manifest.json 校验规则（已完成）。
* 阶段 2（解包与生命周期内核）：实现 .card (ZIP) 内存解包器、虚拟资源映射、CardSDK.fs、CardSDK.rng 及主循环调度器。
* 阶段 3（输入与存档层）：实现 CardSDK.input（键鼠 + 触控坐标换算 + 虚拟手柄 UI）与 CardSDK.storage（IndexedDB 默认实现）。
* 阶段 4（WebGL2 渲染引擎）：实现核心 BatchRenderer，打通 CardSDK.gfx、CardSDK.sprite 与 CardSDK.shader 后处理管线。
* 阶段 5（音频引擎）：实现 CardSDK.audio 与 playSynth 程序化音效合成器。
* 阶段 6（工具链与多端套壳）：编写一键打包 .card 的 Node.js CLI 工具，并用 Electron/Tauri 与 Capacitor 分别封装 PC 和 Android 外壳。