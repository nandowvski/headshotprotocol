// Testa createAudio de verdade no Chromium: mixagens offline pelo mestre + ciclo de vida com AudioContext real.
// node tools/audio.browser.mjs                roda todas as partes em paralelo, cada uma no seu navegador
// node tools/audio.browser.mjs tiros [pasta]  roda uma só: tiros, acoes, sessao, granadas, destruicao, passos, vida (pasta: grava os WAVs)
import fs from 'node:fs'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { open } from './browser.mjs';
const PARTS = ['tiros', 'acoes', 'sessao', 'granadas', 'destruicao', 'passos', 'vida'], part = process.argv[2], out = process.argv[3];
if (!PARTS.includes(part)) {
  const t0 = Date.now(), me = fileURLToPath(import.meta.url), queue = [...PARTS]; let failed = 0;
  const run = (name) => new Promise((done) => { let text = ''; const p = spawn(process.execPath, [me, name, ...(part ? [part] : [])]); for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { text += d; }); p.on('close', (code) => { if (code) failed++; console.log(`---- ${name}\n${text.trim()}`); done(); }); });
  await Promise.all([0, 1, 2].map(async () => { while (queue.length) await run(queue.shift()); }));
  console.log(failed ? `${failed} partes com falha` : `TUDO OK em ${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(failed ? 1 : 0);
}
const { page, errors, close } = await open({ page: 'tools/audio.html' }); let bad = 0;
const check = (ok, m) => { console.log(ok ? 'ok   ' : 'FALHA', m); if (!ok) bad++; };
const save = (files) => { if (out) { fs.mkdirSync(out, { recursive: true }); for (const [k, b64] of Object.entries(files)) { const d = Buffer.from(b64, 'base64'), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(44100, 24); h.writeUInt32LE(176400, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40); fs.writeFileSync(`${out}/${k}.wav`, Buffer.concat([h, d])); } } };
const f = (x) => x.toFixed(3);
try {
  await page.evaluate(async () => {
    const { createAudio, preload } = await import('/src/audio.js'); await preload('/'); const { createBus } = await import('/src/bus.js'); const { CONFIG } = await import('/src/config.js');
    const camera = { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1.6, 0, 1] } }; const here = { x: 0, y: 0, z: 0 };
    const seed = (s) => { Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };
    // Cada evento sorteia sempre as mesmas variações (por `salt`), haja o que houver em volta: as medidas se repetem.
    window.render = async (seconds, events, volume = 1, { world = null, characters = null, salt = 1 } = {}) => {
      const context = new OfflineAudioContext(2, Math.ceil(seconds * 44100), 44100), bus = createBus(), audio = createAudio({ bus, camera, context, world, characters });
      audio.setVolume(volume);
      const at = new Map(); for (const [t, n, d] of [[0, 'ui', { kind: 'resume' }], ...events]) { const q = Math.round(t * 44100 / 128); if (!at.has(q)) at.set(q, []); at.get(q).push([n, d]); }
      let voices = 0;
      for (const [q, list] of at) { const go = () => { for (const [n, d] of list) { let h = salt * 7919; for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 2147483646; seed(h + q + 1); n === 'solta' ? d() : n === 'volume' ? audio.setVolume(d) : n === 'update' ? audio.update(d) : bus.emit(n, d); } voices = Math.max(voices, audio.stats().voices); }; if (!q) go(); else context.suspend(q * 128 / 44100).then(() => { go(); context.resume(); }); }
      const b = await context.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1);
      const part = (a, z) => { let p = 0, e = 0, el = 0, er = 0, clip = 0, jump = 0; const i0 = Math.floor(a * 44100), i1 = Math.min(L.length, Math.floor(z * 44100)); for (let i = i0; i < i1; i++) { const m = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (!Number.isFinite(m)) return { nan: true }; p = Math.max(p, m); if (m > 0.95) clip++; el += L[i] ** 2; er += R[i] ** 2; if (i > i0) jump = Math.max(jump, Math.abs(L[i] - L[i - 1])); } const n = i1 - i0; e = (el + er) / 2; return { peak: p, rms: Math.sqrt(e / n), l: Math.sqrt(el / n), r: Math.sqrt(er / n), clip: clip / n, jump }; };
      // energia numa frequência (Goertzel) num trecho
      const at1 = (f, a, z) => { let c = 0, s = 0; const i0 = Math.floor(a * 44100), i1 = Math.floor(z * 44100); for (let i = i0; i < i1; i++) { c += L[i] * Math.cos(2 * Math.PI * f * i / 44100); s += L[i] * Math.sin(2 * Math.PI * f * i / 44100); } return Math.hypot(c, s) / (i1 - i0) * 2; };
      return { part, at1, voices, L, R };
    };
    window.wav = (m) => { const n = m.L.length, v = new Int16Array(n * 2); for (let i = 0; i < n; i++) { v[2 * i] = m.L[i] * 32767; v[2 * i + 1] = m.R[i] * 32767; } let s = ''; const u = new Uint8Array(v.buffer); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
    // energia de 2 a 3,4 kHz (fora do zumbido) sobre a de 60 a 300 Hz, para medir o quanto está abafado
    window.band = (m, a, z, f0, f1, step) => { let e = 0, n = 0; for (let q = f0; q <= f1; q += step) { e += m.at1(q, a, z) ** 2; n++; } return e / n; };
    window.bright = (m, a, z) => Math.sqrt(band(m, a, z, 2000, 3400, 50) / (band(m, a, z, 60, 300, 12) + 1e-12));
    window.far = { x: 0, y: 1, z: -15 }; window.here = here; window.CONFIG = CONFIG; window.T = 0.6;
    window.one = async (R, key, name, data, z = 0.6) => { const m = await window.render(T + 1.2, [[T, name, data]]); R.single[key] = m.part(T, T + z); return m; };
  });
  if (part === 'passos') {
    const R = await page.evaluate(async () => {
      const open = { name: 'ilha', raycast: () => false }, roof = { name: 'ilha', raycast: () => true }, seen = {}; const db = (x) => 20 * Math.log10(x + 1e-9);
      const mean = (m) => { let lo = 0, hi = 0; for (let f = 100; f <= 900; f += 50) lo += m.at1(f, T, T + 0.25) ** 2; for (let f = 2000; f <= 6000; f += 100) hi += m.at1(f, T, T + 0.25) ** 2; return 10 * Math.log10(hi / lo); };
      const late = (m) => { let best = 0, top = -1; const a = Math.floor(T * 44100), b = a + 4000; for (let k = -45; k <= 45; k++) { let c = 0; for (let i = a; i < b; i++) c += m.L[i] * m.R[i + k]; if (c > top) { top = c; best = k; } } return best / 44.1; }; // ms que o direito atrasa
      const hear = async (x, y, z, name = 'footstep', world = open) => { const m = await window.render(1.3, [[T, name, { position: { x, y, z }, surface: 'sand', gait: 'run', foot: 'L', impact: 0.5 }]], 1, { world }), p = m.part(T, T + 0.3); return { rms: p.rms, lado: db(p.r) - db(p.l), atraso: late(m), brilho: mean(m) }; };
      const at = { direita: [4, 0, 0], esquerda: [-4, 0, 0], frente: [0, 0, -4], costas: [0, 0, 4], diagonal: [2.8, 0, -2.8], cima: [0.5, 3.4, -4], baixo: [0.5, -3.4, -4], perto: [0, 0, -2], cinco: [0, 0, -5], dez: [0, 0, -10], longe: [0, 0, -19] };
      for (const k in at) seen[k] = await hear(...at[k], 'footstep', k === 'cima' || k === 'baixo' ? roof : open);
      seen.meu = await hear(0, 0, 0); seen.pulo = await hear(3, 0, 0, 'jump'); seen.queda = await hear(3, 0, 0, 'land');
      const body = (x, z, more) => ({ list: [{ alive: true, brain: true, onGround: true, position: { x, y: 0, z }, velocity: { x: 7, y: 0, z: 0 }, ...more }] });
      const beside = await window.render(1.6, Array.from({ length: 30 }, (_, i) => [T + i / 60, 'update', 1 / 60]), 1, { world: open, characters: body(1, 0) }), b = beside.part(T, T + 0.8); seen.colado = { lado: db(b.r) - db(b.l) };
      const j = body(3, 0, { onGround: true, velocity: { x: 0, y: 0, z: 0 } }), c = j.list[0]; let n = 0; const jump = await window.render(2, Array.from({ length: 50 }, (_, i) => [T + i / 60, 'update', 1 / 60]).map((e, i) => (i === 5 ? [e[0], 'solta', () => { c.onGround = false; c.velocity.y = 5; }] : i === 40 ? [e[0], 'solta', () => { c.onGround = true; c.velocity.y = 0; }] : e)), 1, { world: open, characters: j });
      seen.botPulo = [jump.part(T, T + 0.06).rms, jump.part(T + 0.1, T + 0.35).rms, jump.part(T + 0.68, T + 0.9).rms];
      return seen;
    });
    for (const [k, v] of Object.entries(R)) console.log(`  ${k.padEnd(10)}`, JSON.stringify(v, (_, x) => (typeof x === 'number' ? +x.toFixed(3) : x)));
    check(R.direita.lado > 8 && R.esquerda.lado < -8 && Math.abs(R.frente.lado) < 1.5 && Math.abs(R.costas.lado) < 1.5, 'lado: direita e esquerda bem separadas, frente e costas no meio');
    check(R.direita.atraso < -0.4 && R.esquerda.atraso > 0.4 && Math.abs(R.frente.atraso) < 0.1, 'chega antes no ouvido do lado certo'); check(R.diagonal.lado > 4 && R.diagonal.lado < R.direita.lado, 'na diagonal fica entre a frente e o lado');
    check(R.colado.lado > 8, 'quem está colado do lado direito soa na direita'); check(R.frente.brilho > R.costas.brilho + 6, 'frente clara, costas abafadas'); check(R.cima.brilho > R.baixo.brilho + 15, 'andar de cima fino, de baixo grave');
    check(R.perto.rms > R.cinco.rms * 1.3 && R.cinco.rms > R.dez.rms * 1.8 && R.dez.rms > 0.004 && R.longe.rms < 1e-4, 'perto e longe bem diferentes'); check(R.cinco.rms > R.meu.rms * 1.3, 'a 5 m o passo do outro soa mais alto que o meu');
    check(R.botPulo[0] < 1e-3 && R.botPulo[1] > 0.004 && R.botPulo[2] > R.botPulo[1], 'pulo e queda dos outros têm som, a queda mais forte');
  }
  if (part === 'tiros') {
  const mixes = await page.evaluate(async () => {
    const R = { guns: {}, files: {}, ding: {} };
    for (const [id, w] of Object.entries(CONFIG.weapons)) if (w.kind === 'gun') {
      const ev = []; for (let t = T; t < T + 2; t += 60 / w.rpm) { ev.push([t, 'shot', { weapon: id }]); ev.push([t, 'impact', { point: far, surface: 'concrete' }]); if (ev.length % 6 === 0) ev.push([t, 'hit', { part: 'head', killed: true }]); }
      const m = await window.render(3.2, ev); R.guns[id] = { ...m.part(T, T + 2), voices: m.voices }; R.files['auto-' + id] = wav(m);
      const s = await window.render(2.2, [[T, 'shot', { weapon: id }]]); R.guns[id].one = s.part(T, T + 0.25);
    }
    // o acerto na cabeça por cima do tiro, no pior sorteio: o que sobra do disparo (mistura menos o acerto sozinho) contra o acerto
    for (const id of Object.keys(R.guns)) {
      const all = [];
      for (const helmet of [true, false]) for (const killed of [true, false]) {
        const H = [T, 'hit', { part: 'head', helmet, killed }], m = await window.render(1, [[T, 'shot', { weapon: id }], H]), b = await window.render(1, [H]); let e = 0, g = 0;
        for (let i = Math.floor((T + 0.05) * 44100); i < (T + 0.3) * 44100; i++) { e += b.L[i] ** 2; g += (m.L[i] - b.L[i]) ** 2; }
        all.push(10 * Math.log10(e / g));
      }
      R.ding[id] = Math.min(...all);
      // o tiro seguinte, meio segundo depois ou logo em seguida, volta inteiro
      const w = CONFIG.weapons[id], gap = 60 / w.rpm, hit = await window.render(1.2 + gap, [[T, 'shot', { weapon: id }], [T, 'hit', { part: 'arm' }], [T + gap, 'shot', { weapon: id }]]), head = await window.render(1.2 + gap, [[T, 'shot', { weapon: id }], [T, 'hit', { part: 'head' }], [T + gap, 'shot', { weapon: id }]]);
      R.guns[id].next = head.part(T + gap, T + gap + 0.03).peak / hit.part(T + gap, T + gap + 0.03).peak;
    }
    return R;
  });
  for (const [id, g] of Object.entries(mixes.guns)) { console.log(`  ${id}: rajada pico ${f(g.peak)} rms ${f(g.rms)} >0,95 em ${(g.clip * 100).toFixed(2)}% vozes ${g.voices}; tiro único pico ${f(g.one.peak)} rms ${f(g.one.rms)}; acerto na cabeça sobre o tiro +${mixes.ding[id].toFixed(1)} dB`); check(!g.nan && g.peak <= 1 && g.clip < 0.01, `${id} 2 s sem estourar`); check(mixes.ding[id] > 2, `${id}: acerto na cabeça aparece por cima do tiro`); check(g.next > 0.88, `${id}: o tiro depois do headshot sai inteiro (${f(g.next)})`); }
  save(mixes.files);
  }
  if (part === 'acoes') {
  const mixes = await page.evaluate(async () => {
    const R = { single: {}, guns: {} }, one = (...a) => window.one(R, ...a);
    for (const [id, w] of Object.entries(CONFIG.weapons)) if (w.kind === 'gun') R.guns[id] = { one: (await window.render(1, [[T, 'shot', { weapon: id }]])).part(T, T + 0.25) };
    for (const gait of ['run', 'walk', 'crouch']) for (const surface of ['concrete', 'metal', 'wood', 'sand']) await one(`passo ${gait} ${surface}`, 'footstep', { position: here, surface, gait, foot: 'L' }, 0.25);
    await one('pulo', 'jump', { position: here, surface: 'concrete' }, 0.25); await one('pouso leve', 'land', { position: here, surface: 'concrete', impact: 0.1 }, 0.25); await one('pouso forte', 'land', { position: here, surface: 'concrete', impact: 1 }, 0.25);
    await one('ding', 'hit', { part: 'head', killed: true }); await one('tick', 'hit', { part: 'torso' }, 0.2); await one('morte', 'death', { position: far }, 1.1); await one('respawn', 'respawn', { character: { position: far } });
    { // os quatro tiros na cabeça: energia em 7 faixas do ataque e 7 do resto
      const kinds = { 'capacete, vivo': [true, false], 'sem capacete, vivo': [false, false], 'capacete, morto': [true, true], 'sem capacete, morto': [false, true] }, sheet = {}, info = {}, far2 = {};
      for (const [k, [helmet, killed]] of Object.entries(kinds)) { const m = await window.render(2, [[T, 'hit', { part: 'head', helmet, killed }]]); R.single['cabeça ' + k] = m.part(T, T + 0.6); info[k] = [m.part(T, T + 0.15).rms, m.part(T + 0.3, T + 0.7).rms].map((x) => +x.toFixed(4)).join(' depois ');
        sheet[k] = [[0, 0.12], [0.15, 0.6]].flatMap(([a, z]) => [80, 180, 400, 900, 2000, 4200, 8500].map((q) => 10 * Math.log10(window.band(m, T + a, T + z, q * 0.8, q * 1.25, q * 0.05) + 1e-9))); }
      const names = Object.keys(kinds); for (let i = 0; i < 4; i++) for (let j = 0; j < i; j++) far2[`cabeça ${names[j]} x ${names[i]}`] = sheet[names[i]].reduce((n, x, q) => n + Math.abs(x - sheet[names[j]][q]), 0) / 14;
      R.heads = { far: far2, info };
    }
    for (const p of ['start', 'magout', 'magin', 'bolt', 'end']) await one('ak ' + p, 'reload', { weapon: 'ak47', phase: p }, 0.3);
    for (const w of ['ak47', 'r9', 'python', 'awp', 'm9', 'karambit', 'butterfly']) await one('equip ' + w, 'equip', { weapon: w });
    await one('faca vento', 'swing', { weapon: 'm9', heavy: false }, 0.4); await one('faca forte', 'swing', { weapon: 'm9', heavy: true }); await one('faca corpo', 'knifeHit', { target: 'character', heavy: true, point: { x: 0, y: 1.4, z: -1 } }); await one('faca parede', 'knifeHit', { target: 'world', surface: 'metal', point: { x: 0, y: 1.4, z: -1 } });
    await one('luneta', 'ads', { weapon: 'awp', active: true }); await one('seco', 'dryfire', { weapon: 'ak47' }, 0.15); await one('impacto direita', 'impact', { point: { x: 5, y: 1.6, z: 0 }, surface: 'metal' }, 0.3); await one('impacto longe', 'impact', { point: { x: 0, y: 1.6, z: -45 }, surface: 'metal' }, 0.3);
    // pausa no meio da recarga e da cauda da AWP: silêncio; retomar não traz nada de volta
    const p = await window.render(2.5, [[T, 'shot', { weapon: 'awp' }], [T + 0.01, 'reload', { weapon: 'awp', phase: 'bolt' }], [T + 0.02, 'death', { position: far }], [T + 0.1, 'releaseInput', {}], [T + 0.15, 'shot', { weapon: 'ak47' }], [T + 1, 'ui', { kind: 'resume' }]]);
    R.pause = [p.part(T + 0.3, T + 0.98), p.part(T + 1.4, T + 1.8)];
    const v = await window.render(1.6, [[T, 'shot', { weapon: 'awp' }], [T + 0.1, 'volume', 0]]); R.mute = v.part(T + 0.5, 1.6);
    const c = await window.render(1.6, [[T, 'reload', { weapon: 'python', phase: 'magout' }], [T + 0.1, 'reload', { weapon: 'python', phase: 'cancel' }]]); R.cancel = c.part(T + 0.5, 1.4); // antes disso ainda soa o eco do ambiente
    return R;
  });
  for (const [k, s] of Object.entries(mixes.single)) { console.log(`  ${k.padEnd(24)} pico ${f(s.peak)} rms ${f(s.rms)} E/D ${f(s.l)}/${f(s.r)}`); check(k.startsWith('passo walk') ? s.peak < 1e-3 : s.peak > 0.004 && s.peak < 0.9, k); }
  const S = mixes.single, quiet = Math.min(...Object.entries(mixes.guns).filter(([id]) => id !== 'usp').map(([, g]) => g.one.rms)); // a USP tem silenciador
  for (const s of ['concrete', 'metal', 'wood', 'sand']) { const [r, w, c] = ['run', 'walk', 'crouch'].map((g) => S[`passo ${g} ${s}`].rms); check(w < 1e-3 && r > c * 2 && c > 0 && r < quiet / 2, `passos ${s}: correr ${f(r)} > agachado ${f(c)}, Shift mudo ${f(w)}, tiro mais fraco ${f(quiet)}`); }
  for (const [k, v] of Object.entries(mixes.heads.far)) check(v > 3.5, `${k}: diferença média ${v.toFixed(1)} dB por faixa`); console.log('  cabeça', mixes.heads.info);
  check(S['impacto direita'].r > S['impacto direita'].l * 2, 'lado direito'); check(S['impacto longe'].rms < S['impacto direita'].rms / 2, 'distância');
  check(mixes.pause.every((p) => p.peak < 0.002), `pausa silencia e nada volta (${mixes.pause.map((p) => p.peak.toExponential(1))})`); check(mixes.mute.peak < 0.001, 'volume zero'); check(mixes.cancel.peak < 0.003, `cancelar recarga corta o som (${mixes.cancel.peak.toExponential(1)})`);
  }
  if (part === 'sessao') {
  const mixes = await page.evaluate(async () => {
    const R = { files: {} };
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
  check(mixes.chaos.peak <= 1 && mixes.chaos.voices <= 48, `caos pico ${f(mixes.chaos.peak)} vozes ${mixes.chaos.voices}`); check(mixes.demo.peak <= 1, `sessão pico ${f(mixes.demo.peak)}`);
  save(mixes.files);
  }
  if (part === 'granadas') {
  const mixes = await page.evaluate(async () => {
    const R = { single: {}, files: {} }, G = R.nades = {}, H = 0.6, at = (z, x = 0) => ({ x, y: 0.1, z });
    const onset = (m) => { for (let i = Math.floor(H * 44100); i < m.L.length; i++) if (Math.abs(m.L[i]) > 0.01) return i / 44100 - H; return -1; };
    const ring = (m, a) => { let e = 0; for (const q of [3950, 3957]) e = Math.max(e, m.at1(q, a, a + 0.15)); return e; };
    const solo = async (key, name, data) => { const m = await window.render(H + 1, [[H, name, data]]); R.single[key] = m.part(H, H + 0.6); return m; };
    for (const w of ['he', 'flash']) { await solo('equip ' + w, 'equip', { weapon: w }); await solo('pino ' + w, 'pin', { weapon: w }); await solo('compra ' + w, 'buy', { weapon: w }); }
    await solo('compra ak47', 'buy', { weapon: 'ak47' }); await solo('sem granada', 'noGrenade', { weapon: 'he' }); await solo('chat', 'chat', { team: true });
    for (const kind of ['long', 'short']) await solo('arremesso ' + kind, 'throw', { weapon: 'he', kind });
    for (const surface of ['concrete', 'metal', 'wood', 'sand']) for (const speed of [2, 12]) { const m = await solo(`quique ${surface} ${speed}`, 'bounce', { weapon: 'he', position: at(-4), surface, speed }); G[`q ${surface} ${speed}`] = bright(m, H, H + 0.3); }
    for (const speed of [2, 12]) { let e = 0; for (let salt = 1; salt <= 4; salt++) { const m = await window.render(H + 0.5, [[H, 'bounce', { weapon: 'he', position: at(-4), surface: 'concrete', speed }]], 1, { salt }); e += band(m, H, H + 0.3, 5000, 10000, 100) / band(m, H, H + 0.3, 60, 300, 12); } G['agudo ' + speed] = e; }
    for (const kind of ['open', 'close']) { const m = await window.render(3, [[H, 'ui', { kind }], [1.2, 'shot', { weapon: 'awp' }]]); R.single['janela ' + kind] = m.part(H, H + 0.3); G['jogo ' + kind] = m.part(1.2, 1.5).peak; }
    { const m = await window.render(2, [[H, 'releaseInput', {}], [H, 'ui', { kind: 'open' }], [1.2, 'shot', { weapon: 'awp' }]]); G['jogo solto'] = m.part(1.2, 1.5).peak; }
    const boom = (d, salt) => window.render(H + 3.8, [[H, 'explode', { position: at(-d), surface: 'sand' }]], 1, { salt });
    G.falls = []; for (let salt = 1; salt <= 6; salt++) { const e = []; for (const d of [2, 10, 25, 60]) e.push((await boom(d, salt)).part(H + d / 343, H + d / 343 + 0.6).rms); G.falls.push(e); }
    for (const d of [2, 10, 25, 60]) { const m = await boom(d, 1); G['he ' + d] = { ...m.part(H, H + 1), bright: bright(m, H + d / 343, H + d / 343 + 0.3), onset: onset(m), tail: m.part(H + 1, H + 1.6).rms, end: m.part(H + 3.6, H + 3.8).peak }; R.files['he-' + d] = wav(m); }
    { const m = await window.render(H + 2, [0, 0.1, 0.2].map((q, i) => [H + q, 'explode', { position: at(-2 - i, i * 2 - 2), surface: 'concrete' }])); G.three = { ...m.part(H, H + 2), voices: m.voices }; R.files['he-tres'] = wav(m); }
    { const hits = []; for (let i = 0; i < 5; i++) hits.push([H, 'hit', { part: 'torso', killed: true }], [H, 'death', { position: at(-5, i) }]); const m = await window.render(H + 2, [[H, 'explode', { position: at(-5) }], ...hits]); G.massacre = m.part(H, H + 2); }
    { const m = await window.render(H + 1.5, [[H, 'flash', { position: at(-20, 10), blind: 0.1, time: 1 }]]); G.weak = { ...m.part(H, H + 1), ring: ring(m, H + 0.8) }; }
    { const m = await window.render(H + 5, [[H, 'flash', { position: at(-3), blind: 1, time: 3 }]]); G.strong = { ...m.part(H, H + 0.4), rings: [0.6, 1.2, 2, 2.6, 3.4].map((q) => ring(m, H + q)), end: m.part(H + 3.8, H + 5).peak }; R.files.flash = wav(m); }
    { // tiros antes, durante e depois do atordoamento
      const T1 = [0.6, 2.2, 4.6, 6.6], m = await window.render(7.6, [...T1.map((q) => [q, 'shot', { weapon: 'ak47' }]), [1.6, 'flash', { position: at(-3), blind: 1, time: 3 }]]); G.duck = T1.map((q) => [m.part(q, q + 0.2).rms, bright(m, q, q + 0.2)]); R.files['flash-tiros'] = wav(m); }
    { const F = [H, 'flash', { position: at(-3), blind: 1, time: 3 }];
      const m = await window.render(3, [F, [1.2, 'ui', { kind: 'pause' }], [1.8, 'ui', { kind: 'resume' }], [2.2, 'shot', { weapon: 'ak47' }]]); G.cleared = [m.part(1.5, 1.79).peak, ring(m, 2), bright(m, 2.2, 2.4)];
      const n = await window.render(3, [F, [1.2, 'ui', { kind: 'start' }]]); G.restart = ring(n, 2);
      const z = await window.render(2.5, [[0.05, 'volume', 0], F, [1, 'explode', { position: at(-3) }]]); G.mute = z.part(H, 2.5).peak;
      const two = await window.render(4.5, [F, [1.6, 'flash', { position: at(-20), blind: 0.3, time: 0.5 }]]); G.twice = [ring(two, 2.4), two.part(4, 4.5).peak]; }
    return R;
  });
  for (const [k, s] of Object.entries(mixes.single)) { console.log(`  ${k.padEnd(24)} pico ${f(s.peak)} rms ${f(s.rms)} E/D ${f(s.l)}/${f(s.r)}`); check(k.startsWith('passo walk') ? s.peak < 1e-3 : s.peak > 0.004 && s.peak < 0.9, k); }
  const N = mixes.nades; console.log(JSON.stringify(N, (k, v) => typeof v === 'number' ? +v.toPrecision(3) : v).replace(/("(he|three|massacre|weak|strong|duck|cleared|q concrete))/g, '\n  $1'));
  for (const d of [2, 10, 25, 60]) check(!N['he ' + d].nan && N['he ' + d].peak < 0.95 && N['he ' + d].end < 1e-3, `HE a ${d} m sem estourar e termina em silêncio`);
  check(N.falls.every((e) => e[0] > e[1] && e[1] > e[2] * 1.2 && e[2] > e[3] * 1.2 && e[0] > e[2] * 1.35), 'HE cai com a distância'); check(N['he 60'].bright < N['he 2'].bright / 3, 'HE longe é abafada'); check(N['he 60'].onset > 0.15 && N['he 2'].onset < 0.02, 'HE longe demora a chegar'); check(N['he 2'].tail > 0.004, 'cauda longa');
  check(N.three.peak <= 0.98 && N.three.clip < 0.01 && N.three.voices <= 12, 'três explosões em 200 ms'); check(N.massacre.peak <= 0.98 && N.massacre.clip < 0.01, 'explosão que acerta cinco');
  check(N.weak.peak > 0.05 && N.weak.ring < 1e-3, 'flash fraca só estala'); check(N.strong.rings[0] > 0.02 && N.strong.rings.every((x, i, a) => !i || x <= a[i - 1] * 1.05) && N.strong.end < 1e-3, 'zumbido dura o tempo da cegueira e some');
  check(N.duck[1][0] < N.duck[0][0] * 0.75 /* inclui o zumbido */ && N.duck[1][1] < N.duck[0][1] / 2 && N.duck[3][0] > N.duck[0][0] * 0.85, 'jogo abafado e recuperado'); check(N.cleared[0] < 1e-3 && N.cleared[1] < 1e-3 && N.cleared[2] > N.duck[0][1] * 0.6 && N.restart < 1e-3, 'pausar e reiniciar limpam o zumbido');
  check(N.mute < 1e-6, 'volume zero também cala o zumbido'); check(N.twice[0] > 0.01 && N.twice[1] < 1e-3, 'flash fraca não encurta a forte');
  check(N['q metal 12'] > N['q sand 12'] * 1.5 && N['q concrete 12'] > N['q sand 12'] * 1.5 && N['agudo 12'] > N['agudo 2'], 'quique muda com chão e velocidade'); check(N['jogo open'] > 0.3 && N['jogo close'] > 0.3 && N['jogo solto'] > 0.3, 'janela aberta não cala o jogo');
  save(mixes.files);
  }
  if (part === 'destruicao') {
  const mixes = await page.evaluate(async () => {
    const R = { single: {}, files: {} }, at = (z, x = 0, y = 1.5) => ({ x, y, z }), G = 44100;
    // parede de mentira: um plano em z = -3 com 3 m de altura (ou sem fim)
    const place = (name, top) => ({ name, raycast(o, d, max) { const t = (-3 - o.z) / d.z; return t > 0 && t < max && o.y + d.y * t < top; } });
    const open = { world: place('fabrica', -1) }, low = { world: place('fabrica', 3) }, tall = { world: place('fabrica', 99) }, training = { world: place('treino', 99) };
    const bot = { position: at(-6, 0, 0) }, shot = (z, x = 0, weapon = 'ak47') => ['botShot', { character: bot, weapon, origin: at(z, x), direction: at(1), end: at(0) }];
    const solo = async (key, name, data, z = 1, o = open) => { const m = await window.render(T + z + 0.1, [[T, name, data]], 1, o); R.single[key] = m.part(T, T + z); return m; };
    for (const id of ['ak47', 'awp', 'r9', 'he', 'm9', 'c4']) { await solo('solta ' + id, 'drop', { id, position: at(-1, 0, 1) }); await solo('cai ' + id, 'dropLand', { id, position: at(-2, 0, 0) }); await solo('pega ' + id, 'pick', { id, position: at(0, 0, 0) }); }
    R.files.planta = wav(await solo('plantar', 'plantStart', { who: 'player', site: 'A' }, 4)); await solo('plantar bot', 'plantStart', { who: bot }, 4); R.files.armada = wav(await solo('plantada', 'planted', { who: 'player', site: 'A', position: at(-1, 0, 0) }));
    R.files.desarme = wav(await solo('desarmar', 'defuseStart', { who: 'player', time: 8 }, 8)); R.files.cortada = wav(await solo('desarmada', 'defused', { who: bot }));
    await solo('pega bomba', 'bombPick', { who: bot }); await solo('rodada', 'roundStart', { round: 1 }); await solo('valendo', 'roundLive', {});
    R.files.vitoria = wav(await solo('vitória', 'roundEnd', { won: true }, 2)); R.files.derrota = wav(await solo('derrota', 'roundEnd', { won: false }, 2)); await solo('fim ganhou', 'matchEnd', { won: true }, 2.4); await solo('fim perdeu', 'matchEnd', { won: false }, 2.4);
    await solo('atingido', 'playerHurt', { amount: 30, part: 'torso', direction: at(1) }); await solo('atingido direita', 'playerHurt', { amount: 90, part: 'torso', direction: { x: -1, y: 0, z: 0 } }); await solo('atingido cabeça', 'playerHurt', { amount: 75, part: 'head', direction: at(1) }); R.files.morrer = wav(await solo('morrer', 'playerDeath', { by: bot }, 1.4));
    const beep = await solo('bip', 'bombTick', { position: at(-8, 0, 0.1), left: 30 }); R.beep = [beep.at1(2380, T + 0.01, T + 0.1), beep.at1(7140, T + 0.01, T + 0.1), beep.part(T + 0.16, T + 0.5).rms / beep.part(T + 0.01, T + 0.1).rms];
    R.beepFar = (await window.render(T + 1, [[T, 'bombTick', { position: at(-30, 0, 0.1), left: 30 }]], 1, open)).part(T, T + 0.4).peak;
    { const ev = []; let t = T, left = 30; while (left > 0) { ev.push([t, 'bombTick', { position: at(-8), left }]); const g = Math.max(0.08, left / 30); left -= g; t += g; } ev.push([t, 'bombExplode', { position: at(-8) }], [t + 0.01, 'roundEnd', { won: true }]); const m = await window.render(t + 6, ev, 1, open); R.count = { ...m.part(0, t - 0.05), voices: m.voices }; R.files.contagem = wav(m); }
    // tiro de bot: distância, lado, parede
    const Q = R.shots = {}, gun = async (key, ev, o) => { const m = await window.render(T + 2.5, [[T, ...ev]], 1, o); Q[key] = { ...m.part(T, T + 1), bright: Math.sqrt(band(m, T, T + 0.35, 5000, 9000, 100) / band(m, T, T + 0.35, 60, 300, 12)), onset: [...m.L].findIndex((v, i) => i > T * G && Math.abs(v) > 0.003) / G - T }; R.files['bot-' + key] = wav(m); return m; };
    for (const d of [5, 15, 30, 60]) await gun('d' + d, shot(-d), open);
    await gun('direita', shot(0, 12), open); await gun('baixa', shot(-15), low); await gun('alta', shot(-15), tall); for (const w of ['awp', 'm4']) await gun(w, shot(-15, 0, w), open);
    const plain = await gun('treino', shot(-15), training), none = await gun('sem mundo', shot(-15)); const same = (a, b) => a.L.every((v, i) => Math.abs(v - b.L[i]) < 1e-5) && a.R.every((v, i) => Math.abs(v - b.R[i]) < 1e-5); R.same = [same(plain, none)];
    // o treino não muda: mesma sessão com e sem o mundo ligado ao som
    const tour = []; for (let i = 0; i < 12; i++) tour.push([T + i * 0.17, 'footstep', { position: at(-6, i - 6, 0), surface: 'wood', gait: 'run', foot: i % 2 ? 'L' : 'R' }], [T + i * 0.17, 'shot', { weapon: 'ak47' }], [T + i * 0.17, 'impact', { point: far, surface: 'metal' }], [T + i * 0.17, 'hit', { part: 'torso', ...(i % 2 ? { by: 'player' } : {}) }]);
    R.same.push(same(await window.render(3, tour), await window.render(3, tour, 1, training)));
    // retorno de acerto só quando foi o jogador
    const hit = async (o) => (await window.render(1.6, [[T, 'hit', { part: 'head', killed: true, ...o }]], 1, open)).part(T, 1.6); R.by = [await hit({ by: bot }), await hit({ by: 'player' }), await hit({})].map((x) => x.peak);
    // passos dos outros
    R.steps = []; for (const [d, w] of [[4, open], [10, open], [20, open], [40, open], [10, tall]]) R.steps.push((await window.render(1.4, [[T, 'footstep', { position: at(-d, 0, 0), surface: 'concrete', gait: 'run', foot: 'L' }]], 1, w)).part(T, T + 0.3).rms);
    // bots da IA: ninguém avisa os passos, o som mede a corrida (e fica quieto para quem anda devagar, morreu ou está no treino)
    { const walk = async (o, w = open) => { const c = { position: at(-5, 0, 0), velocity: { x: 5.4, y: 0, z: 0 }, alive: true, brain: true, onGround: true, crouching: false, ...o }, ev = []; for (let t = T; t < T + 2; t += 0.02) ev.push([t, 'update', 0.02]); const m = await window.render(3, ev, 1, { ...w, characters: { list: [c] } }); let n = 0, quiet = 0; const top = m.part(T, 3).peak * 0.25; for (let t = T; t < T + 2.1; t += 0.01) { const p = m.part(t, t + 0.01).peak; if (p > Math.max(top, 0.01) && quiet > 12) { n++; quiet = 0; } else if (p < top) quiet++; } return [n, m.part(T, 3).peak]; };
      R.walk = [await walk({}), await walk({ velocity: { x: 2.8, y: 0, z: 0 } }), await walk({ alive: false }), await walk({}, training), await walk({ position: at(-40) })]; }
    // nove armas ao mesmo tempo, com o jogador atirando e levando tiro no meio
    const war = (own) => { const ev = []; for (let b = 0; b < 9; b++) { const c = { position: at(0) }, w = b === 8 ? 'awp' : b % 2 ? 'm4' : 'ak47', a = b * 0.7, r = 5 + b * 2.5; for (let t = T + b * 0.013; t < T + 2; t += 60 / CONFIG.weapons[w].rpm) { const o = { x: Math.sin(a) * r, y: 1.4, z: -Math.cos(a) * r }; ev.push([t, 'botShot', { character: c, weapon: w, origin: o, direction: o, end: o }], [t, 'impact', { point: { x: o.z, y: 1, z: o.x }, surface: 'concrete' }]); } }
      if (own) for (let t = T; t < T + 2; t += 0.1) ev.push([t, 'shot', { weapon: 'ak47' }], [t, 'hit', { part: 'torso', by: 'player' }], [t, 'playerHurt', { amount: 20, part: 'torso', direction: at(1) }]); return ev; };
    const alone = []; for (let t = T; t < T + 2; t += 0.1) alone.push([t, 'shot', { weapon: 'ak47' }]);
    for (const [key, ev] of [['guerra', war(true)], ['bots', war(false)], ['sozinho', alone]]) { const m = await window.render(3.5, ev, 1, open); R[key] = { ...m.part(T, T + 2), voices: m.voices }; R.files[key] = wav(m); }
    { const m = await window.render(4, [...war(true), [1.4, 'bombExplode', { position: at(-9) }], [1.41, 'roundEnd', { won: false }]], 1, open); R.fim = { ...m.part(1.4, 4), voices: m.voices }; R.files.fim = wav(m); }
    // C4 contra a HE, sem o atordoamento (longe dele)
    R.boom = {}; for (const d of [8, 25, 50]) for (const n of ['explode', 'bombExplode']) { const m = await window.render(T + 4.5, [[T, n, { position: at(-d, 0, 0), surface: 'concrete' }]], 1, open); R.boom[n + d] = { e: m.part(T, T + 3).rms, late: m.part(T + 1, T + 2).rms, peak: m.part(T, T + 4).peak, clip: m.part(T, T + 1).clip, deep: band(m, T, T + 1.5, 24, 70, 4), end: m.part(T + 4.4, T + 4.5).peak }; if (d < 50) R.files[n + d] = wav(m); }
    // parar no meio cala; rodada nova cala a bomba
    const cut = async (a, b) => (await window.render(3, [[T, ...a], [1.6, ...b]], 1, open)).part(2.4, 3).peak; R.cuts = [await cut(['plantStart', { who: 'player' }], ['plantStop', {}]), await cut(['defuseStart', { who: bot }], ['defuseStop', {}])];
    return R;
  });
  for (const [k, s] of Object.entries(mixes.single)) { console.log(`  ${k.padEnd(18)} pico ${f(s.peak)} rms ${f(s.rms)} E/D ${f(s.l)}/${f(s.r)}`); check(!s.nan && s.peak > 0.03 && s.peak < 0.9, k); }
  const { shots: Q, boom: B, steps: P } = mixes; console.log(JSON.stringify({ ...mixes, single: 0, files: 0 }, (k, v) => typeof v === 'number' ? +v.toPrecision(3) : v).replace(/("(shots|d\d+|direita|baixa|alta|awp|boom|bombExplode\d+|guerra|bots|sozinho|fim|count|steps)")/g, '\n  $1'));
  check(Q.d5.rms > Q.d15.rms * 1.3 && Q.d15.rms > Q.d30.rms * 1.3 && Q.d30.rms > Q.d60.rms * 1.3 && Q.d60.peak > 0.02, 'tiro de bot cai com a distância e ainda se ouve a 60 m'); check(Q.d60.bright < Q.d5.bright / 2 && Q.d60.onset > 0.14 && Q.d5.onset < 0.04, 'de longe chega abafado e atrasado');
  check(Q.direita.r > Q.direita.l * 1.5, 'tiro de bot vem do lado certo'); check(Q.baixa.rms < Q.d15.rms * 0.85 && Q.alta.rms < Q.baixa.rms && Q.alta.bright < Q.d15.bright / 2, 'parede abafa, a alta mais que a baixa'); check(mixes.same.every(Boolean), 'treino soa igual, amostra por amostra');
  check(mixes.by[0] < 1e-3 && mixes.by[1] > 0.3 && mixes.by[2] === mixes.by[1], 'som de acerto só do jogador');
  check(P[0] > P[1] && P[1] > P[2] && P[3] < 1e-4 && P[1] > 0.004 && P[4] < P[1] * 0.75, 'passos: perto se ouve, longe não, parede abafa');
  check(mixes.walk[0][0] >= 4 && mixes.walk[0][1] > 0.05 && mixes.walk.slice(1).every((w) => w[1] < 1e-3), `passos dos bots: ${JSON.stringify(mixes.walk.map((w) => [w[0], +w[1].toFixed(4)]))}`);
  for (const k of ['guerra', 'bots', 'fim', 'count']) check(mixes[k].peak <= 0.99 && mixes[k].clip < 0.01 && mixes[k].voices <= 48, `${k} sem estourar (pico ${f(mixes[k].peak)}, ${mixes[k].voices} vozes)`);
  check(mixes.bots.rms < mixes.sozinho.rms * 1.5, `nove bots não encobrem a arma do jogador (${f(mixes.bots.rms)} contra ${f(mixes.sozinho.rms)})`);
  check(mixes.beep[0] > 0.02 && mixes.beep[1] > mixes.beep[0] * 0.05 && mixes.beep[2] > 0.04 && mixes.beepFar > 0.02, 'bip de aparelho: harmônicos, sala em volta e alcance');
  for (const d of [8, 25, 50]) check(B['bombExplode' + d].e > B['explode' + d].e * 1.2 && B['bombExplode' + d].deep > B['explode' + d].deep * 1.5 && B['bombExplode' + d].peak < 0.98 && B['bombExplode' + d].clip < 0.01, `C4 maior que a HE a ${d} m`); check(B.bombExplode25.end < 0.01, 'C4 termina');
  check(mixes.single['atingido direita'].r > mixes.single['atingido direita'].l * 1.4, 'dano vem do lado da bala'); check(mixes.cuts.every((p) => p < 0.003), 'parar de plantar ou desarmar corta o som');
  save(mixes.files);
  }
  if (part === 'vida') {
  const life = await page.evaluate(async () => {
    const { createAudio } = await import('/src/audio.js'); const { createBus } = await import('/src/bus.js'); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const camera = { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1.6, 0, 1] } }, r = {};
    const all = (bus) => { for (const [n, d] of [['shot', { weapon: 'ak47' }], ['shot', { weapon: 'xx' }], ['equip', { weapon: 'nada' }], ['reload', {}], ['impact', {}], ['impact', { point: { x: NaN, y: 0, z: 0 }, surface: 'gelo' }], ['hit', {}], ['death', {}], ['respawn', {}], ['footstep', {}], ['land', {}], ['jump', {}], ['swing', {}], ['knifeHit', {}], ['ads', {}], ['bolt', {}], ['dryfire', {}], ['ui', {}], ...['pin', 'throw', 'bounce', 'explode', 'flash', 'buy', 'noGrenade', 'chat'].map((n) => [n, {}]), ['flash', { position: { x: NaN, y: 0, z: 0 }, blind: NaN, time: NaN }], ['bounce', { position: null, surface: 'gelo', speed: NaN }], ...['he', 'flash'].flatMap((weapon) => ['equip', 'shot', 'dryfire', 'swing', 'ads', 'buy', 'pin', 'throw', 'noGrenade', 'reload', 'bolt'].map((n) => [n, { weapon, phase: 'open' }]))]) bus.emit(n, d); };
    // sem Web Audio
    const saved = window.AudioContext; window.AudioContext = undefined; let bus = createBus(), a = createAudio({ bus, camera, base: '/' }); a.unlock(); a.setVolume(0.5); a.update(0.016); all(bus); r.missing = a.stats().state;
    // construtor que falha
    window.AudioContext = class { constructor() { throw new Error('bloqueado'); } }; const warn = console.warn; console.warn = () => {}; bus = createBus(); a = createAudio({ bus, camera, base: '/' }); a.unlock(); all(bus); r.broken = a.stats().state; window.AudioContext = saved;
    // travado: eventos antes do clique não acumulam
    let slices = 0, worst = 0, busy = 0; const st = window.setTimeout; window.setTimeout = (f, ms) => st(() => { const t = performance.now(); f(); const d = performance.now() - t; slices++; busy += d; worst = Math.max(worst, d); }, ms);
    bus = createBus(); a = createAudio({ bus, camera, base: '/' }); bus.emit('ui', { kind: 'start' }); for (let i = 0; i < 50; i++) all(bus);
    const t0 = performance.now(); while (a.stats().ready < a.stats().total && performance.now() - t0 < 90000) await new Promise((q) => st(q, 20)); r.load = [performance.now() - t0, slices, busy, worst, a.stats().ready]; r.total = a.stats().total; r.supply = a.stats().supply; window.setTimeout = st;
    a.unlock(); await wait(300); r.unlocked = a.stats(); bus.emit('ui', { kind: 'start' }); all(bus); bus.emit('ui', { kind: 'start' }); bus.emit('shot', { weapon: 'awp' }); r.after = a.stats(); bus.emit('ui', { kind: 'pause' }); await wait(500); r.paused = a.stats();
    bus.emit('ui', { kind: 'resume' }); const c0 = performance.now(); for (let i = 0; i < 2000; i++) bus.emit('shot', { weapon: 'm4' }); r.cost = (performance.now() - c0) / 2000; r.cap = a.stats().voices; console.warn = warn; return r;
  });
  check(life.missing === 'none' && life.broken === 'locked', 'sem áudio / construtor quebrado não lança erro');
  check(life.unlocked.state === 'running' && life.unlocked.voices === 0, 'desbloqueio sem rajada atrasada'); check(life.after.voices > 0 && life.paused.voices === 0, `toca ${life.after.voices} vozes e pausa em ${life.paused.voices}`);
  check(life.cap <= 48, `teto de vozes ${life.cap}, ${(life.cost * 1000).toFixed(0)} µs por tiro`); console.log('  preparo: [ms total, fatias, ms de CPU, pior fatia, prontos]', life.load.map((x) => +x.toFixed(1)));
  check(life.load[4] === life.total && life.supply === 'gravado', `todos os ${life.total} sons prontos, com as gravações`);
  }
  check(!errors.length, 'console limpo');
} finally { await close(); }
console.log(bad ? `${bad} falhas` : 'TUDO OK'); process.exitCode = bad ? 1 : 0;
