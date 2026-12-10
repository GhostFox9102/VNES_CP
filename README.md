# VNES_CP — Virtual NES & Cards Project

[![License](https://img.shields.io/badge/License-AGPL--3.0--only-blue.svg)](LICENSE)
[![Release](https://img.shields.io/github/v/release/GhostFox9102/VNES_CP?include_prereleases)](https://github.com/GhostFox9102/VNES_CP/releases)
[![VNESR_PC](https://img.shields.io/badge/VNESR_PC-Windows%2010%2F11%20x64-0078D6)](https://github.com/GhostFox9102/VNES_CP/releases)

**中文** | **[English](#english)**

---

## 中文

**VNES_CP（Virtual NES & Cards Project，虚拟红白机＆卡带项目）** 是一套围绕「卡带」设计的虚拟主机：游戏被打包成一张 `.card` 文件，插进运行器就能玩。它包含卡带标准与运行时（CardSDK）、Windows 桌面工作台 VNESR_PC、程序化世界生成编辑器 HexGenEditor，以及打包和发布工具。

设计目标是**写一次卡带，到处插卡**：同一张 `.card` 不改代码就能在 PC 桌面端和网页播放器里运行。移动端运行器还在规划中，目前仓库里只有前两者。

项目精神是**新复古主义 × 玩法本质主义**（Just For Fun）：画面是 640×360 的像素画布配 12px 像素字库，省下来的算力全部留给程序化生成和玩法本身。完整宣言见 [MANIFESTO.md](OrigionalGameCards/docs/MANIFESTO.md)。

> 本项目处于 **Alpha** 阶段（当前版本 0.2.0-alpha）：可以正常使用，但接口和卡带格式仍可能调整。文档目前以中文为主。

### 主要组件

| 目录 | 内容 |
| --- | --- |
| `OrigionalGameCards/` | 卡带运行时与 CardSDK v1.0（TypeScript + WebGL2 + Web Audio）、打包工具 `tools/vnes-pack.mjs`、网页播放器 `index.html`、开发文档、示范卡带源码 |
| `VNESR_PC/` | Windows 桌面工作台（Electron）：卡带启动器、开发工作台、本地 MCP Server、局域网联机 |
| `HexGenEditor/` | 程序化世界生成编辑器：节点图、预览、质检，可内嵌进工作台，也可单独运行 |
| `GameCards/` | 成品卡带：《霓虹避弹》及扩展包 |
| `build/` | 发布流水线脚本（出卡带、打安装包、核对、生成说明） |

### 相关仓库

| 仓库 | 说明 |
| --- | --- |
| [VNESR_HTML](https://github.com/GhostFox9102/VNESR_HTML) | 纯网页端播放器：剥离了本仓库开发工作台的全部开发/调试功能（MCP、工作台、HexGenEditor），只留「插卡即玩」，已部署到 [vnesr.ghostfoxdev.top](https://vnesr.ghostfoxdev.top/)，内置《霓虹避弹》可直接试玩 |
| [VNESR_Cards_Collection](https://github.com/GhostFox9102/VNESR_Cards_Collection) | 卡带合集：收录社区创作者的卡带（源码 + 打包产物），Fork + Pull Request 收录 |

同一张 `.card` 卡带在桌面端（VNESR_PC）和网页端（VNESR_HTML）之间通用，无需修改。

### 功能一览

- **卡带运行时**：WebGL2 2D 自动合批与轻量 3D 通道（`CardSDK.gfx3d`）、Rapier2D 物理、Web Audio 合成器与 Chiptune 音序器、确定性随机数、跨端存档、只读虚拟文件系统。
- **`.card` 与 `.extracard`**：主卡带加扩展包（DLC / MOD），通过 Overlay VFS 覆盖合并，靠双向 CID 白名单握手配对；打包时可选 AES-256-GCM 加密。
- **桌面工作台 VNESR_PC**：编译并热重载卡带工程、现代手柄支持（双摇杆、震动，自动识别 Xbox / PlayStation / Switch 布局）、自定义按键映射、本地双人、局域网联机（`CardSDK.net`）、可视化 Chiptune 音轨编辑器、`.vnestheme.json` 主题。
- **AI 协作**：内置 MCP Server（HTTP 与 stdio 两种接入方式）。AI Agent 可以读写卡带工程、热重载、读日志、截图检查画面、导出 `.card`。
- **HexGenEditor**：四条生成管线——2D 俯视、3D 地表、横版动作、3D 体素。蓝图一键落地到卡带的 `assets/maps/*.hexgen.json`，运行时通过 `CardSDK.world` 读取。
- **示范卡带**：《霓虹避弹（Neon Dodge）》，带 CRT 扫描线滤镜、程序化合成音效和本地最高分存档；扩展包《异变飞弹》解锁反弹飞弹和分裂飞弹。

### 直接游玩

不想安装任何东西的话，浏览器直接打开网页版播放器 [vnesr.ghostfoxdev.top](https://vnesr.ghostfoxdev.top/)（[VNESR_HTML](https://github.com/GhostFox9102/VNESR_HTML)；另有 [pages.dev](https://vnesr-html.pages.dev/) 和 [GitHub Pages](https://ghostfox9102.github.io/VNESR_HTML/) 镜像）：内置的《霓虹避弹》可以立即试玩，也支持把 `.card` / `.extracard` 拖进窗口或点「插入卡带」选择文件，键盘、手柄、触屏虚拟手柄都能用，存档和桌面端一样按卡带隔离。

桌面版：

1. 到 [Releases](https://github.com/GhostFox9102/VNES_CP/releases) 下载 `VNESR_PC_Alpha-<版本号>.zip`。
2. 解压后运行安装程序。安装包没有数字签名，Windows 可能提示「已保护你的电脑」，点「更多信息」→「仍要运行」。默认装到 `C:\Program Files\VNESR_PC`，会弹一次管理员确认。
3. 打开 VNESR_PC，点顶部「插入 .card」，同时选中 `neondodge.card` 和 `neondodge_dlc_missiles.extracard`。画面左上角出现「DLC: 反弹 & 分裂飞弹已激活」说明扩展包生效；只插 `neondodge.card` 就是原版。
4. 按键可以在顶部「按键映射」里查看和修改。

更多卡带收录在卡带合集仓库 [VNESR Cards Collection](https://github.com/GhostFox9102/VNESR_Cards_Collection)：从那里下载其他创作者发布的 `.card` / `.extracard`，用同样的方式插入即可游玩。

### 从源码运行

环境要求：Windows 10 / 11（64 位）；Node.js 22 LTS 或更新版本（0.2.0 是在 22.19.0 上验证的）。下面的命令在仓库根目录执行，任何 shell 都可以。

```bash
git clone https://github.com/GhostFox9102/VNES_CP.git
cd VNES_CP

# 三个工程各装一次依赖
npm install --prefix OrigionalGameCards
npm install --prefix HexGenEditor
npm install --prefix VNESR_PC

# 桌面工作台：先构建要内嵌的 HexGenEditor，再编译并启动
npm run build --prefix HexGenEditor
npm run dev --prefix VNESR_PC
```

只试网页播放器的话，装好 `OrigionalGameCards` 的依赖后：

```bash
npm run pack:demo --prefix OrigionalGameCards   # 把示范卡带打包到 OrigionalGameCards/dist/neondodge.card
npm run dev --prefix OrigionalGameCards         # 启动网页播放器，把 dist/neondodge.card 拖进去
```

首次安装时 Electron 的二进制包要从 GitHub 下载。直连慢的话可以先指定镜像（PowerShell）：

```powershell
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
```

### 打出发布用安装包

发布脚本还需要 Python 3 和 PowerShell（Windows 自带）。

```bash
npm run build --prefix HexGenEditor
npm run build --prefix VNESR_PC

# 以下在仓库根目录执行
node build/prep_toolchain.mjs _scratch/electron-builder-cache   # 下载并校验 NSIS 等工具包，只需一次
node build/package_release.mjs                                   # 出卡带 → 打安装包 → 核对 → 归拢到 Output/
```

- `package_release.mjs` 出的是常规的向导式安装包：可选安装目录、默认 `C:\Program Files\VNESR_PC`、指引文档随程序装到安装目录的 `docs` 下。任何一步核对不过都会停下，不会把半成品放进 `Output/`。
- 工具包默认从 npmmirror 和 ghfast.top 两处各下一份互相比对。能直连 GitHub 的环境可以设置环境变量 `VNES_GITHUB_BASE=https://github.com`。
- 只想要一个一键安装包或免安装目录时，在 `VNESR_PC` 里执行 `npm run dist:win`（electron-builder 的默认行为，和发布用的安装包不一样）。

### 做一张自己的卡带

| 你是 | 从这里开始 |
| --- | --- |
| 程序员 | [VNES_C_WIKI.md](OrigionalGameCards/docs/VNES_C_WIKI.md)：Quick Start、坐标系、API 示例、Shader 规范、发布流程 |
| 只要类型声明 | [card-sdk.d.ts](OrigionalGameCards/src/card-sdk.d.ts)：CardSDK v1.0 的类型与 JSDoc |
| 不写代码、靠 AI 对话 | [AI_CARTRIDGE_PROMPT.md](OrigionalGameCards/docs/AI_CARTRIDGE_PROMPT.md)：直接复制给 AI 的系统提示词 |
| 让 AI Agent 直接操作工作台 | [VNESR_MCP_SKILL.md](VNESR_PC/VNESR_MCP_SKILL.md)：MCP 接入方式和 8 个工具 |

一张卡带就是一个目录：`manifest.json`（元数据，`author` 和 `version` 必填）、`game.ts`（入口）、可选的 `assets/`。打包用 `node OrigionalGameCards/tools/vnes-pack.mjs <卡带源码目录> [输出路径]`，加 `--password <密码>` 可以加密。更多资料见下面的文档表。

做好的卡带欢迎收录进合集仓库 [VNESR Cards Collection](https://github.com/GhostFox9102/VNESR_Cards_Collection)：Fork 之后新建一个 `<你的卡带>/` 目录，放入 `sourcecode/`（源码）和 `output/`（打包产物），在它的收录表里登记一行，再提交 Pull Request。

### 文档

| 文档 | 内容 |
| --- | --- |
| [VNES_C_WIKI.md](OrigionalGameCards/docs/VNES_C_WIKI.md) | 开发者 Wiki（CardSDK v1.0） |
| [AI_CARTRIDGE_PROMPT.md](OrigionalGameCards/docs/AI_CARTRIDGE_PROMPT.md) | 一键造卡带：给 AI 的系统提示词 |
| [CardSDK 架构规范文档](OrigionalGameCards/docs/CardSDK%20架构规范文档.md) | 分层设计、`.card` 包规范、实施清单 |
| [VNES_CP_AI游戏开发内存与性能压榨指南](OrigionalGameCards/docs/VNES_CP_AI游戏开发内存与性能压榨指南.md) | 省内存与性能优化技巧 |
| [VNES_CP_2.5D与红白机风格开发灵感指南](OrigionalGameCards/docs/VNES_CP_2.5D与红白机风格开发灵感指南.md) | 2.5D 与复古玩法的设计参考 |
| [MANIFESTO.md](OrigionalGameCards/docs/MANIFESTO.md) | 项目宣言 |
| [VNESR_PC/DEPLOY_GUIDE.md](VNESR_PC/DEPLOY_GUIDE.md) | 部署、打包与排错 |
| [VNESR_PC/VNESR_MCP_SKILL.md](VNESR_PC/VNESR_MCP_SKILL.md) | MCP 连接与卡带开发流程 |
| [VNESR_PC/THEME_GUIDE.md](VNESR_PC/THEME_GUIDE.md) | 主题文件 `.vnestheme.json` 规范 |
| [VNESR_PC/HGE_INTEGRATION_PLAN.md](VNESR_PC/HGE_INTEGRATION_PLAN.md) | HexGenEditor 与工作台的接入方案 |
| [HGE_EMBED_GUIDE.md](HGE_EMBED_GUIDE.md) | 把 HexGenEditor 原样嵌入别的工程的修改指导 |
| [HexGenEditor/Readme_Agent.md](HexGenEditor/Readme_Agent.md) | HexGenEditor 的架构讲解与二次开发指引 |
| [ChangeLog.md](ChangeLog.md) | 更新日志 |

### 许可与商业使用

> 这一节是参考译文，以 [English 部分的对应章节](#license--commercial-use) 为准。

#### 开源许可（AGPL-3.0-only）

本仓库中 **VNES_CP** 的源代码以 **GNU Affero 通用公共许可证第 3 版**授权，**仅限此版本**（SPDX：`AGPL-3.0-only`，不含「或任何更新版本」）。你可以自由地使用、修改、分发本软件，或把它部署为网络服务，前提是遵守 AGPL-3.0 的全部条款（包括公开修改后版本及衍生作品的完整源代码）。详见 [LICENSE](LICENSE)。

#### 商业许可与官方构建

原作者保留对 **VNES_CP** 的完整版权和专有商业分发权。

- 官方预编译的二进制文件、Steam 版本（含 Steamworks 集成和捆绑的官方 `.card` 作品）以及商业专有许可，另行按商业条款分发。
- 如果你希望把 **VNES_CP** 集成到专有的商业产品或服务中，且不履行 AGPL-3.0 的 copyleft 义务，请联系作者（[@GhostFox9102](https://github.com/GhostFox9102)）获取商业许可。

#### 游戏卡带

在 VNES_CP 运行时上运行的卡带（`.card` / `.extracard`）被视为独立作品：运行时以 AGPL-3.0-only 授权，版权持有人不对仅仅运行在其上的卡带主张 AGPL 义务。你可以在卡带的 `manifest.json` 里自由声明自己的许可。

### 参与贡献

见 [CONTRIBUTING.md](CONTRIBUTING.md)。提交 Pull Request 前请阅读其中的贡献者许可协议（CLA）：为了让本项目能同时以开源和商业两种方式发布，合入的贡献需要授予维护者商业再许可的权利。

### 第三方组件与声明

- 随程序分发的第三方库、构建工具和内置字体的许可全文见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- 内置像素字体是 [Fusion Pixel Font](https://github.com/TakWolf/fusion-pixel-font)（SIL Open Font License 1.1）。
- **免责声明**：VNES_CP 仅提供卡带标准规范、运行器和开发工具链。个人或团队在使用 AI 辅助开发制作 `.card` / `.extracard` 时，须自行审核所生成或引入的代码与美术音频资源的合法性及开源协议合规性；本项目不对使用过程中违规拷贝他人受版权保护的代码或素材承担责任。
- VNES_CP 是独立的开源项目，与 Nintendo 没有关联，也未获其背书。

---

## English

**VNES_CP (Virtual NES & Cards Project)** is a virtual console built around cartridges: a game is packaged as a single `.card` file that you plug into a runner and play. It consists of the cartridge standard and runtime (CardSDK), the Windows desktop workbench VNESR_PC, the procedural world editor HexGenEditor, and the packaging and release tooling.

The design goal is **write a card once, plug it in anywhere**: the same `.card` runs unmodified in the desktop runner and in the web player. A mobile runner is planned; only the first two exist today.

The spirit of the project is **neo-retroism × ludic essentialism** (Just For Fun): a 640×360 pixel canvas, a 12px pixel font, and every spare cycle left to procedural generation and the gameplay itself. Read the full [manifesto](OrigionalGameCards/docs/MANIFESTO.md) (in Chinese).

> VNES_CP is in **alpha** (currently 0.2.0-alpha): it works, but interfaces and the cartridge format may still change. Documentation is mostly written in Chinese.

### Components

| Directory | What it holds |
| --- | --- |
| `OrigionalGameCards/` | The cartridge runtime and CardSDK v1.0 (TypeScript + WebGL2 + Web Audio), the `tools/vnes-pack.mjs` packer, the `index.html` web player, developer docs, and the demo card source |
| `VNESR_PC/` | The Windows desktop workbench (Electron): cartridge launcher, development workbench, local MCP server, LAN multiplayer |
| `HexGenEditor/` | The procedural world editor: node graph, preview and quality checks; embeds into the workbench or runs on its own |
| `GameCards/` | Finished cards: Neon Dodge and its expansion pack |
| `build/` | The release pipeline (build cards, package the installer, verify, write the notes) |

### Related repositories

| Repository | What it is |
| --- | --- |
| [VNESR_HTML](https://github.com/GhostFox9102/VNESR_HTML) | The player-only web app: all development and debugging features of this repository's workbench (MCP, workbench, HexGenEditor) are stripped out, leaving "insert card and play". Deployed at [vnesr.ghostfoxdev.top](https://vnesr.ghostfoxdev.top/) with the demo card built in |
| [VNESR_Cards_Collection](https://github.com/GhostFox9102/VNESR_Cards_Collection) | The card collection: cards by community creators (source and packed output), accepted by fork + pull request |

The same `.card` file runs unmodified on the desktop runner (VNESR_PC) and in the web player (VNESR_HTML).

### Features

- **Cartridge runtime**: WebGL2 2D auto-batching with a lightweight 3D channel (`CardSDK.gfx3d`), Rapier2D physics, a Web Audio synthesizer and chiptune sequencer, deterministic RNG, cross-platform saves, and a read-only virtual file system.
- **`.card` and `.extracard`**: a main card plus expansion packs (DLC / mods), merged through an overlay VFS and paired by a two-way CID whitelist handshake; optional AES-256-GCM encryption at packing time.
- **VNESR_PC workbench**: compile and hot-reload card projects, modern gamepad support (two sticks, rumble, Xbox / PlayStation / Switch layouts detected automatically), remappable controls, local two-player, LAN multiplayer (`CardSDK.net`), a visual chiptune track editor, and `.vnestheme.json` themes.
- **AI assistance**: a built-in MCP server (HTTP and stdio). An AI agent can read and write card projects, hot-reload, read logs, take screenshots to check the screen, and export `.card` files.
- **HexGenEditor**: four generation pipelines — 2D top-down, 3D surface, side-scrolling, 3D voxel. Blueprints land in a card's `assets/maps/*.hexgen.json` and are read at runtime through `CardSDK.world`.
- **Demo card**: *Neon Dodge*, with a CRT scanline filter, procedurally synthesized sound and a local high score; the *Missiles* expansion adds bouncing and splitting missiles.

### Play it

If you would rather not install anything, open the web player at [vnesr.ghostfoxdev.top](https://vnesr.ghostfoxdev.top/) ([VNESR_HTML](https://github.com/GhostFox9102/VNESR_HTML); mirrors on [pages.dev](https://vnesr-html.pages.dev/) and [GitHub Pages](https://ghostfox9102.github.io/VNESR_HTML/)): the built-in Neon Dodge demo runs immediately, and you can drag your own `.card` / `.extracard` files into the window or pick them via the insert button. Keyboard, gamepad and touch controls all work, and saves are isolated per card just like on the desktop.

Desktop version:

1. Download `VNESR_PC_Alpha-<version>.zip` from [Releases](https://github.com/GhostFox9102/VNES_CP/releases).
2. Unzip it and run the installer. The installer is not digitally signed, so Windows may show “Windows protected your PC” — click **More info → Run anyway**. The default location is `C:\Program Files\VNESR_PC`, which triggers one administrator prompt.
3. Start VNESR_PC, click **插入 .card** (Insert .card) in the top bar and select both `neondodge.card` and `neondodge_dlc_missiles.extracard`. The green line “DLC: 反弹 & 分裂飞弹已激活” in the top-left corner of the screen means the expansion is active; insert `neondodge.card` alone for the original game.
4. Controls can be reviewed and remapped under **按键映射** (Key mapping) in the top bar.

More cards are collected in the companion repository [VNESR Cards Collection](https://github.com/GhostFox9102/VNESR_Cards_Collection): download `.card` / `.extracard` files made by other creators there and insert them the same way.

### Run from source

Requirements: Windows 10 / 11 (64-bit); Node.js 22 LTS or newer (0.2.0 was verified on 22.19.0). Run the commands below from the repository root; they work in any shell.

```bash
git clone https://github.com/GhostFox9102/VNES_CP.git
cd VNES_CP

# Install the dependencies of all three projects
npm install --prefix OrigionalGameCards
npm install --prefix HexGenEditor
npm install --prefix VNESR_PC

# Desktop workbench: build the embedded HexGenEditor first, then compile and start
npm run build --prefix HexGenEditor
npm run dev --prefix VNESR_PC
```

To try only the web player, after installing the dependencies of `OrigionalGameCards`:

```bash
npm run pack:demo --prefix OrigionalGameCards   # Packs the demo card to OrigionalGameCards/dist/neondodge.card
npm run dev --prefix OrigionalGameCards         # Starts the web player; drop dist/neondodge.card onto it
```

The first install downloads the Electron binary from GitHub. If that is slow from where you are, point it at a mirror first (PowerShell):

```powershell
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
```

### Build the release installer

The release scripts additionally need Python 3 and PowerShell (included in Windows).

```bash
npm run build --prefix HexGenEditor
npm run build --prefix VNESR_PC

# From the repository root
node build/prep_toolchain.mjs _scratch/electron-builder-cache   # Downloads and verifies the NSIS toolchain; once is enough
node build/package_release.mjs                                   # Cards → installer → verification → collected into Output/
```

- `package_release.mjs` produces a regular setup wizard: the install directory can be changed, it defaults to `C:\Program Files\VNESR_PC`, and the guides are installed into the `docs` folder next to the program. If any verification step fails, it stops and nothing is placed into `Output/`.
- The toolchain is downloaded from two mirrors (npmmirror and ghfast.top) and the two copies are compared. Where GitHub is reachable directly, set `VNES_GITHUB_BASE=https://github.com`.
- For a plain one-click installer or an unpacked portable folder, run `npm run dist:win` inside `VNESR_PC` (electron-builder’s defaults; not the same as the released installer).

### Make your own card

| You are | Start here |
| --- | --- |
| A programmer | [VNES_C_WIKI.md](OrigionalGameCards/docs/VNES_C_WIKI.md): Quick Start, coordinate system, API examples, shader rules, release flow |
| After the type declarations | [card-sdk.d.ts](OrigionalGameCards/src/card-sdk.d.ts): the CardSDK v1.0 types with JSDoc |
| A creator who talks to an AI | [AI_CARTRIDGE_PROMPT.md](OrigionalGameCards/docs/AI_CARTRIDGE_PROMPT.md): a system prompt you can copy as is |
| Wiring an AI agent to the workbench | [VNESR_MCP_SKILL.md](VNESR_PC/VNESR_MCP_SKILL.md): how to connect over MCP and the 8 tools |

A card is a directory: `manifest.json` (metadata; `author` and `version` are required), `game.ts` (the entry point) and an optional `assets/` folder. Pack it with `node OrigionalGameCards/tools/vnes-pack.mjs <card source directory> [output path]`; add `--password <password>` to encrypt it. The table below lists the rest of the documentation.

Finished cards are welcome in the collection repository [VNESR Cards Collection](https://github.com/GhostFox9102/VNESR_Cards_Collection): fork it, add a `<your-card>/` directory with `sourcecode/` and `output/`, register a row in its index table, and open a pull request.

### Documentation

The documents are written in Chinese.

| Document | Contents |
| --- | --- |
| [VNES_C_WIKI.md](OrigionalGameCards/docs/VNES_C_WIKI.md) | Developer wiki (CardSDK v1.0) |
| [AI_CARTRIDGE_PROMPT.md](OrigionalGameCards/docs/AI_CARTRIDGE_PROMPT.md) | System prompt for making a card with an AI |
| [CardSDK 架构规范文档](OrigionalGameCards/docs/CardSDK%20架构规范文档.md) | Layered architecture, the `.card` package specification, implementation checklist |
| [VNES_CP_AI游戏开发内存与性能压榨指南](OrigionalGameCards/docs/VNES_CP_AI游戏开发内存与性能压榨指南.md) | Memory-saving and performance techniques |
| [VNES_CP_2.5D与红白机风格开发灵感指南](OrigionalGameCards/docs/VNES_CP_2.5D与红白机风格开发灵感指南.md) | Design reference: 2.5D and retro styles |
| [MANIFESTO.md](OrigionalGameCards/docs/MANIFESTO.md) | The project manifesto |
| [VNESR_PC/DEPLOY_GUIDE.md](VNESR_PC/DEPLOY_GUIDE.md) | Deployment, packaging and troubleshooting |
| [VNESR_PC/VNESR_MCP_SKILL.md](VNESR_PC/VNESR_MCP_SKILL.md) | Connecting over MCP and the card development loop |
| [VNESR_PC/THEME_GUIDE.md](VNESR_PC/THEME_GUIDE.md) | The `.vnestheme.json` theme format |
| [VNESR_PC/HGE_INTEGRATION_PLAN.md](VNESR_PC/HGE_INTEGRATION_PLAN.md) | How HexGenEditor is wired into the workbench |
| [HGE_EMBED_GUIDE.md](HGE_EMBED_GUIDE.md) | Guide for embedding HexGenEditor unchanged into another project |
| [HexGenEditor/Readme_Agent.md](HexGenEditor/Readme_Agent.md) | HexGenEditor architecture and extension notes |
| [ChangeLog.md](ChangeLog.md) | Changelog |

### License & Commercial Use

#### Open Source License (AGPL-3.0-only)

The source code of **VNES_CP** in this repository is licensed under the **GNU Affero General Public License, version 3.0 only** (SPDX: `AGPL-3.0-only`). You are free to use, modify, and distribute this software, or deploy it as a network service, provided that you comply with all terms of the AGPL-3.0 (including disclosing the complete source code of any modified or derivative works). See the [LICENSE](LICENSE) file for details.

#### Commercial License & Official Builds

The original author retains full copyright and proprietary commercial distribution rights to **VNES_CP**.

- Official pre-built binaries, Steam editions (including Steamworks integrations and bundled official `.card` titles), and commercial proprietary licenses are distributed separately under commercial terms.
- If you wish to integrate **VNES_CP** into a proprietary commercial product or service without complying with the copyleft obligations of AGPL-3.0, please contact the author ([@GhostFox9102](https://github.com/GhostFox9102)) to obtain a Commercial License.

#### Game cards

Cards (`.card` / `.extracard`) that run on the VNES_CP runtime are treated as separate works: the runtime is licensed under AGPL-3.0-only, and the copyright holder does not claim AGPL obligations for cards that merely run on it. You are free to state your own license for your cards in their `manifest.json`.

### Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Before you open a pull request, please read the Contributor License Agreement (CLA) there: so that VNES_CP can be released both as open source and commercially, merged contributions need to grant the maintainer the right to relicense them commercially.

### Third-party components and notices

- The full licenses of the third-party libraries, build tools and bundled fonts are collected in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- The built-in pixel font is [Fusion Pixel Font](https://github.com/TakWolf/fusion-pixel-font) (SIL Open Font License 1.1).
- **Disclaimer**: VNES_CP provides only the cartridge specification, runners and development tooling. When making `.card` / `.extracard` files with AI assistance, individuals and teams are responsible for checking the legality and license compliance of the code, art and audio they generate or bring in. The project is not responsible for copies of third-party code or assets made in violation of their copyrights.
- VNES_CP is an independent open-source project. It is not affiliated with, or endorsed by, Nintendo.
