// Paraíso (modo Destruição): vila branca em vários andares, desenhada sobre a planta do Nando.
// O mapa é uma lista de áreas (medidas em pixels da planta, alturas em metros). Paredes, tetos e telhados saem dela:
// todo lado de uma área que não encosta em outra vira parede, na faixa de altura que ninguém ocupa.
import { KIND } from '../map.js';
import { BODY, createParts } from './pecas.js';
import { text } from './letras.js';

const K = 0.3, X = (px) => (px - 220) * K, Z = (py) => (py - 214) * K, P = ([px, py]) => [X(px), Z(py)];
const T = 0.5, NEAR = 0.045; // espessura das paredes; distância da sonda que procura a área vizinha
// Andares: passagem subterrânea, meio, bombs, base TR, apartamentos e palácio
const U = 0, LO = 2.4, MA = 4.6, HI = 5.35, AP = 7, PA = 7.8;

const COL = {
  wall: 0xe4ddcf, wallB: 0xe9e4da, inner: 0xd9d1c2, trim: 0xb9ab95, stone: 0xc9bca6, floor: 0xaca08d, floorIn: 0xa9927a, tunnel: 0xa79f92, step: 0xcfc5b3, roof: 0xd8cfbf, tile: 0xb8694a,
  blue: 0x5583a6, blueDark: 0x47708f, glass: 0x4a5d68, frame: 0xf0ebe0, green: 0x5f8a5a, olive: 0x7c8c55, palm: 0x4f8048, trunk: 0x8f7355, clay: 0xb9694a, pink: 0xc85a86, wood: 0xa9835a, woodB: 0x8f6c48,
  dadoA: 0xd9b98a, dadoB: 0x8fb4c4, dadoM: 0xc9c9b4, cloth: 0xc4563f, carpet: 0x9a5a4c, white: 0xf4f1e8, dark: 0x3a3733, lamp: 0xffe9bd,
};

export function buildParaiso() {
  const { solids, decals, meshes, obstacles, turn, box, ramp, prism, at, ball, decal, rect } = createParts();
  const put = (px, py, deg, y) => at(X(px), Z(py), deg, y);
  const areas = [];
  let dado = COL.dadoM; // cor da faixa das próximas áreas

  // ---------- Áreas ----------
  function area(points, h, o = {}) {
    const a = { px: points, poly: turn(points.map(P)), h, h2: h, base: 0, ceil: null, wt: h >= PA ? 11 : h >= HI ? 9.9 : 9.2, roof: true, dado, floor: o.ceil ? COL.floorIn : COL.floor, kind: 'flat', ...o };
    a.min = Math.min(a.h, a.h2); a.top = a.ceil === null ? a.wt : a.ceil + (a.roof ? 0.35 : 0);
    a.x0 = Math.min(...a.poly.map((q) => q[0])); a.x1 = Math.max(...a.poly.map((q) => q[0])); a.z0 = Math.min(...a.poly.map((q) => q[1])); a.z1 = Math.max(...a.poly.map((q) => q[1]));
    areas.push(a); return a;
  }
  const rc = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const A = (x0, x1, y0, y1, h, o) => area(rc(x0, x1, y0, y1), h, o);
  /** Escada ou rampa que vai de h (começo do eixo) até h2 (fim). */
  const S = (x0, x1, y0, y1, axis, h, h2, o) => area(o?.shape ?? rc(x0, x1, y0, y1), h, { kind: 'stairs', axis, h2, run: [x0, x1, y0, y1], ...o });

  // Bomb B e vizinhos
  dado = COL.dadoB;
  A(48, 70, 94, 134, MA); A(70, 144, 94, 163, MA); A(96, 144, 87, 94, MA); A(67, 70, 147, 163, MA); A(144, 168, 95, 115, MA); A(144, 181, 115, 135, MA);
  A(181, 190, 115, 135, MA, { base: 2.5 }); A(190, 210, 115, 135, MA); A(192, 210, 135, 152, MA); area([[192, 152], [210, 152], [217, 168], [192, 168]], MA);
  dado = COL.dadoM;
  A(192, 280, 168, 185, MA); // Passarela
  // Mercado
  const market = { ceil: MA + 3.4 };
  dado = COL.dadoA;
  A(71, 81, 163, 200, MA, market); A(94, 116, 165, 181, MA, market); A(107, 114, 163, 165, MA, { ceil: MA + 2.5, roof: false }); A(81, 141, 181, 200, MA, market); A(130, 141, 200, 203, MA, { ceil: MA + 2.7 });
  // Sala da escada e janela do meio
  const room = { ceil: MA + 3.1 };
  A(177, 181, 144, 160, MA, room); A(181, 190, 144, 160, MA, { ...room, base: 2.5 }); A(190, 192, 144, 153, MA, room);
  A(169, 177, 144, 178, MA + 0.35, room); A(164, 178, 178, 203, MA, room); A(170, 178, 203, 210, MA, room); A(164, 178, 210, 217, MA, room);
  // Base CT
  dado = COL.dadoB;
  A(126, 150, 203, 212, MA); A(147, 157, 212, 217, MA); A(147, 178, 217, 241, MA); S(126, 147, 212, 245, 'y', MA, LO, { kind: 'ramp' });
  A(126, 147, 245, 270, LO); A(126, 148, 270, 312, LO); A(99, 126, 288, 312, LO); A(148, 156, 270, 279, LO);
  area([[125, 312], [148, 312], [148, 326], [131, 326]], LO); area([[131, 326], [150, 326], [150, 346], [139, 344]], LO); A(148, 156, 317, 326, LO);
  dado = COL.dadoA;
  S(150, 180, 326, 356, 'x', LO, HI, { shape: [[150, 326], [180, 326], [180, 356], [150, 346]] });
  area([[180, 326], [198, 326], [198, 361], [180, 356]], HI);
  S(198, 208, 327, 361, 'x', HI, MA, { shape: [[198, 327], [208, 327], [208, 354.6], [198, 360.6]] });
  // Selva e ligação
  dado = COL.dadoM;
  A(163, 175, 241, 248, MA, { ceil: MA + 2.7 }); A(162, 203, 248, 271, MA); A(203, 226, 248, 271, MA); A(226, 230, 248, 267, MA);
  A(201, 209, 211, 246, MA); A(221, 229, 211, 246, MA); A(201, 209, 246, 248, MA); A(221, 229, 246, 248, MA); S(209, 221, 209, 232, 'y', LO, MA); A(209, 221, 232, 248, MA);
  // Bomb A, embaixo
  dado = COL.dadoA;
  A(203, 226, 271, 327, MA); area([[226, 278], [230, 278], [256, 322], [226, 322]], MA); area([[208, 327], [226, 327], [226, 344], [208, 354.6]], MA);
  area([[226, 322], [256, 322], [250, 338], [226, 338]], MA); area([[226, 338], [236, 338], [226, 344]], MA); area([[236, 338], [250, 338], [248.5, 342], [238, 342]], MA);
  // Bomb A, em cima
  A(237, 256, 266, 278, HI); A(256, 287, 258, 278, HI); A(266, 287, 278, 287, HI); A(287, 295, 258, 276, HI); A(295, 310, 258, 269, HI); A(287, 295, 276, 287, HI);
  area([[230, 278], [266, 278], [266, 322], [256, 322]], HI); area([[256, 322], [262, 322], [262, 342], [248.5, 342], [250, 338]], HI);
  const under = { ceil: PA - 0.25, roof: false };
  A(266, 276, 287, 290, HI); A(266, 276, 290, 325, HI, under); A(276, 284, 300, 316, HI, under);
  S(295, 317, 269, 287, 'x', HI, LO, { kind: 'ramp' }); // Rampa do A
  // Palácio e sacada
  const palace = { ceil: PA + 3.4 };
  A(266, 276, 290, 325, PA, { base: PA - 0.25 }); A(276, 284, 300, 316, PA, { base: PA - 0.25 });
  A(270, 280, 325, 341, PA, { ceil: PA + 2.7 }); A(280, 292, 331, 341, PA, { ceil: PA + 2.7 }); A(292, 361, 304, 341, PA, palace); A(345, 361, 288, 304, PA, palace); A(345, 356, 280, 288, PA, palace);
  S(345, 356, 266, 280, 'y', HI, PA, palace);
  // Base TR e caminhos
  dado = COL.dadoA;
  A(345, 389, 255, 266, HI); A(375, 389, 178, 255, HI); A(361, 390, 130, 178, HI);
  S(361, 375, 178, 222, 'y', HI, LO, { kind: 'ramp' }); A(361, 375, 222, 241, LO); A(328, 361, 225, 241, LO); A(317, 334, 241, 287, LO); A(366, 375, 241, 248, LO); A(334, 340, 241, 287, LO + 1); A(340, 366, 241, 248, LO + 1);
  dado = COL.dadoM;
  A(306, 366, 93, 107, LO); A(350, 366, 84, 93, LO); A(282, 306, 84, 93, LO); A(288, 306, 93, 107, LO); A(289, 306, 107, 124, LO); area([[306, 107], [313, 107], [306, 114]], LO);
  A(366, 385, 97, 107, LO); area([[349, 107], [366, 107], [366, 114], [356, 114]], LO); A(366, 370, 107, 114, LO); A(356, 370, 114, 121, LO); A(361, 370, 121, 130, LO); S(370, 385, 107, 130, 'y', LO, HI);
  S(289, 306, 124, 142, 'y', LO, MA); A(283, 306, 142, 153, MA); A(283, 314, 153, 160, MA); area([[283, 160], [314, 160], [314, 168], [268, 168]], MA);
  // Casarão, escada e apartamentos
  dado = COL.dadoB;
  const house = { ceil: HI + 3.4 }, flat = { ceil: AP + 3 };
  A(306, 332, 84, 93, HI); S(332, 350, 84, 93, 'x', HI, LO, { kind: 'ramp' }); A(316, 323, 79, 84, HI, { ceil: HI + 2.6 });
  A(283, 326, 66, 79, HI, house); A(281, 283, 69, 76, HI, { ceil: HI + 2.5 }); A(260, 281, 66, 79, HI, house); A(254, 260, 66, 80, HI, { ceil: AP + 3 }); S(243, 254, 66, 80, 'x', AP, HI, flat);
  A(230, 243, 66, 88, AP, flat); A(243, 260, 80, 88, AP, flat); A(188, 260, 88, 100, AP, flat); A(240, 260, 100, 112, AP, flat); A(170, 188, 88, 100, AP, flat); A(170, 188, 72, 88, AP, flat);
  A(170, 181, 100, 112, AP, flat); A(181, 188, 100, 112, AP, { ...flat, base: 2.5 });
  A(147, 170, 70, 85, AP, flat); A(145, 147, 74, 81, AP, { ceil: AP + 2.5 }); A(112, 145, 70, 85, AP, flat); A(110, 112, 74, 81, AP, { ceil: AP + 2.5 }); A(96, 110, 70, 85, AP, flat);
  S(78, 96, 70, 94, 'x', MA, AP, { wt: 10.35 }); A(71, 78, 72, 94, MA);
  // Caminho de rato
  dado = COL.dadoM;
  const tunnel = { ceil: 2.5, roof: false, floor: COL.tunnel };
  S(188, 200, 0, 0, 'x', 0, 0, { shape: rc(188, 200, 100, 112), kind: 'flat', ceil: AP + 3, floor: COL.tunnel }); S(200, 240, 100, 112, 'x', U, AP, flat);
  A(181, 188, 100, 112, U, tunnel); A(181, 190, 112, 171, U, tunnel); S(181, 190, 171, 185, 'y', U, LO, { kind: 'ramp' });
  // Meio
  A(180, 250, 185, 209, LO); S(250, 280, 185, 209, 'x', LO, MA); A(280, 314, 168, 209, MA); A(237, 314, 209, 220, MA);

  // ---------- Vãos: caixas que furam as paredes ----------
  const CUTS = [
    [177, 181, 187, 200, MA + 0.95, MA + 2.5],  // Janela para o meio
    [96, 105, 162, 166, MA + 0.95, MA + 2.3],   // janela do Mercado
    [128, 134, 84, 88, AP, AP + 2.4], [116, 124, 84, 88, AP + 0.9, AP + 2.3], // Apartamentos -> Bomb B
  ].map(([a, b, c, d, y0, y1]) => ({ x0: X(a), x1: X(b), z0: Z(c), z1: Z(d), y0, y1 }));

  // Vidro da janela do meio, no miolo da parede: quebra inteiro no primeiro tiro (world.js).
  box(X(179) - 0.02, X(179) + 0.02, Z(187) + 0.01, Z(200) - 0.01, MA + 0.955, MA + 2.49, { pane: true, draw: false, surface: 'glass', kind: KIND.glass });

  // ---------- Paredes ----------
  const inPoly = (poly, x, z) => { let odd = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [ax, az] = poly[i], [bx, bz] = poly[j]; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) odd = !odd; } return odd; };
  const covers = (x, z, but) => areas.filter((b) => b !== but && x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && inPoly(b.poly, x, z));
  const faces = []; // trechos inteiros de parede, para pendurar janelas, portas e placas
  let wallN = 0;
  /** Faixas de altura da parede de `a` num ponto do lado de fora: o que nenhuma vizinha ocupa. */
  function bare(a, x, z) {
    let list = [[a.base, a.top]];
    for (const b of covers(x, z, a)) list = list.flatMap(([lo, hi]) => { const t = b.ceil ?? Infinity; return [[lo, Math.min(hi, b.base)], [Math.max(lo, t), hi]].filter(([p, q]) => q - p > 0.12); });
    return list;
  }
  const same = (p, q) => p.length === q.length && p.every((v, i) => Math.abs(v[0] - q[i][0]) < 1e-6 && Math.abs(v[1] - q[i][1]) < 1e-6);
  function bandsOf(a, lo, hi) {
    if (a.kind !== 'flat') return null;
    const c = a.ceil ? COL.inner : COL.wall, list = [[a.h + 0.16, COL.trim], [a.h + 1.05, a.dado], [a.h + 1.12, COL.white], [Infinity, c]].filter(([y]) => y > lo + 0.01), out = [];
    for (const [y, color] of list) { out.push([Math.min(y, hi), color]); if (y >= hi) break; }
    return out;
  }
  function wall(a, A0, d, u0, u1, lo, hi) {
    const n = [-d[1], d[0]], color = a.ceil ? COL.inner : COL.wall, corner = (u, v) => [A0[0] + d[0] * u + n[0] * v, A0[1] + d[1] * u + n[1] * v];
    const up = hi >= a.top - 1e-6, lift = up ? (wallN++ % 9) * 0.002 : 0;
    const piece = (p, q, y0, y1, top) => { if (q - p > 0.004 && y1 - y0 > 0.01) prism([corner(p, 0), corner(q, 0), corner(q, T), corner(p, T)], y0, top ? y1 + lift : y1, { kind: KIND.lime, color, top: COL.stone, bands: bandsOf(a, y0, top ? y1 + lift : y1), seam: true, cap: top && up }); };
    const holes = [];
    for (const c of CUTS) {
      const q = [[c.x0, c.z0], [c.x1, c.z0], [c.x1, c.z1], [c.x0, c.z1]].map(([x, z]) => [(x - A0[0]) * d[0] + (z - A0[1]) * d[1], (x - A0[0]) * n[0] + (z - A0[1]) * n[1]]), us = q.map((v) => v[0]), vs = q.map((v) => v[1]);
      const p = Math.max(u0, Math.min(...us)), e = Math.min(u1, Math.max(...us)); if (e - p > 0.6 && Math.min(...vs) < T / 2 && Math.max(...vs) > T / 2 && c.y0 < hi && c.y1 > lo) holes.push([p, e, c.y0, c.y1]);
    }
    let from = u0;
    for (const [p, e, y0, y1] of holes.sort((s, t) => s[0] - t[0])) {
      piece(from, p, lo, hi, true); piece(p, e, lo, y0, false); piece(p, e, y1, hi, true); from = e;
      const side = (s, t, h0, h1) => prism([corner(s, -0.05), corner(t, -0.05), corner(t, T), corner(s, T)], h0, h1, { move: false, kind: KIND.lime, color: COL.blue, seam: true });
      side(p - 0.12, p + 0.01, y0, y1 + 0.12); side(e - 0.01, e + 0.12, y0, y1 + 0.12); side(p + 0.01, e - 0.01, y1 - 0.01, y1 + 0.12);
      if (y0 > a.h + 0.5) side(p + 0.01, e - 0.01, y0 - 0.1, y0 + 0.005);
    }
    piece(from, u1, lo, hi, true);
    if (lo <= a.min + 0.01 && up && a.kind === 'flat') faces.push({ a, A: corner(u0, 0), d, n: [-n[0], -n[1]], len: u1 - u0, top: hi, holes: holes.map(([p, e]) => [p - u0, e - u0]) });
  }
  for (const a of areas) {
    const p = a.poly, m = p.length, dir = (i) => { const s = p[(i + m) % m], e = p[(i + 1 + m) % m], l = Math.hypot(e[0] - s[0], e[1] - s[1]); return [(e[0] - s[0]) / l, (e[1] - s[1]) / l, l]; };
    for (let i = 0; i < m; i++) {
      const A0 = p[i], d = dir(i), L = d[2], n = [-d[1], d[0]], at2 = (u, v) => [A0[0] + d[0] * u + n[0] * v, A0[1] + d[1] * u + n[1] * v];
      const [ox, oz] = at2(0, NEAR), cutsU = [0, L];
      for (const b of areas) if (b !== a) for (let j = 0; j < b.poly.length; j++) { // onde a linha da sonda cruza as bordas das outras áreas
        const [x1, z1] = b.poly[j], [x2, z2] = b.poly[(j + 1) % b.poly.length], s1 = (x1 - ox) * n[0] + (z1 - oz) * n[1], s2 = (x2 - ox) * n[0] + (z2 - oz) * n[1];
        if ((s1 > 0) === (s2 > 0)) continue;
        const t = s1 / (s1 - s2), u = (x1 + (x2 - x1) * t - ox) * d[0] + (z1 + (z2 - z1) * t - oz) * d[1]; if (u > 0.05 && u < L - 0.05) cutsU.push(u);
      }
      cutsU.sort((s, t) => s - t);
      const runs = [];
      for (let k = 0; k + 1 < cutsU.length; k++) {
        const u0 = cutsU[k], u1 = cutsU[k + 1]; if (u1 - u0 < 0.06) { if (runs.length) runs.at(-1).u1 = u1; continue; }
        const [x, z] = at2((u0 + u1) / 2, NEAR), r = bare(a, x, z), last = runs.at(-1);
        if (last && same(last.r, r)) last.u1 = u1; else runs.push({ u0, u1, r });
      }
      for (const run of runs) for (const [lo, hi] of run.r) {
        const mid = (Math.max(lo, a.min) + hi) / 2, taken = (x, z) => covers(x, z, a).some((b) => b.base < hi - 0.1 && (b.ceil ?? Infinity) > mid);
        // Ponta: quina para fora avança, parede que segue reta encosta, encontro com outra parede recua 1 cm.
        const tip = (u, s) => {
          const vertex = s < 0 ? u < 1e-6 : u > L - 1e-6;
          if (taken(...at2(u + s * NEAR, NEAR))) return -0.01;
          if (!vertex || taken(...at2(u + s * NEAR, -NEAR))) return 0;
          const e = s < 0 ? dir(i - 1) : dir(i + 1), cos = d[0] * e[0] + d[1] * e[1], t = T * Math.sqrt(Math.max(0, (1 - cos) / (1 + cos))), ext = Math.min(t, T * 1.5);
          if (cos < 0.17 && s < 0) return 0; // canto reto: só uma das duas paredes fecha a quina
          return taken(...at2(u + s * ext / 2, T / 2)) ? 0 : ext;
        };
        wall(a, A0, d, run.u0 - tip(run.u0, -1), run.u1 + tip(run.u1, 1), lo, hi);
      }
    }
  }

  // ---------- Pisos, escadas e tetos ----------
  for (const a of areas) {
    const o = { kind: KIND.paver, color: COL.wallB, top: a.floor, seam: true };
    if (a.kind === 'flat') { if (a.h > 0.01) prism(a.poly, a.base, a.h, o); }
    else {
      const [x0, x1, y0, y1] = a.run, alongX = a.axis === 'x', r = [X(x0), X(x1), Z(y0), Z(y1)];
      if (a.kind === 'ramp') ramp(...r, alongX ? 'x' : 'z', a.h, a.h2, o);
      else {
        ramp(...r, alongX ? 'x' : 'z', a.h, a.h2, BODY);
        const n = Math.max(2, Math.round(Math.abs(a.h2 - a.h) / 0.19)), at1 = (i) => (alongX ? x0 + (x1 - x0) * i / n : y0 + (y1 - y0) * i / n);
        const lim = (x, lowSide) => { // corte da escada de lados tortos
          let v = lowSide ? -Infinity : Infinity; const q = a.px, g = [];
          for (let i = 0; i < q.length; i++) { const [ax, ay] = q[i], [bx, by] = q[(i + 1) % q.length]; if (Math.abs(ax - bx) > 1e-6 && x >= Math.min(ax, bx) - 1e-6 && x <= Math.max(ax, bx) + 1e-6) g.push(ay + (by - ay) * (x - ax) / (bx - ax)); }
          v = lowSide ? Math.min(...g) : Math.max(...g); return v;
        };
        for (let i = 0; i < n; i++) {
          const s = at1(i), e = at1(i + 1), h = a.h + (a.h2 - a.h) * (i + 0.5) / n, q = alongX ? [[s, lim(s, true)], [e, lim(e, true)], [e, lim(e, false)], [s, lim(s, false)]] : [[x0, s], [x1, s], [x1, e], [x0, e]];
          prism(q.map(P), 0, h, { move: false, kind: KIND.lime, color: COL.stone, top: COL.step, seam: true });
        }
      }
    }
    if (a.ceil !== null && a.roof) prism(a.poly, a.ceil, a.ceil + 0.3, { kind: KIND.lime, color: COL.wallB, top: COL.roof, seam: true, cap: true });
  }
  for (const [y0, y1] of [[112, 115], [135, 144], [160, 171]]) box(X(181), X(190), Z(y0), Z(y1), 2.5, 2.9, { kind: KIND.lime, color: COL.wallB, cap: true }); // teto do Caminho de Rato onde não há sala em cima
  for (const [k, h] of [[1, HI - 0.25], [2, HI - 0.5]]) { // degraus tortos entre os dois andares do Bomb A
    for (const [p, q] of [[[230, 278], [256, 322]], [[256, 322], [250, 338]]]) {
      const [a, b] = [P(p), P(q)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), w = 0.42 * k;
      const s = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
      prism([a, b, [b[0] + s[0] * w, b[1] + s[1] * w], [a[0] + s[0] * w, a[1] + s[1] * w]], MA, h, { kind: KIND.paver, color: COL.stone, top: COL.step, seam: true });
    }
  }

  // ---------- Telhados sobre os quarteirões ----------
  {
    const G = 2, x0 = 34, y0 = 52, W = 186, H = 162, map = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { // 2 = área, 1 = telhado: tudo a até 9 px de uma área
      const px = x0 + (i + 0.5) * G, py = y0 + (j + 0.5) * G;
      if (![[0, 0], [0.99, 0.99], [0.99, -0.99], [-0.99, 0.99], [-0.99, -0.99]].some(([u, v]) => covers(X(px + u), Z(py + v)).length)) continue;
      map[j * W + i] = 2; for (let b = -4; b <= 4; b++) for (let k = -4; k <= 4; k++) { const q = (j + b) * W + i + k; if (j + b >= 0 && j + b < H && i + k >= 0 && i + k < W && !map[q]) map[q] = 1; }
    }
    for (let q = 0; q < map.length; q++) if (map[q] === 2) map[q] = 0;
    // Nos vãos não há telhado: o bloco só desenha a tampa, e dentro da janela do meio segurava o tiro sem ninguém ver.
    for (const c of CUTS) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = X(x0 + i * G), z = Z(y0 + j * G); if (x < c.x1 - 1e-6 && x + G * K > c.x0 + 1e-6 && z < c.z1 - 1e-6 && z + G * K > c.z0 + 1e-6) map[j * W + i] = 0; }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { // junta em retângulos
      if (!map[j * W + i]) continue;
      let w = 1; while (i + w < W && map[j * W + i + w]) w++;
      let h = 1; for (; j + h < H; h++) { let full = true; for (let k = 0; k < w; k++) if (!map[(j + h) * W + i + k]) { full = false; break; } if (!full) break; }
      for (let b = 0; b < h; b++) for (let k = 0; k < w; k++) map[(j + b) * W + i + k] = 0;
      box(X(x0 + i * G), X(x0 + (i + w) * G), Z(y0 + j * G), Z(y0 + (j + h) * G), 0, 8.6, { move: false, kind: KIND.lime, color: COL.wall, top: COL.roof, skip: 'xXzZ' });
    }
  }

  // ---------- Muretas ----------
  const low = (x0, x1, y0, y1, h0, h1, color = COL.wall) => {
    const r = [X(x0), X(x1), Z(y0), Z(y1)]; box(...r, h0, h1 - 0.08, { kind: KIND.lime, color, skip: 'y' });
    box(r[0] - 0.03, r[1] + 0.03, r[2] - 0.03, r[3] + 0.03, h1 - 0.08, h1, { kind: KIND.lime, color: COL.stone, move: false }); box(...r, h0, h1, BODY);
  };
  low(193, 265, 184, 185, MA, MA + 0.55); low(146.4, 147.4, 222, 241, LO, MA + 0.9); low(374.6, 375.6, 192, 250, LO, HI + 0.95);
  low(188, 240, 99.2, 100, AP, AP + 0.95); low(187.2, 188, 100.2, 112, AP, AP + 0.95); low(266, 266.8, 299, 325, PA, PA + 0.95); low(63, 67, 111, 120, MA, MA + 0.95);

  // ---------- Escada de mão da sacada do Bomb A ----------
  const LADDER = { x: X(266), z: Z(296.7), nx: 1, nz: 0, half: 0.5, y0: HI, y1: PA };
  {
    const o = { move: false, ray: false, kind: KIND.paint, color: COL.blue }, u = LADDER.x - 0.09, w = LADDER.z;
    for (const s of [-0.3, 0.25]) { box(u - 0.035, u + 0.035, w + s, w + s + 0.05, HI, PA + 0.95, o); box(u, LADDER.x + 0.3, w + s, w + s + 0.05, PA + 0.88, PA + 0.95, o); box(LADDER.x + 0.24, LADDER.x + 0.3, w + s, w + s + 0.05, PA, PA + 0.88, o); }
    for (let y = HI + 0.28; y < PA; y += 0.3) box(u - 0.02, u + 0.02, w - 0.25, w + 0.25, y - 0.02, y + 0.02, { ...o, color: COL.white });
  }

  // ---------- Peças ----------
  const TONES = [COL.wood, 0xb08d60, COL.woodB, 0x9c7850];
  let crateN = 0;
  /** Caixas de carga em volta de um ponto da planta: [u, v, lado, altura, base]. */
  const pile = (px, py, deg, y, list) => { const l = put(px, py, deg, y); for (const [u, v, s, h, b = 0] of list) { l(u - s / 2, u + s / 2, v - s / 2, v + s / 2, b, b + h, { surface: 'wood', kind: KIND.crate, color: TONES[crateN++ % 4] }); if (!b) l.plan(u - s / 2, u + s / 2, v - s / 2, v + s / 2); } };
  const V = { move: false, ray: false };
  function pot(px, py, y, k = 1, color = COL.green, flower = null) {
    const l = put(px, py, 0, y);
    l.drum(0, 0, 0.3 * k, 0, 0.5 * k, { kind: KIND.lime, color: COL.clay, top: COL.dark }, 10); l.drum(0, 0, 0.35 * k, 0.43 * k, 0.53 * k, { ...V, kind: KIND.lime, color: COL.clay }, 10);
    for (const [u, v, h, r] of [[0, 0, 0.8, 0.38], [0.18, 0.1, 0.66, 0.26], [-0.17, -0.12, 0.7, 0.27]]) l.dot(u * k, v * k, h * k, r * k, r * 0.85 * k, r * k, color, { nu: 6, nv: 4 });
    if (flower) for (let i = 0; i < 7; i++) l.dot(Math.cos(i * 2.4) * 0.3 * k, Math.sin(i * 2.4) * 0.3 * k, (0.75 + (i % 3) * 0.14) * k, 0.07, 0.07, 0.07, flower, { nu: 4, nv: 3 });
  }
  function leaf(pts, color) { // folha de dois lados
    const pos = [], nor = [];
    for (let i = 0; i + 2 < pts.length; i++) for (const t of [[pts[i], pts[i + 1], pts[i + 2]], [pts[i + 2], pts[i + 1], pts[i]]]) for (const q of t) { pos.push(...q); nor.push(0, 1, 0); }
    meshes.push({ pos, nor, color, kind: KIND.lime });
  }
  function palm(px, py, y, h, seed = 0, solid = true) {
    const x = X(px), z = Z(py), n = 5, lean = 0.5, a0 = seed * 1.7;
    let cx = x, cz = z;
    for (let i = 0; i < n; i++) { const t = i / n, r = 0.2 - t * 0.07; prism(Array.from({ length: 8 }, (_, k) => [cx + Math.cos(k * 0.7854) * r, cz + Math.sin(k * 0.7854) * r]), y + h * t, y + h * (t + 1 / n) + 0.03, { move: solid && i === 0, ray: solid && i < 2, smooth: true, kind: KIND.lime, color: i % 2 ? COL.trunk : 0x9c8062 }); cx += Math.cos(a0) * lean / n * (i + 1) * 0.4; cz += Math.sin(a0) * lean / n * (i + 1) * 0.4; }
    for (let i = 0; i < 9; i++) {
      const a = a0 + i * 0.698, c = Math.cos(a), s = Math.sin(a), L = 2.1 + (i * 7 % 4) * 0.18, up = i % 2 ? 0.55 : 0.15, pts = [];
      for (let k = 0; k <= 4; k++) { const t = k / 4, r = L * t, yy = y + h + up * Math.sin(t * 2.6) - t * t * 1.35, w = 0.3 * Math.sin(Math.min(1, t * 1.25 + 0.12) * Math.PI) + 0.02; pts.push([cx + c * r - s * w, yy - w * 0.35, cz + s * r + c * w], [cx + c * r + s * w, yy - w * 0.35, cz + s * r - c * w]); }
      leaf(pts, i % 3 ? COL.palm : 0x62904f);
    }
  }
  function dome(px, py, r, y, color = COL.blue) {
    const l = put(px, py, 0, y), o = { ...V, kind: KIND.lime, color: COL.wallB, smooth: true };
    l.drum(0, 0, r, 0, r * 0.75, o, 18); l.drum(0, 0, r * 1.05, r * 0.75, r * 0.86, { ...o, color: COL.white }, 18); l.dot(0, 0, r * 0.86, r * 0.96, r * 0.92, r * 0.96, color, { nu: 18, nv: 10, kind: KIND.lime });
    l.drum(0, 0, 0.09, r * 1.76, r * 2.05, { ...o, color: COL.white }, 6);
  }
  function tower(px, py, w, h, color = COL.wall) {
    const l = put(px, py, 0, 8.6), o = { ...V, kind: KIND.lime, color, skip: 'Y' }, a = w / 2;
    l(-a, a, -a, a, 0, h, o); l(-a - 0.12, a + 0.12, -a - 0.12, a + 0.12, h, h + 0.22, { ...o, color: COL.white });
    for (const u of [-a, a - 0.35]) for (const v of [-a, a - 0.35]) l(u, u + 0.35, v, v + 0.35, h + 0.22, h + 1.7, o);
    l(-a - 0.08, a + 0.08, -a - 0.08, a + 0.08, h + 1.7, h + 1.95, { ...o, color: COL.white }); l.dot(0, 0, h + 1.95, a * 0.9, a * 0.85, a * 0.9, COL.blue, { nu: 12, nv: 8, kind: KIND.lime });
  }
  /** Toldo listrado inclinado, preso na parede; along = 'x' ou 'y' da planta, out = para onde desce. */
  function awning(px, py, y, along, len, out, color = COL.cloth) {
    const n = Math.round(len / 0.5), x = X(px), z = Z(py), dep = 1.3;
    for (let i = 0; i < n; i++) {
      const u = -len / 2 + i * len / n, e = u + len / n, o = { ...V, kind: KIND.paint, color: i % 2 ? COL.white : color }, pts = [];
      for (const [w, h] of [[0, y + 0.55], [dep, y]]) for (const q of [u, e]) pts.push(along === 'x' ? [x + q, h, z + out * w] : [x + out * w, h, z + q]);
      leaf([pts[0], pts[1], pts[2], pts[3]], o.color);
    }
  }
  const rug = (px, py, y, w, h, color) => { const l = put(px, py, 0, y), o = { ...V, kind: KIND.lime, skip: 'Y' }; l(-w, w, -h, h, 0, 0.012, { ...o, color }); for (const v of [-h + 0.12, h - 0.2]) l(-w + 0.12, w - 0.12, v, v + 0.08, 0.012, 0.016, { ...o, color: COL.dadoA }); for (const u of [-w + 0.12, w - 0.2]) l(u, u + 0.08, -h + 0.2, h - 0.2, 0.012, 0.016, { ...o, color: COL.dadoA }); };

  // Bomb B
  pile(90, 108, 0, MA, [[-0.75, 0, 1.5, 1.5], [0.75, 0, 1.5, 1.5], [-0.7, 0, 1.2, 1.2, 1.5]]); pile(110, 108, 0, MA, [[0, 0, 1.5, 1.5]]); pile(109, 129.5, 0, MA, [[0, -0.75, 1.5, 1.5], [0, 0.75, 1.5, 1.5], [0, 0.7, 1.2, 1.1, 1.5]]);
  box(X(144), X(148), Z(111), Z(117), MA, 9.2, { kind: KIND.lime, color: COL.wall, cap: true, bands: [[MA + 0.16, COL.trim], [MA + 1.05, COL.dadoB], [MA + 1.12, COL.white], [9.2, COL.wall]] }); obstacles.push(rc(144, 148, 111, 117).map(P));
  pile(165.3, 97.7, 0, MA, [[0, 0, 1.4, 1.4]]); pile(72.6, 96.7, 0, MA, []); pot(50.5, 96.5, MA, 1.2, COL.olive); pot(50.5, 131.5, MA, 1.2, COL.green, COL.pink); palm(69, 160, MA, 5.2, 1); pot(141.5, 160.5, MA, 1.2, COL.green, COL.pink);
  // Passarela e curto
  pile(194.6, 139, 0, MA, [[0, 0, 1.4, 1.4]]); pile(194.4, 181.3, 0, MA, [[0, 0, 1.4, 1.4]]); pot(207.5, 117.5, MA, 1.1, COL.olive);
  // Meio
  pile(291, 200, 0, MA, [[-0.75, 0, 1.5, 1.5], [0.75, 0, 1.5, 1.5], [-0.7, 0, 1.2, 1.2, 1.5]]); pile(311.7, 166, 0, MA, [[0, 0, 1.3, 1.3]]); pile(278, 217.6, 0, MA, [[0, 0, 1.4, 1.4]]); palm(311, 217, MA, 5, 3); pot(182.5, 206.5, LO, 1.2, COL.olive); pile(247.3, 206.4, 0, LO, []);
  // Selva, ligação e janela
  box(X(189), X(195), Z(248), Z(253), MA, 9.2, { kind: KIND.lime, color: COL.wall, cap: true }); obstacles.push(rc(189, 195, 248, 253).map(P)); box(X(171), X(175), Z(266), Z(271), MA, 9.2, { kind: KIND.lime, color: COL.wall, cap: true }); obstacles.push(rc(171, 175, 266, 271).map(P));
  pot(164.5, 268.5, MA, 1.2, COL.green); pile(166.2, 214.8, 0, MA, [[0, 0, 1.2, 1.2]]); pile(223.4, 245, 0, MA, []);
  // Base CT
  pile(128.6, 309.4, 0, LO, [[0, 0, 1.5, 1.5]]); pile(102, 308.9, 0, LO, [[0, 0, 1.6, 1.6], [1.6, 0, 1.6, 1.6], [0.1, 0, 1.2, 1.2, 1.6]]); palm(101.5, 290.5, LO, 6.2, 2); pot(153.8, 272.3, LO, 1.2, COL.green, COL.pink); pile(153.6, 319.4, 0, LO, [[0, 0, 1.3, 1.3]]); pile(175.6, 238.6, 0, MA, [[0, 0, 1.3, 1.3]]);
  // Bomb A
  pile(214.4, 316, 0, MA, [[0, 0, 1.5, 1.5], [0, -1.5, 1.5, 1.5], [0, 0, 1.2, 1.2, 1.5]]); pile(224.5, 311, 0, MA, [[0, 0, 1.5, 1.5]]); pile(245, 316, 0, MA, [[0, 0, 1.3, 1.3]]); pile(245.6, 338.6, 0, MA, [[0, 0, 1.5, 1.5]]); palm(205.5, 274, MA, 5.4, 4);
  pile(253.3, 268.4, 0, HI, [[0, 0, 1.4, 1.4], [1.45, 0, 1.4, 1.4], [0.7, 0, 1.2, 1.2, 1.4]]); pile(260, 260.4, 0, HI, [[0, 0, 1.4, 1.4]]); pile(273.6, 292.2, 0, HI, [[0, 0, 1.4, 1.4]]); pot(259.5, 339.5, HI, 1.3, COL.olive); pot(307.5, 260.5, HI, 1.2, COL.green, COL.pink);
  // Base TR
  pile(363.6, 132.6, 0, HI, [[0, 0, 1.5, 1.5]]); pile(387.4, 132.6, 0, HI, [[0, 0, 1.5, 1.5], [0, 1.5, 1.4, 1.4]]); palm(387, 175, HI, 5.2, 5); palm(387, 253, HI, 5, 6); pot(364, 175, HI, 1.2, COL.green, COL.pink); pile(330.4, 227.4, 0, LO, [[0, 0, 1.4, 1.4]]);
  pile(285, 87, 0, LO, [[0, 0, 1.5, 1.5]]); pile(382.4, 99.6, 0, LO, [[0, 0, 1.5, 1.5]]); pot(364, 86.5, LO, 1.3, COL.olive); palm(292, 105, LO, 6.4, 7);
  // Dentro das casas
  const cabinet = (px, py, deg, y, w = 1.6, h = 2.1, color = COL.blueDark) => { const l = put(px, py, deg, y); l(-w / 2, w / 2, -0.28, 0.28, 0, h, { kind: KIND.wood, surface: 'wood', color }); l.plan(-w / 2, w / 2, -0.28, 0.28); l(-w / 2 - 0.05, w / 2 + 0.05, -0.33, 0.33, h, h + 0.08, { ...V, kind: KIND.wood, color: COL.wood }); };
  const table = (px, py, deg, y, w = 1.8) => { const l = put(px, py, deg, y); l(-w / 2, w / 2, -0.45, 0.45, 0, 0.82, { ...BODY, surface: 'wood' }); l.plan(-w / 2, w / 2, -0.45, 0.45); l(-w / 2, w / 2, -0.45, 0.45, 0.74, 0.82, { move: false, surface: 'wood', kind: KIND.wood, color: COL.wood }); for (const u of [-w / 2 + 0.06, w / 2 - 0.16]) for (const v of [-0.38, 0.28]) l(u, u + 0.1, v, v + 0.1, 0, 0.74, { ...V, kind: KIND.wood, color: COL.woodB }); };
  cabinet(155, 71.2, 0, AP); cabinet(121, 71.2, 0, AP, 1.8); table(139, 72, 0, AP); cabinet(300, 67.2, 0, HI, 2); table(268, 77, 0, HI); cabinet(182, 73.2, 0, AP); table(256, 109.8, 0, AP); cabinet(236, 67.2, 0, AP);
  rug(129, 78, AP, 2.4, 1.2, COL.carpet); rug(158, 78, AP, 2, 1.1, COL.blueDark); rug(304, 73, HI, 3.4, 1.1, COL.carpet); rug(225, 94, AP, 5, 0.9, COL.blueDark); rug(326, 316, PA, 6.5, 1, COL.carpet); rug(326, 333, PA, 6.5, 1, COL.blueDark);
  for (const x of [305, 321, 337]) { const l = put(x, 323, 0, PA); l(-0.75, 0.75, -0.75, 0.75, 0, 3.4, { kind: KIND.lime, color: COL.wallB, bands: [[PA + 0.35, COL.stone], [PA + 1.2, COL.dadoB], [PA + 1.28, COL.white], [PA + 3.4, COL.wallB]] }); l.plan(-0.75, 0.75, -0.75, 0.75); }
  // Mercado
  for (const [px, py, deg] of [[112.6, 172, 90], [97, 172, 90]]) table(px, py, deg, MA, 2.2); pile(138.4, 184, 0, MA, [[0, 0, 1.2, 1.2]]); cabinet(100, 198.8, 180, MA, 2.2); cabinet(118, 198.8, 180, MA, 2.2, 2.1, COL.woodB); pot(73.5, 197.5, MA, 1.1, COL.green);
  { let i = 0; for (const [px, py, y] of [[112.6, 168.5, MA + 0.82], [112.6, 171.5, MA + 0.82], [112.6, 174.5, MA + 0.82], [97, 169, MA + 0.82], [97, 172, MA + 0.82], [97, 175, MA + 0.82], [139, 72, AP + 0.82], [268, 77, HI + 0.82]]) { const c = [0xd98a3a, 0xc0463a, 0x7fa04a, 0xe0b040][i++ % 4], l = put(px, py, 0, y); l(-0.28, 0.28, -0.22, 0.22, 0, 0.12, { ...V, kind: KIND.wood, color: COL.wood }); for (let k = 0; k < 7; k++) l.dot(-0.18 + (k % 3) * 0.18, -0.1 + (k % 2) * 0.2, 0.15 + (k > 4 ? 0.08 : 0), 0.085, 0.08, 0.085, c, { nu: 5, nv: 3 }); } }
  // Toldos e silhueta da vila
  awning(100.5, 163, MA + 2.55, 'x', 3.6, -1); awning(76, 163, MA + 2.75, 'x', 3.4, -1, COL.blue); awning(121, 87, AP + 2.5, 'x', 2.8, 1, COL.blue); awning(315, 93 - 9, HI + 2.75, 'x', 3, 1);
  dome(178, 300, 5.2, 8.6); dome(100, 226, 4, 8.6, COL.tile); dome(245, 138, 5, 8.6); dome(336, 200, 4.6, 8.6, COL.tile); dome(225, 380, 4, 6); dome(32, 120, 4, 6); dome(400, 215, 3.6, 7, COL.tile); dome(318, 290, 2.6, 9.6);
  tower(228, 158, 2.6, 6); tower(150, 178, 2.2, 5); tower(348, 186, 2.2, 5.5); tower(190, 312, 2, 5); tower(270, 238, 2.4, 5); tower(60, 180, 2.2, 5.5); tower(332, 137, 2.4, 6);
  for (const [px, py, h, s] of [[235, 116, 5, 2], [310, 130, 5, 3], [165, 285, 5, 4], [350, 215, 5, 5], [255, 232, 4.6, 6], [90, 215, 5, 7], [330, 120, 5, 1]]) palm(px, py, 8.6, h, s, false);

  // ---------- Janelas, portas e placas ----------
  const signs = [];
  /** Placa na parede mais próxima de um ponto da planta, do lado em que o ponto está. */
  function sign(px, py, up, str, h, back = COL.blueDark, color = COL.white) {
    const x = X(px), z = Z(py); let best = null;
    for (const f of faces) { const u = (x - f.A[0]) * f.d[0] + (z - f.A[1]) * f.d[1], off = (x - f.A[0]) * f.n[0] + (z - f.A[1]) * f.n[1]; if (u > 0.3 && u < f.len - 0.3 && off > -0.1 && Math.abs(f.a.h - (areaAt(x, z)?.h ?? f.a.h)) < 0.5 && (!best || off < best.off)) best = { f, u, off }; }
    if (!best) return;
    const { f, u } = best, polys = text(str, h), pos = [f.A[0] + f.d[0] * u, f.a.h + up, f.A[1] + f.d[1] * u], n = [f.n[0], 0, f.n[1]], w = Math.max(...polys.flat().map((q) => q[0])) + h * 0.35;
    signs.push({ f, u, w });
    decal(pos, n, back, [rect(-w, w, -h * 0.85, h * (str.includes("'") ? 1 : 0.85))], { lift: 0.022 }); decal(pos, n, color, polys, { lift: 0.03 });
  }
  const areaAt = (x, z) => covers(x, z).sort((p, q) => q.h - p.h)[0];
  const SA = 0xb0642a, SB = COL.blueDark;
  sign(120, 160, 3, 'B', 1.05, SB); sign(60, 97, 3, 'B', 1.05, SB); sign(150, 132, 3, 'B >', 0.55, SB); sign(207, 148, 2.9, '< B', 0.55, SB); sign(204, 300, 3, 'A', 1.05, SA); sign(242, 340, 2.9, 'A', 1.05, SA); sign(300, 260, 2.8, '< A', 0.55, SA); sign(332, 262, 3.4, '< A', 0.55, SA); sign(364, 200, 3.2, 'A >', 0.55, SA);
  sign(363, 150, 2.9, "PARAI'SO", 0.55, COL.white, COL.blueDark); sign(130, 290, 3, 'A >', 0.55, SA); sign(128, 258, 3.2, 'B >', 0.55, SB); sign(345, 105, 3.3, 'B >', 0.8, SB); sign(291, 116, 3.2, '< MEIO', 0.45, COL.olive); sign(166, 258, 2.9, '< A', 0.55, SA); sign(376, 262, 2.8, "PALA'CIO >", 0.4, SA);
  // Um elemento a cada 3,6 m nas paredes a céu aberto, sempre os mesmos
  let decoN = 0;
  for (const f of faces) {
    if (f.a.ceil !== null) continue;
    const count = Math.floor(f.len / 3.4); if (!count) continue;
    const gap = f.len / count, room3 = f.top - f.a.h, n = [f.n[0], 0, f.n[1]], pt = (u, y) => [f.A[0] + f.d[0] * u, y, f.A[1] + f.d[1] * u];
    const slab = (u0, u1, y0, y1, out, color, kind = KIND.lime) => prism([[u0, 0], [u1, 0], [u1, out], [u0, out]].map(([u, v]) => [f.A[0] + f.d[0] * u + f.n[0] * v, f.A[1] + f.d[1] * u + f.n[1] * v]), y0, y1, { ...V, kind, color, seam: true });
    for (let i = 0; i < count; i++) {
      const u = gap * (i + 0.5), k = decoN++, free = (r) => f.holes.every(([p, e]) => u + r < p - 0.2 || u - r > e + 0.2) && signs.every((s) => s.f !== f || Math.abs(s.u - u) > s.w + r); if (!free(0.9)) continue;
      const y = f.a.h;
      if (k % 5 === 2) { // porta azul fechada
        decal(pt(u, y), n, k % 2 ? COL.blue : COL.blueDark, [rect(-0.5, 0.5, 0, 2.1)], { lift: 0.012 }); decal(pt(u, y), n, COL.dark, [rect(-0.012, 0.012, 0.1, 2.05), rect(0.08, 0.13, 0.95, 1.1)], { lift: 0.02 }); decal(pt(u, y), n, 0x5d93bd, [rect(-0.42, -0.08, 0.2, 0.9), rect(0.08 + 0.1, 0.42, 0.2, 0.9), rect(-0.42, -0.08, 1.15, 1.95), rect(0.18, 0.42, 1.15, 1.95)], { lift: 0.018 });
        slab(u - 0.64, u - 0.5, y, y + 2.24, 0.06, COL.stone); slab(u + 0.5, u + 0.64, y, y + 2.24, 0.06, COL.stone); slab(u - 0.5, u + 0.5, y + 2.1, y + 2.24, 0.06, COL.stone);
      } else if (room3 > 3.5) {
        const c = y + Math.min(2.75, room3 - 0.95), blue = k % 3 ? COL.blue : COL.green;
        decal(pt(u, c), n, COL.frame, [rect(-0.47, 0.47, -0.62, 0.62)], { lift: 0.01 }); decal(pt(u, c), n, COL.glass, [rect(-0.38, -0.03, -0.53, 0.53), rect(0.03, 0.38, -0.53, 0.53)], { lift: 0.018 });
        for (const s of [-1, 1]) { const p = u + s * 0.7; slab(p - 0.22, p + 0.22, c - 0.62, c + 0.62, 0.05, blue, KIND.wood); }
        slab(u - 0.56, u + 0.56, c - 0.72, c - 0.62, 0.14, COL.stone);
        if (k % 4 === 0) { const [x, , z] = pt(u, 0); for (let q = 0; q < 5; q++) { const w = -0.4 + q * 0.2; ball(x + f.d[0] * w + f.n[0] * 0.12, c - 0.55 + (q % 2) * 0.07, z + f.d[1] * w + f.n[1] * 0.12, 0.13, 0.12, 0.12, 0, q % 2 ? COL.pink : COL.green, { nu: 5, nv: 3 }); } }
      }
    }
  }
  // Vigas de madeira e lâmpadas nos lugares cobertos
  for (const a of areas) if (a.ceil !== null && a.kind === 'flat' && a.h < a.ceil - 2 && a.px.length === 4) {
    const [x0, z0, x1, z1] = [Math.min(...a.poly.map((q) => q[0])), Math.min(...a.poly.map((q) => q[1])), Math.max(...a.poly.map((q) => q[0])), Math.max(...a.poly.map((q) => q[1]))]; if (x1 - x0 < 2 || z1 - z0 < 2) continue;
    const alongX = x1 - x0 > z1 - z0, n = Math.max(1, Math.round(Math.max(x1 - x0, z1 - z0) / 6));
    const m = Math.floor(Math.max(x1 - x0, z1 - z0) / 1.3); for (let i = 1; i < m; i++) { const w = (alongX ? x0 : z0) + Math.max(x1 - x0, z1 - z0) * i / m; box(...(alongX ? [w - 0.09, w + 0.09, z0, z1] : [x0, x1, w - 0.09, w + 0.09]), a.ceil - 0.2, a.ceil, { ...V, kind: KIND.wood, color: COL.woodB, skip: 'y' }); }
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = alongX ? x0 + (x1 - x0) * t : (x0 + x1) / 2, z = alongX ? (z0 + z1) / 2 : z0 + (z1 - z0) * t; box(x - 0.16, x + 0.16, z - 0.16, z + 0.16, a.ceil - 0.3, a.ceil, { ...V, kind: KIND.paint, color: COL.lamp, skip: 'y' }); }
  }
  // Áreas de plantar
  const SITE = { A: rc(218, 248, 312, 337), B: rc(84, 115, 103, 137) }, SPOT = { A: [233, 325], B: [99, 121] };
  for (const id of ['A', 'B']) {
    const q = SITE[id].map(P), color = id === 'A' ? 0xc26a34 : COL.blue, dash = [];
    for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; for (let u = 0; u < l - 0.05; u += 1.5) { const e = Math.min(l, u + 0.9); dash.push([[u, 1], [e, 1], [e, -1], [u, -1]].map(([w, s]) => [a[0] + d[0] * w - d[1] * s * 0.08, -(a[1] + d[1] * w + d[0] * s * 0.08)])); } }
    decal([0, MA, 0], 'up', color, dash, { lift: 0.007 });
    const ring = []; for (let i = 0; i < 28; i++) { const a = i / 28 * 6.28319, b = (i + 1) / 28 * 6.28319; ring.push([[Math.cos(a) * 1.72, Math.sin(a) * 1.72], [Math.cos(a) * 1.95, Math.sin(a) * 1.95], [Math.cos(b) * 1.95, Math.sin(b) * 1.95], [Math.cos(b) * 1.72, Math.sin(b) * 1.72]]); }
    decal([X(SPOT[id][0]), MA, Z(SPOT[id][1])], 'up', color, [...ring, ...text(id, 1.9, 1.15)], { lift: 0.008 });
  }

  // ---------- Regras, bots e minimapa ----------
  const spawns = (list, y, yaw) => list.map(([px, py]) => ({ x: X(px), y, z: Z(py), yaw }));
  const site = (id) => { const [px, py] = SPOT[id]; return { x: X(px), y: MA, z: Z(py), poly: SITE[id].map(P) }; };
  const order = [...areas].sort((a, b) => a.min - b.min), tone = (a) => { const t = Math.min(1, (a.h + a.h2) / 2 / PA); return `rgb(${[62, 68, 74].map((v, i) => Math.round(v + t * [58, 60, 62][i])).join(' ')})`; };
  const info = {
    spawns: { tr: spawns([[375, 150], [367, 146], [383, 146], [367, 158], [383, 158]], HI, Math.PI), ct: spawns([[137, 286], [130, 281], [144, 283], [130, 295], [144, 295]], LO, 0) },
    sites: { A: site('A'), B: site('B') },
    rooms: [['Base TR', 375, 152], ['Base CT', 137, 290], ['Bomb A', 233, 325], ['Bomb B', 99, 121], ['Meio', 225, 197], ['Topo do Meio', 298, 185], ['Passarela', 245, 176], ['Curto', 201, 122], ['Ligação', 215, 235], ['Janela', 171, 195], ['Selva', 185, 260], ['Escada', 166, 338], ['Rato', 186, 158], ['Apartamentos', 128, 78], ['Corredor', 222, 94], ['Casarão', 295, 72], ['Mercado', 110, 190], ['Palácio', 326, 322], ['Sacada', 271, 308], ['Rampa do A', 312, 278], ['Descida TR', 345, 233], ['Pátio', 335, 98]].map(([name, px, py]) => ({ name, x: X(px), z: Z(py) })),
    edge: { tr: 1.1, ct: 1.08 }, // acerto dos bots de cada lado (medido com MAPA=paraiso node tools/bots.test.mjs)
    ladders: [LADDER],
    plan: { floor: order.map((a) => a.poly), tone: order.map(tone), solids: obstacles },
  };
  return {
    solids, floors: [{ x0: -70, x1: 70, z0: -70, z1: 70, surface: 'concrete' }], decals, meshes, info, cull: false,
    BOUNDS: { minX: X(46), maxX: X(393), minZ: Z(64), maxZ: Z(364) }, capTop: 40, half: 70, shadow: [60, 51, 114, 2], shadowScale: 2,
    concrete: COL.tunnel, dirt: 0x8f8778, spawn: info.spawns.tr[0], bots: [],
    menuCamera: { position: [X(272), PA + 1.8, Z(300)], target: [X(233), MA, Z(322)] },
  };
}
