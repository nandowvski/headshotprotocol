// A ilha do Battle Royale: relevo, regiões, construções, árvores e os lugares de loot. Só dados. Metros; x para leste, z para o sul.
// Cada região vira um pedaço separado da malha, para a placa só desenhar o que está na frente da câmera.
import { createParts } from './pecas.js';
import { KIND } from '../map.js';
import { HALF, SEA, createTerrain, noise } from '../br/terreno.js';

const K = KIND, C = { plaster: 0xcfc5ae, brick: 0x9a5f49, white: 0xdcd8cc, blue: 0x5f7f94, green: 0x63705a, olive: 0x6b7050, wood: 0x8f6d4b, dark: 0x4c4338, metal: 0x7d868c, rust: 0x86503a, roof: 0x7c4538, slate: 0x59636b, concrete: 0x9d9a91, sand: 0xc7b182, hay: 0xc4a350, red: 0xa8392c, yellow: 0xc79a34, teal: 0x3f7d7a, stone: 0x85837c };
const BOXES = [C.rust, C.teal, C.blue, C.olive, C.red, C.yellow];

// Planta do Nando (plantas/ilha-battle-royale.png): tudo sai em pixels dela. A escala desenhada seria 1,4 m por pixel; a pé, 0,96 deixa a partida andar (Nando, 30/12: 20% maior que o 0,8 de antes).
const SCALE = 0.96, GROW = SCALE / 0.8, M = (px, py) => [(px - 378) * SCALE, (py - 352) * SCALE], line = (...p) => p.map(([x, y]) => M(x, y));
/** tier: loot da região (0 raro, 1 épico, 2 lendário). O jogador nunca vê isto no mapa. home: centro usado nas medidas das construções abaixo; at: lugar na planta. */
const PLACES = [
  { id: 'fabrica', name: 'Fábrica', home: [0, 0], at: [375, 385], r: 34, y: 7.2, tier: 2, pit: [-20, 20] },
  { id: 'militar', name: 'Base Militar', home: [-100, -4], at: [145, 362], r: 30, y: 7.6, tier: 2, pit: [-104, 24] },
  { id: 'deposito', name: 'Depósito', home: [82, 14], at: [552, 368], r: 27, y: 7, tier: 1, pit: [68, 36] },
  { id: 'porto', name: 'Porto', home: [0, -106], at: [325, 146], r: 28, y: 6.1, tier: 1, pit: [16, -92] },
  { id: 'fazenda', name: 'Fazenda', home: [0, 96], at: [388, 556], r: 29, y: 6.4, tier: 1, pit: [12, 76] },
  { id: 'radio', name: 'Torre de Rádio', home: [-80, -82], at: [190, 208], r: 10, y: 27, tier: 1, pit: [-100, -24] },
  { id: 'farol', name: 'Farol', home: [134, -24], at: [650, 345], r: 12, y: 13, tier: 1, pit: [104, -24] },
  { id: 'praia', name: 'Praia', home: [90, 92], at: [520, 512], r: 24, y: 5.7, tier: 0, pit: [68, 72] },
  { id: 'floresta', name: 'Floresta', home: [-84, 82], at: [238, 500], r: 14, y: 7.4, tier: 0, pit: [-64, 92] },
  { id: 'vila', name: 'Vila de Pescadores', home: [84, -80], at: [498, 206], r: 26, y: 6.3, tier: 0, pit: [72, -60] },
];
export const REGIONS = PLACES.map(({ home, at, pit, ...q }) => { const [x, z] = M(...at), dx = Math.round((x - home[0]) / 4) * 4, dz = Math.round((z - home[1]) / 4) * 4; return { ...q, x: home[0] + dx, z: home[1] + dz, dx, dz, pit }; }); // de 4 em 4 m, para as escadas caírem na malha do relevo
export const RIVERS = [
  line([326, 192], [334, 214], [340, 236], [326, 264], [280, 298], [256, 318], [256, 342], [264, 362], [288, 396], [286, 430], [312, 462], [323, 486], [328, 520], [318, 560], [318, 640]),
  line([340, 236], [358, 243], [380, 256], [404, 276], [432, 302], [442, 340], [466, 376], [496, 402], [518, 414], [546, 430], [592, 456], [660, 500]),
  line([206, 292], [232, 302], [256, 318]),
];
/** x, z, sentido da ponte, meio comprimento. */
const BRIDGES = [[...M(256, 331), 'x', 14], [...M(369, 250), 'z', 16], [...M(508, 409), 'z', 16], [...M(323, 486), 'x', 14], [...M(336, 222), 'x', 14]];
export const ROADS = [
  line([165, 345], [205, 332], [238, 331], [274, 331], [292, 300], [330, 284], [369, 274]), line([369, 274], [369, 226], [364, 190], [352, 172]), line([369, 226], [430, 236], [470, 250], [492, 232]),
  line([274, 331], [308, 390], [312, 440], [341, 486]), line([341, 486], [375, 492], [430, 488], [478, 452], [508, 433]), line([508, 433], [508, 385], [530, 372]), line([375, 492], [380, 520], [388, 545]), line([430, 488], [456, 530], [500, 522]),
  line([375, 492], [375, 415]), line([305, 486], [270, 490], [245, 495]), line([150, 390], [165, 440], [215, 480]), line([575, 372], [612, 365], [640, 350]), line([560, 345], [550, 300], [515, 235]), line([369, 274], [372, 350]),
  line([165, 330], [160, 285], [178, 245], [190, 222]), line([318, 222], [290, 200], [300, 165]), line([354, 222], [369, 226]),
];
/** Contorno da ilha, em pixels da planta. */
const COAST = line([264, 118], [235, 124], [205, 130], [170, 155], [135, 185], [105, 215], [92, 250], [98, 290], [75, 320], [55, 350], [50, 385], [62, 415], [80, 440], [105, 460], [150, 485], [165, 510], [172, 545], [190, 580], [215, 605], [250, 600], [285, 582], [320, 604], [345, 635], [385, 648], [425, 635], [455, 610], [480, 585], [520, 568], [560, 538], [585, 502], [594, 462], [625, 445], [655, 422], [682, 386], [706, 358], [700, 345], [672, 325], [655, 300], [640, 280], [606, 245], [582, 225], [560, 195], [540, 168], [500, 158], [450, 160], [410, 152], [392, 128], [375, 112], [325, 106], [280, 110]);
/** Morros, em pixels da planta: [x, y, altura, largura em metros]. No meio cercam a Fábrica; nas laterais quebram a visão da costa. */
const HILLS = [[190, 208, 7, 100], [120, 262, 6, 40], [332, 322, 12, 46], [344, 456, 10, 38], [432, 462, 11, 40], [430, 372, 6, 28], [420, 322, 7, 30], [407, 212, 9, 36], [440, 190, 6, 34], [469, 318, 12, 42], [516, 306, 8, 32],
  [571, 266, 13, 50], [630, 300, 6, 40], [633, 412, 11, 42], [205, 420, 13, 48], [84, 398, 10, 40], [235, 566, 11, 46], [290, 540, 8, 34], [446, 532, 10, 38], [352, 606, 8, 34], [560, 440, 7, 30], [250, 262, 6, 34],
  [300, 262, 8, 34], [394, 442, 6, 26], [228, 356, 8, 30], [470, 494, 8, 32], [604, 332, 7, 28], [286, 156, 7, 30], [150, 300, 7, 30]];
/** Metros para dentro da praia (negativo no mar). */
function shore(x, z) {
  let d = Infinity, inside = false;
  for (let i = 0, j = COAST.length - 1; i < COAST.length; j = i++) {
    const [ax, az] = COAST[j], [bx, bz] = COAST[i], ex = bx - ax, ez = bz - az, u = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    d = Math.min(d, Math.hypot(x - ax - ex * u, z - az - ez * u)); if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
  }
  return (inside ? d : -d) + (noise(x * 0.06, z * 0.06) - 0.5) * 5;
}

/** Monta duas vezes: a primeira só diz onde ficam as construções, para o relevo ser nivelado embaixo de cada uma (senão o morro entra pela parede). */
export const buildIlha = () => build(build([]).info.foot);
function build(flats) {
  const regions = REGIONS.map((r) => ({ ...r })), chunks = [], loot = [], posts = [], chests = [], nooks = [], devices = [], trees = [], ladders = [], pits = [];
  const pads = regions.map((r) => [r.x, r.z, r.r, r.y, r.id === 'radio' ? 72 : 18]), holes = [];
  for (const r of regions) { const x = r.pit[0] + r.dx, z = r.pit[1] + r.dz, y = r.id === 'radio' || r.id === 'farol' ? 7 : r.y; if (r.id === 'radio') pads.push([r.x + 22, r.z + 20, 6, 19, 10]); pads.push([x + 2, z + 2, 13, y, 12]); holes.push({ x0: x, x1: x + 12, z0: z, z1: z + 4 }); }
  for (const [x, z, way, l] of BRIDGES) for (const s of [-l - 2, l + 2]) pads.push([way === 'x' ? x + s : x, way === 'x' ? z : z + s, 5, 6.6, 7]);
  const hill = (px, py, up, wide) => [...M(px, py), up, wide * (up > 9 ? GROW : 1.08)];
  const lonely = [[300, 312, 0], [412, 312, 90], [322, 428, 180], [432, 432, 90], [408, 352, 0], [312, 372, 90], [430, 205, 0], [400, 178, 90], [440, 262, 180], [566, 268, 0], [610, 300, 90], [590, 330, 0], [140, 434, 180], [205, 448, 90], [112, 296, 0], [430, 598, 180], [452, 500, 0], [560, 478, 90], [278, 556, 90], [616, 402, 180], [132, 218, 0], [222, 350, 90], [262, 408, 0], [340, 520, 180], [250, 170, 0], [470, 300, 90],
    [346, 300, 180], [470, 440, 0], [400, 460, 90], [246, 380, 90], [604, 268, 0], [96, 332, 90], [180, 292, 180], [420, 602, 0], [236, 200, 90], [560, 232, 180], [664, 380, 270], [340, 566, 90], [184, 520, 0], [104, 262, 90], [470, 170, 180], [536, 470, 0]];
  const shape = { shore, hills: HILLS.map((q) => hill(...q)), pads, rivers: RIVERS, roads: ROADS, holes, flats };
  const raw = createTerrain({ ...shape, flats: [] }); for (const q of lonely) { const [x, z] = M(q[0], q[1]); q.on = raw.height(x, z) > SEA + 1.2 && raw.road(x, z) > 5; }
  const terrain = createTerrain(shape);
  let shift = [0, 0]; const ground = (x, z) => terrain.height(x + shift[0], z + shift[1]); // as medidas de cada região são em volta de home; shift leva para o lugar na planta
  let seed = 20261229; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

  // ---------- Peças ----------
  let P = null, region = 0;
  function chunk(index) {
    settle(); region = index; P = createParts(); chunks.push(P); shift = regions[index] ? [regions[index].dx, regions[index].dz] : [0, 0];
  }
  /** Leva o pedaço que acabou de ser montado para o lugar dele. */
  function settle() {
    if (!P) return; const [dx, dz] = shift;
    for (const s of P.solids) { s.x0 += dx; s.x1 += dx; s.z0 += dz; s.z1 += dz; if (s.poly) s.poly = s.poly.map(([x, z]) => [x + dx, z + dz]); }
    for (const m of P.meshes) for (let i = 0; i < m.pos.length; i += 3) { m.pos[i] += dx; m.pos[i + 2] += dz; }
  }
  let room = 0, rooms = 0; // construção em que se está montando: o loot é sorteado por casa
  /** Lugar de loot. inside false (telhado, torre, chão aberto): nunca tem item; é só um ponto por onde os bots passam. */
  const spot = (x, y, z, inside = true) => (inside ? loot : posts).push({ x: x + shift[0], y, z: z + shift[1], region, inside, room });
  /** Monta uma construção e marca os pontos dela. */
  const inRoom = (fn) => (...a) => { room = ++rooms; const r = fn(...a); room = 0; return r; };
  const chest = (x, y, z, yaw = 0) => chests.push({ x: x + shift[0], y, z: z + shift[1], yaw: yaw + Math.PI, region, room });
  /** Canto onde o computador nuclear pode estar. */
  const nook = (x, y, z, yaw = 0) => nooks.push({ x: x + shift[0], y, z: z + shift[1], yaw, region });
  /** Rampa numa peça girada: sobe de h0 (em u0 ou v0) até h1. along: 'u' ou 'v'. y0: base. */
  function slope(part, u0, u1, v0, v1, along, h0, h1, y0, o = {}) {
    const a = along === 'u' ? part.to(u0, (v0 + v1) / 2) : part.to((u0 + u1) / 2, v0), b = along === 'u' ? part.to(u1, (v0 + v1) / 2) : part.to((u0 + u1) / 2, v1);
    const p = part.to(u0, v0), q = part.to(u1, v1), X = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]), up = X ? b[0] > a[0] : b[1] > a[1], r = (v) => Math.round(v * 1e6) / 1e6, y = part.y;
    return P.box(r(Math.min(p[0], q[0])), r(Math.max(p[0], q[0])), r(Math.min(p[1], q[1])), r(Math.max(p[1], q[1])), y + y0, y + Math.max(h0, h1), { axis: X ? 'x' : 'z', h0: y + (up ? h0 : h1), h1: y + (up ? h1 : h0), ...o });
  }
  /** Parede reta com aberturas. along 'u': de a0 a a1 em u, na posição at de v (e vice-versa). gaps: [centro, largura, y0, y1]. */
  function wall(part, along, a0, a1, at, y0, y1, gaps, o, t = 0.2) {
    const put = (s0, s1, b0, b1) => { if (s1 - s0 > 0.01 && b1 - b0 > 0.01) along === 'u' ? part(s0, s1, at - t / 2, at + t / 2, b0, b1, o) : part(at - t / 2, at + t / 2, s0, s1, b0, b1, o); };
    let s = a0;
    for (const [c, w, g0, g1] of [...gaps].sort((p, q) => p[0] - q[0])) { const l = c - w / 2, r = c + w / 2; put(s, l, y0, y1); put(l, r, y0, y0 + g0); put(l, r, y0 + g1, y1); s = r; }
    put(s, a1, y0, y1);
    if (o.trim) for (const [c, w, g0, g1] of gaps) if (g0 > 0.1) { const l = c - w / 2, r = c + w / 2, lo = y0 + g0, hi = Math.min(y0 + g1, y1), d = { pane: true, draw: false, surface: 'glass', kind: K.glass }; if (along === 'u') part(l, r, at - 0.015, at + 0.015, lo, hi, d); else part(at - 0.015, at + 0.015, l, r, lo, hi, d); } // vidro de janela, que quebra inteiro
    if (!o.trim) return; const T = t / 2 + 0.045, b = 0.1, d = { color: o.trim, kind: K.paint, ...DECOR }, slat = (s0, s1, b0, b1, e = T) => (along === 'u' ? part(s0, s1, at - e, at + e, b0, b1, d) : part(at - e, at + e, s0, s1, b0, b1, d));
    for (const [c, w, g0, g1] of gaps) { const l = c - w / 2, r = c + w / 2, lo = y0 + g0, hi = Math.min(y0 + g1, y1); slat(l - b, l, lo, hi + b); slat(r, r + b, lo, hi + b); slat(l, r, hi, hi + b); if (g0 > 0.1) slat(l - b - 0.05, r + b + 0.05, lo - 0.07, lo, T + 0.06); } // batente e peitoril, sempre fora do vão
  }
  /**
   * Casa em que se entra: porta na frente (+v) e nos fundos, janelas dos lados e, com 2 andares ou terraço, escada por dentro.
   * w × d metros. roof: 'flat' (dá para subir) ou 'gable'.
   */
  const foot = [], part0 = (x, z) => [x + shift[0], z + shift[1], ground(x, z)]; const house = inRoom(rawHouse), shed = inRoom(rawShed);
  function rawHouse(x, z, deg, { w = 8, d = 7, floors = 1, roof = 'gable', color = C.plaster, top = C.roof, kind = K.wall, surface = 'concrete', H = 3, y = null, chestAt = 0.6, back = true } = {}) {
    const part = P.at(x, z, deg, y ?? ground(x, z)), o = { color, kind, surface, trim: frameOf(color) }, W = w / 2, D = d / 2, climb = floors > 1 || roof === 'flat', floorO = { color: C.wood, kind: K.wood, surface: 'wood' }; foot.push([part0(x, z), w, d, deg]);
    part(-W - 0.1, W + 0.1, -D - 0.1, D + 0.1, -1.2, 0.06, { color: C.concrete }); // alicerce
    for (let f = 0; f < floors; f++) {
      const b = f * H + 0.06, t = (f + 1) * H, win = (c) => [c, 1.3, 0.95, 2.2], door = [f ? W * 0.45 : 0, f ? 1.3 : 1.5, f ? 0.95 : 0, f ? 2.2 : 2.35];
      wall(part, 'u', -W, W, D - 0.1, b, t, f ? [win(-W * 0.45), door] : [win(-W * 0.62), door, win(W * 0.62)], o);
      wall(part, 'u', -W, W, -D + 0.1, b, t, f || !back ? [win(W * 0.4)] : [[W * 0.45, 1.4, 0, 2.35]], o);
      wall(part, 'v', -D + 0.2, D - 0.2, -W + 0.1, b, t, [win(D * 0.35)], o); wall(part, 'v', -D + 0.2, D - 0.2, W - 0.1, b, t, [win(-D * 0.2)], o);
      const more = f < floors - 1 || (climb && roof === 'flat'), run = Math.min(H * 1.5, w - 2.2), s0 = -W + 0.25, s1 = s0 + run, v0 = -D + 0.2, v1 = v0 + 1.25;
      if (more) { // escada no fundo, subindo para +u, e a laje com o vão dela
        const so = { color: C.wood, kind: K.wood, surface: 'wood' }, hh = t + 0.06 - b; // do segundo lance para cima a rampa é fina por baixo, para caber a cabeça de quem vem do lance de baixo
        if (!f) slope(part, s0, s1, v0, v1, 'u', b, t + 0.06, b - 0.05, so); else for (let i = 0; i < 8; i++) slope(part, s0 + run * i / 8, s0 + run * (i + 1) / 8, v0, v1, 'u', b + hh * i / 8, b + hh * (i + 1) / 8, b + hh * i / 8 - 0.16, so);
        part(-W, W, v1, D, t - 0.14, t + 0.06, floorO); part(s1, W, -D, v1, t - 0.14, t + 0.06, floorO);
        part(s0 + (f + 1 < floors ? 1.3 : 0), s1 - 1, v1, v1 + 0.08, t + 0.06, t + 0.95, { color: C.dark, kind: K.wood, surface: 'wood' });
      } else part(-W, W, -D, D, t - 0.14, t + 0.06, { ...floorO, color: top });
      const fy = part.y + b; let q = part.to(W * 0.55, D * 0.35); spot(q[0], fy, q[1]); q = part.to(-W * 0.55, D * 0.45); spot(q[0], fy, q[1]); if (w > 9) { q = part.to(0, D * 0.05); spot(q[0], fy, q[1]); }
      if (f === floors - 1) { if (rnd() < chestAt) { q = part.to(W - 0.75, D - 0.9); chest(q[0], fy, q[1], (deg + 270) * Math.PI / 180); } else { q = part.to(W - 0.6, D - 0.6); nook(q[0], fy, q[1], deg * Math.PI / 180); } }
    }
    const t = floors * H + 0.06, fine = { color: o.trim, kind: K.paint, ...DECOR };
    for (const u of [-1, 1]) for (const v of [-1, 1]) part(u * W - 0.11 + u * -0.07, u * W + 0.11 + u * -0.07, v * D - 0.11 + v * -0.07, v * D + 0.11 + v * -0.07, 0.06, t - 0.02, fine); // cantoneiras
    if (floors > 1) for (const [a, b, c, e] of [[-W - 0.03, W + 0.03, D - 0.05, D + 0.03], [-W - 0.03, W + 0.03, -D - 0.03, -D + 0.05], [-W - 0.03, -W + 0.05, -D, D], [W - 0.05, W + 0.03, -D, D]]) part(a, b, c, e, H - 0.12, H + 0.06, fine);
    part(-0.95, 0.95, D * 0.02 - 0.7, D * 0.02 + 0.7, 0.06, 0.075, { color: RUGS[foot.length % RUGS.length], kind: K.paint, ...DECOR }); part(-0.14, 0.14, -0.14, 0.14, H - 0.3, H - 0.14, { color: 0xf4ead0, kind: K.paint, ...DECOR });
    if (roof !== 'flat' || floors > 1) { slope(part, -1.05, 1.05, D, D + 1.05, 'v', 2.92, 2.62, 2.56, { color: top, kind: K.siding, ...DECOR }); for (const u of [-0.95, 0.89]) part(u, u + 0.06, D, D + 0.9, 2.5, 2.57, fine); } // toldo da porta
    if (roof === 'flat') { for (const [a, b, c, e] of [[-W - 0.05, W + 0.05, D - 0.26, D + 0.05], [-W - 0.05, W + 0.05, -D - 0.05, -D + 0.26], [-W - 0.05, -W + 0.26, -D + 0.26, D - 0.26], [W - 0.26, W + 0.05, -D + 0.26, D - 0.26]]) part(a, b, c, e, t + 0.75, t + 0.82, fine); for (const [a, b, c, e] of [[-W, W, D - 0.2, D], [-W, W, -D, -D + 0.2], [-W, -W + 0.2, -D, D], [W - 0.2, W, -D, D]]) part(a, b, c, e, t, t + 0.75, o); const q = part.to(W * 0.5, D * 0.4); spot(q[0], part.y + t, q[1], false); } else {
      const g = { color: top, kind: K.siding, surface: 'metal', top }, up = d * 0.3;
      for (const v of [-1, 1]) part(-W - 0.38, W + 0.38, v * (D + 0.36) - 0.04, v * (D + 0.36) + 0.04, t - 0.13, t + 0.03, fine); // testeira
      if (surface !== 'wood') { const cu = W * 0.5, cv = -D * 0.35; part(cu - 0.28, cu + 0.28, cv - 0.28, cv + 0.28, t, t + up + 0.55, { color: C.brick, kind: K.wall, ...DECOR }); part(cu - 0.35, cu + 0.35, cv - 0.35, cv + 0.35, t + up + 0.55, t + up + 0.65, { color: C.concrete, ...DECOR }); }
      slope(part, -W - 0.35, W + 0.35, -D - 0.35, 0, 'v', t, t + up, t - 0.02, g); slope(part, -W - 0.35, W + 0.35, 0, D + 0.35, 'v', t + up, t, t - 0.02, g);
    }
    return part;
  }
  /** Espalha n casinhas em volta da região, só onde o terreno é quase plano e nada fica encostado. Olha o relevo cru, para as duas passadas escolherem igual. */
  function cottages(n, o = {}) {
    const r = regions[region], pit0 = [r.pit[0] - 9, r.pit[0] + 13, r.pit[1] - 3, r.pit[1] + 7]; let made = 0;
    for (let i = 0; i < 900 && made < n; i++) {
      const a = rnd() * 6.283, d = r.r * (0.25 + 1.15 * Math.sqrt(rnd())), x = Math.round(r.x - shift[0] + Math.cos(a) * d), z = Math.round(r.z - shift[1] + Math.sin(a) * d), turn = Math.floor(rnd() * 4) * 90, W = 5.6; let lo = 99, hi = -99;
      for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) { const h = raw.height(x + shift[0] + u * W, z + shift[1] + v * W); lo = Math.min(lo, h); hi = Math.max(hi, h); }
      if (lo < SEA + 1.15 || hi - lo > 1.6 || raw.road(x + shift[0], z + shift[1]) < 7) continue; if (x + W > pit0[0] && x - W < pit0[1] && z + W > pit0[2] && z - W < pit0[3]) continue;
      if (P.solids.some((s) => s.x1 > x - W && s.x0 < x + W && s.z1 > z - W && s.z0 < z + W) || lonely.some((q) => { const [X, Z] = M(q[0], q[1]); return q.on && Math.hypot(X - x - shift[0], Z - z - shift[1]) < 11; })) continue;
      house(x, z, turn, { w: 6.6 + Math.floor(rnd() * 3) * 0.4, d: 5.8, roof: rnd() < 0.25 ? 'flat' : 'gable', chestAt: 0.4, ...o, color: (o.colors ?? [C.plaster, C.white, C.brick])[made % (o.colors?.length ?? 3)] }); made++;
    }
  }
  /** Galpão: portões largos nas pontas, estantes ou caixas dentro e um mezanino com escada. */
  function rawShed(x, z, deg, { w = 20, d = 12, h = 6, color = C.metal, top = C.slate, deck = true } = {}) {
    foot.push([part0(x, z), w, d, deg]); const part = P.at(x, z, deg, ground(x, z)), o = { color, kind: K.siding, surface: 'metal', trim: frameOf(color) }, W = w / 2, D = d / 2, high = [0, 3.4, h - 1.5, h - 0.7];
    part(-W - 0.15, W + 0.15, -D - 0.15, D + 0.15, -1.4, 0.06, { color: C.concrete });
    for (const s of [-1, 1]) { wall(part, 'v', -D, D, s * (W - 0.1), 0.06, h, [[0, 4, 0, 3.6]], o); wall(part, 'u', -W, W, s * (D - 0.1), 0.06, h, [[-W * 0.5, 3, h - 2, h - 1], [s * W * 0.15, 1.5, 0, 2.4], [W * 0.55, 3, h - 2, h - 1]], o); }
    const g = { color: top, kind: K.siding, surface: 'metal', top }, up = d * 0.16;
    slope(part, -W - 0.3, W + 0.3, -D - 0.3, 0, 'v', h, h + up, h - 0.12, g); slope(part, -W - 0.3, W + 0.3, 0, D + 0.3, 'v', h + up, h, h - 0.12, g);
    if (deck) { // mezanino numa ponta
      const m = { color: C.dark, kind: K.wood, surface: 'wood', top: C.wood };
      part(-W + 0.2, -W + 5, -D + 0.2, D - 1.8, 2.9, 3.1, m); slope(part, -W + 0.4, -W + 5, D - 1.7, D - 0.3, 'u', 3.1, 0.06, 0, m); part(-W + 0.2, -W + 0.4, D - 1.8, D - 0.2, 2.9, 3.1, m);
      const q = part.to(-W + 2.5, -D * 0.3); spot(q[0], part.y + 3.1, q[1]); const e = part.to(-W + 1, -D + 1); chest(e[0], part.y + 3.1, e[1], (deg + 90) * Math.PI / 180);
    }
    for (let i = 0; i < 4; i++) { const u = -W * 0.3 + i * W * 0.36, v = (i % 2 ? 1 : -1) * D * 0.52; crate(part, u, v, 1.3 + (i % 3) * 0.2, 0.06); if (i % 2) crate(part, u + 1.5, v, 1, 0.06); const q = part.to(u, v * 0.35); spot(q[0], part.y + 0.06, q[1]); }
    const q = part.to(W - 0.8, -D + 0.8); nook(q[0], part.y + 0.06, q[1], deg * Math.PI / 180);
    return part;
  }
  function crate(part, u, v, s, y = 0) { part(u - s / 2, u + s / 2, v - s / 2, v + s / 2, y, y + s, { color: C.wood, kind: K.crate, surface: 'wood' }); }
  /** Contêiner de 6 × 2,4 m. open: dá para entrar pelas pontas. */
  function container(x, z, deg, color = BOXES[Math.floor(rnd() * BOXES.length)], y = null, open = false) {
    const part = P.at(x, z, deg, y ?? ground(x, z)), o = { color, kind: K.container, surface: 'metal' };
    if (!open) { part(-3, 3, -1.2, 1.2, 0, 2.5, o); return part; }
    part(-3, 3, -1.2, -1.1, 0, 2.5, o); part(-3, 3, 1.1, 1.2, 0, 2.5, o); part(-3, 3, -1.1, 1.1, 2.4, 2.5, o); part(-3, 3, -1.1, 1.1, 0, 0.08, o);
    const q = part.to(-1.4, 0); spot(q[0], part.y + 0.08, q[1]); return part;
  }
  /** Cerca ou muro entre dois pontos no mesmo eixo, em trechos que acompanham o chão. */
  function fence(x0, z0, x1, z1, { h = 1.1, t = 0.12, o = { color: C.wood, kind: K.wood, surface: 'wood' }, step = 4 } = {}) {
    const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / step)), X = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, xa = Math.min(x0 + (x1 - x0) * a, x0 + (x1 - x0) * b), xb = Math.max(x0 + (x1 - x0) * a, x0 + (x1 - x0) * b), za = Math.min(z0 + (z1 - z0) * a, z0 + (z1 - z0) * b), zb = Math.max(z0 + (z1 - z0) * a, z0 + (z1 - z0) * b), y = ground((xa + xb) / 2, (za + zb) / 2);
      if (X) P.box(xa, xb, za - t / 2, za + t / 2, y - 0.7, y + h, o); else P.box(xa - t / 2, xa + t / 2, za, zb, y - 0.7, y + h, o); }
  }
  /** Pedra: o corpo sólido é um prisma simples; o que se vê é uma pedra lascada que nunca passa dele, para a câmera não entrar. Segura qualquer bala. */
  function rock(x, z, s) {
    const y = ground(x, z), n = 6, a0 = rnd() * 6, R = Array.from({ length: n }, () => s * (0.8 + rnd() * 0.4)), h = s * (0.75 + rnd() * 0.5), V = R.map((r, i) => { const a = a0 + i / n * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r]; });
    const deep = y - Math.min(y, ...V.map(([u, v]) => ground(x + u, z + v))) + 0.5; // no morro, desce até o chão do lado de baixo
    P.prism(V.map(([u, v]) => [x + u, z + v]), y - deep - 0.2, y + h, { color: C.stone, draw: false, ray: true, hard: true });
    const at = (a) => { const c = Math.cos(a), e = Math.sin(a), i = Math.floor((((a - a0) / (Math.PI * 2) * n) % n + n) % n), [ax, az] = V[i], [bx, bz] = V[(i + 1) % n], dx = bx - ax, dz = bz - az; return (ax * dz - az * dx) / (c * dz - e * dx); }, g = ROCK, pos = [], nor = [], q = [];
    for (const [u, v, w] of g) { const f = Math.hypot(u, w), a = Math.atan2(w, u), k = 0.86 + noise(u * 2.3 + x, w * 2.3 + v * 3 + z) * 0.14, r = at(a) * Math.min(1, f * 1.22) * k; q.push([x + Math.cos(a) * r, y - deep + (h + deep) * Math.min(1, (v * 0.5 + 0.5) * 1.12) * (0.9 + noise(u * 3 + z, w * 3 + x) * 0.1), z + Math.sin(a) * r]); }
    for (let i = 0; i < q.length; i += 3) { const [a, b, c] = [q[i], q[i + 1], q[i + 2]], U = b.map((v, k) => v - a[k]), V = c.map((v, k) => v - a[k]), N = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]], l = Math.hypot(...N); if (l < 1e-7) continue; pos.push(...a, ...b, ...c); for (let k = 0; k < 3; k++) nor.push(N[0] / l, N[1] / l, N[2] / l); }
    P.meshes.push({ pos, nor, color: ROCKS[Math.floor(noise(x * 3, z * 3) * 2.99)], kind: K.concrete });
  }
  /** Torre de vigia com escada de mão. */
  function tower(x, z, h = 6) {
    const part = P.at(x, z, 0, ground(x, z)), o = { color: C.wood, kind: K.wood, surface: 'wood' };
    for (const u of [-1.5, 1.3]) for (const v of [-1.5, 1.3]) part(u, u + 0.2, v, v + 0.2, -0.5, h + 2.6, o);
    part(-1.6, 1.6, -1.6, 1.6, h - 0.2, h, o); part(-1.9, 1.9, -1.9, 1.9, h + 2.5, h + 2.7, { ...o, color: C.roof });
    part(-1.6, 1.6, -1.6, -1.5, h, h + 0.9, o); part(-1.6, -1.5, -1.6, 1.6, h, h + 0.9, o); part(1.5, 1.6, -1.6, 1.6, h, h + 0.9, o); part(-1.6, -0.5, 1.5, 1.6, h, h + 0.9, o); part(0.5, 1.6, 1.5, 1.6, h, h + 0.9, o);
    part(-0.45, 0.45, 1.6, 1.66, 0, h, { color: C.metal, kind: K.metal, surface: 'metal' });
    ladders.push({ x: x + shift[0], z: z + 1.66 + shift[1], nx: 0, nz: -1, half: 0.5, y0: part.y, y1: part.y + h }); spot(x, part.y + h, z - 0.7, false);
  }
  let palms = 0; const tree = (x, z, kind, s = 1) => { const y = ground(x, z); if (y < SEA + 0.5) return; if (kind === 'palm') palms++; trees.push({ x, y, z, kind, s, turn: rnd() * 6.283 }); };
  /** Boca subterrânea: escada, parede no fundo e a sala atrás dela. Só uma sala por partida tem porta. */
  function pit(index) {
    const r = regions[index], [x, z] = r.pit, y = ground(x - 1, z + 2), o = { color: C.concrete }, side = { ...o, kind: K.wall };
    P.box(x + 11.8, x + 12.2, z - 0.3, z + 4.3, 0, y + 0.02, { ...side, top: C.concrete }); // topo da escada, a leste
    P.box(x - 0.4, x + 12, z - 0.4, z + 0.8, 0, y + 0.9, side); P.box(x - 0.4, x + 12, z + 3.2, z + 4.4, 0, y + 0.9, side);
    P.box(x + 2.2, x + 11.8, z + 0.8, z + 3.2, 0, y, { ...o, axis: 'x', h0: 0.06, h1: y + 0.02 }); P.box(x, x + 2.2, z + 0.8, z + 3.2, 0, 0.06, o);
    P.box(x - 0.4, x, z + 0.8, z + 3.2, 2.4, y + 0.9, side); // verga em cima da porta
    P.box(x - 8.4, x - 0.4, z - 2, z + 6, 0, 0.06, { ...o, color: C.dark });
    P.box(x - 8.4, x - 0.4, z - 2, z + 6, 2.9, 3.3, o); P.box(x - 8.7, x - 8.4, z - 2.3, z + 6.3, 0, 3.3, side); P.box(x - 8.4, x - 0.4, z - 2.3, z - 2, 0, 3.3, side); P.box(x - 8.4, x - 0.4, z + 6, z + 6.3, 0, 3.3, side);
    P.box(x - 0.4, x, z - 2, z - 0.4, 0, 3.3, side); P.box(x - 0.4, x, z + 4.4, z + 6, 0, 3.3, side);
    for (const k of [-1, 1]) P.box(x - 6.7, x - 2.1, z + 2 + k * 2.85 - 0.45, z + 2 + k * 2.85 + 0.45, 0.06, 0.83, { ...side, draw: false }); P.box(x - 7.8, x - 6.9, z + 0.35, z + 3.65, 0.06, 0.83, { ...side, draw: false }); // bancadas (desenhadas em segredos.js)
    const plug = P.box(x - 0.4, x - 0.02, z + 0.8, z + 3.2, 0, 2.4, { ...side, draw: false, tag: `door${index}` });
    { const [a, b] = shift; pits.push({ region: index, x: x + a, z: z + b, y, plug, door: { x: x - 0.02 + a, y: 0.06, z: z + 2 + b }, room: { x: x - 4.4 + a, y: 0.06, z: z + 2 + b } }); }
  }

  // ---------- Regiões ----------
  // Fábrica: salão alto com passarela, escritório, chaminés e pátio de contêineres
  chunk(0); pit(0); {
    const part = shed(0, -4, 0, { w: 30, d: 18, h: 8, color: C.brick, top: C.slate });
    for (const u of [2, 8]) part(u, u + 3.6, -5.6, -2.6, 0, 2.6, { color: C.green, kind: K.metal, surface: 'metal' });
    part(3, 11, 3.4, 5.4, 0, 1.1, { color: C.metal, kind: K.metal, surface: 'metal' });
    for (const u of [18.5, 22]) part.drum(u, -6, 1.1, 0, 15, { color: C.brick, kind: K.wall }, 10);
    house(20, 12, 180, { w: 10, d: 8, floors: 2, roof: 'flat', color: C.brick }); house(-24, -14, 90, { w: 9, d: 7, floors: 2, roof: 'flat', color: C.concrete });
    container(-24, 6, 0); container(-24, 6, 0, C.teal, ground(-24, 6) + 2.5); container(4, 16, 0, C.red, null, true); container(12, -22, 90); container(-12, -22, 0, C.yellow, null, true); container(26, 0, 90, C.blue);
    for (const [u, v, s] of [[-8, 12, 1.4], [-6.4, 12.2, 1], [16, -16, 1.5], [-18, -2, 1.2]]) crate(P.at(u, v, 0, ground(u, v)), 0, 0, s);
    cottages(9, { top: C.slate, colors: [C.brick, C.concrete, C.plaster] });
  }
  // Base militar: alojamentos, hangar, guaritas e muro baixo
  chunk(1); pit(1); {
    shed(-112, -16, 90, { w: 20, d: 13, h: 6.5, color: C.olive, top: C.green });
    house(-90, -20, 0, { w: 12, d: 7, floors: 1, roof: 'flat', color: C.olive }); house(-86, 14, 90, { w: 11, d: 7, floors: 2, roof: 'flat', color: C.concrete }); house(-114, 10, 180, { w: 10, d: 7, color: C.olive, top: C.green });
    tower(-78, -24); tower(-124, 20); tower(-122, -30);
    const m = { h: 2.3, t: 0.3, o: { color: C.concrete, kind: K.wall }, step: 8 };
    fence(-128, -34, -76, -34, m); fence(-76, -34, -76, -8, m); fence(-76, 8, -76, 24, m); fence(-128, -34, -128, 22, m);
    for (const [x, z, d] of [[-96, 2, 0], [-100, -6, 90], [-86, -4, 0]]) { const p = P.at(x, z, d, ground(x, z)); p(-1.8, 1.8, -0.4, 0.4, 0, 1, { color: C.sand, kind: K.wall, surface: 'sand' }); }
    container(-98, -28, 0, C.olive, null, true); container(-106, 2, 90, C.olive);
    cottages(5, { top: C.green, colors: [C.olive, C.concrete] });
  }
  // Depósito
  chunk(2); pit(2); {
    shed(74, 0, 0, { w: 22, d: 12, color: C.blue }); shed(92, 22, 90, { w: 22, d: 12, color: C.metal, top: C.rust }); shed(70, 22, 0, { w: 18, d: 11, h: 5.6, color: C.rust });
    container(100, 2, 0); container(100, 5, 0, C.yellow, null, true); container(100, 2, 0, C.red, ground(100, 2) + 2.5); container(90, 47, 0, C.teal); container(56, 10, 90, C.blue);
    for (let i = 0; i < 5; i++) crate(P.at(80 + (i % 3) * 1.3, 9 + Math.floor(i / 3) * 1.3, 0, ground(80, 9)), 0, 0, 1.3);
    cottages(6, { top: C.slate, colors: [C.metal, C.plaster] });
  }
  // Porto: pilhas de contêineres, guindaste e cais
  chunk(3); pit(3); {
    for (const [x, z, d, n, open] of [[-16, -100, 0, 2], [-16, -104, 0, 1, true], [-8, -112, 90, 2], [-4, -112, 90, 1], [8, -104, 0, 2], [8, -108, 0, 1, true], [16, -112, 90, 2], [22, -104, 0, 1], [-22, -112, 90, 1, true]]) { const y = ground(x, z); for (let i = 0; i < n; i++) container(x, z, d, undefined, y + i * 2.5, open && !i); }
    const g = P.at(2, -122, 0, ground(2, -120)), m = { color: C.yellow, kind: K.metal, surface: 'metal' }; // guindaste
    for (const u of [-5, 4.6]) for (const v of [-4, 3.6]) g(u, u + 0.4, v, v + 0.4, -3, 11, m);
    g(-5, 5, -4, -3.4, 11, 11.8, m); g(-5, 5, 3.4, 4, 11, 11.8, m); g(-0.8, 0.8, -18, 9, 11.8, 12.8, m); g(-1.4, 1.4, -1.6, 1.6, 9.4, 11.8, { ...m, color: C.red });
    ladders.push({ x: 2 + 4.7 + shift[0], z: -122 + 4 + shift[1], nx: 0, nz: -1, half: 0.5, y0: g.y - 1, y1: g.y + 11.8 }); spot(2 + 3.5, g.y + 11.8, -122 + 3.7, false); g(3.6, 5, 2.4, 4, 11.7, 11.8, m); g(4.3, 5, 4, 4.04, 0, 11.4, { ...m, color: C.metal, move: false });
    house(-22, -92, 0, { w: 9, d: 7, floors: 2, roof: 'flat', color: C.white, top: C.slate }); shed(26, -112, 90, { w: 16, d: 10, h: 5.4, color: C.teal });
    for (const x of [-14, 14]) P.box(x - 2, x + 2, -168, -126, SEA + 0.7, SEA + 1.1, { color: C.wood, kind: K.wood, surface: 'wood' }), P.box(x - 2, x + 2, -130, -125, SEA - 1, Math.max(SEA + 1.1, ground(x, -125)), { color: C.wood, kind: K.wood, surface: 'wood', axis: 'z', h0: SEA + 1.1, h1: Math.max(SEA + 1.1, ground(x, -125)) });
    cottages(5, { top: C.slate, colors: [C.white, C.blue] });
  }
  // Fazenda: celeiros, casa, silo, fardos e cercas
  chunk(4); pit(4); {
    shed(-16, 90, 90, { w: 18, d: 11, h: 6, color: C.red, top: C.dark }); shed(20, 108, 0, { w: 16, d: 10, h: 5.4, color: C.wood, top: C.roof }); house(-2, 112, 0, { w: 11, d: 8, floors: 2, color: C.white });
    P.at(-26, 104, 0, ground(-26, 104)).drum(0, 0, 2.4, 0, 9, { color: C.metal, kind: K.siding, surface: 'metal' }, 12);
    for (let i = 0; i < 9; i++) { const x = 2 + (i % 3) * 6, z = 88 + Math.floor(i / 3) * 5; P.at(x, z, (i * 40) % 180, ground(x, z))(-0.9, 0.9, -0.6, 0.6, 0, 1.1, { color: C.wood, kind: K.crate, surface: 'wood' }); }
    fence(-30, 122, 30, 122); fence(30, 98, 30, 122); fence(-30, 110, -30, 122); fence(6, 82, 28, 82);
    cottages(6, { colors: [C.white, C.plaster] });
  }
  // Morro e torre de rádio
  chunk(5); pit(5); {
    const y = ground(-80, -82), g = P.at(-80, -82, 0, y), m = { color: C.red, kind: K.metal, surface: 'metal' }, w = { ...m, color: C.white };
    for (let i = 0; i < 8; i++) { const a = 1.7 - i * 0.19, o = i % 2 ? w : m; for (const u of [-a, a - 0.16]) for (const v of [-a, a - 0.16]) g(u, u + 0.16, v, v + 0.16, i * 4 - (i ? 0 : 1), i * 4 + 4, o); g(-a, a, -a, -a + 0.1, i * 4 + 3.8, i * 4 + 4, o); g(-a, a, a - 0.1, a, i * 4 + 3.8, i * 4 + 4, o); }
    g(-1.6, 1.6, -1.6, 1.6, 11.8, 12, { ...w, color: C.metal }); g(-0.08, 0.08, -0.08, 0.08, 32, 38, m);
    g(-0.4, 0.4, 1.6, 1.68, 0, 12, { ...w, color: C.metal }); ladders.push({ x: -80 + shift[0], z: -82 + 1.68 + shift[1], nx: 0, nz: -1, half: 0.5, y0: y, y1: y + 12 }); spot(-80, y + 12, -82.6, false);
    house(-72, -86, 90, { w: 7, d: 6, roof: 'flat', color: C.concrete }); house(-88, -76, 0, { w: 7, d: 6, color: C.concrete, top: C.slate }); house(-58, -62, 0, { w: 8, d: 7, floors: 2, roof: 'flat', color: C.concrete });
    for (let i = 0; i < 16; i++) { const a = i * 1.7, r = 18 + (i % 5) * 6; rock(-80 + Math.cos(a) * r, -82 + Math.sin(a) * r, 0.9 + rnd() * 1.4); }
    cottages(4, { top: C.slate, colors: [C.concrete, C.wood] });
  }
  // Farol na ponta
  chunk(6); pit(6); {
    const x = 138, z = -24, y = ground(x, z), g = P.at(x, z, 0, y), o = { color: C.white, kind: K.lime }, H = 16;
    for (let i = 0; i < 4; i++) { const b = i * 4, c = { ...o, color: i % 2 ? C.red : C.white }, s = 2.6; // torre quadrada por dentro, com a escada de mão
      wall(g, 'u', -s, s, s - 0.2, b - (i ? 0 : 0), b + 4, i ? [[0, 0.8, 1.2, 2.4]] : [[0, 1.4, 0, 2.4]], c, 0.4); wall(g, 'u', -s, s, -s + 0.2, b, b + 4, [], c, 0.4); wall(g, 'v', -s + 0.4, s - 0.4, -s + 0.2, b, b + 4, [], c, 0.4); wall(g, 'v', -s + 0.4, s - 0.4, s - 0.2, b, b + 4, [[0, 0.8, 1.2, 2.4]], c, 0.4); }
    g(-2.6, 2.6, -2.6, 2.6, -1.5, 0.05, { color: C.concrete }); const top = { color: C.concrete };
    g(-3.4, 3.4, -1.2, 3.4, H, H + 0.2, top); g(-3.4, -0.6, -3.4, -1.2, H, H + 0.2, top); g(0.6, 3.4, -3.4, -1.2, H, H + 0.2, top); g(-0.6, 0.6, -3.4, -2.2, H, H + 0.2, top);
    for (const [a, b, c, d] of [[-3.4, 3.4, 3.3, 3.4], [-3.4, 3.4, -3.4, -3.3], [-3.4, -3.3, -3.4, 3.4], [3.3, 3.4, -3.4, 3.4]]) g(a, b, c, d, H + 0.2, H + 1.1, { color: C.metal, kind: K.metal, surface: 'metal' });
    g.drum(0, 1, 1, H + 0.2, H + 2.4, { color: C.yellow, kind: K.paint }, 10); g.drum(0, 1, 1.6, H + 2.4, H + 3.2, { color: C.red, kind: K.paint }, 10);
    ladders.push({ x: x + shift[0], z: z - 2.2 + shift[1], nx: 0, nz: -1, half: 0.5, y0: y, y1: y + H + 0.2 }); g(-0.4, 0.4, -2.2, -2.16, 0, H + 0.2, { color: C.metal, kind: K.metal, surface: 'metal', move: false });
    spot(x + 2.2, y + H + 0.2, z + 1, false); spot(x - 1.4, y + 0.05, z + 1); chest(x - 1.7, y + 0.05, z - 0.4, 1.57);
    house(127, -32, 180, { w: 9, d: 7, floors: 2, color: C.white }); house(126, -14, 0, { w: 7, d: 6, color: C.white, top: C.slate });
    for (let i = 0; i < 9; i++) { const a = -1.2 + i * 0.3, r = 17 + (i % 3) * 3; rock(134 + Math.cos(a) * r, -24 + Math.sin(a) * r, 1 + rnd()); }
    cottages(4, { colors: [C.white, C.plaster] });
  }
  // Praia: barracas, postos de salva-vidas, barcos e guarda-sóis
  chunk(7); pit(7); {
    for (const [x, z, d] of [[80, 84, 0], [94, 80, 90], [104, 92, 90]]) house(x, z, d, { w: 6.5, d: 5.5, color: C.wood, kind: K.wood, surface: 'wood', top: C.hay, chestAt: 0.4 });
    tower(100, 108, 3.4); tower(76, 112, 3.4);
    for (const [x, z, d] of [[88, 106, 20], [112, 78, 70], [70, 100, 140]]) boat(x, z, d);
    for (let i = 0; i < 8; i++) { const x = 78 + (i % 4) * 8, z = 98 + Math.floor(i / 4) * 8 + (i % 3), y = ground(x, z); P.at(x, z, 0, y)(-0.05, 0.05, -0.05, 0.05, 0, 2.2, { color: C.white, kind: K.paint, move: false }); P.at(x, z, 0, y).drum(0, 0, 1.4, 2.1, 2.25, { color: BOXES[i % 6], kind: K.paint, move: false }, 8); if (i % 2) spot(x + 0.8, y, z + 0.5, false); }
    cottages(12, { kind: K.wood, surface: 'wood', top: C.hay, colors: [C.wood, C.white, C.teal, C.yellow, C.blue] });
  }
  function boat(x, z, d, color = BOXES[Math.floor(rnd() * 6)]) { const p = P.at(x, z, d, ground(x, z)), o = { color, kind: K.wood, surface: 'wood' }; p(-2.4, 2, -0.9, -0.75, 0, 0.8, o); p(-2.4, 2, 0.75, 0.9, 0, 0.8, o); p(-2.4, 2, -0.75, 0.75, 0, 0.2, o); p(-2.5, -2.3, -0.9, 0.9, 0, 0.9, o); p(1.9, 2.1, -0.9, 0.9, 0, 0.9, o); p(-0.3, 0.2, -0.75, 0.75, 0.4, 0.5, o); }
  // Floresta: cabanas entre as árvores
  chunk(8); pit(8); {
    house(-84, 76, 0, { w: 8, d: 6.5, color: C.wood, kind: K.wood, surface: 'wood', top: C.green }); house(-100, 98, 90, { w: 7, d: 6, color: C.wood, kind: K.wood, surface: 'wood', top: C.green }); house(-68, 112, 180, { w: 7, d: 6, color: C.wood, kind: K.wood, surface: 'wood', top: C.dark });
    tower(-112, 76, 6);
    for (let i = 0; i < 14; i++) { const a = i * 2.4, r = 12 + (i * 7) % 30; rock(-86 + Math.cos(a) * r, 90 + Math.sin(a) * r * 0.8, 0.8 + rnd() * 1.2); }
    cottages(6, { kind: K.wood, surface: 'wood', top: C.green, colors: [C.wood] });
  }
  // Vila de pescadores
  chunk(9); pit(9); {
    const wood = { kind: K.wood, surface: 'wood' };
    house(76, -88, 0, { w: 8, d: 6.5, color: C.blue, ...wood }); house(92, -90, 90, { w: 8, d: 6.5, color: C.yellow, ...wood }); house(98, -72, 180, { w: 7, d: 6, color: C.white, ...wood }); house(82, -72, 90, { w: 7, d: 6, color: C.teal, ...wood }); house(88, -104, 0, { w: 9, d: 7, floors: 2, color: C.plaster });
    boat(104, -92, 40); boat(100, -104, 110); boat(72, -102, 10);
    P.box(104, 146, -100, -97, SEA + 0.7, SEA + 1.1, { color: C.wood, ...wood }); for (let x = 106; x < 146; x += 6) P.box(x, x + 0.3, -100, -99.7, SEA - 2, SEA + 1.8, { color: C.dark, ...wood });
    fence(70, -78, 70, -92); for (const [x, z] of [[86, -82], [90, -66]]) { const p = P.at(x, z, 0, ground(x, z)); p(-1.5, 1.5, -0.05, 0.05, 1.6, 1.7, { color: C.wood, ...wood, move: false }); for (const u of [-1.5, 1.4]) p(u, u + 0.1, -0.05, 0.05, 0, 1.7, { color: C.wood, ...wood }); }
    cottages(6, { kind: K.wood, surface: 'wood', colors: [C.blue, C.white, C.yellow] });
  }
  // Pontes, casas à beira da estrada e pedras soltas
  chunk(10); region = -1;
  for (const [x, z, way, L] of BRIDGES) {
    const y = 6.62, o = { color: C.wood, kind: K.wood, surface: 'wood' }, put = (a, b, c, d, e, f) => (way === 'x' ? P.box(x + a, x + b, z + c, z + d, e, f, o) : P.box(x + c, x + d, z + a, z + b, e, f, o));
    put(-L, L, -2.4, 2.4, y - 0.35, y); for (const s of [-2.4, 2.25]) { put(-L, L, s, s + 0.15, y + 0.75, y + 0.95); for (let u = -L + 0.5; u <= L; u += 5) put(u - 0.1, u + 0.1, s, s + 0.15, BEDROCK, y + 0.75); }
  }
  // Raras da estrada: 'region' decide só a raridade do que aparece
  for (const q of lonely) { const [px, py, d] = q, [x, z] = M(px, py); if (q.on) house(x, z, d, { w: 7.5, d: 6.5, color: [C.plaster, C.white, C.brick][Math.floor(rnd() * 3)], roof: rnd() < 0.4 ? 'flat' : 'gable', chestAt: 0.45 }); }
  // Abrigos entre uma região e outra: muro quebrado, sacos de areia, fardos ou carroceria, para ter onde se cobrir no caminho
  for (const [px, py, kind] of [[222, 318, 0], [300, 350, 1], [350, 330, 2], [402, 398, 0], [452, 410, 1], [420, 250, 3], [530, 268, 0], [600, 392, 1], [470, 556, 2], [420, 524, 0], [350, 520, 3], [300, 516, 1], [212, 398, 2], [180, 410, 0], [120, 300, 3], [250, 226, 1], [270, 180, 0], [440, 176, 2], [540, 430, 3], [400, 574, 1], [258, 440, 0], [96, 420, 2], [330, 190, 0], [626, 312, 1]]) {
    const [x, z] = M(px, py); if (ground(x, z) < SEA + 1 || !clear(x, z, 5, 4)) continue; const turn = Math.floor(rnd() * 4) * 90, p = P.at(x, z, turn, ground(x, z)), brick = { color: C.brick, kind: K.wall }, bag = { color: C.sand, kind: K.wall, surface: 'sand' };
    if (kind === 0) { p(-4, 1.2, -0.15, 0.15, -1.4, 1.5, brick); p(-4, -2.2, -0.15, 0.15, 1.5, 2.5, brick); p(-4, -3.7, 0.15, 3.6, -1.4, 1.9, brick); p(2.6, 4, -0.15, 0.15, -1.4, 0.9, brick); }
    else if (kind === 1) { p(-2, 2, -0.4, 0.4, -0.8, 1.05, bag); p(-2.7, -2, -0.4, 1.4, -0.8, 1.05, bag); p(2, 2.7, -0.4, 1.4, -0.8, 1.05, bag); }
    else if (kind === 2) for (const [u, v, h] of [[0, 0, 1.2], [2.1, 0.3, 1.2], [0.9, 1.7, 1.2]]) p(u - 0.95, u + 0.95, v - 0.65, v + 0.65, -0.8, h, { color: C.wood, kind: K.crate, surface: 'wood' });
    else container(x, z, turn, undefined, null, true);
  }
  for (let i = 0; i < 165; i++) { const a = rnd() * 6.283, r = 40 + rnd() * 265, x = Math.cos(a) * r, z = Math.sin(a) * r; if (ground(x, z) > SEA + 0.4 && clear(x, z, 3)) { rock(x, z, 0.6 + rnd() * 1.5); if (i % 4 === 0) spot(x + 2.2, ground(x + 2.2, z), z, false); } }

  for (const [px, py, up, wide] of HILLS.slice(1)) for (let i = 0; i < 4; i++) { const [cx, cz] = M(px, py), a = i * 1.7 + px, r = wide * (0.08 + i * 0.1), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (up > 6 && ground(x, z) > SEA + 2 && clear(x, z, 3.5)) rock(x, z, 1.5 + rnd() * 1.1); } // pedras grandes no alto, para ter onde se esconder

  // Postes de luz ao longo das estradas, com o fio caindo entre um e outro
  for (const l of ROADS) {
    let last = null, left = 12;
    for (let i = 1; i < l.length; i++) { const [ax, az] = l[i - 1], [bx, bz] = l[i], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
      for (let d = left; ; d += 30) { if (d > L) { left = d - L; break; } const x = ax + ux * d - uz * 4.4, z = az + uz * d + ux * 4.4, y = ground(x, z); if (y < SEA + 1.4 || !clear(x, z, 1.2, 2.6)) { last = null; continue; }
        P.box(x - 0.13, x + 0.13, z - 0.13, z + 0.13, y - 0.6, y + 6.6, { color: 0x6a543f, kind: K.wood, surface: 'wood' }); const A = P.at(x, z, Math.atan2(ux, uz) * 180 / Math.PI + 0.01, y); A(-0.85, 0.85, -0.05, 0.05, 6.0, 6.14, { color: 0x5a4736, kind: K.wood, ...DECOR });
        const tips = [-0.75, 0.75].map((u) => { const q = A.to(u, 0); return [q[0], y + 6.17, q[1]]; }); if (last && Math.hypot(last[0][0] - tips[0][0], last[0][2] - tips[0][2]) < 44) for (const k of [0, 1]) wire(last[k], tips[k]); last = tips; } }
  }
  function wire(a, b) {
    const pos = [], nor = [], n = 7, at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 3.2 * t * (1 - t), a[2] + (b[2] - a[2]) * t], w = 0.022;
    for (let i = 0; i < n; i++) { const p = at(i / n), q = at((i + 1) / n); for (const [x, y] of [[0, w], [w, 0]]) { const A = [p[0] - x, p[1] - y, p[2]], B = [p[0] + x, p[1] + y, p[2]], D = [q[0] - x, q[1] - y, q[2]], E = [q[0] + x, q[1] + y, q[2]]; for (const t of [[A, B, E], [A, E, D], [A, E, B], [A, D, E]]) for (const v of t) { pos.push(...v); nor.push(0, 1, 0); } } }
    P.meshes.push({ pos, nor, color: 0x24262a, kind: K.paint });
  }

  // ---------- Árvores ----------
  /** Longe de construção, estrada e ponte? */
  function clear(x, z, gap, road = gap + 1) {
    if (terrain.road(x, z) < road) return false;
    for (const c of chunks) for (const s of c.solids) if (x > s.x0 - gap && x < s.x1 + gap && z > s.z0 - gap && z < s.z1 + gap) return false;
    return true;
  }
  const grove = regions.find((q) => q.id === 'floresta');
  for (let i = 0; i < 3600 && trees.length < 640; i++) { // floresta densa no sudoeste, arvoredo leve no resto
    const wood = i < 640, a = rnd() * 6.283, r = Math.sqrt(rnd()) * (wood ? 68 : 324), x = (wood ? grove.x - 4 : 0) + Math.cos(a) * r, z = (wood ? grove.z + 6 : 0) + Math.sin(a) * r, y = ground(x, z);
    if (y < SEA + 1.6 || !clear(x, z, 1.6) || regions.some((q) => !wood && q !== grove && q.id !== 'radio' && Math.hypot(x - q.x, z - q.z) < q.r - 3) || trees.some((t) => Math.hypot(t.x - x, t.z - z) < 2.6)) continue;
    tree(x, z, wood ? (rnd() < 0.7 ? 'pine' : 'leaf') : noise(x * 0.02, z * 0.02) > 0.5 ? 'pine' : 'leaf', 0.8 + rnd() * 0.6);
  }
  for (let i = 0; i < 9000 && palms < 76; i++) { const x = (rnd() * 2 - 1) * 324, z = (rnd() * 2 - 1) * 300, y = ground(x, z); if (y > SEA + 0.5 && y < SEA + 2.4 && clear(x, z, 1.5) && !trees.some((t) => Math.hypot(t.x - x, t.z - z) < 5)) tree(x, z, 'palm', 0.85 + rnd() * 0.4); }
  for (const t of trees) P.box(t.x - 0.22 * t.s, t.x + 0.22 * t.s, t.z - 0.22 * t.s, t.z + 0.22 * t.s, t.y - 0.4, t.y + 3.4 * t.s, { draw: false, surface: 'wood', ray: true, hard: true }); // o tronco segura qualquer bala; a copa, nenhuma

  // Aparelhos de ressurreição: três nas margens em volta da Fábrica e um em cada região rara, sempre fora do caminho
  for (const [x, z] of [M(272, 352), M(424, 316), M(484, 412), M(548, 520), M(196, 540), M(545, 205)]) devices.push({ x, y: ground(x, z), z });
  for (const r of regions) for (let i = 0; i < (r.id === 'floresta' ? 14 : 6); i++) { const a = rnd() * 6.283, d = r.r * (0.5 + rnd() * 0.8), x = r.x + Math.cos(a) * d, z = r.z + Math.sin(a) * d; region = regions.indexOf(r); if (ground(x, z) > SEA + 0.4 && !chunks[region].solids.some((s) => x > s.x0 - 0.5 && x < s.x1 + 0.5 && z > s.z0 - 0.5 && z < s.z1 + 0.5) && !holes.some((h) => x > h.x0 - 1 && x < h.x1 + 1 && z > h.z0 - 1 && z < h.z1 + 1)) spot(x, ground(x, z), z, false); }

  // Arbustos: ninguém esbarra e a bala passa inteira; os grandes escondem quem entra agachado ou deitado, até dos bots. Sorteio próprio, para não mudar o resto do mapa.
  const bushes = []; for (let i = 0; i < 6000 && bushes.length < 600; i++) {
    const q = (k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); }, x = (q(1) * 2 - 1) * 314, z = (q(2) * 2 - 1) * 300, y = ground(x, z);
    if (y > SEA + 1.7 && noise(x * 0.045 + 7, z * 0.045) > 0.52 && !bushes.some((b) => Math.hypot(b.x - x, b.z - z) < 0.6)) { const big = q(5) < 0.4, s = big ? 1.9 + q(3) * 0.6 : 0.8 + q(3) * 0.6; if (clear(x, z, s * 0.95 + 0.15, s + 1.4)) bushes.push({ x, y, z, s, turn: q(4) * 6.283 }); } // nunca encosta em parede
  }
  const E = HALF - 18, solids = chunks.flatMap((c) => c.solids), wallO = { draw: false, ray: false };
  for (const [a, b, c, d] of [[-E - 2, -E, -E, E], [E, E + 2, -E, E], [-E, E, -E - 2, -E], [-E, E, E, E + 2]]) solids.push({ x0: a, x1: b, z0: c, z1: d, y0: 0, y1: 60, axis: null, h0: 60, h1: 60, surface: 'sand', move: true, ...wallO });
  return {
    half: HALF, BOUNDS: { minX: -E, maxX: E, minZ: -E, maxZ: E }, capTop: 60, texel: 4, bare: true, terrain, chunks, trees, bushes, solids,
    floors: [{ x0: -HALF, x1: HALF, z0: -HALF, z1: HALF, surface: 'sand' }], decals: [], shadow: [342, 312, 400, -290], shadowScale: 3, shadowBias: -0.0007,
    spawn: { x: 0, y: ground(0, 60), z: 60, yaw: 0 }, bots: [], menuCamera: { position: [70, 38, 118], target: [0, 8, 20] },
    info: { trees, solids, bushes, ladders, foot, regions, loot, posts, chests, nooks, devices, pits, spawns: { tr: [{ x: 0, y: 30, z: 60, yaw: 0 }], ct: [{ x: 0, y: 30, z: 60, yaw: 0 }] } },
  };
}
const DECOR = { move: false, ray: false, surface: 'wood' }, RUGS = [0x8a4038, 0x3f5f74, 0x6b7050, 0xa07a3c, 0x5d4a66]; // enfeite: só aparência, não segura corpo nem tiro
/** Cor do batente: claro em parede escura, escuro em parede clara. */
const frameOf = (hex) => ((hex >> 16) * 0.3 + (hex >> 8 & 255) * 0.59 + (hex & 255) * 0.11 > 165 ? 0x5f4a38 : 0xd9d2c0);
const BEDROCK = 2.6, ROCKS = [0x8d8880, 0x7c7a72, 0x968c7c];
/** Esfera de 80 lados, base de toda pedra: triângulos soltos, para as lascas ficarem vivas. */
const ROCK = (() => {
  const t = (1 + Math.sqrt(5)) / 2, V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((v) => v.map((q) => q / Math.hypot(1, t)));
  const mid = (a, b) => { const m = a.map((v, i) => v + b[i]), l = Math.hypot(...m); return m.map((v) => v / l); }, out = [];
  for (const [i, j, k] of [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]) { const a = V[i], b = V[j], c = V[k], d = mid(a, b), e = mid(b, c), f = mid(c, a); out.push(a, d, f, b, e, d, c, f, e, d, e, f); }
  return out;
})();
