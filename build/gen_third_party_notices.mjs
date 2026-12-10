// 生成仓库根目录的 THIRD_PARTY_NOTICES.md：三个工程用到的第三方库和内置字体的许可汇总，逐包附上许可全文。
//   随程序分发的运行时依赖：从各工程的 dependencies 出发，沿每个包自己的 dependencies / optionalDependencies /
//   已安装的 peerDependencies 一路收全（VNESR_PC 的依赖随安装包分发；OrigionalGameCards、HexGenEditor 的依赖
//   被编译进前端产物）。只认 node_modules 里实际装着的版本，不联网。
//   构建工具：只列三个工程 package.json 里直接写的 devDependencies（不随程序分发），附许可全文；
//   它们自己的传递依赖不在此列，版本记在各工程的 package-lock.json 里。
//   内置字体：OrigionalGameCards/assets/fonts 下的许可文本原样收录。
// 用法（三个工程都 npm install 之后，在仓库根目录）：node build/gen_third_party_notices.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const PROJECTS = ['VNESR_PC', 'OrigionalGameCards', 'HexGenEditor'];
const OUT = path.join(ROOT, 'THIRD_PARTY_NOTICES.md');
const FONT_DIR = 'OrigionalGameCards/assets/fonts';
const FONTS = [
  ['OFL.txt', 'Fusion Pixel Font (缝合像素字体), 12px proportional zh_hans build — the built-in pixel font'],
  ['LICENSES/ark-pixel/OFL.txt', 'Ark Pixel Font — a font merged into Fusion Pixel Font'],
  ['LICENSES/cubic-11/OFL.txt', 'Cubic 11 — a font merged into Fusion Pixel Font'],
  ['LICENSES/galmuri/LICENSE.txt', 'Galmuri — a font merged into Fusion Pixel Font'],
];

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const clean = (text) => text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trimEnd() + '\n';

// 从 fromDir 起逐级往上找 node_modules/<name>/package.json，和 Node 的解析顺序一致
const resolvePkg = (name, fromDir) => {
  for (let d = fromDir; ; d = path.dirname(d)) {
    const file = path.join(d, 'node_modules', name, 'package.json');
    if (fs.existsSync(file)) return file;
    if (path.dirname(d) === d) return null;
  }
};

const runtime = new Map(); // 「包名@版本」→ 条目（同一个包装在几个工程的 node_modules 里只列一次）
function collect(name, fromDir, project, seen) {
  const file = resolvePkg(name, fromDir);
  if (!file) return; // optional / peer 依赖没装，就不在分发范围里
  const dir = path.dirname(file);
  const real = fs.realpathSync.native(dir).toLowerCase();
  if (seen.has(real)) return; // 这个工程已经收过（也顺带挡住依赖成环）
  seen.add(real);
  const json = readJson(file);
  let entry = runtime.get(json.name + '@' + json.version);
  if (!entry) runtime.set(json.name + '@' + json.version, (entry = { name: json.name, version: json.version, json, dir, usedBy: new Set() }));
  entry.usedBy.add(project);
  for (const dep of Object.keys(json.dependencies || {})) collect(dep, dir, project, seen);
  for (const dep of Object.keys(json.optionalDependencies || {})) collect(dep, dir, project, seen);
  for (const dep of Object.keys(json.peerDependencies || {})) collect(dep, dir, project, seen);
}

const byName = (a, b) => a.name.localeCompare(b.name, 'en') || a.version.localeCompare(b.version, 'en');
const projects = PROJECTS.map((dir) => ({ dir, json: readJson(path.join(ROOT, dir, 'package.json')) }));
for (const p of projects) {
  const seen = new Set();
  for (const dep of Object.keys(p.json.dependencies || {})) collect(dep, path.join(ROOT, p.dir), p.dir, seen);
}
const runtimeList = [...runtime.values()].sort(byName);

// 构建工具 = 各工程直接写的 devDependencies；electron 是随程序分发的运行时，单独一节
const tools = new Map();
for (const p of projects) {
  for (const name of Object.keys(p.json.devDependencies || {})) {
    if (name === 'electron') continue;
    let tool = tools.get(name);
    if (!tool) {
      const file = resolvePkg(name, path.join(ROOT, p.dir));
      if (!file) continue;
      const json = readJson(file);
      tools.set(name, (tool = { name: json.name, version: json.version, json, dir: path.dirname(file), usedBy: new Set() }));
    }
    tool.usedBy.add(p.dir);
  }
}
const toolList = [...tools.values()].sort(byName);
const electronFile = resolvePkg('electron', path.join(ROOT, 'VNESR_PC'));
const electron = electronFile ? readJson(electronFile) : null;
const electronDir = electronFile ? path.dirname(electronFile) : null;

// 许可文件只看包目录顶层，常见名字排前面；"SEE LICENSE IN <文件>" 指到的也收
const PREFERRED = ['license', 'license.md', 'license.txt', 'license-mit', 'license-mit.txt', 'licence', 'licence.md', 'licence.txt', 'copying', 'copying.md', 'copying.txt', 'notice', 'notice.md', 'notice.txt'];
const LICENSE_RE = /^(licen[cs]e|copying|copyright|notice|legal|third[-_ ]?party)/i;
const rank = (name) => {
  const i = PREFERRED.indexOf(name.toLowerCase());
  return i < 0 ? PREFERRED.length : i;
};
const licenseFiles = (dir, license) => {
  const names = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && LICENSE_RE.test(e.name))
    .map((e) => e.name);
  const see = /^see license in\s+(.+)$/i.exec(String(license || '').trim());
  if (see && fs.existsSync(path.join(dir, see[1]))) names.push(see[1]);
  return [...new Set(names)].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'en'));
};

// 有的包没有许可文件，只在 README 里写了「## License」一节
const readmeLicense = (dir) => {
  const file = path.join(dir, 'README.md');
  if (!fs.existsSync(file)) return null;
  const lines = clean(fs.readFileSync(file, 'utf8')).split('\n');
  const i = lines.findIndex((l) => /^#{1,6}\s*licen[cs]e\s*$/i.test(l));
  if (i < 0) return null;
  const level = /^#+/.exec(lines[i])[0].length;
  let j = i + 1;
  while (j < lines.length && !new RegExp(`^#{1,${level}}\\s`).test(lines[j])) j++;
  return lines.slice(i + 1, j).join('\n').trim() || null;
};

const licenseOf = (json) => {
  const l = json.license;
  if (Array.isArray(l)) return l.join(', ');
  if (l && typeof l === 'object') return [].concat(l.type || []).join(', ');
  return l ? String(l) : '';
};
const cell = (text) => String(text).replace(/\|/g, '\\|').replace(/\n/g, ' ') || '—';
const sourceOf = (json) => {
  const r = json.repository;
  let url = typeof r === 'string' ? r : r && r.url;
  if (!url) return json.homepage || '';
  url = String(url).trim().replace(/\.git$/, '').replace(/\/+$/, '');
  if (/^github:/i.test(url)) url = 'https://github.com/' + url.slice(7);
  else if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(url)) url = 'https://github.com/' + url; // "owner/repo" 简写
  return url
    .replace(/^git\+/, '')
    .replace(/^git:\/\//, 'https://')
    .replace(/^ssh:\/\/([^/]+)\//, 'https://$1/')
    .replace(/^git@([^:/]+):/, 'https://$1/') // scp 写法 git@github.com:owner/repo
    .replace(/^https?:\/\/git@/, 'https://'); // git+ssh://git@github.com/owner/repo
};
const fence = (text) => {
  let n = 4;
  while (new RegExp('^\\`{' + n + ',}', 'm').test(text)) n++;
  const f = '`'.repeat(n);
  return `${f}text\n${text}${f}\n`;
};

const noText = [];
// @esbuild/<平台> 只是 esbuild 的二进制包，自己不带许可文件，用 esbuild 的
const sharedLicenseOf = (entry) => (entry.name.startsWith('@esbuild/') ? runtimeList.find((e) => e.name === 'esbuild') : null);
const textsOf = (entry) => {
  const out = licenseFiles(entry.dir, entry.json.license).map((name) => ({ label: name, text: clean(fs.readFileSync(path.join(entry.dir, name), 'utf8')) }));
  const shared = !out.length && sharedLicenseOf(entry);
  if (shared) {
    for (const name of licenseFiles(shared.dir, shared.json.license)) {
      out.push({
        label: `${name} (from the esbuild package — ${entry.name} is esbuild’s platform binary and ships no license file of its own)`,
        text: clean(fs.readFileSync(path.join(shared.dir, name), 'utf8')),
      });
    }
  }
  if (!out.length) {
    const body = readmeLicense(entry.dir);
    if (body) out.push({ label: 'README.md (License section)', text: body + '\n' });
  }
  if (!out.length) noText.push(entry);
  return out;
};
const block = (entry) => {
  const md = [`### ${entry.name} ${entry.version}`, '', `- License: ${cell(licenseOf(entry.json) || '(not declared)')}`];
  const src = sourceOf(entry.json);
  if (src) md.push(`- Source: ${src}`);
  md.push(`- Used by: ${[...entry.usedBy].join(', ')}`, '');
  const texts = textsOf(entry);
  if (!texts.length) md.push('The package does not include its license text; see the source link above.', '');
  for (const t of texts) md.push(`**${t.label}**`, '', fence(t.text));
  return md.join('\n');
};
const table = (entries) => {
  const md = ['| Package | Version | License | Used by |', '| --- | --- | --- | --- |'];
  for (const e of entries) {
    const src = sourceOf(e.json);
    md.push(`| ${src ? `[${cell(e.name)}](${src})` : cell(e.name)} | ${cell(e.version)} | ${cell(licenseOf(e.json) || '(not declared)')} | ${cell([...e.usedBy].join(', '))} |`);
  }
  return md.join('\n');
};
const heading = (title, note) => [`## ${title}`, '', note].join('\n');

const hasLockfiles = PROJECTS.every((dir) => fs.existsSync(path.join(ROOT, dir, 'package-lock.json')));
const md = [
  '# Third-Party Notices / 第三方组件许可',
  '',
  'This file lists the third-party software and fonts that are used by or distributed with **VNES_CP**, together with their licenses. It is generated by [`build/gen_third_party_notices.mjs`](build/gen_third_party_notices.mjs) from the packages installed in this repository — do not edit it by hand; regenerate it after changing dependencies.',
  '',
  '本文件汇总 VNES_CP 使用或随程序分发的第三方软件与字体及其许可，由 [`build/gen_third_party_notices.mjs`](build/gen_third_party_notices.mjs) 根据仓库里实际安装的包生成。请勿手工修改，改动依赖后重新生成。',
  '',
  'VNES_CP itself is licensed under AGPL-3.0-only (see [LICENSE](LICENSE)). Nothing in this file changes the license of any third-party component; each component remains under its own terms, and the copyright notices and license texts below are reproduced as required by those licenses.',
  '',
  heading(
    '1. Runtime dependencies / 随程序分发的运行时依赖',
    `These packages are distributed with VNESR binaries: the dependencies of \`VNESR_PC\` ship inside the installer, and the dependencies of \`OrigionalGameCards\` and \`HexGenEditor\` are compiled into the bundled front-end code. ${runtimeList.length} packages in total.`,
  ),
  '',
  table(runtimeList),
  '',
  ...runtimeList.map((e) => block(e)),
  heading(
    '2. Electron runtime / Electron 运行时',
    electron
      ? `The VNESR_PC desktop application is built on Electron ${electron.version}. Electron bundles the Chromium and Node.js projects; their notices are collected in \`LICENSES.chromium.html\`, which ships with the application alongside \`LICENSE.electron.txt\`. The Electron license follows.`
      : 'Electron is not installed in this checkout; run `npm install` in `VNESR_PC` and regenerate.',
  ),
  ...(electronDir && fs.existsSync(path.join(electronDir, 'LICENSE')) ? [fence(clean(fs.readFileSync(path.join(electronDir, 'LICENSE'), 'utf8')))] : []),
  heading(
    '3. Bundled fonts / 内置字体',
    `The built-in pixel font is Fusion Pixel Font (SIL Open Font License 1.1). Its own license and the licenses of the fonts merged into it are kept in \`${FONT_DIR}\` and reproduced below in full.`,
  ),
  FONTS.map(([, what]) => `- ${what}`).join('\n'),
  '',
  ...FONTS.flatMap(([file, what]) => [`**${file}** — ${what}`, '', fence(clean(fs.readFileSync(path.join(ROOT, FONT_DIR, file), 'utf8')))]),
  heading(
    '4. Build-time tools / 构建工具（不随程序分发）',
    `Only the tools written directly in the projects' \`devDependencies\` are listed here${hasLockfiles ? ', with versions recorded in each project’s `package-lock.json`' : ''}. They are used to build VNESR and are not distributed with it; their own transitive dependencies are not listed. Electron, although a devDependency, is distributed as the runtime and is covered in section 2.`,
  ),
  '',
  table(toolList),
  '',
  ...toolList.map((e) => block(e)),
];
fs.writeFileSync(OUT, md.join('\n').trimEnd() + '\n');

console.log(`运行时依赖 ${runtimeList.length} 个，构建工具 ${toolList.length} 个，字体许可 ${FONTS.length} 份 → ${path.relative(ROOT, OUT)}（${(fs.statSync(OUT).size / 1024).toFixed(0)} KB）`);
if (noText.length) console.log('没有许可全文、只按声明的协议列出的包：' + noText.map((e) => e.name).join('、'));
