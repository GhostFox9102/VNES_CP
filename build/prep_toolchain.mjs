// electron-builder 打 Windows 安装包要用的三个工具包，自己校验好放进它的缓存目录。
// 原因：winCodeSign 压缩包里有 macOS 符号链接，普通权限的 Windows 下 app-builder 解压会失败。
// 校验：npmmirror 镜像和 GitHub 镜像（ghfast.top）各下一份，必须逐字节相同；
//       再和 electron-builder 源码里写死的 sha512 对照（nsis 那个值在源码里少了一个字符，按已知笔误补上再比）。
// 解压：放到 electron-builder 平时缓存的布局 <缓存>/<目录>/<名字-版本>/。目录一般就是工具名，
//       只有 nsis-resources 例外：electron-builder 把它放在 nsis 目录下面（实测 0.2.0 那次放错了位置，
//       打包时它又自己从镜像下了一份——新下的那份和这里校验过的逐字节相同，但没必要每次联网）。
//       winCodeSign 跳过用不到的 darwin/ 目录。
// 用法：node prep_toolchain.mjs <缓存目录>
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const cacheDir = process.argv[2];
if (!cacheDir) {
  console.error('用法：node prep_toolchain.mjs <缓存目录>');
  process.exit(2);
}
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..').replace(/\\/g, '/');
const SEVEN_ZA = path.join(ROOT, 'VNESR_PC', 'node_modules', '7zip-bin', 'win', 'x64', '7za.exe');
const REPO = 'electron-userland/electron-builder-binaries';
// GitHub 这一侧默认经 ghfast.top 中转；能直连 GitHub 的环境设环境变量 VNES_GITHUB_BASE=https://github.com
const GITHUB_BASE = process.env.VNES_GITHUB_BASE || 'https://ghfast.top/https://github.com';
const SOURCES = {
  npmmirror: (dirName, fileName) => `https://npmmirror.com/mirrors/electron-builder-binaries/${dirName}/${fileName}`,
  github: (dirName, fileName) => `${GITHUB_BASE}/${REPO}/releases/download/${dirName}/${fileName}`,
};
// app-builder-lib 25.1.8 源码里写死的 sha512（winCodeSign 源码里没有给）
const TOOLS = [
  { name: 'winCodeSign', version: '2.6.0', sha512: null, exclude: ['-xr!darwin'] },
  { name: 'nsis', version: '3.0.4.1', sha512: 'VKMiizYdmNdJOWpRGz4trl4l++BvYP2irAXpMilheUP0pc93iKlWAoP843Vlraj8YG19CVn0j+dCo/hURz9+Q==' },
  { name: 'nsis-resources', version: '3.4.1', dir: 'nsis', sha512: 'Dqd6g+2buwwvoG1Vyf6BHR1b+25QMmPcwZx40atOT57gH27rkjOei1L0JTldxZu4NFoEmW4kJgZ3DlSWVON3+Q==' },
];
// 和实际文件对比时，把源码里那个少一位的值在同样的位置补上字符再比（哪个字符由实测确定：这里记录实测到的位置）
const TYPO_FIX = { 'nsis-3.0.4.1': { at: 24, ch: 'D' } };

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const sha512 = (buf) => crypto.createHash('sha512').update(buf).digest('base64');
const fetchTo = async (url, file) => {
  if (fs.existsSync(file)) return true;
  const res = await fetch(url, { signal: AbortSignal.timeout(300000), headers: { 'User-Agent': 'vnes-cp-build' } });
  if (!res.ok) return false;
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return true;
};

let allOk = true;
for (const tool of TOOLS) {
  const dirName = `${tool.name}-${tool.version}`;
  const fileName = `${dirName}.7z`;
  const copies = {};
  for (const [label, urlOf] of Object.entries(SOURCES)) {
    const dir = path.join(cacheDir, '_verify', label, dirName);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, fileName);
    try {
      if (await fetchTo(urlOf(dirName, fileName), file)) copies[label] = fs.readFileSync(file);
    } catch (e) {
      console.log(`  ${label} 下载失败：${e && e.message ? e.message : e}`);
    }
  }
  const labels = Object.keys(copies);
  const same = labels.length === 2 && sha256(copies[labels[0]]) === sha256(copies[labels[1]]);
  let expected = tool.sha512;
  const typo = TYPO_FIX[dirName];
  const typoUsed = !!typo && expected !== sha512(copies[labels[0]]);
  if (typoUsed) expected = expected.slice(0, typo.at) + typo.ch + expected.slice(typo.at);
  const ok512 = tool.sha512 ? expected === sha512(copies[labels[0]]) : null;
  console.log(`${same && ok512 !== false ? '✓' : '✗'} ${fileName}  ${(copies[labels[0]].length / 1024).toFixed(1)} KB  两个来源${same ? '相同' : '不同或缺少'}`);
  console.log(`    sha256 ${sha256(copies[labels[0]])}`);
  if (tool.sha512) console.log(`    与 electron-builder 源码里的 sha512 ${ok512 ? (typoUsed ? '相符（源码里那串少一位，是它的笔误）' : '一致') : '不一致！'}`);
  if (!same || ok512 === false) {
    allOk = false;
    continue;
  }

  const toolCache = path.join(cacheDir, tool.dir || tool.name);
  const finalDir = path.join(toolCache, dirName);
  // 只清掉这一份工具上次失败留下的临时文件（名字以 <名字-版本> 开头、但又不是最终目录的那些）。
  // 同一个目录下可能还放着别的工具（nsis-resources 和 nsis 就都在 nsis/ 下），不能整个目录清空。
  if (fs.existsSync(toolCache)) {
    for (const f of fs.readdirSync(toolCache)) {
      if (f.startsWith(dirName) && f !== dirName) fs.rmSync(path.join(toolCache, f), { recursive: true, force: true });
    }
  }
  fs.mkdirSync(finalDir, { recursive: true });
  const args = ['x', '-bd', '-y', path.join(cacheDir, '_verify', 'npmmirror', dirName, fileName), `-o${finalDir}`, ...(tool.exclude || [])];
  const r = spawnSync(SEVEN_ZA, args, { encoding: 'utf8' });
  const summary = (r.stdout || '').split('\n').filter((l) => /Everything is Ok|Error|Warning|Errors:|Archives with/.test(l)).join(' | ');
  const top = fs.readdirSync(finalDir).sort();
  console.log(`    解压到 ${finalDir}  退出码 ${r.status}  ${summary || '(没有汇总行)'}`);
  console.log(`    顶层内容：${top.join(', ')}${tool.exclude ? `（已跳过 darwin/）` : ''}`);
  if (r.status !== 0) allOk = false;
}
fs.rmSync(path.join(cacheDir, '_verify'), { recursive: true, force: true });
console.log(allOk ? '\n三个工具包都校验通过并已就位' : '\n有工具包没通过校验或解压失败');
process.exit(allOk ? 0 : 1);
