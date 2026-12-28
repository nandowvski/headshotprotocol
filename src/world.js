// Mundo: malha única do cenário, luz, céu, sombra estática, colisão e tiro contra o cenário.
//
// moveBody integra position += velocity * dt; quem chama aplica a gravidade em velocity.y antes.
// O corpo é um cilindro em pé (círculo contra caixa em XZ). Ao subir degrau, a altura muda aos
// poucos conforme o corpo se aproxima da borda, sem salto na câmera.
import * as THREE from 'three';
import { PALETTE } from './look.js';
import { solids as MAP, floors, decals, BOUNDS, KIND, bots as BOTS, spawn as SPAWN, menuCamera as MENU, capTop } from './map.js';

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
  const noise = buildNoise();
  noise.anisotropy = Math.min(4, renderer?.capabilities.getMaxAnisotropy() ?? 1);
  const map = new THREE.Mesh(buildGeometry(), mapMaterial(noise, buildGroundMap()));
  map.name = 'cenario';
  map.castShadow = map.receiveShadow = true;
  const sun = new THREE.DirectionalLight(0xffe9c8, 3.9);
  sun.position.set(-27, 44, 25); // o alvo é a origem
  const hemi = new THREE.HemisphereLight(0xd6e4f2, 0xc9b594, 2.9);
  const sunDir = sun.position.clone().normalize();
  group.add(map, buildSky(sunDir), buildBackdrop(sunDir), buildTrees());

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
  sun.shadow.bias = -0.0016; sun.shadow.normalBias = 0.05; sun.shadow.radius = 1.6;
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
    bots: BOTS.map((b) => ({ team: b.team, position: new THREE.Vector3(b.x, 0, b.z), yaw: b.yaw, ...(b.route && { route: b.route }) })),
    menuCamera: { position: new THREE.Vector3(...MENU.position), target: new THREE.Vector3(...MENU.target) },
  };
}

// ---------- Construção da malha ----------
const FAR = 1000; // distância falsa: face sem quina

function buildGeometry() {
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
  drawn.forEach((s, id) => {
    const K = s.kind + 0.05 + (id * 0.618034 % 1) * 0.9;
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
  poly([[f.x0, 0, f.z1], [f.x1, 0, f.z1], [f.x1, 0, f.z0], [f.x0, 0, f.z0]], [0, 1, 0], PALETTE.sand, null, KIND.floor + 0.5);
  // Pintura no piso e nas paredes
  const dirs = { '+x': [1, 0, 0], '-x': [-1, 0, 0], '+z': [0, 0, 1], '-z': [0, 0, -1], up: [0, 1, 0] };
  for (const d of decals) {
    const n = dirs[d.n], cs = Math.cos(d.rot), sn = Math.sin(d.rot);
    for (const pl of d.polys) poly(pl.map(([u0, v0]) => {
      const u = (u0 * cs - v0 * sn) * d.scale, v = (u0 * sn + v0 * cs) * d.scale;
      return d.n === 'up' ? [d.at[0] + u, d.lift, d.at[2] - v] : [d.at[0] + n[0] * d.lift + n[2] * u, d.at[1] + v, d.at[2] + n[2] * d.lift - n[0] * u];
    }), n, d.color, null, KIND.paint + 0.5);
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
function buildGroundMap() {
  const S = 0.2, W = Math.round((BOUNDS.maxX - BOUNDS.minX) / S), H = Math.round((BOUNDS.maxZ - BOUNDS.minZ) / S), d = new Uint8Array(W * H * 4);
  const slabs = floors.filter((f) => f.surface === 'concrete');
  const block = MAP.filter((s) => s.move && s.y0 < 0.1 && s.y1 > 0.3 && s.x0 < BOUNDS.maxX + 1 && s.x1 > BOUNDS.minX - 1 && s.z0 < BOUNDS.maxZ + 1 && s.z1 > BOUNDS.minZ - 1);
  for (let k = 0; k < H; k++) for (let i = 0; i < W; i++) {
    const x = BOUNDS.minX + (i + 0.5) * S, z = BOUNDS.minZ + (k + 0.5) * S, o = (k * W + i) * 4;
    let ao = 0, sd = -1;
    for (const s of block) {
      const dx = Math.max(s.x0 - x, 0, x - s.x1), dz = Math.max(s.z0 - z, 0, z - s.z1), dist = Math.sqrt(dx * dx + dz * dz), h = Math.min(1.5, s.y1);
      if (dist < h) ao = Math.max(ao, (1 - dist / h) ** 2 * Math.min(1, 0.55 + s.y1 * 0.3));
    }
    for (const f of slabs) sd = Math.max(sd, Math.min(x - f.x0 + (f.x0 <= BOUNDS.minX ? 9 : 0), f.x1 - x + (f.x1 >= BOUNDS.maxX ? 9 : 0), z - f.z0, f.z1 - z));
    d[o] = 255 * (1 - ao); d[o + 1] = 127.5 + 127.5 * Math.max(-1, Math.min(1, sd)); d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

// Lambert com materiais pintados no shader: areia, concreto, reboco, madeira e chapa. Três leituras de textura por pixel.
function mapMaterial(noise, ground) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, shadowSide: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      tNoise: { value: noise }, tGround: { value: ground }, uConcrete: { value: new THREE.Color(PALETTE.concrete) },
      uField: { value: new THREE.Vector4(BOUNDS.minX, BOUNDS.minZ, BOUNDS.maxX - BOUNDS.minX, BOUNDS.maxZ - BOUNDS.minZ) },
    });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aEdge; attribute float aKind;
      varying vec4 vEdge; varying vec3 vW; varying vec3 vN; flat varying float vKind;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vEdge = aEdge; vKind = aKind; vW = position; vN = normal;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D tNoise, tGround; uniform vec3 uConcrete; uniform vec4 uField;
      varying vec4 vEdge; varying vec3 vW; varying vec3 vN; flat varying float vKind;
      vec3 bump = vec3(0.0); // inclinação da superfície, em eixos do mundo
      // 1 em cima da linha, 0 fora, com a borda do tamanho do pixel; linha mais fina que o pixel perde força
      float line(float d, float w, float a) { return (1.0 - smoothstep(w - a, w + a, d)) * min(1.0, w / a); }
      float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        float kind = floor(vKind), seed = fract(vKind);
        bool flatUp = abs(vN.y) > 0.5;
        vec3 T = flatUp ? vec3(1.0, 0.0, 0.0) : vec3(vN.z, 0.0, -vN.x), B = flatUp ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0);
        vec2 uv = vec2(dot(vW, T), dot(vW, B)); // metros sobre a face
        vec2 fw = fwidth(uv);
        float a = clamp(max(fw.x, fw.y), 0.0015, 0.5);
        float W = vEdge.x + vEdge.y, H = vEdge.z + vEdge.w;
        float e = min(min(vEdge.x, vEdge.y), min(vEdge.z, vEdge.w));
        bool wood = kind == 1.0;
        // Madeira: tábuas de uns 18 cm ao longo do lado maior
        bool lying = W >= H;
        float along = lying ? vEdge.x : vEdge.z, over = lying ? vEdge.z : vEdge.x, span = min(W, H);
        float count = max(1.0, floor(span / 0.18 + 0.5)), pw = span / count, plank = floor(over / pw), inPlank = over - plank * pw;
        float tone = rnd(vec2(plank + 3.0, floor(seed * 91.0)));
        vec4 fine = texture2D(tNoise, wood ? vec2(along * 0.42 + tone * 7.0, over * 0.9 + tone * 3.0 + seed) : uv * 0.31 + seed);
        vec4 wide = texture2D(tNoise, uv.yx * 0.043 + seed * 0.7);
        vec3 col = diffuseColor.rgb;
        float grain = fine.r - 0.5, blot = fine.g - 0.5, big = wide.g - 0.5;
        if (kind == 4.0) {
          vec2 g = (vW.xz - uField.xy) / uField.zw;
          vec4 gm = texture2D(tGround, g);
          bool inside = all(greaterThan(g, vec2(0.0))) && all(lessThan(g, vec2(1.0)));
          float sd = inside ? gm.g * 2.0 - 1.0 : -1.0;
          // areia batida
          vec3 sand = col * vec3(0.95, 0.965, 1.05) * (1.0 + 0.50 * grain + 0.26 * blot + 0.36 * big);
          sand = mix(sand, sand * vec3(0.86, 0.86, 0.90), smoothstep(0.55, 0.8, wide.b));
          sand *= 1.0 + (0.20 * smoothstep(0.74, 0.82, fine.r) - 0.26 * smoothstep(0.26, 0.18, fine.r)) * smoothstep(0.03, 0.004, a); // pedrinhas
          // concreto em placas de 3,2 m
          vec2 q = vW.xz / 3.2, c = abs(fract(q + 0.5) - 0.5) * 3.2;
          float j = min(c.x, c.y);
          vec3 conc = uConcrete * (0.95 + 0.10 * rnd(floor(q) + 5.0)) * (1.0 + 0.30 * grain + 0.18 * blot + 0.28 * big);
          conc *= 1.0 - 0.16 * smoothstep(0.52, 0.75, wide.b);
          conc = mix(conc, sand, 0.3 * smoothstep(0.08, 0.0, j + blot * 0.3)); // areia juntada na emenda
          conc *= 1.0 - 0.5 * line(j, 0.012, a);
          float t = smoothstep(-0.05, 0.10, sd - 0.16 + blot * 0.55 + grain * 0.12);
          col = mix(sand * (1.0 - 0.18 * smoothstep(-0.35, 0.1, sd)), conc, t);
          if (inside) col *= mix(vec3(0.50, 0.47, 0.48), vec3(1.0), gm.r);
        } else if (kind == 5.0) {
          col *= 1.0 + 0.10 * grain + 0.12 * blot;
          if (flatUp) col = mix(col, uConcrete * 0.95, 0.62 * smoothstep(0.56, 0.74, fine.g + grain * 0.25)); // tinta gasta de pisar
          col *= 1.0 + 0.2 * big;
        } else {
          float contact = flatUp ? 1.0 : smoothstep(-0.25, 0.75, vW.y);
          if (wood) {
            col *= 0.80 + 0.36 * tone;
            col *= 1.0 + 0.62 * (fine.a - 0.5) + 0.12 * grain;
            col = mix(col, col * vec3(0.80, 0.80, 0.84), smoothstep(0.5, 0.8, wide.g) * 0.7); // cinza de sol
            float gap = min(inPlank, pw - inPlank);
            if (count > 1.0) col *= (1.0 - 0.75 * line(gap, 0.006, a)) * (1.0 - 0.16 * smoothstep(0.03, 0.0, gap));
            float end = min(along, max(W, H) - along); // pregos
            if (count > 1.0) col *= 1.0 - 0.55 * line(length(vec2(end - 0.17, abs(inPlank - pw * 0.5) - pw * 0.22)), 0.007, a);
          } else if (kind == 2.0) {
            col *= 1.0 + 0.20 * grain + 0.14 * blot + 0.22 * big;
            float drip = texture2D(tNoise, vec2(uv.y * 0.035 + seed, uv.x * 0.11)).a; // escorridos
            col *= 1.0 - 0.20 * smoothstep(0.52, 0.85, drip) * smoothstep(1.7, 0.0, vEdge.w);
            col = mix(col, uConcrete * vec3(0.92, 0.88, 0.82), 0.5 * smoothstep(0.80, 0.86, fine.g * 0.5 + wide.b * 0.5 + grain * 0.06)); // reboco solto
            float j = abs(fract(uv.x / 4.0) - 0.5) * 4.0; // juntas a cada 4 m
            if (W > 5.0) { col *= 1.0 - 0.45 * line(j, 0.012, a); bump += T * line(abs(j - 0.02), 0.012, a) * 0.3; }
            float dirt = smoothstep(0.85, 0.0, vW.y - blot * 0.7);
            col = mix(col, vec3(0.16, 0.125, 0.085), 0.42 * dirt);
          } else if (kind == 3.0 || kind == 6.0) {
            float pitch = kind == 3.0 ? 0.28 : 0.45, u = flatUp && kind == 6.0 ? (abs(vN.x) > 0.05 ? uv.y : uv.x) : uv.x, ph = abs(fract(u / pitch) - 0.5) * 2.0;
            float side = fract(u / pitch) < 0.5 ? -1.0 : 1.0, fade = clamp(pitch * 0.25 / a, 0.0, 1.0);
            bool door = kind == 3.0 && abs(vN.x) > 0.5;
            if (!door) { bump += (flatUp && abs(vN.x) > 0.05 ? B : T) * side * (smoothstep(0.30, 0.36, ph) - smoothstep(0.62, 0.68, ph)) * 0.9 * fade; col *= 1.0 - 0.20 * smoothstep(0.5, 0.7, ph) * fade; }
            else col *= 1.0 - 0.7 * line(abs(vEdge.x - W * 0.5), 0.012, a);
            col *= 1.0 + 0.10 * grain + 0.20 * blot + 0.28 * big;
            float drip = texture2D(tNoise, vec2(uv.y * 0.06 + seed, uv.x * 0.07)).a;
            if (kind == 3.0) {
              col = mix(col, col * vec3(0.62, 0.52, 0.48), 0.75 * smoothstep(0.50, 0.85, drip) * smoothstep(1.9, 0.0, vEdge.w));
              col = mix(col, vec3(0.17, 0.075, 0.04), 0.75 * smoothstep(0.74, 0.82, fine.g + 0.14 * (1.0 - contact) + grain * 0.12));
            } else col = mix(col, vec3(0.62, 0.66, 0.68), 0.22); // galpões: névoa leve
          } else {
            col *= 1.0 + 0.16 * grain + 0.18 * blot + 0.22 * big;
            col = mix(col, vec3(0.16, 0.125, 0.085), 0.30 * smoothstep(0.45, 0.0, vW.y - blot * 0.5) * (flatUp ? 0.0 : 1.0));
          }
          // Quina: chanfro que pega luz, gasto em alguns pontos, e leve sujeira logo depois
          if (kind != 6.0) {
            float bw = 0.016, near = 1.0 - smoothstep(bw - min(a, bw), bw + a, e), k = near * min(1.0, 1.6 * bw / a);
            vec3 out3 = e == vEdge.x ? -T : e == vEdge.y ? T : e == vEdge.z ? -B : B;
            bump += out3 * 0.7 * k;
            col *= 1.0 + k * (0.16 + 0.5 * smoothstep(0.45, 0.7, fine.g));
            col *= 1.0 - 0.10 * smoothstep(0.10, 0.02, e) * (1.0 - k);
          }
          col *= mix(vec3(0.60, 0.57, 0.57), vec3(1.0), contact);
        }
        diffuseColor.rgb = max(col, vec3(0.0));
      }`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      normal = normalize(normal + mat3(viewMatrix) * bump);`);
  };
  m.customProgramCacheKey = () => 'hp-mapa';
  return m;
}

// ---------- Céu e fundo ----------
/** Degradê com névoa e nuvens suaves. As nuvens são calculadas uma vez numa textura; por pixel é só uma leitura. */
function buildSky(sunDir) {
  const W = 768, H = 192, d = new Uint8Array(W * H), top = 1.5;
  for (let k = 0; k < H; k++) for (let i = 0; i < W; i++) {
    const az = i / W * Math.PI * 2, el = (k + 0.5) / H * top, y = Math.sin(el), l = Math.cos(el) / (y + 0.16);
    const x = Math.cos(az) * l * 1.15 + 40, z = Math.sin(az) * l * 1.9 + 40; // camada plana: diminui e se junta no horizonte
    const v = fbm(x, z, 4096, 5, 51) + 0.35 * (fbm(x * 0.45, z * 0.45, 4096, 2, 77) - 0.5);
    const c = Math.max(0, Math.min(1, (v - 0.53) / 0.24));
    d[k * W + i] = 255 * smooth(c) * Math.min(1, el / 0.12);
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RedFormat);
  t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { tCloud: { value: t }, uLow: { value: new THREE.Color(PALETTE.horizon) }, uHigh: { value: new THREE.Color(PALETTE.sky) }, uSun: { value: sunDir } },
    vertexShader: 'varying vec3 p; varying vec2 vUv2; void main(){ p = position; vUv2 = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tCloud; uniform vec3 uLow, uHigh, uSun; varying vec3 p; varying vec2 vUv2;
      void main(){
        vec3 n = normalize(p); float h = max(n.y, 0.0), s = max(dot(n, uSun), 0.0);
        vec3 c = mix(uLow * 1.25, uHigh * vec3(0.92, 1.08, 1.28), 1.0 - exp(-h * 4.2));
        c = mix(c, uHigh * vec3(0.55, 0.72, 0.92), smoothstep(0.35, 1.0, h) * 0.6);
        c += vec3(1.0, 0.82, 0.55) * (0.16 * pow(s, 6.0) + 1.6 * smoothstep(0.9993, 0.9997, s));
        float k = texture2D(tCloud, vec2(vUv2.x, asin(h) / ${top.toFixed(1)})).r;
        c = mix(c, vec3(1.42, 1.38, 1.32) - 0.22 * smoothstep(0.4, 1.0, k), k * 0.8);
        c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 200.0; // sem faixas no degradê
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(125, 24, 16), m);
  s.name = 'ceu'; s.renderOrder = 10; s.frustumCulled = false; s.raycast = () => {}; // depois do cenário: só pinta o que sobrou
  return s;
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
