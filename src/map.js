// Dados do mapa de teste: só números e cores, sem Three.js. Metros; Y para cima.
// Base A (coral) em x negativo, base B (verde-azulada) em x positivo. Corredor do meio em z = 0,
// túnel coberto ao norte (z negativo) e pátio com plataforma e rampas ao sul (z positivo).
import { PALETTE as P } from './look.js';

export const BOUNDS = { minX: -28, maxX: 28, minZ: -20, maxZ: 20 };
const WALL = 4.6, SKY = 40;
// kind = desenho feito no shader: 0 liso, 1 caixa de madeira, 2 parede, 3 contêiner, 4 piso
export const KIND = { plain: 0, crate: 1, wall: 2, container: 3, floor: 4 };

const C = {
  cream: P.cream, coral: P.coral, teal: P.teal, lemon: P.lemon, plum: P.plum, pink: P.pink, metal: P.metal,
  coralSoft: 0xffa58c, tealSoft: 0x74cfd0, plumSoft: 0xb58ac4, sky: 0x9be0e4, wood: 0xd08a4e, woodDark: 0xb86b3a, woodLight: 0xe6ad6b,
  floor: 0xe3d3b8, floorMid: 0xd9c6c4, floorTunnel: 0xcdbbd8, sand: 0xf3cf86, floorA: 0xf0b9a0, floorB: 0xa4d6d0, stone: 0xe9dcc6,
};

export const solids = [];   // caixas e rampas (visual + tiro + colisão)
export const floors = [];   // retângulos pintados no piso; o último vence
export const decals = [];   // polígonos planos (letras, setas) a 8 mm da superfície

function box(x0, x1, z0, z1, y0, y1, o = {}) {
  const s = { x0, x1, y0, y1, z0, z1, axis: null, h0: y1, h1: y1, surface: 'concrete', color: C.cream, top: null, bands: null, kind: KIND.plain, move: true, ray: true, draw: true, cap: y1 >= 3.3 && y1 < 20, ...o };
  solids.push(s);
  return s;
}
// Rampa: altura h0 no lado mínimo do eixo e h1 no lado máximo.
const ramp = (x0, x1, z0, z1, axis, h0, h1, o) => box(x0, x1, z0, z1, 0, Math.max(h0, h1), { axis, h0, h1, cap: false, ...o });
const wall = (x0, x1, z0, z1, base, o) => box(x0, x1, z0, z1, 0, WALL, { kind: KIND.wall, bands: [[1.1, base], [4.2, C.cream], [WALL, base]], top: base, ...o });
const low = (x0, x1, z0, z1, h, color, y = 0) => box(x0, x1, z0, z1, y, y + h, { color: C.stone, bands: [[y + h - 0.16, C.stone], [y + h, color]], top: color });
const crate = (x, z, s, h = s, y = 0, d = s) => box(x, x + s, z, z + d, y, y + h, { surface: 'wood', kind: KIND.crate, color: h >= 2 ? C.woodDark : h <= 0.5 ? C.woodLight : C.wood });
const container = (x0, x1, z0, z1, color) => box(x0, x1, z0, z1, 0, 2.4, { surface: 'metal', kind: KIND.container, color });
const paint = (x0, x1, z0, z1, color, surface = null) => floors.push({ x0, x1, z0, z1, color, surface });

// ---------- Piso ----------
paint(-44, 44, -44, 44, C.sand, 'sand');
paint(-28, 28, -20, 20, C.floor, 'concrete');
paint(-28, -18, -20, 20, C.floorA);
paint(18, 28, -20, 20, C.floorB);
paint(-18, 18, -5, 5, C.floorMid);
paint(-17.4, 17.4, -20, -12, C.floorTunnel);
paint(-18, 18, 11, 20, C.sand, 'sand');
// faixas do meio, da entrada das bases e dos conectores
for (let x = -17; x < 17; x += 2) paint(x, x + 1.1, 0.35, 0.55, C.cream);
paint(-18.3, -18, -5, 5, C.coral); paint(18, 18.3, -5, 5, C.teal);
paint(-18.3, -18, -17, -14.6, C.coral); paint(18, 18.3, -15, -12.4, C.teal);
paint(-18.3, -18, 16.8, 20, C.coral); paint(18, 18.3, 11, 14.2, C.teal);
for (const [a, b] of [[-13, -10], [7, 10]]) { paint(a, b, -5.25, -5, C.lemon); paint(a, b, -12, -11.75, C.lemon); }
for (const [a, b] of [[-9, -6], [6, 9]]) { paint(a, b, 5, 5.25, C.lemon); paint(a, b, 10.75, 11, C.lemon); }
// quadro de nascimento de cada base
for (const [x0, col] of [[-27.4, C.coral], [24.4, C.teal]]) { paint(x0, x0 + 3, -1, 3, col); paint(x0 + 0.2, x0 + 2.8, -0.8, 2.8, C.cream); }

// ---------- Muro externo (com limite invisível até 40 m) ----------
const outer = (x0, x1, z0, z1, col) => box(x0, x1, z0, z1, 0, 5, { kind: KIND.wall, bands: [[1.1, col], [4.6, C.cream], [5, col]], top: col });
outer(-29, -28, -21, 21, C.coral); outer(28, 29, -21, 21, C.teal);
for (const [z0, z1] of [[-21, -20], [20, 21]]) { outer(-28, -18, z0, z1, C.coral); outer(-18, 18, z0, z1, z0 < 0 ? C.plum : C.lemon); outer(18, 28, z0, z1, C.teal); }

// ---------- Prédios entre as rotas ----------
wall(-18, -13, -12, -5, C.coral); wall(-10, 7, -12, -5, C.plum); wall(10, 18, -12, -5, C.teal);
wall(-18, -9, 5, 11, C.coral); wall(-6, 6, 5, 11, C.lemon); wall(9, 18, 5, 11, C.teal);
// portas das rotas laterais
const lintel = (x0, x1, z0, z1, col) => box(x0, x1, z0, z1, 2.7, WALL, { kind: KIND.wall, bands: [[3.0, col], [4.2, C.cream], [WALL, col]], top: col });
wall(-18, -17.4, -20, -17, C.coral); wall(-18, -17.4, -14.6, -12, C.coral); lintel(-18, -17.4, -17, -14.6, C.coral);
wall(17.4, 18, -20, -15, C.teal); wall(17.4, 18, -12.4, -12, C.teal); lintel(17.4, 18, -15, -12.4, C.teal);
wall(-18, -17.4, 11, 16.8, C.coral); wall(17.4, 18, 14.2, 20, C.teal);

// ---------- Túnel (norte), claro por dentro ----------
const tun = { bands: [[1.1, C.plumSoft], [4.2, C.cream], [WALL, C.plum]], top: C.plum };
wall(-10, -2, -20, -16.6, C.plum, tun); wall(-2, 2, -20, -18.2, C.plum, tun); wall(2, 7, -20, -16.6, C.plum, tun);
for (const [a, b] of [[-10, -5], [-3.5, 1], [2.5, 7]]) box(a, b, -16.6, -12, 3, 3.4, { color: C.lemon, top: C.lemon });
box(-2, 1, -18.2, -16.6, 3, 3.4, { color: C.lemon, top: C.lemon });
crate(-6.5, -13, 1); crate(3.5, -16.6, 1.5); low(-0.15, 0.15, -14.4, -12, 0.95, C.lemon);
// pátio oeste e pátio leste do túnel
crate(-12.2, -20, 2.2); crate(-13.7, -20, 1.5); crate(-14.7, -20, 1, 0.5); crate(-16.2, -13.4, 1.4, 1);
container(10, 16, -20, -17.6, C.coral); crate(8.5, -20, 1.5); crate(8.9, -18.5, 1, 0.5); low(12, 14.6, -14.6, -14.3, 0.95, C.teal);

// ---------- Meio ----------
// escada: degraus visuais + rampa lisa invisível para os pés
{
  const n = 12, run = 0.4, rise = 0.2, x = -9.2, z0 = -5, z1 = -3.4;
  for (let i = 0; i < n; i++) box(x + i * run, x + (i + 1) * run, z0, z1, 0, (i + 1) * rise, { move: false, color: C.stone, top: i % 2 ? C.lemon : C.cream });
  ramp(x - run, x + (n - 1) * run, z0, z1, 'x', 0, n * rise, { draw: false, ray: false });
  box(x + (n - 1) * run, x + n * run, z0, z1, 0, n * rise, { draw: false, ray: false });
}
box(-4.4, 5.6, -5, -2.8, 2.2, 2.4, { surface: 'wood', color: C.plum, top: C.woodLight });
low(-4.4, 4, -2.9, -2.8, 0.8, C.lemon, 2.4); low(-4.4, -4.3, -3.4, -2.9, 0.8, C.lemon, 2.4);
box(-4.4, -4.15, -3.05, -2.8, 0, 2.2, { color: C.lemon }); box(5.35, 5.6, -3.05, -2.8, 0, 2.2, { color: C.lemon });
crate(5.6, -5, 1.4, 1.5); crate(5.7, -3.6, 0.8, 0.5);
// arco central
box(-0.4, 0.4, 3.6, 5, 0, 5.1, { kind: KIND.wall, bands: [[1.1, C.lemon], [4.5, C.cream], [5.1, C.lemon]], top: C.lemon });
box(-0.4, 0.4, -5, 3.6, 4.5, 5.1, { color: C.lemon });
low(-12.3, -12, -3.4, -0.4, 0.95, C.coral); low(12, 12.3, -3.4, -0.2, 0.95, C.teal);
crate(-15, 3.5, 1.5); crate(-13.5, 4, 1); crate(-12.5, 4.2, 0.8, 0.5);
crate(2, -0.5, 1); crate(3, -0.4, 0.8, 0.5);
crate(15, 2.8 + 0.6, 1.6, 2.2); crate(13.5, 3.5, 1.5); crate(12.5, 4, 1);

// ---------- Conectores ----------
crate(-9, 7, 1); wall(6, 7.6, 7.5, 7.9, C.lemon); low(8.9, 10, -9, -8.7, 1.1, C.lemon); crate(-13, -9.5, 1);

// ---------- Pátio sul: plataforma baixa e rampas ----------
box(-4, 5, 15, 20, 0, 1, { surface: 'wood', color: C.wood, top: C.woodLight });
ramp(-8, -4, 15, 20, 'x', 0, 1, { surface: 'wood', color: C.wood, top: C.coralSoft });
ramp(5, 8.2, 15, 20, 'x', 1, 0, { surface: 'wood', color: C.wood, top: C.tealSoft });
crate(-0.5, 17, 1, 1, 1); crate(0.5, 17.1, 0.8, 0.5, 1); low(-3, 2.5, 15, 15.25, 0.8, C.coral, 1);
crate(-17.4, 11, 2.2); crate(-15.2, 11, 1); crate(-12, 11, 1.5); crate(-10.5, 11, 1);
low(10, 13, 14, 14.3, 0.95, C.teal); container(10.9, 16.9, 17.6, 20, C.teal); crate(9.4, 18.5, 1.5); crate(9.6, 17.5, 1, 0.5);
low(-13, -12.7, 15.5, 18.4, 0.95, C.coral);

// ---------- Base A ----------
crate(-28, -20, 2.2); crate(-25.8, -20, 1.5); crate(-24.3, -20, 1);
container(-21.6, -19.2, -12.5, -6.5, C.teal); crate(-21.1, -6.5, 1.5); crate(-22.1, -6.3, 1, 0.5);
low(-24, -20, 10, 10.3, 0.95, C.coral); crate(-27, -7, 1.4, 1);
for (const [x, z] of [[-23.3, 12], [-23.3, 18.7]]) box(x, x + 0.3, z, z + 0.3, 0, 3, { color: C.coral });
box(-28, -23, 12, 19, 3, 3.3, { color: C.coralSoft, top: C.coral });
crate(-28, 14.5, 1.5); crate(-26.5, 14.8, 1); crate(-28, 13.7, 0.8, 0.5);
// ---------- Base B ----------
crate(25.8, 17.8, 2.2); crate(24.3, 18.5, 1.5); crate(23.3, 19, 1);
container(19.2, 21.6, 5.2, 10.2, C.coral); crate(21.6, 7, 1.5); crate(21.8, 8.5, 1, 0.5);
low(20, 24, -9.3, -9, 0.95, C.teal); crate(25.6, 7, 1.4, 1);
for (const [x, z] of [[23, -19], [23, -12.3]]) box(x, x + 0.3, z, z + 0.3, 0, 3, { color: C.teal });
box(23, 28, -19, -12, 3, 3.3, { color: C.tealSoft, top: C.teal });
crate(26.5, -16, 1.5); crate(25.5, -15.8, 1); crate(27.2, -14.5, 0.8, 0.5);

// ---------- Biombos altos: cantos cegos na frente dos portões laterais ----------
const screen = (x0, x1, z0, z1, col) => box(x0, x1, z0, z1, 0, 2.6, { kind: KIND.wall, bands: [[1.1, col], [2.4, C.cream], [2.6, col]], top: col });
screen(-21.6, -21.3, 14, 16.6, C.coral); screen(20.9, 21.2, -16, -13.2, C.teal);
low(-22.6, -22.3, 5.2, 8, 0.95, C.coral); crate(-21.5, 6, 1); crate(21.5, -5.6, 1.5); crate(23, -5.6, 1);
crate(1.6, 11, 1.2);

// ---------- Cidade ao fundo (fora do mapa) ----------
const city = (x0, x1, z0, z1, h, color) => box(x0, x1, z0, z1, 0, h, { move: false, cap: false, color, top: C.cream, bands: [[h * 0.55, color], [h * 0.62, C.cream], [h - 0.7, color], [h, C.cream]] });
city(-42, -35, -20, -11, 11, C.pink); city(-41, -34, -7, 4, 8.5, C.sky); city(-42, -35, 8, 19, 12.5, C.lemon);
city(35, 42, -19, -9, 12, C.sky); city(34, 41, -5, 6, 9, C.pink); city(35, 42, 10, 20, 11, C.plumSoft);
city(-24, -13, -36, -29, 10, C.tealSoft); city(-9, 3, -37, -29, 13, C.coralSoft); city(7, 20, -36, -28, 9.5, C.lemon);
city(-21, -9, 29, 36, 9, C.plumSoft); city(-4, 9, 29, 37, 11.5, C.sky); city(13, 24, 29, 36, 10, C.pink);

// ---------- Letras e setas ----------
// n: '+x','-x','+z','-z' (parede) ou 'up' (piso; rot em radianos). Coordenadas u (direita) e v (cima) de quem olha.
const decal = (at, n, color, polys, scale = 1, rot = 0) => decals.push({ at, n, color, polys, scale, rot });
const LETTER = {
  A: [[[-0.5, 0], [-0.24, 0], [0.12, 1], [-0.12, 1]], [[0.24, 0], [0.5, 0], [0.12, 1], [-0.12, 1]], [[-0.3, 0.22], [0.3, 0.22], [0.24, 0.42], [-0.24, 0.42]]],
  B: [[[-0.42, 0], [-0.16, 0], [-0.16, 1], [-0.42, 1]],
    ...[[0, 0.55], [0.45, 1]].flatMap(([a, b]) => [
      [[-0.16, a], [0.2, a], [0.4, a + 0.17], [-0.16, a + 0.17]], [[-0.16, b - 0.17], [0.4, b - 0.17], [0.2, b], [-0.16, b]],
      [[0.16, a + 0.17], [0.4, a + 0.17], [0.4, b - 0.17], [0.16, b - 0.17]]])],
};
const ARROW = [[[-0.5, -0.15], [0.1, -0.15], [0.1, 0.15], [-0.5, 0.15]], [[0.1, -0.4], [0.5, 0], [0.1, 0.4]]];
decal([-28, 1.35, 1], '+x', C.coral, LETTER.A, 2.7); decal([28, 1.35, 1], '-x', C.teal, LETTER.B, 2.7);
for (const [x, l, c] of [[-15.5, 'A', C.coral], [14, 'B', C.teal]]) { decal([x, 1.7, -5], '+z', c, LETTER[l], 1.7); decal([x + (l === 'A' ? 2 : -0.5), 1.7, 5], '-z', c, LETTER[l], 1.7); }
decal([-13.5, 1.7, -12], '-z', C.coral, LETTER.A, 1.7); decal([14, 1.7, -12], '-z', C.teal, LETTER.B, 1.7);
decal([-13.5, 1.9, 11], '+z', C.coral, LETTER.A, 1.7); decal([13.5, 1.7, 11], '+z', C.teal, LETTER.B, 1.7);
decal([-21.5, 0, 2], 'up', C.coral, ARROW, 2.2); decal([21.5, 0, 0], 'up', C.teal, ARROW, 2.2, Math.PI);
decal([-20.4, 0, -15.8], 'up', C.coral, ARROW, 1.6); decal([20.4, 0, -13.7], 'up', C.teal, ARROW, 1.6, Math.PI);
decal([-20.4, 0, 18.4], 'up', C.coral, ARROW, 1.6); decal([20.4, 0, 12.6], 'up', C.teal, ARROW, 1.6, Math.PI);

// alvo pintado (anéis sem sobreposição)
const N = 16, dir = (i) => [Math.cos(i / N * Math.PI * 2), Math.sin(i / N * Math.PI * 2)];
const ring = (r0, r1) => Array.from({ length: N }, (_, i) => { const a = dir(i), b = dir(i + 1); return r0 ? [[a[0] * r0, a[1] * r0], [a[0] * r1, a[1] * r1], [b[0] * r1, b[1] * r1], [b[0] * r0, b[1] * r0]] : [[0, 0], [a[0] * r1, a[1] * r1], [b[0] * r1, b[1] * r1]]; });
const target = (at, n, s) => { decal(at, n, P.ink, [...ring(0.88, 1), ...ring(0.52, 0.6)], s); decal(at, n, C.lemon, ring(0.6, 0.88), s); decal(at, n, C.cream, ring(0.22, 0.52), s); decal(at, n, C.coral, ring(0, 0.22), s); };
target([0, 2.7, 20], '-z', 1.3); target([-1.5, 2.65, 5], '-z', 1.1); target([-28, 2.8, -10], '+x', 1.2); target([28, 2.8, 10], '-x', 1.2);
// faixas inclinadas no arco do meio
for (const n of ['-x', '+x']) decal([n === '-x' ? -0.4 : 0.4, 4.5, 0], n, P.ink, Array.from({ length: 9 }, (_, i) => { const u = (n === '-x' ? -4.6 : -3.2) + i * 0.9; return [[u, 0.05], [u + 0.35, 0.05], [u + 0.65, 0.55], [u + 0.3, 0.55]]; }));
// janelas dos prédios do fundo
for (const s of solids.filter((b) => b.y1 > 8)) {
  const z = s.x0 > 0 && s.x0 > 28 ? '-x' : s.x1 < -28 ? '+x' : s.z0 > 0 ? '-z' : '+z';
  const at = z === '-x' ? [s.x0, 0, (s.z0 + s.z1) / 2] : z === '+x' ? [s.x1, 0, (s.z0 + s.z1) / 2] : [(s.x0 + s.x1) / 2, 0, z === '-z' ? s.z0 : s.z1];
  const half = (z[1] === 'x' ? s.z1 - s.z0 : s.x1 - s.x0) / 2, q = [];
  for (let u = -half + 1.2; u < half - 2; u += 2.2) for (const v of [s.y1 * 0.67, s.y1 * 0.55 - 2]) q.push([[u, v], [u + 1.2, v], [u + 1.2, v + 1.5], [u, v + 1.5]]);
  decal(at, z, 0x4a3563, q);
  decals.at(-1).lift = 0.08; // longe: folga maior para a profundidade não cintilar
  for (const [[u, v]] of q) { // o tiro também para na janela
    const L = 0.08, x = z[1] === 'x', sg = z[0] === '+' ? 1 : -1, c = x ? at[2] - sg * (u + 0.6) : at[0] + sg * (u + 0.6), f = x ? at[0] : at[2];
    const a = [Math.min(f, f + sg * L), Math.max(f, f + sg * L)], b = [c - 0.6, c + 0.6];
    box(...(x ? [...a, ...b] : [...b, ...a]), v, v + 1.5, { move: false, draw: false, cap: false });
  }
}

export const capTop = SKY;
export const spawn = { x: -26, y: 0, z: 1, yaw: -Math.PI / 2 };
export const menuCamera = { position: [-26.5, 9.5, 16], target: [-13, 0, -7] };
// Parados: perto do nascimento, no fim da linha da sniper e no recuo do túnel. Móveis: circuitos fechados.
export const bots = [
  { x: -14, z: -1.4, yaw: Math.PI / 2 },
  { x: 23.5, z: 2, yaw: Math.PI / 2 },
  { x: -0.6, z: -17.3, yaw: Math.PI },
  { x: -9.6, z: 2.7, yaw: -Math.PI / 2, route: [{ x: -9.6, z: 2.7, gait: 'walk' }, { x: 9.8, z: 2.7, gait: 'walk' }, { x: 9.8, z: -1.6, gait: 'run' }, { x: -9.6, z: -1.6, gait: 'run' }] },
  { x: -10.8, z: 13.6, yaw: Math.PI, route: [{ x: -10.8, z: 13.6, gait: 'jump' }, { x: -10.8, z: 19, gait: 'walk' }, { x: 8.7, z: 19, gait: 'walk' }, { x: 8.7, z: 13.2, gait: 'crouch' }, { x: 1, z: 13.2, gait: 'crouch' }] },
  { x: -11.2, z: -14.6, yaw: -Math.PI / 2, route: [{ x: -11.2, z: -14.6, gait: 'run' }, { x: 1, z: -15.4, gait: 'run' }, { x: 5, z: -13.7, gait: 'crouch' }, { x: 8, z: -13.7, gait: 'walk' }, { x: 8, z: 1.4, gait: 'run' }, { x: -11.2, z: 1.4, gait: 'run' }] },
];
