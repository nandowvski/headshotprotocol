// Mundo: malha única do cenário, luz, céu, sombra estática, colisão e tiro contra o cenário.
//
// moveBody integra position += velocity * dt; quem chama aplica a gravidade em velocity.y antes.
// O corpo é um cilindro em pé (círculo contra caixa em XZ). Ao subir degrau, a altura muda aos
// poucos conforme o corpo se aproxima da borda, sem salto na câmera.
import * as THREE from 'three';
import { PALETTE } from './look.js';
import * as treino from './map.js';
import { buildFabrica } from './maps/fabrica.js';
import { buildParaiso } from './maps/paraiso.js';
import { buildIlha } from './maps/ilha.js';
import { createScenery } from './br/paisagem.js';

const KIND = treino.KIND;
// Dados de cada mapa; só são montados quando alguém pede. half = meia largura do piso e da grade de colisão (m).
const MAPS = { treino: () => ({ ...treino, half: 44, shadow: [30, 22, 105], trees: true }), fabrica: buildFabrica, paraiso: buildParaiso, ilha: buildIlha };

const CELL = 2; // células de 2 m
const AIR_STEP = 0.1;    // folga para o pé que raspa na borda da caixa durante o pulo
const MAX_MOVE = 0.1;    // deslocamento máximo por subpasso
const LEDGE_RISE = 4;    // m/s ao completar a subida numa borda

export function createWorld({ scene, renderer, bus = null }) {
  // ---------- Colisores ----------
  let G0X = 0, G0Z = 0, GN = 0, HALF = 44, BOUNDS = null, floors = null, moveCells = null, rayCells = null, rayList = null, terrain = null; // do mapa em uso; terrain: relevo, só na ilha
  const cellOf = (v, o) => { const c = Math.floor((v - o) / CELL); return c < 0 ? 0 : c >= GN ? GN - 1 : c; };
  /** Colisores e grade de um mapa. Sólido com `poly` é um prisma convexo em pé (caixa girada, parede diagonal, tambor). */
  function buildSolids(data) {
    const G0 = -data.half, N = Math.ceil(data.half * 2 / CELL), moves = [], rays = [];
    const at = (v) => { const c = Math.floor((v - G0) / CELL); return c < 0 ? 0 : c >= N ? N - 1 : c; };
    let panes = 0; // vidros que quebram: o número é a ordem no mapa, igual em todos os computadores
    const list = data.solids.map((s, id) => ({
      id, x0: s.x0, x1: s.x1, y0: s.y0, z0: s.z0, z1: s.z1,
      y1: s.y1, my1: s.cap ? data.capTop : s.y1, // my1: topo para o movimento (paredes altas seguem até o céu)
      axis: s.axis === 'x' ? 1 : s.axis === 'z' ? 2 : 0, h0: s.h0, h1: s.h1,
      slope: s.axis ? (s.h1 - s.h0) / (s.axis === 'x' ? s.x1 - s.x0 : s.z1 - s.z0) : 0,
      surface: s.surface, move: s.move, ray: s.ray, tag: s.tag, pane: s.pane ? panes++ : -1, hard: !!s.hard, // hard: nenhuma bala vara
      stamp: 0, E: s.poly ? edgesOf(s.poly) : null,
    }));
    for (let i = 0; i < N * N; i++) { moves.push([]); rays.push([]); }
    for (const b of list) {
      for (let k = at(b.z0 - 1e-4); k <= at(b.z1 + 1e-4); k++) for (let i = at(b.x0 - 1e-4); i <= at(b.x1 + 1e-4); i++) {
        if (b.E && offCell(b.E, G0 + i * CELL, G0 + k * CELL)) continue;
        if (b.move) moves[k * N + i].push(b);
        if (b.ray) rays[k * N + i].push(b);
      }
    }
    return {
      G0, GN: N, moves, rays, tagged: list.filter((b) => b.tag), panes: list.filter((b) => b.pane >= 0), rayList: list.filter((b) => b.ray),
      colliders: list.filter((b) => b.move && !b.axis).map((b) => ({ min: new THREE.Vector3(b.x0, b.y0, b.z0), max: new THREE.Vector3(b.x1, b.my1, b.z1), surface: b.surface })),
    };
  }
  // Célula inteira do lado de fora de alguma face do prisma?
  function offCell(E, x, z) {
    for (let i = 0; i < E.length; i += 5) {
      const nx = E[i + 2], nz = E[i + 3];
      if ((x + (nx < 0 ? CELL : 0) - E[i]) * nx + (z + (nz < 0 ? CELL : 0) - E[i + 1]) * nz > 1e-3) return true;
    }
    return false;
  }
  // Ponto do sólido mais próximo de (x, z), visto de cima: cX, cZ. Dentro do prisma devolve o próprio ponto.
  let cX = 0.5, cZ = 0.5;
  function closest(b, x, z) {
    const E = b.E;
    if (!E) { cX = clamp(x, b.x0, b.x1); cZ = clamp(z, b.z0, b.z1); return; }
    let best = Infinity;
    cX = x; cZ = z;
    for (let i = 0; i < E.length; i += 5) {
      const dx = x - E[i], dz = z - E[i + 1], nx = E[i + 2], nz = E[i + 3];
      if (dx * nx + dz * nz <= 0) continue;
      const u = clamp(dx * nz - dz * nx, 0, E[i + 4]), px = E[i] + nz * u, pz = E[i + 1] - nx * u; // ao longo da face: (nz, -nx)
      const d = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (d < best) { best = d; cX = px; cZ = pz; }
    }
  }
  function inside(b, x, z) {
    if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) return false;
    const E = b.E;
    if (E) for (let i = 0; i < E.length; i += 5) if ((x - E[i]) * E[i + 2] + (z - E[i + 1]) * E[i + 3] > 0) return false;
    return true;
  }

  let stamp = 0;
  const near = [];
  let nearN = 0;
  function gather(x, z, r) {
    stamp++; nearN = 0;
    const i0 = cellOf(x - r, G0X), i1 = cellOf(x + r, G0X), k0 = cellOf(z - r, G0Z), k1 = cellOf(z + r, G0Z);
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      const c = moveCells[k * GN + i];
      for (let j = 0; j < c.length; j++) {
        const b = c[j];
        if (b.stamp === stamp) continue;
        b.stamp = stamp;
        if (b.x0 < x + r && b.x1 > x - r && b.z0 < z + r && b.z1 > z - r) near[nearN++] = b;
      }
    }
  }
  // Topo do colisor no ponto (já preso à base dele).
  const topAt = (b, x, z) => b.axis === 0 ? b.my1 : b.axis === 1 ? b.h0 + (x - b.x0) * b.slope : b.h0 + (z - b.z0) * b.slope;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // ---------- Chão ----------
  const sup = { y: 0, center: 0, body: null };
  let centerB = null, low = 0; // sólido que segura o centro do corpo; low: altura do chão nu ali
  function centerSupport(x, z, limit) {
    let best = low = terrain ? terrain.base(x, z, limit) : 0; centerB = null;
    for (let i = 0; i < nearN; i++) {
      const b = near[i];
      if (!inside(b, x, z)) continue;
      const t = topAt(b, x, z);
      if (t > best && t <= limit) { best = t; centerB = b; }
    }
    return best;
  }
  function support(x, z, r, limit) {
    const center = centerSupport(x, z, limit), cb = centerB;
    const rampTop = cb && cb.axis ? Math.max(cb.h0, cb.h1) + 1e-3 : -1; // no alto da rampa o patamar não adianta a subida
    let flat = 0, flatB = null, curve = 0, curveB = null;
    for (let i = 0; i < nearN; i++) {
      const b = near[i];
      closest(b, x, z);
      const cx = cX, cz = cZ;
      const d2 = (x - cx) * (x - cx) + (z - cz) * (z - cz);
      if (d2 >= (r - 1e-4) * (r - 1e-4)) continue;
      const t = topAt(b, cx, cz);
      if (t > limit || (t <= rampTop && b !== cb && d2 > 0)) continue;
      const c = t > center ? center + (t - center) * (1 - Math.sqrt(d2) / r) : t;
      if (t > flat) { flat = t; flatB = b; }
      if (c > curve || (c === curve && !curveB)) { curve = c; curveB = b; }
    }
    sup.center = center;
    // Borda alta: apoio plano até o fim. Degrau baixo: sobe e desce em linha com a distância até ele.
    if (flat - center > stepNow + 1e-3) { sup.y = flat; sup.body = flatB; } else { sup.y = Math.max(curve, center); sup.body = sup.y > low + 1e-4 ? curveB ?? centerB : null; }
    return sup.y;
  }
  let stepNow = 0.4;

  function floorSurface(x, z) {
    let s = 'concrete';
    for (let i = 0; i < floors.length; i++) { const f = floors[i]; if (f.surface && x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) s = f.surface; }
    return s;
  }
  // Algum colisor com a base acima de `from` entra no cilindro que termina em `head`?
  function ceilingBelow(x, z, r, from, head) {
    let low = Infinity;
    for (let i = 0; i < nearN; i++) {
      const b = near[i];
      if (b.y0 < from - 1e-3 || b.y0 >= head - 1e-4 || b.y0 >= low) continue;
      closest(b, x, z);
      const dx = x - cX, dz = z - cZ;
      if (dx * dx + dz * dz < (r - 0.01) * (r - 0.01)) low = b.y0;
    }
    return low;
  }

  const result = { onGround: false, surface: 'concrete', hitWall: false, hitCeiling: false, groundNormal: new THREE.Vector3(0, 1, 0) };
  const DEFAULTS = { radius: 0.36, height: 1.8, stepHeight: 0.4 };

  // Escada de mão: { x, z, nx, nz, half, y0, y1 }; n aponta para dentro dela. Empurrou para dentro, sobe; soltou, fica parado; puxou para trás, larga.
  const CLIMB = 3, GRAB = 0.8;
  const ladderAt = (p) => {
    const all = world.info?.ladders; if (!all) return null;
    for (const l of all) {
      const dx = p.x - l.x, dz = p.z - l.z, deep = dx * l.nx + dz * l.nz;
      if (deep > 0.02 || deep < -GRAB || Math.abs(dz * l.nx - dx * l.nz) > l.half || p.y < l.y0 - 0.1 || p.y > l.y1 - 1e-3) continue;
      return l;
    }
    return null;
  };
  function climb(p, v, dt, l, height, r) {
    const push = v.x * l.nx + v.z * l.nz, air = p.y > l.y0 + 0.02;
    if (v.y > CLIMB || (push < 0.4 && !air) || push < -0.4) return false; // pulou, só passou na frente ou largou
    const deep = (p.x - l.x) * l.nx + (p.z - l.z) * l.nz, side = (p.z - l.z) * l.nx - (p.x - l.x) * l.nz, near = Math.min(CLIMB * dt, -r - deep); // encosta e se alinha enquanto sobe
    if (push > 0.4) {
      const rise = Math.min(CLIMB * dt, l.y1 - p.y);
      gather(p.x, p.z, r + 0.2);
      if (ceilingBelow(p.x, p.z, r, p.y + height, p.y + height + rise) === Infinity) p.y += rise;
      const fix = -Math.sign(side) * Math.min(Math.abs(side), dt); p.x += l.nx * near - l.nz * fix; p.z += l.nz * near + l.nx * fix;
    }
    v.x -= l.nx * push; v.z -= l.nz * push; v.x *= 0.2; v.z *= 0.2; v.y = 0;
    result.hitWall = result.hitCeiling = false; result.onGround = true; result.groundNormal.set(0, 1, 0); result.surface = 'wood';
    return true;
  }

  /** Move o corpo. `wasOnGround` é opcional; sem ele, o mundo descobre pelo apoio atual. Devolve um objeto reutilizado. */
  function moveBody(p, v, dt, opts = DEFAULTS) {
    const r = opts.radius ?? 0.36, height = opts.height ?? 1.8, step = opts.stepHeight ?? 0.4;
    const l = ladderAt(p); if (l && climb(p, v, dt, l, height, r)) return result;
    stepNow = step;
    result.hitWall = result.hitCeiling = false;
    const reach = r + MAX_MOVE + 0.02;
    gather(p.x, p.z, reach);
    let grounded = false;
    if (v.y <= 1e-3) grounded = opts.wasOnGround ?? (p.y - support(p.x, p.z, r, p.y + step) <= 0.03);
    const dist = Math.max(Math.hypot(v.x, v.z), Math.abs(v.y)) * dt;
    const n = Math.max(1, Math.ceil(dist / MAX_MOVE)), h = dt / n;

    for (let s = 0; s < n; s++) {
      if (s > 0) gather(p.x, p.z, reach);
      const ox = p.x, oy = p.y, oz = p.z;
      const allow = grounded ? step : AIR_STEP;
      const base = centerSupport(ox, oz, oy + allow);
      const limit = Math.max(oy + allow, base + step) + 1e-3;
      p.x += v.x * h; p.z += v.z * h;

      // Paredes: resolve sempre a penetração mais funda primeiro, para não prender em emendas.
      let settled = false;
      for (let it = 0; it < 8; it++) {
        let pen = 1e-5, nx = 0, nz = 0;
        for (let i = 0; i < nearN; i++) {
          const b = near[i];
          if (b.y0 >= oy + height - 1e-3) continue;
          closest(b, p.x, p.z);
          const cx = cX, cz = cZ;
          const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
          if (d2 >= r * r || topAt(b, cx, cz) <= limit) continue;
          if (d2 > 1e-10) {
            const d = Math.sqrt(d2);
            if (r - d > pen) { pen = r - d; nx = dx / d; nz = dz / d; }
          } else if (b.E) { // centro dentro do prisma: sai pela face mais próxima
            const E = b.E;
            let m = -Infinity, w = 0;
            for (let j = 0; j < E.length; j += 5) { const o = (p.x - E[j]) * E[j + 2] + (p.z - E[j + 1]) * E[j + 3]; if (o > m) { m = o; w = j; } }
            if (r - m > pen) { pen = r - m; nx = E[w + 2]; nz = E[w + 3]; }
          } else { // centro dentro do sólido: sai pelo lado mais próximo
            const a = p.x - b.x0, c = b.x1 - p.x, e = p.z - b.z0, f = b.z1 - p.z, m = Math.min(a, c, e, f);
            if (r + m > pen) { pen = r + m; nx = m === a ? -1 : m === c ? 1 : 0; nz = nx ? 0 : m === e ? -1 : 1; }
          }
        }
        if (pen <= 1e-5) { settled = true; break; }
        p.x += nx * pen; p.z += nz * pen;
        const vn = v.x * nx + v.z * nz;
        if (vn < 0) { v.x -= nx * vn; v.z -= nz * vn; }
        result.hitWall = true;
      }
      if (!settled) { p.x = ox; p.z = oz; v.x = v.z = 0; } // vão estreito demais: não entra

      // Vertical
      p.y += v.y * h;
      if (v.y > 0) {
        const c = ceilingBelow(p.x, p.z, r, oy + height, p.y + height);
        if (c < Infinity) { p.y = Math.max(oy, c - height); v.y = 0; result.hitCeiling = true; }
      }
      let g = support(p.x, p.z, r, limit);
      if (v.y <= 1e-3) {
        if (p.y <= g + 1e-4 || (grounded && p.y - g <= step + 0.02)) {
          if (g > oy && g - sup.center > step + 1e-3) g = Math.min(g, oy + LEDGE_RISE * h);
          p.y = g; v.y = 0; grounded = true;
        } else grounded = false;
      } else {
        grounded = false;
        if (p.y < g) p.y = g;
      }
      // Subiu um degrau debaixo de teto baixo: desfaz.
      if (p.y > oy + 1e-4 && ceilingBelow(p.x, p.z, r, oy + height, p.y + height) < Infinity) {
        p.x = ox; p.y = oy; p.z = oz; v.x = v.z = 0; if (v.y > 0) v.y = 0;
        result.hitWall = true;
      }
    }

    result.onGround = grounded;
    result.groundNormal.set(0, 1, 0);
    if (grounded) {
      const b = sup.body;
      result.surface = b ? b.surface : floorSurface(p.x, p.z);
      if (b && b.axis && p.x >= b.x0 && p.x <= b.x1 && p.z >= b.z0 && p.z <= b.z1) {
        const l = 1 / Math.sqrt(1 + b.slope * b.slope);
        result.groundNormal.set(b.axis === 1 ? -b.slope * l : 0, l, b.axis === 2 ? -b.slope * l : 0);
      }
    }
    return result;
  }

  function canStand(p, radius = 0.36, height = 1.8) {
    gather(p.x, p.z, radius);
    for (let i = 0; i < nearN; i++) {
      const b = near[i];
      if (b.y0 >= p.y + height - 1e-3) continue;
      closest(b, p.x, p.z);
      const cx = cX, cz = cZ, dx = p.x - cx, dz = p.z - cz;
      if (dx * dx + dz * dz < (radius - 0.01) * (radius - 0.01) && topAt(b, cx, cz) > p.y + 0.401) return false;
    }
    return true;
  }

  // ---------- Tiro ----------
  const Q = { rx: 0.5, ry: 0.5, rz: 0.5, dx: 0.5, dy: 0.5, dz: 0.5, tBest: 0.5, nX: 0.5, nY: 0.5, nZ: 0.5 }; // reutilizado: nada é criado por tiro
  let hitB = null;
  function rayBox(b) {
    const { rx, ry, rz, dx, dy, dz } = Q;
    let t0 = -Infinity, t1 = Q.tBest, ax = 0, sg = 0;
    if (dx !== 0) {
      const inv = 1 / dx, a = ((dx > 0 ? b.x0 : b.x1) - rx) * inv, c = ((dx > 0 ? b.x1 : b.x0) - rx) * inv;
      if (a > t0) { t0 = a; ax = 0; sg = dx > 0 ? -1 : 1; } if (c < t1) t1 = c;
    } else if (rx < b.x0 || rx > b.x1) return;
    if (dz !== 0) {
      const inv = 1 / dz, a = ((dz > 0 ? b.z0 : b.z1) - rz) * inv, c = ((dz > 0 ? b.z1 : b.z0) - rz) * inv;
      if (a > t0) { t0 = a; ax = 2; sg = dz > 0 ? -1 : 1; } if (c < t1) t1 = c;
    } else if (rz < b.z0 || rz > b.z1) return;
    if (t0 > t1) return;
    if (dy !== 0) {
      const inv = 1 / dy, a = ((dy > 0 ? b.y0 : b.y1) - ry) * inv, c = ((dy > 0 ? b.y1 : b.y0) - ry) * inv;
      if (a > t0) { t0 = a; ax = 1; sg = dy > 0 ? -1 : 1; } if (c < t1) t1 = c;
    } else if (ry < b.y0 || ry > b.y1) return;
    if (b.axis) { // corta pelo plano inclinado: y - topo(x) <= 0
      const s = b.slope, isX = b.axis === 1;
      const f0 = ry - (b.h0 + (isX ? rx - b.x0 : rz - b.z0) * s), fd = dy - (isX ? dx : dz) * s;
      if (Math.abs(fd) < 1e-12) { if (f0 > 0) return; } else {
        const t = -f0 / fd;
        if (fd < 0) { if (t > t0) { t0 = t; ax = 3; } } else if (t < t1) t1 = t;
      }
    }
    if (t0 > t1 || t0 < 0 || t0 >= Q.tBest) return;
    Q.tBest = t0; hitB = b;
    if (ax === 3) {
      const l = 1 / Math.sqrt(1 + b.slope * b.slope);
      Q.nX = b.axis === 1 ? -b.slope * l : 0; Q.nY = l; Q.nZ = b.axis === 2 ? -b.slope * l : 0;
    } else { Q.nX = ax === 0 ? sg : 0; Q.nY = ax === 1 ? sg : 0; Q.nZ = ax === 2 ? sg : 0; }
  }

  function rayPrism(b) {
    const { rx, ry, rz, dx, dy, dz } = Q, E = b.E;
    let t0 = -Infinity, t1 = Q.tBest, face = -1, up = 0;
    if (dy !== 0) {
      const inv = 1 / dy, a = ((dy > 0 ? b.y0 : b.y1) - ry) * inv, c = ((dy > 0 ? b.y1 : b.y0) - ry) * inv;
      if (a > t0) { t0 = a; up = dy > 0 ? -1 : 1; } if (c < t1) t1 = c;
    } else if (ry < b.y0 || ry > b.y1) return;
    if (t0 > t1) return;
    for (let i = 0; i < E.length; i += 5) {
      const fd = dx * E[i + 2] + dz * E[i + 3], f0 = (rx - E[i]) * E[i + 2] + (rz - E[i + 1]) * E[i + 3];
      if (Math.abs(fd) < 1e-12) { if (f0 > 0) return; continue; }
      const t = -f0 / fd;
      if (fd < 0) { if (t > t0) { t0 = t; face = i; } } else if (t < t1) t1 = t;
      if (t0 > t1) return;
    }
    if (t0 < 0 || t0 >= Q.tBest) return;
    Q.tBest = t0; hitB = b;
    if (face < 0) { Q.nX = Q.nZ = 0; Q.nY = up; } else { Q.nX = E[face + 2]; Q.nY = 0; Q.nZ = E[face + 3]; }
  }

  /** clear = true: o vidro não conta (luz e visão passam por ele). */
  function raycast(origin, dir, maxDist, out, clear = false) {
    const rx = Q.rx = origin.x, ry = Q.ry = origin.y, rz = Q.rz = origin.z, dx = Q.dx = dir.x, dy = Q.dy = dir.y, dz = Q.dz = dir.z;
    Q.tBest = maxDist; hitB = null;
    let floorHit = false;
    if (dy < 0 && ry >= 0) {
      const t = -ry / dy;
      if (t < Q.tBest && Math.abs(rx + dx * t) <= HALF && Math.abs(rz + dz * t) <= HALF) { Q.tBest = t; floorHit = true; Q.nX = Q.nZ = 0; Q.nY = 1; }
    }
    if (terrain) { const g = terrain.ray(rx, ry, rz, dx, dy, dz, Q.tBest); if (g) { Q.tBest = g.t; floorHit = true; Q.nX = g.nx; Q.nY = g.ny; Q.nZ = g.nz; } }
    stamp++;
    // Caminha pela grade (DDA) até passar do acerto mais próximo.
    let i = Math.floor((rx - G0X) / CELL), k = Math.floor((rz - G0Z) / CELL);
    const si = dx > 0 ? 1 : -1, sk = dz > 0 ? 1 : -1;
    const ti = dx !== 0 ? CELL / Math.abs(dx) : Infinity, tk = dz !== 0 ? CELL / Math.abs(dz) : Infinity;
    let ni = dx !== 0 ? (G0X + (i + (dx > 0 ? 1 : 0)) * CELL - rx) / dx : Infinity;
    let nk = dz !== 0 ? (G0Z + (k + (dz > 0 ? 1 : 0)) * CELL - rz) / dz : Infinity;
    for (;;) {
      if (i >= 0 && i < GN && k >= 0 && k < GN) {
        const c = rayCells[k * GN + i];
        for (let j = 0; j < c.length; j++) { const b = c[j]; if (b.stamp !== stamp) { b.stamp = stamp; if (!clear || b.surface !== 'glass') { if (b.E) rayPrism(b); else rayBox(b); } } }
      } else if ((i < 0 && si < 0) || (i >= GN && si > 0) || (k < 0 && sk < 0) || (k >= GN && sk > 0)) break;
      const t = ni < nk ? ni : nk;
      if (t > Q.tBest || t === Infinity) break;
      if (ni < nk) { ni += ti; i += si; } else { nk += tk; k += sk; }
    }
    if (!hitB && !floorHit) return false;
    if (out) {
      out.distance = Q.tBest;
      (out.point ??= new THREE.Vector3()).set(rx + dx * Q.tBest, ry + dy * Q.tBest, rz + dz * Q.tBest);
      (out.normal ??= new THREE.Vector3()).set(Q.nX, Q.nY, Q.nZ);
      out.pane = hitB ? hitB.pane : -1;
      out.surface = hitB ? hitB.surface : floorSurface(out.point.x, out.point.z);
    }
    return true;
  }

  /**
   * Saída de quem já entrou num obstáculo a `at` metros: junta as caixas encostadas (moldura, corpo, tampa) num volume só.
   * false quando o que foi atingido é o chão ou quando a saída cai fora do campo. `surface` de out não muda.
   */
  const spans = [];
  function exit(origin, dir, at, out) {
    const o = [origin.x, origin.y, origin.z], d = [dir.x, dir.y, dir.z];
    spans.length = 0;
    for (const b of rayList) {
      const lo = [b.x0, b.y0, b.z0], hi = [b.x1, b.y1, b.z1];
      let a = -Infinity, z = Infinity, axis = 0, face = 0, miss = false;
      if (b.E) for (let i = 0; i < b.E.length && !miss; i += 5) { // faces em pé do prisma; axis 4 = a normal está em E[face]
        const fd = d[0] * b.E[i + 2] + d[2] * b.E[i + 3], f0 = (o[0] - b.E[i]) * b.E[i + 2] + (o[2] - b.E[i + 1]) * b.E[i + 3];
        if (Math.abs(fd) < 1e-12) miss = f0 > 0;
        else if (fd < 0) a = Math.max(a, -f0 / fd);
        else if (-f0 / fd < z) { z = -f0 / fd; axis = 4; face = i; }
      }
      for (let i = b.E ? 1 : 0; i < (b.E ? 2 : 3) && !miss; i++) {
        if (d[i] === 0) { miss = o[i] < lo[i] || o[i] > hi[i]; continue; }
        const inA = ((d[i] > 0 ? lo[i] : hi[i]) - o[i]) / d[i], outA = ((d[i] > 0 ? hi[i] : lo[i]) - o[i]) / d[i];
        if (inA > a) a = inA;
        if (outA < z) { z = outA; axis = i; }
      }
      if (!miss && b.axis) {
        const isX = b.axis === 1, f0 = o[1] - (b.h0 + (isX ? o[0] - b.x0 : o[2] - b.z0) * b.slope), fd = d[1] - (isX ? d[0] : d[2]) * b.slope;
        if (Math.abs(fd) < 1e-12) miss = f0 > 0;
        else if (fd < 0) a = Math.max(a, -f0 / fd);
        else if (-f0 / fd < z) { z = -f0 / fd; axis = 3; }
      }
      if (!miss && a <= z && z > at + 1e-6) spans.push({ a, z, axis, face, b });
    }
    spans.sort((p, q) => p.a - q.a);
    let end = at, last = null;
    for (const s of spans) {
      if (s.a > end + 0.06) break; // vão de até 6 cm ainda é a mesma parede
      if (s.z > end) { end = s.z; last = s; }
    }
    if (!last || spans.some((s) => s.b.hard && s.a <= end)) return false;
    const x = o[0] + d[0] * end, y = o[1] + d[1] * end, z = o[2] + d[2] * end;
    if (y < 0.001 || (terrain && y < terrain.height(x, z)) || x < BOUNDS.minX || x > BOUNDS.maxX || z < BOUNDS.minZ || z > BOUNDS.maxZ) return false;
    out.distance = end; out.point.set(x, y, z);
    if (last.axis === 3) out.normal.set(last.b.axis === 1 ? -last.b.slope : 0, 1, last.b.axis === 2 ? -last.b.slope : 0).normalize();
    else if (last.axis === 4) out.normal.set(last.b.E[last.face + 2], 0, last.b.E[last.face + 3]);
    else out.normal.set(0, 0, 0).setComponent(last.axis, d[last.axis] > 0 ? 1 : -1);
    return true;
  }

  /** O ponto atingido (out de um raycast com esta origem e direção) fica a menos de `margin` metros de um lado ou do topo do obstáculo? */
  const beside = new THREE.Vector3(), step = new THREE.Vector3(), probe = {};
  function nearEdge(origin, dir, hit, margin) {
    const n = hit.normal, along = dir.dot(n);
    for (let i = 0; i < 3; i++) {
      // Para os lados e para cima ao longo da face; em face deitada, para os dois lados do tiro.
      if (i === 2) step.set(0, 1, 0); else step.set(dir.z, 0, -dir.x).normalize().multiplyScalar(i ? 1 : -1);
      step.addScaledVector(n, -step.dot(n));
      if (step.lengthSq() < 1e-4) continue;
      beside.copy(origin).addScaledVector(step.normalize(), margin);
      // Mesma face ao lado = mesma distância. Bem mais longe, ou nada: a borda passou.
      if (!raycast(beside, dir, hit.distance + 0.2 / Math.max(-along, 0.2), probe)) return true;
    }
    return false;
  }

  // ---------- Visual ----------
  const group = new THREE.Group();
  group.name = 'mundo';
  const noise = buildNoise();
  noise.anisotropy = Math.min(4, renderer?.capabilities.getMaxAnisotropy() ?? 1);
  const sun = new THREE.DirectionalLight(0xffe6c0, 4.25);
  sun.position.set(-27, 44, 25); // o alvo é a origem
  const hemi = new THREE.HemisphereLight(0xcfe0f5, 0xc2ad8c, 2.7);
  const cache = {}; // mapas já montados
  let cur = null;   // mapa em uso
  function build(name) {
    const data = MAPS[name](), rec = { name, data, solids: buildSolids(data), ground: buildGroundMap(data) };
    // Um material do cenário por nível de detalhe (0 Baixo, 1 Médio, 2 Alto), todos sobre a mesma malha; 0 e 2 nascem no primeiro uso.
    rec.looks = [null, mapMaterial(noise, rec.ground, sun, hemi, data), null];
    rec.mesh = new THREE.Mesh(buildGeometry(data.chunks ? { ...data, ...data.chunks[0] } : data), rec.looks[1]);
    rec.mesh.name = 'cenario';
    rec.mesh.castShadow = rec.mesh.receiveShadow = true;
    rec.mesh.matrixAutoUpdate = false;
    rec.pieces = [rec.mesh]; // mapa em pedaços: a placa só desenha os que aparecem
    for (const c of data.chunks?.slice(1) ?? []) { const m = new THREE.Mesh(buildGeometry({ ...data, ...c }), rec.looks[1]); m.name = 'cenario'; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; rec.mesh.add(m); rec.pieces.push(m); }
    if (data.terrain) { rec.scenery = createScenery(data, { sun, hemi, sunDir, noise, renderer }); rec.mesh.add(rec.scenery.group); }
    // Alto: a profundidade vai primeiro, sem cor; assim o material caro só pinta o que aparece na tela.
    rec.depth = rec.pieces.map((m) => { const p = new THREE.Mesh(m.geometry, DEPTH_ONLY); p.name = 'fundo'; p.renderOrder = -10; p.matrixAutoUpdate = false; p.visible = false; m.add(p); return p; });
    rec.glass = buildGlass(data);
    if (rec.glass) rec.glass.matrixAutoUpdate = false;
    rec.windows = buildPanes(rec.solids.panes);
    if (rec.windows) rec.mesh.add(rec.windows);
    return rec;
  }
  /** Liga colisão, tiro e limites de um mapa já montado. */
  function use(rec) {
    cur = rec;
    const c = rec.solids;
    G0X = G0Z = c.G0; GN = c.GN; moveCells = c.moves; rayCells = c.rays; rayList = c.rayList;
    HALF = rec.data.half; BOUNDS = rec.data.BOUNDS; floors = rec.data.floors; terrain = rec.data.terrain ?? null;
  }
  use(cache.treino = build('treino'));
  const sunDir = sun.position.clone().normalize();
  const sky = buildSky(sunDir), hills = buildBackdrop(sunDir), trees = buildTrees();
  const skies = [null, sky.material, null], leaves = [null, trees.material, null];
  let plain = null; // Baixo: céu e colinas numa malha só, com a cor pronta em cada vértice
  group.add(cur.mesh, sky, hills, trees, cur.glass);

  // Sombra projetada ao longo do sol sobre o plano do chão: os texels ficam alinhados às paredes,
  // então as bordas saem retas e nenhum texel cai fora do mapa.
  const sc = sun.shadow.camera;
  {
    const S = sun.position, l = S.length();
    const view = new THREE.Matrix4().lookAt(S, sun.target.position, sc.up).setPosition(S); // mundo da câmera de sombra
    const ground = new THREE.Matrix4();
    sc.updateProjectionMatrix = () => {
      const [hx, hz, far, near = 12] = cur.data.shadow, dk = 2 / (far - near);
      ground.set(
        1 / hx, -S.x / S.y / hx, 0, 0,
        0, S.z / S.y / hz, -1 / hz, 0,
        -S.x / l * dk, -S.y / l * dk, -S.z / l * dk, l * dk - 1 - near * dk,
        0, 0, 0, 1);
      sc.near = near; sc.far = far;
      sc.projectionMatrix.multiplyMatrices(ground, view); sc.projectionMatrixInverse.copy(sc.projectionMatrix).invert();
    };
    sc.updateProjectionMatrix();
  }
  sun.shadow.bias = -0.0016; sun.shadow.normalBias = 0.05; sun.shadow.radius = 1.6;
  group.add(hemi, sun, sun.target);
  group.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  scene.add(group);
  group.updateMatrixWorld(true);

  let detail = 1, rich = null, shadowSize = 1024; // rich: texturas do Alto
  /** Troca o visual do mapa. O Alto é preparado em segundo plano na primeira vez, com o Médio na tela, para não travar o jogo;
   *  devolve uma promessa que termina quando ele aparece. Colisão, nascimento e rotas não mudam. */
  function setQuality(q) {
    detail = q.detail ?? 1;
    if (!renderer) detail = 1; // testes sem placa de vídeo
    if (detail === 0 && !plain) {
      plain = buildPlainBackdrop(hills.geometry);
      plain.matrixAutoUpdate = false;
      group.add(plain);
    }
    sun.castShadow = q.shadows;
    if (q.shadows) { shadowSize = q.shadowSize; sizeShadow(); }
    if (!q.shadows) { sun.shadow.map?.dispose(); sun.shadow.map = null; }
    if (renderer?.shadowMap) renderer.shadowMap.needsUpdate = true;
    show();
    if (detail === 2 && !richReady) return prepareRich();
  }
  function sizeShadow() { // mapa maior, sombra maior: o mesmo tamanho de texel no chão
    const n = Math.min(4096, shadowSize * (cur.data.shadowScale ?? 1));
    if (sun.shadow.mapSize.x === n) return;
    sun.shadow.mapSize.set(n, n);
    sun.shadow.map?.dispose(); sun.shadow.map = null;
  }
  const lookOf = (d) => cur.looks[d] ??= d === 0 ? plainMapMaterial(cur.ground, sun, hemi, cur.data) : richMapMaterial(noise, cur.ground, rich.surfaces, cur.data);
  function show() {
    const d = detail === 2 && !richReady ? 1 : detail;
    for (const m of cur.pieces) m.material = lookOf(d);
    for (const p of cur.depth) p.visible = d === 2;
    cur.scenery?.setDetail(d);
    if (d > 0) { sky.material = skies[d]; trees.material = leaves[d]; }
    sky.visible = d > 0; hills.visible = d > 0 && !cur.scenery;
    trees.visible = d > 0 && cur.data.trees === true; // só no Treino: na ilha `trees` é a lista das árvores dela
    if (plain) plain.visible = d === 0 && !cur.scenery;
  }
  let richReady = false, preparing = null;
  function prepareRich() {
    return preparing ??= (async () => {
      try {
        if (!rich) {
          rich = createRichTextures(renderer, sunDir);
          skies[2] = skyMaterial(rich.clouds, sunDir, true);
          leaves[2] = trees.material.clone();
          leaves[2].alphaToCoverage = true; // folhas com borda macia
        }
        const probe = new THREE.Group();
        probe.add(new THREE.Mesh(cur.mesh.geometry, lookOf(2)), new THREE.Mesh(sky.geometry, skies[2]), new THREE.Mesh(trees.geometry, leaves[2]));
        const shaders = renderer.compileAsync(probe, new THREE.PerspectiveCamera(), scene);
        await rich.build();
        await shaders;
        richReady = true;
        show();
      } catch (e) { console.warn('Texturas do Alto indisponíveis; fica o Médio.', e); }
      preparing = null;
    })();
  }
  // As texturas do Alto só existem na placa de vídeo: se o navegador perder o contexto, desenha de novo.
  renderer?.domElement?.addEventListener('webglcontextrestored', () => {
    if (!rich) return;
    rich.lost(); richReady = false; show();
    if (detail === 2) prepareRich();
  });
  setQuality({ shadows: true, shadowSize: 1024 });

  // ---------- Vidros que quebram ----------
  // Quebrar é só daqui em diante: volta inteiro na rodada nova, na partida nova ou na troca de mapa.
  const broken = new Set(), evGlass = { id: 0, pane: null, point: new THREE.Vector3(), direction: new THREE.Vector3(), quiet: false, remote: false }, eyeG = new THREE.Vector3(), dirG = new THREE.Vector3(), hitG = {};
  const lift = (b, on) => { b.home ??= [b.x0, b.x1]; [b.x0, b.x1] = on ? b.home : [1e6, 1e6]; }; // para o lado, e não para baixo: um colisor embaixo do piso puxaria o corpo
  /** Quebra o vidro `id`. quiet: já estava quebrado quando cheguei, sem cacos nem som; remote: veio da rede, não precisa contar a ninguém. false se já estava quebrado. */
  function breakPane(id, { point = null, direction = null, quiet = false, remote = false } = {}) {
    const b = cur.solids.panes[id]; if (!b || broken.has(id)) return false;
    broken.add(id); evGlass.id = id; evGlass.pane = { x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, z0: b.z0, z1: b.z1 }; evGlass.quiet = quiet; evGlass.remote = remote;
    if (point) evGlass.point.set(clamp(point.x, b.x0, b.x1), clamp(point.y, b.y0, b.y1), clamp(point.z, b.z0, b.z1)); else evGlass.point.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
    if (direction) evGlass.direction.copy(direction); else evGlass.direction.set(0, 0, 0);
    lift(b, false); cur.windows.userData.show(id, false);
    bus?.emit('glassBreak', evGlass);
    return true;
  }
  /** Resultado de um raycast: se acertou um vidro inteiro, quebra e devolve true; quem chamou lança o raio de novo e ele passa. */
  const smash = (hit, direction) => hit.pane >= 0 && breakPane(hit.pane, { point: hit.point, direction });
  /** Quebra os vidros entre a origem e `length` metros adiante, até a primeira parede. */
  function smashLine(origin, direction, length) { while (raycast(origin, direction, length, hitG) && smash(hitG, direction)); }
  /** Quebra todo vidro inteiro a até `radius` metros do ponto, menos o que está atrás de parede. Serve para explosão e fogo, e vai sozinho pela rede. Devolve quantos quebraram. */
  function breakGlass(point, radius) {
    let n = 0;
    for (const b of cur.solids.panes) {
      if (broken.has(b.pane)) continue;
      const x = clamp(point.x, b.x0, b.x1), y = clamp(point.y, b.y0, b.y1), z = clamp(point.z, b.z0, b.z1), d = Math.hypot(x - point.x, y - point.y, z - point.z); if (d > radius) continue;
      eyeG.copy(point); eyeG.y += 0.1; // sai do chão
      const open = (u, v, w) => { dirG.set(u, v, w).sub(eyeG); const l = dirG.length(); return l < 0.1 || !raycast(eyeG, dirG.multiplyScalar(1 / l), l - 0.06, hitG, true); };
      if (!open((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2) && !open(x, y, z)) continue;
      dirG.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2).sub(point).normalize();
      if (breakPane(b.pane, { point: eyeG.set(x, y, z), direction: dirG })) n++;
    }
    return n;
  }
  /** Todos os vidros inteiros de novo. */
  function mendGlass() {
    for (const id of broken) { lift(cur.solids.panes[id], true); cur.windows.userData.show(id, true); }
    broken.clear(); bus?.emit('glassMend');
  }
  bus?.on('roundStart', mendGlass);
  bus?.on('explode', (e) => breakGlass(e.position, 6)); bus?.on('bombExplode', (e) => breakGlass(e.position, 22)); bus?.on('bombaCaiu', (e) => breakGlass(e.position, 7));

  const world = {
    smash, smashLine, breakPane, breakGlass, mendGlass, get panes() { return cur.solids.panes; }, get broken() { return broken; },
    moveBody, canStand, raycast, exit, nearEdge, setQuality, sun, group, load, siteAt, toggle, groundAt: (x, z) => groundAt(x, z), buried: (p) => buried(p), get scenery() { return cur.scenery ?? null; },
    name: '', colliders: null, bounds: null, spawn: null, bots: null, menuCamera: null, info: null,
  };
  function publish() {
    const D = cur.data;
    world.name = cur.name; world.colliders = cur.solids.colliders; world.bounds = D.BOUNDS; world.info = D.info ?? null;
    world.spawn = { position: new THREE.Vector3(D.spawn.x, D.spawn.y, D.spawn.z), yaw: D.spawn.yaw };
    world.bots = D.bots.map((b) => ({ team: b.team, position: new THREE.Vector3(b.x, 0, b.z), yaw: b.yaw, ...(b.route && { route: b.route }) }));
    world.menuCamera = { position: new THREE.Vector3(...D.menuCamera.position), target: new THREE.Vector3(...D.menuCamera.target) };
  }
  /** Troca o mapa: 'treino' ou 'fabrica'. O primeiro uso monta a malha; depois ela fica guardada fora da cena. */
  function load(name) {
    mendGlass();
    if (name === cur.name) return;
    if (!MAPS[name]) throw new Error(`mapa desconhecido: ${name}`);
    const next = cache[name] ??= build(name);
    group.remove(cur.mesh); if (cur.glass) group.remove(cur.glass);
    use(next);
    group.add(cur.mesh); if (cur.glass) group.add(cur.glass);
    group.updateMatrixWorld(true);
    sc.updateProjectionMatrix();
    sun.shadow.bias = next.data.shadowBias ?? -0.0016;
    if (sun.castShadow) sizeShadow();
    if (renderer?.shadowMap) renderer.shadowMap.needsUpdate = true;
    show();
    publish();
  }
  /** Liga ou desliga os colisores com esta marca (a porta secreta da ilha). */
  function toggle(tag, on) { for (const b of cur.solids.tagged) if (b.tag === tag) { b.home ??= [b.y0, b.y1, b.my1]; [b.y0, b.y1, b.my1] = on ? b.home : [-90, -90, -90]; } }
  /** Este ponto está enterrado, fora das salas subterrâneas, ou caiu para fora do mundo? */
  const buried = (p) => p.y < -1 || (!!terrain && terrain.height(p.x, p.z) - p.y > 1 && !terrain.below(p.x, p.z, p.y));
  /** Altura do chão nu num ponto (0 nos mapas planos). */
  const groundAt = (x, z) => (terrain ? terrain.height(x, z) : 0);
  /** Em que bomb está este ponto: 'A', 'B' ou null. */
  function siteAt(x, z) {
    const sites = world.info?.sites;
    if (sites) for (const id in sites) if (inPolygon(sites[id].poly, x, z)) return id;
    return null;
  }
  publish();
  return world;
}

/** Faces em pé de um prisma convexo, 5 números cada: ponto, normal para fora e comprimento. A face corre na direção (nz, -nx). */
function edgesOf(poly) {
  const E = new Float64Array(poly.length * 5);
  poly.forEach(([x, z], i) => {
    const [x2, z2] = poly[(i + 1) % poly.length], l = Math.hypot(x2 - x, z2 - z);
    E.set([x, z, -(z2 - z) / l, (x2 - x) / l, l], i * 5);
  });
  return E;
}
function inPolygon(poly, x, z) {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[j];
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) odd = !odd;
  }
  return odd;
}

// ---------- Construção da malha ----------
const FAR = 1000; // distância falsa: face sem quina

function buildGeometry({ solids: MAP, floors, decals, meshes, cull = true, dirt = PALETTE.sand, bare = false }) {
  const pos = [], nor = [], col = [], edge = [], kind = [];
  const c = new THREE.Color();
  // Polígono convexo anti-horário; e = distâncias (esquerda, direita, baixo, cima) por vértice.
  // k = material; a parte fracionária é a semente que varia o tom de cada peça.
  function poly(pts, n, color, edges, k) {
    c.set(color);
    for (let i = 1; i < pts.length - 1; i++) for (const j of [0, i, i + 1]) {
      pos.push(...pts[j]); nor.push(...n); col.push(c.r, c.g, c.b);
      edge.push(...(edges ? edges[j] : [FAR, FAR, FAR, FAR])); kind.push(k);
    }
  }
  // Uma face encostada por inteiro noutro sólido não precisa existir.
  const drawn = MAP.filter((s) => s.draw && s.kind !== KIND.glass);
  const eq = (a, b) => Math.abs(a - b) < 1e-6;
  function hidden(s, ax, side) {
    if (s.skip?.includes(side > 0 ? ax : ax.toUpperCase())) return true; // faces que o mapa já sabe que ninguém vê
    if (s.axis || !cull) return false;
    const lo = { x: s.x0, y: s.y0, z: s.z0 }, hi = { x: s.x1, y: s.y1, z: s.z1 };
    return drawn.some((o) => {
      if (o === s || o.axis) return false;
      const a = { x: o.x0, y: o.y0, z: o.z0 }, b = { x: o.x1, y: o.y1, z: o.z1 };
      if (!eq(side > 0 ? hi[ax] : lo[ax], side > 0 ? a[ax] : b[ax])) return false;
      return ['x', 'y', 'z'].every((q) => q === ax || (a[q] <= lo[q] + 1e-6 && b[q] >= hi[q] - 1e-6));
    });
  }
  // Prisma convexo em pé. smooth: cantos arredondados na luz; seam: sem quina desenhada nas emendas verticais.
  function prism(s, K) {
    const P = s.poly, n = P.length, skip = s.skip ?? '', rect = n === 4 && !s.seam, hyp = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const cap = (y, up) => {
      const W = rect ? hyp(P[0], P[1]) : 0, D = rect ? hyp(P[1], P[2]) : 0, ed = rect ? [[0, W, 0, D], [W, 0, 0, D], [W, 0, D, 0], [0, W, D, 0]] : null;
      const pts = P.map(([x, z]) => [x, y, z]);
      if (up) poly(pts, [0, 1, 0], s.top ?? s.color, ed, K); else poly(pts.reverse(), [0, -1, 0], s.color, ed && [...ed].reverse(), K);
    };
    if (!skip.includes('y')) cap(s.y1, true);
    if (s.y0 > 0 && !skip.includes('Y')) cap(s.y0, false);
    const E = edgesOf(P), mid = P.reduce((m, [x, z]) => [m[0] + x / n, m[1] + z / n], [0, 0]);
    for (let i = 0; i < n; i++) {
      if (skip.includes(String(i))) continue;
      const a = P[i], b = P[(i + 1) % n], len = E[i * 5 + 4], N = [E[i * 5 + 2], 0, E[i * 5 + 3]], open = s.seam || s.smooth;
      let y = s.y0;
      for (const [yb, color] of s.bands ?? [[s.y1, s.color]]) {
        const v = (p, yy, u) => [open ? FAR : u, open ? FAR : len - u, yy - s.y0, s.y1 - yy];
        poly([[a[0], y, a[1]], [b[0], y, b[1]], [b[0], yb, b[1]], [a[0], yb, a[1]]], N, color, [v(a, y, 0), v(b, y, len), v(b, yb, len), v(a, yb, 0)], K);
        if (s.smooth) { // normais saindo do eixo
          const round = ([x, z]) => { const l = hyp([x, z], mid); return [(x - mid[0]) / l, 0, (z - mid[1]) / l]; }, A = round(a), B = round(b);
          nor.splice(nor.length - 18, 18, ...A, ...B, ...B, ...A, ...B, ...A);
        }
        y = yb;
      }
    }
  }
  drawn.forEach((s, id) => {
    const K = s.kind + 0.05 + (id * 0.618034 % 1) * 0.9;
    if (s.poly) { prism(s, K); return; }
    const top = (x, z) => s.axis === 'x' ? s.h0 + (s.h1 - s.h0) * (x - s.x0) / (s.x1 - s.x0) : s.axis === 'z' ? s.h0 + (s.h1 - s.h0) * (z - s.z0) / (s.z1 - s.z0) : s.y1;
    const W = s.x1 - s.x0, D = s.z1 - s.z0;
    // topo
    if (!hidden(s, 'y', 1)) {
      const q = [[s.x0, s.z1], [s.x1, s.z1], [s.x1, s.z0], [s.x0, s.z0]];
      const sl = s.axis ? (s.h1 - s.h0) / (s.axis === 'x' ? W : D) : 0, l = Math.hypot(1, sl);
      poly(q.map(([x, z]) => [x, top(x, z), z]), [s.axis === 'x' ? -sl / l : 0, 1 / l, s.axis === 'z' ? -sl / l : 0], s.top ?? s.color, q.map(([x, z]) => [x - s.x0, s.x1 - x, s.z1 - z, z - s.z0]), K);
    }
    if (s.y0 > 0 && !hidden(s, 'y', -1)) {
      const q = [[s.x0, s.z0], [s.x1, s.z0], [s.x1, s.z1], [s.x0, s.z1]];
      poly(q.map(([x, z]) => [x, s.y0, z]), [0, -1, 0], s.color, q.map(([x, z]) => [x - s.x0, s.x1 - x, z - s.z0, s.z1 - z]), K);
    }
    // lados: a -> b da esquerda para a direita de quem olha
    const sides = [['x', 1, [s.x1, s.z1], [s.x1, s.z0], [1, 0, 0]], ['x', -1, [s.x0, s.z0], [s.x0, s.z1], [-1, 0, 0]], ['z', 1, [s.x0, s.z1], [s.x1, s.z1], [0, 0, 1]], ['z', -1, [s.x1, s.z0], [s.x0, s.z0], [0, 0, -1]]];
    for (const [ax, side, a, b, n] of sides) {
      if (hidden(s, ax, side)) continue;
      const len = Math.hypot(a[0] - b[0], a[1] - b[1]), ta = top(...a), tb = top(...b);
      let y = s.y0;
      const bands = s.axis || !s.bands ? [[null, s.color]] : s.bands;
      for (const [yb, color] of bands) {
        const ya = yb ?? ta, yc = yb ?? tb;
        const pts = [], ed = [];
        const add = (p, yy, u, t) => { pts.push([p[0], yy, p[1]]); ed.push([u, len - u, yy - s.y0, t - yy]); };
        add(a, y, 0, ta); add(b, y, len, tb);
        if (yc - y > 1e-6) add(b, yc, len, tb);
        if (ya - y > 1e-6) add(a, ya, 0, ta);
        if (pts.length > 2) poly(pts, n, color, ed, K);
        y = yb;
      }
    }
  });
  // Piso: um plano só; areia, concreto e sujeira são misturados no shader pelo mapa do chão.
  const f = floors[0];
  if (!bare) poly([[f.x0, 0, f.z1], [f.x1, 0, f.z1], [f.x1, 0, f.z0], [f.x0, 0, f.z0]], [0, 1, 0], dirt, null, KIND.floor + 0.5);
  // Pintura no piso e nas paredes
  const dirs = { '+x': [1, 0, 0], '-x': [-1, 0, 0], '+z': [0, 0, 1], '-z': [0, 0, -1], up: [0, 1, 0] };
  for (const d of decals) {
    const n = dirs[d.n] ?? d.n, cs = Math.cos(d.rot), sn = Math.sin(d.rot);
    for (const pl of d.polys) poly(pl.map(([u0, v0]) => {
      const u = (u0 * cs - v0 * sn) * d.scale, v = (u0 * sn + v0 * cs) * d.scale;
      return d.n === 'up' ? [d.at[0] + u, d.at[1] + d.lift, d.at[2] - v] : [d.at[0] + n[0] * d.lift + n[2] * u, d.at[1] + v, d.at[2] + n[2] * d.lift - n[0] * u];
    }), n, d.color, null, KIND.paint + 0.5);
  }
  // Peças soltas já em triângulos (galinhas, rodas): só visual
  if (meshes) for (const m of meshes) { c.set(m.color); for (let i = 0; i < m.pos.length; i += 3) { pos.push(m.pos[i], m.pos[i + 1], m.pos[i + 2]); nor.push(m.nor[i], m.nor[i + 1], m.nor[i + 2]); col.push(c.r, c.g, c.b); edge.push(FAR, FAR, FAR, FAR); kind.push(m.kind + 0.5); } }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 4));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1));
  g.computeBoundingSphere();
  return g;
}

/** Vidros do mapa: malha à parte, transparente, com reflexos em diagonal e a borda esverdeada. Não faz sombra. */
function buildGlass({ solids: MAP }) {
  const parts = MAP.filter((s) => s.draw && !s.pane && s.kind === KIND.glass), pos = [], uv = [];
  if (!parts.length) return null;
  for (const s of parts) {
    const g = new THREE.BoxGeometry(s.x1 - s.x0, s.y1 - s.y0, s.z1 - s.z0).translate((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, (s.z0 + s.z1) / 2).toNonIndexed();
    pos.push(...g.attributes.position.array); uv.push(...g.attributes.uv.array); g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const m = new THREE.Mesh(g, glassMaterial());
  m.name = 'vidro'; m.renderOrder = -1;
  return m;
}
/** Vidros que quebram, todos numa malha só: o quebrado some juntando os cantos num ponto. Vidro largo é desenhado em folhas de mais ou menos 1,3 m. */
function buildPanes(list) {
  if (!list.length) return null;
  const pos = [], uv = [], at = [];
  for (const b of list) {
    const alongX = b.x1 - b.x0 > b.z1 - b.z0, a = alongX ? b.x0 : b.z0, l = (alongX ? b.x1 - b.x0 : b.z1 - b.z0), n = Math.max(1, Math.round(l / 1.3)), c = alongX ? (b.z0 + b.z1) / 2 : (b.x0 + b.x1) / 2; at.push([pos.length, n * 18]);
    for (let i = 0; i < n; i++) for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { const s = a + l * (i + u) / n, y = b.y0 + (b.y1 - b.y0) * v; pos.push(...(alongX ? [s, y, c] : [c, y, s])); uv.push(u, v); }
  }
  const g = new THREE.BufferGeometry(), p = new THREE.Float32BufferAttribute(pos, 3), whole = p.array.slice();
  g.setAttribute('position', p); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeBoundingSphere();
  const mat = glassMaterial(); mat.side = THREE.DoubleSide;
  const m = new THREE.Mesh(g, mat); m.name = 'janelas'; m.renderOrder = -1; m.matrixAutoUpdate = false; m.raycast = () => {};
  m.userData.show = (id, on) => { const [o, n] = at[id]; if (on) p.array.set(whole.subarray(o, o + n), o); else p.array.fill(0, o, o + n); p.needsUpdate = true; };
  return m;
}
function glassMaterial() {
  const N = 64, data = new Uint8Array(N * N * 4), tint = [196, 226, 226];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, v = (j + 0.5) / N, d = u + v * 0.6, o = (j * N + i) * 4, band = (c, w) => Math.max(0, 1 - Math.abs(d - c) / w) ** 0.6;
    const rim = Math.max(0, 1 - Math.min(u, v, 1 - u, 1 - v) / 0.05), a = 0.1 + 0.2 * band(0.62, 0.1) + 0.13 * band(0.86, 0.035) + 0.13 * band(1.2, 0.07) + 0.3 * rim;
    for (let k = 0; k < 3; k++) data[o + k] = tint[k];
    data[o + 3] = Math.min(a, 1) * 255;
  }
  const t = new THREE.DataTexture(data, N, N);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false });
}

// ---------- Tom da imagem ----------
// O ACES sozinho lava as cores. Aqui ele ganha saturação e contraste: vale para todos os mapas, armas e personagens, e custa só umas contas por pixel.
{
  const C = THREE.ShaderChunk, end = 'color = ACESOutputMat * color;';
  if (C.tonemapping_pars_fragment.includes(end)) C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace(end, `color = saturate( ACESOutputMat * color * 1.07 );
	color = saturate( mix( vec3( dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ) ), color, 1.11 ) );
	color = mix( color, color * color * ( 3.0 - 2.0 * color ), 0.20 );`);
}

// ---------- Texturas geradas ----------
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const smooth = (t) => t * t * (3 - 2 * t);
// Ruído de valor que se repete a cada px por py células.
function valueNoise(x, y, px, py, s) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = smooth(x - x0), fy = smooth(y - y0), m = (v, p) => ((v % p) + p) % p;
  const a = m(x0, px), b = m(x0 + 1, px), c = m(y0, py), d = m(y0 + 1, py);
  const p = hash(a, c, s), q = hash(b, c, s);
  return p + (q - p) * fx + (hash(a, d, s) + (hash(b, d, s) - hash(a, d, s)) * fx - p - (q - p) * fx) * fy;
}
function fbm(x, y, p, oct, s) {
  let v = 0, a = 0.5, n = 0;
  for (let o = 0; o < oct; o++) { v += a * valueNoise(x, y, p, p, s + o); n += a; a *= 0.5; x *= 2; y *= 2; p *= 2; }
  return v / n;
}
/** Uma textura pequena para todo o cenário: r grão fino, g manchas, b manchas largas, a fibras ao longo de u. */
function buildNoise() {
  const N = 256, d = new Uint8Array(N * N * 4);
  const put = (i, v) => { d[i] = Math.max(0, Math.min(255, v * 255)); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4, u = x / N, v = y / N;
    put(i, hash(x, y, 7) * 0.45 + valueNoise(u * 96, v * 96, 96, 96, 3) * 0.55);
    put(i + 1, (fbm(u * 8, v * 8, 8, 4, 11) - 0.5) * 1.7 + 0.5);
    put(i + 2, (fbm(u * 4, v * 4, 4, 3, 23) - 0.5) * 1.9 + 0.5);
    put(i + 3, valueNoise(u * 5, v * 64, 5, 64, 31) * 0.6 + valueNoise(u * 12, v * 128, 12, 128, 37) * 0.4);
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
/** Mapa do chão, 20 cm por texel: r = sombra de contato, g = distância com sinal até a borda do concreto (±1 m). */
function buildGroundMap({ solids: MAP, floors, BOUNDS, texel: S = 0.2 }) {
  const W = Math.round((BOUNDS.maxX - BOUNDS.minX) / S), H = Math.round((BOUNDS.maxZ - BOUNDS.minZ) / S), d = new Uint8Array(W * H * 4);
  const slabs = floors.filter((f) => f.surface === 'concrete'), shade = new Float64Array(W * H);
  for (const s of MAP) { // cada sólido só escurece os texels perto dele
    if (!(s.move && s.y0 < 0.1 && s.y1 > 0.3)) continue;
    const h = Math.min(1.5, s.y1), E = s.poly && edgesOf(s.poly), dark = Math.min(1, 0.55 + s.y1 * 0.3);
    const i0 = Math.max(0, Math.floor((s.x0 - h - BOUNDS.minX) / S)), i1 = Math.min(W - 1, Math.ceil((s.x1 + h - BOUNDS.minX) / S));
    const k0 = Math.max(0, Math.floor((s.z0 - h - BOUNDS.minZ) / S)), k1 = Math.min(H - 1, Math.ceil((s.z1 + h - BOUNDS.minZ) / S));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      const x = BOUNDS.minX + (i + 0.5) * S, z = BOUNDS.minZ + (k + 0.5) * S;
      let dist = 0;
      if (E) { for (let j = 0; j < E.length; j += 5) dist = Math.max(dist, (x - E[j]) * E[j + 2] + (z - E[j + 1]) * E[j + 3]); } // aproximado nos cantos
      else { const dx = Math.max(s.x0 - x, 0, x - s.x1), dz = Math.max(s.z0 - z, 0, z - s.z1); dist = Math.sqrt(dx * dx + dz * dz); }
      if (dist < h) shade[k * W + i] = Math.max(shade[k * W + i], (1 - dist / h) ** 2 * dark);
    }
  }
  for (let k = 0; k < H; k++) for (let i = 0; i < W; i++) {
    const x = BOUNDS.minX + (i + 0.5) * S, z = BOUNDS.minZ + (k + 0.5) * S, o = (k * W + i) * 4;
    let sd = -1;
    for (const f of slabs) sd = Math.max(sd, Math.min(x - f.x0 + (f.x0 <= BOUNDS.minX ? 9 : 0), f.x1 - x + (f.x1 >= BOUNDS.maxX ? 9 : 0), z - f.z0, f.z1 - z));
    d[o] = 255 * (1 - shade[k * W + i]); d[o + 1] = 127.5 + 127.5 * Math.max(-1, Math.min(1, sd)); d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

// Sombra do sol. Quase toda a tela está inteira no sol ou inteira na sombra: poucas leituras decidem, e só a borda paga o filtro completo.
const SHADOW_FN = (rich) => `#include <shadowmap_pars_fragment>
  float gSun = 1.0; // quanto sol chega ao pixel
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  float litAt(vec2 uv, float z) { return step(z, unpackRGBAToDepth(textureLod(directionalShadowMap[0], uv, 0.0))); }
  float sunShadow(vec2 size, float intensity, float bias, float radius, vec4 sc) {
    vec3 p = sc.xyz / sc.w; p.z += bias;
    if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
    ${rich ? `vec2 t = p.xy * size - 0.5, c = floor(t), f = t - c;
    c += 0.5;
    float a = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) a += litAt((c + 0.5 + vec2(x, y) * 2.5) / size, p.z);
    if (a < 0.5 || a > 8.5) return a / 9.0;
    // caixa de 5 x 5 texels com bordas proporcionais: penumbra larga e contínua, sem granulado
    a = 0.0;
    for (int y = -2; y <= 3; y++) for (int x = -2; x <= 3; x++) {
      float w = (x == -2 ? 1.0 - f.x : x == 3 ? f.x : 1.0) * (y == -2 ? 1.0 - f.y : y == 3 ? f.y : 1.0);
      a += w * litAt((c + vec2(x, y)) / size, p.z);
    }
    return a / 25.0;` : `vec2 r = radius / size;
    float a = litAt(p.xy + r, p.z) + litAt(p.xy - r, p.z) + litAt(p.xy + vec2(r.x, -r.y), p.z);
    if (a < 0.5 || a > 2.5) return a / 3.0;
    return getShadow(directionalShadowMap[0], size, intensity, bias, radius, sc);`}
  }
  #endif`;
// Troca a chamada padrão pela função acima (a única sombra do cenário é a do sol).
const SHADOW_CALL = THREE.ShaderChunk.lights_fragment_begin.replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap\[ i \], [^;]*;/,
  'gSun = sunShadow( directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ); directLight.color *= gSun;');

// Médio: luz do sol e do céu prontas por vértice (as faces são planas), sombra projetada e desenho simples por cima:
// veios, tábuas, chapa ondulada, placas do chão. Uma leitura de textura por pixel na parede e duas no chão.
function mapMaterial(noise, ground, sun, hemi, { BOUNDS, concrete = PALETTE.concrete }) {
  return new THREE.ShaderMaterial({
    lights: true, fog: true,
    uniforms: Object.assign(THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog]), {
      tNoise: { value: noise }, tGround: { value: ground }, uConcrete: { value: new THREE.Color(concrete) }, receiveShadow: { value: true },
      uField: { value: new THREE.Vector4(BOUNDS.minX, BOUNDS.minZ, BOUNDS.maxX - BOUNDS.minX, BOUNDS.maxZ - BOUNDS.minZ) },
      uSunDir: { value: sun.position.clone().normalize() }, uSun: { value: sun.color.clone().multiplyScalar(sun.intensity / Math.PI) },
      uAbove: { value: hemi.color.clone().multiplyScalar(hemi.intensity / Math.PI) }, uBelow: { value: hemi.groundColor.clone().multiplyScalar(hemi.intensity / Math.PI) },
    }),
    vertexShader: `attribute vec3 color; attribute vec4 aEdge; attribute float aKind;
      uniform vec4 uField; uniform vec3 uSunDir, uSun, uAbove, uBelow;
      varying vec4 vEdge; varying vec4 vUv; varying float vY; flat varying vec3 vC, vSun, vSky; flat varying vec2 vKind;
      #include <common>
      #include <fog_pars_vertex>
      #include <shadowmap_pars_vertex>
      void main() {
        float kind = floor(aKind), seed = kind == 11.0 ? 0.5 : fract(aKind), W = aEdge.x + aEdge.y, H = aEdge.z + aEdge.w;
        bool flatUp = abs(normal.y) > 0.5;
        vec2 uv = flatUp ? vec2(position.x, -position.z) : vec2(dot(position, vec3(normal.z, 0.0, -normal.x)), position.y);
        vUv = vec4(uv, uv * 0.31 + seed);
        if (kind == 1.0 || kind == 9.0) { // madeira: tábuas ao longo do lado maior
          bool lying = W >= H - (kind == 9.0 ? 0.01 : 0.0);
          vec2 g = lying ? aEdge.xz : aEdge.zx; float span = min(W, H), n = max(1.0, floor(span / 0.18 + 0.5));
          vUv = vec4(g.y / span * n, n, g.x * 0.42 + seed * 7.0, g.y * 0.9 + seed);
        } else if (kind == 3.0 || kind == 6.0) vUv.x = kind == 3.0 ? (flatUp || W >= 3.0 ? uv.x / 0.28 : 0.0) : (flatUp && abs(normal.x) > 0.05 ? uv.y : uv.x) / 0.45;
        else if (kind == 4.0) vUv.xy = (position.xz - uField.xy) / uField.zw;
        vKind = vec2(kind, flatUp ? 1.0 : 0.0); vY = flatUp ? 9.0 : position.y; vEdge = aEdge; vC = color;
        vSun = uSun * max(dot(normal, uSunDir), 0.0); vSky = mix(uBelow, uAbove, 0.5 * normal.y + 0.5);
        vec3 transformedNormal = normalMatrix * normal;
        vec4 worldPosition = modelMatrix * vec4(position, 1.0), mvPosition = viewMatrix * worldPosition;
        gl_Position = projectionMatrix * mvPosition;
        #include <shadowmap_vertex>
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D tNoise, tGround; uniform vec3 uConcrete; uniform vec4 uField;
      varying vec4 vEdge; varying vec4 vUv; varying float vY; flat varying vec3 vC, vSun, vSky; flat varying vec2 vKind;
      #include <common>
      #include <packing>
      #include <fog_pars_fragment>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      float line(float d, float w, float a) { return clamp((w + a - d) / (2.0 * a), 0.0, 1.0) * min(1.0, w / a); }
      float sunAt() {
        #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
          DirectionalLightShadow l = directionalLightShadows[0]; vec3 p = vDirectionalShadowCoord[0].xyz; p.z += l.shadowBias;
          if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
          // quatro vizinhos numa leitura cada, misturados pela posição: borda macia de um texel
          vec2 t = p.xy * l.shadowMapSize - 0.5, c = floor(t) + 0.5, f = t - c + 0.5, s = 1.0 / l.shadowMapSize; c *= s;
          #define LIT(x, y) step(p.z, unpackRGBAToDepth(textureLod(directionalShadowMap[0], c + vec2(x, y) * s, 0.0)))
          return mix(mix(LIT(0, 0), LIT(1, 0), f.x), mix(LIT(0, 1), LIT(1, 1), f.x), f.y);
        #else
          return 1.0;
        #endif
      }
      void main() {
        float kind = vKind.x; vec4 fine = texture2D(tNoise, vUv.zw); vec3 col = vC;
        float grain = fine.r - 0.5, blot = fine.g - 0.5, W = vEdge.x + vEdge.y, H = vEdge.z + vEdge.w;
        vec2 near = min(vEdge.xz, vEdge.yw); float e = min(near.x, near.y);
        float a = clamp(max(fwidth(vEdge.x), fwidth(vEdge.z)), 0.0015, 0.5);
        if (kind == 4.0) {
          vec4 gm = texture2D(tGround, vUv.xy); bool inside = vUv.x > 0.0 && vUv.y > 0.0 && vUv.x < 1.0 && vUv.y < 1.0;
          vec3 sand = col * vec3(0.95, 0.965, 1.05) * (1.0 + 0.5 * grain + 0.4 * blot);
          vec2 m = uField.xy + vUv.xy * uField.zw, c = abs(fract(m / 3.2 + 0.5) - 0.5) * 3.2; // placas de 3,2 m
          vec3 conc = uConcrete * (1.0 + 0.3 * grain + 0.3 * blot) * (1.0 - 0.45 * line(min(c.x, c.y), 0.014, clamp(fwidth(m.x) + fwidth(m.y), 0.0015, 0.5)));
          col = mix(sand, conc, inside ? smoothstep(-0.05, 0.1, gm.g * 2.0 - 1.16 + blot * 0.55) : 0.0);
          if (inside) col *= mix(vec3(0.50, 0.47, 0.48), vec3(1.0), gm.r);
        } else {
          if (kind == 1.0 || kind == 9.0) {
            float plank = floor(vUv.x), g = fract(vUv.x), rib = 0.0;
            if (kind == 9.0) { // moldura e travessa da caixa de carga
              float s = min(W, H), fr = clamp(s * 0.12, 0.05, 0.15);
              rib = 1.0 - smoothstep(-a, a, min(e - fr, vKind.y > 0.5 ? 9.0 : abs(vEdge.x / W - vEdge.z / H) * s * 0.7071 - fr * 0.42));
              col *= mix(0.76, 1.2, rib);
            }
            col *= (0.84 + 0.28 * fract(plank * 0.618 + 0.31)) * (0.96 + 0.62 * (fine.a - 0.5));
            if (vUv.y > 1.0) col *= 1.0 - 0.65 * line(min(g, 1.0 - g) * 0.18, 0.006, a) * (1.0 - rib);
          } else if (kind == 3.0 || kind == 6.0) { // chapa ondulada: faixas claras e escuras
            float u = fract(vUv.x), w = clamp(0.07 / a, 0.0, 1.0);
            if (vUv.x != 0.0) col *= 1.0 + w * 0.3 * (smoothstep(0.1, 0.2, u) - smoothstep(0.3, 0.4, u) - smoothstep(0.6, 0.7, u) + smoothstep(0.8, 0.9, u));
            else col *= 1.0 - 0.7 * line(abs(vEdge.x - W * 0.5), 0.012, a);
            col *= 1.0 + 0.1 * grain + 0.3 * blot;
            col = kind == 3.0 ? mix(col, vec3(0.17, 0.075, 0.04), 0.6 * smoothstep(0.80, 0.90, fine.g)) : mix(col, vec3(0.62, 0.66, 0.68), 0.22);
          } else if (kind == 11.0 && vKind.y > 0.5) { // calçada
            vec2 q = vec2(vUv.x / 0.8 + 0.5 * mod(floor(vUv.y / 0.5), 2.0), vUv.y / 0.5), d = 0.5 - abs(fract(q) - 0.5);
            col *= (1.0 + 0.1 * grain + 0.1 * blot) * (1.0 - 0.28 * line(min(d.x * 0.8, d.y * 0.5), 0.01, a));
          } else if (kind >= 11.0) col *= 1.0 + 0.05 * grain + 0.08 * blot;
          else {
            col *= 1.0 + 0.18 * grain + 0.26 * blot;
            if (kind == 10.0) { // encomenda: fita e etiqueta lisa
              float tape = abs(vKind.y > 0.5 && W < H ? vEdge.z - H * 0.5 : vEdge.x - W * 0.5) - 0.03;
              if (vKind.y > 0.5 || vEdge.w < min(H * 0.22, 0.14)) col = mix(col, vec3(0.62, 0.50, 0.32), 0.7 * (1.0 - smoothstep(-a, a, tape)));
              vec2 lb = abs(vec2(vEdge.y - W * 0.24, vEdge.z - H * 0.42)) - vec2(W * 0.13, H * 0.15);
              if (vKind.y < 0.5 && W > 0.35) col = mix(col, vec3(0.62, 0.61, 0.57), 1.0 - smoothstep(-a, a, max(lb.x, lb.y)));
            }
            if (kind == 2.0 && W > 5.0) col *= 1.0 - 0.4 * line(abs(fract(vUv.x / 4.0) - 0.5) * 4.0, 0.012, a);
          }
          if (kind != 5.0) {
            if (kind != 6.0 && kind != 11.0) col *= 1.0 + 0.3 * line(e, 0.016, a); // quina clara
            col *= mix(vec3(0.52, 0.49, 0.48), vec3(1.0), smoothstep(-0.25, 0.75, vY)); // pé da parede
          }
        }
        float lit = vSun.r > 0.0 && receiveShadow ? sunAt() : 1.0;
        gl_FragColor = vec4(col * (vSky + vSun * lit), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

// Um tico mais longe que a superfície, para nunca brigar com ela.
const DEPTH_ONLY = new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

// ---------- Baixo ----------
// Cor final (luz + tom de filme + sRGB) calculada por vértice; o pixel só lê o mapa do chão e escurece as quinas.
const PLAIN_COLOR = `
  #include <tonemapping_pars_fragment>
  #include <colorspace_pars_fragment>
  vec3 screenColor(vec3 c) { return sRGBTransferOETF(vec4(ACESFilmicToneMapping(c), 1.0)).rgb; }`;
function plainMapMaterial(ground, sun, hemi, { BOUNDS, concrete = PALETTE.concrete }) {
  return new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: {
      toneMappingExposure: { value: 1 }, tGround: { value: ground }, uConcrete: { value: new THREE.Color(concrete) },
      uField: { value: new THREE.Vector4(BOUNDS.minX, BOUNDS.minZ, BOUNDS.maxX - BOUNDS.minX, BOUNDS.maxZ - BOUNDS.minZ) },
      uSunDir: { value: sun.position.clone().normalize() }, uSun: { value: sun.color.clone().multiplyScalar(sun.intensity / Math.PI) },
      uAbove: { value: hemi.color.clone().multiplyScalar(hemi.intensity / Math.PI) }, uBelow: { value: hemi.groundColor.clone().multiplyScalar(hemi.intensity / Math.PI) },
    },
    vertexShader: `attribute vec3 color; attribute vec4 aEdge; attribute float aKind;
      uniform vec4 uField; uniform vec3 uConcrete, uSunDir, uSun, uAbove, uBelow;
      varying vec4 vEdge, vG; varying vec3 vA, vB;
      ${PLAIN_COLOR}
      void main() {
        float kind = floor(aKind);
        vec3 light = uSun * max(dot(normal, uSunDir), 0.0) + mix(uBelow, uAbove, 0.5 * normal.y + 0.5);
        vec3 c = color * (kind == 5.0 || kind == 11.0 ? 1.0 : 0.92 + 0.16 * fract(aKind));
        if (abs(normal.y) < 0.5 && position.y < 0.01) c *= 0.62; // pé da parede mais escuro
        vA = screenColor(c * light);
        vB = kind == 4.0 ? screenColor(uConcrete * light) : vA;
        vG = vec4((position.xz - uField.xy) / uField.zw, kind == 4.0 ? 0.55 : 0.0, kind == 9.0 ? 0.22 : 0.0); // w: miolo da caixa de carga mais escuro que a moldura
        vEdge = aEdge;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `uniform sampler2D tGround; varying vec4 vEdge, vG; varying vec3 vA, vB;
      void main() {
        vec2 g = texture2D(tGround, vG.xy).rg;
        vec2 e = min(vEdge.xz, vEdge.yw);
        gl_FragColor = vec4(mix(vA, vB, step(0.5, g.y)) * (1.0 - vG.z * (1.0 - g.x)) * (0.86 + min(0.14, min(e.x, e.y) * 1.6)) * (1.0 - vG.w * step(0.11, min(e.x, e.y))), 1.0);
      }`,
  });
}
/** Céu em degradê e colinas numa malha só, sem textura. */
function buildPlainBackdrop(hills) {
  const dome = new THREE.SphereGeometry(125, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.55).toNonIndexed(), p = dome.attributes.position, h = hills.attributes;
  const low = new THREE.Color(PALETTE.horizon).multiplyScalar(1.25), high = new THREE.Color(PALETTE.sky), c = new THREE.Color();
  high.r *= 0.85; high.b *= 1.2;
  const pos = new Float32Array(p.array.length + h.position.array.length), col = new Float32Array(pos.length);
  pos.set(p.array); pos.set(h.position.array, p.array.length); col.set(h.color.array, p.array.length);
  for (let i = 0; i < p.count; i++) c.copy(low).lerp(high, 1 - Math.exp(-Math.max(0, p.getY(i) / 125) * 4.2)).toArray(col, i * 3);
  dome.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, toneMapped: false, uniforms: { toneMappingExposure: { value: 1 } },
    vertexShader: `attribute vec3 color; varying vec3 vC; ${PLAIN_COLOR}
      void main() { vC = screenColor(color); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }',
  }));
  m.name = 'fundo-simples'; m.renderOrder = 10; m.frustumCulled = false; m.raycast = () => {};
  return m;
}

// ---------- Alto: texturas desenhadas na placa de vídeo ----------
// Cada material tem uma função que devolve cor relativa (0,5 = cor da peça) e altura em milímetros. A segunda passada
// tira daí a inclinação e a sombra dos vãos. Tudo se repete sem emenda. Tamanho do ladrilho em metros:
const TILE = { sand: [1.6, 1.6], concrete: [2, 2], plaster: [2, 2], brick: [1.6, 1.6], wood: [1.6, 0.8], metal: [1.5, 1.5] };
const GEN_LIB = `
  varying vec2 vUv;
  uint hu(ivec2 p, int s) { uint h = (uint(p.x) * 374761393u) ^ (uint(p.y) * 668265263u) ^ (uint(s) * 1274126177u); h = (h ^ (h >> 13)) * 1103515245u; return h ^ (h >> 16); }
  float h1(ivec2 p, int s) { return float(hu(p, s) >> 8) / 16777216.0; }
  vec3 h3(ivec2 p, int s) { uint h = hu(p, s); return vec3(h & 1023u, (h >> 10) & 1023u, (h >> 20) & 1023u) / 1023.0; }
  ivec2 wrap(ivec2 p, ivec2 n) { return ((p % n) + n) % n; }
  float vn(vec2 x, ivec2 n, int s) { // ruído suave que se repete a cada n células
    ivec2 i = ivec2(floor(x)); vec2 f = fract(x); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(h1(wrap(i, n), s), h1(wrap(i + ivec2(1, 0), n), s), f.x), mix(h1(wrap(i + ivec2(0, 1), n), s), h1(wrap(i + 1, n), s), f.x), f.y);
  }
  float fbm(vec2 u, int n, int oct, int s) {
    float v = 0.0, a = 0.5, t = 0.0;
    for (int o = 0; o < oct; o++) { v += a * vn(u * float(n), ivec2(n), s + o); t += a; a *= 0.5; n *= 2; }
    return v / t;
  }
  // Ponto mais próximo: xy = vetor até ele, z = sorteio dele, w = folga até o segundo (0 na divisa entre células)
  vec4 cell(vec2 x, ivec2 n, int s) {
    ivec2 i = ivec2(floor(x)); vec2 f = fract(x); vec4 r = vec4(9.0); float d1 = 9.0, d2 = 9.0;
    for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
      vec3 h = h3(wrap(i + ivec2(a, b), n), s); vec2 q = vec2(a, b) + 0.1 + 0.8 * h.xy - f; float d = length(q);
      if (d < d1) { d2 = d1; d1 = d; r.xyz = vec3(q, h.z); } else d2 = min(d2, d);
    }
    r.w = d2 - d1; return r;
  }
  // Pedra arredondada: x = altura 0..1, y = sorteio de cor
  vec2 stone(vec2 u, int n, float amount, float r0, float r1, int s) {
    vec4 c = cell(u * float(n), ivec2(n), s);
    if (c.z > amount) return vec2(0.0);
    float q = c.z / amount, r = mix(r0, r1, q * q), ang = q * 40.0; vec2 d = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * c.xy; d.y *= 1.0 + 0.6 * fract(q * 7.0);
    float k = length(d) / r * (0.85 + 0.3 * vn(u * float(n) * 4.0, ivec2(n * 4), s + 3));
    return vec2(sqrt(max(0.0, 1.0 - k * k)) * r / r1, fract(q * 13.0));
  }
  float crack(vec2 u, int n, float width, int s) { // rachaduras finas, só em alguns trechos
    vec2 w = vec2(fbm(u, 8, 4, s + 20), fbm(u, 8, 4, s + 30)) - 0.5;
    float e = cell(u * float(n) + w * 0.55, ivec2(n), s).w, m = smoothstep(0.54, 0.64, fbm(u, 3, 2, s + 40));
    return (1.0 - smoothstep(width * 0.3, width, e)) * m;
  }`;
const GEN = {
  sand: `vec4 mat(vec2 u) {
    float w = fbm(u, 3, 4, 1), soft = fbm(u, 6, 4, 5), g1 = vn(u * 256.0, ivec2(256), 7), g2 = vn(u * 512.0, ivec2(512), 8), dot1 = h1(ivec2(u * 1024.0), 12);
    float ph = 6.2832 * (u.y * 13.0 + (w - 0.5) * 2.6 + 0.35 * sin(6.2832 * u.x));
    float rip = pow(0.5 + 0.5 * sin(ph + 0.7 * sin(ph)), 1.3) * smoothstep(0.36, 0.60, fbm(u, 3, 2, 9)); // ondas do vento, em manchas
    vec2 big = stone(u, 20, 0.20, 0.09, 0.30, 21), small = stone(u, 64, 0.30, 0.12, 0.36, 31);
    float h = 5.5 * rip + 11.0 * (soft - 0.5) + 0.9 * g1 + 0.8 * g2;
    vec3 c = vec3(0.47 + 0.07 * rip + 0.16 * (soft - 0.5) + 0.10 * (g1 - 0.5) + 0.12 * (g2 - 0.5));
    c *= 1.0 - 0.42 * step(0.955, dot1) + 0.30 * step(dot1, 0.03);
    h += 13.0 * big.x + 4.0 * small.x;
    vec3 tone = mix(vec3(0.33, 0.35, 0.40), mix(vec3(0.62, 0.61, 0.64), vec3(0.50, 0.41, 0.36), step(0.6, big.y)), smoothstep(0.1, 0.5, big.y)) * (0.86 + 0.28 * g1);
    c = mix(c, tone, smoothstep(0.0, 0.25, big.x));
    c = mix(c, mix(vec3(0.32, 0.31, 0.33), vec3(0.66, 0.63, 0.63), small.y), 0.85 * smoothstep(0.0, 0.3, small.x));
    return vec4(c, h);
  }`,
  concrete: `vec4 mat(vec2 u) {
    float t = fbm(u, 4, 6, 1), g = vn(u * 420.0, ivec2(420), 5), f = vn(u * 170.0, ivec2(170), 6), dot1 = h1(ivec2(u * 1024.0), 12);
    float pore = stone(u, 56, 0.20, 0.05, 0.22, 11).x, k = 0.55 * crack(u, 2, 0.016, 50), brush = vn(u * vec2(7.0, 260.0), ivec2(7, 260), 8);
    vec2 agg = stone(u, 90, 0.30, 0.10, 0.38, 14); float worn = smoothstep(0.50, 0.66, fbm(u, 5, 4, 17)); // brita à mostra onde gastou
    float h = 3.0 * (t - 0.5) + 0.45 * g + 0.4 * f + 0.55 * brush * (1.0 - worn) + 0.9 * agg.x * worn - 2.6 * pore - 4.5 * k;
    vec3 c = vec3(0.50 + 0.22 * (t - 0.5) + 0.09 * (g - 0.5) + 0.09 * (f - 0.5) + 0.05 * (brush - 0.5));
    c *= 1.0 - 0.20 * step(0.965, dot1) + 0.14 * step(dot1, 0.03);
    c = mix(c, mix(vec3(0.38, 0.38, 0.41), vec3(0.60, 0.57, 0.53), agg.y), 0.6 * worn * smoothstep(0.0, 0.3, agg.x));
    return vec4(c * (1.0 - 0.45 * pore) * (1.0 - 0.62 * k), h);
  }`,
  plaster: `vec4 mat(vec2 u) {
    float w = fbm(u, 4, 3, 1), lump = fbm(u, 12, 5, 3), g = vn(u * 380.0, ivec2(380), 5), f = vn(u * 150.0, ivec2(150), 6);
    float sweep = vn(vec2(u.x * 7.0 + w * 2.0, u.y * 24.0 + w * 5.0 + 0.8 * sin(6.2832 * u.x)), ivec2(7, 24), 9); // passadas da desempenadeira
    float fine = vn(vec2(u.x * 11.0 + w * 3.0, u.y * 130.0 + w * 16.0 + 3.0 * sin(6.2832 * u.x)), ivec2(11, 130), 10);
    float k = crack(u, 3, 0.012, 70), pit = stone(u, 60, 0.10, 0.05, 0.2, 13).x;
    float h = 7.0 * (lump - 0.5) + 1.2 * sweep + 0.22 * fine + 0.40 * g + 0.45 * f - 2.2 * k - 2.0 * pit;
    vec3 c = vec3(0.50 + 0.20 * (lump - 0.5) + 0.04 * (sweep - 0.5) + 0.03 * (fine - 0.5) + 0.07 * (g - 0.5) + 0.06 * (f - 0.5));
    return vec4(c * (1.0 - 0.45 * k) * (1.0 - 0.30 * pit), h);
  }`,
  brick: `vec4 mat(vec2 u) { // aqui a cor é a final; puxa para o pardo porque vermelho é cor de inimigo
    vec2 q = u * vec2(7.0, 20.0); q.x += 0.5 * mod(floor(q.y), 2.0); ivec2 id = wrap(ivec2(floor(q)), ivec2(7, 20)); vec2 f = fract(q);
    float n = fbm(u, 40, 4, 1), g = vn(u * 300.0, ivec2(300), 5); vec3 r = h3(id, 3);
    vec2 d = min(f, 1.0 - f) * vec2(228.0, 80.0); float e = min(d.x, d.y) + (n - 0.5) * 9.0; // mm até a borda
    float b = smoothstep(4.0, 8.5, e);
    vec3 c = mix(vec3(0.24, 0.125, 0.085), vec3(0.35, 0.205, 0.135), r.x) * (0.72 + 0.5 * n) * (0.85 + 0.3 * g) * (0.8 + 0.35 * r.y);
    c = mix(vec3(0.34, 0.31, 0.26) * (0.7 + 0.6 * n), c, b);
    return vec4(c, 7.0 * b + (r.z - 0.5) * 2.5 * b + 4.0 * (n - 0.5) + 0.7 * g);
  }`,
  wood: `vec4 mat(vec2 u) { // x ao longo da fibra
    vec4 k = cell(u * 3.0, ivec2(3), 4); vec2 dm = k.xy * vec2(0.533, 0.267); float has = step(k.z, 0.5), size = 0.7 + k.z;
    float e = length(dm * vec2(0.5, 1.0)) / size, near = has * exp(-e * e / 0.0022);
    float warp = vn(u * vec2(2.0, 4.0), ivec2(2, 4), 1) * 1.6 + vn(u * vec2(5.0, 9.0), ivec2(5, 9), 2) * 0.5 + 0.10 * vn(u * vec2(24.0, 40.0), ivec2(24, 40), 3);
    float v = u.y * 26.0 + warp * 2.6 + near * 3.2, ring = pow(0.5 + 0.5 * sin(6.2832 * v), 2.2);
    float f1 = vn(u * vec2(9.0, 210.0), ivec2(9, 210), 6), f2 = vn(u * vec2(22.0, 480.0), ivec2(22, 480), 7), g = vn(u * vec2(200.0, 400.0), ivec2(200, 400), 9);
    float split = smoothstep(0.80, 0.90, vn(u * vec2(4.0, 85.0), ivec2(4, 85), 8)) * smoothstep(0.45, 0.6, vn(u * vec2(3.0, 5.0), ivec2(3, 5), 11));
    float core = has * smoothstep(0.021, 0.015, e + 0.004 * (g - 0.5)), rim = has * smoothstep(0.030, 0.021, e) * (1.0 - core);
    vec3 c = vec3(0.56) * mix(vec3(1.0), vec3(0.62, 0.52, 0.43), ring * 0.62) * (0.78 + 0.28 * f1 + 0.16 * f2) * (0.95 + 0.1 * g);
    c = mix(c, vec3(0.20, 0.13, 0.09) * (0.75 + 0.5 * (0.5 + 0.5 * sin(e * 2600.0))), core * 0.9) * (1.0 - 0.45 * rim) * (1.0 - 0.72 * split);
    return vec4(c, -0.55 * ring + 1.0 * f1 + 0.7 * f2 - 3.5 * split + 1.2 * core - 0.8 * rim);
  }`,
  metal: `float scratch(vec2 u, int n, float width, int s) {
    ivec2 i = ivec2(floor(u * float(n))); vec2 f = fract(u * float(n)); float v = 0.0;
    for (int b = -1; b <= 1; b++) for (int a = -1; a <= 1; a++) {
      ivec2 q = wrap(i + ivec2(a, b), ivec2(n)); vec3 h = h3(q, s); float an = h.z * 3.1416, l = 0.15 + 0.65 * h1(q, s + 1);
      vec2 d = f - vec2(a, b) - h.xy, t = vec2(cos(an), sin(an)); float al = dot(d, t), of = abs(dot(d, vec2(-t.y, t.x)) + 0.05 * al * al);
      v = max(v, step(h.y, 0.55) * (1.0 - smoothstep(width * 0.4, width, of)) * smoothstep(l, l * 0.5, abs(al)));
    }
    return v;
  }
  vec4 mat(vec2 u) {
    float peel = fbm(u, 70, 3, 1), dent = fbm(u, 4, 3, 5), t = fbm(u, 9, 5, 7), g = vn(u * 400.0, ivec2(400), 9);
    float s = max(scratch(u, 5, 0.006, 21), 0.8 * scratch(u, 11, 0.011, 31)) * (0.5 + 0.5 * vn(u * 60.0, ivec2(60), 2));
    float chip = smoothstep(0.765, 0.78, fbm(u, 14, 5, 41)); // tinta lascada
    vec3 c = vec3(0.50 + 0.22 * (t - 0.5) + 0.06 * (g - 0.5) + 0.06 * (peel - 0.5));
    c = mix(c, vec3(0.74, 0.70, 0.67), 0.55 * s); c = mix(c, vec3(0.27, 0.20, 0.17) * (0.7 + 0.6 * g), chip);
    return vec4(c, 7.0 * (dent - 0.5) + 0.5 * peel - 0.35 * s - 0.9 * chip);
  }`,
};
const LAYERS = Object.keys(TILE);

/** Texturas do Alto, uns 70 MB de memória de vídeo. build() desenha uma camada por vez, sem segurar o jogo. */
function createRichTextures(renderer, sunDir) {
  const N = 1024, aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const mip = { depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso, generateMipmaps: true };
  const surfaces = new THREE.WebGLArrayRenderTarget(N, N, LAYERS.length * 2, mip); // camada 2k: cor + altura; 2k + 1: inclinação + vão
  const clouds = new THREE.WebGLRenderTarget(2048, 512, { depthBuffer: false, format: THREE.RGFormat, wrapS: THREE.RepeatWrapping });
  async function build() {
    const raw = new THREE.WebGLRenderTarget(N, N, { depthBuffer: false, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const vertexShader = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    const pass = (fragmentShader, uniforms = {}) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
    const paint = LAYERS.map((k) => pass(`${GEN_LIB}\n${GEN[k]}\nvoid main() { gl_FragColor = mat(vUv); }`));
    const relief = pass(`uniform sampler2D tRaw; uniform vec2 uMm; uniform float uPart;
      float H(ivec2 p) { return texelFetch(tRaw, p & ${N - 1}, 0).a; }
      void main() {
        ivec2 p = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(tRaw, p, 0);
        if (uPart < 0.5) { gl_FragColor = vec4(c.rgb, clamp(0.5 + c.a / 24.0, 0.0, 1.0)); return; }
        vec2 g = vec2(H(p - ivec2(1, 0)) - H(p + ivec2(1, 0)), H(p - ivec2(0, 1)) - H(p + ivec2(0, 1))) / (2.0 * uMm);
        float around = 0.0;
        for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854; vec2 d = vec2(cos(a), sin(a)); around += clamp(H(p + ivec2(d * 3.0)) - c.a, -2.0, 6.0) / 3.0 + clamp(H(p + ivec2(d * 9.0)) - c.a, -4.0, 14.0) / 9.0; }
        gl_FragColor = vec4(clamp(g, -1.0, 1.0) * 0.5 + 0.5, clamp(1.0 - around / 16.0 * 1.1, 0.0, 1.0), 1.0);
      }`, { tRaw: { value: raw.texture }, uMm: { value: new THREE.Vector2() }, uPart: { value: 0 } });
    // Mesmas nuvens do Médio (mesmo sorteio), com mais oitavas e luz do sol.
    const S = sunDir, l = Math.hypot(S.x, S.z) / (S.y + 0.16) / Math.hypot(S.x, S.z);
    const cloud = pass(`${GEN_LIB}
      uniform vec2 uSunAt;
      float dens(vec2 p, int oct) { float v = 0.0, a = 0.5, t = 0.0; vec2 q = p; int n = 4096; for (int o = 0; o < oct; o++) { v += a * vn(q, ivec2(n), 51 + o); t += a; a *= 0.52; q *= 2.0; n *= 2; }
        return v / t + 0.35 * (vn(p * 0.45, ivec2(4096), 77) - 0.5); }
      void main() {
        float az = vUv.x * 6.28318, el = vUv.y * ${SKY_TOP.toFixed(1)}, l = cos(el) / (sin(el) + 0.16);
        vec2 p = vec2(cos(az) * 1.15, sin(az) * 1.9) * l + 40.0;
        float v = dens(p, 8), k = smoothstep(0.52, 0.72, v) * min(1.0, el / 0.12);
        vec2 d = uSunAt - p; float away = dens(p + d / max(length(d), 0.4) * 0.30, 5);
        float lit = clamp(0.62 + (v - away) * 3.0 - 0.55 * smoothstep(0.62, 0.85, v), 0.0, 1.0);
        gl_FragColor = vec4(k, lit, 0.0, 1.0);
      }`, { uSunAt: { value: new THREE.Vector2(-S.x * l * 1.15 + 40, S.z * l * 1.9 + 40) } });

    const scene = new THREE.Scene(), cam = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    quad.frustumCulled = false; scene.add(quad);
    const all = [...paint, relief, cloud];
    // Pede todos os programas antes: o navegador compila em paralelo, fora do jogo.
    await Promise.all(all.map((m) => { quad.material = m; return renderer.compileAsync(scene, cam); }));
    const draw = (m, target, layer) => { quad.material = m; renderer.setRenderTarget(target, layer); renderer.render(scene, cam); renderer.setRenderTarget(null); };
    const breathe = () => new Promise((ok) => setTimeout(ok, 30));
    surfaces.texture.generateMipmaps = false; // só depois da última camada
    for (const [i, k] of LAYERS.entries()) {
      await breathe();
      draw(paint[i], raw);
      relief.uniforms.uMm.value.set(TILE[k][0] * 1000 / N, TILE[k][1] * 1000 / N);
      relief.uniforms.uPart.value = 0; draw(relief, surfaces, i * 2);
      if (i === LAYERS.length - 1) surfaces.texture.generateMipmaps = true;
      relief.uniforms.uPart.value = 1; draw(relief, surfaces, i * 2 + 1);
    }
    await breathe();
    draw(cloud, clouds);
    raw.dispose(); quad.geometry.dispose(); for (const m of all) m.dispose();
  }
  return { surfaces: surfaces.texture, clouds: clouds.texture, build, lost() { surfaces.dispose(); clouds.dispose(); } };
}

/** Alto: mesmas peças do Médio, com as texturas acima, relevo, tijolo sob o reboco, sombra macia e reflexo do céu no metal. */
function richMapMaterial(noise, ground, surfaces, { BOUNDS, concrete = PALETTE.concrete, dirt = PALETTE.sand, wet = 0 }) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, shadowSide: THREE.DoubleSide });
  const size = (k) => `vec2(${TILE[k].map((v) => v.toFixed(2)).join(', ')})`, layer = (k) => `${LAYERS.indexOf(k)}.0`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      tNoise: { value: noise }, tGround: { value: ground }, tSurf: { value: surfaces }, uConcrete: { value: new THREE.Color(concrete) },
      uHigh: { value: new THREE.Color(PALETTE.sky) }, uLow: { value: new THREE.Color(PALETTE.horizon) }, uSand: { value: new THREE.Color(dirt) },
      uSunDir: { value: new THREE.Vector3(-27, 44, 25).normalize() },
      uField: { value: new THREE.Vector4(BOUNDS.minX, BOUNDS.minZ, BOUNDS.maxX - BOUNDS.minX, BOUNDS.maxZ - BOUNDS.minZ) }, uWet: { value: wet },
    });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aEdge; attribute float aKind;
      varying vec4 vEdge; varying vec3 vW; varying vec3 vN; flat varying float vKind;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vEdge = aEdge; vKind = aKind; vW = position; vN = normal;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uWet; uniform sampler2D tNoise, tGround; uniform sampler2DArray tSurf; uniform vec3 uConcrete, uHigh, uLow, uSand, uSunDir; uniform vec4 uField;
      varying vec4 vEdge; varying vec3 vW; varying vec3 vN; flat varying float vKind;
      vec3 bump = vec3(0.0); // inclinação da superfície, em eixos do mundo
      float gloss = 0.0;     // reflexo do céu e do sol
      float gFar;            // 0 de perto, 1 quando o pixel cobre mais de 3 cm
      vec2 gX, gY;           // variação de uv (metros) de um pixel para o outro
      float line(float d, float w, float a) { return (1.0 - smoothstep(w - a, w + a, d)) * min(1.0, w / a); }
      float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      struct Surf { vec3 c; float h; vec2 n; float ao; };
      Surf one(float k, vec2 uv, vec2 dx, vec2 dy) {
        vec4 a = textureGrad(tSurf, vec3(uv, k * 2.0), dx, dy);
        Surf s = Surf(a.rgb, a.a, vec2(0.0), 0.93);
        if (gFar < 1.0) { // de longe o relevo já some na média: nem lê
          vec4 b = textureGrad(tSurf, vec3(uv, k * 2.0 + 1.0), dx, dy);
          s.n = (b.xy * 2.0 - 1.0) * (1.0 - gFar); s.ao = mix(b.z, 0.93, gFar);
        }
        return s;
      }
      // Sem repetição à vista: um ruído largo escolhe entre deslocamentos do ladrilho; na troca, o ponto mais alto vence.
      Surf tiled(float k, vec2 p, vec2 size, float pick) {
        vec2 uv = p / size, dx = gX / size * 0.85, dy = gY / size * 0.85;
        float v = pick * 9.0, i = floor(v), f = v - i;
        Surf s = one(k, uv + fract(sin(vec2(3.0, 7.0) * i) * 43.7), dx, dy);
        if (f > 0.7) {
          Surf q = one(k, uv + fract(sin(vec2(3.0, 7.0) * (i + 1.0)) * 43.7), dx, dy);
          float t = smoothstep(0.35, 0.65, (f - 0.7) / 0.3 + (q.h - s.h) * 1.5 * (1.0 - abs((f - 0.85) / 0.15)));
          s.c = mix(s.c, q.c, t); s.h = mix(s.h, q.h, t); s.n = mix(s.n, q.n, t); s.ao = mix(s.ao, q.ao, t);
        }
        return s;
      }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        float kind = floor(vKind), seed = kind == 11.0 ? 0.5 : fract(vKind);
        bool flatUp = abs(vN.y) > 0.5;
        vec3 T = flatUp ? vec3(1.0, 0.0, 0.0) : vec3(vN.z, 0.0, -vN.x), B = flatUp ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0);
        vec2 uv = vec2(dot(vW, T), dot(vW, B));
        gX = dFdx(uv); gY = dFdy(uv);
        vec2 fw = abs(gX) + abs(gY);
        float a = clamp(max(fw.x, fw.y), 0.0008, 0.5);
        gFar = smoothstep(0.012, 0.03, min(fw.x, fw.y));
        float W = vEdge.x + vEdge.y, H = vEdge.z + vEdge.w;
        float e = min(min(vEdge.x, vEdge.y), min(vEdge.z, vEdge.w));
        vec4 fine = texture2D(tNoise, uv * 0.31 + seed);
        vec4 wide = texture2D(tNoise, uv.yx * 0.043 + seed * 0.7);
        float micro = a > 0.006 ? 0.0 : (textureGrad(tNoise, uv * 4.3 + seed, gX * 4.3, gY * 4.3).r - 0.5) * smoothstep(0.006, 0.0015, a); // grão que só aparece de perto
        vec3 col = diffuseColor.rgb;
        float grain = fine.r - 0.5, blot = fine.g - 0.5, big = wide.g - 0.5;
        vec2 slab = floor(vW.xz / 3.2); vec2 slabAt = vec2(vW.x, -vW.z) + floor(vec2(rnd(slab + 1.0), rnd(slab + 9.0)) * 16.0) * 0.37; // cada placa é um corte diferente
        float relief = 1.0; Surf s;
        if (kind == 4.0) {
          vec2 g = (vW.xz - uField.xy) / uField.zw;
          vec4 gm = texture2D(tGround, g);
          bool inside = all(greaterThan(g, vec2(0.0))) && all(lessThan(g, vec2(1.0)));
          float sd = (inside ? gm.g * 2.0 - 1.0 : -1.0) - 0.16 + blot * 0.55 + grain * 0.06;
          vec2 c = abs(fract(vW.xz / 3.2 + 0.5) - 0.5) * 3.2;
          float j = min(c.x, c.y);
          vec3 sand = col * vec3(0.95, 0.965, 1.05) * (1.0 + 0.22 * blot + 0.34 * big);
          sand *= mix(vec3(1.0), vec3(0.86, 0.86, 0.90), smoothstep(0.55, 0.8, wide.b));
          Surf q = s; float t = 0.0;
          if (sd < 0.20 || j < 0.16) {
            s = tiled(${layer('sand')}, uv, ${size('sand')}, wide.b);
            sand *= s.c * 2.0 * (1.0 + 0.30 * micro) * mix(0.55, 1.0, s.ao);
          }
          if (sd > -0.20) {
            q = tiled(${layer('concrete')}, slabAt, ${size('concrete')}, 0.05);
            vec3 conc = uConcrete * (0.95 + 0.10 * rnd(slab + 5.0)) * (1.0 + 0.16 * blot + 0.28 * big) * q.c * 2.0 * (1.0 + 0.22 * micro) * mix(0.6, 1.0, q.ao);
            conc *= 1.0 - 0.16 * smoothstep(0.52, 0.75, wide.b);
            conc *= 1.0 - 0.62 * line(j, 0.009, a);
            conc *= 1.0 - 0.12 * smoothstep(0.05, 0.012, j);
            vec3 jn = c.x < c.y ? vec3(sign(fract(vW.x / 3.2 + 0.5) - 0.5), 0.0, 0.0) : vec3(0.0, 0.0, sign(fract(vW.z / 3.2 + 0.5) - 0.5));
            bump -= jn * 0.45 * line(abs(j - 0.014), 0.007, a);
            // areia sobe nas bordas e se junta nas emendas e nos pontos baixos
            t = smoothstep(-0.05, 0.05, sd + (q.h - 0.5) * 0.25);
            if (j < 0.16) t *= 1.0 - 0.38 * smoothstep(0.03, -0.03, j - 0.02 + blot * 0.16 + (q.h - 0.5) * 0.2);
            else t *= 1.0 - 0.25 * smoothstep(0.62, 0.80, wide.b + blot * 0.3);
            col = mix(sand * (1.0 - 0.22 * smoothstep(-0.25, 0.05, sd) * (1.0 - t)), conc, t);
            if (sd >= 0.20 && j >= 0.16) { col = mix(uSand * 0.9 * q.c * 2.0, conc, t); s = q; }
          } else col = sand;
          // poças rasas onde o piso é mais baixo: escuras, lisas e com o céu refletido; em volta o concreto fica úmido
          float low = uWet * step(0.2, sd) * (wide.b * 0.62 + wide.g * 0.38 + blot * 0.07 + 0.02 * smoothstep(0.10, 0.0, j)), damp = smoothstep(0.64, 0.72, low), pool = smoothstep(0.700, 0.710, low);
          col *= mix(vec3(1.0), vec3(0.62, 0.63, 0.66), damp); col *= 1.0 - 0.40 * pool;
          bump += (T * mix(s.n.x, q.n.x, t) + B * mix(s.n.y, q.n.y, t)) * 1.25; bump *= 1.0 - 0.97 * pool;
          if (inside) col *= mix(vec3(0.44, 0.43, 0.46), vec3(1.0), gm.r);
          gloss = t * mix(0.05 + 0.13 * uWet, 0.35, damp) + 1.05 * pool;
          relief = 0.0;
        } else if (kind == 5.0) {
          bool floorPaint = flatUp && vW.y < 0.1;
          s = tiled(${layer('concrete')}, floorPaint ? slabAt : uv, ${size('concrete')}, floorPaint ? 0.05 : wide.b);
          col *= (1.0 + 0.12 * blot + 0.2 * big) * mix(vec3(1.0), s.c * 2.0, 0.55) * mix(0.7, 1.0, s.ao) * (1.0 + 0.14 * micro);
          float gone = smoothstep(0.60, 0.68, fine.g * 0.8 + grain * 0.10 + (0.5 - s.h) * 0.9 + (0.5 - s.c.r) * 0.5 + 0.03);
          if (floorPaint) col = mix(col, uConcrete * s.c * 2.0 * 0.95, 0.7 * gone); // tinta gasta de pisar
          relief = 0.8;
        } else {
          float contact = flatUp ? 1.0 : smoothstep(-0.25, 0.75, vW.y);
          float wear = 0.5;
          if (kind == 1.0 || kind == 9.0) {
            float hug = 0.0, rim = 0.0;
            float ribs = 0.0; // caixa de carga: moldura de tábuas e travessa em diagonal, um dedo à frente do miolo
            if (kind == 9.0) {
              float fr = clamp(min(W, H) * 0.12, 0.05, 0.15), dg = flatUp ? 9.0 : abs(vEdge.x / W - vEdge.z / H) * min(W, H) * 0.7071 - fr * 0.42, m = min(e - fr, dg);
              ribs = 1.0 - smoothstep(-a, a, m);
              hug = smoothstep(0.045, 0.0, m) * (1.0 - ribs); rim = line(abs(m), 0.006, a);
            }
            // Madeira: tábuas de uns 18 cm ao longo do lado maior, cada uma tirada de um ponto da textura
            bool lying = W >= H - (kind == 9.0 ? 0.01 : 0.0); // caixa quadrada não muda de sentido no meio da face
            float along = lying ? vEdge.x : vEdge.z, over = lying ? vEdge.z : vEdge.x, span = min(W, H);
            float count = max(1.0, floor(span / 0.18 + 0.5)), pw = span / count, plank = floor(over / pw), inPlank = over - plank * pw;
            float tone = rnd(vec2(plank + 3.0, floor(seed * 91.0))), tone2 = rnd(vec2(plank + 17.0, floor(seed * 57.0)));
            float flip = tone2 < 0.5 ? -1.0 : 1.0;
            vec2 dx = (lying ? gX : gX.yx) / ${size('wood')} * 0.85, dy = (lying ? gY : gY.yx) / ${size('wood')} * 0.85;
            dx.x *= flip; dy.x *= flip;
            s = one(${layer('wood')}, vec2(along * flip, over) / ${size('wood')} + vec2(tone * 7.3 + seed, tone2 * 5.7 + seed * 3.0), dx, dy);
            s.n.x *= flip;
            if (!lying) s.n = s.n.yx;
            col *= (0.84 + 0.30 * tone) * mix(vec3(1.0), vec3(1.04, 0.98, 0.90), tone2);
            col *= s.c * 2.0 * mix(0.45, 1.0, s.ao) * (1.0 + 0.12 * micro);
            float lum = dot(col, vec3(0.3, 0.5, 0.2));
            col = mix(col, vec3(lum) * vec3(1.02, 0.99, 0.95), smoothstep(0.5, 0.85, wide.g + 0.3 * grain) * 0.22); // cinza de sol
            float gap = min(inPlank, pw - inPlank);
            vec3 across = lying ? B : T;
            if (count > 1.0) {
              col *= 1.0 - (1.0 - (1.0 - 0.82 * line(gap, 0.0035, a)) * (1.0 - 0.22 * smoothstep(0.022, 0.0, gap))) * (1.0 - ribs);
              bump += (1.0 - ribs) * across * (inPlank < pw * 0.5 ? -1.0 : 1.0) * 0.55 * line(abs(gap - 0.007), 0.004, a);
            }
            // pregos: cabeça de aço num furinho, com ferrugem escorrida
            float end = min(along, max(W, H) - along);
            if (kind == 9.0) col *= mix(0.80, 1.22, ribs) * (1.0 - 0.5 * hug) * (1.0 - 0.6 * rim);
            vec2 nail = kind == 9.0 ? vec2(e - 0.05, 0.5) : count > 1.0 ? vec2(end - 0.17, abs(inPlank - pw * 0.5) - pw * 0.22) : vec2(end - min(0.05, span * 0.5), over - span * 0.5);
            float nd = length(nail), head = line(nd, 0.0045, a);
            col *= 1.0 - 0.35 * smoothstep(0.016, 0.005, nd);
            col = mix(col, vec3(0.20, 0.17, 0.15), head); gloss = 0.05 + 0.5 * head;
            wear = s.h; relief = 1.15 * (1.0 - head);
          } else if (kind == 2.0) {
            s = tiled(${layer('plaster')}, uv, ${size('plaster')}, wide.b);
            float raised = (s.h - 0.5) * 0.10 + (s.c.r - 0.5) * 0.25;
            float off = fine.g * 0.5 + wide.b * 0.5 + grain * 0.05 + raised, broken = smoothstep(0.862, 0.870, off);
            col *= (1.0 + 0.10 * blot + 0.22 * big) * s.c * 2.0 * mix(0.6, 1.0, s.ao) * (1.0 + 0.16 * micro);
            float drip = texture2D(tNoise, vec2(uv.y * 0.035 + seed, uv.x * 0.11)).a; // escorridos
            col *= 1.0 - vec3(0.24, 0.23, 0.20) * smoothstep(0.52, 0.85, drip) * smoothstep(1.7, 0.0, vEdge.w);
            // tinta descascando em volta do buraco e massa clara na beirada
            col = mix(col, uConcrete * vec3(1.12, 1.06, 0.96) * s.c * 2.0, 0.75 * smoothstep(0.838, 0.846, off));
            if (off > 0.855) {
              Surf b = one(${layer('brick')}, uv / ${size('brick')}, gX / ${size('brick')} * 0.85, gY / ${size('brick')} * 0.85);
              // a beirada do reboco faz sombra no tijolo: olha o ruído um pouco na direção do sol
              vec2 to = vec2(dot(uSunDir, T), dot(uSunDir, B)) * 0.022;
              vec2 p2 = uv + to;
              float off2 = texture2D(tNoise, p2 * 0.31 + seed).g * 0.5 + texture2D(tNoise, p2.yx * 0.043 + seed * 0.7).b * 0.5 + raised + grain * 0.05;
              float lip = 1.0 - 0.55 * (1.0 - smoothstep(0.857, 0.873, off2));
              lip *= mix(0.62, 1.0, smoothstep(0.867, 0.902, off));
              col = mix(col, b.c * 1.15 * mix(0.45, 1.0, b.ao) * lip * (1.0 + 0.2 * micro), broken);
              s.n = mix(s.n, b.n, broken);
            }
            float j = abs(fract(uv.x / 4.0) - 0.5) * 4.0; // juntas a cada 4 m
            if (W > 5.0) { col *= (1.0 - 0.62 * line(j, 0.008, a)) * (1.0 - 0.10 * smoothstep(0.06, 0.01, j)); bump += T * (fract(uv.x / 4.0) < 0.5 ? 1.0 : -1.0) * line(abs(j - 0.013), 0.006, a) * 0.6; }
            float dirt = smoothstep(0.85, 0.0, vW.y - blot * 0.7 - (0.5 - s.h) * 0.5);
            col = mix(col, vec3(0.17, 0.13, 0.085) * (0.7 + 0.6 * s.c.r), 0.45 * dirt);
            float splash = smoothstep(0.30, 0.02, vW.y + grain * 0.22 + blot * 0.15); // terra respingada
            col = mix(col, uSand * 0.62 * s.c * 2.0, 0.55 * splash);
            wear = s.h; relief = 1.2;
          } else if (kind == 3.0 || kind == 6.0 || kind == 7.0) {
            s = tiled(${layer('metal')}, uv + seed * 5.0, ${size('metal')}, wide.b);
            float wave = 0.0;
            if (kind != 7.0) {
              float pitch = kind == 3.0 ? 0.28 : 0.45, u = flatUp && kind == 6.0 ? (abs(vN.x) > 0.05 ? uv.y : uv.x) : uv.x, ph = abs(fract(u / pitch) - 0.5) * 2.0;
              float side = fract(u / pitch) < 0.5 ? -1.0 : 1.0, fade = clamp(pitch * 0.25 / a, 0.0, 1.0);
              bool door = kind == 3.0 && !flatUp && W < 3.0; // ponta do contêiner
              if (!door) {
                wave = smoothstep(0.5, 0.7, ph) * fade;
                bump += (flatUp && abs(vN.x) > 0.05 ? B : T) * side * (smoothstep(0.30, 0.36, ph) - smoothstep(0.62, 0.68, ph)) * 0.95 * fade;
                col *= 1.0 - 0.16 * wave - 0.22 * fade * smoothstep(0.10, 0.0, abs(ph - 0.70)); // canto de dentro da dobra
                col *= 1.0 + 0.20 * fade * smoothstep(0.05, 0.0, abs(ph - 0.31)); // dobra de fora gasta
              } else col *= 1.0 - 0.7 * line(abs(vEdge.x - W * 0.5), 0.012, a);
            }
            col *= (1.0 + 0.14 * blot + 0.28 * big) * s.c * 2.0 * (1.0 + 0.10 * micro);
            float drip = texture2D(tNoise, vec2(uv.y * 0.06 + seed, uv.x * 0.07)).a;
            gloss = kind == 6.0 ? 0.34 : 0.55;
            if (kind != 6.0) {
              col = mix(col, col * vec3(0.62, 0.52, 0.48), 0.75 * smoothstep(0.50, 0.85, drip) * smoothstep(1.9, 0.0, vEdge.w));
              // ferrugem: miolo escuro e áspero, beirada laranja, mais perto do chão, das quinas e dos vãos
              float r = fine.g * 0.82 + 0.10 * wide.b + 0.24 * (1.0 - contact) + 0.13 * smoothstep(0.10, 0.0, e) + 0.05 * wave + grain * 0.16 + (0.5 - s.c.r) * 0.7;
              float rust = smoothstep(0.78, 0.84, r);
              vec3 ox = mix(vec3(0.24, 0.10, 0.042), vec3(0.11, 0.052, 0.034), smoothstep(0.81, 0.92, r)) * (0.65 + 0.9 * fine.r) * (1.0 + 0.8 * micro);
              col = mix(col, ox, 0.9 * rust);
              bump += (T * grain + B * (fine.a - 0.5)) * 0.35 * rust * smoothstep(0.02, 0.004, a);
              gloss *= 1.0 - 0.92 * rust;
            } else { col = mix(col, vec3(0.62, 0.66, 0.68), 0.16); // galpões: chapa pintada, com poeira escorrida do alto e barro embaixo
              col *= 1.0 - vec3(0.20, 0.21, 0.23) * smoothstep(0.50, 0.85, drip) * smoothstep(2.4, 0.0, vEdge.w);
              col = mix(col, col * vec3(0.80, 0.75, 0.68), 0.6 * smoothstep(0.9, 0.0, vEdge.z + blot * 0.5));
            }
            wear = 0.75 - 0.5 * s.c.r;
          } else if (kind == 11.0 && flatUp) { // calçada de pedra clara, em fiadas desencontradas
            float row = floor(uv.y / 0.5), off = rnd(vec2(row, 3.0)) * 0.8, bx = (uv.x + off) / 0.8, stone = floor(bx);
            vec2 q = vec2(abs(fract(bx) - 0.5) * 0.8, abs(fract(uv.y / 0.5) - 0.5) * 0.5); float j = min(0.4 - q.x, 0.25 - q.y), tn = rnd(vec2(stone, row + 17.0));
            s = tiled(${layer('concrete')}, uv + tn * 5.0, ${size('concrete')}, wide.b); s.n *= 0.55; col *= (1.0 + 0.08 * blot + 0.12 * big) * mix(vec3(1.0), s.c * 2.0, 0.55) * mix(0.8, 1.0, s.ao) * (1.0 + 0.15 * micro); wear = s.h;
            col *= (0.93 + 0.13 * tn) * (1.0 - 0.30 * line(j, 0.010, a)) * (1.0 - 0.07 * smoothstep(0.06, 0.01, j));
          } else if (kind >= 11.0) { // cal: reboco pintado de branco
            s = tiled(${layer('plaster')}, uv + seed * 7.0, ${size('plaster')}, wide.b); s.n *= 0.6; col *= (1.0 + 0.06 * blot + 0.08 * big) * mix(vec3(1.0), s.c * 2.0, 0.4) * mix(0.85, 1.0, s.ao) * (1.0 + 0.12 * micro); wear = s.h;
            float drip = texture2D(tNoise, vec2(uv.y * 0.035 + seed, uv.x * 0.11)).a;
            col *= 1.0 - 0.07 * smoothstep(0.55, 0.85, drip) * smoothstep(1.4, 0.0, vEdge.w);
          } else {
            s = tiled(${layer('concrete')}, uv + seed * 7.0, ${size('concrete')}, wide.b);
            if (kind == 10.0) { s.c = mix(vec3(0.5), s.c, 0.22); s.n *= 0.15; s.ao = 0.95; } // papelão: liso, sem rachadura de concreto
            col *= (1.0 + 0.16 * blot + 0.22 * big) * s.c * 2.0 * mix(0.6, 1.0, s.ao) * (1.0 + 0.2 * micro);
            if (kind == 10.0) { // encomenda: fita no meio e etiqueta
              float tape = abs((flatUp && W < H ? vEdge.z - H * 0.5 : vEdge.x - W * 0.5)) - 0.03;
              if (flatUp || vEdge.w < min(H * 0.22, 0.14)) col = mix(col, vec3(0.62, 0.50, 0.32), 0.7 * (1.0 - smoothstep(-a, a, tape)));
              vec2 lb = abs(vec2(vEdge.y - W * 0.24, vEdge.z - H * 0.42)) - vec2(W * 0.13, H * 0.15); float lab = flatUp || W < 0.35 ? 1.0 : max(lb.x, lb.y);
              float bars = step(0.45, fract(vEdge.y * 55.0)) * step(lb.y, -H * 0.17 + 0.0) * smoothstep(0.012, 0.004, a);
              col = mix(col, vec3(0.70, 0.69, 0.64) * (1.0 - 0.75 * bars), 1.0 - smoothstep(-a, a, lab));
            }
            col = mix(col, vec3(0.16, 0.125, 0.085), 0.34 * smoothstep(0.45, 0.0, vW.y - blot * 0.5) * (flatUp ? 0.0 : 1.0));
            wear = s.h;
          }
          // Quina: chanfro irregular que pega luz, lascado em alguns pontos, e leve sujeira logo depois
          if (kind != 6.0 && kind != 11.0) {
            float bw = 0.010 + 0.014 * smoothstep(0.45, 0.75, fine.g + (0.5 - wear) * 0.6), near = 1.0 - smoothstep(bw - min(a, bw), bw + a, e), k = near * min(1.0, 1.6 * bw / a);
            vec3 out3 = e == vEdge.x ? -T : e == vEdge.y ? T : e == vEdge.z ? -B : B;
            bump += out3 * 0.7 * k;
            col *= 1.0 + k * (0.14 + 0.45 * smoothstep(0.45, 0.7, fine.g));
            col *= 1.0 - 0.14 * smoothstep(0.10, 0.02, e) * (1.0 - k);
          }
          col *= mix(vec3(0.60, 0.57, 0.57), vec3(1.0), contact);
        }
        if (relief > 0.0) bump += (T * s.n.x + B * s.n.y) * relief;
        diffuseColor.rgb = max(col, vec3(0.0));
      }`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      normal = normalize(normal + mat3(viewMatrix) * bump);`)
      .replace('#include <shadowmap_pars_fragment>', SHADOW_FN(true))
      .replace('#include <lights_fragment_begin>', SHADOW_CALL)
      .replace('#include <opaque_fragment>', `if (gloss > 0.01) {
        vec3 V = normalize(vViewPosition), wn = normal * mat3(viewMatrix), wv = V * mat3(viewMatrix), R = reflect(-wv, wn);
        float F = 0.05 + 0.95 * pow(1.0 - max(abs(dot(V, normal)), 0.3), 5.0) * 2.0, nh = max(dot(wn, normalize(wv + uSunDir)), 0.0);
        vec3 env = R.y > 0.0 ? mix(uLow * 1.25, uHigh * vec3(0.92, 1.08, 1.28), 1.0 - exp(-R.y * 4.2)) : uSand * 0.8;
        env = mix(uSand * 0.8, env, smoothstep(-0.25, 0.2, R.y));
        outgoingLight += gloss * (env * F * 0.9 + vec3(1.0, 0.88, 0.70) * gSun * (0.9 * pow(nh, 70.0) + 0.10 * pow(nh, 9.0)));
      }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'hp-mapa-alto';
  return m;
}


// ---------- Céu e fundo ----------
/** Degradê com névoa e nuvens suaves. As nuvens são calculadas uma vez numa textura; por pixel é só uma leitura. */
function buildSky(sunDir) {
  const W = 768, H = 192, d = new Uint8Array(W * H), top = SKY_TOP;
  for (let k = 0; k < H; k++) for (let i = 0; i < W; i++) {
    const az = i / W * Math.PI * 2, el = (k + 0.5) / H * top, y = Math.sin(el), l = Math.cos(el) / (y + 0.16);
    const x = Math.cos(az) * l * 1.15 + 40, z = Math.sin(az) * l * 1.9 + 40; // camada plana: diminui e se junta no horizonte
    const v = fbm(x, z, 4096, 5, 51) + 0.35 * (fbm(x * 0.45, z * 0.45, 4096, 2, 77) - 0.5);
    const c = Math.max(0, Math.min(1, (v - 0.53) / 0.24));
    d[k * W + i] = 255 * smooth(c) * Math.min(1, el / 0.12);
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RedFormat);
  t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  const s = new THREE.Mesh(new THREE.SphereGeometry(125, 24, 16), skyMaterial(t, sunDir, false));
  s.name = 'ceu'; s.renderOrder = 10; s.frustumCulled = false; s.raycast = () => {}; // depois do cenário: só pinta o que sobrou
  return s;
}
const SKY_TOP = 1.5; // elevação (rad) do alto da textura de nuvens
/** rich: a textura do Alto traz também a luz do sol em cada nuvem (canal g). */
function skyMaterial(t, sunDir, rich) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { tCloud: { value: t }, uLow: { value: new THREE.Color(PALETTE.horizon) }, uHigh: { value: new THREE.Color(PALETTE.sky) }, uSun: { value: sunDir } },
    vertexShader: 'varying vec3 p; varying vec2 vUv2; void main(){ p = position; vUv2 = uv; vec4 q = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position = vec4(q.xy, q.w * 0.999999, q.w); }', // gira com a câmera, mas não se afasta dela: nunca passa do alcance do desenho
    fragmentShader: `uniform sampler2D tCloud; uniform vec3 uLow, uHigh, uSun; varying vec3 p; varying vec2 vUv2;
      void main(){
        vec3 n = normalize(p); float h = max(n.y, 0.0), s = max(dot(n, uSun), 0.0);
        vec3 c = mix(uLow * 1.25, uHigh * vec3(0.92, 1.08, 1.28), 1.0 - exp(-h * 4.2));
        c = mix(c, uHigh * vec3(0.55, 0.72, 0.92), smoothstep(0.35, 1.0, h) * 0.6);
        c += vec3(1.0, 0.82, 0.55) * (0.16 * pow(s, 6.0) + 1.6 * smoothstep(0.9993, 0.9997, s));
        vec2 q = texture2D(tCloud, vec2(vUv2.x, asin(h) / ${SKY_TOP.toFixed(1)})).rg; float k = q.r;
        ${rich ? 'c = mix(c, mix(vec3(0.80, 0.86, 0.96), vec3(1.72, 1.62, 1.48), q.g) * (1.0 + 0.35 * pow(s, 8.0)), k * 0.92);'
    : 'c = mix(c, vec3(1.42, 1.38, 1.32) - 0.22 * smoothstep(0.4, 1.0, k), k * 0.8);'}
        c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 200.0; // sem faixas no degradê
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Colinas além do muro: luz e névoa já gravadas na cor. */
function buildBackdrop(sunDir) {
  const pos = [], col = [], c = new THREE.Color(), haze = new THREE.Color(PALETTE.horizon).multiplyScalar(1.05);
  const n = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
  const shade = (color, light, dist) => { c.set(color).multiplyScalar(light).lerp(haze, Math.min(0.6, Math.max(0, (dist - 40) / 125))); return [c.r, c.g, c.b]; };
  // Terreno em anéis: uma crista próxima e outra distante
  const SEG = 96, R = [40, 60, 72, 84, 94, 106, 118], wave = (t, s) => 0.5 + 0.25 * Math.sin(t * 3 + s) + 0.17 * Math.sin(t * 7 + s * 2.3) + 0.08 * Math.sin(t * 17 + s * 4.1);
  const height = (r, t) => r <= 60 ? -0.3 : r === 72 ? 2.5 * wave(t, 1) : r === 84 ? 4 + 6 * wave(t, 2) : r === 94 ? 3 : r === 106 ? 8 + 6 * wave(t, 4) : 10 + 13 * wave(t, 5.2);
  const P = R.map((r) => Array.from({ length: SEG + 1 }, (_, i) => { const t = (i % SEG) / SEG * Math.PI * 2; return new THREE.Vector3(Math.cos(t) * r, height(r, t), Math.sin(t) * r); }));
  const vcol = P.map((ring, k) => ring.map((p, i) => {
    const q = P[Math.min(k + 1, R.length - 1)][i], o = P[Math.max(k - 1, 0)][i], l = ring[(i + SEG - 1) % SEG], r = ring[(i + 1) % SEG];
    n.crossVectors(A.subVectors(q, o), B.subVectors(r, l)).normalize(); if (n.y < 0) n.negate();
    return shade(k < 2 ? 0x9c8c62 : i % 5 < 2 ? 0x6f7a4c : 0x7c7d50, 0.45 + 0.65 * Math.max(0, n.dot(sunDir)), R[k]);
  }));
  for (let k = 0; k < R.length - 1; k++) for (let i = 0; i < SEG; i++) for (const [a, b] of [[k, i], [k, i + 1], [k + 1, i + 1], [k, i], [k + 1, i + 1], [k + 1, i]]) { pos.push(...P[a][b].toArray()); col.push(...vcol[a][b]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  m.name = 'fundo'; m.raycast = () => {};
  return m;
}

/** Árvores além do muro: placas viradas para o campo, com copas desenhadas uma vez numa textura. */
function buildTrees() {
  const N = 192, KINDS = 4, W = N * KINDS, d = new Uint8Array(W * N * 4), c = new THREE.Color(), dark = new THREE.Color(0x2f3b22), light = new THREE.Color(0x8d9a55), haze = new THREE.Color(PALETTE.horizon), srgb = [0, 0, 0];
  let s = 0;
  const rand = () => hash(++s, 5, 9);
  for (let k = 0; k < KINDS; k++) {
    // tufos da copa, de trás para a frente
    const tufts = Array.from({ length: 26 }, (_, i) => { const a = rand() * 6.283, l = Math.sqrt(rand()) * 0.3; return [0.5 + Math.cos(a) * l * (1 + 0.1 * k), 0.6 + Math.sin(a) * l * 0.85, 0.075 + rand() * 0.075, i / 26]; });
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N, v = (y + 0.5) / N, o = (y * W + k * N + x) * 4;
      if (Math.hypot(u - 0.5, v - 0.58) > 0.5 && v > 0.1) continue; // canto sempre vazio
      const leaf = (valueNoise(u * 40, v * 40, 40, 40, 60 + k) + valueNoise(u * 84, v * 84, 84, 84, 80 + k)) / 2, clump = valueNoise(u * 17, v * 17, 17, 17, 70 + k);
      let shade = -1;
      for (const [cx, cy, r, z] of tufts) {
        const e = r * (0.72 + 0.4 * leaf + 0.3 * clump);
        if ((u - cx) * (u - cx) + (v - cy) * (v - cy) < e * e) shade = 0.16 + 0.24 * z + 0.34 * ((v - cy) / r * 0.7 - (u - cx) / r * 0.25 + 0.4) + 0.42 * (v - 0.45) + 0.55 * (leaf - 0.5);
      }
      const trunk = Math.abs(u - 0.5 - 0.02 * Math.sin(v * 9 + k)) < 0.017 - v * 0.012 && v < 0.5;
      const t = Math.max(0, Math.min(1, shade < 0 ? 0.1 : shade));
      c.copy(dark).lerp(light, t);
      if (trunk && shade < 0) c.set(0x54483a);
      c.lerp(haze, 0.09).convertLinearToSRGB().toArray(srgb);
      for (let i = 0; i < 3; i++) d[o + i] = srgb[i] * 255;
      d[o + 3] = shade >= 0 || trunk ? 255 : 0;
    }
  }
  const map = new THREE.DataTexture(d, W, N, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace; map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.needsUpdate = true;
  const pos = [], uv = [], idx = [];
  for (const [cx, cz, count] of [[50, 1, 5], [48, 24, 5], [47, -25, 5], [18, -46, 6], [-17, -44, 6], [-40, -34, 5], [4, 44, 6], [30, 42, 5], [-38, 38, 4], [-46, 6, 5]]) for (let q = 0; q < count; q++) {
    const along = (q - (count - 1) / 2) * 3.4 + (rand() - 0.5) * 2, l0 = Math.hypot(cx, cz), deep = 1 + (rand() - 0.5) * 0.14;
    const x = cx * deep - cz / l0 * along, z = cz * deep + cx / l0 * along, l = Math.hypot(x, z), h = 7.5 + rand() * 3.2, w = h * 0.5, ux = -z / l * w, uz = x / l * w, k = Math.floor(rand() * KINDS), n = pos.length / 3;
    pos.push(x - ux, -0.4, z - uz, x + ux, -0.4, z + uz, x + ux, h, z + uz, x - ux, h, z - uz);
    uv.push(k / KINDS, 0, (k + 1) / KINDS, 0, (k + 1) / KINDS, 1, k / KINDS, 1);
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide }));
  m.name = 'arvores'; m.raycast = () => {};
  return m;
}
