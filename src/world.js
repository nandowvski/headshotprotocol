// Mundo: malha única do cenário, luz, céu, sombra estática, colisão e tiro contra o cenário.
//
// moveBody integra position += velocity * dt; quem chama aplica a gravidade em velocity.y antes.
// O corpo é um cilindro em pé (círculo contra caixa em XZ). Ao subir degrau, a altura muda aos
// poucos conforme o corpo se aproxima da borda, sem salto na câmera.
import * as THREE from 'three';
import { PALETTE } from './look.js';
import { solids as MAP, floors, decals, bots as BOTS, spawn as SPAWN, menuCamera as MENU, capTop } from './map.js';

const CELL = 2, G0X = -44, G0Z = -44, GN = 44; // grade de 44 x 44 células de 2 m
const AIR_STEP = 0.1;    // folga para o pé que raspa na borda da caixa durante o pulo
const MAX_MOVE = 0.1;    // deslocamento máximo por subpasso
const LEDGE_RISE = 4;    // m/s ao completar a subida numa borda

export function createWorld({ scene, renderer }) {
  // ---------- Colisores ----------
  const list = MAP.map((s, id) => ({
    id, x0: s.x0, x1: s.x1, y0: s.y0, z0: s.z0, z1: s.z1,
    y1: s.y1, my1: s.cap ? capTop : s.y1, // my1: topo para o movimento (paredes altas seguem até o céu)
    axis: s.axis === 'x' ? 1 : s.axis === 'z' ? 2 : 0, h0: s.h0, h1: s.h1,
    slope: s.axis ? (s.h1 - s.h0) / (s.axis === 'x' ? s.x1 - s.x0 : s.z1 - s.z0) : 0,
    surface: s.surface, move: s.move, ray: s.ray, stamp: 0,
  }));
  const moveCells = [], rayCells = [];
  for (let i = 0; i < GN * GN; i++) { moveCells.push([]); rayCells.push([]); }
  const cellOf = (v, o) => { const c = Math.floor((v - o) / CELL); return c < 0 ? 0 : c >= GN ? GN - 1 : c; };
  for (const b of list) {
    for (let k = cellOf(b.z0 - 1e-4, G0Z); k <= cellOf(b.z1 + 1e-4, G0Z); k++) for (let i = cellOf(b.x0 - 1e-4, G0X); i <= cellOf(b.x1 + 1e-4, G0X); i++) {
      if (b.move) moveCells[k * GN + i].push(b);
      if (b.ray) rayCells[k * GN + i].push(b);
    }
  }
  const colliders = list.filter((b) => b.move && !b.axis).map((b) => ({ min: new THREE.Vector3(b.x0, b.y0, b.z0), max: new THREE.Vector3(b.x1, b.my1, b.z1), surface: b.surface }));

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
  let centerB = null; // sólido que segura o centro do corpo
  function centerSupport(x, z, limit) {
    let best = 0; centerB = null;
    for (let i = 0; i < nearN; i++) {
      const b = near[i];
      if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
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
      const cx = clamp(x, b.x0, b.x1), cz = clamp(z, b.z0, b.z1);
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
    if (flat - center > stepNow + 1e-3) { sup.y = flat; sup.body = flatB; } else { sup.y = Math.max(curve, center); sup.body = sup.y > 1e-4 ? curveB : null; }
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
      const dx = x - clamp(x, b.x0, b.x1), dz = z - clamp(z, b.z0, b.z1);
      if (dx * dx + dz * dz < (r - 0.01) * (r - 0.01)) low = b.y0;
    }
    return low;
  }

  const result = { onGround: false, surface: 'concrete', hitWall: false, hitCeiling: false, groundNormal: new THREE.Vector3(0, 1, 0) };
  const DEFAULTS = { radius: 0.36, height: 1.8, stepHeight: 0.4 };

  /** Move o corpo. `wasOnGround` é opcional; sem ele, o mundo descobre pelo apoio atual. Devolve um objeto reutilizado. */
  function moveBody(p, v, dt, opts = DEFAULTS) {
    const r = opts.radius ?? 0.36, height = opts.height ?? 1.8, step = opts.stepHeight ?? 0.4;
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
          const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1);
          const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
          if (d2 >= r * r || topAt(b, cx, cz) <= limit) continue;
          if (d2 > 1e-10) {
            const d = Math.sqrt(d2);
            if (r - d > pen) { pen = r - d; nx = dx / d; nz = dz / d; }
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
      const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1), dx = p.x - cx, dz = p.z - cz;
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

  function raycast(origin, dir, maxDist, out) {
    const rx = Q.rx = origin.x, ry = Q.ry = origin.y, rz = Q.rz = origin.z, dx = Q.dx = dir.x, dy = Q.dy = dir.y, dz = Q.dz = dir.z;
    Q.tBest = maxDist; hitB = null;
    let floorHit = false;
    if (dy < 0 && ry >= 0) {
      const t = -ry / dy;
      if (t < Q.tBest && Math.abs(rx + dx * t) <= 44 && Math.abs(rz + dz * t) <= 44) { Q.tBest = t; floorHit = true; Q.nX = Q.nZ = 0; Q.nY = 1; }
    }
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
        for (let j = 0; j < c.length; j++) { const b = c[j]; if (b.stamp !== stamp) { b.stamp = stamp; rayBox(b); } }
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
      out.surface = hitB ? hitB.surface : floorSurface(out.point.x, out.point.z);
    }
    return true;
  }

  // ---------- Visual ----------
  const group = new THREE.Group();
  group.name = 'mundo';
  const map = new THREE.Mesh(buildGeometry(), mapMaterial());
  map.name = 'cenario';
  map.castShadow = map.receiveShadow = true;
  const sky = buildSky(), clouds = buildClouds();
  group.add(map, sky, clouds);

  const hemi = new THREE.HemisphereLight(0xfafaff, 0xfff0dc, 2.4);
  const sun = new THREE.DirectionalLight(0xfff2d8, 2.1);
  sun.position.set(-22, 50, 26); // o alvo é a origem
  // Sombra projetada ao longo do sol sobre o plano do chão: os texels ficam alinhados às paredes,
  // então as bordas saem retas e nenhum texel cai fora do mapa.
  const sc = sun.shadow.camera;
  {
    const S = sun.position, l = S.length(), near = 12, far = 105, hx = 30, hz = 22;
    const view = new THREE.Matrix4().lookAt(S, sun.target.position, sc.up).setPosition(S); // mundo da câmera de sombra
    const dk = 2 / (far - near);
    const ground = new THREE.Matrix4().set(
      1 / hx, -S.x / S.y / hx, 0, 0,
      0, S.z / S.y / hz, -1 / hz, 0,
      -S.x / l * dk, -S.y / l * dk, -S.z / l * dk, l * dk - 1 - near * dk,
      0, 0, 0, 1);
    sc.near = near; sc.far = far;
    sc.updateProjectionMatrix = () => { sc.projectionMatrix.multiplyMatrices(ground, view); sc.projectionMatrixInverse.copy(sc.projectionMatrix).invert(); };
    sc.updateProjectionMatrix();
  }
  sun.shadow.bias = -0.0016; sun.shadow.normalBias = 0.05;
  group.add(hemi, sun, sun.target);
  group.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  scene.add(group);
  group.updateMatrixWorld(true);

  function setQuality(q) {
    sun.castShadow = q.shadows;
    if (q.shadows && sun.shadow.mapSize.x !== q.shadowSize) {
      sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      sun.shadow.map?.dispose(); sun.shadow.map = null;
    }
    if (renderer?.shadowMap) renderer.shadowMap.needsUpdate = true;
  }
  setQuality({ shadows: true, shadowSize: 1024 });

  return {
    colliders, moveBody, canStand, raycast, setQuality, sun, group,
    spawn: { position: new THREE.Vector3(SPAWN.x, SPAWN.y, SPAWN.z), yaw: SPAWN.yaw },
    bots: BOTS.map((b) => ({ position: new THREE.Vector3(b.x, 0, b.z), yaw: b.yaw, ...(b.route && { route: b.route }) })),
    menuCamera: { position: new THREE.Vector3(...MENU.position), target: new THREE.Vector3(...MENU.target) },
  };
}

// ---------- Construção da malha ----------
const FAR = 1000; // distância falsa: borda sem traço de nanquim

function buildGeometry() {
  const pos = [], nor = [], col = [], edge = [], kind = [];
  const c = new THREE.Color();
  // Polígono convexo anti-horário; e = distâncias (esquerda, direita, baixo, cima) por vértice.
  function poly(pts, n, color, edges, k) {
    c.set(color);
    for (let i = 1; i < pts.length - 1; i++) for (const j of [0, i, i + 1]) {
      pos.push(...pts[j]); nor.push(...n); col.push(c.r, c.g, c.b);
      edge.push(...(edges ? edges[j] : [FAR, FAR, FAR, FAR])); kind.push(k);
    }
  }
  // Uma face encostada por inteiro noutro sólido não precisa existir.
  const drawn = MAP.filter((s) => s.draw);
  const eq = (a, b) => Math.abs(a - b) < 1e-6;
  function hidden(s, ax, side) {
    if (s.axis) return false;
    const lo = { x: s.x0, y: s.y0, z: s.z0 }, hi = { x: s.x1, y: s.y1, z: s.z1 };
    return drawn.some((o) => {
      if (o === s || o.axis) return false;
      const a = { x: o.x0, y: o.y0, z: o.z0 }, b = { x: o.x1, y: o.y1, z: o.z1 };
      if (!eq(side > 0 ? hi[ax] : lo[ax], side > 0 ? a[ax] : b[ax])) return false;
      return ['x', 'y', 'z'].every((q) => q === ax || (a[q] <= lo[q] + 1e-6 && b[q] >= hi[q] - 1e-6));
    });
  }
  for (const s of drawn) {
    const top = (x, z) => s.axis === 'x' ? s.h0 + (s.h1 - s.h0) * (x - s.x0) / (s.x1 - s.x0) : s.axis === 'z' ? s.h0 + (s.h1 - s.h0) * (z - s.z0) / (s.z1 - s.z0) : s.y1;
    const W = s.x1 - s.x0, D = s.z1 - s.z0;
    // topo
    if (!hidden(s, 'y', 1)) {
      const q = [[s.x0, s.z1], [s.x1, s.z1], [s.x1, s.z0], [s.x0, s.z0]];
      const sl = s.axis ? (s.h1 - s.h0) / (s.axis === 'x' ? W : D) : 0, l = Math.hypot(1, sl);
      poly(q.map(([x, z]) => [x, top(x, z), z]), [s.axis === 'x' ? -sl / l : 0, 1 / l, s.axis === 'z' ? -sl / l : 0], s.top ?? s.color, q.map(([x, z]) => [x - s.x0, s.x1 - x, s.z1 - z, z - s.z0]), s.kind === 2 ? 0 : s.kind);
    }
    if (s.y0 > 0 && !hidden(s, 'y', -1)) {
      const q = [[s.x0, s.z0], [s.x1, s.z0], [s.x1, s.z1], [s.x0, s.z1]];
      poly(q.map(([x, z]) => [x, s.y0, z]), [0, -1, 0], s.color, q.map(([x, z]) => [x - s.x0, s.x1 - x, z - s.z0, s.z1 - z]), s.kind === 2 ? 0 : s.kind);
    }
    // lados: a -> b da esquerda para a direita de quem olha
    const sides = [['x', 1, [s.x1, s.z1], [s.x1, s.z0], [1, 0, 0]], ['x', -1, [s.x0, s.z0], [s.x0, s.z1], [-1, 0, 0]], ['z', 1, [s.x0, s.z1], [s.x1, s.z1], [0, 0, 1]], ['z', -1, [s.x1, s.z0], [s.x0, s.z0], [0, 0, -1]]];
    for (const [ax, side, a, b, n] of sides) {
      if (hidden(s, ax, side)) continue;
      const len = Math.hypot(a[0] - b[0], a[1] - b[1]), ta = top(...a), tb = top(...b);
      const bottom = s.y0 > 0 ? 0 : 0.0;
      let y = s.y0;
      const bands = s.axis || !s.bands ? [[null, s.color]] : s.bands;
      for (const [yb, color] of bands) {
        const ya = yb ?? ta, yc = yb ?? tb;
        const pts = [], ed = [];
        const add = (p, yy, u, t) => { pts.push([p[0], yy, p[1]]); ed.push([u, len - u, yy - s.y0 + bottom, t - yy]); };
        add(a, y, 0, ta); add(b, y, len, tb);
        if (yc - y > 1e-6) add(b, yc, len, tb);
        if (ya - y > 1e-6) add(a, ya, 0, ta);
        if (pts.length > 2) poly(pts, n, color, ed, s.kind);
        y = yb;
      }
    }
  }
  // Piso: divide em células pelas bordas das pinturas, então nada fica sobreposto.
  const uniq = (a) => [...new Set(a)].sort((p, q) => p - q);
  const xs = uniq(floors.flatMap((f) => [f.x0, f.x1])), zs = uniq(floors.flatMap((f) => [f.z0, f.z1]));
  const at = (i, k) => { const x = (xs[i] + xs[i + 1]) / 2, z = (zs[k] + zs[k + 1]) / 2; let r = 0; for (const f of floors) if (x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1) r = f.color; return r; };
  const used = new Set();
  for (let k = 0; k < zs.length - 1; k++) for (let i = 0; i < xs.length - 1; i++) {
    if (used.has(k * 1000 + i)) continue;
    const color = at(i, k);
    let i1 = i + 1, k1 = k + 1;
    while (i1 < xs.length - 1 && at(i1, k) === color && !used.has(k * 1000 + i1)) i1++;
    grow: while (k1 < zs.length - 1) { for (let j = i; j < i1; j++) if (at(j, k1) !== color || used.has(k1 * 1000 + j)) break grow; k1++; }
    for (let q = k; q < k1; q++) for (let j = i; j < i1; j++) used.add(q * 1000 + j);
    poly([[xs[i], 0, zs[k1]], [xs[i1], 0, zs[k1]], [xs[i1], 0, zs[k]], [xs[i], 0, zs[k]]], [0, 1, 0], color, null, 4);
  }
  poly([[-44, -0.04, 44], [44, -0.04, 44], [44, -0.04, -44], [-44, -0.04, -44]], [0, 1, 0], floors[1].color, null, 0); // tapa frestas de rasterização
  // Letras e setas, a 8 mm da superfície
  const dirs = { '+x': [1, 0, 0], '-x': [-1, 0, 0], '+z': [0, 0, 1], '-z': [0, 0, -1], up: [0, 1, 0] };
  for (const d of decals) {
    const LIFT = d.lift ?? 0.008;
    const n = dirs[d.n], cs = Math.cos(d.rot), sn = Math.sin(d.rot);
    for (const pl of d.polys) poly(pl.map(([u0, v0]) => {
      const u = (u0 * cs - v0 * sn) * d.scale, v = (u0 * sn + v0 * cs) * d.scale;
      return d.n === 'up' ? [d.at[0] + u, LIFT, d.at[2] - v] : [d.at[0] + n[0] * LIFT + n[2] * u, d.at[1] + v, d.at[2] + n[2] * LIFT - n[0] * u];
    }), n, d.color, null, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 4));
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 1));
  g.computeBoundingSphere();
  return g;
}

// Lambert + desenho no shader: traço de nanquim nas quinas, tábuas, chapas e tijolos, sem textura.
function mapMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, shadowSide: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uInk = { value: new THREE.Color(PALETTE.ink) };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aEdge; attribute float aKind;
      varying vec4 vEdge; varying vec3 vW; varying vec3 vN; flat varying float vKind;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vEdge = aEdge; vKind = aKind; vW = position; vN = normal;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec3 uInk;
      varying vec4 vEdge; varying vec3 vW; varying vec3 vN; flat varying float vKind;
      float band(float d, float w, float a) { return 1.0 - smoothstep(w - a, w + a, d); }
      float cell(float x) { return abs(fract(x) - 0.5); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec2 px = max(fwidth(vW.xz) + fwidth(vW.yy), vec2(1e-4));
        float a = clamp(max(px.x, px.y), 0.002, 0.5);
        float fade = clamp(0.06 / a, 0.0, 1.0); // de longe os detalhes finos somem sem cintilar
        if (vKind > 3.5) {
          vec2 g = abs(fract(vW.xz * 0.5) - 0.5) * 2.0;
          float l = band(min(1.0 - g.x, 1.0 - g.y), 0.025, a);
          diffuseColor.rgb *= 1.0 - 0.12 * l * fade;
          vec2 q = floor(vW.xz * 0.5);
          diffuseColor.rgb *= mod(q.x + q.y, 2.0) < 0.5 ? 1.0 : 0.965;
        } else {
          float W = vEdge.x + vEdge.y, H = vEdge.z + vEdge.w;
          float e = min(min(vEdge.x, vEdge.y), min(vEdge.z, vEdge.w));
          if (abs(vN.y) < 0.5) diffuseColor.rgb *= mix(0.84, 1.0, smoothstep(0.0, 0.9, vW.y));
          if (vKind > 0.5 && vKind < 1.5) {
            float f = 0.11 * min(1.3, min(W, H));
            float inside = 1.0 - band(e, f, a);
            float plank = band(abs(fract(vEdge.z / (H - 2.0 * f) * 4.0 - f / (H - 2.0 * f) * 4.0 + 0.5) - 0.5) * (H - 2.0 * f) * 0.25, 0.008, a);
            float dg = abs((vEdge.x - f) / (W - 2.0 * f) - (vEdge.z - f) / (H - 2.0 * f)) * min(W, H) * 0.7;
            float brace = band(dg, f * 0.62, a);
            vec3 base = diffuseColor.rgb;
            vec3 inn = base * 0.78 * (1.0 - 0.45 * plank * fade);
            inn = mix(inn, base, brace);
            inn *= 1.0 - 0.5 * band(abs(dg - f * 0.62), 0.008, a) * fade;
            diffuseColor.rgb = mix(base, inn, inside) * (1.0 - 0.5 * band(abs(e - f), 0.008, a) * fade);
          } else if (vKind > 1.5 && vKind < 2.5) {
            float row = floor(vEdge.z / 0.32), u = (vEdge.x + mod(row, 2.0) * 0.4) / 0.8, id = floor(u);
            float hs = fract(sin(dot(vec2(id, row) + floor(abs(vN.xz) + 0.5) * 17.0, vec2(12.9898, 78.233))) * 43758.5453);
            vec2 b = vec2(fract(u) * 0.8, fract(vEdge.z / 0.32) * 0.32);
            float inB = min(min(b.x, 0.8 - b.x), min(b.y, 0.32 - b.y));
            diffuseColor.rgb *= 1.0 - step(0.93, hs) * 0.1 * (1.0 - band(inB, 0.03, a)) * fade;
          } else if (vKind > 2.5) {
            float c = cell(vEdge.x / 0.34) * 0.34;
            float rim = band(e, 0.1, a);
            diffuseColor.rgb *= mix(mix(1.0, mix(0.82, 1.0, smoothstep(0.085 - a, 0.085 + a, c)), fade), 0.92, rim);
          }
          float aa = clamp(fwidth(e), 0.001, 0.4);
          float ink = band(e, 0.022, aa) * clamp(0.044 / aa + 0.25, 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, uInk, ink * 0.9);
        }
      }`);
  };
  m.customProgramCacheKey = () => 'hp-mapa';
  return m;
}

function buildSky() {
  const g = new THREE.SphereGeometry(125, 20, 12);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { a: { value: new THREE.Color(PALETTE.horizon) }, b: { value: new THREE.Color(PALETTE.sky) } },
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 a, b; varying vec3 p;
      void main(){ float h = normalize(p).y; gl_FragColor = vec4(mix(a, b, smoothstep(0.02, 0.42, h)), 1.0);
      #include <colorspace_fragment>
      }`,
  });
  const s = new THREE.Mesh(g, m);
  s.name = 'ceu'; s.renderOrder = 10; s.frustumCulled = false; s.raycast = () => {}; // depois do cenário: só pinta o que sobrou
  return s;
}

function buildClouds() {
  const pos = [], col = [], top = new THREE.Color(0xffffff), low = new THREE.Color(0xffe3d0), c = new THREE.Color();
  const puff = new THREE.IcosahedronGeometry(1, 1).getAttribute('position');
  const spots = [[-55, 34, -70, 7], [18, 40, -85, 9], [72, 32, -45, 7], [82, 38, 30, 8], [25, 36, 80, 8], [-45, 40, 75, 7], [-88, 33, 5, 8]];
  for (const [x, y, z, s] of spots) {
    const l = Math.hypot(x, z), ux = -z / l, uz = x / l; // de lado para o centro do mapa
    for (const [o, h, r] of [[-1.25, 0, 0.7], [0, 0.25, 1.1], [1.2, 0.05, 0.8], [2.1, -0.1, 0.45]]) for (let i = 0; i < puff.count; i++) {
      const px = puff.getX(i), py = Math.max(puff.getY(i), -0.35), pz = puff.getZ(i);
      pos.push(x + ux * o * s + px * r * s, y + (h + py * r) * s * 0.8, z + uz * o * s + pz * r * s);
      c.copy(low).lerp(top, THREE.MathUtils.smoothstep(h + py * r, -0.35, 0.25)); col.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true }));
  m.name = 'nuvens'; m.raycast = () => {};
  return m;
}
