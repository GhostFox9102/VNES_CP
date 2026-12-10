import type {
  Gfx3DAPI,
  HexGenBlueprint,
  HexGenEvalOptions,
  HexGenScatterItem,
  HexGenWorldResult,
  MeshId,
  SpriteAPI,
  TextureId,
  WorldAPI,
} from './card-sdk';
import type { UnpackedCard } from './vnes-loader';
import {
  splitMix32,
  hashStringToHex64,
  extractHexSlice,
  hash2D,
  evaluateHexGenBlueprint,
} from './vnes-hexgen-kernel.mjs';

const BIOME_PALETTE: ReadonlyArray<[number, number, number]> = [
  [18, 46, 92],    // 0: 深海
  [36, 98, 162],   // 1: 浅海
  [218, 200, 146], // 2: 沙滩
  [92, 168, 76],   // 3: 草原
  [44, 114, 56],   // 4: 森林
  [214, 178, 102], // 5: 沙漠
  [76, 104, 72],   // 6: 沼泽
  [120, 124, 134], // 7: 山地
  [238, 244, 250], // 8: 雪峰
];
export function createWorldController(
  fsProvider: UnpackedCard['fs'],
  sprite: SpriteAPI,
  gfx3d: Gfx3DAPI
): WorldAPI {
  return {
    hashStringToHex64,
    extractHexSlice,
    splitMix32,
    hash2D,

    async evaluate(
      blueprintOrPath: string | HexGenBlueprint,
      opts?: HexGenEvalOptions
    ): Promise<HexGenWorldResult> {
      const bp: HexGenBlueprint =
        typeof blueprintOrPath === 'string'
          ? await fsProvider.readJson<HexGenBlueprint>(blueprintOrPath)
          : blueprintOrPath;

      const evalRes = evaluateHexGenBlueprint(bp, opts);
      const out = evalRes.out;
      const totalCells = evalRes.size * evalRes.size;
      let voxelData: Uint8Array | undefined;
      let voxelSize: number | undefined;
      const vf = out?.voxelField;
      if (vf?.data) {
        voxelSize = vf.w;
        // 注意不能用 `??`：iso 是 NaN 时它接不住，体素会被比较成全 0
        const iso = typeof out?.iso === 'number' && Number.isFinite(out.iso) ? out.iso : 0.35;
        voxelData = new Uint8Array(vf.data.length);
        for (let i = 0; i < vf.data.length; i++) {
          voxelData[i] = vf.data[i] >= iso ? 1 : 0;
        }
      }
      return {
        profile: evalRes.profile,
        size: evalRes.size,
        hexSeed: evalRes.hexSeed,
        height: out?.height ?? new Float32Array(totalCells),
        biome: out?.biome ?? new Uint8Array(totalCells),
        moisture: out?.moisture ?? new Float32Array(totalCells),
        temp: out?.temp ?? new Float32Array(totalCells),
        river: out?.river ?? new Float32Array(totalCells),
        road: out?.road ?? new Float32Array(totalCells),
        scatter: out?.scatter ?? [],
        voxelData,
        voxelSize,
        sideGrid: out?.sideGrid,
      };
    },

    async bakeBiomeTexture(world: HexGenWorldResult): Promise<TextureId> {
      const n = world.size;
      const canvas = document.createElement('canvas');
      canvas.width = n;
      canvas.height = n;
      const ctx = canvas.getContext('2d')!;
      const img = ctx.createImageData(n, n);
      const data = img.data;

      for (let i = 0; i < n * n; i++) {
        const b = world.biome[i] ?? 0;
        let [r, g, bl] = BIOME_PALETTE[b] ?? BIOME_PALETTE[3];
        if (world.river[i] > 0.5) {
          r = 40; g = 130; bl = 210;
        } else if (world.road[i] > 0.5) {
          r = 210; g = 180; bl = 130;
        }
        const p = i * 4;
        data[p] = r;
        data[p + 1] = g;
        data[p + 2] = bl;
        data[p + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);

      const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
      const url = URL.createObjectURL(blob);
      const texKey = `__hexgen_baked_${Date.now()}_${Math.random().toString(36).slice(2)}.png`;
      // 通过临时 img 直接上传纹理：复用现有 sprite.loadTexture 机制
      const bytes = new Uint8Array(await blob.arrayBuffer());
      URL.revokeObjectURL(url);
      // 借助 fsProvider 的 BlobCache 不可写时，直接走 dataURL 加载纹理
      const readerUrl = await new Promise<string>((resolve) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result));
        fr.readAsDataURL(new Blob([bytes], { type: 'image/png' }));
      });
      void texKey;
      // 注意：loadTexture 期望虚拟路径，这里如果路径不存在可扩展为支持 data: URI
      return sprite.loadTexture(readerUrl, false);
    },

    buildTerrainMesh(world: HexGenWorldResult, opts): MeshId {
      const n = world.size;
      const scaleXZ = opts?.scaleXZ ?? 1.0;
      const scaleY = opts?.scaleY ?? 24.0;
      const half = (n - 1) * 0.5 * scaleXZ;

      const positions = new Float32Array(n * n * 3);
      const colors = new Float32Array(n * n * 3);
      const normals = new Float32Array(n * n * 3);

      for (let z = 0; z < n; z++) {
        for (let x = 0; x < n; x++) {
          const i = z * n + x;
          const h = world.height[i];
          positions[i * 3] = x * scaleXZ - half;
          positions[i * 3 + 1] = h * scaleY;
          positions[i * 3 + 2] = z * scaleXZ - half;

          const [r, g, b] = BIOME_PALETTE[world.biome[i]] ?? BIOME_PALETTE[3];
          colors[i * 3] = r / 255;
          colors[i * 3 + 1] = g / 255;
          colors[i * 3 + 2] = b / 255;

          const hL = world.height[z * n + Math.max(0, x - 1)] * scaleY;
          const hR = world.height[z * n + Math.min(n - 1, x + 1)] * scaleY;
          const hD = world.height[Math.max(0, z - 1) * n + x] * scaleY;
          const hU = world.height[Math.min(n - 1, z + 1) * n + x] * scaleY;
          const nx = hL - hR;
          const ny = 2 * scaleXZ;
          const nz = hD - hU;
          const len = Math.hypot(nx, ny, nz) || 1;
          normals[i * 3] = nx / len;
          normals[i * 3 + 1] = ny / len;
          normals[i * 3 + 2] = nz / len;
        }
      }

      const indices = new Uint32Array((n - 1) * (n - 1) * 6);
      let ptr = 0;
      for (let z = 0; z < n - 1; z++) {
        for (let x = 0; x < n - 1; x++) {
          const tl = z * n + x;
          const tr = tl + 1;
          const bl = tl + n;
          const br = bl + 1;
          indices[ptr++] = tl;
          indices[ptr++] = bl;
          indices[ptr++] = tr;
          indices[ptr++] = tr;
          indices[ptr++] = bl;
          indices[ptr++] = br;
        }
      }

      return gfx3d.createMesh({ positions, normals, colors, indices });
    },

    buildVoxelMesh(world: HexGenWorldResult, opts): MeshId {
      const s = world.voxelSize ?? 16;
      const vox = world.voxelData;
      if (!vox) {
        return gfx3d.createBoxMesh(1, 1, 1, '#64748b');
      }
      const cubeSize = opts?.voxelScale ?? 1;
      const half = (s * cubeSize) * 0.5;
      const pos: number[] = [];
      const norm: number[] = [];
      const col: number[] = [];
      const idx: number[] = [];

      const at = (x: number, y: number, z: number) =>
        x >= 0 && x < s && y >= 0 && y < s && z >= 0 && z < s ? vox[(z * s + y) * s + x] : 0;

      const faces: Array<{ dir: [number, number, number]; corners: number[][] }> = [
        { dir: [0, 1, 0], corners: [[0,1,1],[1,1,1],[1,1,0],[0,1,0]] },
        { dir: [0, -1, 0], corners: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]] },
        { dir: [1, 0, 0], corners: [[1,0,1],[1,0,0],[1,1,0],[1,1,1]] },
        { dir: [-1, 0, 0], corners: [[0,0,0],[0,0,1],[0,1,1],[0,1,0]] },
        { dir: [0, 0, 1], corners: [[0,0,1],[1,0,1],[1,1,1],[0,1,1]] },
        { dir: [0, 0, -1], corners: [[1,0,0],[0,0,0],[0,1,0],[1,1,0]] },
      ];

      let vCount = 0;
      for (let z = 0; z < s; z++) {
        for (let y = 0; y < s; y++) {
          for (let x = 0; x < s; x++) {
            if (at(x, y, z) === 0) continue;
            const shade = 0.45 + (y / s) * 0.45;
            for (const f of faces) {
              if (at(x + f.dir[0], y + f.dir[1], z + f.dir[2]) !== 0) continue;
              for (const c of f.corners) {
                pos.push((x + c[0]) * cubeSize - half, (y + c[1]) * cubeSize, (z + c[2]) * cubeSize - half);
                norm.push(f.dir[0], f.dir[1], f.dir[2]);
                col.push(shade * 0.7, shade * 0.85, shade);
              }
              idx.push(vCount, vCount + 1, vCount + 2, vCount, vCount + 2, vCount + 3);
              vCount += 4;
            }
          }
        }
      }

      return gfx3d.createMesh({
        positions: new Float32Array(pos),
        normals: new Float32Array(norm),
        colors: new Float32Array(col),
        indices: new Uint32Array(idx),
      });
    },
  };
}
