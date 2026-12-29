// Trilha do Battle Royale, composta e tocada na hora por osciladores (nada gravado, nada copiado): ré menor, 108 batidas por minuto.
// Quatro climas que se encaixam no mesmo compasso: sala (espera), voo (avião), queda (salto) e fim. Vazio = silêncio.
const BPM = 108, S16 = 60 / BPM / 4;
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
const CHORDS = [[50, 57, 62, 65], [46, 53, 58, 62], [53, 57, 60, 65], [48, 55, 60, 64]]; // Dm, Bb, F, C
const LEAD = [[0, 69, 6], [6, 72, 2], [8, 74, 8], [16, 74, 6], [22, 72, 2], [24, 70, 8], [32, 69, 6], [38, 72, 2], [40, 77, 8], [48, 76, 6], [54, 74, 2], [56, 72, 8]]; // [semicolcheia, nota, duração]
const MOODS = { sala: { pad: 0.5, pluck: 0.5, drum: 0, bass: 0.3, lead: 0, hat: 0, bright: 700 }, voo: { pad: 0.7, pluck: 0.25, drum: 0.55, bass: 0.7, lead: 0, hat: 0.3, bright: 1000 }, queda: { pad: 0.7, pluck: 0.5, drum: 1, bass: 0.9, lead: 0.8, hat: 0.6, bright: 2200 }, fim: { pad: 0.9, pluck: 0.6, drum: 0.3, bass: 0.6, lead: 0.5, hat: 0, bright: 1500 } };

/** deck() → { ctx, out, playing } ou null, enquanto o som não foi liberado. */
export function createScore({ deck }) {
  let mood = '', now = null, step = 0, next = 0, level = 0.5, out = null, tone = null, ctx = null, noise = null;
  function setup(d) {
    ctx = d.ctx; out = ctx.createGain(); out.gain.value = 0; tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 900; tone.Q.value = 0.4;
    const echo = ctx.createDelay(1), back = ctx.createGain(), wet = ctx.createGain(); echo.delayTime.value = S16 * 3; back.gain.value = 0.32; wet.gain.value = 0.28; tone.connect(out); tone.connect(echo); echo.connect(back); back.connect(echo); echo.connect(wet); wet.connect(out); out.connect(d.out);
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate); const n = noise.getChannelData(0); for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
  }
  /** Uma nota: ataque a, corpo d, volume g. */
  function note(type, f, t, a, d, g, to = tone, bend = 0) {
    const o = ctx.createOscillator(), v = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (bend) o.frequency.exponentialRampToValueAtTime(bend, t + d * 0.5);
    v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + a); v.gain.setTargetAtTime(0, t + Math.max(a, d * 0.6), d * 0.18); o.connect(v); v.connect(to); o.start(t); o.stop(t + d * 1.7 + a); o.onended = () => v.disconnect();
  }
  function puff(t, d, g, type, f) { const s = ctx.createBufferSource(), q = ctx.createBiquadFilter(), v = ctx.createGain(); s.buffer = noise; q.type = type; q.frequency.value = f; v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(0.0004, t + d); s.connect(q); q.connect(v); v.connect(out); s.start(t, Math.random() * 0.2); s.stop(t + d + 0.02); s.onended = () => v.disconnect(); }
  const drum = (t, g) => { note('sine', 128, t, 0.003, 0.34, g * 0.85, out, 46); puff(t, 0.09, g * 0.22, 'lowpass', 420); };
  function beat(m, i, t) {
    const bar = Math.floor(i / 16) % 4, at = i % 16, chord = CHORDS[bar], long = S16 * 16;
    if (at === 0) { for (const [k, n] of chord.entries()) for (const det of [0.997, 1.003]) note('sawtooth', hz(n) * det, t, 0.5, long * 0.95, m.pad * (k ? 0.045 : 0.06)); }
    if (m.bass && at % 2 === 0) note('triangle', hz(chord[0] - 12), t, 0.008, S16 * 1.8, m.bass * (at % 8 === 0 ? 0.24 : 0.15), out);
    if (m.pluck && at % 2 === 0) { const n = chord[[1, 2, 3, 2, 1, 3, 2, 3][at / 2]] + 12; note('triangle', hz(n), t, 0.004, 0.24, m.pluck * 0.13); }
    if (m.drum && (at === 0 || at === 6 || at === 10 || (bar === 3 && at >= 12))) drum(t, m.drum * (at === 0 ? 0.62 : at >= 12 ? 0.3 + (at - 12) * 0.07 : 0.4));
    if (m.drum > 0.7 && (at === 4 || at === 12)) puff(t, 0.17, 0.13, 'bandpass', 1700);
    if (m.hat && at % 2 === 0) puff(t, 0.035, m.hat * (at % 4 ? 0.06 : 0.03), 'highpass', 7000);
    if (m.lead) for (const [s, n, l] of LEAD) if (s === i % 64) { note('sawtooth', hz(n), t, 0.03, l * S16 * 0.95, m.lead * 0.075); note('square', hz(n - 12) * 1.002, t, 0.04, l * S16 * 0.95, m.lead * 0.035); }
  }
  return {
    get mood() { return mood; },
    play(name) { mood = MOODS[name] ? name : ''; }, setVolume(v) { level = Math.min(1, Math.max(0, v)) ** 1.5; },
    /** Todo quadro: agenda as próximas notas e aproxima o volume. */
    update() {
      const d = deck(); if (!d) return; if (!out) { if (!mood) return; setup(d); }
      const t = ctx.currentTime, m = d.playing && level > 0 ? MOODS[mood] : null;
      if (m) { if (now !== mood) { if (!now) { step = 0; next = t + 0.08; } now = mood; tone.frequency.setTargetAtTime(m.bright, t, 0.6); } out.gain.setTargetAtTime(level * 0.8, t, 0.35); if (next < t - 0.3) next = t + 0.05; while (next < t + 0.18) { beat(m, step++, next); next += S16; } } else if (now) { now = null; out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, 0.7); }
    },
    /** Testes: escreve n compassos de um clima num contexto pronto. */
    render(c, to, name, bars) { setup({ ctx: c, out: to }); out.gain.value = 1; tone.frequency.value = MOODS[name].bright; for (let i = 0; i < bars * 16; i++) beat(MOODS[name], i, 0.05 + i * S16); },
  };
}
