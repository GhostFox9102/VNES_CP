// 生成 Output/VNESR_PC_Alpha-<版本>/README.md，并把安装包、卡带对和字体的许可文本放进同一个文件夹。
// 新写的只有：标题、文件表、「安装」几步、docs 清单的表头；其余内容从源码的 md 文档里原样切片搬入
// （逐行带来源核对，不手敲）。
// 0.2.0 起 docs 不再另外拷一份到 Output：它们打进了安装包，安装时装到 <安装目录>\docs。
// 用法：node make_readme.mjs <安装包路径> <卡带暂存目录（build_cards.mjs 的输出目录）>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..').replace(/\\/g, '/');
const pkg = JSON.parse(fs.readFileSync(ROOT + '/VNESR_PC/package.json', 'utf8'));
const RELEASE_VERSION = pkg.version.split('-')[0];
const RELEASE_DIR = ROOT + `/Output/VNESR_PC_Alpha-${RELEASE_VERSION}`;
const INSTALLER_NAME = `VNESR_PC_Alpha-${RELEASE_VERSION}.exe`;
const installer = process.argv[2];
const staging = process.argv[3];
if (!installer || !fs.existsSync(installer) || !staging) {
  console.error('用法：node make_readme.mjs <安装包路径> <卡带暂存目录>');
  process.exit(2);
}
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const trimEnd = (ls) => {
  const out = ls.slice();
  while (out.length && out[out.length - 1].trim() === '') out.pop();
  return out;
};
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

// 装进安装目录 docs 的文档：源码 OrigionalGameCards/docs 下的全部文件。
// 当标题用的那一行按内容找：默认第一个非空行；首行是「项目名称」（CardSDK 那份）时取「文档用途」那一行。
const DOCS_DIR = 'OrigionalGameCards/docs';
const titleIndexOf = (ls) => {
  const first = ls.findIndex((l) => l.trim() !== '');
  if (first < 0) throw new Error('文档是空的');
  if (/^项目名称/.test(ls[first].trim())) {
    const use = ls.findIndex((l) => /^文档用途/.test(l.trim()));
    if (use > first) return use;
  }
  return first;
};
const DOCS = fs
  .readdirSync(path.join(ROOT, DOCS_DIR))
  .filter((n) => fs.statSync(path.join(ROOT, DOCS_DIR, n)).isFile())
  .sort()
  .map((name) => ({ name, src: `${DOCS_DIR}/${name}`, titleLine: titleIndexOf(read(`${DOCS_DIR}/${name}`).split('\n')) }));

// 原样输出每一行。源文档里各句各占一行、行间没有空行，直接放进 markdown 会被渲染器并成一段，
// 所以非表格行之间补空行（表格行必须连在一起，不补）。文字本身一个字不动。
const verbatim = (ls) => {
  const out = [];
  ls.forEach((l, i) => {
    if (i > 0 && l.trim() !== '' && ls[i - 1].trim() !== '' && !(l.startsWith('|') && ls[i - 1].startsWith('|'))) out.push('');
    out.push(l);
  });
  return out;
};
const carried = []; // 记下搬进 README 的每一行，最后逐行核对确实出自源码
// asIs：本来就是标准 markdown 的段落（比如 ChangeLog）原样搬，不补空行
const take = (ls, from, asIs = false) => {
  for (const l of ls) carried.push({ line: l, from });
  return asIs ? ls : verbatim(ls);
};
// 文档标题：取文件里的某一行，去掉开头的 markdown # 再放进表格
const titleOf = (d) => {
  const raw = (read(d.src).split('\n')[d.titleLine] ?? '').trim();
  if (!raw) throw new Error(`${d.src} 里没有第 ${d.titleLine + 1} 行，取不到标题`);
  carried.push({ line: raw, from: d.src });
  return raw.replace(/^#+\s*/, '').replace(/\|/g, '\\|');
};

// --- 从 DEPLOY_GUIDE.md 里切三段 -------------------------------------------------
const dgPath = 'VNESR_PC/DEPLOY_GUIDE.md';
const dg = read(dgPath).split('\n');
const find = (re) => dg.findIndex((l) => re.test(l));
const iPack = find(/^打包态路径说明/);
const i5 = find(/^五、/);
const i6 = find(/^六、/);
if (iPack < 0 || i5 < 0 || i6 < 0 || !(iPack < i5 && i5 < i6)) throw new Error(`DEPLOY_GUIDE.md 的结构变了：打包态=${iPack} 五=${i5} 六=${i6}`);
const packLine = [dg[iPack]];
const sec5Title = dg[i5];
const sec5 = trimEnd(dg.slice(i5 + 1, i6));
const sec6Title = dg[i6];
const sec6 = trimEnd(dg.slice(i6 + 1));

// --- NeonDodge 的 README 整份 ----------------------------------------------------
const neonPath = 'GameCards/NeonDodge/README.md';
const neon = trimEnd(read(neonPath).split('\n'));
const neonTitle = neon[0];
const neonBody = neon.slice(1);

// --- ChangeLog.md 里这一版的那一节 -------------------------------------------------
const clPath = 'ChangeLog.md';
const cl = read(clPath).split('\n');
const iCl = cl.findIndex((l) => /^## /.test(l) && l.includes(RELEASE_VERSION));
if (iCl < 0) throw new Error(`ChangeLog.md 里找不到版本 ${RELEASE_VERSION} 的那一节`);
let jCl = iCl + 1;
while (jCl < cl.length && !/^## /.test(cl[jCl]) && !/^---\s*$/.test(cl[jCl])) jCl++;
const clTitle = cl[iCl];
const clBody = trimEnd(cl.slice(iCl + 1, jCl));

const readme = [
  `# VNESR_PC Alpha ${RELEASE_VERSION}`,
  '',
  '本文件夹里有 VNESR_PC 的 Windows 安装包、一张示范游戏卡带和它的扩展包。造卡带用的指引文档（给 AI 的提示词、开发 Wiki 等）已经打进了安装包，安装时会一起装到安装目录的 `docs` 文件夹里。',
  '',
  '## 文件',
  '',
  '| 文件 | 说明 |',
  '| --- | --- |',
  `| \`${INSTALLER_NAME}\` | VNESR_PC（PC 桌面端工作台）安装程序，Windows 10 / Windows 11（64 位） |`,
  '| `neondodge.card` | 游戏卡带：霓虹避弹（Neon Dodge） |',
  '| `neondodge_dlc_missiles.extracard` | 上面这张卡带的扩展包（异变飞弹 DLC） |',
  '| `licenses/` | 内置像素字体 Fusion Pixel Font 的开源许可文本（SIL Open Font License 1.1） |',
  '',
  '## 安装',
  '',
  `1. 双击 \`${INSTALLER_NAME}\`。安装包没有数字签名，Windows 可能会提示「Windows 已保护你的电脑」，点「更多信息」→「仍要运行」。`,
  '2. 默认安装位置是 `C:\\Program Files\\VNESR_PC`，所以 Windows 会弹一次「用户账户控制」问是否允许对设备进行更改，点「是」。',
  '3. 接下来是常规的安装向导：欢迎页点「下一步」；「选定安装位置」页里可以随意改成别的路径（直接改文字框，或者点「浏览」选文件夹），改不改都点「安装」；装完在完成页点「完成」。完成页上的「运行 VNESR_PC」默认是勾着的，勾着的话点「完成」就会直接打开程序。',
  '4. 开始菜单和桌面上会有 VNESR_PC 的快捷方式。',
  '',
  '关于安装路径：填的路径里如果没有「VNESR_PC」这几个字，安装程序会自动在后面补一级同名文件夹，比如填 `E:\\Games`，实际会装到 `E:\\Games\\VNESR_PC`。这是安装程序自带的防呆：卸载时是整个安装文件夹一起删，这样能避免有人把路径填成盘符根目录或别的共用文件夹，卸载时把别的东西一起删掉。',
  '',
  '之前装过 0.1.1 的话不用先卸载，运行这个安装程序会自动把它替换掉。',
  '',
  `不需要向导的静默安装（批量部署用，要在管理员权限下运行）：\`${INSTALLER_NAME} /S /D=D:\\Tools\\VNESR_PC\`。两点要注意：路径的最后一级要写成 \`VNESR_PC\`——静默安装没有上面说的自动补文件夹，而卸载时是整个安装文件夹一起删；路径里有空格时要把整个路径用双引号括起来（\`/D="D:\\My Tools\\VNESR_PC"\`），不加引号会在第一个空格处被截断。\`/D=\` 放在最后。`,
  '',
  '## 本地指引文档',
  '',
  '安装目录下有一个 `docs` 文件夹，是随程序一起安装的指引文档（卸载时一并删除）：',
  '',
  '| `docs` 里的文件 | 标题 |',
  '| --- | --- |',
  ...DOCS.map((d) => `| \`${d.name}\` | ${titleOf(d)} |`),
  '',
  '## 上手',
  '',
  '1. 打开 VNESR_PC，点顶部工具栏的「插入 .card」，同时选中 `neondodge.card` 和 `neondodge_dlc_missiles.extracard` 两个文件，打开。',
  '2. 游戏画面左上角出现绿色的一行「DLC: 反弹 & 分裂飞弹已激活」，说明扩展包生效了。只插 `neondodge.card` 就是原版。按键可以在顶部「按键映射」里查看和修改。',
  '',
  '安装版的工作台没有「拖入卡带」功能：下面以及安装目录 `docs` 里凡是写「拖入」的地方，都改用顶部「插入 .card」按钮选文件。',
  '',
  '要运行自己的卡带工程：点顶部「打开卡带工程」选中工程目录，再点「编译并热重载」。造卡带用的 AI 提示词和开发资料在安装目录的 `docs` 里，清单见上面。',
  '',
  `## ${clTitle.replace(/^##\s*/, '')}（摘自源码的 ChangeLog.md）`,
  '',
  ...take(clBody, clPath, true),
  '',
  `## ${neonTitle}`,
  '',
  ...take(neonBody, neonPath),
  '',
  '## 打包态路径说明',
  '',
  ...take(packLine, dgPath),
  '',
  `## ${sec5Title}`,
  '',
  ...take(sec5, dgPath),
  '',
  `## ${sec6Title}`,
  '',
  ...take(sec6, dgPath),
  '',
].join('\n');

// --- 核对：搬进来的每一行都确实出自对应的源码文件 ---------------------------------
let bad = 0;
for (const { line, from } of carried) {
  if (line.trim() === '' || line.startsWith('|')) continue;
  if (!read(from).split('\n').includes(line)) {
    bad++;
    console.log('✗ 这一行在源码里找不到原样：', from, JSON.stringify(line));
  }
}
for (const t of [neonTitle, sec5Title, sec6Title, clTitle]) if (!read(dgPath).includes(t) && !read(neonPath).includes(t) && !read(clPath).includes(t)) bad++;
console.log(`搬入 README 的行：${carried.length} 行，逐行核对${bad === 0 ? '全部' : `有 ${bad} 行不`}出自源码`);
if (bad) process.exit(1);

// --- 落盘 -----------------------------------------------------------------------
fs.mkdirSync(path.join(RELEASE_DIR, 'licenses'), { recursive: true });
const fontsDir = 'OrigionalGameCards/assets/fonts';
const licenses = ['OFL.txt', 'LICENSES/ark-pixel/OFL.txt', 'LICENSES/cubic-11/OFL.txt', 'LICENSES/galmuri/LICENSE.txt'];
for (const l of licenses) {
  fs.mkdirSync(path.dirname(path.join(RELEASE_DIR, 'licenses', l)), { recursive: true });
  fs.copyFileSync(path.join(ROOT, fontsDir, l), path.join(RELEASE_DIR, 'licenses', l));
  if (sha(path.join(ROOT, fontsDir, l)) !== sha(path.join(RELEASE_DIR, 'licenses', l))) throw new Error('拷贝后哈希不一致：' + l);
}
for (const name of ['neondodge.card', 'neondodge_dlc_missiles.extracard']) {
  fs.copyFileSync(path.join(staging, name), path.join(RELEASE_DIR, name));
  if (sha(path.join(staging, name)) !== sha(path.join(RELEASE_DIR, name))) throw new Error('拷贝后哈希不一致：' + name);
}
const outInstaller = path.join(RELEASE_DIR, INSTALLER_NAME);
fs.copyFileSync(installer, outInstaller);
if (sha(installer) !== sha(outInstaller)) throw new Error('安装包拷贝后哈希不一致');
fs.writeFileSync(path.join(RELEASE_DIR, 'README.md'), readme);
console.log(
  `README.md ${readme.length} 字符、${readme.split('\n').length} 行；licenses/ ${licenses.length} 份；安装包 ${INSTALLER_NAME} ${(
    fs.statSync(outInstaller).size /
    1024 /
    1024
  ).toFixed(1)} MB 已拷入 ${RELEASE_DIR}，sha256 ${sha(outInstaller)}`
);
