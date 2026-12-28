// Rifles e sniper em primeira pessoa: AK-47, M4, Parafal e AWP. Origem no punho, cano para -Z, metros.
import { CONFIG } from '../config.js';
import { PALETTE } from '../look.js';
import { buildHand } from './hands.js';
import { box, cyl, prism, beam, turn, loft, piece, mesh, point, place, setPose, attach, key, smooth, bump, cycle } from './util.js';
import * as THREE from 'three';

const { gun: G, gunLight: L, wood: W, woodDark: WD, black: K, steel: ST, olive: O, white: DOT } = PALETTE;
const VOID = 0x08090a, GREY = 0x3c4146, MAG = 0x4a5056, RIB = 0x646c74, LENS = 0x1c3a4a;
const PI2 = Math.PI / 2;

// ---------- peças comuns (f = para a frente, y = altura, x = lado) ----------
const slab = (f0, f1, y0, y1, w, color, x = 0, bevel = 0.0012, finish) => (bevel > 0.001 ? prism([[f0, y0], [f1, y0], [f1, y1], [f0, y1]], w, color, [x, 0, 0], undefined, bevel, finish)
  : box(w, y1 - y0, f1 - f0, color, [x, (y0 + y1) / 2, -(f0 + f1) / 2], undefined, finish));
const tube = (r, f0, f1, y, color, x = 0, seg = 8, finish) => turn([[f0, 0], [f0, r], [f1, r], [f1, 0]], color, [x, y, 0], undefined, seg, finish);
const pin = (f, y, r, w, color = L, x = 0) => cyl(r, r, w, color, [x, y, -f], [0, PI2, 0], 6); // rebite ou eixo atravessado
const ring = (r, t, pos, color, rot, seg = 12) => piece(new THREE.TorusGeometry(r, t, r > 0.007 ? 3 : 4, seg), color, pos, rot, undefined, 'metal');
/** Meia-cana: laterais retas e topo arredondado. */
const dome = (w, y0, y1, y2, n = 7) => { const e = [[-w, y0], [w, y0]]; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI; e.push([Math.cos(a) * w, y1 + Math.sin(a) * (y2 - y1)]); } return e; };
/** Guarda-mato em tira fina, com gatilho curvo. */
const guard = (f0, f1, y0, y1, ft) => [
  slab(f0, f1 - 0.004, y0, y0 + 0.0026, 0.0095, G, 0, 0), prism([[f1 - 0.007, y0], [f1 - 0.002, y0 + 0.004], [f1, y1], [f1 - 0.003, y1], [f1 - 0.005, y0 + 0.006], [f1 - 0.009, y0 + 0.0026]], 0.0095, G, undefined, undefined, 0),
  prism([[ft, y1 + 0.004], [ft + 0.007, y1 + 0.004], [ft + 0.004, y1 - 0.009], [ft + 0.0075, y1 - 0.02], [ft + 0.0045, y1 - 0.021], [ft, y1 - 0.009]], 0.0055, L, undefined, undefined, 0),
];
/** Massa de mira: poste fino com ponta clara e duas orelhas finas unidas na base. */
const post = (f, y, w = 0.0095) => [
  box(0.0022, 0.016, 0.0025, G, [0, y - 0.0095, -f]), box(0.0022, 0.0022, 0.0027, DOT, [0, y - 0.0011, -f]),
box(0.0028, 0.017, 0.011, G, [-w, y - 0.0085, -f], [0, 0, 0.08]), box(0.0028, 0.017, 0.011, G, [w, y - 0.0085, -f], [0, 0, -0.08]), box(w * 2, 0.0045, 0.011, G, [0, y - 0.0165, -f]),
];
/** Alça de abertura: anel fino sobre uma haste, com o alvo visível por dentro e em volta. */
const peep = (f, y, base) => [ring(0.0066, 0.0012, [0, y, -f], G), beam([[-0.0075, base], [0.0075, base], [0.0042, y - 0.0062], [-0.0042, y - 0.0062]], f - 0.002, f + 0.002, G, 0.0008)];

/** Junta as partes num modelo no formato que o rig espera. */
function assemble(parts, muzzle, eject, sights, trigger = true) {
  const root = new THREE.Group();
  for (const k in parts) root.add(parts[k]);
  const handR = buildHand(1, false, trigger), handL = buildHand(-1, true);
  const m = point(...muzzle), e = point(...eject);
  root.add(handR, handL, m, e);
  const out = { root, parts, handR, handL, muzzle: m, eject: e };
  if (sights) { out.sights = sights.map((s) => point(...s)); root.add(...out.sights); }
  return out;
}

/** Linhas do carregador: encaixado -> sai -> fora da tela -> volta -> encaixa com um tranco em `magin`. */
function magRows(ph, rest, out, away, back) {
  const [x, y, z] = rest, a = ph.magout, b = ph.magin, d = b - a;
  const at = (o, t) => [t, x + o[0], y + o[1], z + o[2], o[3], o[4], o[5]];
  const zero = [0, 0, 0, 0, 0, 0];
  return [at(zero, a), at(out, a + d * 0.2), at(away, a + d * 0.45), at(away, a + d * 0.52), at(back, a + d * 0.8), at([0, -0.012, 0, 0, 0, 0], b - 0.02), at([0, 0.004, 0, 0, 0, 0], b), at(zero, b + 0.035)];
}
/** Quanto a mão está presa ao carregador e à alavanca ao longo da recarga. */
const holdMag = (ph, t) => smooth(ph.magout - 0.13, ph.magout - 0.015, t) * (1 - smooth(ph.magin + 0.05, ph.magin + 0.14, t));
const holdBolt = (ph, t) => smooth(ph.bolt - 0.11, ph.bolt - 0.015, t) * (1 - smooth(ph.bolt + 0.065, ph.bolt + 0.17, t));
/** Alavanca: puxada em `bolt`, segura um instante e solta de uma vez. */
const pull = (ph, t) => smooth(ph.bolt - 0.012, ph.bolt + 0.04, t) * (1 - smooth(ph.bolt + 0.06, ph.bolt + 0.09, t));

function addRows(out, rows, t) {
  out.px += key(rows, t, 1); out.py += key(rows, t, 2); out.pz += key(rows, t, 3);
  out.rx += key(rows, t, 4); out.ry += key(rows, t, 5); out.rz += key(rows, t, 6);
}
/** Trancos do conjunto: carregador batendo no lugar e alavanca voltando. */
function jolts(out, ph, t, k = 1) {
  const s = bump(ph.magin - 0.02, ph.magin + 0.07, t), b = bump(ph.bolt - 0.01, ph.bolt + 0.075, t), r = bump(ph.bolt + 0.07, ph.bolt + 0.14, t);
  const o = bump(ph.magout - 0.03, ph.magout + 0.05, t);
  out.py += (s * 0.014 - o * 0.006) * k; out.rx += (s * 0.045 - o * 0.03 + b * 0.03 - r * 0.035) * k; out.pz += (b * 0.014 - r * 0.012) * k;
}
/** Rifles de assalto têm a mesma coreografia, com números próprios. */
function autoRifle({ id, magRest, magRow, magGrip, boltGrip, travel, gunRows, handL, handR, port, handlePulls }) {
  const ph = CONFIG.weapons[id].phases;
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
const GRIP_R = [0.002, -0.005, 0.029, -0.3, 0, 0];

// ---------------------------------------------------------------- AK-47
const akSight = 0.152;
function buildAK() {
  const bore = 0.088, ribs = [0.012, 0.042, 0.072, 0.102].map((f) => beam(dome(0.0164, 0.106, 0.1115, 0.1262), f, f + 0.011, G, 0));
  const rivets = [[-0.028, 0.062], [-0.028, 0.079], [0.052, 0.061], [0.184, 0.06], [0.2, 0.074], [0.188, 0.088]].map(([f, y]) => pin(f, y, 0.0026, 0.0335));
  const body = mesh([
    prism([[-0.04, 0.056], [-0.04, 0.098], [0.214, 0.098], [0.214, 0.054], [0.1, 0.05]], 0.0315, G, undefined, undefined, 0.0022), // caixa estampada
    slab(-0.036, 0.2, 0.0945, 0.0985, 0.034, GREY), // trilho dobrado
    slab(0.112, 0.176, 0.064, 0.078, 0.0326, K, 0, 0.0008, 'metal'), // rebaixo do carregador
    ...rivets,
    beam(dome(0.0155, 0.097, 0.1105, 0.1248), -0.034, 0.192, G, 0.0032), ...ribs, // tampa com nervuras
    slab(-0.0385, -0.03, 0.1, 0.1085, 0.0085, GREY, 0, 0.0015), // botão da mola
    slab(0.058, 0.165, 0.1, 0.1125, 0.002, VOID, 0.0152, 0), // janela de ejeção
    prism([[0.19, 0.096], [0.19, 0.128], [0.206, 0.133], [0.232, 0.131], [0.25, 0.117], [0.252, 0.06], [0.214, 0.056]], 0.0305, G, undefined, undefined, 0.0025), // bloco da alça
    prism([[0.196, 0.134], [0.196, 0.143], [0.245, 0.133], [0.245, 0.129]], 0.0125, GREY, undefined, undefined, 0.0008), // lâmina da alça
    box(0.0046, 0.0095, 0.003, G, [-0.0049, akSight - 0.0047, -0.2]), box(0.0046, 0.0095, 0.003, G, [0.0049, akSight - 0.0047, -0.2]), box(0.014, 0.006, 0.003, G, [0, akSight - 0.0105, -0.2]),
    loft([[0, 0.054, 0.002, 0.0125, 0.02, 0.75], [0, 0.05, -0.009, 0.0125, 0.021, 0.75]], WD, undefined, undefined, 8, 'polymer'),
    prism([[0.01, 0.054], [-0.026, 0.054], [-0.034, 0.02], [-0.056, -0.046], [-0.05, -0.054], [-0.022, -0.056], [-0.004, 0.018]], 0.0265, WD, undefined, undefined, 0.0075, 'polymer'), // punho
    loft([[0, 0.077, 0.039, 0.0148, 0.0195, 0.7], [0, 0.072, 0.09, 0.0142, 0.0215, 0.72], [0, 0.057, 0.16, 0.0158, 0.032, 0.7], [0, 0.034, 0.25, 0.0172, 0.049, 0.68], [0, 0.021, 0.302, 0.0178, 0.058, 0.68]], W, undefined, undefined, 12), // coronha laminada
    loft([[0, 0.021, 0.302, 0.0182, 0.0585, 0.68], [0, 0.021, 0.309, 0.0178, 0.0575, 0.68]], GREY, undefined, undefined, 12),
    loft([[0, 0.079, -0.253, 0.0185, 0.0215, 0.72], [0, 0.076, -0.29, 0.0215, 0.0245, 0.72], [0, 0.076, -0.35, 0.0215, 0.0235, 0.72], [0, 0.08, -0.4, 0.0175, 0.019, 0.72]], W, undefined, undefined, 12), // guarda-mão
    slab(0.265, 0.385, 0.079, 0.0835, 0.0432, WD, 0, 0.0008), // sulco dos dedos
    beam(dome(0.0142, 0.104, 0.115, 0.1275), 0.252, 0.382, W, 0.003),
    slab(0.399, 0.41, 0.062, 0.103, 0.037, G, 0, 0.002), beam(dome(0.0155, 0.1, 0.113, 0.1285), 0.38, 0.389, G, 0.001),
    turn([[0.388, 0.0085], [0.4, 0.0085], [0.401, 0.0072], [0.452, 0.0072]], GREY, [0, 0.117, 0], undefined, 8), // tubo de gás
    prism([[0.462, 0.079], [0.448, 0.11], [0.448, 0.126], [0.47, 0.126], [0.492, 0.098], [0.49, 0.079]], 0.0185, G, undefined, undefined, 0.002),
    turn([[0.24, 0.0092], [0.41, 0.0092], [0.412, 0.0078], [0.626, 0.0078]], GREY, [0, bore, 0], undefined, 10), // cano
    cyl(0.0019, 0.0019, 0.2, L, [0, 0.0735, -0.505], undefined, 5), // vareta
    prism([[0.516, 0.077], [0.527, 0.132], [0.549, 0.132], [0.562, 0.098], [0.562, 0.077]], 0.0165, G, undefined, undefined, 0.002), ...post(0.538, akSight),
    turn([[0.612, 0], [0.612, 0.0112], [0.642, 0.0112], [0.642, 0.009], [0.632, 0.0062]], G, [0, bore, 0], undefined, 10), // quebra-chamas
    prism([[0.638, 0.077], [0.638, 0.09], [0.666, 0.0785]], 0.019, G, undefined, undefined, 0.002),
    ring(0.0075, 0.0013, [-0.0215, 0.08, -0.405], L, [0, PI2, 0], 8), ring(0.0085, 0.0014, [-0.02, 0.03, 0.262], L, [0, PI2, 0], 8), // argolas da bandoleira
    ...guard(-0.004, 0.092, 0.021, 0.052, 0.034), slab(0.088, 0.096, 0.03, 0.052, 0.011, G), // retém
    prism([[-0.03, 0.087], [0.085, 0.082], [0.088, 0.072], [0.075, 0.074], [-0.03, 0.079]], 0.003, GREY, [0.0178, 0, 0], undefined, 0.0006), // seletor
  ]);
  // Carregador curvo: arco de verdade, com nervuras que seguem a curva.
  const R = 0.34, arc = (d, a0, a1, n) => { const e = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; e.push([0.003 + R * (1 - Math.cos(a)) + Math.cos(a) * d, 0.03 - R * Math.sin(a) + Math.sin(a) * d]); } return e; };
  const strip = (d0, d1, a0, a1, n) => [...arc(d0, a0, a1, n), ...arc(d1, a0, a1, n).reverse()];
  const mag = mesh([
    prism(strip(-0.0315, 0.0315, 0, 0.5, 6), 0.0225, MAG, undefined, undefined, 0.003, 'metal'),
    prism(strip(-0.021, -0.0145, 0.1, 0.47, 5), 0.0262, RIB, undefined, undefined, 0, 'metal'), prism(strip(-0.0045, 0.002, 0.1, 0.47, 5), 0.0262, RIB, undefined, undefined, 0, 'metal'), prism(strip(0.012, 0.0185, 0.1, 0.47, 5), 0.0262, RIB, undefined, undefined, 0, 'metal'),
    prism(strip(-0.034, 0.034, 0.485, 0.512, 1), 0.0268, G, undefined, undefined, 0.0015),
    tube(0.0045, -0.02, 0.022, 0.032, PALETTE.brass, 0, 7), // cartucho no topo
  ]);
  const bolt = mesh([slab(0.064, 0.16, 0.101, 0.1115, 0.004, ST, 0.0154, 0.001), cyl(0.0036, 0.0036, 0.026, L, [0.029, 0.105, -0.15], [0, PI2, 0], 7), loft([[0, 0, -0.008, 0.0042, 0.0042], [0, 0, 0, 0.0056, 0.0056], [0, 0, 0.007, 0.0044, 0.0044]], L, [0.043, 0.1065, -0.15], [0, PI2, 0], 7)]);
  return assemble({ body, mag, bolt }, [0, bore, -0.67], [0.022, 0.108, -0.12], [[0, akSight, -0.2], [0, akSight, -0.538]]);
}
const poseAK = autoRifle({
  id: 'ak47', magRest: [0, 0.03, -0.135], port: 0, travel: 0.075,
  magRow: [[0, -0.07, -0.05, 0.55, 0, 0], [-0.07, -0.36, 0.1, 0.5, 0, 0.3], [-0.01, -0.1, -0.06, 0.5, 0, 0.05]],
  magGrip: [-0.006, -0.075, -0.012, 0.3, 0.5, 0], boltGrip: [0.045, 0.122, -0.135, 0.4, -0.5, -1.35],
  handL: [-0.002, 0.075, -0.33, -PI2, -1.25, 0], handR: GRIP_R,
  gunRows: [[0, 0, 0, 0, 0, 0, 0], [0.16, -0.025, 0.02, -0.01, 0.11, 0.08, -0.3], [0.32, -0.03, 0.025, -0.01, 0.17, 0.1, -0.38], [0.52, -0.025, 0.025, -0.01, 0.15, 0.1, -0.32], [0.7, -0.03, -0.015, -0.05, 0.05, 0.14, 0.6], [0.85, -0.025, -0.015, -0.05, 0.04, 0.12, 0.54], [1, 0, 0, 0, 0, 0, 0]],
});

// ---------------------------------------------------------------- M4
const m4Sight = 0.158;
function buildM4() {
  const bore = 0.092, teeth = [], shield = [[0.224, 0.0215]], slots = [];
  for (let i = 0; i < 13; i++) teeth.push(slab(-0.024 + i * 0.0165, -0.0145 + i * 0.0165, 0.1185, 0.1225, 0.021, G, 0, 0));
  for (let i = 0; i < 7; i++) { const f = 0.228 + i * 0.0225; shield.push([f, 0.0216], [f + 0.003, 0.0245], [f + 0.0165, 0.0243]); }
  shield.push([0.387, 0.0215]);
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 + 0.3; slots.push(box(0.0032, 0.0032, 0.026, VOID, [Math.cos(a) * 0.0102, bore + Math.sin(a) * 0.0102, -0.634], [0, 0, a])); }
  const body = mesh([
    prism([[-0.034, 0.052], [-0.042, 0.066], [-0.04, 0.086], [-0.028, 0.09], [-0.026, 0.078], [0.186, 0.078], [0.186, 0.058], [0.15, 0.05], [0.07, 0.047], [0.0, 0.047]], 0.0265, G, undefined, undefined, 0.0022), // caixa inferior
    prism([[0.077, 0.054], [0.079, -0.002], [0.148, 0.004], [0.153, 0.056]], 0.0292, G, undefined, undefined, 0.003), // alojamento do carregador
    slab(0.088, 0.139, 0.008, 0.012, 0.0302, GREY, 0, 0.0006), slab(0.088, 0.14, 0.018, 0.022, 0.0302, GREY, 0, 0.0006), // frisos
    beam([[-0.0125, 0.077], [0.0125, 0.077], [0.0145, 0.086], [0.0145, 0.1], [0.0095, 0.1125], [-0.0095, 0.1125], [-0.0145, 0.1], [-0.0145, 0.086]], -0.03, 0.198, G, 0.002), // caixa superior
    beam([[-0.007, 0.111], [0.007, 0.111], [0.0105, 0.1155], [0.0105, 0.1187], [-0.0105, 0.1187], [-0.0105, 0.1155]], -0.03, 0.196, G, 0.0008), ...teeth, // trilho
    pin(-0.024, 0.071, 0.0036, 0.0282), pin(0.168, 0.071, 0.0036, 0.0282), pin(0.034, 0.064, 0.0022, 0.0276), pin(0.014, 0.064, 0.0022, 0.0276),
    slab(-0.004, 0.02, 0.0655, 0.0705, 0.0035, L, -0.0145, 0.0008), pin(-0.002, 0.068, 0.0042, 0.004, L, -0.014), // seletor
    slab(0.066, 0.074, 0.055, 0.082, 0.004, L, -0.0146, 0.001), slab(0.062, 0.08, 0.074, 0.084, 0.0035, L, -0.0148, 0.001), // retém do ferrolho
    slab(0.058, 0.132, 0.0885, 0.1065, 0.002, VOID, 0.0141, 0), slab(0.056, 0.134, 0.0805, 0.0875, 0.004, G, 0.0148, 0.001), // janela de ejeção e tampa aberta
    prism([[0.03, 0.086], [0.046, 0.088], [0.05, 0.108], [0.038, 0.108]], 0.009, G, [0.0165, 0, 0], undefined, 0.002), tube(0.0055, -0.004, 0.022, 0.1, G, 0.0185, 8), // defletor e botão
    slab(-0.02, 0.006, 0.122, 0.1305, 0.021, K, 0, 0.0015, 'metal'), ...peep(-0.012, m4Sight, 0.128), // alça de mira rebatível
    pin(-0.012, 0.13, 0.0032, 0.027),
    prism([[0.012, 0.052], [-0.024, 0.052], [-0.029, 0.034], [-0.05, -0.046], [-0.045, -0.052], [-0.018, -0.054], [-0.012, -0.022], [-0.006, -0.016], [-0.002, 0.02]], 0.0265, K, undefined, undefined, 0.0065), // punho
    turn([[-0.225, 0.0135], [-0.05, 0.0135], [-0.049, 0.0175], [-0.038, 0.0175], [-0.037, 0.0155], [-0.028, 0.0155]], GREY, [0, 0.094, 0], undefined, 10), // tubo da coronha
    prism([[-0.128, 0.111], [-0.128, 0.076], [-0.17, 0.068], [-0.236, 0.004], [-0.268, 0.002], [-0.268, 0.115], [-0.2, 0.115]], 0.0305, K, undefined, undefined, 0.0055), // coronha retrátil
    prism([[-0.183, 0.069], [-0.241, 0.014], [-0.254, 0.014], [-0.254, 0.069]], 0.0318, 0x101214, undefined, undefined, 0.001, 'polymer'), slab(-0.24, -0.15, 0.089, 0.095, 0.0322, 0x101214, 0, 0.0008, 'polymer'),
    slab(-0.278, -0.266, 0.0, 0.117, 0.031, K, 0, 0.003, 'rubber'), slab(-0.17, -0.142, 0.063, 0.071, 0.014, L),
    turn([[0.196, 0.018], [0.198, 0.0215], [0.208, 0.0285], [0.219, 0.0285], [0.224, 0.0235]], G, [0, bore, 0], undefined, 12), // anel delta
    turn(shield, K, [0, bore, 0], undefined, 10), // guarda-mão canelado
    turn([[0.385, 0.0235], [0.393, 0.0235], [0.394, 0.009]], G, [0, bore, 0], undefined, 10),
    turn([[0.39, 0.0088], [0.468, 0.0088], [0.47, 0.0066], [0.498, 0.0066], [0.5, 0.0082], [0.61, 0.0082]], GREY, [0, bore, 0], undefined, 10), // cano com rebaixo
    prism([[0.394, 0.079], [0.394, 0.104], [0.41, 0.14], [0.424, 0.14], [0.436, 0.104], [0.452, 0.1], [0.452, 0.079]], 0.0155, G, undefined, undefined, 0.002), // massa triangular
    slab(0.408, 0.424, 0.107, 0.122, 0.016, VOID, 0, 0), ...post(0.416, m4Sight), slab(0.43, 0.45, 0.07, 0.08, 0.009, G),
    turn([[0.6, 0.0085], [0.604, 0.0108], [0.65, 0.0112], [0.652, 0.0095], [0.644, 0.0055]], G, [0, bore, 0], undefined, 10), ...slots, // quebra-chamas
    ...guard(-0.004, 0.08, 0.018, 0.049, 0.028), ring(0.008, 0.0013, [0, 0.063, -0.424], L, [0, 0, 0], 8),
  ]);
  const mag = mesh([
    prism([[0.03, 0.042], [-0.03, 0.042], [-0.03, -0.03], [-0.0255, -0.075], [-0.017, -0.112], [0.0415, -0.124], [0.034, -0.08], [0.0305, -0.035]], 0.0215, L, undefined, undefined, 0.003),
    ...[-0.016, 0.0, 0.016].map((d) => prism([[d - 0.003, -0.012], [d + 0.003, -0.012], [d + 0.0035, -0.05], [d + 0.0125, -0.106], [d + 0.0065, -0.105], [d - 0.0025, -0.05]], 0.0236, 0x767e85, undefined, undefined, 0, 'metal')),
    prism([[-0.0195, -0.108], [0.0435, -0.121], [0.0455, -0.13], [-0.018, -0.117]], 0.0258, K, undefined, undefined, 0.0015),
    tube(0.0038, -0.022, 0.024, 0.045, PALETTE.brass, 0, 7),
  ]);
  const bolt = mesh([slab(0.062, 0.128, 0.0905, 0.1045, 0.003, ST, 0.0145, 0.0008)]);
  const handle = mesh([slab(-0.045, 0.02, 0.1125, 0.1165, 0.0105, GREY, 0, 0.0008), prism([[-0.052, 0.1115], [-0.04, 0.1115], [-0.036, 0.1175], [-0.052, 0.1175]], 0.036, GREY, undefined, undefined, 0.0015)]);
  return assemble({ body, mag, bolt, handle }, [0, bore, -0.655], [0.024, 0.102, -0.09], [[0, m4Sight, 0.012], [0, m4Sight, -0.416]]);
}
const poseM4 = autoRifle({
  id: 'm4', magRest: [0, 0.0, -0.114], port: 0, travel: 0.06, handlePulls: 0,
  magRow: [[0, -0.12, 0.012, 0.05, 0, 0], [-0.08, -0.36, 0.1, 0.35, 0, 0.35], [-0.01, -0.13, 0.02, 0.12, 0, 0.08]],
  magGrip: [-0.004, -0.045, 0.004, 0.1, 0.5, 0], boltGrip: [-0.022, 0.134, 0.062, 0.3, -0.35, -1.15],
  handL: [-0.002, 0.084, -0.305, -PI2, -1.25, 0], handR: GRIP_R,
  gunRows: [[0, 0, 0, 0, 0, 0, 0], [0.16, -0.025, 0.03, -0.05, 0.1, 0.08, -0.28], [0.32, -0.03, 0.05, -0.05, 0.14, 0.1, -0.4], [0.52, -0.025, 0.05, -0.05, 0.13, 0.1, -0.32], [0.7, -0.05, -0.02, -0.17, 0.0, 0.2, -0.14], [0.86, -0.045, -0.02, -0.15, 0.0, 0.18, -0.12], [1, 0, 0, 0, 0, 0, 0]],
});

// ---------------------------------------------------------------- Parafal
const faSight = 0.156;
function buildParafal() {
  const bore = 0.09, bar = (a, b, r = 0.0056) => { // tubo entre dois pontos [f,y]
    const df = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(df, dy);
    return cyl(r, r, l, GREY, [0, (a[1] + b[1]) / 2, -(a[0] + b[0]) / 2], [Math.atan2(dy, df), 0, 0], 8);
  };
  const vents = [], slots = [];
  for (let i = 0; i < 5; i++) vents.push(slab(0.262 + i * 0.026, 0.278 + i * 0.026, 0.094, 0.1, 0.0372, VOID, 0, 0));
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; slots.push(box(0.003, 0.003, 0.042, VOID, [Math.cos(a) * 0.0104, bore + Math.sin(a) * 0.0104, -0.757], [0, 0, a])); }
  const body = mesh([
    prism([[-0.04, 0.056], [-0.044, 0.084], [0.186, 0.084], [0.186, 0.052], [0.06, 0.046], [-0.02, 0.046]], 0.029, G, undefined, undefined, 0.0024), // caixa inferior
    beam([[-0.0152, 0.083], [0.0152, 0.083], [0.0152, 0.112], [0.0118, 0.1225], [0.006, 0.1265], [-0.006, 0.1265], [-0.0118, 0.1225], [-0.0152, 0.112]], -0.036, 0.172, GREY, 0.0028), // tampa
    beam([[-0.0162, 0.066], [0.0162, 0.066], [0.0162, 0.114], [0.012, 0.1245], [-0.012, 0.1245], [-0.0162, 0.114]], 0.168, 0.216, G, 0.0026), // bloco do cano
    slab(-0.03, 0.165, 0.089, 0.0925, 0.0318, G, 0, 0.0008), slab(-0.012, 0.06, 0.101, 0.107, 0.0312, G, 0, 0.0008), // frisos
    prism([[0.056, 0.056], [0.06, 0.028], [0.142, 0.031], [0.147, 0.058]], 0.032, G, undefined, undefined, 0.0025), // boca do carregador
    slab(0.05, 0.13, 0.0965, 0.1155, 0.002, VOID, 0.0147, 0),
    pin(-0.03, 0.068, 0.0046, 0.031), pin(0.176, 0.076, 0.0048, 0.034), pin(0.03, 0.062, 0.0024, 0.0302), pin(0.006, 0.062, 0.0024, 0.0302),
    slab(-0.012, 0.014, 0.0655, 0.071, 0.0036, L, -0.0158, 0.0008), // seletor
    prism([[-0.03, 0.122], [-0.028, 0.134], [0.012, 0.13], [0.03, 0.123]], 0.017, G, undefined, undefined, 0.002), ...peep(-0.006, faSight, 0.13), // alça de abertura
    prism([[0.012, 0.05], [-0.024, 0.05], [-0.03, 0.03], [-0.052, -0.046], [-0.046, -0.054], [-0.019, -0.056], [-0.004, 0.012]], 0.0265, K, undefined, undefined, 0.007), // punho
    slab(-0.056, -0.038, 0.05, 0.112, 0.024, G, 0, 0.003), pin(-0.05, 0.081, 0.0055, 0.032, GREY), // dobradiça da coronha
    bar([-0.05, 0.1], [-0.288, 0.086]), bar([-0.05, 0.062], [-0.115, 0.05]), bar([-0.115, 0.05], [-0.286, -0.03]), bar([-0.2, 0.0905], [-0.215, 0.004], 0.0042), // coronha rebatível vazada
    prism([[-0.284, 0.099], [-0.279, -0.04], [-0.288, -0.046], [-0.296, -0.042], [-0.299, 0.096]], 0.0205, K, undefined, undefined, 0.004, 'rubber'),
    loft([[0, 0.087, -0.214, 0.0165, 0.0225, 0.68], [0, 0.0855, -0.3, 0.0182, 0.0225, 0.68], [0, 0.088, -0.4, 0.0165, 0.0195, 0.68], [0, 0.0885, -0.412, 0.0145, 0.0175, 0.7]], K, undefined, undefined, 12), // guarda-mão fino
    ...vents, slab(0.255, 0.39, 0.0755, 0.079, 0.0376, 0x101214, 0, 0.0006, 'polymer'),
    turn([[0.405, 0.0068], [0.478, 0.0068]], GREY, [0, 0.114, 0], undefined, 8), // tubo de gás
    prism([[0.468, 0.08], [0.47, 0.124], [0.482, 0.137], [0.497, 0.137], [0.503, 0.12], [0.512, 0.1], [0.51, 0.08]], 0.0165, G, undefined, undefined, 0.002), ...post(0.489, faSight), tube(0.0062, 0.5, 0.514, 0.114, L, 0, 8),
    turn([[0.41, 0.0088], [0.52, 0.0088], [0.522, 0.0074], [0.724, 0.0074]], GREY, [0, bore, 0], undefined, 10), // cano longo e fino
    turn([[0.712, 0.0076], [0.714, 0.0112], [0.722, 0.0112], [0.724, 0.0098], [0.73, 0.0098], [0.732, 0.0112], [0.786, 0.0112], [0.79, 0.0092], [0.78, 0.0055]], G, [0, bore, 0], undefined, 10), ...slots, // quebra-chamas longo
    // alça de transporte, deitada para o lado esquerdo
    cyl(0.0022, 0.0022, 0.03, L, [-0.026, 0.114, -0.168], [0, PI2, 0.35], 6), cyl(0.0022, 0.0022, 0.03, L, [-0.026, 0.114, -0.078], [0, PI2, 0.35], 6),
    loft([[0, 0, -0.047, 0.0048, 0.0048], [0, 0, -0.03, 0.0072, 0.0072], [0, 0, 0.03, 0.0072, 0.0072], [0, 0, 0.047, 0.0048, 0.0048]], W, [-0.0395, 0.108, -0.123], undefined, 8),
    ...guard(-0.004, 0.064, 0.018, 0.048, 0.024), ring(0.0075, 0.0013, [-0.012, 0.084, -0.46], L, [0, PI2, 0], 8),
  ]);
  const mag = mesh([
    prism([[0.036, 0.035], [-0.036, 0.035], [-0.034, -0.08], [0.042, -0.092]], 0.0235, MAG, undefined, undefined, 0.003, 'metal'), // reto, 20 tiros
    ...[-0.02, 0.0, 0.02].map((d) => prism([[d - 0.0045, -0.002], [d + 0.0045, -0.002], [d + 0.0085, -0.077], [d - 0.0005, -0.0755]], 0.0258, RIB, undefined, undefined, 0, 'metal')),
    prism([[-0.037, -0.077], [0.0445, -0.09], [0.0455, -0.098], [-0.0365, -0.085]], 0.0272, G, undefined, undefined, 0.0015),
    tube(0.0055, -0.026, 0.028, 0.038, PALETTE.brass, 0, 7),
  ]);
  const bolt = mesh([slab(0.054, 0.126, 0.099, 0.1135, 0.003, ST, 0.0152, 0.0008)]);
  const handle = mesh([slab(0.182, 0.202, 0.099, 0.109, 0.006, GREY, -0.0185, 0.001), loft([[0, 0, -0.013, 0.0066, 0.0066], [0, 0, 0.006, 0.0056, 0.0056], [0, 0, 0.013, 0.004, 0.004]], G, [-0.0335, 0.104, -0.193], [0, PI2, 0], 8)]);
  return assemble({ body, mag, bolt, handle }, [0, bore, -0.795], [0.024, 0.106, -0.1], [[0, faSight, 0.006], [0, faSight, -0.489]]);
}
const poseParafal = autoRifle({
  id: 'parafal', magRest: [0, 0.02, -0.102], port: 0, travel: 0.08, handlePulls: 0,
  magRow: [[0, -0.075, -0.045, 0.5, 0, 0], [-0.07, -0.36, 0.1, 0.5, 0, 0.3], [-0.01, -0.1, -0.055, 0.45, 0, 0.06]],
  magGrip: [-0.006, -0.05, 0, 0.1, 0.5, 0], boltGrip: [-0.044, 0.106, -0.187, 0.2, 0.5, -0.5],
  handL: [-0.002, 0.085, -0.32, -PI2, -1.25, 0], handR: GRIP_R,
  gunRows: [[0, 0, 0, 0, 0, 0, 0], [0.16, -0.025, 0.03, -0.05, 0.1, 0.08, -0.3], [0.32, -0.03, 0.05, -0.05, 0.14, 0.1, -0.4], [0.54, -0.025, 0.05, -0.05, 0.13, 0.1, -0.34], [0.72, -0.03, -0.015, -0.05, 0.05, -0.02, -0.42], [0.86, -0.025, -0.015, -0.05, 0.04, -0.01, -0.38], [1, 0, 0, 0, 0, 0, 0]],
});

// ---------------------------------------------------------------- AWP
const awpSight = 0.164;
function buildAWP() {
  const bore = 0.094, flutes = [], S = awpSight;
  for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * Math.PI * 2; flutes.push(box(0.003, 0.0045, 0.27, VOID, [Math.cos(a) * 0.0108, bore + Math.sin(a) * 0.0108, -0.545], [0, 0, a], 'metal')); }
  const mount = (f) => [turn([[f - 0.009, 0.0165], [f - 0.009, 0.0195], [f + 0.009, 0.0195], [f + 0.009, 0.0165]], G, [0, S, 0], undefined, 12), prism([[f - 0.011, 0.114], [f - 0.008, S - 0.014], [f + 0.008, S - 0.014], [f + 0.011, 0.114]], 0.016, G, undefined, undefined, 0.0015), pin(f, S, 0.0028, 0.045)];
  const body = mesh([
    // coronha verde lisa com furo para o polegar
    loft([[0, 0.056, 0.05, 0.0175, 0.018, 0.66], [0, 0.0555, -0.06, 0.0205, 0.0225, 0.66], [0, 0.0555, -0.2, 0.022, 0.0225, 0.66], [0, 0.058, -0.33, 0.0205, 0.02, 0.66], [0, 0.0625, -0.375, 0.0145, 0.0125, 0.7]], O, undefined, undefined, 12),
    prism([[0.018, 0.044], [-0.032, 0.05], [-0.056, -0.05], [-0.048, -0.06], [-0.018, -0.06], [-0.006, 0.002]], 0.03, O, undefined, undefined, 0.0085), // punho
    prism([[-0.044, 0.074], [-0.044, 0.046], [-0.12, 0.044], [-0.134, 0.09], [-0.09, 0.09]], 0.0335, O, undefined, undefined, 0.008), // ponte
    prism([[-0.046, -0.036], [-0.052, -0.058], [-0.13, -0.052], [-0.13, -0.03]], 0.028, O, undefined, undefined, 0.007),
    prism([[-0.114, 0.09], [-0.122, 0.0], [-0.112, -0.046], [-0.13, -0.054], [-0.326, -0.058], [-0.326, 0.09], [-0.31, 0.098], [-0.17, 0.102]], 0.037, O, undefined, undefined, 0.0095),
    slab(-0.302, -0.165, 0.098, 0.106, 0.026, K, 0, 0.0035, 'rubber'), // apoio do rosto
    slab(-0.29, -0.16, 0.022, 0.026, 0.038, 0x3d432e, 0, 0.0008, 'paint'), pin(-0.2, 0.066, 0.005, 0.0382, K), pin(-0.27, 0.066, 0.005, 0.0382, K),
    slab(-0.336, -0.325, -0.059, 0.092, 0.036, L, 0, 0.002), slab(-0.352, -0.335, -0.06, 0.093, 0.037, K, 0, 0.005, 'rubber'), // soleira
    ...[0.08, 0.15, 0.3].map((f) => pin(f, 0.057, 0.0042, 0.0445, K)), slab(0.21, 0.35, 0.034, 0.038, 0.016, K, 0, 0.001, 'metal'), // parafusos e trilho inferior
    beam([[-0.0165, 0.072], [0.0165, 0.072], [0.0165, 0.094], [0.0125, 0.107], [0.0055, 0.1125], [-0.0055, 0.1125], [-0.0125, 0.107], [-0.0165, 0.094]], -0.045, 0.232, G, 0.0028), // ação
    slab(0.05, 0.13, 0.093, 0.107, 0.004, VOID, 0.0142, 0), slab(-0.03, 0.2, 0.111, 0.117, 0.018, G, 0, 0.0012), // janela e trilho
    turn([[0.225, 0.0165], [0.262, 0.0165], [0.275, 0.0138], [0.4, 0.0118], [0.69, 0.0106], [0.76, 0.0106]], GREY, [0, bore, 0], undefined, 12), ...flutes, // cano canelado
    turn([[0.752, 0.0108], [0.754, 0.0145], [0.77, 0.0145], [0.771, 0.0095], [0.779, 0.0095], [0.78, 0.0155], [0.796, 0.0155], [0.797, 0.0095], [0.805, 0.0095], [0.806, 0.0155], [0.822, 0.0145], [0.823, 0.006]], G, [0, bore, 0], undefined, 10), // freio de boca
    ...mount(0.012), ...mount(0.14), // luneta: ocular, tubo, torres e objetiva
    turn([[-0.088, 0.0175], [-0.088, 0.0212], [-0.066, 0.0218], [-0.064, 0.0202], [-0.048, 0.0202], [-0.046, 0.0214], [-0.034, 0.0205], [-0.014, 0.0152], [0.165, 0.0152], [0.21, 0.0262], [0.212, 0.0278], [0.262, 0.0278], [0.263, 0.0245]], K, [0, S, 0], undefined, 16, 'metal'),
    turn([[-0.0865, 0], [-0.0865, 0.0178]], LENS, [0, S, 0], undefined, 16, 'glass'), turn([[0.258, 0.0246], [0.2605, 0]], LENS, [0, S, 0], undefined, 16, 'glass'),
    turn([[-0.058, 0.0208], [-0.057, 0.0213], [-0.051, 0.0213], [-0.05, 0.0208]], GREY, [0, S, 0], undefined, 16),
    turn([[0, 0.0098], [0.008, 0.0098], [0.009, 0.0112], [0.02, 0.0112], [0.0215, 0.009], [0.0215, 0]], K, [0, S + 0.012, -0.076], [PI2, 0, 0], 10, 'metal'), // torre de elevação
    turn([[0, 0.0098], [0.008, 0.0098], [0.009, 0.0112], [0.018, 0.0112], [0.0195, 0.009], [0.0195, 0]], K, [0.012, S, -0.076], [0, -PI2, 0], 10, 'metal'), // torre lateral
    turn([[0, 0.0098], [0.012, 0.0118], [0.014, 0.0105], [0.014, 0]], K, [-0.013, S, -0.076], [0, PI2, 0], 10, 'metal'),
    ...guard(-0.004, 0.084, 0.006, 0.036, 0.03),
  ]);
  const mag = mesh([prism([[0.04, 0.04], [-0.04, 0.04], [-0.04, -0.03], [0.044, -0.034]], 0.025, G, undefined, undefined, 0.003), slab(-0.03, 0.032, -0.02, -0.006, 0.0262, GREY, 0, 0.001), prism([[-0.042, -0.027], [0.046, -0.031], [0.046, -0.038], [-0.042, -0.034]], 0.0285, K, undefined, undefined, 0.0015), tube(0.0065, -0.03, 0.034, 0.043, PALETTE.brass, 0, 8)]);
  // Ferrolho: gira em torno do próprio eixo (Z local) e corre para trás.
  const bolt = mesh([
    turn([[-0.06, 0], [-0.06, 0.0075], [-0.054, 0.0095], [-0.03, 0.0095], [-0.029, 0.0086], [0.075, 0.0086], [0.075, 0]], ST, undefined, undefined, 12),
    cyl(0.0042, 0.0036, 0.046, L, [0.028, -0.012, 0.03], [0, PI2, 0.45], 8),
    piece(new THREE.SphereGeometry(0.0095, 9, 7), K, [0.053, -0.024, 0.03], undefined, undefined, 'polymer'),
  ]);
  return assemble({ body, bolt, mag }, [0, bore, -0.835], [0.026, 0.108, -0.1], [[0, S, 0.0865], [0, S, -0.2605]], false);
}
const AWP = CONFIG.weapons.awp;
const awpMag = magRows(AWP.phases, [0, 0.03, -0.14], [0, -0.09, 0, 0, 0, 0], [-0.08, -0.36, 0.1, 0.3, 0, 0.3], [-0.01, -0.12, 0.01, 0.1, 0, 0.08]);
const awpGun = [[0, 0, 0, 0, 0, 0, 0], [0.16, -0.035, 0.02, -0.01, 0.08, 0.08, -0.26], [0.34, -0.045, 0.025, -0.01, 0.13, 0.1, -0.36], [0.52, -0.04, 0.025, -0.01, 0.11, 0.1, -0.3], [0.68, -0.09, 0.005, -0.17, 0.03, 0.1, 0.24], [0.86, -0.09, 0.005, -0.17, 0.03, 0.1, 0.22], [1, 0, 0, 0, 0, 0, 0]];
const awpHandR = [0.002, -0.007, 0.03, -0.3, 0, 0], awpHandL = [-0.002, 0.054, -0.27, -PI2, -1.25, 0];
const awpBoltGrip = [0.06, -0.018, 0.034, 0.5, 0.5, -0.9];
const BOLT = [0, 0.104, 0.02];
/** Ferrolho: up = alavanca levantada, back = puxado. a/b = instantes de abrir e fechar. */
function boltCycle(m, out, t, a, b, w) {
  const d = b - a;
  const up = smooth(a - d * 0.32, a - d * 0.02, t) * (1 - smooth(b + d * 0.02, b + d * 0.32, t));
  const back = smooth(a, a + d * 0.34, t) * (1 - smooth(b - d * 0.38, b, t));
  m.parts.bolt.position.z = BOLT[2] + back * 0.085;
  m.parts.bolt.rotation.z = up * 1.05;
  attach(m.handR, m.parts.bolt, awpBoltGrip, w);
  m.handR.position.x += 4 * w * (1 - w) * 0.03;
  out.rx += up * 0.035 + back * 0.03 - bump(b - d * 0.1, b + d * 0.3, t) * 0.02;
  out.rz += up * 0.05 + bump(a - d * 0.3, a + d * 0.1, t) * 0.03;
  out.pz += back * 0.022 - bump(b - d * 0.12, b + d * 0.25, t) * 0.012;
}
function poseAWP(m, s, out) {
  const p = m.parts, ph = AWP.phases, t = s.progress;
  setPose(m.handR, awpHandR); setPose(m.handL, awpHandL);
  p.mag.position.set(0, 0.03, -0.14); p.mag.rotation.set(0, 0, 0);
  p.bolt.position.set(BOLT[0], BOLT[1], BOLT[2]); p.bolt.rotation.set(0, 0, 0);
  if (s.action === 'reload' && t > 0) {
    place(p.mag, awpMag, t);
    addRows(out, awpGun, t);
    jolts(out, ph, t, 0.8);
    const w = holdMag(ph, t);
    attach(m.handL, p.mag, [-0.006, -0.03, 0, 0.1, 0.5, 0], w);
    m.handL.position.x -= 4 * w * (1 - w) * 0.03; m.handL.position.y -= 4 * w * (1 - w) * 0.03;
    boltCycle(m, out, t, ph.bolt, ph.bolt + 0.13, smooth(ph.bolt - 0.13, ph.bolt - 0.045, t) * (1 - smooth(ph.bolt + 0.175, ph.bolt + 0.265, t)));
  } else if (s.action === 'bolt' && t > 0) {
    const { open, close } = AWP.boltPhases;
    boltCycle(m, out, t, open, close, smooth(0.04, 0.17, t) * (1 - smooth(0.74, 0.95, t)));
    const k = smooth(0.03, 0.24, t) * (1 - smooth(0.68, 0.98, t)); // inclina para mostrar o ciclo
    out.rz += k * 0.2; out.ry += k * 0.07; out.px -= k * 0.06; out.py += k * 0.004; out.pz -= k * 0.15; out.rx += k * 0.05;
  }
  if (s.action === 'equip') { out.rx += bump(0.35, 0.9, t) * 0.04; out.rz += bump(0.3, 0.95, t) * 0.07; }
}

export const MODELS = {
  ak47: { build: buildAK, pose: poseAK, hip: { p: [0.152, -0.203, -0.365], r: [0.02, 0.06, 0] }, ads: { p: [0, -akSight, -0.235], r: [0, 0, 0] } },
  m4: { build: buildM4, pose: poseM4, hip: { p: [0.152, -0.206, -0.365], r: [0.02, 0.06, 0] }, ads: { p: [0, -m4Sight, -0.32], r: [0, 0, 0] } },
  parafal: { build: buildParafal, pose: poseParafal, hip: { p: [0.152, -0.206, -0.365], r: [0.02, 0.06, 0] }, ads: { p: [0, -faSight, -0.32], r: [0, 0, 0] } },
  awp: { build: buildAWP, pose: poseAWP, hip: { p: [0.162, -0.215, -0.38], r: [0.02, 0.06, 0] }, ads: { p: [0, -awpSight, -0.24], r: [0, 0, 0] } },
};
