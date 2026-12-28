// Efeitos no mundo: traçante, poeira, faísca, lascas, marcas na parede e estrela de acerto.
// Tudo em 7 lotes instanciados de tamanho fixo; nada é criado durante o jogo.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { PALETTE, toon, inkMaterial } from './look.js';

const DECALS = 120, SLASHES = 24, TRACERS = 16, PUFFS = 72, BITS = 144, STARS = 8;

const TRACER = { // largura (m), comprimento (m), velocidade (m/s)
  rifle: [0.022, 5, 260], pistol: [0.02, 3, 220], sniper: [0.036, 11, 380],
};
// Cor da poeira, das lascas e da borda do furo por superfície. dust/chips/sparks = quantidades.
const SURFACES = {
  concrete: { dustColor: 0xf3dfc0, chipColor: 0xc79f6c, rim: 0xd2ae7c, dust: 5, chips: 5, sparks: 2 },
  sand: { dustColor: 0xf6d08c, chipColor: 0xd9a04e, rim: 0xc98f42, dust: 7, chips: 3, sparks: 0 },
  wood: { dustColor: 0xf0c48e, chipColor: 0xa85c2c, rim: 0xe9a868, dust: 3, chips: 8, sparks: 0 },
  metal: { dustColor: 0xe8eef5, chipColor: 0xffd62e, rim: 0xdce8f2, dust: 2, chips: 0, sparks: 10 },
};
const HOLE = { rifle: 0.042, pistol: 0.036, sniper: 0.062 };

const col = (hex) => new THREE.Color(hex);
for (const k in SURFACES) { const s = SURFACES[k]; s.dustColor = col(s.dustColor); s.chipColor = col(s.chipColor); s.rim = col(s.rim); }
const C = {
  white: col(0xffffff), lemon: col(PALETTE.lemon), coral: col(PALETTE.coral), cream: col(PALETTE.cream),
  spark: col(0xffe98a), ember: col(0xff9a3c), teal: col(PALETTE.teal),
};
const rand = (a, b) => a + Math.random() * (b - a);

/** Junta anéis/leques planos (plano XY, normal +Z) numa geometria com cor por vértice. */
function flat(build) {
  const pos = [], colr = [], c = new THREE.Color();
  const tri = (hex, ...p) => { c.set(hex); for (let i = 0; i < 3; i++) { pos.push(p[i][0], p[i][1], p[i][2] || 0); colr.push(c.r, c.g, c.b); } };
  build(tri);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  return g;
}
/** Polígono em estrela: raios alternados. */
function fan(tri, hex, n, radius, z = 0) {
  const p = (i) => { const a = (i / n) * Math.PI * 2, r = radius(i % n); return [Math.cos(a) * r, Math.sin(a) * r, z]; };
  for (let i = 0; i < n; i++) tri(hex, [0, 0, z], p(i), p(i + 1));
}
function ring(tri, hex, n, inner, outer) {
  const p = (i, f) => { const a = (i / n) * Math.PI * 2, r = f(i % n); return [Math.cos(a) * r, Math.sin(a) * r]; };
  for (let i = 0; i < n; i++) { tri(hex, p(i, inner), p(i, outer), p(i + 1, outer)); tri(hex, p(i, inner), p(i + 1, outer), p(i + 1, inner)); }
}

function geometries() {
  const chip = [1, 0.8, 1.08, 0.74, 0.96, 0.84, 1.1, 0.78, 0.92, 0.86], hole = (i) => 0.5 + (i % 3) * 0.035;
  return {
    // furo: miolo escuro + borda lascada (a borda recebe a cor da superfície)
    hole: flat((t) => { fan(t, PALETTE.ink, 10, hole); ring(t, 0xffffff, 10, hole, (i) => chip[i]); }),
    // risco de faca: fuso comprido, com borda clara
    slash: flat((t) => {
      const spindle = (hex, l, w, z) => { for (const s of [1, -1]) { t(hex, [-l, 0, z], [0, s * w * -1, z], [0, s * w, z]); t(hex, [l, 0, z], [0, s * w, z], [0, s * w * -1, z]); } };
      spindle(0xffffff, 1, 0.1, 0); spindle(PALETTE.ink, 0.9, 0.045, 0.004);
    }),
    // traçante: fita de 0 a 1 em Y, núcleo branco e bordas quentes, cauda fina
    tracer: flat((t) => {
      const strip = (hex, w0, w1, z) => { t(hex, [-w0, 0, z], [w0, 0, z], [w1, 0.9, z]); t(hex, [-w0, 0, z], [w1, 0.9, z], [-w1, 0.9, z]); t(hex, [-w1, 0.9, z], [w1, 0.9, z], [0, 1, z]); };
      strip(0xffa92e, 0.08, 1, 0); strip(0xfffbe0, 0.03, 0.5, 0.02);
    }),
    puff: new THREE.IcosahedronGeometry(1, 1),
    bit: new THREE.BoxGeometry(1, 1, 1),
    // estrela de quadrinho: contorno, corpo e miolo branco
    star: flat((t) => {
      const spike = (k, a, b) => (i) => (i % 2 ? b : a * (i % 4 ? 0.84 : 1)) * k;
      fan(t, PALETTE.ink, 16, spike(1.16, 1, 0.56), 0); fan(t, 0xffffff, 16, spike(1, 0.98, 0.46), 0.02);
    }),
  };
}

export function createEffects({ scene, camera, world, bus }) {
  const geo = geometries();
  const paint = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false });
  const onWall = new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const plain = new THREE.MeshBasicMaterial({ color: 0xffffff });

  function batch(geometry, material, max) {
    const mesh = new THREE.InstancedMesh(geometry, material, max);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage);
    mesh.instanceMatrix.array.fill(0);
    mesh.frustumCulled = false; // o lote inteiro é um desenho só
    mesh.matrixAutoUpdate = false;
    mesh.raycast = () => {};
    mesh.count = 1; // instância de tamanho zero: compila o shader já no primeiro quadro, sem engasgo no 1º tiro
    scene.add(mesh);
    return mesh;
  }
  const meshes = {
    holes: batch(geo.hole, onWall, DECALS), slashes: batch(geo.slash, onWall, SLASHES), tracers: batch(geo.tracer, paint, TRACERS),
    puffs: batch(geo.puff, toon(0xffffff, { fog: false }), PUFFS), bits: batch(geo.bit, plain, BITS), stars: batch(geo.star, paint, STARS),
  };
  // contorno das nuvens: mesma posição, tamanho e quantidade das nuvens
  const puffInk = new THREE.InstancedMesh(geo.puff, inkMaterial(0.13), PUFFS);
  puffInk.instanceMatrix = meshes.puffs.instanceMatrix;
  puffInk.frustumCulled = puffInk.matrixAutoUpdate = false;
  puffInk.raycast = () => {};
  puffInk.name = 'outline';
  scene.add(puffInk);
  let inked = true;
  let warm = 3;

  let muzzle = null;
  let amount = CONFIG.quality[CONFIG.settings.quality].particles;
  let category = 'rifle';

  const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), p = new THREE.Vector3(), v = new THREE.Vector3(), q = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0), SIDE = new THREE.Vector3(1, 0, 0);
  const probe = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), surface: '' };

  /** Grava a instância: eixos (já normalizados) x tamanhos + posição. */
  function put(mesh, i, ax, ay, az, sx, sy, sz, at) {
    const m = mesh.instanceMatrix.array, o = i * 16;
    m[o] = ax.x * sx; m[o + 1] = ax.y * sx; m[o + 2] = ax.z * sx; m[o + 3] = 0;
    m[o + 4] = ay.x * sy; m[o + 5] = ay.y * sy; m[o + 6] = ay.z * sy; m[o + 7] = 0;
    m[o + 8] = az.x * sz; m[o + 9] = az.y * sz; m[o + 10] = az.z * sz; m[o + 11] = 0;
    m[o + 12] = at.x; m[o + 13] = at.y; m[o + 14] = at.z; m[o + 15] = 1;
  }
  function tint(mesh, i, r, g, b) { const c = mesh.instanceColor.array, o = i * 3; c[o] = r; c[o + 1] = g; c[o + 2] = b; }
  function commit(mesh, n) {
    if (n > 0) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; }
    mesh.count = n;
    mesh.visible = n > 0;
    if (mesh === meshes.puffs) syncInk();
  }
  function syncInk() { puffInk.count = meshes.puffs.count; puffInk.visible = inked && meshes.puffs.visible; }

  // ---- marcas na parede (anel: a mais antiga dá lugar à nova)
  function marks(mesh, max) { return { mesh, max, next: 0, used: 0 }; }
  const holes = marks(meshes.holes, DECALS), slashes = marks(meshes.slashes, SLASHES);

  /** Se a borda da marca cairia fora da face (quina de caixa), puxa a marca para dentro. */
  function keepOnFace(at, n, axis, radius) {
    let shift = 0;
    for (let s = -1; s <= 1; s += 2) {
      q.copy(at).addScaledVector(axis, s * radius).addScaledVector(n, 0.03);
      v.copy(n).negate();
      if (!world.raycast(q, v, 0.05, probe)) shift -= s;
    }
    if (shift) at.addScaledVector(axis, shift * radius * 0.6);
  }
  function mark(set, point, normal, sx, sy, angle, color) {
    z.copy(normal).normalize();
    x.crossVectors(Math.abs(z.y) > 0.9 ? SIDE : UP, z).normalize();
    y.crossVectors(z, x);
    p.copy(point);
    if (set === holes) { keepOnFace(p, z, x, sx); keepOnFace(p, z, y, sx); }
    const c = Math.cos(angle), s = Math.sin(angle);
    q.copy(x).multiplyScalar(c).addScaledVector(y, s);
    v.crossVectors(z, q);
    const i = set.next;
    p.addScaledVector(z, 0.002 + (i % 8) * 0.0004); // marcas sobrepostas não piscam
    put(set.mesh, i, q, v, z, sx, sy, 1, p);
    tint(set.mesh, i, color.r, color.g, color.b);
    set.next = (i + 1) % set.max;
    set.used = Math.min(set.used + 1, set.max);
    commit(set.mesh, set.used);
  }

  // ---- partículas: posição calculada direto da idade, igual em qualquer FPS
  const make = (n) => Array.from({ length: n }, () => ({
    live: false, age: 0, life: 1, drag: 3, gravity: 0, size: 0.1, grow: 1, stretch: 0, spin: 0,
    at: new THREE.Vector3(), vel: new THREE.Vector3(), axis: new THREE.Vector3(), color: new THREE.Color(),
  }));
  const puffs = make(PUFFS), bits = make(BITS);
  let nextPuff = 0, nextBit = 0, puffsOn = false, bitsOn = false;

  /** velocidade = normal * push + espalhamento aleatório */
  function spawn(list, point, normal, push, scatter, color) {
    const isPuff = list === puffs;
    const o = isPuff ? puffs[nextPuff = (nextPuff + 1) % PUFFS] : bits[nextBit = (nextBit + 1) % BITS];
    if (isPuff) puffsOn = true; else bitsOn = true;
    o.live = true; o.age = 0; o.stretch = 0; o.spin = rand(-14, 14);
    o.at.copy(point).addScaledVector(normal, 0.02);
    o.vel.set(rand(-1, 1), rand(-1, 1), rand(-1, 1));
    const into = o.vel.dot(normal);
    if (into < 0) o.vel.addScaledVector(normal, -2 * into); // nunca para dentro da parede
    o.vel.multiplyScalar(scatter).addScaledVector(normal, push);
    o.axis.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
    o.color.copy(color);
    return o;
  }
  const many = (n) => (n > 0 ? Math.max(1, Math.round(n * amount)) : 0);
  // Longe cresce um pouco (para ler o impacto), perto encolhe (para não tampar a visão).
  const sizeFor = (point) => Math.min(Math.max(camera.position.distanceTo(point) / 9, 0.5), 3);

  function dust(point, normal, color, n, size, push = 0.9) {
    for (let i = many(n); i > 0; i--) {
      const o = spawn(puffs, point, normal, rand(0.3, 2.2) * push, 1.15 * push, color);
      o.life = rand(0.26, 0.5); o.drag = 5; o.gravity = -0.5; o.size = size * rand(0.6, 1.1); o.grow = 1;
      o.color.multiplyScalar(rand(0.9, 1));
    }
  }
  function chips(point, normal, color, n, size) {
    for (let i = many(n); i > 0; i--) {
      const o = spawn(bits, point, normal, rand(0.8, 2.6), 1.3, color);
      o.life = rand(0.3, 0.55); o.drag = 1.2; o.gravity = 11; o.size = size * rand(0.6, 1.2); o.grow = 0;
    }
  }
  function sparks(point, normal, n, size) {
    for (let i = many(n); i > 0; i--) {
      const o = spawn(bits, point, normal, rand(1, 4), 3, Math.random() < 0.5 ? C.spark : C.ember);
      o.life = rand(0.12, 0.26); o.drag = 3; o.gravity = 9; o.size = size * 0.5; o.stretch = rand(3.5, 7); o.grow = 0;
    }
  }

  function drawParticles(list, mesh, dt) {
    let n = 0, alive = false;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (!o.live) continue;
      const age = o.age; o.age += dt; // desenha primeiro a idade atual: o quadro do tiro já mostra o nascimento
      if (age >= o.life) { o.live = false; continue; }
      alive = true;
      const k = age / o.life, e = Math.exp(-o.drag * age), travel = (1 - e) / o.drag;
      p.copy(o.at).addScaledVector(o.vel, travel);
      p.y -= 0.5 * o.gravity * age * age;
      if (o.stretch) {
        y.copy(o.vel).multiplyScalar(e); y.y -= o.gravity * age;
        y.normalize();
        x.crossVectors(y, Math.abs(y.y) > 0.9 ? SIDE : UP).normalize();
        z.crossVectors(x, y);
        const s = o.size * (1 - k * k);
        put(mesh, n, x, y, z, s, s * o.stretch, s, p);
      } else {
        // gira em torno de um eixo próprio
        y.copy(o.axis);
        x.crossVectors(y, Math.abs(y.y) > 0.9 ? SIDE : UP).normalize();
        z.crossVectors(x, y);
        const a = o.spin * age, c = Math.cos(a), s0 = Math.sin(a);
        q.copy(x).multiplyScalar(c).addScaledVector(z, s0);
        z.crossVectors(q, y);
        const s = o.grow ? o.size * (0.45 + 0.55 * Math.min(k * 4, 1)) * (k < 0.35 ? 1 : 1 - ((k - 0.35) / 0.65) ** 2) : o.size * (1 - k ** 3);
        if (o.grow) put(mesh, n, q, y, z, s, s, s, p); else put(mesh, n, q, y, z, s, s * 0.45, s * 0.8, p);
      }
      tint(mesh, n, o.color.r, o.color.g, o.color.b);
      n++;
    }
    commit(mesh, n);
    return alive;
  }

  // ---- traçantes
  const tracers = Array.from({ length: TRACERS }, () => ({ live: false, fresh: false, from: new THREE.Vector3(), to: new THREE.Vector3(), head: 0, spec: TRACER.rifle }));
  let nextTracer = 0, tracersOn = false;
  function drawTracers(dt) {
    let n = 0, alive = false;
    for (const t of tracers) {
      if (!t.live) continue;
      if (t.fresh) { // só agora: a arma já foi posicionada neste quadro
        t.fresh = false;
        if (muzzle) muzzle(t.from);
        else t.from.copy(camera.position).addScaledVector(q.set(0.12, -0.12, -0.6).applyQuaternion(camera.quaternion), 1);
        if (!Number.isFinite(t.from.x + t.from.y + t.from.z)) { t.live = false; continue; }
        t.head = t.spec[1] * 0.75;
      } else t.head += t.spec[2] * dt;
      y.subVectors(t.to, t.from);
      const dist = y.length(), tail = Math.max(t.head - t.spec[1], 0);
      if (dist < 1.5 || tail >= dist) { t.live = false; continue; }
      alive = true;
      y.divideScalar(dist);
      // some ao passar da boca do cano para não cobrir a arma
      const a = Math.min(tail + 0.25, dist), b = Math.min(t.head, dist);
      p.copy(t.from).addScaledVector(y, a);
      z.subVectors(camera.position, p);
      x.crossVectors(y, z);
      if (x.lengthSq() < 1e-8) x.crossVectors(y, UP);
      x.normalize(); z.crossVectors(x, y);
      // engrossa com a distância para continuar visível lá longe
      const w = t.spec[0] * (1 + Math.min(p.distanceTo(camera.position), 40) * 0.035);
      put(meshes.tracers, n, x, y, z, w, Math.max(b - a, 0.01), 0.5, p);
      n++;
    }
    commit(meshes.tracers, n);
    return alive;
  }

  // ---- estrela de acerto
  const stars = Array.from({ length: STARS }, () => ({ live: false, age: 0, at: new THREE.Vector3(), size: 0.2, roll: 0, color: C.lemon }));
  let nextStar = 0, starsOn = false;
  const STAR_LIFE = 0.17;
  function star(point, size, color) {
    const s = stars[nextStar = (nextStar + 1) % STARS];
    s.live = starsOn = true; s.age = 0; s.at.copy(point); s.size = size; s.roll = rand(0, 6.28); s.color = color;
  }
  function drawStars(dt) {
    let n = 0, alive = false;
    for (const s of stars) {
      if (!s.live) continue;
      const age = s.age; s.age += dt;
      if (age >= STAR_LIFE) { s.live = false; continue; }
      alive = true;
      const k = age / STAR_LIFE, size = s.size * (k < 0.3 ? 0.7 + k : 1 - ((k - 0.3) / 0.7) ** 2);
      z.subVectors(camera.position, s.at);
      const dist = z.length() || 1; z.divideScalar(dist);
      p.copy(s.at).addScaledVector(z, Math.min(0.16, dist * 0.3)); // na frente do corpo
      x.crossVectors(Math.abs(z.y) > 0.98 ? SIDE : UP, z).normalize(); y.crossVectors(z, x);
      const c = Math.cos(s.roll), sn = Math.sin(s.roll);
      q.copy(x).multiplyScalar(c).addScaledVector(y, sn); v.crossVectors(z, q);
      put(meshes.stars, n, q, v, z, size, size, 1, p);
      tint(meshes.stars, n, s.color.r, s.color.g, s.color.b);
      n++;
    }
    commit(meshes.stars, n);
    return alive;
  }

  // ---- eventos
  bus.on('shot', (e) => {
    category = CONFIG.weapons[e.weapon]?.category ?? 'rifle';
    const t = tracers[nextTracer = (nextTracer + 1) % TRACERS];
    t.live = t.fresh = tracersOn = true; t.spec = TRACER[category] || TRACER.rifle; t.to.copy(e.end);
  });
  bus.on('impact', (e) => {
    const s = SURFACES[e.surface] || SURFACES.concrete, size = sizeFor(e.point), big = category === 'sniper' ? 1.5 : category === 'pistol' ? 0.85 : 1;
    mark(holes, e.point, e.normal, HOLE[category] || HOLE.rifle, HOLE[category] || HOLE.rifle, rand(0, 6.28), s.rim);
    dust(e.point, e.normal, s.dustColor, s.dust * big, 0.1 * size * big);
    chips(e.point, e.normal, s.chipColor, s.chips * big, 0.045 * size);
    sparks(e.point, e.normal, s.sparks * big, 0.036 * size);
  });
  bus.on('knifeHit', (e) => {
    if (e.target !== 'world') return; // no corpo, quem responde é o evento 'hit'
    const s = SURFACES[e.surface] || SURFACES.concrete, long = e.heavy ? 0.2 : 0.15;
    mark(slashes, e.point, e.normal, long, long, e.heavy ? rand(1.2, 1.5) : rand(0.35, 0.75) * (Math.random() < 0.5 ? 1 : -1), s.rim);
    dust(e.point, e.normal, s.dustColor, 2, 0.035);
    chips(e.point, e.normal, s.chipColor, s.chips * 0.6, 0.016);
    sparks(e.point, e.normal, s.sparks ? s.sparks * 0.7 : 0, 0.012);
  });
  bus.on('hit', (e) => {
    const head = e.part === 'head', size = sizeFor(e.point);
    star(e.point, (head ? 0.2 : 0.13) * Math.max(size, 0.7), head ? C.coral : e.killed ? C.lemon : C.cream);
    z.copy(e.direction).negate(); v.copy(z); // de volta para quem atirou
    for (let i = many(head ? 7 : 4); i > 0; i--) {
      const o = spawn(bits, e.point, v, rand(0.5, 1.8), 1.9, head ? C.lemon : C.cream);
      o.life = rand(0.2, 0.4); o.drag = 3; o.gravity = 6; o.size = 0.035 * size * rand(0.7, 1.2); o.grow = 0;
    }
    dust(e.point, v, C.cream, head ? 3 : 2, 0.05 * size, 0.7);
  });
  bus.on('respawn', (e) => {
    const at = e.character?.position;
    if (!at) return;
    for (let i = many(14), n = i; i > 0; i--) {
      const a = (i / n) * Math.PI * 2;
      p.set(at.x + Math.cos(a) * 0.3, at.y + 0.12, at.z + Math.sin(a) * 0.3);
      const o = spawn(puffs, p, UP, 0, 0.1, i % 3 ? C.cream : C.lemon);
      o.vel.set(Math.cos(a) * 2.6, rand(0.5, 1.8), Math.sin(a) * 2.6);
      o.life = rand(0.4, 0.65); o.drag = 5; o.gravity = -0.6; o.size = rand(0.1, 0.17);
    }
  });

  function clearList(list) { for (const o of list) o.live = false; }

  return {
    setMuzzleSource(fn) { muzzle = fn; },
    update(dt) {
      if (warm > 0) { warm--; }
      if (tracersOn) tracersOn = drawTracers(dt);
      if (puffsOn) puffsOn = drawParticles(puffs, meshes.puffs, dt);
      if (bitsOn) bitsOn = drawParticles(bits, meshes.bits, dt);
      if (starsOn) starsOn = drawStars(dt);
      if (warm > 0) for (const k in meshes) { const m = meshes[k]; if (!m.count) m.instanceMatrix.array.fill(0, 0, 16); m.count = Math.max(m.count, 1); m.visible = true; m.instanceMatrix.needsUpdate = true; syncInk(); }
      else if (warm === 0) { warm = -1; for (const k in meshes) if (isIdle(k)) commit(meshes[k], 0); }
    },
    reset() {
      clearList(tracers); clearList(puffs); clearList(bits); clearList(stars);
      holes.next = holes.used = slashes.next = slashes.used = 0;
      for (const k in meshes) commit(meshes[k], 0);
      warm = 3;
    },
    setQuality(quality) {
      amount = quality.particles;
      inked = quality.outlines !== false;
      warm = 3; // main.js refaz os materiais: compila de novo fora da hora do tiro
    },
    debug: { meshes },
  };

  function isIdle(k) {
    if (k === 'holes') return !holes.used;
    if (k === 'slashes') return !slashes.used;
    return !{ tracers: tracersOn, puffs: puffsOn, bits: bitsOn, stars: starsOn }[k];
  }
}
