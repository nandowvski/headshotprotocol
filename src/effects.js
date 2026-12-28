// Efeitos no mundo: traçante, poeira, faísca, lascas e marcas na parede. Realismo leve, sem sangue.
// Tudo em 6 lotes instanciados de tamanho fixo; nada é criado durante o jogo.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { PALETTE, matte } from './look.js';

const DECALS = 120, SLASHES = 24, TRACERS = 16, PUFFS = 72, BITS = 96, SPARKS = 72;

const TRACER = { // meia largura (m), comprimento (m), velocidade (m/s)
  rifle: [0.02, 5, 260], pistol: [0.017, 3, 220], sniper: [0.032, 11, 380],
};
// Células da textura única (4 x 2) com marcas e fumaça.
const COLUMNS = 4, ROWS = 2, CELL_SIZE = 128;
const CELL = { concrete: 0, concrete2: 1, metal: 2, wood: 3, sand: 4, scratch: 5, smoke: 6, smoke2: 7 };
// Poeira, lascas e tom do material exposto por superfície. dust/chips/sparks = quantidades.
const SURFACES = {
  concrete: { cells: [CELL.concrete, CELL.concrete2], dustColor: 0xdccba8, chipColor: PALETTE.concrete, raw: 0xc9c2b4, dust: 5, chips: 6, sparks: 2, turn: 0.6 },
  sand: { cells: [CELL.sand], dustColor: 0xdcc49c, chipColor: PALETTE.sand, raw: 0xc4a97c, dust: 6, chips: 5, sparks: 0, turn: 0.6 },
  wood: { cells: [CELL.wood], dustColor: 0xcdb592, chipColor: 0xb58a58, raw: 0xd3a874, dust: 3, chips: 8, sparks: 0, turn: 0.12 },
  metal: { cells: [CELL.metal], dustColor: 0xb4b9bc, chipColor: PALETTE.metal, raw: 0xd6dbde, dust: 2, chips: 0, sparks: 10, turn: 0.4 },
};
// Meio lado da marca em metros; o furo escuro ocupa perto de um quinto dela.
const HOLE = { rifle: 0.075, pistol: 0.062, sniper: 0.11 };

const col = (hex) => new THREE.Color(hex);
for (const k in SURFACES) { const s = SURFACES[k]; s.dustColor = col(s.dustColor); s.chipColor = col(s.chipColor); s.raw = col(s.raw); }
const C = { hot: col(0xffe3b0), ember: col(0xff9a48), cloth: col(0xc2b8a6), fleck: col(0x7d7363), ground: col(0xc2b294) };
const rand = (a, b) => a + Math.random() * (b - a);

// ---- textura gerada uma vez: em cada célula, brilho (multiplicado pela cor da superfície) e opacidade
const smooth = (a, b, t) => { const k = Math.min(Math.max((t - a) / (b - a), 0), 1); return k * k * (3 - 2 * k); };
const mix = (a, b, t) => a + (b - a) * t;
const hash = (i, j) => { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h); };
function noise(a, b) {
  const i = Math.floor(a), j = Math.floor(b), s = smooth(0, 1, a - i), t = smooth(0, 1, b - j);
  return mix(mix(hash(i, j), hash(i + 1, j), s), mix(hash(i, j + 1), hash(i + 1, j + 1), s), t);
}
const fbm = (a, b) => noise(a, b) * 0.53 + noise(a * 2.1 + 9, b * 2.1) * 0.28 + noise(a * 4.3, b * 4.3 + 5) * 0.19;

// Cada pintor recebe u, v de -1 a 1 (v para cima) e devolve [brilho, opacidade]. A luz pintada vem de cima.
function crater(seed) {
  const cracks = [0, 1, 2, 3].map((i) => hash(seed, i) * 6.28);
  return (u, v) => {
    const r = Math.hypot(u, v), c = u / (r || 1), s = v / (r || 1), a = Math.atan2(v, u);
    const core = 0.15 + 0.09 * noise(c * 2 + seed, s * 2), edge = 0.3 + 0.32 * fbm(c * 2.6 + seed, s * 2.6 + 3);
    const inside = 1 - smooth(edge - 0.05, edge + 0.02, r), grain = fbm(u * 9 + seed, v * 9);
    const slope = smooth(core, edge, r);
    let light = mix(0.5, 0.9, slope) - s * 0.28 * (1 - slope * 0.4) + (grain - 0.5) * 0.45;
    let alpha = Math.max(inside * 0.96, 0.34 * (1 - smooth(edge, 0.95, r)) * (0.6 + grain * 0.8));
    if (inside < 0.5) light = 0.62 + grain * 0.2;
    for (const k of cracks) { // rachaduras finas que saem da cratera
      const d = Math.abs(Math.atan2(Math.sin(a - k), Math.cos(a - k)) + (noise(r * 9, k * 7) - 0.5) * 0.35) * r;
      const line = (1 - smooth(0.006, 0.024, d)) * smooth(edge - 0.06, edge, r) * (1 - smooth(0.55, 0.85, r));
      light = mix(light, 0.2, line); alpha = Math.max(alpha, line * 0.7);
    }
    const hole = 1 - smooth(core - 0.04, core + 0.03, r);
    return [mix(light, 0.035, hole), Math.max(alpha, hole)];
  };
}
function dent(u, v) {
  const r = Math.hypot(u, v), c = u / (r || 1), s = v / (r || 1);
  const edge = 0.24 + 0.34 * noise(c * 3.2 + 4, s * 3.2) + 0.16 * noise(c * 9, s * 9 + 2); // tinta descascada
  const bare = 1 - smooth(edge - 0.03, edge + 0.02, r), hole = 1 - smooth(0.15, 0.21, r + (noise(c * 3 + 8, s * 3) - 0.5) * 0.1);
  const lip = smooth(0.2, 0.26, r) * (1 - smooth(0.28, 0.36, r)); // beiço dobrado do metal
  const light = 0.66 + (noise(c * 22, s * 22) - 0.5) * 0.3 - s * (0.3 * lip + 0.12) + lip * 0.22;
  const soot = 0.42 * (1 - smooth(edge, 0.9, r));
  return [mix(mix(0.13, light, bare), 0.03, hole), Math.max(bare, soot, hole)];
}
function splinter(u, v) { // fibras correm em u
  const fibre = noise(v * 15 + 3, u > 0 ? 2 : 7), thin = noise(v * 34, u > 0 ? 11 : 5), side = Math.abs(v);
  const length = (0.3 + 0.5 * fibre + 0.2 * thin) * (1 - smooth(0.12, 0.36, side)), a = Math.abs(u);
  const torn = 1 - smooth(length - 0.07, length, a), hole = 1 - smooth(0.13, 0.2, Math.hypot(u * 0.75, v) + (noise(v * 20, u * 5) - 0.5) * 0.08);
  const light = 0.62 + (noise(v * 38, u * 3) - 0.5) * 0.65 - v * 0.6 + smooth(0.15, 0.6, a) * 0.16;
  const shade = 0.3 * (1 - smooth(0.2, 0.75, Math.hypot(u * 0.75, v * 1.5)));
  return [mix(mix(0.22, light, torn), 0.035, hole), Math.max(torn * 0.96, shade, hole)];
}
function pit(u, v) {
  const r = Math.hypot(u, v), grain = fbm(u * 8, v * 8), edge = r + (grain - 0.5) * 0.35;
  const bowl = 1 - smooth(0.1, 0.5, edge), rim = smooth(0.32, 0.5, edge) * (1 - smooth(0.5, 0.8, edge));
  return [mix(0.95 + (grain - 0.5) * 0.5, 0.28, bowl) - (v / (r || 1)) * 0.16, Math.max(bowl * 0.85, rim * 0.6) * (1 - smooth(0.8, 0.97, r))];
}
function scratch(u, v) {
  const taper = Math.max(1 - Math.abs(u) ** 2.6, 0), y = v - 0.12 * (1 - u * u) + (noise(u * 7, 3) - 0.5) * 0.07;
  const cut = 0.1 * taper * (0.75 + 0.5 * noise(u * 12, 8)), d = Math.abs(y);
  const groove = 1 - smooth(cut * 0.55, cut + 0.02, d), lip = (1 - smooth(cut, cut * 4 + 0.05, d + noise(u * 26, y > 0 ? 1 : 6) * 0.08)) * smooth(0, 0.25, taper);
  const second = (1 - smooth(0.02, 0.06, Math.abs(y + 0.36 + u * 0.1))) * smooth(-0.55, -0.2, u) * (1 - smooth(0.1, 0.5, u));
  return [mix(mix(1.05 - y * 0.3, 0.5, second), 0.2 + 0.25 * noise(u * 18, y * 14), groove), Math.max(groove * smooth(0, 0.12, taper), lip * 0.9, second * 0.55)];
}
function smoke(seed) {
  return (u, v) => {
    const n = fbm(u * 2.2 + seed, v * 2.2 + seed), r = Math.hypot(u, v) + (0.5 - n) * 0.6;
    return [0.84 + n * 0.3, (1 - smooth(-0.1, 0.85, r)) * (0.5 + n) * (1 - smooth(0.75, 0.98, Math.hypot(u, v)))];
  };
}
function atlas() {
  const w = COLUMNS * CELL_SIZE, h = ROWS * CELL_SIZE, data = new Uint8Array(w * h * 4);
  [crater(3), crater(17), dent, splinter, pit, scratch, smoke(2), smoke(31)].forEach((paint, i) => {
    const x0 = (i % COLUMNS) * CELL_SIZE, y0 = Math.floor(i / COLUMNS) * CELL_SIZE;
    for (let b = 0; b < CELL_SIZE; b++) for (let a = 0; a < CELL_SIZE; a++) {
      const [light, alpha] = paint(((a + 0.5) / CELL_SIZE) * 2 - 1, ((b + 0.5) / CELL_SIZE) * 2 - 1), o = ((y0 + b) * w + x0 + a) * 4;
      const edge = Math.min(a, b, CELL_SIZE - 1 - a, CELL_SIZE - 1 - b); // borda limpa: uma célula não vaza na outra
      data[o] = data[o + 1] = data[o + 2] = Math.min(Math.max(light, 0), 1) * 255;
      data[o + 3] = Math.min(Math.max(alpha, 0), 1) * Math.min(edge / 5, 1) * 255;
    }
  });
  const t = new THREE.DataTexture(data, w, h);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** Fita de 0 a 1 em Y, transparente nas bordas e na cauda, quente perto da ponta. */
function ribbon() {
  const pos = [], colr = [], index = [], edge = col(0xff8a2a), core = col(0xfff3d2), c = new THREE.Color();
  const columns = [[-1, 0], [-0.32, 0.55], [0, 1], [0.32, 0.55], [1, 0]], rows = [[0, 0, 0.35], [0.55, 0.3, 0.7], [0.94, 1, 1], [1, 0, 0.5]];
  rows.forEach(([ry, ra, rw], j) => columns.forEach(([cx, ca], i) => {
    pos.push(cx * rw, ry, 0); c.lerpColors(edge, core, ca * ra); colr.push(c.r, c.g, c.b, ca * ra);
    if (i && j) { const k = j * 5 + i; index.push(k - 6, k - 5, k, k - 6, k, k - 1); }
  }));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 4));
  g.setIndex(index);
  return g;
}

export function createEffects({ scene, camera, world, bus }) {
  const map = atlas(), streak = ribbon();
  // Marca e fumaça usam material iluminado, para escurecerem junto com a sombra do lugar.
  const sprite = (opts, normal) => {
    const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, ...opts });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 cell;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = (vMapUv + cell) * vec2(${1 / COLUMNS}, ${1 / ROWS});`);
      if (normal) sh.vertexShader = sh.vertexShader.replace('#include <defaultnormal_vertex>', normal);
    };
    m.customProgramCacheKey = () => (normal ? 'fumaca' : 'marca');
    return m;
  };
  const onWall = sprite({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  // a fumaça recebe luz como um volume (de cima e da câmera), não como um plano que gira
  const cloud = sprite({}, 'vec3 transformedNormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz + vec3(0.0, 0.0, 0.7));');
  const glow = { vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false };

  /** Lote instanciado. Com sprite, cada instância tem cor com opacidade e célula da textura. */
  function batch(geometry, material, max, order = 0) {
    const mesh = new THREE.InstancedMesh(geometry, material, max);
    const isSprite = material === onWall || material === cloud;
    const tints = new THREE.InstancedBufferAttribute(new Float32Array(max * (isSprite ? 4 : 3)).fill(1), isSprite ? 4 : 3).setUsage(THREE.DynamicDrawUsage);
    if (isSprite) {
      geometry.setAttribute('color', tints);
      geometry.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2).setUsage(THREE.DynamicDrawUsage));
      mesh.receiveShadow = true;
    } else mesh.instanceColor = tints;
    mesh.userData.tints = tints;
    mesh.renderOrder = order;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceMatrix.array.fill(0);
    mesh.frustumCulled = false; // o lote inteiro é um desenho só
    mesh.matrixAutoUpdate = false;
    mesh.raycast = () => {};
    mesh.count = 1; // instância de tamanho zero: compila o shader já no primeiro quadro, sem engasgo no 1º tiro
    scene.add(mesh);
    return mesh;
  }
  const quad = () => new THREE.PlaneGeometry(2, 2);
  const meshes = {
    holes: batch(quad(), onWall, DECALS, 1), slashes: batch(quad(), onWall, SLASHES, 1), puffs: batch(quad(), cloud, PUFFS, 2),
    bits: batch(new THREE.IcosahedronGeometry(0.6, 0), matte(0xffffff, { flatShading: true }), BITS),
    sparks: batch(streak, new THREE.MeshBasicMaterial({ ...glow, blending: THREE.AdditiveBlending }), SPARKS, 3),
    tracers: batch(streak, new THREE.MeshBasicMaterial(glow), TRACERS, 4),
  };
  let warm = 3;

  let muzzle = null;
  let amount = CONFIG.quality[CONFIG.settings.quality].particles;
  let category = 'rifle';

  const x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), p = new THREE.Vector3(), v = new THREE.Vector3(), q = new THREE.Vector3(), back = new THREE.Vector3();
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
  function tint(mesh, i, color, k = 1) { const c = mesh.userData.tints.array, o = i * 3; c[o] = color.r * k; c[o + 1] = color.g * k; c[o + 2] = color.b * k; }
  function tintSprite(mesh, i, color, alpha, cell) {
    const c = mesh.userData.tints.array, o = i * 4, a = mesh.geometry.attributes.cell.array;
    c[o] = color.r; c[o + 1] = color.g; c[o + 2] = color.b; c[o + 3] = alpha;
    a[i * 2] = cell % COLUMNS; a[i * 2 + 1] = Math.floor(cell / COLUMNS);
  }
  function commit(mesh, n) {
    if (n > 0) {
      mesh.instanceMatrix.needsUpdate = mesh.userData.tints.needsUpdate = true;
      if (mesh.geometry.attributes.cell) mesh.geometry.attributes.cell.needsUpdate = true;
    }
    mesh.count = n;
    mesh.visible = n > 0;
  }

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
    if (shift) at.addScaledVector(axis, shift * radius * 0.85);
  }
  function mark(set, point, normal, sx, sy, angle, color, cell) {
    z.copy(normal).normalize();
    x.crossVectors(Math.abs(z.y) > 0.9 ? SIDE : UP, z).normalize();
    y.crossVectors(z, x);
    p.copy(point);
    if (set === holes) { keepOnFace(p, z, x, sx * 0.9); keepOnFace(p, z, y, sx * 0.5); }
    const c = Math.cos(angle), s = Math.sin(angle);
    q.copy(x).multiplyScalar(c).addScaledVector(y, s);
    v.crossVectors(z, q);
    const i = set.next;
    p.addScaledVector(z, 0.002 + (i % 8) * 0.0004); // marcas sobrepostas não piscam
    put(set.mesh, i, q, v, z, sx, sy, 1, p);
    tintSprite(set.mesh, i, color, 1, cell);
    set.next = (i + 1) % set.max;
    set.used = Math.min(set.used + 1, set.max);
    commit(set.mesh, set.used);
  }

  // ---- partículas: posição calculada direto da idade, igual em qualquer FPS
  const make = (n) => Array.from({ length: n }, () => ({
    live: false, age: 0, life: 1, drag: 3, gravity: 0, size: 0.1, stretch: 0, spin: 0, roll: 0, alpha: 1, cell: 0,
    at: new THREE.Vector3(), vel: new THREE.Vector3(), axis: new THREE.Vector3(), color: new THREE.Color(),
  }));
  const pool = (mesh, n) => ({ mesh, items: make(n), next: 0, on: false });
  const puffs = pool(meshes.puffs, PUFFS), bits = pool(meshes.bits, BITS), sparkles = pool(meshes.sparks, SPARKS);

  /** velocidade = normal * push + espalhamento aleatório */
  function spawn(set, point, normal, push, scatter, color) {
    const o = set.items[set.next = (set.next + 1) % set.items.length];
    set.on = true;
    o.live = true; o.age = 0; o.spin = rand(-14, 14); o.roll = rand(0, 6.28);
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

  /** Poeira em duas camadas: um sopro denso e rápido e uma nuvem fraca que demora a sumir. */
  function dust(point, normal, color, n, size, alpha = 0.8) {
    for (let i = many(n); i > 0; i--) {
      const slow = i % 3 === 1;
      const o = spawn(puffs, point, normal, slow ? rand(0.3, 0.8) : rand(0.6, 2.4), slow ? 0.35 : 0.6, color);
      o.life = slow ? rand(0.7, 1) : rand(0.3, 0.5); o.drag = 5; o.gravity = slow ? -0.12 : 0.3; o.spin = rand(-0.8, 0.8);
      o.size = size * (slow ? rand(1.2, 1.6) : rand(0.6, 1)); o.alpha = alpha * (slow ? 0.55 : 1); o.cell = Math.random() < 0.5 ? CELL.smoke : CELL.smoke2;
    }
  }
  function chips(point, normal, color, n, size) {
    for (let i = many(n); i > 0; i--) {
      const o = spawn(bits, point, normal, rand(0.8, 2.6), 1.3, color);
      o.life = rand(0.35, 0.6); o.drag = 1.2; o.gravity = 11; o.size = size * rand(0.45, 1.2); o.color.multiplyScalar(rand(0.75, 1.1));
    }
  }
  function sparks(point, normal, n, size) {
    for (let i = many(n); i > 0; i--) {
      const o = spawn(sparkles, point, normal, rand(1, 4.5), 3, Math.random() < 0.6 ? C.hot : C.ember);
      o.life = rand(0.1, 0.32); o.drag = 3; o.gravity = 9; o.size = size * rand(0.7, 1.2); o.stretch = rand(16, 34);
    }
  }

  function drawPuff(o, n, k) {
    z.subVectors(camera.position, p);
    const dist = z.length() || 1; z.divideScalar(dist);
    const s = o.size * (0.45 + 0.75 * (1 - Math.exp(-5 * k)));
    p.addScaledVector(z, Math.min(s * 0.6, dist * 0.3)); // à frente do ponto: não é cortada pela parede
    x.crossVectors(Math.abs(z.y) > 0.98 ? SIDE : UP, z).normalize(); y.crossVectors(z, x);
    const a = o.roll + o.spin * o.age, c = Math.cos(a), sn = Math.sin(a);
    q.copy(x).multiplyScalar(c).addScaledVector(y, sn); v.crossVectors(z, q);
    put(meshes.puffs, n, q, v, z, s, s, 1, p);
    // perto demais do olho ela some, para não tampar a visão
    tintSprite(meshes.puffs, n, o.color, o.alpha * (1 - k) ** 1.4 * Math.min(dist / 0.8, 1), o.cell);
  }
  function drawSpark(o, n, k, e) {
    y.copy(o.vel).multiplyScalar(e); y.y -= o.gravity * o.age;
    y.normalize();
    z.subVectors(camera.position, p);
    x.crossVectors(y, z);
    if (x.lengthSq() < 1e-8) x.crossVectors(y, Math.abs(y.y) > 0.9 ? SIDE : UP);
    x.normalize(); z.crossVectors(x, y);
    put(meshes.sparks, n, x, y, z, o.size, o.size * o.stretch * (1 - k * 0.6), 1, p);
    tint(meshes.sparks, n, o.color, 1 - k * k);
  }
  function drawBit(o, n, k) { // gira em torno de um eixo próprio
    y.copy(o.axis);
    x.crossVectors(y, Math.abs(y.y) > 0.9 ? SIDE : UP).normalize();
    z.crossVectors(x, y);
    const a = o.spin * o.age, s = o.size * (1 - k ** 3);
    q.copy(x).multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a));
    z.crossVectors(q, y);
    put(meshes.bits, n, q, y, z, s, s * 0.35, s * 0.6, p);
    tint(meshes.bits, n, o.color);
  }
  function drawParticles(set, dt) {
    let n = 0;
    for (let i = 0; i < set.items.length; i++) {
      const o = set.items[i];
      if (!o.live) continue;
      if (o.age >= o.life) { o.live = false; continue; }
      const k = o.age / o.life, e = Math.exp(-o.drag * o.age);
      p.copy(o.at).addScaledVector(o.vel, (1 - e) / o.drag);
      p.y -= 0.5 * o.gravity * o.age * o.age;
      if (set === puffs) drawPuff(o, n, k); else if (set === sparkles) drawSpark(o, n, k, e); else drawBit(o, n, k);
      o.age += dt; // só depois de desenhar: o quadro do tiro já mostra o nascimento
      n++;
    }
    commit(set.mesh, n);
    set.on = n > 0;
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
      put(meshes.tracers, n, x, y, z, w, Math.max(b - a, 0.01), 1, p);
      n++;
    }
    commit(meshes.tracers, n);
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
    const half = (HOLE[category] || HOLE.rifle) * rand(0.88, 1.12);
    mark(holes, e.point, e.normal, half, half, rand(-s.turn, s.turn), s.raw, s.cells[Math.floor(Math.random() * s.cells.length)]);
    dust(e.point, e.normal, s.dustColor, s.dust * big, 0.26 * size * big);
    chips(e.point, e.normal, s.chipColor, s.chips * big, 0.036 * size);
    sparks(e.point, e.normal, s.sparks * big, 0.009 * size);
  });
  bus.on('knifeHit', (e) => {
    if (e.target !== 'world') return; // no corpo, quem responde é o evento 'hit'
    const s = SURFACES[e.surface] || SURFACES.concrete, long = e.heavy ? 0.2 : 0.15;
    mark(slashes, e.point, e.normal, long, long * 0.26, e.heavy ? rand(1.2, 1.5) : rand(0.35, 0.75) * (Math.random() < 0.5 ? 1 : -1), s.raw, CELL.scratch);
    dust(e.point, e.normal, s.dustColor, 2, 0.05, 0.35);
    chips(e.point, e.normal, s.chipColor, s.chips * 0.6, 0.012);
    sparks(e.point, e.normal, s.sparks * 0.7, 0.004);
  });
  bus.on('hit', (e) => { // só pano e poeira
    const head = e.part === 'head', size = sizeFor(e.point);
    back.copy(e.direction).negate(); // de volta para quem atirou
    dust(e.point, back, C.cloth, head ? 4 : 3, (head ? 0.26 : 0.21) * size, 0.75);
    chips(e.point, back, C.fleck, head ? 5 : 3, 0.016 * size);
  });
  bus.on('respawn', (e) => { // anel fraco de poeira no chão
    const at = e.character?.position;
    if (!at) return;
    for (let i = many(14), n = i; i > 0; i--) {
      const a = (i / n) * Math.PI * 2;
      p.set(at.x + Math.cos(a) * 0.3, at.y + 0.1, at.z + Math.sin(a) * 0.3);
      const o = spawn(puffs, p, UP, 0, 0, C.ground);
      o.vel.set(Math.cos(a) * 2.6, rand(0.1, 0.5), Math.sin(a) * 2.6);
      o.life = rand(0.6, 0.9); o.drag = 5; o.gravity = -0.1; o.spin = rand(-0.6, 0.6); o.size = rand(0.2, 0.3); o.alpha = 0.45; o.cell = i % 2 ? CELL.smoke : CELL.smoke2;
    }
  });

  const isIdle = (k) => {
    if (k === 'holes') return !holes.used;
    if (k === 'slashes') return !slashes.used;
    return !(k === 'tracers' ? tracersOn : k === 'puffs' ? puffs.on : k === 'bits' ? bits.on : sparkles.on);
  };

  return {
    setMuzzleSource(fn) { muzzle = fn; },
    update(dt) {
      if (warm > 0) warm--;
      if (tracersOn) tracersOn = drawTracers(dt);
      if (puffs.on) drawParticles(puffs, dt);
      if (bits.on) drawParticles(bits, dt);
      if (sparkles.on) drawParticles(sparkles, dt);
      if (warm > 0) for (const k in meshes) { const m = meshes[k]; if (!m.count) m.instanceMatrix.array.fill(0, 0, 16); m.count = Math.max(m.count, 1); m.visible = true; m.instanceMatrix.needsUpdate = true; }
      else if (warm === 0) { warm = -1; for (const k in meshes) if (isIdle(k)) commit(meshes[k], 0); }
    },
    reset() {
      for (const t of tracers) t.live = false;
      for (const set of [puffs, bits, sparkles]) for (const o of set.items) o.live = false;
      holes.next = holes.used = slashes.next = slashes.used = 0;
      for (const k in meshes) commit(meshes[k], 0);
      warm = 3;
    },
    setQuality(quality) {
      amount = quality.particles;
      warm = 3; // main.js refaz os materiais: compila de novo fora da hora do tiro
    },
    debug: { meshes },
  };
}
