// Síntese de todos os sons do jogo em JavaScript puro: nenhum arquivo externo.
// Cada receita é um gerador: o `yield` entre camadas deixa a síntese ser espalhada no tempo, sem travar a tela.
import { CONFIG } from './config.js';

export const RATE = 44100;
const TAU = Math.PI * 2;

// Aleatório determinístico: os sons saem iguais em toda máquina (e nos testes).
function random(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// Uma "fita" onde as camadas são somadas. Tempos em segundos, frequências em Hz.
class Tape {
  constructor(seconds, channels, seed) {
    this.n = Math.ceil(seconds * RATE);
    this.ch = Array.from({ length: channels }, () => new Float32Array(this.n));
    this.rnd = random(seed);
  }
  // Ruído filtrado, ataque linear `a` e queda exponencial `d`; o filtro desliza de f0 para f1 com constante fd.
  noise({ at = 0, a = 0.0004, d, g = 1, type = 'lp', f0, f1 = f0, fd = d, q = 0.7, ch }) {
    const rnd = this.rnd, start = Math.floor(at * RATE), len = Math.min(this.n - start, Math.ceil((a + d * 7) * RATE));
    const na = Math.max(1, a * RATE), fall = Math.exp(-1 / (d * RATE)), k = 1 / q, slide = Math.exp(-32 / (fd * RATE));
    const mode = type === 'lp' ? 0 : type === 'hp' ? 1 : 2;
    for (let c = 0; c < this.ch.length; c++) {
      if (ch !== undefined && ch !== c) continue;
      const out = this.ch[c];
      let ic1 = 0, ic2 = 0, env = 1, mix = 1, a1 = 0, a2 = 0, a3 = 0;
      for (let i = 0; i < len; i++) {
        if ((i & 31) === 0) {
          const w = Math.tan(Math.PI * Math.min((f1 + (f0 - f1) * mix) / RATE, 0.45));
          a1 = 1 / (1 + w * (w + k)); a2 = w * a1; a3 = w * a2; mix *= slide;
        }
        const x = rnd() * 2 - 1, v3 = x - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
        ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
        const e = i < na ? i / na : (env *= fall);
        out[start + i] += g * e * (mode === 0 ? v2 : mode === 1 ? x - k * v1 - v2 : k * v1);
      }
    }
  }
  // Senoide com queda (ou subida) de tom. `drive` engorda com harmônicos.
  tone({ at = 0, a = 0.0006, d, g = 1, f0, f1 = f0, fd = 0.03, drive = 0 }) {
    const start = Math.floor(at * RATE), len = Math.min(this.n - start, Math.ceil((a + d * 7) * RATE));
    const na = Math.max(1, a * RATE), fall = Math.exp(-1 / (d * RATE)), slide = Math.exp(-1 / (fd * RATE));
    let ph = 0, env = 1, mix = 1;
    const norm = drive ? 1 / Math.tanh(drive) : 1;
    for (let i = 0; i < len; i++) {
      ph += (f1 + (f0 - f1) * mix) * TAU / RATE; mix *= slide;
      let s = Math.sin(ph);
      if (drive) s = Math.tanh(s * drive) * norm;
      s *= g * (i < na ? i / na : (env *= fall));
      for (const out of this.ch) out[start + i] += s;
    }
  }
  // Modos ressonantes (metal, madeira, sino): senoides amortecidas a partir de uma batida.
  modes({ at = 0, g = 1, f, d, tilt = 0.7 }) {
    const start = Math.floor(at * RATE);
    f.forEach((freq, k) => {
      const dec = Array.isArray(d) ? d[k] : d / (1 + k * 0.5), r = Math.exp(-1 / (dec * RATE)), w = TAU * freq / RATE;
      const b = 2 * r * Math.cos(w), r2 = r * r, len = Math.min(this.n - start, Math.ceil(dec * 7 * RATE));
      let y1 = 0, y2 = -g * tilt ** k * Math.sin(w) / r;
      for (let i = 0; i < len; i++) { const y = b * y1 - r2 * y2; y2 = y1; y1 = y; for (const out of this.ch) out[start + i] += y; }
    });
  }
  // Raspada: ruído em banda com volume em forma de sino; `teeth` faz a catraca do ferrolho.
  scrape({ at = 0, dur, g = 1, f0, f1 = f0, q = 1.4, teeth = 0, peak = 0.5 }) {
    const rnd = this.rnd, start = Math.floor(at * RATE), len = Math.min(this.n - start, Math.floor(dur * RATE));
    for (const out of this.ch) {
      let ic1 = 0, ic2 = 0, a1 = 0, a2 = 0, a3 = 0; const k = 1 / q;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        if ((i & 31) === 0) {
          const w = Math.tan(Math.PI * Math.min((f0 + (f1 - f0) * t) / RATE, 0.45));
          a1 = 1 / (1 + w * (w + k)); a2 = w * a1; a3 = w * a2;
        }
        const x = rnd() * 2 - 1, v3 = x - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
        ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
        const u = t < peak ? t / peak : (1 - t) / (1 - peak), e = u * u * (3 - 2 * u);
        const tooth = teeth ? 0.35 + 0.65 * (1 - ((t * teeth) % 1)) ** 2 : 1;
        out[start + i] += g * e * tooth * k * v1;
      }
    }
  }
  // Clique mecânico: estalo de ruído + modos do metal. É a peça básica de tudo que é ferragem.
  click(at, g, freq, size = 1) {
    this.noise({ at, d: 0.0035 * size, g: g * 0.9, type: 'bp', f0: freq * 1.5, q: 0.8 });
    this.modes({ at, g: g * 0.5, f: [freq, freq * 1.63, freq * 2.41, freq * 3.7], d: 0.013 * size });
    this.tone({ at, d: 0.007 * size, g: g * 0.55, f0: freq * 0.28, f1: freq * 0.16, fd: 0.01 });
  }
  cloth(at, dur, g) { this.scrape({ at, dur, g, f0: 900, f1: 2100, q: 0.6, peak: 0.4 }); }
  drive(k) { for (const c of this.ch) for (let i = 0; i < c.length; i++) c[i] = Math.tanh(c[i] * k); }
  punch(tau, floor) {
    const fall = Math.exp(-1 / (tau * RATE));
    for (const c of this.ch) { let e = 1 - floor; for (let i = 0; i < c.length; i++) { c[i] *= floor + e; e *= fall; } }
  }
  // Fecha: tira o nível contínuo, acerta o pico e começa/termina exatamente em zero.
  finish(peak, fade = 0.02) {
    let top = 1e-9;
    for (const c of this.ch) {
      let x1 = 0, y = 0;
      for (let i = 0; i < c.length; i++) { const x = c[i]; y = 0.9965 * (y + x - x1); x1 = x; c[i] = y; }
      const nf = Math.min(c.length, Math.floor(fade * RATE));
      for (let i = 0; i < nf; i++) c[c.length - 1 - i] *= i / nf;
      for (let i = 0; i < 8; i++) c[i] *= i / 8;
      let sum = 0; for (let i = 0; i < c.length; i++) sum += c[i];
      // resto de nível contínuo sai numa janela suave, sem criar degrau nas pontas
      const m = sum / c.length * 1.5, n = c.length - 1;
      for (let i = 0; i <= n; i++) { const u = i / n; c[i] -= m * 4 * u * (1 - u); if (Math.abs(c[i]) > top) top = Math.abs(c[i]); }
    }
    for (const c of this.ch) for (let i = 0; i < c.length; i++) c[i] *= peak / top;
    return this.ch;
  }
}

// ---------- Tiros: estalo + pancada grave que cai de tom + rajada de ruído + corpo ("latido") + mecânica ----------
const GUNS = {
  ak47: { peak: 0.92, len: 0.42, drive: 1.9, crack: [2600, 0.004, 1.0], thump: [185, 58, 0.075, 1.0], blast: [6000, 650, 0.055, 1.5], bark: [[820, 2.6, 0.05, 2.6], [1450, 3, 0.03, 1.2]], mech: [0.052, 0.3, 2100],
    tail: { len: 1.0, f0: 2600, f1: 380, d: 0.17, taps: [0.05, 0.11, 0.19] } },
  m4: { peak: 0.92, len: 0.34, drive: 1.7, crack: [4800, 0.006, 1.7], thump: [240, 95, 0.036, 0.75], blast: [12000, 2200, 0.032, 1.3], bark: [[2700, 2, 0.026, 1.7], [4300, 3, 0.02, 0.8]], mech: [0.036, 0.32, 3300],
    tail: { len: 0.8, f0: 4600, f1: 750, d: 0.12, taps: [0.035, 0.085] } },
  parafal: { peak: 0.95, len: 0.55, drive: 2.3, crack: [2000, 0.006, 0.9], thump: [135, 43, 0.13, 1.7], blast: [4200, 330, 0.09, 1.7], bark: [[430, 1.7, 0.08, 2.4], [980, 2.5, 0.035, 0.9]], mech: [0.072, 0.34, 1500],
    tail: { len: 1.3, f0: 1700, f1: 210, d: 0.26, taps: [0.07, 0.15, 0.27] } },
  r9: { peak: 0.9, len: 0.28, drive: 1.4, crack: [3600, 0.004, 1.3], thump: [330, 150, 0.024, 0.8], blast: [8500, 2600, 0.021, 1.2], bark: [[1750, 2.6, 0.022, 1.9]], mech: [0.03, 0.26, 3900],
    tail: { len: 0.55, f0: 3400, f1: 900, d: 0.075, taps: [0.03, 0.07] } },
  deagle: { peak: 0.96, len: 0.55, drive: 2.5, crack: [2400, 0.008, 1.5], thump: [165, 47, 0.12, 1.7], blast: [9000, 420, 0.075, 2.1], bark: [[620, 1.6, 0.06, 2.0], [1900, 2, 0.03, 1.1]], mech: [0.068, 0.36, 1750],
    tail: { len: 1.25, f0: 2900, f1: 260, d: 0.23, taps: [0.045, 0.13, 0.24] } },
  python: { peak: 0.95, len: 0.62, drive: 2.0, crack: [3000, 0.007, 1.6], thump: [215, 66, 0.095, 1.5], blast: [7000, 800, 0.06, 1.8], bark: [[1120, 3.4, 0.055, 2.5]], ring: [[2210, 3140, 4580, 6100], [0.15, 0.11, 0.075, 0.04], 0.3],
    tail: { len: 1.2, f0: 2300, f1: 480, d: 0.2, taps: [0.06, 0.16, 0.25] } },
  awp: { peak: 0.98, len: 0.85, drive: 2.9, crack: [3000, 0.012, 2.0], thump: [120, 33, 0.21, 2.1], blast: [8500, 230, 0.13, 2.5], bark: [[330, 1.3, 0.12, 2.3], [1250, 1.6, 0.045, 1.3]], slap: 0.085,
    tail: { len: 2.5, f0: 2100, f1: 150, d: 0.52, taps: [0.09, 0.2, 0.34, 0.52] } },
};
function* shotDry(t, g, v) {
  const k = 1 + (v - 1.5) * 0.025, [ch, cd, cg] = g.crack, [f0, f1, td, tg] = g.thump, [b0, b1, bd, bg] = g.blast;
  t.noise({ d: cd, a: 0.0001, g: cg, type: 'hp', f0: ch * k });
  t.tone({ d: 0.004, a: 0.0002, g: cg * 0.6, f0: 1500 * k, f1: 260, fd: 0.0025 });
  t.tone({ d: td, g: tg, f0: f0 * k, f1: f1 * k, fd: 0.028, drive: 1.6 });
  yield;
  t.noise({ d: bd, a: 0.0008, g: bg, f0: b0 * k, f1: b1, fd: bd * 0.8 });
  yield;
  for (const [f, q, d, a] of g.bark) t.noise({ d, a: 0.001, g: a, type: 'bp', f0: f * k * 1.15, f1: f * k * 0.85, q });
  if (g.slap) t.noise({ at: g.slap, a: 0.004, d: 0.05, g: bg * 0.4, f0: 2400, f1: 300 });
  t.drive(g.drive);
  t.punch(td * 0.75, 0.3); // depois da saturação, devolve o ataque: sem isto a rajada vira uma parede de som
  yield;
  if (g.mech) { const [at, a, f] = g.mech; t.click(at * k, a * 0.6, f * k, 1.1); t.click(at * k + 0.022, a * 0.4, f * 1.25 * k); }
  if (g.ring) t.modes({ at: 0.004, g: g.ring[2], f: g.ring[0].map((f) => f * k), d: g.ring[1] });
  return t.finish(g.peak, 0.05);
}
// Cauda ao ar livre: rebatidas em tempos diferentes em cada ouvido + ruído que vai escurecendo.
function* shotTail(t, g) {
  const { f0, f1, d, taps } = g.tail;
  for (let c = 0; c < 2; c++) {
    t.noise({ a: 0.018, d, g: 1, f0, f1, fd: d * 0.7, ch: c });
    yield;
    taps.forEach((at, i) => t.noise({ at: at * (c ? 1.17 : 1) + 0.004, a: 0.006, d: d * 0.28, g: 0.95 * 0.72 ** i, f0: f0 * 0.8 ** i, f1, fd: d * 0.3, ch: c }));
    yield;
  }
  return t.finish(0.5, 0.12);
}

// ---------- Manuseio: cada arma tem tom (freq) e tamanho próprios ----------
const HANDLING = {
  ak47: { f: 1500, size: 1.25, travel: 0.13 }, m4: { f: 2300, size: 0.9, travel: 0.1 }, parafal: { f: 1150, size: 1.5, travel: 0.15 },
  r9: { f: 2900, size: 0.75, travel: 0.06 }, deagle: { f: 1750, size: 1.2, travel: 0.085 }, awp: { f: 1000, size: 1.7, travel: 0.17 },
};
const gunParts = {
  * start(t, h) { t.cloth(0, 0.17, 0.5); t.click(0.05, 0.35, h.f * 0.9, h.size * 0.7); t.click(0.115, 0.2, h.f * 1.3, 0.6); return t.finish(0.3); },
  * magout(t, h) {
    t.click(0, 0.7, h.f * 1.35, h.size * 0.8); yield;
    t.scrape({ at: 0.018, dur: h.travel, g: 0.55, f0: h.f * 1.5, f1: h.f * 0.9, q: 1.6 });
    t.click(0.02 + h.travel * 0.8, 0.4, h.f * 0.6, h.size * 1.2); return t.finish(0.5);
  },
  * magin(t, h) {
    t.scrape({ dur: h.travel * 0.6, g: 0.5, f0: h.f * 0.8, f1: h.f * 1.5, q: 1.5, peak: 0.7 }); yield;
    const at = h.travel * 0.5;
    t.tone({ at, d: 0.022 * h.size, g: 0.8, f0: 230 / h.size ** 0.4, f1: 95, fd: 0.015 }); t.click(at, 0.9, h.f * 0.8, h.size * 1.2);
    t.click(at + 0.032, 0.6, h.f * 1.6, h.size * 0.7); return t.finish(0.62);
  },
  * bolt(t, h) {
    t.click(0, 0.4, h.f * 1.2, h.size * 0.7); t.scrape({ at: 0.004, dur: h.travel, g: 0.6, f0: h.f * 1.1, f1: h.f * 2, q: 1.8, teeth: 7 }); yield;
    t.click(h.travel, 0.55, h.f, h.size);
    const back = h.travel * 1.45; t.scrape({ at: h.travel * 1.1, dur: h.travel * 0.4, g: 0.4, f0: h.f * 2.2, f1: h.f * 1.2 }); yield;
    t.click(back, 1, h.f * 0.85, h.size * 1.3); t.tone({ at: back, d: 0.018 * h.size, g: 0.55, f0: 260, f1: 110 }); return t.finish(0.68);
  },
  * end(t, h) { t.cloth(0, 0.13, 0.4); t.click(0.045, 0.3, h.f * 0.7, h.size); return t.finish(0.24); },
};
const python = {
  * start(t) { t.cloth(0, 0.13, 0.4); t.click(0.03, 0.4, 2600, 0.7); return t.finish(0.3); },
  * magout(t, rnd) { // tambor abre, vareta empurra, seis cápsulas caem
    t.click(0, 0.8, 1900, 1.1); t.modes({ at: 0.002, g: 0.2, f: [2400, 3650], d: 0.07 }); yield;
    t.scrape({ at: 0.09, dur: 0.07, g: 0.6, f0: 1600, f1: 3000 }); t.click(0.15, 0.5, 1500);
    for (let i = 0; i < 6; i++) { t.modes({ at: 0.3 + i * 0.035 + rnd() * 0.03, g: 0.22, f: [3300 + rnd() * 900, 5600 + rnd() * 900], d: 0.035 }); }
    return t.finish(0.55);
  },
  * magin(t) { for (let i = 0; i < 3; i++) t.click(i * 0.022, 0.4 + i * 0.1, 2300 - i * 150, 0.8); yield; t.tone({ at: 0.07, d: 0.025, g: 0.7, f0: 210, f1: 100 }); t.click(0.07, 0.9, 1500, 1.2); t.click(0.13, 0.35, 2900, 0.7); return t.finish(0.58); },
  * bolt(t) { // tambor gira e fecha
    for (let i = 0; i < 5; i++) t.click(i * (0.013 + i * 0.002), 0.28, 3000 + i * 60, 0.5); yield;
    t.click(0.115, 1, 1450, 1.4); t.tone({ at: 0.115, d: 0.025, g: 0.6, f0: 250, f1: 100 }); t.modes({ at: 0.116, g: 0.2, f: [1870, 2790], d: 0.09 }); return t.finish(0.68);
  },
  * end(t) { t.cloth(0, 0.11, 0.4); t.click(0.05, 0.4, 2200, 0.8); return t.finish(0.26); },
};

// ---------- Facas ----------
const whoosh = (time, hitAt, f0, f1, g, q) => function* (t, v) {
  const at = time * hitAt, dur = Math.min(time * 0.62, at * 1.9), k = 1 + (v - 1) * 0.07; // o pico do vento cai no instante do golpe
  t.scrape({ at: Math.max(0, at - dur * 0.62), dur, g, f0: f0 * k, f1: f1 * k, q, peak: 0.62 }); yield;
  t.scrape({ at: Math.max(0, at - dur * 0.4), dur: dur * 0.7, g: g * 0.6, f0: f1 * 1.8 * k, f1: f0 * 1.6 * k, q: q * 1.6 });
  return t.finish(g, 0.03);
};

// ---------- Superfícies ----------
const STEP = {
  * concrete(t, k) { t.tone({ d: 0.02, g: 0.8, f0: 170 * k, f1: 78, fd: 0.012 }); t.noise({ d: 0.014, g: 1.1, f0: 1900 * k }); yield; t.noise({ at: 0.052, a: 0.006, d: 0.018, g: 0.55, type: 'bp', f0: 2900 * k, q: 0.8 }); },
  * metal(t, k) { t.tone({ d: 0.022, g: 0.6, f0: 190 * k, f1: 95 }); t.noise({ d: 0.008, g: 0.6, type: 'bp', f0: 2600 * k }); yield; t.modes({ g: 0.42, f: [288 * k, 517 * k, 863 * k, 1390 * k, 2150 * k], d: [0.07, 0.055, 0.04, 0.03, 0.015], tilt: 0.85 }); t.noise({ at: 0.055, a: 0.004, d: 0.014, g: 0.35, type: 'bp', f0: 3400 }); },
  * wood(t, k) { t.modes({ g: 0.8, f: [152 * k, 271 * k, 433 * k, 690 * k], d: [0.04, 0.032, 0.022, 0.012], tilt: 0.75 }); t.noise({ d: 0.01, g: 0.8, f0: 1300 * k }); yield; t.modes({ at: 0.058, g: 0.3, f: [205 * k, 390 * k], d: 0.02 }); },
  * sand(t, k) { for (let i = 0; i < 9; i++) t.noise({ at: i * 0.011 + t.rnd() * 0.008, a: 0.006, d: 0.013, g: 0.7 * Math.sin((i + 1.5) / 11 * Math.PI), type: 'bp', f0: (1500 + t.rnd() * 1900) * k, q: 0.7 }); yield; t.noise({ a: 0.012, d: 0.03, g: 0.6, f0: 420 }); },
};
const IMPACT = {
  * concrete(t, k) { t.noise({ d: 0.012, g: 1.6, type: 'hp', f0: 1500 }); t.tone({ d: 0.018, g: 0.7, f0: 420 * k, f1: 150, fd: 0.01 }); yield; t.noise({ d: 0.035, g: 0.8, type: 'bp', f0: 2300 * k, f1: 900 }); for (let i = 0; i < 6; i++) t.noise({ at: 0.04 + t.rnd() * 0.16, d: 0.004, g: 0.35 * t.rnd() + 0.08, type: 'bp', f0: 2500 + t.rnd() * 3500, q: 2 }); },
  * metal(t, k) { t.noise({ d: 0.006, g: 1.3, type: 'hp', f0: 3000 }); t.tone({ d: 0.02, g: 0.4, f0: 520 * k, f1: 240 }); yield; t.modes({ g: 0.6, f: [1130 * k, 1890 * k, 2870 * k, 4210 * k], d: [0.12, 0.1, 0.07, 0.04], tilt: 0.85 }); },
  * wood(t, k) { t.modes({ g: 1, f: [310 * k, 560 * k, 890 * k, 1420 * k], d: [0.035, 0.028, 0.018, 0.01] }); t.noise({ d: 0.01, g: 1.2, type: 'bp', f0: 2100 }); yield; for (let i = 0; i < 4; i++) t.noise({ at: 0.012 + t.rnd() * 0.06, d: 0.003, g: 0.4, type: 'bp', f0: 1800 + t.rnd() * 1500, q: 2 }); },
  * sand(t, k) { t.noise({ a: 0.002, d: 0.035, g: 1.4, f0: 1500 * k, f1: 400 }); t.tone({ d: 0.03, g: 0.6, f0: 170 * k, f1: 70 }); yield; t.noise({ at: 0.03, a: 0.02, d: 0.05, g: 0.35, type: 'bp', f0: 3000 }); },
};
const surfaces = ['concrete', 'metal', 'wood', 'sand'];

// ---------- Lista de sons, na ordem em que são preparados (os de maior urgência primeiro) ----------
// add(nome, segundos, variações, receita(t, v), canais)
const list = [];
const add = (name, seconds, variants, make, channels = 1) => list.push({ name, seconds, variants, make, channels });

add('uiStart', 0.5, 1, function* (t) { t.tone({ d: 0.05, g: 0.9, f0: 160, f1: 60, drive: 1.5 }); t.click(0, 0.35, 2000); yield; t.modes({ at: 0.03, g: 0.35, f: [587, 1174], d: 0.09 }); t.modes({ at: 0.11, g: 0.4, f: [880, 1760, 2640], d: 0.1, tilt: 0.4 }); return t.finish(0.5); });
add('uiResume', 0.22, 1, function* (t) { t.click(0, 0.4, 1900); t.modes({ at: 0.01, g: 0.4, f: [740, 1480], d: 0.04, tilt: 0.3 }); t.modes({ at: 0.06, g: 0.4, f: [988, 1976], d: 0.045, tilt: 0.3 }); return t.finish(0.36); });
add('uiPause', 0.22, 1, function* (t) { t.click(0, 0.4, 1700); t.modes({ at: 0.01, g: 0.4, f: [784, 1568], d: 0.04, tilt: 0.3 }); t.modes({ at: 0.06, g: 0.4, f: [523, 1046], d: 0.05, tilt: 0.3 }); return t.finish(0.36); });
add('uiMenu', 0.26, 1, function* (t) { t.click(0, 0.5, 1500, 1.2); t.modes({ at: 0.02, g: 0.4, f: [440, 880], d: 0.06, tilt: 0.3 }); return t.finish(0.36); });
add('uiTick', 0.06, 1, function* (t) { t.click(0, 0.5, 2100, 0.7); return t.finish(0.32); });

for (const id of ['ak47', 'r9', 'awp', 'm4', 'parafal', 'deagle', 'python']) {
  const g = GUNS[id];
  add(`shot.${id}`, g.len, 4, (t, v) => shotDry(t, g, v));
  add(`tail.${id}`, g.tail.len, 1, (t) => shotTail(t, g), 2);
}
for (const s of surfaces) for (const foot of ['L', 'R']) {
  add(`step.${s}.${foot}`, 0.24, 3, function* (t, v) { yield* STEP[s](t, (foot === 'L' ? 0.94 : 1.06) * (1 + (v - 1) * 0.04)); return t.finish(0.5); });
}
for (const s of surfaces) {
  add(`impact.${s}`, 0.4, 3, function* (t, v) { yield* IMPACT[s](t, 1 + (v - 1) * 0.09); return t.finish(0.6, 0.04); });
  add(`land.${s}`, 0.34, 2, function* (t, v) { const k = 0.8 + v * 0.05; yield* STEP[s](t, k); t.tone({ d: 0.045, g: 1.3, f0: 125 * k, f1: 48, fd: 0.03 }); t.cloth(0.02, 0.14, 0.4); return t.finish(0.7); });
  add(`jump.${s}`, 0.24, 1, function* (t) { t.cloth(0, 0.15, 0.7); yield* STEP[s](t, 1.12); return t.finish(0.4); });
}
// Retorno de acerto
add('hit', 0.12, 3, function* (t, v) { const k = 1 + (v - 1) * 0.04; t.tone({ d: 0.014, g: 1, f0: 1250 * k, f1: 620, fd: 0.01 }); t.noise({ d: 0.005, g: 0.7, type: 'bp', f0: 3200 }); return t.finish(0.5); });
add('ding', 1.1, 2, function* (t, v) {
  const f = v ? 1865 : 1760; t.noise({ d: 0.003, g: 0.8, type: 'hp', f0: 4000 }); t.modes({ g: 0.6, f: [f, f * 2.006, f * 2.76, f * 5.4], d: [0.24, 0.15, 0.08, 0.03], tilt: 0.62 }); yield;
  t.modes({ at: 0.055, g: 0.45, f: [f * 1.5, f * 3.01], d: [0.24, 0.12], tilt: 0.4 }); return t.finish(0.85, 0.1);
});
add('kill', 0.4, 1, function* (t) { t.tone({ d: 0.05, g: 0.8, f0: 210, f1: 80, drive: 1.4 }); yield; t.modes({ at: 0.0, g: 0.45, f: [659, 1318], d: 0.05, tilt: 0.35 }); t.modes({ at: 0.075, g: 0.55, f: [988, 1976], d: 0.08, tilt: 0.35 }); return t.finish(0.6, 0.05); });
add('death', 0.55, 2, function* (t, v) { const k = 1 + v * 0.1; t.tone({ d: 0.05, g: 1, f0: 120 * k, f1: 46 }); t.noise({ d: 0.03, g: 0.9, f0: 900 }); t.cloth(0, 0.2, 0.5); yield; t.tone({ at: 0.13, d: 0.035, g: 0.5, f0: 150 * k, f1: 60 }); t.noise({ at: 0.13, d: 0.025, g: 0.5, f0: 1300 }); t.click(0.17, 0.2, 1500, 1.2); return t.finish(0.7, 0.05); });
add('respawn', 0.3, 2, function* (t, v) { t.tone({ a: 0.004, d: 0.035, g: 1, f0: 240, f1: 980 + v * 90, fd: 0.035 }); t.noise({ at: 0.05, d: 0.008, g: 0.5, type: 'bp', f0: 2600 }); t.modes({ at: 0.07, g: 0.2, f: [1318, 1976], d: 0.05 }); return t.finish(0.5); });
add('casing', 0.4, 4, function* (t, v) { const k = 1 + (v - 1.5) * 0.06; let at = 0, g = 0.5, gap = 0.1 + t.rnd() * 0.03; for (let i = 0; i < 4; i++) { t.modes({ at, g, f: [3150 * k, 5230 * k, 7400 * k], d: [0.03, 0.022, 0.012] }); at += gap; gap *= 0.55; g *= 0.55; } return t.finish(0.4, 0.04); });
add('dry', 0.1, 2, function* (t, v) { t.click(0, 0.8, 2500 + v * 200, 0.8); t.click(0.021, 0.35, 3300, 0.6); return t.finish(0.5); });

for (const id in HANDLING) for (const part in gunParts) {
  add(`${id}.${part}`, part === 'bolt' ? HANDLING[id].travel * 1.45 + 0.2 : 0.3, 1, (t) => gunParts[part](t, HANDLING[id]));
}
for (const part in python) add(`python.${part}`, part === 'magout' ? 0.68 : 0.32, 1, (t) => python[part](t, t.rnd));
add('awp.open', 0.34, 1, function* (t) { t.click(0, 0.7, 1300, 1.4); yield; t.scrape({ at: 0.05, dur: 0.17, g: 0.6, f0: 1000, f1: 2100, q: 1.8, teeth: 5 }); t.click(0.21, 0.8, 900, 1.6); return t.finish(0.62); });
add('awp.close', 0.36, 1, function* (t) { t.scrape({ dur: 0.15, g: 0.6, f0: 2100, f1: 900, q: 1.8, teeth: 5 }); yield; t.click(0.14, 0.9, 1050, 1.6); t.tone({ at: 0.14, d: 0.03, g: 0.6, f0: 210, f1: 85 }); t.click(0.205, 0.7, 1600, 1.1); return t.finish(0.68); });

add('equip.rifle', 0.36, 2, function* (t, v) { t.cloth(0, 0.2, 0.6); t.click(0.13, 0.7, 1450 + v * 150, 1.2); yield; t.click(0.2, 0.4, 2300, 0.8); return t.finish(0.42); });
add('equip.pistol', 0.28, 2, function* (t, v) { t.cloth(0, 0.12, 0.5); t.click(0.08, 0.6, 2700 + v * 200, 0.8); t.click(0.125, 0.4, 3500, 0.6); return t.finish(0.38); });
add('equip.python', 0.32, 1, function* (t) { t.cloth(0, 0.13, 0.5); t.click(0.09, 0.7, 1900); for (let i = 0; i < 4; i++) t.click(0.13 + i * 0.022, 0.25, 3100, 0.5); return t.finish(0.4); });
add('equip.sniper', 0.52, 1, function* (t) { t.cloth(0, 0.3, 0.7); t.tone({ at: 0.2, d: 0.03, g: 0.4, f0: 170, f1: 80 }); t.click(0.2, 0.7, 980, 1.7); yield; t.click(0.31, 0.5, 1500, 1.2); return t.finish(0.46); });
add('equip.m9', 0.5, 1, function* (t) { t.scrape({ dur: 0.17, g: 0.7, f0: 2600, f1: 6200, q: 1.8, peak: 0.75 }); yield; t.modes({ at: 0.13, g: 0.2, f: [3720, 5910, 8300], d: [0.08, 0.06, 0.04] }); return t.finish(0.36, 0.05); });
add('equip.karambit', CONFIG.weapons.karambit.equip + 0.1, 1, function* (t) { // zunido a cada volta, desacelerando
  let at = 0, gap = 0.085; const end = CONFIG.weapons.karambit.equip - 0.12;
  while (at + gap < end) { t.scrape({ at, dur: gap * 1.25, g: 0.75 * (1 - at * 0.55), f0: 1500 - at * 700, f1: 3000 - at * 1300, q: 1.7 }); at += gap; gap *= 1.17; }
  yield; t.click(end, 0.65, 2500, 0.9); t.modes({ at: end, g: 0.15, f: [4100, 6200], d: 0.06 }); return t.finish(0.36, 0.05);
});
add('equip.butterfly', CONFIG.weapons.butterfly.equip + 0.12, 1, function* (t) { // trava solta, cabos batem a cada giro e fecham na mão
  const e = CONFIG.weapons.butterfly.equip; t.click(0.02, 0.55, 3300, 0.7);
  for (const [i, u] of [0.16, 0.27, 0.4, 0.53, 0.66].entries()) { t.scrape({ at: u * e - 0.05, dur: 0.1, g: 0.3, f0: 2200, f1: 3600 }); t.click(u * e, 0.42 + (i % 2) * 0.16, i % 2 ? 2700 : 3500, 0.8); t.modes({ at: u * e, g: 0.09, f: [4300 + i * 130, 6700], d: 0.04 }); yield; }
  t.click(0.84 * e, 0.95, 2100, 1.1); t.click(0.84 * e + 0.028, 0.5, 3000, 0.7); return t.finish(0.42, 0.05);
});
const { quick, heavy } = CONFIG.weapons.m9;
add('swing.quick', quick.time, 3, whoosh(quick.time, quick.hitAt, 1500, 3400, 0.5, 1.1));
add('swing.heavy', heavy.time * 0.8, 3, whoosh(heavy.time, heavy.hitAt, 600, 1900, 0.62, 0.9));
add('stab', 0.26, 3, function* (t, v) { const k = 1 + (v - 1) * 0.06; t.noise({ d: 0.012, g: 1, type: 'bp', f0: 1500 * k, q: 0.8 }); t.tone({ d: 0.03, g: 1, f0: 430 * k, f1: 120, fd: 0.022 }); yield; t.scrape({ at: 0.015, dur: 0.07, g: 0.5, f0: 2300, f1: 900 }); return t.finish(0.66); });
add('stab.heavy', 0.34, 2, function* (t, v) { const k = 1 + v * 0.07; t.noise({ d: 0.02, g: 1.2, type: 'bp', f0: 1000 * k, q: 0.8 }); t.tone({ d: 0.055, g: 1.3, f0: 330 * k, f1: 72, fd: 0.03, drive: 1.5 }); yield; t.scrape({ at: 0.02, dur: 0.1, g: 0.6, f0: 1700, f1: 600 }); return t.finish(0.78); });
for (const s of surfaces) add(`knife.${s}`, 0.36, 2, function* (t, v) { const k = 1.1 + v * 0.08; yield* IMPACT[s](t, k); if (s !== 'sand') t.modes({ g: s === 'wood' ? 0.15 : 0.35, f: [3300 * k, 5200 * k], d: [0.08, 0.05] }); t.scrape({ at: 0.004, dur: 0.07, g: 0.6, f0: 4200, f1: 2200, q: 1.6 }); return t.finish(0.55, 0.05); });
add('ads.in', 0.16, 2, function* (t) { t.cloth(0, 0.13, 0.6); t.click(0.07, 0.12, 2000, 0.8); return t.finish(0.16); });
add('ads.out', 0.14, 1, function* (t) { t.cloth(0, 0.11, 0.6); return t.finish(0.12); });
add('scope.in', 0.24, 1, function* (t) { t.cloth(0, 0.14, 0.4); t.scrape({ at: 0.05, dur: 0.09, g: 0.35, f0: 2500, f1: 4200, q: 2.4 }); t.click(0.13, 0.5, 3000, 0.7); return t.finish(0.3); });
add('scope.out', 0.18, 1, function* (t) { t.click(0.01, 0.4, 2400, 0.7); t.cloth(0.02, 0.12, 0.4); return t.finish(0.24); });

export const SOUNDS = list;

// Gera tudo, uma camada por `next()`. A cada som pronto, chama store(nome, variação, canais).
export function* synthesize(store) {
  let seed = 7;
  for (const s of list) for (let v = 0; v < s.variants; v++) {
    store(s.name, v, yield* s.make(new Tape(s.seconds, s.channels, seed++), v));
    yield;
  }
}
