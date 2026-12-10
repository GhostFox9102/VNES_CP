import * as THREE from 'three';
import './styles.css';

// =========================================================================
    // 1. DETERMINISTIC RNG & HEX SUB-SEED SLICING
    // =========================================================================
    function hashStringToHex64(str) {
      const bytes = new TextEncoder().encode(str || '');
      let h1 = 0x811c9dc5 >>> 0;
      let h2 = 0xdeadbeef >>> 0;
      for (let i = 0; i < bytes.length; i++) {
        const b = bytes[i];
        h1 = Math.imul(h1 ^ b, 16777619) >>> 0;
        h2 = Math.imul(h2 ^ ((b + i) & 0xff), 2246822519) >>> 0;
      }
      h1 = splitMix32(h1 ^ bytes.length);
      h2 = splitMix32(h2 ^ h1);
      const hex = h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
      return '0x' + hex.toUpperCase();
    }

    function parseHexSeed(hexStr) {
      const clean = (hexStr || '').replace(/^0x/i, '').replace(/[^0-9a-fA-F]/g, '').padEnd(16, '0').slice(0, 16);
      const hi = parseInt(clean.slice(0, 8), 16) >>> 0;
      const lo = parseInt(clean.slice(8, 16), 16) >>> 0;
      return { clean: '0x' + clean.toUpperCase(), hi, lo };
    }

    function extractHexSlice(hexClean, startNibble, lenNibbles) {
      const raw = hexClean.replace(/^0x/i, '');
      const seg = raw.slice(startNibble, startNibble + lenNibbles) || '0';
      const val = parseInt(seg, 16) >>> 0;
      const maxVal = (1 << (lenNibbles * 4)) - 1;
      return { seed: (val * 2654435761) >>> 0, scalar: maxVal > 0 ? val / maxVal : 0 };
    }

    function splitMix32(a) {
      a = (a + 0x9e3779b9) >>> 0;
      a = Math.imul(a ^ (a >>> 16), 0x85ebca6b) >>> 0;
      a = Math.imul(a ^ (a >>> 13), 0xc2b2ae35) >>> 0;
      return (a ^ (a >>> 16)) >>> 0;
    }

    function hash2D(seed, ix, iy) {
      let h = (seed ^ Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263)) >>> 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
      return (h ^ (h >>> 16)) >>> 0;
    }

    const PERLIN_GRADS = [
      [1,0],[-1,0],[0,1],[0,-1],
      [0.7071,0.7071],[-0.7071,0.7071],[0.7071,-0.7071],[-0.7071,-0.7071]
    ];
    function gradDot(seed, ix, iy, dx, dy) {
      const g = PERLIN_GRADS[hash2D(seed, ix, iy) & 7];
      return g[0] * dx + g[1] * dy;
    }
    function valueNoise2D(seed, x, y) {
      const ix = Math.floor(x);
      const iy = Math.floor(y);
      const fx = x - ix;
      const fy = y - iy;
      const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
      const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      const n00 = gradDot(seed, ix, iy, fx, fy);
      const n10 = gradDot(seed, ix + 1, iy, fx - 1, fy);
      const n01 = gradDot(seed, ix, iy + 1, fx, fy - 1);
      const n11 = gradDot(seed, ix + 1, iy + 1, fx - 1, fy - 1);
      const nx0 = n00 + (n10 - n00) * ux;
      const nx1 = n01 + (n11 - n01) * ux;
      return Math.max(-1, Math.min(1, (nx0 + (nx1 - nx0) * uy) * 1.45));
    }

    function hash3D(seed, ix, iy, iz) {
      let h = (seed ^ Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(iz, 2147483647)) >>> 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
      return (h ^ (h >>> 16)) >>> 0;
    }

    function valueNoise3D(seed, x, y, z) {
      const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
      const fx = x - ix, fy = y - iy, fz = z - iz;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
      const v000 = (hash3D(seed, ix, iy, iz) & 0xffff) / 65535;
      const v100 = (hash3D(seed, ix + 1, iy, iz) & 0xffff) / 65535;
      const v010 = (hash3D(seed, ix, iy + 1, iz) & 0xffff) / 65535;
      const v110 = (hash3D(seed, ix + 1, iy + 1, iz) & 0xffff) / 65535;
      const v001 = (hash3D(seed, ix, iy, iz + 1) & 0xffff) / 65535;
      const v101 = (hash3D(seed, ix + 1, iy, iz + 1) & 0xffff) / 65535;
      const v011 = (hash3D(seed, ix, iy + 1, iz + 1) & 0xffff) / 65535;
      const v111 = (hash3D(seed, ix + 1, iy + 1, iz + 1) & 0xffff) / 65535;
      const x00 = v000 + (v100 - v000) * ux, x10 = v010 + (v110 - v010) * ux;
      const x01 = v001 + (v101 - v001) * ux, x11 = v011 + (v111 - v011) * ux;
      const y0 = x00 + (x10 - x00) * uy, y1 = x01 + (x11 - x01) * uy;
      return y0 + (y1 - y0) * uz;
    }

    // =========================================================================
    // 2. OPERATOR DEFINITIONS (BATCH 1) & REAL BYTE-SIZE MEASUREMENT
    // =========================================================================
    const PORT_COLORS = {
      Seed: '#fbbf24',
      Scalar: '#22d3ee',
      Field2D: '#34d399',
      BiomeMap: '#a78bfa',
      ScatterList: '#fb7185',
      RoomGraph: '#f472b6',
      TileGrid: '#38bdf8',
      Field3D: '#2dd4bf'
    };

    const BIOMES = [
      { id: 0, name: '深海', color: [15, 42, 82], isLand: false },
      { id: 1, name: '浅海', color: [29, 88, 148], isLand: false },
      { id: 2, name: '沙滩', color: [219, 200, 142], isLand: true },
      { id: 3, name: '草原', color: [106, 168, 79], isLand: true },
      { id: 4, name: '森林', color: [48, 112, 58], isLand: true },
      { id: 5, name: '沙漠', color: [212, 174, 102], isLand: true },
      { id: 6, name: '沼泽', color: [72, 102, 78], isLand: true },
      { id: 7, name: '山地', color: [115, 118, 124], isLand: true },
      { id: 8, name: '雪峰', color: [232, 240, 248], isLand: true }
    ];

    const OP_DEFS = {
      HexSlice: {
        category: '输入',
        title: 'HexSlice 种子切片',
        cost: 0,
        desc: '从 64 位主种子切出 4-bit 或 8-bit 子种子与归一化标量',
        inputs: [],
        outputs: [{ id: 'seed', label: 'Seed', type: 'Seed' }, { id: 'scalar', label: 'Scalar', type: 'Scalar' }],
        params: [
          { key: 'start', label: '起始位', type: 'select', options: [[0,'0-3'],[2,'2-5'],[4,'4-7'],[6,'6-9'],[8,'8-11'],[12,'12-15']], default: 0 },
          { key: 'len', label: '位宽', type: 'select', options: [[1,'4-bit'],[2,'8-bit']], default: 2 }
        ],
        eval(ctx, p) {
          const res = extractHexSlice(ctx.hexClean, Number(p.start), Number(p.len));
          return { seed: res.seed, scalar: res.scalar };
        }
      },
      CoordGrid: {
        category: '输入',
        title: 'CoordGrid 坐标场',
        cost: 1,
        desc: '输出归一化 X / Y 或中心径向场',
        inputs: [],
        outputs: [{ id: 'out', label: 'Field', type: 'Field2D' }],
        params: [
          { key: 'axis', label: '模式', type: 'select', options: [['x','X 轴'],['y','Y 轴'],['radial','中心距离']], default: 'radial' }
        ],
        eval(ctx, p) {
          const N = ctx.size, f = new Float32Array(N * N);
          for (let y = 0; y < N; y++) {
            for (let x = 0; x < N; x++) {
              const u = ctx.cx + (x - ctx.pad) / ctx.baseSize, v = ctx.cy + (y - ctx.pad) / ctx.baseSize;
              if (p.axis === 'x') f[y * N + x] = ((u % 1) + 1) % 1;
              else if (p.axis === 'y') f[y * N + x] = ((v % 1) + 1) % 1;
              else {
                const dx = u - 0.5, dy = v - 0.5;
                f[y * N + x] = Math.min(1, Math.sqrt(dx * dx + dy * dy) * 2);
              }
            }
          }
          return { out: f };
        }
      },
      SeedMix: {
        category: 'SeedOps',
        title: 'SeedMix 哈希混洗',
        cost: 8,
        desc: '高算力算子：对低熵切片做雪崩散列，打破重复规律',
        inputs: [{ id: 'in', label: 'Seed', type: 'Seed' }],
        outputs: [{ id: 'out', label: 'Mixed', type: 'Seed' }],
        params: [{ key: 'rounds', label: '轮数', type: 'range', min: 1, max: 4, step: 1, default: 2 }],
        eval(ctx, p, inp) {
          let s = inp.in ?? 0x12345678;
          for (let i = 0; i < Number(p.rounds); i++) s = splitMix32(s);
          return { out: s };
        }
      },
      SeedCombine: {
        category: 'SeedOps',
        title: 'SeedCombine 融合',
        cost: 10,
        desc: '高算力算子：双种子 XOR/移位交叉派生新独立种子流',
        inputs: [{ id: 'a', label: 'Seed A', type: 'Seed' }, { id: 'b', label: 'Seed B', type: 'Seed' }],
        outputs: [{ id: 'out', label: 'Derived', type: 'Seed' }],
        params: [{ key: 'mode', label: '运算', type: 'select', options: [['xor','XOR 异或'],['rot','移位混合']], default: 'xor' }],
        eval(ctx, p, inp) {
          const a = (inp.a ?? 1) >>> 0, b = (inp.b ?? 2) >>> 0;
          const out = p.mode === 'xor' ? splitMix32(a ^ b) : splitMix32(((a << 7) | (a >>> 25)) ^ b);
          return { out };
        }
      },
      SimplexFBM: {
        category: '生成器',
        title: 'SimplexFBM 分形噪点',
        cost: 6,
        desc: '主力连续地形噪点，支持多八度叠加',
        inputs: [{ id: 'seed', label: 'Seed', type: 'Seed' }, { id: 'freqMod', label: 'Freq', type: 'Scalar' }],
        outputs: [{ id: 'out', label: 'Field', type: 'Field2D' }],
        params: [
          { key: 'scale', label: '基础频率', type: 'range', min: 1, max: 12, step: 0.5, default: 4 },
          { key: 'octaves', label: '八度', type: 'range', min: 1, max: 5, step: 1, default: 4 }
        ],
        eval(ctx, p, inp) {
          const N = ctx.size, f = new Float32Array(N * N);
          const seed = inp.seed ?? 1337;
          const baseScale = Number(p.scale) * (0.7 + (inp.freqMod ?? 0.5) * 0.6);
          const oct = Number(p.octaves);
          for (let y = 0; y < N; y++) {
            for (let x = 0; x < N; x++) {
              let amp = 0.5, freq = baseScale, sum = 0, norm = 0;
              const u = ctx.cx + (x - ctx.pad) / ctx.baseSize, v = ctx.cy + (y - ctx.pad) / ctx.baseSize;
              for (let o = 0; o < oct; o++) {
                sum += valueNoise2D((seed + o * 101) >>> 0, u * freq, v * freq) * amp;
                norm += amp;
                amp *= 0.5;
                freq *= 2.05;
              }
              f[y * N + x] = Math.max(0, Math.min(1, (sum / norm) * 0.72 + 0.5));
            }
          }
          return { out: f };
        }
      },
      Voronoi: {
        category: '生成器',
        title: 'Voronoi 细胞板块',
        cost: 8,
        desc: '生成大陆板块或裂谷距离场',
        inputs: [{ id: 'seed', label: 'Seed', type: 'Seed' }],
        outputs: [{ id: 'out', label: 'Field', type: 'Field2D' }],
        params: [
          { key: 'cells', label: '密度', type: 'range', min: 2, max: 10, step: 1, default: 4 },
          { key: 'mode', label: '模式', type: 'select', options: [['f1','F1 岛块'],['edge','F2-F1 裂谷']], default: 'f1' }
        ],
        eval(ctx, p, inp) {
          const N = ctx.size, f = new Float32Array(N * N);
          const seed = inp.seed ?? 99;
          const c = Number(p.cells);
          for (let y = 0; y < N; y++) {
            for (let x = 0; x < N; x++) {
              const px = (ctx.cx + (x - ctx.pad) / ctx.baseSize) * c, py = (ctx.cy + (y - ctx.pad) / ctx.baseSize) * c;
              const ix = Math.floor(px), iy = Math.floor(py);
              let d1 = 9, d2 = 9;
              for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                  const h1 = (hash2D(seed, ix + dx, iy + dy) & 0xffff) / 65535;
                  const h2 = (hash2D(seed + 7, ix + dx, iy + dy) & 0xffff) / 65535;
                  const vx = ix + dx + h1 - px, vy = iy + dy + h2 - py;
                  const d = Math.sqrt(vx * vx + vy * vy);
                  if (d < d1) { d2 = d1; d1 = d; }
                  else if (d < d2) { d2 = d; }
                }
              }
              f[y * N + x] = p.mode === 'f1' ? Math.max(0, 1 - d1) : Math.min(1, d2 - d1);
            }
          }
          return { out: f };
        }
      },
      TrigWave: {
        category: '生成器',
        title: 'TrigWave 周期波',
        cost: 2,
        desc: '极低算力 Sin/Cos 干涉波形',
        inputs: [{ id: 'phase', label: 'Phase', type: 'Scalar' }],
        outputs: [{ id: 'out', label: 'Field', type: 'Field2D' }],
        params: [{ key: 'freq', label: '频率', type: 'range', min: 1, max: 10, step: 0.5, default: 3 }],
        eval(ctx, p, inp) {
          const N = ctx.size, f = new Float32Array(N * N);
          const fr = Number(p.freq) * Math.PI * 2;
          const ph = (inp.phase ?? 0) * Math.PI * 2;
          for (let y = 0; y < N; y++) {
            for (let x = 0; x < N; x++) {
              const u = ctx.cx + (x - ctx.pad) / ctx.baseSize, v = ctx.cy + (y - ctx.pad) / ctx.baseSize;
              f[y * N + x] = (Math.sin(u * fr + ph) * Math.cos(v * fr - ph)) * 0.5 + 0.5;
            }
          }
          return { out: f };
        }
      },
      Gradient: {
        category: '生成器',
        title: 'Gradient 岛屿坡度',
        cost: 2,
        desc: '径向或线性衰减，支持无限群岛平铺、3×3巨型大陆或单中心孤岛',
        inputs: [],
        outputs: [{ id: 'out', label: 'Field', type: 'Field2D' }],
        params: [
          { key: 'shape', label: '形状', type: 'select', options: [['island','中心岛屿'],['basin','盆地'],['north','北高南低']], default: 'island' },
          { key: 'tileMode', label: '无限模式', type: 'select', options: [['tiled','无限群岛平铺'],['macro','3×3巨型大洲'],['center','仅(0,0)孤岛']], default: 'tiled' },
          { key: 'falloff', label: '衰减', type: 'range', min: 0.5, max: 2.5, step: 0.1, default: 1.3 }
        ],
        eval(ctx, p) {
          const N = ctx.size, f = new Float32Array(N * N);
          const fo = Number(p.falloff);
          const tm = p.tileMode || 'tiled';
          for (let y = 0; y < N; y++) {
            for (let x = 0; x < N; x++) {
              let gx = ctx.cx + (x - ctx.pad) / ctx.baseSize;
              let gy = ctx.cy + (y - ctx.pad) / ctx.baseSize;
              if (tm === 'tiled') {
                gx = ((gx % 1) + 1) % 1;
                gy = ((gy % 1) + 1) % 1;
              } else if (tm === 'macro') {
                gx = (gx + 1) / 3;
                gy = (gy + 1) / 3;
              }
              if (p.shape === 'north') {
                f[y * N + x] = Math.max(0, Math.min(1, 1 - gy));
              } else {
                const u = gx * 2 - 1, v = gy * 2 - 1;
                const d = Math.min(1, Math.pow(Math.sqrt(u * u + v * v), fo));
                f[y * N + x] = p.shape === 'island' ? 1 - d : d;
              }
            }
          }
          return { out: f };
        }
      },
      DomainWarp: {
        category: '滤波器',
        title: 'DomainWarp 域扭曲',
        cost: 10,
        desc: '用另一张图的起伏拧弯坐标，消除规则僵硬感',
        inputs: [{ id: 'src', label: 'Source', type: 'Field2D' }, { id: 'warp', label: 'Warp', type: 'Field2D' }],
        outputs: [{ id: 'out', label: 'Warped', type: 'Field2D' }],
        params: [{ key: 'amp', label: '强度', type: 'range', min: 0, max: 0.35, step: 0.01, default: 0.14 }],
        eval(ctx, p, inp) {
          const N = ctx.size, f = new Float32Array(N * N);
          const src = inp.src, warp = inp.warp;
          if (!src) return { out: f };
          if (!warp) { f.set(src); return { out: f }; }
          const amp = Number(p.amp) * N;
          for (let y = 0; y < N; y++) {
            for (let x = 0; x < N; x++) {
              const w = warp[y * N + x] * 2 - 1;
              const sx = Math.max(0, Math.min(N - 1, Math.round(x + w * amp)));
              const sy = Math.max(0, Math.min(N - 1, Math.round(y + w * amp * 0.85)));
              f[y * N + x] = src[sy * N + sx];
            }
          }
          return { out: f };
        }
      },
      Terrace: {
        category: '滤波器',
        title: 'Terrace 阶梯台地',
        cost: 3,
        desc: '将连续斜坡离散化为多层阶梯梯田',
        inputs: [{ id: 'src', label: 'Field', type: 'Field2D' }],
        outputs: [{ id: 'out', label: 'Field', type: 'Field2D' }],
        params: [{ key: 'steps', label: '阶数', type: 'range', min: 3, max: 16, step: 1, default: 7 }],
        eval(ctx, p, inp) {
          const N = ctx.size, f = new Float32Array(N * N);
          const src = inp.src;
          if (!src) return { out: f };
          const st = Number(p.steps);
          for (let i = 0; i < N * N; i++) f[i] = Math.round(src[i] * st) / st;
          return { out: f };
        }
      },
      ClampRemap: {
        category: '滤波器',
        title: 'ClampRemap 裁剪重映射',
        cost: 1,
        desc: '支持裁剪、反相或 Abs 山脊折叠',
        inputs: [{ id: 'src', label: 'Field', type: 'Field2D' }],
        outputs: [{ id: 'out', label: 'Field', type: 'Field2D' }],
        params: [
          { key: 'mode', label: '模式', type: 'select', options: [['clamp','区间裁剪'],['ridge','Abs 山脊'],['invert','反相']], default: 'clamp' },
          { key: 'gain', label: '增益', type: 'range', min: 0.5, max: 2, step: 0.05, default: 1.1 }
        ],
        eval(ctx, p, inp) {
          const N = ctx.size, f = new Float32Array(N * N);
          const src = inp.src;
          if (!src) return { out: f };
          const g = Number(p.gain);
          for (let i = 0; i < N * N; i++) {
            let v = src[i];
            if (p.mode === 'ridge') v = 1 - Math.abs(v * 2 - 1);
            else if (p.mode === 'invert') v = 1 - v;
            f[i] = Math.max(0, Math.min(1, v * g));
          }
          return { out: f };
        }
      },
      MathOp: {
        category: '混合',
        title: 'MathOp 场运算',
        cost: 1,
        desc: '两张二维场逐像素加减乘或取极值',
        inputs: [{ id: 'a', label: 'A', type: 'Field2D' }, { id: 'b', label: 'B', type: 'Field2D' }],
        outputs: [{ id: 'out', label: 'Result', type: 'Field2D' }],
        params: [
          { key: 'op', label: '运算', type: 'select', options: [['mul','A × B (相乘)'],['add','(A+B)/2 (均值)'],['sub','A - B*0.5 (削减)'],['max','Max (取高)']], default: 'mul' }
        ],
        eval(ctx, p, inp) {
          const N = ctx.size, f = new Float32Array(N * N);
          const a = inp.a, b = inp.b;
          if (!a && !b) return { out: f };
          if (!a) { f.set(b); return { out: f }; }
          if (!b) { f.set(a); return { out: f }; }
          for (let i = 0; i < N * N; i++) {
            let v = 0;
            if (p.op === 'mul') v = a[i] * b[i];
            else if (p.op === 'add') v = (a[i] + b[i]) * 0.5;
            else if (p.op === 'sub') v = a[i] - b[i] * 0.5;
            else v = Math.max(a[i], b[i]);
            f[i] = Math.max(0, Math.min(1, v));
          }
          return { out: f };
        }
      },
      MaskBlend: {
        category: '混合',
        title: 'MaskBlend 遮罩混合',
        cost: 3,
        desc: '按第三张遮罩场的权重混合 A 和 B',
        inputs: [{ id: 'a', label: 'A', type: 'Field2D' }, { id: 'b', label: 'B', type: 'Field2D' }, { id: 'mask', label: 'Mask', type: 'Field2D' }],
        outputs: [{ id: 'out', label: 'Blended', type: 'Field2D' }],
        params: [],
        eval(ctx, p, inp) {
          const N = ctx.size, f = new Float32Array(N * N);
          const a = inp.a, b = inp.b, m = inp.mask;
          if (!a || !b) { if (a) f.set(a); else if (b) f.set(b); return { out: f }; }
          for (let i = 0; i < N * N; i++) {
            const w = m ? m[i] : 0.5;
            f[i] = a[i] * (1 - w) + b[i] * w;
          }
          return { out: f };
        }
      },
      BiomeMapper: {
        category: '输出',
        title: 'BiomeMapper 群系映射',
        cost: 4,
        desc: '结合海拔、湿度与温度生成 2D 俯视群系图',
        inputs: [
          { id: 'height', label: 'Height', type: 'Field2D' },
          { id: 'moisture', label: 'Moisture', type: 'Field2D' },
          { id: 'temp', label: 'Temp', type: 'Field2D' }
        ],
        outputs: [{ id: 'biome', label: 'BiomeMap', type: 'BiomeMap' }],
        params: [{ key: 'seaLevel', label: '海平面', type: 'range', min: 0.15, max: 0.65, step: 0.02, default: 0.38 }],
        eval(ctx, p, inp) {
          const N = ctx.size, b = new Uint8Array(N * N);
          const h = inp.height, m = inp.moisture, t = inp.temp;
          const sea = Number(p.seaLevel);
          if (!h) return { biome: b };
          for (let i = 0; i < N * N; i++) {
            const hv = h[i];
            const mv = m ? m[i] : 0.5;
            const tv = t ? t[i] : 0.5;
            if (hv < sea * 0.65) b[i] = 0;
            else if (hv < sea) b[i] = 1;
            else if (hv < sea + 0.04) b[i] = 2;
            else if (hv > 0.82) b[i] = 8;
            else if (hv > 0.68) b[i] = 7;
            else if (tv > 0.62 && mv < 0.42) b[i] = 5;
            else if (mv > 0.68 && hv < sea + 0.16) b[i] = 6;
            else if (mv > 0.5) b[i] = 4;
            else b[i] = 3;
          }
          return { biome: b };
        }
      },
      SeedFork: {
        category: 'SeedOps',
        title: 'SeedFork 种子裂变',
        cost: 12,
        desc: 'V2 高算力：将单路子种子裂变出 4 路互不相关的独立种子流',
        inputs: [{ id: 'in', label: 'Seed', type: 'Seed' }],
        outputs: [
          { id: 's1', label: 'S1', type: 'Seed' },
          { id: 's2', label: 'S2', type: 'Seed' },
          { id: 's3', label: 'S3', type: 'Seed' },
          { id: 's4', label: 'S4', type: 'Seed' }
        ],
        params: [{ key: 'salt', label: '盐值', type: 'range', min: 1, max: 99, step: 1, default: 17 }],
        eval(ctx, p, inp) {
          const base = (inp.in ?? 0x13579bdf) ^ Math.imul(Number(p.salt), 2654435761);
          return {
            s1: splitMix32(base + 1),
            s2: splitMix32(base + 0x9e3779b9),
            s3: splitMix32(base + 0x85ebca6b),
            s4: splitMix32(base + 0xc2b2ae35)
          };
        }
      },
      SeedToScalar: {
        category: 'SeedOps',
        title: 'SeedToScalar 标量映射',
        cost: 4,
        desc: 'V2：对种子做混沌迭代后精确映射到目标浮点区间',
        inputs: [{ id: 'in', label: 'Seed', type: 'Seed' }],
        outputs: [{ id: 'out', label: 'Scalar', type: 'Scalar' }],
        params: [
          { key: 'min', label: '下限', type: 'range', min: 0, max: 0.8, step: 0.05, default: 0.2 },
          { key: 'max', label: '上限', type: 'range', min: 0.2, max: 1.0, step: 0.05, default: 0.85 }
        ],
        eval(ctx, p, inp) {
          const h = splitMix32(inp.in ?? 42);
          const t = (h & 0xffff) / 65535;
          const lo = Number(p.min), hi = Math.max(lo, Number(p.max));
          return { out: lo + t * (hi - lo) };
        }
      },
      RidgedNoise: {
        category: '生成器',
        title: 'RidgedNoise 山脊噪点',
        cost: 7,
        desc: 'V2：原生高速山脊分形噪点，直接输出锐利山脊线',
        inputs: [{ id: 'seed', label: 'Seed', type: 'Seed' }, { id: 'freqMod', label: 'Freq', type: 'Scalar' }],
        outputs: [{ id: 'out', label: 'Field', type: 'Field2D' }],
        params: [
          { key: 'scale', label: '频率', type: 'range', min: 1, max: 10, step: 0.5, default: 3.5 },
          { key: 'octaves', label: '八度', type: 'range', min: 1, max: 5, step: 1, default: 4 }
        ],
        eval(ctx, p, inp) {
          const N = ctx.size, f = new Float32Array(N * N);
          const seed = inp.seed ?? 2026;
          const baseScale = Number(p.scale) * (0.75 + (inp.freqMod ?? 0.5) * 0.5);
          const oct = Number(p.octaves);
          for (let y = 0; y < N; y++) {
            for (let x = 0; x < N; x++) {
              let amp = 0.5, freq = baseScale, sum = 0, norm = 0;
              const u = ctx.cx + (x - ctx.pad) / ctx.baseSize, v = ctx.cy + (y - ctx.pad) / ctx.baseSize;
              for (let o = 0; o < oct; o++) {
                const n = 1 - Math.abs(valueNoise2D((seed + o * 131) >>> 0, u * freq, v * freq));
                sum += n * n * amp;
                norm += amp;
                amp *= 0.5;
                freq *= 2.1;
              }
              f[y * N + x] = Math.min(1, sum / norm);
            }
          }
          return { out: f };
        }
      },
      SplineCurve: {
        category: '滤波器',
        title: 'SplineCurve 样条曲线',
        cost: 4,
        desc: 'V2：参考 MC 密度函数，用曲线重塑海陆落差与陡崖',
        inputs: [{ id: 'src', label: 'Field', type: 'Field2D' }],
        outputs: [{ id: 'out', label: 'Field', type: 'Field2D' }],
        params: [
          { key: 'curve', label: '曲线', type: 'select', options: [['cliff','陡崖 S 型'],['plateau','高台平顶'],['shelf','大陆架']], default: 'cliff' }
        ],
        eval(ctx, p, inp) {
          const N = ctx.size, f = new Float32Array(N * N);
          const src = inp.src;
          if (!src) return { out: f };
          for (let i = 0; i < N * N; i++) {
            const x = src[i];
            if (p.curve === 'cliff') {
              f[i] = x * x * (3 - 2 * x);
            } else if (p.curve === 'plateau') {
              f[i] = Math.min(1, Math.pow(x, 0.55) * 0.92);
            } else {
              f[i] = x < 0.45 ? x * 0.65 : 0.2925 + (x - 0.45) * 1.28;
            }
          }
          return { out: f };
        }
      },
      SmoothBlur: {
        category: '滤波器',
        title: 'SmoothBlur 平滑滤波',
        cost: 5,
        desc: 'V2：邻域均值平滑滤波，消除高频毛刺与锯齿',
        inputs: [{ id: 'src', label: 'Field', type: 'Field2D' }],
        outputs: [{ id: 'out', label: 'Field', type: 'Field2D' }],
        params: [{ key: 'passes', label: '次数', type: 'range', min: 1, max: 3, step: 1, default: 1 }],
        eval(ctx, p, inp) {
          const N = ctx.size, f = new Float32Array(N * N);
          if (!inp.src) return { out: f };
          let cur = new Float32Array(inp.src), tmp = new Float32Array(N * N);
          for (let pass = 0; pass < Number(p.passes); pass++) {
            for (let y = 0; y < N; y++) {
              const ym = y > 0 ? y - 1 : 0, yp = y < N - 1 ? y + 1 : N - 1;
              for (let x = 0; x < N; x++) {
                const xm = x > 0 ? x - 1 : 0, xp = x < N - 1 ? x + 1 : N - 1;
                tmp[y * N + x] = (
                  cur[ym * N + xm] + cur[ym * N + x] * 2 + cur[ym * N + xp] +
                  cur[y * N + xm] * 2 + cur[y * N + x] * 4 + cur[y * N + xp] * 2 +
                  cur[yp * N + xm] + cur[yp * N + x] * 2 + cur[yp * N + xp]
                ) / 16;
              }
            }
            cur.set(tmp);
          }
          return { out: cur };
        }
      },
      SlopeMask: {
        category: '滤波器',
        title: 'SlopeMask 坡度遮罩',
        cost: 3,
        desc: 'V2：提取地形梯度坡度，用于区分陡峭岩壁与平地',
        inputs: [{ id: 'src', label: 'Height', type: 'Field2D' }],
        outputs: [{ id: 'out', label: 'Mask', type: 'Field2D' }],
        params: [{ key: 'gain', label: '灵敏度', type: 'range', min: 1, max: 12, step: 0.5, default: 5 }],
        eval(ctx, p, inp) {
          const N = ctx.size, f = new Float32Array(N * N);
          const h = inp.src;
          if (!h) return { out: f };
          const g = Number(p.gain) * (N / 128);
          for (let y = 1; y < N - 1; y++) {
            for (let x = 1; x < N - 1; x++) {
              const dx = h[y * N + x + 1] - h[y * N + x - 1];
              const dy = h[(y + 1) * N + x] - h[(y - 1) * N + x];
              f[y * N + x] = Math.min(1, Math.sqrt(dx * dx + dy * dy) * g);
            }
          }
          return { out: f };
        }
      },
      ThermalErosion: {
        category: '物理模拟',
        title: 'ThermalErosion 热力侵蚀',
        cost: 16,
        desc: 'V2 物理模拟：山体滑坡坍塌，形成自然山脚碎石坡',
        inputs: [{ id: 'src', label: 'Height', type: 'Field2D' }],
        outputs: [{ id: 'out', label: 'Field', type: 'Field2D' }],
        params: [
          { key: 'iters', label: '迭代', type: 'range', min: 2, max: 12, step: 1, default: 6 },
          { key: 'talus', label: '休止角', type: 'range', min: 0.01, max: 0.08, step: 0.01, default: 0.03 }
        ],
        eval(ctx, p, inp) {
          const N = ctx.size;
          if (!inp.src) return { out: new Float32Array(N * N) };
          const h = new Float32Array(inp.src);
          const talus = Number(p.talus) * (128 / N);
          const iters = Number(p.iters);
          for (let it = 0; it < iters; it++) {
            for (let y = 1; y < N - 1; y++) {
              for (let x = 1; x < N - 1; x++) {
                const i = y * N + x;
                const d1 = h[i] - h[i + 1], d2 = h[i] - h[i - 1];
                const d3 = h[i] - h[i + N], d4 = h[i] - h[i - N];
                const maxD = Math.max(d1, d2, d3, d4);
                if (maxD > talus) {
                  const amt = (maxD - talus) * 0.25;
                  h[i] -= amt;
                  if (maxD === d1) h[i + 1] += amt;
                  else if (maxD === d2) h[i - 1] += amt;
                  else if (maxD === d3) h[i + N] += amt;
                  else h[i - N] += amt;
                }
              }
            }
          }
          return { out: h };
        }
      },
      HydraulicErosion: {
        category: '物理模拟',
        title: 'HydraulicErosion 水力侵蚀',
        cost: 25,
        desc: 'V2 物理模拟：雨滴粒子冲刷出真实河谷、沟壑与冲积扇',
        inputs: [{ id: 'src', label: 'Height', type: 'Field2D' }, { id: 'seed', label: 'Seed', type: 'Seed' }],
        outputs: [{ id: 'out', label: 'Field', type: 'Field2D' }],
        params: [{ key: 'strength', label: '冲刷力', type: 'range', min: 0.2, max: 1.5, step: 0.1, default: 0.8 }],
        eval(ctx, p, inp) {
          const N = ctx.size;
          if (!inp.src) return { out: new Float32Array(N * N) };
          const h = new Float32Array(inp.src);
          let rng = (inp.seed ?? 777) >>> 0;
          const drops = Math.min(2400, N * 10);
          const str = Number(p.strength) * 0.04;
          for (let d = 0; d < drops; d++) {
            rng = splitMix32(rng);
            let x = rng % (N - 2) + 1;
            rng = splitMix32(rng);
            let y = rng % (N - 2) + 1;
            let sed = 0;
            for (let step = 0; step < 22; step++) {
              const i = y * N + x;
              let bestI = i, bestH = h[i];
              if (x > 0 && h[i - 1] < bestH) { bestH = h[i - 1]; bestI = i - 1; }
              if (x < N - 1 && h[i + 1] < bestH) { bestH = h[i + 1]; bestI = i + 1; }
              if (y > 0 && h[i - N] < bestH) { bestH = h[i - N]; bestI = i - N; }
              if (y < N - 1 && h[i + N] < bestH) { bestH = h[i + N]; bestI = i + N; }
              if (bestI === i) { h[i] = Math.min(1, h[i] + sed * 0.5); break; }
              const diff = h[i] - bestH;
              const erode = Math.min(diff * 0.5, str);
              h[i] = Math.max(0, h[i] - erode);
              sed += erode * 0.6;
              x = bestI % N;
              y = Math.floor(bestI / N);
            }
          }
          return { out: h };
        }
      },
      RiverCarver: {
        category: '地表生态',
        title: 'RiverCarver 河道下切',
        cost: 15,
        desc: 'V2 生态：沿高度梯度寻路下切连续河道并汇入海洋',
        inputs: [{ id: 'height', label: 'Height', type: 'Field2D' }, { id: 'moisture', label: 'Moisture', type: 'Field2D' }],
        outputs: [{ id: 'height', label: 'Height', type: 'Field2D' }, { id: 'river', label: 'RiverMask', type: 'Field2D' }],
        params: [
          { key: 'count', label: '河源数', type: 'range', min: 2, max: 12, step: 1, default: 6 },
          { key: 'sea', label: '汇入水位', type: 'range', min: 0.2, max: 0.5, step: 0.02, default: 0.34 }
        ],
        eval(ctx, p, inp) {
          const N = ctx.size;
          const h = inp.height ? new Float32Array(inp.height) : new Float32Array(N * N);
          const river = new Float32Array(N * N);
          if (!inp.height) return { height: h, river };
          const m = inp.moisture;
          const sources = Number(p.count), sea = Number(p.sea);
          let rng = 0x51a7e1;
          for (let s = 0; s < sources; s++) {
            let bestX = -1, bestY = -1, bestScore = -1;
            for (let k = 0; k < 24; k++) {
              rng = splitMix32(rng);
              const tx = (rng % (N - 4)) + 2;
              rng = splitMix32(rng);
              const ty = (rng % (N - 4)) + 2;
              const idx = ty * N + tx;
              const sc = h[idx] * (m ? m[idx] + 0.3 : 1);
              if (h[idx] > sea + 0.18 && sc > bestScore) { bestScore = sc; bestX = tx; bestY = ty; }
            }
            if (bestX < 0) continue;
            let cx = bestX, cy = bestY;
            for (let step = 0; step < N * 1.5; step++) {
              const ci = cy * N + cx;
              river[ci] = 1;
              h[ci] = Math.max(0, h[ci] - 0.05);
              if (h[ci] < sea) break;
              let nx = cx, ny = cy, minH = h[ci] + 0.01;
              for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
                const xx = cx + dx, yy = cy + dy;
                if (xx >= 0 && xx < N && yy >= 0 && yy < N) {
                  const ni = yy * N + xx;
                  if (river[ni] === 0 && h[ni] < minH) { minH = h[ni]; nx = xx; ny = yy; }
                }
              }
              if (nx === cx && ny === cy) break;
              cx = nx; cy = ny;
            }
          }
          return { height: h, river };
        }
      },
      PoissonScatter: {
        category: '地表生态',
        title: 'PoissonScatter 蓝噪撒点',
        cost: 8,
        desc: 'V2 生态：按群系遮罩均匀撒出树木、矿石与遗迹坐标',
        inputs: [{ id: 'biome', label: 'BiomeMap', type: 'BiomeMap' }, { id: 'seed', label: 'Seed', type: 'Seed' }],
        outputs: [{ id: 'scatter', label: 'Scatter', type: 'ScatterList' }],
        params: [{ key: 'spacing', label: '间距', type: 'range', min: 4, max: 14, step: 1, default: 7 }],
        eval(ctx, p, inp) {
          const N = ctx.size, bm = inp.biome;
          const pts = [];
          if (!bm) return { scatter: pts };
          const sp = Math.max(3, Math.round((Number(p.spacing) * N) / 128));
          const seed = (inp.seed ?? 888) ^ hash2D(0x61c88647, ctx.cx, ctx.cy);
          for (let gy = 0; gy < N; gy += sp) {
            for (let gx = 0; gx < N; gx += sp) {
              const jx = gx + (hash2D(seed, gx, gy) % sp);
              const jy = gy + (hash2D(seed + 19, gx, gy) % sp);
              if (jx >= N || jy >= N) continue;
              const bid = bm[jy * N + jx];
              if (bid === 4 || bid === 3) pts.push({ x: jx / N, y: jy / N, kind: 'tree' });
              else if (bid === 7) pts.push({ x: jx / N, y: jy / N, kind: 'rock' });
              else if (bid === 5 && (hash2D(seed + 3, gx, gy) & 7) === 0) pts.push({ x: jx / N, y: jy / N, kind: 'ruin' });
            }
          }
          return { scatter: pts };
        }
      },
      ResourceSimple: {
        category: '地表生态',
        title: 'ResourceSimple 简单资源',
        cost: 16,
        desc: 'V2 生态 (高算力)：同时生成木/矿/肉；允许海洋/湖泊参与刷出（仅限肉与矿，受水体影响出率 0.8×）',
        inputs: [
          { id: 'height', label: 'Height', type: 'Field2D' },
          { id: 'biome', label: 'BiomeMap', type: 'BiomeMap' },
          { id: 'seed', label: 'Seed', type: 'Seed' }
        ],
        outputs: [
          { id: 'resources', label: 'Resources', type: 'ScatterList' },
          { id: 'heat', label: 'Heat', type: 'Field2D' }
        ],
        params: [
          { key: 'resType', label: '资源模式', type: 'select', options: [['all','三类全生 (木/矿/肉)'],['wood','仅木材 (建材)'],['ore','仅矿物 (经济)'],['meat','仅肉类 (食物)']], default: 'all' },
          { key: 'pools', label: '总点位数', type: 'range', min: 3, max: 18, step: 1, default: 9 }
        ],
        eval(ctx, p, inp) {
          const N = ctx.size;
          const heat = new Float32Array(N * N);
          const list = [];
          const h = inp.height, bm = inp.biome;
          if (!h && !bm) return { resources: list, heat };

          let rng = (((inp.seed ?? 0x9e3779b9) ^ 0x4f1bbcdc) ^ hash2D(0x517cc1b7, ctx.cx, ctx.cy)) >>> 0;
          const targetCount = Number(p.pools);
          const mode = p.resType || 'all';
          const cycle = mode === 'all' ? ['wood', 'ore', 'meat'] : [mode];

          for (let tries = 0; tries < targetCount * 30 && list.length < targetCount; tries++) {
            const want = cycle[list.length % cycle.length];
            rng = splitMix32(rng);
            const px = (rng % (N - 6)) + 3;
            rng = splitMix32(rng);
            const py = (rng % (N - 6)) + 3;
            const i = py * N + px;
            const bid = bm ? bm[i] : (h[i] > 0.36 ? 3 : 0);

            const isWater = (bid <= 1);
            let ok = false;
            if (want === 'wood') ok = (bid === 3 || bid === 4 || bid === 6); // 仅陆地：草原/森林/沼泽（水体不刷木）
            else if (want === 'ore') ok = (bid === 3 || bid === 5 || bid === 7 || isWater); // 陆地矿脉 + 海洋/湖泊海底矿
            else if (want === 'meat') ok = (bid === 2 || bid === 3 || bid === 4 || isWater); // 陆地猎场 + 海洋/湖泊鱼群
            if (!ok) continue;

            // 受水体影响，海洋/湖泊出率为 0.8×
            if (isWater) {
              rng = splitMix32(rng);
              if ((rng % 100) >= 80) continue;
            }

            if (h && px > 0 && px < N - 1 && py > 0 && py < N - 1) {
              const slope = Math.abs(h[i + 1] - h[i - 1]) + Math.abs(h[i + N] - h[i - N]);
              if (slope > 0.18) continue;
            }

            const nx = px / (N - 1), ny = py / (N - 1);
            if (list.some(pt => Math.hypot(pt.x - nx, pt.y - ny) < 0.095)) continue;

            rng = splitMix32(rng);
            const reserve = 1500 + ((rng & 0xffff) % 8500); // 2-byte range 1500..9999
            const rad = want === 'ore' ? Math.max(2, Math.round(N / 42)) : Math.max(1, Math.round(N / 56));
            const kind = want === 'ore' ? 'ore_pool' : want;

            list.push({ x: nx, y: ny, kind, reserve, inWater: isWater, radius: rad / N });
            for (let dy = -rad; dy <= rad; dy++) {
              for (let dx = -rad; dx <= rad; dx++) {
                const xx = px + dx, yy = py + dy;
                if (xx >= 0 && xx < N && yy >= 0 && yy < N) {
                  const d = Math.hypot(dx, dy) / (rad + 0.5);
                  if (d <= 1) heat[yy * N + xx] = Math.max(heat[yy * N + xx], 1 - d * 0.7);
                }
              }
            }
          }
          return { resources: list, heat };
        }
      },
      ResourceFull: {
        category: '地表生态',
        title: 'ResourceFull 定制资源',
        cost: 5,
        desc: 'V2 生态 (低算力)：按基准场+Seed与区间划分木/矿/肉；海洋/湖泊仅刷肉与矿且出率 0.8×',
        inputs: [
          { id: 'base', label: 'BaseField*', type: 'Field2D' },
          { id: 'biome', label: 'BiomeMap', type: 'BiomeMap' },
          { id: 'mask', label: 'Mask', type: 'Field2D' },
          { id: 'seed', label: 'Seed*', type: 'Seed' }
        ],
        outputs: [
          { id: 'resources', label: 'Resources', type: 'ScatterList' },
          { id: 'heat', label: 'Heat', type: 'Field2D' }
        ],
        params: [
          { key: 'resType', label: '资源模式', type: 'select', options: [['all','三类全生 (木/矿/肉)'],['wood','仅木材 (建材)'],['ore','仅矿物 (经济)'],['meat','仅肉类 (食物)']], default: 'all' },
          { key: 'pools', label: '总点位数', type: 'range', min: 3, max: 18, step: 1, default: 9 },
          { key: 'minVal', label: '基准下限', type: 'range', min: 0, max: 0.85, step: 0.05, default: 0.35 },
          { key: 'maxVal', label: '基准上限', type: 'range', min: 0.15, max: 1.0, step: 0.05, default: 0.85 }
        ],
        eval(ctx, p, inp) {
          const N = ctx.size;
          const heat = new Float32Array(N * N);
          const list = [];
          const base = inp.base, bm = inp.biome, msk = inp.mask;
          if (!base || inp.seed === undefined) return { resources: list, heat };

          let rng = ((inp.seed ^ 0x7f4a7c15) ^ hash2D(0x9e3779b1, ctx.cx, ctx.cy)) >>> 0;
          const targetCount = Number(p.pools);
          const lo = Number(p.minVal), hi = Math.max(lo, Number(p.maxVal));
          const mode = p.resType || 'all';

          for (let tries = 0; tries < targetCount * 30 && list.length < targetCount; tries++) {
            rng = splitMix32(rng);
            const px = (rng % (N - 6)) + 3;
            rng = splitMix32(rng);
            const py = (rng % (N - 6)) + 3;
            const i = py * N + px;

            const bv = base[i];
            if (bv < lo || bv > hi) continue;
            if (msk && msk[i] < 0.4) continue;

            const nx = px / (N - 1), ny = py / (N - 1);
            if (list.some(pt => Math.hypot(pt.x - nx, pt.y - ny) < 0.095)) continue;

            const isWater = bm ? (bm[i] <= 1) : (bv < 0.34);
            // Partition BaseField range [lo, hi] into Meat (low) -> Wood (mid) -> Ore (high)
            const norm = (bv - lo) / Math.max(0.01, hi - lo);
            let want = mode;
            if (mode === 'all') {
              want = norm < 0.33 ? 'meat' : (norm < 0.67 ? 'wood' : 'ore');
            }
            // 水体只允许刷肉与矿，禁止刷木；且水体出率为 0.8×
            if (isWater) {
              if (want === 'wood') {
                if (mode !== 'all') continue;
                want = (norm < 0.5) ? 'meat' : 'ore';
              }
              rng = splitMix32(rng);
              if ((rng % 100) >= 80) continue;
            }

            rng = splitMix32(rng);
            const weight = msk ? msk[i] : norm;
            const raw16 = rng & 0xffff;
            const reserve = Math.min(9999, Math.round((raw16 % 7500) + weight * 2499));
            const rad = want === 'ore' ? Math.max(2, Math.round(N / 42)) : Math.max(1, Math.round(N / 56));
            const kind = want === 'ore' ? 'ore_pool' : want;

            list.push({ x: nx, y: ny, kind, reserve, inWater: isWater, radius: rad / N });
            for (let dy = -rad; dy <= rad; dy++) {
              for (let dx = -rad; dx <= rad; dx++) {
                const xx = px + dx, yy = py + dy;
                if (xx >= 0 && xx < N && yy >= 0 && yy < N) {
                  const d = Math.hypot(dx, dy) / (rad + 0.5);
                  if (d <= 1) heat[yy * N + xx] = Math.max(heat[yy * N + xx], 1 - d * 0.7);
                }
              }
            }
          }
          return { resources: list, heat };
        }
      },
      RoadNetwork: {
        category: '地表生态',
        title: 'RoadNetwork 道路网',
        cost: 14,
        desc: 'V2 生态：默认生成纯陆地道路；开启航道后可跨海寻路并绘制白色虚线航道',
        inputs: [
          { id: 'height', label: 'Height', type: 'Field2D' },
          { id: 'biome', label: 'BiomeMap', type: 'BiomeMap' },
          { id: 'scatter', label: 'Scatter', type: 'ScatterList' }
        ],
        outputs: [{ id: 'road', label: 'RoadMask', type: 'Field2D' }],
        params: [
          { key: 'routes', label: '路线数', type: 'range', min: 1, max: 5, step: 1, default: 3 },
          { key: 'slopeCost', label: '避坡度', type: 'range', min: 1, max: 10, step: 1, default: 5 },
          { key: 'seaRoute', label: '海上航道', type: 'checkbox', default: false }
        ],
        eval(ctx, p, inp) {
          const N = ctx.size;
          const road = new Float32Array(N * N);
          const h = inp.height, bm = inp.biome;
          if (!h) return { road };

          // Collect anchor points from ScatterList or deterministic land samples
          const anchors = [];
          if (inp.scatter && inp.scatter.length >= 2) {
            const ruins = inp.scatter.filter(pt => pt.kind === 'ruin');
            const pool = ruins.length >= 2 ? ruins : inp.scatter;
            const step = Math.max(1, Math.floor(pool.length / 6));
            for (let k = 0; k < pool.length && anchors.length < 6; k += step) {
              anchors.push({
                x: Math.max(1, Math.min(N - 2, Math.round(pool[k].x * (N - 1)))),
                y: Math.max(1, Math.min(N - 2, Math.round(pool[k].y * (N - 1))))
              });
            }
          }
          if (anchors.length < 2) {
            let rng = 0x20a401;
            for (let tries = 0; tries < 80 && anchors.length < 5; tries++) {
              rng = splitMix32(rng);
              const ax = (rng % (N - 4)) + 2;
              rng = splitMix32(rng);
              const ay = (rng % (N - 4)) + 2;
              const bid = bm ? bm[ay * N + ax] : (h[ay * N + ax] > 0.36 ? 3 : 0);
              if (bid >= 2 && bid <= 6) anchors.push({ x: ax, y: ay });
            }
          }
          if (anchors.length < 2) return { road };

          const sp = Number(p.slopeCost) * 18;
          const allowSea = !!p.seaRoute;
          const routeCount = Math.min(Number(p.routes), anchors.length - 1);

          // Fast greedy/A*-like priority search using flat arrays
          const dist = new Float32Array(N * N);
          const prev = new Int32Array(N * N);
          const heapIdx = new Int32Array(N * N);
          const heapCost = new Float32Array(N * N);

          for (let r = 0; r < routeCount; r++) {
            const sPt = anchors[r], tPt = anchors[(r + 1) % anchors.length];
            const sIdx = sPt.y * N + sPt.x, tIdx = tPt.y * N + tPt.x;
            dist.fill(1e9);
            prev.fill(-1);
            dist[sIdx] = 0;
            let hSize = 0;
            const push = (idx, c) => {
              let i = hSize++;
              heapIdx[i] = idx; heapCost[i] = c;
              while (i > 0) {
                const par = (i - 1) >> 1;
                if (heapCost[par] <= heapCost[i]) break;
                const ti = heapIdx[par], tc = heapCost[par];
                heapIdx[par] = heapIdx[i]; heapCost[par] = heapCost[i];
                heapIdx[i] = ti; heapCost[i] = tc;
                i = par;
              }
            };
            const pop = () => {
              const top = heapIdx[0];
              hSize--;
              if (hSize > 0) {
                heapIdx[0] = heapIdx[hSize]; heapCost[0] = heapCost[hSize];
                let i = 0;
                while (true) {
                  let sm = i, l = i * 2 + 1, ri = i * 2 + 2;
                  if (l < hSize && heapCost[l] < heapCost[sm]) sm = l;
                  if (ri < hSize && heapCost[ri] < heapCost[sm]) sm = ri;
                  if (sm === i) break;
                  const ti = heapIdx[i], tc = heapCost[i];
                  heapIdx[i] = heapIdx[sm]; heapCost[i] = heapCost[sm];
                  heapIdx[sm] = ti; heapCost[sm] = tc;
                  i = sm;
                }
              }
              return top;
            };

            push(sIdx, 0);
            let steps = 0;
            const maxSteps = N * N;
            while (hSize > 0 && steps++ < maxSteps) {
              const u = pop();
              if (u === tIdx) break;
              const ux = u % N, uy = (u / N) | 0;
              for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
                const vx = ux + dx, vy = uy + dy;
                if (vx < 0 || vx >= N || vy < 0 || vy >= N) continue;
                const v = vy * N + vx;
                const isWater = bm ? bm[v] <= 1 : h[v] < 0.34;
                const waterCost = allowSea ? 1.2 : 1e5;
                const stepCost = road[v] > 0.5 ? 0.35 : (isWater ? waterCost : (1 + Math.abs(h[v] - h[u]) * sp));
                const nd = dist[u] + stepCost;
                if (nd < dist[v]) {
                  dist[v] = nd;
                  prev[v] = u;
                  const heur = Math.abs(vx - tPt.x) + Math.abs(vy - tPt.y);
                  push(v, nd + heur * 0.9);
                }
              }
            }

            if (!allowSea && dist[tIdx] >= 1e5) continue;
            let cur = tIdx;
            let guard = N * 4;
            while (cur !== -1 && guard-- > 0) {
              const isW = bm ? bm[cur] <= 1 : h[cur] < 0.34;
              if (allowSea || !isW) road[cur] = 1;
              if (cur === sIdx) break;
              cur = prev[cur];
            }
          }
          return { road };
        }
      },
      RoomGraphGen: {
        category: '横版动作',
        title: 'RoomGraphGen 房间拓扑',
        cost: 0,
        desc: 'P3 横版：生成起点/战斗/宝箱/Boss房宏观有向图与回环',
        inputs: [{ id: 'seed', label: 'Seed', type: 'Seed' }],
        outputs: [{ id: 'graph', label: 'RoomGraph', type: 'RoomGraph' }],
        params: [
          { key: 'rooms', label: '房间数', type: 'range', min: 5, max: 12, step: 1, default: 8 },
          { key: 'loopRate', label: '回环率', type: 'range', min: 0, max: 0.6, step: 0.1, default: 0.3 }
        ],
        eval(ctx, p, inp) {
          let rng = (inp.seed ?? 0x51de2026) >>> 0;
          const target = Number(p.rooms);
          const gw = 5, gh = 4;
          const rooms = [{ id: 0, gx: 0, gy: 1, kind: 'spawn', depth: 0 }];
          const occ = new Map([['0,1', 0]]);
          const edges = [];

          for (let step = 0; step < target * 8 && rooms.length < target; step++) {
            rng = splitMix32(rng);
            const parent = rooms[rng % rooms.length];
            const dirs = [[1,0],[0,1],[0,-1],[-1,0]];
            rng = splitMix32(rng);
            const [dx, dy] = dirs[rng % 4];
            const nx = parent.gx + dx, ny = parent.gy + dy;
            if (nx < 0 || nx >= gw || ny < 0 || ny >= gh) continue;
            const key = `${nx},${ny}`;
            if (!occ.has(key)) {
              const id = rooms.length;
              rooms.push({ id, gx: nx, gy: ny, kind: 'combat', depth: parent.depth + 1 });
              occ.set(key, id);
              edges.push([parent.id, id, null]);
            }
          }
          // Add Metroidvania loops
          for (let i = 0; i < rooms.length; i++) {
            for (const [dx, dy] of [[1,0],[0,1]]) {
              const nid = occ.get(`${rooms[i].gx + dx},${rooms[i].gy + dy}`);
              if (nid !== undefined && !edges.some(e => (e[0]===i && e[1]===nid) || (e[0]===nid && e[1]===i))) {
                rng = splitMix32(rng);
                if ((rng % 100) < Number(p.loopRate) * 100) edges.push([i, nid, null]);
              }
            }
          }
          // Assign Boss (deepest room) and Treasure
          let bossIdx = 0;
          rooms.forEach((r, idx) => { if (r.depth > rooms[bossIdx].depth) bossIdx = idx; });
          if (bossIdx > 0) rooms[bossIdx].kind = 'boss';
          for (let i = 1; i < rooms.length; i++) {
            if (i !== bossIdx && (i % 3 === 0)) rooms[i].kind = 'treasure';
          }
          return { graph: { gw, gh, rooms, edges } };
        }
      },
      KeyLockGate: {
        category: '横版动作',
        title: 'KeyLockGate 能力锁门',
        cost: 0,
        desc: 'P3 横版：在 Boss 房前插入钥匙/能力锁，并确保钥匙必在门前可达区',
        inputs: [{ id: 'graph', label: 'RoomGraph', type: 'RoomGraph' }, { id: 'seed', label: 'Seed', type: 'Seed' }],
        outputs: [{ id: 'graph', label: 'RoomGraph', type: 'RoomGraph' }],
        params: [{ key: 'gateType', label: '锁类型', type: 'select', options: [['key_red','红钥匙门'],['double_jump','二段跳门']], default: 'key_red' }],
        eval(ctx, p, inp) {
          if (!inp.graph) return { graph: null };
          const g = {
            gw: inp.graph.gw,
            gh: inp.graph.gh,
            rooms: inp.graph.rooms.map(r => ({ ...r })),
            edges: inp.graph.edges.map(e => [...e]),
            gateType: p.gateType || 'key_red',
            keyRoomId: null,
            lockedRoomId: null
          };
          const boss = g.rooms.find(r => r.kind === 'boss') || g.rooms[g.rooms.length - 1];
          const candidates = g.rooms.filter(r => r.id !== 0 && r.id !== boss.id);
          if (candidates.length > 0 && boss) {
            let rng = (inp.seed ?? 77) >>> 0;
            rng = splitMix32(rng);
            const keyRoom = candidates[rng % candidates.length];
            keyRoom.hasKey = true;
            g.keyRoomId = keyRoom.id;
            g.lockedRoomId = boss.id;
            g.edges.forEach(e => {
              if (e[0] === boss.id || e[1] === boss.id) e[2] = g.gateType;
            });
          }
          return { graph: g };
        }
      },
      RoomStitcher: {
        category: '横版动作',
        title: 'RoomStitcher 房间栅格化',
        cost: 0,
        desc: 'P3 横版：展开宏观拓扑为砖块/单向跳台/梯子/尖刺，可接入噪点修饰洞壁',
        inputs: [
          { id: 'graph', label: 'RoomGraph*', type: 'RoomGraph' },
          { id: 'caveNoise', label: 'CaveNoise', type: 'Field2D' },
          { id: 'seed', label: 'Seed', type: 'Seed' }
        ],
        outputs: [{ id: 'grid', label: 'TileGrid', type: 'TileGrid' }],
        params: [
          { key: 'hazards', label: '陷阱密度', type: 'range', min: 0, max: 0.25, step: 0.05, default: 0.1 }
        ],
        eval(ctx, p, inp) {
          const g = inp.graph;
          if (!g) return { grid: null };
          const rw = 16, rh = 12;
          const W = g.gw * rw, H = g.gh * rh;
          const tiles = new Uint8Array(W * H);
          tiles.fill(1); // solid stone

          let rng = (inp.seed ?? 1024) >>> 0;
          const roomMap = new Map(g.rooms.map(r => [r.id, r]));

          // Carve rooms & platforms
          for (const r of g.rooms) {
            const ox = r.gx * rw, oy = r.gy * rh;
            for (let y = 1; y < rh - 1; y++) {
              for (let x = 1; x < rw - 1; x++) {
                tiles[(oy + y) * W + (ox + x)] = 0; // air
              }
            }
            // Optional cave noise roughening on outer ceiling/corners
            if (inp.caveNoise) {
              const fn = Math.round(Math.sqrt(inp.caveNoise.length));
              for (let x = 2; x < rw - 2; x++) {
                const nx = Math.min(fn - 1, Math.round(((ox + x) / W) * (fn - 1)));
                const ny = Math.min(fn - 1, Math.round(((oy + 1) / H) * (fn - 1)));
                if (inp.caveNoise[ny * fn + nx] > 0.68) tiles[(oy + 1) * W + (ox + x)] = 1;
              }
            }
            // Add climbable one-way platforms (height step 3-4 tiles for jumpability)
            for (let py = 4; py <= rh - 4; py += 3) {
              const segStart = (py % 2 === 0) ? 2 : 5;
              const segEnd = Math.min(rw - 2, segStart + 7);
              for (let x = segStart; x < segEnd; x++) tiles[(oy + py) * W + (ox + x)] = 2;
            }
            // Add spikes on combat rooms
            if (r.kind === 'combat' && Number(p.hazards) > 0) {
              for (let x = 4; x < rw - 4; x += 4) {
                rng = splitMix32(rng);
                if ((rng % 100) < Number(p.hazards) * 200) tiles[(oy + rh - 2) * W + (ox + x)] = 4;
              }
            }
          }

          // Carve passages between connected rooms
          for (const [aid, bid, gate] of g.edges) {
            const a = roomMap.get(aid), b = roomMap.get(bid);
            if (!a || !b) continue;
            const ax = a.gx * rw + (rw >> 1), ay = a.gy * rh + (rh - 3);
            const bx = b.gx * rw + (rw >> 1), by = b.gy * rh + (rh - 3);
            if (a.gy === b.gy) {
              const minX = Math.min(ax, bx), maxX = Math.max(ax, bx);
              const cy = a.gy * rh + (rh - 2);
              for (let x = minX; x <= maxX; x++) {
                tiles[(cy - 2) * W + x] = 0;
                tiles[(cy - 1) * W + x] = 0;
                tiles[cy * W + x] = 0;
                if (gate && x === ((minX + maxX) >> 1)) {
                  tiles[(cy - 2) * W + x] = 5;
                  tiles[(cy - 1) * W + x] = 5;
                  tiles[cy * W + x] = 5;
                }
              }
            } else {
              const minY = Math.min(a.gy * rh + 2, b.gy * rh + 2);
              const maxY = Math.max(a.gy * rh + rh - 2, b.gy * rh + rh - 2);
              const lx = a.gx * rw + (rw >> 1);
              for (let y = minY; y <= maxY; y++) {
                tiles[y * W + lx] = 3; // ladder shaft
                tiles[y * W + (lx + 1)] = 0;
              }
              if (gate) {
                const midY = (minY + maxY) >> 1;
                tiles[midY * W + lx] = 5;
                tiles[midY * W + (lx + 1)] = 5;
              }
            }
          }

          const spawnR = roomMap.get(0);
          const bossR = g.rooms.find(r => r.kind === 'boss') || g.rooms[g.rooms.length - 1];
          const keyR = g.keyRoomId !== null ? roomMap.get(g.keyRoomId) : null;

          const spawn = { x: spawnR.gx * rw + 3, y: spawnR.gy * rh + rh - 2 };
          const boss = { x: bossR.gx * rw + (rw >> 1), y: bossR.gy * rh + rh - 2 };
          const keyPos = keyR ? { x: keyR.gx * rw + (rw >> 1), y: keyR.gy * rh + rh - 2 } : null;
          if (keyPos) tiles[keyPos.y * W + keyPos.x] = 6;
          // Ensure spawn & boss tiles are clear air
          tiles[spawn.y * W + spawn.x] = 0;
          tiles[boss.y * W + boss.x] = 0;

          return { grid: { w: W, h: H, tiles, spawn, boss, keyPos, graph: g } };
        }
      },
      SideOutput: {
        category: '输出',
        title: 'SideOutput 横版输出',
        cost: 0,
        desc: 'P3 横版：输出可玩砖块关卡并触发 JumpCheck 可达性质检',
        inputs: [{ id: 'grid', label: 'TileGrid', type: 'TileGrid' }],
        outputs: [],
        params: [],
        eval(ctx, p, inp) {
          return { sideGrid: inp.grid };
        }
      },
      Simplex3D: {
        category: '真3D体素',
        title: 'Simplex3D 三维噪点',
        cost: 0,
        desc: 'P4 3D体素：生成三维洞穴与悬空岩体密度场 (24³)',
        inputs: [{ id: 'seed', label: 'Seed', type: 'Seed' }, { id: 'freqMod', label: 'Freq', type: 'Scalar' }],
        outputs: [{ id: 'out', label: 'Field3D', type: 'Field3D' }],
        params: [{ key: 'scale', label: '频率', type: 'range', min: 1.5, max: 6, step: 0.5, default: 3.0 }],
        eval(ctx, p, inp) {
          const N = 24;
          const data = new Float32Array(N * N * N);
          const seed = (inp.seed ?? 3030) >>> 0;
          const sc = Number(p.scale) * (0.75 + (inp.freqMod ?? 0.5) * 0.5);
          for (let z = 0; z < N; z++) {
            for (let y = 0; y < N; y++) {
              for (let x = 0; x < N; x++) {
                const u = x / N, v = y / N, w = z / N;
                const n1 = valueNoise3D(seed, u * sc, v * sc, w * sc);
                const n2 = valueNoise3D(seed + 131, u * sc * 2, v * sc * 2, w * sc * 2);
                data[(z * N + y) * N + x] = n1 * 0.7 + n2 * 0.3;
              }
            }
          }
          return { out: { w: N, h: N, d: N, data } };
        }
      },
      YGradient: {
        category: '真3D体素',
        title: 'YGradient 垂直梯度',
        cost: 0,
        desc: 'P4 3D体素：控制地下实心与高空空气或浮空岛密度梯度',
        inputs: [],
        outputs: [{ id: 'out', label: 'Field3D', type: 'Field3D' }],
        params: [{ key: 'mode', label: '结构', type: 'select', options: [['cave','地下洞穴(下实上空)'],['float','浮空岛屿']], default: 'cave' }],
        eval(ctx, p) {
          const N = 24;
          const data = new Float32Array(N * N * N);
          for (let z = 0; z < N; z++) {
            for (let y = 0; y < N; y++) {
              const yn = y / (N - 1);
              for (let x = 0; x < N; x++) {
                let val = 0;
                if (p.mode === 'cave') {
                  val = 1 - yn * 0.85;
                } else {
                  const dx = (x / (N - 1)) * 2 - 1, dy = yn * 2 - 1, dz = (z / (N - 1)) * 2 - 1;
                  val = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy * 1.6 + dz * dz));
                }
                data[(z * N + y) * N + x] = val;
              }
            }
          }
          return { out: { w: N, h: N, d: N, data } };
        }
      },
      WormTunnel: {
        category: '真3D体素',
        title: 'WormTunnel 虫洞挖掘',
        cost: 0,
        desc: 'P4 3D体素：用确定性 3D 虫洞在岩体中凿出贯通弯曲隧道',
        inputs: [{ id: 'src', label: 'Field3D', type: 'Field3D' }, { id: 'seed', label: 'Seed', type: 'Seed' }],
        outputs: [{ id: 'out', label: 'Field3D', type: 'Field3D' }],
        params: [{ key: 'worms', label: '隧道数', type: 'range', min: 1, max: 4, step: 1, default: 2 }],
        eval(ctx, p, inp) {
          const N = 24;
          const data = inp.src ? new Float32Array(inp.src.data) : new Float32Array(N * N * N).fill(0.8);
          let rng = (inp.seed ?? 9999) >>> 0;
          const worms = Number(p.worms);
          for (let w = 0; w < worms; w++) {
            rng = splitMix32(rng);
            let wx = 3 + (rng % (N - 6));
            let wy = 4 + ((rng >>> 8) % (N - 8));
            let wz = 3 + ((rng >>> 16) % (N - 6));
            let vx = ((w % 2 === 0) ? 1 : -1) * 0.7, vy = 0.15, vz = 0.4;
            for (let step = 0; step < 36; step++) {
              rng = splitMix32(rng);
              vx = Math.max(-1, Math.min(1, vx + (((rng & 255) / 255) - 0.5) * 0.7));
              vy = Math.max(-0.6, Math.min(0.6, vy + ((((rng >>> 8) & 255) / 255) - 0.5) * 0.5));
              vz = Math.max(-1, Math.min(1, vz + ((((rng >>> 16) & 255) / 255) - 0.5) * 0.7));
              wx = Math.max(2, Math.min(N - 3, wx + vx));
              wy = Math.max(2, Math.min(N - 3, wy + vy));
              wz = Math.max(2, Math.min(N - 3, wz + vz));
              const cx = Math.round(wx), cy = Math.round(wy), cz = Math.round(wz);
              for (let dz = -2; dz <= 2; dz++) {
                for (let dy = -2; dy <= 2; dy++) {
                  for (let dx = -2; dx <= 2; dx++) {
                    if (dx * dx + dy * dy + dz * dz <= 4) {
                      const xx = cx + dx, yy = cy + dy, zz = cz + dz;
                      if (xx >= 1 && xx < N - 1 && yy >= 1 && yy < N - 1 && zz >= 1 && zz < N - 1) {
                        data[(zz * N + yy) * N + xx] = 0.05; // carve air
                      }
                    }
                  }
                }
              }
            }
          }
          return { out: { w: N, h: N, d: N, data } };
        }
      },
      Math3D: {
        category: '真3D体素',
        title: 'Math3D 三维混合',
        cost: 0,
        desc: 'P4 3D体素：将两路 3D 密度场相加、相乘或削减',
        inputs: [{ id: 'a', label: 'A', type: 'Field3D' }, { id: 'b', label: 'B', type: 'Field3D' }],
        outputs: [{ id: 'out', label: 'Field3D', type: 'Field3D' }],
        params: [{ key: 'op', label: '运算', type: 'select', options: [['mul','A × B'],['add','(A+B)/2']], default: 'mul' }],
        eval(ctx, p, inp) {
          const N = 24;
          const data = new Float32Array(N * N * N);
          const a = inp.a?.data, b = inp.b?.data;
          if (!a && !b) return { out: { w: N, h: N, d: N, data } };
          if (!a) { data.set(b); return { out: { w: N, h: N, d: N, data } }; }
          if (!b) { data.set(a); return { out: { w: N, h: N, d: N, data } }; }
          for (let i = 0; i < data.length; i++) {
            data[i] = p.op === 'mul' ? a[i] * b[i] : (a[i] + b[i]) * 0.5;
          }
          return { out: { w: N, h: N, d: N, data } };
        }
      },
      VoxelOutput: {
        category: '输出',
        title: 'VoxelOutput 体素输出',
        cost: 0,
        desc: 'P4 3D体素：按密度阈值生成 3D 体素洞穴并触发 Nav3DCheck 质检',
        inputs: [{ id: 'field', label: 'Field3D', type: 'Field3D' }],
        outputs: [],
        params: [{ key: 'iso', label: '实心阈值', type: 'range', min: 0.15, max: 0.65, step: 0.05, default: 0.35 }],
        eval(ctx, p, inp) {
          return { voxelField: inp.field, iso: Number(p.iso) };
        }
      },
      WorldOutput: {
        category: '输出',
        title: 'WorldOutput 世界输出',
        cost: 0,
        desc: '汇流高度、群系、河道、道路与撒点，驱动 2D 俯视渲染',
        inputs: [
          { id: 'height', label: 'Height', type: 'Field2D' },
          { id: 'biome', label: 'BiomeMap', type: 'BiomeMap' },
          { id: 'moisture', label: 'Moisture', type: 'Field2D' },
          { id: 'temp', label: 'Temp', type: 'Field2D' },
          { id: 'river', label: 'RiverMask', type: 'Field2D' },
          { id: 'road', label: 'RoadMask', type: 'Field2D' },
          { id: 'scatter', label: 'Scatter', type: 'ScatterList' }
        ],
        outputs: [],
        params: [],
        eval(ctx, p, inp) {
          if (!ctx.pad) {
            return {
              height: inp.height,
              biome: inp.biome,
              moisture: inp.moisture,
              temp: inp.temp,
              river: inp.river,
              road: inp.road,
              scatter: inp.scatter
            };
          }
          const B = ctx.baseSize, E = ctx.size, P = ctx.pad;
          const cropF = (arr) => {
            if (!arr) return undefined;
            const out = new Float32Array(B * B);
            for (let y = 0; y < B; y++) {
              const rowOff = (y + P) * E + P;
              out.set(arr.subarray(rowOff, rowOff + B), y * B);
            }
            return out;
          };
          const cropB = (arr) => {
            if (!arr) return undefined;
            const out = new Uint8Array(B * B);
            for (let y = 0; y < B; y++) {
              const rowOff = (y + P) * E + P;
              out.set(arr.subarray(rowOff, rowOff + B), y * B);
            }
            return out;
          };
          let scat = inp.scatter;
          if (scat && scat.length) {
            scat = scat.map(pt => ({
              ...pt,
              x: (pt.x * (E - 1) - P) / Math.max(1, B - 1),
              y: (pt.y * (E - 1) - P) / Math.max(1, B - 1)
            })).filter(pt => pt.x >= 0 && pt.x <= 1 && pt.y >= 0 && pt.y <= 1);
          }
          return {
            height: cropF(inp.height),
            biome: cropB(inp.biome),
            moisture: cropF(inp.moisture),
            temp: cropF(inp.temp),
            river: cropF(inp.river),
            road: cropF(inp.road),
            scatter: scat
          };
        }
      }
    };

    const encoder = new TextEncoder();
    for (const key of Object.keys(OP_DEFS)) {
      OP_DEFS[key].codeBytes = encoder.encode(OP_DEFS[key].eval.toString()).length;
    }

    // =========================================================================
    // 3. STATE, PRESETS & GUIDED TUTORIAL STEPS
    // =========================================================================
    const FREE_BUDGET = 100;
    const LEVELS = [
      {
        id: 1,
        name: '第1关：海岛初成',
        budget: 15,
        targetScore: 55,
        maxBadRate: 0.35,
        maxBytes: 10000,
        goal: '在 15 算力内用噪点与坡度捏出海岛（均分 ≥ 55）',
        tip: '把「Gradient 岛屿坡度」连到「MathOp (A×B)」的 B 口，就能把铺满屏幕的噪点收拢成四周环海的稳定海岛。',
        unlockedOps: ['HexSlice', 'SimplexFBM', 'Gradient', 'MathOp', 'BiomeMapper', 'WorldOutput'],
        starter: {
          nodes: [
            { id: 1, type: 'HexSlice', x: 40, y: 60, params: { start: 0, len: 2 } },
            { id: 2, type: 'SimplexFBM', x: 260, y: 50, params: { scale: 4, octaves: 4 } },
            { id: 3, type: 'Gradient', x: 260, y: 250, params: { shape: 'island', falloff: 1.2 } },
            { id: 4, type: 'MathOp', x: 500, y: 130, params: { op: 'mul' } },
            { id: 5, type: 'BiomeMapper', x: 720, y: 130, params: { seaLevel: 0.3 } },
            { id: 6, type: 'WorldOutput', x: 940, y: 130, params: {} }
          ],
          wires: [
            { fromNode: 1, fromPort: 'seed', toNode: 2, toPort: 'seed' },
            { fromNode: 2, fromPort: 'out', toNode: 4, toPort: 'a' },
            { fromNode: 4, fromPort: 'out', toNode: 5, toPort: 'height' },
            { fromNode: 4, fromPort: 'out', toNode: 6, toPort: 'height' },
            { fromNode: 5, fromPort: 'biome', toNode: 6, toPort: 'biome' }
          ]
        }
      },
      {
        id: 2,
        name: '第2关：坐标与自然海岸',
        budget: 28,
        targetScore: 65,
        maxBadRate: 0.20,
        maxBytes: 10000,
        requiredAnyOf: ['DomainWarp', 'ClampRemap'],
        goal: '解锁 CoordGrid/TrigWave/DomainWarp/ClampRemap（均分 ≥ 65）',
        tip: '纯圆形 Gradient 会被防刷分机制扣分！添加「DomainWarp 域扭曲」，把 Gradient 接进 Source、SimplexFBM 接进 Warp，再用 CoordGrid 或 TrigWave 调节气候即可高分过关。',
        unlockedOps: ['HexSlice', 'CoordGrid', 'SimplexFBM', 'TrigWave', 'Gradient', 'MathOp', 'DomainWarp', 'ClampRemap', 'BiomeMapper', 'WorldOutput'],
        starter: {
          nodes: [
            { id: 1, type: 'HexSlice', x: 40, y: 50, params: { start: 0, len: 2 } },
            { id: 2, type: 'SimplexFBM', x: 260, y: 40, params: { scale: 3.5, octaves: 4 } },
            { id: 3, type: 'Gradient', x: 260, y: 240, params: { shape: 'island', falloff: 1.3 } },
            { id: 4, type: 'BiomeMapper', x: 740, y: 140, params: { seaLevel: 0.34 } },
            { id: 5, type: 'WorldOutput', x: 960, y: 140, params: {} }
          ],
          wires: [
            { fromNode: 1, fromPort: 'seed', toNode: 2, toPort: 'seed' },
            { fromNode: 3, fromPort: 'out', toNode: 4, toPort: 'height' },
            { fromNode: 3, fromPort: 'out', toNode: 5, toPort: 'height' },
            { fromNode: 4, fromPort: 'biome', toNode: 5, toPort: 'biome' }
          ]
        }
      },
      {
        id: 3,
        name: '第3关：遮罩与台地塑形',
        budget: 34,
        targetScore: 68,
        maxBadRate: 0.18,
        maxBytes: 10000,
        requiredAnyOf: ['MaskBlend', 'Terrace', 'Voronoi'],
        goal: '解锁 Voronoi / Terrace / MaskBlend 打造多层次地貌（均分 ≥ 68）',
        tip: '试着用「Voronoi」做板块骨架，经「Terrace」切成台地后，再用「MaskBlend」按坡度或噪点遮罩混合，只让高海拔区保留尖锐山峰。',
        unlockedOps: ['HexSlice', 'CoordGrid', 'SimplexFBM', 'TrigWave', 'Gradient', 'MathOp', 'DomainWarp', 'ClampRemap', 'Voronoi', 'Terrace', 'MaskBlend', 'BiomeMapper', 'WorldOutput']
      },
      {
        id: 4,
        name: '第4关：种子炼金术',
        budget: 45,
        targetScore: 70,
        maxBadRate: 0.15,
        maxBytes: 10000,
        requiredAnyOf: ['SeedMix', 'SeedCombine', 'SeedFork', 'SeedToScalar'],
        goal: '解锁全部 SeedOps（SeedMix/Combine/Fork/ToScalar）（均分 ≥ 70）',
        tip: '当原始切片不够用或 100 颗种子里废图太多时，用「SeedMix / SeedCombine / SeedFork」派生高熵独立种子，并用「SeedToScalar」精准调制海平面或频率。',
        unlockedOps: ['HexSlice', 'CoordGrid', 'SimplexFBM', 'TrigWave', 'Gradient', 'MathOp', 'DomainWarp', 'ClampRemap', 'Voronoi', 'Terrace', 'MaskBlend', 'SeedMix', 'SeedCombine', 'SeedFork', 'SeedToScalar', 'BiomeMapper', 'WorldOutput']
      },
      {
        id: 5,
        name: '第5关：山脊与曲线重塑',
        budget: 55,
        targetScore: 73,
        maxBadRate: 0.12,
        maxBytes: 10000,
        requiredAnyOf: ['RidgedNoise', 'SplineCurve', 'SmoothBlur', 'SlopeMask'],
        goal: '解锁 RidgedNoise / SplineCurve / SmoothBlur / SlopeMask（均分 ≥ 73）',
        tip: '「RidgedNoise」配合「SplineCurve」能拉出陡峭大陆架与雄伟山脊；若噪点太碎，串联「SmoothBlur」平滑并用「SlopeMask」提取坡度遮罩。',
        unlockedOps: ['HexSlice', 'CoordGrid', 'SimplexFBM', 'TrigWave', 'Gradient', 'MathOp', 'DomainWarp', 'ClampRemap', 'Voronoi', 'Terrace', 'MaskBlend', 'SeedMix', 'SeedCombine', 'SeedFork', 'SeedToScalar', 'RidgedNoise', 'SplineCurve', 'SmoothBlur', 'SlopeMask', 'BiomeMapper', 'WorldOutput']
      },
      {
        id: 6,
        name: '第6关：物理侵蚀地貌',
        budget: 75,
        targetScore: 76,
        maxBadRate: 0.12,
        maxBytes: 10000,
        requiredAnyOf: ['ThermalErosion', 'HydraulicErosion'],
        goal: '解锁 ThermalErosion 与 HydraulicErosion（均分 ≥ 76）',
        tip: '物理侵蚀算力昂贵但效果拔群：先用「ThermalErosion」滑出山脚碎石坡，再接「HydraulicErosion」冲刷真实河谷（记得连入独立 Seed）。',
        unlockedOps: ['HexSlice', 'CoordGrid', 'SimplexFBM', 'TrigWave', 'Gradient', 'MathOp', 'DomainWarp', 'ClampRemap', 'Voronoi', 'Terrace', 'MaskBlend', 'SeedMix', 'SeedCombine', 'SeedFork', 'SeedToScalar', 'RidgedNoise', 'SplineCurve', 'SmoothBlur', 'SlopeMask', 'ThermalErosion', 'HydraulicErosion', 'BiomeMapper', 'WorldOutput']
      },
      {
        id: 7,
        name: '第7关：水系与跨海航道',
        budget: 85,
        targetScore: 78,
        maxBadRate: 0.10,
        maxBytes: 10000,
        requiredAnyOf: ['RiverCarver', 'RoadNetwork'],
        goal: '解锁 RiverCarver 河道与 RoadNetwork 道路/海上航道（均分 ≥ 78）',
        tip: '用「RiverCarver」把雨水引向海洋，再接「RoadNetwork」连接聚落；勾选「海上航道」开关即可跨越海面绘出白色虚线航道！',
        unlockedOps: ['HexSlice', 'CoordGrid', 'SimplexFBM', 'TrigWave', 'Gradient', 'MathOp', 'DomainWarp', 'ClampRemap', 'Voronoi', 'Terrace', 'MaskBlend', 'SeedMix', 'SeedCombine', 'SeedFork', 'SeedToScalar', 'RidgedNoise', 'SplineCurve', 'SmoothBlur', 'SlopeMask', 'ThermalErosion', 'HydraulicErosion', 'RiverCarver', 'RoadNetwork', 'BiomeMapper', 'WorldOutput']
      },
      {
        id: 8,
        name: '第8关：全生态与资源博弈',
        budget: 95,
        targetScore: 82,
        maxBadRate: 0.10,
        maxBytes: 8192,
        requiredAnyOf: ['PoissonScatter', 'ResourceSimple', 'ResourceFull'],
        goal: '全 28 算子解锁！用蓝噪撒点与木/矿/肉资源池构建完整世界（均分 ≥ 82，体积 ≤ 8KB）',
        tip: '新手可用 16 算力的「ResourceSimple」自动出木/矿/肉（海洋/湖泊仅刷肉与矿且出率 0.8×）；想冲极限高分请改用 5 算力的「ResourceFull」自己连 BaseField* 与 Mask 约束！',
        unlockedOps: Object.keys(OP_DEFS)
      }
    ];

    function isDevPipeline() {
      return state.pipeline !== 'p1_2d';
    }

    function getCurrentBudget() {
      if (isDevPipeline()) return Infinity;
      if (state.mode === 'level') return LEVELS[state.currentLevelIndex]?.budget || 15;
      return FREE_BUDGET;
    }

    function isOpUnlocked(opKey) {
      if (isDevPipeline() || state.mode === 'free') return true;
      const lvl = LEVELS[state.currentLevelIndex];
      return lvl ? lvl.unlockedOps.includes(opKey) : true;
    }
    let state = {
      seedInputStr: '今天也要摸鱼🐟',
      hexSeed: '',
      resolution: 128,
      viewMode: 'biome_hillshade',
      nodes: [],
      wires: [],
      nextNodeId: 1,
      selectedNodeId: null,
      pendingPort: null,
      panX: 0,
      panY: 0,
      zoom: 1,
      guideOpen: false,
      guideStep: 0,
      lastResult: null,
      activeMobileTab: 'graph',
      mode: 'free',
      currentLevelIndex: 0,
      maxUnlockedLevel: 0,
      mapZoom: 1,
      mapPanX: 0,
      mapPanY: 0,
      freeScope: 'single',
      chunkX: 0,
      chunkY: 0,
      bestSingleScore: null,
      bestInfiniteScore: null,
      pipeline: 'p1_2d'
    };

    const GUIDE_STEPS = [
      {
        title: 'STEP 1/4 · 认识十六进制子种子',
        desc: '顶部左侧可以输入任意字符（中文、Emoji、颜文字都行），系统会实时把它哈希成右侧的 64 位十六进制种子，再切分给下游节点。'
      },
      {
        title: 'STEP 2/4 · 补齐连线，捏出完整世界',
        desc: '当前处于练习模式：点一下【Gradient 岛屿坡度】右侧绿色端口，再点【MathOp】左侧 B 端口，即可把噪点收拢成一座海岛！'
      },
      {
        title: 'STEP 3/4 · 理解算力与 SeedOps 代价',
        desc: '打开算子库添加【SeedMix】或【DomainWarp】，顶部算力条和「体积 (KB)」会实时更新——同类算子复用时，代码体积只计一次！'
      },
      {
        title: 'STEP 4/4 · 切换视图与触控像素探针',
        desc: '在 2D 视口切换「等高线模式」或「纯高度灰度图」，单指在地图上滑动即可用像素探针查看坐标海拔与群系。'
      }
    ];

    function loadPreset(name) {
      state.pendingPort = null;
      state.selectedNodeId = null;
      if (name === 'archipelago') {
        state.nodes = [
          { id: 1, type: 'HexSlice', x: 30, y: 30, params: { start: 0, len: 2 } },
          { id: 2, type: 'HexSlice', x: 30, y: 220, params: { start: 4, len: 2 } },
          { id: 3, type: 'HexSlice', x: 30, y: 410, params: { start: 8, len: 2 } },
          { id: 4, type: 'SimplexFBM', x: 260, y: 25, params: { scale: 4.5, octaves: 4 } },
          { id: 5, type: 'Gradient', x: 260, y: 220, params: { shape: 'island', falloff: 1.3 } },
          { id: 6, type: 'SimplexFBM', x: 260, y: 400, params: { scale: 3, octaves: 3 } },
          { id: 7, type: 'MathOp', x: 500, y: 100, params: { op: 'mul' } },
          { id: 8, type: 'DomainWarp', x: 720, y: 100, params: { amp: 0.14 } },
          { id: 9, type: 'BiomeMapper', x: 950, y: 200, params: { seaLevel: 0.32 } },
          { id: 10, type: 'WorldOutput', x: 1180, y: 200, params: {} }
        ];
        state.wires = [
          { fromNode: 1, fromPort: 'seed', toNode: 4, toPort: 'seed' },
          { fromNode: 2, fromPort: 'seed', toNode: 6, toPort: 'seed' },
          { fromNode: 4, fromPort: 'out', toNode: 7, toPort: 'a' },
          { fromNode: 5, fromPort: 'out', toNode: 7, toPort: 'b' },
          { fromNode: 7, fromPort: 'out', toNode: 8, toPort: 'src' },
          { fromNode: 6, fromPort: 'out', toNode: 8, toPort: 'warp' },
          { fromNode: 8, fromPort: 'out', toNode: 9, toPort: 'height' },
          { fromNode: 6, fromPort: 'out', toNode: 9, toPort: 'moisture' },
          { fromNode: 5, fromPort: 'out', toNode: 9, toPort: 'temp' },
          { fromNode: 8, fromPort: 'out', toNode: 10, toPort: 'height' },
          { fromNode: 9, fromPort: 'biome', toNode: 10, toPort: 'biome' },
          { fromNode: 6, fromPort: 'out', toNode: 10, toPort: 'moisture' },
          { fromNode: 5, fromPort: 'out', toNode: 10, toPort: 'temp' }
        ];
        state.nextNodeId = 11;
      } else if (name === 'v2_erosion') {
        state.nodes = [
          { id: 1, type: 'HexSlice', x: 30, y: 80, params: { start: 0, len: 2 } },
          { id: 2, type: 'SeedFork', x: 250, y: 60, params: { salt: 17 } },
          { id: 3, type: 'RidgedNoise', x: 480, y: 30, params: { scale: 3.5, octaves: 4 } },
          { id: 4, type: 'Gradient', x: 480, y: 230, params: { shape: 'island', falloff: 1.2 } },
          { id: 5, type: 'SimplexFBM', x: 480, y: 420, params: { scale: 3.5, octaves: 3 } },
          { id: 6, type: 'MathOp', x: 710, y: 110, params: { op: 'mul' } },
          { id: 7, type: 'HydraulicErosion', x: 930, y: 90, params: { strength: 0.9 } },
          { id: 8, type: 'RiverCarver', x: 1150, y: 130, params: { count: 7, sea: 0.34 } },
          { id: 9, type: 'BiomeMapper', x: 1380, y: 210, params: { seaLevel: 0.34 } },
          { id: 10, type: 'PoissonScatter', x: 1600, y: 330, params: { spacing: 7 } },
          { id: 11, type: 'WorldOutput', x: 1830, y: 180, params: {} }
        ];
        state.wires = [
          { fromNode: 1, fromPort: 'seed', toNode: 2, toPort: 'in' },
          { fromNode: 2, fromPort: 's1', toNode: 3, toPort: 'seed' },
          { fromNode: 2, fromPort: 's2', toNode: 5, toPort: 'seed' },
          { fromNode: 3, fromPort: 'out', toNode: 6, toPort: 'a' },
          { fromNode: 4, fromPort: 'out', toNode: 6, toPort: 'b' },
          { fromNode: 6, fromPort: 'out', toNode: 7, toPort: 'src' },
          { fromNode: 2, fromPort: 's3', toNode: 7, toPort: 'seed' },
          { fromNode: 7, fromPort: 'out', toNode: 8, toPort: 'height' },
          { fromNode: 5, fromPort: 'out', toNode: 8, toPort: 'moisture' },
          { fromNode: 8, fromPort: 'height', toNode: 9, toPort: 'height' },
          { fromNode: 5, fromPort: 'out', toNode: 9, toPort: 'moisture' },
          { fromNode: 4, fromPort: 'out', toNode: 9, toPort: 'temp' },
          { fromNode: 9, fromPort: 'biome', toNode: 10, toPort: 'biome' },
          { fromNode: 2, fromPort: 's4', toNode: 10, toPort: 'seed' },
          { fromNode: 8, fromPort: 'height', toNode: 11, toPort: 'height' },
          { fromNode: 9, fromPort: 'biome', toNode: 11, toPort: 'biome' },
          { fromNode: 5, fromPort: 'out', toNode: 11, toPort: 'moisture' },
          { fromNode: 4, fromPort: 'out', toNode: 11, toPort: 'temp' },
          { fromNode: 8, fromPort: 'river', toNode: 11, toPort: 'river' },
          { fromNode: 10, fromPort: 'scatter', toNode: 11, toPort: 'scatter' }
        ];
        state.nextNodeId = 12;
      } else if (name === 'p4_caves') {
        if (state.pipeline !== 'p4_3d_voxel') {
          document.getElementById('pipelineSelect').value = 'p4_3d_voxel';
          switchPipeline('p4_3d_voxel', false);
        }
        state.nodes = [
          { id: 1, type: 'HexSlice', x: 30, y: 80, params: { start: 0, len: 2 } },
          { id: 2, type: 'Simplex3D', x: 250, y: 50, params: { scale: 3.0 } },
          { id: 3, type: 'YGradient', x: 250, y: 240, params: { mode: 'cave' } },
          { id: 4, type: 'Math3D', x: 490, y: 120, params: { op: 'mul' } },
          { id: 5, type: 'WormTunnel', x: 720, y: 120, params: { worms: 3 } },
          { id: 6, type: 'VoxelOutput', x: 960, y: 120, params: { iso: 0.34 } }
        ];
        state.wires = [
          { fromNode: 1, fromPort: 'seed', toNode: 2, toPort: 'seed' },
          { fromNode: 2, fromPort: 'out', toNode: 4, toPort: 'a' },
          { fromNode: 3, fromPort: 'out', toNode: 4, toPort: 'b' },
          { fromNode: 4, fromPort: 'out', toNode: 5, toPort: 'src' },
          { fromNode: 1, fromPort: 'seed', toNode: 5, toPort: 'seed' },
          { fromNode: 5, fromPort: 'out', toNode: 6, toPort: 'field' }
        ];
        state.nextNodeId = 7;
      } else if (name === 'p3_metroidvania') {
        if (state.pipeline !== 'p3_side') {
          document.getElementById('pipelineSelect').value = 'p3_side';
          switchPipeline('p3_side', false);
        }
        state.nodes = [
          { id: 1, type: 'HexSlice', x: 30, y: 80, params: { start: 0, len: 2 } },
          { id: 2, type: 'RoomGraphGen', x: 250, y: 60, params: { rooms: 8, loopRate: 0.3 } },
          { id: 3, type: 'KeyLockGate', x: 480, y: 60, params: { gateType: 'key_red' } },
          { id: 4, type: 'SimplexFBM', x: 250, y: 260, params: { scale: 4, octaves: 3 } },
          { id: 5, type: 'RoomStitcher', x: 720, y: 120, params: { hazards: 0.1 } },
          { id: 6, type: 'SideOutput', x: 960, y: 120, params: {} }
        ];
        state.wires = [
          { fromNode: 1, fromPort: 'seed', toNode: 2, toPort: 'seed' },
          { fromNode: 2, fromPort: 'graph', toNode: 3, toPort: 'graph' },
          { fromNode: 1, fromPort: 'seed', toNode: 3, toPort: 'seed' },
          { fromNode: 1, fromPort: 'seed', toNode: 4, toPort: 'seed' },
          { fromNode: 3, fromPort: 'graph', toNode: 5, toPort: 'graph' },
          { fromNode: 4, fromPort: 'out', toNode: 5, toPort: 'caveNoise' },
          { fromNode: 1, fromPort: 'seed', toNode: 5, toPort: 'seed' },
          { fromNode: 5, fromPort: 'grid', toNode: 6, toPort: 'grid' }
        ];
        state.nextNodeId = 7;
      } else if (name === 'p4_caves') {
        state.nodes = [
          { id: 1, type: 'HexSlice', x: 30, y: 80, params: { start: 0, len: 2 } },
          { id: 2, type: 'Simplex3D', x: 250, y: 50, params: { scale: 3.0 } },
          { id: 3, type: 'YGradient', x: 250, y: 240, params: { mode: 'cave' } },
          { id: 4, type: 'Math3D', x: 490, y: 120, params: { op: 'mul' } },
          { id: 5, type: 'WormTunnel', x: 720, y: 120, params: { worms: 3 } },
          { id: 6, type: 'VoxelOutput', x: 960, y: 120, params: { iso: 0.34 } }
        ];
        state.wires = [
          { fromNode: 1, fromPort: 'seed', toNode: 2, toPort: 'seed' },
          { fromNode: 2, fromPort: 'out', toNode: 4, toPort: 'a' },
          { fromNode: 3, fromPort: 'out', toNode: 4, toPort: 'b' },
          { fromNode: 4, fromPort: 'out', toNode: 5, toPort: 'src' },
          { fromNode: 1, fromPort: 'seed', toNode: 5, toPort: 'seed' },
          { fromNode: 5, fromPort: 'out', toNode: 6, toPort: 'field' }
        ];
        state.nextNodeId = 7;
      } else if (name === 'rift') {
        state.nodes = [
          { id: 1, type: 'HexSlice', x: 30, y: 50, params: { start: 0, len: 1 } },
          { id: 2, type: 'HexSlice', x: 30, y: 240, params: { start: 8, len: 1 } },
          { id: 3, type: 'SeedCombine', x: 250, y: 110, params: { mode: 'xor' } },
          { id: 4, type: 'Voronoi', x: 480, y: 60, params: { cells: 5, mode: 'edge' } },
          { id: 5, type: 'SimplexFBM', x: 480, y: 260, params: { scale: 5, octaves: 4 } },
          { id: 6, type: 'MathOp', x: 710, y: 140, params: { op: 'mul' } },
          { id: 7, type: 'ClampRemap', x: 920, y: 140, params: { mode: 'clamp', gain: 1.45 } },
          { id: 8, type: 'BiomeMapper', x: 1130, y: 180, params: { seaLevel: 0.36 } },
          { id: 9, type: 'WorldOutput', x: 1350, y: 180, params: {} }
        ];
        state.wires = [
          { fromNode: 1, fromPort: 'seed', toNode: 3, toPort: 'a' },
          { fromNode: 2, fromPort: 'seed', toNode: 3, toPort: 'b' },
          { fromNode: 3, fromPort: 'out', toNode: 4, toPort: 'seed' },
          { fromNode: 2, fromPort: 'seed', toNode: 5, toPort: 'seed' },
          { fromNode: 4, fromPort: 'out', toNode: 6, toPort: 'a' },
          { fromNode: 5, fromPort: 'out', toNode: 6, toPort: 'b' },
          { fromNode: 6, fromPort: 'out', toNode: 7, toPort: 'src' },
          { fromNode: 7, fromPort: 'out', toNode: 8, toPort: 'height' },
          { fromNode: 5, fromPort: 'out', toNode: 8, toPort: 'moisture' },
          { fromNode: 7, fromPort: 'out', toNode: 9, toPort: 'height' },
          { fromNode: 8, fromPort: 'biome', toNode: 9, toPort: 'biome' },
          { fromNode: 5, fromPort: 'out', toNode: 9, toPort: 'moisture' }
        ];
        state.nextNodeId = 10;
      } else if (name === 'terrace') {
        state.nodes = [
          { id: 1, type: 'HexSlice', x: 30, y: 60, params: { start: 2, len: 2 } },
          { id: 2, type: 'SeedMix', x: 240, y: 60, params: { rounds: 2 } },
          { id: 3, type: 'SimplexFBM', x: 460, y: 60, params: { scale: 3.5, octaves: 4 } },
          { id: 4, type: 'Terrace', x: 690, y: 60, params: { steps: 6 } },
          { id: 5, type: 'Gradient', x: 460, y: 260, params: { shape: 'north', falloff: 1.0 } },
          { id: 6, type: 'BiomeMapper', x: 920, y: 130, params: { seaLevel: 0.34 } },
          { id: 7, type: 'WorldOutput', x: 1150, y: 130, params: {} }
        ];
        state.wires = [
          { fromNode: 1, fromPort: 'seed', toNode: 2, toPort: 'in' },
          { fromNode: 2, fromPort: 'out', toNode: 3, toPort: 'seed' },
          { fromNode: 3, fromPort: 'out', toNode: 4, toPort: 'src' },
          { fromNode: 4, fromPort: 'out', toNode: 6, toPort: 'height' },
          { fromNode: 5, fromPort: 'out', toNode: 6, toPort: 'temp' },
          { fromNode: 3, fromPort: 'out', toNode: 6, toPort: 'moisture' },
          { fromNode: 4, fromPort: 'out', toNode: 7, toPort: 'height' },
          { fromNode: 6, fromPort: 'biome', toNode: 7, toPort: 'biome' }
        ];
        state.nextNodeId = 8;
      } else {
        state.nodes = [
          { id: 1, type: 'HexSlice', x: 30, y: 50, params: { start: 0, len: 2 } },
          { id: 2, type: 'SimplexFBM', x: 260, y: 50, params: { scale: 4, octaves: 4 } },
          { id: 3, type: 'Gradient', x: 260, y: 250, params: { shape: 'island', falloff: 1.2 } },
          { id: 4, type: 'MathOp', x: 510, y: 130, params: { op: 'mul' } },
          { id: 5, type: 'BiomeMapper', x: 740, y: 130, params: { seaLevel: 0.3 } },
          { id: 6, type: 'WorldOutput', x: 970, y: 130, params: {} }
        ];
        state.wires = [
          { fromNode: 1, fromPort: 'seed', toNode: 2, toPort: 'seed' },
          { fromNode: 2, fromPort: 'out', toNode: 4, toPort: 'a' },
          { fromNode: 4, fromPort: 'out', toNode: 5, toPort: 'height' },
          { fromNode: 4, fromPort: 'out', toNode: 6, toPort: 'height' },
          { fromNode: 5, fromPort: 'biome', toNode: 6, toPort: 'biome' }
        ];
        state.nextNodeId = 7;
        state.guideOpen = true;
        state.guideStep = 1;
      }
      resetCanvasView();
      renderGraphDOM();
      evaluateAndRender();
    }

    function resetCanvasView() {
      state.panX = 0;
      state.panY = 0;
      // Auto fit initial zoom slightly on small portrait screens
      state.zoom = window.innerWidth < 640 ? 0.78 : (window.innerWidth < 1024 ? 0.88 : 1);
      updateTransform();
    }

    // =========================================================================
    // 4. DAG EVALUATION & THUMBNAIL + WORLD RENDERER
    // =========================================================================
    function topoSort(nodes, wires) {
      const inDeg = new Map(nodes.map(n => [n.id, 0]));
      const adj = new Map(nodes.map(n => [n.id, []]));
      for (const w of wires) {
        if (adj.has(w.fromNode) && inDeg.has(w.toNode)) {
          adj.get(w.fromNode).push(w.toNode);
          inDeg.set(w.toNode, inDeg.get(w.toNode) + 1);
        }
      }
      const q = [];
      for (const [id, d] of inDeg) if (d === 0) q.push(id);
      const order = [];
      while (q.length) {
        const u = q.shift();
        order.push(u);
        for (const v of adj.get(u)) {
          inDeg.set(v, inDeg.get(v) - 1);
          if (inDeg.get(v) === 0) q.push(v);
        }
      }
      return order;
    }

    function wouldCreateCycle(fromNode, toNode) {
      if (fromNode === toNode) return true;
      const adj = new Map(state.nodes.map(n => [n.id, []]));
      for (const w of state.wires) adj.get(w.fromNode)?.push(w.toNode);
      adj.get(fromNode)?.push(toNode);
      const seen = new Set();
      const stack = [toNode];
      while (stack.length) {
        const cur = stack.pop();
        if (cur === fromNode) return true;
        if (seen.has(cur)) continue;
        seen.add(cur);
        for (const nxt of adj.get(cur) || []) stack.push(nxt);
      }
      return false;
    }

    function evaluateGraph(evalSize) {
      const parsed = parseHexSeed(state.hexSeed);
      const isInf = state.freeScope === 'infinite' && state.mode === 'free';
      const pad = isInf ? Math.max(4, Math.min(16, Math.round(evalSize / 16))) : 0;
      const ctx = { hexClean: parsed.clean, size: evalSize + pad * 2, baseSize: evalSize, pad, cx: isInf ? state.chunkX : 0, cy: isInf ? state.chunkY : 0 };
      const order = topoSort(state.nodes, state.wires);
      const nodeMap = new Map(state.nodes.map(n => [n.id, n]));
      const results = new Map();

      for (const nid of order) {
        const node = nodeMap.get(nid);
        const def = OP_DEFS[node.type];
        const inp = {};
        for (const w of state.wires) {
          if (w.toNode === nid) {
            const srcOut = results.get(w.fromNode);
            if (srcOut && srcOut[w.fromPort] !== undefined) inp[w.toPort] = srcOut[w.fromPort];
          }
        }
        results.set(nid, def.eval(ctx, node.params, inp));
      }
      return results;
    }

    function drawThumb(canvas, data, type) {
      if (!canvas || !data) return;
      const ctx = canvas.getContext('2d');
      const N = 48;
      const dataN = Math.round(Math.sqrt(data.length)) || N;
      const pad = Math.max(0, Math.floor((dataN - N) / 2));
      const img = ctx.createImageData(N, N);
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const srcIdx = (y + pad) * dataN + (x + pad);
          const idx = (y * N + x) * 4;
          const val = data[srcIdx] ?? 0;
          if (type === 'BiomeMap') {
            const c = BIOMES[val]?.color || [0, 0, 0];
            img.data[idx] = c[0]; img.data[idx + 1] = c[1]; img.data[idx + 2] = c[2]; img.data[idx + 3] = 255;
          } else {
            const v = Math.max(0, Math.min(255, Math.round(val * 255)));
            img.data[idx] = v; img.data[idx + 1] = v; img.data[idx + 2] = v; img.data[idx + 3] = 255;
          }
        }
      }
      ctx.putImageData(img, 0, 0);
    }

    function drawScatterThumb(canvas, pts) {
      if (!canvas || !pts) return;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 48, 48);
      for (const pt of pts) {
        ctx.fillStyle = pt.kind === 'ore_pool' ? '#fde047' : (pt.kind === 'wood' || pt.kind === 'tree') ? '#22c55e' : pt.kind === 'meat' ? '#f87171' : pt.kind === 'rock' ? '#94a3b8' : '#fbbf24';
        ctx.fillRect(Math.round(pt.x * 47), Math.round(pt.y * 47), 2, 2);
      }
    }

    function evaluateAndRender() {
      const t0 = performance.now();

      const thumbRes = evaluateGraph(48);
      for (const n of state.nodes) {
        const res = thumbRes.get(n.id);
        const canvas = document.getElementById(`thumb-${n.id}`);
        if (!canvas || !res) continue;
        if (res.biome) drawThumb(canvas, res.biome, 'BiomeMap');
        else if (res.resources) drawScatterThumb(canvas, res.resources);
        else if (res.scatter) drawScatterThumb(canvas, res.scatter);
        else if (res.road instanceof Float32Array) drawThumb(canvas, res.road, 'Field2D');
        else if (res.out instanceof Float32Array) drawThumb(canvas, res.out, 'Field2D');
        else if (res.sideGrid) renderSideGridToCanvas(canvas, res.sideGrid);
        else if (res.grid) renderSideGridToCanvas(canvas, res.grid);
        else if (res.height instanceof Float32Array) drawThumb(canvas, res.height, 'Field2D');
      }

      const simSize = Math.min(256, state.resolution);
      const mainRes = evaluateGraph(simSize);
      const outNode = state.pipeline === 'p3_side' ? (state.nodes.find(n => n.type === 'SideOutput') || state.nodes.find(n => n.type === 'WorldOutput')) : (state.pipeline === 'p4_3d_voxel' ? (state.nodes.find(n => n.type === 'VoxelOutput') || state.nodes.find(n => n.type === 'WorldOutput')) : state.nodes.find(n => n.type === 'WorldOutput'));
      const worldOut = outNode ? mainRes.get(outNode.id) : null;

      state.lastResult = { size: simSize, out: worldOut };
      renderWorldCanvas(simSize, worldOut);
      renderPipPreview(48, outNode ? thumbRes.get(outNode.id) : null);
      updateMetrics(simSize, worldOut);
      updateBudgets();

      const dt = Math.max(1, Math.round(performance.now() - t0));
      document.getElementById('renderTimeBadge').textContent = `${dt} ms (${simSize}²)`;
      renderGuideBanner();
    }

    function renderPipPreview(N, worldOut) {
      if (worldOut?.voxelField) {
        const n3 = runNav3DCheck(worldOut.voxelField, worldOut.iso ?? 0.35);
        document.getElementById('landRatioText').textContent = n3.pass ? `✅ ${n3.reason}` : `⚠️ ${n3.reason}`;
        bar.innerHTML = '';
        legend.innerHTML = '<span>🟩表层苔藓 ⬜洞壁岩石 ⬛深层玄武岩 🟦Y轴剖面</span>';
        return;
      }
      if (worldOut?.sideGrid) {
        const pip = document.getElementById('pipCanvas');
        if (pip) renderSideGridToCanvas(pip, worldOut.sideGrid);
        return;
      }
      const pip = document.getElementById('pipCanvas');
      if (!pip) return;
      if (pip.width !== N) { pip.width = N; pip.height = N; }
      const ctx = pip.getContext('2d');
      const img = ctx.createImageData(N, N);
      const b = worldOut?.biome;
      if (worldOut?.sideGrid) { renderSideGridToCanvas(canvas, worldOut.sideGrid); return; }
      const h = worldOut?.height;
      for (let i = 0; i < N * N; i++) {
        const idx = i * 4;
        if (b) {
          const c = BIOMES[b[i]]?.color || [15, 23, 42];
          img.data[idx] = c[0]; img.data[idx + 1] = c[1]; img.data[idx + 2] = c[2]; img.data[idx + 3] = 255;
        } else if (h) {
          const v = Math.round(h[i] * 255);
          img.data[idx] = v; img.data[idx + 1] = v; img.data[idx + 2] = v; img.data[idx + 3] = 255;
        } else {
          img.data[idx] = 15; img.data[idx + 1] = 23; img.data[idx + 2] = 42; img.data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    }

    // =========================================================================
    // PHASE 2: THREE.JS 3D OPEN-WORLD SURFACE RENDERER
    // =========================================================================
    let threeCtx = null;
    let threeExag = 2.2;
    let orbitState = { theta: 0.78, phi: 0.92, radius: 13.5 };

    function initThreeViewport() {
      if (threeCtx || typeof THREE === 'undefined') return;
      const canvas = document.getElementById('threeCanvas');
      if (!canvas) return;
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      const w = canvas.clientWidth || 320, h = canvas.clientHeight || 320;
      renderer.setSize(w, h, false);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x070b12);
      scene.fog = new THREE.FogExp2(0x070b12, 0.032);

      const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 100);
      const ambient = new THREE.AmbientLight(0x94a3b8, 0.85);
      scene.add(ambient);
      const sun = new THREE.DirectionalLight(0xfffbeb, 1.15);
      sun.position.set(8, 14, 6);
      scene.add(sun);

      const worldGroup = new THREE.Group();
      scene.add(worldGroup);

      const updateCam = () => {
        const sp = Math.sin(orbitState.phi), cp = Math.cos(orbitState.phi);
        camera.position.set(
          orbitState.radius * sp * Math.cos(orbitState.theta),
          orbitState.radius * cp,
          orbitState.radius * sp * Math.sin(orbitState.theta)
        );
        camera.lookAt(0, 0.3, 0);
        renderer.render(scene, camera);
      };

      // Pointer Orbit + Wheel Zoom
      let dragStart = null;
      canvas.addEventListener('pointerdown', (e) => {
        canvas.setPointerCapture(e.pointerId);
        dragStart = { x: e.clientX, y: e.clientY, th: orbitState.theta, ph: orbitState.phi };
      });
      canvas.addEventListener('pointermove', (e) => {
        if (!dragStart) return;
        orbitState.theta = dragStart.th + (e.clientX - dragStart.x) * 0.01;
        orbitState.phi = Math.max(0.22, Math.min(1.42, dragStart.ph - (e.clientY - dragStart.y) * 0.01));
        updateCam();
      });
      const endDrag = () => { dragStart = null; };
      canvas.addEventListener('pointerup', endDrag);
      canvas.addEventListener('pointercancel', endDrag);
      canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        orbitState.radius = Math.max(5.5, Math.min(24, orbitState.radius * (e.deltaY < 0 ? 0.9 : 1.1)));
        updateCam();
      }, { passive: false });

      threeCtx = { renderer, scene, camera, worldGroup, updateCam };
      updateCam();
    }

    function render3DSurface(N, worldOut) {
      if (state.pipeline !== 'p2_3d_surface') return;
      initThreeViewport();
      if (!threeCtx) return;
      const { renderer, worldGroup, camera, updateCam } = threeCtx;
      const canvas = document.getElementById('threeCanvas');
      const cw = canvas.clientWidth || 320, ch = canvas.clientHeight || 320;
      if (cw > 0 && ch > 0) {
        renderer.setSize(cw, ch, false);
        camera.aspect = cw / ch;
        camera.updateProjectionMatrix();
      }

      // Dispose previous meshes
      while (worldGroup.children.length > 0) {
        const obj = worldGroup.children.pop();
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) obj.material.dispose();
      }

      const h = worldOut?.height;
      const b = worldOut?.biome;
      const riv = worldOut?.river;
      const rd = worldOut?.road;
      if (!h) { updateCam(); return; }

      const segs = Math.min(96, N - 1);
      const geo = new THREE.PlaneGeometry(10, 10, segs, segs);
      geo.rotateX(-Math.PI / 2);

      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const seaLevel = 0.32;

      for (let idx = 0; idx < pos.count; idx++) {
        const gx = idx % (segs + 1);
        const gy = Math.floor(idx / (segs + 1));
        const sx = Math.min(N - 1, Math.round((gx / segs) * (N - 1)));
        const sy = Math.min(N - 1, Math.round((gy / segs) * (N - 1)));
        const si = sy * N + sx;

        const hv = h[si];
        const bid = b ? b[si] : 3;
        const elev = (hv - seaLevel) * threeExag;
        pos.setY(idx, elev);

        let c = BIOMES[bid]?.color || [120, 120, 120];
        if (rd && rd[si] > 0.5 && bid > 1) c = [194, 164, 118];
        else if (riv && riv[si] > 0.5 && bid > 1) c = [45, 132, 205];
        colors[idx * 3] = c[0] / 255;
        colors[idx * 3 + 1] = c[1] / 255;
        colors[idx * 3 + 2] = c[2] / 255;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();

      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.05 });
      worldGroup.add(new THREE.Mesh(geo, mat));

      // Semi-transparent 3D Water Plane
      const waterGeo = new THREE.PlaneGeometry(10, 10);
      waterGeo.rotateX(-Math.PI / 2);
      const waterMat = new THREE.MeshStandardMaterial({ color: 0x1d5894, transparent: true, opacity: 0.62, roughness: 0.2 });
      const waterMesh = new THREE.Mesh(waterGeo, waterMat);
      waterMesh.position.y = 0.02;
      worldGroup.add(waterMesh);

      // Instantiate 3D Resource & Scatter Objects
      const scat = worldOut?.scatter;
      if (scat && scat.length) {
        const oreGeo = new THREE.OctahedronGeometry(0.12, 0);
        const oreMat = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0x854d0e, roughness: 0.3 });
        const treeGeo = new THREE.ConeGeometry(0.08, 0.26, 5);
        const treeMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.8 });
        const meatGeo = new THREE.SphereGeometry(0.08, 6, 6);
        const meatMat = new THREE.MeshStandardMaterial({ color: 0xf87171, roughness: 0.6 });

        for (let k = 0; k < Math.min(120, scat.length); k++) {
          const pt = scat[k];
          const sx = Math.min(N - 1, Math.round(pt.x * (N - 1)));
          const sy = Math.min(N - 1, Math.round(pt.y * (N - 1)));
          const py = (h[sy * N + sx] - seaLevel) * threeExag;
          const wx = (pt.x - 0.5) * 10;
          const wz = (pt.y - 0.5) * 10;

          let mesh = null;
          if (pt.kind === 'ore_pool') {
            mesh = new THREE.Mesh(oreGeo, oreMat);
            const sc = pt.reserve ? (0.8 + (pt.reserve / 9999) * 0.9) : 1.0;
            mesh.scale.set(sc, sc, sc);
            mesh.position.set(wx, Math.max(0.06, py + 0.08), wz);
          } else if (pt.kind === 'wood' || pt.kind === 'tree') {
            mesh = new THREE.Mesh(treeGeo, treeMat);
            mesh.position.set(wx, py + 0.13, wz);
          } else if (pt.kind === 'meat') {
            mesh = new THREE.Mesh(meatGeo, meatMat);
            mesh.position.set(wx, Math.max(0.05, py + 0.08), wz);
          }
          if (mesh) worldGroup.add(mesh);
        }
      }
      updateCam();
    }

    let voxelSliceY = 24;

    function runNav3DCheck(voxelField, iso = 0.35) {
      if (!voxelField) return { pass: false, score: 0, reason: '无 Field3D 输入' };
      const { w: N, data } = voxelField;
      const total = N * N * N;
      const isAir = new Uint8Array(total);
      let airCount = 0;
      for (let i = 0; i < total; i++) {
        if (data[i] < iso) { isAir[i] = 1; airCount++; }
      }
      const airRatio = airCount / total;
      if (airRatio < 0.15 || airRatio > 0.78) {
        return { pass: false, score: 30, reason: `空洞比例失衡 (${(airRatio*100).toFixed(0)}%)` };
      }
      const vis = new Uint8Array(total);
      const q = new Int32Array(total);
      let maxComp = 0;
      for (let i = 0; i < total; i++) {
        if (isAir[i] && !vis[i]) {
          let head = 0, tail = 0;
          q[tail++] = i; vis[i] = 1;
          while (head < tail) {
            const cur = q[head++];
            const x = cur % N, y = ((cur / N) | 0) % N, z = (cur / (N * N)) | 0;
            if (x > 0 && isAir[cur - 1] && !vis[cur - 1]) { vis[cur - 1] = 1; q[tail++] = cur - 1; }
            if (x < N - 1 && isAir[cur + 1] && !vis[cur + 1]) { vis[cur + 1] = 1; q[tail++] = cur + 1; }
            if (y > 0 && isAir[cur - N] && !vis[cur - N]) { vis[cur - N] = 1; q[tail++] = cur - N; }
            if (y < N - 1 && isAir[cur + N] && !vis[cur + N]) { vis[cur + N] = 1; q[tail++] = cur + N; }
            if (z > 0 && isAir[cur - N*N] && !vis[cur - N*N]) { vis[cur - N*N] = 1; q[tail++] = cur - N*N; }
            if (z < N - 1 && isAir[cur + N*N] && !vis[cur + N*N]) { vis[cur + N*N] = 1; q[tail++] = cur + N*N; }
          }
          if (tail > maxComp) maxComp = tail;
        }
      }
      const conn = airCount > 0 ? maxComp / airCount : 0;
      const score = conn * 85 + (1 - Math.abs(airRatio - 0.45)) * 15;
      return { pass: conn >= 0.55, score, reason: `主洞穴连通率 ${(conn*100).toFixed(0)}%` };
    }

    function render3DVoxels(worldOut) {
      if (state.pipeline !== 'p4_3d_voxel') return;
      initThreeViewport();
      if (!threeCtx) return;
      const { renderer, worldGroup, camera, updateCam } = threeCtx;
      const canvas = document.getElementById('threeCanvas');
      const cw = canvas.clientWidth || 320, ch = canvas.clientHeight || 320;
      if (cw > 0 && ch > 0) {
        renderer.setSize(cw, ch, false);
        camera.aspect = cw / ch;
        camera.updateProjectionMatrix();
      }
      while (worldGroup.children.length > 0) {
        const obj = worldGroup.children.pop();
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) obj.material.dispose();
      }
      const vf = worldOut?.voxelField;
      const iso = worldOut?.iso ?? 0.35;
      if (!vf) { updateCam(); return; }

      const N = vf.w, d = vf.data;
      const maxY = Math.min(N, voxelSliceY);
      const isSolid = (x, y, z) => (x >= 0 && x < N && y >= 0 && y < maxY && z >= 0 && z < N) && d[(z * N + y) * N + x] >= iso;

      const positions = [];
      const colors = [];
      for (let z = 0; z < N; z++) {
        for (let y = 0; y < maxY; y++) {
          for (let x = 0; x < N; x++) {
            if (!isSolid(x, y, z)) continue;
            // Cull hidden interior voxels
            if (isSolid(x-1,y,z) && isSolid(x+1,y,z) && isSolid(x,y-1,z) && isSolid(x,y+1,z) && isSolid(x,y,z-1) && isSolid(x,y,z+1)) continue;
            positions.push(x, y, z);
            const yn = y / (N - 1);
            if (y === maxY - 1 && maxY < N) colors.push(0.22, 0.74, 0.97); // cyan cross-section highlight
            else if (yn > 0.75) colors.push(0.18, 0.65, 0.32); // moss surface
            else if (yn > 0.35) colors.push(0.45, 0.50, 0.58); // stone
            else colors.push(0.22, 0.25, 0.32); // deep basalt
          }
        }
      }

      if (positions.length > 0) {
        const boxGeo = new THREE.BoxGeometry(0.36, 0.36, 0.36);
        const boxMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.08 });
        const count = positions.length / 3;
        const inst = new THREE.InstancedMesh(boxGeo, boxMat, count);
        const dummy = new THREE.Object3D();
        const col = new THREE.Color();
        for (let i = 0; i < count; i++) {
          const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
          dummy.position.set((x - N / 2) * 0.38, (y - N / 2) * 0.38, (z - N / 2) * 0.38);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
          col.setRGB(colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]);
          inst.setColorAt(i, col);
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        worldGroup.add(inst);
      }
      updateCam();
    }

    function renderWorldCanvas(N, worldOut) {
      renderWorldToCanvas(document.getElementById('worldCanvas'), N, worldOut, state.viewMode);
      if (state.pipeline === 'p2_3d_surface') render3DSurface(N, worldOut);
      if (state.pipeline === 'p4_3d_voxel') render3DVoxels(worldOut);
    }

    function renderSideGridToCanvas(canvas, grid) {
      const W = grid.w, H = grid.h;
      const scale = 3;
      canvas.width = W * scale;
      canvas.height = H * scale;
      const ctx = canvas.getContext('2d');
      const colors = {
        0: '#0b101b', // air
        1: '#475569', // stone wall
        2: '#fbbf24', // one-way platform
        3: '#38bdf8', // ladder
        4: '#ef4444', // spike
        5: '#f43f5e', // locked gate
        6: '#eab308'  // key
      };
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const t = grid.tiles[y * W + x];
          ctx.fillStyle = colors[t] || '#0b101b';
          ctx.fillRect(x * scale, y * scale, scale, scale);
        }
      }
      // Draw Spawn (green) & Boss (purple) markers
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(grid.spawn.x * scale - 1, grid.spawn.y * scale - 2, scale + 2, scale + 2);
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(grid.boss.x * scale - 2, grid.boss.y * scale - 3, scale + 4, scale + 4);
    }

    function runJumpCheckBFS(grid) {
      if (!grid) return { pass: false, score: 0, reason: '无 TileGrid 输入' };
      const { w: W, h: H, tiles, spawn, boss, keyPos } = grid;
      const canPass = (t, hasKey) => t === 0 || t === 2 || t === 3 || t === 6 || (hasKey && t === 5);

      const reachFrom = (sx, sy, hasKey) => {
        const vis = new Uint8Array(W * H);
        const q = [[sx, sy]];
        vis[sy * W + sx] = 1;
        while (q.length) {
          const [cx, cy] = q.shift();
          // Walk left/right, climb ladders, fall down, or jump up to 4 tiles
          const moves = [[1,0],[-1,0],[0,1]];
          if (tiles[cy * W + cx] === 3 || (cy < H - 1 && (tiles[(cy+1)*W+cx] === 1 || tiles[(cy+1)*W+cx] === 2 || tiles[(cy+1)*W+cx] === 3))) {
            moves.push([0,-1],[0,-2],[0,-3],[0,-4],[1,-2],[-1,-2]);
          }
          for (const [dx, dy] of moves) {
            const nx = cx + dx, ny = cy + dy;
            if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
            const ni = ny * W + nx;
            if (!vis[ni] && canPass(tiles[ni], hasKey)) {
              vis[ni] = 1;
              q.push([nx, ny]);
            }
          }
        }
        return vis;
      };

      const v1 = reachFrom(spawn.x, spawn.y, false);
      const keyOk = !keyPos || v1[keyPos.y * W + keyPos.x] === 1;
      const v2 = keyPos ? reachFrom(spawn.x, spawn.y, keyOk) : v1;
      const bossOk = v2[boss.y * W + boss.x] === 1;
      let reachCount = 0;
      for (let i = 0; i < v2.length; i++) if (v2[i]) reachCount++;
      const score = (keyOk && bossOk) ? Math.min(100, 75 + (reachCount / (W * H)) * 60) : 28;
      return {
        pass: keyOk && bossOk,
        score,
        reason: (keyOk && bossOk) ? 'JumpCheck 100% 可通关' : (!keyOk ? '钥匙不可达' : 'Boss房不可达')
      };
    }

    function renderWorldToCanvas(canvas, N, worldOut, mode) {
      if (worldOut?.sideGrid) { renderSideGridToCanvas(canvas, worldOut.sideGrid); return; }
      if (canvas.width !== N) { canvas.width = N; canvas.height = N; }
      const ctx = canvas.getContext('2d');
      const img = ctx.createImageData(N, N);
      const h = worldOut?.height;
      const b = worldOut?.biome;
      const m = worldOut?.moisture;
      const t = worldOut?.temp;
      const riv = worldOut?.river;
      const rd = worldOut?.road;
      const scat = worldOut?.scatter;

      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const i = y * N + x;
          const idx = i * 4;
          if (!h) {
            img.data[idx] = 15; img.data[idx + 1] = 23; img.data[idx + 2] = 42; img.data[idx + 3] = 255;
            continue;
          }
          let r = 0, g = 0, bl = 0;
          if (mode === 'height') {
            const v = Math.round(h[i] * 255);
            r = g = bl = v;
          } else if (mode === 'moisture') {
            const v = m ? m[i] : 0.5;
            r = Math.round((1 - v) * 60); g = Math.round(v * 180 + 40); bl = Math.round(v * 240);
          } else if (mode === 'temperature') {
            const v = t ? t[i] : 0.5;
            r = Math.round(v * 235 + 20); g = Math.round((1 - Math.abs(v - 0.5) * 2) * 180); bl = Math.round((1 - v) * 235);
          } else if (mode === 'contour') {
            const band = Math.floor(h[i] * 14);
            const rx = x < N - 1 ? Math.floor(h[i + 1] * 14) : band;
            const ry = y < N - 1 ? Math.floor(h[i + N] * 14) : band;
            const isEdge = band !== rx || band !== ry;
            const base = Math.round(h[i] * 160 + 30);
            r = isEdge ? 56 : base;
            g = isEdge ? 189 : base + 10;
            bl = isEdge ? 248 : base + 20;
          } else {
            const bid = b ? b[i] : (h[i] > 0.35 ? 3 : 1);
            const col = BIOMES[bid]?.color || [128, 128, 128];
            let shade = 1.0;
            if (mode === 'biome_hillshade' && x > 0 && y > 0) {
              const dx = h[i] - h[i - 1];
              const dy = h[i] - h[i - N];
              shade = Math.max(0.62, Math.min(1.22, 1.0 - (dx + dy) * 5.2));
            }
            const overWater = bid <= 1 || (riv && riv[i] > 0.5);
            const dashStep = Math.max(1, Math.round(N / 64));
            const isDash = ((Math.floor(x / dashStep) + Math.floor(y / dashStep)) % 2) === 0;
            if (rd && rd[i] > 0.5 && (!overWater || isDash)) {
              r = overWater ? 248 : 194;
              g = overWater ? 250 : 164;
              bl = overWater ? 252 : 118;
            } else if (riv && riv[i] > 0.5 && bid > 1) {
              r = 45; g = 132; bl = 205;
            } else {
              r = Math.min(255, Math.round(col[0] * shade));
              g = Math.min(255, Math.round(col[1] * shade));
              bl = Math.min(255, Math.round(col[2] * shade));
            }
          }
          img.data[idx] = r; img.data[idx + 1] = g; img.data[idx + 2] = bl; img.data[idx + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      if (scat && scat.length && (mode === 'biome_hillshade' || mode === 'biome_flat')) {
        const unit = Math.max(1, Math.round(N / 96));
        for (const pt of scat) {
          const px = Math.round(pt.x * (N - 1));
          const py = Math.round(pt.y * (N - 1));
          if (pt.kind === 'ore_pool') {
            const r = Math.max(2, Math.round(N / 48));
            ctx.fillStyle = '#d97706';
            ctx.fillRect(px - r, py - Math.max(1, r - 1), r * 2 + 1, r * 2 - 1);
            ctx.fillRect(px - Math.max(1, r - 1), py - r, r * 2 - 1, r * 2 + 1);
            ctx.fillStyle = '#fde047';
            ctx.fillRect(px - Math.max(1, Math.floor(r / 2)), py - Math.max(1, Math.floor(r / 2)), Math.max(2, r), Math.max(2, r));
          } else if (pt.kind === 'wood') {
            const r = Math.max(1, Math.round(N / 72));
            ctx.fillStyle = '#15803d';
            ctx.fillRect(px - r, py - r, r * 2 + 1, r * 2 + 1);
            ctx.fillStyle = '#4ade80';
            ctx.fillRect(px, py, Math.max(1, r), Math.max(1, r));
          } else if (pt.kind === 'meat') {
            const r = Math.max(1, Math.round(N / 72));
            ctx.fillStyle = '#dc2626';
            ctx.fillRect(px - r, py - r, r * 2 + 1, r * 2 + 1);
            ctx.fillStyle = '#fca5a5';
            ctx.fillRect(px, py, Math.max(1, r), Math.max(1, r));
          } else {
            ctx.fillStyle = pt.kind === 'tree' ? '#166534' : pt.kind === 'rock' ? '#475569' : '#f59e0b';
            ctx.fillRect(px, py, unit, unit);
          }
        }
      }
    }

    function updateMetrics(N, worldOut) {
      const b = worldOut?.biome;
      const bar = document.getElementById('biomeBar');
      const legend = document.getElementById('biomeLegend');
      if (worldOut?.sideGrid) {
        const jc = runJumpCheckBFS(worldOut.sideGrid);
        document.getElementById('landRatioText').textContent = jc.pass ? '✅ JumpCheck 可通关' : `⚠️ ${jc.reason}`;
        bar.innerHTML = '';
        legend.innerHTML = '<span>🟩起点 🟨跳台/钥匙 🟦梯子 🟥陷阱/锁门 🟪Boss</span>';
        return;
      }
      if (!b) {
        document.getElementById('landRatioText').textContent = '未连接 WorldOutput';
        bar.innerHTML = ''; legend.innerHTML = '';
        return;
      }
      const counts = new Array(BIOMES.length).fill(0);
      let land = 0;
      for (let i = 0; i < b.length; i++) {
        counts[b[i]]++;
        if (BIOMES[b[i]]?.isLand) land++;
      }
      const total = b.length;
      document.getElementById('landRatioText').textContent = `陆地 ${((land / total) * 100).toFixed(1)}%`;
      bar.innerHTML = '';
      legend.innerHTML = '';
      BIOMES.forEach((bm, idx) => {
        if (counts[idx] === 0) return;
        const pct = (counts[idx] / total) * 100;
        const seg = document.createElement('div');
        seg.style.width = `${pct}%`;
        seg.style.backgroundColor = `rgb(${bm.color.join(',')})`;
        seg.title = `${bm.name}: ${pct.toFixed(1)}%`;
        bar.appendChild(seg);
        if (pct >= 2) {
          const item = document.createElement('span');
          item.className = 'inline-flex items-center gap-1';
          item.innerHTML = `<i class="w-2 h-2 rounded-xs inline-block" style="background:rgb(${bm.color.join(',')})"></i>${bm.name} ${pct.toFixed(0)}%`;
          legend.appendChild(item);
        }
      });
    }

    function computeRealBytes() {
      const uniqueTypes = new Set(state.nodes.map(n => n.type));
      let codeBytes = 0;
      uniqueTypes.forEach(t => { codeBytes += OP_DEFS[t]?.codeBytes || 0; });
      const compactRecipe = {
        profile: state.pipeline,
        in: state.seedInputStr,
        s: state.hexSeed,
        r: state.resolution,
        n: state.nodes.map(n => ({ i: n.id, t: n.type, x: Math.round(n.x), y: Math.round(n.y), p: n.params })),
        w: state.wires.map(w => [w.fromNode, w.fromPort, w.toNode, w.toPort])
      };
      const graphBytes = encoder.encode(JSON.stringify(compactRecipe)).length;
      return { codeBytes, graphBytes, totalBytes: codeBytes + graphBytes, recipe: compactRecipe };
    }

    function updateBudgets() {
      const budget = getCurrentBudget();
      const used = state.nodes.reduce((acc, n) => acc + (OP_DEFS[n.type]?.cost || 0), 0);
      if (!Number.isFinite(budget)) {
        document.getElementById('computeBar').style.width = '100%';
        document.getElementById('computeBar').className = 'h-full bg-indigo-400 transition-all duration-200';
        document.getElementById('computeText').className = 'text-xs font-mono-num font-semibold text-indigo-300';
        document.getElementById('computeText').textContent = `${used} / ∞`;
        const { totalBytes } = computeRealBytes();
        document.getElementById('byteSizeText').textContent = `${(totalBytes / 1024).toFixed(2)} KB`;
        return;
      }
      const pct = Math.min(100, (used / budget) * 100);
      const bar = document.getElementById('computeBar');
      const txt = document.getElementById('computeText');
      bar.style.width = `${pct}%`;
      if (used > budget) {
        bar.className = 'h-full bg-rose-500 transition-all duration-200';
        txt.className = 'text-xs font-mono-num font-semibold text-rose-400';
      } else if (used > budget * 0.8) {
        bar.className = 'h-full bg-amber-400 transition-all duration-200';
        txt.className = 'text-xs font-mono-num font-semibold text-amber-300';
      } else {
        bar.className = 'h-full bg-emerald-400 transition-all duration-200';
        txt.className = 'text-xs font-mono-num font-semibold text-emerald-300';
      }
      txt.textContent = `${used} / ${budget}`;

      const { totalBytes } = computeRealBytes();
      document.getElementById('byteSizeText').textContent = `${(totalBytes / 1024).toFixed(2)} KB`;
    }

    // =========================================================================
    // 4.5. 100-SEED BATCH SCORING ENGINE (ANTI-CHEESE 4-DIMENSION METRICS)
    // =========================================================================
    function evaluateGraphWithHex(evalSize, hexClean, cx = 0, cy = 0, useMargin = false) {
      const pad = useMargin ? Math.max(4, Math.min(12, Math.round(evalSize / 8))) : 0;
      const ctx = { hexClean, size: evalSize + pad * 2, baseSize: evalSize, pad, cx, cy };
      const order = topoSort(state.nodes, state.wires);
      const nodeMap = new Map(state.nodes.map(n => [n.id, n]));
      const results = new Map();
      for (const nid of order) {
        const node = nodeMap.get(nid);
        const def = OP_DEFS[node.type];
        const inp = {};
        for (const w of state.wires) {
          if (w.toNode === nid) {
            const srcOut = results.get(w.fromNode);
            if (srcOut && srcOut[w.fromPort] !== undefined) inp[w.toPort] = srcOut[w.fromPort];
          }
        }
        results.set(nid, def.eval(ctx, node.params, inp));
      }
      const outNode = state.pipeline === 'p3_side' ? (state.nodes.find(n => n.type === 'SideOutput') || state.nodes.find(n => n.type === 'WorldOutput')) : (state.pipeline === 'p4_3d_voxel' ? (state.nodes.find(n => n.type === 'VoxelOutput') || state.nodes.find(n => n.type === 'WorldOutput')) : state.nodes.find(n => n.type === 'WorldOutput'));
      return outNode ? results.get(outNode.id) : null;
    }

    function scoreSingleWorld(N, worldOut) {
      const h = worldOut?.height;
      const b = worldOut?.biome;
      if (!h || !b) return { total: 0, land: 0, conn: 0, topo: 0, biome: 0 };

      const totalCells = N * N;
      let landCount = 0;
      let coastEdges = 0;
      let hSum = 0;
      const bCounts = new Array(BIOMES.length).fill(0);
      const isLandMask = new Uint8Array(totalCells);

      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const i = y * N + x;
          const bid = b[i];
          bCounts[bid]++;
          const land = BIOMES[bid]?.isLand ? 1 : 0;
          isLandMask[i] = land;
          landCount += land;
          hSum += h[i];
          if (x < N - 1 && land !== (BIOMES[b[i + 1]]?.isLand ? 1 : 0)) coastEdges++;
          if (y < N - 1 && land !== (BIOMES[b[i + N]]?.isLand ? 1 : 0)) coastEdges++;
        }
      }

      // 1. Land Ratio (target 35%~55%, bell curve)
      const ratio = landCount / totalCells;
      const dist = Math.max(0, Math.abs(ratio - 0.45) - 0.08);
      const landScore = Math.max(0, Math.min(100, 100 * Math.exp(-(dist * dist) / 0.03)));

      // 2. Main Continent Connectivity (BFS)
      let maxComp = 0;
      if (landCount > 0) {
        const visited = new Uint8Array(totalCells);
        const queue = new Int32Array(totalCells);
        for (let i = 0; i < totalCells; i++) {
          if (isLandMask[i] && !visited[i]) {
            let head = 0, tail = 0;
            queue[tail++] = i;
            visited[i] = 1;
            while (head < tail) {
              const cur = queue[head++];
              const cx = cur % N, cy = (cur / N) | 0;
              if (cx > 0 && isLandMask[cur - 1] && !visited[cur - 1]) { visited[cur - 1] = 1; queue[tail++] = cur - 1; }
              if (cx < N - 1 && isLandMask[cur + 1] && !visited[cur + 1]) { visited[cur + 1] = 1; queue[tail++] = cur + 1; }
              if (cy > 0 && isLandMask[cur - N] && !visited[cur - N]) { visited[cur - N] = 1; queue[tail++] = cur - N; }
              if (cy < N - 1 && isLandMask[cur + N] && !visited[cur + N]) { visited[cur + N] = 1; queue[tail++] = cur + N; }
            }
            if (tail > maxComp) maxComp = tail;
          }
        }
      }
      const connRatio = landCount > 0 ? maxComp / landCount : 0;
      const connScore = Math.max(0, Math.min(100, connRatio * 110));

      // 3. Topography, Local Roughness & Coastline Tortuosity (Anti-smooth-cone exploit!)
      const hMean = hSum / totalCells;
      let hVar = 0;
      let lapSum = 0;
      let lapCount = 0;
      for (let y = 1; y < N - 1; y++) {
        for (let x = 1; x < N - 1; x++) {
          const i = y * N + x;
          const lap = Math.abs(4 * h[i] - h[i - 1] - h[i + 1] - h[i - N] - h[i + N]);
          lapSum += lap;
          lapCount++;
        }
      }
      for (let i = 0; i < totalCells; i++) {
        const d = h[i] - hMean;
        hVar += d * d;
      }
      const hStd = Math.sqrt(hVar / totalCells);
      const stdScore = Math.min(1, hStd / 0.22);

      // Local Laplacian roughness: pure Gradient cone is ~0.002, organic FBM terrain is ~0.03-0.12
      const avgLap = lapCount > 0 ? lapSum / lapCount : 0;
      const roughScore = avgLap < 0.015
        ? (avgLap / 0.015) * 0.25
        : (avgLap > 0.22 ? Math.max(0.2, 1 - (avgLap - 0.22) * 2.5) : 1);

      // Isoperimetric coastline ratio P / sqrt(Area): circle on grid is ~4.0, organic bays are ~6.0-14.0
      const isoRatio = landCount > 0 ? coastEdges / Math.sqrt(landCount) : 0;
      const coastScore = isoRatio < 4.7
        ? Math.max(0, (isoRatio - 3.2) / 1.5) * 0.25
        : (isoRatio > 18 ? Math.max(0.2, 1 - (isoRatio - 18) * 0.08) : 1);

      const topoScore = Math.max(0, Math.min(100, (stdScore * 0.30 + roughScore * 0.35 + coastScore * 0.35) * 100));

      // 4. Biome Diversity (Shannon Entropy)
      let entropy = 0;
      for (let i = 0; i < bCounts.length; i++) {
        if (bCounts[i] > 0) {
          const p = bCounts[i] / totalCells;
          entropy -= p * Math.log2(p);
        }
      }
      const biomeScore = Math.min(100, (entropy / 2.3) * 100);

      let total = landScore * 0.25 + connScore * 0.30 + topoScore * 0.25 + biomeScore * 0.20;
      if (topoScore < 35) total = Math.min(total, 52);
      return { total, land: landScore, conn: connScore, topo: topoScore, biome: biomeScore };
    }

    let batchBestInput = '';
    let batchWorstInput = '';

    function getConnectedUpstreamTypes() {
      const outNode = state.nodes.find(n => n.type === 'WorldOutput');
      if (!outNode) return new Set();
      const revAdj = new Map(state.nodes.map(n => [n.id, []]));
      for (const w of state.wires) {
        revAdj.get(w.toNode)?.push(w.fromNode);
      }
      const visited = new Set([outNode.id]);
      const stack = [outNode.id];
      while (stack.length) {
        const cur = stack.pop();
        for (const prevId of revAdj.get(cur) || []) {
          if (!visited.has(prevId)) {
            visited.add(prevId);
            stack.push(prevId);
          }
        }
      }
      const nodeMap = new Map(state.nodes.map(n => [n.id, n]));
      const types = new Set();
      visited.forEach(id => {
        const n = nodeMap.get(id);
        if (n) types.add(n.type);
      });
      return types;
    }

    function computeV2SystemScores(connectedTypes, avgMetrics) {
      // 6 V2 Systems totaling max 15.0 pts (weights: 15%, 15%, 20%, 15%, 15%, 20%)
      const systems = [];

      // 1. SeedOps 进阶系统 (15% -> max 2.25)
      const seedOpsUsed = ['SeedFork', 'SeedToScalar'].filter(t => connectedTypes.has(t)).length;
      const seedScore = seedOpsUsed >= 2 ? 2.25 : (seedOpsUsed === 1 ? 1.35 : 0);
      systems.push({ name: 'SeedOps 进阶', weight: '15%', max: 2.25, score: seedScore, desc: 'SeedFork / SeedToScalar 有效连通' });

      // 2. 高阶噪点与塑形系统 (15% -> max 2.25)
      const shapeUsed = ['RidgedNoise', 'SplineCurve', 'SmoothBlur', 'SlopeMask'].filter(t => connectedTypes.has(t)).length;
      const shapeScore = shapeUsed >= 2 ? 2.25 : (shapeUsed === 1 ? 1.15 : 0);
      systems.push({ name: '高阶塑形与滤波', weight: '15%', max: 2.25, score: shapeScore, desc: 'Ridged / Spline / Blur / Slope' });

      // 3. 物理侵蚀模拟系统 (20% -> max 3.0)
      const eroUsed = ['ThermalErosion', 'HydraulicErosion'].filter(t => connectedTypes.has(t)).length;
      const eroScore = eroUsed >= 2 ? 3.0 : (eroUsed === 1 ? 1.75 : 0);
      systems.push({ name: '物理侵蚀模拟', weight: '20%', max: 3.0, score: eroScore, desc: '热力 / 水力侵蚀有效参与地形' });

      // 4. 水系与蓝噪撒点系统 (15% -> max 2.25)
      const riverOk = connectedTypes.has('RiverCarver') && avgMetrics.avgRiverCells >= 8;
      const scatterOk = connectedTypes.has('PoissonScatter') && avgMetrics.avgScatter >= 8;
      const ecoScore = (riverOk ? 1.15 : 0) + (scatterOk ? 1.1 : 0);
      systems.push({ name: '水系与蓝噪撒点', weight: '15%', max: 2.25, score: ecoScore, desc: '河道像素≥8 & 蓝噪撒点≥8' });

      // 5. 路网与航道基建系统 (15% -> max 2.25)
      const roadOk = connectedTypes.has('RoadNetwork') && avgMetrics.avgRoadCells >= 10;
      const seaRoadUsed = roadOk && state.nodes.some(n => n.type === 'RoadNetwork' && n.params?.seaRoute);
      const roadScore = seaRoadUsed ? 2.25 : (roadOk ? 1.75 : 0);
      systems.push({ name: '路网与航道基建', weight: '15%', max: 2.25, score: roadScore, desc: '有效路网≥10格 (含航道满分)' });

      // 6. 资源生态(木/矿/肉)系统 (20% -> max 3.0)
      const hasSimple = connectedTypes.has('ResourceSimple');
      const hasFull = connectedTypes.has('ResourceFull');
      let resScore = 0;
      if ((hasSimple || hasFull) && avgMetrics.avgResourcePools >= 3) {
        const diversityFactor = Math.min(1, avgMetrics.avgResourceKinds / 3);
        const reserveFactor = Math.min(1, avgMetrics.avgReserve / 4500);
        const base = hasFull ? 3.0 : 2.25;
        resScore = base * (0.55 * diversityFactor + 0.45 * reserveFactor);
      }
      systems.push({ name: '资源生态(木/矿/肉)', weight: '20%', max: 3.0, score: resScore, desc: '木+矿+肉三类齐全 & 储量 (Full 满分)' });

      const total = systems.reduce((a, b) => a + b.score, 0);
      return { total, systems };
    }

    // 3x3 core offsets (9 chunks, 2048x high-detail spec) + 12 outer ring offsets (256x preview spec) = 21 chunks
    const INF_CORE_3X3 = [[-1,-1],[0,-1],[1,-1],[-1,0],[0,0],[1,0],[-1,1],[0,1],[1,1]];
    const INF_OUTER_12 = [[-1,-2],[0,-2],[1,-2],[-2,-1],[2,-1],[-2,0],[2,0],[-2,1],[2,1],[-1,2],[0,2],[1,2]];

    function computeSeamContinuity(gridOutputs, N) {
      // Check height continuity across internal borders of the 3x3 core matrix
      const getC = (cx, cy) => gridOutputs.get(`${cx},${cy}`)?.height;
      let diffSum = 0, edges = 0;
      for (let cy = -1; cy <= 1; cy++) {
        for (let cx = -1; cx <= 1; cx++) {
          const h = getC(cx, cy);
          if (!h) continue;
          if (cx < 1) {
            const hr = getC(cx + 1, cy);
            if (hr) {
              for (let y = 0; y < N; y++) {
                diffSum += Math.abs(h[y * N + (N - 1)] - hr[y * N]);
                edges++;
              }
            }
          }
          if (cy < 1) {
            const hd = getC(cx, cy + 1);
            if (hd) {
              for (let x = 0; x < N; x++) {
                diffSum += Math.abs(h[(N - 1) * N + x] - hd[x]);
                edges++;
              }
            }
          }
        }
      }
      if (edges === 0) return 0;
      const avgDiff = diffSum / edges;
      return Math.max(0, Math.min(1, 1 - Math.max(0, avgDiff - 0.04) * 4.5));
    }

    function runBatch100Evaluation() {
      const modal = document.getElementById('batchModal');
      const progBox = document.getElementById('batchProgressBox');
      const resBox = document.getElementById('batchResultBox');
      const progBar = document.getElementById('batchProgressBar');
      const progText = document.getElementById('batchProgressText');
      modal.classList.remove('hidden');
      progBox.classList.remove('hidden');
      resBox.classList.add('hidden');

      const isInf = (state.mode === 'free' && state.freeScope === 'infinite');
      const N = isInf ? 32 : 48;
      const N_OUTER = 16;
      const totalSeeds = 100;
      let idx = 0;
      let sumTotal = 0, sumLand = 0, sumConn = 0, sumTopo = 0, sumBiome = 0, sumSeam = 0;
      let sumRiver = 0, sumRoad = 0, sumScatter = 0, sumResPools = 0, sumResReserve = 0, sumResKinds = 0;
      let badCount = 0;
      let best = { score: -1, input: '', out: null };
      let worst = { score: 999, input: '', out: null };

      function stepBatch() {
        const stepSize = isInf ? 4 : 10;
        const chunkEnd = Math.min(totalSeeds, idx + stepSize);
        for (; idx < chunkEnd; idx++) {
          const testInput = `EVAL_WORLD_${idx}`;
          const hex = hashStringToHex64(testInput);
          let out, sc;
          if (!isInf) {
            out = evaluateGraphWithHex(N, hex, 0, 0);
            sc = scoreSingleWorld(N, out);
          } else {
            // Infinite Mode: 3x3 core (2048x spec weight 75%) + 12 outer preview (256x spec weight 25%) + Seam Continuity
            const coreMap = new Map();
            let cTot = 0, cLand = 0, cConn = 0, cTopo = 0, cBio = 0;
            for (const [cx, cy] of INF_CORE_3X3) {
              const co = evaluateGraphWithHex(N, hex, cx, cy, true);
              coreMap.set(`${cx},${cy}`, co);
              const cs = scoreSingleWorld(N, co);
              cTot += cs.total; cLand += cs.land; cConn += cs.conn; cTopo += cs.topo; cBio += cs.biome;
              if (cx === 0 && cy === 0) out = co;
            }
            let oTot = 0, oLand = 0, oConn = 0, oTopo = 0, oBio = 0;
            for (const [cx, cy] of INF_OUTER_12) {
              const oo = evaluateGraphWithHex(N_OUTER, hex, cx, cy, true);
              const os = scoreSingleWorld(N_OUTER, oo);
              oTot += os.total; oLand += os.land; oConn += os.conn; oTopo += os.topo; oBio += os.biome;
            }
            const seam = computeSeamContinuity(coreMap, N);
            sumSeam += seam;
            const rawTotal = (cTot / 9) * 0.75 + (oTot / 12) * 0.25;
            sc = {
              total: rawTotal * (0.7 + 0.3 * seam),
              land: (cLand / 9) * 0.75 + (oLand / 12) * 0.25,
              conn: (cConn / 9) * 0.75 + (oConn / 12) * 0.25,
              topo: (cTopo / 9) * 0.75 + (oTopo / 12) * 0.25,
              biome: (cBio / 9) * 0.75 + (oBio / 12) * 0.25
            };
          }
          sumTotal += sc.total;
          sumLand += sc.land;
          sumConn += sc.conn;
          sumTopo += sc.topo;
          sumBiome += sc.biome;
          if (out?.river) { let rc = 0; for (let k = 0; k < out.river.length; k++) if (out.river[k] > 0.5) rc++; sumRiver += rc; }
          if (out?.road) { let rdc = 0; for (let k = 0; k < out.road.length; k++) if (out.road[k] > 0.5) rdc++; sumRoad += rdc; }
          if (out?.scatter) {
            sumScatter += out.scatter.length;
            const pools = out.scatter.filter(pt => pt.reserve !== undefined);
            sumResPools += pools.length;
            if (pools.length > 0) {
              sumResReserve += pools.reduce((acc, pt) => acc + pt.reserve, 0) / pools.length;
              sumResKinds += new Set(pools.map(pt => pt.kind)).size;
            }
          }
          if (sc.total < 40) badCount++;
          if (sc.total > best.score) best = { score: sc.total, input: testInput, out };
          if (sc.total < worst.score) worst = { score: sc.total, input: testInput, out };
        }
        progBar.style.width = `${idx}%`;
        progText.textContent = `${idx} / ${totalSeeds}`;

        if (idx < totalSeeds) {
          setTimeout(stepBatch, 0);
        } else {
          // Finalize
          progBox.classList.add('hidden');
          resBox.classList.remove('hidden');

          const budget = getCurrentBudget();
          const usedCompute = state.nodes.reduce((acc, n) => acc + (OP_DEFS[n.type]?.cost || 0), 0);
          const { totalBytes } = computeRealBytes();
          const hasOutput = !!(best.out && best.out.height && best.out.biome);
          const computeOk = usedCompute <= budget;

          const gateAlert = document.getElementById('batchGateAlert');
          if (!hasOutput || !computeOk) {
            gateAlert.classList.remove('hidden');
            gateAlert.textContent = !hasOutput
              ? '未通过门槛：WorldOutput 必须同时连接 Height 与 BiomeMap 才能参与评分。'
              : `未通过门槛：当前算力 (${usedCompute}) 超出当前上限 (${budget})，无法通过验证。`;
          } else {
            gateAlert.classList.add('hidden');
          }

          const avgQ = sumTotal / totalSeeds;
          const badRate = badCount / totalSeeds;
          const stabilityMult = Math.max(0.5, 1 - badRate * 0.5);
          const qualityWeighted = avgQ * stabilityMult;

          const passAll = hasOutput && computeOk && avgQ >= 50;
          const computeBonus = passAll ? Math.max(0, ((budget - usedCompute) / budget) * 15) : 0;
          const sizeBonus = passAll ? Math.max(0, Math.min(15, 15 * (1 - Math.max(0, totalBytes - 2500) / 8000))) : 0;

          const connectedTypes = getConnectedUpstreamTypes();
          const v2Eval = (hasOutput && computeOk) ? computeV2SystemScores(connectedTypes, {
            avgRiverCells: sumRiver / totalSeeds,
            avgRoadCells: sumRoad / totalSeeds,
            avgScatter: sumScatter / totalSeeds,
            avgResourcePools: sumResPools / totalSeeds,
            avgReserve: sumResReserve / totalSeeds,
            avgResourceKinds: sumResKinds / totalSeeds
          }) : { total: 0, systems: computeV2SystemScores(new Set(), { avgRiverCells: 0, avgRoadCells: 0, avgScatter: 0, avgResourcePools: 0, avgReserve: 0, avgResourceKinds: 0 }).systems };
          const v2Bonus = passAll ? v2Eval.total : 0;

          const finalScore = (hasOutput && computeOk) ? (qualityWeighted + computeBonus + sizeBonus + v2Bonus) : 0;

          let grade = 'C';
          if (!hasOutput || !computeOk) grade = 'FAIL';
          else if (finalScore >= 90) grade = 'S';
          else if (finalScore >= 75) grade = 'A';
          else if (finalScore >= 60) grade = 'B';

          document.getElementById('batchTotalScore').textContent = finalScore.toFixed(1);
          document.getElementById('batchGradeBadge').textContent = grade;
          document.getElementById('batchBadRate').textContent = `${(badRate * 100).toFixed(0)}%`;
          document.getElementById('batchComputeBonus').textContent = `+${computeBonus.toFixed(1)}`;
          document.getElementById('batchSizeBonus').textContent = `+${sizeBonus.toFixed(1)}`;
          document.getElementById('batchV2Bonus').textContent = `+${v2Bonus.toFixed(1)}`;
          document.getElementById('v2TotalBadge').textContent = `+${v2Bonus.toFixed(1)} / 15.0`;
          const v2List = document.getElementById('v2SystemsList');
          v2List.innerHTML = '';
          v2Eval.systems.forEach(sys => {
            const active = sys.score > 0;
            const row = document.createElement('div');
            row.className = `rounded px-2 py-1.5 border ${active ? 'bg-rose-500/10 border-rose-500/35 text-slate-200' : 'bg-slate-950/60 border-slate-800/80 text-slate-500'}`;
            row.innerHTML = `
              <div class="flex justify-between items-center">
                <span class="font-medium">${sys.name} <span class="text-[10px] opacity-75">(${sys.weight})</span></span>
                <span class="font-mono-num ${active ? 'text-rose-300 font-semibold' : ''}">+${sys.score.toFixed(2)}/${sys.max}</span>
              </div>
              <div class="text-[10px] opacity-75 truncate mt-0.5">${sys.desc}</div>
            `;
            v2List.appendChild(row);
          });

          const setDim = (valId, barId, v) => {
            document.getElementById(valId).textContent = v.toFixed(1);
            document.getElementById(barId).style.width = `${Math.min(100, v)}%`;
          };
          setDim('dimLandVal', 'dimLandBar', sumLand / totalSeeds);
          setDim('dimConnVal', 'dimConnBar', sumConn / totalSeeds);
          setDim('dimTopoVal', 'dimTopoBar', sumTopo / totalSeeds);
          setDim('dimBiomeVal', 'dimBiomeBar', sumBiome / totalSeeds);

          batchBestInput = best.input;
          batchWorstInput = worst.input;
          document.getElementById('bestSeedScore').textContent = `(${best.score.toFixed(1)}分)`;
          document.getElementById('bestSeedLabel').textContent = best.input;
          document.getElementById('worstSeedScore').textContent = `(${worst.score.toFixed(1)}分)`;
          document.getElementById('worstSeedLabel').textContent = worst.input;
          // Level Clear Evaluation
          const clearBox = document.getElementById('levelClearBox');
          const clearMsg = document.getElementById('levelClearMsg');
          const nextBtn = document.getElementById('nextLevelBtn');
          if (state.mode === 'level') {
            clearBox.classList.remove('hidden');
            const lvl = LEVELS[state.currentLevelIndex];
            const usedOpTypes = new Set(state.nodes.map(n => n.type));
            const reqOk = !lvl.requiredAnyOf || lvl.requiredAnyOf.some(op => usedOpTypes.has(op));
            const cleared = hasOutput && computeOk && reqOk && finalScore >= lvl.targetScore && badRate <= lvl.maxBadRate && totalBytes <= lvl.maxBytes;
            if (cleared) {
              clearBox.className = 'rounded-lg p-2.5 text-xs flex items-center justify-between gap-2 bg-emerald-500/15 border border-emerald-500/40 text-emerald-200';
              const hasNext = state.currentLevelIndex < LEVELS.length - 1;
              if (hasNext && state.currentLevelIndex + 1 > state.maxUnlockedLevel) {
                state.maxUnlockedLevel = state.currentLevelIndex + 1;
                try { localStorage.setItem('hexgen_max_level', String(state.maxUnlockedLevel)); } catch {}
                renderLevelSelect();
              }
              clearMsg.textContent = hasNext ? `🎉 ${lvl.name} 通关成功！已解锁下一关与新算子` : '🏆 恭喜通关全部 5 个关卡！';
              if (hasNext) nextBtn.classList.remove('hidden'); else nextBtn.classList.add('hidden');
            } else {
              clearBox.className = 'rounded-lg p-2.5 text-xs flex items-center justify-between gap-2 bg-amber-500/10 border border-amber-500/30 text-amber-200';
              clearMsg.textContent = !reqOk ? `未达本关机制要求：需至少使用 ${lvl.requiredAnyOf.join(' 或 ')}` : `未达通关条件（需总分 ≥ ${lvl.targetScore}、废图 ≤ ${(lvl.maxBadRate*100).toFixed(0)}%、体积 ≤ ${(lvl.maxBytes/1024).toFixed(1)}KB）`;
              nextBtn.classList.add('hidden');
            }
          } else {
            clearBox.classList.add('hidden');
          }

          // Update Seam & Dual-Dimension Best Records
          const seamRow = document.getElementById('batchSeamRow');
          if (isInf) {
            seamRow.classList.remove('hidden');
            seamRow.classList.add('flex');
            document.getElementById('batchSeamVal').textContent = `${((sumSeam / totalSeeds) * 100).toFixed(0)}%`;
          } else {
            seamRow.classList.add('hidden');
            seamRow.classList.remove('flex');
          }

          if (state.mode === 'free' && hasOutput && computeOk) {
            if (isInf) {
              if (state.bestInfiniteScore === null || finalScore > state.bestInfiniteScore) {
                state.bestInfiniteScore = finalScore;
                try { localStorage.setItem('hexgen_best_inf', finalScore.toFixed(1)); } catch {}
              }
            } else {
              if (state.bestSingleScore === null || finalScore > state.bestSingleScore) {
                state.bestSingleScore = finalScore;
                try { localStorage.setItem('hexgen_best_single', finalScore.toFixed(1)); } catch {}
              }
            }
          }
          document.getElementById('bestSingleRecord').textContent = state.bestSingleScore !== null ? `${state.bestSingleScore.toFixed(1)} 分` : '--';
          document.getElementById('bestInfiniteRecord').textContent = state.bestInfiniteScore !== null ? `${state.bestInfiniteScore.toFixed(1)} 分` : '--';

          if (best.out?.biome) drawThumb(document.getElementById('bestSeedCanvas'), best.out.biome, 'BiomeMap');
          if (worst.out?.biome) drawThumb(document.getElementById('worstSeedCanvas'), worst.out.biome, 'BiomeMap');
        }
      }
      setTimeout(stepBatch, 20);
    }

    // =========================================================================
    // 5. PALETTE, NODE EDITOR DOM & UNIFIED POINTER / TOUCH INTERACTION
    // =========================================================================
    function closeDrawer() {
      const left = document.getElementById('leftPanel');
      const backdrop = document.getElementById('drawerBackdrop');
      left.classList.remove('fixed', 'inset-y-0', 'left-0', 'flex', 'shadow-2xl');
      if (window.innerWidth < 1024 && state.activeMobileTab !== 'palette') {
        left.classList.add('hidden');
      }
      backdrop.classList.add('hidden');
    }

    function openDrawer() {
      const left = document.getElementById('leftPanel');
      const backdrop = document.getElementById('drawerBackdrop');
      left.classList.remove('hidden');
      left.classList.add('fixed', 'inset-y-0', 'left-0', 'flex', 'shadow-2xl');
      backdrop.classList.remove('hidden');
    }

    function renderPalette() {
      const container = document.getElementById('paletteList');
      const groups = {};
      for (const [key, def] of Object.entries(OP_DEFS)) {
        if (!groups[def.category]) groups[def.category] = [];
        groups[def.category].push({ key, ...def });
      }
      container.innerHTML = '';
      for (const [cat, items] of Object.entries(groups)) {
        const sec = document.createElement('div');
        sec.innerHTML = `<div class="text-[10px] font-semibold text-slate-500 uppercase tracking-wider px-1 mb-1">${cat}</div>`;
        const list = document.createElement('div');
        list.className = 'space-y-1';
        for (const item of items) {
          const unlocked = isOpUnlocked(item.key);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.disabled = !unlocked;
          btn.className = unlocked
            ? 'w-full text-left px-2.5 py-2 rounded-md bg-slate-900/80 hover:bg-slate-800 active:bg-slate-700 border border-slate-800/90 hover:border-slate-700 transition cursor-pointer'
            : 'w-full text-left px-2.5 py-2 rounded-md bg-slate-950/60 border border-slate-900 opacity-45 cursor-not-allowed';
          btn.title = unlocked ? item.desc : '通关前置关卡后解锁此算子';
          btn.innerHTML = `
            <div class="flex items-center justify-between gap-1">
              <span class="text-xs font-medium ${unlocked ? 'text-slate-200' : 'text-slate-500'} truncate">${unlocked ? '' : '🔒 '}${item.title}</span>
              <span class="text-[10px] font-mono-num px-1.5 py-0.5 rounded ${item.cost >= 8 ? 'bg-amber-500/15 text-amber-300' : 'bg-slate-800 text-slate-400'}">${item.cost}算力</span>
            </div>
            <div class="text-[10px] text-slate-500 flex justify-between mt-0.5">
              <span class="truncate pr-2">${unlocked ? item.desc : '后续关卡解锁'}</span>
              <span class="font-mono-num shrink-0">${item.codeBytes}B</span>
            </div>
          `;
          if (unlocked) {
            btn.addEventListener('click', () => {
              addNode(item.key);
              closeDrawer();
              if (window.innerWidth < 1024 && window.innerHeight > window.innerWidth) {
                switchMobileTab('graph');
              }
            });
          }
          list.appendChild(btn);
        }
        sec.appendChild(list);
        container.appendChild(sec);
      }
    }

    function addNode(type) {
      const def = OP_DEFS[type];
      const params = {};
      def.params.forEach(p => { params[p.key] = p.default; });
      const id = state.nextNodeId++;
      state.nodes.push({
        id,
        type,
        x: Math.round((120 - state.panX) / state.zoom + (Math.random() * 60)),
        y: Math.round((80 - state.panY) / state.zoom + (Math.random() * 60)),
        params
      });
      state.selectedNodeId = id;
      renderGraphDOM();
      evaluateAndRender();
    }

    function renderGraphDOM() {
      const layer = document.getElementById('nodesLayer');
      layer.innerHTML = '';

      for (const node of state.nodes) {
        const def = OP_DEFS[node.type];
        const card = document.createElement('div');
        card.id = `node-${node.id}`;
        card.style.left = `${node.x}px`;
        card.style.top = `${node.y}px`;
        card.className = `node-card absolute w-52 rounded-lg bg-[#111827]/95 backdrop-blur-sm text-xs ${state.selectedNodeId === node.id ? 'selected' : ''}`;

        const catBg = def.category === 'SeedOps' ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
          : def.category === '输出' ? 'bg-violet-500/15 border-violet-500/30 text-violet-300'
          : def.category === '滤波器' ? 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300'
          : 'bg-slate-800/80 border-slate-700/80 text-slate-200';

        // Header with Pointer Events (works for Mouse + Touch + Pen!)
        const header = document.createElement('div');
        header.style.touchAction = 'none';
        header.className = `px-2.5 py-2 rounded-t-lg border-b flex items-center justify-between cursor-move ${catBg}`;
        header.innerHTML = `
          <span class="font-semibold truncate pr-1" title="${def.desc}">${def.title}</span>
          <div class="flex items-center gap-1 shrink-0">
            <span class="text-[10px] font-mono-num px-1 rounded bg-slate-950/60">${def.cost}⚡</span>
            ${node.type !== 'WorldOutput' ? `<button type="button" data-del="${node.id}" class="text-slate-400 hover:text-rose-400 px-1.5 py-0.5 cursor-pointer">✕</button>` : ''}
          </div>
        `;
        header.addEventListener('pointerdown', (e) => {
          if (e.target.dataset.del) {
            e.stopPropagation();
            state.nodes = state.nodes.filter(n => n.id !== node.id);
            state.wires = state.wires.filter(w => w.fromNode !== node.id && w.toNode !== node.id);
            renderGraphDOM();
            evaluateAndRender();
            return;
          }
          e.stopPropagation();
          header.setPointerCapture(e.pointerId);
          state.selectedNodeId = node.id;
          const startX = e.clientX, startY = e.clientY;
          const origX = node.x, origY = node.y;
          const onMove = (ev) => {
            if (ev.pointerId !== e.pointerId) return;
            node.x = origX + (ev.clientX - startX) / state.zoom;
            node.y = origY + (ev.clientY - startY) / state.zoom;
            card.style.left = `${node.x}px`;
            card.style.top = `${node.y}px`;
            renderWires();
          };
          const onUp = (ev) => {
            if (ev.pointerId !== e.pointerId) return;
            header.removeEventListener('pointermove', onMove);
            header.removeEventListener('pointerup', onUp);
            header.removeEventListener('pointercancel', onUp);
          };
          header.addEventListener('pointermove', onMove);
          header.addEventListener('pointerup', onUp);
          header.addEventListener('pointercancel', onUp);
        });
        card.appendChild(header);

        // Body: Ports + Thumbnail
        const body = document.createElement('div');
        body.className = 'p-2 space-y-2';

        const portsRow = document.createElement('div');
        portsRow.className = 'flex justify-between gap-1';

        // Inputs
        const inCol = document.createElement('div');
        inCol.className = 'space-y-0.5 flex-1';
        def.inputs.forEach(p => {
          const row = document.createElement('div');
          row.className = 'flex items-center gap-0.5 -ml-1';
          const hit = document.createElement('button');
          hit.type = 'button';
          hit.className = 'port-hit cursor-pointer shrink-0';
          hit.title = `输入 (${p.type})`;
          const dot = document.createElement('span');
          dot.id = `port-${node.id}-in-${p.id}`;
          dot.className = 'port-dot w-3 h-3 rounded-full border border-slate-900 block';
          dot.style.backgroundColor = PORT_COLORS[p.type];
          hit.appendChild(dot);
          hit.addEventListener('click', (e) => {
            e.stopPropagation();
            handlePortClick(node.id, p.id, 'in', p.type);
          });
          row.appendChild(hit);
          const lbl = document.createElement('span');
          lbl.className = 'text-[11px] text-slate-300';
          lbl.textContent = p.label;
          row.appendChild(lbl);
          inCol.appendChild(row);
        });
        portsRow.appendChild(inCol);

        // Thumbnail for Field/Output nodes
        if (def.outputs.some(o => o.type === 'Field2D' || o.type === 'BiomeMap' || o.type === 'ScatterList' || o.type === 'TileGrid') || node.type === 'WorldOutput' || node.type === 'SideOutput') {
          const thumb = document.createElement('canvas');
          thumb.id = `thumb-${node.id}`;
          thumb.width = 48; thumb.height = 48;
          thumb.className = 'w-12 h-12 rounded border border-slate-700/80 bg-slate-950 shrink-0 self-center object-contain';
          portsRow.appendChild(thumb);
        }

        // Outputs
        const outCol = document.createElement('div');
        outCol.className = 'space-y-0.5 flex-1 flex flex-col items-end';
        def.outputs.forEach(p => {
          const row = document.createElement('div');
          row.className = 'flex items-center gap-0.5 -mr-1';
          const lbl = document.createElement('span');
          lbl.className = 'text-[11px] text-slate-300';
          lbl.textContent = p.label;
          row.appendChild(lbl);
          const hit = document.createElement('button');
          hit.type = 'button';
          hit.className = 'port-hit cursor-pointer shrink-0';
          hit.title = `输出 (${p.type})`;
          const dot = document.createElement('span');
          dot.id = `port-${node.id}-out-${p.id}`;
          const isSrc = state.pendingPort && state.pendingPort.nodeId === node.id && state.pendingPort.portId === p.id;
          dot.className = `port-dot w-3 h-3 rounded-full border border-slate-900 block ${isSrc ? 'active-source' : ''}`;
          dot.style.backgroundColor = PORT_COLORS[p.type];
          hit.appendChild(dot);
          hit.addEventListener('click', (e) => {
            e.stopPropagation();
            handlePortClick(node.id, p.id, 'out', p.type);
          });
          row.appendChild(hit);
          outCol.appendChild(row);
        });
        portsRow.appendChild(outCol);
        body.appendChild(portsRow);

        // Params
        if (def.params.length > 0) {
          const pBox = document.createElement('div');
          pBox.className = 'pt-1.5 border-t border-slate-800/80 space-y-1.5';
          def.params.forEach(pm => {
            const pRow = document.createElement('div');
            pRow.className = 'flex items-center justify-between gap-2 text-[11px]';
            const lbl = document.createElement('span');
            lbl.className = 'text-slate-400 shrink-0';
            lbl.textContent = pm.label;
            pRow.appendChild(lbl);
            if (pm.type === 'checkbox') {
              const chk = document.createElement('input');
              chk.type = 'checkbox';
              chk.checked = !!node.params[pm.key];
              chk.className = 'w-4 h-4 accent-cyan-400 rounded cursor-pointer';
              chk.addEventListener('change', (e) => {
                node.params[pm.key] = e.target.checked;
                evaluateAndRender();
              });
              pRow.appendChild(chk);
            } else if (pm.type === 'select') {
              const sel = document.createElement('select');
              sel.className = 'bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-[11px] text-slate-200 max-w-[105px] cursor-pointer';
              pm.options.forEach(([val, text]) => {
                const opt = document.createElement('option');
                opt.value = val; opt.textContent = text;
                if (String(node.params[pm.key]) === String(val)) opt.selected = true;
                sel.appendChild(opt);
              });
              sel.addEventListener('change', (e) => {
                node.params[pm.key] = e.target.value;
                evaluateAndRender();
              });
              pRow.appendChild(sel);
            } else {
              const wrap = document.createElement('div');
              wrap.className = 'flex items-center gap-1 flex-1 justify-end';
              const rng = document.createElement('input');
              rng.type = 'range'; rng.min = pm.min; rng.max = pm.max; rng.step = pm.step; rng.value = node.params[pm.key];
              rng.className = 'w-16 cursor-pointer h-5';
              const valSpan = document.createElement('span');
              valSpan.className = 'font-mono-num text-[10px] text-cyan-300 w-7 text-right';
              valSpan.textContent = node.params[pm.key];
              rng.addEventListener('input', (e) => {
                node.params[pm.key] = Number(e.target.value);
                valSpan.textContent = node.params[pm.key];
                evaluateAndRender();
              });
              wrap.appendChild(rng);
              wrap.appendChild(valSpan);
              pRow.appendChild(wrap);
            }
            pBox.appendChild(pRow);
          });
          body.appendChild(pBox);
        }

        const footer = document.createElement('div');
        footer.className = 'px-2.5 py-1 bg-slate-950/60 rounded-b-lg border-t border-slate-800/70 flex justify-between text-[10px] font-mono-num text-slate-500';
        const instBytes = encoder.encode(JSON.stringify({ i: node.id, t: node.type, p: node.params })).length;
        footer.innerHTML = `<span>代码 ${def.codeBytes}B</span><span>实例 +${instBytes}B</span>`;

        card.appendChild(body);
        card.appendChild(footer);
        layer.appendChild(card);
      }
      renderWires();
    }

    function handlePortClick(nodeId, portId, dir, type) {
      if (dir === 'out') {
        state.pendingPort = { nodeId, portId, dir, type };
        renderGraphDOM();
        return;
      }
      if (dir === 'in') {
        if (state.pendingPort && state.pendingPort.dir === 'out') {
          if (state.pendingPort.type === type && !wouldCreateCycle(state.pendingPort.nodeId, nodeId)) {
            state.wires = state.wires.filter(w => !(w.toNode === nodeId && w.toPort === portId));
            state.wires.push({
              fromNode: state.pendingPort.nodeId,
              fromPort: state.pendingPort.portId,
              toNode: nodeId,
              toPort: portId
            });
          }
          state.pendingPort = null;
          renderGraphDOM();
          evaluateAndRender();
        } else {
          const before = state.wires.length;
          state.wires = state.wires.filter(w => !(w.toNode === nodeId && w.toPort === portId));
          if (state.wires.length !== before) {
            renderGraphDOM();
            evaluateAndRender();
          }
        }
      }
    }

    function getPortPos(nodeId, dir, portId) {
      const dot = document.getElementById(`port-${nodeId}-${dir}-${portId}`);
      const world = document.getElementById('graphWorld');
      if (!dot || !world) return null;
      const dr = dot.getBoundingClientRect();
      const wr = world.getBoundingClientRect();
      return {
        x: (dr.left - wr.left + dr.width / 2) / state.zoom,
        y: (dr.top - wr.top + dr.height / 2) / state.zoom
      };
    }

    function renderWires() {
      const svg = document.getElementById('wireSvg');
      svg.innerHTML = '';
      for (let i = 0; i < state.wires.length; i++) {
        const w = state.wires[i];
        const p1 = getPortPos(w.fromNode, 'out', w.fromPort);
        const p2 = getPortPos(w.toNode, 'in', w.toPort);
        if (!p1 || !p2) continue;
        const fromDef = OP_DEFS[state.nodes.find(n => n.id === w.fromNode)?.type];
        const portObj = fromDef?.outputs.find(o => o.id === w.fromPort);
        const color = PORT_COLORS[portObj?.type || 'Field2D'];
        const dx = Math.max(40, Math.abs(p2.x - p1.x) * 0.5);
        const d = `M ${p1.x} ${p1.y} C ${p1.x + dx} ${p1.y}, ${p2.x - dx} ${p2.y}, ${p2.x} ${p2.y}`;

        // Wider invisible hit path for finger tapping
        const hitPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        hitPath.setAttribute('d', d);
        hitPath.setAttribute('fill', 'none');
        hitPath.setAttribute('stroke', 'transparent');
        hitPath.setAttribute('stroke-width', '14');
        hitPath.style.pointerEvents = 'stroke';
        hitPath.style.cursor = 'pointer';

        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', d);
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', color);
        path.setAttribute('stroke-width', '2.5');
        path.setAttribute('stroke-opacity', '0.85');
        path.style.pointerEvents = 'none';

        hitPath.addEventListener('click', (e) => {
          e.stopPropagation();
          state.wires.splice(i, 1);
          renderWires();
          evaluateAndRender();
        });
        svg.appendChild(path);
        svg.appendChild(hitPath);
      }
    }

    function updateTransform() {
      const world = document.getElementById('graphWorld');
      world.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
      const lbl = document.getElementById('zoomLabel');
      if (lbl) lbl.textContent = `${Math.round(state.zoom * 100)}%`;
    }

    function setZoom(newZoom, pivotX, pivotY) {
      const clamped = Math.max(0.45, Math.min(1.8, newZoom));
      if (pivotX !== undefined && pivotY !== undefined) {
        const ratio = clamped / state.zoom;
        state.panX = pivotX - (pivotX - state.panX) * ratio;
        state.panY = pivotY - (pivotY - state.panY) * ratio;
      }
      state.zoom = clamped;
      updateTransform();
      renderWires();
    }

    function renderGuideBanner() {
      const banner = document.getElementById('guideBanner');
      if (!state.guideOpen) { banner.classList.add('hidden'); return; }
      banner.classList.remove('hidden');
      const step = GUIDE_STEPS[state.guideStep];
      document.getElementById('guideStepBadge').textContent = `STEP ${state.guideStep + 1}/${GUIDE_STEPS.length}`;
      document.getElementById('guideTitle').textContent = step.title;
      document.getElementById('guideDesc').textContent = step.desc;
    }

    function switchMobileTab(tabKey) {
      state.activeMobileTab = tabKey;
      const tabs = [
        { key: 'palette', btn: 'tabPaletteBtn', panel: 'leftPanel' },
        { key: 'graph', btn: 'tabGraphBtn', panel: 'centerPanel' },
        { key: 'viewport', btn: 'tabViewportBtn', panel: 'rightPanel' }
      ];
      tabs.forEach(t => {
        const p = document.getElementById(t.panel);
        const b = document.getElementById(t.btn);
        if (t.key === tabKey) {
          p.classList.remove('hidden'); p.classList.add('flex');
          b.classList.add('text-cyan-300', 'border-cyan-400'); b.classList.remove('text-slate-400', 'border-transparent');
        } else {
          p.classList.add('hidden'); p.classList.remove('flex');
          b.classList.remove('text-cyan-300', 'border-cyan-400'); b.classList.add('text-slate-400', 'border-transparent');
        }
      });
      if (tabKey === 'graph') requestAnimationFrame(renderWires);
    }

    // =========================================================================
    // 6. GLOBAL EVENT BINDINGS (MULTI-TOUCH PINCH, POINTER PROBE, ORIENTATION)
    // =========================================================================
    const FUN_INPUTS = [
      '今天也要摸鱼🐟', 'B站干杯🍻', '404 Not Found', 'Hello World!',
      '赛博炼丹炉🔥', '猫猫虫出没🐛', '(╯°□°）╯︵ ┻━┻', '0xCAFEBABE', '再来亿把🎲'
    ];

    function syncSeedFromInput() {
      state.hexSeed = hashStringToHex64(state.seedInputStr);
      const disp = document.getElementById('hexHashDisplay');
      if (disp) disp.textContent = state.hexSeed;
    }

    function renderLevelSelect() {
      const sel = document.getElementById('levelSelect');
      sel.innerHTML = '';
      LEVELS.forEach((lvl, idx) => {
        const opt = document.createElement('option');
        opt.value = String(idx);
        const locked = idx > state.maxUnlockedLevel;
        opt.disabled = locked;
        opt.textContent = (locked ? '🔒 ' : '') + lvl.name;
        if (idx === state.currentLevelIndex) opt.selected = true;
        sel.appendChild(opt);
      });
    }

    function loadLevel(idx) {
      state.currentLevelIndex = idx;
      const lvl = LEVELS[idx];
      document.getElementById('levelBadge').textContent = `LV ${lvl.id}/${LEVELS.length}`;
      document.getElementById('levelTitle').textContent = lvl.name.replace(/^第\d+关：/, '');
      document.getElementById('levelGoalText').textContent = lvl.goal;
      document.getElementById('levelTipBox').textContent = '💡 ' + (lvl.tip || '');
      document.getElementById('levelTipBox').classList.add('hidden');
      if (lvl.starter) {
        state.nodes = JSON.parse(JSON.stringify(lvl.starter.nodes));
        state.wires = JSON.parse(JSON.stringify(lvl.starter.wires));
        state.nextNodeId = state.nodes.reduce((m, n) => Math.max(m, n.id), 0) + 1;
      } else {
        state.nodes = [
          { id: 1, type: 'HexSlice', x: 40, y: 80, params: { start: 0, len: 2 } },
          { id: 2, type: 'BiomeMapper', x: 560, y: 120, params: { seaLevel: 0.34 } },
          { id: 3, type: 'WorldOutput', x: 800, y: 120, params: {} }
        ];
        state.wires = [{ fromNode: 2, fromPort: 'biome', toNode: 3, toPort: 'biome' }];
        state.nextNodeId = 4;
      }
      state.pendingPort = null;
      state.selectedNodeId = null;
      resetCanvasView();
      renderPalette();
      renderGraphDOM();
      evaluateAndRender();
    }

    function runPipelineQualityGate(pipeline, size, out) {
      if (pipeline === 'p4_3d_voxel') {
        const res = runNav3DCheck(out?.voxelField, out?.iso ?? 0.35);
        const threshold = Math.max(20, Math.min(95, Number(document.getElementById('gateThresholdInput')?.value || 65)));
        return { pass: res.pass && res.score >= threshold, score: res.score, reason: res.reason };
      }
      if (pipeline === 'p3_side') {
        const res = runJumpCheckBFS(out?.sideGrid);
        const threshold = Math.max(20, Math.min(95, Number(document.getElementById('gateThresholdInput')?.value || 65)));
        return { pass: res.pass && res.score >= threshold, score: res.score, reason: res.reason };
      }
      if (!out || !out.height || !out.biome) return { pass: false, score: 0, reason: '未连接有效输出' };
      const sc = scoreSingleWorld(size, out);
      const threshold = Math.max(20, Math.min(95, Number(document.getElementById('gateThresholdInput')?.value || 65)));
      return {
        pass: sc.total >= threshold,
        score: sc.total,
        reason: sc.total >= threshold ? '合格' : `得分 ${sc.total.toFixed(1)} < ${threshold}`
      };
    }

    function runQualityGateRejectionSampling() {
      const baseInput = (state.seedInputStr || 'HEXGEN').replace(/#retry\d+$/, '');
      const maxRetries = 20;
      const badge = document.getElementById('gateStatusBadge');
      let discarded = 0;
      let accepted = null;

      for (let r = 0; r <= maxRetries; r++) {
        const tryStr = r === 0 ? baseInput : `${baseInput}#retry${r}`;
        const hex = hashStringToHex64(tryStr);
        const isInf = state.freeScope === 'infinite';
        const out = evaluateGraphWithHex(48, hex, isInf ? state.chunkX : 0, isInf ? state.chunkY : 0, isInf);
        const gate = runPipelineQualityGate(state.pipeline, 48, out);
        if (gate.pass) {
          accepted = { tryStr, hex, score: gate.score, discarded };
          break;
        }
        discarded++;
      }

      if (accepted) {
        state.seedInputStr = accepted.tryStr;
        document.getElementById('seedInput').value = accepted.tryStr;
        syncSeedFromInput();
        evaluateAndRender();
        badge.className = 'font-mono-num text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40';
        badge.textContent = `✅ 合格 ${accepted.score.toFixed(1)}分 (舍弃 ${accepted.discarded} 张)`;
      } else {
        badge.className = 'font-mono-num text-[10px] px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40';
        badge.textContent = `⚠️ 连续 ${maxRetries + 1} 次未达标，请调整蓝图`;
      }
    }

    function switchPipeline(pipe, reloadPreset = true) {
      state.pipeline = pipe;
      const isDev = isDevPipeline();
      const btWrap = document.getElementById('btModeWrap');
      const evalBtn = document.getElementById('evalBatchBtn');
      const gateBtn = document.getElementById('qualityGateBtn');
      const devBanner = document.getElementById('devGateBanner');
      const lvlBanner = document.getElementById('levelBanner');
      const lvlSel = document.getElementById('levelSelect');
      const preSel = document.getElementById('presetSelect');
      const threeWrap = document.getElementById('threeViewportWrap');
      const world2DWrap = document.getElementById('worldCanvasWrap');
      const rightTitle = document.getElementById('rightPanelTitle');
      const viewSel = document.getElementById('viewModeSelect');
      const exagLbl = document.getElementById('threeExagLabel');
      const sliceLbl = document.getElementById('voxelSliceLabel');
      if (pipe === 'p2_3d_surface' || pipe === 'p4_3d_voxel') {
        threeWrap.classList.remove('hidden');
        world2DWrap.classList.add('hidden');
        if (rightTitle) rightTitle.textContent = pipe === 'p4_3d_voxel' ? '3D 体素洞穴视口' : '3D 地表视口';
        if (viewSel) viewSel.classList.add('hidden');
        if (pipe === 'p4_3d_voxel') {
          exagLbl.classList.add('hidden');
          sliceLbl.classList.remove('hidden'); sliceLbl.classList.add('flex');
        } else {
          exagLbl.classList.remove('hidden');
          sliceLbl.classList.add('hidden'); sliceLbl.classList.remove('flex');
        }
      } else if (pipe === 'p3_side') {
        threeWrap.classList.add('hidden');
        world2DWrap.classList.remove('hidden');
        if (rightTitle) rightTitle.textContent = '2D 横版关卡视口';
        if (viewSel) viewSel.classList.add('hidden');
      } else {
        threeWrap.classList.add('hidden');
        world2DWrap.classList.remove('hidden');
        if (rightTitle) rightTitle.textContent = pipe === 'p4_3d_voxel' ? '3D 体素洞穴视口' : '2D 俯视视口';
        if (viewSel) viewSel.classList.remove('hidden');
      }
      const scopeWrap = document.getElementById('freeScopeWrap');

      if (!isDev) {
        btWrap.classList.remove('hidden');
        evalBtn.classList.remove('hidden');
        gateBtn.classList.add('hidden');
        devBanner.classList.add('hidden');
        if (reloadPreset) switchGameMode(state.mode);
      } else {
        btWrap.classList.add('hidden');
        evalBtn.classList.add('hidden');
        gateBtn.classList.remove('hidden');
        devBanner.classList.remove('hidden');
        lvlBanner.classList.add('hidden');
        lvlSel.classList.add('hidden');
        preSel.classList.remove('hidden');
        scopeWrap.classList.remove('hidden');
        scopeWrap.classList.add('flex');

        const badge = document.getElementById('devPipeBadge');
        const desc = document.getElementById('devPipeDesc');
        if (pipe === 'p2_3d_surface') {
          badge.textContent = 'P2 · 3D地表';
          desc.textContent = '3D开放世界地表管线：右侧已挂载 Three.js 实时 3D 网格地形、水面与立体资源池 · 质检拒绝采样';
        } else if (pipe === 'p3_side') {
          badge.textContent = 'P3 · 横版动作';
          desc.textContent = '横版动作闯关管线：RoomGraph 拓扑 + KeyLock 能力锁 + JumpCheck 重力跳跃可达性质检';
          if (reloadPreset) {
            preSel.value = 'p3_metroidvania';
            renderPalette();
            loadPreset('p3_metroidvania');
            return;
          }
        } else {
          badge.textContent = 'P4 · 真3D体素';
          desc.textContent = '真3D体素洞穴管线：Simplex3D + WormTunnel + Y轴剖面渲染 + Nav3DCheck 质检';
          if (reloadPreset) {
            preSel.value = 'p4_caves';
            renderPalette();
            loadPreset('p4_caves');
            return;
          }
        }
        renderPalette();
        if (reloadPreset) loadPreset(preSel.value === 'tutorial' ? 'v2_erosion' : preSel.value);
        else updateBudgets();
      }
    }

    function switchGameMode(mode) {
      state.mode = mode;
      const freeBtn = document.getElementById('modeFreeBtn');
      const lvlBtn = document.getElementById('modeLevelBtn');
      const lvlSel = document.getElementById('levelSelect');
      const preSel = document.getElementById('presetSelect');
      const lvlBanner = document.getElementById('levelBanner');
      const scopeWrap = document.getElementById('freeScopeWrap');
      const chunkNav = document.getElementById('chunkNavBar');
      if (mode === 'level') {
        lvlBtn.className = 'px-2 py-0.5 rounded bg-amber-500/25 text-amber-200 font-medium cursor-pointer transition';
        freeBtn.className = 'px-2 py-0.5 rounded text-slate-400 hover:text-slate-200 cursor-pointer transition';
        lvlSel.classList.remove('hidden');
        preSel.classList.add('hidden');
        scopeWrap.classList.add('hidden');
        scopeWrap.classList.remove('flex');
        chunkNav.classList.add('hidden');
        lvlBanner.classList.remove('hidden');
        renderLevelSelect();
        loadLevel(state.currentLevelIndex);
      } else {
        freeBtn.className = 'px-2 py-0.5 rounded bg-cyan-500/25 text-cyan-200 font-medium cursor-pointer transition';
        lvlBtn.className = 'px-2 py-0.5 rounded text-slate-400 hover:text-slate-200 cursor-pointer transition';
        lvlSel.classList.add('hidden');
        preSel.classList.remove('hidden');
        scopeWrap.classList.remove('hidden');
        scopeWrap.classList.add('flex');
        lvlBanner.classList.add('hidden');
        switchFreeScope(state.freeScope);
        renderPalette();
        loadPreset(preSel.value);
      }
    }

    function switchFreeScope(scope) {
      state.freeScope = scope;
      const sBtn = document.getElementById('scopeSingleBtn');
      const iBtn = document.getElementById('scopeInfiniteBtn');
      const chunkNav = document.getElementById('chunkNavBar');
      if (scope === 'infinite') {
        iBtn.className = 'px-2 py-0.5 rounded bg-emerald-500/25 text-emerald-200 font-medium cursor-pointer transition';
        sBtn.className = 'px-2 py-0.5 rounded text-slate-400 hover:text-slate-200 cursor-pointer transition';
        if (state.mode === 'free') chunkNav.classList.remove('hidden');
      } else {
        sBtn.className = 'px-2 py-0.5 rounded bg-emerald-500/25 text-emerald-200 font-medium cursor-pointer transition';
        iBtn.className = 'px-2 py-0.5 rounded text-slate-400 hover:text-slate-200 cursor-pointer transition';
        chunkNav.classList.add('hidden');
        state.chunkX = 0; state.chunkY = 0;
      }
      document.getElementById('chunkCoordLabel').textContent = `(${state.chunkX},${state.chunkY})`;
      evaluateAndRender();
    }

    function moveChunk(dx, dy) {
      state.chunkX += dx;
      state.chunkY += dy;
      document.getElementById('chunkCoordLabel').textContent = `(${state.chunkX},${state.chunkY})`;
      evaluateAndRender();
    }

    function initApp() {
      try {
        const bs = parseFloat(localStorage.getItem('hexgen_best_single'));
        if (!Number.isNaN(bs)) state.bestSingleScore = bs;
        const bi = parseFloat(localStorage.getItem('hexgen_best_inf'));
        if (!Number.isNaN(bi)) state.bestInfiniteScore = bi;
      } catch {}
      try {
        const saved = parseInt(localStorage.getItem('hexgen_max_level') || '0', 10);
        if (!Number.isNaN(saved)) state.maxUnlockedLevel = Math.max(0, Math.min(LEVELS.length - 1, saved));
      } catch {}
      syncSeedFromInput();
      switchGameMode('level');

      // Multi-touch pan & pinch-zoom on Graph Stage
      const stage = document.getElementById('graphStage');
      const activePointers = new Map();
      let lastPinchDist = null;
      let panStart = null;

      stage.addEventListener('pointerdown', (e) => {
        if (e.target !== stage && e.target.id !== 'graphWorld' && e.target.id !== 'nodesLayer') return;
        stage.setPointerCapture(e.pointerId);
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        state.pendingPort = null;

        if (activePointers.size === 1) {
          panStart = { x: e.clientX, y: e.clientY, ox: state.panX, oy: state.panY };
          lastPinchDist = null;
        } else if (activePointers.size === 2) {
          const pts = Array.from(activePointers.values());
          lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        }
      });

      stage.addEventListener('pointermove', (e) => {
        if (!activePointers.has(e.pointerId)) return;
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (activePointers.size === 1 && panStart) {
          state.panX = panStart.ox + (e.clientX - panStart.x);
          state.panY = panStart.oy + (e.clientY - panStart.y);
          updateTransform();
        } else if (activePointers.size === 2) {
          const pts = Array.from(activePointers.values());
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          if (lastPinchDist && dist > 10) {
            const rect = stage.getBoundingClientRect();
            const cx = (pts[0].x + pts[1].x) / 2 - rect.left;
            const cy = (pts[0].y + pts[1].y) / 2 - rect.top;
            setZoom(state.zoom * (dist / lastPinchDist), cx, cy);
          }
          lastPinchDist = dist;
        }
      });

      const endPointer = (e) => {
        activePointers.delete(e.pointerId);
        if (activePointers.size < 2) lastPinchDist = null;
        if (activePointers.size === 1) {
          const rem = Array.from(activePointers.values())[0];
          panStart = { x: rem.x, y: rem.y, ox: state.panX, oy: state.panY };
        } else if (activePointers.size === 0) {
          panStart = null;
        }
      };
      stage.addEventListener('pointerup', endPointer);
      stage.addEventListener('pointercancel', endPointer);

      // Mouse wheel zoom
      stage.addEventListener('wheel', (e) => {
        e.preventDefault();
        const rect = stage.getBoundingClientRect();
        const factor = e.deltaY < 0 ? 1.1 : 0.9;
        setZoom(state.zoom * factor, e.clientX - rect.left, e.clientY - rect.top);
      }, { passive: false });

      document.getElementById('zoomInBtn').addEventListener('click', () => setZoom(state.zoom + 0.15));
      document.getElementById('zoomOutBtn').addEventListener('click', () => setZoom(state.zoom - 0.15));
      document.getElementById('resetViewBtn').addEventListener('click', () => {
        if (typeof data.profile === 'string' && ['p1_2d', 'p2_3d_surface', 'p3_side', 'p4_3d_voxel'].includes(data.profile)) {
          document.getElementById('pipelineSelect').value = data.profile;
          switchPipeline(data.profile, false);
        }
        resetCanvasView();
        renderWires();
      });

      // Drawer controls
      document.getElementById('drawerPaletteBtn').addEventListener('click', openDrawer);
      document.getElementById('closeDrawerBtn').addEventListener('click', closeDrawer);
      document.getElementById('drawerBackdrop').addEventListener('click', closeDrawer);

      document.getElementById('seedInput').addEventListener('input', (e) => {
        state.seedInputStr = e.target.value;
        syncSeedFromInput();
        evaluateAndRender();
      });

      document.getElementById('randomSeedBtn').addEventListener('click', () => {
        const pick = FUN_INPUTS[Math.floor(Math.random() * FUN_INPUTS.length)];
        const suffix = '#' + Math.floor(Math.random() * 999);
        state.seedInputStr = pick + suffix;
        document.getElementById('seedInput').value = state.seedInputStr;
        syncSeedFromInput();
        evaluateAndRender();
      });

      document.getElementById('resSelect').addEventListener('change', (e) => {
        state.resolution = Number(e.target.value);
        evaluateAndRender();
      });

      document.getElementById('viewModeSelect').addEventListener('change', (e) => {
        state.viewMode = e.target.value;
        if (state.lastResult) renderWorldCanvas(state.lastResult.size, state.lastResult.out);
      });

      document.getElementById('presetSelect').addEventListener('change', (e) => {
        loadPreset(e.target.value);
      });

      // Map Zoom/Pan + Unified Pointer Pixel Probe (supports up to 8x local detail inspection)
      const worldWrap = document.getElementById('worldCanvasWrap');
      const worldCanvas = document.getElementById('worldCanvas');

      function applyMapTransform() {
        const w = worldWrap.clientWidth || 256;
        const h = worldWrap.clientHeight || 256;
        const minX = w * (1 - state.mapZoom);
        const minY = h * (1 - state.mapZoom);
        state.mapPanX = Math.max(minX, Math.min(0, state.mapPanX));
        state.mapPanY = Math.max(minY, Math.min(0, state.mapPanY));
        worldCanvas.style.transform = `translate(${state.mapPanX}px, ${state.mapPanY}px) scale(${state.mapZoom})`;
        document.getElementById('mapZoomLabel').textContent = `${state.mapZoom.toFixed(1)}×`;
      }

      function setMapZoom(newZoom, pivotX, pivotY) {
        const clamped = Math.max(1, Math.min(8, newZoom));
        const w = worldWrap.clientWidth || 256;
        const h = worldWrap.clientHeight || 256;
        const px = pivotX !== undefined ? pivotX : w / 2;
        const py = pivotY !== undefined ? pivotY : h / 2;
        const ratio = clamped / state.mapZoom;
        state.mapPanX = px - (px - state.mapPanX) * ratio;
        state.mapPanY = py - (py - state.mapPanY) * ratio;
        state.mapZoom = clamped;
        if (clamped === 1) { state.mapPanX = 0; state.mapPanY = 0; }
        applyMapTransform();
      }

      const updateProbeAt = (clientX, clientY) => {
        const r = worldCanvas.getBoundingClientRect();
        const res = state.lastResult;
        if (!res || !res.out) return;
        if (res.out.sideGrid) {
          const g = res.out.sideGrid;
          const x = Math.max(0, Math.min(g.w - 1, Math.floor(((clientX - r.left) / r.width) * g.w)));
          const y = Math.max(0, Math.min(g.h - 1, Math.floor(((clientY - r.top) / r.height) * g.h)));
          const t = g.tiles[y * g.w + x];
          const names = { 0:'空气', 1:'实心砖块', 2:'单向跳台', 3:'梯子/藤蔓', 4:'尖刺陷阱', 5:'能力锁门', 6:'钥匙道具' };
          document.getElementById('probeCoord').textContent = `(${x}, ${y})`;
          document.getElementById('probeHeight').textContent = '--';
          document.getElementById('probeMoisture').textContent = '--';
          document.getElementById('probeTemp').textContent = '--';
          document.getElementById('probeBiome').textContent = names[t] || '砖块';
          document.getElementById('probeResource').textContent = (x===g.spawn.x&&y===g.spawn.y)?'起点 Spawn':((x===g.boss.x&&y===g.boss.y)?'Boss 终点':'--');
          return;
        }
        if (!res.out.height) return;
        const N = res.size;
        const x = Math.max(0, Math.min(N - 1, Math.floor(((clientX - r.left) / r.width) * N)));
        const y = Math.max(0, Math.min(N - 1, Math.floor(((clientY - r.top) / r.height) * N)));
        const i = y * N + x;
        document.getElementById('probeCoord').textContent = `(${x}, ${y})`;
        document.getElementById('probeHeight').textContent = res.out.height[i].toFixed(3);
        document.getElementById('probeMoisture').textContent = res.out.moisture ? res.out.moisture[i].toFixed(2) : '0.50';
        document.getElementById('probeTemp').textContent = res.out.temp ? res.out.temp[i].toFixed(2) : '0.50';
        const bid = res.out.biome ? res.out.biome[i] : 0;
        document.getElementById('probeBiome').textContent = BIOMES[bid]?.name || '--';
        let resText = '--';
        if (res.out.scatter && res.out.scatter.length) {
          const nx = x / (N - 1), ny = y / (N - 1);
          const hit = res.out.scatter.find(pt => Math.hypot(pt.x - nx, pt.y - ny) <= (pt.radius || 0.035));
          if (hit) {
            const tag = hit.inWater ? '水域·0.8×' : '';
            if (hit.kind === 'ore_pool') resText = `${tag ? '海底矿脉' : '矿物/经济'} (储量 ${hit.reserve})`;
            else if (hit.kind === 'wood') resText = `木材/建材 (储量 ${hit.reserve})`;
            else if (hit.kind === 'meat') resText = `${tag ? '水域渔猎' : '肉类/食物'} (储量 ${hit.reserve})`;
            else if (hit.reserve !== undefined) resText = `${hit.kind} (储量 ${hit.reserve})`;
            else resText = hit.kind;
          }
        }
        document.getElementById('probeResource').textContent = resText;
      };

      const mapPointers = new Map();
      let mapLastPinch = null;
      let mapPanStart = null;

      worldWrap.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button')) return;
        worldWrap.setPointerCapture(e.pointerId);
        mapPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        updateProbeAt(e.clientX, e.clientY);
        if (mapPointers.size === 1) {
          mapPanStart = { x: e.clientX, y: e.clientY, ox: state.mapPanX, oy: state.mapPanY };
          mapLastPinch = null;
        } else if (mapPointers.size === 2) {
          const pts = Array.from(mapPointers.values());
          mapLastPinch = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        }
      });

      worldWrap.addEventListener('pointermove', (e) => {
        updateProbeAt(e.clientX, e.clientY);
        if (!mapPointers.has(e.pointerId)) return;
        mapPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (mapPointers.size === 1 && mapPanStart && state.mapZoom > 1) {
          state.mapPanX = mapPanStart.ox + (e.clientX - mapPanStart.x);
          state.mapPanY = mapPanStart.oy + (e.clientY - mapPanStart.y);
          applyMapTransform();
        } else if (mapPointers.size === 2) {
          const pts = Array.from(mapPointers.values());
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          if (mapLastPinch && dist > 8) {
            const rect = worldWrap.getBoundingClientRect();
            const cx = (pts[0].x + pts[1].x) / 2 - rect.left;
            const cy = (pts[0].y + pts[1].y) / 2 - rect.top;
            setMapZoom(state.mapZoom * (dist / mapLastPinch), cx, cy);
          }
          mapLastPinch = dist;
        }
      });

      const endMapPointer = (e) => {
        mapPointers.delete(e.pointerId);
        if (mapPointers.size < 2) mapLastPinch = null;
        if (mapPointers.size === 1) {
          const rem = Array.from(mapPointers.values())[0];
          mapPanStart = { x: rem.x, y: rem.y, ox: state.mapPanX, oy: state.mapPanY };
        } else if (mapPointers.size === 0) {
          mapPanStart = null;
        }
      };
      worldWrap.addEventListener('pointerup', endMapPointer);
      worldWrap.addEventListener('pointercancel', endMapPointer);

      worldWrap.addEventListener('wheel', (e) => {
        e.preventDefault();
        const rect = worldWrap.getBoundingClientRect();
        const factor = e.deltaY < 0 ? 1.25 : 0.8;
        setMapZoom(state.mapZoom * factor, e.clientX - rect.left, e.clientY - rect.top);
      }, { passive: false });

      document.getElementById('mapZoomInBtn').addEventListener('click', () => setMapZoom(state.mapZoom * 1.5));
      document.getElementById('mapZoomOutBtn').addEventListener('click', () => setMapZoom(state.mapZoom / 1.5));
      document.getElementById('mapZoomResetBtn').addEventListener('click', () => setMapZoom(1));

      // PiP mini-preview click -> jump to Viewport tab
      document.getElementById('pipPreviewBtn').addEventListener('click', () => switchMobileTab('viewport'));

      // Onboarding Banner
      document.getElementById('guideToggleBtn').addEventListener('click', () => {
        state.guideOpen = !state.guideOpen;
        renderGuideBanner();
      });
      document.getElementById('guideCloseBtn').addEventListener('click', () => {
        state.guideOpen = false; renderGuideBanner();
      });
      document.getElementById('guidePrevBtn').addEventListener('click', () => {
        state.guideStep = Math.max(0, state.guideStep - 1); renderGuideBanner();
      });
      document.getElementById('guideNextBtn').addEventListener('click', () => {
        state.guideStep = Math.min(GUIDE_STEPS.length - 1, state.guideStep + 1); renderGuideBanner();
      });

      // Phase 2: 3D Surface Viewport Controls
      document.getElementById('threeExagSlider').addEventListener('input', (e) => {
        threeExag = Number(e.target.value);
        document.getElementById('threeExagVal').textContent = `${threeExag.toFixed(1)}×`;
        if (state.lastResult) render3DSurface(state.lastResult.size, state.lastResult.out);
      });
      document.getElementById('voxelSliceSlider').addEventListener('input', (e) => {
        voxelSliceY = Number(e.target.value);
        document.getElementById('voxelSliceVal').textContent = String(voxelSliceY);
        if (state.lastResult) render3DVoxels(state.lastResult.out);
      });
      document.getElementById('threeResetCamBtn').addEventListener('click', () => {
        orbitState = { theta: 0.78, phi: 0.92, radius: 13.5 };
        if (threeCtx) threeCtx.updateCam();
      });

      // Allow mouse wheel horizontal scroll on topHeader when in compact single-row overflow mode
      const topHeader = document.getElementById('topHeader');
      if (topHeader) {
        topHeader.addEventListener('wheel', (e) => {
          if (topHeader.scrollWidth > topHeader.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            e.preventDefault();
            topHeader.scrollLeft += e.deltaY;
          }
        }, { passive: false });
      }

      // Pipeline Selector & Quality Gate Controls
      document.getElementById('pipelineSelect').addEventListener('change', (e) => {
        switchPipeline(e.target.value, true);
      });
      document.getElementById('qualityGateBtn').addEventListener('click', runQualityGateRejectionSampling);

      // Mode, Free Scope & Chunk Navigator Controls
      document.getElementById('scopeSingleBtn').addEventListener('click', () => switchFreeScope('single'));
      document.getElementById('scopeInfiniteBtn').addEventListener('click', () => switchFreeScope('infinite'));
      document.getElementById('chunkLeftBtn').addEventListener('click', () => moveChunk(-1, 0));
      document.getElementById('chunkRightBtn').addEventListener('click', () => moveChunk(1, 0));
      document.getElementById('chunkUpBtn').addEventListener('click', () => moveChunk(0, -1));
      document.getElementById('chunkDownBtn').addEventListener('click', () => moveChunk(0, 1));
      document.getElementById('chunkHomeBtn').addEventListener('click', () => {
        state.chunkX = 0; state.chunkY = 0; moveChunk(0, 0);
      });

      // Mode & Level Controls
      document.getElementById('levelTipBtn').addEventListener('click', () => {
        document.getElementById('levelTipBox').classList.toggle('hidden');
      });
      document.getElementById('modeFreeBtn').addEventListener('click', () => switchGameMode('free'));
      document.getElementById('modeLevelBtn').addEventListener('click', () => switchGameMode('level'));
      document.getElementById('levelSelect').addEventListener('change', (e) => {
        loadLevel(Number(e.target.value));
      });
      document.getElementById('nextLevelBtn').addEventListener('click', () => {
        if (state.currentLevelIndex < LEVELS.length - 1) {
          document.getElementById('batchModal').classList.add('hidden');
          loadLevel(state.currentLevelIndex + 1);
          renderLevelSelect();
        }
      });

      // 100-Seed Batch Evaluation Modal
      document.getElementById('evalBatchBtn').addEventListener('click', runBatch100Evaluation);
      document.getElementById('closeBatchBtn').addEventListener('click', () => {
        document.getElementById('batchModal').classList.add('hidden');
      });
      document.getElementById('loadBestSeedBtn').addEventListener('click', () => {
        if (!batchBestInput) return;
        state.seedInputStr = batchBestInput;
        document.getElementById('seedInput').value = batchBestInput;
        syncSeedFromInput();
        evaluateAndRender();
        document.getElementById('batchModal').classList.add('hidden');
      });
      document.getElementById('loadWorstSeedBtn').addEventListener('click', () => {
        if (!batchWorstInput) return;
        state.seedInputStr = batchWorstInput;
        document.getElementById('seedInput').value = batchWorstInput;
        syncSeedFromInput();
        evaluateAndRender();
        document.getElementById('batchModal').classList.add('hidden');
      });

      // Import Blueprint Modal & Logic
      function importBlueprintFromJson(rawText) {
        const errBox = document.getElementById('importError');
        errBox.classList.add('hidden');
        let data;
        try {
          data = JSON.parse(rawText);
        } catch {
          errBox.textContent = 'JSON 格式无效，请检查是否完整复制了配方文本。';
          errBox.classList.remove('hidden');
          return false;
        }
        if (!data || !Array.isArray(data.n) || !Array.isArray(data.w) || data.n.length === 0) {
          errBox.textContent = '配方结构缺失：必须包含非空节点数组 n 与连线数组 w。';
          errBox.classList.remove('hidden');
          return false;
        }

        const parsedNodes = [];
        let maxId = 0;
        for (let idx = 0; idx < data.n.length; idx++) {
          const item = data.n[idx];
          if (!item || !OP_DEFS[item.t]) {
            errBox.textContent = `包含未识别的算子类型：${item?.t || '未知'}`;
            errBox.classList.remove('hidden');
            return false;
          }
          const nid = Number(item.i) || (idx + 1);
          if (nid > maxId) maxId = nid;
          const def = OP_DEFS[item.t];
          const params = {};
          def.params.forEach(pm => {
            params[pm.key] = (item.p && item.p[pm.key] !== undefined) ? item.p[pm.key] : pm.default;
          });
          parsedNodes.push({
            id: nid,
            type: item.t,
            x: typeof item.x === 'number' ? item.x : 40 + (idx % 4) * 240,
            y: typeof item.y === 'number' ? item.y : 40 + Math.floor(idx / 4) * 200,
            params
          });
        }

        const nodeIds = new Set(parsedNodes.map(n => n.id));
        const parsedWires = [];
        for (const w of data.w) {
          if (Array.isArray(w) && w.length === 4 && nodeIds.has(w[0]) && nodeIds.has(w[2])) {
            parsedWires.push({ fromNode: w[0], fromPort: String(w[1]), toNode: w[2], toPort: String(w[3]) });
          }
        }

        state.nodes = parsedNodes;
        state.wires = parsedWires;
        state.nextNodeId = maxId + 1;
        state.pendingPort = null;
        state.selectedNodeId = null;

        if (typeof data.in === 'string' && data.in.length > 0) {
          state.seedInputStr = data.in;
          document.getElementById('seedInput').value = data.in;
          syncSeedFromInput();
        } else if (typeof data.s === 'string' && data.s.length > 0) {
          state.seedInputStr = data.s;
          document.getElementById('seedInput').value = data.s;
          state.hexSeed = parseHexSeed(data.s).clean;
          const disp = document.getElementById('hexHashDisplay');
          if (disp) disp.textContent = state.hexSeed;
        }
        if (typeof data.r === 'number' && [64, 128, 256, 512, 1024, 2048].includes(data.r)) {
          state.resolution = data.r;
          document.getElementById('resSelect').value = String(data.r);
        }

        resetCanvasView();
        renderGraphDOM();
        evaluateAndRender();
        return true;
      }

      document.getElementById('importBtn').addEventListener('click', () => {
        document.getElementById('importError').classList.add('hidden');
        document.getElementById('importFileName').textContent = '未选择文件（可直接下方粘贴）';
        document.getElementById('importModal').classList.remove('hidden');
      });
      document.getElementById('closeImportBtn').addEventListener('click', () => {
        document.getElementById('importModal').classList.add('hidden');
      });
      document.getElementById('cancelImportBtn').addEventListener('click', () => {
        document.getElementById('importModal').classList.add('hidden');
      });
      document.getElementById('importFileInput').addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        document.getElementById('importFileName').textContent = file.name;
        const reader = new FileReader();
        reader.onload = () => {
          document.getElementById('importJsonArea').value = String(reader.result || '');
        };
        reader.readAsText(file);
      });
      document.getElementById('confirmImportBtn').addEventListener('click', () => {
        const txt = document.getElementById('importJsonArea').value.trim();
        if (importBlueprintFromJson(txt)) {
          document.getElementById('importModal').classList.add('hidden');
        }
      });

      // Export Modal
      document.getElementById('exportBtn').addEventListener('click', () => {
        const { codeBytes, graphBytes, recipe } = computeRealBytes();
        document.getElementById('modalCodeBytes').textContent = `${codeBytes} B`;
        document.getElementById('modalGraphBytes').textContent = `${graphBytes} B`;
        document.getElementById('exportJsonArea').value = JSON.stringify(recipe, null, 2);
        document.getElementById('copyStatus').textContent = '';
        document.getElementById('exportModal').classList.remove('hidden');
      });
      document.getElementById('closeModalBtn').addEventListener('click', () => {
        document.getElementById('exportModal').classList.add('hidden');
      });
      document.getElementById('copyJsonBtn').addEventListener('click', () => {
        const ta = document.getElementById('exportJsonArea');
        ta.select();
        try {
          if (navigator.clipboard) navigator.clipboard.writeText(ta.value);
          else document.execCommand('copy');
          document.getElementById('copyStatus').textContent = '已复制配方 JSON！';
        } catch {
          document.getElementById('copyStatus').textContent = '请手动 Ctrl+C 复制';
        }
      });
      document.getElementById('downloadPngBtn').addEventListener('click', () => {
        const expRes = Number(document.getElementById('exportResSelect').value) || 512;
        const expLayerRaw = document.getElementById('exportLayerSelect').value;
        const expMode = expLayerRaw === 'current' ? state.viewMode : expLayerRaw;
        const statusEl = document.getElementById('exportPngStatus');
        const btn = document.getElementById('downloadPngBtn');
        btn.disabled = true;
        statusEl.textContent = `正在生成 ${expRes}×${expRes} 地图...`;

        setTimeout(() => {
          try {
            const t0 = performance.now();
            const isInfExp = (state.mode === 'free' && state.freeScope === 'infinite');
            const out = evaluateGraphWithHex(expRes, state.hexSeed, isInfExp ? state.chunkX : 0, isInfExp ? state.chunkY : 0, isInfExp);
            const offscreen = document.createElement('canvas');
            renderWorldToCanvas(offscreen, expRes, out, expMode);
            offscreen.toBlob((blob) => {
              if (blob) {
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.download = `hexgen_${state.hexSeed}_${expRes}x${expRes}_${expMode}.png`;
                link.href = url;
                link.click();
                setTimeout(() => URL.revokeObjectURL(url), 5000);
                const dt = Math.round(performance.now() - t0);
                statusEl.textContent = `已导出 ${expRes}×${expRes} PNG（耗时 ${dt} ms）`;
              } else {
                statusEl.textContent = '导出失败：浏览器无法生成图像';
              }
              btn.disabled = false;
            }, 'image/png');
          } catch {
            statusEl.textContent = '导出出错，请尝试降低分辨率';
            btn.disabled = false;
          }
        }, 20);
      });

      // Mobile Tabs
      document.getElementById('tabPaletteBtn').addEventListener('click', () => switchMobileTab('palette'));
      document.getElementById('tabGraphBtn').addEventListener('click', () => switchMobileTab('graph'));
      document.getElementById('tabViewportBtn').addEventListener('click', () => switchMobileTab('viewport'));

      // Orientation & Resize adaptation
      const handleLayoutChange = () => {
        closeDrawer();
        const isDesktop = window.innerWidth >= 1024;
        const isLandscape = window.innerWidth > window.innerHeight;
        if (!isDesktop && isLandscape) {
          // Ensure centerPanel is visible in landscape split mode
          document.getElementById('centerPanel').classList.remove('hidden');
          document.getElementById('centerPanel').classList.add('flex');
        }
        requestAnimationFrame(renderWires);
      };
      window.addEventListener('resize', handleLayoutChange);
      window.addEventListener('orientationchange', handleLayoutChange);
    }

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
