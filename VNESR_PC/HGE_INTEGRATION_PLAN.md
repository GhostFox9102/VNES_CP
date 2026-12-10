HexGenEditor 合并进 VNESR_PC 开发规划（一核四线接入方案）
总体定位
HexGenEditor 编辑器端（保留 Three.js 预览）：作为 VNESR_PC 开发工作台的内置「世界编辑器」视图，让创作者可视化捏节点图、看 3D 预览、跑 Quality Gate 质检，一键把 JSON IR 蓝图落地到当前卡带的 assets/maps/*.hexgen.json。
.card 游戏运行端（CardSDK.world）：从 HexGenEditor/src/main.js 抽离出无 DOM、无 Three.js 的纯数学求值内核放进 OrigionalGameCards/src/vnes-hexgen.ts，并直接对接 CardSDK.sprite（2D 烘焙纹理）与 CardSDK.gfx3d（3D 地表网格与体素剔除网格）。


四阶段实施路线
阶段 H1：契约定义与转换底座（已完成）
在 src/card-sdk.d.ts 新增第 11 节 WorldAPI（CardSDK.world），统一覆盖 P1（2D 俯视）、P2（3D 地表）、P3（横版闯关）与 P4（3D 体素）。
搭建 src/vnes-hexgen.ts，实现确定性哈希（hashStringToHex64、extractHexSlice、splitMix32、hash2D）与 bakeBiomeTexture / buildTerrainMesh / buildVoxelMesh 一键渲染转换器。
阶段 H2：抽离 HexGenEditor/src/main.js 完整 P1~P4 求值内核（已完成）
已抽离纯净内核模块 vnes-hexgen-kernel.mjs（包含 37 个算子与 Quality Gate 机制），已通过 Node.js 独立验证，并已无缝接入并贯通至 vnes-hexgen.ts。
阶段 H3：VNESR_PC 内嵌 HGE 编辑器视图与一键落地（已完成）
在 VNESR_PC/workbench.html、preload.ts 与 main.ts 中现已支持 HGE 视图切换（独立 <iframe> 加载 HGE 构建产物，WebGL 上下文完全隔离）。
HexGenEditor 本体一行不改：工作台用 iframe 内嵌它的构建产物，「一键落地」时直接驱动 HGE 自己的「导出」弹窗读出配方 JSON，再经 Electron IPC（vnesr:save-hexgen-blueprint）保存到卡带工程的 assets/maps/*.hexgen.json；「载入到 HGE」走 HGE 自己的「导入」逻辑。vnesr_list_hexgen_blueprints MCP 工具按 HGE 的真实字段（in / s / r / n / w）返回蓝图清单。
阶段 H4：MCP 联动、四管线接入示例与全端对齐（已完成）
在 VNESR_PC/main.ts 扩展 MCP 能力，让本地 AI Agent 读取 HGE 导出的蓝图并自动生成 P1/P2/P3/P4 对应游戏逻辑与热重载。
vnes-loader.ts（data: URI passthrough for bakeBiomeTexture）、VNES_C_WIKI.md（3.9 CardSDK.world P1~P4 examples）、AI_CARTRIDGE_PROMPT.md 与 README.md 均已完成更新与同步对齐。