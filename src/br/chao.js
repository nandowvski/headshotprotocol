// Relevo miúdo do chão da ilha, feito na hora e repetido a cada 3 m: R capim, G terra e pedrinhas, B pedra rachada, A manchas.
// A luz do sol já vem gravada em cada canal (0,5 = cor lisa): parece fundo e não custa nada por quadro.
import * as THREE from 'three';

const N = 512, M = N - 1;
export function groundDetail(anisotropy = 4) {
  let s = 7; const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0) >>> 0) / 2 ** 32;
  const lattice = Float32Array.from({ length: 64 * 64 }, rnd), layer = () => new Float32Array(N * N);
  /** Ruído liso que emenda nas bordas. n: células por lado. */
  const noise = (x, y, n, o = 0) => { x = x / N * n; y = y / N * n; const i = Math.floor(x), k = Math.floor(y), u = x - i, v = y - k, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), q = (p, r) => lattice[(((r % n) + n) % n * 61 + ((p % n) + n) % n * 7 + o * 131) & 4095]; return (q(i, k) * (1 - a) + q(i + 1, k) * a) * (1 - b) + (q(i, k + 1) * (1 - a) + q(i + 1, k + 1) * a) * b; };
  // capim: milhares de folhinhas curvas, cada uma mais clara na ponta, umas por cima das outras
  const grass = layer(); for (let i = 0; i < N * N; i++) grass[i] = 0.12 * noise(i & M, i >> 9, 40);
  for (let i = 0; i < 9500; i++) {
    let x = rnd() * N, y = rnd() * N, a = rnd() * 6.283; const long = 9 + rnd() * 17, bend = (rnd() - 0.5) * 0.11, top = 0.3 + 0.7 * (i / 9500) * (0.5 + 0.5 * rnd()), wide = 0.9 + rnd() * 1.1;
    for (let t = 0; t < long; t += 0.7) { const u = t / long, w = wide * (1 - u) + 0.4, h = top * (0.45 + 0.55 * u); for (let e = -Math.ceil(w); e <= w; e++) { const px = Math.round(x - Math.sin(a) * e) & M, py = Math.round(y + Math.cos(a) * e) & M, o = py * N + px, v = h * (1 - 0.35 * Math.abs(e) / (w + 0.5)); if (v > grass[o]) grass[o] = v; } x += Math.cos(a) * 0.7; y += Math.sin(a) * 0.7; a += bend; }
  }
  // terra: grão, torrões e pedrinhas redondas
  const soil = layer(); for (let i = 0; i < N * N; i++) { const x = i & M, y = i >> 9; soil[i] = 0.22 * noise(x, y, 9, 1) + 0.2 * noise(x, y, 31, 2) + 0.14 * noise(x, y, 63, 3) + 0.07 * rnd(); }
  for (let i = 0; i < 620; i++) { const cx = rnd() * N, cy = rnd() * N, r = 1.4 + rnd() ** 4 * 9, k = 0.6 + rnd() * 0.5, a = rnd() * 3.14, c = Math.cos(a), q = Math.sin(a), R = Math.ceil(r * 1.7); for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const u = (x * c + y * q) / r, v = (y * c - x * q) / (r * k), d = u * u + v * v; if (d < 1) { const o = ((Math.round(cy + y) & M) * N) + (Math.round(cx + x) & M); soil[o] = Math.max(soil[o], 0.34 + 0.055 * r * Math.sqrt(1 - d)); } } }
  // pedra: placas inclinadas com rachaduras entre elas
  const rock = layer(), seeds = Array.from({ length: 26 }, () => [rnd() * N, rnd() * N, (rnd() - 0.5) * 0.007, (rnd() - 0.5) * 0.007, rnd()]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const wx = x + (noise(x, y, 11, 4) - 0.5) * 46, wy = y + (noise(x, y, 11, 5) - 0.5) * 46; let a = 1e9, b = 1e9, w = null, tx = 0, ty = 0;
    for (const q of seeds) { let u = wx - q[0], v = (wy - q[1]) * 1.5; u -= Math.round(u / N) * N; v -= Math.round(v / (N * 1.5)) * N * 1.5; const d = Math.hypot(u, v); if (d < a) { b = a; a = d; w = q; tx = u; ty = v; } else if (d < b) b = d; }
    const gap = Math.min(1, (b - a) / (3 + 16 * noise(x, y, 7, 10) ** 2)), bed = noise(x + 60 * noise(x, y, 5, 11), y * 3, 24, 12); rock[y * N + x] = (0.4 + w[4] * 0.13 + tx * w[2] * 1.3 + ty * w[3] * 1.3) * (0.72 + 0.28 * gap) + 0.17 * bed + 0.2 * noise(x, y, 19, 6) + 0.12 * noise(x, y, 57, 7) + 0.03 * rnd();
  }
  const d = new Uint8Array(N * N * 4), lit = (h, i, deep, keep, mean) => { const x = i & M, y = i >> 9, g = h[i] - h[((y - 1) & M) * N + ((x - 1) & M)]; return Math.min(255, Math.max(0, 127 + ((h[i] - mean) * keep + g * deep) * 255)); };
  const mean = (h) => h.reduce((n, v) => n + v, 0) / h.length, mg = mean(grass), ms = mean(soil), mr = mean(rock);
  for (let i = 0; i < N * N; i++) { d[i * 4] = lit(grass, i, 0.22, 0.75, mg); d[i * 4 + 1] = lit(soil, i, 1.5, 0.7, ms); d[i * 4 + 2] = lit(rock, i, 1.6, 0.75, mr); d[i * 4 + 3] = 255 * (0.6 * noise(i & M, i >> 9, 5, 8) + 0.4 * noise(i & M, i >> 9, 13, 9)); }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy; t.needsUpdate = true; return t;
}
