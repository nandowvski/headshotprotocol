// O que se vê da ilha além das construções: relevo pintado, mar e rios, árvores e o céu do Baixo.
// Três níveis, mesma forma: no Baixo a luz já vem gravada nas cores e nada some.
import * as THREE from 'three';
import { PALETTE } from '../look.js';
import { HALF, N, T, SEA, noise as rough } from './terreno.js';
import { groundDetail } from './chao.js';
import { createNature, seeThrough } from './natureza.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), soft = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const G = { grass: lin(0x6d8246), dry: lin(0x8f9250), wood: lin(0x4b6236), sand: lin(0xd6c08e), wet: lin(0x9c8a63), bed: lin(0x6f7d62), dirt: lin(0x927249), rock: lin(0x85817a), pad: lin(0x9a958a) };
const srgb = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
/** O mesmo tom de filme do three (ACES), para gravar no Baixo a cor já pronta. */
function film(r, g, b, out) {
  r /= 0.6; g /= 0.6; b /= 0.6;
  const x = 0.59719 * r + 0.35458 * g + 0.04823 * b, y = 0.076 * r + 0.90834 * g + 0.01566 * b, z = 0.0284 * r + 0.13383 * g + 0.83777 * b;
  const f = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081), p = f(x), q = f(y), s = f(z);
  out[0] = srgb(clamp(1.60475 * p - 0.53108 * q - 0.07367 * s, 0, 1)); out[1] = srgb(clamp(-0.10208 * p + 1.10813 * q - 0.00605 * s, 0, 1)); out[2] = srgb(clamp(-0.00327 * p - 0.07276 * q + 1.07602 * s, 0, 1));
  return out;
}

/** Junta malhas só com posição, normal e cor. */
function mergeGeometries(list) {
  const g = new THREE.BufferGeometry(), count = list.reduce((n, p) => n + p.attributes.position.count, 0);
  for (const k of ['position', 'normal', 'color']) { const a = new Float32Array(count * 3); let o = 0; for (const p of list) { a.set(p.attributes[k].array, o); o += p.attributes[k].array.length; } g.setAttribute(k, new THREE.BufferAttribute(a, 3)); }
  return g;
}

export function createScenery(data, { sun, hemi, sunDir, noise }) {
  const { terrain, trees: list, solids, info } = data, { h, cut } = terrain, S = N + 1, W = HALF * 2;
  const group = new THREE.Group(); group.name = 'paisagem';
  const up = [hemi.color, hemi.groundColor].map((c) => c.clone().multiplyScalar(hemi.intensity / Math.PI)), ray = sun.color.clone().multiplyScalar(sun.intensity / Math.PI);
  /** Luz do dia numa superfície com esta normal: soma em out. */
  const light = (nx, ny, nz, out) => { const d = Math.max(0, nx * sunDir.x + ny * sunDir.y + nz * sunDir.z), k = ny * 0.5 + 0.5; out[0] = ray.r * d + up[1].r + (up[0].r - up[1].r) * k; out[1] = ray.g * d + up[1].g + (up[0].g - up[1].g) * k; out[2] = ray.b * d + up[1].b + (up[0].b - up[1].b) * k; return out; };

  // ---------- Pintura do chão ----------
  // Cor linear por texel; vira a textura do Médio e Alto, a do Baixo (com luz) e o desenho do mapa.
  const PX = 1232, cell = W / PX, paint = new Float32Array(PX * PX * 3), shade = new Uint8Array(PX * PX);
  {
    const roadNear = new Float32Array(S * S), hard = info.regions.filter((r) => ['fabrica', 'militar', 'deposito', 'porto'].includes(r.id)), woods = info.regions.find((r) => r.id === 'floresta');
    for (let k = 0; k < S; k++) for (let i = 0; i < S; i++) roadNear[k * S + i] = terrain.road(i * T - HALF, k * T - HALF);
    const c = [0, 0, 0], mix = (to, t) => { for (let i = 0; i < 3; i++) c[i] += (to[i] - c[i]) * t; };
    for (let k = 0; k < PX; k++) for (let i = 0; i < PX; i++) {
      const x = (i + 0.5) * cell - HALF, z = (k + 0.5) * cell - HALF, y = terrain.height(x, z) || 5, n1 = rough(x * 0.05, z * 0.05), n2 = rough(x * 0.33 + 40, z * 0.33), n3 = rough(x * 1.3, z * 1.3 + 9);
      const a = clamp(Math.floor((x + HALF) / T), 0, N - 1), b = clamp(Math.floor((z + HALF) / T), 0, N - 1), o = b * S + a, sx = (h[o + 1] - h[o]) / T, sz = (h[o + S] - h[o]) / T, steep = Math.hypot(sx, sz);
      c[0] = G.grass[0]; c[1] = G.grass[1]; c[2] = G.grass[2];
      mix(G.dry, soft(0.42, 0.72, n1 * 0.7 + n2 * 0.3) * 0.62); mix(G.wood, soft(woods.r + 34, woods.r + 6, Math.hypot(x - woods.x, z - woods.z)) * 0.7 * (0.6 + n2 * 0.4));
      for (const r of hard) mix(G.pad, soft(r.r + 2, r.r - 6, Math.hypot(x - r.x, z - r.z) + (n2 - 0.5) * 9) * 0.93);
      mix(G.rock, soft(0.62, 0.95, steep + (n2 - 0.5) * 0.3));
      if (roadNear[o] < 9) mix(G.dirt, soft(2.7, 1.5, terrain.road(x, z) + (n2 - 0.5) * 1.6) * 0.88);
      mix(G.sand, soft(6.0, 5.15, y + (n2 - 0.5) * 0.9)); mix(G.wet, soft(SEA + 0.45, SEA + 0.1, y)); mix(G.bed, soft(SEA - 0.1, SEA - 0.8, y));
      const m = 0.86 + n3 * 0.16 + n2 * 0.12, q = (k * PX + i) * 3; paint[q] = c[0] * m; paint[q + 1] = c[1] * m; paint[q + 2] = c[2] * m;
    }
    // Contato: o chão escurece encostado em cada parede, também no Baixo
    for (const s of solids) {
      if (!s.move || s.draw === false && !s.ray) continue; const g = terrain.height((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2); if (s.y0 > g + 0.3 || s.y1 < g + 0.4) continue;
      const R = 0.9, i0 = Math.max(0, Math.floor((s.x0 - R + HALF) / cell)), i1 = Math.min(PX - 1, Math.ceil((s.x1 + R + HALF) / cell)), k0 = Math.max(0, Math.floor((s.z0 - R + HALF) / cell)), k1 = Math.min(PX - 1, Math.ceil((s.z1 + R + HALF) / cell));
      for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) { const x = (i + 0.5) * cell - HALF, z = (k + 0.5) * cell - HALF, d = Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1)); if (d < R) shade[k * PX + i] = Math.max(shade[k * PX + i], (1 - d / R) * 105); }
    }
  }
  const texture = (bytes) => { const t = new THREE.DataTexture(bytes, PX, PX, THREE.RGBAFormat); t.colorSpace = THREE.NoColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = noise.anisotropy; t.needsUpdate = true; return t; };
  function dayTexture() { const d = new Uint8Array(PX * PX * 4); for (let i = 0; i < PX * PX; i++) { const m = 1 - shade[i] / 255; for (let j = 0; j < 3; j++) d[i * 4 + j] = srgb(clamp(paint[i * 3 + j] * m, 0, 1)); d[i * 4 + 3] = 255; } const t = texture(d); t.colorSpace = THREE.SRGBColorSpace; return t; }
  function bakedTexture() {
    const d = new Uint8Array(PX * PX * 4), l = [0, 0, 0], o = [0, 0, 0];
    for (let k = 0; k < PX; k++) for (let i = 0; i < PX; i++) {
      const x = (i + 0.5) * cell - HALF, z = (k + 0.5) * cell - HALF, gx = (terrain.height(x + 2, z) - terrain.height(x - 2, z)) / 4, gz = (terrain.height(x, z + 2) - terrain.height(x, z - 2)) / 4, n = 1 / Math.hypot(gx, 1, gz), q = k * PX + i, m = 1 - shade[q] / 255;
      light(-gx * n, n, -gz * n, l); film(paint[q * 3] * l[0] * m, paint[q * 3 + 1] * l[1] * m, paint[q * 3 + 2] * l[2] * m, o); d[q * 4] = o[0]; d[q * 4 + 1] = o[1]; d[q * 4 + 2] = o[2]; d[q * 4 + 3] = 255;
    }
    return texture(d);
  }

  // ---------- Relevo ----------
  const pos = new Float32Array(S * S * 3), nor = new Float32Array(S * S * 3), uv = new Float32Array(S * S * 2), idx = [];
  for (let k = 0; k < S; k++) for (let i = 0; i < S; i++) {
    const o = k * S + i, x = i * T - HALF, z = k * T - HALF, at = (a, b) => h[clamp(b, 0, N) * S + clamp(a, 0, N)], gx = (at(i + 1, k) - at(i - 1, k)) / (2 * T), gz = (at(i, k + 1) - at(i, k - 1)) / (2 * T), l = 1 / Math.hypot(gx, 1, gz);
    pos.set([x, h[o], z], o * 3); nor.set([-gx * l, l, -gz * l], o * 3); uv.set([i / N, k / N], o * 2);
    if (i < N && k < N && !cut[k * N + i]) idx.push(o, o + S, o + 1, o + 1, o + S, o + S + 1);
  }
  const land = new THREE.BufferGeometry();
  land.setAttribute('position', new THREE.BufferAttribute(pos, 3)); land.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); land.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); land.setIndex(idx);
  const ground = new THREE.Mesh(land); ground.name = 'relevo'; ground.receiveShadow = true;
  let day = null, grit = null;
  function landMaterial(d) {
    if (d === 0) return new THREE.ShaderMaterial({
      toneMapped: false, uniforms: { t: { value: bakedTexture() } },
      vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D t; varying vec2 v; void main() { gl_FragColor = vec4(texture2D(t, v).rgb, 1.0); }',
    });
    const m = new THREE.MeshLambertMaterial({ map: day ??= dayTexture() });
    m.onBeforeCompile = (s) => {
      s.uniforms.tNoise = { value: noise }; s.uniforms.tGrit = { value: grit ??= groundDetail(noise.anisotropy) };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW, vUpN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position; vUpN = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tNoise, tGrit; varying vec3 vW, vUpN; ')
        .replace('#include <map_fragment>', `#include <map_fragment>
        { // de perto: folhinhas de capim, terra com pedrinhas ou pedra rachada; de longe: manchas largas
          float dist = distance(vW, cameraPosition), near = 1.0 - smoothstep(30.0, 95.0, dist); vec4 wide = texture2D(tNoise, vW.zx * 0.037); vec3 base = diffuseColor.rgb;
          float green = smoothstep(0.0, 0.07, base.g - base.r * 0.86), steep = smoothstep(0.90, 0.80, normalize(vUpN).y) * (1.0 - green) * smoothstep(0.34, 0.2, 1.0 - min(base.r, min(base.g, base.b)) / max(base.r, 0.001));
          vec4 g = texture2D(tGrit, vW.xz * 0.33); float mark = mix(mix(g.g, g.r, green), g.b, steep) - 0.5;
          ${d === 2 ? `vec3 n = abs(vUpN); vec2 wall = (n.x > n.z ? vW.zy : vW.xy) * vec2(1.0, 1.15); // no Alto a pedra acompanha a encosta e o chão tem uma segunda escala, girada, para não se repetir
          vec4 q = texture2D(tGrit, mat2(0.8, 0.6, -0.6, 0.8) * vW.xz * 0.121 + 0.37); if (steep > 0.01) mark = mix(mix(g.g, g.r, green) - 0.5, (texture2D(tGrit, wall * 0.16).b - 0.5) * 1.25 + (texture2D(tGrit, wall * 0.61).b - 0.5) * 0.45, steep);
          mark += (mix(q.g, q.r, green) - 0.5) * 0.45 * (1.0 - steep); base = mix(base, base * vec3(1.13, 1.06, 0.74), green * smoothstep(0.5, 0.72, q.a) * 0.6); base = mix(base, base * vec3(0.72, 0.86, 0.74), green * smoothstep(0.5, 0.3, g.a * 0.5 + q.a * 0.5) * 0.55 * near);` : ''}
          diffuseColor.rgb = max(base * (1.0 + 0.32 * (wide.g - 0.5) + mark * mix(mix(0.32, 1.15, smoothstep(0.62, 0.45, base.r)), 1.5, green) * near), 0.0);
        }`);
    };
    m.customProgramCacheKey = () => `hp-relevo2-${d}`;
    return m;
  }

  // ---------- Água ----------
  // Uma malha só: perto da ilha acompanha o fundo (rasa e transparente); fora dela, quatro folhas até o horizonte.
  const sea = { p: [], d: [] };
  const quad = (x0, x1, z0, z1, d) => { sea.p.push(x0, SEA, z0, x0, SEA, z1, x1, SEA, z0, x1, SEA, z0, x0, SEA, z1, x1, SEA, z1); sea.d.push(d[0], d[2], d[1], d[1], d[2], d[3]); };
  for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) { const o = k * S + i, q = [h[o], h[o + 1], h[o + S], h[o + S + 1]]; if (Math.min(...q) < SEA + 0.02) quad(i * T - HALF, (i + 1) * T - HALF, k * T - HALF, (k + 1) * T - HALF, q.map((v) => SEA - v)); }
  const FAR = 1800, deep = [1.05, 1.05, 1.05, 1.05];
  for (const [a, b, c, d] of [[-FAR, FAR, -FAR, -HALF], [-FAR, FAR, HALF, FAR], [-FAR, -HALF, -HALF, HALF], [HALF, FAR, -HALF, HALF]]) quad(a, b, c, d, deep);
  const wave = new THREE.BufferGeometry(); wave.setAttribute('position', new THREE.Float32BufferAttribute(sea.p, 3)); wave.setAttribute('aDeep', new THREE.Float32BufferAttribute(sea.d, 1));
  const water = new THREE.Mesh(wave); water.name = 'agua'; water.frustumCulled = false; water.renderOrder = 11;
  const time = { value: 0 }, horizon = new THREE.Color(0xc9dce4).convertLinearToSRGB();
  const waterMaterial = (d) => new THREE.ShaderMaterial({ // cores já prontas para a tela
    transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, uniforms: { uTime: time, tNoise: { value: noise }, uSun: { value: sunDir }, uFar: { value: horizon } },
    vertexShader: 'attribute float aDeep; varying float vD; varying vec3 vW; void main() { vD = aDeep; vW = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime; uniform sampler2D tNoise; uniform vec3 uSun, uFar; varying float vD; varying vec3 vW;
      void main() {
        vec3 to = vW - cameraPosition; float dist = length(to.xz), k = clamp(vD, 0.0, 1.05), far = smoothstep(160.0, 900.0, dist);
        vec3 c = mix(vec3(0.36, 0.66, 0.66), vec3(0.13, 0.42, 0.53), smoothstep(0.1, 1.0, k)); float a = mix(0.42, 0.9, smoothstep(0.0, 0.9, k)), foam = smoothstep(0.16, 0.02, k);
        ${d ? `vec2 q = vW.xz * 0.035; float t = uTime * 0.012;
        vec2 w = texture2D(tNoise, q + t).rg + texture2D(tNoise, q.yx * 1.7 - t * 1.3).gr - 1.0; float calm = 1.0 - smoothstep(60.0, 320.0, dist);
        vec3 n = normalize(vec3(w.x * 0.5 * calm, 1.0, w.y * 0.5 * calm)), v = normalize(to); float f = pow(1.0 - max(dot(-v, n), 0.0), 4.0);
        c += (w.x + w.y) * 0.10 * calm; c = mix(c, vec3(0.72, 0.84, 0.90), f * 0.62); a = mix(a, 0.97, f);
        c += vec3(1.0, 0.92, 0.75) * pow(max(dot(reflect(v, n), uSun), 0.0), ${d === 2 ? '220.0' : '90.0'}) * 0.8;
        foam *= smoothstep(-0.25, 0.25, w.x + 0.35 * sin(uTime * 0.9 + k * 30.0));` : ''}
        c = mix(c, vec3(0.93, 0.96, 0.95), foam * 0.7); a = max(a, foam * 0.75);
        gl_FragColor = vec4(mix(c, uFar, far), mix(a, 1.0, far));
      }`,
  });

  // ---------- Árvores ----------
  function tinted(g, color, dark, lit) { // cor por vértice, mais escura embaixo; no Baixo a luz entra junto
    g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); g.computeVertexNormals(); g.computeBoundingBox();
    const p = g.attributes.position, n = g.attributes.normal, col = new Float32Array(p.count * 3), { min, max } = g.boundingBox, a = lin(color), l = [1, 1, 1], o = [0, 0, 0];
    for (let i = 0; i < p.count; i++) {
      const k = dark + (1 - dark) * clamp((p.getY(i) - min.y) / (max.y - min.y || 1), 0, 1);
      if (lit) { light(n.getX(i), n.getY(i), n.getZ(i), l); film(a[0] * k * l[0], a[1] * k * l[1], a[2] * k * l[2], o); col.set([o[0] / 255, o[1] / 255, o[2] / 255], i * 3); } else col.set([a[0] * k, a[1] * k, a[2] * k], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
  }
  const ball = (r, x, y, z, detail, seed) => { const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), k = 0.84 + 0.3 * rough(a * 1.3 + seed, b * 1.3 + c * 1.7 + 50); p.setXYZ(i, a * k + x, b * k * 0.86 + y, c * k + z); } return g; };
  function treeShape(kind, lod) {
    const lit = lod === 0, trunk = 0x6b523a, parts = [], cone = (r, hh, y) => new THREE.ConeGeometry(r, hh, lod ? 9 : 6).translate(0, y + hh / 2, 0);
    if (kind === 'pine') { parts.push(tinted(new THREE.CylinderGeometry(0.13, 0.2, 1.9, 5, 1, true).translate(0, 0.7, 0), trunk, 0.7, lit)); [[1.75, 2.5, 1.3], [1.4, 2.3, 2.7], [0.98, 2.2, 4.1]].forEach(([r, a, y], i) => parts.push(tinted(cone(r, a, y).rotateY(i), [0x3f5a33, 0x48663a, 0x527242][i], 0.55, lit))); }
    else if (kind === 'leaf') { parts.push(tinted(new THREE.CylinderGeometry(0.14, 0.23, 2.8, 5, 1, true).translate(0, 1.1, 0), trunk, 0.7, lit)); [[1.55, 0, 3.7, 0], [1.15, 1.05, 3.1, 0.35], [1.1, -0.85, 3.2, -0.6]].forEach(([r, x, y, z], i) => parts.push(tinted(ball(r, x, y, z, lod ? 1 : 0, i * 7), [0x6d8740, 0x5f7a3a, 0x65803c][i], 0.5, lit))); }
    else if (kind === 'bush') [[0.5, 0, 0.28, 0], [0.36, 0.42, 0.2, 0.18], [0.38, -0.36, 0.2, -0.2]].forEach(([r, x, y, z], i) => parts.push(tinted(ball(r, x, y, z, 0, i * 5), [0x5f7a3a, 0x65803c, 0x587236][i], 0.5, lit)));
    else {
      const T1 = new THREE.CylinderGeometry(0.11, 0.2, 4.6, 6, lod ? 5 : 2, true).translate(0, 2.1, 0), p = T1.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + y * y * 0.028); } parts.push(tinted(T1, 0x8d7350, 0.75, lit));
      for (let i = 0; i < 9; i++) { // folha: duas tiras dobradas para baixo
        const a = i / 9 * 6.283 + (i % 2) * 0.2, L = 2.3 + (i % 3) * 0.25, seg = lod ? 4 : 2, q = [], at = (t, side) => { const r = L * t, y = 4.45 + 0.75 * t - 1.9 * t * t, w = 0.36 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)) * side; return [0.54 + Math.cos(a) * r - Math.sin(a) * w, y - Math.abs(side) * 0.16 * (t > 0 ? 1 : 0), Math.sin(a) * r + Math.cos(a) * w]; };
        for (let s = 0; s < seg; s++) for (const side of [1, -1]) { const A = at(s / seg, 0), B = at((s + 1) / seg, 0), C = at((s + 1) / seg, side), D = at(s / seg, side), f = side > 0 ? [A, D, C, A, C, B] : [A, C, D, A, B, C]; for (const v of f) q.push(...v); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); parts.push(tinted(g, i % 2 ? 0x6b8a3e : 0x7a9a48, 0.6, lit));
      }
    }
    return mergeGeometries(parts);
  }
  const leafMaterials = [new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide }), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }), null];
  leafMaterials[0].onBeforeCompile = (s) => { s.fragmentShader = seeThrough(s.fragmentShader).replace('#include <colorspace_fragment>', ''); }; leafMaterials[1].onBeforeCompile = (s) => { s.fragmentShader = seeThrough(s.fragmentShader); }; leafMaterials[1].customProgramCacheKey = () => 'hp-folha-longe'; // a cor gravada já é a da tela
  leafMaterials[2] = leafMaterials[1];

  const shapes = {}, nature = createNature(data, { noise, paint, PX, plainMaterial: (d) => leafMaterials[d], simple: (kind, d) => shapes[`${kind}${d ? 1 : 0}`] ??= treeShape(kind, d ? 1 : 0) }); group.add(nature.group);

  // ---------- Céu do Baixo ----------
  const dome = new THREE.SphereGeometry(100, 16, 16), dc = new Float32Array(dome.attributes.position.count * 3), low = new THREE.Color(PALETTE.horizon).multiplyScalar(1.25), high = new THREE.Color(PALETTE.sky), cc = new THREE.Color(), o3 = [0, 0, 0]; high.r *= 0.85; high.b *= 1.2;
  for (let i = 0; i < dome.attributes.position.count; i++) { cc.copy(low).lerp(high, 1 - Math.exp(-Math.max(0, dome.attributes.position.getY(i) / 100) * 4.2)); film(cc.r, cc.g, cc.b, o3); dc.set([o3[0] / 255, o3[1] / 255, o3[2] / 255], i * 3); }
  dome.setAttribute('color', new THREE.BufferAttribute(dc, 3));
  const sky = new THREE.Mesh(dome, new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, toneMapped: false, vertexShader: 'attribute vec3 color; varying vec3 c; void main() { c = color; vec4 q = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position = vec4(q.xy, q.w * 0.999999, q.w); }', fragmentShader: 'varying vec3 c; void main() { gl_FragColor = vec4(c, 1.0); }' }));
  sky.name = 'ceu-ilha'; sky.renderOrder = 10; sky.frustumCulled = false;

  group.add(ground, water, sky);
  for (const m of [ground, water, sky]) { m.raycast = () => {}; m.updateMatrix(); m.matrixAutoUpdate = false; }
  const mats = [];
  function setDetail(d) {
    const m = mats[d] ??= { land: landMaterial(d), water: waterMaterial(d) };
    ground.material = m.land; water.material = m.water; sky.visible = d === 0;
    nature.setDetail(d);
  }

  /** Desenho visto de cima, para o minimapa e o mapa grande: relevo, água e telhados. Não mostra onde está o loot. */
  let sheet = null;
  function mapImage() {
    if (sheet) return sheet;
    sheet = document.createElement('canvas'); sheet.width = sheet.height = PX; const g = sheet.getContext('2d'), im = g.createImageData(PX, PX), d = im.data;
    for (let k = 0; k < PX; k++) for (let i = 0; i < PX; i++) {
      const x = (i + 0.5) * cell - HALF, z = (k + 0.5) * cell - HALF, y = terrain.height(x, z) || 7, q = k * PX + i, slope = terrain.height(x - 2, z - 2) - (terrain.height(x + 2, z + 2) || y), m = 1.15 + clamp(slope * 0.12, -0.4, 0.4);
      if (y < SEA) { const t = clamp((SEA - y) / 1.05, 0, 1); d[q * 4] = 118 - 62 * t; d[q * 4 + 1] = 178 - 54 * t; d[q * 4 + 2] = 188 - 38 * t; } else for (let j = 0; j < 3; j++) d[q * 4 + j] = srgb(clamp(paint[q * 3 + j] * m, 0, 1));
      d[q * 4 + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    const at = (v) => (v + HALF) / cell; g.lineWidth = 0.8; g.strokeStyle = '#2b2621';
    for (const t of list) { g.fillStyle = t.kind === 'palm' ? '#7d9a4c' : '#46602f'; g.beginPath(); g.arc(at(t.x), at(t.z), 3.6 * t.s, 0, 7); g.fill(); }
    for (const s of [...solids].sort((a, b) => a.y1 - b.y1)) { // só o que tem tamanho de telhado, laje, ponte ou contêiner
      if (s.draw === false || (s.x1 - s.x0) * (s.z1 - s.z0) < 6 || s.y1 < terrain.height((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2) + 0.5) continue;
      g.fillStyle = `#${new THREE.Color(s.top ?? s.color).getHexString()}`; g.beginPath(); (s.poly ?? [[s.x0, s.z0], [s.x1, s.z0], [s.x1, s.z1], [s.x0, s.z1]]).forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](at(x), at(z))); g.closePath(); g.fill(); g.stroke();
    }
    return sheet;
  }
  return { group, nature, setDetail, mapImage, update(dt, eye) { time.value += dt; nature.update(dt, eye); } };
}
