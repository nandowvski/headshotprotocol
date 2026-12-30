// Vida da ilha: árvores com folhas de verdade, arbustos e capim que balança. Perto, a forma cheia; longe, a simples; nada some.
// O capim só existe no Médio e no Alto, em volta da câmera, e nunca passa da canela: não esconde item nem gente deitada nele.
import * as THREE from 'three';
import { HALF, noise as rough } from './terreno.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), TAU = Math.PI * 2;
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const roll = (seed) => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

/** Malha montada triângulo a triângulo, com normal escolhida (copas arredondadas na luz) e o quanto cada ponto balança. */
function sheaf() {
  const pos = [], nor = [], col = [], sway = [];
  const put = (p, n, c, w) => { pos.push(...p); nor.push(...n); col.push(...c); sway.push(w); };
  return {
    tri(a, b, c, na, nb, nc, ca, cb, cc, wa = 0, wb = wa, wc = wa) { put(a, na, ca, wa); put(b, nb, cb, wb); put(c, nc, cc, wc); },
    trunk(r0, r1, h, color, n = 7, bend = 0, y0 = -0.3) {
      const seg = bend ? 5 : 1, c0 = color.map((v) => v * 0.7), at = (i, j) => { const a = i / n * TAU, t = j / seg, y = y0 + (h - y0) * t, r = r0 + (r1 - r0) * t; return [[Math.cos(a) * r + y * y * bend, y, Math.sin(a) * r], [Math.cos(a), 0, Math.sin(a)], c0.map((v, k) => v + (color[k] - v) * t)]; };
      for (let j = 0; j < seg; j++) for (let i = 0; i < n; i++) { const A = at(i, j), B = at(i + 1, j), C = at(i + 1, j + 1), D = at(i, j + 1); for (const [p, q, r] of [[A, C, B], [A, D, C]]) this.tri(p[0], q[0], r[0], p[1], q[1], r[1], p[2], q[2], r[2]); }
    },
    build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1)); return g; },
  };
}
const unit = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; }, shade = (c, k) => c.map((v) => v * k);

function pine() {
  const S = sheaf(), rnd = roll(7), dark = lin(0x26401f), lit = lin(0x56793c), tiers = 9; S.trunk(0.2, 0.05, 5.6, lin(0x5f4732));
  for (let t = 0; t < tiers; t++) {
    const k = t / (tiers - 1), y = 1.15 + k * 4.75, R = 1.95 * (1 - k * 0.86), n = 11 - Math.round(k * 4), turn = rnd() * TAU, heart = shade(dark, 0.62 + k * 0.4);
    for (let i = 0; i < n; i++) { // galho: folha dobrada que cai na ponta, com dois dentes de cada lado
      const a = turn + i / n * TAU + (rnd() - 0.5) * 0.22, r = R * (0.84 + rnd() * 0.3), c = Math.cos(a), s = Math.sin(a), w = r * 0.36, lift = 0.5 + rnd() * 0.12;
      const at = (u, v, h) => [c * u - s * v, y + h, s * u + c * v], N = (u, v) => unit(c * u - s * v, 0.75, s * u + c * v);
      const O = at(0.04, 0, lift), M = at(r * 0.55, 0, lift * 0.42), P = at(r, 0, -0.2 * r), L = at(r * 0.5, w, lift * 0.1 - 0.1), Q = at(r * 0.5, -w, lift * 0.1 - 0.1), L2 = at(r * 0.78, w * 0.62, -0.16 * r), Q2 = at(r * 0.78, -w * 0.62, -0.16 * r);
      const tone = 0.86 + rnd() * 0.28, tip = shade(lit, tone * (0.8 + k * 0.35)), mid = shade(lit, tone * 0.62), n0 = N(0.3, 0), nl = N(0.8, 0.7), nr = N(0.8, -0.7), np = N(1, 0), e = 0.25 + k * 0.6;
      S.tri(O, L, M, n0, nl, n0, heart, mid, mid, e * 0.3, e, e * 0.6); S.tri(O, M, Q, n0, n0, nr, heart, mid, mid, e * 0.3, e * 0.6, e); S.tri(M, L2, P, n0, nl, np, mid, tip, tip, e * 0.6, e, e); S.tri(M, P, Q2, n0, np, nr, mid, tip, tip, e * 0.6, e, e);
    }
  }
  return S.build();
}
/** Bola de folhas: miolo escuro e uma casca de folhinhas soltas apontando para fora. */
function crown(S, rnd, [x, y, z, r], count, dark, lit, center, size, sway) {
  const core = new THREE.IcosahedronGeometry(r * 0.8, 1), p = core.attributes.position, V = (i) => { const u = [p.getX(i), p.getY(i), p.getZ(i)], k = 0.9 + 0.22 * rough(u[0] * 2 + x, u[1] * 2 + u[2] * 3 + 20); return [x + u[0] * k, y + u[1] * k * 0.85, z + u[2] * k]; };
  for (let i = 0; i < p.count; i += 3) { const q = [V(i), V(i + 1), V(i + 2)], n = q.map((v) => unit(v[0] - x, v[1] - y + 0.2, v[2] - z)), c = q.map((v) => shade(dark, 1.15 + 0.75 * clamp((v[1] - center) / 2.4 + 0.5, 0, 1))); S.tri(...q, ...n, ...c, sway * 0.5); }
  for (let i = 0; i < count; i++) {
    const f = Math.acos(1 - 2 * (i + 0.5) / count), a = i * 2.39996 + rnd() * 0.5, d = [Math.sin(f) * Math.cos(a), Math.cos(f), Math.sin(f) * Math.sin(a)], R = r * (0.78 + rnd() * 0.24), c = [x + d[0] * R, y + d[1] * R * 0.86, z + d[2] * R];
    const u = unit(d[1] + rnd() - 0.5, rnd() - 0.5 - d[0], rnd() - 0.5 + d[2] * 0.3), v = unit(u[1] * d[2] - u[2] * d[1], u[2] * d[0] - u[0] * d[2], u[0] * d[1] - u[1] * d[0]), l = size * (0.75 + rnd() * 0.6), w = l * 0.62, out = l * (0.15 + rnd() * 0.5);
    const at = (p1, q1, o) => [0, 1, 2].map((k) => c[k] + u[k] * p1 + v[k] * q1 + d[k] * o), A = at(-l, 0, -0.05), B = at(0, w, out * 0.6), C = at(l, 0, out), D = at(0, -w, out * 0.6);
    const n = unit(c[0] - x * 0.4, (c[1] - center) * 1.1 + 0.5, c[2] - z * 0.4), up = clamp((c[1] - center) / 2.6 + 0.5, 0, 1), k = (0.62 + 0.5 * up) * (0.86 + rnd() * 0.3), tint = [0, 1, 2].map((j) => dark[j] + (lit[j] - dark[j]) * clamp(0.35 + up * 0.7, 0, 1)), ca = shade(tint, k * 0.75), cb = shade(tint, k * 1.12);
    S.tri(A, B, C, n, n, n, ca, cb, cb, sway); S.tri(A, C, D, n, n, n, ca, cb, cb, sway);
  }
}
function leafy() {
  const S = sheaf(), rnd = roll(11), dark = lin(0x3a5524), lit = lin(0x86a24a), bark = lin(0x6b523a); S.trunk(0.24, 0.13, 2.9, bark);
  for (const [a, h] of [[0.4, 2.0], [2.6, 2.2], [4.4, 1.9]]) { const c = Math.cos(a), s = Math.sin(a), n = [-s, 0.3, c]; S.tri([0.02, h - 0.12, 0], [c * 1.05, h + 0.95, s * 1.05], [0.02, h + 0.14, 0], n, n, n, shade(bark, 0.8), bark, bark); S.tri([0.02, h + 0.14, 0.05], [c * 1.05, h + 0.95, s * 1.05], [0.02, h - 0.12, -0.05], [s, 0.3, -c], [s, 0.3, -c], [s, 0.3, -c], shade(bark, 0.8), bark, bark); }
  for (const [x, y, z, r, n] of [[0, 4.0, 0, 1.38, 120], [1.12, 3.4, 0.35, 0.98, 72], [-0.95, 3.45, -0.6, 1.02, 76], [0.1, 3.3, -1.05, 0.84, 52], [-0.35, 3.25, 1.0, 0.88, 56]]) crown(S, rnd, [x, y, z, r], n, dark, lit, 3.6, 0.27, 0.8);
  return S.build();
}
function palm() {
  const S = sheaf(), rnd = roll(5), dark = lin(0x4a6a2a), lit = lin(0x93b050); S.trunk(0.2, 0.11, 4.45, lin(0x937a57), 7, 0.028);
  for (const a of [0.3, 2.3, 4.5]) { const g = new THREE.IcosahedronGeometry(0.13, 0), p = g.attributes.position; for (let i = 0; i < p.count; i += 3) { const q = [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]), c = lin(0x6a4a2a); S.tri(...q.map((v) => [v[0] + 0.55 + Math.cos(a) * 0.2, v[1] + 4.25, v[2] + Math.sin(a) * 0.2]), ...q.map((v) => unit(...v)), c, c, c); } } // cocos
  for (let i = 0; i < 11; i++) { // folha: talo curvo com folíolos dos dois lados
    const a = i / 11 * TAU + (rnd() - 0.5) * 0.3, L = 2.35 + rnd() * 0.5, low = i % 2, c = Math.cos(a), s = Math.sin(a), n = 9, spine = (t) => { const r = L * t * (1 - 0.14 * t); return [r, 4.42 + (low ? 0.45 : 0.95) * t - (low ? 1.9 : 1.75) * t * t]; };
    const at = (r, v, y) => [0.55 + c * r - s * v, y, s * r + c * v], tone = 0.84 + rnd() * 0.3;
    for (let j = 0; j < n; j++) { const t0 = j / n, t1 = (j + 0.95) / n, [r0, y0] = spine(t0), [r1, y1] = spine(t1), w = 0.62 * Math.sin(Math.PI * clamp(0.16 + t0 * 0.84, 0, 1)) + 0.08, reach = r1 + 0.2, wave = 0.3 + t0 * 0.9;
      for (const sd of [1, -1]) { const N = unit(c * 0.3 - s * sd * 0.5, 0.9, s * 0.3 + c * sd * 0.5), cc = shade(dark, tone), ct = shade(lit, tone * (0.8 + 0.3 * t0)); S.tri(at(r0, 0, y0), at(r1, 0, y1), at(reach, sd * w, y1 - w * 0.52), N, N, N, cc, cc, ct, wave, wave, wave * 1.2); } }
  }
  return S.build();
}
/** big: moita de esconder gente, com o dobro de folhas pela metade do tamanho (ela é desenhada duas vezes maior). */
function bush(big) {
  const S = sheaf(), rnd = roll(3), dark = lin(0x35502a), lit = lin(0x7f9a4a);
  for (const [x, y, z, r, n] of [[0, 0.28, 0, 0.5, 54], [0.42, 0.2, 0.18, 0.36, 30], [-0.36, 0.2, -0.2, 0.38, 32]]) crown(S, rnd, [x, y, z, r], big ? Math.round(n * 2.6) : n, dark, lit, 0.2, big ? 0.088 : 0.15, big ? 0.2 : 0.35);
  return S.build();
}
/** Folha colada na câmera some aos poucos: quem está dentro da moita enxerga para fora. */
export const seeThrough = (code) => code.replace('void main() {', 'void main() {\n  { float near = 1.0 / gl_FragCoord.w; if (near < 1.9 && fract(52.98 * fract(dot(floor(gl_FragCoord.xy), vec2(0.0671, 0.00584)))) > smoothstep(0.7, 1.9, near) * 0.95 + 0.05) discard; }');
/** Touca de capim: folhas finas que abrem para os lados. A cor vem do chão embaixo dela. */
function tuft(blades) {
  const S = sheaf(), rnd = roll(blades), up = [0, 1, 0];
  for (let i = 0; i < blades; i++) {
    const a = i / blades * TAU + rnd(), r = rnd() * 0.3, x = Math.cos(a * 2.3) * r, z = Math.sin(a * 2.3) * r, h = 0.17 + rnd() * 0.17, lean = 0.05 + rnd() * 0.12, w = 0.016 + rnd() * 0.012, c = Math.cos(a), s = Math.sin(a), k = 0.9 + rnd() * 0.3, base = [0.5 * k, 0.55 * k, 0.5 * k], tip = [1.2 * k, 1.22 * k, 1.0 * k];
    S.tri([x - s * w, -0.03, z + c * w], [x + s * w, -0.03, z - c * w], [x + c * lean, h, z + s * lean], up, up, up, base, base, tip, 0, 0, 1);
  }
  return S.build();
}

export function createNature(data, { noise, paint, PX, simple, plainMaterial }) {
  const { terrain, trees, solids } = data, group = new THREE.Group(), time = { value: 0 };
  // ---------- Material das folhas ----------
  /** Folha sem lado de dentro escuro, com vento. grass: encolhe perto do limite para aparecer sem estalo. */
  function leaves(grass) {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }); m.userData.reach = { value: 40 };
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = time; s.uniforms.uReach = m.userData.reach;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSway; uniform float uTime, uReach;').replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 at = instanceMatrix[3].xyz; float ph = at.x * 0.31 + at.z * 0.23;
          ${grass ? 'float far = distance(at.xz, cameraPosition.xz); transformed *= 1.0 - smoothstep(uReach * 0.72, uReach, far);' : ''}
          float gust = 0.6 + 0.4 * sin(uTime * 0.37 + at.x * 0.021 + at.z * 0.017);
          transformed.xz += aSway * gust * ${grass ? '0.055' : '0.075'} * vec2(sin(uTime * 1.9 + ph + position.y * 1.3), cos(uTime * 1.55 + ph * 1.4 + position.x)); }`);
      s.fragmentShader = seeThrough(s.fragmentShader).replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    m.customProgramCacheKey = () => `hp-folha-${grass ? 1 : 0}`;
    return m;
  }
  const leaf = leaves(false);

  // ---------- Árvores e arbustos ----------
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), NEAR = { 1: 62, 2: 105 };
  const kinds = [['pine', pine], ['leaf', leafy], ['palm', palm], ['bush', () => bush(false)], ['moita', () => bush(true)]].map(([kind, shape]) => {
    const all = (kind === 'bush' || kind === 'moita' ? data.bushes.filter((b) => b.s > 1.6 === (kind === 'moita')) : trees.filter((t) => t.kind === kind)).map((t) => { const k = 0.86 + (t.turn * 7 % 1) * 0.26; return { id: trees.indexOf(t), gone: false, x: t.x, y: t.y, z: t.z, m: new THREE.Matrix4().compose(p.set(t.x, t.y - (kind === 'bush' ? 0.03 : kind === 'moita' ? 0.12 : 0.1), t.z), Q.setFromAxisAngle(Y, t.turn), s.setScalar(t.s)), c: [k * (0.95 + (t.turn * 3 % 1) * 0.14), k, k * 0.95] }; });
    const mesh = (cast) => { const m = new THREE.InstancedMesh(new THREE.BufferGeometry(), null, Math.max(1, all.length)); m.setColorAt(0, c.setRGB(1, 1, 1)); m.castShadow = cast; m.receiveShadow = false; m.frustumCulled = false; m.raycast = () => {}; m.matrixAutoUpdate = false; group.add(m); return m; };
    const near = mesh(true), far = mesh(true); near.name = `arvores-${kind}`; far.name = `longe-${kind}`;
    return { kind, all, near, far, shape, rich: null };
  });
  let detail = 1, wait = 0, lx = 1e9, lz = 1e9;
  /** Quem está perto ganha a forma cheia. Refeito só quando a câmera anda. */
  function sort(x, z) {
    lx = x; lz = z; const R = detail ? NEAR[detail] : -1;
    for (const k of kinds) {
      let a = 0, b = 0; const reach = k.kind === 'bush' ? R * 0.8 : k.kind === 'moita' ? R * 0.7 : R;
      for (const t of k.all) { if (t.gone) continue; const close = Math.hypot(t.x - x, t.z - z) < reach, m = close ? k.near : k.far, i = close ? a++ : b++; m.setMatrixAt(i, t.m); m.setColorAt(i, c.setRGB(...t.c)); }
      k.near.count = a; k.far.count = b; for (const m of [k.near, k.far]) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }
    }
  }

  /** A copa da árvore i (posição em trees) queimou: some do desenho. grow: partida nova, todas de volta. */
  function fell(i) { for (const k of kinds) for (const t of k.all) if (t.id === i && i >= 0) { t.gone = true; lx = 1e9; } }
  function grow() { for (const k of kinds) for (const t of k.all) if (t.gone) { t.gone = false; lx = 1e9; } }

  // ---------- Capim ----------
  const cell = HALF * 2 / PX, built = new Uint8Array(PX * PX); // onde há parede, piso ou pedra não nasce capim
  for (const o of solids) { if (o.draw === false || o.move === false || o.y1 - o.y0 > 50) continue; const i0 = Math.max(0, Math.floor((o.x0 - 0.25 + HALF) / cell)), i1 = Math.min(PX - 1, Math.floor((o.x1 + 0.25 + HALF) / cell)), k0 = Math.max(0, Math.floor((o.z0 - 0.25 + HALF) / cell)), k1 = Math.min(PX - 1, Math.floor((o.z1 + 0.25 + HALF) / cell)); if (o.y0 > terrain.height((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2) + 1.2) continue; for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) built[k * PX + i] = 1; }
  const SIDE = 9, CELLS = SIDE * SIDE; let lawn = null;
  function makeLawn(d) {
    const per = d === 2 ? 210 : 80, tile = d === 2 ? 9 : 7, m = new THREE.InstancedMesh(tuft(d === 2 ? 11 : 6), leaves(true), per * CELLS); m.material.userData.reach.value = tile * (SIDE - 1) / 2; m.setColorAt(0, c); m.frustumCulled = false; m.receiveShadow = true; m.raycast = () => {}; m.matrixAutoUpdate = false; m.name = 'capim';
    for (const a of [m.instanceMatrix, m.instanceColor]) { a.array.fill(0); a.setUsage(THREE.DynamicDrawUsage); } group.add(m);
    return { m, per, tile, home: new Array(CELLS).fill(''), todo: [] };
  }
  function fill(L, slot, tx, tz) {
    const { m, per, tile } = L, rnd = roll((Math.imul(tx + 500, 73856093) ^ Math.imul(tz + 500, 19349663)) >>> 0), arr = m.instanceMatrix.array, cols = m.instanceColor.array; rnd();
    for (let i = 0; i < per; i++) {
      const x = (tx + rnd()) * tile, z = (tz + rnd()) * tile, turn = rnd() * TAU, big = 0.7 + rnd() * 0.75, o = slot * per + i, a = Math.floor((x + HALF) / cell), b = Math.floor((z + HALF) / cell), q = b * PX + a; let size = 0, r = 0, g = 0, e = 0;
      if (a >= 0 && b >= 0 && a < PX && b < PX && !built[q]) { r = paint[q * 3]; g = paint[q * 3 + 1]; e = paint[q * 3 + 2]; const green = clamp((g - r * 0.93) / 0.03, 0, 1); size = green > 0.25 ? big * (0.5 + 0.5 * green) * (0.65 + 0.7 * rough(x * 0.12, z * 0.12)) : 0; }
      if (size) M.compose(p.set(x, terrain.height(x, z), z), Q.setFromAxisAngle(Y, turn), s.set(size * 1.25, size, size * 1.25)); else M.makeScale(0, 0, 0);
      M.toArray(arr, o * 16); const v = 1.05 + rnd() * 0.35; cols[o * 3] = r * v; cols[o * 3 + 1] = g * v; cols[o * 3 + 2] = e * v;
    }
    m.instanceMatrix.addUpdateRange(slot * per * 16, per * 16); m.instanceColor.addUpdateRange(slot * per * 3, per * 3); m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
  }
  function mow(x, z, all) {
    const L = lawn, cx = Math.floor(x / L.tile), cz = Math.floor(z / L.tile), h = (SIDE - 1) / 2; L.m.instanceMatrix.clearUpdateRanges(); L.m.instanceColor.clearUpdateRanges(); let left = all ? CELLS : 3; // poucos canteiros por quadro
    for (let r = 0; r <= h && left; r++) for (let k = cz - r; k <= cz + r && left; k++) for (let i = cx - r; i <= cx + r && left; i++) {
      if (Math.max(Math.abs(i - cx), Math.abs(k - cz)) !== r) continue; const slot = ((k % SIDE + SIDE) % SIDE) * SIDE + (i % SIDE + SIDE) % SIDE, id = `${i},${k}`; if (L.home[slot] === id) continue; L.home[slot] = id; fill(L, slot, i, k); left--;
    }
  }
  const lawns = {}, burnt = [];
  /** Buraco de bomba: ali o capim some. */
  function burn(x, z, r = 1.7) {
    for (let k = Math.floor((z - r + HALF) / cell); k <= Math.floor((z + r + HALF) / cell); k++) for (let i = Math.floor((x - r + HALF) / cell); i <= Math.floor((x + r + HALF) / cell); i++) if (i >= 0 && k >= 0 && i < PX && k < PX && !built[k * PX + i] && Math.hypot((i + 0.5) * cell - HALF - x, (k + 0.5) * cell - HALF - z) < r + cell * 0.5) { built[k * PX + i] = 1; burnt.push(k * PX + i); }
    for (const d in lawns) { const L = lawns[d]; for (const u of [-r, r]) for (const v of [-r, r]) { const id = `${Math.floor((x + u) / L.tile)},${Math.floor((z + v) / L.tile)}`, s = L.home.indexOf(id); if (s >= 0) L.home[s] = ''; } }
  }
  return {
    group, fell, grow, burn, /** Cor pintada no chão deste ponto. */ tone(x, z, out) { const i = clamp(Math.floor((x + HALF) / cell), 0, PX - 1), k = clamp(Math.floor((z + HALF) / cell), 0, PX - 1), o = (k * PX + i) * 3; out[0] = paint[o]; out[1] = paint[o + 1]; out[2] = paint[o + 2]; return out; }, /** Partida nova: o capim volta. */ heal() { for (const q of burnt) built[q] = 0; if (burnt.length) for (const d in lawns) lawns[d].home.fill(''); burnt.length = 0; },
    setDetail(d) {
      detail = d; lx = 1e9;
      for (const k of kinds) { if (d) k.near.geometry = k.rich ??= k.shape(); k.far.geometry = simple(k.kind === 'moita' ? 'bush' : k.kind, d); k.near.material = leaf; k.far.material = plainMaterial(d); }
      for (const q in lawns) lawns[q].m.visible = false; lawn = d ? lawns[d] ??= makeLawn(d) : null; if (lawn) lawn.m.visible = true; sort(0, 0); lx = 1e9;
    },
    update(dt, eye) {
      time.value += dt; if (!eye) return; const jump = Math.hypot(eye.x - lx, eye.z - lz);
      if ((wait -= dt) <= 0 && jump > 5) { wait = 0.25; sort(eye.x, eye.z); }
      if (lawn) { const high = eye.y - terrain.height(eye.x, eye.z) > 40; lawn.m.visible = !high; if (!high) mow(eye.x, eye.z, jump > 60); }
    },
  };
}
