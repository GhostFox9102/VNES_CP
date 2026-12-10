Virtual NES & Cards Project (VNES_CP)
虚拟红白机＆卡带项目 —— 一套基于 WebGL2 + Web Audio + ZIP(.card) 的跨端游戏卡带标准与运行时适配器，现已同时支持 2D 自动合批与轻量复古 3D 低模/体素通道（CardSDK.gfx3d）。
核心目标：一次编写 .card 卡带，零修改运行于 PC（Electron/Tauri）、Android（Capacitor）与 iOS（HTTPS PWA）。
播放器（index.html）现已支持同时挂载 .card 主卡带与多个 .extracard 扩展/DLC/MOD 资源包，并通过 Overlay VFS 实现文件覆盖合并机制。
项目精神：新复古主义 × 玩法本质主义（Just For Fun）
在 AR/VR 与脑机接口尚未真正普及之前，平面硬件上的基础玩法原型已接近穷举极限。与其陷入写实美术与渲染拟真的无尽内卷，VNES_CP 选择以新复古主义（Neo-Retroism）为路径——结合现代 AI 辅助开发、高性能 PC/手机算力与红白机时代的像素美学及性能压榨思路，践行玩法本质主义（Just For Fun），让创作者回归最初的初衷：表达创意，讲述故事，纯粹好玩。完整宣言见 docs/MANIFESTO.md。


________________


文档入口导航（按角色选择）




你的身份
	推荐入口文档
	说明
	项目精神宣言
	docs/MANIFESTO.md
	新复古主义 × 玩法本质主义：VNES_CP 的立项初衷与价值观
	人类游戏程序员
	docs/VNES_C_WIKI.md
	VNES & C 开发者 Wiki：Quick Start、坐标系、API 实战示例、Shader 规范与发布流程
	类型契约直查
	src/card-sdk.d.ts
	完整的 CardSDK v1.0 TypeScript 类型声明与 JSDoc
	零代码 AI 创作者
	docs/AI_CARTRIDGE_PROMPT.md
	一键复制给 AI 的造卡带系统提示词
	性能与省内存技巧
	docs/VNES_CP_AI游戏开发内存与性能压榨指南.md
	从红白机到现代独立游戏的优化黑科技与 AI 提示词模板
	2.5D 与复古设计灵感
	docs/VNES_CP_2.5D与红白机风格开发灵感指南.md
	等距 2.5D、Raycasting、Mode 7、HD-2D 及红白机经典演出/手感案例（人/AI 共读）
	系统架构总览


主题皮肤设计
	../VNESR_PC/THEME_GUIDE.md
	.vnestheme.json 声明式主题规范与 AI 生成提示词
	

	docs/CardSDK 架构规范文档
	总体分层设计、.card 包规范与 6 阶段实施清单
	

________________


工程目录结构



VNES_CP/OrigionalGameCards/
├── docs/                   # 开发者 Wiki、AI 提示词、优化指南与架构文档
├── src/                    # 运行时核心引擎 (TypeScript + WebGL2 + Web Audio)
│   ├── card-sdk.d.ts       # CardSDK v1.0 标准契约
│   ├── vnes-loader.ts      # .card(ZIP) 内存解包、manifest 校验与 CardSDK.fs
│   ├── vnes-rng.ts         # 确定性种子随机数 (FNV-1a + Mulberry32)
│   ├── vnes-runtime.ts     # 独立主循环调度器
│   ├── vnes-input.ts       # 键鼠、手柄、640x360 指针映射与移动端虚拟手柄
│   ├── vnes-storage.ts     # IndexedDB 与 NativeStorageBridge 跨端隔离存档


│   ├── vnes-physics.ts     # Rapier2D (Wasm/Apache-2.0) 物理引擎
│   ├── vnes-hexgen.ts      # CardSDK.world 转换器与 P1~P4 适配层
│   ├── vnes-hexgen-kernel.mjs # 从 HexGenEditor 抽离的 37 算子纯数学内核


│   ├── vnes-renderer.ts    # WebGL2 自动合批渲染器、轻量 3D 通道(gfx3d)与后处理管线
│   ├── vnes-audio.ts       # 多轨 SFX、流式 BGM 与程序化合成器


│   ├── vnes-video.ts       # 过场视频层与播完即释内存管理 (CardSDK.video)
│   └── vnes-player.ts      # 控制台总装引擎


├── assets/fonts/           # 内置开源像素字库配置 (Fusion Pixel Font 12px)
├── tools/
│   └── vnes-pack.mjs       # 卡带静态安检 + esbuild + fflate 一键制卡 CLI
├── demo/                   # 示范卡带源码《霓虹避弹》
│   ├── manifest.json
│   └── game.ts
├── index.html              # 跨端网页播放器（含「粘贴代码试玩」开发模式）
├── package.json
├── tsconfig.json
└── vite.config.ts
注：VNES_CP/ 下包含以下 4 个工程与资源目录：
• OrigionalGameCards/：卡带 SDK、运行时核心、工具链与示范源码总目录
• GameCards/：实际开发完成的 .card 游戏卡带存放目录
• VNESR_PC/：包含 Electron Runner、Dev Workbench UI 以及本地 MCP Server（http://127.0.0.1:3900/mcp，支持 vnesr_capture_screenshot 视觉审查与 vnesr_list_hexgen_blueprints MCP 工具）；内置 HexGenEditor 世界编辑器标签页，支持蓝图一键导出至 assets/maps/；支持完整 16 键现代手柄（双摇杆、L1/R1/L2/R2/L3/R3、Xbox/PlayStation/Switch 自动识别、双马达震动）；支持本地双人设备路由（P1 手柄 + P2 手柄、P1 键盘 + P2 手柄、P1 手柄 + P2 键盘）与自定义按键映射；支持局域网/P2P 联机开房（CardSDK.net）；内置声明式 .vnestheme.json 主题系统（详见 VNESR_PC/THEME_GUIDE.md），并支持卡带内嵌限量限定主题包（assets/vnesr-theme.json）
• VNESR_PE/：待开发的适配移动端（PE）环境的运行器工程


________________


快速启动
# 1. 安装依赖
npm install


# 2. 打包示范卡带到 dist/neondodge.card
npm run pack:demo


# 3. 启动本地网页播放器，拖入 dist/neondodge.card 即可游玩
npm run dev

________________


免责声明（Disclaimer）
VNES_CP（Virtual NES & Cards Project）仅提供卡带标准规范、跨端运行器与开发工具链。个人或团队在使用 AI 辅助开发制作 .card / .extracard 时，须自行审核所生成或引入的代码与美术音频资源的合法性及开源协议（license）合规性；本项目不对个人使用 AI 辅助开发过程中违规拷贝、复制他人受版权保护的代码或素材承担任何责任。