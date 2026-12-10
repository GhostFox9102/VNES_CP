import type {
  BlendMode,
  GfxAPI,
  Gfx3DAPI,
  MeshData,
  MeshDrawOptions,
  MeshId,
  ShaderAPI,
  ShaderId,
  SpriteAPI,
  SpriteDrawOptions,
  TargetId,
  TextDrawOptions,
  TextureId,
  UniformValue,
} from './card-sdk';
import type { UnpackedCard } from './vnes-loader';

export interface RendererController {
  gfx: GfxAPI;
  gfx3d: Gfx3DAPI;
  sprite: SpriteAPI;
  shader: ShaderAPI;
  beginFrame(elapsedSec: number): void;
  endFrame(): void;
  dispose(): void;
}

const MAX_VERTICES = 16384;
const FLOATS_PER_VERTEX = 8; // x, y, u, v, r, g, b, a

const VS_3D = `#version 300 es
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_normal;
layout(location = 2) in vec3 a_color;
layout(location = 3) in vec2 a_uv;

uniform mat4 u_mvp;
uniform mat4 u_model;

out vec3 v_worldNormal;
out vec3 v_color;
out vec2 v_uv;

void main() {
  v_worldNormal = mat3(u_model) * a_normal;
  v_color = a_color;
  v_uv = a_uv;
  gl_Position = u_mvp * vec4(a_pos, 1.0);
}`;

const FS_3D = `#version 300 es
precision mediump float;
in vec3 v_worldNormal;
in vec3 v_color;
in vec2 v_uv;

uniform vec3 u_lightDir;
uniform float u_ambient;
uniform vec3 u_lightColor;
uniform vec4 u_tint;
uniform float u_hasTex;
uniform sampler2D u_texture;

out vec4 fragColor;

void main() {
  vec3 n = normalize(v_worldNormal);
  vec3 l = normalize(u_lightDir);
  float diff = max(dot(n, l), 0.0);
  vec3 lightFactor = vec3(u_ambient) + diff * u_lightColor;
  vec4 base = vec4(v_color, 1.0);
  if (u_hasTex > 0.5) {
    base *= texture(u_texture, v_uv);
  }
  base *= u_tint;
  fragColor = vec4(base.rgb * lightFactor, base.a);
}`;

function mat4Multiply(out: Float32Array, a: Float32Array, b: Float32Array): Float32Array {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

function mat4Perspective(out: Float32Array, fovRad: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1.0 / Math.tan(fovRad / 2);
  const nf = 1 / (near - far);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = (2 * far * near) * nf;
  return out;
}

function mat4LookAt(out: Float32Array, eye: [number, number, number], target: [number, number, number], up: [number, number, number]): Float32Array {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz);
  if (len > 0.00001) { zx /= len; zy /= len; zz /= len; } else { zz = 1; }
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz);
  if (len > 0.00001) { xx /= len; xy /= len; xz /= len; } else { xx = 1; }
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

function mat4ModelTRS(out: Float32Array, t: [number, number, number], r: [number, number, number], s: [number, number, number]): Float32Array {
  const cx = Math.cos(r[0]), sx = Math.sin(r[0]);
  const cy = Math.cos(r[1]), sy = Math.sin(r[1]);
  const cz = Math.cos(r[2]), sz = Math.sin(r[2]);
  out[0] = (cy * cz) * s[0];
  out[1] = (cx * sz + sx * sy * cz) * s[0];
  out[2] = (sx * sz - cx * sy * cz) * s[0];
  out[3] = 0;
  out[4] = (-cy * sz) * s[1];
  out[5] = (cx * cz - sx * sy * sz) * s[1];
  out[6] = (sx * cz + cx * sy * sz) * s[1];
  out[7] = 0;
  out[8] = sy * s[2];
  out[9] = (-sx * cy) * s[2];
  out[10] = (cx * cy) * s[2];
  out[11] = 0;
  out[12] = t[0];
  out[13] = t[1];
  out[14] = t[2];
  out[15] = 1;
  return out;
}
const DEFAULT_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;
layout(location = 2) in vec4 a_color;

uniform mat3 u_matrix;
out vec2 v_uv;
out vec4 v_color;

void main() {
  vec3 p = u_matrix * vec3(a_pos, 1.0);
  gl_Position = vec4(p.xy, 0.0, 1.0);
  v_uv = a_uv;
  v_color = a_color;
}`;

const DEFAULT_FS = `#version 300 es
precision mediump float;
uniform sampler2D u_texture;
in vec2 v_uv;
in vec4 v_color;
out vec4 fragColor;

void main() {
  fragColor = texture(u_texture, v_uv) * v_color;
}`;

const POST_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;
out vec2 v_uv;
out vec4 v_color;

void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
  v_uv = a_uv;
  v_color = vec4(1.0, 1.0, 1.0, 1.0);
}`;

const BUILTIN_POST_SHADERS: Record<'crt' | 'vignette' | 'chromatic' | 'pixelate', string> = {
  crt: `
    vec2 uv = v_uv * 2.0 - 1.0;
    vec2 offset = uv.yx / 5.5;
    uv = uv + uv * offset * offset;
    uv = uv * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
      fragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }
    vec4 col = texture(u_texture, uv);
    float scan = sin(uv.y * u_resolution.y * 3.14159) * 0.08;
    col.rgb -= scan;
    fragColor = col;
  `,
  vignette: `
    vec4 col = texture(u_texture, v_uv);
    float d = distance(v_uv, vec2(0.5));
    col.rgb *= smoothstep(0.85, 0.35, d);
    fragColor = col;
  `,
  chromatic: `
    float amt = 0.0028;
    float r = texture(u_texture, v_uv + vec2(amt, 0.0)).r;
    float g = texture(u_texture, v_uv).g;
    float b = texture(u_texture, v_uv - vec2(amt, 0.0)).b;
    float a = texture(u_texture, v_uv).a;
    fragColor = vec4(r, g, b, a);
  `,
  pixelate: `
    float px = 3.0;
    vec2 stepUv = px / u_resolution;
    vec2 uv = floor(v_uv / stepUv) * stepUv + stepUv * 0.5;
    fragColor = texture(u_texture, uv);
  `,
};

function parseHexColor(hex: string, alpha = 1): [number, number, number, number] {
  let clean = hex.trim().replace('#', '');
  if (clean.length === 3) {
    clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
  }
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return [1, 1, 1, alpha];
  return [
    ((num >> 16) & 0xff) / 255,
    ((num >> 8) & 0xff) / 255,
    (num & 0xff) / 255,
    alpha,
  ];
}

function compileProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = gl.createShader(gl.VERTEX_SHADER)!;
  gl.shaderSource(vs, vsSrc);
  gl.compileShader(vs);
  if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
    throw new Error(`[VNES_CP Shader VS] ${gl.getShaderInfoLog(vs)}`);
  }

  const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
  gl.shaderSource(fs, fsSrc);
  gl.compileShader(fs);
  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
    throw new Error(`[VNES_CP Shader FS] ${gl.getShaderInfoLog(fs)}`);
  }

  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`[VNES_CP Shader Link] ${gl.getProgramInfoLog(prog)}`);
  }
  return prog;
}

export function createWebGL2Renderer(
  canvas: HTMLCanvasElement,
  fsProvider: UnpackedCard['fs'],
  logicalWidth = 640,
  logicalHeight = 360
): RendererController {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!gl) {
    throw new Error('[VNES_CP] 当前设备不支持 WebGL2');
  }

  // 默认批处理着色器与全屏后处理基础着色器
  const defaultProg = compileProgram(gl, DEFAULT_VS, DEFAULT_FS);
  const blitProg = compileProgram(
    gl,
    POST_VS,
    `#version 300 es
    precision mediump float;
    uniform sampler2D u_texture;
    in vec2 v_uv;
    out vec4 fragColor;
    void main() { fragColor = texture(u_texture, v_uv); }`
  );
  const prog3D = compileProgram(gl, VS_3D, FS_3D);

  // 动态批处理 VAO / VBO
  const batchData = new Float32Array(MAX_VERTICES * FLOATS_PER_VERTEX);
  let vertCount = 0;

  const batchVao = gl.createVertexArray()!;
  const batchVbo = gl.createBuffer()!;
  gl.bindVertexArray(batchVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, batchVbo);
  gl.bufferData(gl.ARRAY_BUFFER, batchData.byteLength, gl.DYNAMIC_DRAW);
  const stride = FLOATS_PER_VERTEX * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 8);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16);

  // 全屏后处理 Quad VAO
  const quadVao = gl.createVertexArray()!;
  const quadVbo = gl.createBuffer()!;
  gl.bindVertexArray(quadVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([
      -1, -1, 0, 0, 1, -1, 1, 0, 1, 1, 1, 1,
      -1, -1, 0, 0, 1, 1, 1, 1, -1, 1, 0, 1,
    ]),
    gl.STATIC_DRAW
  );
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
  gl.bindVertexArray(null);

  // 1x1 纯白基础纹理（供几何绘图共用合批）
  const whiteTex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, whiteTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  interface TexRecord {
    glTex: WebGLTexture;
    width: number;
    height: number;
  }
  interface TargetRecord {
    fbo: WebGLFramebuffer;
    glTex: WebGLTexture;
    depthRb?: WebGLRenderbuffer;
    width: number;
    height: number;
  }
  interface ShaderRecord {
    batchProg: WebGLProgram;
    postProg: WebGLProgram;
  }
  interface MeshRecord {
    vao: WebGLVertexArrayObject;
    vbo: WebGLBuffer;
    ibo: WebGLBuffer;
    indexCount: number;
    defaultTexture?: TextureId;
  }

  let nextId = 1;
  const textures = new Map<TextureId, TexRecord>();
  const targets = new Map<TargetId, TargetRecord>();
  const shaders = new Map<ShaderId, ShaderRecord>();
  const builtinPostCache = new Map<string, WebGLProgram>();
  const meshes = new Map<MeshId, MeshRecord>();

  // 创建离屏主画布与 Ping-Pong 后处理缓冲
  const createFbo = (w: number, h: number, withDepth = false): TargetRecord => {
    const glTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, glTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, glTex, 0);
    let depthRb: WebGLRenderbuffer | undefined;
    if (withDepth) {
      depthRb = gl.createRenderbuffer()!;
      gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, glTex, depthRb, width: w, height: h };
  };

  const mainFbo = createFbo(logicalWidth, logicalHeight, true);
  const pingFbo = createFbo(logicalWidth, logicalHeight);
  const pongFbo = createFbo(logicalWidth, logicalHeight);

  // 当前渲染状态
  let currentTex: WebGLTexture = whiteTex;
  let currentTarget: TargetRecord = mainFbo;
  let currentBlend: BlendMode = 'normal';
  let activeShaderId: ShaderId | null = null;
  let activeUniforms: Record<string, UniformValue> | undefined;
  let postEffects: Array<{ effect: ShaderId | 'crt' | 'vignette' | 'chromatic' | 'pixelate'; uniforms?: Record<string, UniformValue> }> = [];
  let elapsedSec = 0;

  let matProj = new Float32Array(16);
  let matView = new Float32Array(16);
  let matVP = new Float32Array(16);
  let lightDir: [number, number, number] = [0.577, 0.577, 0.577];
  let ambientLight = 0.35;
  let lightColor: [number, number, number] = [1, 1, 1];
  mat4Perspective(matProj, (60 * Math.PI) / 180, logicalWidth / logicalHeight, 0.1, 1000);
  mat4LookAt(matView, [0, 3, 5], [0, 0, 0], [0, 1, 0]);
  mat4Multiply(matVP, matProj, matView);

  // 相机矩阵（列主序 3x3，把世界坐标映射到 NDC [-1, 1]）
  let camX = logicalWidth / 2;
  let camY = logicalHeight / 2;
  let camZoom = 1;
  let camRot = 0;
  const matrix = new Float32Array(9);

  const rebuildMatrix = () => {
    const w = currentTarget.width;
    const h = currentTarget.height;
    const sx = (2 / w) * camZoom;
    const sy = (-2 / h) * camZoom; // Y 轴向下，符合 2D 游戏习惯
    const c = Math.cos(-camRot);
    const s = Math.sin(-camRot);

    // T(-camX, -camY) -> R(-camRot) -> S(sx, sy)
    matrix[0] = c * sx;
    matrix[1] = s * sy;
    matrix[2] = 0;
    matrix[3] = -s * sx;
    matrix[4] = c * sy;
    matrix[5] = 0;
    matrix[6] = (-camX * c + camY * s) * sx;
    matrix[7] = (-camX * s - camY * c) * sy;
    matrix[8] = 1;
  };

  const applyUniforms = (prog: WebGLProgram, uniforms?: Record<string, UniformValue>) => {
    const uTime = gl.getUniformLocation(prog, 'u_time');
    if (uTime) gl.uniform1f(uTime, elapsedSec);
    const uRes = gl.getUniformLocation(prog, 'u_resolution');
    if (uRes) gl.uniform2f(uRes, currentTarget.width, currentTarget.height);
    if (!uniforms) return;
    for (const [name, val] of Object.entries(uniforms)) {
      const loc = gl.getUniformLocation(prog, name);
      if (!loc) continue;
      if (typeof val === 'number') gl.uniform1f(loc, val);
      else if (val.length === 2) gl.uniform2f(loc, val[0], val[1]);
      else if (val.length === 3) gl.uniform3f(loc, val[0], val[1], val[2]);
      else if (val.length === 4) gl.uniform4f(loc, val[0], val[1], val[2], val[3]);
    }
  };

  const applyBlendMode = (mode: BlendMode) => {
    gl.enable(gl.BLEND);
    if (mode === 'normal') gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    else if (mode === 'add') gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    else if (mode === 'multiply') gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA);
  };

  const flush = () => {
    if (vertCount === 0) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, currentTarget.fbo);
    gl.viewport(0, 0, currentTarget.width, currentTarget.height);
    applyBlendMode(currentBlend);

    const prog = activeShaderId ? shaders.get(activeShaderId)?.batchProg ?? defaultProg : defaultProg;
    gl.useProgram(prog);
    gl.uniformMatrix3fv(gl.getUniformLocation(prog, 'u_matrix'), false, matrix);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, currentTex);
    gl.uniform1i(gl.getUniformLocation(prog, 'u_texture'), 0);
    applyUniforms(prog, activeUniforms);

    gl.bindVertexArray(batchVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, batchVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, batchData.subarray(0, vertCount * FLOATS_PER_VERTEX));
    gl.drawArrays(gl.TRIANGLES, 0, vertCount);
    vertCount = 0;
  };

  const ensureState = (tex: WebGLTexture, neededVerts: number) => {
    if (currentTex !== tex || vertCount + neededVerts > MAX_VERTICES) {
      flush();
      currentTex = tex;
    }
  };

  const pushVert = (x: number, y: number, u: number, v: number, c: [number, number, number, number]) => {
    const i = vertCount * FLOATS_PER_VERTEX;
    batchData[i] = x;
    batchData[i + 1] = y;
    batchData[i + 2] = u;
    batchData[i + 3] = v;
    batchData[i + 4] = c[0];
    batchData[i + 5] = c[1];
    batchData[i + 6] = c[2];
    batchData[i + 7] = c[3];
    vertCount++;
  };

  const pushQuad = (
    x1: number, y1: number, x2: number, y2: number,
    x3: number, y3: number, x4: number, y4: number,
    u0: number, v0: number, u1: number, v1: number,
    c: [number, number, number, number]
  ) => {
    pushVert(x1, y1, u0, v0, c);
    pushVert(x2, y2, u1, v0, c);
    pushVert(x3, y3, u1, v1, c);
    pushVert(x1, y1, u0, v0, c);
    pushVert(x3, y3, u1, v1, c);
    pushVert(x4, y4, u0, v1, c);
  };

  // 文字光栅化缓存（利用隐藏 2D Canvas 生成纹理并参与 WebGL 合批）
  const textCanvas = document.createElement('canvas');
  const textCtx = textCanvas.getContext('2d')!;
  const textTexCache = new Map<string, { glTex: WebGLTexture; width: number; height: number }>();

  const buildFontStr = (opts?: Pick<TextDrawOptions, 'font' | 'size'>) =>
    opts?.font ? `${opts.size ?? 12}px "${opts.font}", "VNESPixel", sans-serif` : `${opts?.size ?? 12}px "VNESPixel", sans-serif`;

  const getOrCreateTextTex = (text: string, opts?: TextDrawOptions) => {
    const key = JSON.stringify([text, opts?.font, opts?.size, opts?.color, opts?.outlineColor, opts?.outlineWidth]);
    const cached = textTexCache.get(key);
    if (cached) return cached;

    if (textTexCache.size > 256) {
      const oldestKey = textTexCache.keys().next().value!;
      gl.deleteTexture(textTexCache.get(oldestKey)!.glTex);
      textTexCache.delete(oldestKey);
    }

    const size = opts?.size ?? 16;
    const outlineW = opts?.outlineColor ? (opts.outlineWidth ?? 1) : 0;
    const fontStr = buildFontStr(opts);
    textCtx.font = fontStr;
    const metrics = textCtx.measureText(text);
    const w = Math.max(1, Math.ceil(metrics.width + outlineW * 2 + 4));
    const h = Math.max(1, Math.ceil(size * 1.35 + outlineW * 2 + 4));

    textCanvas.width = w;
    textCanvas.height = h;
    textCtx.clearRect(0, 0, w, h);
    textCtx.font = fontStr;
    textCtx.textBaseline = 'middle';
    textCtx.textAlign = 'left';

    const tx = outlineW + 2;
    const ty = h / 2;
    if (opts?.outlineColor && outlineW > 0) {
      textCtx.strokeStyle = opts.outlineColor;
      textCtx.lineWidth = outlineW * 2;
      textCtx.lineJoin = 'round';
      textCtx.strokeText(text, tx, ty);
    }
    textCtx.fillStyle = opts?.color ?? '#ffffff';
    textCtx.fillText(text, tx, ty);

    const glTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, glTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, textCanvas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const rec = { glTex, width: w, height: h };
    textTexCache.set(key, rec);
    return rec;
  };

  rebuildMatrix();

  const loadedFontFaces: FontFace[] = [];
  const gfx: GfxAPI = {
    width: logicalWidth,
    height: logicalHeight,
    clear(colorHex: string) {
      flush();
      const [r, g, b, a] = parseHexColor(colorHex, 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, currentTarget.fbo);
      gl.viewport(0, 0, currentTarget.width, currentTarget.height);
      gl.clearColor(r, g, b, a);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    },
    setCamera(x: number, y: number, zoom = 1, rotationRad = 0) {
      flush();
      camX = x;
      camY = y;
      camZoom = zoom;
      camRot = rotationRad;
      rebuildMatrix();
    },
    resetCamera() {
      flush();
      camX = currentTarget.width / 2;
      camY = currentTarget.height / 2;
      camZoom = 1;
      camRot = 0;
      rebuildMatrix();
    },
    setBlendMode(mode: BlendMode) {
      if (currentBlend === mode) return;
      flush();
      currentBlend = mode;
    },
    fillRect(x, y, w, h, color, alpha = 1) {
      ensureState(whiteTex, 6);
      const c = parseHexColor(color, alpha);
      pushQuad(x, y, x + w, y, x + w, y + h, x, y + h, 0, 0, 1, 1, c);
    },
    strokeRect(x, y, w, h, color, lineWidth = 1, alpha = 1) {
      gfx.fillRect(x, y, w, lineWidth, color, alpha);
      gfx.fillRect(x, y + h - lineWidth, w, lineWidth, color, alpha);
      gfx.fillRect(x, y, lineWidth, h, color, alpha);
      gfx.fillRect(x + w - lineWidth, y, lineWidth, h, color, alpha);
    },
    fillCircle(x, y, r, color, alpha = 1) {
      const segs = Math.max(12, Math.min(48, Math.ceil(r * 1.5)));
      ensureState(whiteTex, segs * 3);
      const c = parseHexColor(color, alpha);
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        pushVert(x, y, 0.5, 0.5, c);
        pushVert(x + Math.cos(a0) * r, y + Math.sin(a0) * r, 0.5, 0.5, c);
        pushVert(x + Math.cos(a1) * r, y + Math.sin(a1) * r, 0.5, 0.5, c);
      }
    },
    strokeCircle(x, y, r, color, lineWidth = 1, alpha = 1) {
      const segs = Math.max(12, Math.min(48, Math.ceil(r * 1.5)));
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        gfx.drawLine(
          x + Math.cos(a0) * r, y + Math.sin(a0) * r,
          x + Math.cos(a1) * r, y + Math.sin(a1) * r,
          color, lineWidth, alpha
        );
      }
    },
    drawLine(x1, y1, x2, y2, color, lineWidth = 1, alpha = 1) {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len < 0.0001) return;
      ensureState(whiteTex, 6);
      const nx = (-dy / len) * (lineWidth * 0.5);
      const ny = (dx / len) * (lineWidth * 0.5);
      const c = parseHexColor(color, alpha);
      pushQuad(
        x1 + nx, y1 + ny,
        x2 + nx, y2 + ny,
        x2 - nx, y2 - ny,
        x1 - nx, y1 - ny,
        0, 0, 1, 1, c
      );
    },
    async loadFont(fontName: string, assetPath: string) {
      const url = fsProvider.getBlobUrl(assetPath);
      const face = new FontFace(fontName, `url(${url})`);
      const loaded = await face.load();
      document.fonts.add(loaded);
      // 记下来，dispose() 时从 document.fonts 注销，避免影响后续卡带和工作台界面
      loadedFontFaces.push(loaded);
      // 之前用回退字体光栅化过的文字缓存作废
      for (const t of textTexCache.values()) gl.deleteTexture(t.glTex);
      textTexCache.clear();
    },
    drawText(text: string, x: number, y: number, opts?: TextDrawOptions) {
      if (!text) return;
      const rec = getOrCreateTextTex(text, opts);
      ensureState(rec.glTex, 6);
      const align = opts?.align ?? 'left';
      const baseline = opts?.baseline ?? 'top';
      const ox = align === 'center' ? rec.width * 0.5 : align === 'right' ? rec.width : 0;
      const oy = baseline === 'middle' ? rec.height * 0.5 : baseline === 'bottom' ? rec.height : 0;
      const dx = x - ox;
      const dy = y - oy;
      const c: [number, number, number, number] = [1, 1, 1, opts?.alpha ?? 1];
      pushQuad(dx, dy, dx + rec.width, dy, dx + rec.width, dy + rec.height, dx, dy + rec.height, 0, 0, 1, 1, c);
    },
    measureText(text: string, opts?: Pick<TextDrawOptions, 'font' | 'size'>) {
      textCtx.font = buildFontStr(opts);
      const m = textCtx.measureText(text);
      return { width: m.width, height: opts?.size ?? 16 };
    },
  };

  const drawRawTexture = (
    glTex: WebGLTexture,
    texW: number,
    texH: number,
    x: number,
    y: number,
    opts?: SpriteDrawOptions,
    flipYOverride = false
  ) => {
    ensureState(glTex, 6);
    const sx = opts?.srcX ?? 0;
    const sy = opts?.srcY ?? 0;
    const sw = opts?.srcW ?? texW;
    const sh = opts?.srcH ?? texH;

    let u0 = sx / texW;
    let v0 = sy / texH;
    let u1 = (sx + sw) / texW;
    let v1 = (sy + sh) / texH;
    if (opts?.flipX) [u0, u1] = [u1, u0];
    if (Boolean(opts?.flipY) !== flipYOverride) [v0, v1] = [v1, v0];

    const w = sw * (opts?.scaleX ?? 1);
    const h = sh * (opts?.scaleY ?? 1);
    const ax = -(opts?.anchorX ?? 0.5) * w;
    const ay = -(opts?.anchorY ?? 0.5) * h;

    const rot = opts?.rotation ?? 0;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const tx = (px: number, py: number): [number, number] => [
      x + px * cos - py * sin,
      y + px * sin + py * cos,
    ];
    const [x1, y1] = tx(ax, ay);
    const [x2, y2] = tx(ax + w, ay);
    const [x3, y3] = tx(ax + w, ay + h);
    const [x4, y4] = tx(ax, ay + h);

    const c = parseHexColor(opts?.tint ?? '#ffffff', opts?.alpha ?? 1);
    pushQuad(x1, y1, x2, y2, x3, y3, x4, y4, u0, v0, u1, v1, c);
  };

  const sprite: SpriteAPI = {
    async loadTexture(assetPath: string, smooth = false): Promise<TextureId> {
      const url = fsProvider.getBlobUrl(assetPath);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error(`[VNES_CP] 图片加载失败: ${assetPath}`));
        img.src = url;
      });
      const glTex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, glTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      const filter = smooth ? gl.LINEAR : gl.NEAREST;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      const id = nextId++;
      textures.set(id, { glTex, width: img.width, height: img.height });
      return id;
    },
    unloadTexture(tex: TextureId) {
      const rec = textures.get(tex);
      if (rec) {
        gl.deleteTexture(rec.glTex);
        textures.delete(tex);
      }
    },
    getTextureSize(tex: TextureId) {
      const rec = textures.get(tex);
      if (!rec) throw new Error(`[VNES_CP] 无效纹理 ID: ${tex}`);
      return { width: rec.width, height: rec.height };
    },
    draw(tex: TextureId, x: number, y: number, opts?: SpriteDrawOptions) {
      const rec = textures.get(tex);
      if (!rec) return;
      drawRawTexture(rec.glTex, rec.width, rec.height, x, y, opts, false);
    },
    createRenderTarget(w: number, h: number, withDepth = false): TargetId {
      const id = nextId++;
      targets.set(id, createFbo(w, h, withDepth));
      return id;
    },
    setRenderTarget(target: TargetId | null) {
      flush();
      currentTarget = target === null ? mainFbo : targets.get(target) ?? mainFbo;
      // 切换绘制目标后相机回到该目标的中心：每个目标有各自的坐标系，沿用上一个目标的相机会让内容画到目标之外
      camX = currentTarget.width / 2;
      camY = currentTarget.height / 2;
      camZoom = 1;
      camRot = 0;
      rebuildMatrix();
    },
    drawRenderTarget(target: TargetId, x: number, y: number, opts) {
      const rec = targets.get(target);
      if (!rec) return;
      drawRawTexture(rec.glTex, rec.width, rec.height, x, y, opts, true);
    },
    destroyRenderTarget(target: TargetId) {
      const rec = targets.get(target);
      if (rec) {
        gl.deleteFramebuffer(rec.fbo);
        if (rec.depthRb) gl.deleteRenderbuffer(rec.depthRb);
        gl.deleteTexture(rec.glTex);
        targets.delete(target);
      }
    },
  };

  const shader: ShaderAPI = {
    create(fragmentGlsl: string): ShaderId {
      const cleanBody = fragmentGlsl.trim();
      const postFs = cleanBody.startsWith('#version')
        ? cleanBody
        : `#version 300 es
           precision mediump float;
           uniform sampler2D u_texture;
           uniform vec2 u_resolution;
           uniform float u_time;
           in vec2 v_uv;
           in vec4 v_color;
           out vec4 fragColor;
           void main() { ${cleanBody} }`;

      const batchFs = cleanBody.startsWith('#version')
        ? cleanBody
        : `#version 300 es
           precision mediump float;
           uniform sampler2D u_texture;
           uniform vec2 u_resolution;
           uniform float u_time;
           in vec2 v_uv;
           in vec4 v_color;
           out vec4 fragColor;
           void main() { ${cleanBody} }`;

      const id = nextId++;
      shaders.set(id, {
        batchProg: compileProgram(gl, DEFAULT_VS, batchFs),
        postProg: compileProgram(gl, POST_VS, postFs),
      });
      return id;
    },
    destroy(id: ShaderId) {
      const rec = shaders.get(id);
      if (rec) {
        gl.deleteProgram(rec.batchProg);
        gl.deleteProgram(rec.postProg);
        shaders.delete(id);
      }
    },
    begin(id: ShaderId, uniforms?: Record<string, UniformValue>) {
      flush();
      activeShaderId = id;
      activeUniforms = uniforms;
    },
    end() {
      flush();
      activeShaderId = null;
      activeUniforms = undefined;
    },
    setPostProcess(effects) {
      postEffects = effects;
    },
  };

  const gfx3d: Gfx3DAPI = {
    begin3D(clearDepth = true) {
      flush();
      gl.bindFramebuffer(gl.FRAMEBUFFER, currentTarget.fbo);
      gl.viewport(0, 0, currentTarget.width, currentTarget.height);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      if (clearDepth) gl.clear(gl.DEPTH_BUFFER_BIT);
    },
    end3D() {
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
    },
    setCamera3D(eye: [number, number, number], target: [number, number, number], up: [number, number, number] = [0, 1, 0], fovDeg = 60, near = 0.1, far = 1000) {
      const aspect = currentTarget.width / currentTarget.height;
      mat4Perspective(matProj, (fovDeg * Math.PI) / 180, aspect, near, far);
      mat4LookAt(matView, eye, target, up);
      mat4Multiply(matVP, matProj, matView);
    },
    setLight3D(dir: [number, number, number], ambient = 0.35, colorHex = '#ffffff') {
      lightDir = dir;
      ambientLight = ambient;
      const rgb = parseHexColor(colorHex);
      lightColor = [rgb[0], rgb[1], rgb[2]];
    },
    createMesh(data: MeshData, defaultTexture?: TextureId): MeshId {
      const vertCount = Math.floor(data.positions.length / 3);
      const indices = data.indices ?? Array.from({ length: vertCount }, (_, i) => i);
      const packed = new Float32Array(vertCount * 11);
      for (let i = 0; i < vertCount; i++) {
        const pi = i * 3;
        const ui = i * 2;
        const off = i * 11;
        packed[off] = data.positions[pi];
        packed[off + 1] = data.positions[pi + 1];
        packed[off + 2] = data.positions[pi + 2];
        packed[off + 3] = data.normals ? data.normals[pi] : 0;
        packed[off + 4] = data.normals ? data.normals[pi + 1] : 1;
        packed[off + 5] = data.normals ? data.normals[pi + 2] : 0;
        packed[off + 6] = data.colors ? data.colors[pi] : 1;
        packed[off + 7] = data.colors ? data.colors[pi + 1] : 1;
        packed[off + 8] = data.colors ? data.colors[pi + 2] : 1;
        packed[off + 9] = data.uvs ? data.uvs[ui] : 0;
        packed[off + 10] = data.uvs ? data.uvs[ui + 1] : 0;
      }
      const vao = gl.createVertexArray()!;
      const vbo = gl.createBuffer()!;
      const ibo = gl.createBuffer()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, packed, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(indices), gl.STATIC_DRAW);
      const stride = 11 * 4;
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 24);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, stride, 36);
      gl.bindVertexArray(null);
      const id = nextId++;
      meshes.set(id, { vao, vbo, ibo, indexCount: indices.length, defaultTexture });
      return id;
    },
    createBoxMesh(w = 1, h = 1, d = 1, colorHex = '#ffffff'): MeshId {
      const hw = w / 2, hh = h / 2, hd = d / 2;
      const [cr, cg, cb] = parseHexColor(colorHex).slice(0, 3);
      const positions = [
        -hw,-hh, hd,  hw,-hh, hd,  hw, hh, hd, -hw, hh, hd,
         hw,-hh,-hd, -hw,-hh,-hd, -hw, hh,-hd,  hw, hh,-hd,
        -hw, hh, hd,  hw, hh, hd,  hw, hh,-hd, -hw, hh,-hd,
        -hw,-hh,-hd,  hw,-hh,-hd,  hw,-hh, hd, -hw,-hh, hd,
         hw,-hh, hd,  hw,-hh,-hd,  hw, hh,-hd,  hw, hh, hd,
        -hw,-hh,-hd, -hw,-hh, hd, -hw, hh, hd, -hw, hh,-hd,
      ];
      const normals = [
        0,0,1, 0,0,1, 0,0,1, 0,0,1,
        0,0,-1, 0,0,-1, 0,0,-1, 0,0,-1,
        0,1,0, 0,1,0, 0,1,0, 0,1,0,
        0,-1,0, 0,-1,0, 0,-1,0, 0,-1,0,
        1,0,0, 1,0,0, 1,0,0, 1,0,0,
        -1,0,0, -1,0,0, -1,0,0, -1,0,0,
      ];
      const uvs = [
        0,1, 1,1, 1,0, 0,0,  0,1, 1,1, 1,0, 0,0,  0,1, 1,1, 1,0, 0,0,
        0,1, 1,1, 1,0, 0,0,  0,1, 1,1, 1,0, 0,0,  0,1, 1,1, 1,0, 0,0,
      ];
      const colors: number[] = [];
      for (let i = 0; i < 24; i++) colors.push(cr, cg, cb);
      const indices: number[] = [];
      for (let f = 0; f < 6; f++) {
        const b = f * 4;
        indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      return gfx3d.createMesh({ positions, normals, colors, uvs, indices });
    },
    drawMesh(meshId: MeshId, opts?: MeshDrawOptions) {
      const rec = meshes.get(meshId);
      if (!rec) return;
      gl.useProgram(prog3D);
      const pos: [number, number, number] = [opts?.x ?? 0, opts?.y ?? 0, opts?.z ?? 0];
      const rot: [number, number, number] = [opts?.rx ?? 0, opts?.ry ?? 0, opts?.rz ?? 0];
      const sc: [number, number, number] = [opts?.sx ?? 1, opts?.sy ?? 1, opts?.sz ?? 1];
      const mModel = new Float32Array(16);
      mat4ModelTRS(mModel, pos, rot, sc);
      const mMVP = new Float32Array(16);
      mat4Multiply(mMVP, matVP, mModel);
      gl.uniformMatrix4fv(gl.getUniformLocation(prog3D, 'u_mvp'), false, mMVP);
      gl.uniformMatrix4fv(gl.getUniformLocation(prog3D, 'u_model'), false, mModel);
      gl.uniform3f(gl.getUniformLocation(prog3D, 'u_lightDir'), lightDir[0], lightDir[1], lightDir[2]);
      gl.uniform1f(gl.getUniformLocation(prog3D, 'u_ambient'), ambientLight);
      gl.uniform3f(gl.getUniformLocation(prog3D, 'u_lightColor'), lightColor[0], lightColor[1], lightColor[2]);
      const tint = parseHexColor(opts?.tint ?? '#ffffff', opts?.alpha ?? 1);
      gl.uniform4f(gl.getUniformLocation(prog3D, 'u_tint'), tint[0], tint[1], tint[2], tint[3]);
      const activeTexId = rec.defaultTexture;
      const texRec = activeTexId ? textures.get(activeTexId) : null;
      if (texRec) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texRec.glTex);
        gl.uniform1i(gl.getUniformLocation(prog3D, 'u_texture'), 0);
        gl.uniform1f(gl.getUniformLocation(prog3D, 'u_hasTex'), 1.0);
      } else {
        // 无贴图网格也要把纹理单元 0 绑到白图上：endFrame 的最后一次拷屏会把主画面的颜色纹理留在单元 0，
        // 不重绑的话往主画面画 3D 就是「读写同一张纹理」的反馈环，drawElements 会报 INVALID_OPERATION 被丢弃
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, whiteTex);
        gl.uniform1f(gl.getUniformLocation(prog3D, 'u_hasTex'), 0.0);
      }
      gl.bindVertexArray(rec.vao);
      gl.drawElements(gl.TRIANGLES, rec.indexCount, gl.UNSIGNED_INT, 0);
      gl.bindVertexArray(null);
    },
    destroyMesh(id: MeshId) {
      const rec = meshes.get(id);
      if (rec) {
        gl.deleteVertexArray(rec.vao);
        gl.deleteBuffer(rec.vbo);
        gl.deleteBuffer(rec.ibo);
        meshes.delete(id);
      }
    },
  };

  const getPostProgram = (effect: ShaderId | 'crt' | 'vignette' | 'chromatic' | 'pixelate'): WebGLProgram => {
    if (typeof effect === 'number') {
      return shaders.get(effect)?.postProg ?? blitProg;
    }
    let prog = builtinPostCache.get(effect);
    if (!prog) {
      prog = compileProgram(
        gl,
        POST_VS,
        `#version 300 es
         precision mediump float;
         uniform sampler2D u_texture;
         uniform vec2 u_resolution;
         uniform float u_time;
         in vec2 v_uv;
         out vec4 fragColor;
         void main() { ${BUILTIN_POST_SHADERS[effect]} }`
      );
      builtinPostCache.set(effect, prog);
    }
    return prog;
  };

  return {
    gfx,
    gfx3d,
    sprite,
    shader,
    beginFrame(sec: number) {
      elapsedSec = sec;
      currentTarget = mainFbo;
      rebuildMatrix();
    },
    endFrame() {
      flush();

      // 执行全屏后处理链（Ping-Pong 双缓冲）
      let srcTex = mainFbo.glTex;
      let dstFbo = pingFbo;
      gl.disable(gl.BLEND);
      gl.bindVertexArray(quadVao);

      for (const item of postEffects) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo.fbo);
        gl.viewport(0, 0, logicalWidth, logicalHeight);
        const prog = getPostProgram(item.effect);
        gl.useProgram(prog);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, srcTex);
        gl.uniform1i(gl.getUniformLocation(prog, 'u_texture'), 0);
        applyUniforms(prog, item.uniforms);
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        srcTex = dstFbo.glTex;
        dstFbo = dstFbo === pingFbo ? pongFbo : pingFbo;
      }

      // 最终等比居中输出到物理屏幕（保持 640x360 比例并填充黑边）
      const dpr = window.devicePixelRatio || 1;
      const cw = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const ch = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);

      const scale = Math.min(cw / logicalWidth, ch / logicalHeight);
      const vw = Math.floor(logicalWidth * scale);
      const vh = Math.floor(logicalHeight * scale);
      const vx = Math.floor((cw - vw) / 2);
      const vy = Math.floor((ch - vh) / 2);

      gl.viewport(vx, vy, vw, vh);
      gl.useProgram(blitProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.uniform1i(gl.getUniformLocation(blitProg, 'u_texture'), 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    },
    dispose() {
      for (const t of textures.values()) gl.deleteTexture(t.glTex);
      for (const t of targets.values()) {
        gl.deleteFramebuffer(t.fbo);
        gl.deleteTexture(t.glTex);
        if (t.depthRb) gl.deleteRenderbuffer(t.depthRb);
      }
      for (const t of textTexCache.values()) gl.deleteTexture(t.glTex);
      for (const f of loadedFontFaces) document.fonts.delete(f);
      for (const s of shaders.values()) {
        gl.deleteProgram(s.batchProg);
        gl.deleteProgram(s.postProg);
      }
      for (const p of builtinPostCache.values()) gl.deleteProgram(p);
      for (const m of meshes.values()) {
        gl.deleteVertexArray(m.vao);
        gl.deleteBuffer(m.vbo);
        gl.deleteBuffer(m.ibo);
      }
      if (mainFbo.depthRb) gl.deleteRenderbuffer(mainFbo.depthRb);
      gl.deleteFramebuffer(mainFbo.fbo);
      gl.deleteTexture(mainFbo.glTex);
      gl.deleteFramebuffer(pingFbo.fbo);
      gl.deleteTexture(pingFbo.glTex);
      gl.deleteFramebuffer(pongFbo.fbo);
      gl.deleteTexture(pongFbo.glTex);
      gl.deleteTexture(whiteTex);
      gl.deleteProgram(defaultProg);
      gl.deleteProgram(blitProg);
      gl.deleteProgram(prog3D);
    },
  };
}
