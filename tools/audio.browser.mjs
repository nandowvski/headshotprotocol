// Testa createAudio de verdade no Chromium: mixagens offline pelo mestre + ciclo de vida com AudioContext real.
import fs from 'node:fs'; import { open } from './browser.mjs';
const { page, errors, close } = await open({ page: 'tools/audio.html' }); let bad = 0;
const check = (ok, m) => { console.log(ok ? 'ok   ' : 'FALHA', m); if (!ok) bad++; };
const out = process.argv[2]; // pasta opcional para gravar WAVs
try {
  const mixes = await page.evaluate(async () => {
    const { createAudio } = await import('/src/audio.js'); const { createBus } = await import('/src/bus.js'); const { CONFIG } = await import('/src/config.js');
    const camera = { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1.6, 0, 1] } }; const here = { x: 0, y: 0, z: 0 };
    window.render = async (seconds, events, volume = 1) => {
      const context = new OfflineAudioContext(2, Math.ceil(seconds * 44100), 44100), bus = createBus(), audio = createAudio({ bus, camera, context });
      audio.setVolume(volume);
      const at = new Map(); for (const [t, n, d] of [[0, 'ui', { kind: 'start' }], ...events]) { const q = Math.round(t * 44100 / 128); if (!at.has(q)) at.set(q, []); at.get(q).push([n, d]); }
      let voices = 0;
      for (const [q, list] of at) { const go = () => { for (const [n, d] of list) n === 'volume' ? audio.setVolume(d) : bus.emit(n, d); voices = Math.max(voices, audio.stats().voices); }; if (!q) go(); else context.suspend(q * 128 / 44100).then(() => { go(); context.resume(); }); }
      const b = await context.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1);
      const part = (a, z) => { let p = 0, e = 0, el = 0, er = 0, clip = 0, jump = 0; const i0 = Math.floor(a * 44100), i1 = Math.min(L.length, Math.floor(z * 44100)); for (let i = i0; i < i1; i++) { const m = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (!Number.isFinite(m)) return { nan: true }; p = Math.max(p, m); if (m > 0.95) clip++; el += L[i] ** 2; er += R[i] ** 2; if (i > i0) jump = Math.max(jump, Math.abs(L[i] - L[i - 1])); } const n = i1 - i0; e = (el + er) / 2; return { peak: p, rms: Math.sqrt(e / n), l: Math.sqrt(el / n), r: Math.sqrt(er / n), clip: clip / n, jump }; };
      // energia numa frequência (Goertzel) num trecho
      const at1 = (f, a, z) => { let c = 0, s = 0; const i0 = Math.floor(a * 44100), i1 = Math.floor(z * 44100); for (let i = i0; i < i1; i++) { c += L[i] * Math.cos(2 * Math.PI * f * i / 44100); s += L[i] * Math.sin(2 * Math.PI * f * i / 44100); } return Math.hypot(c, s) / (i1 - i0) * 2; };
      return { part, at1, voices, L, R };
    };
    const wav = (m) => { const n = m.L.length, v = new Int16Array(n * 2); for (let i = 0; i < n; i++) { v[2 * i] = m.L[i] * 32767; v[2 * i + 1] = m.R[i] * 32767; } let s = ''; const u = new Uint8Array(v.buffer); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
    const R = { guns: {}, single: {}, files: {} }, T = 0.6, far = { x: 0, y: 1, z: -15 };
    for (const [id, w] of Object.entries(CONFIG.weapons)) if (w.kind === 'gun') {
      const ev = []; for (let t = T; t < T + 2; t += 60 / w.rpm) { ev.push([t, 'shot', { weapon: id }]); ev.push([t, 'impact', { point: far, surface: 'concrete' }]); if (ev.length % 6 === 0) ev.push([t, 'hit', { part: 'head', killed: true }]); }
      const m = await window.render(3.2, ev); R.guns[id] = { ...m.part(T, T + 2), voices: m.voices }; R.files['auto-' + id] = wav(m);
      const s = await window.render(2.2, [[T, 'shot', { weapon: id }]]); R.guns[id].one = s.part(T, T + 0.25);
    }
    const one = async (key, name, data, z = 0.6) => { const m = await window.render(T + 1.2, [[T, name, data]]); R.single[key] = m.part(T, T + z); };
    for (const gait of ['run', 'walk', 'crouch']) for (const surface of ['concrete', 'metal', 'wood', 'sand']) await one(`passo ${gait} ${surface}`, 'footstep', { position: here, surface, gait, foot: 'L' }, 0.25);
    await one('pulo', 'jump', { position: here, surface: 'concrete' }, 0.25); await one('pouso leve', 'land', { position: here, surface: 'concrete', impact: 0.1 }, 0.25); await one('pouso forte', 'land', { position: here, surface: 'concrete', impact: 1 }, 0.25);
    await one('ding', 'hit', { part: 'head', killed: true }); await one('tick', 'hit', { part: 'torso' }, 0.2); await one('morte', 'death', { position: far }, 1.1); await one('respawn', 'respawn', { character: { position: far } });
    for (const p of ['start', 'magout', 'magin', 'bolt', 'end']) await one('ak ' + p, 'reload', { weapon: 'ak47', phase: p }, 0.3);
    for (const w of ['ak47', 'r9', 'python', 'awp', 'm9', 'karambit', 'butterfly']) await one('equip ' + w, 'equip', { weapon: w });
    await one('faca vento', 'swing', { weapon: 'm9', heavy: false }, 0.4); await one('faca forte', 'swing', { weapon: 'm9', heavy: true }); await one('faca corpo', 'knifeHit', { target: 'character', heavy: true, point: { x: 0, y: 1.4, z: -1 } }); await one('faca parede', 'knifeHit', { target: 'world', surface: 'metal', point: { x: 0, y: 1.4, z: -1 } });
    await one('luneta', 'ads', { weapon: 'awp', active: true }); await one('seco', 'dryfire', { weapon: 'ak47' }, 0.15); await one('impacto direita', 'impact', { point: { x: 5, y: 1.6, z: 0 }, surface: 'metal' }, 0.3); await one('impacto longe', 'impact', { point: { x: 0, y: 1.6, z: -45 }, surface: 'metal' }, 0.3);
    // ding por cima do tiro: energia em 1760/1865 Hz com e sem acerto
    R.ding = {}; for (const id of Object.keys(R.guns)) { const a = await window.render(1.5, [[T, 'shot', { weapon: id }]]), b = await window.render(1.5, [[T, 'hit', { part: 'head', killed: true }]]); let n = 0; for (let q = 1700; q <= 1920; q += 10) n += a.at1(q, T + 0.05, T + 0.2) ** 2 / 23; R.ding[id] = 20 * Math.log10(Math.max(...Array.from({ length: 60 }, (_, i) => b.at1(1725 + i * 3, T + 0.05, T + 0.2))) / Math.sqrt(n)); }
    // pausa no meio da recarga e da cauda da AWP: silêncio; retomar não traz nada de volta
    const p = await window.render(2.5, [[T, 'shot', { weapon: 'awp' }], [T + 0.01, 'reload', { weapon: 'awp', phase: 'bolt' }], [T + 0.02, 'death', { position: far }], [T + 0.1, 'releaseInput', {}], [T + 0.15, 'shot', { weapon: 'ak47' }], [T + 1, 'ui', { kind: 'resume' }]]);
    R.pause = [p.part(T + 0.3, T + 0.98), p.part(T + 1.4, T + 1.8)];
    const v = await window.render(1.6, [[T, 'shot', { weapon: 'awp' }], [T + 0.1, 'volume', 0]]); R.mute = v.part(T + 0.5, 1.6);
    const c = await window.render(1.6, [[T, 'reload', { weapon: 'python', phase: 'magout' }], [T + 0.1, 'reload', { weapon: 'python', phase: 'cancel' }]]); R.cancel = c.part(T + 0.25, 1.4);
    // caos: 60 eventos no mesmo instante, repetidos
    const mad = []; for (let k = 0; k < 20; k++) for (const g of ['ak47', 'awp', 'deagle', 'm4', 'parafal', 'python', 'r9']) mad.push([T + k * 0.05, 'shot', { weapon: g }], [T + k * 0.05, 'impact', { point: far, surface: 'metal' }], [T + k * 0.05, 'hit', { part: 'head', killed: true }]);
    const x = await window.render(3, mad); R.chaos = { ...x.part(T, 3), voices: x.voices }; R.files.caos = wav(x);
    // sessão de exemplo
    const demo = []; let t = 0.8; for (let i = 0; i < 6; i++) { demo.push([t, 'footstep', { position: here, surface: ['concrete', 'metal', 'wood', 'sand'][i % 4], gait: 'run', foot: i % 2 ? 'R' : 'L' }]); t += 0.32; }
    for (const [id, w] of Object.entries(CONFIG.weapons)) if (w.kind === 'gun') { demo.push([t, 'equip', { weapon: id }]); t += 0.8; for (let i = 0; i < (w.auto ? 5 : 2); i++) { demo.push([t, 'shot', { weapon: id }]); t += id === 'awp' ? 1.3 : 60 / w.rpm; } t += 0.6; demo.push([t, 'reload', { weapon: id, phase: 'start' }]); for (const q of ['magout', 'magin', 'bolt']) demo.push([t + w.phases[q] * w.reload, 'reload', { weapon: id, phase: q }]); t += w.reload; demo.push([t, 'reload', { weapon: id, phase: 'end' }]); t += 0.4; }
    for (const id of ['m9', 'karambit', 'butterfly']) { demo.push([t, 'equip', { weapon: id }]); t += 1.2; demo.push([t, 'swing', { weapon: id }], [t + 0.13, 'knifeHit', { target: 'character', point: { x: 0, y: 1.4, z: -1 } }], [t + 0.13, 'hit', { part: 'torso' }]); t += 0.6; }
    demo.sort((a, b) => a[0] - b[0]); const d = await window.render(t + 1, demo); R.demo = d.part(0, t + 1); R.files.demo = wav(d);
    return R;
  });
  const f = (x) => x.toFixed(3);
  for (const [id, g] of Object.entries(mixes.guns)) { console.log(`  ${id}: rajada pico ${f(g.peak)} rms ${f(g.rms)} >0,95 em ${(g.clip * 100).toFixed(2)}% vozes ${g.voices}; tiro único pico ${f(g.one.peak)} rms ${f(g.one.rms)}; ding +${mixes.ding[id].toFixed(1)} dB`); check(!g.nan && g.peak <= 1 && g.clip < 0.01, `${id} 2 s sem estourar`); check(mixes.ding[id] > 6, `${id} ding audível`); }
  for (const [k, s] of Object.entries(mixes.single)) { console.log(`  ${k.padEnd(24)} pico ${f(s.peak)} rms ${f(s.rms)} E/D ${f(s.l)}/${f(s.r)}`); check(s.peak > 0.004 && s.peak < 0.9, k); }
  const S = mixes.single, quiet = Math.min(...Object.values(mixes.guns).map((g) => g.one.rms));
  for (const s of ['concrete', 'metal', 'wood', 'sand']) { const [r, w, c] = ['run', 'walk', 'crouch'].map((g) => S[`passo ${g} ${s}`].rms); check(r > w && w > c * 2 && r < quiet / 3, `passos ${s}: ${f(r)} > ${f(w)} > ${f(c)}, tiro mais fraco ${f(quiet)}`); }
  check(S['impacto direita'].r > S['impacto direita'].l * 2, 'lado direito'); check(S['impacto longe'].rms < S['impacto direita'].rms / 2, 'distância');
  check(mixes.pause.every((p) => p.peak < 0.002), `pausa silencia e nada volta (${mixes.pause.map((p) => p.peak.toExponential(1))})`); check(mixes.mute.peak < 0.001, 'volume zero'); check(mixes.cancel.peak < 0.002, 'cancelar recarga corta o som');
  check(mixes.chaos.peak <= 1 && mixes.chaos.voices <= 36, `caos pico ${f(mixes.chaos.peak)} vozes ${mixes.chaos.voices}`); check(mixes.demo.peak <= 1, `sessão pico ${f(mixes.demo.peak)}`);
  if (out) { fs.mkdirSync(out, { recursive: true }); for (const [k, b64] of Object.entries(mixes.files)) { const d = Buffer.from(b64, 'base64'), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(44100, 24); h.writeUInt32LE(176400, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40); fs.writeFileSync(`${out}/${k}.wav`, Buffer.concat([h, d])); } }

  const life = await page.evaluate(async () => {
    const { createAudio } = await import('/src/audio.js'); const { createBus } = await import('/src/bus.js'); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const camera = { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1.6, 0, 1] } }, r = {};
    const all = (bus) => { for (const [n, d] of [['shot', { weapon: 'ak47' }], ['shot', { weapon: 'xx' }], ['equip', { weapon: 'nada' }], ['reload', {}], ['impact', {}], ['impact', { point: { x: NaN, y: 0, z: 0 }, surface: 'gelo' }], ['hit', {}], ['death', {}], ['respawn', {}], ['footstep', {}], ['land', {}], ['jump', {}], ['swing', {}], ['knifeHit', {}], ['ads', {}], ['bolt', {}], ['dryfire', {}], ['ui', {}]]) bus.emit(n, d); };
    // sem Web Audio
    const saved = window.AudioContext; window.AudioContext = undefined; let bus = createBus(), a = createAudio({ bus, camera }); a.unlock(); a.setVolume(0.5); a.update(0.016); all(bus); r.missing = a.stats().state;
    // construtor que falha
    window.AudioContext = class { constructor() { throw new Error('bloqueado'); } }; const warn = console.warn; console.warn = () => {}; bus = createBus(); a = createAudio({ bus, camera }); a.unlock(); all(bus); r.broken = a.stats().state; window.AudioContext = saved;
    // travado: eventos antes do clique não acumulam
    let slices = 0, worst = 0, busy = 0; const st = window.setTimeout; window.setTimeout = (f, ms) => st(() => { const t = performance.now(); f(); const d = performance.now() - t; slices++; busy += d; worst = Math.max(worst, d); }, ms);
    bus = createBus(); a = createAudio({ bus, camera }); bus.emit('ui', { kind: 'start' }); for (let i = 0; i < 50; i++) all(bus);
    const t0 = performance.now(); while (a.stats().ready < 174 && performance.now() - t0 < 30000) await new Promise((q) => st(q, 20)); r.load = [performance.now() - t0, slices, busy, worst, a.stats().ready]; window.setTimeout = st;
    a.unlock(); await wait(300); r.unlocked = a.stats(); bus.emit('ui', { kind: 'start' }); all(bus); bus.emit('ui', { kind: 'start' }); bus.emit('shot', { weapon: 'awp' }); r.after = a.stats(); bus.emit('ui', { kind: 'pause' }); await wait(500); r.paused = a.stats();
    bus.emit('ui', { kind: 'resume' }); const c0 = performance.now(); for (let i = 0; i < 2000; i++) bus.emit('shot', { weapon: 'm4' }); r.cost = (performance.now() - c0) / 2000; r.cap = a.stats().voices; console.warn = warn; return r;
  });
  check(life.missing === 'none' && life.broken === 'locked', 'sem áudio / construtor quebrado não lança erro');
  check(life.unlocked.state === 'running' && life.unlocked.voices === 0, 'desbloqueio sem rajada atrasada'); check(life.after.voices > 0 && life.paused.voices === 0, `toca ${life.after.voices} vozes e pausa em ${life.paused.voices}`);
  check(life.cap <= 36, `teto de vozes ${life.cap}, ${(life.cost * 1000).toFixed(0)} µs por tiro`); console.log('  preparo: [ms total, fatias, ms de CPU, pior fatia, prontos]', life.load.map((x) => +x.toFixed(1)));
  check(life.load[4] === 174, 'todos os sons prontos'); check(!errors.length, 'console limpo');
} finally { await close(); }
console.log(bad ? `${bad} falhas` : 'TUDO OK'); process.exitCode = bad ? 1 : 0;
