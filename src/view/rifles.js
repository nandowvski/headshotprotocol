// Rifles e sniper em primeira pessoa: AK-47, M4, Parafal e AWP. Origem no punho, cano para -Z, metros.
import { CONFIG } from '../config.js';
import { PALETTE } from '../look.js';
import { buildHand } from './hands.js';
import { box, cyl, prism, mesh, point, place, setPose, attach, key, smooth, bump, cycle } from './util.js';
import * as THREE from 'three';

const { gun: G, gunLight: L, wood: W, lemon: Y } = PALETTE;
const DARK = 0x2f3546, STEEL = 0x66738c, WOOD2 = 0x9a5228, GREEN = 0x6f8f3e, GREEN2 = 0x587331, TAN = 0x4b5160;
const PI2 = Math.PI / 2;

/** Junta as partes num modelo no formato que o rig espera. */
function assemble(parts, muzzle, eject, sights) {
  const root = new THREE.Group();
  for (const k in parts) root.add(parts[k]);
  const handR = buildHand(1), handL = buildHand(-1, true);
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
const GRIP_R = [0.002, -0.004, 0.018, -0.3, 0, 0];

// ---------------------------------------------------------------- AK-47
const akSight = 0.152;
function buildAK() {
  const body = mesh([
    prism([[-0.035, 0.052], [-0.035, 0.1], [0.235, 0.1], [0.235, 0.05], [0.1, 0.046]], 0.036, G), // caixa
    prism([[-0.032, 0.1], [-0.028, 0.118], [-0.01, 0.126], [0.2, 0.126], [0.212, 0.1]], 0.032, STEEL, undefined, undefined, 0.007), // tampa
    prism([[0.19, 0.1], [0.19, 0.138], [0.225, 0.138], [0.245, 0.118], [0.245, 0.1]], 0.03, G), // bloco da alça
    box(0.0055, 0.016, 0.01, DARK, [-0.0115, akSight - 0.007, -0.2]), box(0.0055, 0.016, 0.01, DARK, [0.0115, akSight - 0.007, -0.2]), // alça de mira
    prism([[0.012, 0.052], [-0.024, 0.052], [-0.052, -0.05], [-0.018, -0.058]], 0.03, WOOD2, undefined, undefined, 0.006), // punho
    prism([[-0.03, 0.1], [-0.03, 0.056], [-0.13, 0.03], [-0.3, -0.045], [-0.305, 0.07]], 0.036, W, undefined, undefined, 0.008), // coronha
    prism([[-0.302, 0.072], [-0.3, -0.047], [-0.312, -0.047], [-0.316, 0.072]], 0.037, STEEL),
    prism([[0.24, 0.055], [0.235, 0.098], [0.405, 0.098], [0.4, 0.062], [0.33, 0.05]], 0.046, W, undefined, undefined, 0.009), // guarda-mão
    prism([[0.247, 0.102], [0.247, 0.13], [0.385, 0.128], [0.385, 0.102]], 0.036, W, undefined, undefined, 0.008),
    box(0.04, 0.05, 0.012, G, [0, 0.085, -0.408]), // anel
    cyl(0.0095, 0.0095, 0.08, STEEL, [0, 0.115, -0.445]), // tubo de gás
    prism([[0.462, 0.078], [0.452, 0.124], [0.474, 0.128], [0.492, 0.078]], 0.022, G),
    cyl(0.0085, 0.0085, 0.2, STEEL, [0, 0.085, -0.5]), // cano
    prism([[0.52, 0.075], [0.528, 0.134], [0.548, 0.134], [0.556, 0.075]], 0.02, G), // massa de mira alta
    box(0.0048, 0.022, 0.005, Y, [0, akSight - 0.011, -0.538]),
    box(0.0035, 0.02, 0.013, G, [-0.012, akSight - 0.0145, -0.538]), box(0.0035, 0.02, 0.013, G, [0.012, akSight - 0.0145, -0.538]),
    prism([[0.59, 0.073], [0.59, 0.097], [0.618, 0.09], [0.63, 0.073]], 0.024, G), // quebra-chamas cortado
    box(0.008, 0.005, 0.07, G, [0, 0.022, -0.052]), box(0.008, 0.03, 0.005, G, [0, 0.036, -0.088]), box(0.006, 0.022, 0.006, DARK, [0, 0.038, -0.035], [0.25, 0, 0]),
    box(0.004, 0.012, 0.075, STEEL, [0.0195, 0.083, -0.03], [0.12, 0, 0]), // seletor
  ]);
  const mag = mesh([
    prism([[0.036, 0.03], [-0.03, 0.03], [-0.029, -0.03], [-0.017, -0.085], [0.012, -0.142], [0.07, -0.116], [0.047, -0.07], [0.038, -0.025]], 0.026, 0xc4622f, undefined, undefined, 0.005),
    prism([[0.01, 0.0], [0.004, 0.0], [0.006, -0.04], [0.018, -0.082], [0.04, -0.12], [0.046, -0.117], [0.025, -0.08], [0.013, -0.04]], 0.031, 0x9c4822, undefined, undefined, 0.002),
    prism([[0.008, -0.14], [0.072, -0.11], [0.077, -0.119], [0.012, -0.151]], 0.031, G),
  ]);
  const bolt = mesh([box(0.012, 0.018, 0.1, L, [0.0125, 0.106, -0.12]), cyl(0.0055, 0.0055, 0.034, L, [0.034, 0.104, -0.155], [0, PI2, 0], 6)]);
  return assemble({ body, mag, bolt }, [0, 0.085, -0.64], [0.022, 0.108, -0.12], [[0, akSight, -0.2], [0, akSight, -0.538]]);
}
const poseAK = autoRifle({
  id: 'ak47', magRest: [0, 0.03, -0.135], port: 0, travel: 0.075,
  magRow: [[0, -0.07, -0.05, 0.55, 0, 0], [-0.07, -0.36, 0.1, 0.5, 0, 0.3], [-0.01, -0.1, -0.06, 0.5, 0, 0.05]],
  magGrip: [-0.006, -0.075, -0.012, 0.3, 0.5, 0], boltGrip: [0.045, 0.122, -0.135, 0.4, -0.5, -1.35],
  handL: [-0.004, 0.056, -0.325, -PI2, -1.25, 0], handR: GRIP_R,
  gunRows: [[0, 0, 0, 0, 0, 0, 0], [0.16, -0.025, 0.02, -0.01, 0.11, 0.08, -0.3], [0.32, -0.03, 0.025, -0.01, 0.17, 0.1, -0.38], [0.52, -0.025, 0.025, -0.01, 0.15, 0.1, -0.32], [0.7, -0.03, -0.015, -0.05, 0.05, 0.14, 0.6], [0.85, -0.025, -0.015, -0.05, 0.04, 0.12, 0.54], [1, 0, 0, 0, 0, 0, 0]],
});

// ---------------------------------------------------------------- M4
const m4Sight = 0.158;
function buildM4() {
  const rib = [];
  for (let i = 0; i < 6; i++) rib.push(cyl(0.0285, 0.0285, 0.012, DARK, [0, 0.088, -0.232 - i * 0.027], undefined, 8));
  const body = mesh([
    prism([[-0.03, 0.05], [-0.036, 0.075], [-0.03, 0.09], [0.185, 0.09], [0.185, 0.045], [0.075, 0.045], [0.06, 0.05]], 0.034, G), // caixa inferior
    prism([[0.078, 0.05], [0.078, -0.005], [0.148, 0.002], [0.152, 0.05]], 0.034, G), // alojamento do carregador
    prism([[-0.034, 0.09], [-0.034, 0.112], [0.0, 0.118], [0.2, 0.118], [0.2, 0.09]], 0.036, TAN), // caixa superior
    prism([[-0.02, 0.118], [-0.01, 0.13], [0.185, 0.13], [0.19, 0.118]], 0.022, DARK), // trilho
    prism([[-0.012, 0.13], [-0.004, 0.146], [0.05, 0.146], [0.056, 0.13]], 0.024, G), // base da alça
    box(0.005, 0.018, 0.012, G, [-0.0105, m4Sight - 0.007, -0.012]), box(0.005, 0.018, 0.012, G, [0.0105, m4Sight - 0.007, -0.012]),
    prism([[0.012, 0.05], [-0.022, 0.05], [-0.05, -0.05], [-0.014, -0.058]], 0.03, DARK, undefined, undefined, 0.006),
    cyl(0.0145, 0.0145, 0.18, STEEL, [0, 0.092, 0.12], undefined, 8), // tubo da coronha
    prism([[-0.12, 0.112], [-0.12, 0.072], [-0.18, 0.062], [-0.245, 0.0], [-0.268, 0.0], [-0.268, 0.114]], 0.034, DARK, undefined, undefined, 0.006), // coronha retrátil
    box(0.036, 0.008, 0.05, G, [0, 0.066, 0.155]),
    cyl(0.025, 0.025, 0.175, G, [0, 0.088, -0.295], undefined, 8), ...rib,
    cyl(0.03, 0.03, 0.012, STEEL, [0, 0.088, -0.206], undefined, 10),
    cyl(0.0085, 0.0085, 0.21, STEEL, [0, 0.088, -0.48]),
    prism([[0.392, 0.082], [0.408, 0.14], [0.424, 0.14], [0.446, 0.082]], 0.018, G), // massa triangular
    box(0.0048, 0.022, 0.005, Y, [0, m4Sight - 0.011, -0.416]),
    box(0.0035, 0.02, 0.013, G, [-0.012, m4Sight - 0.0145, -0.416]), box(0.0035, 0.02, 0.013, G, [0.012, m4Sight - 0.0145, -0.416]),
    cyl(0.013, 0.0125, 0.045, G, [0, 0.088, -0.585], undefined, 7),
    box(0.008, 0.005, 0.066, G, [0, 0.02, -0.048]), box(0.006, 0.022, 0.006, STEEL, [0, 0.036, -0.032], [0.25, 0, 0]),
    box(0.004, 0.008, 0.03, L, [-0.0185, 0.066, -0.0]), // seletor
  ]);
  const mag = mesh([
    prism([[0.03, 0.04], [-0.03, 0.04], [-0.029, -0.045], [-0.018, -0.108], [0.042, -0.118], [0.034, -0.05]], 0.022, L, undefined, undefined, 0.004),
    prism([[0.004, 0.0], [-0.004, 0.0], [-0.003, -0.05], [0.008, -0.105], [0.016, -0.106], [0.006, -0.05]], 0.026, STEEL, undefined, undefined, 0.002),
    prism([[-0.022, -0.106], [0.045, -0.117], [0.047, -0.129], [-0.02, -0.118]], 0.027, DARK),
  ]);
  const bolt = mesh([box(0.006, 0.017, 0.062, L, [0.0165, 0.102, -0.09])]);
  const handle = mesh([box(0.012, 0.006, 0.05, STEEL, [0, 0.121, 0.025]), box(0.036, 0.007, 0.011, STEEL, [0, 0.121, 0.045])]);
  return assemble({ body, mag, bolt, handle }, [0, 0.088, -0.615], [0.024, 0.102, -0.09], [[0, m4Sight, -0.012], [0, m4Sight, -0.416]]);
}
const poseM4 = autoRifle({
  id: 'm4', magRest: [0, 0.0, -0.114], port: 0, travel: 0.06, handlePulls: 0,
  magRow: [[0, -0.12, 0.012, 0.05, 0, 0], [-0.08, -0.36, 0.1, 0.35, 0, 0.35], [-0.01, -0.13, 0.02, 0.12, 0, 0.08]],
  magGrip: [-0.004, -0.045, 0.004, 0.1, 0.5, 0], boltGrip: [-0.022, 0.142, 0.064, 0.3, -0.35, -1.15],
  handL: [-0.004, 0.062, -0.3, -PI2, -1.25, 0], handR: GRIP_R,
  gunRows: [[0, 0, 0, 0, 0, 0, 0], [0.16, -0.025, 0.03, -0.05, 0.1, 0.08, -0.28], [0.32, -0.03, 0.05, -0.05, 0.14, 0.1, -0.4], [0.52, -0.025, 0.05, -0.05, 0.13, 0.1, -0.32], [0.7, -0.05, -0.02, -0.17, 0.0, 0.2, -0.14], [0.86, -0.045, -0.02, -0.15, 0.0, 0.18, -0.12], [1, 0, 0, 0, 0, 0, 0]],
});

// ---------------------------------------------------------------- Parafal
const faSight = 0.156;
function buildParafal() {
  const bar = (a, b, r = 0.0075) => { // tubo entre dois pontos [f,y]
    const df = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(df, dy);
    return cyl(r, r, l, STEEL, [0, (a[1] + b[1]) / 2, -(a[0] + b[0]) / 2], [Math.atan2(dy, df), 0, 0], 6);
  };
  const vents = [];
  for (let i = 0; i < 4; i++) vents.push(box(0.043, 0.01, 0.02, DARK, [0, 0.094, -0.262 - i * 0.034]));
  const body = mesh([
    prism([[-0.036, 0.05], [-0.036, 0.086], [0.19, 0.086], [0.19, 0.046], [0.05, 0.044]], 0.036, G),
    prism([[-0.036, 0.086], [-0.03, 0.118], [0.03, 0.127], [0.205, 0.127], [0.21, 0.086]], 0.034, 0x434b5c), // caixa FAL, alta e reta
    prism([[0.058, 0.052], [0.062, 0.028], [0.142, 0.03], [0.146, 0.052]], 0.038, G),
    prism([[-0.022, 0.12], [-0.018, 0.142], [0.006, 0.142], [0.014, 0.124]], 0.024, DARK), // alça
    box(0.005, 0.018, 0.012, DARK, [-0.0105, faSight - 0.007, 0.006]), box(0.005, 0.018, 0.012, DARK, [0.0105, faSight - 0.007, 0.006]),
    prism([[0.012, 0.05], [-0.022, 0.05], [-0.05, -0.052], [-0.014, -0.06]], 0.031, DARK, undefined, undefined, 0.006),
    bar([-0.03, 0.098], [-0.29, 0.082]), bar([-0.03, 0.06], [-0.1, 0.05]), bar([-0.1, 0.05], [-0.285, -0.035]), // coronha rebatível vazada
    prism([[-0.283, 0.095], [-0.278, -0.045], [-0.295, -0.05], [-0.3, 0.095]], 0.022, DARK, undefined, undefined, 0.005),
    box(0.03, 0.055, 0.016, STEEL, [0, 0.082, 0.04]),
    prism([[0.21, 0.066], [0.212, 0.112], [0.405, 0.106], [0.405, 0.074]], 0.04, DARK, undefined, undefined, 0.009), // guarda-mão fino
    ...vents,
    cyl(0.0075, 0.0075, 0.1, STEEL, [0, 0.112, -0.44]), // tubo de gás
    box(0.02, 0.044, 0.022, G, [0, 0.1, -0.485]),
    cyl(0.008, 0.008, 0.3, STEEL, [0, 0.086, -0.55]), // cano longo e fino
    prism([[0.478, 0.12], [0.482, 0.14], [0.496, 0.14], [0.5, 0.12]], 0.014, G),
    box(0.0048, 0.022, 0.005, Y, [0, faSight - 0.011, -0.489]),
    box(0.0035, 0.02, 0.013, G, [-0.012, faSight - 0.0145, -0.489]), box(0.0035, 0.02, 0.013, G, [0.012, faSight - 0.0145, -0.489]),
    cyl(0.0125, 0.0125, 0.075, G, [0, 0.086, -0.725], undefined, 8), cyl(0.0145, 0.0145, 0.01, STEEL, [0, 0.086, -0.7], undefined, 8),
    // alça de transporte, deitada para o lado esquerdo
    cyl(0.004, 0.004, 0.045, L, [-0.032, 0.118, -0.165], [0, PI2, 0.2], 6), cyl(0.008, 0.008, 0.09, W, [-0.055, 0.112, -0.125], undefined, 7),
    cyl(0.004, 0.004, 0.045, L, [-0.032, 0.118, -0.085], [0, PI2, 0.2], 6),
    box(0.008, 0.005, 0.07, G, [0, 0.02, -0.048]), box(0.006, 0.022, 0.006, STEEL, [0, 0.036, -0.032], [0.25, 0, 0]),
  ]);
  const mag = mesh([
    prism([[0.036, 0.035], [-0.036, 0.035], [-0.033, -0.078], [0.043, -0.09]], 0.027, STEEL, undefined, undefined, 0.004), // reto, 20 tiros
    prism([[0.012, 0.0], [0.004, 0.0], [0.008, -0.08], [0.016, -0.081]], 0.031, G, undefined, undefined, 0.002), prism([[-0.012, 0.0], [-0.02, 0.0], [-0.017, -0.077], [-0.009, -0.078]], 0.031, G, undefined, undefined, 0.002),
    prism([[-0.036, -0.076], [0.046, -0.089], [0.047, -0.1], [-0.035, -0.087]], 0.032, DARK),
  ]);
  const bolt = mesh([box(0.006, 0.018, 0.075, L, [0.0155, 0.106, -0.1])]);
  const handle = mesh([box(0.008, 0.012, 0.02, STEEL, [-0.02, 0.104, -0.195]), cyl(0.0075, 0.0075, 0.026, L, [-0.034, 0.104, -0.195], [0, PI2, 0], 7)]);
  return assemble({ body, mag, bolt, handle }, [0, 0.086, -0.77], [0.024, 0.106, -0.1], [[0, faSight, 0.006], [0, faSight, -0.489]]);
}
const poseParafal = autoRifle({
  id: 'parafal', magRest: [0, 0.02, -0.102], port: 0, travel: 0.08, handlePulls: 0,
  magRow: [[0, -0.075, -0.045, 0.5, 0, 0], [-0.07, -0.36, 0.1, 0.5, 0, 0.3], [-0.01, -0.1, -0.055, 0.45, 0, 0.06]],
  magGrip: [-0.006, -0.05, 0, 0.1, 0.5, 0], boltGrip: [-0.044, 0.106, -0.187, 0.2, 0.5, -0.5],
  handL: [-0.004, 0.068, -0.315, -PI2, -1.25, 0], handR: GRIP_R,
  gunRows: [[0, 0, 0, 0, 0, 0, 0], [0.16, -0.025, 0.03, -0.05, 0.1, 0.08, -0.3], [0.32, -0.03, 0.05, -0.05, 0.14, 0.1, -0.4], [0.54, -0.025, 0.05, -0.05, 0.13, 0.1, -0.34], [0.72, -0.03, -0.015, -0.05, 0.05, -0.02, -0.42], [0.86, -0.025, -0.015, -0.05, 0.04, -0.01, -0.38], [1, 0, 0, 0, 0, 0, 0]],
});

// ---------------------------------------------------------------- AWP
const awpSight = 0.164;
function buildAWP() {
  const body = mesh([
    // coronha verde com furo para o polegar: contorno em três blocos
    prism([[-0.05, 0.075], [-0.05, 0.04], [0.33, 0.03], [0.34, 0.055], [0.33, 0.078]], 0.046, GREEN, undefined, undefined, 0.01),
    prism([[0.02, 0.046], [-0.03, 0.05], [-0.056, -0.055], [-0.014, -0.064]], 0.036, GREEN, undefined, undefined, 0.009),
    prism([[-0.045, 0.078], [-0.045, 0.046], [-0.12, 0.05], [-0.13, 0.095], [-0.09, 0.098]], 0.04, GREEN, undefined, undefined, 0.009),
    prism([[-0.05, -0.036], [-0.054, -0.062], [-0.13, -0.05], [-0.13, -0.02]], 0.034, GREEN2, undefined, undefined, 0.008),
    prism([[-0.115, 0.1], [-0.115, -0.05], [-0.33, -0.06], [-0.33, 0.092], [-0.22, 0.108]], 0.042, GREEN, undefined, undefined, 0.01),
    prism([[-0.328, 0.094], [-0.328, -0.062], [-0.348, -0.062], [-0.348, 0.094]], 0.042, DARK, undefined, undefined, 0.006),
    prism([[-0.04, 0.076], [-0.04, 0.1], [0.01, 0.108], [0.22, 0.108], [0.235, 0.076]], 0.036, G, undefined, undefined, 0.008), // ação
    cyl(0.0135, 0.016, 0.36, STEEL, [0, 0.092, -0.4], undefined, 8), cyl(0.0115, 0.0135, 0.18, STEEL, [0, 0.092, -0.66], undefined, 8), // cano
    box(0.036, 0.026, 0.026, G, [0, 0.092, -0.752]), box(0.038, 0.02, 0.012, DARK, [0, 0.092, -0.778]), box(0.032, 0.026, 0.018, G, [0, 0.092, -0.796]), // freio de boca
    box(0.024, 0.056, 0.018, DARK, [0, 0.135, -0.02]), box(0.024, 0.056, 0.018, DARK, [0, 0.135, -0.15]), // suportes
    cyl(0.0165, 0.0165, 0.2, G, [0, awpSight, -0.085], undefined, 12), // luneta grande
    cyl(0.031, 0.0165, 0.045, G, [0, awpSight, -0.205], undefined, 12), cyl(0.031, 0.031, 0.05, DARK, [0, awpSight, -0.252], undefined, 12),
    cyl(0.0265, 0.0265, 0.004, PALETTE.sky, [0, awpSight, -0.2785], undefined, 12),
    cyl(0.0165, 0.026, 0.03, G, [0, awpSight, 0.03], undefined, 12), cyl(0.026, 0.026, 0.035, DARK, [0, awpSight, 0.062], undefined, 12),
    cyl(0.021, 0.021, 0.004, PALETTE.sky, [0, awpSight, 0.0805], undefined, 12),
    cyl(0.011, 0.011, 0.022, L, [0, awpSight + 0.022, -0.085], [PI2, 0, 0], 7), cyl(0.011, 0.011, 0.02, L, [0.022, awpSight, -0.085], [0, PI2, 0], 8),
    box(0.008, 0.005, 0.07, G, [0, 0.014, -0.052]), box(0.006, 0.02, 0.006, STEEL, [0, 0.03, -0.036], [0.25, 0, 0]),
    box(0.012, 0.012, 0.17, DARK, [-0.014, 0.026, -0.25]), box(0.012, 0.012, 0.17, DARK, [0.014, 0.026, -0.25]), // bipé recolhido
  ]);
  const mag = mesh([prism([[0.04, 0.04], [-0.04, 0.04], [-0.04, -0.03], [0.045, -0.034]], 0.03, DARK, undefined, undefined, 0.005), prism([[-0.043, -0.026], [0.048, -0.031], [0.048, -0.041], [-0.043, -0.036]], 0.034, STEEL)]);
  // Ferrolho: gira em torno do próprio eixo (Z local) e corre para trás.
  const bolt = mesh([
    cyl(0.011, 0.011, 0.13, L, [0, 0, -0.01], undefined, 8),
    cyl(0.0055, 0.0055, 0.05, L, [0.03, -0.012, 0.03], [0, PI2, 0.45], 6),
    piece12([0.056, -0.025, 0.03]),
  ]);
  return assemble({ body, bolt, mag }, [0, 0.092, -0.815], [0.026, 0.108, -0.1], [[0, awpSight, 0.08], [0, awpSight, -0.28]]);
}
function piece12(p) { return box(0.022, 0.022, 0.022, DARK, p, [0.6, 0.6, 0.3]); }
const AWP = CONFIG.weapons.awp;
const awpMag = magRows(AWP.phases, [0, 0.03, -0.14], [0, -0.09, 0, 0, 0, 0], [-0.08, -0.36, 0.1, 0.3, 0, 0.3], [-0.01, -0.12, 0.01, 0.1, 0, 0.08]);
const awpGun = [[0, 0, 0, 0, 0, 0, 0], [0.16, -0.035, 0.02, -0.01, 0.08, 0.08, -0.26], [0.34, -0.045, 0.025, -0.01, 0.13, 0.1, -0.36], [0.52, -0.04, 0.025, -0.01, 0.11, 0.1, -0.3], [0.68, -0.09, 0.005, -0.17, 0.03, 0.1, 0.24], [0.86, -0.09, 0.005, -0.17, 0.03, 0.1, 0.22], [1, 0, 0, 0, 0, 0, 0]];
const awpHandR = [0.002, -0.006, 0.02, -0.3, 0, 0], awpHandL = [-0.004, 0.034, -0.27, -PI2, -1.25, 0];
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
  ak47: { build: buildAK, pose: poseAK, hip: { p: [0.155, -0.2, -0.33], r: [0.02, 0.06, 0] }, ads: { p: [0, -akSight, -0.2], r: [0, 0, 0] } },
  m4: { build: buildM4, pose: poseM4, hip: { p: [0.155, -0.203, -0.33], r: [0.02, 0.06, 0] }, ads: { p: [0, -m4Sight, -0.3], r: [0, 0, 0] } },
  parafal: { build: buildParafal, pose: poseParafal, hip: { p: [0.155, -0.203, -0.33], r: [0.02, 0.06, 0] }, ads: { p: [0, -faSight, -0.31], r: [0, 0, 0] } },
  awp: { build: buildAWP, pose: poseAWP, hip: { p: [0.165, -0.212, -0.35], r: [0.02, 0.06, 0] }, ads: { p: [0, -awpSight, -0.24], r: [0, 0, 0] } },
};
