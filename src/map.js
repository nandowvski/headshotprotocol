// Dados do campo de treino: só números e cores, sem Three.js. Metros; Y para cima.
// Pátio aberto murado. O jogador nasce a oeste (x negativo) olhando para leste, com a pista de tiro à frente.
// Ao sul (z positivo): pulo, cobertura e plataforma. Ao norte: campo livre, parede de spray e contêiner.
import { PALETTE as P } from './look.js';

export const BOUNDS = { minX: -28, maxX: 28, minZ: -20, maxZ: 20 };
const WALL = 4, SKY = 40;
// kind = material desenhado no shader (ver mapMaterial em world.js)
export const KIND = { concrete: 0, wood: 1, wall: 2, container: 3, floor: 4, paint: 5, siding: 6, metal: 7, glass: 8, crate: 9, parcel: 10, paver: 11, lime: 12 };

const C = {
  crate: 0x9c7a56, crateFrame: 0xb3916a, deck: 0xa88560, deckSide: 0x8a6a49,
  bandWarm: 0x857060, bandCool: 0x6d7870, coping: 0xa9a59a, footing: 0x7d7a72,
  rust: 0x80594a, rustDark: 0x5c4338, shedA: 0x9aa3a3, shedB: 0xa9977d, roofA: 0x87594a, roofB: 0x6f7d80, glass: 0x4d5a62,
};

export const solids = [];   // caixas e rampas (visual + tiro + colisão)
export const floors = [];   // áreas do piso com superfície própria; a última vence
export const decals = [];   // polígonos planos (linhas, números) a poucos milímetros da superfície

function box(x0, x1, z0, z1, y0, y1, o = {}) {
  const s = { x0, x1, y0, y1, z0, z1, axis: null, h0: y1, h1: y1, surface: 'concrete', color: P.concrete, top: null, bands: null, kind: KIND.concrete, move: true, ray: true, draw: true, cap: y1 >= 3.3 && y1 < 20, ...o };
  solids.push(s);
  return s;
}
// Rampa: altura h0 no lado mínimo do eixo e h1 no lado máximo.
const ramp = (x0, x1, z0, z1, axis, h0, h1, o) => box(x0, x1, z0, z1, 0, Math.max(h0, h1), { axis, h0, h1, cap: false, ...o });
// Peças de acabamento: param o tiro, mas o corpo só bate no volume simples (body), para nunca prender.
const trim = (x0, x1, z0, z1, y0, y1, o) => box(x0, x1, z0, z1, y0, y1, { move: false, cap: false, ...o });
const body = (x0, x1, z0, z1, y0, y1, surface) => box(x0, x1, z0, z1, y0, y1, { draw: false, ray: false, surface });

// ---------- Piso ----------
floors.push({ x0: -44, x1: 44, z0: -44, z1: 44, surface: 'sand' });
floors.push({ x0: -28, x1: 28, z0: -3.2, z1: 3.2, surface: 'concrete' });   // pista de tiro
floors.push({ x0: -28, x1: -20, z0: -9.6, z1: 9.6, surface: 'concrete' });  // pátio do nascimento

// ---------- Muro ----------
{
  const side = (x0, x1, z0, z1, band) => box(x0, x1, z0, z1, 0, WALL, { kind: KIND.wall, color: P.plaster, bands: [[0.22, C.footing], [1.15, band], [WALL, P.plaster]] });
  side(-29, -28, -21, 21, C.bandWarm); side(28, 29, -21, 21, C.bandWarm);
  side(-28, 28, -21, -20, C.bandCool); side(-28, 28, 20, 21, C.bandCool);
  const cope = (x0, x1, z0, z1) => trim(x0, x1, z0, z1, WALL, WALL + 0.18, { color: C.coping });
  cope(-29.16, -27.84, -21.16, 21.16); cope(27.84, 29.16, -21.16, 21.16);
  cope(-27.84, 27.84, -21.16, -19.84); cope(-27.84, 27.84, 19.84, 21.16);
  const pier = (x0, x1, z0, z1) => trim(x0, x1, z0, z1, 0, WALL, { color: C.coping });
  for (let x = -24; x <= 24; x += 8) { pier(x - 0.25, x + 0.25, -20, -19.88); pier(x - 0.25, x + 0.25, 19.88, 20); }
  for (let z = -12; z <= 12; z += 8) { pier(-28, -27.88, z - 0.25, z + 0.25); pier(27.88, 28, z - 0.25, z + 0.25); }
}

// ---------- Pulo: caixas de 0,5 m, 1,0 m e 1,5 m (a última só a partir da de 1,0 m) ----------
function crate(x, z, s, h) {
  const b = Math.min(0.12, h * 0.17), i = 0.03, X = x + s, Z = z + s, f = { surface: 'wood', kind: KIND.wood, color: C.crateFrame };
  body(x, X, z, Z, 0, h, 'wood');
  trim(x + i, X - i, z + i, Z - i, 0, h - 0.012, { surface: 'wood', kind: KIND.wood, color: C.crate });
  for (const [a, c] of [[x, z], [X - b, z], [x, Z - b], [X - b, Z - b]]) trim(a, a + b, c, c + b, 0, h, f);
  for (const y of [0, h - b]) {
    for (const c of [z, Z - b]) trim(x + b, X - b, c, c + b, y, y + b, f);
    for (const a of [x, X - b]) trim(a, a + b, z + b, Z - b, y, y + b, f);
  }
}
crate(-21, 12.2, 1.1, 0.5); crate(-18.7, 12.2, 1.1, 1); crate(-16.4, 12, 1.5, 1.5);

// ---------- Cobertura: mureta para agachar e parede para espiar ----------
function cover(x0, x1, z0, z1, h) {
  body(x0, x1, z0, z1, 0, h, 'concrete');
  trim(x0 + 0.03, x1 - 0.03, z0 + 0.03, z1 - 0.03, 0, h - 0.09, { kind: KIND.wall, color: P.plaster, bands: [[Math.min(0.5, h * 0.3), C.bandCool], [h - 0.09, P.plaster]] });
  trim(x0, x1, z0, z1, h - 0.09, h, { color: C.coping });
}
cover(-8, -7.66, 10.6, 13.8, 0.95); cover(-3, -2.66, 11.4, 13.1, 2.5);

// ---------- Rampa, plataforma de 1 m e degraus ----------
{
  const o = { surface: 'wood', kind: KIND.wood, color: C.deckSide, top: C.deck };
  ramp(3, 8, 13, 17, 'x', 0, 1, o);
  box(8, 13, 13, 17, 0, 1, o);
  const n = 5, run = 0.4, rise = 0.2;
  for (let i = 1; i < n; i++) trim(13 + (i - 1) * run, 13 + i * run, 13, 17, 0, 1 - i * rise, { color: P.concrete, top: C.coping });
  ramp(13, 13 + n * run, 13, 17, 'x', 1, 0, { draw: false, ray: false }); // os pés sobem liso
}

// ---------- Contêiner ----------
{
  const x0 = 14, x1 = 20, z0 = -18.4, z1 = -16, h = 2.6, i = 0.05, b = 0.16, m = { surface: 'metal' };
  body(x0, x1, z0, z1, 0, h, 'metal');
  trim(x0 + i, x1 - i, z0 + i, z1 - i, 0.06, h - 0.04, { ...m, kind: KIND.container, color: C.rust });
  const f = { ...m, kind: KIND.metal, color: C.rustDark };
  for (const x of [x0, x1 - b]) for (const z of [z0, z1 - b]) trim(x, x + b, z, z + b, 0, h, f);
  for (const y of [0, h - b]) {
    for (const z of [z0, z1 - b]) trim(x0 + b, x1 - b, z, z + b, y, y + b, f);
    for (const x of [x0, x1 - b]) trim(x, x + b, z0 + b, z1 - b, y, y + b, f);
  }
  for (const z of [-17.75, -17.4, -17.04, -16.69]) trim(x0 + 0.01, x0 + 0.045, z, z + 0.04, b, h - b, { ...m, kind: KIND.metal, color: P.metal }); // travas da porta
}

// ---------- Paredes de teste para varar: vidro, chapa de 5 cm e metal de 30 cm, com um bot atrás de cada ----------
{
  const z = -17, H = 2.2, f = { surface: 'metal', kind: KIND.metal, color: C.rustDark }, p = 0.12;
  for (const [cx, thick, o] of [[0, 0.05, { surface: 'glass', kind: KIND.glass }], [5.5, 0.05, { surface: 'metal', kind: KIND.siding, color: P.metal }], [10.7, 0.3, { surface: 'metal', kind: KIND.siding, color: P.metal }]]) {
    const x0 = cx - 1.3, x1 = cx + 1.3, d = Math.max(thick, 0.1) / 2 + 0.02, t = thick / 2;
    body(x0, x1, z - d, z + d, 0, H, 'metal');
    for (const x of [x0, x1 - p]) trim(x, x + p, z - d, z + d, 0, H, f);
    for (const y of [0, H - p]) trim(x0 + p, x1 - p, z - d, z + d, y, y + p, f);
    trim(x0 + p, x1 - p, z - t, z + t, p, H - p, o);
  }
}

// ---------- Galpões fora do muro ----------
function shed(x0, x1, z0, z1, eave, ridge, axis, color, top) {
  const o = { move: false, kind: KIND.siding, surface: 'metal', color, top }, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  if (axis === 'z') { ramp(x0, x1, z0, mz, 'z', eave, ridge, o); ramp(x0, x1, mz, z1, 'z', ridge, eave, o); }
  else { ramp(x0, mx, z0, z1, 'x', eave, ridge, o); ramp(mx, x1, z0, z1, 'x', ridge, eave, o); }
}
shed(33.5, 43, -18, -5, 6.4, 8.6, 'z', C.shedA, C.roofA); shed(35, 43.5, 8, 18, 5.6, 7.6, 'z', C.shedB, C.roofB);
shed(-8, 8, -38, -29, 5.8, 8, 'z', C.shedB, C.roofA); shed(-24, -12, 29, 39, 5.8, 8, 'x', C.shedA, C.roofB);

// ---------- Pintura ----------
// n: '+x','-x','+z','-z' (parede) ou 'up' (piso; rot em radianos). Coordenadas u (direita) e v (cima) de quem olha.
const decal = (at, n, color, polys, o = {}) => decals.push({ at, n, color, polys, scale: 1, rot: 0, lift: 0.008, ...o });
const rect = (u0, u1, v0, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
const FACE_EAST = -Math.PI / 2; // letra em pé para quem olha para leste
// Números de estêncil: segmentos com pontas chanfradas, em caixa de 0,56 x 1.
const T = 0.16, K = 0.02, G = 0.012;
const across = (v) => [[-0.28 + K + G, v], [0.28 - K - G, v], [0.28 - G, v + T / 2], [0.28 - K - G, v + T], [-0.28 + K + G, v + T], [-0.28 + G, v + T / 2]];
const down = (u, v0, v1) => [[u, v0 + K], [u + T / 2, v0], [u + T, v0 + K], [u + T, v1 - K], [u + T / 2, v1], [u, v1 - K]];
const SEG = { a: across(1 - T), g: across(0.5 - T / 2), d: across(0), f: down(-0.28, 0.5 + G, 1 - G), e: down(-0.28, G, 0.5 - G), b: down(0.28 - T, 0.5 + G, 1 - G), c: down(0.28 - T, G, 0.5 - G), l: down(-0.28, G, 1 - G), r: down(0.28 - T, G, 1 - G) };
const GLYPH = { 0: 'adlr', 1: 'r', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd' };
function text(str, width = 1, height = 1) {
  const out = [], adv = (ch) => (ch === ',' ? 0.24 : ch === '1' ? 0.4 : 0.7);
  let u = -[...str].reduce((s, ch) => s + adv(ch), 0) / 2;
  for (const ch of str) {
    const c = u + adv(ch) / 2;
    const polys = ch === ',' ? [[[-0.08, -0.14], [0.02, -0.14], [0.08, 0.13], [-0.07, 0.13]]] : [...GLYPH[ch]].map((k) => (ch === '1' ? SEG[k].map(([a, b]) => [a - 0.2, b]) : SEG[k]));
    for (const p of polys) out.push(p.map(([a, b]) => [(a + c) * width, b * height]));
    u += adv(ch);
  }
  return out;
}
// Pista: linha de tiro e marcas a cada 10 m, com o número antes da linha.
export const FIRE_LINE = -21;
decal([FIRE_LINE, 0, 0], 'up', P.safety, [rect(-0.09, 0.09, -3, 3)]);
for (const d of [10, 20, 30, 40]) {
  decal([FIRE_LINE + d, 0, 0], 'up', P.white, [rect(-0.06, 0.06, -3, 3)]);
  decal([FIRE_LINE + d - 3, 0, 1.9], 'up', P.white, text(String(d), 1.15, 2.6), { rot: FACE_EAST });
}
for (const z of [-3, 3]) decal([0, 0, z], 'up', P.white, [rect(FIRE_LINE + 0.09, 27.4, -0.05, 0.05)], { lift: 0.006 });
// Altura escrita em cada caixa, virada para o nascimento e para o campo.
for (const [x, z, s, h, t] of [[-21, 12.2, 1.1, 0.5, '0,5'], [-18.7, 12.2, 1.1, 1, '1,0'], [-16.4, 12, 1.5, 1.5, '1,5']]) {
  const k = h * 0.42;
  decal([x + s / 2, (h - k) / 2, z + 0.03], '-z', P.woodDark, text(t, k, k), { lift: 0.004 });
}
// Parede de spray: quadriculado de 0,5 m no trecho liso do muro norte.
export const SPRAY = { x: -20, y: 1.75, z: -20 };
{
  const lines = [], w = 2.5, h = 1.5;
  for (let i = -5; i <= 5; i++) lines.push(rect(i * 0.5 - 0.012, i * 0.5 + 0.012, -h, h));
  for (let i = -3; i <= 3; i++) for (let k = -5; k < 5; k++) lines.push(rect(k * 0.5 + 0.012, k * 0.5 + 0.488, i * 0.5 - 0.012, i * 0.5 + 0.012));
  const at = [SPRAY.x, SPRAY.y, SPRAY.z];
  decal(at, '+z', 0xcfcabb, [rect(-w - 0.15, w + 0.15, -h - 0.15, h + 0.15)], { lift: 0.003 });
  decal(at, '+z', 0x6c6a64, lines, { lift: 0.006 });
  decal(at, '+z', P.safety, [rect(-0.18, 0.18, -0.02, 0.02), rect(-0.02, 0.02, 0.02, 0.18), rect(-0.02, 0.02, -0.18, -0.02)], { lift: 0.009 });
}
// Paredes de metal de teste: marca na altura do peito do bot que está atrás e a espessura em cm.
for (const [x, t, name] of [[5.5, 0.05, '5'], [10.7, 0.3, '30']]) {
  const z = -17 + t / 2;
  decal([x, 1.3, z], '+z', P.safety, [rect(-0.2, 0.2, -0.02, 0.02), rect(-0.02, 0.02, 0.02, 0.2), rect(-0.02, 0.02, -0.2, -0.02)], { lift: 0.006 });
  decal([x - 0.85, 1.65, z], '+z', P.white, text(name, 0.28, 0.28), { lift: 0.006 });
}
// Janelas altas dos galpões.
const windows = (at, n, from, to) => { const q = []; for (let u = from; u < to; u += 1.7) q.push(rect(u, u + 1.2, 0, 0.75)); decal(at, n, C.glass, q, { lift: 0.05 }); };
windows([33.5, 4.9, -11.5], '-x', -5.5, 4.6); windows([35, 4.4, 13], '-x', -4, 3); windows([0, 4.5, -29], '+z', -7, 6); windows([-18, 4.5, 29], '-z', -5, 4);

export const capTop = SKY;
export const spawn = { x: -23, y: 0, z: 0, yaw: -Math.PI / 2 };
export const menuCamera = { position: [-19.6, 1.5, 4.9], target: [-14.6, 1.25, 7.0] };
// Parados: inimigo a 12 m, inimigo a 45 m da linha de tiro, aliado a 10 m ao lado. Móveis: circuitos fechados.
export const bots = [
  { team: 'enemy', x: -11.6, z: -4.4, yaw: Math.PI / 2 },
  { team: 'enemy', x: FIRE_LINE + 45, z: 0, yaw: Math.PI / 2 },
  { team: 'ally', x: -16.4, z: 7.4, yaw: Math.PI / 3 },
  { team: 'enemy', x: 3, z: -14, yaw: Math.PI, route: [{ x: 3, z: -14, gait: 'walk' }, { x: 3, z: 6, gait: 'walk' }, { x: 8, z: 6, gait: 'run' }, { x: 8, z: -14, gait: 'run' }] },
  { team: 'enemy', x: -13, z: -9, yaw: -Math.PI / 2, route: [{ x: -13, z: -9, gait: 'run' }, { x: -3, z: -9, gait: 'run' }, { x: -3, z: -15, gait: 'jump' }, { x: -13, z: -15, gait: 'crouch' }] },
  { team: 'ally', x: -3, z: 8.4, yaw: Math.PI / 2, route: [{ x: -3, z: 8.4, gait: 'walk' }, { x: -11, z: 8.4, gait: 'walk' }, { x: -11, z: 5.2, gait: 'walk' }, { x: -3, z: 5.2, gait: 'walk' }] },
  { team: 'enemy', x: -2, z: -4.8, yaw: Math.PI / 2 },
  { team: 'enemy', x: 13, z: 9, yaw: -Math.PI / 2, route: [{ x: 13, z: 9, gait: 'run' }, { x: 20.5, z: 9, gait: 'walk' }, { x: 20.5, z: -11, gait: 'run' }, { x: 13, z: -11, gait: 'crouch' }] },
  { team: 'ally', x: -20, z: -8, yaw: -Math.PI / 2 },
  // Para varar tiro: dois atrás do contêiner e um atrás da parede perto da rampa.
  { team: 'enemy', x: 15.8, z: -19, yaw: Math.PI },
  { team: 'enemy', x: 18.3, z: -19, yaw: Math.PI },
  { team: 'enemy', x: -1.9, z: 12.25, yaw: Math.PI / 2 },
  { team: 'ally', x: -12, z: 18, yaw: -Math.PI / 2, route: [{ x: -12, z: 18, gait: 'run' }, { x: 0, z: 18, gait: 'run' }, { x: 0, z: 15.4, gait: 'walk' }, { x: -12, z: 15.4, gait: 'walk' }] },
  // Atrás do vidro, da chapa de 5 cm e do metal de 30 cm.
  { team: 'enemy', x: 0, z: -18.5, yaw: Math.PI },
  { team: 'enemy', x: 5.5, z: -18.5, yaw: Math.PI },
  { team: 'enemy', x: 10.7, z: -18.5, yaw: Math.PI },
];
