// Desenho das crateras da zona vermelha, feito na hora: um quadro para cada chão (grama, areia, cimento), lado a lado.
// R altura (0,5 = chão), G tom, B quanto cobre o chão. A luz é calculada na tela a partir da altura.
import * as THREE from 'three';

export const SOIL = { grama: 0, areia: 1, cimento: 2 }, SPAN = 3.4; // SPAN: m do centro à borda do quadro
const N = 256, soft = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
export function craterSheet() {
  let s = 41; const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0) >>> 0) / 2 ** 32, grid = Float32Array.from({ length: 4096 }, rnd);
  const noise = (x, y) => { x += 640; y += 640; const i = Math.floor(x), k = Math.floor(y), u = x - i, v = y - k, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), q = (p, r) => grid[(r & 63) * 64 + (p & 63)]; return (q(i, k) * (1 - a) + q(i + 1, k) * a) * (1 - b) + (q(i, k + 1) * (1 - a) + q(i + 1, k + 1) * a) * b; };
  const d = new Uint8Array(N * 3 * N * 4), ring = (a, f, o) => noise(o + Math.cos(a) * f, o * 2 + Math.sin(a) * f);
  // cimento: rachaduras que saem do buraco, tortas, com galhos
  const crack = new Float32Array(N * N).fill(1), line = (x, y, a, long, w) => { for (let t = 0; t < long; t += 0.5) { const k = w * (1 - t / long) + 0.35, R = Math.ceil(k + 2); for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const px = Math.round(x) + u, py = Math.round(y) + v; if (px < 0 || py < 0 || px >= N || py >= N) continue; const o = py * N + px; crack[o] = Math.min(crack[o], soft(k * 0.55, k + 1.1, Math.hypot(px - x, py - y))); } a += (rnd() - 0.5) * 0.34; x += Math.cos(a) * 0.5; y += Math.sin(a) * 0.5; if (w > 1.2 && rnd() < 0.011) line(x, y, a + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6), (long - t) * 0.55, w * 0.55); } };
  for (let i = 0; i < 11; i++) { const a = i / 11 * 6.283 + rnd() * 0.4; line(N / 2 + Math.cos(a) * 16, N / 2 + Math.sin(a) * 16, a, 56 + rnd() * 54, 1.7 + rnd() * 1.5); }
  const plates = Array.from({ length: 30 }, () => { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 0.56; return [Math.cos(a) * r, Math.sin(a) * r, (rnd() - 0.5) * 1.5, (rnd() - 0.5) * 1.5, rnd()]; });
  for (let kind = 0; kind < 3; kind++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N * 2 - 1, v = (y + 0.5) / N * 2 - 1, a = Math.atan2(v, u), wob = ring(a, 1.6, 7 + kind * 9) - 0.5, fine = noise(u * 30 + kind * 11, v * 30) - 0.5, mid = noise(u * 11, v * 11 + kind * 5) - 0.5, r = Math.hypot(u, v) * (1 + wob * 0.42); let h = 0, tone = 1, cover = 0;
    const edge = soft(0.99, 0.86, Math.hypot(u, v));
    if (kind < 2) { // terra ou areia: bacia, borda levantada e o que saltou, em raios e grãos soltos
      const R = kind ? 0.4 : 0.36, bowl = r < R ? -(1 - (r / R) ** 2) : 0, lip = Math.exp(-(((r - R - 0.07) / (kind ? 0.1 : 0.085)) ** 2)) * (0.45 + 1.0 * ring(a, 3.4, 21 + kind)), ray = soft(0.42, 0.78, ring(a, 6.5, 33 + kind * 4)) * (0.7 + 0.6 * ring(a, 17, 50)), reach = 0.5 + 0.44 * ray, crumbs = soft(0.66, 0.78, noise(u * 23 + 9, v * 23 + kind * 7)) * soft(0.95, 0.55, r);
      h = bowl * 0.95 + lip * 0.62 + (mid * 0.3 + fine * 0.22) * soft(reach + 0.1, 0.35, r) * (kind ? 0.8 : 1) + crumbs * 0.16; cover = Math.max(soft(reach + 0.05, reach - 0.13, r + mid * 0.16), crumbs * 0.95);
      tone = kind ? 0.2 + 0.82 * soft(0.05, 0.5, r) + mid * 0.16 : 0.3 + 0.78 * soft(0.1, 0.46, r) + mid * 0.5 + fine * 0.3;
    } else { // cimento: buraco raso com entulho, placas levantadas, rachaduras e fuligem
      const c = crack[y * N + x], zone = 0.5 + wob * 0.25; let p = plates[0], e = 9, e2 = 9; for (const q of plates) { const w = Math.hypot(u - q[0] + mid * 0.03, v - q[1] + fine * 0.02); if (w < e) { e2 = e; e = w; p = q; } else if (w < e2) e2 = w; }
      const plate = soft(zone, zone - 0.06, Math.hypot(p[0], p[1]) + 0.04) * soft(0.6, 0.5, r), gap = soft(0.004, 0.022, e2 - e), hole = soft(0.27, 0.17, r);
      h = plate * (((u - p[0]) * p[2] + (v - p[1]) * p[3]) * 1.5 + p[4] * 0.16) * (1 - hole) - (1 - gap) * plate * 0.3 - (1 - c) * 0.3 + hole * (-0.42 + mid * 0.7 + fine * 0.5); const soot = soft(0.78, 0.1, r + mid * 0.25);
      tone = (0.96 + (p[4] - 0.5) * 0.24 * plate + fine * 0.12) * (1 - 0.55 * soot) * (0.24 + 0.76 * c) * (1 - 0.6 * (1 - gap) * plate) * (1 - 0.25 * hole); cover = Math.max(plate, hole, (1 - c) * 0.95, soot * 0.72);
    }
    const o = (y * N * 3 + kind * N + x) * 4; d[o] = 255 * Math.min(1, Math.max(0, 0.5 + h * 0.5)); d[o + 1] = 255 * Math.min(1, Math.max(0, tone / 1.5)); d[o + 2] = 255 * Math.min(1, cover * edge); d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N * 3, N, THREE.RGBAFormat); t.colorSpace = THREE.NoColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
/** Material da mancha: cor do lugar (aTone) para areia e cimento, terra marrom para a grama. */
export function craterMaterial() {
  const m = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), sheet = { value: craterSheet() };
  m.onBeforeCompile = (s) => {
    s.uniforms.tPit = sheet;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aTone; varying vec4 vTone; varying vec2 vPit, vLean; varying vec3 vRight, vDown;').replace('#include <begin_vertex>', `#include <begin_vertex>
      vTone = aTone; vPit = position.xz / ${SPAN.toFixed(2)} * 0.5 + 0.5; vRight = normalMatrix * (mat3(instanceMatrix) * vec3(1.0, 0.0, 0.0)); vDown = normalMatrix * (mat3(instanceMatrix) * vec3(0.0, 0.0, 1.0));
      vec3 eye = cameraPosition - (instanceMatrix * vec4(position, 1.0)).xyz; eye = vec3(dot(eye, instanceMatrix[0].xyz), dot(eye, instanceMatrix[1].xyz), dot(eye, instanceMatrix[2].xyz)); vLean = eye.xz / max(eye.y, length(eye.xz) * 0.35);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tPit; varying vec4 vTone; varying vec2 vPit, vLean; varying vec3 vRight, vDown; vec4 pit(vec2 p) { return texture2D(tPit, vec2((clamp(p.x, 0.006, 0.994) + vTone.w) / 3.0, p.y)); }')
      .replace('#include <map_fragment>', `vec2 spot = vPit + vLean * (pit(vPit).r - 0.5) * (vTone.w > 1.5 ? 0.05 : 0.15); vec4 here = pit(spot); // o fundo do buraco anda com o olhar: dá profundidade
         if (here.b < 0.02) discard;
        diffuseColor = vec4((vTone.w < 0.5 ? vec3(0.128, 0.078, 0.045) : vTone.rgb) * here.g * 1.5, here.b);`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nfloat e = 0.0055; normal = normalize(normal - (normalize(vRight) * (pit(spot + vec2(e, 0.0)).r - pit(spot - vec2(e, 0.0)).r) + normalize(vDown) * (pit(spot + vec2(0.0, e)).r - pit(spot - vec2(0.0, e)).r)) * (vTone.w > 1.5 ? 3.6 : 8.0));');
  };
  m.customProgramCacheKey = () => 'hp-cratera'; return m;
}
