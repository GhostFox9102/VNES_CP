# Readme_Agent.md — HEX-GEN 项目架构讲解与 Bilibili Toy 部署指南

> 本文档面向 **AI Coding Agent** 与开发者，用于快速理解本项目的设计逻辑、代码结构、二次开发规范及 **Bilibili Toy** 平台打包部署注意事项。

---

## 1. 项目概述（Project Overview）

**HEX-GEN** 是一款 **2D 俯视角程序化世界生成器 + 蓝图构筑解谜游戏**（基于 Vite + Tailwind CSS + 原生 Canvas 2D，无外部运行时 CDN 依赖）。

### 核心玩法与特性
1. **双段式确定性种子**：支持任意字符 `INPUT`（中文、Emoji、颜文字等）通过 UTF-8 字节双路 FNV-1a + SplitMix32 雪崩哈希生成 64-bit `HEX` 主种子，再由 `HexSlice` 按 4-bit / 8-bit 切片喂给节点图。
2. **28 个 V1/V2 算子体系（`OP_DEFS`）**：
   - **输入（2）**：`HexSlice`、`CoordGrid`
   - **SeedOps（4，高算力方案 A）**：`SeedMix`、`SeedCombine`、`SeedFork`、`SeedToScalar`
   - **生成器（5）**：`SimplexFBM`、`Voronoi`、`TrigWave`、`Gradient`、`RidgedNoise`
   - **滤波器（6）**：`DomainWarp`、`Terrace`、`ClampRemap`、`SplineCurve`、`SmoothBlur`、`SlopeMask`
   - **混合（2）**：`MathOp`、`MaskBlend`
   - **物理模拟（2）**：`ThermalErosion`、`HydraulicErosion`
   - **地表生态（5）**：`RiverCarver`、`PoissonScatter`、`ResourceSimple`（16 算力，内置群系与避坡算法，接上地形自动生成 RA/泰伯利亚风格矿石池 + 2 字节 `0~9999` 储量）、`ResourceFull`（5 算力省预算神器，无内置兜底，必须由玩家连入 `BaseField + Seed` 与上下限/遮罩约束才产出）、`RoadNetwork`（支持「海上航道」开关：关闭时纯陆地寻路，开启后跨海寻路并以白色虚线渲染海上航道）；**水体资源规则**：`ResourceSimple`/`ResourceFull` 均允许海洋与湖泊参与刷出，但水体仅刷肉类（渔猎）与矿物（海底矿脉），不刷木材，且受水体影响出率为 `0.8×`
   - **输出（2）**：`BiomeMapper`、`WorldOutput`
3. **工程化限制与真实字节统计**：
   - 每个节点拥有 `cost`（算力消耗）与真实 `codeBytes`（构建时对 `eval.toString()` 统计 UTF-8 字节数，同类算子复用只计一次代码体积）+ 序列化 JSON 实例字节。
4. **双模式与 100 种子防作弊跑分**：
   - **默认启动为「闯关模式」**（8 个递进关卡覆盖全部 28 个 V1/V2 算子教程，含算力上限、算子解锁、机制前置校验 `requiredAnyOf` 与可折叠「过关小贴士」，进度保存在 `localStorage` 的 `hexgen_max_level`）。
   - **可随时切换「自由挑战」**（全 28 算子解锁，算力上限 100，内置 4 套预设）。
   - **100 种子批量评估**：按「海陆适中度 25% + 主大陆连通度 30% + 地形与海岸复杂度（含二阶拉普拉斯起伏度与等周海岸曲折度，防纯平滑圆饼刷分）25% + 群系丰富度 20%」计算均分与废图率，并结合算力结余、体积效率与 **V2 六大系统专项加分（含资源矿池生态 20% 权重）（上限 +15 分，需反向连通有效才计分）** 给出综合评级。
5. **交互与导出**：支持手机/平板横竖屏触控（Pointer Events、双指缩放、竖屏 PiP 小窗、横屏分屏 + 侧滑抽屉）、地图 `8×` 局部放大与像素探针、`256~2048` 高分辨率 PNG 导出、JSON 蓝图分享与导入。

---

## 2. 目录结构

```text
hexgen-toy-project/
├── index.html          # Vite 入口 HTML（无外网 CDN 依赖）
├── package.json        # 依赖与构建脚本 (Vite + Tailwind v3)
├── vite.config.js      # 已配置 base: './' 与分包策略
├── tailwind.config.js  # 本地 Tailwind 扫描配置
├── postcss.config.js   # PostCSS 配置
├── Readme_Agent.md     # 本文档（上传 dist/ 时勿打入包内）
└── src/
    ├── styles.css      # Tailwind 指令 + 蓝图网格/触控/横竖屏响应式样式
    └── main.js         # 完整引擎（RNG、DAG 求值、28 算子、跑分、UI 与导出）
```

---

## 3. 本地开发与构建命令

```bash
# 1. 安装依赖（Node.js >= 18）
npm install

# 2. 本地开发调试
npm run dev

# 3. 生产构建（输出到 dist/ 目录）
npm run build
```

---

## 4. Bilibili Toy 平台部署铁律（Agent 必读）

在协助用户将本项目打包、预检或上传至 **Bilibili Toy** 时，必须严格遵守以下规则：

1. **只上传 `dist/` 构建产物**：
   - 严禁把 `src/`、`node_modules/`、`.git/`、`Readme_Agent.md` 或 `package.json` 传到 Toy 平台，只传 `npm run build` 生成的 `dist/` 目录（或将 `dist/` 内文件打成 `.zip`）。
2. **禁止删除 `vite.config.js` 中的 `base: './'`**：
   - Toy 页面实际运行在 `https://www.bilibili.com/toy/<slug>/` 子路径下。若改成 `base: '/'`，资源会全部 404 白屏。
3. **入口 `index.html` 解压后必须 ≤ 1 MB**：
   - 平台硬上限（超限报错 `307000`）。本工程已通过 `assetsInlineLimit: 4096` 和独立 chunk 拆分确保 `dist/index.html` 仅约 `1~2 KB`。
4. **保持纯前端零外网依赖**：
   - 本工程已移除所有外网 CDN（Tailwind CSS 与字体均本地打包），请勿重新引入未内联的第三方 CDN。
5. **发布前静态预检与提审流程**：
   - 建议使用官方工具仓库 `bilibili/toy` 提供的 `toy_doctor.py` 对 `dist/` 进行预检：
     `python3 toy_doctor.py dist`
   - 使用 `toy` CLI 发布时严格遵循「**先不加 `--yes` 生成 `preview_url` → 人工在浏览器验收 → 显式确认后再加 `--yes` 提交审核**」。
   - **上架物料**：需准备 **4:3 横图封面（建议 1200×900，`.png`/`.jpg`）** 与独立 **Icon**；`slug` 仅限 `[A-Za-z0-9_-]` 且**发布后不可修改**。

---

## 5. AI 二次开发修改指引

- **新增算子**：直接在 `src/main.js` 的 `OP_DEFS` 中添加对象即可，`codeBytes` 会自动读取 `eval.toString()` 计算真实字节数；若新增端口类型，同步在 `PORT_COLORS` 注册颜色。
- **调整关卡**：修改 `src/main.js` 中的 `LEVELS` 数组（可配 `budget`、`targetScore`、`maxBadRate`、`maxBytes`、`requiredAnyOf`、`unlockedOps`、`tip`、`starter`）。
- **注意 ES 模块作用域**：`src/main.js` 以 `<script type="module">` 运行，所有事件均通过 `addEventListener` 绑定，不要在 HTML 中写内联 `onclick="..."`。

---

## 6. 下游游戏拓展与接入指南（Downstream Extension Guide）

HEX-GEN 的定位是**通用 2D 俯视角世界底座**：它只负责产出客观的地理与生态事实，而**建筑地物、城镇港口、NPC/怪物、剧情任务与战斗数值**等具体玩法内容，均建议作为下游项目的拓展层直接挂接在导出的蓝图之上。

### 6.1 导出 JSON 蓝图协议（跨引擎中间描述 IR）
导出的紧凑 JSON 不含任何浏览器 DOM/Canvas 绑定，可直接被 Unity (C#)、Godot (GDScript/C#) 或 Unreal (C++) 反序列化：
- `in`：玩家输入的任意字符口令（如 `"今天也要摸鱼🐟"`）。
- `s`：由 `in` 哈希出的 64-bit 十六进制主种子（`0x...`）。
- `r`：目标区块基准分辨率（`64` ~ `2048`）。
- `n`：节点实例数组 `[{ i, t, x, y, p }]`（`i` 为节点 ID，`t` 为 `OP_DEFS` 算子名，`p` 为参数对象）。
- `w`：有向连线数组 `[[fromNode, fromPort, toNode, toPort]]`。

> **跨引擎复刻提示**：在目标引擎实现同名 28 个算子的纯数学函数与拓扑求值器时，请将 `SplitMix32` 与 `hash2D` 严格对应为 32 位无符号整数溢出乘法（如 C# `uint` / C++ `uint32_t`），即可在网页端与游戏引擎内算出分毫不差的同一张世界。

### 6.2 各输出层的下游玩法挂载点
| HEX-GEN 输出层 | 数据形态 | 下游项目典型拓展用途 |
| :--- | :--- | :--- |
| **`Height` & `SlopeMask`** | `Float32Array` (`0~1`) | 判定建筑可拍地基（低坡度区）、悬崖地形碰撞、高地视野加成（高打低）。 |
| **`BiomeMap`** | `Uint8Array` (`0~8`) | 映射 Tilemap/地表材质笔刷；按群系刷新对应野怪/动物生态与温度湿度生存惩罚。 |
| **`RiverMask` & `RoadMask`** | `Float32Array` (`0/1`) | 在路网端点/交叉口生成城镇与港口；驱动商队/NPC 沿陆路巡逻；将海上 `RoadMask` 实例化为贸易航线或洋流加速带。 |
| **`ScatterList`（资源与地物）** | `[{ x, y, kind, reserve, inWater }]` | 将 `wood`(建材)、`ore_pool`(经济/矿池)、`meat`(食物) 实例化为可采集实体并读取 2 字节 `0~9999` 储量；`inWater` 标记水域渔猎与海底矿脉（`0.8×` 出率）；`ruin` 点位可挂接地下城/宝箱事件。 |
| **`HEX` 主种子复用** | 64-bit 十六进制串 | 下游可直接从蓝图拉取子种子，继续派生 NPC 词条、商店物价波动、天气周期与随机事件树。 |

### 6.3 无限大世界下游加载策略
- 建议下游引擎采用与本工具一致的**「中心 `3×3` 详细区块（`2048×2048`）+ 外围 `12` 区块宏观视野（`256×256`）」**调度模型，配合 Web Worker / 后台线程池异步生成与 LRU 缓存回收。
- 区块求值时务必保留 **Margin 缓冲区裁剪**，确保 `DomainWarp`、`SmoothBlur` 与侵蚀类算子在跨区拼接处物理零接缝。
