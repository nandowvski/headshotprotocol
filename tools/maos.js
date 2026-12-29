// Encaixe das mãos nas armas (roda no navegador, chamado por tools/maos.mjs). Para cada pegada: encosta a palma na peça,
// fecha cada dedo até tocar nela e procura a melhor posição do polegar e do dedo do gatilho. O resultado vai para src/view/maos.js.
import * as THREE from 'three';
import { buildHand, chain, BONES, RADII, THUMB, palmPoints } from '../src/view/hands.js';

const H = 0.002, FAR = 0.016;
/** Campo de distância (negativo dentro) das malhas, no espaço de `root`. */
export function field(meshes, root, lo, hi) {
  root.updateWorldMatrix(true, true); const inv = root.matrixWorld.clone().invert(), m = new THREE.Matrix4();
  const n = lo.map((v, k) => Math.ceil((hi[k] - v) / H) + 1), D = new Float32Array(n[0] * n[1] * n[2]).fill(1), W = new Int32Array(D.length).fill(-1), S = [], at = (i, j, k) => (k * n[1] + j) * n[0] + i;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), seen = new Set(), STEP = 0.0009;
  const dot = (x, y, z) => {
    const g = [(x - lo[0]) / H, (y - lo[1]) / H, (z - lo[2]) / H], q = g.map(Math.floor); if (q.some((v, k) => v < 0 || v + 1 >= n[k])) return;
    const id = (Math.round(g[0] * 3) * 4096 + Math.round(g[1] * 3)) * 4096 + Math.round(g[2] * 3); if (seen.has(id)) return; seen.add(id);
    const w = S.length / 3; S.push(...g);
    for (let k = q[2]; k <= q[2] + 1; k++) for (let j = q[1]; j <= q[1] + 1; j++) for (let i = q[0]; i <= q[0] + 1; i++) { const d = Math.hypot(i - g[0], j - g[1], k - g[2]) * H, o = at(i, j, k); if (d < D[o]) { D[o] = d; W[o] = w; } }
  };
  for (const me of meshes) {
    m.multiplyMatrices(inv, me.matrixWorld); const p = me.geometry.attributes.position, ix = me.geometry.index, N = ix ? ix.count : p.count;
    for (let t = 0; t < N; t += 3) {
      [a, b, c].forEach((v, e) => v.fromBufferAttribute(p, ix ? ix.getX(t + e) : t + e).applyMatrix4(m));
      if ([0, 1, 2].some((k) => { const v = [a, b, c].map((q) => q.getComponent(k)); return Math.max(...v) < lo[k] || Math.min(...v) > hi[k]; })) continue;
      const s = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / STEP));
      for (let i = 0; i <= s; i++) for (let j = 0; i + j <= s; j++) { const u = i / s, v = j / s, w = 1 - u - v; dot(a.x * w + b.x * u + c.x * v, a.y * w + b.y * u + c.y * v, a.z * w + b.z * u + c.z * v); }
    }
  }
  // o ponto mais perto passa de vizinho para vizinho, indo e voltando
  const near = []; for (let k = -1; k <= 1; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (k < 0 || (!k && (j < 0 || (!j && i < 0)))) near.push([i, j, k]);
  const spread = () => {
    for (let pass = 0; pass < 4; pass++) {
      const f = pass % 2 ? -1 : 1, r = (N) => (f > 0 ? [0, N] : [N - 1, -1]), [k0, k1] = r(n[2]), [j0, j1] = r(n[1]), [i0, i1] = r(n[0]);
      for (let k = k0; k !== k1; k += f) for (let j = j0; j !== j1; j += f) for (let i = i0; i !== i1; i += f) {
        const o = at(i, j, k); for (const e of near) { const x = i + e[0] * f, y = j + e[1] * f, z = k + e[2] * f; if (x < 0 || y < 0 || z < 0 || x >= n[0] || y >= n[1] || z >= n[2]) continue; const w = W[at(x, y, z)]; if (w < 0 || w === W[o]) continue; const d = Math.hypot(i - S[w * 3], j - S[w * 3 + 1], k - S[w * 3 + 2]) * H; if (d < D[o]) { D[o] = d; W[o] = w; } }
      }
    }
  };
  spread();
  // o lado de fora é o que se alcança a partir da borda
  const WALL = 0.00135, out = new Uint8Array(D.length), st = [], put = (i, j, k) => { if (i < 0 || j < 0 || k < 0 || i >= n[0] || j >= n[1] || k >= n[2]) return; const o = at(i, j, k); if (!out[o] && D[o] > WALL) { out[o] = 1; st.push([i, j, k]); } };
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) if (i === 0 || i === n[0] - 1 || j === 0 || j === n[1] - 1) put(i, j, k);
  while (st.length) { const [i, j, k] = st.pop(); put(i + 1, j, k); put(i - 1, j, k); put(i, j + 1, k); put(i, j - 1, k); put(i, j, k + 1); put(i, j, k - 1); }
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) { // perto da casca: fora se encosta em algum ponto de fora
    const o = at(i, j, k); if (out[o]) continue; let free = 0, shut = 0;
    if (D[o] <= WALL) for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const X = i + x, Y = j + y, Z = k + z; if (X < 0 || Y < 0 || Z < 0 || X >= n[0] || Y >= n[1] || Z >= n[2]) continue; const p = at(X, Y, Z); if (out[p] === 1) free++; else if (D[p] > WALL) shut++; }
    if (!free || shut > free) out[o] = 2;
  }
  // de novo, só com a casca que aparece: peças escondidas umas dentro das outras não contam
  D.fill(1); W.fill(-1);
  for (let w = 0; w < S.length / 3; w++) {
    const g = [S[w * 3], S[w * 3 + 1], S[w * 3 + 2]], q = g.map(Math.floor); let open = false;
    for (let k = q[2]; k <= q[2] + 1; k++) for (let j = q[1]; j <= q[1] + 1; j++) for (let i = q[0]; i <= q[0] + 1; i++) if (out[at(i, j, k)] === 1) open = true;
    if (open) for (let k = q[2]; k <= q[2] + 1; k++) for (let j = q[1]; j <= q[1] + 1; j++) for (let i = q[0]; i <= q[0] + 1; i++) { const d = Math.hypot(i - g[0], j - g[1], k - g[2]) * H, o = at(i, j, k); if (d < D[o]) { D[o] = d; W[o] = w; } }
  }
  spread();
  for (let o = 0; o < D.length; o++) if (out[o] === 2) D[o] = -D[o];
  return (x, y, z) => {
    const gx = (x - lo[0]) / H, gy = (y - lo[1]) / H, gz = (z - lo[2]) / H, i = Math.floor(gx), j = Math.floor(gy), k = Math.floor(gz);
    if (i < 0 || j < 0 || k < 0 || i + 1 >= n[0] || j + 1 >= n[1] || k + 1 >= n[2]) return FAR;
    const u = gx - i, v = gy - j, w = gz - k, o = at(i, j, k), X = 1, Y = n[0], Z = n[0] * n[1], L = (a, b, t) => a + (b - a) * t;
    return L(L(L(D[o], D[o + X], u), L(D[o + Y], D[o + X + Y], u), v), L(L(D[o + Z], D[o + X + Z], u), L(D[o + Y + Z], D[o + X + Y + Z], u), v), w);
  };
}

const V = (a) => new THREE.Vector3(...a), SOFT = 0.0012; // a luva cede um pouco
/** Base da mão a partir de F (para onde vão os dedos) e P (para onde olha a palma). */
export function facing(F, P, side) {
  const f = V(F).normalize(), p = V(P).addScaledVector(f, -V(P).dot(f)).normalize(), z = f.clone().negate(), x = p.clone().multiplyScalar(-side), y = z.clone().cross(x);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
const SAMPLES = [[0.35, 0.62, 0.9], [0.2, 0.5, 0.8], [0.15, 0.45, 0.72]];
/**
 * s = { side, F, P, at: ponto da peça que o centro da palma procura, push: [['P'|'F'|'U', até]], thumb: [abre, fecha, gira] preferidos, point: { to, dir } dedo do gatilho,
 *       open: juntas iniciais por dedo, stop: [dedos que ficam esticados] }
 */
export function fit(sdf, s) {
  const side = s.side, palm = palmPoints(), v = new THREE.Vector3(), log = [];
  if (s.rot) { const e = new THREE.Quaternion().setFromEuler(new THREE.Euler(...s.rot)); s = { ...s, F: V([0, 0, -1]).applyQuaternion(e).toArray(), P: V([-side, 0, 0]).applyQuaternion(e).toArray() }; }
  let q, pos; const world = (p, o = v) => o.set(p[0] * side, p[1], p[2]).applyQuaternion(q).add(pos);
  const deep = () => { let d = 1; for (const p of palm) { world(p); d = Math.min(d, sdf(v.x, v.y, v.z)); if (d < -0.004) break; } return d; };
  const seat = (yaw, roll) => { // encosta com a mão girada em volta do próprio eixo do indicador (yaw) e do antebraço (roll)
    q = facing(s.F, s.P, side); const U = V([0, 1, 0]).applyQuaternion(q), F0 = V([0, 0, -1]).applyQuaternion(q);
    q.premultiply(new THREE.Quaternion().setFromAxisAngle(U, yaw)).premultiply(new THREE.Quaternion().setFromAxisAngle(F0, roll));
    const axes = { F: V([0, 0, -1]).applyQuaternion(q), P: V([-side, 0, 0]).applyQuaternion(q), U: V([0, 1, 0]).applyQuaternion(q) }, note = [], used = {};
    pos = V(s.at).sub(new THREE.Vector3(0.014 * side, 0, s.c ?? 0.012).applyQuaternion(q)); const push = (s.push ?? [['P']]).map((e) => [].concat(e));
    for (const [k, sign = 1] of push) if (!used[k]) { used[k] = 1; pos.addScaledVector(axes[k], -(k === 'P' ? s.back ?? 0.06 : s.behind ?? 0.012) * sign); }
    for (const [k, sign = 1, far = 0.1] of push) { let d = 0; for (; d < far; d += 0.0005) { pos.addScaledVector(axes[k], 0.0005 * sign); if (deep() < -SOFT) { pos.addScaledVector(axes[k], -0.0005 * sign); break; } } note.push(k + d.toFixed(3)); }
    if (s.shift) for (const k in s.shift) pos.addScaledVector(axes[k], s.shift[k]);
    let touch = 0; for (const p of palm) if (p[0] < 0.02) { world(p); const d = sdf(v.x, v.y, v.z); touch += Math.exp(-(d * d) / 9e-6); }
    return { touch: touch - (yaw * yaw + roll * roll) * (s.stiff ?? 40), note, yaw, roll };
  };
  let best0 = { touch: -1 }; const T = s.turn ?? 0.45; for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const r = seat(a / 3 * T, b / 3 * T); if (r.touch > best0.touch) best0 = r; }
  seat(best0.yaw, best0.roll); log.push(best0.note.join(' '), `contato ${best0.touch.toFixed(0)} giro ${best0.yaw.toFixed(2)} ${best0.roll.toFixed(2)}`);
  // dedos
  const curl = new Array(21).fill(0), links = (i, c) => { const r = chain(c, i); return r; };
  const room = (i, c, k) => { // folga mínima da falange k
    const { P: J } = links(i, c), r = i < 4 ? RADII[i] : THUMB.radii[k]; let m = FAR;
    for (const t of SAMPLES[k]) { world([0, 1, 2].map((a) => J[k][a] + (J[k + 1][a] - J[k][a]) * t)); m = Math.min(m, sdf(v.x, v.y, v.z) - r); }
    return m;
  };
  const RATE = [1, 1.15, 0.75], MAX = s.max ?? [1.5, 1.8, 1.15];
  const close = (i, base, start) => {
    const o = i * 4, c = curl.slice(); c[o] = base; c[o + 1] = start[0]; c[o + 2] = start[1]; c[o + 3] = start[2];
    for (let step = 0, from = 0; step < 400 && from < 3; step++) {
      const next = c.slice(); let moved = false; for (let k = from; k < 3; k++) if (next[o + 1 + k] < MAX[k]) { next[o + 1 + k] = Math.min(MAX[k], next[o + 1 + k] + 0.012 * RATE[k]); moved = true; }
      if (!moved) break;
      let hit = -1; for (let k = 2; k >= 0; k--) if (room(i, next, k) < Math.min(-SOFT, room(i, c, k) - 1e-6)) hit = k;
      if (hit < 0) { for (let k = 0; k < 4; k++) c[o + k] = next[o + k]; continue; }
      from = Math.max(from + 1, hit + 1);
    }
    let good = 0; for (let k = 0; k < 3; k++) { const m = room(i, c, k); good += Math.exp(-((Math.max(0, m) / 0.004) ** 2)) - Math.max(0, -m - SOFT) * 400; }
    return { c, good: good + (c[o + 1] + c[o + 2] + c[o + 3]) * 0.45 };
  };
  for (let i = 0; i < 4; i++) {
    const o = i * 4, base = (s.spread ?? [0.05, 0, -0.04, -0.09])[i], start = s.open?.[i] ?? s.start ?? [-0.25, 0.05, 0.05];
    if (s.stay?.[i]) { curl[o] = base; for (let k = 0; k < 3; k++) curl[o + 1 + k] = s.stay[i][k]; continue; }
    let top = null; for (const d of [0, -0.07, 0.07, -0.14, 0.14, -0.21]) { const near = i && !s.point && base + d > curl[o - 4] + 0.08; if (near) continue; const r = close(i, base + d, start); r.good -= Math.abs(d) * 2.2; if (!top || r.good > top.good) top = r; } // abre ou junta o dedo se algo atrapalha
    for (let k = 0; k < 4; k++) curl[o + k] = top.c[o + k];
  }
  if (s.point) { // dedo do gatilho: a polpa vai a um ponto e o dedo desvia do resto
    const to = V(s.point.to), best = { e: 1e9 }, r = RADII[0], cost = (c) => {
      const { P: J, N } = chain(c, 0), pad = [0, 1, 2].map((a) => J[2][a] + (J[3][a] - J[2][a]) * 0.55 - N[2][a] * r); let e = world(pad).distanceTo(to) * 400;
      for (let k = 0; k < 3; k++) { const m = room(0, c, k); if (m < -SOFT) e += (-SOFT - m) * 900; }
      return e + Math.max(0, -c[1]) * 0.4 + Math.abs(c[0]) * 0.3 + Math.max(0, c[3] - c[2]) * 0.8 + Math.max(0, 0.15 - c[3]) * 1.5;
    };
    for (const a of [-0.2, 0, 0.2]) for (const j1 of [-0.2, 0.1, 0.4, 0.7]) for (const j2 of [0.2, 0.6, 1.0]) for (const j3 of [0.2, 0.5]) { const c = curl.slice(); c[0] = a; c[1] = j1; c[2] = j2; c[3] = j3; const e = cost(c); if (e < best.e) { best.e = e; best.c = c; } }
    for (let h = 0.12; h > 0.004; h *= 0.7) for (let again = 0; again < 6; again++) for (let k = 0; k < 4; k++) for (const d of [-h, h]) { const c = best.c.slice(); c[k] += d; if (c[k] < [-0.35, -0.3, 0, 0][k] || c[k] > [0.35, 1.4, 1.7, 1.1][k]) continue; const e = cost(c); if (e < best.e) { best.e = e; best.c = c; } }
    for (let k = 0; k < 4; k++) curl[k] = best.c[k]; log.push('gatilho ' + best.e.toFixed(2));
  }
  if (s.index) for (let k = 0; k < 4; k++) curl[k] = s.index[k]; // indicador já escolhido na foto
  else if (s.ring) { // indicador passa por dentro da argola
    const to = V(s.ring), best = { e: 1e9 }, seg = new THREE.Line3(), a = new THREE.Vector3(), b = new THREE.Vector3(), cost = (c) => { const { P: J } = chain(c, 0); let e = 1; for (let k = 0; k < 2; k++) { seg.set(world(J[k], a), world(J[k + 1], b)); e = Math.min(e, seg.closestPointToPoint(to, true, v).distanceTo(to)); } return e * 400 + Math.abs(c[0]) * 0.5 + Math.abs(c[2] - 0.9) * 0.3 + Math.abs(c[3] - 0.6) * 0.3; };
    for (let x = -0.45; x <= 0.45; x += 0.05) for (let y = -0.2; y <= 1.5; y += 0.06) for (let z = 0.2; z <= 1.7; z += 0.15) { const c = curl.slice(); c[0] = x; c[1] = y; c[2] = z; c[3] = 0.6; const e = cost(c); if (e < best.e) { best.e = e; best.c = c; } }
    for (let k = 0; k < 4; k++) curl[k] = best.c[k]; log.push('argola ' + best.e.toFixed(2));
  }
  { // polegar
    const [w0, w1, w2] = s.thumb ?? [0.6, 0.5, 0.6], best = { e: 1e9 }, tips = [];
    for (let i = 0; i < 4; i++) { const { P: J } = chain(curl, i); for (let k = 0; k < 3; k++) for (const t of [0.3, 0.8]) tips.push([J[k][0] + (J[k + 1][0] - J[k][0]) * t, J[k][1] + (J[k + 1][1] - J[k][1]) * t, J[k][2] + (J[k + 1][2] - J[k][2]) * t, RADII[i]]); }
    const hug = s.hug, turnMin = hug ? -1.7 : -0.4, aim = s.thumbTo && V(s.thumbTo), cost = (c) => {
      const { P: J } = chain(c, 4); let e = 0;
      for (let k = 0; k < 3; k++) { const m = room(4, c, k); if (m < -SOFT) e += (-SOFT - m) * 1500; else e += Math.min(m, 0.012) * [30, 90, 130][k]; }
      for (let k = 0; k < 3; k++) for (const t of [0.4, 0.85]) { const x = [0, 1, 2].map((a) => J[k][a] + (J[k + 1][a] - J[k][a]) * t); for (const p of tips) { const d = Math.hypot(x[0] - p[0], x[1] - p[1], x[2] - p[2]) - p[3] - THUMB.radii[k]; if (d < -0.001) e += (-0.001 - d) * 700; } }
      if (aim) e += world(J[3]).distanceTo(aim) * (s.thumbK ?? 60);
      if (hug) { e += Math.hypot(J[3][0] - hug[0], J[3][1] - hug[1], J[3][2] - hug[2]) * 160; for (let k = 1; k < 4; k++) e += Math.max(0, J[k][1] - 0.026) * 500; } // mão fechada: o polegar cruza por baixo e não passa do indicador
      return e + (Math.abs(c[16] - w0) + Math.abs(c[17] - w1) + Math.abs(c[18] - w2) * 0.6) * (hug ? 0.1 : 0.8) + c[20] * 0.15 + c[19] * 0.1;
    };
    for (const a of [-0.2, 0.2, 0.55, 0.9]) for (const b of [-0.3, 0.1, 0.5, 0.9]) for (const g of hug ? [-1.5, -1, -0.5, 0, 0.5, 1] : [0, 0.5, 1]) for (const j1 of [0, 0.5, 1]) for (const j2 of [0, 0.5, 1]) { const c = curl.slice(); c[16] = a; c[17] = b; c[18] = g; c[19] = j1; c[20] = j2; const e = cost(c); if (e < best.e) { best.e = e; best.c = c; } }
    for (let h = 0.16; h > 0.008; h *= 0.7) for (let again = 0; again < 5; again++) for (let k = 16; k < 21; k++) for (const d of [-h, h]) { const c = best.c.slice(); c[k] += d; if (c[k] < [-0.4, -0.5, turnMin, -0.15, -0.1][k - 16] || c[k] > [1.1, 1.2, 1.4, 1.1, 1.3][k - 16]) continue; const e = cost(c); if (e < best.e) { best.e = e; best.c = c; } }
    for (let k = 16; k < 21; k++) curl[k] = best.c[k]; log.push('polegar ' + best.e.toFixed(2));
  }
  const e = new THREE.Euler().setFromQuaternion(q), worst = Math.min(...[0, 1, 2, 3, 4].flatMap((i) => [0, 1, 2].map((k) => room(i, curl, k))));
  log.push('palma ' + (deep() * 1000).toFixed(1) + ' mm, pior dedo ' + (worst * 1000).toFixed(1) + ' mm');
  return { pose: [pos.x, pos.y, pos.z, e.x, e.y, e.z, ...curl].map((x) => +x.toFixed(4)), log: log.join(' | ') };
}
/** Pinça da mão esquerda: polegar e indicador se encostam. Devolve as 21 juntas e o ponto entre os dois (mão direita; na esquerda o x troca de sinal). */
export function pinch() {
  const curl = [0.02, 0.85, 0.95, 0.35, 0, 0.75, 1.1, 0.5, -0.05, 0.85, 1.15, 0.55, -0.12, 0.9, 1.1, 0.55, 0.6, 0.6, 0.8, 0.2, 0.3], tip = (c, i, r) => { const { P, N } = chain(c, i); return [0, 1, 2].map((a) => P[2][a] + (P[3][a] - P[2][a]) * 0.75 - N[2][a] * r); }, goal = tip(curl, 0, RADII[0]);
  const cost = (c) => { const p = tip(c, 4, THUMB.radii[2]); return Math.hypot(p[0] - goal[0], p[1] - goal[1], p[2] - goal[2]) * 100 + (Math.abs(c[18] - 0.8) + c[20]) * 0.05; }; let e = cost(curl);
  for (let h = 0.3; h > 0.003; h *= 0.75) for (let n = 0; n < 8; n++) for (let k = 16; k < 21; k++) for (const d of [-h, h]) { const v = curl[k]; curl[k] = Math.min([1.1, 1.2, 1.4, 1.1, 1.3][k - 16], Math.max([-0.4, -0.5, -0.4, 0, 0][k - 16], v + d)); const x = cost(curl); if (x < e) e = x; else curl[k] = v; }
  const p = tip(curl, 4, THUMB.radii[2]); return { pose: [...p.map((v, a) => (v + goal[a]) / 2), 0, 0, 0, ...curl].map((x) => +x.toFixed(4)), log: 'pinça ' + e.toFixed(2) };
}
