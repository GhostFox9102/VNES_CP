// 跑 electron-builder 打 NSIS 安装包。
// 不改项目源码：以 VNESR_PC/package.json 的 build 块为底（appId、productName、asar:false、files、extraResources
// 都以源码为准），叠加「发布用安装程序」的设置后合成一份配置，走 electron-builder 的程序接口去打包。
//
// 相对源码里的 npm run dist:win（一键静装、装到当前用户的 AppData），发布用的安装程序是常规向导：
//   oneClick: false                        不再一键静装，出向导
//   perMachine: true                       按整台机器安装：默认位置 C:\Program Files\VNESR_PC，需要管理员权限（UAC 确认一次）
//   allowToChangeInstallationDirectory     「选择安装位置」页，用户可以随意改路径
//   include: installer.nsh                 补一屏欢迎页（见 installer.nsh）
//   extraFiles: docs → <安装目录>\docs      OrigionalGameCards/docs 里的全部文档随程序装进安装目录
// 版本号不覆盖：安装包里就是源码 package.json 的 version（0.2.0-alpha），文件名取其中正式的那一段（0.2.0）。
// 喂给 makensis 的两份 NSIS 脚本（卸载程序、安装程序）会原样留存在 <输出目录>/nsis-scripts/ 里备查。
//
// 用法：node run_builder.mjs <输出目录（绝对路径）> <工具链缓存目录（绝对路径）> <日志文件> [--per-user-test]
//   --per-user-test：打一个只给测试用的「按当前用户安装」孪生包（nsis.perMachine=false，不需要管理员权限），
//                    用来在不弹 UAC 的前提下实测安装、卸载流程；其余设置相同。正式发布不用它。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import util from 'node:util';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..').replace(/\\/g, '/');
const PC = ROOT + '/VNESR_PC';
const DOCS = ROOT + '/OrigionalGameCards/docs';
const [outDir, cacheDir, logFile, ...flags] = process.argv.slice(2);
const TWIN = flags.includes('--per-user-test');
if (!outDir || !cacheDir || !logFile || flags.some((f) => f !== '--per-user-test')) {
  console.error('用法：node run_builder.mjs <输出目录> <缓存目录> <日志文件> [--per-user-test]');
  process.exit(2);
}
for (const p of [outDir, cacheDir, logFile]) if (!path.isAbsolute(p)) {
  console.error('路径都要给绝对路径：' + p);
  process.exit(2);
}
fs.mkdirSync(path.dirname(logFile), { recursive: true });

// 日志文件和屏幕写同一份内容，每行前面带上从启动算起的秒数（看时间花在哪一步）。
// 给 console 的几个方法加钩子，而不是去包 process.stdout.write：输出被父进程用管道接走时，后者会把时间戳打两遍。
const t0 = Date.now();
const elapsed = () => `[+${((Date.now() - t0) / 1000).toFixed(0).padStart(3)}s] `;
const log = fs.createWriteStream(logFile, { flags: 'w' });
for (const level of ['log', 'info', 'warn', 'error']) {
  const original = console[level].bind(console);
  console[level] = (...args) => {
    const text = elapsed() + util.format(...args);
    log.write(text + '\n');
    original(text);
  };
}

const require = createRequire(PC + '/package.json');
const pkg = JSON.parse(fs.readFileSync(PC + '/package.json', 'utf8'));
const releaseVersion = pkg.version.split('-')[0];
if (!/^\d+\.\d+\.\d+$/.test(releaseVersion)) {
  console.error(`源码 package.json 的 version（${pkg.version}）里取不出 X.Y.Z`);
  process.exit(1);
}

// 要装进 <安装目录>\docs 的文档：源码 docs 目录下的全部文件。目录不存在或是空的就直接停，
// 别打出一个没有指引文档的安装包（electron-builder 对 extraFiles 的来源不存在只会警告）。
const docs = fs
  .readdirSync(DOCS, { withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => e.name)
  .sort();
if (docs.length === 0) {
  console.error(`文档目录里没有文件：${DOCS}`);
  process.exit(1);
}

const config = {
  ...pkg.build,
  directories: { output: outDir },
  // 已经通过官方校验的 Electron 运行时（node_modules/electron/dist），直接用，不再联网下载
  electronDist: PC + '/node_modules/electron/dist',
  extraFiles: [{ from: DOCS, to: 'docs', filter: ['**/*'] }],
  nsis: {
    oneClick: false,
    perMachine: !TWIN,
    allowToChangeInstallationDirectory: true,
    allowElevation: true,
    include: path.join(HERE, 'installer.nsh'),
    artifactName: `VNESR_PC_Alpha-${releaseVersion}${TWIN ? '.per-user-test' : ''}.exe`,
    // 差分更新用的 blockmap：这个程序没有接自动更新，不需要
    differentialPackage: false,
  },
};

// 留存喂给 makensis 的脚本原文。要先加载 electron-builder 主模块再取 NsisTarget：
// 反过来的话它会撞上 app-builder-lib 内部的循环依赖（Class extends value undefined），拿不到类。
const scriptDir = path.join(outDir, 'nsis-scripts');
let NsisTarget = null;
try {
  const builder = require('electron-builder');
  NsisTarget = require('app-builder-lib/out/targets/nsis/NsisTarget.js').NsisTarget;
  void builder;
} catch (e) {
  console.log('（拿不到 NsisTarget，跳过安装脚本的留存：' + (e && e.message ? e.message : e) + '）');
}
if (NsisTarget) {
  const orig = NsisTarget.prototype.executeMakensis;
  NsisTarget.prototype.executeMakensis = function (defines, commands, script) {
    fs.mkdirSync(scriptDir, { recursive: true });
    const name = Object.prototype.hasOwnProperty.call(defines, 'BUILD_UNINSTALLER') ? 'uninstaller' : 'installer';
    fs.writeFileSync(path.join(scriptDir, name + '.nsi'), script);
    fs.writeFileSync(path.join(scriptDir, name + '.defines.json'), JSON.stringify({ defines, commands }, null, 2));
    return orig.call(this, defines, commands, script);
  };
}

// 打包过程的临时文件（解包的应用等）放工作区里，不占系统盘
const tmpDir = outDir + '-tmp';
fs.rmSync(tmpDir, { recursive: true, force: true });
fs.mkdirSync(tmpDir, { recursive: true });

Object.assign(process.env, {
  // 工具链缓存放在工作区内，便于核对与清理
  ELECTRON_BUILDER_CACHE: cacheDir,
  // NSIS / winCodeSign 等工具包默认从 GitHub 下载，这里改走镜像（环境里已经设了的就用环境里的）
  ELECTRON_BUILDER_BINARIES_MIRROR: process.env.ELECTRON_BUILDER_BINARIES_MIRROR || 'https://npmmirror.com/mirrors/electron-builder-binaries/',
  // 万一还有 Electron 下载，也走镜像而不是卡在 GitHub
  ELECTRON_MIRROR: process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/',
  // 不做代码签名，也不要去探测签名证书
  CSC_IDENTITY_AUTO_DISCOVERY: 'false',
  TEMP: tmpDir,
  TMP: tmpDir,
});

console.log('输出目录：', outDir);
console.log('缓存目录：', cacheDir);
console.log('临时目录：', tmpDir);
console.log('版本：', pkg.version, '（文件名用', releaseVersion + '）');
console.log('随程序安装的文档（' + docs.length + ' 份）：', docs.join('、'));
console.log('安装程序：', TWIN ? '按当前用户安装（测试用孪生包）' : '按整台机器安装（默认 C:\\Program Files\\' + pkg.build.productName + '）');
console.log('合成的配置：\n' + JSON.stringify(config, null, 2));

let code = 0;
// 时间线：每 3 秒看一眼打包相关的进程在不在、累计用了多少 CPU 时间，以及临时目录和输出目录的大小，
// 用来回答「一次打包几分钟，时间花在哪」。只在有变化或每隔 15 秒时记一行。
const timeline = [];
let lastLine = '';
let lastAt = 0;
const dirSize = (dir) => {
  let total = 0;
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    let names = [];
    try {
      names = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of names) {
      const p = path.join(d, e.name);
      try {
        if (e.isDirectory()) stack.push(p);
        else total += fs.statSync(p).size;
      } catch {}
    }
  }
  return total;
};
const timer = setInterval(() => {
  // 用 spawnSync：没有匹配的进程时 PowerShell 什么都不输出、退出码也不为 0，这不算失败
  const q = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-Command', "Get-Process -Name app-builder,makensis,7za,rcedit-x64,rcedit-ia32,signtool,7z -ErrorAction SilentlyContinue | ForEach-Object { '{0}:{1}:{2}' -f $_.ProcessName, $_.Id, [math]::Round($_.CPU) }"],
    { encoding: 'utf8', timeout: 20000 }
  );
  const procs = (q.stdout || '').trim().replace(/\s+/g, ' ') || (q.error ? '查询失败：' + q.error.message : '无');
  // 正在写入的文件，目录里记的大小要等文件关闭才更新，所以这里的 MB 数只当粗略参考
  const line = `进程 [${procs}]（名称:PID:累计CPU秒）  临时目录 ${(dirSize(tmpDir) / 1024 / 1024).toFixed(0)} MB  输出目录 ${(dirSize(outDir) / 1024 / 1024).toFixed(0)} MB`;
  const now = Date.now();
  if (line.replace(/\d+:\d+:\d+/g, '') !== lastLine.replace(/\d+:\d+:\d+/g, '') || now - lastAt > 15000) {
    timeline.push(elapsed() + line);
    lastLine = line;
    lastAt = now;
  }
}, 3000);
try {
  const { build, Platform, Arch } = require('electron-builder');
  await build({
    projectDir: PC,
    targets: Platform.WINDOWS.createTarget(['nsis'], Arch.x64),
    config,
    publish: 'never',
  });
} catch (e) {
  code = 1;
  console.error(e && e.stack ? e.stack : e);
} finally {
  clearInterval(timer);
}
console.log('\n打包时间线：\n' + timeline.join('\n'));
console.log(`\n[electron-builder ${code === 0 ? '完成' : '失败'}，脚本总用时 ${((Date.now() - t0) / 1000).toFixed(0)} 秒]`);
if (NsisTarget) console.log('NSIS 脚本留存在：' + scriptDir);
log.end(() => process.exit(code));
