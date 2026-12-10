// 把示例扩展包整理成一个可以直接交给 tools/vnes-pack.mjs 的源目录，发布包里那张扩展包由它重新打包。
// 示例目录里有好几份名字差不多的扩展包，哪一份能和主卡带握手，各版工作区不一样
// （0.1.1 时是 extracard(1).zip，0.2.0 时是不带括号的那个），所以按清单内容认，不按文件名认：
// 要找的是「带 cid / allowedCards / author，并且和 neondodge.card 的白名单互相认得」的那一份，必须恰好一个。
// 数据文件原样取出。vnes-pack.mjs 要求清单里有 sdkVersion，补上这一个字段（加载器不读它）。
// 用法：node stage_dlc.mjs <输出目录>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..').replace(/\\/g, '/');
const NEON = ROOT + '/GameCards/NeonDodge';
const CARD = NEON + '/neondodge.card';
const require = createRequire(ROOT + '/OrigionalGameCards/package.json');
const { unzipSync, strFromU8 } = require('fflate');

const outDir = process.argv[2];
if (!outDir) {
  console.error('用法：node stage_dlc.mjs <输出目录>');
  process.exit(2);
}
const readJson = (file, entry) => JSON.parse(strFromU8(unzipSync(new Uint8Array(fs.readFileSync(file)))[entry]));

const card = readJson(CARD, 'manifest.json');
console.log(`主卡带 ${path.basename(CARD)}：${card.name} v${card.version}  id=${card.id}  cid=${card.cid}  允许的扩展包=${JSON.stringify(card.allowedExtras || null)}`);
if (!card.cid || !Array.isArray(card.allowedExtras) || card.allowedExtras.length === 0) {
  console.error('主卡带没有 cid / allowedExtras，没法按白名单配对');
  process.exit(1);
}

const candidates = [];
for (const name of fs.readdirSync(NEON).sort()) {
  if (!/\.extracard[^.]*\.zip$/i.test(name)) continue;
  const file = path.join(NEON, name);
  let m;
  try {
    m = readJson(file, 'extra-manifest.json');
  } catch (e) {
    console.log(`  ${name}：读不出 extra-manifest.json（${e.message}）`);
    continue;
  }
  const allowed = Array.isArray(m.allowedCards) ? m.allowedCards.map((c) => c && c.cid) : null;
  const pairs = !!m.cid && !!m.author && Array.isArray(allowed) && allowed.includes(card.cid) && card.allowedExtras.some((c) => c.cid === m.cid) && (!m.targetCardId || m.targetCardId === card.id);
  console.log(`  ${name}：cid=${JSON.stringify(m.cid ?? null)}  author=${JSON.stringify(m.author ?? null)}  allowedCards=${JSON.stringify(allowed)}  → ${pairs ? '和主卡带互相认得' : '配不上'}`);
  if (pairs) candidates.push({ name, file });
}
if (candidates.length !== 1) {
  console.error(`\n能和主卡带配对的扩展包找到 ${candidates.length} 个（应当恰好 1 个）：${candidates.map((c) => c.name).join(', ') || '（无）'}`);
  process.exit(1);
}

const SRC = candidates[0].file;
const entries = unzipSync(new Uint8Array(fs.readFileSync(SRC)));
const original = JSON.parse(strFromU8(entries['extra-manifest.json']));
const payload = entries['assets/dlc_missiles.json'];

const manifest = {
  id: original.id,
  author: original.author,
  targetCardId: original.targetCardId,
  name: original.name,
  version: original.version,
  sdkVersion: '1.0', // vnes-pack.mjs 的校验要求；加载器不读这个字段
  priority: original.priority,
  type: original.type,
  license: original.license,
  cid: original.cid,
  allowedCards: original.allowedCards,
};
// 原清单里出现、但上面没有带上来的字段，一个都不该漏
const dropped = Object.keys(original).filter((k) => !(k in manifest));
if (dropped.length) {
  console.error('原清单里还有没带过来的字段：', dropped);
  process.exit(1);
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, 'assets'), { recursive: true });
fs.writeFileSync(path.join(outDir, 'extra-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
fs.writeFileSync(path.join(outDir, 'assets', 'dlc_missiles.json'), payload);
console.log(`\n选用：${SRC}`);
console.log('源目录：', outDir);
console.log(strFromU8(entries['extra-manifest.json']));
console.log('→ 写出的 extra-manifest.json 多了 sdkVersion: "1.0"，其余字段与原清单相同');
console.log('assets/dlc_missiles.json：', payload.length, '字节（原样）');
