import type { RngAPI } from './card-sdk';


function hashSeed(seed: number | string): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return seed >>> 0;
  }
  const str = String(seed);
  let h = 2166136261 >>> 0; // FNV-1a 初始偏移
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}


export function createRngAPI(initialSeed: number | string = Date.now()): RngAPI {
  let state = hashSeed(initialSeed);


  const nextFloat = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };


  return {
    setSeed(seed: number | string): void {
      state = hashSeed(seed);
    },
    float(): number {
      return nextFloat();
    },
    int(min: number, max: number): number {
      const lo = Math.ceil(Math.min(min, max));
      const hi = Math.floor(Math.max(min, max));
      return Math.floor(nextFloat() * (hi - lo + 1)) + lo;
    },
    chance(probability: number): boolean {
      if (probability <= 0) return false;
      if (probability >= 1) return true;
      return nextFloat() < probability;
    },
    pick<T>(list: readonly T[]): T {
      if (list.length === 0) {
        throw new Error('[VNES_CP] rng.pick() 不能传入空数组');
      }
      return list[Math.floor(nextFloat() * list.length)];
    },
  };
}