// Sons gravados (tools/sons/montar.py): baixa as duas folhas, decodifica fora do quadro e corta cada som.
import { SHEETS, STAMP, CLICK, SCALE, TAKES } from './gravacoes.js';
export { TAKES };
const RATE = 48000;

/** Entrega cada nome pronto em store(nome, [AudioBuffer...]). Rejeita se faltar folha: a síntese assume. */
export async function loadTakes(store, { base = '', hurry = false } = {}) {
  const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  await Promise.all(SHEETS.map(async (url, sheet) => {
    const answer = await fetch(`${base}${url}?v=${STAMP}`); if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
    const data = await answer.arrayBuffer(), whole = await new Promise((ok, no) => { const p = new Offline(sheet + 1, 1, RATE).decodeAudioData(data, ok, no); p?.catch?.(no); });
    // O MP3 ganha um pedaço de silêncio no começo, que muda de navegador para navegador: o estalo de referência diz quanto.
    const first = whole.getChannelData(0), end = Math.min(first.length, RATE * 0.35); let top = 0, shift = 0;
    for (let i = 0; i < end; i++) top = Math.max(top, Math.abs(first[i]));
    if (top < 0.1) throw new Error(`${url}: sem referência`);
    while (Math.abs(first[shift]) < top * 0.5) shift++;
    shift = shift / RATE - CLICK;
    let budget = performance.now() + 4;
    for (const [name, [of, cuts]] of Object.entries(TAKES)) {
      if (of !== sheet) continue;
      store(name, cuts.map(([at, long]) => {
        const from = Math.round((at + shift) * RATE), n = Math.min(Math.round(long * RATE), whole.length - from), out = new AudioBuffer({ length: n, numberOfChannels: sheet + 1, sampleRate: RATE });
        for (let c = 0; c <= sheet; c++) {
          const to = out.getChannelData(c); to.set(whole.getChannelData(c).subarray(from, from + n));
          for (let i = 0; i < n; i++) to[i] /= SCALE;
          for (let i = 0; i < 24; i++) { to[i] *= i / 24; to[n - 1 - i] *= i / 24; }
        }
        return out;
      }));
      if (!hurry && performance.now() > budget) { await new Promise((go) => setTimeout(go, 4)); budget = performance.now() + 4; }
    }
  }));
}
