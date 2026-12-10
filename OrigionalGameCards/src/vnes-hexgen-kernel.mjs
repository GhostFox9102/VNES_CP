// Auto-extracted pure-math kernel from HexGenEditor/src/main.js (Zero DOM / Zero Three.js)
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

    function extractHexSlice(hexClean, startNibble, lenNibbles = 2) {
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

    function withDefaultParams(params, paramDefs) {
      const merged = {};
      for (const def of paramDefs || []) {
        if (def && def.key !== undefined && def.default !== undefined) merged[def.key] = def.default;
      }
      return Object.assign(merged, params || {});
    }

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


export {
  hashStringToHex64,
  parseHexSeed,
  extractHexSlice,
  splitMix32,
  hash2D,
  valueNoise2D,
  hash3D,
  valueNoise3D,
  BIOMES,
  OP_DEFS,
  topoSort,
  runNav3DCheck,
  runJumpCheckBFS,
  scoreSingleWorld,
};

export function evaluateHexGenBlueprint(bp, opts = {}) {
  const evalSize = opts.size || bp.r || 128;
  const cx = opts.cx || 0;
  const cy = opts.cy || 0;
  const useMargin = Boolean(opts.useMargin);
  const maxRetries = Math.max(0, opts.maxRetries ?? 8);
  const baseInput = opts.seed !== undefined ? String(opts.seed) : (bp.in || bp.s || 'VNES_CP');
  const profile = bp.profile || 'P1';

  const nodes = (bp.n || []).map((item) => ({
    id: item.i,
    type: item.t,
    params: item.p || {},
  }));
  const wires = (bp.w || []).map(([fromNode, fromPort, toNode, toPort]) => ({
    fromNode,
    fromPort,
    toNode,
    toPort,
  }));

  const order = topoSort(nodes, wires);
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const pad = useMargin ? Math.max(4, Math.min(12, Math.round(evalSize / 8))) : 0;

  let finalOut = null;
  let finalHex = bp.s || hashStringToHex64(baseInput);

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const trySeedStr = attempt === 0 ? baseInput : `${baseInput}#${attempt}`;
    finalHex = (attempt === 0 && !opts.seed && bp.s) ? bp.s : hashStringToHex64(trySeedStr);
    const ctx = { hexClean: finalHex, size: evalSize + pad * 2, baseSize: evalSize, pad, cx, cy };
    const results = new Map();

    for (const nid of order) {
      const node = nodeMap.get(nid);
      const def = OP_DEFS[node.type];
      if (!def) continue;
      const inp = {};
      for (const w of wires) {
        if (w.toNode === nid) {
          const srcOut = results.get(w.fromNode);
          if (srcOut && srcOut[w.fromPort] !== undefined) {
            inp[w.toPort] = srcOut[w.fromPort];
          }
        }
      }
      // 先套上算子自己声明的默认值，再覆盖蓝图里显式给出的参数；否则省略参数时 Number(undefined) 会得到 NaN
      results.set(nid, def.eval(ctx, withDefaultParams(node.params, def.params), inp));
    }

    const outNode =
      nodes.find((n) => n.type === 'SideOutput') ||
      nodes.find((n) => n.type === 'VoxelOutput') ||
      nodes.find((n) => n.type === 'WorldOutput');
    finalOut = outNode ? results.get(outNode.id) : null;
    if (outNode && !finalOut && !order.includes(outNode.id)) {
      const stuck = nodes.filter((n) => !order.includes(n.id)).map((n) => n.id);
      throw new Error(`[VNES_CP HexGen] 蓝图存在循环连线，输出节点无法求值（涉及节点: ${stuck.join(', ')}）`);
    }
    if (!finalOut) break;

    let passed = true;
    if (finalOut.sideGrid) {
      const jc = runJumpCheckBFS(finalOut.sideGrid);
      passed = Boolean(jc && jc.pass);
    } else if (finalOut.voxelField) {
      const n3 = runNav3DCheck(finalOut.voxelField, finalOut.iso ?? 0.35);
      passed = Boolean(n3 && n3.pass);
    } else if (finalOut.height && finalOut.biome) {
      const sc = scoreSingleWorld(evalSize, finalOut);
      passed = sc.total >= 40;
    }

    if (passed || attempt === maxRetries) break;
  }

  return { profile, size: evalSize, hexSeed: finalHex, out: finalOut };
}
