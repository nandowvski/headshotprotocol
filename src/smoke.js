// Fumaça da granada: volume de verdade, em grade 3D. Enche o lugar respeitando as paredes, se mexe sozinha,
// abre furo onde a bala passa, some onde a explosiva estoura e volta a fechar. Também responde se tampa a visão entre dois pontos.
import * as THREE from 'three';
import { CONFIG } from './config.js';

const S = CONFIG.smoke, CELL = S.cell, NX = 44, NY = 16, NZ = 44, COUNT = NX * NY * NZ; // grade de uma fumaça: 17,6 x 6,4 x 17,6 m
const HOLES = 12, BLASTS = 3, FAR = 10.2; // FAR: distância que vale 255 na textura
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const HOLE_TIME = S.hole.open + S.hole.hold + S.hole.close, BLAST_TIME = S.blast.open + S.blast.hold + S.blast.close;
/** Quanto do furo ou do rombo está aberto, de 0 a 1, `t` segundos depois. */
const gap = (o, t) => (t < o.open ? smooth(0, o.open, t) : 1 - smooth(o.open + o.hold, o.open + o.hold + o.close, t));

/** Ruído 3D que emenda nas bordas: vermelho = nuvens grandes, verde = detalhe. */
function noiseTexture() {
  const N = 32, data = new Uint8Array(N * N * N * 2), layers = [];
  let seed = 11; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const n of [4, 8, 16]) layers.push({ n, v: Float32Array.from({ length: n * n * n }, random) });
  const at = ({ n, v }, x, y, z) => {
    const px = x / N * n, py = y / N * n, pz = z / N * n, i = Math.floor(px), j = Math.floor(py), k = Math.floor(pz), f = (t) => t * t * (3 - 2 * t), a = f(px - i), b = f(py - j), c = f(pz - k);
    const g = (di, dj, dk) => v[((k + dk) % n * n + (j + dj) % n) * n + (i + di) % n], l = (p, q, t) => p + (q - p) * t;
    return l(l(l(g(0, 0, 0), g(1, 0, 0), a), l(g(0, 1, 0), g(1, 1, 0), a), b), l(l(g(0, 0, 1), g(1, 0, 1), a), l(g(0, 1, 1), g(1, 1, 1), a), b), c);
  };
  let o = 0; const spread = (v) => Math.round(clamp01((v - 0.5) * 1.75 + 0.5) * 255);
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const a = at(layers[0], x, y, z), b = at(layers[1], x, y, z), c = at(layers[2], x, y, z);
    data[o++] = spread(a * 0.62 + b * 0.38); data[o++] = spread(b * 0.5 + c * 0.5);
  }
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.format = THREE.RGFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

const VERTEX = `
varying vec3 vWorld;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FRAGMENT = `
precision highp float; precision highp sampler3D;
uniform sampler3D uGrid, uNoise; uniform sampler2D uDepth;
uniform vec3 uOrigin, uLow, uHigh, uForward, uSun, uLit, uShade; // uOrigin: canto da grade; uLow/uHigh: caixa que tem fumaça
uniform float uFront, uReach, uFade, uTime, uNear, uFarZ, uStep;
uniform vec4 uHoleA[${HOLES}]; uniform vec3 uHoleB[${HOLES}]; uniform int uHoles; // A.w = raio agora
uniform vec4 uBlast[${BLASTS}]; uniform int uBlasts;
varying vec3 vWorld;
const vec3 GRID = vec3(${(NX * CELL).toFixed(2)}, ${(NY * CELL).toFixed(2)}, ${(NZ * CELL).toFixed(2)});

float body(vec3 p) { // forma sem ruído: 0 fora, 1 no miolo
  vec2 g = texture(uGrid, (p - uOrigin) / GRID).rg; float d = g.g * ${FAR.toFixed(1)};
  return smoothstep(0.12, 0.7, g.r) * clamp((uFront - d) / 0.9, 0.0, 1.0) * clamp((uReach + 0.45 - d) / 1.7, 0.0, 1.0);
}
/** Quanto de fumaça sobra depois do ruído. Duas correntes em sentidos diferentes: ela rola sobre si mesma, sem sair do lugar. */
float puff(vec3 p, float shape, out float n, out float fine) {
  vec3 q = p + 0.4 * vec3(sin(p.y * 1.3 + uTime * 0.6), sin(p.z * 1.1 - uTime * 0.45) * 0.6, cos(p.x * 1.2 + uTime * 0.55));
  float a = texture(uNoise, q * 0.13 + vec3(0.024, -0.04, 0.016) * uTime).r; fine = texture(uNoise, q * 0.3 + vec3(-0.045, -0.07, 0.036) * uTime).g;
  n = a * 0.58 + (1.0 - abs(fine * 2.0 - 1.0)) * 0.42;
  return clamp(shape * 2.5 - (1.0 - n) * 1.75 - uFade * 2.5, 0.0, 1.0);
}
float opened(vec3 p, float n, float fine) {
  float open = 0.0;
  for (int i = 0; i < uHoles; i++) {
    vec3 s = uHoleB[i] - uHoleA[i].xyz, w = p - uHoleA[i].xyz; float r = uHoleA[i].w;
    float d = length(w - s * clamp(dot(w, s) / max(dot(s, s), 1e-4), 0.0, 1.0)) + (fine - 0.5) * r * 0.5;
    open = max(open, 1.0 - smoothstep(r * 0.62, r * 1.15 + 0.02, d));
  }
  for (int i = 0; i < uBlasts; i++) { float r = uBlast[i].w; open = max(open, 1.0 - smoothstep(r - 1.1, r + 0.3, length(p - uBlast[i].xyz) + (n - 0.5) * 1.9)); }
  return 1.0 - open;
}
void main() {
  vec3 ray = normalize(vWorld - cameraPosition), inv = 1.0 / (ray + vec3(equal(ray, vec3(0.0))) * 1e-6);
  vec3 a = (uLow - cameraPosition) * inv, b = (uHigh - cameraPosition) * inv, lo = min(a, b), hi = max(a, b);
  float from = max(max(max(lo.x, lo.y), lo.z), 0.06), to = min(min(hi.x, hi.y), hi.z), along = dot(ray, uForward);
  float raw = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r, solid = uNear * uFarZ / (uFarZ - raw * (uFarZ - uNear)) / along;
  to = min(to, solid);
  if (to <= from) discard;
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float t = from + uStep * grain, clear = 1.0, first = -1.0; vec3 light = vec3(0.0);
  for (int i = 0; i < 72; i++) {
    if (t >= to || clear < 0.012) break;
    vec3 p = cameraPosition + ray * t; float shape = body(p), go = uStep;
    if (shape > 0.02) {
      float n, fine, d = puff(p, shape, n, fine); if (d > 0.01) d *= opened(p, n, fine);
      if (d > 0.01) {
        #if LEVEL > 0
        float m, k; vec3 s = p + uSun * 0.5; float up = puff(s, body(s), m, k) * 0.8 + body(p + uSun * 1.7) * 0.7; // quanta fumaça tem entre este ponto e o sol
        #else
        float up = 1.3 - n;
        #endif
        vec3 c = mix(uShade, uLit, exp(-up * 1.5)) * (0.72 + 0.42 * n);
        float keep = exp(-d * ${S.thick.toFixed(1)} * min(go, to - t + 0.02));
        light += c * clear * (1.0 - keep); clear *= keep;
        if (first < 0.0 && clear < 0.55) first = t;
      }
    } else go *= 1.5;
    t += go;
  }
  float alpha = 1.0 - clear; if (alpha < 0.004) discard;
  if (clear < 0.012) { light /= alpha; alpha = 1.0; light *= alpha; }
  // Profundidade do começo da parte densa: faísca e traçante na frente aparecem, atrás somem.
  float z = first > 0.0 ? first * along : 0.0;
  gl_FragDepth = first > 0.0 ? min((uFarZ - uNear * uFarZ / z) / (uFarZ - uNear), raw) : raw;
  gl_FragColor = vec4(light / alpha, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSmoke({ scene, camera, world, bus, renderer = null }) {
  const list = [], ray = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), surface: '' };
  const dir = new THREE.Vector3(), at = new THREE.Vector3(), sun = new THREE.Vector3(0.4, 0.8, 0.4).normalize();
  if (world.sun) sun.copy(world.sun.position).normalize();
  let noise = null, blank = null, level = 1, step = 0.3, age = 0;

  function make() {
    const grid = new Uint8Array(COUNT * 2), tex = new THREE.Data3DTexture(grid, NX, NY, NZ);
    tex.format = THREE.RGFormat; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.unpackAlignment = 1;
    const s = { live: false, age: 0, grid, tex, dist: new Float32Array(COUNT), state: new Uint8Array(COUNT), heap: [], done: false, cells: 0, reach: 0, front: 0, origin: new THREE.Vector3(), source: new THREE.Vector3(), low: new THREE.Vector3(), high: new THREE.Vector3(),
      holes: Array.from({ length: HOLES }, () => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), r: 0, t: 99 })), nextHole: 0, blasts: Array.from({ length: BLASTS }, () => ({ p: new THREE.Vector3(), t: 99 })), nextBlast: 0, mesh: null };
    if (renderer) {
      noise ??= noiseTexture(); blank ??= new THREE.Texture();
      const v3 = () => new THREE.Vector3(), u = { uGrid: { value: tex }, uNoise: { value: noise }, uDepth: { value: blank }, uOrigin: { value: s.origin }, uLow: { value: s.low }, uHigh: { value: s.high }, uForward: { value: v3() }, uSun: { value: sun }, uLit: { value: v3() }, uShade: { value: v3() },
        uFront: { value: 0 }, uReach: { value: 0 }, uFade: { value: 0 }, uTime: { value: 0 }, uNear: { value: 0.05 }, uFarZ: { value: 260 }, uStep: { value: step }, uHoleA: { value: s.holes.map(() => new THREE.Vector4()) }, uHoleB: { value: s.holes.map(v3) }, uHoles: { value: 0 }, uBlast: { value: s.blasts.map(() => new THREE.Vector4()) }, uBlasts: { value: 0 } };
      s.mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: u, defines: { LEVEL: level }, side: THREE.BackSide, transparent: true, depthFunc: THREE.AlwaysDepth }));
      s.mesh.name = 'fumaca'; s.mesh.renderOrder = 1.5; s.mesh.visible = false; s.mesh.frustumCulled = true; s.mesh.raycast = () => {};
      scene.add(s.mesh);
    }
    list.push(s);
    return s;
  }

  // ---------- Encher o lugar ----------
  const push = (s, i) => { const h = s.heap, d = s.dist; let k = h.length; h.push(i); while (k) { const p = (k - 1) >> 1; if (d[h[p]] <= d[i]) break; h[k] = h[p]; k = p; } h[k] = i; };
  const pop = (s) => { const h = s.heap, d = s.dist, top = h[0], last = h.pop(); if (h.length) { let k = 0; for (;;) { let c = k * 2 + 1; if (c >= h.length) break; if (c + 1 < h.length && d[h[c + 1]] < d[h[c]]) c++; if (d[h[c]] >= d[last]) break; h[k] = h[c]; k = c; } h[k] = last; } return top; };
  const centre = (s, x, y, z, out) => out.set(s.origin.x + (x + 0.5) * CELL, s.origin.y + (y + 0.5) * CELL, s.origin.z + (z + 0.5) * CELL);

  function start(position) {
    let s = list.find((x) => !x.live); if (!s) s = list.length < S.max ? make() : list.reduce((a, b) => (b.age > a.age ? b : a));
    s.live = true; s.age = 0; s.done = false; s.cells = 0; s.reach = s.front = 0; s.heap.length = 0; s.state.fill(0); s.grid.fill(0);
    for (const h of s.holes) h.t = 99; for (const b of s.blasts) b.t = 99;
    s.source.copy(position); s.source.y += 0.16; // o chão fica logo abaixo da primeira célula
    s.origin.set(s.source.x - (NX / 2 + 0.5) * CELL, s.source.y - 2.5 * CELL, s.source.z - (NZ / 2 + 0.5) * CELL);
    s.low.copy(s.source); s.high.copy(s.source);
    const i = (NZ / 2 * NY + 2) * NX + NX / 2; s.dist[i] = 0; s.state[i] = 1; push(s, i);
    s.sunny = 0; for (const [x, z] of [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) if (!world.raycast(at.set(s.source.x + x, s.source.y + 1.4, s.source.z + z), sun, 60, ray, true)) s.sunny += 0.2;
    fill(s, 260);
    if (s.mesh) { s.mesh.visible = true; age = 9; }
    return s;
  }
  const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];
  /** Mais `n` células, da mais perto para a mais longe. Parede barra; numa sala fechada a fumaça vai mais longe pelos lados. */
  function fill(s, n) {
    if (s.done) return;
    while (n-- > 0) {
      if (!s.heap.length || s.cells >= S.cells) { s.done = true; break; }
      const i = pop(s), d = s.dist[i]; if (d > S.reach) { s.done = true; break; }
      const x = i % NX, y = Math.floor(i / NX) % NY, z = Math.floor(i / NX / NY);
      s.cells++; s.reach = d; s.grid[i * 2] = 255; s.grid[i * 2 + 1] = Math.min(255, Math.round(d / FAR * 255));
      centre(s, x, y, z, at);
      s.low.set(Math.min(s.low.x, at.x - CELL), Math.min(s.low.y, at.y - CELL), Math.min(s.low.z, at.z - CELL)); s.high.set(Math.max(s.high.x, at.x + CELL), Math.max(s.high.y, at.y + CELL), Math.max(s.high.z, at.z + CELL));
      for (const [dx, dy, dz] of SIDES) {
        const X = x + dx, Y = y + dy, Z = z + dz; if (X < 1 || Y < 1 || Z < 1 || X > NX - 2 || Y > NY - 2 || Z > NZ - 2) continue;
        const j = (Z * NY + Y) * NX + X; if (s.state[j]) continue;
        if (world.raycast(at, dir.set(dx, dy, dz), CELL, ray)) continue;
        // Em campo aberto cresce em bola achatada; atrás de uma quina, conta o caminho andado.
        const ex = (X - NX / 2) * CELL, ey = (Y - 2) * CELL * S.squash, ez = (Z - NZ / 2) * CELL;
        s.state[j] = 1; s.dist[j] = Math.max(Math.sqrt(ex * ex + ey * ey + ez * ez), d + CELL * 0.3); push(s, j);
      }
    }
    if (s.done) { // a vizinha vazia herda a distância: sem isso a borda da textura cria um degrau
      const g = s.grid; for (let i = NX * NY; i < COUNT - NX * NY; i++) if (!g[i * 2]) { let m = 255; for (const j of [i - 1, i + 1, i - NX, i + NX, i - NX * NY, i + NX * NY]) if (g[j * 2] && g[j * 2 + 1] < m) m = g[j * 2 + 1]; g[i * 2 + 1] = m; }
    }
    s.tex.needsUpdate = true;
  }

  // ---------- Furos e explosões ----------
  /** Bala de a até b. */
  function pierce(a, b, weapon) {
    for (const s of list) {
      if (!s.live || !touches(s, a, b)) continue;
      const h = s.holes[s.nextHole = (s.nextHole + 1) % HOLES], w = CONFIG.weapons[weapon];
      h.a.copy(a); h.b.copy(b); h.t = 0; h.r = S.hole[w?.category] ?? S.hole.rifle;
    }
  }
  function touches(s, a, b) {
    let t0 = 0, t1 = 1;
    for (const k of ['x', 'y', 'z']) { const d = b[k] - a[k]; if (Math.abs(d) < 1e-6) { if (a[k] < s.low[k] || a[k] > s.high[k]) return false; continue; } let u = (s.low[k] - a[k]) / d, v = (s.high[k] - a[k]) / d; if (u > v) { const w = u; u = v; v = w; } if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 > t1) return false; }
    return true;
  }
  const member = (s, p) => { const x = Math.floor((p.x - s.origin.x) / CELL), y = Math.floor((p.y - s.origin.y) / CELL), z = Math.floor((p.z - s.origin.z) / CELL); return x >= 0 && y >= 0 && z >= 0 && x < NX && y < NY && z < NZ ? (z * NY + y) * NX + x : -1; };
  /** Explosiva: abre um rombo que se fecha. Atrás de parede não alcança. */
  function burst(position) {
    for (const s of list) {
      if (!s.live) continue;
      const i = member(s, at.set(position.x, position.y + 0.15, position.z)), inside = i >= 0 && s.grid[i * 2] > 0;
      if (!inside) { dir.copy(s.source).sub(position); dir.y += 0.8; const l = dir.length(); if (l > S.blast.radius + s.reach || world.raycast(at.set(position.x, position.y + 0.3, position.z), dir.multiplyScalar(1 / l), Math.max(l - 0.4, 0.05), ray, true)) continue; }
      const b = s.blasts[s.nextBlast = (s.nextBlast + 1) % BLASTS]; b.p.copy(position); b.p.y += 0.5; b.t = 0;
    }
  }

  // ---------- Visão ----------
  const FLOW = 0.3;
  /** A fumaça tampa a linha de a até b? Quem está na beirada ou mira por um furo ainda vê. */
  function blocks(a, b) {
    let any = false; for (const s of list) if (s.live) { any = true; break; }
    if (!any) return false;
    let sum = 0; const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), n = Math.ceil(len / FLOW), h = len / n;
    for (const s of list) {
      if (!s.live || !touches(s, a, b)) continue;
      const fade = fading(s);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t; at.set(x, y, z);
        const c = member(s, at); if (c < 0 || !s.grid[c * 2]) continue;
        let k = clamp01((s.front - s.dist[c]) / 0.9) * clamp01((s.reach + 0.25 - s.dist[c]) / 1.1) - fade; if (k <= 0.35) continue;
        for (const o of s.blasts) if (o.t < BLAST_TIME && o.p.distanceTo(at) < S.blast.radius * gap(S.blast, o.t) - 0.2) k = 0;
        for (const o of s.holes) if (k && o.t < HOLE_TIME) { dir.copy(o.b).sub(o.a); const l = dir.lengthSq() || 1, u = clamp01(((x - o.a.x) * dir.x + (y - o.a.y) * dir.y + (z - o.a.z) * dir.z) / l); if (Math.hypot(o.a.x + dir.x * u - x, o.a.y + dir.y * u - y, o.a.z + dir.z * u - z) < o.r * gap(S.hole, o.t) * 0.9) k = 0; }
        if ((sum += k * h) > S.blind) return true;
      }
    }
    return false;
  }
  const fading = (s) => smooth(S.life, S.life + S.fade, s.age);

  // ---------- Desenho ----------
  let depth = null; const flat = new THREE.MeshBasicMaterial({ colorWrite: false }), rims = new Set(), size = new THREE.Vector2();
  /** Marca o que é sólido: só isso entra na passada de profundidade. Camada 1 = cenário e objetos, 2 = bonecos. */
  function mark() {
    age = 0;
    scene.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const m = o.material;
      if (o.name === 'contorno') { rims.add(m); o.layers.enable(2); } else if (o.isSkinnedMesh) { if (o.name !== 'atraves') o.layers.enable(2); } else if (!m.transparent && m.depthWrite !== false && !m.isShaderMaterial) o.layers.enable(1);
    });
  }
  /** Antes do quadro. Sem fumaça na tela, não custa nada. */
  function prepare() {
    if (!renderer) return;
    let any = false; for (const s of list) if (s.live) any = true;
    if (!any) return;
    if (age > 1) mark();
    renderer.getDrawingBufferSize(size);
    if (!depth) { depth = new THREE.WebGLRenderTarget(size.x, size.y, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(size.x, size.y, THREE.UnsignedIntType) }); depth.depthTexture.minFilter = depth.depthTexture.magFilter = THREE.NearestFilter; } else if (depth.width !== size.x || depth.height !== size.y) depth.setSize(size.x, size.y);
    const mask = camera.layers.mask, back = scene.background; scene.background = null;
    renderer.setRenderTarget(depth); renderer.clear();
    camera.layers.set(1); scene.overrideMaterial = flat; renderer.render(scene, camera); scene.overrideMaterial = null;
    camera.layers.set(2); for (const m of rims) m.depthWrite = true; renderer.render(scene, camera); for (const m of rims) m.depthWrite = false;
    renderer.setRenderTarget(null); camera.layers.mask = mask; scene.background = back;
    for (const s of list) if (s.live) { const u = s.mesh.material.uniforms; u.uDepth.value = depth.depthTexture; camera.getWorldDirection(u.uForward.value); u.uNear.value = camera.near; u.uFarZ.value = camera.far; }
  }
  function show(s) {
    const u = s.mesh.material.uniforms, k = s.sunny;
    s.mesh.position.addVectors(s.low, s.high).multiplyScalar(0.5); s.mesh.scale.subVectors(s.high, s.low); s.mesh.updateMatrixWorld();
    u.uFront.value = s.front; u.uReach.value = s.reach; u.uFade.value = fading(s); u.uTime.value = s.age; u.uStep.value = step;
    u.uLit.value.set(0.4, 0.405, 0.4).lerp(at.set(0.92, 0.88, 0.8), k); u.uShade.value.set(0.19, 0.2, 0.215).lerp(at.set(0.25, 0.27, 0.3), k);
    let n = 0; for (const h of s.holes) if (h.t < HOLE_TIME) { u.uHoleA.value[n].set(h.a.x, h.a.y, h.a.z, h.r * gap(S.hole, h.t)); u.uHoleB.value[n++].copy(h.b); } u.uHoles.value = n;
    n = 0; for (const b of s.blasts) if (b.t < BLAST_TIME) u.uBlast.value[n++].set(b.p.x, b.p.y, b.p.z, (S.blast.radius + 0.25) * gap(S.blast, b.t) - 0.25); u.uBlasts.value = n;
  }

  function reset() { for (const s of list) { s.live = false; if (s.mesh) s.mesh.visible = false; } }
  bus.on('smoke', (e) => start(e.position));
  bus.on('explode', (e) => burst(e.position));
  bus.on('bombExplode', reset); // a C4 varre tudo
  bus.on('shot', (e) => { if (CONFIG.weapons[e.weapon]?.kind === 'gun') pierce(e.origin, e.end, e.weapon); });
  bus.on('botShot', (e) => { if (!e.replay && e.end) pierce(e.origin, e.end, e.weapon); });
  return {
    list, blocks, start, pierce, burst, prepare, reset,
    get active() { let n = 0; for (const s of list) if (s.live) n++; return n; },
    setQuality(q) { level = q.detail ? 1 : 0; step = [0.42, 0.3, 0.22][q.detail ?? 1] ?? 0.3; for (const s of list) if (s.mesh) { s.mesh.material.defines.LEVEL = level; s.mesh.material.needsUpdate = true; } },
    update(dt) {
      age += dt;
      for (const s of list) {
        if (!s.live) continue;
        s.age += dt; fill(s, 220);
        const t = clamp01(s.age / S.grow), full = s.done ? s.reach + 1.2 : Math.max(s.reach - 0.4, 0.4); s.front = Math.min((1 - (1 - t) ** 2.4) * (S.reach + 1.2), full);
        for (const h of s.holes) h.t += dt; for (const b of s.blasts) b.t += dt;
        if (s.age >= S.life + S.fade) { s.live = false; if (s.mesh) s.mesh.visible = false; continue; }
        if (s.mesh) show(s);
      }
    },
  };
}
