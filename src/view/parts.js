// Peças e coreografias comuns das armas longas: rifles, submetralhadoras e snipers.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { PALETTE } from '../look.js';
import { buildHand } from './hands.js';
import { GRIPS } from './maos.js';
import { box, cyl, prism, beam, turn, piece, point, place, setPose, attach, key, smooth, bump, cycle } from './util.js';

const { gun: G, gunLight: L, black: K, white: DOT } = PALETTE;
export const VOID = 0x08090a, GREY = 0x3c4146, MAG = 0x4a5056, RIB = 0x646c74, LENS = 0x1c3a4a;
const PI2 = Math.PI / 2;

// ---------- peças comuns (f = para a frente, y = altura, x = lado) ----------
export const slab = (f0, f1, y0, y1, w, color, x = 0, bevel = 0.0012, finish) => (bevel > 0.001 ? prism([[f0, y0], [f1, y0], [f1, y1], [f0, y1]], w, color, [x, 0, 0], undefined, bevel, finish)
  : box(w, y1 - y0, f1 - f0, color, [x, (y0 + y1) / 2, -(f0 + f1) / 2], undefined, finish));
export const tube = (r, f0, f1, y, color, x = 0, seg = 8, finish) => turn([[f0, 0], [f0, r], [f1, r], [f1, 0]], color, [x, y, 0], undefined, seg, finish);
export const pin = (f, y, r, w, color = L, x = 0) => cyl(r, r, w, color, [x, y, -f], [0, PI2, 0], 6); // rebite ou eixo atravessado
export const ring = (r, t, pos, color, rot, seg = 12) => piece(new THREE.TorusGeometry(r, t, r > 0.007 ? 3 : 4, seg), color, pos, rot, undefined, 'metal');
/** Meia-cana: laterais retas e topo arredondado. */
export const dome = (w, y0, y1, y2, n = 7) => { const e = [[-w, y0], [w, y0]]; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI; e.push([Math.cos(a) * w, y1 + Math.sin(a) * (y2 - y1)]); } return e; };
/** Vareta entre dois pontos [f, y]. */
export const bar = (a, b, r = 0.0056, color = GREY, x = 0, seg = 8) => { const df = b[0] - a[0], dy = b[1] - a[1]; return cyl(r, r, Math.hypot(df, dy), color, [x, (a[1] + b[1]) / 2, -(a[0] + b[0]) / 2], [Math.atan2(dy, df), 0, 0], seg); };
/** Pontos de um arco para carregador curvo: d = distância do eixo, a = ângulo; desce e avança. */
const bow = (R, top, d, a0, a1, n) => { const e = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; e.push([R * (1 - Math.cos(a)) + Math.cos(a) * d, top - R * Math.sin(a) + Math.sin(a) * d]); } return e; };
/** Carregador curvo inteiro: corpo, nervuras, fundo e o cartucho de cima. */
export function bowMag({ R, top, half, sweep, w, color, rib, finish = 'metal', ribs = 3, base = K, round = 0.0045 }) {
  const strip = (d0, d1, a0, a1, n) => [...bow(R, top, d0, a0, a1, n), ...bow(R, top, d1, a0, a1, n).reverse()], out = [prism(strip(-half, half, 0, sweep, 5), w, color, undefined, undefined, 0.003, finish)];
  for (let i = 0; i < ribs; i++) { const d = half * (ribs > 1 ? -0.55 + 1.1 * i / (ribs - 1) : 0); out.push(prism(strip(d - 0.0032, d + 0.0032, sweep * 0.22, sweep * 0.93, 4), w + 0.003, rib, undefined, undefined, 0, finish)); }
  out.push(prism(strip(-half - 0.0025, half + 0.0025, sweep, sweep + 0.009 / R, 1), w + 0.0045, base, undefined, undefined, 0.0015), tube(round, -half * 0.65, half * 0.75, top + 0.003, PALETTE.brass, 0, 7));
  return out;
}
/** Ponto luminoso das miras ópticas, de frente para o olho (-Z é a frente). */
export const redDot = (f, y, r = 0.0007) => piece(new THREE.CircleGeometry(r, 10), 0xff2a14, [0, y, -f], undefined, undefined, 'glow');
/** Guarda-mato em tira fina, com gatilho curvo. */
export const guard = (f0, f1, y0, y1, ft) => [
  slab(f0, f1 - 0.004, y0, y0 + 0.0026, 0.0095, G, 0, 0), prism([[f1 - 0.007, y0], [f1 - 0.002, y0 + 0.004], [f1, y1], [f1 - 0.003, y1], [f1 - 0.005, y0 + 0.006], [f1 - 0.009, y0 + 0.0026]], 0.0095, G, undefined, undefined, 0),
  prism([[ft, y1 + 0.004], [ft + 0.007, y1 + 0.004], [ft + 0.004, y1 - 0.009], [ft + 0.0075, y1 - 0.02], [ft + 0.0045, y1 - 0.021], [ft, y1 - 0.009]], 0.0055, L, undefined, undefined, 0),
];
/** Massa de mira: poste fino com ponta clara e duas orelhas finas unidas na base. */
export const post = (f, y, w = 0.0095) => [
  box(0.0022, 0.016, 0.0025, G, [0, y - 0.0095, -f]), box(0.0022, 0.0022, 0.0027, DOT, [0, y - 0.0011, -f]),
box(0.0028, 0.017, 0.011, G, [-w, y - 0.0085, -f], [0, 0, 0.08]), box(0.0028, 0.017, 0.011, G, [w, y - 0.0085, -f], [0, 0, -0.08]), box(w * 2, 0.0045, 0.011, G, [0, y - 0.0165, -f]),
];
/** Alça de abertura: anel fino sobre uma haste, com o alvo visível por dentro e em volta. */
export const peep = (f, y, base) => [ring(0.0066, 0.0012, [0, y, -f], G), beam([[-0.0075, base], [0.0075, base], [0.0042, y - 0.0062], [-0.0042, y - 0.0062]], f - 0.002, f + 0.002, G, 0.0008)];

/** Junta as partes num modelo no formato que o rig espera. */
export function assemble(parts, muzzle, eject, sights, trigger = true, wide = true) { // wide = mão esquerda aberta (guarda-mão); false = fechada (empunhadura)
  const root = new THREE.Group();
  for (const k in parts) root.add(parts[k]);
  const handR = buildHand(1), handL = buildHand(-1);
  const m = point(...muzzle), e = point(...eject);
  root.add(handR, handL, m, e);
  const out = { root, parts, handR, handL, muzzle: m, eject: e };
  if (sights) { out.sights = sights.map((s) => point(...s)); root.add(...out.sights); }
  return out;
}

/** Linhas do carregador: encaixado -> sai -> fora da tela -> volta -> encaixa com um tranco em `magin`. */
export function magRows(ph, rest, out, away, back) {
  const [x, y, z] = rest, a = ph.magout, b = ph.magin, d = b - a;
  const at = (o, t) => [t, x + o[0], y + o[1], z + o[2], o[3], o[4], o[5]];
  const zero = [0, 0, 0, 0, 0, 0];
  return [at(zero, a), at(out, a + d * 0.2), at(away, a + d * 0.45), at(away, a + d * 0.52), at(back, a + d * 0.8), at([0, -0.012, 0, 0, 0, 0], b - 0.02), at([0, 0.004, 0, 0, 0, 0], b), at(zero, b + 0.035)];
}
/** Quanto a mão está presa ao carregador e à alavanca ao longo da recarga. */
export const holdMag = (ph, t) => smooth(ph.magout - 0.13, ph.magout - 0.015, t) * (1 - smooth(ph.magin + 0.05, ph.magin + 0.14, t));
export const holdBolt = (ph, t) => smooth(ph.bolt - 0.11, ph.bolt - 0.015, t) * (1 - smooth(ph.bolt + 0.065, ph.bolt + 0.17, t));
/** Alavanca: puxada em `bolt`, segura um instante e solta de uma vez. */
export const pull = (ph, t) => smooth(ph.bolt - 0.012, ph.bolt + 0.04, t) * (1 - smooth(ph.bolt + 0.06, ph.bolt + 0.09, t));

export function addRows(out, rows, t) {
  out.px += key(rows, t, 1); out.py += key(rows, t, 2); out.pz += key(rows, t, 3);
  out.rx += key(rows, t, 4); out.ry += key(rows, t, 5); out.rz += key(rows, t, 6);
}
/** Trancos do conjunto: carregador batendo no lugar e alavanca voltando. */
export function jolts(out, ph, t, k = 1) {
  const s = bump(ph.magin - 0.02, ph.magin + 0.07, t), b = bump(ph.bolt - 0.01, ph.bolt + 0.075, t), r = bump(ph.bolt + 0.07, ph.bolt + 0.14, t);
  const o = bump(ph.magout - 0.03, ph.magout + 0.05, t);
  out.py += (s * 0.014 - o * 0.006) * k; out.rx += (s * 0.045 - o * 0.03 + b * 0.03 - r * 0.035) * k; out.pz += (b * 0.014 - r * 0.012) * k;
}
/** Rifles de assalto têm a mesma coreografia, com números próprios. */
export function autoRifle({ id, magRest, magRow, travel, gunRows, port, handlePulls }) {
  const { R: handR, L: handL, mag: magGrip, bolt: boltGrip } = GRIPS[id], ph = CONFIG.weapons[id].phases;
  const rows = magRows(ph, magRest, ...magRow);
  return (m, s, out) => {
    const p = m.parts, t = s.action === 'reload' ? s.progress : 0, reloading = t > 0;
    let back = cycle(s.shotAge ?? 9, 0.02, 0.05);
    setPose(m.handR, handR); setPose(m.handL, handL);
    p.mag.position.set(magRest[0], magRest[1], magRest[2]); p.mag.rotation.set(0, 0, 0);
    let grab = 0;
    if (reloading) {
      place(p.mag, rows, t);
      grab = pull(ph, t);
      addRows(out, gunRows, t);
      jolts(out, ph, t);
    }
    p.bolt.position.z = port + Math.max(back, grab) * travel;
    if (p.handle) p.handle.position.z = handlePulls + grab * travel;
    if (reloading) {
      const w = holdMag(ph, t), v = holdBolt(ph, t);
      attach(m.handL, p.mag, magGrip, w);
      attach(m.handL, p.handle ?? p.bolt, boltGrip, v);
      const arc = 4 * w * (1 - w) * 0.03 + 4 * v * (1 - v) * 0.05; // desvia do corpo da arma no caminho
      m.handL.position.x -= arc; m.handL.position.y += 4 * v * (1 - v) * (t < ph.bolt ? 0.02 : 0.03) - 4 * w * (1 - w) * 0.02;
    }
    if (s.action === 'equip') { // puxão curto de "pronto" ao sacar
      const e = s.progress;
      out.rx += bump(0.35, 0.85, e) * 0.05; out.rz += bump(0.3, 0.9, e) * 0.06;
    }
  };
}

/** Ferrolho manual: up = alavanca levantada, back = puxado. a/b = instantes de abrir e fechar. o = números da arma (ver boltRifle). */
function boltCycle(m, out, t, a, b, w, o) {
  const d = b - a;
  const up = smooth(a - d * 0.32, a - d * 0.02, t) * (1 - smooth(b + d * 0.02, b + d * 0.32, t));
  const back = smooth(a, a + d * 0.34, t) * (1 - smooth(b - d * 0.38, b, t));
  m.parts.bolt.position.z = o.bolt[2] + back * o.travel;
  m.parts.bolt.rotation.z = up * 1.05;
  attach(m.handR, m.parts.bolt, o.boltGrip, w);
  m.handR.position.x += 4 * w * (1 - w) * 0.03;
  out.rx += up * 0.035 + back * 0.03 - bump(b - d * 0.1, b + d * 0.3, t) * 0.02;
  out.rz += up * 0.05 + bump(a - d * 0.3, a + d * 0.1, t) * 0.03;
  out.pz += back * 0.022 - bump(b - d * 0.12, b + d * 0.25, t) * 0.012;
}
/** Snipers de ferrolho: recarga, ciclo entre tiros e saque. */
export function boltRifle(o) {
  const g = GRIPS[o.id]; o = { ...o, handR: g.R, handL: g.L, magGrip: g.mag, boltGrip: g.boltR };
  const cfg = CONFIG.weapons[o.id], ph = cfg.phases, rows = magRows(ph, o.magRest, ...o.magRow), { open, close } = cfg.boltPhases;
  return (m, s, out) => {
    const p = m.parts, t = s.progress;
    setPose(m.handR, o.handR); setPose(m.handL, o.handL);
    p.mag.position.set(o.magRest[0], o.magRest[1], o.magRest[2]); p.mag.rotation.set(0, 0, 0);
    p.bolt.position.set(o.bolt[0], o.bolt[1], o.bolt[2]); p.bolt.rotation.set(0, 0, 0);
    if (s.action === 'reload' && t > 0) {
      place(p.mag, rows, t);
      addRows(out, o.gunRows, t);
      jolts(out, ph, t, 0.8);
      const w = holdMag(ph, t);
      attach(m.handL, p.mag, o.magGrip, w);
      m.handL.position.x -= 4 * w * (1 - w) * 0.03; m.handL.position.y -= 4 * w * (1 - w) * 0.03;
      boltCycle(m, out, t, ph.bolt, ph.bolt + 0.13, smooth(ph.bolt - 0.13, ph.bolt - 0.045, t) * (1 - smooth(ph.bolt + 0.175, ph.bolt + 0.265, t)), o);
    } else if (s.action === 'bolt' && t > 0) {
      boltCycle(m, out, t, open, close, smooth(0.04, 0.17, t) * (1 - smooth(0.74, 0.95, t)), o);
      const k = smooth(0.03, 0.24, t) * (1 - smooth(0.68, 0.98, t)); // inclina para mostrar o ciclo
      out.rz += k * 0.2; out.ry += k * 0.07; out.px -= k * 0.06; out.py += k * 0.004; out.pz -= k * 0.15; out.rx += k * 0.05;
    }
    if (s.action === 'equip') { out.rx += bump(0.35, 0.9, t) * 0.04; out.rz += bump(0.3, 0.95, t) * 0.07; }
  };
}
/**
 * Luneta curta das armas de zoom leve: tubo vazado (dá para olhar por dentro), torre em cima e ao lado, dois anéis no trilho.
 * f0/f1 = começo e fim, y = eixo da mira, base = topo da caixa, r = raio do tubo.
 */
export function shortScope(f0, f1, y, base, r = 0.0165, color = K) {
  const l = f1 - f0, mid = f0 + l * 0.5, inn = r - 0.0028;
  const mount = (f) => [turn([[f - 0.007, r - 0.001], [f - 0.007, r + 0.0028], [f + 0.007, r + 0.0028], [f + 0.007, r - 0.001]], G, [0, y, 0], undefined, 12), prism([[f - 0.009, base], [f - 0.007, y - r + 0.002], [f + 0.007, y - r + 0.002], [f + 0.009, base]], 0.015, G, undefined, undefined, 0.0012), pin(f, y - r * 0.7, 0.0026, r * 2.2, L)];
  return [
    turn([[f0, inn + 0.002], [f0, r + 0.0035], [f0 + l * 0.16, r + 0.0038], [f0 + l * 0.19, r], [f1 - l * 0.24, r], [f1 - l * 0.18, r + 0.0045], [f1, r + 0.0045], [f1, inn + 0.0035]], color, [0, y, 0], undefined, 14, 'metal'),
    turn([[f1, inn + 0.0035], [f1 - l * 0.2, inn], [f0 + l * 0.12, inn], [f0, inn + 0.002]], VOID, [0, y, 0], undefined, 14, 'rubber'), // parede de dentro
    turn([[f0 + l * 0.05, r + 0.0036], [f0 + l * 0.055, r + 0.0046], [f0 + l * 0.12, r + 0.0046], [f0 + l * 0.125, r + 0.0036]], GREY, [0, y, 0], undefined, 14),
    turn([[0, 0.0078], [0.006, 0.0078], [0.007, 0.009], [0.013, 0.009], [0.0145, 0.007], [0.0145, 0]], color, [0, y + r - 0.003, -mid], [PI2, 0, 0], 9, 'metal'),
    turn([[0, 0.0078], [0.006, 0.0078], [0.007, 0.009], [0.012, 0.009], [0.0135, 0.007], [0.0135, 0]], color, [r - 0.003, y, -mid], [0, -PI2, 0], 9, 'metal'),
    ...mount(f0 + l * 0.3), ...mount(f1 - l * 0.33),
  ];
}
