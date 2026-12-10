import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as path from 'node:path';
import * as net from 'node:net';
import * as os from 'node:os';
import { build as esbuild } from 'esbuild';
import { zipSync } from 'fflate';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

const MCP_PORT = 3900;
/** MCP 服务是否真的在监听；界面据此显示在线或离线，而不是无条件显示在线 */
let mcpOnline = false;

let mainWindow: BrowserWindow | null = null;
let activeProjectDir: string | null = app.isPackaged ? path.join(app.getPath('documents'), 'VNES_CP', 'GameCards', 'demo') : path.resolve(__dirname, '../../OrigionalGameCards/demo');
const runtimeLogs: Array<{ time: string; level: string; message: string }> = [];

let activeNetServer: net.Server | null = null;
let activeNetSocket: net.Socket | null = null;
let netPeers: Array<{ socket: net.Socket; playerIndex: number }> = [];
let myPlayerIndex = 0;

function closeNetConnections() {
  for (const peer of netPeers) {
    peer.socket.destroy();
  }
  netPeers = [];
  if (activeNetServer) {
    activeNetServer.close();
    activeNetServer = null;
  }
  if (activeNetSocket) {
    activeNetSocket.destroy();
    activeNetSocket = null;
  }
  myPlayerIndex = 0;
}

function getLocalIps(): string[] {
  const ips: string[] = [];
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips.length > 0 ? ips : ['127.0.0.1'];
}

function pushLog(level: string, message: string) {
  runtimeLogs.push({ time: new Date().toISOString(), level, message });
  if (runtimeLogs.length > 200) runtimeLogs.shift();
}

/** 解析工程目录内的相对路径，拒绝越界访问（含同级前缀目录与绝对路径） */
function resolveInside(base: string, rel: string): string {
  const target = path.resolve(base, rel);
  const check = path.relative(base, target);
  if (check === '' || check.startsWith('..') || path.isAbsolute(check)) {
    throw new Error('禁止越权访问工程外部文件');
  }
  return target;
}

// ---------------------------------------------------------------------------
// 1. 工具函数：工程文件树扫描、静态安检与内存制卡
// ---------------------------------------------------------------------------
function listProjectFiles(dir: string, base = dir): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    if (item.name === 'node_modules' || item.name.startsWith('.')) continue;
    const full = path.join(dir, item.name);
    if (item.isDirectory()) {
      results.push(...listProjectFiles(full, base));
    } else {
      results.push(path.relative(base, full).replace(/\\/g, '/'));
    }
  }
  return results;
}

function lintCardSource(source: string): string[] {
  const errors: string[] = [];
  const rules = [
    { re: /\b(window|document)\./, msg: '禁止直接操作 window 或 document，请改用 CardSDK。' },
    { re: /\b(localStorage|sessionStorage)\b/, msg: '禁止使用 localStorage，请改用 CardSDK.storage。' },
    { re: /\bfetch\s*\(|\bXMLHttpRequest\b/, msg: '禁止发起外部网络请求，请用 CardSDK.fs。' },
    { re: /\bMath\.random\s*\(/, msg: '禁止使用 Math.random()，请改用 CardSDK.rng。' },
    { re: /\bexport\s+default\b/, msg: '请勿使用 export default，末尾直接调用 CardSDK.registerGame(...)。' },
  ];
  source.split(/\r?\n/).forEach((line, i) => {
    const t = line.trim();
    if (t.startsWith('//') || t.startsWith('*')) return;
    for (const r of rules) {
      if (r.re.test(line)) errors.push(`第 ${i + 1} 行：${r.msg}`);
    }
  });
  if (!/CardSDK\.registerGame\s*\(/.test(source)) {
    errors.push('未检测到 CardSDK.registerGame(...) 调用。');
  }
  return errors;
}

async function compileProjectToCard(projectDir: string): Promise<{ bytes: Uint8Array; manifest: Record<string, unknown> }> {
  const manifestPath = path.join(projectDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`未在 "${projectDir}" 找到 manifest.json`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
  if (typeof manifest.author !== 'string' || !manifest.author.trim()) throw new Error('打包失败：manifest.json 必须填写开发者签名 "author"');
  if (typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(manifest.version.trim())) throw new Error('打包失败：manifest.json 必须填写有效的语义化版本号 "version"（如 "1.0.0"）');
  const entry = [manifest.entry, 'game.ts', 'game.js'].find(
    (f) => f && fs.existsSync(path.join(projectDir, f))
  );
  if (!entry) {
    throw new Error('未找到入口脚本 (game.ts / game.js)');
  }

  const entrySource = fs.readFileSync(path.join(projectDir, entry), 'utf-8');
  const lintErrors = lintCardSource(entrySource);
  if (lintErrors.length > 0) {
    throw new Error(`静态安检未通过：\n${lintErrors.join('\n')}`);
  }

  const built = await esbuild({
    entryPoints: [path.join(projectDir, entry)],
    bundle: true,
    minify: false,
    format: 'iife',
    target: ['es2020'],
    write: false,
  });

  const zipEntries: Record<string, Uint8Array> = {
    'manifest.json': Buffer.from(JSON.stringify({ ...manifest, entry: 'game.js' }, null, 2)),
    'game.js': built.outputFiles[0].contents,
  };

  const assetsDir = path.join(projectDir, 'assets');
  if (fs.existsSync(assetsDir)) {
    for (const rel of listProjectFiles(assetsDir, projectDir)) {
      zipEntries[rel] = new Uint8Array(fs.readFileSync(path.join(projectDir, rel)));
    }
  }

  return { bytes: zipSync(zipEntries, { level: 6 }), manifest };
}

// ---------------------------------------------------------------------------
// 2. 启动本地 MCP Server（Streamable HTTP: http://127.0.0.1:3900/mcp）
// ---------------------------------------------------------------------------
type VnesrToolHandler = (args: Record<string, any>) => Promise<CallToolResult>;

/** 注册 MCP 工具的薄封装：入参形状与回调在这里一次性定型，8 处调用不再各自触发 SDK 的泛型推导 */
function registerTool(server: McpServer, name: string, description: string, shape: z.ZodRawShape, cb: VnesrToolHandler): void {
  (server.tool as (name: string, description: string, shape: z.ZodRawShape, cb: VnesrToolHandler) => void)(name, description, shape, cb);
}

function createMcpServer(): McpServer {
  const server = new McpServer({ name: 'vnesr-pc-mcp', version: '1.0.0' });

  registerTool(server, 'vnesr_get_project_tree', '获取当前 VNESR_PC 打开的卡带工程目录与文件列表', {}, async (): Promise<CallToolResult> => {
    if (!activeProjectDir || !fs.existsSync(activeProjectDir)) {
      return { content: [{ type: 'text', text: '当前未打开任何卡带工程目录。' }] };
    }
    const files = listProjectFiles(activeProjectDir);
    return {
      content: [{ type: 'text', text: JSON.stringify({ projectDir: activeProjectDir, files }, null, 2) }],
    };
  });

  registerTool(
    server,
    'vnesr_read_file',
    '读取当前卡带工程内的指定文件内容',
    { relativePath: z.string().describe('相对于卡带工程根目录的路径，如 game.ts 或 manifest.json') },
    async ({ relativePath }): Promise<CallToolResult> => {
      if (!activeProjectDir) throw new Error('未打开工程目录');
      const target = resolveInside(activeProjectDir, relativePath);
      const content = fs.readFileSync(target, 'utf-8');
      return { content: [{ type: 'text', text: content }] };
    }
  );

  registerTool(
    server,
    'vnesr_write_file',
    '写入卡带源码并自动执行 CardSDK 静态安检',
    {
      relativePath: z.string().describe('目标相对路径，如 game.ts 或 manifest.json'),
      content: z.string().describe('完整文件内容'),
    },
    async ({ relativePath, content }): Promise<CallToolResult> => {
      if (!activeProjectDir) throw new Error('未打开工程目录');
      const target = resolveInside(activeProjectDir, relativePath);

      if (relativePath.endsWith('.ts') || relativePath.endsWith('.js')) {
        const errors = lintCardSource(content);
        if (errors.length > 0) {
          return {
            isError: true,
            content: [{ type: 'text', text: `写入被安检拦截，请修复后再试：\n${errors.join('\n')}` }],
          };
        }
      }

      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content, 'utf-8');
      mainWindow?.webContents.send('vnesr:tree-updated');
      return { content: [{ type: 'text', text: `已保存 ${relativePath} 并通过静态安检。` }] };
    }
  );

  registerTool(server, 'vnesr_hot_reload', '编译当前工程并在 VNESR_PC 窗口中立即热重载运行', {}, async (): Promise<CallToolResult> => {
    if (!activeProjectDir) throw new Error('未打开工程目录');
    const { bytes, manifest } = await compileProjectToCard(activeProjectDir);
    mainWindow?.webContents.send('vnesr:hot-reload', Array.from(bytes));
    pushLog('info', `[MCP] 已触发热重载: ${String(manifest.name)}`);
    return { content: [{ type: 'text', text: `热重载成功：${String(manifest.name)} (${bytes.byteLength} bytes)` }] };
  });

  registerTool(server, 'vnesr_get_logs', '获取 VNESR_PC 运行时的最新控制台日志与报错', {}, async (): Promise<CallToolResult> => {
    return { content: [{ type: 'text', text: JSON.stringify(runtimeLogs.slice(-50), null, 2) }] };
  });

  registerTool(
    server,
    'vnesr_pack_card',
    '将当前工程打包导出为 .card 文件到指定目录（默认输出到 VNES_CP/GameCards/）',
    { outputPath: z.string().optional().describe('可选输出 .card 路径') },
    async ({ outputPath }): Promise<CallToolResult> => {
      if (!activeProjectDir) throw new Error('未打开工程目录');
      const { bytes, manifest } = await compileProjectToCard(activeProjectDir);
      const idSlug = String(manifest.id || 'game').split('.').pop();
      const dest = outputPath
        ? path.resolve(outputPath)
        : (app.isPackaged ? path.join(app.getPath('documents'), 'VNES_CP', 'GameCards', `${idSlug}.card`) : path.resolve(__dirname, `../../GameCards/${idSlug}.card`));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, bytes);
      return { content: [{ type: 'text', text: `导出成功: ${dest} (${(bytes.byteLength / 1024).toFixed(1)} KB)` }] };
    }
  );

  registerTool(
    server,
    'vnesr_capture_screenshot',
    '截取游戏运行画面的屏幕截图（PNG base64）',
    {},
    async (): Promise<CallToolResult> => {
      if (!mainWindow) throw new Error('主窗口未就绪');
      const rect = await new Promise<Electron.Rectangle | undefined>((resolve) => {
        const timer = setTimeout(() => resolve(undefined), 3000);
        ipcMain.once('vnesr:canvas-rect-reply', (_e, bounds) => {
          clearTimeout(timer);
          resolve(bounds);
        });
        mainWindow?.webContents.send('vnesr:request-canvas-rect');
      });
      const img = await mainWindow.webContents.capturePage(rect);
      const base64 = img.resize({ width: 640, height: 360 }).toPNG().toString('base64');
      return { content: [{ type: 'image', data: base64, mimeType: 'image/png' }] };
    }
  );

  registerTool(
    server,
    'vnesr_list_hexgen_blueprints',
    '扫描工程 assets/maps 目录下的 HexGenEditor (.hexgen.json) 世界蓝图清单',
    {},
    async (): Promise<CallToolResult> => {
      if (!activeProjectDir) throw new Error('未打开工程目录');
      const mapsDir = path.join(activeProjectDir, 'assets', 'maps');
      if (!fs.existsSync(mapsDir)) {
        return { content: [{ type: 'text', text: JSON.stringify([], null, 2) }] };
      }
      const files = fs.readdirSync(mapsDir).filter((f) => f.endsWith('.hexgen.json'));
      const blueprints = files.map((file) => {
        const fullPath = path.join(mapsDir, file);
        const relPath = path.join('assets', 'maps', file).replace(/\\/g, '/');
        try {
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
        } catch {
          return { path: relPath, profile: null, seed: null, seedInput: null, resolution: null, nodeCount: 0, wireCount: null };
        }
      });
      return { content: [{ type: 'text', text: JSON.stringify(blueprints, null, 2) }] };
    }
  );

  return server;
}

function startMcpServer(onSettled: () => void) {
  // 无论监听成功还是失败都只回调一次
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    onSettled();
  };

  const httpServer = http.createServer(async (req, res) => {
    if (req.url === '/mcp') {
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on('close', () => { transport.close(); });
      await createMcpServer().connect(transport);
      await transport.handleRequest(req, res);
    } else {
      res.writeHead(404);
      res.end('VNESR_PC MCP Endpoint is at /mcp');
    }
  });

  // 端口被占用（典型：同时开了第二个实例）时 listen 会触发 error 事件；不处理的话它会成为主进程的未捕获异常
  httpServer.on('error', (err) => {
    mcpOnline = false;
    pushLog('error', `[MCP] 本地服务启动失败: ${err.message}（端口 ${MCP_PORT} 是否被其他程序占用？）`);
    settle();
  });
  httpServer.listen(MCP_PORT, '127.0.0.1', () => {
    mcpOnline = true;
    pushLog('info', `[MCP] 本地服务已启动: http://127.0.0.1:${MCP_PORT}/mcp`);
    settle();
  });
}

// ---------------------------------------------------------------------------
// 3. Electron IPC：本地存档桥接与工作台操作
// ---------------------------------------------------------------------------
/**
 * 把任意 key 无损地映射成合法文件名：可用字符原样保留，其余按 UTF-8 百分号编码（`*` 也编码，Windows 文件名不允许它）。
 * `%` 自己一定会被编码，所以编码结果不会和字面量撞车 —— 不同的 key 一定对应不同的文件。
 */
function encodeSaveName(raw: string): string {
  let cleaned: string;
  try {
    cleaned = encodeURIComponent(raw).replace(/\*/g, '%2A');
  } catch {
    cleaned = raw.replace(/[^a-zA-Z0-9._-]/g, '_'); // 孤立代理项这类非法字符串才会走到这里
  }
  // 整串都是点（"."、".."）的文件名同样不放心：把第一个点也编码掉，解码后仍然还原成原样
  return /^\.+$/.test(cleaned) ? '%2E' + cleaned.slice(1) : cleaned;
}

/** encodeSaveName 的逆操作：把文件名还原成游戏当初传入的 key */
function decodeSaveName(name: string): string {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

function getSaveFile(gameId: string, key: string): string {
  const safeId = encodeSaveName(gameId);
  const safeKey = encodeSaveName(key);
  const dir = path.join(app.getPath('userData'), 'saves', safeId);
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${safeKey}.json`);
}

function registerIpcHandlers() {
  ipcMain.handle('vnesr:storage-save', (_e, gameId: string, key: string, val: string) => {
    fs.writeFileSync(getSaveFile(gameId, key), val, 'utf-8');
  });
  ipcMain.handle('vnesr:storage-load', (_e, gameId: string, key: string) => {
    const f = getSaveFile(gameId, key);
    return fs.existsSync(f) ? fs.readFileSync(f, 'utf-8') : null;
  });
  ipcMain.handle('vnesr:storage-remove', (_e, gameId: string, key: string) => {
    const f = getSaveFile(gameId, key);
    if (fs.existsSync(f)) fs.unlinkSync(f);
  });
  ipcMain.handle('vnesr:storage-keys', (_e, gameId: string) => {
    const dir = path.dirname(getSaveFile(gameId, '_'));
    return fs.existsSync(dir)
      ? fs.readdirSync(dir).filter((n) => n.endsWith('.json')).map((n) => decodeSaveName(n.slice(0, -5)))
      : [];
  });
  ipcMain.handle('vnesr:storage-clear', (_e, gameId: string) => {
    const dir = path.dirname(getSaveFile(gameId, '_'));
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  });

  ipcMain.handle('vnesr:select-project', async () => {
    const res = await dialog.showOpenDialog({ properties: ['openDirectory'] });
    if (!res.canceled && res.filePaths[0]) {
      activeProjectDir = res.filePaths[0];
    }
    return activeProjectDir;
  });
  ipcMain.handle('vnesr:get-tree', () =>
    activeProjectDir ? { projectDir: activeProjectDir, files: listProjectFiles(activeProjectDir) } : null
  );
  ipcMain.handle('vnesr:read-file', (_e, rel: string) => {
    if (!activeProjectDir) return '';
    return fs.readFileSync(resolveInside(activeProjectDir, rel), 'utf-8');
  });
  ipcMain.handle('vnesr:write-file', (_e, rel: string, content: string) => {
    if (!activeProjectDir) return;
    const target = resolveInside(activeProjectDir, rel);
    // 目标在子目录里而目录还不存在时先建目录（和 vnesr_write_file 工具的做法一致），否则 writeFileSync 会抛 ENOENT
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, 'utf-8');
  });
  ipcMain.handle('vnesr:compile-card', async () => {
    if (!activeProjectDir) throw new Error('未选择工程目录');
    const { bytes } = await compileProjectToCard(activeProjectDir);
    return Array.from(bytes);
  });
  ipcMain.handle('vnesr:push-log', (_e, level: string, msg: string) => pushLog(level, msg));
  ipcMain.handle('vnesr:get-mcp-url', () =>
    mcpOnline ? `http://127.0.0.1:${MCP_PORT}/mcp` : null
  );
  ipcMain.handle('vnesr:save-hexgen-blueprint', (_e, name: string, jsonText: string) => {
    if (!activeProjectDir) throw new Error('未选择工程目录');
    const safeName = (name || '').replace(/[^a-zA-Z0-9._-]/g, '_') || 'world';
    const relPath = path.join('assets', 'maps', `${safeName}.hexgen.json`);
    const target = path.join(activeProjectDir, relPath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, jsonText, 'utf-8');
    mainWindow?.webContents.send('vnesr:tree-updated');
    pushLog('info', `[HGE] 已落地世界蓝图: assets/maps/${safeName}.hexgen.json`);
    return relPath.replace(/\\/g, '/');
  });
  ipcMain.handle('vnesr:get-hge-url', () => {
    const candidates = app.isPackaged
      ? [path.join(process.resourcesPath, 'hge', 'index.html')]
      : [
          path.resolve(__dirname, '../../HexGen/HexGenEditor/dist/index.html'),
          path.resolve(__dirname, '../../HexGenEditor/dist/index.html'),
        ];
    const found = candidates.find((p) => fs.existsSync(p));
    return found ? `file:///${found.replace(/\\/g, '/')}` : null;
  });

  ipcMain.handle('vnesr:get-mcp-skill', () => {
    const bridgePath = app.isPackaged
      ? path.join(process.resourcesPath, 'mcp-stdio-bridge.mjs')
      : path.resolve(__dirname, '../mcp-stdio-bridge.mjs');
    const httpConfig = { url: `http://127.0.0.1:${MCP_PORT}/mcp` };
    const stdioConfig = { command: 'node', args: [bridgePath] };
    const skillMarkdown = `# VNESR_PC MCP Server Configuration & Skill Prompt

## MCP Endpoints
- **HTTP Endpoint**: \`http://127.0.0.1:${MCP_PORT}/mcp\`
- **Stdio Bridge**: \`node "${bridgePath}"\`

## Available MCP Tools (8 tools)
1. \`vnesr_get_project_tree\`: 获取当前工程目录与文件清单。
2. \`vnesr_read_file\`: 读取工程内的文件源码。
3. \`vnesr_write_file\`: 写入卡带源码并执行 CardSDK 静态安检。
4. \`vnesr_hot_reload\`: 编译卡带并在窗口中热重载生效。
5. \`vnesr_get_logs\`: 读取运行时日志与异常报错。
6. \`vnesr_pack_card\`: 打包输出 .card 卡带文件。
7. \`vnesr_capture_screenshot\`: 实时捕获游戏窗口画面截图。
8. \`vnesr_list_hexgen_blueprints\`: 扫描并罗列世界蓝图清单。`;
    return { httpConfig, stdioConfig, skillMarkdown };
  });

  ipcMain.handle('vnesr:export-mcp-config', async () => {
    const bridgePath = app.isPackaged
      ? path.join(process.resourcesPath, 'mcp-stdio-bridge.mjs')
      : path.resolve(__dirname, '../mcp-stdio-bridge.mjs');
    const res = await dialog.showSaveDialog({
      defaultPath: 'vnesr-mcp-config.json',
      filters: [{ name: 'JSON Configuration', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return null;
    const configPayload = {
      mcpServers: {
        'vnesr-pc-http': { url: `http://127.0.0.1:${MCP_PORT}/mcp` },
        'vnesr-pc-stdio': { command: 'node', args: [bridgePath] },
      },
    };
    fs.writeFileSync(res.filePath, JSON.stringify(configPayload, null, 2), 'utf-8');
    return res.filePath;
  });

  ipcMain.handle('vnesr:net-host', async (_e, port = 3901) => {
    closeNetConnections();
    myPlayerIndex = 0;
    let nextIndex = 1;

    const server = net.createServer((socket) => {
      // 用 StringDecoder 解码：多字节字符（中文）跨 TCP 包时，逐包 toString('utf-8') 会把它切成乱码
      socket.setEncoding('utf8');
      const pIndex = nextIndex++;
      const peerEntry = { socket, playerIndex: pIndex };
      netPeers.push(peerEntry);

      const broadcastPeers = () => {
        const peerCount = netPeers.length + 1;
        mainWindow?.webContents.send('vnesr:net-peer-change', peerCount);
        const payload = JSON.stringify({ type: 'peers', peerCount }) + '\n';
        for (const p of netPeers) {
          p.socket.write(payload);
        }
      };

      socket.write(JSON.stringify({ type: 'assign', playerIndex: pIndex, peerCount: netPeers.length + 1 }) + '\n');
      broadcastPeers();

      let buffer = '';
      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf-8');
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.type === 'msg') {
              const targetIndex = msg.targetIndex;
              if (targetIndex === undefined || targetIndex === 0) {
                mainWindow?.webContents.send('vnesr:net-message', pIndex, msg.data);
              }
              const outLine = JSON.stringify({ type: 'msg', fromIndex: pIndex, targetIndex, data: msg.data }) + '\n';
              for (const other of netPeers) {
                if (other.playerIndex !== pIndex && (targetIndex === undefined || other.playerIndex === targetIndex)) {
                  other.socket.write(outLine);
                }
              }
            }
          } catch {}
        }
      });

      const removePeer = () => {
        netPeers = netPeers.filter((p) => p !== peerEntry);
        broadcastPeers();
      };
      socket.on('close', removePeer);
      socket.on('error', removePeer);
    });

    activeNetServer = server;
    try {
      await new Promise<void>((resolve, reject) => {
        const onError = (err: Error) => reject(new Error(`监听端口 ${port} 失败（可能已被占用）: ${err.message}`));
        server.once('error', onError);
        server.listen(port, '0.0.0.0', () => {
          server.off('error', onError);
          resolve();
        });
      });
    } catch (err) {
      activeNetServer = null;
      throw err;
    }
    mainWindow?.webContents.send('vnesr:net-peer-change', 1);
    return { ips: getLocalIps(), port, localPlayerIndex: 0 };
  });

  ipcMain.handle('vnesr:net-join', async (_e, host: string, port = 3901) => {
    closeNetConnections();
    return new Promise((resolve, reject) => {
      const socket = net.connect(port, host, () => {
        activeNetSocket = socket;
      });
      socket.setEncoding('utf8');
      let resolved = false;
      let buffer = '';
      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf-8');
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line);
            if (msg.type === 'assign') {
              myPlayerIndex = msg.playerIndex;
              mainWindow?.webContents.send('vnesr:net-peer-change', msg.peerCount);
              if (!resolved) {
                resolved = true;
                resolve({ localPlayerIndex: msg.playerIndex, peerCount: msg.peerCount });
              }
            } else if (msg.type === 'peers') {
              mainWindow?.webContents.send('vnesr:net-peer-change', msg.peerCount);
            } else if (msg.type === 'msg') {
              mainWindow?.webContents.send('vnesr:net-message', msg.fromIndex, msg.data);
            }
          } catch {}
        }
      });
      socket.on('close', () => {
        // 主动断开（leave / 切换房间）时 activeNetSocket 已经被清空，不算掉线
        if (activeNetSocket !== socket) return;
        activeNetSocket = null;
        // 连接意外断开（典型：房主退出了）要单独通知界面，否则界面只知道人数变回 1，仍以为自己还在房间里
        mainWindow?.webContents.send('vnesr:net-peer-change', 1);
        mainWindow?.webContents.send('vnesr:net-closed');
      });
      socket.on('error', (err) => {
        if (!resolved) {
          resolved = true;
          reject(err);
        }
      });
    });
  });

  ipcMain.handle('vnesr:net-send', (_e, data: unknown, targetIndex?: number) => {
    if (activeNetServer) {
      const line = JSON.stringify({ type: 'msg', fromIndex: 0, targetIndex, data }) + '\n';
      for (const peer of netPeers) {
        if (targetIndex === undefined || peer.playerIndex === targetIndex) {
          peer.socket.write(line);
        }
      }
    } else if (activeNetSocket) {
      activeNetSocket.write(JSON.stringify({ type: 'msg', targetIndex, data }) + '\n');
    }
  });

  ipcMain.handle('vnesr:net-leave', () => {
    closeNetConnections();
    mainWindow?.webContents.send('vnesr:net-peer-change', 1);
  });
}

app.whenReady().then(() => {
  registerIpcHandlers();

  // MCP 服务监听成功或失败之后才开窗口，保证窗口第一次询问时拿到的在线状态是准确的
  startMcpServer(createMainWindow);
});

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 740,
    title: 'VNESR_PC v0.2.0_alpha — Virtual NES Runner & Workbench',
    backgroundColor: '#0d0e12',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const wc = mainWindow.webContents;
  // 渲染进程里跑着不可信的卡带代码：禁止跳转到别的页面，也禁止用 window.open 新开窗口
  // （新窗口会带上同一个 preload，等于把 vnesrBridge 交给任意外部页面）。
  // 判断条件留了「目标地址就是当前地址」这一种情况：那是页面在重新加载自己（location.reload()），要放行
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (event, url) => {
    if (url !== wc.getURL()) event.preventDefault();
  });

  void mainWindow.loadFile(path.resolve(__dirname, '../dist-renderer/workbench.html'));
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
