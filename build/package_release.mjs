// 一条命令出发布包：整理扩展包 → 出卡带对 → 核对卡带配对 → 打安装包 → 核对打包产物 → 生成 README 并归拢到 Output。
// 本脚本不构建：打的是工作区里现有的构建产物（VNESR_PC/dist-electron、dist-renderer，HexGenEditor/dist，
// OrigionalGameCards/assets/fonts 里的像素字体）。所以顺序是：三个工程各自 npm run build → 跑完回归 → 再运行本脚本。
// 任何一步失败就停下，不会把半成品拷进 Output。
// 用法：node package_release.mjs [--reuse-installer]
//   --reuse-installer：工作目录里已经有打好的安装包和卡带暂存时，不再重新打包，只重做「核对打包产物」和归拢。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..').replace(/\\/g, '/');
const PC = ROOT + '/VNESR_PC';
const CACHE = ROOT + '/_scratch/electron-builder-cache';
const REUSE = process.argv.includes('--reuse-installer');
const pkg = JSON.parse(fs.readFileSync(PC + '/package.json', 'utf8'));
const releaseVersion = pkg.version.split('-')[0];
const INSTALLER_NAME = `VNESR_PC_Alpha-${releaseVersion}.exe`;
const RELEASE_DIR = ROOT + `/Output/VNESR_PC_Alpha-${releaseVersion}`;
const WORK = ROOT + `/_scratch/release-${releaseVersion}`;
const LOGS = WORK + '/logs';
const installer = WORK + `/builder-out/${INSTALLER_NAME}`;

// --- 0. 前置条件 -------------------------------------------------------------------
const need = [
  [PC + '/dist-electron/main.js', 'VNESR_PC 没构建（先在 VNESR_PC 里 npm run build）'],
  [PC + '/dist-electron/preload.js', 'VNESR_PC 没构建'],
  [PC + '/dist-renderer/workbench.html', 'VNESR_PC 没构建'],
  [PC + '/dist-renderer/fonts/fusion-pixel-12px.woff2', '没有像素字体（按 OrigionalGameCards/assets/FONT_SETUP.md 放进 OrigionalGameCards/assets/fonts/ 再构建）'],
  [ROOT + '/HexGenEditor/dist/index.html', 'HexGenEditor 没构建（先在 HexGenEditor 里 npm run build）'],
  [PC + '/node_modules/electron/dist/electron.exe', 'Electron 运行时没装'],
  [CACHE + '/nsis/nsis-3.0.4.1/makensis.exe', '工具链缓存不齐（先跑 prep_toolchain.mjs）'],
  [CACHE + '/nsis/nsis-resources-3.4.1/plugins', '工具链缓存不齐（先跑 prep_toolchain.mjs）'],
  [CACHE + '/winCodeSign/winCodeSign-2.6.0/rcedit-x64.exe', '工具链缓存不齐（先跑 prep_toolchain.mjs）'],
];
for (const [f, why] of need) if (!fs.existsSync(f)) {
  console.error(`✗ 缺 ${f}\n  ${why}`);
  process.exit(1);
}
if (!fs.readdirSync(ROOT + '/OrigionalGameCards/docs').some((n) => fs.statSync(path.join(ROOT, 'OrigionalGameCards/docs', n)).isFile())) {
  console.error('✗ OrigionalGameCards/docs 里没有文件');
  process.exit(1);
}
// 复用模式下，安装包和卡带暂存都还在才跳过；缺哪样就照常从头来（那样要先清掉工作目录）
const haveStaging = REUSE && ['neondodge.card', 'neondodge_dlc_missiles.extracard'].every((f) => fs.existsSync(WORK + '/staging/' + f));
const haveInstaller = REUSE && fs.existsSync(installer) && fs.existsSync(WORK + '/builder-out/nsis-scripts/installer.nsi');
if (!haveInstaller) fs.rmSync(WORK, { recursive: true, force: true });
fs.mkdirSync(LOGS, { recursive: true });
console.log(`发布目录：${RELEASE_DIR}\n工作目录：${WORK}${haveInstaller ? '\n（复用已有的安装包，不重新打包；仍然重做核对）' : ''}\n`);

const run = (title, args) => {
  console.log(`\n======== ${title}`);
  const t0 = Date.now();
  const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', timeout: 30 * 60 * 1000, maxBuffer: 256 * 1024 * 1024 });
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  fs.writeFileSync(path.join(LOGS, title.replace(/[^\w一-龥]+/g, '_') + '.log'), out);
  console.log(out.replace(/\x1b\[[0-9;]*m/g, '').trimEnd().split('\n').slice(-14).join('\n'));
  const code = r.status === null ? 1 : r.status;
  console.log(`-------- ${title}：${code === 0 ? '通过' : `失败（退出码 ${code}${r.signal ? ' ' + r.signal : ''}）`}，${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
  if (code !== 0) process.exit(code);
};

if (!haveStaging) {
  // --- 1–3. 卡带对（先出在工作目录里，全部核对通过后才进 Output） -----------------------
  run('1 整理扩展包', [`${HERE}/stage_dlc.mjs`, WORK + '/dlc-src']);
  run('2 出卡带对', [`${HERE}/build_cards.mjs`, WORK + '/dlc-src', WORK + '/staging']);
  run('3 核对卡带配对', ['--experimental-strip-types', `${HERE}/verify_cards.mjs`, WORK + '/staging']);
}

// --- 4–5. 安装包 -------------------------------------------------------------------
if (!haveInstaller) run('4 打安装包', [`${HERE}/run_builder.mjs`, WORK + '/builder-out', CACHE, LOGS + '/electron-builder.log']);
run('5 核对打包产物', [`${HERE}/verify_package.mjs`, WORK + '/builder-out']);

// --- 6. README、卡带对、安装包、许可文本归拢到发布目录 --------------------------------
run('6 README 与归拢', [`${HERE}/make_readme.mjs`, installer, WORK + '/staging']);

// --- 7. 发布目录清单 -----------------------------------------------------------------
console.log('\n======== 发布目录内容');
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const walk = (dir) =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]))
    .sort();
let total = 0;
for (const f of walk(RELEASE_DIR)) {
  const size = fs.statSync(f).size;
  total += size;
  console.log(`  ${(size / 1024).toFixed(1).padStart(10)} KB  ${sha(f).slice(0, 16)}  ${path.relative(RELEASE_DIR, f)}`);
}
console.log(`  共 ${(total / 1024 / 1024).toFixed(1)} MB`);
console.log('\n证据（日志、NSIS 脚本、核对结果）在 ' + WORK);
