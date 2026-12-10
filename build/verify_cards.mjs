// 用项目真实的加载器（OrigionalGameCards/src/vnes-loader.ts）核对 Output 里的两张卡带能不能配对：
// 白名单握手是否通过、扩展包是否真的挂上、卡带代码要读的 DLC 文件能否通过 CardSDK.fs 读到。
// 用法：node --experimental-strip-types verify_cards.mjs <Output 目录>
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// 被核对的加载器是项目自己的源码，位置按本脚本所在的 build/ 往上找
const LOADER = pathToFileURL(path.join(HERE, '../OrigionalGameCards/src/vnes-loader.ts'));
const outDir = process.argv[2];
const { unpackCardFileAsync } = await import(LOADER.href);
const read = (name) => new Uint8Array(fs.readFileSync(path.join(outDir, name)));
let ok = true;

// 单独插游戏卡带：应当能跑，但没有 DLC
const alone = await unpackCardFileAsync(read('neondodge.card'));
console.log(`只插 neondodge.card：${alone.manifest.name} v${alone.manifest.version}  cid=${alone.manifest.cid}  扩展包 ${alone.mountedExtras.length} 个  DLC 文件可见=${alone.fs.exists('assets/dlc_missiles.json')}`);

// 一起插
const both = await unpackCardFileAsync(read('neondodge.card'), [read('neondodge_dlc_missiles.extracard')]);
const dlc = both.mountedExtras[0];
console.log(`卡带 + 扩展包一起插：扩展包 ${both.mountedExtras.length} 个`);
if (!dlc) {
  ok = false;
} else {
  console.log(`  扩展包：${dlc.name} v${dlc.version}  cid=${dlc.cid}  允许的主卡带=${JSON.stringify(dlc.allowedCards)}`);
  console.log(`  主卡带允许的扩展包=${JSON.stringify(both.manifest.allowedExtras)}`);
  const visible = both.fs.exists('assets/dlc_missiles.json');
  console.log(`  卡带里 CardSDK.fs.exists('assets/dlc_missiles.json') = ${visible}`);
  if (visible) console.log(`  读到的内容：${JSON.stringify(await both.fs.readJson('assets/dlc_missiles.json'))}`);
  const usesDlc = /dlc_missiles\.json/.test(both.entryCode) && /反弹 & 分裂飞弹已激活/.test(both.entryCode);
  console.log(`  游戏代码里读取 DLC 并显示「DLC: 反弹 & 分裂飞弹已激活」：${usesDlc}`);
  if (!visible || !usesDlc || dlc.cid !== 'NEONDODGEDLC01') ok = false;
}

// 顺序反过来也一样
const reversed = await unpackCardFileAsync(read('neondodge.card'), [read('neondodge_dlc_missiles.extracard')]);
if (reversed.mountedExtras.length !== 1) ok = false;

// 别的卡带不该能用这个扩展包（白名单是双向的）
let rejected = null;
try {
  const unrelated = JSON.parse(JSON.stringify(both.manifest));
  delete unrelated.cid;
  delete unrelated.allowedExtras;
  await unpackExtraCardFor(unrelated, read('neondodge_dlc_missiles.extracard'));
} catch (e) {
  rejected = String(e.message).slice(0, 80);
}
async function unpackExtraCardFor(cardManifest, bytes) {
  const { unpackExtraCard } = await import(LOADER.href);
  return unpackExtraCard(bytes, cardManifest);
}
console.log(`不带 CID 的其他卡带插这个扩展包：${rejected ? '被拒绝（' + rejected + '…）' : '竟然通过了'}`);
if (!rejected) ok = false;

console.log(ok ? '\n两张卡带配对正常' : '\n卡带配对有问题');
process.exit(ok ? 0 : 1);
