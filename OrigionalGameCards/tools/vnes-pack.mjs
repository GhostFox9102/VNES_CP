#!/usr/bin/env node
/**
 * VNES_CP 卡带打包与静态安检工具
 * 用法：node tools/vnes-pack.mjs <游戏源码目录> [输出路径] [--password <pwd>]
 * 支持打包 .card 与 .extracard，以及可选的 AES-256-GCM 密码加密
 * 依赖：npm i -D esbuild fflate
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { build } from 'esbuild';
import { zipSync } from 'fflate';


// 参数解析：忽略 --password 及其参数以获取位置参数
const rawArgs = process.argv.slice(2);
let password = process.env.VNES_PACK_PASSWORD || '';
const positionalArgs = [];
for (let i = 0; i < rawArgs.length; i++) {
  if (rawArgs[i] === '--password' && i + 1 < rawArgs.length) {
    password = rawArgs[++i];
  } else if (rawArgs[i].startsWith('--password=')) {
    password = rawArgs[i].slice('--password='.length);
  } else {
    positionalArgs.push(rawArgs[i]);
  }
}


const gameDir = path.resolve(positionalArgs[0] || '.');
const customOutPath = positionalArgs[1];


const cardManifestPath = path.join(gameDir, 'manifest.json');
const extraManifestPath = path.join(gameDir, 'extra-manifest.json');
const isExtra = fs.existsSync(extraManifestPath);
const manifestPath = isExtra ? extraManifestPath : cardManifestPath;
const manifestFileName = isExtra ? 'extra-manifest.json' : 'manifest.json';


if (!fs.existsSync(manifestPath)) {
  console.error(`[vnes-pack] 未在 "${gameDir}" 找到 manifest.json 或 extra-manifest.json，请确认目录是否正确。`);
  process.exit(1);
}


const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));


// 基础清单字段校验
if (!manifest.id || !manifest.name || manifest.sdkVersion !== '1.0') {
  console.error(`[vnes-pack] ${manifestFileName} 校验失败：必须包含 id、name，且 sdkVersion 必须为 "1.0"。`);
  process.exit(1);
}


// 硬约束 1：author 必须为非空字符串
if (!manifest.author || !String(manifest.author).trim()) {
  console.error(`[vnes-pack] 硬约束校验失败：${manifestFileName} 中 author 必须为非空字符串。`);
  process.exit(1);
}


// 硬约束 2：version 必须符合 semver 格式
const semverRegex = /^\d+\.\d+\.\d+(-[\w.]+)?$/;
if (!manifest.version || !semverRegex.test(String(manifest.version))) {
  console.error(`[vnes-pack] 硬约束校验失败：${manifestFileName} 中 version "${manifest.version}" 不符合 semver 规范 (如 1.0.0)。`);
  process.exit(1);
}


// 许可协议校验 (支持 MIT, Apache-2.0, GPL-3.0 等常见开源与商业协议)
const validLicenses = ['MIT', 'Apache-2.0', 'GPL-3.0', 'AGPL-3.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'CC-BY-NC-4.0', 'CC-BY-NC-SA-4.0', 'CC0-1.0', 'Proprietary'];
if (!manifest.license) {
  console.warn(`[vnes-pack] 提示：${manifestFileName} 未提供 license 字段，已默认设置为 'MIT'。`);
  manifest.license = 'MIT';
} else if (!validLicenses.includes(manifest.license)) {
  console.error(`[vnes-pack] ${manifestFileName} license "${manifest.license}" 不合法，允许的值: ${validLicenses.join(', ')}`);
  process.exit(1);
}


let bundledCode = null;
if (!isExtra) {
  const entryCandidates = [manifest.entry, 'game.ts', 'game.js'].filter(Boolean);
  const entryFile = entryCandidates.find((f) => fs.existsSync(path.join(gameDir, f)));
  if (!entryFile) {
    console.error('[vnes-pack] 未找到入口脚本 (game.ts 或 game.js)。');
    process.exit(1);
  }


// ---------------------------------------------------------------------------
// 1. 静态代码安检（专治 AI 常见违规写法，输出可直接发给 AI 的人话提示）
// ---------------------------------------------------------------------------
const rawSource = fs.readFileSync(path.join(gameDir, entryFile), 'utf-8');
const lines = rawSource.split(/\r?\n/);
const errors = [];
const warnings = [];


const forbiddenRules = [
  { pattern: /\b(window|document)\./, msg: '禁止直接操作 window 或 document，请改用 CardSDK 提供的接口。' },
  { pattern: /\b(localStorage|sessionStorage)\b/, msg: '禁止使用 localStorage/sessionStorage，请改用 CardSDK.storage.save/load。' },
  { pattern: /\bfetch\s*\(|\bXMLHttpRequest\b/, msg: '禁止发起外部网络请求，卡带内资源请用 CardSDK.fs 读取。' },
  { pattern: /\bMath\.random\s*\(/, msg: '请勿使用 Math.random()，请改用 CardSDK.rng.float() / int() 以支持随机种子复现。' },
  { pattern: /\bexport\s+default\b/, msg: '不要写 export default，请在代码末尾直接调用 CardSDK.registerGame(...)。' },
];


lines.forEach((line, idx) => {
  const trimmed = line.trim();
  if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
  for (const rule of forbiddenRules) {
    if (rule.pattern.test(line)) {
      errors.push(`第 ${idx + 1} 行：${rule.msg}`);
    }
  }
});


if (!/CardSDK\.registerGame\s*\(/.test(rawSource)) {
  errors.push('未检测到 CardSDK.registerGame(...) 调用，游戏将无法启动。');
}


// 简单检测是否在 onUpdate/onRender 中误加载资源
const loopMatch = rawSource.match(/on(?:Update|Render)\s*\([^)]*\)\s*\{[\s\S]*?\n\s*\}/g);
if (loopMatch) {
  for (const block of loopMatch) {
    if (/loadTexture|loadFont|audio\.load|shader\.create/.test(block)) {
      warnings.push('检测到可能在 onUpdate/onRender 主循环中加载资源，请提醒 AI 把所有 load/create 调用移到 onInit() 里！');
    }
  }
}


if (warnings.length > 0) {
  console.warn('\n[vnes-pack 性能警告]');
  warnings.forEach((w) => console.warn(`  - ${w}`));
}


if (errors.length > 0) {
  console.error('\n[vnes-pack 安检未通过] 请把以下提示直接复制发给 AI 让它修复：');
  errors.forEach((e) => console.error(`  ✗ ${e}`));
  process.exit(1);
}


// ---------------------------------------------------------------------------
// 2. 编译打包为单文件 IIFE game.js 并支持加密
// ---------------------------------------------------------------------------
const result = await build({
  entryPoints: [path.join(gameDir, entryFile)],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020'],
  write: false,
  });
  bundledCode = result.outputFiles[0].contents;
}


const zipEntries = {};
if (isExtra) {
  zipEntries['extra-manifest.json'] = Buffer.from(JSON.stringify(manifest, null, 2));
} else {
  const finalManifest = { ...manifest, entry: 'game.js' };
  if (password) {
    const salt = crypto.randomBytes(16);
    const key = crypto.pbkdf2Sync(password, salt, 10000, 32, 'sha256');
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(Buffer.from(bundledCode)), cipher.final()]);
    const authTag = cipher.getAuthTag();
    zipEntries['game.js.enc'] = Buffer.concat([salt, iv, encrypted, authTag]);
    finalManifest.encrypted = true;
  } else {
    zipEntries['game.js'] = bundledCode;
  }
  zipEntries['manifest.json'] = Buffer.from(JSON.stringify(finalManifest, null, 2));
}


const assetsDir = path.join(gameDir, 'assets');
if (fs.existsSync(assetsDir)) {
  const walk = (dir) => {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      if (item.isDirectory()) {
        walk(full);
      } else {
        const rel = path.relative(gameDir, full).replace(/\\/g, '/');
        zipEntries[rel] = new Uint8Array(fs.readFileSync(full));
      }
    }
  };
  walk(assetsDir);
}


const zipped = zipSync(zipEntries, { level: 6 });
const sizeMb = zipped.byteLength / (1024 * 1024);
if (sizeMb > 100) {
  console.warn(`[vnes-pack] 警告：卡带体积 ${sizeMb.toFixed(2)} MB 已超过黄金档 100MB 上限！`);
}


const ext = isExtra ? '.extracard' : '.card';
const idSlug = manifest.id.split('.').pop() || (isExtra ? 'extra' : 'game');
const outPath = path.resolve(customOutPath || `${idSlug}${ext}`);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, zipped);
console.log(`[vnes-pack] 安检通过并打包成功: ${outPath} (${(zipped.byteLength / 1024).toFixed(1)} KB)`);