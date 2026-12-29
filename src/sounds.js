// Síntese de todos os sons do jogo em JavaScript puro: nenhum arquivo externo.
// Nada aqui é nota musical: tudo nasce de ruído filtrado, ondas de choque, batidas em corpos com muitos modos
// desafinados entre si, saturação e a resposta de um pátio com muros (convolução de verdade nas caudas dos tiros).
// Cada receita é um gerador: o `yield` entre camadas deixa a síntese ser espalhada no tempo, sem travar a tela.
import { CONFIG } from './config.js';

export const RATE = 48000;
const TAU = Math.PI * 2, NYQ = RATE / 2;

// Aleatório determinístico: os sons saem iguais em toda máquina (e nos testes).
function random(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

// Uma "fita" onde as camadas são somadas. Tempos em segundos, frequências em Hz. Em estéreo, o ruído é independente em cada ouvido.
class Tape {
  constructor(seconds, channels, seed) {
    this.n = Math.ceil(seconds * RATE);
    this.ch = Array.from({ length: channels }, () => new Float32Array(this.n));
    this.rnd = random(seed);
    for (let i = 0; i < 8; i++) this.rnd();
  }
  // sorteia em torno de 1
  vary(amount) { return 1 + (this.rnd() * 2 - 1) * amount; }

  // Ruído filtrado, ataque `a` e queda exponencial `d`; o filtro desliza de f0 para f1 com constante fd.
  // `g` é o volume médio (RMS) no pico, seja qual for a largura da banda.
  noise({ at = 0, a = 0.0004, d, g = 1, type = 'lp', f0, f1 = f0, fd = d, q = 0.7, ch }) {
    const rnd = this.rnd, start = Math.floor(at * RATE), len = Math.min(this.n - start, Math.ceil((a + d * 7) * RATE));
    const na = Math.max(1, a * RATE), fall = Math.exp(-1 / (d * RATE)), k = 1 / q, slide = Math.exp(-32 / (fd * RATE));
    const mode = type === 'lp' ? 0 : type === 'hp' ? 1 : 2;
    const width = mode === 0 ? f0 * 1.1 : mode === 1 ? NYQ - f0 : f0 * k * 1.5;
    const level = g * 1.732 * Math.sqrt(NYQ / Math.min(NYQ, width));
    for (let c = 0; c < this.ch.length; c++) {
      if (ch !== undefined && ch !== c) continue;
      const out = this.ch[c];
      let ic1 = 0, ic2 = 0, env = level, mix = 1, a1 = 0, a2 = 0, a3 = 0;
      for (let i = 0; i < len; i++) {
        if ((i & 31) === 0) {
          const w = Math.tan(Math.PI * Math.min((f1 + (f0 - f1) * mix) / RATE, 0.45));
          a1 = 1 / (1 + w * (w + k)); a2 = w * a1; a3 = w * a2; mix *= slide;
        }
        const x = rnd() * 2 - 1, v3 = x - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
        ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
        const e = i < na ? level * i / na : (env *= fall);
        out[start + i] += e * (mode === 0 ? v2 : mode === 1 ? x - k * v1 - v2 : k * v1);
      }
    }
  }
  // Onda de choque (Friedlander): sobe de uma vez, cai e passa do zero. É como uma explosão empurra o ar: grave com ataque, sem nota.
  // O centro da energia fica perto de `f`.
  shock({ at = 0, f, g = 1, ch }) {
    const start = Math.floor(at * RATE), tau = RATE / (TAU * f), len = Math.min(this.n - start, Math.ceil(tau * 9));
    for (let c = 0; c < this.ch.length; c++) {
      if (ch !== undefined && ch !== c) continue;
      const out = this.ch[c];
      for (let i = 0; i < len; i++) { const x = i / tau; out[start + i] += g * (i < 3 ? (i + 1) / 4 : 1) * (1 - x) * Math.exp(-x); }
    }
  }
  // Batida em um corpo sólido: `n` modos espalhados entre lo e hi, todos sorteados, excitados por um contato de `dur` segundos.
  // Contato curto = batida dura e brilhante; contato longo e áspero (grit) = atrito. Em estéreo, cada modo cai num lugar.
  strike({ at = 0, g = 1, lo, hi, n = 10, d, damp = 0.55, tilt = 0.3, dur = 0.0008, grit = 0.5 }) {
    const rnd = this.rnd, start = Math.floor(at * RATE), nx = Math.max(2, Math.floor(dur * RATE)), hit = new Float32Array(nx);
    const smooth = (1 - grit) * Math.PI / 2 / nx, rough = grit * 2.4 / Math.sqrt(nx), stereo = this.ch.length > 1;
    for (let i = 0; i < nx; i++) { const e = Math.sin(Math.PI * (i + 0.5) / nx); hit[i] = e * (smooth + rough * (rnd() * 2 - 1)); }
    const level = g / Math.sqrt(n) * 1.6;
    for (let m = 0; m < n; m++) {
      const f = Math.min(lo * (hi / lo) ** ((m + 0.1 + rnd() * 0.8) / n), NYQ * 0.9), low = lo / f;
      const dec = d * low ** damp * (0.75 + rnd() * 0.5), amp = level * low ** tilt * (0.45 + rnd() * 0.75);
      const r = Math.exp(-1 / (dec * RATE)), w = TAU * f / RATE, b = 2 * r * Math.cos(w), r2 = r * r, sin = Math.sin(w) * amp;
      const len = Math.min(this.n - start, nx + Math.ceil(dec * 7 * RATE)), side = rnd();
      const left = this.ch[0], right = stereo ? this.ch[1] : null, gl = stereo ? Math.cos(side * Math.PI / 2) * 1.2 : 1, gr = Math.sin(side * Math.PI / 2) * 1.2;
      let y1 = 0, y2 = 0;
      for (let i = 0; i < len; i++) {
        const y = b * y1 - r2 * y2 + (i < nx ? hit[i] * sin : 0); y2 = y1; y1 = y;
        left[start + i] += y * gl; if (right) right[start + i] += y * gr;
      }
    }
  }
  // Roçar: ruído em banda larga com volume em sino e aspereza irregular (`rough` de 0 a 1; `grain` = tamanho das falhas em s).
  rub({ at = 0, dur, g = 1, f0, f1 = f0, q = 0.7, peak = 0.4, rough = 0.6, grain = 0.004 }) {
    const rnd = this.rnd, start = Math.floor(at * RATE), len = Math.min(this.n - start, Math.floor(dur * RATE)), k = 1 / q, step = Math.max(8, Math.floor(grain * RATE));
    for (const out of this.ch) {
      let ic1 = 0, ic2 = 0, a1 = 0, a2 = 0, a3 = 0, from = 0, to = rnd(), left = 0, size = 1, level = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        if ((i & 31) === 0) {
          const f = f0 + (f1 - f0) * t, w = Math.tan(Math.PI * Math.min(f / RATE, 0.45));
          a1 = 1 / (1 + w * (w + k)); a2 = w * a1; a3 = w * a2; level = g * 1.732 * Math.sqrt(NYQ / Math.min(NYQ, f * k * 1.5));
        }
        if (left-- <= 0) { from = to; to = rnd() ** 2 * 1.7; size = left = Math.floor(step * (0.5 + rnd())); }
        const x = rnd() * 2 - 1, v3 = x - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
        ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
        const u = t < peak ? t / peak : (1 - t) / (1 - peak), e = u * u * (3 - 2 * u);
        out[start + i] += level * e * (1 - rough + rough * (to + (from - to) * Math.max(0, left / size))) * k * v1;
      }
    }
  }
  // Grãos soltos: areia, pedrinhas, lascas. Estalinhos minúsculos em tempos e tamanhos sorteados.
  grains({ at = 0, dur, n, g = 1, f0, f1, d = 0.0016, bias = 1.5 }) {
    for (let i = 0; i < n; i++) {
      const u = this.rnd() ** bias, c = this.ch.length > 1 ? (this.rnd() < 0.5 ? 0 : 1) : undefined;
      this.noise({ at: at + u * dur, a: 0.0002, d: d * (0.4 + this.rnd() * 1.4), g: g * (0.15 + this.rnd() ** 3) * (1 - u * 0.6), type: 'bp', f0: f0 * (f1 / f0) ** this.rnd(), q: 1, ch: c });
    }
  }
  // ---------- peças prontas ----------
  // Pancada surda: corpo, bota, coronha.
  thud(at, g, lo, hi, d) {
    this.strike({ at, g, lo, hi, n: 6, d, damp: 0.35, tilt: 0.15, dur: 0.0035, grit: 0.3 });
    this.noise({ at, a: 0.0012, d: d * 0.4, g: g * 0.22, f0: hi * 2.4, f1: hi });
  }
  // Ferragem: contato seco, corpo da peça e um segundo toque logo depois (metal nunca bate uma vez só).
  clank(at, g, f, size = 1) {
    this.strike({ at, g: g * 0.62, lo: f * 0.5, hi: Math.min(f * 6, 15000), n: 15, d: 0.017 * size, dur: 0.00035 * size, grit: 0.7, tilt: 0.25 });
    this.noise({ at, a: 0.0002, d: 0.0022 * size, g: g * 0.22, type: 'bp', f0: f * 1.7, q: 0.6 });
    this.shock({ at, f: f * 0.2 / size ** 0.5, g: g * 0.34 });
    this.strike({ at: at + (0.003 + this.rnd() * 0.005) * size, g: g * 0.27, lo: f * 0.9, hi: Math.min(f * 7, 15000), n: 8, d: 0.01 * size, dur: 0.0003, grit: 0.8 });
  }
  // Peças frouxas tremendo depois de uma batida.
  rattle(at, g, f, n, gap) { for (let i = 0; i < n; i++) { this.strike({ at, g: g * 0.66 ** i, lo: f * this.vary(0.15), hi: Math.min(f * 5, 15000), n: 7, d: 0.008, dur: 0.0003, grit: 0.8 }); at += gap * (0.6 + this.rnd() * 0.8); } }
  // Metal deslizando sobre metal: atrito irregular que faz a peça ressoar.
  slide(at, dur, g, f, rise = 1.3) {
    this.strike({ at, g: g * 0.5, lo: f * 0.7, hi: Math.min(f * 5, 14000), n: 10, d: 0.007, dur, grit: 1 });
    this.rub({ at, dur, g: g * 0.3, f0: f * 1.6, f1: f * 1.6 * rise, q: 0.6, rough: 0.85, grain: 0.0025, peak: 0.6 });
  }
  // Roupa e equipamento: roçar abafado e irregular.
  cloth(at, dur, g) {
    this.rub({ at, dur, g, f0: 520, f1: 760, q: 0.55, rough: 0.8, grain: 0.009, peak: 0.35 });
    this.rub({ at: at + dur * 0.08, dur: dur * 0.85, g: g * 0.42, f0: 2100, f1: 1500, q: 0.6, rough: 0.95, grain: 0.005, peak: 0.3 });
  }
  // Saturação levemente assimétrica, como cápsula de microfone apanhando pressão demais.
  drive(k, skew = 0.12) { const zero = Math.tanh(skew); for (const c of this.ch) for (let i = 0; i < c.length; i++) c[i] = Math.tanh(c[i] * k + skew) - zero; }
  // Aperta: acerta o pico em 1 e satura. Traz o corpo para perto do estalo, como uma gravação de verdade.
  press(k) { let top = 1e-9; for (const c of this.ch) for (let i = 0; i < c.length; i++) top = Math.max(top, Math.abs(c[i])); this.drive(k / top, 0.08); }
  punch(tau, floor) {
    const fall = Math.exp(-1 / (tau * RATE));
    for (const c of this.ch) { let e = 1 - floor; for (let i = 0; i < c.length; i++) { c[i] *= floor + e; e *= fall; } }
  }
  // Tira o excesso de grave (passa-alta suave, 12 dB/oitava).
  lighten(f) { const k = 1 - Math.exp(-TAU * f / RATE); for (const c of this.ch) { let a = 0, b = 0; for (let i = 0; i < c.length; i++) { a += k * (c[i] - a); const x = c[i] - a; b += k * (x - b); c[i] = x - b; } } }
  // Tira o chiado (passa-baixa suave, 12 dB/oitava).
  soften(f) { const k = 1 - Math.exp(-TAU * f / RATE); for (const c of this.ch) { let a = 0, b = 0; for (let i = 0; i < c.length; i++) { a += k * (c[i] - a); b += k * (a - b); c[i] = b; } } }
  // Fecha: tira o nível contínuo, acerta o pico e começa/termina exatamente em zero.
  finish(peak, fade = 0.02) {
    let top = 1e-9;
    for (const c of this.ch) {
      let x1 = 0, y = 0;
      for (let i = 0; i < c.length; i++) { const x = c[i]; y = 0.9967 * (y + x - x1); x1 = x; c[i] = y; }
      const nf = Math.min(c.length, Math.floor(fade * RATE));
      for (let i = 0; i < nf; i++) c[c.length - 1 - i] *= i / nf;
      for (let i = 0; i < 4; i++) c[i] *= i / 4;
      let sum = 0; for (let i = 0; i < c.length; i++) sum += c[i];
      // resto de nível contínuo sai numa janela suave, sem criar degrau nas pontas
      const m = sum / c.length * 1.5, n = c.length - 1;
      for (let i = 0; i <= n; i++) { const u = i / n; c[i] -= m * 4 * u * (1 - u); if (Math.abs(c[i]) > top) top = Math.abs(c[i]); }
    }
    for (const c of this.ch) for (let i = 0; i < c.length; i++) c[i] *= peak / top;
    return this.ch;
  }
}

// ---------- O pátio: resposta ao impulso com muros a 20-40 m, e a convolução que põe os tiros dentro dele ----------
const SIZE = 1 << 17; // 2,7 s
let lab = null; // memória de trabalho da convolução; solta quando a síntese acaba
function* fft(re, im) {
  const n = SIZE, { cos, sin } = lab;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let x = re[i]; re[i] = re[j]; re[j] = x; x = im[i]; im[i] = im[j]; im[j] = x; } }
  yield;
  for (let s = 2, stage = 1; s <= n; s <<= 1, stage++) {
    const h = s >> 1, jump = n / s;
    for (let i = 0; i < n; i += s) for (let k = 0, w = 0; k < h; k++, w += jump) {
      const p = i + k, o = p + h, c = cos[w], d = sin[w], x = re[o] * c - im[o] * d, y = re[o] * d + im[o] * c;
      re[o] = re[p] - x; im[o] = im[p] - y; re[p] += x; im[p] += y;
    }
    if (stage % 3 === 0) yield;
  }
}
// Ecos: [atraso, volume, espalhamento, brilho, lado -1..1]. Cada muro devolve um borrão, não uma cópia limpa.
const YARD = {
  walls: [[0.121, 0.85, 0.013, 3000, -0.6], [0.158, 0.62, 0.016, 2600, 0.7], [0.214, 0.5, 0.02, 2100, 0.15], [0.287, 0.36, 0.026, 1700, -0.45], [0.352, 0.27, 0.03, 1400, 0.5], [0.468, 0.17, 0.04, 1000, -0.1]],
  field: [0.2, 0.2, 4200, 620], len: 2.1,
};
const VALLEY = { // AWP e explosões: o mesmo pátio mais o que volta de longe, em ondas
  walls: [...YARD.walls, [0.61, 0.34, 0.055, 900, 0.65], [0.86, 0.25, 0.075, 700, -0.7], [1.18, 0.16, 0.1, 520, 0.25], [1.52, 0.1, 0.12, 420, -0.3]],
  field: [0.24, 0.4, 3000, 330], len: 2.2,
};
function* impulse(t, { walls, field }) {
  for (let c = 0; c < 2; c++) {
    // chão, caixas e quinas por perto
    for (let i = 0; i < 11; i++) { const at = 0.004 + 0.062 * ((i + t.rnd()) / 11) ** 1.2; t.noise({ at, a: 0.0002, d: 0.0011 + at * 0.03, g: 0.5 * (0.012 / (at + 0.012)) ** 0.6 * (0.5 + t.rnd()), f0: 7500 - at * 60000, ch: c }); }
    yield;
    for (const [at, g, spread, f, side] of walls) {
      const near = c ? side : -side, delay = at + (near > 0 ? 0 : -near * 0.011) + t.rnd() * 0.004;
      t.noise({ at: delay, a: spread * 0.35, d: spread, g: g * 0.5 * (1 + near * 0.45), f0: f, f1: f * 0.45, ch: c });
      t.noise({ at: delay + spread * (1.6 + t.rnd()), a: spread * 0.5, d: spread * 1.3, g: g * 0.22, f0: f * 0.7, f1: f * 0.35, ch: c });
    }
    yield;
    const [g, d, f0, f1] = field;
    t.noise({ at: 0.012, a: 0.05, d, g, f0, f1, fd: d * 0.8, ch: c });
    yield;
  }
}
// Prepara o espectro do pátio uma vez; ouvido esquerdo na parte real e direito na imaginária.
function* space(name, spec) {
  if (!lab) {
    const h = SIZE / 2, cos = new Float64Array(h), sin = new Float64Array(h);
    for (let i = 0; i < h; i++) { cos[i] = Math.cos(-TAU * i / SIZE); sin[i] = Math.sin(-TAU * i / SIZE); if (i % 16384 === 16383) yield; }
    lab = { cos, sin, re: new Float64Array(SIZE), im: new Float64Array(SIZE), spaces: {} };
    yield;
  }
  if (lab.spaces[name]) return lab.spaces[name];
  const t = new Tape(spec.len, 2, 991 + spec.walls.length), re = new Float64Array(SIZE), im = new Float64Array(SIZE);
  yield* impulse(t, spec);
  const cut = Math.floor(0.25 * RATE);
  for (let i = 0; i < cut; i++) { t.ch[0][t.n - 1 - i] *= i / cut; t.ch[1][t.n - 1 - i] *= i / cut; }
  re.set(t.ch[0]); im.set(t.ch[1]);
  yield* fft(re, im);
  return (lab.spaces[name] = { re, im });
}
// Toca `source` (mono) dentro do pátio e soma na fita estéreo. `swap` troca os ouvidos: outra variação do mesmo lugar.
function* convolve(t, source, name, spec, swap = false) {
  const h = yield* space(name, spec), { re, im } = lab;
  re.fill(0); im.fill(0); re.set(source.subarray(0, Math.min(source.length, SIZE - Math.floor(spec.len * RATE))));
  yield; yield* fft(re, im);
  // produto dos espectros e transformada inversa (conjugada)
  for (let i = 0; i < SIZE; i++) { const x = re[i] * h.re[i] - im[i] * h.im[i]; im[i] = -(re[i] * h.im[i] + im[i] * h.re[i]); re[i] = x; }
  yield; yield* fft(re, im);
  const L = t.ch[swap ? 1 : 0], R = t.ch[swap ? 0 : 1];
  for (let i = 0; i < t.n; i++) { L[i] += re[i] / SIZE; R[i] -= im[i] / SIZE; }
  yield;
}

// ---------- Tiros: estalo + onda de choque + rajada por faixas (grave dura mais) + corpo + saturação + mecânica ----------
// shock: [f, volume]; blast: [frequência, queda, volume] por faixa; low: [lo, hi, queda, volume]; mech: [instante, volume, f, tamanho]
const GUNS = {
  ak47: { peak: 0.92, len: 0.46, drive: 2.1, crack: [2300, 0.0024, 0.62], shock: [[900, 0.7], [170, 1.15]], low: [48, 128, 0.052, 0.8], air: 10000,
    blast: [[230, 0.05, 0.5], [560, 0.043, 0.8], [1150, 0.028, 0.66], [2600, 0.014, 0.38], [6000, 0.006, 0.2]], wood: [170, 820, 0.02, 0.5], mech: [0.047, 0.17, 1250, 1.3], room: 0.12,
    tail: { len: 1.5, d: 0.6, dark: 6500 } },
  m4: { peak: 0.92, len: 0.36, drive: 1.75, crack: [4200, 0.003, 0.9], shock: [[1700, 1], [290, 0.8]], low: [88, 210, 0.021, 0.62], air: 14000,
    blast: [[420, 0.021, 0.26], [1050, 0.02, 0.32], [2300, 0.018, 0.5], [4600, 0.012, 0.42], [9000, 0.006, 0.26]], mech: [0.034, 0.17, 2450, 0.95], spring: [0.038, 0.05, 1900], room: 0.09,
    tail: { len: 1.25, d: 0.42, dark: 9000 } },
  parafal: { peak: 0.95, len: 0.6, drive: 2.5, crack: [1700, 0.003, 0.55], shock: [[620, 0.8], [105, 1.6]], low: [38, 102, 0.085, 1.5], air: 7800,
    blast: [[150, 0.085, 0.6], [360, 0.07, 0.78], [820, 0.036, 0.46], [2000, 0.016, 0.28], [5200, 0.007, 0.17]], mech: [0.066, 0.2, 950, 1.6], room: 0.17,
    tail: { len: 1.8, d: 0.9, dark: 5200 } },
  r9: { peak: 0.9, len: 0.28, drive: 1.5, crack: [3400, 0.0018, 0.85], shock: [[1500, 1], [380, 0.75]], low: [120, 290, 0.014, 0.5], air: 12500,
    blast: [[620, 0.013, 0.3], [1500, 0.013, 0.5], [3000, 0.009, 0.36], [6500, 0.0045, 0.24]], mech: [0.028, 0.15, 2900, 0.75], room: 0.07,
    tail: { len: 0.95, d: 0.28, dark: 8000 } },
  deagle: { peak: 0.96, len: 0.6, drive: 2.7, crack: [2600, 0.004, 1.05], shock: [[1200, 1.2], [125, 1.7]], low: [42, 112, 0.068, 1.45], air: 11500,
    blast: [[190, 0.065, 0.5], [500, 0.048, 0.6], [1350, 0.034, 0.6], [3200, 0.02, 0.42], [7500, 0.01, 0.26]], mech: [0.062, 0.2, 1500, 1.25], slap: [0.02, 0.35], room: 0.15,
    tail: { len: 1.8, d: 0.8, dark: 7500 } },
  python: { peak: 0.95, len: 0.62, drive: 2.05, crack: [2900, 0.0022, 0.9], shock: [[1000, 1.1], [150, 1.5]], low: [55, 145, 0.1, 1.2], air: 10000,
    blast: [[270, 0.07, 0.85], [640, 0.04, 0.8], [1500, 0.018, 0.46], [3400, 0.009, 0.28], [7000, 0.005, 0.18]], room: 0.14,
    tail: { len: 1.75, d: 0.8, dark: 6000 } },
  awp: { peak: 0.98, len: 0.95, drive: 3.1, crack: [2700, 0.0065, 1.5], shock: [[1500, 1.6], [420, 1.3], [75, 2.2]], low: [30, 88, 0.14, 2.1], air: 12500,
    blast: [[110, 0.15, 0.75], [270, 0.115, 0.8], [700, 0.07, 0.66], [1700, 0.045, 0.52], [4200, 0.026, 0.42], [9000, 0.013, 0.28]], slap: [0.085, 0.55], room: 0.26,
    tail: { len: 2.6, d: 3, dark: 5500, far: true, low: 48 } },
  // Segunda leva
  galil: { peak: 0.92, len: 0.42, drive: 2.3, crack: [3000, 0.0022, 0.7], shock: [[1250, 0.8], [215, 1.1]], low: [60, 150, 0.04, 0.75], air: 9000, // seca e metálica, sem a madeira da AK
    blast: [[300, 0.036, 0.4], [760, 0.036, 0.9], [1700, 0.022, 0.5], [3400, 0.01, 0.26]], mech: [0.044, 0.24, 1650, 1.15], room: 0.13, tail: { len: 1.35, d: 0.5, dark: 7000 } },
  sg553: { peak: 0.93, len: 0.4, drive: 1.9, crack: [5000, 0.0042, 1], shock: [[2100, 1.1], [240, 1.1]], low: [70, 175, 0.032, 0.8], air: 13000, // cano curto: estalo largo
    blast: [[260, 0.034, 0.42], [900, 0.022, 0.3], [2700, 0.026, 0.62], [5600, 0.018, 0.46], [10000, 0.008, 0.24]], mech: [0.04, 0.17, 2050, 1], room: 0.11, tail: { len: 1.35, d: 0.5, dark: 8500 } },
  aug: { peak: 0.9, len: 0.38, drive: 1.6, crack: [3600, 0.0024, 0.7], shock: [[1300, 0.9], [330, 0.9]], low: [100, 240, 0.034, 0.75], air: 8200, // caixa de polímero fechada: mais redonda
    blast: [[480, 0.032, 0.62], [1250, 0.028, 0.6], [2400, 0.013, 0.32], [5000, 0.007, 0.2]], mech: [0.046, 0.14, 1500, 0.9], room: 0.08, tail: { len: 1.3, d: 0.46, dark: 7000 } },
  mac10: { peak: 0.88, len: 0.24, drive: 1.9, crack: [2100, 0.0015, 0.5], shock: [[820, 0.8], [260, 1]], low: [95, 230, 0.018, 0.75], air: 7000, // .45 com ferrolho aberto: pancada e lata
    blast: [[420, 0.02, 0.62], [950, 0.017, 0.6], [2100, 0.009, 0.3], [4600, 0.005, 0.16]], mech: [0.022, 0.32, 1500, 1], room: 0.08, tail: { len: 0.9, d: 0.26, dark: 5500 } },
  mp8: { peak: 0.88, len: 0.22, drive: 1.35, crack: [5200, 0.0019, 0.9], shock: [[2300, 1], [520, 0.6]], low: [170, 360, 0.011, 0.35], air: 15000, // calibre miúdo e rápido: estalido fino
    blast: [[900, 0.01, 0.24], [2200, 0.011, 0.46], [4800, 0.009, 0.44], [9500, 0.005, 0.28]], mech: [0.02, 0.17, 3300, 0.6], room: 0.06, tail: { len: 0.9, d: 0.24, dark: 9500 } },
  scout: { peak: 0.96, len: 0.75, drive: 2.4, crack: [4200, 0.005, 1.35], shock: [[1900, 1.5], [360, 1.1], [120, 1.4]], low: [52, 140, 0.07, 1.1], air: 14000, // rachada de fuzil de caça, bem menos grave que a AWP
    blast: [[210, 0.07, 0.42], [620, 0.05, 0.5], [1600, 0.038, 0.6], [3900, 0.026, 0.5], [8500, 0.013, 0.3]], slap: [0.07, 0.4], room: 0.18, tail: { len: 2.1, d: 1.3, dark: 7500, low: 70 } },
  glock: { peak: 0.88, len: 0.25, drive: 1.7, crack: [2700, 0.0015, 0.7], shock: [[1150, 0.9], [430, 0.9]], low: [150, 340, 0.02, 0.7], air: 9500,
    blast: [[800, 0.018, 0.55], [1900, 0.014, 0.5], [3800, 0.007, 0.26], [7000, 0.0035, 0.14]], mech: [0.024, 0.19, 2300, 0.8], room: 0.06, tail: { len: 0.9, d: 0.26, dark: 6500 } },
  usp: { peak: 0.7, len: 0.24, drive: 1.15, crack: [1500, 0.003, 0.16], shock: [[420, 0.55], [190, 0.7]], low: [110, 260, 0.027, 0.6], air: 3100, // silenciador: sopro abafado e o ferrolho aparecendo
    blast: [[330, 0.024, 0.5], [800, 0.026, 0.5], [1700, 0.018, 0.26]], mech: [0.026, 0.24, 2600, 0.7], room: 0.02, tail: { len: 0.7, d: 0.16, dark: 2600 } },
  fiveseven: { peak: 0.9, len: 0.28, drive: 1.35, crack: [6000, 0.0034, 1.15], shock: [[2600, 1.2], [600, 0.6]], low: [190, 420, 0.012, 0.35], air: 16000,
    blast: [[1100, 0.012, 0.22], [2900, 0.016, 0.5], [6400, 0.013, 0.55], [11000, 0.007, 0.34]], mech: [0.03, 0.12, 3000, 0.65], room: 0.07, tail: { len: 1, d: 0.3, dark: 10500 } },
};
let dry = {}; // tiros secos guardados até a cauda ser calculada
function* shotDry(t, id, v) {
  const g = GUNS[id], k = t.vary(0.035), [cf, cd, cg] = g.crack, [lo, hi, ld, lg] = g.low;
  t.noise({ d: cd, a: 0.00008, g: cg, type: 'hp', f0: cf * k });
  for (const [f, a] of g.shock) t.shock({ f: f * k, g: a * t.vary(0.08) });
  t.strike({ g: lg, lo: lo * k, hi: hi * k, n: 7, d: ld, damp: 0.4, tilt: 0.1, dur: 0.003, grit: 0.25 });
  yield;
  // cada faixa entra uma fração de milissegundo depois da outra: a rajada "abre" em vez de ligar de uma vez
  for (const [f, d, a] of g.blast) { t.noise({ at: t.rnd() * 0.0006, a: 0.0007, d: d * t.vary(0.12), g: a * t.vary(0.1), type: 'bp', f0: f * k * 1.12, f1: f * k * 0.8, fd: d * 2, q: 0.62 }); if (d > 0.03) yield; }
  yield;
  if (g.wood) t.strike({ at: 0.0008, g: g.wood[3], lo: g.wood[0], hi: g.wood[1], n: 9, d: g.wood[2], dur: 0.0015, grit: 0.6 }); // coronha e guarda-mão de madeira
  if (g.slap) { const [at, a] = g.slap; t.noise({ at, a: 0.004, d: 0.03, g: a, type: 'bp', f0: 900, f1: 420, q: 0.5 }); t.noise({ at: at * 1.31, a: 0.006, d: 0.04, g: a * 0.5, type: 'bp', f0: 600, f1: 300, q: 0.5 }); }
  t.drive(g.drive);
  t.punch(ld * 0.7 + 0.008, 0.3); // depois da saturação, devolve o ataque: sem isto a rajada vira uma parede de som
  yield;
  // primeiras rebatidas no chão e nas caixas: curtas, irregulares
  for (let i = 0; i < 6; i++) { const at = 0.007 + i * 0.009 + t.rnd() * 0.007; t.noise({ at, a: 0.0006, d: 0.004 + at * 0.12, g: g.room * 0.86 ** i * t.vary(0.4), f0: 5200 - i * 620, f1: 900 }); }
  yield;
  t.soften(g.air);
  yield;
  if (g.mech) { const [at, a, f, size] = g.mech, m = at * t.vary(0.08); t.clank(m, a, f * k, size); t.clank(m + 0.02 * size, a * 0.6, f * 1.2 * k, size * 0.8); t.thud(m, a * 0.6, f * 0.1, f * 0.28, 0.012 * size); }
  if (g.spring) t.strike({ at: g.spring[0], g: g.spring[1], lo: g.spring[2], hi: 7500, n: 40, d: 0.026, dur: 0.02, grit: 1 }); // mola do ferrolho dentro da coronha
  yield;
  const out = t.finish(g.peak * t.vary(0.02), 0.06);
  if (v < 2) dry[id + v] = out[0].slice();
  return out;
}
// Cauda ao ar livre: o próprio tiro ecoando no pátio.
function* shotTail(t, id, v) {
  const g = GUNS[id], { d, dark, far, low = 105 } = g.tail, name = far ? 'valley' : 'yard';
  yield* convolve(t, dry[id + v], name, far ? VALLEY : YARD, v === 1);
  dry[id + v] = null;
  const fall = Math.exp(-1 / (d * RATE));
  for (const c of t.ch) { let e = 1; for (let i = 0; i < c.length; i++) { c[i] *= e; e *= fall; } }
  t.lighten(low); t.soften(dark);
  yield;
  return t.finish(0.5, 0.25);
}

// ---------- Manuseio: cada arma tem tom (freq) e tamanho próprios ----------
const HANDLING = {
  ak47: { f: 1150, size: 1.3, travel: 0.13 }, m4: { f: 1800, size: 0.95, travel: 0.1 }, parafal: { f: 900, size: 1.6, travel: 0.15 },
  r9: { f: 2300, size: 0.8, travel: 0.06 }, deagle: { f: 1350, size: 1.25, travel: 0.085 }, awp: { f: 820, size: 1.8, travel: 0.17 },
};
const HANDLING2 = { // segunda leva; entra no fim da lista
  galil: { f: 1050, size: 1.4, travel: 0.135 }, sg553: { f: 1500, size: 1.1, travel: 0.115 }, aug: { f: 1650, size: 1, travel: 0.105 }, scout: { f: 1250, size: 1.35, travel: 0.14 },
  mac10: { f: 1450, size: 1.05, travel: 0.085 }, mp8: { f: 2500, size: 0.75, travel: 0.07 }, glock: { f: 2050, size: 0.8, travel: 0.058 }, usp: { f: 1850, size: 0.9, travel: 0.065 }, fiveseven: { f: 2700, size: 0.7, travel: 0.062 },
};
const gunParts = {
  * start(t, h) { t.cloth(0, 0.2, 0.3); t.clank(0.05, 0.3, h.f * 0.9, h.size * 0.7); yield; t.rattle(0.11, 0.14, h.f * 1.4, 3, 0.022); t.thud(0.05, 0.25, 110, 260, 0.012); },
  * magout(t, h) { // trava, carregador solta, raspa no poço e sai
    t.clank(0, 0.5, h.f * 1.5, h.size * 0.65); t.clank(0.016, 0.55, h.f * 0.85, h.size); yield;
    t.slide(0.022, h.travel, 0.5, h.f * 1.1, 0.7); yield;
    const at = 0.02 + h.travel * 0.85; t.clank(at, 0.42, h.f * 0.7, h.size * 1.1); t.thud(at, 0.4, 120, 330, 0.014); t.rattle(at + 0.018, 0.16, h.f * 1.2, 3, 0.016); t.cloth(at, 0.12, 0.12);
  },
  * magin(t, h) { // encosta, sobe raspando, assenta com a palma da mão
    t.clank(0, 0.25, h.f * 1.2, h.size * 0.7); t.slide(0.004, h.travel * 0.55, 0.45, h.f * 0.9, 1.4); yield;
    const at = h.travel * 0.5;
    t.thud(at, 1, 95, 300, 0.02 * h.size); t.clank(at, 0.85, h.f * 0.75, h.size * 1.25); yield;
    t.clank(at + 0.024, 0.55, h.f * 1.7, h.size * 0.65); t.rattle(at + 0.045, 0.16, h.f * 1.5, 4, 0.014); t.cloth(at, 0.1, 0.14);
  },
  * bolt(t, h) { // puxa, bate no fim do curso, solta e fecha com força
    t.clank(0, 0.32, h.f * 1.35, h.size * 0.6); t.slide(0.006, h.travel, 0.6, h.f, 1.4); yield;
    t.clank(h.travel, 0.6, h.f * 0.95, h.size); t.thud(h.travel, 0.3, 130, 340, 0.014); yield;
    const back = h.travel * 1.45; t.slide(h.travel * 1.12, h.travel * 0.36, 0.5, h.f * 1.5, 0.7); yield;
    t.clank(back, 1, h.f * 0.8, h.size * 1.3); t.thud(back, 0.85, 90, 280, 0.018 * h.size); yield;
    t.clank(back + 0.013, 0.4, h.f * 1.6, h.size * 0.7); t.rattle(back + 0.03, 0.15, h.f * 1.8, 4, 0.013);
  },
  * end(t, h) { t.cloth(0, 0.17, 0.26); t.thud(0.045, 0.35, 100, 260, 0.014); yield; t.clank(0.045, 0.24, h.f * 0.8, h.size * 0.8); t.rattle(0.07, 0.07, h.f * 1.5, 2, 0.02); },
};
const PEAK = { start: 0.3, magout: 0.5, magin: 0.62, bolt: 0.68, end: 0.24 };
const python = {
  * start(t) { t.cloth(0, 0.16, 0.25); t.clank(0.03, 0.36, 2000, 0.7); yield; t.rattle(0.07, 0.1, 2600, 2, 0.02); },
  * magout(t) { // tambor abre, vareta empurra, seis cápsulas caem
    t.clank(0, 0.8, 1450, 1.15); t.thud(0.002, 0.4, 130, 360, 0.014); t.clank(0.028, 0.4, 2100, 0.8); yield;
    t.slide(0.09, 0.07, 0.5, 1500, 1.5); t.clank(0.15, 0.55, 1250, 1); yield;
    for (let i = 0; i < 6; i++) { const at = 0.29 + i * 0.034 + t.rnd() * 0.03; t.strike({ at, g: 0.24 * t.vary(0.4), lo: 2100 * t.vary(0.12), hi: 11000, n: 10, d: 0.022, dur: 0.0002, grit: 0.7 }); if (i % 2) t.strike({ at: at + 0.045 + t.rnd() * 0.04, g: 0.09, lo: 2500, hi: 11000, n: 8, d: 0.014, dur: 0.0002, grit: 0.7 }); }
  },
  * magin(t) { for (let i = 0; i < 3; i++) t.clank(i * 0.021 + t.rnd() * 0.004, 0.32 + i * 0.1, 1900 - i * 150, 0.75); yield; t.thud(0.07, 0.8, 110, 320, 0.018); t.clank(0.07, 0.8, 1200, 1.15); yield; t.clank(0.13, 0.32, 2300, 0.7); t.cloth(0.04, 0.14, 0.12); },
  * bolt(t) { // tambor gira e fecha
    for (let i = 0; i < 5; i++) t.strike({ at: i * (0.014 + i * 0.002), g: 0.2 + i * 0.02, lo: 1700 * t.vary(0.1), hi: 11000, n: 10, d: 0.007, dur: 0.0003, grit: 0.8 }); yield;
    t.clank(0.115, 1, 1150, 1.4); t.thud(0.115, 0.8, 105, 300, 0.02); yield; t.clank(0.129, 0.45, 2200, 0.8); t.rattle(0.15, 0.12, 2600, 3, 0.014);
  },
  * end(t) { t.cloth(0, 0.14, 0.24); t.clank(0.05, 0.32, 1700, 0.8); t.thud(0.05, 0.25, 120, 280, 0.012); },
};

// ---------- Facas ----------
// Vento: turbulência larga que clareia com a velocidade; o pico cai no instante do golpe.
const whoosh = (time, hitAt, f0, f1, g) => function* (t) {
  const at = time * hitAt, dur = Math.min(time * 0.62, at * 1.9), k = t.vary(0.08), from = Math.max(0, at - dur * 0.62);
  t.rub({ at: from, dur, g, f0: f0 * k, f1: f1 * k, q: 0.75, peak: 0.62, rough: 0.35, grain: 0.012 }); yield;
  t.rub({ at: from + dur * 0.2, dur: dur * 0.7, g: g * 0.35, f0: f1 * 1.5 * k, f1: f1 * 2.4 * k, q: 0.6, peak: 0.55, rough: 0.5, grain: 0.008 });
  t.cloth(from, dur * 1.1, g * 0.4);
  return t.finish(g, 0.03);
};

// ---------- Superfícies ----------
// Passo: calcanhar, rolagem do pé, ponta, grão do chão e um fio de equipamento. `k` afina, `s` alonga entre calcanhar e ponta.
const STEP = {
  * concrete(t, k, s = 1) {
    const toe = (0.052 + t.rnd() * 0.012) * s;
    t.thud(0, 0.6, 82 * k, 260 * k, 0.016); t.strike({ g: 0.6, lo: 240 * k, hi: 2100 * k, n: 11, d: 0.008, dur: 0.0012, grit: 0.6 }); t.noise({ d: 0.0045, g: 0.16, f0: 3800 * k, f1: 1500 }); yield;
    t.grains({ dur: 0.085, n: 16, g: 0.3, f0: 2200, f1: 7000 }); yield;
    t.thud(toe, 0.34, 100 * k, 280 * k, 0.012); t.rub({ at: toe - 0.012, dur: 0.07, g: 0.12, f0: 1500 * k, f1: 2700 * k, q: 0.55, rough: 0.85, grain: 0.003, peak: 0.3 });
  },
  * metal(t, k, s = 1) { // chapa: muitos modos curtos, nenhum manda
    const toe = (0.055 + t.rnd() * 0.012) * s;
    t.thud(0, 0.45, 95 * k, 270 * k, 0.016); t.strike({ g: 0.8, lo: 170 * k, hi: 3400 * k, n: 30, d: 0.05, damp: 0.5, dur: 0.0011, grit: 0.55, tilt: 0.4 }); yield;
    t.noise({ d: 0.004, g: 0.14, type: 'bp', f0: 2400 * k }); t.strike({ at: toe, g: 0.26, lo: 210 * k, hi: 4200 * k, n: 18, d: 0.034, dur: 0.0009, grit: 0.7, tilt: 0.3 }); yield;
    t.rub({ at: toe - 0.01, dur: 0.055, g: 0.06, f0: 2300, f1: 3200, q: 0.6, rough: 0.9, grain: 0.003 });
  },
  * wood(t, k, s = 1) { // tábua oca
    const toe = (0.056 + t.rnd() * 0.012) * s;
    t.thud(0, 0.42, 85 * k, 220 * k, 0.022); t.strike({ g: 1, lo: 120 * k, hi: 980 * k, n: 11, d: 0.03, damp: 0.6, dur: 0.0016, grit: 0.45 }); t.noise({ d: 0.004, g: 0.13, f0: 2600 * k }); yield;
    t.strike({ at: toe, g: 0.33, lo: 160 * k, hi: 1300 * k, n: 9, d: 0.02, dur: 0.0013, grit: 0.6 }); t.rub({ at: toe - 0.01, dur: 0.06, g: 0.055, f0: 1100, f1: 1900, q: 0.6, rough: 0.85, grain: 0.005 }); yield;
    t.grains({ dur: 0.07, n: 5, g: 0.13, f0: 1500, f1: 4000 });
  },
  * sand(t, k, s = 1) { // areia cede: som macio que cresce e esmigalha
    t.noise({ a: 0.007, d: 0.022, g: 0.34, f0: 330 * k, f1: 150 }); t.thud(0.002, 0.26, 75 * k, 190 * k, 0.017); yield;
    t.grains({ at: 0.002, dur: 0.075 * s, n: 42, g: 0.42, f0: 1100 * k, f1: 5200 * k, d: 0.0022, bias: 1 }); yield;
    t.rub({ dur: 0.1 * s, g: 0.16, f0: 1300 * k, f1: 2300 * k, q: 0.5, rough: 0.9, grain: 0.0035, peak: 0.35 }); t.rub({ at: 0.06 * s, dur: 0.1, g: 0.12, f0: 2100 * k, f1: 1500 * k, q: 0.55, rough: 0.92, grain: 0.004, peak: 0.3 }); yield;
    t.grains({ at: 0.065 * s, dur: 0.09, n: 24, g: 0.26, f0: 1500 * k, f1: 6000 * k, d: 0.0018 });
  },
};
// Empurrão do pulo: só a sola raspando, sem batida.
const PUSH = {
  concrete(t) { t.rub({ at: 0.004, dur: 0.075, g: 0.3, f0: 900, f1: 1900, q: 0.5, rough: 0.8, grain: 0.004, peak: 0.45 }); t.grains({ dur: 0.08, n: 8, g: 0.18, f0: 1800, f1: 4500 }); },
  metal(t) { t.rub({ at: 0.004, dur: 0.07, g: 0.26, f0: 1000, f1: 1900, q: 0.5, rough: 0.8, grain: 0.004 }); t.noise({ at: 0.012, a: 0.006, d: 0.016, g: 0.18, f0: 420, f1: 200 }); },
  wood(t) { t.rub({ at: 0.004, dur: 0.08, g: 0.24, f0: 700, f1: 1400, q: 0.5, rough: 0.8, grain: 0.005 }); t.noise({ at: 0.01, a: 0.006, d: 0.018, g: 0.22, f0: 330, f1: 170 }); },
  sand(t) { t.rub({ dur: 0.11, g: 0.3, f0: 1000, f1: 2100, q: 0.5, rough: 0.9, grain: 0.0035, peak: 0.4 }); t.grains({ at: 0.01, dur: 0.12, n: 26, g: 0.24, f0: 1300, f1: 4800, bias: 1 }); },
};
const IMPACT = {
  * glass(t, k) { // estalo fino, trinca e cacos miúdos caindo
    t.noise({ d: 0.0016, a: 0.0001, g: 0.6, type: 'hp', f0: 3600 }); t.shock({ f: 620 * k, g: 0.5 }); t.strike({ g: 0.9, lo: 1500 * k, hi: 12500, n: 34, d: 0.03, damp: 0.4, tilt: 0.12, dur: 0.0002, grit: 0.7 }); yield;
    t.strike({ at: 0.006, g: 0.35, lo: 420 * k, hi: 1900 * k, n: 9, d: 0.026, dur: 0.0006 }); yield; t.grains({ at: 0.012, dur: 0.3, n: 26, g: 0.32, f0: 3800, f1: 11000, d: 0.0045 });
  },
  * concrete(t, k) { // lasca seca, miolo do concreto e pedrinhas caindo
    t.noise({ d: 0.0024, a: 0.0001, g: 0.7, type: 'hp', f0: 1900 }); t.shock({ f: 520 * k, g: 0.9 }); t.strike({ g: 0.7, lo: 260 * k, hi: 3600 * k, n: 14, d: 0.011, dur: 0.0005, grit: 0.7 }); yield;
    t.noise({ a: 0.001, d: 0.02, g: 0.3, type: 'bp', f0: 1500 * k, f1: 800, q: 0.6 }); t.noise({ at: 0.006, a: 0.01, d: 0.05, g: 0.07, type: 'bp', f0: 2600, q: 0.5 }); yield;
    t.grains({ at: 0.02, dur: 0.24, n: 20, g: 0.3, f0: 1800, f1: 7000, d: 0.002 });
  },
  * metal(t, k) { // chapa furada: pancada opaca com brilho denso que morre rápido
    t.noise({ d: 0.0018, a: 0.0001, g: 0.7, type: 'hp', f0: 2800 }); t.shock({ f: 480 * k, g: 0.8 }); t.strike({ g: 1.1, lo: 330 * k, hi: 7500 * k, n: 48, d: 0.062, damp: 0.45, tilt: 0.2, dur: 0.0004, grit: 0.6 }); yield;
    t.strike({ at: 0.004, g: 0.35, lo: 180 * k, hi: 800 * k, n: 8, d: 0.03, dur: 0.001 }); t.noise({ at: 0.002, d: 0.012, g: 0.16, type: 'bp', f0: 3800, q: 0.6 }); yield; t.grains({ at: 0.02, dur: 0.12, n: 7, g: 0.12, f0: 3500, f1: 8000 });
  },
  * wood(t, k) { t.noise({ d: 0.002, a: 0.0001, g: 0.45, type: 'bp', f0: 2600 }); t.shock({ f: 340 * k, g: 0.8 }); t.strike({ g: 1.1, lo: 190 * k, hi: 2300 * k, n: 15, d: 0.022, dur: 0.0007, grit: 0.55 }); yield; t.noise({ d: 0.011, g: 0.2, type: 'bp', f0: 900, q: 0.6 }); t.grains({ at: 0.006, dur: 0.12, n: 13, g: 0.32, f0: 1200, f1: 4500, d: 0.0024 }); },
  * sand(t, k) { t.shock({ f: 150 * k, g: 0.8 }); t.noise({ a: 0.0015, d: 0.02, g: 0.6, f0: 1500 * k, f1: 380 }); t.thud(0, 0.5, 70 * k, 190 * k, 0.018); yield; t.rub({ at: 0.012, dur: 0.17, g: 0.16, f0: 2700, f1: 1500, q: 0.5, rough: 0.8, peak: 0.25 }); yield; t.grains({ at: 0.02, dur: 0.24, n: 30, g: 0.22, f0: 1500, f1: 5500 }); },
};
const surfaces = ['concrete', 'metal', 'wood', 'sand'];
const targets = [...surfaces, 'glass']; // onde bala, faca e granada batem, mas ninguém pisa

// ---------- Lista de sons, na ordem em que são preparados (os de maior urgência primeiro) ----------
// add(nome, segundos, variações, receita(t, v), canais)
const list = [];
const add = (name, seconds, variants, make, channels = 1) => list.push({ name, seconds, variants, make, channels });

// Interface: toques físicos curtos e abafados, no material das armas
add('uiStart', 0.75, 1, function* (t) { t.thud(0, 1, 46, 130, 0.055); yield; t.clank(0, 0.4, 1100, 1.5); yield; t.slide(0.05, 0.09, 0.3, 1300, 1.4); yield; t.clank(0.15, 0.75, 900, 1.5); t.thud(0.15, 0.9, 70, 210, 0.03); yield; t.rattle(0.185, 0.12, 2000, 3, 0.02); t.noise({ at: 0.15, a: 0.012, d: 0.09, g: 0.07, f0: 1500, f1: 350 }); yield; t.soften(9000); yield; return t.finish(0.5, 0.08); }, 2);
add('uiResume', 0.26, 1, function* (t) { t.cloth(0, 0.1, 0.12); t.clank(0.012, 0.45, 1500, 0.8); yield; t.clank(0.06, 0.6, 1150, 1); t.thud(0.06, 0.5, 110, 300, 0.016); t.soften(8000); t.press(1.8); return t.finish(0.36); });
add('uiPause', 0.26, 1, function* (t) { t.thud(0, 0.5, 95, 280, 0.018); t.clank(0, 0.7, 1000, 1.1); yield; t.clank(0.055, 0.4, 1400, 0.7); t.cloth(0.03, 0.13, 0.1); t.soften(7500); t.press(1.8); return t.finish(0.36); });
add('uiMenu', 0.3, 1, function* (t) { t.thud(0, 0.9, 70, 210, 0.028); t.clank(0, 0.5, 900, 1.2); yield; t.noise({ at: 0.01, a: 0.01, d: 0.035, g: 0.06, f0: 900, f1: 300 }); t.soften(6500); t.press(1.8); return t.finish(0.36); });
add('uiTick', 0.07, 1, function* (t) { t.clank(0, 0.5, 1500, 0.7); t.thud(0, 0.3, 160, 420, 0.007); t.soften(8000); return t.finish(0.32); });

for (const id of ['ak47', 'r9', 'awp', 'm4', 'parafal', 'deagle', 'python']) {
  add(`shot.${id}`, GUNS[id].len, 4, (t, v) => shotDry(t, id, v));
  add(`tail.${id}`, GUNS[id].tail.len, 2, (t, v) => shotTail(t, id, v), 2);
}
for (const s of surfaces) for (const foot of ['L', 'R']) {
  add(`step.${s}.${foot}`, 0.27, 4, function* (t) {
    yield* STEP[s](t, (foot === 'L' ? 0.95 : 1.05) * t.vary(0.05)); yield;
    t.cloth(0.015, 0.2, 0.035); if (t.rnd() < 0.5) t.rattle(0.03 + t.rnd() * 0.05, 0.03, 2300, 2, 0.025); // calça, alça e fivela
    t.press(1.9); return t.finish(0.5 * t.vary(0.06));
  });
}
for (const s of targets) add(`impact.${s}`, 0.42, 4, function* (t) { yield* IMPACT[s](t, t.vary(0.12)); t.press(s === 'sand' ? 1.4 : 3.4); return t.finish(0.6, 0.05); });
for (const s of surfaces) {
  add(`land.${s}`, 0.42, 3, function* (t) { // corpo, duas botas quase juntas, equipamento que assenta
    t.thud(0, 1.25, 52, 150, 0.038); yield; yield* STEP[s](t, 0.84 * t.vary(0.04), 0.35); yield;
    t.thud(0.017 + t.rnd() * 0.008, 0.8, 60, 170, 0.026); t.cloth(0.01, 0.25, 0.19); yield; t.rattle(0.035, 0.15, 1500, 4, 0.024); t.rattle(0.05, 0.08, 2600, 3, 0.03); t.press(1.6); return t.finish(0.7, 0.04);
  });
  add(`jump.${s}`, 0.3, 3, function* (t) { // só roupa, equipamento e a sola raspando: fica ao fundo
    t.cloth(0, 0.24, 0.4); yield; PUSH[s](t); t.cloth(0.07, 0.18, 0.2); t.soften(2600); return t.finish(0.3, 0.04);
  });
}
// Retorno de acerto: seco e físico
add('hit', 0.12, 4, function* (t) { const k = t.vary(0.05); t.noise({ d: 0.0016, a: 0.0001, g: 0.55, type: 'bp', f0: 2900 * k, q: 0.6 }); t.shock({ f: 420 * k, g: 0.9 }); t.strike({ g: 0.95, lo: 330 * k, hi: 3400 * k, n: 15, d: 0.0095, dur: 0.0006, grit: 0.55 }); t.noise({ at: 0.001, d: 0.007, g: 0.2, type: 'bp', f0: 750, q: 0.7 }); t.press(3); return t.finish(0.5); });
// Tiro na cabeça: capacete racha (estalo), casco vibra (brilho denso e curto) e um soco grave por baixo
add('ding', 0.62, 3, function* (t) {
  const k = t.vary(0.03);
  t.noise({ d: 0.0022, a: 0.00008, g: 0.8, type: 'hp', f0: 2600 }); t.shock({ f: 1500, g: 1.1 }); t.shock({ f: 170, g: 0.9 }); t.thud(0, 1.05, 58, 165, 0.036); yield;
  t.strike({ g: 1.25, lo: 1300 * k, hi: 4200 * k, n: 34, d: 0.062, damp: 0.3, tilt: 0.05, dur: 0.0003, grit: 0.5 }); yield;
  t.strike({ g: 0.95, lo: 4000 * k, hi: 9000 * k, n: 60, d: 0.03, damp: 0.6, tilt: 0.2, dur: 0.0002, grit: 0.6 }); yield;
  t.strike({ g: 0.85, lo: 420 * k, hi: 1500 * k, n: 13, d: 0.026, dur: 0.0007, grit: 0.5 }); t.noise({ d: 0.016, g: 0.3, type: 'bp', f0: 620, q: 0.7 }); t.drive(1.5); yield;
  t.strike({ at: 0.021, g: 0.26, lo: 1700 * k, hi: 9500, n: 34, d: 0.038, dur: 0.0003, grit: 0.7 }); t.grains({ at: 0.015, dur: 0.12, n: 12, g: 0.09, f0: 3000, f1: 8000 }); t.noise({ at: 0.01, a: 0.015, d: 0.06, g: 0.025, f0: 3500, f1: 900 });
  return t.finish(0.85, 0.1);
}, 2);
add('kill', 0.4, 2, function* (t) { t.thud(0, 0.8, 62, 190, 0.038); t.shock({ f: 260, g: 0.7 }); yield; t.strike({ g: 0.9, lo: 230, hi: 1900, n: 18, d: 0.03, dur: 0.0013, grit: 0.55 }); t.noise({ d: 0.02, g: 0.32, type: 'bp', f0: 480, q: 0.7 }); t.press(2); return t.finish(0.6, 0.06); });
add('kill.head', 0.6, 2, function* (t) { t.thud(0, 1.6, 38, 112, 0.075); t.shock({ f: 105, g: 1.1 }); yield; t.strike({ g: 0.6, lo: 150, hi: 1300, n: 18, d: 0.05, dur: 0.002, grit: 0.55 }); t.noise({ a: 0.002, d: 0.035, g: 0.28, type: 'bp', f0: 300, q: 0.7 }); t.drive(1.5); yield; t.noise({ at: 0.01, a: 0.02, d: 0.09, g: 0.05, f0: 900, f1: 220 }); return t.finish(0.7, 0.1); }, 2);
// Sequência de abates: o mesmo carimbo de metal, cada vez mais pesado e mais fundo
for (let c = 1; c <= 5; c++) add(`streak.${c}`, 0.36 + c * 0.08, 1, function* (t) {
  const w = (c - 1) / 4, deep = 1 - w * 0.35;
  t.thud(0, 0.5 + w * 0.5, 80 * deep, 210 * deep, 0.024 + w * 0.045); t.clank(0, 0.5, 950 * deep, 1.1 + w * 0.8); yield;
  t.strike({ g: 0.55 + w * 0.45, lo: 420 * deep, hi: 5200, n: 40, d: 0.022 + w * 0.03, dur: 0.0009, grit: 0.6, tilt: 0.4 }); yield;
  if (c > 2) { t.thud(0.05, 0.3 + w * 0.5, 60, 170, 0.035); t.strike({ at: 0.05, g: 0.12 + w * 0.2, lo: 500, hi: 4000, n: 30, d: 0.026, dur: 0.001, grit: 0.7 }); }
  t.noise({ at: 0.006, a: 0.018, d: 0.03 + w * 0.08, g: 0.03 + w * 0.05, f0: 1800, f1: 400 }); t.press(1.8 + w * 0.8); t.soften(9000);
  return t.finish(0.5 + w * 0.25, 0.08);
}, 2);
add('death', 0.75, 3, function* (t) { // joelhos, corpo e equipamento no chão
  const k = t.vary(0.08), fall = 0.13 + t.rnd() * 0.03; t.cloth(0, 0.3, 0.26); t.thud(0, 0.8, 70 * k, 200 * k, 0.026); yield;
  t.thud(fall, 1.5, 46 * k, 135 * k, 0.045); t.noise({ at: fall, a: 0.002, d: 0.025, g: 0.22, f0: 900, f1: 300 }); t.cloth(fall, 0.3, 0.3); yield;
  t.clank(fall + 0.03, 0.26, 950, 1.5); t.rattle(fall + 0.06, 0.18, 1500, 5, 0.035); t.thud(fall + 0.12, 0.4, 90, 240, 0.02); return t.finish(0.7, 0.08);
});
add('respawn', 0.42, 2, function* (t) { t.rub({ dur: 0.3, g: 0.2, f0: 380, f1: 950, q: 0.5, rough: 0.3, grain: 0.015, peak: 0.55 }); t.cloth(0.05, 0.28, 0.22); yield; t.thud(0.16, 0.6, 80, 230, 0.022); t.rattle(0.18, 0.1, 1700, 3, 0.025); t.soften(5000); return t.finish(0.5, 0.05); });
add('casing', 0.42, 5, function* (t) { // latão quicando: cada toque com modos próprios
  const k = t.vary(0.1); let at = 0, g = 0.5, gap = 0.09 + t.rnd() * 0.05;
  for (let i = 0; i < 5; i++) { t.strike({ at, g, lo: 2300 * k * t.vary(0.08), hi: 12500, n: 18, d: 0.017, damp: 0.4, tilt: 0.05, dur: 0.00018, grit: 0.6 }); at += gap; gap *= 0.5 + t.rnd() * 0.15; g *= 0.5 + t.rnd() * 0.15; }
  yield; t.grains({ at, dur: 0.05, n: 3, g: 0.03, f0: 3500, f1: 7000 }); t.press(1.8); return t.finish(0.4, 0.04);
});
add('dry', 0.12, 3, function* (t) { t.clank(0, 0.75, 1900 * t.vary(0.06), 0.75); t.clank(0.019, 0.32, 2600, 0.6); t.thud(0, 0.25, 200, 480, 0.006); return t.finish(0.5); });

for (const id in HANDLING) for (const part in gunParts) {
  add(`${id}.${part}`, part === 'bolt' ? HANDLING[id].travel * 1.45 + 0.22 : 0.34, 1, function* (t) { yield* gunParts[part](t, HANDLING[id]); t.press(1.7); return t.finish(PEAK[part]); });
}
for (const part in python) add(`python.${part}`, part === 'magout' ? 0.68 : 0.34, 1, function* (t) { yield* python[part](t); t.press(1.7); return t.finish(PEAK[part]); });
add('awp.open', 0.36, 2, function* (t) { t.clank(0, 0.6, 1050, 1.4); t.thud(0, 0.4, 130, 340, 0.013); yield; t.clank(0.028, 0.3, 1500, 0.9); t.slide(0.05, 0.17, 0.65, 900, 1.5); yield; t.clank(0.21, 0.8, 760, 1.7); t.thud(0.21, 0.55, 95, 280, 0.022); t.rattle(0.235, 0.12, 1700, 3, 0.016); return t.finish(0.62); });
add('awp.close', 0.38, 2, function* (t) { t.slide(0, 0.15, 0.65, 1150, 0.7); yield; t.clank(0.14, 0.95, 820, 1.7); t.thud(0.14, 0.9, 85, 270, 0.026); yield; t.clank(0.2, 0.6, 1300, 1.1); t.thud(0.2, 0.35, 140, 360, 0.012); t.rattle(0.225, 0.1, 1900, 3, 0.015); return t.finish(0.68); });

add('equip.rifle', 0.42, 3, function* (t) { t.cloth(0, 0.26, 0.32); t.thud(0.13, 0.65, 90, 270, 0.02); t.clank(0.13, 0.55, 1150 * t.vary(0.08), 1.25); yield; t.clank(0.2, 0.32, 1700, 0.8); t.rattle(0.22, 0.12, 1900, 4, 0.02); return t.finish(0.42, 0.04); });
add('equip.pistol', 0.32, 3, function* (t) { t.cloth(0, 0.17, 0.28); t.rub({ at: 0.01, dur: 0.07, g: 0.13, f0: 1300, f1: 2100, rough: 0.7 }); t.clank(0.08, 0.5, 2000 * t.vary(0.08), 0.85); yield; t.thud(0.08, 0.4, 140, 380, 0.011); t.clank(0.122, 0.34, 2700, 0.65); return t.finish(0.38, 0.03); });
add('equip.python', 0.36, 2, function* (t) { t.cloth(0, 0.18, 0.28); t.clank(0.09, 0.6, 1450, 1.05); t.thud(0.09, 0.45, 120, 330, 0.014); yield; for (let i = 0; i < 4; i++) t.strike({ at: 0.135 + i * 0.022, g: 0.16, lo: 1900 * t.vary(0.1), hi: 10000, n: 9, d: 0.007, dur: 0.0003, grit: 0.8 }); return t.finish(0.4, 0.03); });
add('equip.sniper', 0.56, 2, function* (t) { t.cloth(0, 0.36, 0.36); t.thud(0.2, 0.95, 62, 200, 0.032); t.clank(0.2, 0.55, 780, 1.8); yield; t.clank(0.31, 0.42, 1200, 1.2); t.rattle(0.335, 0.12, 1500, 4, 0.022); return t.finish(0.46, 0.04); });
add('equip.m9', 0.5, 2, function* (t) { // lâmina saindo da bainha
  t.cloth(0, 0.14, 0.14); t.slide(0.01, 0.16, 0.42, 2100, 1.8); t.rub({ at: 0.01, dur: 0.165, g: 0.2, f0: 2200, f1: 5200, q: 0.6, rough: 0.6, grain: 0.004, peak: 0.75 }); yield;
  t.strike({ at: 0.15, g: 0.24, lo: 2500, hi: 13000, n: 22, d: 0.07, damp: 0.4, tilt: 0.05, dur: 0.02, grit: 1 }); return t.finish(0.36, 0.06);
});
add('equip.karambit', CONFIG.weapons.karambit.equip + 0.1, 2, function* (t) { // vento a cada volta, desacelerando
  let at = 0, gap = 0.085; const end = CONFIG.weapons.karambit.equip - 0.12;
  while (at + gap < end) { t.rub({ at, dur: gap * 1.3, g: 0.34 * (1 - at * 0.55), f0: 900 - at * 350, f1: 1900 - at * 800, q: 0.7, rough: 0.35, grain: 0.009, peak: 0.5 }); at += gap; gap *= 1.17; }
  yield; t.cloth(0, 0.2, 0.1); t.clank(end, 0.42, 1900, 0.95); t.thud(end, 0.45, 150, 400, 0.012); t.strike({ at: end, g: 0.1, lo: 2800, hi: 11000, n: 16, d: 0.045, dur: 0.0004 }); return t.finish(0.36, 0.05);
});
add('equip.butterfly', CONFIG.weapons.butterfly.equip + 0.12, 2, function* (t) { // trava solta, cabos batem a cada giro e fecham na mão
  const e = CONFIG.weapons.butterfly.equip; t.clank(0.02, 0.45, 2500, 0.7);
  for (const [i, u] of [0.24, 0.35, 0.47, 0.6, 0.72].entries()) {
    t.rub({ at: u * e - 0.05, dur: 0.11, g: 0.11, f0: 1500, f1: 2600, rough: 0.35, grain: 0.01 }); t.clank(u * e, 0.36 + (i % 2) * 0.16, (i % 2 ? 2000 : 2600) * t.vary(0.06), 0.85);
    t.strike({ at: u * e, g: 0.09, lo: 3000, hi: 11500, n: 14, d: 0.03, dur: 0.0003 }); yield;
  }
  t.clank(0.88 * e, 0.8, 1550, 1.15); t.thud(0.88 * e, 0.6, 140, 380, 0.014); t.clank(0.88 * e + 0.026, 0.38, 2300, 0.7); return t.finish(0.42, 0.05);
});
const { quick, heavy } = CONFIG.weapons.m9;
add('swing.quick', quick.time, 3, whoosh(quick.time, quick.hitAt, 700, 1900, 0.5));
add('swing.heavy', heavy.time * 0.8, 3, whoosh(heavy.time, heavy.hitAt, 320, 1050, 0.62));
add('stab', 0.28, 4, function* (t) { const k = t.vary(0.08); t.noise({ d: 0.006, g: 0.4, type: 'bp', f0: 1300 * k, q: 0.6 }); t.shock({ f: 260 * k, g: 0.8 }); t.thud(0, 0.85, 95 * k, 290 * k, 0.018); yield; t.strike({ g: 0.4, lo: 300, hi: 1900, n: 11, d: 0.009, dur: 0.0015, grit: 0.7 }); t.rub({ at: 0.008, dur: 0.09, g: 0.22, f0: 1500, f1: 700, q: 0.55, rough: 0.8, peak: 0.2 }); t.cloth(0.01, 0.15, 0.13); return t.finish(0.66, 0.03); });
add('stab.heavy', 0.38, 3, function* (t) { const k = t.vary(0.07); t.noise({ d: 0.01, g: 0.45, type: 'bp', f0: 900 * k, q: 0.6 }); t.shock({ f: 150 * k, g: 1.1 }); t.thud(0, 1.4, 58 * k, 190 * k, 0.034); yield; t.strike({ g: 0.5, lo: 220, hi: 1600, n: 12, d: 0.014, dur: 0.002, grit: 0.7 }); t.rub({ at: 0.012, dur: 0.13, g: 0.26, f0: 1200, f1: 500, q: 0.55, rough: 0.8, peak: 0.2 }); t.cloth(0.02, 0.2, 0.18); t.drive(1.3); return t.finish(0.78, 0.04); });
for (const s of targets) add(`knife.${s}`, 0.38, 3, function* (t) { yield* IMPACT[s](t, 1.15 * t.vary(0.08)); if (s !== 'sand') t.strike({ g: s === 'wood' ? 0.2 : 0.5, lo: 2200, hi: 12000, n: 24, d: 0.05, damp: 0.4, tilt: 0.1, dur: 0.0004, grit: 0.7 }); t.slide(0.004, 0.08, s === 'sand' ? 0.12 : 0.35, 2300, 0.7); t.press(s === 'sand' ? 1.2 : 2.6); return t.finish(0.55, 0.05); });
add('ads.in', 0.2, 3, function* (t) { t.cloth(0, 0.17, 0.3); t.clank(0.07, 0.09, 1500, 0.8); t.thud(0.06, 0.13, 130, 330, 0.01); return t.finish(0.16, 0.03); });
add('ads.out', 0.18, 2, function* (t) { t.cloth(0, 0.15, 0.3); return t.finish(0.12, 0.03); });
add('scope.in', 0.26, 2, function* (t) { t.cloth(0, 0.18, 0.24); t.slide(0.05, 0.08, 0.16, 1900, 1.3); t.clank(0.13, 0.38, 2100, 0.75); t.thud(0.13, 0.3, 150, 400, 0.01); return t.finish(0.3); });
add('scope.out', 0.2, 2, function* (t) { t.clank(0.01, 0.32, 1700, 0.75); t.cloth(0.02, 0.15, 0.24); return t.finish(0.24); });

// ---------- Granadas, compra e janelas ----------
add('equip.he', 0.38, 2, function* (t) { t.cloth(0, 0.22, 0.3); t.thud(0.12, 0.65, 100, 290, 0.018); t.clank(0.12, 0.5, 1150 * t.vary(0.07), 1.25); yield; t.clank(0.185, 0.24, 2200, 0.6); t.rattle(0.2, 0.09, 2300, 3, 0.018); return t.finish(0.4, 0.04); });
add('equip.flash', 0.36, 2, function* (t) { t.cloth(0, 0.19, 0.28); t.thud(0.1, 0.4, 140, 380, 0.012); t.clank(0.1, 0.46, 1750 * t.vary(0.07), 0.95); yield; t.clank(0.16, 0.24, 2700, 0.55); t.rattle(0.175, 0.08, 2900, 3, 0.016); return t.finish(0.36, 0.04); });
add('equip.smoke', 0.38, 2, function* (t) { t.cloth(0, 0.2, 0.28); t.thud(0.11, 0.5, 120, 330, 0.014); t.clank(0.11, 0.48, 1400 * t.vary(0.07), 1.1); yield; t.clank(0.17, 0.24, 2400, 0.58); return t.finish(0.38, 0.04); });
add('smoke.pop', 0.3, 2, function* (t) { t.thud(0, 0.9, 90, 300, 0.02); t.clank(0, 0.35, 1000 * t.vary(0.07), 1); yield; return t.finish(0.6, 0.05); });
add('smoke.gas', 3.4, 1, function* (t) { t.noise({ a: 0.05, d: 1.3, g: 0.5, type: 'bp', f0: 1500, f1: 900, q: 0.5 }); yield; return t.finish(0.3, 0.6); });
add('pin', 0.5, 3, function* (t) { // argola mexe, pino raspa e salta, alavanca estala
  const k = t.vary(0.05); for (let i = 0; i < 3; i++) t.strike({ at: 0.004 + i * 0.024 + t.rnd() * 0.008, g: 0.2 - i * 0.04, lo: 2700 * k, hi: 12500, n: 12, d: 0.02, dur: 0.0002, grit: 0.6, tilt: 0.05 }); yield;
  t.slide(0.08, 0.115, 0.55, 2100, 1.6); t.clank(0.195, 0.75, 2100 * k, 0.85); yield;
  t.strike({ at: 0.197, g: 0.36, lo: 2400 * k, hi: 12500, n: 24, d: 0.055, damp: 0.4, tilt: 0.05, dur: 0.0003, grit: 0.6 }); t.clank(0.262, 0.6, 1300 * k, 1.15); t.thud(0.262, 0.3, 160, 420, 0.01); return t.finish(0.46, 0.08);
});
add('throw', 0.44, 3, function* (t) { const k = t.vary(0.08); t.cloth(0, 0.26, 0.3); yield; t.rub({ at: 0.03, dur: 0.28, g: 0.42, f0: 300 * k, f1: 950 * k, q: 0.6, peak: 0.42, rough: 0.3, grain: 0.014 }); yield; t.rub({ at: 0.07, dur: 0.18, g: 0.1, f0: 1900 * k, f1: 1300 * k, q: 0.55, peak: 0.4, rough: 0.5, grain: 0.008 }); t.cloth(0.2, 0.2, 0.17); return t.finish(0.5, 0.04); });
// Corpo oco de aço batendo no chão: o chão dá a pancada, a granada dá o casco.
const shell = (t, k, g, d) => t.strike({ g, lo: 950 * k, hi: 9000 * k, n: 34, d, damp: 0.45, tilt: 0.15, dur: 0.00035, grit: 0.5 });
const BOUNCE = {
  * glass(t, k) { t.noise({ d: 0.0015, a: 0.0001, g: 0.3, type: 'hp', f0: 3000 }); t.shock({ f: 380 * k, g: 0.4 }); yield; shell(t, k, 0.8, 0.03); t.strike({ g: 0.6, lo: 520 * k, hi: 5200 * k, n: 14, d: 0.05, damp: 0.5, dur: 0.0005, grit: 0.4 }); },
  * concrete(t, k) { t.noise({ d: 0.002, a: 0.0001, g: 0.45, type: 'hp', f0: 2200 }); t.shock({ f: 330 * k, g: 0.6 }); t.thud(0, 0.4, 150 * k, 420 * k, 0.01); yield; shell(t, k, 1, 0.036); t.grains({ at: 0.004, dur: 0.06, n: 8, g: 0.14, f0: 2200, f1: 6500 }); },
  * metal(t, k) { t.noise({ d: 0.0016, a: 0.0001, g: 0.45, type: 'hp', f0: 2800 }); t.shock({ f: 300 * k, g: 0.55 }); yield; shell(t, k, 0.9, 0.045); t.strike({ g: 0.8, lo: 260 * k, hi: 5200 * k, n: 28, d: 0.09, damp: 0.5, dur: 0.0006, grit: 0.55 }); },
  * wood(t, k) { t.noise({ d: 0.002, g: 0.25, type: 'bp', f0: 1900 }); t.strike({ g: 1, lo: 150 * k, hi: 1500 * k, n: 13, d: 0.028, dur: 0.0009, grit: 0.45 }); yield; shell(t, k, 0.32, 0.024); },
  * sand(t, k) { t.thud(0, 1, 75 * k, 220 * k, 0.02); t.noise({ a: 0.0015, d: 0.017, g: 0.36, f0: 800 * k, f1: 300 }); yield; t.grains({ at: 0.003, dur: 0.1, n: 22, g: 0.1, f0: 1200, f1: 3800 }); t.soften(3500); },
};
for (const s of targets) add(`bounce.${s}`, s === 'metal' ? 0.6 : 0.36, 4, function* (t) { yield* BOUNCE[s](t, t.vary(0.1)); t.press(2.4); return t.finish(0.6, 0.05); });
// Explosão em três partes, para a distância tirar o estalo e deixar só o grave.
add('boom.body', 1.3, 3, function* (t, v) {
  const k = t.vary(0.07); t.shock({ f: 58 * k, g: 2.4 }); t.shock({ f: 210 * k, g: 1.2 }); t.strike({ g: 2.5, lo: 26 * k, hi: 92 * k, n: 8, d: 0.2, damp: 0.4, tilt: 0.1, dur: 0.006, grit: 0.3 }); yield;
  for (const [f, d, g] of [[90, 0.24, 0.8], [210, 0.17, 0.85], [480, 0.11, 0.6], [1100, 0.065, 0.42], [2600, 0.035, 0.26]]) { t.noise({ a: 0.0015, d: d * t.vary(0.1), g, type: 'bp', f0: f * k * 1.15, f1: f * k * 0.7, fd: d * 1.5, q: 0.6 }); yield; }
  t.noise({ at: 0.075, a: 0.014, d: 0.11, g: 0.4, f0: 1100, f1: 160 }); t.noise({ at: 0.13, a: 0.02, d: 0.13, g: 0.3, f0: 700, f1: 120 }); t.drive(2); yield; t.punch(0.2, 0.35);
  const out = t.finish(0.95, 0.2); if (!v) dry.boom = out[0].slice(); return out;
});
add('boom.crack', 0.4, 3, function* (t) { const k = t.vary(0.08); t.noise({ a: 0.00008, d: 0.005, g: 1.1, type: 'hp', f0: 2100 * k }); t.shock({ f: 1400 * k, g: 1.4 }); t.shock({ f: 420 * k, g: 1.2 }); yield; t.noise({ a: 0.0006, d: 0.045, g: 0.65, f0: 9500, f1: 1700, fd: 0.05 }); t.noise({ d: 0.05, g: 0.55, type: 'bp', f0: 900 * k, q: 0.7 }); yield; t.grains({ at: 0.01, dur: 0.14, n: 26, g: 0.5, f0: 1500, f1: 7000, d: 0.0028 }); yield; t.drive(2); t.punch(0.05, 0.4); t.soften(13000); yield; return t.finish(0.92, 0.06); });
add('boom.tail', 2.7, 1, function* (t) { // ronco que rola pelo mapa + terra e pedrinhas caindo
  yield* convolve(t, dry.boom, 'valley', VALLEY); dry.boom = null;
  let top = 0; for (const c of t.ch) for (let i = 0; i < c.length; i++) top = Math.max(top, Math.abs(c[i]));
  for (const c of t.ch) for (let i = 0; i < c.length; i++) c[i] /= top;
  yield;
  for (let i = 0; i < 3; i++) { t.grains({ at: 0.3, dur: 1.4, n: 26, g: 0.13, f0: 1200, f1: 5200, d: 0.003, bias: 1.2 }); yield; }
  t.soften(6500); yield; return t.finish(0.62, 0.5);
}, 2);
add('flash.crack', 0.45, 3, function* (t, v) {
  const k = t.vary(0.06); t.noise({ a: 0.00008, d: 0.0055, g: 1.5, type: 'hp', f0: 3000 * k }); t.shock({ f: 2300 * k, g: 1.6 }); t.shock({ f: 560 * k, g: 1.2 }); t.shock({ f: 150, g: 0.9 }); yield;
  for (const [f, d, g] of [[420, 0.03, 0.4], [1100, 0.03, 0.45], [2700, 0.024, 0.6], [6200, 0.014, 0.5]]) t.noise({ a: 0.0005, d, g, type: 'bp', f0: f * k, f1: f * 0.75, q: 0.62 });
  yield; t.strike({ g: 0.8, lo: 80, hi: 230, n: 6, d: 0.03, dur: 0.002, grit: 0.3 }); t.drive(2); t.punch(0.03, 0.3); const out = t.finish(0.95, 0.06); if (!v) dry.flash = out[0].slice(); return out;
});
add('flash.tail', 1.3, 1, function* (t) { yield* convolve(t, dry.flash, 'yard', YARD); dry.flash = null; t.soften(9000); yield; return t.finish(0.5, 0.3); }, 2);
add('denied', 0.18, 2, function* (t) { t.thud(0, 0.7, 130, 360, 0.012); t.clank(0, 0.25, 850, 1); yield; t.thud(0.062, 0.5, 105, 290, 0.013); t.cloth(0.01, 0.12, 0.07); t.soften(4500); t.press(2); return t.finish(0.3); });
add('buy', 0.6, 2, function* (t) { // zíper curto, arma sai do suporte, ferrolho puxado e solto
  t.cloth(0, 0.16, 0.24); t.clank(0.012, 0.38, 1600, 0.9); t.slide(0.025, 0.08, 0.45, 1500, 1.5); yield;
  t.clank(0.13, 0.95, 1000, 1.45); t.thud(0.13, 0.95, 85, 260, 0.024); yield; t.clank(0.185, 0.4, 1900, 0.8); t.rattle(0.205, 0.16, 2300, 5, 0.02); t.noise({ at: 0.135, a: 0.01, d: 0.05, g: 0.035, f0: 2000, f1: 500 }); return t.finish(0.6, 0.08);
});
add('chat', 0.09, 1, function* (t) { t.strike({ g: 0.8, lo: 480, hi: 2600, n: 12, d: 0.007, dur: 0.0009, grit: 0.45 }); t.thud(0, 0.3, 200, 520, 0.006); t.soften(6500); t.press(2); return t.finish(0.28); });
add('uiOpen', 0.18, 1, function* (t) { t.rub({ dur: 0.12, g: 0.13, f0: 800, f1: 1700, q: 0.55, rough: 0.6, grain: 0.007 }); t.clank(0.03, 0.22, 1500, 0.7); t.thud(0.03, 0.3, 140, 380, 0.009); t.soften(6000); return t.finish(0.24); });
add('uiClose', 0.16, 1, function* (t) { t.rub({ dur: 0.1, g: 0.13, f0: 1600, f1: 700, q: 0.55, rough: 0.6, grain: 0.007 }); t.clank(0.02, 0.2, 1200, 0.75); t.thud(0.02, 0.34, 120, 330, 0.011); t.soften(5000); return t.finish(0.22); });

// ---------- Ambiente ----------
// Resposta curta do pátio, para o convolver em tempo real: passos, impactos e quiques soam no mesmo lugar que os tiros.
add('space', 0.6, 1, function* (t) { yield* impulse(t, { walls: YARD.walls.slice(0, 4).map(([at, g, ...r]) => [at, g * 0.55, ...r]), field: [0.11, 0.1, 3600, 900] }); return t.finish(0.6, 0.2); }, 2);
// Vento ao ar livre e ronco distante. O volume segue meia senoide: duas cópias defasadas em metade se somam sem emenda.
add('air', 9, 1, function* (t) {
  const step = Math.floor(RATE * 0.75), points = Math.ceil(t.n / step) + 2, gust = Array.from({ length: points }, () => 0.35 + t.rnd() ** 2 * 1.1);
  for (let c = 0; c < 2; c++) {
    const out = t.ch[c], rnd = t.rnd; let slow = 0, low = 0, mid = 0, mid2 = 0, hi = 0, last = 0;
    for (let i = 0; i < t.n; i++) {
      const p = i / step + c * 0.35, a = Math.floor(p), u = p - a, e = u * u * (3 - 2 * u), w = gust[a] + (gust[a + 1] - gust[a]) * e, x = rnd() * 2 - 1;
      slow += 0.009 * (x - slow); low += 0.009 * (slow - low); // ronco abaixo de ~70 Hz
      const cut = 0.022 + 0.03 * w; mid += cut * (x - mid); mid2 += cut * (mid - mid2); // vento: 150-400 Hz, abre com a rajada
      hi += 0.3 * (x - hi); const air = hi - last; last += 0.12 * air; // folhagem e poeira
      out[i] = (low * 1.6 + mid2 * w * 1.25 + air * 0.012 * w * w) * Math.sin(Math.PI * i / t.n);
      if (i % 24000 === 23999) yield;
    }
    yield;
  }
  return t.finish(0.5, 0.01);
}, 2);

// ---------- Modo Destruição (sempre no fim da lista: a semente de cada som depende da posição) ----------
// Galpão: paredes e telhado de chapa perto. É o lugar onde a C4 fica.
const SHED = {
  walls: [[0.013, 0.7, 0.003, 5200, -0.5], [0.021, 0.6, 0.004, 4600, 0.6], [0.034, 0.5, 0.006, 3800, 0.1], [0.052, 0.4, 0.008, 3200, -0.7], [0.083, 0.28, 0.012, 2600, 0.5], [0.121, 0.2, 0.016, 2000, -0.2]],
  field: [0.13, 0.2, 4300, 900], len: 1.1,
};
function* shed(t, wet) { // devolve a fita com o som direto e o lugar em volta
  const dry = t.ch[0].slice(), n = t.n; let top = 1e-9;
  for (const x of dry) top = Math.max(top, Math.abs(x));
  for (const c of t.ch) c.fill(0);
  yield* convolve(t, dry, 'shed', SHED);
  for (const c of t.ch) { let peak = 1e-9; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(c[i])); const k = wet * top / peak; for (let i = 0; i < n; i++) c[i] = c[i] * k + dry[i]; yield; }
}
// Buzina piezo de aparelho: um disco de latão excitado por onda dura, que demora a embalar e a parar, preso numa caixa
// de plástico. O disco nunca vibra limpo: harmônicos ímpares, aspereza da colagem e o toque da placa na caixa.
function piezo(t, at, dur, g, f) {
  const start = Math.floor(at * RATE), hold = Math.floor(dur * RATE), len = Math.min(t.n - start, hold + Math.floor(0.05 * RATE));
  const up = 1 - Math.exp(-1 / (0.0028 * RATE)), down = 1 - Math.exp(-1 / (0.0065 * RATE)); let e = 0, phase = 0, rough = 0;
  for (let i = 0; i < len; i++) {
    e += ((i < hold ? 1 : 0) - e) * (i < hold ? up : down);
    rough += 0.02 * (t.rnd() * 2 - 1 - rough);
    phase += TAU * f * (1 - 0.012 * (1 - e) + rough * 0.006) / RATE;
    const s = Math.sin(phase) + 0.13 * Math.sin(phase * 2 + 0.7) + 0.3 * Math.sin(phase * 3 + 0.3) + 0.1 * Math.sin(phase * 5);
    for (const c of t.ch) c[start + i] += g * e * e * s * (0.9 + rough * 1.6);
  }
  for (const on of [at, at + dur]) { t.strike({ at: on, g: g * 0.3, lo: 420, hi: 3100, n: 12, d: 0.006, dur: 0.0008, grit: 0.4 }); t.thud(on, g * 0.16, 190, 480, 0.007); } // a caixa responde ao ligar e ao desligar
  t.rub({ at, dur: dur + 0.01, g: g * 0.05, f0: 3600, f1: 3300, q: 0.8, rough: 0.5, grain: 0.002, peak: 0.2 });
}
const PIEZO = 2380;
const key = (t, at, g) => { t.clank(at, g * 0.4, 2100 * t.vary(0.1), 0.5); t.thud(at, g * 0.5, 170, 460, 0.007); piezo(t, at + 0.012, 0.034, g * 0.17, PIEZO); t.clank(at + 0.075 + t.rnd() * 0.02, g * 0.17, 2600, 0.4); }; // tecla de membrana

add('c4.beep', 0.62, 2, function* (t) { piezo(t, 0, 0.088, 0.8, PIEZO); yield; t.press(1.5); yield* shed(t, 0.42); t.lighten(170); yield; return t.finish(0.62, 0.2); }, 2);
add('c4.plant', 4.05, 1, function* (t) { // apoia a bolsa, abre a tampa, digita, encaixa os fios
  t.cloth(0, 0.35, 0.34); t.thud(0.16, 1, 62, 200, 0.03); t.clank(0.17, 0.4, 900, 1.4); t.rattle(0.2, 0.12, 1700, 4, 0.025); yield;
  t.clank(0.55, 0.5, 1500, 0.9); t.slide(0.57, 0.1, 0.24, 1700, 1.3); t.clank(0.7, 0.34, 1150, 1); yield;
  let at = 1; for (let i = 0; i < 7; i++) { key(t, at, 0.85 * t.vary(0.15)); at += 0.17 + t.rnd() * 0.13 + (i === 3 ? 0.2 : 0); yield; }
  t.cloth(2.8, 0.4, 0.22); yield; for (const [k, f] of [[2.95, 2300], [3.16, 1900], [3.42, 2500]]) { t.slide(k - 0.05, 0.05, 0.2, f, 1.3); t.clank(k, 0.46, f, 0.65); yield; }
  t.cloth(3.5, 0.45, 0.2); t.clank(3.78, 0.65, 1250, 1); t.thud(3.78, 0.5, 120, 330, 0.014); t.soften(11000); yield; t.press(1.6); return t.finish(0.55, 0.05);
});
add('c4.armed', 1.1, 1, function* (t) { // trava gira, contato fecha, dois avisos curtos
  t.clank(0, 0.95, 1000, 1.35); t.thud(0, 0.95, 80, 240, 0.026); yield; t.clank(0.075, 0.5, 1700, 0.8); t.rattle(0.1, 0.12, 2300, 3, 0.02); yield;
  piezo(t, 0.2, 0.06, 0.4, PIEZO); piezo(t, 0.32, 0.12, 0.48, PIEZO); yield; t.press(1.5); yield* shed(t, 0.4); return t.finish(0.68, 0.25);
}, 2);
const defuse = (screws, wires, end) => function* (t) { // parafusos, tampa, fios separados com o alicate; com o kit, menos parafuso e mais pressa
  t.cloth(0, 0.3, 0.32); t.thud(0.1, 0.6, 85, 250, 0.02); t.clank(0.22, 0.45, 1600, 0.9); t.rattle(0.26, 0.2, 2400, 4, 0.03); yield;
  let at = 0.62; for (let s = 0; s < screws; s++) { t.clank(at, 0.4, 2300, 0.6); for (let i = 0; i < 5; i++) { t.slide(at + 0.05 + i * 0.17, 0.11 * t.vary(0.2), 0.34, 1900 * t.vary(0.12), 1.35); if (i % 2) t.cloth(at + i * 0.17, 0.12, 0.08); yield; } at += 1.02; t.strike({ at: at - 0.02, g: 0.3, lo: 2500, hi: 11000, n: 12, d: 0.02, dur: 0.0002 }); }
  at += 0.1; t.slide(at, 0.16, 0.42, 1100, 1.4); t.clank(at + 0.18, 0.7, 950, 1.2); t.thud(at + 0.18, 0.45, 130, 340, 0.014); t.cloth(at + 0.12, 0.3, 0.2); yield;
  at += 0.55; const gap = (end - 0.35 - at) / wires; for (let i = 0; i < wires; i++) { t.clank(at, 0.3 * t.vary(0.3), 2500 * t.vary(0.15), 0.5); t.rub({ at: at + 0.02, dur: 0.13, g: 0.1, f0: 1500, f1: 2300, q: 0.6, rough: 0.9, grain: 0.005 }); if (i % 3 === 2) t.cloth(at, 0.28, 0.16); at += gap * t.vary(0.12); yield; }
  t.slide(end - 0.28, 0.2, 0.25, 2100, 1.4); t.press(1.7); yield; return t.finish(0.5, 0.04);
};
add('c4.defuse', 8.05, 1, defuse(3, 12, 8));
add('c4.defuse.kit', 4.05, 1, defuse(1, 6, 4));
// Avisos para o mapa inteiro: a sirene da fábrica quando a C4 é plantada e a campainha do turno quando a rodada acaba.
add('alert.plant', 2.2, 1, function* (t) {
  for (let k = 0; k < 2; k++) { // rotor de sirene: sobe, segura e cai, com o ar passando pelas pás
    const start = Math.floor((0.02 + k * 0.85) * RATE), len = Math.floor(0.8 * RATE), out = t.ch[0]; let phase = 0, rough = 0;
    for (let i = 0; i < len; i++) {
      const u = i / len, f = 330 + 250 * Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 0.7, e = Math.min(1, u * 9) * Math.min(1, (1 - u) * 5);
      rough += 0.05 * (t.rnd() * 2 - 1 - rough); phase += TAU * f / RATE;
      const s = Math.sin(phase); out[start + i] += e * (0.62 * Math.tanh(2.4 * s) + 0.24 * Math.sin(phase * 2 + 0.4) + 0.12 * Math.sin(phase * 5)) * (0.85 + rough * 1.6);
    }
    yield;
  }
  t.soften(5200); yield; t.press(1.3); yield* shed(t, 0.55); return t.finish(0.72, 0.4);
}, 2);
add('alert.end', 1.7, 1, function* (t) { // campainha de aço: martelo rápido no mesmo gongo
  for (let i = 0; i < 17; i++) { t.strike({ at: 0.01 + i * 0.042 * t.vary(0.03), g: 0.8, lo: 880, hi: 7200, n: 16, d: 0.3, damp: 0.25, dur: 0.0004, grit: 0.35, tilt: 0.3 }); if (i % 4 === 3) yield; }
  t.press(1.5); yield* shed(t, 0.4); return t.finish(0.6, 0.45);
}, 2);
add('c4.cut', 1.1, 1, function* (t) { // alicate fecha, fio estala, o aparelho perde a força
  t.clank(0, 0.8, 1900, 0.85); t.noise({ d: 0.003, g: 0.6, type: 'hp', f0: 2800 }); t.clank(0.034, 0.55, 1200, 1); t.thud(0.034, 0.5, 140, 380, 0.012); yield;
  piezo(t, 0.12, 0.045, 0.24, PIEZO * 0.97); piezo(t, 0.19, 0.09, 0.13, PIEZO * 0.91); yield;
  t.clank(0.42, 0.6, 850, 1.3); t.thud(0.42, 0.7, 90, 260, 0.022); t.cloth(0.36, 0.3, 0.16); t.press(1.5); yield* shed(t, 0.34); return t.finish(0.66, 0.2);
}, 2);
// Explosão da C4: carga que empurra, ruge e derruba o que está em volta. Grave por muito mais tempo que a granada.
add('c4.body', 2.4, 1, function* (t) {
  t.shock({ f: 34, g: 2.6 }); t.shock({ f: 96, g: 1.7 }); t.shock({ at: 0.055, f: 44, g: 1.5 }); t.strike({ g: 2.6, lo: 21, hi: 78, n: 10, d: 0.42, damp: 0.35, tilt: 0.05, dur: 0.012, grit: 0.35 }); yield;
  for (const [f, d, g] of [[62, 0.55, 0.9], [140, 0.42, 1], [320, 0.28, 0.8], [760, 0.17, 0.55], [1900, 0.09, 0.36], [4600, 0.05, 0.22]]) { t.noise({ a: 0.003, d, g, type: 'bp', f0: f * 1.25, f1: f * 0.6, fd: d * 1.4, q: 0.55 }); yield; }
  for (const [at, g, f] of [[0.09, 0.6, 900], [0.19, 0.5, 620], [0.34, 0.4, 420], [0.52, 0.28, 300]]) { t.noise({ at, a: 0.03, d: 0.2, g, f0: f, f1: f * 0.2 }); yield; }
  t.drive(2.3); yield; t.punch(0.45, 0.35); const out = t.finish(0.96, 0.5); dry.c4 = out[0].slice(0, Math.floor(0.5 * RATE)); return out;
});
add('c4.tail', 2.7, 1, function* (t) {
  yield* convolve(t, dry.c4, 'valley', VALLEY); dry.c4 = null; let top = 0;
  for (const c of t.ch) for (let i = 0; i < c.length; i++) top = Math.max(top, Math.abs(c[i])); for (const c of t.ch) for (let i = 0; i < c.length; i++) c[i] /= top;
  yield; t.noise({ at: 0.05, a: 0.25, d: 0.8, g: 0.12, f0: 260, f1: 60 }); t.soften(4200); yield; return t.finish(0.72, 0.6);
}, 2);
add('c4.debris', 2.6, 1, function* (t) { // telha de zinco, tijolo e caco caindo pelo galpão
  for (let i = 0; i < 9; i++) { const at = 0.05 + 1.9 * t.rnd() ** 1.3, g = 0.9 - at * 0.3, k = t.vary(0.35); if (i % 3 === 0) t.strike({ at, g, lo: 190 * k, hi: 4800 * k, n: 34, d: 0.13, damp: 0.5, dur: 0.002, grit: 0.6, tilt: 0.35 }); else { t.thud(at, g * 0.8, 90 * k, 280 * k, 0.02); t.strike({ at, g: g * 0.6, lo: 300 * k, hi: 2600 * k, n: 12, d: 0.012, dur: 0.001 }); } yield; }
  for (let i = 0; i < 4; i++) { t.grains({ at: i * 0.35, dur: 1.1, n: 26, g: 0.3, f0: 1100, f1: 6500, d: 0.0035, bias: 1.1 }); yield; }
  t.soften(9000); return t.finish(0.6, 0.4);
}, 2);
// Armas no chão e de volta à mão
add('drop', 0.32, 3, function* (t) { t.cloth(0, 0.22, 0.4); t.clank(0.02, 0.3, 1500 * t.vary(0.08), 0.8); yield; t.rub({ at: 0.03, dur: 0.2, g: 0.16, f0: 420, f1: 900, q: 0.6, rough: 0.4, grain: 0.012 }); return t.finish(0.36, 0.04); });
const tumble = (f, size, low, hits) => function* (t) { // primeiro a quina, depois o corpo inteiro, por fim assenta
  let at = 0, g = 1, gap = 0.075 * size;
  for (let i = 0; i < hits; i++) { t.clank(at, g, f * t.vary(0.2), size * (0.8 + 0.3 * (i % 2))); t.thud(at, g * 0.7 * size, low, low * 3, 0.016 * size); yield; at += gap * t.vary(0.25); g *= 0.62; gap *= 0.72; }
  t.rattle(at, 0.14, f * 1.7, 4, 0.02); t.rub({ at: at * 0.5, dur: 0.16, g: 0.07, f0: 1200, f1: 800, q: 0.6, rough: 0.9, grain: 0.004 }); t.press(2); return t.finish(0.56, 0.05);
};
add('fall.heavy', 0.6, 3, tumble(880, 1.5, 85, 4));
add('fall.light', 0.46, 3, tumble(1650, 0.95, 140, 4));
add('fall.bomb', 0.6, 2, tumble(620, 1.7, 60, 3));
add('pick', 0.36, 3, function* (t) { const k = t.vary(0.07); t.rub({ dur: 0.07, g: 0.14, f0: 1500, f1: 900, rough: 0.9, grain: 0.004 }); t.cloth(0, 0.24, 0.3); yield; t.thud(0.06, 0.6, 110, 320, 0.016); t.clank(0.06, 0.6, 1300 * k, 1.1); t.clank(0.115, 0.34, 2000 * k, 0.75); t.rattle(0.14, 0.09, 2300, 3, 0.018); return t.finish(0.44, 0.04); });
// Rodada
add('round.start', 1.2, 1, function* (t) { // equipamento vestido: cinto, coldre, portão pesado ao fundo
  t.cloth(0, 0.35, 0.3); t.slide(0.07, 0.12, 0.3, 1300, 1.4); t.clank(0.2, 0.65, 1250, 1.1); t.thud(0.2, 0.7, 90, 270, 0.022); yield;
  t.clank(0.33, 0.9, 900, 1.5); t.thud(0.33, 1.2, 55, 170, 0.04); t.rattle(0.38, 0.16, 1800, 4, 0.025); yield; t.soften(8000); yield* shed(t, 0.5); return t.finish(0.55, 0.3);
}, 2);
add('round.live', 1.4, 1, function* (t) { // tranca do portão bate e corre: pode sair
  t.clank(0, 1, 760, 1.9); t.thud(0, 1.4, 46, 140, 0.06); yield; t.strike({ g: 0.9, lo: 150, hi: 3600, n: 44, d: 0.12, damp: 0.5, dur: 0.0015, grit: 0.55, tilt: 0.4 }); yield; t.slide(0.05, 0.17, 0.4, 800, 1.5); t.clank(0.23, 0.8, 620, 1.8); t.thud(0.23, 0.9, 60, 180, 0.04); yield; t.press(1.8); yield* shed(t, 0.5); return t.finish(0.66, 0.35);
}, 2);
add('win', 2, 1, function* (t) { // três golpes que crescem, com o último cheio: peso e brilho de aço, sem melodia
  for (const [at, g, w] of [[0, 0.5, 0], [0.17, 0.66, 0.4], [0.44, 1.15, 1]]) { t.thud(at, g * 1.3, 52 - w * 8, 170, 0.04 + w * 0.05); t.shock({ at, f: 120 - w * 40, g: g * 0.9 }); t.clank(at, g * 0.8, 1000, 1.3 + w * 0.6); yield; t.strike({ at, g: g * 0.9, lo: 420, hi: 7800, n: 46, d: 0.05 + w * 0.12, damp: 0.35, dur: 0.0008, grit: 0.5, tilt: 0.25 }); yield; }
  t.rub({ at: 0.24, dur: 0.21, g: 0.16, f0: 500, f1: 3000, q: 0.6, peak: 0.9, rough: 0.3, grain: 0.01 }); t.press(2); yield; yield* shed(t, 0.5); return t.finish(0.76, 0.6);
}, 2);
add('lose', 2, 1, function* (t) { // peso que cai e fica: tudo grave e abafado
  t.thud(0, 1.4, 40, 125, 0.09); t.shock({ f: 80, g: 1.2 }); t.strike({ g: 0.6, lo: 120, hi: 1100, n: 26, d: 0.09, dur: 0.003, grit: 0.6 }); yield; t.thud(0.36, 1.1, 32, 96, 0.13); t.shock({ at: 0.36, f: 52, g: 1.1 }); yield;
  t.noise({ at: 0.36, a: 0.03, d: 0.35, g: 0.16, f0: 420, f1: 70 }); t.strike({ at: 0.36, g: 0.35, lo: 90, hi: 700, n: 20, d: 0.14, dur: 0.004, grit: 0.7 }); t.press(1.8); yield; t.soften(2200); yield* shed(t, 0.45); t.soften(3000); return t.finish(0.78, 0.6);
}, 2);
// Ser atingido e morrer: por dentro do corpo, grave e perto
add('hurt', 0.34, 4, function* (t) { const k = t.vary(0.08); t.thud(0, 1.5, 62 * k, 200 * k, 0.032); t.shock({ f: 190 * k, g: 1.1 }); t.strike({ g: 0.5, lo: 320 * k, hi: 1900 * k, n: 13, d: 0.01, dur: 0.0015, grit: 0.7 }); yield; t.noise({ d: 0.008, g: 0.3, type: 'bp', f0: 1500 * k, q: 0.6 }); t.cloth(0.012, 0.2, 0.26); t.press(2.4); return t.finish(0.72, 0.05); });
add('hurt.head', 0.6, 2, function* (t) { const k = t.vary(0.05); t.noise({ d: 0.003, g: 0.7, type: 'hp', f0: 2200 }); t.shock({ f: 240 * k, g: 1.3 }); t.thud(0, 1.4, 55 * k, 170 * k, 0.04); yield; t.strike({ g: 0.9, lo: 520 * k, hi: 5200 * k, n: 36, d: 0.07, damp: 0.45, dur: 0.0005, grit: 0.5, tilt: 0.3 }); t.press(2); return t.finish(0.78, 0.1); });
add('die', 1.3, 2, function* (t) { // o impacto, o equipamento e o corpo no chão, ouvidos de dentro
  const k = t.vary(0.05); t.thud(0, 1.6, 48 * k, 150 * k, 0.06); t.shock({ f: 90, g: 1.2 }); t.cloth(0.03, 0.4, 0.34); yield;
  t.thud(0.3, 1, 70 * k, 210 * k, 0.03); t.thud(0.46, 1.9, 38 * k, 115 * k, 0.075); t.noise({ at: 0.46, a: 0.003, d: 0.05, g: 0.3, f0: 800, f1: 200 }); yield;
  t.clank(0.49, 0.42, 850, 1.7); t.rattle(0.54, 0.24, 1400, 5, 0.045); t.cloth(0.45, 0.4, 0.3); t.noise({ at: 0.48, a: 0.05, d: 0.18, g: 0.1, f0: 500, f1: 90 }); t.soften(3600); t.press(1.7); return t.finish(0.8, 0.15);
});

// ---------- Segunda leva de armas (no fim pelo mesmo motivo) ----------
for (const id in HANDLING2) {
  const h = HANDLING2[id];
  add(`shot.${id}`, GUNS[id].len, 4, (t, v) => shotDry(t, id, v));
  add(`tail.${id}`, GUNS[id].tail.len, 2, (t, v) => shotTail(t, id, v), 2);
  for (const part in gunParts) add(`${id}.${part}`, part === 'bolt' ? h.travel * 1.45 + 0.22 : 0.34, 1, function* (t) { yield* gunParts[part](t, h); t.press(1.7); return t.finish(PEAK[part]); });
}
add('scout.open', 0.32, 2, function* (t) { t.clank(0, 0.6, 1500, 1.1); t.thud(0, 0.35, 150, 380, 0.011); yield; t.clank(0.024, 0.3, 2100, 0.75); t.slide(0.045, 0.14, 0.6, 1300, 1.5); yield; t.clank(0.18, 0.8, 1100, 1.35); t.thud(0.18, 0.45, 110, 310, 0.018); t.rattle(0.2, 0.12, 2300, 3, 0.014); return t.finish(0.58); });
add('scout.close', 0.34, 2, function* (t) { t.slide(0, 0.12, 0.6, 1600, 0.7); yield; t.clank(0.115, 0.95, 1180, 1.35); t.thud(0.115, 0.75, 100, 300, 0.021); yield; t.clank(0.165, 0.6, 1800, 0.9); t.thud(0.165, 0.3, 150, 390, 0.01); t.rattle(0.19, 0.1, 2500, 3, 0.013); return t.finish(0.64); });
add('equip.smg', 0.36, 3, function* (t) { t.cloth(0, 0.2, 0.3); t.thud(0.1, 0.5, 115, 330, 0.015); t.clank(0.1, 0.55, 1600 * t.vary(0.08), 1); yield; t.clank(0.155, 0.36, 2300, 0.7); t.rattle(0.175, 0.13, 2500, 4, 0.017); return t.finish(0.4, 0.04); });
for (const [id, f, size, low, hits] of [['rifle', 1150, 1.25, 100, 4], ['smg', 1350, 1.1, 120, 4]]) add(`fall.${id}`, 0.54, 2, tumble(f, size, low, hits));

// ---------- Battle Royale ----------
// Baú fechado: madeira que respira e um tilintar por dentro. Raro é claro e alegre, épico mais fundo, lendário quase um sussurro de vidro.
for (const [n, notes, len] of [[0, [523, 784, 1047], 0.16], [1, [330, 494, 740], 0.2], [2, [880, 1319, 1760], 0.24]]) add(`bau.${n}`, 1.5, 2, function* (t) {
  t.strike({ g: 0.35, lo: 140, hi: 420, n: 5, d: 0.05, dur: 0.004, grit: 0.4 });
  for (const [i, f] of notes.entries()) { t.strike({ at: 0.03 + i * len, g: 0.6, lo: f * 0.997, hi: f * 1.004, n: 3, d: 0.3, damp: 0, dur: 0.0025, grit: 0.05 }); t.strike({ at: 0.03 + i * len, g: 0.16, lo: f * 2.76, hi: f * 2.78, n: 2, d: 0.12, damp: 0, dur: 0.0012, grit: 0.1 }); yield; }
  return t.finish(0.5, 0.2);
});
add('bau.abre', 0.95, 2, function* (t) { // trinco, dobradiça e a tampa batendo atrás
  t.clank(0, 0.7, 1300, 1); t.clank(0.05, 0.4, 1900, 0.7); yield; t.rub({ at: 0.09, dur: 0.34, g: 0.22, f0: 620, f1: 980, q: 3, rough: 0.95, grain: 0.012, peak: 0.6 }); yield;
  t.strike({ at: 0.45, g: 0.9, lo: 130, hi: 900, n: 12, d: 0.045, dur: 0.0016, grit: 0.45 }); t.thud(0.45, 0.6, 80, 220, 0.028); yield; t.rattle(0.5, 0.2, 1700, 4, 0.03); t.cloth(0.5, 0.3, 0.12); return t.finish(0.6, 0.06);
});

// Sons contínuos: o volume sobe e desce em sino, e o jogo toca duas cópias defasadas em meia volta (a soma é constante e não se ouve a emenda).
const round = (t) => { for (const c of t.ch) for (let i = 0; i < c.length; i++) c[i] *= Math.sin(Math.PI * i / c.length) ** 2; };
/** Ruído contínuo entre lo e hi Hz, com volume que ondula (rate por segundo, depth de 0 a 1). */
function hiss(t, g, lo, hi, rate = 0.8, depth = 0.4) {
  const step = RATE / rate, points = Math.ceil(t.n / step) + 2, kl = 1 - Math.exp(-TAU * lo / RATE), kh = 1 - Math.exp(-TAU * hi / RATE);
  for (const out of t.ch) { const w = Array.from({ length: points }, () => 1 - depth * t.rnd()); let a = 0, b = 0, c = 0; for (let i = 0; i < t.n; i++) { const p = i / step, k = Math.floor(p), u = p - k, e = u * u * (3 - 2 * u); a += kh * (t.rnd() * 2 - 1 - a); b += kh * (a - b); c += kl * (b - c); out[i] += (b - c) * g * (w[k] + (w[k + 1] - w[k]) * e) * Math.sqrt(9000 / hi); } }
}
/** Notas contínuas: [Hz, volume, balanço Hz]. */
function drone(t, notes) { for (const [c, out] of t.ch.entries()) for (const [f, g, beat = 0.3] of notes) { const w = TAU * f * (1 + c * 0.0012) / RATE, v = TAU * beat / RATE, ph = t.rnd() * 6.28; for (let i = 0; i < t.n; i++) out[i] += Math.sin(w * i + ph) * g * (0.75 + 0.25 * Math.sin(v * i + ph)); } }
add('voo.motor', 5, 1, function* (t) { drone(t, [[58, 0.5, 1.7], [59.3, 0.4, 0.9], [116, 0.34, 2.3], [174, 0.2, 1.3], [233, 0.12, 3.1], [349, 0.06, 2.2]]); yield; hiss(t, 0.5, 60, 420, 3, 0.35); yield; hiss(t, 0.12, 900, 3800, 2, 0.4); yield; t.drive(1.3, 0.05); round(t); return t.finish(0.6, 0); }, 2);
add('voo.vento', 6, 1, function* (t) { hiss(t, 1.1, 90, 520, 1.6, 0.55); yield; hiss(t, 0.5, 500, 2600, 2.4, 0.6); yield; hiss(t, 0.16, 2600, 9000, 4, 0.7); yield; round(t); return t.finish(0.7, 0); }, 2);
add('voo.vela', 5, 1, function* (t) { hiss(t, 0.5, 80, 420, 1.2, 0.5); yield; for (let at = 0.05; at < 4.7; at += 0.1 + t.rnd() * 0.24) { t.noise({ at, a: 0.012, d: 0.028, g: 0.12 + t.rnd() * 0.3, type: 'bp', f0: 260 + t.rnd() * 420, q: 0.7, ch: t.rnd() < 0.5 ? 0 : 1 }); } yield; hiss(t, 0.1, 1400, 5000, 6, 0.9); round(t); return t.finish(0.55, 0); }, 2);
// Morte no Battle Royale: a pancada, o ar que some e uma nota grave que desce, para não haver dúvida de que acabou.
add('br.morte', 2.6, 1, function* (t) {
  t.thud(0, 1.7, 40, 140, 0.08); t.shock({ f: 85, g: 1.1 }); yield;
  for (const [c, out] of t.ch.entries()) { let a = 0, b = 0, d = 0; for (let i = 0; i < t.n; i++) { const u = i / RATE, f = 98 + 122 * Math.exp(-u * 1.5) + c * 0.4; a += TAU * f / RATE; b += TAU * f * 1.189 / RATE; d += TAU * f * 0.5 / RATE; out[i] += (Math.sin(a) * 0.34 + Math.sin(b) * 0.24 + Math.sin(2 * a) * 0.1 + Math.sin(d) * 0.4) * Math.min(1, u * 9) * Math.exp(-u * 1.35); } } yield;
  for (const [at, g] of [[0.62, 0.9], [0.86, 0.6], [1.5, 0.5]]) t.thud(at, g, 44, 95, 0.05); // o coração parando
  yield; t.noise({ at: 0.05, a: 0.25, d: 0.5, g: 0.12, f0: 900, f1: 140 }); t.drive(1.2, 0.04); return t.finish(0.8, 0.4);
}, 2);
// Derrubado, mas ainda vivo: pancada, zumbido no ouvido e o coração rápido.
add('br.caiu', 2, 1, function* (t) {
  t.thud(0, 1.4, 48, 160, 0.06); t.cloth(0.05, 0.35, 0.3); yield; for (const at of [0.5, 0.68, 1.15, 1.33]) t.thud(at, 0.8, 46, 100, 0.045); yield;
  for (const out of t.ch) for (let i = 0; i < t.n; i++) { const u = i / RATE; out[i] += Math.sin(TAU * 2650 * u) * 0.045 * Math.min(1, u * 14) * Math.exp(-u * 2.2); } return t.finish(0.75, 0.2);
}, 2);
// Zona: sirene grave de duas notas quando começa a fechar; aviso curto no caminho; bip duplo para quem está fora.
const horn = (t, at, d, f0, f1, g) => { for (const [c, out] of t.ch.entries()) { let a = 0; for (let i = Math.floor(at * RATE), e = Math.min(t.n, Math.floor((at + d) * RATE)), s = i; i < e; i++) { const u = (i - s) / RATE, k = u / d; a += TAU * (f0 + (f1 - f0) * Math.min(1, k * 1.6) + c * 0.8) / RATE; out[i] += g * (Math.sin(a) + 0.5 * Math.sin(2 * a) + 0.32 * Math.sin(3 * a) + 0.18 * Math.sin(5 * a)) * Math.min(1, u * 16) * Math.min(1, (d - u) * 7); } } };
add('zona.sirene', 3.8, 1, function* (t) { for (let i = 0; i < 3; i++) { horn(t, i * 1.2, 0.62, 196, 247, 0.42); horn(t, i * 1.2 + 0.58, 0.6, 247, 175, 0.42); yield; } hiss(t, 0.18, 200, 1400, 3, 0.6); t.drive(1.3, 0.06); return t.finish(0.65, 0.2); }, 2);
add('zona.aviso', 1.3, 1, function* (t) { horn(t, 0, 0.5, 220, 220, 0.4); yield; horn(t, 0.55, 0.65, 175, 165, 0.4); return t.finish(0.55, 0.15); }, 2);
add('zona.fora', 0.6, 1, function* (t) { horn(t, 0, 0.14, 620, 620, 0.3); yield; horn(t, 0.2, 0.2, 520, 520, 0.3); return t.finish(0.45, 0.05); });
add('zona.campo', 4, 1, function* (t) { drone(t, [[70, 0.4, 0.7], [140.6, 0.3, 1.1], [281, 0.12, 2.6]]); yield; hiss(t, 0.3, 300, 1800, 9, 0.9); yield; t.grains({ dur: 3.8, n: 46, g: 0.3, f0: 1800, f1: 7000, bias: 1 }); round(t); return t.finish(0.5, 0); }, 2);
add('sala.zumbido', 4, 1, function* (t) { drone(t, [[55, 0.5, 0.4], [82.4, 0.3, 0.6], [110.4, 0.28, 0.9], [220.8, 0.08, 1.4], [659, 0.012, 0.8]]); yield; hiss(t, 0.1, 120, 500, 1, 0.6); round(t); return t.finish(0.5, 0); });
add('voo.abre', 1.5, 2, function* (t) { // o pano sai, estica e segura o corpo
  t.rub({ dur: 0.5, g: 0.5, f0: 420, f1: 1900, q: 0.55, rough: 0.75, grain: 0.008, peak: 0.75 }); yield; t.noise({ at: 0.42, a: 0.012, d: 0.09, g: 0.9, f0: 900, f1: 180 }); t.thud(0.43, 1.2, 48, 150, 0.06); yield;
  t.cloth(0.42, 0.6, 0.5); t.strike({ at: 0.46, g: 0.3, lo: 300, hi: 1500, n: 10, d: 0.03, dur: 0.006, grit: 0.9 }); yield; for (let i = 0; i < 6; i++) t.noise({ at: 0.6 + i * 0.12, a: 0.015, d: 0.03, g: 0.3 * 0.8 ** i, type: 'bp', f0: 420, q: 0.7 }); return t.finish(0.85, 0.15); }, 2);
add('voo.salto', 1.2, 1, function* (t) { t.clank(0, 0.5, 700, 1.8); t.thud(0, 0.7, 70, 200, 0.03); yield; t.rub({ at: 0.05, dur: 1.05, g: 0.8, f0: 240, f1: 1500, q: 0.5, rough: 0.35, grain: 0.02, peak: 0.55 }); yield; t.cloth(0.05, 0.5, 0.3); return t.finish(0.8, 0.2); }, 2);
add('drop.chega', 1.3, 1, function* (t) { t.thud(0, 1.6, 36, 120, 0.09); t.clank(0, 0.9, 420, 2.4); yield; t.strike({ g: 0.8, lo: 120, hi: 1500, n: 18, d: 0.12, dur: 0.002, grit: 0.5 }); yield; t.rattle(0.12, 0.4, 700, 6, 0.06); t.grains({ at: 0.03, dur: 0.6, n: 40, g: 0.3, f0: 600, f1: 3500 }); return t.finish(0.9, 0.12); });
for (const foot of ['L', 'R']) add(`step.grama.${foot}`, 0.3, 4, function* (t) { // folha dobrando e terra fofa por baixo
  const k = (foot === 'L' ? 0.95 : 1.05) * t.vary(0.06); t.thud(0, 0.5, 62 * k, 170 * k, 0.018); t.rub({ dur: 0.12, g: 0.24, f0: 1700 * k, f1: 3300 * k, q: 0.5, rough: 0.9, grain: 0.005, peak: 0.25 }); yield;
  t.rub({ at: 0.055, dur: 0.14, g: 0.16, f0: 2600 * k, f1: 1500 * k, q: 0.5, rough: 0.95, grain: 0.006, peak: 0.35 }); t.grains({ at: 0.01, dur: 0.16, n: 14, g: 0.16, f0: 2200, f1: 7000, d: 0.0018 }); yield; t.cloth(0.015, 0.2, 0.035); t.press(1.5); return t.finish(0.42 * t.vary(0.06)); });
add('cura.pano', 1.3, 2, function* (t) { for (let i = 0; i < 4; i++) { t.cloth(i * 0.27, 0.28, 0.3); t.rub({ at: i * 0.27 + 0.05, dur: 0.18, g: 0.12, f0: 1500, f1: 2700, q: 0.6, rough: 0.8, grain: 0.004 }); yield; } return t.finish(0.4, 0.1); });
add('tecla', 0.12, 3, function* (t) { t.clank(0, 0.4, 2100, 0.6); t.strike({ g: 0.5, lo: 1190, hi: 1210, n: 2, d: 0.03, damp: 0, dur: 0.002, grit: 0.05 }); return t.finish(0.35, 0.01); });
add('painel.erro', 0.5, 1, function* (t) { for (const at of [0, 0.16]) t.strike({ at, g: 0.8, lo: 205, hi: 212, n: 3, d: 0.05, damp: 0, dur: 0.09, grit: 0.9 }); return t.finish(0.5, 0.03); });
add('painel.abre', 2.6, 1, function* (t) { for (const [i, f] of [784, 1047, 1568].entries()) t.strike({ at: i * 0.09, g: 0.5, lo: f * 0.998, hi: f * 1.002, n: 2, d: 0.08, damp: 0, dur: 0.002, grit: 0.05 }); yield; t.clank(0.34, 0.9, 520, 2.2); t.thud(0.34, 0.9, 50, 160, 0.05); yield; t.slide(0.42, 1.7, 0.5, 420, 1.2); t.rub({ at: 0.42, dur: 1.8, g: 0.4, f0: 170, f1: 260, q: 0.8, rough: 0.6, grain: 0.02, peak: 0.4 }); yield; t.clank(2.18, 1, 460, 2.2); t.thud(2.18, 1, 46, 150, 0.06); return t.finish(0.8, 0.15); });
add('nuke.sirene', 3.6, 1, function* (t) { for (const [c, out] of t.ch.entries()) { let a = 0, b = 0; for (let i = 0; i < t.n; i++) { const u = i / RATE, f = 310 + 260 * Math.sin(Math.PI * Math.min(1, u / 2.4) * 0.5) - Math.max(0, u - 2.6) * 60 + c * 1.5; a += TAU * f / RATE; b += TAU * f * 1.498 / RATE; const s = Math.sin(a) + 0.45 * Math.sin(2 * a) + 0.3 * Math.sin(3 * a) + 0.35 * Math.sin(b); out[i] += 0.35 * s * Math.min(1, u * 2.2) * Math.min(1, (3.6 - u) * 4); } } yield; t.drive(1.4, 0.08); return t.finish(0.6, 0.05); }, 2);
add('nuke.queda', 3.6, 1, function* (t) { let a = 0; for (let i = 0; i < t.n; i++) { const u = i / t.n, f = 1900 - 1500 * u ** 1.6; a += TAU * f / RATE; const s = Math.sin(a) * 0.12 * u; for (const out of t.ch) out[i] += s; } yield; t.rub({ dur: 3.6, g: 0.9, f0: 160, f1: 900, q: 0.5, rough: 0.35, grain: 0.012, peak: 0.96 }); return t.finish(0.8, 0.01); }, 2);
add('ajuda', 0.9, 1, function* (t) { for (const [at, f] of [[0, 932], [0.16, 932], [0.32, 1245]]) t.strike({ at, g: 0.7, lo: f * 0.998, hi: f * 1.002, n: 2, d: 0.09, damp: 0, dur: 0.004, grit: 0.05 }); yield; t.rub({ dur: 0.6, g: 0.05, f0: 1600, f1: 2400, q: 1, rough: 0.9, grain: 0.003 }); return t.finish(0.5, 0.08); });
add('marca', 0.4, 1, function* (t) { for (const [at, f] of [[0, 1175], [0.07, 1568]]) t.strike({ at, g: 0.6, lo: f * 0.998, hi: f * 1.002, n: 2, d: 0.06, damp: 0, dur: 0.003, grit: 0.05 }); return t.finish(0.4, 0.05); });
add('reviver', 1.1, 1, function* (t) { t.cloth(0, 0.4, 0.3); for (const [i, f] of [392, 523, 659, 784].entries()) t.strike({ at: 0.05 + i * 0.1, g: 0.5, lo: f * 0.998, hi: f * 1.002, n: 2, d: 0.22, damp: 0, dur: 0.004, grit: 0.05 }); yield; t.thud(0.02, 0.5, 60, 170, 0.04); return t.finish(0.5, 0.15); });
add('cura.lata', 1.1, 1, function* (t) { t.clank(0, 0.5, 2600, 0.7); t.noise({ at: 0.03, a: 0.01, d: 0.14, g: 0.5, type: 'hp', f0: 3800 }); yield; for (let i = 0; i < 3; i++) t.strike({ at: 0.45 + i * 0.2, g: 0.5, lo: 170, hi: 420, n: 4, d: 0.03, dur: 0.01, grit: 0.3 }); return t.finish(0.45, 0.08); });

// As pistolas de graça são ouvidas já na primeira rodada: ficam prontas junto com as outras armas. A semente continua sendo a da posição na lista.
const EARLY = new Set(['glock', 'usp'].flatMap((id) => [`shot.${id}`, `tail.${id}`]));

export const SOUNDS = list;

// Gera tudo, uma camada por `next()`. A cada som pronto, chama store(nome, variação, canais).
/** `skip(nome)`: o que já existe gravado e não precisa ser feito. */
export function* synthesize(store, skip = null) {
  let seed = 7;
  const queue = list.map((s) => { const job = { s, seed }; seed += s.variants; return job; }), at = list.findIndex((s) => s.name === 'tail.python') + 1;
  const early = queue.filter((j) => EARLY.has(j.s.name));
  for (const { s, seed } of [...queue.slice(0, at), ...early, ...queue.slice(at).filter((j) => !early.includes(j))]) for (let v = 0; v < s.variants && !skip?.(s.name); v++) {
    store(s.name, v, yield* s.make(new Tape(s.seconds, s.channels, seed + v), v));
    yield;
  }
  lab = null; dry = {};
}
