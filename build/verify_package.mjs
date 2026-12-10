// 打包产物的静态核对：免安装目录（win-unpacked）里有没有该有的文件、装进安装目录的 docs、内嵌的 HGE 编辑器、
// 像素字体、版本号、运行时依赖；安装程序 exe 的版本信息和运行权限级别；留存的 NSIS 脚本里向导的页面顺序。
// 核对的都是「逐字节相同」：包里的文件必须和工作区里刚构建出来、刚跑过回归的那份完全一样。
// 用法：node verify_package.mjs <输出目录（里面有 win-unpacked/、安装包、nsis-scripts/）>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..').replace(/\\/g, '/');
const PC = ROOT + '/VNESR_PC';
const DOCS = ROOT + '/OrigionalGameCards/docs';
const HGE_DIST = ROOT + '/HexGenEditor/dist';
const outDir = process.argv[2];
if (!outDir) {
  console.error('用法：node verify_package.mjs <输出目录>');
  process.exit(2);
}
const pkg = JSON.parse(fs.readFileSync(PC + '/package.json', 'utf8'));
const releaseVersion = pkg.version.split('-')[0];
const installer = path.join(outDir, `VNESR_PC_Alpha-${releaseVersion}.exe`);
const winUnpacked = path.join(outDir, 'win-unpacked');
const appDir = path.join(winUnpacked, 'resources', 'app');

const results = [];
const check = (id, ok, evidence) => {
  results.push({ id, ok: !!ok, evidence: String(evidence ?? '') });
  console.log(`${ok ? '  ✓' : '✗'} ${id}${ok ? '' : '   ← ' + String(evidence ?? '').slice(0, 600)}`);
};
const walk = (dir, base = dir) =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name), base) : [path.relative(base, path.join(dir, e.name)).replace(/\\/g, '/')]))
    .sort();
const sha256 = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const read = (f) => fs.readFileSync(f);

console.log(`\n[1] 免安装目录 ${winUnpacked}`);
if (!fs.existsSync(appDir)) {
  check('layout.appDir', false, '没有 resources/app');
} else {
  const files = walk(appDir);
  console.log(`  应用文件 ${files.length} 个；顶层：${[...new Set(files.map((f) => f.split('/')[0]))].sort().join(', ')}`);
  check('layout.noAsar', !fs.existsSync(path.join(winUnpacked, 'resources', 'app.asar')), 'resources/app.asar 不该存在（esbuild 的 exe 要能被 spawn）');
  for (const p of ['dist-electron/main.js', 'dist-electron/preload.js', 'dist-renderer/workbench.html', 'dist-renderer/fonts/fusion-pixel-12px.woff2', 'package.json', 'node_modules/@esbuild/win32-x64/esbuild.exe']) {
    check('layout.file ' + p, files.includes(p));
  }
  // 包里的关键文件和工作区的构建产物逐字节相同（package.json 不比：electron-builder 打包时本来就会改写它，
  // 去掉 build、scripts、devDependencies；它的版本号和入口另外核对）
  for (const [inApp, src] of [
    ['dist-electron/main.js', PC + '/dist-electron/main.js'],
    ['dist-electron/preload.js', PC + '/dist-electron/preload.js'],
    ['dist-renderer/workbench.html', PC + '/dist-renderer/workbench.html'],
    ['dist-renderer/fonts/fusion-pixel-12px.woff2', ROOT + '/OrigionalGameCards/assets/fonts/fusion-pixel-12px.woff2'],
  ]) {
    const same = files.includes(inApp) && sha256(path.join(appDir, inApp)) === sha256(src);
    check('bytes.sameAsBuild ' + inApp, same, same ? 'sha256 ' + sha256(src).slice(0, 16) : '和 ' + src + ' 不同');
  }
  // main.js 直接 require 的运行时依赖都在
  const mainJs = read(path.join(appDir, 'dist-electron/main.js')).toString('utf8');
  const deps = [...new Set([...mainJs.matchAll(/require\("([^".][^"]*)"\)/g)].map((m) => (m[1].startsWith('@') ? m[1].split('/').slice(0, 2).join('/') : m[1].split('/')[0])))];
  const missing = deps.filter((d) => d !== 'electron' && !d.startsWith('node:') && !files.includes(`node_modules/${d}/package.json`));
  check('layout.mainDeps', missing.length === 0, missing.length ? '缺：' + missing.join(', ') : deps.join(', '));
  const appPkg = JSON.parse(read(path.join(appDir, 'package.json')).toString('utf8'));
  check('pkg.versionAndMain', appPkg.version === pkg.version && appPkg.main === 'dist-electron/main.js', `包内 version=${appPkg.version} main=${appPkg.main}（源码 ${pkg.version}）`);
}

console.log('\n[2] 随程序安装的文档 docs\\');
const docsDir = path.join(winUnpacked, 'docs');
const srcDocs = fs.readdirSync(DOCS).filter((n) => fs.statSync(path.join(DOCS, n)).isFile()).sort();
const gotDocs = fs.existsSync(docsDir) ? walk(docsDir) : [];
check('docs.sameFileList', JSON.stringify(gotDocs) === JSON.stringify(srcDocs), `包里 ${gotDocs.length} 个：${gotDocs.join('、')}；源码 ${srcDocs.length} 个`);
let docsSame = gotDocs.length === srcDocs.length;
for (const n of srcDocs) {
  const inPack = path.join(docsDir, n);
  const same = fs.existsSync(inPack) && sha256(inPack) === sha256(path.join(DOCS, n));
  if (!same) docsSame = false;
  check('docs.byteIdentical ' + n, same);
}

console.log('\n[3] 内嵌的 HGE 编辑器 resources\\hge');
const hgeDir = path.join(winUnpacked, 'resources', 'hge');
const srcHge = fs.existsSync(HGE_DIST) ? walk(HGE_DIST) : [];
const gotHge = fs.existsSync(hgeDir) ? walk(hgeDir) : [];
let hgeSame = JSON.stringify(gotHge) === JSON.stringify(srcHge) && srcHge.length > 0;
if (hgeSame) for (const f of srcHge) if (sha256(path.join(hgeDir, f)) !== sha256(path.join(HGE_DIST, f))) hgeSame = false;
check('hge.byteIdenticalToDist', hgeSame, `HexGenEditor/dist 里 ${srcHge.length} 个文件：${srcHge.join(', ')}；resources/hge 里 ${gotHge.length} 个`);
check('hge.indexHtml', fs.existsSync(path.join(hgeDir, 'index.html')));
check('resources.mcpStdioBridge', fs.existsSync(path.join(winUnpacked, 'resources', 'mcp-stdio-bridge.mjs')) && sha256(path.join(winUnpacked, 'resources', 'mcp-stdio-bridge.mjs')) === sha256(PC + '/mcp-stdio-bridge.mjs'));
console.log(`  resources/ 顶层：${fs.readdirSync(path.join(winUnpacked, 'resources')).sort().join(', ')}`);

console.log('\n[4] 安装程序 ' + path.basename(installer));
if (!fs.existsSync(installer)) {
  check('installer.exists', false, installer);
} else {
  const buf = read(installer);
  check('installer.exists', buf.length > 50 * 1024 * 1024, `${(buf.length / 1024 / 1024).toFixed(1)} MB`);
  check('installer.isPe', buf[0] === 0x4d && buf[1] === 0x5a, 'MZ 文件头');
  const info = spawnSync('powershell.exe', ['-NoProfile', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $v=(Get-Item -LiteralPath '${installer.replace(/'/g, "''")}').VersionInfo; "ProductName=$($v.ProductName)"; "ProductVersion=$($v.ProductVersion)"; "FileVersion=$($v.FileVersion)"; "FileDescription=$($v.FileDescription)"`], { encoding: 'utf8' });
  const lines = (info.stdout || '').split('\n').map((l) => l.trim()).filter(Boolean);
  for (const l of lines) console.log('  ' + l);
  const get = (k) => (lines.find((l) => l.startsWith(k + '=')) || '').slice(k.length + 1);
  check('installer.productName', get('ProductName') === pkg.build.productName, get('ProductName'));
  check('installer.productVersion', get('ProductVersion') === pkg.version, get('ProductVersion') + `（源码 ${pkg.version}）`);
  // 版本资源里的字符串字段就是源码的 version（0.2.0-alpha）；数值型的 X.X.X.X 在下面 nsis.version 里核对
  check('installer.fileVersion', get('FileVersion') === pkg.version, get('FileVersion'));
  const man = spawnSync('python', ['-I', '-X', 'utf8', path.join(HERE, 'exe_manifest.py'), installer], { encoding: 'utf8' });
  console.log('  ' + (man.stdout || man.stderr || '').trim().replace(/\n/g, '\n  '));
  check('installer.needsAdmin', /executionLevel=requireAdministrator/.test(man.stdout || ''), (man.stdout || man.stderr || '').trim());
}

console.log('\n[5] 留存的 NSIS 脚本');
const scriptDir = path.join(outDir, 'nsis-scripts');
const nsi = path.join(scriptDir, 'installer.nsi');
if (!fs.existsSync(nsi)) {
  check('nsis.scriptSaved', false, nsi);
} else {
  // 留下来的是喂给 makensis 的原文：electron-builder 自己的模板是编译时 !include 进来的，页面顺序、权限级别都写在模板里。
  // 照编译时的做法把模板目录里的 .nsh 展开再查（带绝对路径的是我们的定制和生成的消息文件，原样保留）。
  const TEMPLATES = PC + '/node_modules/app-builder-lib/templates/nsis';
  const expand = (text, depth = 0) =>
    depth > 4
      ? text
      : text.replace(/^[ \t]*!include[ \t]+"([^"]+)"/gm, (m, file) => {
          if (path.isAbsolute(file) || !file.endsWith('.nsh')) return m;
          const full = path.join(TEMPLATES, file);
          return fs.existsSync(full) ? m + '\n' + expand(fs.readFileSync(full, 'utf8'), depth + 1) : m;
        });
  const raw = read(nsi).toString('utf8');
  const text = expand(raw);
  const defs = JSON.parse(read(path.join(scriptDir, 'installer.defines.json')).toString('utf8'));
  const perMachine = defs.defines.INSTALL_MODE_PER_ALL_USERS === null;
  // 向导里各页「插入」的先后。只在 assistedInstaller.nsh（带目录页的模板）展开出来的那一段里找：
  // 脚本把 oneClick.nsh 和 assistedInstaller.nsh 都写了出来、由 !ifdef 各取其一，前一段里也有同名的页。
  const start = text.indexOf('!include "assistedInstaller.nsh"');
  const block = text.slice(start, start + 9000);
  const order = ['!insertmacro customWelcomePage', '!insertmacro MUI_PAGE_DIRECTORY', '!insertmacro MUI_PAGE_INSTFILES', '!insertmacro MUI_PAGE_FINISH'].map((n) => block.indexOf(n));
  const ordered = start >= 0 && order.every((i) => i >= 0) && order.every((v, k) => k === 0 || v > order[k - 1]);
  check('nsis.pageOrder', ordered, ['欢迎页', '选择安装位置页', '安装进度页', '完成页'].map((n, k) => `${n}@${order[k]}`).join(' → '));
  const includePath = path.join(HERE, 'installer.nsh');
  const ours = fs.existsSync(includePath) ? fs.readFileSync(includePath, 'utf8') : '';
  const macroAt = ours.indexOf('!macro customWelcomePage');
  check('nsis.welcomePageIsOurs', raw.includes(includePath.replace(/\//g, '\\')) && macroAt >= 0 && ours.slice(macroAt, ours.indexOf('!macroend', macroAt)).includes('!insertmacro MUI_PAGE_WELCOME'), '欢迎页来自 build/installer.nsh');
  check('nsis.adminLevel', new RegExp(`^\\s*RequestExecutionLevel ${perMachine ? 'admin' : 'user'}\\s*$`, 'm').test(text), perMachine ? '按整台机器安装：RequestExecutionLevel admin' : '按当前用户安装：RequestExecutionLevel user');
  check('nsis.assistedDirPage', text.includes('!ifdef allowToChangeInstallationDirectory') && defs.defines.allowToChangeInstallationDirectory === null && text.includes('StrCpy $0 "$PROGRAMFILES64"') && text.includes('!insertmacro MUI_PAGE_DIRECTORY'), '有「选择安装位置」页，默认位置取 $PROGRAMFILES64');
  console.log(`  定义：APP_FILENAME=${defs.defines.APP_FILENAME}  PRODUCT_NAME=${defs.defines.PRODUCT_NAME}  VERSION=${defs.defines.VERSION}  APP_GUID=${defs.defines.APP_GUID}  oneClick=${defs.defines.ONE_CLICK === undefined ? 'false' : 'true'}`);
  console.log(`  命令：VIProductVersion ${defs.commands.VIProductVersion}`);
  check('nsis.appFilename', defs.defines.APP_FILENAME === pkg.build.productName, defs.defines.APP_FILENAME);
  check('nsis.version', defs.defines.VERSION === pkg.version && String(defs.commands.VIProductVersion) === `${releaseVersion}.0`, `${defs.defines.VERSION} / ${defs.commands.VIProductVersion}`);
}

const pass = results.filter((r) => r.ok).length;
console.log(`\n==== 打包产物核对：${pass}/${results.length} 通过 ====`);
for (const r of results) if (!r.ok) console.log(`  ✗ ${r.id}  ← ${r.evidence}`);
fs.mkdirSync(path.join(outDir, 'verify'), { recursive: true });
fs.writeFileSync(path.join(outDir, 'verify', 'verify-package.json'), JSON.stringify({ pass, total: results.length, results }, null, 2));
if (fs.existsSync(installer)) {
  fs.writeFileSync(path.join(outDir, 'verify', 'installer.sha256'), `${sha256(installer)}  ${path.basename(installer)}\n大小 ${(fs.statSync(installer).size / 1024 / 1024).toFixed(1)} MB\n`);
  console.log(`安装包 sha256 ${sha256(installer)}`);
}
process.exit(pass === results.length ? 0 : 1);
