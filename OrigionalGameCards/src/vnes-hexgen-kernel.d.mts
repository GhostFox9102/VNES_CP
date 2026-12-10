// vnes-hexgen-kernel.mjs 的类型声明（内核本身是纯 JS）
import type { HexGenEvalOptions, HexGenPipeline, HexGenScatterItem, HexGenSideGrid } from './card-sdk';


export interface HexGenField3D {
  w: number;
  h: number;
  d: number;
  data: Float32Array;
}


export interface HexGenWorldOutput {
  height?: Float32Array;
  biome?: Uint8Array;
  moisture?: Float32Array;
  temp?: Float32Array;
  river?: Float32Array;
  road?: Float32Array;
  scatter?: HexGenScatterItem[];
  voxelField?: HexGenField3D;
  iso?: number;
  sideGrid?: HexGenSideGrid;
}


export interface HexGenQualityResult {
  pass: boolean;
  score: number;
  reason: string;
}


export interface HexGenEvalResult {
  profile: HexGenPipeline;
  size: number;
  hexSeed: string;
  out: HexGenWorldOutput | null;
}


export interface HexGenBlueprintLike {
  profile?: string;
  in?: string;
  s?: string;
  r?: number;
  n?: unknown[];
  w?: unknown[];
}


export function hashStringToHex64(str: string): string;
export function parseHexSeed(hexStr: string): { clean: string; hi: number; lo: number };
export function extractHexSlice(hexClean: string, startNibble: number, lenNibbles?: number): { seed: number; scalar: number };
export function splitMix32(a: number): number;
export function hash2D(seed: number, ix: number, iy: number): number;
export function valueNoise2D(seed: number, x: number, y: number): number;
export function hash3D(seed: number, ix: number, iy: number, iz: number): number;
export function valueNoise3D(seed: number, x: number, y: number, z: number): number;
export const BIOMES: ReadonlyArray<{ id: number; name: string; color: number[]; isLand: boolean }>;
export const OP_DEFS: Record<string, unknown>;
export function topoSort(nodes: ReadonlyArray<{ id: number }>, wires: ReadonlyArray<{ fromNode: number; toNode: number }>): number[];
export function runNav3DCheck(voxelField: unknown, iso?: number): HexGenQualityResult;
export function runJumpCheckBFS(grid: unknown): HexGenQualityResult;
export function scoreSingleWorld(size: number, worldOut: unknown): { total: number; land: number; conn: number; topo: number; biome: number };
export function evaluateHexGenBlueprint(bp: HexGenBlueprintLike, opts?: HexGenEvalOptions): HexGenEvalResult;