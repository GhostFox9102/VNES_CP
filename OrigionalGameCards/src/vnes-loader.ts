import { unzipSync } from 'fflate';
import type { CardLicense, CardManifest, CardWhitelistEntry, ExtraCardManifest, FsAPI } from './card-sdk';


export interface UnpackedCard {
  manifest: CardManifest;
  entryCode: string;
  mountedExtras: ExtraCardManifest[];
  fs: FsAPI & {
    /** 供阶段 4/5 的渲染器和音频引擎获取二进制或 Blob URL */
    getBytes(assetPath: string): Uint8Array;
    getBlobUrl(assetPath: string, mimeType?: string): string;
    releaseBlobUrl(assetPath: string): void;
    dispose(): void;
  };
}


/** 统一规范化卡带内部路径，去掉开头的 /、./，统一斜杠 */
function normalizePath(rawPath: string): string {
  return rawPath
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
    .trim();
}


const CID_REGEX = /^[A-Za-z0-9]+$/;
const SEMVER_REGEX = /^\d+\.\d+\.\d+(-[\w.]+)?$/;


/** 比较语义化版本号：返回负数表示 a < b，0 表示相等，正数表示 a > b */
function compareSemver(a: string, b: string): number {
  const [aMain, aPre = ''] = a.trim().split('-', 2);
  const [bMain, bPre = ''] = b.trim().split('-', 2);
  const aParts = aMain.split('.').map(Number);
  const bParts = bMain.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const diff = (aParts[i] || 0) - (bParts[i] || 0);
    if (diff !== 0) return diff;
  }
  if (!aPre && !bPre) return 0;
  if (!aPre) return 1;
  if (!bPre) return -1;
  return aPre < bPre ? -1 : aPre > bPre ? 1 : 0;
}


/** 校验配对白名单数组格式（CID 仅限英文字符和数字 + 语义化最低版本号） */
function validateWhitelist(raw: unknown, fieldName: string, ownerFile: string): CardWhitelistEntry[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) {
    throw new Error(`[VNES_CP] ${ownerFile} 的 "${fieldName}" 必须为数组`);
  }
  const result: CardWhitelistEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      throw new Error(`[VNES_CP] ${ownerFile} 的 "${fieldName}" 条目必须为对象 ({ cid, minVersion })`);
    }
    const entry = item as Record<string, unknown>;
    const cid = typeof entry.cid === 'string' ? entry.cid.trim() : '';
    if (!CID_REGEX.test(cid)) {
      throw new Error(`[VNES_CP] ${ownerFile} 的 "${fieldName}" 中存在无效 CID "${String(entry.cid ?? '')}"：CID 仅支持英文字符和数字`);
    }
    const minVersion = typeof entry.minVersion === 'string' ? entry.minVersion.trim() : '';
    if (!SEMVER_REGEX.test(minVersion)) {
      throw new Error(`[VNES_CP] ${ownerFile} 的 "${fieldName}" 中 CID "${cid}" 的 minVersion "${String(entry.minVersion ?? '')}" 格式无效，需符合语义化版本如 "1.0.0"`);
    }
    result.push({ cid, minVersion });
  }
  return result;
}


/** 借助 VNESR 执行主卡带与扩展包的双向配对握手（白名单为空时不启用，无条件允许） */
export function handshakeCardAndExtra(card: CardManifest, extra: ExtraCardManifest): void {
  // 1. 主卡带 -> 扩展包查询
  if (card.allowedExtras && card.allowedExtras.length > 0) {
    const extraCid = extra.cid?.trim();
    const matched = extraCid ? card.allowedExtras.find((entry) => entry.cid === extraCid) : undefined;
    if (!matched) {
      throw new Error(
        `[VNES_CP] 卡带不支持（卡带之间本身不兼容）：主卡带 "${card.name}" 未将扩展包 "${extra.name}" (CID: ${extraCid ?? '未声明'}) 列入允许白名单`,
      );
    }
    if (compareSemver(extra.version, matched.minVersion) < 0) {
      throw new Error(
        `[VNES_CP] 卡带不支持（版本号不兼容）：扩展包 "${extra.name}" (CID: ${extraCid}) 当前版本 v${extra.version} 低于主卡带 "${card.name}" 要求的最低适配版本 v${matched.minVersion}`,
      );
    }
  }

  // 2. 扩展包 -> 主卡带查询
  if (extra.allowedCards && extra.allowedCards.length > 0) {
    const cardCid = card.cid?.trim();
    const matched = cardCid ? extra.allowedCards.find((entry) => entry.cid === cardCid) : undefined;
    if (!matched) {
      throw new Error(
        `[VNES_CP] 扩展包不支持（卡带之间本身不兼容）：扩展包 "${extra.name}" 未将主卡带 "${card.name}" (CID: ${cardCid ?? '未声明'}) 列入允许白名单`,
      );
    }
    if (compareSemver(card.version, matched.minVersion) < 0) {
      throw new Error(
        `[VNES_CP] 扩展包不支持（版本号不兼容）：主卡带 "${card.name}" (CID: ${cardCid}) 当前版本 v${card.version} 低于扩展包 "${extra.name}" 要求的最低适配版本 v${matched.minVersion}`,
      );
    }
  } else if (extra.targetCardId && extra.targetCardId !== '*' && extra.targetCardId !== card.id) {
    // 向后兼容旧版 targetCardId 单向声明
    throw new Error(
      `[VNES_CP] 扩展包不支持（卡带之间本身不兼容）：目标卡带不匹配，期望 "${card.id}"，实际 "${extra.targetCardId}"`,
    );
  }
}


/** 校验并补全 manifest.json 默认值 */
function validateManifest(raw: unknown): CardManifest {
  if (!raw || typeof raw !== 'object') {
    throw new Error('[VNES_CP] manifest.json 格式无效：必须为 JSON 对象');
  }
  const m = raw as Record<string, unknown>;


  if (typeof m.id !== 'string' || !m.id.trim()) {
    throw new Error('[VNES_CP] manifest.json 缺少有效的 "id" 字段');
  }
  if (typeof m.name !== 'string' || !m.name.trim()) {
    throw new Error('[VNES_CP] manifest.json 缺少有效的 "name" 字段');
  }
  if (typeof m.author !== 'string' || !m.author.trim()) {
    throw new Error('[VNES_CP] manifest.json 缺少必填的开发者签名 "author"');
  }
  if (m.cid !== undefined && (typeof m.cid !== 'string' || !CID_REGEX.test(m.cid.trim()))) {
    throw new Error('[VNES_CP] manifest.json 的 "cid" 格式无效：CID 仅支持英文字符和数字');
  }
  if (typeof m.version !== 'string' || !SEMVER_REGEX.test(m.version.trim())) {
    throw new Error('[VNES_CP] manifest.json 版本号 "version" 格式无效，需符合语义化版本如 "1.0.0"');
  }
  const allowedExtras = validateWhitelist(m.allowedExtras, 'allowedExtras', 'manifest.json');
  if (m.sdkVersion !== '1.0') {
    throw new Error(`[VNES_CP] 不支持的 sdkVersion: "${String(m.sdkVersion)}"，当前仅支持 "1.0"`);
  }


  const res = (m.resolution ?? { width: 640, height: 360 }) as Record<string, unknown>;
  const width = typeof res.width === 'number' && res.width > 0 ? res.width : 640;
  const height = typeof res.height === 'number' && res.height > 0 ? res.height : 360;


  const orientation =
    m.orientation === 'landscape' || m.orientation === 'portrait' || m.orientation === 'auto'
      ? m.orientation
      : 'landscape';


  const virtualPad =
    m.virtualPad === 'none' || m.virtualPad === 'dpad' || m.virtualPad === 'dpad_ab' || m.virtualPad === 'full'
      ? m.virtualPad
      : 'dpad_ab';


  return {
    id: m.id.trim(),
    cid: typeof m.cid === 'string' ? m.cid.trim() : undefined,
    name: m.name.trim(),
    version: m.version.trim(),
    author: m.author.trim(),
    license: m.license as CardLicense | undefined,
    encrypted: Boolean(m.encrypted),
    sdkVersion: '1.0',
    resolution: { width, height },
    orientation,
    virtualPad,
    entry: typeof m.entry === 'string' && m.entry.trim() ? normalizePath(m.entry) : 'game.js',
    allowedExtras,
  };
}


/** 解包 .extracard 增量子卡带并执行 VNESR 双向配对握手 */
export function unpackExtraCard(buffer: ArrayBuffer | Uint8Array, targetCard: string | CardManifest): { manifest: ExtraCardManifest; files: Map<string, Uint8Array> } {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const rawEntries = unzipSync(bytes);
  const decoder = new TextDecoder('utf-8');
  const files = new Map<string, Uint8Array>();
  for (const [key, data] of Object.entries(rawEntries)) {
    if (key.endsWith('/')) continue;
    files.set(normalizePath(key), data);
  }
  if (!files.has('extra-manifest.json')) {
    const firstManifest = [...files.keys()].find((p) => p.endsWith('/extra-manifest.json'));
    if (firstManifest) {
      const prefix = firstManifest.slice(0, -'extra-manifest.json'.length);
      const stripped = new Map<string, Uint8Array>();
      for (const [path, data] of files.entries()) {
        if (path.startsWith(prefix)) {
          stripped.set(path.slice(prefix.length), data);
        }
      }
      files.clear();
      for (const [k, v] of stripped.entries()) files.set(k, v);
    }
  }
  const manifestBytes = files.get('extra-manifest.json');
  if (!manifestBytes) {
    throw new Error('[VNES_CP] 非法增量子卡带：未找到 extra-manifest.json');
  }
  const extraManifest = JSON.parse(decoder.decode(manifestBytes)) as ExtraCardManifest;
  if (extraManifest.cid !== undefined && (typeof extraManifest.cid !== 'string' || !CID_REGEX.test(extraManifest.cid.trim()))) {
    throw new Error('[VNES_CP] extra-manifest.json 的 "cid" 格式无效：CID 仅支持英文字符和数字');
  }
  if (typeof extraManifest.author !== 'string' || !extraManifest.author.trim()) {
    throw new Error('[VNES_CP] extra-manifest.json 缺少必填的开发者签名 "author"');
  }
  if (typeof extraManifest.version !== 'string' || !SEMVER_REGEX.test(extraManifest.version.trim())) {
    throw new Error('[VNES_CP] extra-manifest.json 版本号 "version" 格式无效，需符合语义化版本如 "1.0.0"');
  }
  extraManifest.allowedCards = validateWhitelist(extraManifest.allowedCards, 'allowedCards', 'extra-manifest.json');
  if (typeof extraManifest.cid === 'string') extraManifest.cid = extraManifest.cid.trim();

  const cardManifest: CardManifest = typeof targetCard === 'string'
    ? {
        id: targetCard,
        name: targetCard,
        version: '0.0.0',
        author: '',
        sdkVersion: '1.0',
        resolution: { width: 640, height: 360 },
        orientation: 'landscape',
        virtualPad: 'dpad_ab',
      }
    : targetCard;
  handshakeCardAndExtra(cardManifest, extraManifest);
  return { manifest: extraManifest, files };
}


/** 从 ArrayBuffer / Uint8Array 解包 .card 卡带 */
export function unpackCardFile(buffer: ArrayBuffer | Uint8Array, extraBuffers: Array<ArrayBuffer | Uint8Array> = []): UnpackedCard {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const rawEntries = unzipSync(bytes);
  const decoder = new TextDecoder('utf-8');


  // 构建规范化后的内存文件表
  const files = new Map<string, Uint8Array>();
  for (const [key, data] of Object.entries(rawEntries)) {
    if (key.endsWith('/')) continue; // 跳过目录项
    files.set(normalizePath(key), data);
  }


  // 容错：若打包时多套了一层根目录（如 mygame/manifest.json），自动剥离前缀
  if (!files.has('manifest.json')) {
    const firstManifest = [...files.keys()].find((p) => p.endsWith('/manifest.json'));
    if (firstManifest) {
      const prefix = firstManifest.slice(0, -'manifest.json'.length);
      const stripped = new Map<string, Uint8Array>();
      for (const [path, data] of files.entries()) {
        if (path.startsWith(prefix)) {
          stripped.set(path.slice(prefix.length), data);
        }
      }
      files.clear();
      for (const [k, v] of stripped.entries()) files.set(k, v);
    }
  }


  const manifestBytes = files.get('manifest.json');
  if (!manifestBytes) {
    throw new Error('[VNES_CP] 非法卡带：未找到 manifest.json');
  }


  const manifest = validateManifest(JSON.parse(decoder.decode(manifestBytes)));
  if (manifest.encrypted) {
    throw new Error('[VNES_CP] 该卡带已加密，请调用 unpackCardFileAsync(buffer, extraBuffers, password) 进行解包');
  }
  const entryPath = manifest.entry ?? 'game.js';
  const entryBytes = files.get(entryPath);
  if (!entryBytes) {
    throw new Error(`[VNES_CP] 非法卡带：未找到入口脚本 "${entryPath}"`);
  }


  // 解包并挂载 .extracard 增量子卡带，按 priority 降序排序
  const mountedExtrasList = extraBuffers
    .map((buf) => unpackExtraCard(buf, manifest))
    .sort((a, b) => (b.manifest.priority ?? 10) - (a.manifest.priority ?? 10));
  const mountedExtras = mountedExtrasList.map((m) => m.manifest);


  const blobCache = new Map<string, string>();


  const resolveBytes = (cleanPath: string): Uint8Array | undefined => {
    for (const extra of mountedExtrasList) {
      const extraData = extra.files.get(cleanPath);
      if (extraData) return extraData;
    }
    return files.get(cleanPath);
  };


  const getBytes = (assetPath: string): Uint8Array => {
    const clean = normalizePath(assetPath);
    const data = resolveBytes(clean);
    if (!data) {
      throw new Error(`[VNES_CP] 卡带内未找到资源: "${clean}"`);
    }
    return data;
  };


  return {
    manifest,
    mountedExtras,
    entryCode: decoder.decode(entryBytes),
    fs: {
      exists(assetPath: string): boolean {
        return resolveBytes(normalizePath(assetPath)) !== undefined;
      },
      async readText(assetPath: string): Promise<string> {
        return decoder.decode(getBytes(assetPath));
      },
      async readJson<T = unknown>(assetPath: string): Promise<T> {
        return JSON.parse(decoder.decode(getBytes(assetPath))) as T;
      },
      getBytes,
      getBlobUrl(assetPath: string, mimeType = 'application/octet-stream'): string {
        if (assetPath.startsWith('data:') || assetPath.startsWith('blob:')) return assetPath;
        const clean = normalizePath(assetPath);
        const cached = blobCache.get(clean);
        if (cached) return cached;
        const blob = new Blob([new Uint8Array(getBytes(clean)).buffer as ArrayBuffer], { type: mimeType });
        const url = URL.createObjectURL(blob);
        blobCache.set(clean, url);
        return url;
      },
      releaseBlobUrl(assetPath: string): void {
        const clean = normalizePath(assetPath);
        const cached = blobCache.get(clean);
        if (cached) {
          URL.revokeObjectURL(cached);
          blobCache.delete(clean);
        }
      },
      dispose(): void {
        for (const url of blobCache.values()) {
          URL.revokeObjectURL(url);
        }
        blobCache.clear();
        files.clear();
        for (const extra of mountedExtrasList) {
          extra.files.clear();
        }
      },
    },
  };
}


/** 使用 Web Crypto 解密卡带入口代码 (PBKDF2 + AES-GCM) */
export async function decryptCardEntry(encBytes: Uint8Array, password: string): Promise<string> {
  if (encBytes.length < 28) {
    throw new Error('[VNES_CP] 加密入口文件数据损坏：长度不足 28 字节');
  }
  const salt = encBytes.slice(0, 16);
  const iv = encBytes.slice(16, 28);
  const ciphertext = encBytes.slice(28);
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), { name: 'PBKDF2' }, false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 10000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );
  try {
    const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
    return new TextDecoder('utf-8').decode(decrypted);
  } catch {
    throw new Error('[VNES_CP] 卡带解密失败：密码错误或数据损坏');
  }
}


/** 异步解包 .card 卡带，支持解密已加密的卡带 (game.js.enc) */
export async function unpackCardFileAsync(
  buffer: ArrayBuffer | Uint8Array,
  extraBuffers: Array<ArrayBuffer | Uint8Array> = [],
  password?: string | (() => string | Promise<string>),
): Promise<UnpackedCard> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const rawEntries = unzipSync(bytes);
  const decoder = new TextDecoder('utf-8');
  const files = new Map<string, Uint8Array>();
  for (const [key, data] of Object.entries(rawEntries)) {
    if (key.endsWith('/')) continue;
    files.set(normalizePath(key), data);
  }
  if (!files.has('manifest.json')) {
    const firstManifest = [...files.keys()].find((p) => p.endsWith('/manifest.json'));
    if (firstManifest) {
      const prefix = firstManifest.slice(0, -'manifest.json'.length);
      const stripped = new Map<string, Uint8Array>();
      for (const [path, data] of files.entries()) {
        if (path.startsWith(prefix)) stripped.set(path.slice(prefix.length), data);
      }
      files.clear();
      for (const [k, v] of stripped.entries()) files.set(k, v);
    }
  }
  const manifestBytes = files.get('manifest.json');
  if (!manifestBytes) throw new Error('[VNES_CP] 非法卡带：未找到 manifest.json');
  const manifest = validateManifest(JSON.parse(decoder.decode(manifestBytes)));
  let entryCode: string;
  if (manifest.encrypted) {
    const pwd = typeof password === 'function' ? await password() : password;
    if (!pwd) throw new Error('[VNES_CP] 该卡带已加密，需提供解密密码');
    const encEntryPath = manifest.entry ? `${manifest.entry}.enc` : 'game.js.enc';
    const encBytes = files.get(encEntryPath) ?? files.get('game.js.enc');
    if (!encBytes) throw new Error(`[VNES_CP] 非法加密卡带：未找到加密入口文件 "${encEntryPath}"`);
    entryCode = await decryptCardEntry(encBytes, pwd);
  } else {
    const entryPath = manifest.entry ?? 'game.js';
    const entryBytes = files.get(entryPath);
    if (!entryBytes) throw new Error(`[VNES_CP] 非法卡带：未找到入口脚本 "${entryPath}"`);
    entryCode = decoder.decode(entryBytes);
  }
  const mountedExtrasList = extraBuffers
    .map((buf) => unpackExtraCard(buf, manifest))
    .sort((a, b) => (b.manifest.priority ?? 10) - (a.manifest.priority ?? 10));
  const mountedExtras = mountedExtrasList.map((m) => m.manifest);
  const blobCache = new Map<string, string>();
  const resolveBytes = (cleanPath: string): Uint8Array | undefined => {
    for (const extra of mountedExtrasList) {
      const extraData = extra.files.get(cleanPath);
      if (extraData) return extraData;
    }
    return files.get(cleanPath);
  };
  const getBytes = (assetPath: string): Uint8Array => {
    const clean = normalizePath(assetPath);
    const data = resolveBytes(clean);
    if (!data) throw new Error(`[VNES_CP] 卡带内未找到资源: "${clean}"`);
    return data;
  };
  return {
    manifest,
    mountedExtras,
    entryCode,
    fs: {
      exists(assetPath: string): boolean { return resolveBytes(normalizePath(assetPath)) !== undefined; },
      async readText(assetPath: string): Promise<string> { return decoder.decode(getBytes(assetPath)); },
      async readJson<T = unknown>(assetPath: string): Promise<T> { return JSON.parse(decoder.decode(getBytes(assetPath))) as T; },
      getBytes,
      getBlobUrl(assetPath: string, mimeType = 'application/octet-stream'): string {
        if (assetPath.startsWith('data:') || assetPath.startsWith('blob:')) return assetPath;
        const clean = normalizePath(assetPath);
        const cached = blobCache.get(clean);
        if (cached) return cached;
        const blob = new Blob([new Uint8Array(getBytes(clean)).buffer as ArrayBuffer], { type: mimeType });
        const url = URL.createObjectURL(blob);
        blobCache.set(clean, url);
        return url;
      },
      releaseBlobUrl(assetPath: string): void {
        const clean = normalizePath(assetPath);
        const cached = blobCache.get(clean);
        if (cached) { URL.revokeObjectURL(cached); blobCache.delete(clean); }
      },
      dispose(): void {
        for (const url of blobCache.values()) URL.revokeObjectURL(url);
        blobCache.clear();
        files.clear();
        for (const extra of mountedExtrasList) extra.files.clear();
      },
    },
  };
}