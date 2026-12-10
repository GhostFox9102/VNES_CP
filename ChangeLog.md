# VNES_CP 更新日志（ChangeLog）

## v0.2.0_alpha (2026-12-09)

### 重点更新：HexGenEditor 完整合并与工作台深度集成

- **完整合并 `HexGenEditor` 至 `VNES_CP/HexGenEditor/`**
  - 以原生非文档格式合入全部源码与工程配置（`index.html`、`src/main.js`、`src/styles.css`、`package.json`、`vite.config.js`、`tailwind.config.js`、`postcss.config.js`、`Readme_Agent.md`），保持「一核四线」（P1 2D 俯视、P2 3D 地表、P3 横版动作、P4 真 3D 体素）与 `OrigionalGameCards/src/vnes-hexgen-kernel.mjs`（37 算子内核）逐字一致。
- **VNESR_PC 工作台 HGE 编辑器全流程打通（`VNESR_PC/workbench.html`）**
  - `#hge-panel` 改为 `position: fixed; inset: 0; z-index: 60` 全屏视图，获得与独立运行一致的编辑空间。
  - 面板标题栏新增状态提示、工程蓝图下拉框（`assets/maps/*.hexgen.json`）、`载入到 HGE` 与 `返回游戏画布` 按钮。
  - `从当前 HGE 一键落地` 改为直接驱动 HGE 同源导出弹窗读取配方 JSON 并落盘；`载入到 HGE` 自动切换对应 P1–P4 管线并走 HGE 原生导入逻辑。
- **MCP 与桌面端打包修复（`VNESR_PC/main.ts`、`VNESR_PC/package.json`）**
  - `vnesr_list_hexgen_blueprints` MCP 工具改为读取 HGE 真实紧凑字段（`in` / `s` / `r` / `n` / `w`）。
  - `package.json` 的 `extraResources` 新增 `../HexGenEditor/dist` → `hge` 映射，安装包自带内置 HGE 编辑器。
  - `package.json` 的 `build` 配置新增 `"asar": false`，修复安装版（`.exe`）中 `esbuild` 无法定位自身二进制导致「编译并热重载」及对应 MCP 工具失效的问题。
- **文档与版本标识同步**
  - 同步更新 `VNESR_PC/DEPLOY_GUIDE.md` 与 `VNESR_PC/HGE_INTEGRATION_PLAN.md`。
  - 窗口标题栏与工作台顶部栏版本号升级为 `v0.2.0_alpha`（`package.json` 版本号更新为 `0.2.0-alpha`）。

---

## v0.1.1_alpha (2026-12-09)

### 稳定性修复与文档完善

- **全量修复 26 项代码缺陷（69 处补丁）**
  - 修复 `VNESR_PC/workbench.html` 键位映射表方向反转导致的键盘失效问题，并支持旧存档自动清理。
  - 对齐 Chiptune 波形音轨（`ChipTrackData` / `.vnesbgm.json`）在音轨编辑器与 `vnes-audio.ts` 调度器中的格式、音名解析、包络与循环边界。
  - 加固 `VNESR_PC/main.ts`：存档文件名无损百分号编解码、写入子目录自动建父目录、MCP/局域网端口占用捕获与真实在线状态反馈、渲染进程禁止外部跳转与弹窗、`Content-Security-Policy` 限制外网请求。
  - 修复局域网联机房主断开时的客户端状态同步与 TCP UTF-8 分包解码；修复卡带挂载取消竞态、`vnes-renderer.ts` 字体资源释放、日志重复折叠及 `.extracard.zip` 识别。
- **文档与版本标识**
  - 在 `AI_CARTRIDGE_PROMPT.md` 与 `VNES_C_WIKI.md` 中补充 Chiptune 波形音轨规范与双向白名单握手说明。
  - 窗口标题与顶部栏新增 `v0.1.1_alpha` 版本标识。

---

## v0.1.0_alpha (2026-12-08)

### 初始 Alpha 版本

- **卡带核心运行时（`OrigionalGameCards/`）**：实现 `CardSDK v1.0`（WebGL2 2D/3D 渲染、Rapier2D 物理、WebAudio 合成器与 Chiptune 音序器、虚拟只读 VFS 与 `.extracard` Overlay 覆盖、双向 CID + 语义化版本白名单握手、`.card` 打包与 AES-256-GCM 加密）。
- **桌面工作台（`VNESR_PC/`）**：实现 Electron 卡带运行器、本地 HTTP/stdio MCP Server、局域网联机、可视化 Chiptune 音轨编辑器、`.vnestheme.json` 主题系统及双端调试工具链。
