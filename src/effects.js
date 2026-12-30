// Efeitos no mundo: traçante, poeira, faísca, lascas, marcas na parede e sangue (névoa, gotas, respingo na parede e poça no chão).
// Também as granadas: explosão, clarão, rastro, queimado no chão e tremor da câmera (`shake`).
// Tudo em 8 lotes instanciados de tamanho fixo; nada é criado durante o jogo.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { PALETTE, matte } from './look.js';

const DECALS = 120, SLASHES = 24, TRACERS = 40, PUFFS = 96, BITS = 96, SPARKS = 96, CLOUDS = 208, SCORCHES = 16, FLASHES = 24, STAINS = 56;

// Quantidades da explosão por q.detail (0 Baixo, 1 Médio, 2 Alto). soft = maciez da borda da nuvem; grow compensa ter menos nuvens.
const BLAST = [
  { fire: 5, smoke: 3, ring: 7, jets: 0, sparks: 9, bits: 6, flash: 2, soft: 0.4, grow: 1.2, gap: 0.6, few: 1 },
  { fire: 10, smoke: 6, ring: 14, jets: 5, sparks: 20, bits: 14, flash: 4, soft: 0.58, grow: 1, gap: 0.27, few: 1 },
  { fire: 15, smoke: 9, ring: 24, jets: 8, sparks: 32, bits: 22, flash: 7, soft: 0.8, grow: 1, gap: 0.18, few: 1.4 },
];
// Tamanho da explosão: a granada é a medida; a C4 é a mesma receita com mais força, sem multiplicar as nuvens (custa quase o mesmo por quadro).
const HE = { size: 1, speed: 1, life: 1, many: 1, scorch: 1.55, flash: 1, shake: 1, reach: 26, time: 0.45, bits: 1 };
const BOMB = { size: 1.9, speed: 1.8, life: 1.35, many: 1, scorch: 2.6, flash: 1.9, shake: 1.8, reach: 46, time: 0.85, bits: 2 }; // zona vermelha do Battle Royale
const C4 = { size: 2.5, speed: 2.3, life: 1.7, many: 1.25, scorch: 3.4, flash: 2.6, shake: 2.4, reach: 60, time: 1.2, bits: 2 };
const FULL = 0, JET = 1, FLAT = 2; // orientação: virada para a câmera, esticada na direção do voo, deitada no chão
const CLOUD = 0, GLOW = 1, RING = 2; // desenho no shader
const SHAKE = { max: 0.02 }; // radianos

const TRACER = { // meia largura (m), comprimento (m), velocidade (m/s)
  rifle: [0.02, 5, 260], pistol: [0.017, 3, 220], sniper: [0.032, 11, 380],
};
// Células da textura única (4 x 3) com marcas e fumaça.
const COLUMNS = 4, ROWS = 3, CELL_SIZE = 128;
const CELL = { concrete: 0, concrete2: 1, metal: 2, wood: 3, sand: 4, scratch: 5, smoke: 6, smoke2: 7, glass: 8, splat: 9, pool: 10, drops: 11 };
// Poeira, lascas e tom do material exposto por superfície. dust/chips/sparks = quantidades.
const SURFACES = {
  concrete: { cells: [CELL.concrete, CELL.concrete2], dustColor: 0xdccba8, chipColor: PALETTE.concrete, raw: 0xc9c2b4, dust: 5, chips: 6, sparks: 2, turn: 0.6 },
  sand: { cells: [CELL.sand], dustColor: 0xdcc49c, chipColor: PALETTE.sand, raw: 0xc4a97c, dust: 6, chips: 5, sparks: 0, turn: 0.6 },
  wood: { cells: [CELL.wood], dustColor: 0xcdb592, chipColor: 0xb58a58, raw: 0xd3a874, dust: 3, chips: 8, sparks: 0, turn: 0.12 },
  metal: { cells: [CELL.metal], dustColor: 0xb4b9bc, chipColor: PALETTE.metal, raw: 0xd6dbde, dust: 2, chips: 0, sparks: 10, turn: 0.4 },
  glass: { cells: [CELL.glass], dustColor: 0xe6f2f2, chipColor: 0xdff2f2, raw: 0xffffff, dust: 1, chips: 10, sparks: 1, turn: 3.1 },
};
// Meio lado da marca em metros; o furo escuro ocupa perto de um quinto dela.
const HOLE = { rifle: 0.075, pistol: 0.062, sniper: 0.11 };

const col = (hex) => new THREE.Color(hex);
for (const k in SURFACES) { const s = SURFACES[k]; s.dustColor = col(s.dustColor); s.chipColor = col(s.chipColor); s.raw = col(s.raw); }
const C = { hot: col(0xffe3b0), ember: col(0xff9a48), cloth: col(0xc2b8a6), fleck: col(0x7d7363), ground: col(0xc2b294), white: col(0xffffff), spark: col(0xf4f7ff), trail: col(0xd2d2cc), flash: new THREE.Color(9, 6.6, 3.6), halo: new THREE.Color(2.6, 1.15, 0.32) };
const rand = (a, b) => a + Math.random() * (b - a);

// ---- textura gerada uma vez: em cada célula, brilho (multiplicado pela cor da superfície) e opacidade
const smooth = (a, b, t) => { const k = Math.min(Math.max((t - a) / (b - a), 0), 1); return k * k * (3 - 2 * k); };
const mix = (a, b, t) => a + (b - a) * t;
const hash = (i, j) => { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h); };
function noise(a, b) {
  const i = Math.floor(a), j = Math.floor(b), s = smooth(0, 1, a - i), t = smooth(0, 1, b - j);
  return mix(mix(hash(i, j), hash(i + 1, j), s), mix(hash(i, j + 1), hash(i + 1, j + 1), s), t);
}
const fbm = (a, b) => noise(a, b) * 0.53 + noise(a * 2.1 + 9, b * 2.1) * 0.28 + noise(a * 4.3, b * 4.3 + 5) * 0.19;

// Cada pintor recebe u, v de -1 a 1 (v para cima) e devolve [brilho, opacidade]. A luz pintada vem de cima.
function crater(seed) {
  const cracks = [0, 1, 2, 3].map((i) => hash(seed, i) * 6.28);
  return (u, v) => {
    const r = Math.hypot(u, v), c = u / (r || 1), s = v / (r || 1), a = Math.atan2(v, u);
    const core = 0.15 + 0.09 * noise(c * 2 + seed, s * 2), edge = 0.3 + 0.32 * fbm(c * 2.6 + seed, s * 2.6 + 3);
    const inside = 1 - smooth(edge - 0.05, edge + 0.02, r), grain = fbm(u * 9 + seed, v * 9);
    const slope = smooth(core, edge, r);
    let light = mix(0.5, 0.9, slope) - s * 0.28 * (1 - slope * 0.4) + (grain - 0.5) * 0.45;
    let alpha = Math.max(inside * 0.96, 0.34 * (1 - smooth(edge, 0.95, r)) * (0.6 + grain * 0.8));
    if (inside < 0.5) light = 0.62 + grain * 0.2;
    for (const k of cracks) { // rachaduras finas que saem da cratera
      const d = Math.abs(Math.atan2(Math.sin(a - k), Math.cos(a - k)) + (noise(r * 9, k * 7) - 0.5) * 0.35) * r;
      const line = (1 - smooth(0.006, 0.024, d)) * smooth(edge - 0.06, edge, r) * (1 - smooth(0.55, 0.85, r));
      light = mix(light, 0.2, line); alpha = Math.max(alpha, line * 0.7);
    }
    const hole = 1 - smooth(core - 0.04, core + 0.03, r);
    return [mix(light, 0.035, hole), Math.max(alpha, hole)];
  };
}
function dent(u, v) {
  const r = Math.hypot(u, v), c = u / (r || 1), s = v / (r || 1);
  const edge = 0.24 + 0.34 * noise(c * 3.2 + 4, s * 3.2) + 0.16 * noise(c * 9, s * 9 + 2); // tinta descascada
  const bare = 1 - smooth(edge - 0.03, edge + 0.02, r), hole = 1 - smooth(0.15, 0.21, r + (noise(c * 3 + 8, s * 3) - 0.5) * 0.1);
  const lip = smooth(0.2, 0.26, r) * (1 - smooth(0.28, 0.36, r)); // beiço dobrado do metal
  const light = 0.66 + (noise(c * 22, s * 22) - 0.5) * 0.3 - s * (0.3 * lip + 0.12) + lip * 0.22;
  const soot = 0.42 * (1 - smooth(edge, 0.9, r));
  return [mix(mix(0.13, light, bare), 0.03, hole), Math.max(bare, soot, hole)];
}
function splinter(u, v) { // fibras correm em u
  const fibre = noise(v * 15 + 3, u > 0 ? 2 : 7), thin = noise(v * 34, u > 0 ? 11 : 5), side = Math.abs(v);
  const length = (0.3 + 0.5 * fibre + 0.2 * thin) * (1 - smooth(0.12, 0.36, side)), a = Math.abs(u);
  const torn = 1 - smooth(length - 0.07, length, a), hole = 1 - smooth(0.13, 0.2, Math.hypot(u * 0.75, v) + (noise(v * 20, u * 5) - 0.5) * 0.08);
  const light = 0.62 + (noise(v * 38, u * 3) - 0.5) * 0.65 - v * 0.6 + smooth(0.15, 0.6, a) * 0.16;
  const shade = 0.3 * (1 - smooth(0.2, 0.75, Math.hypot(u * 0.75, v * 1.5)));
  return [mix(mix(0.22, light, torn), 0.035, hole), Math.max(torn * 0.96, shade, hole)];
}
function pit(u, v) {
  const r = Math.hypot(u, v), grain = fbm(u * 8, v * 8), edge = r + (grain - 0.5) * 0.35;
  const bowl = 1 - smooth(0.1, 0.5, edge), rim = smooth(0.32, 0.5, edge) * (1 - smooth(0.5, 0.8, edge));
  return [mix(0.95 + (grain - 0.5) * 0.5, 0.28, bowl) - (v / (r || 1)) * 0.16, Math.max(bowl * 0.85, rim * 0.6) * (1 - smooth(0.8, 0.97, r))];
}
function scratch(u, v) {
  const taper = Math.max(1 - Math.abs(u) ** 2.6, 0), y = v - 0.12 * (1 - u * u) + (noise(u * 7, 3) - 0.5) * 0.07;
  const cut = 0.1 * taper * (0.75 + 0.5 * noise(u * 12, 8)), d = Math.abs(y);
  const groove = 1 - smooth(cut * 0.55, cut + 0.02, d), lip = (1 - smooth(cut, cut * 4 + 0.05, d + noise(u * 26, y > 0 ? 1 : 6) * 0.08)) * smooth(0, 0.25, taper);
  const second = (1 - smooth(0.02, 0.06, Math.abs(y + 0.36 + u * 0.1))) * smooth(-0.55, -0.2, u) * (1 - smooth(0.1, 0.5, u));
  return [mix(mix(1.05 - y * 0.3, 0.5, second), 0.2 + 0.25 * noise(u * 18, y * 14), groove), Math.max(groove * smooth(0, 0.12, taper), lip * 0.9, second * 0.55)];
}
function shatter(u, v) { // furo no vidro: miolo esfarelado, raios e anéis de trinca
  const r = Math.hypot(u, v), a = Math.atan2(v, u);
  let line = 0;
  for (let i = 0; i < 11; i++) {
    const k = (i + hash(i, 5) * 0.7) / 11 * 6.283, d = Math.abs(Math.atan2(Math.sin(a - k), Math.cos(a - k)) + (noise(r * 5, i * 3) - 0.5) * 0.3) * r;
    line = Math.max(line, (1 - smooth(0.014, 0.045, d)) * (1 - smooth(0.4 + 0.5 * hash(i, 9), 0.98, r)));
  }
  for (const q of [0.34, 0.58]) { const d = Math.abs(r - q - (noise(a * 2.2 + 9, q * 20) - 0.5) * 0.14); line = Math.max(line, (1 - smooth(0.012, 0.038, d)) * smooth(0.42, 0.55, noise(a * 1.7 + 20, q * 9)) * 0.8); }
  const frost = 1 - smooth(0.12, 0.3, r + (fbm(u * 9, v * 9) - 0.5) * 0.2), hole = 1 - smooth(0.035, 0.055, r);
  return [mix(0.96, 0.05, hole), Math.max(line * 0.95, frost * 0.75, hole * 0.9)];
}
function smoke(seed) {
  return (u, v) => {
    const n = fbm(u * 2.2 + seed, v * 2.2 + seed), r = Math.hypot(u, v) + (0.5 - n) * 0.6;
    return [0.84 + n * 0.3, (1 - smooth(-0.1, 0.85, r)) * (0.5 + n) * (1 - smooth(0.75, 0.98, Math.hypot(u, v)))];
  };
}
// Sangue: brilho perto de 1 (a cor vem do tom da marca) e borda recortada
function splat(u, v) { // o miolo e jatos que saem dele
  const r = Math.hypot(u, v), a = Math.atan2(v, u), c = u / (r || 1), s = v / (r || 1);
  const reach = 0.3 + 0.3 * fbm(c * 1.7 + 4, s * 1.7) + 0.42 * smooth(0.5, 0.85, noise(a * 3.1 + 20, 4)) , body = 1 - smooth(reach - 0.05, reach + 0.03, r);
  let dot = 0; for (let i = 0; i < 26; i++) { const q = hash(i, 71) * 6.283, d = 0.42 + 0.5 * hash(i, 72), z = 0.012 + 0.05 * hash(i, 73) ** 2; dot = Math.max(dot, 1 - smooth(z, z + 0.02, Math.hypot(u - Math.cos(q) * d, v - Math.sin(q) * d))); }
  return [0.62 + 0.38 * smooth(0, reach, r) + (fbm(u * 6, v * 6) - 0.5) * 0.25, Math.max(body * 0.95, dot * 0.9)];
}
function puddle(u, v) {
  const r = Math.hypot(u, v), c = u / (r || 1), s = v / (r || 1), reach = 0.62 + 0.42 * (fbm(c * 1.5 + 11, s * 1.5 + 3) - 0.35), k = 1 - smooth(reach - 0.035, reach + 0.02, r);
  const shine = smooth(0.62, 0.8, noise(u * 3 + 5, v * 5)) * smooth(0.1, 0.3, reach - r);
  return [0.6 + 0.3 * smooth(reach - 0.16, reach, r) + shine * 0.4, k * 0.96];
}
function drops(u, v) {
  let k = 0; for (let i = 0; i < 22; i++) { const x = (hash(i, 81) - 0.5) * 1.6, y = (hash(i, 82) - 0.5) * 1.6, z = 0.02 + 0.09 * hash(i, 83) ** 2.2; k = Math.max(k, 1 - smooth(z, z + 0.025, Math.hypot(u - x, (v - y) * 0.8))); }
  return [0.85, k * 0.92];
}
function atlas() {
  const w = COLUMNS * CELL_SIZE, h = ROWS * CELL_SIZE, data = new Uint8Array(w * h * 4);
  [crater(3), crater(17), dent, splinter, pit, scratch, smoke(2), smoke(31), shatter, splat, puddle, drops].forEach((paint, i) => {
    const x0 = (i % COLUMNS) * CELL_SIZE, y0 = Math.floor(i / COLUMNS) * CELL_SIZE;
    for (let b = 0; b < CELL_SIZE; b++) for (let a = 0; a < CELL_SIZE; a++) {
      const [light, alpha] = paint(((a + 0.5) / CELL_SIZE) * 2 - 1, ((b + 0.5) / CELL_SIZE) * 2 - 1), o = ((y0 + b) * w + x0 + a) * 4;
      const edge = Math.min(a, b, CELL_SIZE - 1 - a, CELL_SIZE - 1 - b); // borda limpa: uma célula não vaza na outra
      data[o] = data[o + 1] = data[o + 2] = Math.min(Math.max(light, 0), 1) * 255;
      data[o + 3] = Math.min(Math.max(alpha, 0), 1) * Math.min(edge / 5, 1) * 255;
    }
  });
  const t = new THREE.DataTexture(data, w, h);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

// Mesmo ruído, com a tabela de sorteios pronta: as texturas da explosão têm muitos pontos.
const TABLE = Float32Array.from({ length: 4096 }, (_, i) => hash(i & 63, i >> 6));
function quick(a, b) {
  const i = Math.floor(a), j = Math.floor(b), fa = a - i, fb = b - j, s = fa * fa * (3 - 2 * fa), t = fb * fb * (3 - 2 * fb);
  const i0 = i & 63, i1 = (i + 1) & 63, j0 = (j & 63) << 6, j1 = ((j + 1) & 63) << 6;
  return mix(mix(TABLE[j0 + i0], TABLE[j0 + i1], s), mix(TABLE[j1 + i0], TABLE[j1 + i1], s), t);
}
const soft3 = (a, b) => quick(a, b) * 0.53 + quick(a * 2.1 + 9, b * 2.1) * 0.28 + quick(a * 4.3, b * 4.3 + 5) * 0.19;

/** Nuvens da explosão (2 células de 192): RG = normal do volume, B = ruído do calor, A = densidade. */
function billows() {
  const N = 192, w = N * 2, data = new Uint8Array(w * N * 4), height = new Float32Array(N * N);
  for (let cell = 0; cell < 2; cell++) {
    const balls = Array.from({ length: 24 }, (_, i) => {
      const a = i * 2.4 + cell, d = Math.sqrt(i / 24) * 0.62;
      return [Math.cos(a) * d, Math.sin(a) * d, 0.2 + 0.17 * hash(i, cell + 3), 0.42 * (1 - d)];
    });
    const at = (v) => ((v + 0.5) / N) * 2 - 1;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { // bolas fundidas, com a borda torcida pelo ruído
      const u0 = at(i), v0 = at(j), u = u0 + (soft3(u0 * 4 + 7, v0 * 4 + cell * 9) - 0.5) * 0.3, v = v0 + (soft3(u0 * 4, v0 * 4 + 21 + cell * 9) - 0.5) * 0.3;
      let h = 0;
      for (let n = 0; n < balls.length; n++) { const b = balls[n], x = u - b[0], y = v - b[1], k = b[2] * b[2] - x * x - y * y; if (k > 0) h = Math.max(h, Math.sqrt(k) + b[3]); }
      height[j * N + i] = h + (soft3(u0 * 9 + cell, v0 * 9) - 0.5) * 0.022;
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const h = (a, b) => height[Math.min(Math.max(b, 0), N - 1) * N + Math.min(Math.max(a, 0), N - 1)];
      const gx = (h(i - 3, j) - h(i + 3, j)) * 8, gy = (h(i, j - 3) - h(i, j + 3)) * 8, l = Math.hypot(gx, gy, 1);
      const u = at(i), v = at(j), rim = 1 - smooth(0.55, 0.97, Math.hypot(u, v)), o = (j * w + cell * N + i) * 4;
      data[o] = (gx / l * 0.5 + 0.5) * 255; data[o + 1] = (gy / l * 0.5 + 0.5) * 255;
      data[o + 2] = soft3(u * 5 + 3, v * 5 + cell * 5) * 255;
      data[o + 3] = Math.min(smooth(0.0, 0.72, h(i, j)) * rim * (0.65 + 0.6 * soft3(u * 6, v * 6 + 40 + cell)), 1) * 255;
    }
  }
  const t = new THREE.DataTexture(data, w, N);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
/** Queimado da explosão: miolo de fuligem e riscos que saem do centro. */
function burn() {
  const N = 256, data = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = ((i + 0.5) / N) * 2 - 1, v = ((j + 0.5) / N) * 2 - 1, r = Math.hypot(u, v), c = u / (r || 1), s = v / (r || 1), o = (j * N + i) * 4;
    const ray = quick(c * 4 + 20, s * 4) * 0.65 + quick(c * 11 + 3, s * 11 + 9) * 0.35, grain = soft3(u * 10, v * 10);
    const reach = 0.42 + 0.55 * ray, soot = 1 - smooth(reach * 0.12, reach, r + (grain - 0.5) * 0.18);
    const ash = 1 - smooth(0.05, 0.24, r + (grain - 0.5) * 0.2); // centro raspado, um pouco mais claro
    data[o] = data[o + 1] = data[o + 2] = (0.2 + grain * 0.12 + ash * 0.1) * 255;
    data[o + 3] = soot * (0.62 + 0.45 * grain) * (1 - smooth(0.85, 0.99, r)) * 235;
  }
  const t = new THREE.DataTexture(data, N, N);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** Material das nuvens: fumaça iluminada, fogo e clarão no mesmo desenho (alfa pré-multiplicado mistura e soma). */
function cloudMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null }, soft: { value: 0.42 }, sun: { value: new THREE.Vector3(-0.45, 0.75, 0.42) } }]),
    fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, premultipliedAlpha: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    vertexShader: `
      #include <common>
      #include <fog_pars_vertex>
      attribute vec4 tone; attribute vec4 fx; // fx: desenho + célula*4, calor, desgaste, altura do chão
      uniform vec3 sun;
      varying vec4 vTone; varying vec4 vFx; varying vec2 vAt; varying vec3 vSun; varying float vUp;
      void main() {
        vTone = tone; vFx = fx; vAt = position.xy;
        vec3 ax = instanceMatrix[0].xyz, ay = instanceMatrix[1].xyz, az = instanceMatrix[2].xyz;
        vSun = vec3(dot(ax, sun) / max(length(ax), 1e-5), dot(ay, sun) / max(length(ay), 1e-5), dot(az, sun) / max(length(az), 1e-5));
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vUp = world.y - fx.w;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <fog_pars_fragment>
      uniform sampler2D map; uniform float soft;
      varying vec4 vTone; varying vec4 vFx; varying vec2 vAt; varying vec3 vSun; varying float vUp;
      void main() {
        float id = floor(vFx.x + 0.5), cell = floor(id / 4.0), kind = id - cell * 4.0, r = length(vAt), alpha, cover = 1.0;
        vec4 t = texture2D(map, vec2((vAt.x * 0.5 + 0.5 + cell) * 0.5, vAt.y * 0.5 + 0.5));
        vec3 c = vTone.rgb;
        if (kind < 0.5) {
          alpha = smoothstep(vFx.z, vFx.z + soft, t.a) * vTone.a;
          vec3 n = vec3(t.rg * 2.0 - 1.0, 0.0); n.z = sqrt(max(1.0 - dot(n.xy, n.xy), 0.0));
          c *= 0.5 + 1.5 * smoothstep(-0.5, 1.0, dot(n, vSun));
          float h = vFx.y * (0.5 + 1.0 * t.b + 0.35 * n.z); // miolo mais quente que a borda
          vec3 fire = mix(vec3(0.85, 0.09, 0.01), vec3(2.3, 0.62, 0.06), smoothstep(0.25, 0.85, h));
          fire = mix(fire, vec3(4.2, 2.1, 0.5), smoothstep(0.85, 1.5, h));
          float lit = smoothstep(0.1, 0.42, h);
          c = mix(c, fire, lit); cover = 1.0 - 0.35 * lit;
          alpha *= smoothstep(-0.02, 0.4, vUp); // some aos poucos ao encostar no chão
        } else if (kind < 1.5) {
          float g = max(1.0 - r, 0.0); alpha = min(g * g * (1.0 + 2.5 * g * g), 1.0) * vTone.a * smoothstep(0.0, 0.7, vUp); cover = 0.0;
        } else {
          float band = smoothstep(0.45, 0.86, r) * (1.0 - smoothstep(0.88, 1.0, r));
          alpha = band * (0.45 + 0.9 * t.b) * vTone.a;
        }
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * alpha, alpha * cover);
      }`,
  });
}

/** Fita de 0 a 1 em Y, transparente nas bordas e na cauda, quente perto da ponta. */
function ribbon() {
  const pos = [], colr = [], index = [], edge = col(0xff8a2a), core = col(0xfff3d2), c = new THREE.Color();
  const columns = [[-1, 0], [-0.32, 0.55], [0, 1], [0.32, 0.55], [1, 0]], rows = [[0, 0, 0.35], [0.55, 0.3, 0.7], [0.94, 1, 1], [1, 0, 0.5]];
  rows.forEach(([ry, ra, rw], j) => columns.forEach(([cx, ca], i) => {
    pos.push(cx * rw, ry, 0); c.lerpColors(edge, core, ca * ra); colr.push(c.r, c.g, c.b, ca * ra);
    if (i && j) { const k = j * 5 + i; index.push(k - 6, k - 5, k, k - 6, k, k - 1); }
  }));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 4));
  g.setIndex(index);
  return g;
}

export function createEffects({ scene, camera, world, bus }) {
  const map = atlas(), streak = ribbon();
  // Marca e fumaça usam material iluminado, para escurecerem junto com a sombra do lugar.
  const sprite = (opts, normal) => {
    const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, ...opts });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 cell;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = (vMapUv + cell.xy) * vec2(${1 / COLUMNS}, ${1 / ROWS});`);
      if (normal) sh.vertexShader = sh.vertexShader.replace('#include <defaultnormal_vertex>', normal);
      else { // longe (pela distância aparente, já contando a luneta) a marca cresce e escurece; cell.z limita o tanto perto de quinas
        sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
          float away = max(length((modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz) * 1.77 / projectionMatrix[1][1] - 11.0, 0.0) / 34.0;
          vColor.rgb *= mix(1.0, 0.35, min(away * 1.6, 1.0)); vColor.a *= 1.0 + min(away, 1.0);`)
          .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xy *= 1.0 + min(away * 2.6, cell.z);');
      }
    };
    m.customProgramCacheKey = () => (normal ? 'fumaca' : 'marca');
    return m;
  };
  const onWall = sprite({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  // a fumaça recebe luz como um volume (de cima e da câmera), não como um plano que gira
  const cloud = sprite({}, 'vec3 transformedNormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz + vec3(0.0, 0.0, 0.7));');
  const soot = new THREE.MeshLambertMaterial({ map: burn(), vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const fumes = cloudMaterial();
  fumes.uniforms.map.value = billows();
  scene.traverse((o) => { if (o.isDirectionalLight) fumes.uniforms.sun.value.copy(o.position).sub(o.target.position).normalize(); });
  const glow = { vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false };

  /** Lote instanciado. Com sprite, cada instância tem cor com opacidade e célula da textura. */
  function batch(geometry, material, max, order = 0) {
    const mesh = new THREE.InstancedMesh(geometry, material, max);
    const isSprite = material === onWall || material === cloud || material === soot;
    const isCloud = material === fumes;
    const tints = new THREE.InstancedBufferAttribute(new Float32Array(max * (isSprite || isCloud ? 4 : 3)).fill(1), isSprite || isCloud ? 4 : 3).setUsage(THREE.DynamicDrawUsage);
    if (isSprite) {
      geometry.setAttribute('color', tints);
      geometry.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage));
      mesh.receiveShadow = true;
    } else if (isCloud) {
      geometry.setAttribute('tone', tints);
      geometry.setAttribute('fx', new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage));
    } else mesh.instanceColor = tints;
    mesh.userData.tints = tints;
    mesh.renderOrder = order;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceMatrix.array.fill(0);
    mesh.frustumCulled = false; // o lote inteiro é um desenho só
    mesh.matrixAutoUpdate = false;
    mesh.raycast = () => {};
    mesh.count = 1; // instância de tamanho zero: compila o shader já no primeiro quadro, sem engasgo no 1º tiro
    scene.add(mesh);
    return mesh;
  }
  const quad = () => new THREE.PlaneGeometry(2, 2);
  const meshes = {
    holes: batch(quad(), onWall, DECALS, 1), slashes: batch(quad(), onWall, SLASHES, 1), stains: batch(quad(), onWall, STAINS, 1), puffs: batch(quad(), cloud, PUFFS, 2),
    bits: batch(new THREE.IcosahedronGeometry(0.6, 0), matte(0xffffff, { flatShading: true }), BITS),
    sparks: batch(streak, new THREE.MeshBasicMaterial({ ...glow, blending: THREE.AdditiveBlending }), SPARKS, 3),
    tracers: batch(streak, new THREE.MeshBasicMaterial(glow), TRACERS, 4),
  };
  const heavy = { scorch: batch(quad(), soot, SCORCHES, 0), clouds: batch(quad(), fumes, CLOUDS + FLASHES, 2.5) }; // granadas
  const all = { ...meshes, ...heavy };
  let warm = 3;

  let muzzle = null;
  let amount = 1, blast = BLAST[1];
  let category = 'rifle';

  const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), p = new THREE.Vector3(), v = new THREE.Vector3(), q = new THREE.Vector3(), back = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0), SIDE = new THREE.Vector3(1, 0, 0);
  const probe = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), surface: '' };

  /** Grava a instância: eixos (já normalizados) x tamanhos + posição. */
  function put(mesh, i, ax, ay, az, sx, sy, sz, at) {
    const m = mesh.instanceMatrix.array, o = i * 16;
    m[o] = ax.x * sx; m[o + 1] = ax.y * sx; m[o + 2] = ax.z * sx; m[o + 3] = 0;
    m[o + 4] = ay.x * sy; m[o + 5] = ay.y * sy; m[o + 6] = ay.z * sy; m[o + 7] = 0;
    m[o + 8] = az.x * sz; m[o + 9] = az.y * sz; m[o + 10] = az.z * sz; m[o + 11] = 0;
    m[o + 12] = at.x; m[o + 13] = at.y; m[o + 14] = at.z; m[o + 15] = 1;
  }
  function tint(mesh, i, color, k = 1) { const c = mesh.userData.tints.array, o = i * 3; c[o] = color.r * k; c[o + 1] = color.g * k; c[o + 2] = color.b * k; }
  function tintSprite(mesh, i, color, alpha, cell) {
    const c = mesh.userData.tints.array, o = i * 4, a = mesh.geometry.attributes.cell.array;
    c[o] = color.r; c[o + 1] = color.g; c[o + 2] = color.b; c[o + 3] = alpha;
    a[i * 3] = cell % COLUMNS; a[i * 3 + 1] = Math.floor(cell / COLUMNS);
  }
  function commit(mesh, n) {
    if (n > 0) {
      mesh.instanceMatrix.needsUpdate = mesh.userData.tints.needsUpdate = true;
      const extra = mesh.geometry.attributes.cell || mesh.geometry.attributes.fx;
      if (extra) extra.needsUpdate = true;
    }
    mesh.count = n;
    mesh.visible = n > 0;
  }

  // ---- marcas na parede (anel: a mais antiga dá lugar à nova)
  function marks(mesh, max) { return { mesh, max, next: 0, used: 0 }; }
  const holes = marks(meshes.holes, DECALS), slashes = marks(meshes.slashes, SLASHES), burns = marks(heavy.scorch, SCORCHES), stains = marks(meshes.stains, STAINS);

  /** Se a borda da marca cairia fora da face (quina de caixa), puxa a marca para dentro. */
  function keepOnFace(at, n, axis, radius) {
    let shift = 0;
    for (let s = -1; s <= 1; s += 2) {
      q.copy(at).addScaledVector(axis, s * radius).addScaledVector(n, 0.03);
      v.copy(n).negate();
      if (!world.raycast(q, v, 0.05, probe)) shift -= s;
    }
    if (shift) at.addScaledVector(axis, shift * radius * 0.85);
  }
  /** Quanto do raio cabe na face em volta do ponto, em passos (0 = nada). Também recusa o que sairia do outro lado de uma parede fina. */
  function fit(at, n, ax, ay, radius) {
    for (let f = 1; f > 0.3; f -= 0.22) {
      let ok = true;
      for (let i = 0; i < 8 && ok; i++) {
        const a = i * Math.PI / 4, r = radius * f * 0.85;
        back.copy(ax).multiplyScalar(Math.cos(a)).addScaledVector(ay, Math.sin(a));
        q.copy(at).addScaledVector(n, 0.06);
        const blocked = world.raycast(q, back, r, probe);
        q.addScaledVector(back, r);
        if (blocked) { back.negate(); ok = !world.raycast(q, back, r, probe) || probe.distance < 0.05; } else { v.copy(n).negate(); ok = world.raycast(q, v, 0.12, probe); }
      }
      if (ok) return f;
    }
    return 0;
  }
  function mark(set, point, normal, sx, sy, angle, color, cell) {
    z.copy(normal).normalize();
    x.crossVectors(Math.abs(z.y) > 0.9 ? SIDE : UP, z).normalize();
    y.crossVectors(z, x);
    p.copy(point);
    if (set === holes) { keepOnFace(p, z, x, sx * 0.9); keepOnFace(p, z, y, sx * 0.5); }
    const c = Math.cos(angle), s = Math.sin(angle);
    q.copy(x).multiplyScalar(c).addScaledVector(y, s);
    v.crossVectors(z, q);
    const i = set.next;
    p.addScaledVector(z, 0.002 + (i % 8) * 0.0004); // marcas sobrepostas não piscam
    put(set.mesh, i, q, v, z, sx, sy, 1, p);
    tintSprite(set.mesh, i, color, 1, cell);
    if (set === stains) owner[i] = 0;
    if (set === holes) { // só cresce de longe o que couber na face
      let room = 2.6;
      for (let k = 0; k < 4 && room > 0.3; k++) {
        back.copy(k < 2 ? x : y).multiplyScalar(k % 2 ? 1 : -1);
        while (room > 0.3) { q.copy(p).addScaledVector(back, sx * 0.6 * (1 + room)).addScaledVector(z, 0.03); v.copy(z).negate(); if (world.raycast(q, v, 0.06, probe)) break; room -= 0.75; }
      }
      set.mesh.geometry.attributes.cell.array[i * 3 + 2] = Math.max(room, 0.3);
    }
    set.next = (i + 1) % set.max;
    set.used = Math.min(set.used + 1, set.max);
    commit(set.mesh, set.used);
  }

  // ---- partículas: posição calculada direto da idade, igual em qualquer FPS
  const make = (n) => Array.from({ length: n }, () => ({
    live: false, age: 0, life: 1, drag: 3, gravity: 0, size: 0.1, stretch: 0, spin: 0, roll: 0, alpha: 1, cell: 0,
    at: new THREE.Vector3(), vel: new THREE.Vector3(), axis: new THREE.Vector3(), color: new THREE.Color(),
  }));
  const pool = (mesh, n) => ({ mesh, items: make(n), next: 0, on: false });
  const puffs = pool(meshes.puffs, PUFFS), bits = pool(meshes.bits, BITS), sparkles = pool(meshes.sparks, SPARKS);

  /** velocidade = normal * push + espalhamento aleatório */
  function spawn(set, point, normal, push, scatter, color) {
    const o = set.items[set.next = (set.next + 1) % set.items.length];
    set.on = true;
    o.live = true; o.age = 0; o.spin = rand(-14, 14); o.roll = rand(0, 6.28);
    o.at.copy(point).addScaledVector(normal, 0.02);
    o.vel.set(rand(-1, 1), rand(-1, 1), rand(-1, 1));
    const into = o.vel.dot(normal);
    if (into < 0) o.vel.addScaledVector(normal, -2 * into); // nunca para dentro da parede
    o.vel.multiplyScalar(scatter).addScaledVector(normal, push);
    o.axis.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
    o.color.copy(color);
    return o;
  }
  const many = (n) => (n > 0 ? Math.max(1, Math.round(n * amount)) : 0);
  // Longe cresce um pouco (para ler o impacto), perto encolhe (para não tampar a visão).
  const sizeFor = (point) => Math.min(Math.max(camera.position.distanceTo(point) / 9, 0.5), 3);

  /** Poeira em duas camadas: um sopro denso e rápido e uma nuvem fraca que demora a sumir. */
  function dust(point, normal, color, n, size, alpha = 0.8) {
    for (let i = many(n); i > 0; i--) {
      const slow = i % 3 === 1;
      const o = spawn(puffs, point, normal, slow ? rand(0.3, 0.8) : rand(0.6, 2.4), slow ? 0.35 : 0.6, color);
      o.life = slow ? rand(0.7, 1) : rand(0.3, 0.5); o.drag = 5; o.gravity = slow ? -0.12 : 0.3; o.spin = rand(-0.8, 0.8);
      o.size = size * (slow ? rand(1.2, 1.6) : rand(0.6, 1)); o.alpha = alpha * (slow ? 0.55 : 1); o.cell = Math.random() < 0.5 ? CELL.smoke : CELL.smoke2;
    }
  }
  function chips(point, normal, color, n, size) {
    for (let i = many(n); i > 0; i--) {
      const o = spawn(bits, point, normal, rand(0.8, 2.6), 1.3, color);
      o.life = rand(0.35, 0.6); o.drag = 1.2; o.gravity = 11; o.size = size * rand(0.45, 1.2); o.color.multiplyScalar(rand(0.75, 1.1));
    }
  }
  function sparks(point, normal, n, size) {
    for (let i = many(n); i > 0; i--) {
      const o = spawn(sparkles, point, normal, rand(1, 4.5), 3, Math.random() < 0.6 ? C.hot : C.ember);
      o.life = rand(0.1, 0.32); o.drag = 3; o.gravity = 9; o.size = size * rand(0.7, 1.2); o.stretch = rand(16, 34);
    }
  }

  function drawPuff(o, n, k) {
    z.subVectors(camera.position, p);
    const dist = z.length() || 1; z.divideScalar(dist);
    const s = o.size * (0.45 + 0.75 * (1 - Math.exp(-5 * k)));
    p.addScaledVector(z, Math.min(s * 0.6, dist * 0.3)); // à frente do ponto: não é cortada pela parede
    x.crossVectors(Math.abs(z.y) > 0.98 ? SIDE : UP, z).normalize(); y.crossVectors(z, x);
    const a = o.roll + o.spin * o.age, c = Math.cos(a), sn = Math.sin(a);
    q.copy(x).multiplyScalar(c).addScaledVector(y, sn); v.crossVectors(z, q);
    put(meshes.puffs, n, q, v, z, s, s, 1, p);
    // perto demais do olho ela some, para não tampar a visão
    tintSprite(meshes.puffs, n, o.color, o.alpha * (1 - k) ** 1.4 * Math.min(dist / 0.8, 1), o.cell);
  }
  function drawSpark(o, n, k, e) {
    y.copy(o.vel).multiplyScalar(e); y.y -= o.gravity * o.age;
    y.normalize();
    z.subVectors(camera.position, p);
    x.crossVectors(y, z);
    if (x.lengthSq() < 1e-8) x.crossVectors(y, Math.abs(y.y) > 0.9 ? SIDE : UP);
    x.normalize(); z.crossVectors(x, y);
    put(meshes.sparks, n, x, y, z, o.size, o.size * o.stretch * (1 - k * 0.6), 1, p);
    tint(meshes.sparks, n, o.color, 1 - k * k);
  }
  function drawBit(o, n, k) { // gira em torno de um eixo próprio
    y.copy(o.axis);
    x.crossVectors(y, Math.abs(y.y) > 0.9 ? SIDE : UP).normalize();
    z.crossVectors(x, y);
    const a = o.spin * o.age, s = o.size * (1 - k ** 3);
    q.copy(x).multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a));
    z.crossVectors(q, y);
    put(meshes.bits, n, q, y, z, s, s * 0.35, s * 0.6, p);
    tint(meshes.bits, n, o.color);
  }
  function drawParticles(set, dt) {
    let n = 0;
    for (let i = 0; i < set.items.length; i++) {
      const o = set.items[i];
      if (!o.live) continue;
      if (o.age >= o.life) { o.live = false; continue; }
      const k = o.age / o.life, e = Math.exp(-o.drag * o.age);
      p.copy(o.at).addScaledVector(o.vel, (1 - e) / o.drag);
      p.y -= 0.5 * o.gravity * o.age * o.age;
      if (set === puffs) drawPuff(o, n, k); else if (set === sparkles) drawSpark(o, n, k, e); else drawBit(o, n, k);
      o.age += dt; // só depois de desenhar: o quadro do tiro já mostra o nascimento
      n++;
    }
    commit(set.mesh, n);
    set.on = n > 0;
  }

  // ---- traçantes
  const tracers = Array.from({ length: TRACERS }, () => ({ live: false, fresh: false, from: new THREE.Vector3(), to: new THREE.Vector3(), head: 0, spec: TRACER.rifle }));
  let nextTracer = 0, tracersOn = false;
  // Rastro inteiro da bala (só no Battle Royale): um fio claro da arma até onde ela bateu, que nasce com a bala e some em menos de um segundo.
  // Uma chamada de desenho para todos; quem anima é a placa de vídeo, o processador só escreve quando alguém atira.
  const TRAILS = 96, TRAIL_LIFE = 0.8; let path = null, trailAt = 0, trailTime = 0, trailEnd = 0, trailsOn = false;
  function makePath() {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = TRAILS;
    for (const [name, size] of [['a', 4], ['b', 4]]) { const at = new THREE.InstancedBufferAttribute(new Float32Array(TRAILS * size).fill(-99), size); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, at); }
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, uniforms: { t: { value: 0 }, px: { value: 0.002 } },
      vertexShader: `attribute vec4 a, b; uniform float t, px; varying float vAcross, vAlpha;
        void main() { vec3 d = b.xyz - a.xyz; float len = length(d), age = t - a.w; vAcross = position.x; vAlpha = 0.0; if (age < 0.0 || age > ${TRAIL_LIFE.toFixed(2)} + len / b.w) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          d /= len; float s = position.y * min(age * b.w, len), old = (age - s / b.w) / ${TRAIL_LIFE.toFixed(2)}; vec3 p = a.xyz + d * s, eye = cameraPosition - p, side = cross(d, eye); float far = length(eye);
          side = dot(side, side) < 1e-8 ? vec3(0.0, 1.0, 0.0) : normalize(side); p += side * position.x * max(0.013, far * px / projectionMatrix[1][1]);
          vAlpha = pow(clamp(1.0 - old, 0.0, 1.0), 1.25) * smoothstep(0.4, 2.0, far) * 0.85; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `varying float vAcross, vAlpha; void main() { float x = abs(vAcross); gl_FragColor = vec4(mix(vec3(1.0, 0.97, 0.88), vec3(1.0, 0.72, 0.32), x), vAlpha * (1.0 - x * x)); }` }));
    m.frustumCulled = false; m.raycast = () => {}; m.visible = false; m.renderOrder = 4; m.name = 'rastros'; scene.add(m); return m;
  }
  function trace(from, to, speed) {
    if (!trailsOn || from.distanceToSquared(to) < 4) return; path ??= makePath(); const { a, b } = path.geometry.attributes, i = trailAt = (trailAt + 1) % TRAILS;
    a.setXYZW(i, from.x, from.y, from.z, trailTime); b.setXYZW(i, to.x, to.y, to.z, speed); a.needsUpdate = b.needsUpdate = true; path.visible = true; trailEnd = Math.max(trailEnd, trailTime + TRAIL_LIFE + from.distanceTo(to) / speed);
  }
  function runTrails(dt) { trailTime += dt; if (path?.visible) { const u = path.material.uniforms; u.t.value = trailTime; u.px.value = 2.8 / innerHeight; if (trailTime > trailEnd) path.visible = false; } }
  bus.on('trails', ({ on }) => { trailsOn = on; if (on) { path ??= makePath(); path.visible = true; trailEnd = trailTime + 0.2; } else if (path) path.visible = false; }); // um instante visível: o shader compila no começo, não no primeiro tiro
  function drawTracers(dt) {
    let n = 0, alive = false;
    for (const t of tracers) {
      if (!t.live) continue;
      if (t.fresh) { // só agora: a arma já foi posicionada neste quadro
        t.fresh = false;
        if (muzzle) muzzle(t.from);
        else t.from.copy(camera.position).addScaledVector(q.set(0.12, -0.12, -0.6).applyQuaternion(camera.quaternion), 1);
        if (!Number.isFinite(t.from.x + t.from.y + t.from.z)) { t.live = false; continue; }
        t.head = t.spec[1] * 0.75; trace(t.from, t.to, t.spec[2]);
      } else t.head += t.spec[2] * dt;
      y.subVectors(t.to, t.from);
      const dist = y.length(), tail = Math.max(t.head - t.spec[1], 0);
      if (dist < 1.5 || tail >= dist) { t.live = false; continue; }
      alive = true;
      y.divideScalar(dist);
      // some ao passar da boca do cano para não cobrir a arma
      const a = Math.min(tail + 0.25, dist), b = Math.min(t.head, dist);
      p.copy(t.from).addScaledVector(y, a);
      z.subVectors(camera.position, p);
      x.crossVectors(y, z);
      if (x.lengthSq() < 1e-8) x.crossVectors(y, UP);
      x.normalize(); z.crossVectors(x, y);
      // engrossa com a distância para continuar visível lá longe
      const w = t.spec[0] * (1 + Math.min(p.distanceTo(camera.position), 40) * 0.035);
      put(meshes.tracers, n, x, y, z, w, Math.max(b - a, 0.01), 1, p);
      n++;
    }
    commit(meshes.tracers, n);
    return alive;
  }

  // ---- nuvens das granadas: tudo em função da idade, como as outras partículas
  const clouds = { mesh: heavy.clouds, next: 0, on: false, items: Array.from({ length: CLOUDS + FLASHES }, () => ({
    live: false, age: 0, life: 1, mode: FULL, kind: CLOUD, cell: 0, drag: 5, rise: 0, from: 1, to: 1, grow: 5, stretch: 1, roll: 0, spin: 0,
    heat: 0, cool: 1, alpha: 1, hold: 0.4, wear: 0.5, ground: 0, at: new THREE.Vector3(), vel: new THREE.Vector3(), color: new THREE.Color() })) };
  const dir = new THREE.Vector3(), floor = new THREE.Vector3(), floorN = new THREE.Vector3(), sunny = new THREE.Vector3(), tone = new THREE.Color();

  /** size cresce de from até to; hold = fração da vida antes de começar a sumir; wear = quanto a nuvem se desfaz no fim. */
  function puff(kind, mode, at, color, alpha, life, from, to, ground) {
    return fill(clouds.items[clouds.next = (clouds.next + 1) % CLOUDS], kind, mode, at, color, alpha, life, from, to, ground);
  }
  function fill(o, kind, mode, at, color, alpha, life, from, to, ground) {
    clouds.on = o.live = true; o.age = 0; o.kind = kind; o.mode = mode; o.cell = Math.random() < 0.5 ? 0 : 1;
    o.at.copy(at); o.vel.set(0, 0, 0); o.color.copy(color); o.alpha = alpha; o.life = life; o.from = from; o.to = to; o.ground = ground;
    o.drag = 6; o.rise = 0; o.grow = 6; o.stretch = 1; o.roll = rand(0, 6.28); o.spin = 0; o.heat = 0; o.cool = 1; o.hold = 0.4; o.wear = 0.5;
    return o;
  }
  /** Velocidade na direção `dir`, encurtada se houver parede no caminho. */
  function push(o, speed) {
    const way = speed / o.drag;
    if (world.raycast(o.at, dir, way, probe)) speed *= Math.max(probe.distance - o.to * 0.3, 0) / way;
    o.vel.copy(dir).multiplyScalar(speed);
  }
  function drawClouds(dt) {
    const m = heavy.clouds, tones = m.userData.tints.array, fx = m.geometry.attributes.fx.array;
    let n = 0;
    for (let i = 0; i < clouds.items.length; i++) {
      const o = clouds.items[i];
      if (!o.live) continue;
      if (o.age >= o.life) { o.live = false; continue; }
      const k = o.age / o.life, s = o.from + (o.to - o.from) * (1 - Math.exp(-o.grow * o.age));
      p.copy(o.at).addScaledVector(o.vel, (1 - Math.exp(-o.drag * o.age)) / o.drag);
      p.y += o.rise * o.age;
      let alpha = o.alpha * (1 - smooth(o.hold, 1, k));
      if (o.mode === FLAT) { z.copy(floorN.set(0, 1, 0)); x.copy(SIDE); y.crossVectors(z, x); put(m, n, x, y, z, s, s, 1, p); } else {
        z.subVectors(camera.position, p);
        const dist = z.length() || 1; z.divideScalar(dist);
        if (o.mode === JET) {
          y.copy(o.vel).normalize(); x.crossVectors(y, z);
          if (x.lengthSq() < 1e-6) x.copy(SIDE);
          x.normalize(); z.crossVectors(x, y);
          put(m, n, x, y, z, s, s * o.stretch, 1, p);
        } else {
          p.addScaledVector(z, Math.min(s * 0.35, dist * 0.3));
          x.crossVectors(Math.abs(z.y) > 0.98 ? SIDE : UP, z).normalize(); y.crossVectors(z, x);
          const a = o.roll + o.spin * o.age, c = Math.cos(a), sn = Math.sin(a);
          q.copy(x).multiplyScalar(c).addScaledVector(y, sn); v.crossVectors(z, q);
          put(m, n, q, v, z, s, s, 1, p);
        }
        if (o.kind === CLOUD) alpha *= smooth(0.35, 1.3, dist / s); // em cima do olho ela some
      }
      const t = n * 4;
      tones[t] = o.color.r; tones[t + 1] = o.color.g; tones[t + 2] = o.color.b; tones[t + 3] = alpha;
      fx[t] = o.kind + o.cell * 4; fx[t + 1] = o.heat * Math.max(1 - o.age / o.cool, 0); fx[t + 2] = o.wear * k * k; fx[t + 3] = o.ground;
      o.age += dt;
      n++;
    }
    commit(m, n);
    clouds.on = n > 0;
  }

  /** Acha o chão embaixo do ponto: preenche floor e floorN. Devolve a superfície, ou '' se está alto demais. */
  function findFloor(at, reach) {
    q.copy(at); q.y += 0.12; v.set(0, -1, 0);
    if (!world.raycast(q, v, reach, probe)) { floor.copy(at); floor.y = -999; floorN.copy(UP); return ''; }
    floor.copy(probe.point); floorN.copy(probe.normal);
    return probe.surface;
  }
  /** Na sombra a fumaça e a poeira ficam mais escuras. */
  function shadeAt(at) {
    sunny.copy(fumes.uniforms.sun.value); q.copy(at); q.y += 0.6;
    return world.raycast(q, sunny, 60, probe) ? 0.6 : 1;
  }
  function scorch(at, n, half) {
    z.copy(n); x.crossVectors(Math.abs(z.y) > 0.9 ? SIDE : UP, z).normalize(); y.crossVectors(z, x);
    const f = fit(at, z, x, y, half);
    if (f) mark(burns, at, n, half * f, half * f, rand(0, 6.28), C.white, 0);
    return f;
  }

  // Tremor: uma soma de ondas em função do tempo desde a explosão, igual em qualquer FPS.
  const shake = { x: 0, y: 0, roll: 0 }, jolts = Array.from({ length: 4 }, () => ({ t: 9, power: 0, turn: 0, time: 0.45 }));
  let nextJolt = 0, shaking = false, limit = SHAKE.max * 1.5;
  function updateShake(dt) {
    shake.x = shake.y = shake.roll = 0; shaking = false; limit = SHAKE.max * 1.5;
    for (let i = 0; i < jolts.length; i++) {
      const j = jolts[i];
      if ((j.t += dt) >= j.time) continue;
      shaking = true; limit = Math.max(limit, j.power * 1.5);
      const left = 1 - j.t / j.time, e = j.power * left * left * smooth(0, 0.03, j.t);
      shake.x += e * (0.75 * Math.sin(j.t * 47 + 1.2) + 0.35 * Math.sin(j.t * 83 + j.turn));
      shake.y += e * (0.55 * Math.sin(j.t * 41 + j.turn) + 0.3 * Math.sin(j.t * 71));
      shake.roll += e * 0.8 * Math.sin(j.t * 36 + j.turn * 2);
    }
    const max = limit; // várias juntas não passam disto
    shake.x = Math.min(Math.max(shake.x, -max), max); shake.y = Math.min(Math.max(shake.y, -max), max); shake.roll = Math.min(Math.max(shake.roll, -max), max);
  }

  // Rastro: cada granada no ar é reconhecida pela última posição; um sopro a cada tantos metros.
  const trails = Array.from({ length: 8 }, () => ({ at: new THREE.Vector3(), seen: -9, left: 0 }));
  let clock = 0;

  // ---- eventos
  bus.on('explode', (e) => burst(e, HE));
  bus.on('bombaCaiu', (e) => burst(e, BOMB));
  bus.on('bombExplode', (e) => burst(e, C4));
  function burst(e, K) {
    const surface = findFloor(e.position, 1.4), s = SURFACES[surface || e.surface] || SURFACES.concrete, g = blast.grow * K.size, S = K.size, V = K.speed, L = K.life, low = floor.y;
    const shade = shadeAt(e.position);
    let room = 0;
    if (surface) room = floorN.y > 0.98 ? scorch(floor, floorN, K.scorch) : 0;
    dir.copy(e.position); dir.y = Math.max(dir.y, low + 0.45 * S); q.copy(dir);
    const centre = sunny.copy(q);
    let o;
    if (room) {
      p.copy(floor); p.y += 0.04;
      o = puff(GLOW, FLAT, p, C.halo, 0.85, 0.3 * L, 5.5 * room * S, 6 * room * S, -999); o.hold = 0;
      o = puff(RING, FLAT, p, tone.copy(s.dustColor).multiplyScalar(shade), 0.55, 0.42 * L, 0.6, 5.2 * room * S, low); o.grow = 9 / L; o.hold = 0.15;
    }
    if (surface) {
      const ring = Math.round(blast.ring * K.many);
      for (let i = 0; i < ring; i++) { // onda de poeira rente ao chão
        const a = ((i + rand(-0.3, 0.3)) / ring) * Math.PI * 2;
        p.copy(floor); p.y += 0.22; dir.set(Math.cos(a), 0, Math.sin(a));
        o = puff(CLOUD, FULL, p, tone.copy(s.dustColor).multiplyScalar(shade * rand(0.7, 0.95)), 0.5, rand(0.75, 1.15) * L, 0.3 * g, rand(0.65, 0.95) * g, low);
        o.drag = 4.2; o.rise = rand(0.1, 0.35); o.spin = rand(-0.8, 0.8); o.grow = 4; o.hold = 0.15; push(o, rand(10, 14) * V);
      }
      for (let i = 0; i < blast.jets * K.many; i++) { // jatos de terra
        const a = rand(0, 6.28), up = rand(1, 2.6);
        p.copy(floor); p.y += 0.1; dir.set(Math.cos(a), up, Math.sin(a)).normalize();
        o = puff(CLOUD, JET, p, tone.copy(s.dustColor).multiplyScalar(shade * rand(0.28, 0.45)), 0.85, rand(0.45, 0.7) * L, 0.14 * S, rand(0.3, 0.42) * S, low);
        o.drag = 5; o.stretch = rand(2.6, 3.8); o.hold = 0.2; o.roll = 0; o.wear = 0.7; push(o, rand(9, 16) * V);
      }
    }
    for (let i = 0; i < blast.smoke * K.many; i++) { // coluna de fumaça que sobe
      dir.set(rand(-1, 1), rand(0, 0.8), rand(-1, 1)).normalize();
      o = puff(CLOUD, FULL, centre, tone.setRGB(1.06, 1, 0.94).multiplyScalar(rand(0.06, 0.13) * shade), 0.7, rand(1.6, 2.05) * L, 0.6 * g, rand(1.2, 1.7) * g, low);
      o.heat = rand(0.6, 0.85); o.cool = rand(0.35, 0.55) * L; o.rise = rand(1.2, 1.9) * V; o.spin = rand(-0.5, 0.5); o.grow = 2.6; o.hold = 0.18; o.wear = 0.75; push(o, rand(3, 8) * V);
    }
    for (let i = 0; i < blast.fire * K.many; i++) { // bola de fogo que vira fumaça escura
      dir.set(rand(-1, 1), rand(-0.15, 1), rand(-1, 1)).normalize();
      o = puff(CLOUD, FULL, centre, tone.setRGB(1.08, 1, 0.92).multiplyScalar(rand(0.04, 0.1) * shade), 0.95, rand(0.8, 1.35) * L, 0.5 * g, rand(0.85, 1.35) * g, low);
      o.heat = rand(0.85, 1.15); o.cool = rand(0.4, 0.7) * L; o.rise = rand(0.6, 1.3) * V; o.spin = rand(-0.9, 0.9); o.grow = 9; o.drag = 7; o.hold = 0.25; o.wear = 0.7; push(o, rand(5, 15) * V);
    }
    // clarão por último, para somar por cima das nuvens: miolo por ~60 ms e halo
    o = puff(GLOW, FULL, centre, C.flash, 1, 0.085 * Math.sqrt(L), 2.6 * K.flash, 3.8 * K.flash, low); o.grow = 30; o.hold = 0.55;
    o = puff(GLOW, FULL, centre, C.halo, 0.6, 0.26 * L, 4 * K.flash, 5.4 * K.flash, low); o.hold = 0;
    const size = sizeFor(centre);
    for (let i = 0; i < blast.sparks * K.bits; i++) {
      o = spawn(sparkles, centre, UP, rand(1, 6) * V, rand(6, 15) * V, Math.random() < 0.5 ? C.hot : C.ember);
      o.life = rand(0.35, 0.9) * L; o.drag = 1.9; o.gravity = 9; o.size = 0.022 * size * rand(0.7, 1.3); o.stretch = rand(18, 34);
    }
    for (let i = 0; i < blast.bits * K.bits; i++) {
      o = spawn(bits, centre, UP, rand(3, 8) * V, rand(3, 7) * V, s.chipColor);
      o.life = rand(0.6, 1.1) * L; o.drag = 0.8; o.gravity = 15; o.size = 0.045 * K.bits * Math.min(size, 2) * rand(0.6, 1.5); o.color.multiplyScalar(rand(0.35, 0.8));
    }
    // fuligem também na parede mais próxima
    let near = 1.1, axis = -1;
    q.copy(centre);
    for (let i = 0; i < 4; i++) { dir.set(i === 0 ? 1 : i === 1 ? -1 : 0, 0, i === 2 ? 1 : i === 3 ? -1 : 0); if (world.raycast(centre, dir, near, probe)) { near = probe.distance; axis = i; floor.copy(probe.point); floorN.copy(probe.normal); } }
    if (axis >= 0 && Math.abs(floorN.y) < 0.1) scorch(floor, floorN, (1.25 - near * 0.5) * K.scorch / HE.scorch);
    // tremor conforme a distância
    const power = 1 - camera.position.distanceTo(e.position) / K.reach;
    if (power > 0) { const j = jolts[nextJolt = (nextJolt + 1) % jolts.length]; j.t = 0; j.time = K.time; j.power = SHAKE.max * K.shake * power * power; j.turn = rand(0, 6.28); shaking = true; }
  }
  bus.on('flash', (e) => { // o branco na tela é do HUD; aqui só o estouro no mundo
    const surface = findFloor(e.position, 1.2), low = floor.y, shade = shadeAt(e.position);
    const centre = sunny.copy(e.position); centre.y = Math.max(centre.y, low + 0.2);
    let o;
    if (surface && floorN.y > 0.98) { p.copy(floor); p.y += 0.04; o = puff(GLOW, FLAT, p, C.white, 0.7, 0.22, 2.4, 2.8, -999); o.hold = 0; o.color.multiplyScalar(2); }
    for (let i = 0; i < blast.flash; i++) {
      dir.set(rand(-1, 1), rand(0, 1), rand(-1, 1)).normalize();
      o = puff(CLOUD, FULL, centre, tone.setScalar(rand(0.6, 0.8) * shade), 0.42, rand(0.9, 1.4), 0.16, rand(0.4, 0.65) * blast.grow, low);
      o.rise = rand(0.25, 0.6); o.spin = rand(-0.6, 0.6); o.grow = 3; o.hold = 0.1; o.wear = 0.6; push(o, rand(1, 3.5));
    }
    o = puff(GLOW, FULL, centre, C.white, 1, 0.1, 1.5, 2.3, low); o.grow = 25; o.hold = 0.5; o.color.multiplyScalar(9);
    o = puff(GLOW, FULL, centre, C.white, 0.5, 0.24, 2.6, 3.4, low); o.hold = 0; o.color.multiplyScalar(2);
    const size = sizeFor(centre);
    for (let i = blast.sparks >> 1; i > 0; i--) {
      o = spawn(sparkles, centre, UP, rand(0.5, 3), rand(4, 9), C.spark);
      o.life = rand(0.15, 0.4); o.drag = 3; o.gravity = 9; o.size = 0.015 * size * rand(0.7, 1.2); o.stretch = rand(16, 30);
    }
  });
  bus.on('shot', (e) => {
    category = CONFIG.weapons[e.weapon]?.category ?? 'rifle';
    const t = tracers[nextTracer = (nextTracer + 1) % TRACERS];
    t.live = t.fresh = tracersOn = true; t.spec = TRACER[category] || TRACER.rifle; t.to.copy(e.end);
  });
  // Tiro dos outros: sai da boca da arma deles, com clarão curto. Marca e lascas só perto, onde dá para ver.
  let nextFlash = 0, eyes = null; const seen = new THREE.Vector3(); // eyes: de quem são os olhos agora; o tiro dele sai da arma na tela
  bus.on('botShot', (e) => {
    if (!e.origin || !e.end || !Number.isFinite(e.origin.x + e.origin.y + e.origin.z + e.end.x + e.end.y + e.end.z)) return;
    const kind = CONFIG.weapons[e.weapon]?.category ?? 'rifle', t = tracers[nextTracer = (nextTracer + 1) % TRACERS];
    t.live = tracersOn = true; t.fresh = false; t.spec = TRACER[kind] || TRACER.rifle; const from = !e.replay && eyes?.() === e.character ? muzzle(seen) : e.origin; t.from.copy(from); t.to.copy(e.end); t.head = t.spec[1] * 0.75; trace(from, e.end, t.spec[2]);
    const far = camera.position.distanceTo(from), k = (kind === 'sniper' ? 1.5 : kind === 'pistol' ? 0.75 : 1) * Math.min(Math.max(far / 16, 0.8), 2) * rand(0.85, 1.15);
    p.subVectors(e.end, from).normalize().multiplyScalar(0.08).add(from);
    let o = fill(clouds.items[CLOUDS + (nextFlash = (nextFlash + 1) % FLASHES)], GLOW, FULL, p, C.flash, 1, 0.042, 0.17 * k, 0.24 * k, -999); o.hold = 0.5; o.grow = 40;
    o = fill(clouds.items[CLOUDS + (nextFlash = (nextFlash + 1) % FLASHES)], GLOW, FULL, p, C.halo, 0.55, 0.075, 0.42 * k, 0.55 * k, -999); o.hold = 0;
    if (e.hit === 'world' && e.surface && e.normal) { const d = camera.position.distanceTo(e.end); if (d < 40) impact(e.end, e.normal, e.surface, kind, d < 12 ? 0.6 : 0.3, d < 25); }
  });
  bus.on('impact', (e) => impact(e.point, e.normal, e.surface, category, 1, true));
  function impact(point, normal, surface, category, k, hole) {
    const s = SURFACES[surface] || SURFACES.concrete, size = sizeFor(point), big = category === 'sniper' ? 1.5 : category === 'pistol' ? 0.85 : 1;
    const half = (HOLE[category] || HOLE.rifle) * (surface === 'glass' ? 2 : 1) * rand(0.88, 1.12);
    if (hole) mark(holes, point, normal, half, half, rand(-s.turn, s.turn), s.raw, s.cells[Math.floor(Math.random() * s.cells.length)]);
    dust(point, normal, s.dustColor, s.dust * big * k, 0.26 * size * big);
    chips(point, normal, s.chipColor, s.chips * big * k, 0.036 * size);
    sparks(point, normal, s.sparks * big * k, 0.009 * size);
  }
  bus.on('knifeHit', (e) => {
    if (e.target !== 'world') return; // no corpo, quem responde é o evento 'hit'
    const s = SURFACES[e.surface] || SURFACES.concrete, long = e.heavy ? 0.2 : 0.15;
    mark(slashes, e.point, e.normal, long, long * 0.26, e.heavy ? rand(1.2, 1.5) : rand(0.35, 0.75) * (Math.random() < 0.5 ? 1 : -1), s.raw, CELL.scratch);
    dust(e.point, e.normal, s.dustColor, 2, 0.05, 0.35);
    chips(e.point, e.normal, s.chipColor, s.chips * 0.6, 0.012);
    sparks(e.point, e.normal, s.sparks * 0.7, 0.004);
  });
  // ---- sangue
  const RED = { mist: col(0x5c0a08), drop: col(0x6a0605), wall: col(0x6d0707), floor: col(0x5a0505) };
  const pools = Array.from({ length: 12 }, () => ({ c: null, wait: 0, age: 0, i: -1, half: 0, at: new THREE.Vector3(), n: new THREE.Vector3(), turn: 0 }));
  let nextPool = 0, poolsOn = false;
  /** Respingo no que estiver logo atrás de quem levou o tiro, e umas gotas no chão. */
  function splash(e, much) {
    dir.copy(e.direction).normalize(); q.copy(e.point);
    if (world.raycast(q, dir, 2.6, probe)) {
      floor.copy(probe.point); floorN.copy(probe.normal); const near = 1 - probe.distance / 2.6;
      z.copy(floorN); x.crossVectors(Math.abs(z.y) > 0.9 ? SIDE : UP, z).normalize(); y.crossVectors(z, x);
      const half = (0.16 + 0.2 * much) * (0.65 + 0.5 * near) * rand(0.8, 1.2), f = fit(floor, z, x, y, half);
      if (f) mark(stains, floor, floorN, half * f, half * f, rand(0, 6.28), RED.wall, near > 0.45 || much > 0.8 ? CELL.splat : CELL.drops);
    }
    if (Math.random() > 0.35 + 0.65 * much) return;
    p.copy(e.point).addScaledVector(dir, rand(0.25, 0.9)); p.x += rand(-0.25, 0.25); p.z += rand(-0.25, 0.25);
    if (findFloor(p, 2.4)) { z.copy(floorN); x.crossVectors(Math.abs(z.y) > 0.9 ? SIDE : UP, z).normalize(); y.crossVectors(z, x); const half = rand(0.14, 0.24), f = fit(floor, z, x, y, half); if (f) mark(stains, floor, floorN, half * f, half * f, rand(0, 6.28), RED.floor, CELL.drops); }
  }
  bus.on('death', (e) => { if (!e.character?.rig) return; const o = pools[nextPool = (nextPool + 1) % pools.length]; o.c = e.character; o.wait = 0.75; o.age = 0; o.i = -1; poolsOn = true; });
  /** Poça que se abre embaixo do corpo caído. */
  function drawPools(dt) {
    let any = false;
    for (const o of pools) {
      if (!o.c) continue;
      if (o.c.alive && o.i < 0) { o.c = null; continue; }
      any = true;
      if ((o.wait -= dt) > 0) continue;
      if (o.i < 0) {
        const b = o.c.rig.bones[1].matrixWorld.elements; p.set(b[12], b[13] + 0.1, b[14]);
        if (!findFloor(p, 1.6)) { o.c = null; continue; }
        z.copy(floorN); x.crossVectors(Math.abs(z.y) > 0.9 ? SIDE : UP, z).normalize(); y.crossVectors(z, x);
        const f = fit(floor, z, x, y, 0.78); if (!f) { o.c = null; continue; }
        o.half = 0.78 * f; o.at.copy(floor); o.n.copy(floorN); o.turn = rand(0, 6.28); o.i = stains.next; o.serial = ++serial;
        mark(stains, floor, floorN, 0.01, 0.01, o.turn, RED.floor, CELL.pool); owner[o.i] = o.serial;
      }
      if (owner[o.i] !== o.serial) { o.c = null; continue; } // a marca já foi reaproveitada
      o.age += dt; const u = Math.min(o.age / 6, 1), s = o.half * (0.18 + 0.82 * (1 - (1 - u) ** 2.4)), m = meshes.stains.instanceMatrix.array, k = o.i * 16;
      for (const a of [0, 4]) { const l = Math.hypot(m[k + a], m[k + a + 1], m[k + a + 2]) || 1; for (let j = 0; j < 3; j++) m[k + a + j] *= s / l; }
      meshes.stains.instanceMatrix.needsUpdate = true;
      if (u >= 1) o.c = null;
    }
    return any;
  }
  const owner = new Int32Array(STAINS); let serial = 0;
  function bleed(e) {
    const head = e.part === 'head', saved = head && e.helmet && !e.killed, much = Math.min(1, e.damage / 100 + (head ? 0.35 : 0) + (e.killed ? 0.3 : 0)) * (saved ? 0.4 : 1), size = sizeFor(e.point);
    dir.copy(e.direction).normalize(); back.copy(dir).negate();
    if (saved) sparks(e.point, back, 9, 0.008 * size); // a bala bateu no capacete
    for (let i = Math.max(1, Math.round((2 + 4 * much) * amount)); i > 0; i--) { // névoa: metade volta, metade sai do outro lado
      const o = spawn(puffs, e.point, i % 2 ? dir : back, rand(0.5, 2.2), 0.7, RED.mist);
      o.life = rand(0.28, 0.55); o.drag = 5; o.gravity = 1.2; o.spin = rand(-1.5, 1.5); o.size = (0.13 + 0.15 * much) * size * rand(0.7, 1.2); o.alpha = 0.85; o.cell = Math.random() < 0.5 ? CELL.smoke : CELL.smoke2;
    }
    for (let i = many(4 + 9 * much); i > 0; i--) {
      const o = spawn(bits, e.point, i % 3 ? dir : back, rand(1, 3.6), 1.4, RED.drop);
      o.life = rand(0.35, 0.7); o.drag = 1.4; o.gravity = 10; o.size = 0.021 * size * rand(0.5, 1.3);
    }
    if (!e.blast && camera.position.distanceTo(e.point) < 45) splash(e, much);
  }
  bus.on('hit', (e) => {
    bleed(e);
    const head = e.part === 'head', size = sizeFor(e.point);
    back.copy(e.direction).negate(); // de volta para quem atirou
    dust(e.point, back, C.cloth, 2, 0.16 * size, 0.45);
    chips(e.point, back, C.fleck, head ? 5 : 3, 0.016 * size);
  });
  bus.on('respawn', (e) => { // anel fraco de poeira no chão
    const at = e.character?.position;
    if (!at) return;
    for (let i = many(14), n = i; i > 0; i--) {
      const a = (i / n) * Math.PI * 2;
      p.set(at.x + Math.cos(a) * 0.3, at.y + 0.1, at.z + Math.sin(a) * 0.3);
      const o = spawn(puffs, p, UP, 0, 0, C.ground);
      o.vel.set(Math.cos(a) * 2.6, rand(0.1, 0.5), Math.sin(a) * 2.6);
      o.life = rand(0.6, 0.9); o.drag = 5; o.gravity = -0.1; o.spin = rand(-0.6, 0.6); o.size = rand(0.2, 0.3); o.alpha = 0.45; o.cell = i % 2 ? CELL.smoke : CELL.smoke2;
    }
  });

  const isIdle = (k) => {
    if (k === 'holes') return !holes.used;
    if (k === 'slashes') return !slashes.used;
    if (k === 'scorch') return !burns.used;
    if (k === 'stains') return !stains.used;
    if (k === 'clouds') return !clouds.on;
    return !(k === 'tracers' ? tracersOn : k === 'puffs' ? puffs.on : k === 'bits' ? bits.on : sparkles.on);
  };

  function applyQuality(q) {
    blast = BLAST[q.detail ?? 1] || BLAST[1];
    amount = q.particles * blast.few;
    fumes.uniforms.soft.value = blast.soft;
  }
  applyQuality(CONFIG.quality[CONFIG.settings.quality]);

  return {
    /** Tremor da câmera em radianos, para somar à rotação já pronta do quadro (não ao yaw/pitch guardado). */
    shake,
    /** Rastro leve de uma granada em voo. Chamar uma vez por quadro para cada granada. */
    trail(position, dt = 1 / 60) {
      let best = null, near = 60 * dt + 0.2, oldest = trails[0];
      for (let i = 0; i < trails.length; i++) {
        const t = trails[i], d = t.at.distanceTo(position);
        if (clock - t.seen < 0.15 && d < near) { best = t; near = d; }
        if (t.seen < oldest.seen) oldest = t;
      }
      if (!best) { oldest.at.copy(position); oldest.seen = clock; oldest.left = blast.gap; return; }
      let along = best.left;
      if (near > 0) dir.subVectors(position, best.at).divideScalar(near);
      for (; along <= near; along += blast.gap) {
        p.copy(best.at).addScaledVector(dir, along);
        const o = puff(CLOUD, FULL, p, C.trail, 0.17, 0.42, 0.07, 0.22, -999);
        o.grow = 5; o.hold = 0; o.rise = 0.1; o.age = dt * (1 - along / near);
      }
      best.left = along - near;
      best.at.copy(position); best.seen = clock;
    },
    setMuzzleSource(fn) { muzzle = fn; }, setEyes(fn) { eyes = fn; },
    update(dt) {
      clock += dt;
      if (shaking) updateShake(dt);
      if (clouds.on) drawClouds(dt);
      if (poolsOn) poolsOn = drawPools(dt);
      if (warm > 0) warm--;
      if (tracersOn) tracersOn = drawTracers(dt); runTrails(dt);
      if (puffs.on) drawParticles(puffs, dt);
      if (bits.on) drawParticles(bits, dt);
      if (sparkles.on) drawParticles(sparkles, dt);
      if (warm > 0) for (const k in all) { const m = all[k]; if (!m.count) m.instanceMatrix.array.fill(0, 0, 16); m.count = Math.max(m.count, 1); m.visible = true; m.instanceMatrix.needsUpdate = true; }
      else if (warm === 0) { warm = -1; for (const k in all) if (isIdle(k)) commit(all[k], 0); }
    },
    reset() {
      for (const t of tracers) t.live = false;
      for (const set of [puffs, bits, sparkles, clouds]) { set.on = false; for (const o of set.items) o.live = false; }
      for (const t of trails) t.seen = -9;
      for (const j of jolts) j.t = 9;
      shake.x = shake.y = shake.roll = 0; tracersOn = shaking = false; clock = 0;
      holes.next = holes.used = slashes.next = slashes.used = burns.next = burns.used = stains.next = stains.used = 0; for (const o of pools) o.c = null; poolsOn = false;
      for (const k in all) commit(all[k], 0);
      warm = 3;
    },
    setQuality(quality) {
      applyQuality(quality);
      warm = 3; // main.js refaz os materiais: compila de novo fora da hora do tiro
    },
    debug: { meshes, heavy, all, tracers },
  };
}
