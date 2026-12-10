VNESR_PC 部署、打包与排错指南（Windows）
本指南面向初次在本地 Windows 电脑部署 VNESR_PC 的开发者与创作者，按步骤复制执行即可完成环境搭建、调试运行与 .exe 打包。


一、 环境与目录准备
1. 基础环境要求
操作系统：Windows 10 / Windows 11（64 位）
Node.js：18.0+（推荐安装 Node.js 20 LTS，安装完成后可在终端运行 node -v 确认）
2. 本地目录对齐（关键）
从云端下载工程后，请确保本地目录保持如下同级结构（名称不要改）：

VNES_CP/
├── OrigionalGameCards/        # 必须：卡带核心运行时与 SDK
├── GameCards/                 # 必须：存放成品 .card 卡带
├── VNESR_PC/                  # 必须：PC 桌面端工程
└── HexGen/
    └── HexGenEditor/          # 可选：若要在工作台内嵌 HGE 编辑器则放置


二、 网络与镜像加速（国内环境推荐先执行）
首次安装需要下载 electron 二进制包，若直连 GitHub / npm 官方源较慢，建议先在终端配置镜像加速（以 PowerShell 为例）：

# 1. 设置 npm 国内镜像
npm config set registry https://registry.npmmirror.com

# 2. 设置 Electron 二进制下载镜像（当前终端有效）
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"

(若使用 CMD 命令行，第 2 句改为 set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/)


三、 安装依赖与可选资源
1. 安装两个核心目录的依赖
# 进入卡带核心目录安装依赖（含 fflate、Rapier2D）
cd VNES_CP/OrigionalGameCards
npm install

# 进入 PC 运行器目录安装依赖（含 Electron、Vite、MCP SDK）
cd ../VNESR_PC
npm install
2. （可选）放入内置 12px 像素字库
按照 OrigionalGameCards/assets/FONT_SETUP.md 的说明，下载开源的 fusion-pixel-12px-proportional-zh_hans.woff2，重命名为 fusion-pixel-12px.woff2，放入： VNES_CP/OrigionalGameCards/assets/fonts/fusion-pixel-12px.woff2
如果不放，程序会自动回退到系统默认字体，不影响正常启动。
3. （可选）构建内嵌 HGE 世界编辑器
如果你需要使用顶部「HGE 编辑器」标签页，先在 HexGenEditor 目录构建静态产物。HexGenEditor 源码放在 VNES_CP/HexGenEditor/（和 VNESR_PC 同级）；放在 VNES_CP/HexGen/HexGenEditor/ 的话开发模式也能找到，但打包配置按前一种位置写：


cd VNES_CP/HexGenEditor
npm install
npm run build


四、 启动调试与打出独立 .exe
在 VNES_CP/VNESR_PC 目录下执行：
方式 A：本地开发启动
npm run dev

该命令会自动编译 TypeScript（main.ts / preload.ts）并用 Vite 打包前端工作台（dist-renderer/），随后弹出 VNESR_PC 桌面窗口。
方式 B：打包独立 Windows .exe
npm run dist:win

打包完成后，打开 VNES_CP/VNESR_PC/dist/ 目录，你会看到两个产物：

VNESR_PC Setup <版本号>.exe（例如 VNESR_PC Setup 0.2.0-alpha.exe）：标准 Windows 安装包。
win-unpacked/VNESR_PC.exe：免安装绿色版，整个文件夹发给别人，双击 .exe 即可直接打开运行。

打包态路径说明：通过 .exe 启动时，MCP 导出卡带默认保存到用户的 文档\VNES_CP\GameCards\ 目录，本地游戏存档保存在系统 AppData\Roaming\vnesr-pc\saves\。安装包会一并带上内嵌的 HGE 编辑器（打包配置把 HexGenEditor/dist 复制到安装目录的 resources/hge）；打包前要先按第三节第 3 步构建 HexGenEditor，没构建的话安装包照样能打出来，只是不含编辑器。


五、 MCP 与 P2P 联机配置
1. 本地 AI Agent 连接 MCP（默认端口 3900）
启动 VNESR_PC 后，确保顶部绿色胶囊显示 MCP 在线: http://127.0.0.1:3900/mcp。
点击该绿色按钮打开 MCP 配置弹窗：
Cursor / Windsurf / 新版 CLI：点击 「复制 AI 自动配置 Skill」 直接发给 AI，或配置 HTTP URL http://127.0.0.1:3900/mcp。
Claude Desktop 等仅支持 stdio 的客户端：点击 「导出 MCP 配置文件 (.json)」，把生成的带有本机真实路径的 mcp-stdio-bridge.mjs 配置贴入客户端即可。
2. P2P / 局域网联机（默认端口 3901）
房主点击顶部 「联机」 → 「创建房间 (房主 1P)」。
防火墙提示：首次建房时若 Windows 弹出安全警报，请勾选并点击 「允许访问」，放行 3901 端口。
同局域网好友直接输入房主显示的 IP:3901 即可加入；异地玩家配合 ZeroTier / Tailscale 等虚拟局域网软件填虚拟 IP 即可直连。


六、 常见问题快速排查
| 现象 | 原因 | 解决方法 |
| npm install 卡在 node install.js | Electron 二进制包直连下载超时 | 执行第二步的 $env:ELECTRON_MIRROR=... 后删除 node_modules 重装 |
| 启动后白屏或报找不到 dist-renderer | 直接用 electron . 启动而未先编译 | 改用 npm run dev 或先运行 npm run build |
| 报错找不到 fflate 或 rapier2d | 忘记在 OrigionalGameCards/ 装依赖 | 进入 OrigionalGameCards/ 执行一次 npm install |
| 导出卡带被拦截提示缺少字段 | 触发了 author 或 version 硬约束 | 在卡带 manifest.json 补全非空 "author" 和 "version": "1.0.0" |
| 「HGE 编辑器」显示未检测到产物 | HexGenEditor 尚未执行构建 | 进入 HexGenEditor/ 运行 npm run build，或直接使用「导入 HGE JSON 落地」 |
