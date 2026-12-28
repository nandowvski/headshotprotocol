// Som do jogo: ouve o barramento, escolhe o som, a posição e o volume. A síntese fica em sounds.js.
import { CONFIG } from './config.js';
import { SOUNDS, RATE, synthesize } from './sounds.js';

const MAX_VOICES = 26; // vozes audíveis ao mesmo tempo; as que sobram terminam o sumiço das roubadas
const CHANNELS = 36;
const PRIORITY = { casing: 0, step: 1, normal: 2, shot: 3, feedback: 4 };
const SHOT = { // volume do disparo seco e da cauda
  ak47: [0.8, 0.5], m4: [0.82, 0.46], parafal: [0.88, 0.58], r9: [0.8, 0.46], deagle: [1, 0.66], python: [0.88, 0.64], awp: [1.1, 1.1],
};
const STEP_GAIN = { run: 0.3, walk: 0, crouch: 0.055 }; // andar com Shift é silencioso
const PART_GAIN = { start: 0.65, magout: 0.72, magin: 0.76, bolt: 0.78, end: 0.65 };
const STREAK_GAIN = [0.45, 0.6, 0.55, 0.52, 0.72];
const AIR = 0.045; // vento do ambiente: quase imperceptível, só para o silêncio não ser digital
const SILENT = { unlock() {}, setVolume() {}, update() {}, stats: () => ({ state: 'none', ready: 0, voices: 0 }) };

const RING = [[3950, 0.62], [3957, 0.38], [7912, 0.1]]; // zumbido: duas notas quase iguais (batimento lento) e um brilho
const RECOVER = [[0.35, 0.05], [0.5, 0.14], [0.65, 0.35], [0.8, 1]]; // [fração do tempo, quanto da audição já voltou]
const openEar = (ctx) => Math.min(20000, ctx.sampleRate * 0.49);

// Mestre: compressor -> limitador suave (a curva nunca passa de 0,98) -> volume. `feedback` não passa pelo compressor,
// para o tiro na cabeça continuar claro por cima do disparo. `guns` (tiros e explosões) já traz o eco do pátio gravado na cauda;
// o que passa por `world` ganha o eco num convolver curto (`echo`, que recebe a resposta quando ela fica pronta). `muffle` e `duck` abafam o jogo todo depois de uma flashbang; só o zumbido
// (`ring`) e a interface passam por fora deles.
function buildMaster(ctx) {
  const world = ctx.createGain(), feedback = ctx.createGain(), ui = ctx.createGain();
  const comp = ctx.createDynamicsCompressor(), trim = ctx.createGain(), pre = ctx.createGain(), limit = ctx.createWaveShaper(), volume = ctx.createGain();
  const muffle = ctx.createBiquadFilter(), duck = ctx.createGain(), ring = ctx.createGain();
  const guns = ctx.createGain(), send = ctx.createGain(), echo = ctx.createConvolver(), back = ctx.createGain(), air = ctx.createGain();
  muffle.type = 'lowpass'; muffle.Q.value = 0; muffle.frequency.value = openEar(ctx); ring.gain.value = 0;
  comp.threshold.value = -12; comp.knee.value = 10; comp.ratio.value = 3.4; comp.attack.value = 0.005; comp.release.value = 0.16; // cola a mixagem sem engolir o ataque
  trim.gain.value = 0.95; pre.gain.value = 0.25;
  const n = 4097, curve = new Float32Array(n), knee = 0.6, top = 0.98;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1) * 2 - 1) * 4, a = Math.abs(x);
    curve[i] = Math.sign(x) * (a < knee ? a : knee + (top - knee) * Math.tanh((a - knee) / (top - knee)));
  }
  limit.curve = curve;
  for (const g of [world, guns, back, feedback, air]) g.gain.value = 0;
  send.gain.value = 0.5;
  world.connect(comp); guns.connect(comp); world.connect(send); send.connect(echo); echo.connect(back); back.connect(comp); air.connect(muffle); comp.connect(trim); trim.connect(muffle); feedback.connect(muffle); muffle.connect(duck); duck.connect(pre); ring.connect(pre); ui.connect(pre);
  pre.connect(limit); limit.connect(volume); volume.connect(ctx.destination);
  return { world, guns, feedback, ui, volume, muffle, duck, ring, echo, back, air };
}

// `context` só é usado pelos testes (OfflineAudioContext), que ligam o ambiente só quando querem medi-lo.
export function createAudio({ bus, camera, context = null, ambience = !context }) {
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
    if (name === 'space') setEcho(); else if (name === 'air') startAir();
  });
  const prepare = (budget) => {
    const end = performance.now() + budget;
    try { do { if (maker.next().done) return true; } while (performance.now() < end); } catch (e) { console.warn('Áudio: falha ao preparar os sons', e); return true; }
    return false;
  };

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
      setEcho();
    } catch (e) { console.warn('Áudio indisponível', e); ctx = null; voices.length = 0; }
  }
  const work = () => { if (!prepare(document.hidden ? 40 : playing ? 3 : 5)) setTimeout(work, 6); };
  if (context) prepare(Infinity); else setTimeout(work, 60);
  // O convolver exige a taxa do contexto; numa resposta de ruído, tocar as amostras um pouco mais devagar não muda nada.
  function setEcho() {
    const from = bank.get('space').buffers[0];
    if (!ctx || !from || master.echo.buffer) return;
    const b = new AudioBuffer({ length: from.length, numberOfChannels: 2, sampleRate: ctx.sampleRate });
    for (let c = 0; c < 2; c++) b.copyToChannel(from.getChannelData(c), c);
    master.echo.buffer = b;
  }
  // Ambiente: duas cópias do mesmo vento defasadas em meia volta (ver 'air' em sounds.js). Só existe enquanto se joga.
  let airSources = null;
  function startAir() {
    const buffer = bank.get('air').buffers[0];
    if (!ambience || !live() || !playing || !buffer || airSources) return;
    const t = ctx.currentTime, from = Math.random() * buffer.duration;
    airSources = [0, 0.5].map((half) => {
      const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.connect(master.air);
      s.start(t, (from + half * buffer.duration) % buffer.duration); return s;
    });
    master.air.gain.cancelScheduledValues(t); master.air.gain.setTargetAtTime(AIR, t, 0.5);
  }
  function stopAir() {
    if (!ctx || !airSources) return;
    const t = ctx.currentTime;
    master.air.gain.cancelScheduledValues(t); master.air.gain.setTargetAtTime(0, t, 0.06);
    for (const s of airSources) { s.stop(t + 0.5); s.onended = () => s.disconnect(); }
    airSources = null;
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
  // Só o que já está soando: uma explosão distante, ainda a caminho, não pode ser cancelada pela seguinte.
  const yieldTag = (tag, seconds) => { if (ctx) for (const v of voices) if (v.tag === tag && v.start < ctx.currentTime) fade(v, seconds); };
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
  // `air` = quanto o ar abafa por metro, `bright` = brilho de saída, `travel` = o som demora a chegar (343 m/s).
  function playAt(name, p, { near = 4, gain = 1, air = 0.06, bright = 1, travel = false, ...rest } = {}) {
    if (!p) return play(name, { gain, ...rest });
    const e = camera.matrixWorld.elements, x = p.x - e[12], y = p.y - e[13], z = p.z - e[14], d = Math.hypot(x, y, z);
    if (!(d < 200)) return;
    const inv = 1 / Math.max(d, 0.001), side = (x * e[0] + y * e[1] + z * e[2]) * inv, behind = (x * e[8] + y * e[9] + z * e[10]) * inv;
    if (travel) rest.delay = (rest.delay || 0) + Math.min(0.3, d / 343);
    play(name, { ...rest, gain: gain * near / (near + Math.max(0, d - 1)) * (behind > 0 ? 1 - behind * 0.15 : 1),
      pan: side * 0.8 * Math.min(1, d / 1.5), cutoff: bright * 20000 / (1 + d * air) * (behind > 0 ? 1 - behind * 0.35 : 1) });
  }

  // ---------- Atordoamento da flashbang: zumbido + jogo abafado que volta aos poucos ----------
  let ringing = [], deafEnd = 0, deafSpan = 1, deafForce = 0;
  function deafen(force, time) {
    if (!live() || !playing || !(force > 0.15) || !(time > 0)) return;
    const t = ctx.currentTime, left = deafEnd - t;
    force = Math.min(1, force); time = Math.min(8, Math.max(0.3, time));
    if (left > 0) { force = Math.max(force, deafForce * left / deafSpan); time = Math.max(time, left); } // uma flash fraca não cura a forte
    const { muffle, duck, ring } = master, ear = openEar(ctx), low = 420 + (1 - force) * 3500, soft = 1 - 0.8 * force;
    for (const p of [muffle.frequency, duck.gain, ring.gain]) p.cancelScheduledValues(t);
    // o estalo passa inteiro; o abafamento entra logo depois
    muffle.frequency.setTargetAtTime(low, t + 0.05, 0.03); duck.gain.setTargetAtTime(soft, t + 0.05, 0.03);
    for (const [at, back] of RECOVER) {
      muffle.frequency.setTargetAtTime(low * (ear / low) ** back, t + at * time, time * 0.06);
      duck.gain.setTargetAtTime(soft + (1 - soft) * Math.sqrt(back), t + at * time, time * 0.06);
    }
    if (left <= 0 || !ringing.length) {
      ringing = RING.map(([hz, g]) => {
        const osc = ctx.createOscillator(), amp = ctx.createGain();
        osc.frequency.value = hz; amp.gain.value = g; osc.connect(amp); amp.connect(ring); osc.start(t);
        osc.onended = () => amp.disconnect();
        return osc;
      });
    }
    ring.gain.setTargetAtTime(0.05 + 0.13 * force, t + 0.02, 0.04);
    ring.gain.setTargetAtTime(0, t + time * 0.4, time * 0.17);
    ring.gain.setTargetAtTime(0, t + time, 0.03);
    for (const osc of ringing) osc.stop(t + time + 0.3);
    deafEnd = t + time; deafSpan = time; deafForce = force;
  }
  function clearDeaf() {
    if (!ctx) return;
    const t = ctx.currentTime, { muffle, duck, ring } = master;
    for (const p of [muffle.frequency, duck.gain, ring.gain]) p.cancelScheduledValues(t);
    muffle.frequency.setTargetAtTime(openEar(ctx), t, 0.015); duck.gain.setTargetAtTime(1, t, 0.015); ring.gain.setTargetAtTime(0, t, 0.012);
    if (t < deafEnd) for (const osc of ringing) osc.stop(t + 0.15);
    ringing = []; deafEnd = 0;
  }

  // ---------- Eventos ----------
  const weaponOf = (id) => CONFIG.weapons[id];
  const known = (s) => (bank.has(`step.${s}`) || bank.has(`step.${s}.L`) ? s : 'concrete');
  let ground = 'concrete', lastEquip = null, knifeAt = -1, hitAt = -1, headAt = -1, killAt = -1, boomAt = -1;
  // Um erro de som nunca pode derrubar o jogo.
  const on = (name, fn) => bus.on(name, (e) => { try { fn(e); } catch (err) { console.warn('Áudio:', name, err); } });

  const casing = (delay) => play('casing', { gain: ground === 'sand' ? 0.05 : 0.13, delay, pan: 0.35, priority: PRIORITY.casing, wobble: 0.06, cutoff: ground === 'sand' ? 2500 : 20000 });
  on('shot', ({ weapon }) => {
    const g = SHOT[weapon]; if (!g) return;
    fadeTag(`shot.${weapon}`, 0.028); fadeTag(`tail.${weapon}`, 0.07); // o tiro anterior da mesma arma abre espaço
    play(`shot.${weapon}`, { group: 'guns', gain: g[0], priority: PRIORITY.shot, tag: `shot.${weapon}`, wobble: 0.02 });
    play(`tail.${weapon}`, { group: 'guns', gain: g[1], priority: PRIORITY.shot, tag: `tail.${weapon}`, wobble: 0.04 });
    if (weapon !== 'python' && weapon !== 'awp') casing(0.42 + Math.random() * 0.1);
  });
  on('dryfire', ({ weapon }) => weaponOf(weapon)?.kind !== 'grenade' && play('dry', { gain: 0.6, rate: weaponOf(weapon)?.category === 'pistol' ? 1.12 : 0.92 }));
  const equipSound = (id) => {
    const w = weaponOf(id); if (!w) return;
    play(w.kind === 'knife' || w.kind === 'grenade' ? `equip.${id}` : id === 'python' ? 'equip.python' : `equip.${w.category}`,
      { gain: id === 'karambit' ? 1.7 : 1, tag: 'handling', rate: { m4: 1.1, parafal: 0.88, deagle: 0.85 }[id] || 1, wobble: 0.015 });
  };
  on('inspect', ({ weapon }) => { // o mesmo som do saque, baixinho e no ritmo da volta
    const w = CONFIG.weapons[weapon], own = w.kind !== 'gun';
    play(own ? `equip.${weapon}` : weapon === 'python' ? 'equip.python' : `equip.${w.category}`, { gain: own ? 0.4 : 0.25, rate: own ? Math.min(Math.max(w.equip / w.inspect, 0.9), 1.25) : 0.9 });
  });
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
    else playAt(`knife.${known(surface)}`, point, { gain: heavy ? 0.62 : 0.48, rate: heavy ? 0.9 : 1 });
  });
  on('impact', ({ point, surface }) => {
    if (ctx && ctx.currentTime === knifeAt) return; // a faca já tem o som dela
    playAt(`impact.${known(surface)}`, point, { gain: 0.45, near: 6, delay: 0.012, wobble: 0.07 });
  });
  on('hit', ({ part, killed }) => {
    const o = { group: 'feedback', priority: PRIORITY.feedback };
    if (part === 'head') { if (ctx && Math.abs(ctx.currentTime - headAt) < 0.03) return; if (ctx) headAt = ctx.currentTime; } // duas cabeças com uma bala: um som só, o streak marca a segunda
    if (part === 'head') play('ding', { ...o, gain: 1.012, delay: 0.03, wobble: 0.008 });
    else if (!ctx || Math.abs(ctx.currentTime - hitAt) > 0.03) { // uma explosão acerta vários no mesmo instante: um tique só
      if (ctx) hitAt = ctx.currentTime;
      play('hit', { ...o, gain: part === 'arm' || part === 'leg' ? 0.62 : 0.75, rate: part === 'arm' || part === 'leg' ? 1.15 : 1, delay: 0.015 });
    }
    if (killed && (!ctx || Math.abs(ctx.currentTime - killAt) > 0.03)) {
      if (ctx) killAt = ctx.currentTime;
      play(part === 'head' ? 'kill.head' : 'kill', { ...o, gain: part === 'head' ? 0.7 : 0.6, delay: 0.085, wobble: 0.01 }); // na cabeça, um baque mais fundo
    }
  });
  // Um carimbo por inimigo abatido, logo depois da pancada do acerto; do quinto em diante, o mais pesado.
  // Vários no mesmo instante (explosão): fica só o último, porque os que ainda não começaram são cancelados.
  on('streak', ({ count }) => {
    if (!(count >= 1)) return;
    const n = Math.min(5, Math.floor(count));
    fadeTag('streak', 0.04);
    play(`streak.${n}`, { group: 'feedback', priority: PRIORITY.feedback, gain: STREAK_GAIN[n - 1], delay: 0.19, tag: 'streak', wobble: 0.01 });
  });
  on('death', ({ position }) => playAt('death', position, { gain: 0.8, near: 7, delay: 0.62 }));
  on('respawn', ({ position, character }) => playAt('respawn', position || character?.position, { gain: 0.45 }));

  // ---------- Granadas ----------
  on('pin', ({ weapon }) => play('pin', { gain: 0.85, rate: weapon === 'flash' ? 1.08 : 1, tag: 'handling', wobble: 0.02 }));
  on('throw', ({ kind }) => { const short = kind === 'short'; play('throw', { gain: short ? 0.5 : 0.8, rate: short ? 0.84 : 1, tag: 'swing' }); });
  on('bounce', ({ weapon, position, surface, speed = 4 }) => {
    if (!(speed > 0.35)) return; // já está só rolando
    const k = Math.min(1, speed / 11);
    playAt(`bounce.${known(surface)}`, position, { gain: 0.16 + 0.72 * k ** 0.8, near: 6, bright: 0.25 + 0.75 * k, rate: (weapon === 'flash' ? 1.16 : 0.96) * (0.95 + 0.08 * k), priority: PRIORITY.step, wobble: 0.05 });
  });
  on('explode', ({ position }) => {
    if (!live()) return;
    const t = ctx.currentTime, k = boomAt >= 0 && t - boomAt < 0.3 ? 0.75 : 1; boomAt = t;
    yieldTag('boom', 0.07); yieldTag('boomTail', 0.25); // a explosão anterior abre espaço, como nos tiros
    const o = { group: 'guns', priority: PRIORITY.shot, travel: true, wobble: 0.03 };
    playAt('boom.body', position, { ...o, gain: 1.45 * k, near: 13, air: 0.45, tag: 'boom' });
    playAt('boom.crack', position, { ...o, gain: 1.3 * k, near: 6, air: 0.3, tag: 'boom' });
    playAt('boom.tail', position, { ...o, gain: 1.9 * k, near: 24, air: 0.25, tag: 'boomTail' });
  });
  on('flash', ({ position, blind = 0, time = 0 }) => {
    yieldTag('bang', 0.04);
    const o = { group: 'guns', priority: PRIORITY.shot, travel: true, tag: 'bang', wobble: 0.02 };
    playAt('flash.crack', position, { ...o, gain: 1.05, near: 11, air: 0.09 });
    playAt('flash.tail', position, { ...o, gain: 0.9, near: 18, air: 0.12 });
    deafen(blind, time);
  });
  on('noGrenade', () => play('denied', { gain: 0.6, tag: 'denied', wobble: 0.01 }));
  on('buy', ({ weapon }) => {
    fadeTag('buy', 0.015);
    play('buy', { group: 'feedback', gain: 0.6, rate: { rifle: 0.94, sniper: 0.86, grenade: 1.1, knife: 1.14 }[weaponOf(weapon)?.category] || 1, priority: PRIORITY.feedback, tag: 'buy', wobble: 0.01 });
  });
  on('chat', ({ team }) => play('chat', { group: 'ui', gain: 0.5, rate: team ? 0.84 : 1, wobble: 0 }));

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
  on('jump', ({ position, surface }) => { ground = known(surface); feet(`jump.${ground}`, position, { gain: 0.24, wobble: 0.06, priority: PRIORITY.step }); });
  on('land', ({ position, surface, impact = 0.3 }) => {
    ground = known(surface); const k = Math.min(1, Math.max(0, impact));
    feet(`land.${ground}`, position, { gain: 0.22 + 0.5 * k, rate: 1.12 - 0.27 * k });
  });

  let session = false, overlay = false; // session: partida em andamento; overlay: compra ou chat abertos por cima do jogo
  function open(value) {
    playing = value;
    if (!value) { stopAll(); stopAir(); }
    clearDeaf();
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const g of [master.world.gain, master.guns.gain, master.back.gain, master.feedback.gain]) { g.cancelScheduledValues(t); g.setTargetAtTime(value ? 1 : 0, t, value ? 0.004 : 0.015); }
    if (value) startAir();
  }
  on('releaseInput', () => { if (playing && !overlay) open(false); }); // com a compra ou o chat abertos, soltar o mouse não é pausa
  on('ui', ({ kind }) => {
    if (kind === 'open' || kind === 'close') {
      overlay = kind === 'open';
      if (session && !playing) open(true); // o mouse foi solto só para mostrar a janela
      return play(overlay ? 'uiOpen' : 'uiClose', { group: 'ui', gain: 0.55, wobble: 0 });
    }
    overlay = false; session = kind === 'start' || kind === 'resume';
    if (session) {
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
    stats: () => ({ state: ctx ? ctx.state : 'locked', ready, playing, deaf: !!ctx && deafEnd > ctx.currentTime, voices: ctx ? voices.filter((v) => v.end > ctx.currentTime).length : 0 }),
  };
}
