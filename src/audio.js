// Som do jogo: ouve o barramento, escolhe o som, a posição e o volume. A síntese fica em sounds.js.
import { CONFIG } from './config.js';
import { SOUNDS, RATE, synthesize } from './sounds.js';

const MAX_VOICES = 26; // vozes audíveis ao mesmo tempo; as que sobram terminam o sumiço das roubadas
const CHANNELS = 36;
const PRIORITY = { casing: 0, step: 1, normal: 2, shot: 3, feedback: 4 };
const SHOT = { // volume do disparo seco e da cauda
  ak47: [0.8, 0.5], m4: [0.72, 0.42], parafal: [0.88, 0.6], r9: [0.76, 0.46], deagle: [0.95, 0.66], python: [0.95, 0.7], awp: [1.1, 0.95],
};
const STEP_GAIN = { run: 0.3, walk: 0, crouch: 0.055 }; // andar com Shift é silencioso
const PART_GAIN = { start: 0.85, magout: 1.05, magin: 1.1, bolt: 1.1, end: 0.85 };
const SILENT = { unlock() {}, setVolume() {}, update() {}, stats: () => ({ state: 'none', ready: 0, voices: 0 }) };

// Mestre: compressor -> limitador suave (a curva nunca passa de 0,98) -> volume. `feedback` não passa pelo compressor,
// para o "ding" continuar claro por cima do tiro.
function buildMaster(ctx) {
  const world = ctx.createGain(), feedback = ctx.createGain(), ui = ctx.createGain();
  const comp = ctx.createDynamicsCompressor(), trim = ctx.createGain(), pre = ctx.createGain(), limit = ctx.createWaveShaper(), volume = ctx.createGain();
  comp.threshold.value = -11; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.14;
  trim.gain.value = 0.95; pre.gain.value = 0.25;
  const n = 4097, curve = new Float32Array(n), knee = 0.6, top = 0.98;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1) * 2 - 1) * 4, a = Math.abs(x);
    curve[i] = Math.sign(x) * (a < knee ? a : knee + (top - knee) * Math.tanh((a - knee) / (top - knee)));
  }
  limit.curve = curve;
  world.gain.value = 0; feedback.gain.value = 0;
  world.connect(comp); comp.connect(trim); trim.connect(pre); feedback.connect(pre); ui.connect(pre);
  pre.connect(limit); limit.connect(volume); volume.connect(ctx.destination);
  return { world, feedback, ui, volume };
}

// `context` só é usado pelos testes (OfflineAudioContext).
export function createAudio({ bus, camera, context = null }) {
  const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (typeof AudioBuffer !== 'function' || (!Context && !context)) return SILENT;

  // ---------- Preparação dos sons em fatias pequenas ----------
  const bank = new Map(); // nome -> { buffers, last }
  for (const s of SOUNDS) bank.set(s.name, { buffers: [], last: -1 });
  let ready = 0;
  const maker = synthesize((name, v, channels) => {
    const buffer = new AudioBuffer({ length: channels[0].length, numberOfChannels: channels.length, sampleRate: RATE });
    channels.forEach((data, c) => buffer.copyToChannel(data, c));
    bank.get(name).buffers.push(buffer);
    ready++;
  });
  const prepare = (budget) => {
    const end = performance.now() + budget;
    try { do { if (maker.next().done) return true; } while (performance.now() < end); } catch (e) { console.warn('Áudio: falha ao preparar os sons', e); return true; }
    return false;
  };
  const work = () => { if (!prepare(document.hidden ? 40 : 3)) setTimeout(work, 6); };
  if (context) prepare(Infinity); else setTimeout(work, 60);

  // ---------- Contexto e canais ----------
  let ctx = null, master = null, level = 0.7, playing = false;
  const voices = [];
  const live = () => ctx && (ctx.state === 'running' || context);
  function boot() {
    if (ctx) return;
    try {
      ctx = context || new Context({ latencyHint: 'interactive' });
      master = buildMaster(ctx);
      master.volume.gain.value = loudness(level);
      for (let i = 0; i < CHANNELS; i++) {
        const filter = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        filter.type = 'lowpass'; filter.frequency.value = 20000; filter.Q.value = 0;
        filter.connect(gain); if (pan) gain.connect(pan);
        voices.push({ filter, gain, pan, out: pan || gain, group: null, source: null, start: 0, end: 0, fading: false, priority: 0, tag: '' });
      }
    } catch (e) { console.warn('Áudio indisponível', e); ctx = null; voices.length = 0; }
  }
  const loudness = (v) => v ** 1.5; // o ouvido percebe volume em curva

  function fade(voice, seconds) {
    const t = ctx.currentTime;
    if (voice.fading || voice.end <= t) return;
    voice.fading = true;
    if (voice.start > t) { voice.source.stop(); voice.end = t; return; } // agendado que ainda nem começou
    voice.end = Math.min(voice.end, t + seconds * 5);
    voice.gain.gain.setTargetAtTime(0, t, seconds);
    voice.source.stop(voice.end);
  }
  const fadeTag = (tag, seconds) => { if (ctx) for (const v of voices) if (v.tag === tag) fade(v, seconds); };
  const stopAll = () => { if (ctx) for (const v of voices) fade(v, 0.012); };

  // Canal livre; com vozes demais, some com a menos importante (e mais antiga).
  function claim(priority) {
    const t = ctx.currentTime; let free = null, busy = 0, weakest = null;
    for (const v of voices) {
      if (v.end <= t) { free ||= v; continue; }
      if (v.fading) continue;
      busy++;
      if (!weakest || v.priority < weakest.priority || (v.priority === weakest.priority && v.start < weakest.start)) weakest = v;
    }
    if (!free) return null;
    if (busy >= MAX_VOICES) { if (weakest.priority > priority) return null; fade(weakest, 0.006); }
    return free;
  }

  function play(name, { gain = 1, rate = 1, pan = 0, cutoff = 20000, delay = 0, priority = PRIORITY.normal, group = 'world', tag = '', wobble = 0.03 } = {}) {
    if (!live() || (group !== 'ui' && !playing)) return;
    const sound = bank.get(name), count = sound ? sound.buffers.length : 0;
    if (!count || gain < 0.004) return;
    let pick = Math.floor(Math.random() * count);
    if (count > 1 && pick === sound.last) pick = (pick + 1) % count;
    const voice = claim(priority);
    if (!voice) return;
    sound.last = pick;
    const source = ctx.createBufferSource(), t = ctx.currentTime + delay;
    source.buffer = sound.buffers[pick];
    source.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * wobble);
    voice.gain.gain.cancelScheduledValues(0);
    voice.gain.gain.setValueAtTime(gain * (1 + (Math.random() * 2 - 1) * wobble * 2.5), ctx.currentTime);
    voice.filter.frequency.setValueAtTime(Math.min(cutoff, ctx.sampleRate * 0.49), ctx.currentTime);
    if (voice.pan) voice.pan.pan.setValueAtTime(pan, ctx.currentTime);
    if (voice.group !== group) { if (voice.group) voice.out.disconnect(); voice.out.connect(master[group]); voice.group = group; }
    source.connect(voice.filter);
    source.start(t);
    voice.source = source; voice.start = t; voice.end = t + source.buffer.duration / source.playbackRate.value;
    voice.fading = false; voice.priority = priority; voice.tag = tag;
  }

  // Espacialização barata: lado pelo eixo direito da câmera, volume e brilho pela distância.
  function playAt(name, p, { near = 4, gain = 1, ...rest } = {}) {
    if (!p) return play(name, { gain, ...rest });
    const e = camera.matrixWorld.elements, x = p.x - e[12], y = p.y - e[13], z = p.z - e[14], d = Math.hypot(x, y, z);
    if (!(d < 200)) return;
    const inv = 1 / Math.max(d, 0.001), side = (x * e[0] + y * e[1] + z * e[2]) * inv, behind = (x * e[8] + y * e[9] + z * e[10]) * inv;
    play(name, { ...rest, gain: gain * near / (near + Math.max(0, d - 1)) * (behind > 0 ? 1 - behind * 0.15 : 1),
      pan: side * 0.8 * Math.min(1, d / 1.5), cutoff: 20000 / (1 + d * 0.06) * (behind > 0 ? 1 - behind * 0.35 : 1) });
  }

  // ---------- Eventos ----------
  const weaponOf = (id) => CONFIG.weapons[id];
  const known = (s) => (bank.has(`step.${s}`) || bank.has(`step.${s}.L`) ? s : 'concrete');
  let ground = 'concrete', lastEquip = null, knifeAt = -1;
  // Um erro de som nunca pode derrubar o jogo.
  const on = (name, fn) => bus.on(name, (e) => { try { fn(e); } catch (err) { console.warn('Áudio:', name, err); } });

  const casing = (delay) => play('casing', { gain: ground === 'sand' ? 0.05 : 0.13, delay, pan: 0.35, priority: PRIORITY.casing, wobble: 0.06, cutoff: ground === 'sand' ? 2500 : 20000 });
  on('shot', ({ weapon }) => {
    const g = SHOT[weapon]; if (!g) return;
    fadeTag(`shot.${weapon}`, 0.028); fadeTag(`tail.${weapon}`, 0.07); // o tiro anterior da mesma arma abre espaço
    play(`shot.${weapon}`, { gain: g[0], priority: PRIORITY.shot, tag: `shot.${weapon}`, wobble: 0.02 });
    play(`tail.${weapon}`, { gain: g[1], priority: PRIORITY.shot, tag: `tail.${weapon}`, wobble: 0.04 });
    if (weapon !== 'python' && weapon !== 'awp') casing(0.42 + Math.random() * 0.1);
  });
  on('dryfire', ({ weapon }) => play('dry', { gain: 0.6, rate: weaponOf(weapon)?.category === 'pistol' ? 1.12 : 0.92 }));
  const equipSound = (id) => {
    const w = weaponOf(id); if (!w) return;
    play(w.kind === 'knife' ? `equip.${id}` : id === 'python' ? 'equip.python' : `equip.${w.category}`,
      { gain: id === 'karambit' ? 1.7 : 1, tag: 'handling', rate: { m4: 1.1, parafal: 0.88, deagle: 0.85 }[id] || 1, wobble: 0.015 });
  };
  on('equip', ({ weapon }) => {
    if (!playing) { lastEquip = weapon; return; } // reinício acontece antes de o jogo abrir o som
    fadeTag('handling', 0.02); fadeTag('swing', 0.02);
    equipSound(weapon);
  });
  on('reload', ({ weapon, phase }) => {
    if (phase === 'cancel') return fadeTag('handling', 0.02);
    play(`${weapon}.${phase}`, { gain: PART_GAIN[phase], tag: 'handling', wobble: 0.015 });
  });
  on('bolt', ({ weapon, phase }) => {
    play(`${weapon}.${phase}`, { gain: 0.9, tag: 'handling', wobble: 0.015 });
    if (phase === 'open') casing(0.5);
  });
  on('ads', ({ weapon, active }) => play(`${weaponOf(weapon)?.scope ? 'scope' : 'ads'}.${active ? 'in' : 'out'}`, { gain: 0.7, tag: 'ads' }));
  on('swing', ({ weapon, heavy }) => play(heavy ? 'swing.heavy' : 'swing.quick', { gain: heavy ? 0.62 : 0.55, rate: { karambit: 1.08, butterfly: 1.14 }[weapon] || 1, tag: 'swing' }));
  on('knifeHit', ({ heavy, target, surface, point }) => {
    knifeAt = ctx ? ctx.currentTime : -1;
    if (target === 'character') playAt(heavy ? 'stab.heavy' : 'stab', point, { gain: heavy ? 0.95 : 0.8 });
    else playAt(`knife.${known(surface)}`, point, { gain: heavy ? 0.8 : 0.62, rate: heavy ? 0.9 : 1 });
  });
  on('impact', ({ point, surface }) => {
    if (ctx && ctx.currentTime === knifeAt) return; // a faca já tem o som dela
    playAt(`impact.${known(surface)}`, point, { gain: 0.5, near: 6, delay: 0.012, wobble: 0.07 });
  });
  on('hit', ({ part, killed }) => {
    const o = { group: 'feedback', priority: PRIORITY.feedback };
    if (part === 'head') play('ding', { ...o, gain: 0.92, delay: 0.03, wobble: 0.008 });
    else play('hit', { ...o, gain: part === 'torso' ? 0.55 : 0.45, rate: part === 'torso' ? 1 : 1.15, delay: 0.015 });
    if (killed) play('kill', { ...o, gain: part === 'head' ? 0.36 : 0.55, delay: 0.09, wobble: 0.005 });
  });
  on('death', ({ position }) => playAt('death', position, { gain: 0.8, near: 7, delay: 0.62 }));
  on('respawn', ({ position, character }) => playAt('respawn', position || character?.position, { gain: 0.45 }));

  // Passos do próprio jogador ficam no centro; longe da câmera (outros personagens), são posicionados.
  const feet = (name, position, o) => {
    const e = camera.matrixWorld.elements;
    if (position && Math.hypot(position.x - e[12], position.z - e[14]) > 1.5) playAt(name, position, o); else play(name, o);
  };
  on('footstep', ({ position, surface, gait, foot }) => {
    if (!STEP_GAIN[gait]) return;
    ground = known(surface);
    const f = foot === 'R' ? 'R' : 'L';
    feet(`step.${ground}.${f}`, position, { gain: STEP_GAIN[gait], rate: gait === 'run' ? 0.96 : 1.02, cutoff: gait === 'crouch' ? 3200 : 20000, pan: f === 'L' ? -0.12 : 0.12, priority: PRIORITY.step, wobble: 0.05 });
  });
  on('jump', ({ position, surface }) => { ground = known(surface); feet(`jump.${ground}`, position, { gain: 0.42 }); });
  on('land', ({ position, surface, impact = 0.3 }) => {
    ground = known(surface); const k = Math.min(1, Math.max(0, impact));
    feet(`land.${ground}`, position, { gain: 0.22 + 0.5 * k, rate: 1.12 - 0.27 * k });
  });

  function open(value) {
    playing = value;
    if (!value) stopAll();
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const g of [master.world.gain, master.feedback.gain]) { g.cancelScheduledValues(t); g.setTargetAtTime(value ? 1 : 0, t, value ? 0.004 : 0.015); }
  }
  on('releaseInput', () => { if (playing) open(false); });
  on('ui', ({ kind }) => {
    if (kind === 'start' || kind === 'resume') {
      open(true);
      play(kind === 'start' ? 'uiStart' : 'uiResume', { group: 'ui', gain: 0.8, wobble: 0 });
      if (lastEquip) equipSound(lastEquip);
      lastEquip = null;
    } else { open(false); play(kind === 'pause' ? 'uiPause' : 'uiMenu', { group: 'ui', gain: 0.8, wobble: 0 }); }
  });

  if (context) boot();
  let tick = -1;
  return {
    unlock() { // precisa ser chamado dentro de um clique
      boot();
      if (ctx && !context && ctx.state !== 'running') ctx.resume().catch(() => {});
    },
    setVolume(v) {
      v = Math.min(1, Math.max(0, Number(v) || 0));
      if (v === level) return;
      level = v;
      if (!ctx) return;
      master.volume.gain.cancelScheduledValues(ctx.currentTime);
      master.volume.gain.setTargetAtTime(loudness(v), ctx.currentTime, 0.03);
      if (!playing && ctx.currentTime - tick > 0.11) { tick = ctx.currentTime; play('uiTick', { group: 'ui', wobble: 0 }); } // amostra do volume na pausa
    },
    update() {},
    stats: () => ({ state: ctx ? ctx.state : 'locked', ready, playing, voices: ctx ? voices.filter((v) => v.end > ctx.currentTime).length : 0 }),
  };
}
