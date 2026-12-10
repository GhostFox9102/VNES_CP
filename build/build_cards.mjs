// 出两张卡带到指定的输出目录（package_release.mjs 先让它们出在工作目录里，核对通过后再进 Output）：
//   neondodge.card                —— 默认游戏《霓虹避弹》，直接取示例目录里那份 v1.1.0（仓库里只有它的成品，
//                                    demo/game.ts 是不支持扩展包的早期版本，所以这张不重新编译）
//   neondodge_dlc_missiles.extracard —— 用项目自带的 tools/vnes-pack.mjs 从整理好的源目录打出来
// 用法：node build_cards.mjs <扩展包源目录> <Output 目录>
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const [dlcSrc, outDir] = process.argv.slice(2);
if (!dlcSrc || !outDir) {
  console.error('用法：node build_cards.mjs <扩展包源目录> <Output 目录>');
  process.exit(2);
}
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..').replace(/\\/g, '/');
const OG = path.join(ROOT, 'OrigionalGameCards');
const CARD_SRC = path.join(ROOT, 'GameCards', 'NeonDodge', 'neondodge.card');
fs.mkdirSync(outDir, { recursive: true });

const sha256 = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

// 1. 扩展包
const extraOut = path.join(outDir, 'neondodge_dlc_missiles.extracard');
const pack = spawnSync(process.execPath, [path.join(OG, 'tools', 'vnes-pack.mjs'), dlcSrc, extraOut], { cwd: OG, encoding: 'utf8' });
console.log('[vnes-pack]', (pack.stdout || '').trim(), pack.stderr ? '| ' + pack.stderr.trim() : '');
if (pack.status !== 0) {
  console.error('vnes-pack 失败，退出码', pack.status);
  process.exit(1);
}

// 2. 游戏卡带：原样复制，核对哈希
const cardOut = path.join(outDir, 'neondodge.card');
fs.copyFileSync(CARD_SRC, cardOut);
console.log(`neondodge.card  来源 ${CARD_SRC}`);
console.log(`  来源 sha256 ${sha256(CARD_SRC)}`);
console.log(`  输出 sha256 ${sha256(cardOut)}  ${sha256(CARD_SRC) === sha256(cardOut) ? '（相同）' : '（不同！）'}`);
for (const f of [cardOut, extraOut]) console.log(`  ${path.basename(f)}  ${fs.statSync(f).size} 字节`);
