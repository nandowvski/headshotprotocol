// Navegação dos bots: grade de pontos onde o corpo cabe, achada andando de verdade com world.moveBody a partir dos nascimentos,
// e A* repartido entre os quadros. Vários andares na mesma coluna são pontos diferentes.
const CELL = 0.4, SNAP = 0.21, SAME = 0.45, MAX_DROP = 2.6, CAP = 60000;
const RADIUS = 0.36, STAND = 1.8, STEP = 0.4;
// 0..3 = lados, 4..7 = diagonais
const DX = [1, 0, -1, 0, 1, -1, -1, 1], DZ = [0, 1, 0, -1, 1, 1, -1, -1], LEN = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];
const WALLS = [1.9, 0.8, 0.25, 0]; // custo extra por estar a 0, 1, 2, 3+ células da parede
const now = () => performance.now();

export function createNav(world, { crouchHeight = 1.25 } = {}) {
  let n = 0, minX = 0, minZ = 0, W = 0, H = 0, seed = -1;
  let x = null, y = null, z = null, cell = null, next = null, link = null, low = null, gap = null, room = null;
  let g = null, from = null, seen = null, heap = null, heapF = null, heapN = 0, stamp = 0;
  const stats = { nodes: 0, ms: 0, searches: 0 };
  const p = { x: 0, y: 0, z: 0 }, v = { x: 0, y: 0, z: 0 }, opts = { radius: RADIUS, height: STAND, stepHeight: STEP, wasOnGround: true };
  // moveBody só usa x, y e z, mas mapas novos podem chamar métodos de Vector3: por garantia o chamador passa os dele
  let P = p, V = v;

  const column = (cx, cz) => (cx < 0 || cz < 0 || cx >= W || cz >= H ? -1 : cz * W + cx);
  function find(cx, cz, h, tol) { const c = column(cx, cz); if (c < 0) return -1; let best = -1, bd = tol; for (let i = cell[c]; i >= 0; i = next[i]) { const d = Math.abs(y[i] - h); if (d <= bd) { bd = d; best = i; } } return best; }
  const cellX = (i) => Math.floor((x[i] - minX) / CELL), cellZ = (i) => Math.floor((z[i] - minZ) / CELL);
  const colX = [], colZ = [];

  function add(cx, cz, crouch) {
    if (n >= CAP) return -1;
    x[n] = P.x; y[n] = P.y; z[n] = P.z; low[n] = crouch ? 1 : 0; colX[n] = cx; colZ[n] = cz;
    const c = column(cx, cz); next[n] = cell[c]; cell[c] = n;
    return n++;
  }
  /** Anda do ponto i até o centro da coluna vizinha. true se chegou com os pés no chão. */
  function tryWalk(i, cx, cz, height) {
    const tx = minX + (cx + 0.5) * CELL, tz = minZ + (cz + 0.5) * CELL, dt = 0.1;
    P.x = x[i]; P.y = y[i]; P.z = z[i]; V.x = (tx - P.x) / dt; V.z = (tz - P.z) / dt; V.y = -1; opts.height = height; opts.wasOnGround = true;
    let r = world.moveBody(P, V, dt, opts);
    if (Math.abs(P.x - tx) > SNAP || Math.abs(P.z - tz) > SNAP) return false;
    if (!r.onGround) {
      const top = P.y; let vy = -1;
      for (let k = 0; k < 14 && !r.onGround; k++) { V.x = V.z = 0; V.y = vy -= 1.6; opts.wasOnGround = false; r = world.moveBody(P, V, 0.05, opts); if (top - P.y > MAX_DROP) return false; }
      if (!r.onGround || Math.abs(P.x - tx) > SNAP || Math.abs(P.z - tz) > SNAP) return false;
    }
    return true;
  }

  /** seeds: pontos de partida (nascimentos). vec: dois Vector3 de trabalho. */
  function build(seeds, vec) {
    const t0 = now(), b = world.bounds || { minX: -44, maxX: 44, minZ: -44, maxZ: 44 };
    if (vec) { P = vec[0]; V = vec[1]; }
    minX = b.minX - CELL; minZ = b.minZ - CELL; W = Math.ceil((b.maxX - minX) / CELL) + 2; H = Math.ceil((b.maxZ - minZ) / CELL) + 2;
    if (!x) {
      x = new Float32Array(CAP); y = new Float32Array(CAP); z = new Float32Array(CAP); next = new Int32Array(CAP); link = new Int32Array(CAP * 8); low = new Uint8Array(CAP); gap = new Uint8Array(CAP); room = new Uint8Array(CAP);
      g = new Float32Array(CAP); from = new Int32Array(CAP); seen = new Int32Array(CAP); heap = new Int32Array(CAP * 4); heapF = new Float32Array(CAP * 4);
    }
    if (!cell || cell.length < W * H) cell = new Int32Array(W * H);
    cell.fill(-1); link.fill(-1); n = 0; jobs.length = 0; seed = -1;
    const start = [];
    for (const s of seeds) {
      const cx = Math.floor((s.x - minX) / CELL), cz = Math.floor((s.z - minZ) / CELL);
      P.x = s.x; P.y = s.y; P.z = s.z; const old = find(cx, cz, s.y, SAME);
      start.push(old >= 0 ? old : add(cx, cz, false));
    }
    for (let i = 0; i < n; i++) for (let d = 0; d < 4; d++) {
      const cx = colX[i] + DX[d], cz = colZ[i] + DZ[d];
      if (column(cx, cz) < 0) continue;
      let crouch = false;
      if (!tryWalk(i, cx, cz, STAND)) { crouch = true; if (!tryWalk(i, cx, cz, crouchHeight)) continue; }
      let j = find(cx, cz, P.y, SAME);
      if (j < 0) j = add(cx, cz, crouch && !world.canStand(P, RADIUS, STAND));
      if (j >= 0) link[i * 8 + d] = j;
    }
    for (let i = 0; i < n; i++) for (let d = 0; d < 4; d++) { // diagonal: só se os dois lados levam ao mesmo ponto
      const e = (d + 1) % 4, a = link[i * 8 + d], c = link[i * 8 + e]; if (a < 0 || c < 0) continue;
      const q = link[a * 8 + e]; if (q >= 0 && q === link[c * 8 + d]) link[i * 8 + 4 + d] = q;
    }
    // Fica só o que tem volta para o primeiro nascimento: ninguém entra em buraco sem saída.
    seed = start[0] ?? -1; room.fill(0); if (seed >= 0) flood();
    for (let i = 0; i < n; i++) for (let d = 0; d < 8; d++) { const j = link[i * 8 + d]; if (j >= 0 && !room[j]) link[i * 8 + d] = -1; }
    // distância da parede, em células
    let ring = [], after = [];
    for (let i = 0; i < n; i++) { gap[i] = 3; for (let d = 0; d < 4; d++) { const j = link[i * 8 + d]; if (j < 0 || y[i] - y[j] > 0.5) { gap[i] = 0; ring.push(i); break; } } }
    for (let r = 1; r < 3; r++) { after = []; for (const i of ring) for (let d = 0; d < 8; d++) { const j = link[i * 8 + d]; if (j >= 0 && gap[j] > r) { gap[j] = r; after.push(j); } } ring = after; }
    stats.nodes = n; stats.ms = now() - t0;
    return stats;
  }
  function flood() { // room = 1: dá para voltar dali até o nascimento
    const back = new Int32Array(n).fill(-1), to = [], nx = [];
    for (let i = 0; i < n; i++) for (let d = 0; d < 4; d++) { const j = link[i * 8 + d]; if (j >= 0) { to.push(i); nx.push(back[j]); back[j] = to.length - 1; } }
    const q = [seed]; room[seed] = 1;
    while (q.length) { const i = q.pop(); for (let e = back[i]; e >= 0; e = nx[e]) if (!room[to[e]]) { room[to[e]] = 1; q.push(to[e]); } }
  }

  /** Ponto da malha mais perto (procura até `reach` metros). -1 se não houver. */
  function nearest(px, py, pz, reach = 2) {
    const cx = Math.floor((px - minX) / CELL), cz = Math.floor((pz - minZ) / CELL), R = Math.ceil(reach / CELL);
    let best = -1, bd = Infinity;
    for (let r = 0; r <= R; r++) {
      if (best >= 0 && (r - 1) * CELL > Math.sqrt(bd)) break;
      for (let k = -r; k <= r; k++) for (let i = -r; i <= r; i += Math.abs(k) === r ? 1 : Math.max(1, r * 2)) {
        const c = column(cx + i, cz + k); if (c < 0) continue;
        for (let j = cell[c]; j >= 0; j = next[j]) { if (!room[j]) continue; const dy = (y[j] - py) * 2.5, d = (x[j] - px) ** 2 + (z[j] - pz) ** 2 + dy * dy; if (d < bd) { bd = d; best = j; } }
      }
    }
    return bd <= reach * reach * 1.6 ? best : -1;
  }

  // ---------- A* ----------
  function push(i, f) { let k = heapN++; while (k > 0) { const q = (k - 1) >> 1; if (heapF[q] <= f) break; heap[k] = heap[q]; heapF[k] = heapF[q]; k = q; } heap[k] = i; heapF[k] = f; }
  function pop() {
    const top = heap[0], i = heap[--heapN], f = heapF[heapN]; let k = 0;
    for (;;) { let c = 2 * k + 1; if (c >= heapN) break; if (c + 1 < heapN && heapF[c + 1] < heapF[c]) c++; if (heapF[c] >= f) break; heap[k] = heap[c]; heapF[k] = heapF[c]; k = c; }
    heap[k] = i; heapF[k] = f; return top;
  }
  /** Gosto de cada bot por um lado do corredor: ruído largo que muda com `taste`; evita a fila indiana. */
  const noise = (i, t) => { const a = Math.sin(x[i] * 0.9 + t * 12.9) * Math.cos(z[i] * 0.8 - t * 7.7) + Math.sin((x[i] + z[i]) * 0.45 + t * 3.1) * 0.6; return a > 0 ? a * 0.55 : 0; };
  const jobs = [];
  let live = null;
  const octile = (a, b) => { if (b < 0) return 0; const dx = Math.abs(x[a] - x[b]), dz = Math.abs(z[a] - z[b]); return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz); };
  /** Pede um caminho. out (reaproveitado por quem pede): {ready, ok, points:[índices], n}. avoid: {x,z,r,cost} opcional. */
  function request(out, a, b, taste = 0, avoid = null) {
    cancel(out); out.ready = false; out.ok = false; out.n = 0; out.a = a; out.b = b; out.taste = taste; out.avoid = avoid;
    if (a < 0 || b < 0) { out.ready = true; return; }
    jobs.push(out);
  }
  function cancel(out) { const k = jobs.indexOf(out); if (k >= 0) jobs.splice(k, 1); if (live === out) live = null; }
  function update(budget = 260) {
    while (budget > 0) {
      if (!live) { live = jobs.shift(); if (!live) return; stamp++; heapN = 0; stats.searches++; g[live.a] = 0; from[live.a] = -1; seen[live.a] = stamp; push(live.a, 0); }
      const L = live;
      while (budget > 0 && heapN > 0) {
        const i = pop(); budget--;
        if (seen[i] === -stamp) continue;
        seen[i] = -stamp;
        if (i === L.b) { finish(L); budget -= 30; break; }
        const gi = g[i];
        for (let d = 0; d < 8; d++) {
          const j = link[i * 8 + d]; if (j < 0 || seen[j] === -stamp) continue;
          const drop = y[i] - y[j];
          let c = CELL * LEN[d] * (1 + WALLS[gap[j]] + (low[j] ? 0.9 : 0) + (L.taste ? noise(j, L.taste) : 0)) + (drop > 0.6 ? 1.5 : 0);
          const A = L.avoid; if (A) for (let q = 0; q < A.length; q++) { const e = A[q], ex = x[j] - e.x, ez = z[j] - e.z; if (ex * ex + ez * ez < e.r * e.r) c += e.cost * CELL; }
          const t = gi + c;
          if (seen[j] !== stamp || t < g[j] - 1e-5) { g[j] = t; from[j] = i; seen[j] = stamp; if (heapN < heap.length) push(j, t + octile(j, L.b)); }
        }
      }
      if (live === L && heapN <= 0) { L.ready = true; L.ok = false; live = null; }
    }
  }
  const chain = [];
  /** Caminho alisado: corta para o ponto mais longe que dá para ir reto sem raspar mais na parede do que o original. */
  function finish(L) {
    live = null; chain.length = 0;
    let len = 0;
    for (let i = L.b; i >= 0; i = from[i]) { chain.push(i); if (from[i] >= 0) len += Math.hypot(x[i] - x[from[i]], z[i] - z[from[i]]); }
    chain.reverse(); L.n = 0; L.points[L.n++] = chain[0]; L.length = len;
    for (let a = 0; a < chain.length - 1;) {
      let b = a + 1, tight = gap[chain[a]];
      const far = Math.min(chain.length - 1, a + 26);
      for (let k = a + 1, bad = 0; k <= far && bad < 3; k++) { tight = Math.min(tight, gap[chain[k]]); if (low[chain[k]] !== low[chain[a]]) break; if (k === a + 1 || trace(chain[a], chain[k], Math.min(tight, 1))) { b = k; bad = 0; } else bad++; }
      a = b; L.points[L.n++] = chain[a];
    }
    L.ready = L.ok = true;
  }
  /** Dá para andar em linha reta do ponto a ao b, seguindo as ligações da grade? */
  function trace(a, b, least = 0) {
    let i = a; const ax = colX[a], az = colZ[a], bx = colX[b], bz = colZ[b], dx = bx - ax, dz = bz - az, m = Math.max(Math.abs(dx), Math.abs(dz));
    let cx = ax, cz = az;
    for (let k = 1; k <= m; k++) {
      const wx = ax + Math.round(dx * k / m), wz = az + Math.round(dz * k / m), sx = wx - cx, sz = wz - cz;
      let d = 0; for (; d < 8; d++) if (DX[d] === sx && DZ[d] === sz) break;
      const j = link[i * 8 + d]; if (j < 0 || (gap[j] < least && j !== b) || Math.abs(y[j] - y[i]) > 0.6) return false;
      i = j; cx = wx; cz = wz;
    }
    return i === b;
  }
  /** Busca inteira de uma vez, só para a preparação do mapa. */
  function solve(a, b, taste = 0, avoid = null) { const o = { points: [] }; request(o, a, b, taste, avoid); let k = 0; while (!o.ready && k++ < 400) update(4000); return o; }

  /** Custo do caminho de `a` até cada ponto da malha. */
  function distances(a) { const o = { points: [] }; request(o, a, 0); o.b = -2; let k = 0; while (!o.ready && k++ < 400) update(4000); const out = new Float32Array(n).fill(Infinity); for (let i = 0; i < n; i++) if (seen[i] === -stamp) out[i] = g[i]; return out; }

  return {
    distances, build, nearest, request, cancel, update, trace, solve, stats, CELL,
    get count() { return n; }, get x() { return x; }, get y() { return y; }, get z() { return z; }, get low() { return low; }, get gap() { return gap; }, get room() { return room; },
  };
}
