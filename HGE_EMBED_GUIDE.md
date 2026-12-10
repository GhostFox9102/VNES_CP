# 把 HexGenEditor 原封不动地嵌入 VNESR_PC：修改指导

> 给执行修改的 AI（Gemini）看。目标、规则、每一处的原文和新代码、自检方法都在这一份文件里，不需要再读别的资料。
> 文中的「原文」取自网盘上当前版本的源码，每一处在该文件里都只出现一次。
> 2026-12-09 整理。所有修改都已经在本机的副本上原样套用、构建并实测过，实测记录见第 9 节。

## 0. 目标

HexGenEditor（下称 HGE）**一个字都不改**，作为 VNESR_PC 工作台「HGE 编辑器」标签页的内置子功能：

- 点顶部「HGE 编辑器」，编辑器铺满整个窗口，界面和独立运行时一模一样；
- 在里面捏好蓝图，点「从当前 HGE 一键落地」，蓝图就存进当前卡带工程的 `assets/maps/<名字>.hexgen.json`；
- 点「载入到 HGE」，把工程里已有的蓝图装回编辑器接着改；
- 打出来的安装包里也带着编辑器。

## 1. 硬性规则（先读）

1. **只改 VNESR_PC/ 下的 3 个源码文件**：`workbench.html`、`main.ts`、`package.json`。另有 2 份说明文档建议同步（第 5 节）。
2. **HexGenEditor/ 下的任何文件都不改、不拷贝、不删**，也不把它的源码或构建产物拷进 VNESR_PC。第 6 节的自检脚本会核对它的内容没变。
3. **OrigionalGameCards/ 不改**。那里的 `src/vnes-hexgen-kernel.mjs` 是卡带运行时执行蓝图用的内核，37 个算子必须和 HGE 保持逐字一致。
4. **不改 `preload.ts`，不给 VNESR_PC 新增 npm 依赖，不往 HGE 的页面里注入样式或脚本**，也不给装 HGE 的那个 iframe 加 `sandbox` 属性（加了之后工作台就读不到它里面的页面了，第 4 节 W5 的做法会全部失效）。
5. 每处修改都是**整段替换**：按「原文」定位，把它整段换成「新代码」。新代码逐字照抄，中文注释、反引号、`?.`、`${…}` 都照原样，缩进也按新代码里写的来。
6. 改完之后跑第 6 节的自检脚本。你自己跑不了的话，请用户在本地跑。
7. 第 8 节列的是「已知情况」，都不在这次修改的范围里，不要顺手去改。

## 2. 背景：两边现在是怎么接的，为什么要这样改

- VNESR_PC 的工作台已经会用一个 iframe（`<iframe id="hge-frame">`）加载 HGE 的构建产物 `dist/index.html`。开发模式下它会去同级目录里找，安装版会去安装目录的 `resources/hge/` 找（`VNESR_PC/main.ts` 的 `vnesr:get-hge-url`）。
- HGE 的源码（`HexGenEditor/src/main.js`）里**没有任何 postMessage**。所以工作台原来的做法——往 iframe 里发一条 `vnesr-request-blueprint` 然后等回复——永远等不到，「一键落地」一直是空的。
- HGE 不改，那就用它自己的界面：工作台页面和 HGE 页面都是本地文件，工作台可以直接访问 iframe 里的页面。所以取蓝图时**替用户点 HGE 自己的「导出」按钮，读弹窗文本框里的配方 JSON，再关掉弹窗**；装回蓝图时**走 HGE 自己的「导入」**。这和用户手动操作走的是同一条代码，HGE 将来改版时只要这些控件还在，这边就不用动。
- HGE 的导出配方格式是 `{ profile, in, s, r, n, w }`（口令、种子、分辨率、节点数组、连线数组），正好是卡带运行时内核读取的格式，中间不需要任何转换。

**宿主代码依赖的 HGE 控件**（都在 `HexGenEditor/index.html` 里）：

| 控件 id | 宿主拿它做什么 | 定义处 |
| --- | --- | --- |
| `exportBtn` | 「导出」按钮。宿主点它，HGE 就把当前蓝图的配方 JSON 写进弹窗的文本框 | index.html 第 127 行 |
| `exportJsonArea` | 导出弹窗里的文本框，宿主从这里读配方 JSON | index.html 第 378 行 |
| `closeModalBtn` | 导出弹窗的关闭按钮，宿主读完就替用户关掉弹窗 | index.html 第 361 行 |
| `importJsonArea` | 导入弹窗里的文本框，宿主把蓝图文件内容写进去 | index.html 第 436 行 |
| `confirmImportBtn` | 「解析并载入蓝图」按钮，宿主点它完成导入 | index.html 第 443 行 |
| `importError` | 导入出错时的提示框，宿主看它有没有显示来判断导入成功没有 | index.html 第 439 行 |
| `pipelineSelect` | 顶部的管线下拉框（P1–P4）。宿主装回蓝图前先把它切到蓝图自己的管线 | index.html 第 32 行 |

**宿主代码依赖的 HGE 行为**（在 `HexGenEditor/src/main.js` 里）：

| 位置 | 做什么 |
| --- | --- |
| 第 2575 行 `computeRealBytes()` | 生成导出的配方对象：{ profile, in, s, r, n, w } |
| 第 4255 行 `「导出」按钮的点击处理` | 把配方 JSON 写进 #exportJsonArea，弹出导出窗口 |
| 第 4148 行 `importBlueprintFromJson(rawText)` | 导入逻辑：恢复节点、连线、种子、分辨率（不恢复管线） |
| 第 4092 行 `管线下拉框的 change 处理` | 切换管线并载入该管线的预设 |

## 3. 修改一览

| 编号 | 文件 | 改什么 | 位置 |
| --- | --- | --- | --- |
| W1 | `workbench.html` | HGE 面板改成铺满整个窗口 | VNESR_PC/workbench.html 第 110 行 |
| W2 | `workbench.html` | 面板标题栏补四个控件：状态提示、蓝图下拉框、「载入到 HGE」、「返回游戏画布」 | VNESR_PC/workbench.html 第 117 行 |
| W3 | `workbench.html` | 每次打开 HGE 面板时刷新蓝图下拉框 | VNESR_PC/workbench.html 第 995 行起共 3 行 |
| W4 | `workbench.html` | doSaveHgeBlueprint 把实际保存的路径返回出来 | VNESR_PC/workbench.html 第 1032 行起共 2 行 |
| W5 | `workbench.html` | 「一键落地」改为直接驱动 HGE 自己的导出弹窗；新增「载入到 HGE」「返回游戏画布」；收紧消息监听 | VNESR_PC/workbench.html 第 1051 行起共 14 行 |
| M1 | `main.ts` | MCP 工具 vnesr_list_hexgen_blueprints 改读真实字段 | VNESR_PC/main.ts 第 288 行起共 8 行 |
| M2 | `main.ts` | 同一个工具里「文件读坏了」时的返回值补上新字段 | VNESR_PC/main.ts 第 297 行 |
| P1 | `package.json` | 打包时把 HexGenEditor 的构建产物带进安装包 | VNESR_PC/package.json 第 20 行起共 3 行 |
| D1 | `DEPLOY_GUIDE.md` | 部署指南：说明 HexGenEditor 的位置 | VNESR_PC/DEPLOY_GUIDE.md 第 45 行 |
| D2 | `DEPLOY_GUIDE.md` | 部署指南：构建命令里的路径改成实际位置 | VNESR_PC/DEPLOY_GUIDE.md 第 47 行 |
| D3 | `DEPLOY_GUIDE.md` | 部署指南：打包态说明里补一句安装包会带上编辑器 | VNESR_PC/DEPLOY_GUIDE.md 第 66 行 |
| D4 | `HGE_INTEGRATION_PLAN.md` | 接入方案：把「阶段 H3」的描述改成实际做法 | VNESR_PC/HGE_INTEGRATION_PLAN.md 第 15 行 |

W1–W5 都在 `workbench.html` 里，按 W1 → W5 的顺序改；W5 用到了 W2 加进去的四个控件，也用到了 W4 让 `doSaveHgeBlueprint()` 返回的保存路径。

## 4. 源码修改

### W1　HGE 面板改成铺满整个窗口

位置：VNESR_PC/workbench.html 第 110 行。

为什么：现在面板是 position:absolute，被限制在游戏画布那一小块里（1280×800 的窗口下编辑器只有约 1040×570）。改成 position:fixed 铺满窗口，编辑器看到的窗口大小就和独立运行时一样。z-index 提到 60，盖住顶栏和控制台。

**原文**（在 `workbench.html` 里只出现这一次，整段替换掉）：

````text
        <div id="hge-panel" style="display:none;position:absolute;inset:0;flex-direction:column;background:var(--bg-root);z-index:15;">
````

**新代码**（整段换成下面这样）：

````text
        <div id="hge-panel" style="display:none;position:fixed;inset:0;flex-direction:column;background:var(--bg-root);z-index:60;">
````

### W2　面板标题栏补四个控件：状态提示、蓝图下拉框、「载入到 HGE」、「返回游戏画布」

位置：VNESR_PC/workbench.html 第 117 行。

为什么：面板铺满窗口后，顶栏上原来的「返回游戏画布」被盖住了，所以面板自己的标题栏里要有一个；底部的控制台日志也被盖住了，所以操作结果要显示在面板标题栏里（状态提示）。下拉框列出工程里已有的蓝图，配合「载入到 HGE」把存过的蓝图装回编辑器。

**原文**（在 `workbench.html` 里只出现这一次，整段替换掉）：

````text
            <button id="btn-hge-sync" class="btn-primary">从当前 HGE 一键落地</button>
````

**新代码**（整段换成下面这样）：

````text
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span id="hge-status" style="font-size:12px;color:var(--text-muted);"></span>
              <select id="hge-bp-source" title="卡带工程里已有的蓝图（assets/maps/*.hexgen.json）" style="max-width:280px;padding:4px 8px;border-radius:6px;border:1px solid var(--border);background:var(--bg-elevated);color:var(--text-main);font-size:12px;"><option value="">（工程里还没有蓝图）</option></select>
              <button id="btn-hge-load" class="btn-primary">载入到 HGE</button>
              <button id="btn-hge-sync" class="btn-primary">从当前 HGE 一键落地</button>
              <button id="btn-hge-back" class="btn-primary">返回游戏画布</button>
            </div>
````

### W3　每次打开 HGE 面板时刷新蓝图下拉框

位置：VNESR_PC/workbench.html 第 995 行起共 3 行。

为什么：工程可能换过，或者上次落地之后有了新文件。

**原文**（在 `workbench.html` 里只出现这一次，整段替换掉）：

````text
      if (isHidden) {
        hgePanel.style.display = 'flex';
        btnHgeView.textContent = '返回游戏画布';
````

**新代码**（整段换成下面这样）：

````text
      if (isHidden) {
        hgePanel.style.display = 'flex';
        btnHgeView.textContent = '返回游戏画布';
        void refreshHgeBlueprintList();
````

### W4　doSaveHgeBlueprint 把实际保存的路径返回出来

位置：VNESR_PC/workbench.html 第 1032 行起共 2 行。

为什么：落地成功后要把「存到哪了」显示在面板标题栏的状态提示里（见 W2）。只加一行 return，其余不动。

**原文**（在 `workbench.html` 里只出现这一次，整段替换掉）：

````text
        await refreshTree();
        appendLog('info', `[HGE] 蓝图已成功落地到卡带: ${savedPath}`);
````

**新代码**（整段换成下面这样）：

````text
        await refreshTree();
        appendLog('info', `[HGE] 蓝图已成功落地到卡带: ${savedPath}`);
        return savedPath;
````

### W5　「一键落地」改为直接驱动 HGE 自己的导出弹窗；新增「载入到 HGE」「返回游戏画布」；收紧消息监听

位置：VNESR_PC/workbench.html 第 1051 行起共 14 行。

为什么：HexGenEditor 的源码里没有任何 postMessage，原来的「向编辑器请求蓝图」永远等不到回复。HGE 本体不改，所以改用它自己的界面控件：点它的「导出」按钮，读弹窗文本框里的配方 JSON，再关掉弹窗——和用户手动操作走的是同一条代码。装回蓝图同理，走它自己的「导入」。

**原文**（在 `workbench.html` 里只出现这一次，整段替换掉）：

````text
    btnHgeSync?.addEventListener('click', () => {
      if (hgeFrame?.contentWindow) {
        hgeFrame.contentWindow.postMessage({ type: 'vnesr-request-blueprint' }, '*');
        appendLog('info', '[HGE] 正在向编辑器请求蓝图数据...');
      } else {
        appendLog('error', 'HGE 编辑器尚未加载，无法直接同步');
      }
    });

    window.addEventListener('message', async (e) => {
      if (e.data?.type === 'hexgen-export-blueprint' && e.data.blueprint) {
        await doSaveHgeBlueprint(e.data.blueprint);
      }
    });
````

**新代码**（整段换成下面这样）：

````text
    // HexGenEditor 本体一行不改。取蓝图时直接驱动它自己「导出」弹窗里的控件：
    // 点它的导出按钮 → 读弹窗文本框里的配方 JSON → 关掉弹窗，和用户手动点「导出」走的是同一条代码。
    function getHgeDocument() {
      const doc = hgeFrame?.contentDocument;
      if (!doc || doc.readyState !== 'complete' || !doc.getElementById('exportBtn')) {
        throw new Error('HGE 编辑器还没加载好（没有构建产物，或者还在加载中）');
      }
      return doc;
    }

    function requestBlueprintFromHge() {
      const doc = getHgeDocument();
      doc.getElementById('exportBtn').click();
      const text = doc.getElementById('exportJsonArea').value;
      doc.getElementById('closeModalBtn').click();
      if (!text) throw new Error('HGE 没有给出蓝图 JSON');
      const recipe = JSON.parse(text);
      if (!Array.isArray(recipe.n) || recipe.n.length === 0 || !Array.isArray(recipe.w)) {
        throw new Error('HGE 里当前的蓝图是空的（没有节点），先在编辑器里连好节点再落地');
      }
      return recipe;
    }

    // 把工程里的一份蓝图装回 HGE，走它自己的「导入」逻辑。
    // HGE 的导入只恢复节点、连线、种子和分辨率，不恢复管线类型，所以这里先替用户把管线切过去。
    function loadBlueprintIntoHge(text) {
      const doc = getHgeDocument();
      const PIPELINE_OF = { P1: 'p1_2d', P2: 'p2_3d_surface', P3: 'p3_side', P4: 'p4_3d_voxel' };
      let pipeline = 'p1_2d';
      try {
        const profile = String((JSON.parse(text) || {}).profile || 'p1_2d');
        pipeline = PIPELINE_OF[profile] || profile;
      } catch {
        throw new Error('这份蓝图不是合法的 JSON');
      }
      const select = doc.getElementById('pipelineSelect');
      if (select && select.value !== pipeline && [...select.options].some((o) => o.value === pipeline)) {
        select.value = pipeline;
        // 切管线时 HGE 会载入该管线的预设，下一步的导入会把它覆盖掉
        select.dispatchEvent(new doc.defaultView.Event('change', { bubbles: true }));
      }
      doc.getElementById('importJsonArea').value = text;
      doc.getElementById('confirmImportBtn').click();
      const errBox = doc.getElementById('importError');
      if (errBox && !errBox.classList.contains('hidden')) {
        throw new Error(`HGE 没能载入这份蓝图：${errBox.textContent}`);
      }
    }

    // 下拉框里列出工程 assets/maps/ 下已有的蓝图
    async function refreshHgeBlueprintList() {
      const select = document.getElementById('hge-bp-source');
      if (!select) return;
      const info = await bridge?.workbench.getTree();
      const files = (info?.files || []).filter((f) => f.startsWith('assets/maps/') && f.endsWith('.hexgen.json')).sort();
      const current = select.value;
      select.innerHTML = '';
      if (files.length === 0) select.appendChild(new Option('（工程里还没有蓝图）', ''));
      for (const f of files) select.appendChild(new Option(f.replace(/^assets\/maps\//, ''), f));
      select.value = files.includes(current) ? current : (files[0] || '');
    }

    // 面板铺满窗口后控制台日志被盖住了，操作结果显示在面板标题栏里
    function showHgeStatus(text, isError = false) {
      const el = document.getElementById('hge-status');
      if (!el) return;
      el.textContent = text;
      el.style.color = isError ? 'var(--rose)' : 'var(--green)';
    }

    btnHgeSync?.addEventListener('click', async () => {
      try {
        const savedPath = await doSaveHgeBlueprint(requestBlueprintFromHge());
        await refreshHgeBlueprintList();
        showHgeStatus(`已落地：${savedPath}`);
      } catch (err) {
        showHgeStatus(`落地失败：${err?.message || err}`, true);
        appendLog('error', `从 HGE 同步蓝图失败: ${err?.message || err}`);
      }
    });

    document.getElementById('btn-hge-load')?.addEventListener('click', async () => {
      const rel = document.getElementById('hge-bp-source')?.value;
      if (!rel) {
        showHgeStatus('工程里还没有蓝图，先在 HGE 里做一个并「一键落地」', true);
        appendLog('error', '工程 assets/maps/ 里还没有蓝图，先在 HGE 里做一个并「一键落地」');
        return;
      }
      try {
        loadBlueprintIntoHge(await bridge.workbench.readFile(rel));
        showHgeStatus(`已载入：${rel}`);
        appendLog('info', `[HGE] 已把 ${rel} 载入编辑器`);
      } catch (err) {
        showHgeStatus(`载入失败：${err?.message || err}`, true);
        appendLog('error', `载入 HGE 失败: ${err?.message || err}`);
      }
    });

    document.getElementById('btn-hge-back')?.addEventListener('click', () => btnHgeView?.click());

    // 兼容留口：以后的 HGE 如果主动发来蓝图也接得住，但只认来自 HGE 这个 iframe 的消息
    window.addEventListener('message', async (e) => {
      if (e.source !== hgeFrame?.contentWindow) return;
      if (e.data?.type === 'hexgen-export-blueprint' && e.data.blueprint) {
        await doSaveHgeBlueprint(e.data.blueprint);
      }
    });
````

### M1　MCP 工具 vnesr_list_hexgen_blueprints 改读真实字段

位置：VNESR_PC/main.ts 第 288 行起共 8 行。

为什么：HexGenEditor 导出的蓝图是紧凑写法：in 是口令、s 是十六进制种子、r 是分辨率、n 是节点数组、w 是连线数组。原代码读的是 seed / resolution / nodes，真实蓝图列出来全是 null 和 0。原有字段名保留，新字段是补充。

**原文**（在 `main.ts` 里只出现这一次，整段替换掉）：

````text
          const data = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
          return {
            path: relPath,
            profile: data.profile ?? null,
            seed: data.seed ?? null,
            resolution: data.resolution ?? null,
            nodeCount: Array.isArray(data.nodes) ? data.nodes.length : (data.nodeCount ?? 0),
          };
````

**新代码**（整段换成下面这样）：

````text
          const data = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
          // HexGenEditor 导出的蓝图是紧凑写法：in=口令 s=十六进制种子 r=分辨率 n=节点数组 w=连线数组
          return {
            path: relPath,
            profile: data.profile ?? null,
            seed: data.s ?? data.seed ?? null,
            seedInput: data.in ?? null,
            resolution: data.r ?? data.resolution ?? null,
            nodeCount: Array.isArray(data.n) ? data.n.length : (Array.isArray(data.nodes) ? data.nodes.length : (data.nodeCount ?? 0)),
            wireCount: Array.isArray(data.w) ? data.w.length : null,
          };
````

### M2　同一个工具里「文件读坏了」时的返回值补上新字段

位置：VNESR_PC/main.ts 第 297 行。

为什么：和上一处保持同一个结构。

**原文**（在 `main.ts` 里只出现这一次，整段替换掉）：

````text
          return { path: relPath, profile: null, seed: null, resolution: null, nodeCount: 0 };
````

**新代码**（整段换成下面这样）：

````text
          return { path: relPath, profile: null, seed: null, seedInput: null, resolution: null, nodeCount: 0, wireCount: null };
````

### P1　打包时把 HexGenEditor 的构建产物带进安装包

位置：VNESR_PC/package.json 第 20 行起共 3 行。

为什么：main.ts 在安装版里是去 <安装目录>/resources/hge/index.html 找编辑器的，而打包配置里从没把编辑器放进去。加一条映射：把同级目录 HexGenEditor/dist 整个复制成 resources/hge。开发模式不需要这一条，只有打安装包时才用到。

**原文**（在 `package.json` 里只出现这一次，整段替换掉）：

````text
    "extraResources": [
      "mcp-stdio-bridge.mjs"
    ],
````

**新代码**（整段换成下面这样）：

````text
    "extraResources": [
      "mcp-stdio-bridge.mjs",
      {
        "from": "../HexGenEditor/dist",
        "to": "hge"
      }
    ],
````


W5 的新代码里用到的这些东西都是 `workbench.html` 里本来就有的，不需要另外定义：`hgeFrame`（就是那个 iframe）、`btnHgeView`（顶栏的「HGE 编辑器」按钮）、`doSaveHgeBlueprint()`（把蓝图存进工程，原有的函数，W4 只是让它多返回一个路径）、`appendLog()`、`bridge`。

## 5. 建议同步的文档

这两份是说明文档，不影响程序运行。改它们只是为了让文档和实际做法一致。原样照抄即可。

### D1　部署指南：说明 HexGenEditor 的位置

位置：VNESR_PC/DEPLOY_GUIDE.md 第 45 行。

为什么：指南里的目录树写的是 HexGen/HexGenEditor/，而源码实际放在 VNES_CP/HexGenEditor/（打包配置也按这个位置写）。两种位置开发模式都能找到，这里说清楚。

**原文**（在 `DEPLOY_GUIDE.md` 里只出现这一次，整段替换掉）：

````text
如果你需要使用顶部「HGE 编辑器」标签页，先在 HexGenEditor 目录构建静态产物：
````

**新代码**（整段换成下面这样）：

````text
如果你需要使用顶部「HGE 编辑器」标签页，先在 HexGenEditor 目录构建静态产物。HexGenEditor 源码放在 VNES_CP/HexGenEditor/（和 VNESR_PC 同级）；放在 VNES_CP/HexGen/HexGenEditor/ 的话开发模式也能找到，但打包配置按前一种位置写：
````

### D2　部署指南：构建命令里的路径改成实际位置

位置：VNESR_PC/DEPLOY_GUIDE.md 第 47 行。

为什么：同上。

**原文**（在 `DEPLOY_GUIDE.md` 里只出现这一次，整段替换掉）：

````text
cd VNES_CP/HexGen/HexGenEditor
````

**新代码**（整段换成下面这样）：

````text
cd VNES_CP/HexGenEditor
````

### D3　部署指南：打包态说明里补一句安装包会带上编辑器

位置：VNESR_PC/DEPLOY_GUIDE.md 第 66 行。

为什么：打包配置改了之后，安装包里会有内嵌的 HGE 编辑器，前提是打包前构建过它。

**原文**（在 `DEPLOY_GUIDE.md` 里只出现这一次，整段替换掉）：

````text
打包态路径说明：通过 .exe 启动时，MCP 导出卡带默认保存到用户的 文档\VNES_CP\GameCards\ 目录，本地游戏存档保存在系统 AppData\Roaming\vnesr-pc\saves\。
````

**新代码**（整段换成下面这样）：

````text
打包态路径说明：通过 .exe 启动时，MCP 导出卡带默认保存到用户的 文档\VNES_CP\GameCards\ 目录，本地游戏存档保存在系统 AppData\Roaming\vnesr-pc\saves\。安装包会一并带上内嵌的 HGE 编辑器（打包配置把 HexGenEditor/dist 复制到安装目录的 resources/hge）；打包前要先按第三节第 3 步构建 HexGenEditor，没构建的话安装包照样能打出来，只是不含编辑器。
````

### D4　接入方案：把「阶段 H3」的描述改成实际做法

位置：VNESR_PC/HGE_INTEGRATION_PLAN.md 第 15 行。

为什么：原文说「打通 postMessage」，但 HGE 那一侧从来没有对应的代码；实际做法是宿主直接驱动 HGE 自己的导出、导入界面。

**原文**（在 `HGE_INTEGRATION_PLAN.md` 里只出现这一次，整段替换掉）：

````text
打通 postMessage 与 Electron IPC（vnesr:save-hexgen-blueprint），支持一键保存蓝图至卡带，并新增 vnesr_list_hexgen_blueprints MCP 工具以供蓝图列表检索与上下文联动。
````

**新代码**（整段换成下面这样）：

````text
HexGenEditor 本体一行不改：工作台用 iframe 内嵌它的构建产物，「一键落地」时直接驱动 HGE 自己的「导出」弹窗读出配方 JSON，再经 Electron IPC（vnesr:save-hexgen-blueprint）保存到卡带工程的 assets/maps/*.hexgen.json；「载入到 HGE」走 HGE 自己的「导入」逻辑。vnesr_list_hexgen_blueprints MCP 工具按 HGE 的真实字段（in / s / r / n / w）返回蓝图清单。
````


## 6. 自检脚本

把下面这段保存成 `check_hge_embed.py`，在本地运行：`python -I check_hge_embed.py <VNES_CP 目录>`。它只依赖 Python 标准库；文件是普通文本或者网盘导出的 `.docx` 都可以。全部通过时退出码为 0。

它检查三件事：VNESR_PC 的 5 个文件里该有的新代码都在、旧代码都不在了、`package.json` 还是合法的 JSON；HexGenEditor 的 7 个文件和运行时内核的内容和原版一致。

````python
#!/usr/bin/env python3
# 自检：「把 HexGenEditor 原封不动嵌入 VNESR_PC」这次修改有没有都改到位，HexGenEditor 是不是真的没被动过。
# 只依赖 Python 3 标准库，不需要安装依赖、不需要构建。
# 用法：python -I check_hge_embed.py <VNES_CP 目录>
# 文件可以是普通文本，也可以是网盘导出的 xxx.docx（取文本的方式和项目自带的 rebuild_from_docx.py 相同）。
# 全部通过时退出码为 0，否则为 1。
import hashlib, json, os, sys, zipfile
import xml.etree.ElementTree as ET

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'

# 改完之后，每个文件里必须能找到的片段
MARKERS = {
    "VNESR_PC/workbench.html": [
        "<div id=\"hge-panel\" style=\"display:none;position:fixed;inset:0;flex-direction:column;background:var(--bg-root);z-index:60;\">",
        "<span id=\"hge-status\"",
        "<select id=\"hge-bp-source\"",
        "<button id=\"btn-hge-load\" class=\"btn-primary\">载入到 HGE</button>",
        "<button id=\"btn-hge-back\" class=\"btn-primary\">返回游戏画布</button>",
        "void refreshHgeBlueprintList();",
        "return savedPath;",
        "function getHgeDocument() {",
        "function requestBlueprintFromHge() {",
        "function loadBlueprintIntoHge(text) {",
        "async function refreshHgeBlueprintList() {",
        "function showHgeStatus(text, isError = false) {",
        "const savedPath = await doSaveHgeBlueprint(requestBlueprintFromHge());",
        "doc.getElementById('exportBtn').click();",
        "doc.getElementById('confirmImportBtn').click();",
        "if (e.source !== hgeFrame?.contentWindow) return;"
    ],
    "VNESR_PC/main.ts": [
        "seed: data.s ?? data.seed ?? null,",
        "seedInput: data.in ?? null,",
        "resolution: data.r ?? data.resolution ?? null,",
        "wireCount: Array.isArray(data.w) ? data.w.length : null,",
        "return { path: relPath, profile: null, seed: null, seedInput: null, resolution: null, nodeCount: 0, wireCount: null };"
    ],
    "VNESR_PC/package.json": [
        "\"from\": \"../HexGenEditor/dist\",",
        "\"to\": \"hge\""
    ],
    "VNESR_PC/DEPLOY_GUIDE.md": [
        "HexGenEditor 源码放在 VNES_CP/HexGenEditor/（和 VNESR_PC 同级）",
        "cd VNES_CP/HexGenEditor",
        "安装包会一并带上内嵌的 HGE 编辑器"
    ],
    "VNESR_PC/HGE_INTEGRATION_PLAN.md": [
        "HexGenEditor 本体一行不改：工作台用 iframe 内嵌它的构建产物",
        "按 HGE 的真实字段（in / s / r / n / w）返回蓝图清单"
    ]
}

# 改完之后，不应该再有的旧片段
FORBIDDEN = {
    "VNESR_PC/workbench.html": [
        "hgeFrame.contentWindow.postMessage({ type: 'vnesr-request-blueprint' }, '*');",
        "<div id=\"hge-panel\" style=\"display:none;position:absolute;"
    ],
    "VNESR_PC/main.ts": [
        "seed: data.seed ?? null,",
        "resolution: data.resolution ?? null,"
    ],
    "VNESR_PC/DEPLOY_GUIDE.md": [
        "cd VNES_CP/HexGen/HexGenEditor"
    ],
    "VNESR_PC/HGE_INTEGRATION_PLAN.md": [
        "打通 postMessage 与 Electron IPC"
    ]
}

# 必须原封不动的文件：内容（忽略所有空白差异）的 sha256
UNTOUCHED = {
    "HexGenEditor/index.html": "89ae825bf1ac70c63bedba464b22109ec00466b08af2aefa93511503d828d4ac",
    "HexGenEditor/src/main.js": "06922acdf7984ba24318a99b52e7d27db71b48a6b9d2754a08ceb10d9cdb984a",
    "HexGenEditor/src/styles.css": "a9d485111718f66555aac0434e564c2322b6bc396ec77f1fe667682426b387ff",
    "HexGenEditor/package.json": "bca82589dbbced58a1ba2e7bc6c8964ddaa227dce685e847525f58be1fd8d5ca",
    "HexGenEditor/vite.config.js": "59e1c019e829348d3f269fb0f253b1116a4d5028c4a8b57c58299c9f957c7b08",
    "HexGenEditor/tailwind.config.js": "b45859e9f5335c73abf84ca0b4885ac28bbf0bfb2305b4601b95c9a7467bda92",
    "HexGenEditor/postcss.config.js": "dc57c825141a1f04a421f2a4ac032a25341cb8e2460405e244eabcdef3832508",
    "OrigionalGameCards/src/vnes-hexgen-kernel.mjs": "807015d709f9015c7f534420971e8c3995cdde14da95a342074ec7d06f769bb6"
}


def docx_text(path):
    # 和 rebuild_from_docx.py 里的同名函数一字不差
    with zipfile.ZipFile(path) as z:
        body = ET.fromstring(z.read('word/document.xml')).find(W + 'body')
    out = []
    for child in body:
        if child.tag == W + 'p':
            out.append(''.join(t.text or '' for t in child.iter(W + 't')))
        elif child.tag == W + 'tbl':
            for tr in child.findall(W + 'tr'):
                cells = [' '.join(''.join(t.text or '' for t in p.iter(W + 't')) for p in tc.findall(W + 'p'))
                         for tc in tr.findall(W + 'tc')]
                out.append('| ' + ' | '.join(cells) + ' |')
    return '\n'.join(out)


def read_text(path):
    # 返回 (文本, 实际读取的文件)；两种形式都不存在时返回 (None, None)
    if os.path.isfile(path):
        with open(path, 'rb') as f:
            return f.read().decode('utf-8-sig').replace('\r\n', '\n'), path
    if os.path.isfile(path + '.docx'):
        return docx_text(path + '.docx'), path + '.docx'
    return None, None


def squashed_sha256(text):
    return hashlib.sha256(' '.join(text.split()).encode('utf-8')).hexdigest()


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    root = sys.argv[1]
    bad = 0
    texts = {}

    def load(rel):
        if rel not in texts:
            texts[rel] = read_text(os.path.join(root, *rel.split('/')))
        return texts[rel]

    print('== 一、VNESR_PC 这边要改的文件 ==')
    for rel, markers in MARKERS.items():
        text, src = load(rel)
        if text is None:
            print('  x %s：找不到这个文件（也没有它的 .docx）' % rel)
            bad += 1
            continue
        missing = [m for m in markers if m not in text]
        stale = [f for f in FORBIDDEN.get(rel, []) if f in text]
        broken = None
        if rel.endswith('.json'):
            try:
                json.loads(text)
            except ValueError as e:
                broken = str(e)
        if not missing and not stale and broken is None:
            print('  ok %s（%d 个标记都在，旧内容已清除；读自 %s）' % (rel, len(markers), os.path.basename(src)))
            continue
        bad += 1
        print('  x  %s（读自 %s）' % (rel, os.path.basename(src)))
        for m in missing:
            print('      缺少：%s' % m)
        for f in stale:
            print('      还留着旧内容：%s' % f)
        if broken:
            print('      不是合法的 JSON：%s' % broken)

    print('== 二、必须原封不动的文件 ==')
    for rel, want in UNTOUCHED.items():
        text, src = load(rel)
        if text is None:
            print('  x %s：找不到这个文件（也没有它的 .docx）' % rel)
            bad += 1
            continue
        if squashed_sha256(text) == want:
            print('  ok %s（内容没变）' % rel)
        else:
            bad += 1
            print('  x  %s：内容和原版不一样了，这个文件不应该改' % rel)

    print('')
    if bad == 0:
        print('全部通过')
        return 0
    print('有 %d 项没通过，见上面标 x 的行' % bad)
    return 1


if __name__ == '__main__':
    sys.exit(main())
````

## 7. 在本地怎么验证（给用户）

前提：把改好的文件放回 VNES_CP 目录（是 `.docx` 的话先用项目自带的 `rebuild_from_docx.py` 还原），然后跑上面第 6 节的自检脚本，要全部通过。

```bat
:: 1. 构建编辑器（只需要做一次；改过 HGE 才需要重做）
cd VNES_CP\HexGenEditor
npm install
npm run build

:: 2. 构建并启动工作台
cd ..\VNESR_PC
npm run build
npm run dev
```

启动后按下面的顺序试，每一步都有明确的预期：

1. 先点顶部的「打开卡带工程」，选一个卡带工程目录（里面要有 `manifest.json`）。
2. 点顶部「HGE 编辑器」。预期：编辑器铺满整个窗口，和单独打开它时一模一样。
3. 在编辑器里随便改点什么（比如换个预设、换个口令），点面板标题栏里的「从当前 HGE 一键落地」。预期：标题栏出现绿色的「已落地：assets/maps/world.hexgen.json」；点「返回游戏画布」后，左边文件树里有这个文件，底部日志里有「[HGE] 蓝图已成功落地到卡带」。
4. 点「返回游戏画布」，再点「编译并热重载」。预期：卡带正常运行，日志里没有报错。
5. 再打开「HGE 编辑器」，把编辑器改乱，然后在标题栏的下拉框里选中刚才那张蓝图，点「载入到 HGE」。预期：编辑器恢复成落地时的样子，标题栏出现「已载入：assets/maps/world.hexgen.json」。
6. 打安装包：`cd VNES_CP\VNESR_PC` 然后 `npm run dist:win`。预期：打包成功，`dist\win-unpacked\resources\hge\index.html` 存在。

没构建编辑器的时候（第 1 步没做），工作台不会出错：打开「HGE 编辑器」看到的是「未检测到 HexGenEditor 构建产物」的提示，点「一键落地」会在标题栏看到红色的「落地失败：HGE 编辑器还没加载好…」。

面板标题栏里的状态提示是给用户看的操作结果（面板铺满窗口后，底部的控制台日志被盖住了）；同样的内容也会照常写进控制台日志。

## 8. 已知情况（不在这次修改的范围里，不要顺手改）

1. **HGE 自己有一个 bug**：`HexGenEditor/src/main.js` 的 `renderPipPreview` 函数里（第 2047、2048 行），在体素管线（P4）的输出下会引用两个不存在的变量 `bar` 和 `legend`，每次计算都会在控制台抛一个 `ReferenceError`，并且让 HGE 的 `evaluateAndRender()` 在这一步中途结束，排在后面的指标刷新（`updateMetrics`、`updateBudgets` 等）不再执行。3D 预览本身不受影响，落地和载入也都正常（实测通过）。因为 HGE 要原封不动，这次不处理；要修的话应该由维护 HGE 的人在那两行前面补上 `const bar = document.getElementById('biomeBar'); const legend = document.getElementById('biomeLegend');`。
2. **HGE 的「导入」不恢复管线类型**：导入一张 P3 或 P4 的蓝图后，要手动把管线切过去才会显示。W5 的「载入到 HGE」已经替用户做了这一步（先切管线，再导入）。
3. **卡带运行时的内核在质检不过时会自动换种子重算**（`CardSDK.world.evaluate` 的 `maxRetries` 默认是 8），HGE 里预览时不会换。绝大多数蓝图两者是同一个世界；质检不过的那一小部分，卡带里跑的会是换过种子的世界。传 `{ maxRetries: 0 }` 可以关掉。这是运行时的行为，和嵌入无关。
4. **管线名的写法两边不一样**：HGE 导出的蓝图里写的是 `p1_2d` 这种，SDK 的类型里定义的是 `'P1'`。不影响生成。W5 的「载入到 HGE」两种写法都认。
5. **打包配置里另有一个已知问题**：VNESR_PC 打成 asar 后，里面的 esbuild 找不到自己的 `esbuild.exe`，安装版里「编译并热重载」和依赖它的两个 MCP 工具会失效（开发模式不受影响）。这次不改。如果用户要求一并处理，最简单的做法是在 `package.json` 的 `build` 里加一行 `"asar": false`（已在本机验证可行）。

## 9. 这份指导的依据

下面这些修改不是推出来的，是在本机按这份文件里的原文和新代码原样套用之后测出来的。做法：把 VNESR_PC 复制一份到临时目录，用脚本逐处断言「原文恰好出现一次」再替换，构建后启动，像用户一样点界面上的按钮。

| 测的是什么 | 结果 |
| --- | --- |
| 把候选代码临时注入页面，验证「不改 HGE 也能取到蓝图、装回蓝图」 | 20/20 |
| 把全部修改套到副本上构建，用真实按钮走完整流程（铺满窗口、一键落地、状态提示、卡带执行、载入、体素管线、返回按钮、MCP 工具） | 31/31 |
| 没有构建编辑器时的表现（占位提示、标题栏和日志里的明确报错、不产生文件） | 10/10 |
| 打包：编辑器进了安装目录的 `resources/hge/`，以安装版形态启动后能被找到、嵌入、读取 | 12/12 |
