// Som do jogo: ouve o barramento, escolhe o som, a posição e o volume. As gravações vêm de samples.js; a síntese (sounds.js)
// faz o vento e o eco, e assume tudo se as gravações não chegarem.
import { CONFIG } from './config.js';
import { SOUNDS, RATE, synthesize } from './sounds.js';
import { TAKES, loadTakes } from './samples.js';
import { listenButtons } from './botoes.js';

const MAX_VOICES = 26; // vozes audíveis ao mesmo tempo; as que sobram terminam o sumiço das roubadas
const CHANNELS = 48, RESERVE = 14; // canais guardados para os tiros do próprio jogador e os avisos
const PRIORITY = { casing: 0, step: 1, normal: 2, bot: 2.5, shot: 3, feedback: 4 };
const SHOT = { // volume do disparo seco e da cauda
  ak47: [0.8, 0.5], m4: [0.82, 0.46], parafal: [0.88, 0.58], r9: [0.8, 0.46], deagle: [1, 0.66], python: [0.88, 0.64], awp: [1.1, 1.1],
  galil: [0.82, 0.5], sg553: [0.84, 0.5], aug: [0.8, 0.46], mac10: [0.72, 0.4], mp8: [0.7, 0.38], scout: [0.98, 0.85], glock: [0.76, 0.42], usp: [0.54, 0.2], fiveseven: [0.78, 0.44], // usp: silenciador
};
// Tiro na cabeça: a cauda destas armas dá passagem ao som do acerto (quanto do tiro fica) e volta logo depois.
const YIELD = { ak47: 0.6, parafal: 0.3, deagle: 0.4, python: 0.4, awp: 0.2, m4: 0.6, aug: 0.6, r9: 0.55, fiveseven: 0.6, galil: 0.55, sg553: 0.6, scout: 0.3 };
const HUSH = { usp: 0.45 }; // com silenciador o tiro dos outros some bem mais cedo (fração do alcance)
const FALL = { c4: 'bomb', ak47: 'heavy', m4: 'heavy', parafal: 'heavy', awp: 'heavy', galil: 'heavy', sg553: 'rifle', aug: 'rifle', scout: 'rifle', mac10: 'smg', mp8: 'smg' }; // o resto é leve
const FALL_RATE = { awp: 0.88, deagle: 0.88, python: 0.88, galil: 1.06, sg553: 1.05, aug: 0.95, scout: 0.9, mac10: 0.92, mp8: 1.12, glock: 1.06, usp: 0.95, fiveseven: 1.14 };
const EQUIP_RATE = { m4: 1.1, parafal: 0.88, deagle: 0.85, galil: 0.94, sg553: 1.05, aug: 1.14, mac10: 0.92, mp8: 1.1, scout: 1.16, glock: 1.05, usp: 0.94, fiveseven: 1.12 };
const SOFT = { far: 2, close: 1, low: 0.07, high: 0.16 }; // passo de quem usa Shift ou Ctrl, ouvido por outros: metros e volume
const STEP_GAIN = { run: 0.42, walk: 0, crouch: 0.06 }; // andar com Shift é silencioso
const MY_STEP = 0.4; // o próprio passo não pode cobrir o dos outros (Nando, 30/12)
// Passo, pulo e queda dos outros: volume a cada distância. Na ilha some aos 18 m; nos mapas fechados, aos 32 m.
const REACH = { ilha: 18, arena: 32 };
const PART_GAIN = { start: 0.65, magout: 0.72, magin: 0.76, bolt: 0.78, end: 0.65 };
const SPINS = new Set(['python', 'deagle']); // giram no dedo ao sacar
const STREAK_GAIN = [0.34, 0.42, 0.38, 0.36, 0.48]; // embaixo da voz do narrador
const VOICE_GAIN = 0.95;
const AIR = 0.26; // vento gravado do ambiente, com a barra em 100%: sempre bem abaixo de um passo a 5 m
const AIR_SYNTH = 0.05; // o vento de reserva, feito na hora
/** Quem anda com Shift não faz barulho para os outros. Na ilha todos são 35% mais rápidos (até 5,46 m/s com Shift e energético; correndo, de 5,6 para cima) e, na água, mais lentos. */
export const softStep = (speed, y, isle) => speed < (isle ? (y < 3.55 ? 3.4 : 5.5) : 3.7 * (CONFIG.fast.on ? CONFIG.fast.pace : 1));
const SILENT = { unlock() {}, setVolume() {}, update() {}, stats: () => ({ state: 'none', ready: 0, voices: 0 }) };

const RING = [[3950, 0.62], [3957, 0.38], [7912, 0.1]]; // zumbido: duas notas quase iguais (batimento lento) e um brilho
const RECOVER = [[0.35, 0.05], [0.5, 0.14], [0.65, 0.35], [0.8, 1]]; // [fração do tempo, quanto da audição já voltou]
const openEar = (ctx) => Math.min(20000, ctx.sampleRate * 0.49);

// `own` são os tiros do jogador (a única torneira que abaixa num headshot); `bots` são os tiros dos outros, com um
// compressor só deles: nove armas juntas se apertam entre si, sem empurrar para baixo o resto do jogo.
// Mestre: compressor -> limitador suave (a curva nunca passa de 0,98) -> volume. `feedback` não passa pelo compressor,
// para o tiro na cabeça continuar claro por cima do disparo. `guns` (tiros e explosões) já traz o eco do pátio gravado na cauda;
// o que passa por `world` ganha o eco num convolver curto (`echo`, que recebe a resposta quando ela fica pronta). `muffle` e `duck` abafam o jogo todo depois de uma flashbang; só o zumbido
// (`ring`) e a interface passam por fora deles.
function buildMaster(ctx) {
  const world = ctx.createGain(), feedback = ctx.createGain(), ui = ctx.createGain();
  const comp = ctx.createDynamicsCompressor(), trim = ctx.createGain(), pre = ctx.createGain(), limit = ctx.createWaveShaper(), volume = ctx.createGain();
  const muffle = ctx.createBiquadFilter(), duck = ctx.createGain(), ring = ctx.createGain();
  const guns = ctx.createGain(), own = ctx.createGain(), bots = ctx.createGain(), crowd = ctx.createDynamicsCompressor(), send = ctx.createGain(), echo = ctx.createConvolver(), back = ctx.createGain(), air = ctx.createGain();
  muffle.type = 'lowpass'; muffle.Q.value = 0; muffle.frequency.value = openEar(ctx); ring.gain.value = 0;
  comp.threshold.value = -12; comp.knee.value = 10; comp.ratio.value = 3.4; comp.attack.value = 0.005; comp.release.value = 0.16; // cola a mixagem sem engolir o ataque
  crowd.threshold.value = -18; crowd.knee.value = 8; crowd.ratio.value = 8; crowd.attack.value = 0.003; crowd.release.value = 0.12;
  trim.gain.value = 0.95; pre.gain.value = 0.25;
  const n = 4097, curve = new Float32Array(n), knee = 0.6, top = 0.98;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1) * 2 - 1) * 4, a = Math.abs(x);
    curve[i] = Math.sign(x) * (a < knee ? a : knee + (top - knee) * Math.tanh((a - knee) / (top - knee)));
  }
  limit.curve = curve;
  for (const g of [world, guns, bots, back, feedback, air]) g.gain.value = 0;
  send.gain.value = 0.5;
  world.connect(comp); guns.connect(comp); own.connect(guns); bots.connect(crowd); crowd.connect(comp); world.connect(send); send.connect(echo); echo.connect(back); back.connect(comp); air.connect(muffle); comp.connect(trim); trim.connect(muffle); feedback.connect(muffle); muffle.connect(duck); duck.connect(pre); ring.connect(pre); ui.connect(pre);
  pre.connect(limit); limit.connect(volume); volume.connect(ctx.destination);
  return { world, guns, own, bots, feedback, ui, volume, muffle, duck, ring, echo, back, air };
}

let shared = null; // testes: os sons prontos servem a todos os contextos da página
/** Testes: deixa as gravações prontas antes do primeiro createAudio. */
export async function preload(base) { const got = new Map(); await loadTakes((name, buffers) => got.set(name, buffers), { base, hurry: true }); shared = got; synthInto(shared); return shared; }
function synthInto(map) {
  for (const _ of synthesize((name, v, channels) => { const list = map.get(name) || []; map.set(name, list); list.push(toBuffer(channels)); }, (name) => !!TAKES[name] && map.has(name)));
}
function toBuffer(channels) {
  const buffer = new AudioBuffer({ length: channels[0].length, numberOfChannels: channels.length, sampleRate: RATE });
  channels.forEach((data, c) => buffer.copyToChannel(data, c));
  return buffer;
}

// `world` (opcional) abafa atrás de parede os sons do Destruição; o treino fica como sempre foi.
// `context` só é usado pelos testes (OfflineAudioContext), que ligam o ambiente só quando querem medi-lo.
// `characters` (opcional): os bots da IA andam sem avisar; é daqui que saem os passos deles.
export function createAudio({ bus, camera, world = null, characters = null, context = null, ambience = !context, base = '' }) {
  const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (typeof AudioBuffer !== 'function' || (!Context && !context)) return SILENT;

  // ---------- Preparação dos sons em fatias pequenas ----------
  const bank = new Map(); // nome -> { buffers, last }
  for (const name of new Set([...SOUNDS.map((s) => s.name), ...Object.keys(TAKES)])) bank.set(name, { buffers: (context && shared?.get(name)) || [], last: -1 });
  const has = (name) => !!bank.get(name)?.buffers.length;
  let supply = 'esperando'; // gravado | sintese
  const maker = synthesize((name, v, channels) => {
    if (supply === 'gravado' && TAKES[name]) return;
    bank.get(name).buffers.push(toBuffer(channels));
    if (name === 'space') setEcho(); else if (name === 'air') startAir();
  }, (name) => !!TAKES[name] && supply !== 'sintese');
  const prepare = (budget) => {
    const end = performance.now() + budget;
    try { do { if (maker.next().done) return true; } while (performance.now() < end); } catch (e) { console.warn('Áudio: falha ao preparar os sons', e); return true; }
    return false;
  };

  // ---------- Contexto e canais ----------
  let ctx = null, master = null, level = 0.7, playing = false;
  const voices = []; let heard = ''; // último som tocado (testes)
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
        voices.push({ filter, gain, pan, out: pan || gain, group: null, source: null, start: 0, end: 0, fading: false, priority: 0, tag: '', tail: false });
      }
      setEcho();
      if (!context) api.fetch('voz.colateral', 'sons/voz-colateral.mp3');
    } catch (e) { console.warn('Áudio indisponível', e); ctx = null; voices.length = 0; }
  }
  let working = false;
  const work = () => { if (working) return; working = true; more(); };
  const more = () => { if (!prepare(document.hidden ? 40 : playing ? 3 : 5)) setTimeout(more, 6); };
  if (context) { if (!shared) { supply = 'sintese'; prepare(Infinity); shared = new Map([...bank].map(([name, s]) => [name, s.buffers])); } } else {
    const got = new Map(), late = setTimeout(() => { supply = 'sintese'; work(); }, 9000); // internet lenta: a síntese toca até as gravações chegarem
    loadTakes((name, buffers) => got.set(name, buffers), { base }).then(() => { supply = 'gravado'; for (const [name, buffers] of got) bank.get(name).buffers = buffers; }, (e) => { console.warn('Áudio: sem as gravações, usando a síntese', e); supply = 'sintese'; }).finally(() => { clearTimeout(late); work(); });
  }
  // O convolver exige a taxa do contexto; numa resposta de ruído, tocar as amostras um pouco mais devagar não muda nada.
  function setEcho() {
    const from = bank.get('space').buffers[0];
    if (!ctx || !from || master.echo.buffer) return;
    const b = new AudioBuffer({ length: from.length, numberOfChannels: 2, sampleRate: ctx.sampleRate });
    for (let c = 0; c < 2; c++) b.copyToChannel(from.getChannelData(c), c);
    master.echo.buffer = b;
  }
  // Ambiente: duas cópias do mesmo vento defasadas em meia volta (ver 'air' em sounds.js). Só existe enquanto se joga.
  let airSources = null, airLevel = 0.6;
  const airName = () => (world?.name === 'ilha' ? 'amb.ilha' : 'amb.vento'), airGain = (real) => (real ? AIR : AIR_SYNTH) * airLevel ** 1.3;
  function startAir() {
    const real = context ? null : bank.get(airName())?.buffers[0], buffer = real ?? bank.get('air').buffers[0];
    if (!context && !real) api.fetch(airName(), `sons/${airName().slice(4)}.mp3`).then(() => { if (bank.get(airName())?.buffers[0]) { stopAir(); startAir(); } }); // baixa uma vez; enquanto isso, o vento feito na hora
    if (!ambience || !live() || !playing || !buffer || airSources) return;
    const t = ctx.currentTime, from = Math.random() * buffer.duration;
    airSources = [0, 0.5].map((half) => {
      const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.connect(master.air);
      s.start(t, (from + half * buffer.duration) % buffer.duration); return s;
    });
    master.air.gain.cancelScheduledValues(t); master.air.gain.setTargetAtTime(airGain(real), t, 1.2); airReal = !!real;
  }
  let airReal = false;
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
    const t = ctx.currentTime; let free = null, open = 0, busy = 0, weakest = null;
    for (const v of voices) {
      if (v.end <= t) { free ||= v; open++; continue; }
      if (v.fading) continue;
      busy++;
      if (!weakest || v.priority < weakest.priority || (v.priority === weakest.priority && v.start < weakest.start)) weakest = v;
    }
    if (!free || (open <= RESERVE && priority < PRIORITY.shot)) return null;
    if (busy >= MAX_VOICES) { if (weakest.priority > priority) return null; fade(weakest, 0.006); }
    return free;
  }

  // Dois ouvidos, para fone: o som chega antes e mais claro no ouvido do lado de quem faz; o outro ouve depois e abafado pela cabeça.
  // s: -1 esquerda a 1 direita; f: 1 na frente a -1 nas costas; up: -1 andar de baixo a 1 andar de cima.
  function makeEars() {
    const into = ctx.createGain(), tone = ctx.createBiquadFilter(), join = ctx.createChannelMerger(2); into.channelCount = 1; into.channelCountMode = 'explicit'; into.connect(tone);
    const ear = [0, 1].map((i) => { const late = ctx.createDelay(0.002), head = ctx.createBiquadFilter(), loud = ctx.createGain(); head.type = 'highshelf'; head.frequency.value = 1400; tone.connect(late); late.connect(head); head.connect(loud); loud.connect(join, 0, i); return { late, head, loud }; });
    return { into, tone, ear, out: join };
  }
  function setEars({ tone, ear }, { s, f, up }) {
    const t = ctx.currentTime, k = Math.abs(s), far = s > 0 ? 0 : 1;
    ear.forEach((e, i) => { const off = i === far ? k : 0; e.late.delayTime.setValueAtTime(0.00068 * off, t); e.head.gain.setValueAtTime(-16 * off, t); e.loud.gain.setValueAtTime(1 - 0.65 * off, t); });
    // Em cima: fino, sem grave. Embaixo: só o grave. No mesmo andar: nas costas perde a presença que tem na frente.
    const [type, hz, q, db] = up > 0.35 ? ['highpass', 300 + 500 * up, 0.7, 0] : up < -0.35 ? ['lowpass', 1500 - 700 * -up, 0.7, 0] : ['peaking', 3200, 0.8, f > 0 ? 5 * f : 11 * f];
    tone.type = type; tone.frequency.setValueAtTime(hz, t); tone.Q.setValueAtTime(q, t); tone.gain.setValueAtTime(db, t);
  }

  function play(name, { gain = 1, rate = 1, ears = null, pan = 0, cutoff = 20000, delay = 0, priority = PRIORITY.normal, group = 'world', tag = '', wobble = 0.03, tail = false } = {}) {
    if (!live() || (group !== 'ui' && !playing)) return;
    const sound = bank.get(name), count = sound ? sound.buffers.length : 0;
    if (!count || gain < 0.004) return;
    let pick = Math.floor(Math.random() * count);
    if (count > 1 && pick === sound.last) pick = (pick + 1) % count;
    const voice = claim(priority);
    if (!voice) return;
    sound.last = pick; heard = name;
    const source = ctx.createBufferSource(), t = ctx.currentTime + delay;
    source.buffer = sound.buffers[pick];
    source.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * wobble);
    voice.gain.gain.cancelScheduledValues(0);
    voice.gain.gain.setValueAtTime(gain * (1 + (Math.random() * 2 - 1) * wobble * 2.5), ctx.currentTime);
    voice.filter.frequency.setValueAtTime(Math.min(cutoff, ctx.sampleRate * 0.49), ctx.currentTime);
    if (voice.pan) voice.pan.pan.setValueAtTime(pan, ctx.currentTime);
    if (!!ears !== !!voice.both) { // troca o fim do canal: panorama simples ou dois ouvidos
      if (voice.group) voice.out.disconnect(); voice.group = null; voice.gain.disconnect(); voice.both = !!ears; const plain = voice.pan || voice.gain;
      if (ears) { voice.ears ??= makeEars(); voice.gain.connect(voice.ears.into); voice.out = voice.ears.out; } else { if (voice.pan) voice.gain.connect(voice.pan); voice.out = plain; }
    }
    if (ears) setEars(voice.ears, ears);
    if (voice.group !== group) { if (voice.group) voice.out.disconnect(); voice.out.connect(master[group]); voice.group = group; }
    source.connect(voice.filter);
    source.start(t);
    voice.source = source; voice.start = t; voice.end = t + source.buffer.duration / source.playbackRate.value;
    voice.fading = false; voice.priority = priority; voice.tag = tag; voice.tail = tail;
  }

  // Quanto a parede tampa: 0 livre, 0,6 só o caminho direto, 1 também por cima. Vidro não conta.
  const isle = () => world?.name === 'ilha';
  const arena = () => !!world && !!world.name && world.name !== 'treino';
  const ear = { x: 0, y: 0, z: 0 }, ray = { x: 0, y: 0, z: 0 };
  function wall(x, y, z, d) {
    if (d < 1.5 || !arena()) return 0;
    const e = camera.matrixWorld.elements; let hidden = 0;
    for (let i = 0; i < 2; i++) {
      const up = i * 2.2, dy = y - up, long = Math.hypot(x, dy, z), k = 1 / long;
      ear.x = e[12]; ear.y = e[13] + up; ear.z = e[14]; ray.x = x * k; ray.y = dy * k; ray.z = z * k;
      if (!world.raycast(ear, ray, long - 0.5, null, true)) return hidden;
      hidden = i ? 1 : 0.6;
    }
    return hidden;
  }

  // Espacialização barata: lado pelo eixo direito da câmera, volume e brilho pela distância.
  // `air` = quanto o ar abafa por metro, `bright` = brilho de saída, `travel` = o som demora a chegar (343 m/s).
  function playAt(name, p, { near = 4, gain = 1, air = 0.06, bright = 1, travel = false, solid = 1, ...rest } = {}) {
    if (!p) return play(name, { gain, ...rest });
    const e = camera.matrixWorld.elements, x = p.x - e[12], y = p.y - e[13], z = p.z - e[14], d = Math.hypot(x, y, z);
    if (!(d < 200)) return;
    const inv = 1 / Math.max(d, 0.001), side = (x * e[0] + y * e[1] + z * e[2]) * inv, behind = (x * e[8] + y * e[9] + z * e[10]) * inv;
    const shut = solid * wall(x, y, z, d); // `solid` = quanto a parede segura este som (explosão atravessa mais)
    gain *= 1 - 0.5 * shut; bright *= 1 - 0.84 * shut;
    if (travel) rest.delay = (rest.delay || 0) + Math.min(0.3, d / 343);
    play(name, { ...rest, gain: gain * near / (near + Math.max(0, d - 1)) * (behind > 0 ? 1 - behind * 0.15 : 1),
      pan: side * 0.8 * Math.min(1, d / 1.5), cutoff: bright * 20000 / (1 + d * air) * (behind > 0 ? 1 - behind * 0.35 : 1) });
  }

  // ---------- Atordoamento da flashbang: zumbido + jogo abafado que volta aos poucos ----------
  let ringing = [], deafEnd = 0, deafSpan = 1, deafForce = 0;
  function deafen(force, time, wait = 0.05) { // wait = quanto do estrondo ainda passa inteiro
    if (!live() || !playing || !(force > 0.15) || !(time > 0)) return;
    const t = ctx.currentTime, left = deafEnd - t;
    force = Math.min(1, force); time = Math.min(8, Math.max(0.3, time));
    if (left > 0) { force = Math.max(force, deafForce * left / deafSpan); time = Math.max(time, left); } // uma flash fraca não cura a forte
    const { muffle, duck, ring } = master, ear = openEar(ctx), low = 420 + (1 - force) * 3500, soft = 1 - 0.8 * force;
    for (const p of [muffle.frequency, duck.gain, ring.gain]) p.cancelScheduledValues(t);
    // o estalo passa inteiro; o abafamento entra logo depois
    muffle.frequency.setTargetAtTime(low, t + wait, 0.03); duck.gain.setTargetAtTime(soft, t + wait, 0.03);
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
  const known = (s) => (bank.has(`impact.${s}`) ? s : 'concrete');
  const now = () => (ctx ? ctx.currentTime : 0);
  const mine = (by) => !by || by === 'player';
  let ground = 'concrete', lastEquip = null, shotAt = -1, shotOf = '', farHit = -1, knifeAt = -1, hitAt = -1, headAt = -1, killAt = -1, boomAt = -1;
  // Um erro de som nunca pode derrubar o jogo.
  const on = (name, fn) => bus.on(name, (e) => { try { fn(e); } catch (err) { console.warn('Áudio:', name, err); } });

  const casing = (delay) => play('casing', { gain: ground === 'sand' ? 0.05 : 0.13, delay, pan: 0.35, priority: PRIORITY.casing, wobble: 0.06, cutoff: ground === 'sand' ? 2500 : 20000 });
  // O estalo do tiro passa inteiro; só o corpo e a cauda recuam enquanto o acerto soa. O tiro seguinte volta cheio.
  function giveWay() {
    const keep = YIELD[shotOf]; if (!keep || !live()) return;
    const t = ctx.currentTime, g = master.own.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(1, t); g.setTargetAtTime(keep, t + 0.026, 0.007); g.setTargetAtTime(1, t + 0.24, 0.11);
  }
  function takeBack() { const g = master.own.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(1, t, 0.002); }
  on('shot', ({ weapon }) => {
    const g = SHOT[weapon]; if (!g) return;
    if (ctx) { shotAt = ctx.currentTime; shotOf = weapon; if (shotAt - headAt < 0.02) giveWay(); else if (shotAt - headAt < 0.7) takeBack(); }
    fadeTag(`shot.${weapon}`, 0.028); fadeTag(`tail.${weapon}`, 0.07); // o tiro anterior da mesma arma abre espaço
    play(`shot.${weapon}`, { group: 'own', gain: g[0], priority: PRIORITY.shot, tag: `shot.${weapon}`, wobble: 0.02 });
    play(`tail.${weapon}`, { group: 'own', gain: g[1], priority: PRIORITY.shot, tag: `tail.${weapon}`, wobble: 0.04 });
    if (weapon !== 'python' && !weaponOf(weapon).boltTime) casing(0.42 + Math.random() * 0.1);
  });
  on('dryfire', ({ weapon }) => weaponOf(weapon)?.kind !== 'grenade' && play('dry', { gain: 0.6, rate: weaponOf(weapon)?.category === 'pistol' ? 1.12 : 0.92 }));
  const equipSound = (id) => {
    const w = weaponOf(id); if (!w) return;
    play(w.kind === 'knife' || w.kind === 'grenade' ? `equip.${id}` : SPINS.has(id) ? 'equip.python' : `equip.${w.category}`,
      { gain: id === 'karambit' ? 1.7 : 1, tag: 'handling', rate: EQUIP_RATE[id] || 1, wobble: 0.015 });
  };
  on('inspect', ({ weapon }) => { // o mesmo som do saque, baixinho e no ritmo da volta
    const w = CONFIG.weapons[weapon], own = w.kind !== 'gun';
    play(own ? `equip.${weapon}` : SPINS.has(weapon) ? 'equip.python' : `equip.${w.category}`, { gain: own ? 0.4 : 0.25, rate: own ? Math.min(Math.max(w.equip / w.inspect, 0.9), 1.25) : 0.9 });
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
  // Recarga dos outros: só se ouve de perto, uns 12 m, e cada peça no tempo dela.
  on('botReload', ({ character, weapon }) => {
    const w = weaponOf(weapon), e = camera.matrixWorld.elements, p = character.position;
    if (!w?.phases || Math.hypot(p.x - e[12], p.y - e[13], p.z - e[14]) > 12) return;
    for (const part of ['magout', 'magin', 'bolt']) playAt(`${weapon}.${part}`, p, { gain: 0.6, near: 2.5, air: 0.12, delay: w.phases[part] * w.reload, wobble: 0.02 });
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
    impact(point, surface);
  });
  // Janela quebrando: gravação de vidro; enquanto ela não baixou, o estalo de bala no vidro.
  on('glassMend', () => { for (const k of [1, 2]) api.fetch(`vidro.${k}`, `sons/vidro-${k}.mp3`); });
  on('glassBreak', ({ point, quiet }) => {
    if (quiet) return; const name = `vidro.${Math.random() < 0.5 ? 1 : 2}`;
    playAt(bank.get(name)?.buffers.length ? name : 'impact.glass', point, { gain: 0.8, near: 9, wobble: 0.05, priority: PRIORITY.shot });
  });
  function impact(point, surface) {
    if (arena()) { // nove armas atirando: de longe, um impacto por vez
      const e = camera.matrixWorld.elements, t = now();
      if (Math.hypot(point.x - e[12], point.y - e[13], point.z - e[14]) > 14) { if (t - farHit < 0.07) return; farHit = t; }
    }
    playAt(`impact.${known(surface)}`, point, { gain: 0.45, near: 6, delay: 0.012, wobble: 0.07 });
  }
  on('hit', ({ part, killed, by, helmet, point }) => {
    if (!mine(by)) { // acerto dos outros não é retorno para o jogador, mas a pancada na cabeça se ouve de perto
      if (part === 'head' && point) playAt(`cabeca.${helmet ? 'capacete' : 'pele'}${killed ? '.morte' : ''}`, point, { gain: 0.4, near: 5, air: 0.12 });
      return;
    }
    const o = { group: 'feedback', priority: PRIORITY.feedback };
    if (part === 'head') { if (ctx && Math.abs(ctx.currentTime - headAt) < 0.03) return; if (ctx) { headAt = ctx.currentTime; if (headAt - shotAt < 0.02) giveWay(); } } // duas cabeças com uma bala: um som só, o streak marca a segunda
    // Quatro sons: capacete é metal, sem capacete é osso; se matou, mais fundo e mais longo.
    const crown = `cabeca.${helmet ? 'capacete' : 'pele'}${killed ? '.morte' : ''}`, clear = has(crown);
    if (part === 'head') play(clear ? crown : 'ding', { ...o, gain: clear ? 1.12 : 1.012, delay: 0.02, wobble: 0.008 });
    else if (!ctx || Math.abs(ctx.currentTime - hitAt) > 0.03) { // uma explosão acerta vários no mesmo instante: um tique só
      if (ctx) hitAt = ctx.currentTime;
      play('hit', { ...o, gain: part === 'arm' || part === 'leg' ? 0.62 : 0.75, rate: part === 'arm' || part === 'leg' ? 1.15 : 1, delay: 0.015 });
    }
    if (killed && !(part === 'head' && clear) && (!ctx || Math.abs(ctx.currentTime - killAt) > 0.03)) {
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
  on('soundAllowed', () => { if (context) return; boot(); if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); }); // o navegador liberou a música sozinho: os botões já soam no primeiro passar do mouse
  // Narrador: a fala nova corta a que está no ar, menos o First Blood, que termina antes.
  let speech = { first: false, end: 0 };
  on('voice', ({ name }) => {
    if (!ctx) return;
    const t = ctx.currentTime, hold = speech.first && speech.end > t, delay = hold ? Math.max(0.24, speech.end - t) : 0.24;
    if (hold) for (const v of voices) { if (v.tag === 'voz' && v.start > t) fade(v, 0.01); } else fadeTag('voz', 0.03);
    play(`voz.${name}`, { group: 'feedback', priority: PRIORITY.shot, gain: VOICE_GAIN, delay, tag: 'voz', wobble: 0 });
    if (name === 'first' || !hold) speech = { first: name === 'first', end: t + delay + (bank.get(`voz.${name}`)?.buffers[0]?.duration ?? 0) - 0.4 };
  });
  on('death', ({ position }) => playAt('death', position, { gain: 0.8, near: 7, delay: 0.62 }));
  on('respawn', ({ position, character }) => playAt('respawn', position || character?.position, { gain: 0.45 }));

  // ---------- Granadas ----------
  on('pin', ({ weapon }) => play('pin', { gain: 0.85, rate: weapon === 'flash' ? 1.08 : 1, tag: 'handling', wobble: 0.02 }));
  on('throw', ({ kind }) => { const short = kind === 'short'; play('throw', { gain: short ? 0.5 : 0.8, rate: short ? 0.84 : 1, tag: 'swing' }); });
  on('bounce', ({ weapon, position, surface, speed = 4 }) => {
    if (!(speed > 0.35)) return; // já está só rolando
    const k = Math.min(1, speed / 11);
    playAt(`bounce.${known(surface)}`, position, { gain: 0.16 + 0.72 * k ** 0.8, near: 6, bright: 0.25 + 0.75 * k, rate: (weapon === 'flash' ? 1.16 : weapon === 'smoke' ? 1.05 : 0.96) * (0.95 + 0.08 * k), priority: PRIORITY.step, wobble: 0.05 });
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
  on('smoke', ({ position }) => {
    playAt('smoke.pop', position, { group: 'guns', gain: 0.8, near: 8, air: 0.1, travel: true, tag: 'smoke', wobble: 0.04 });
    playAt('smoke.gas', position, { group: 'guns', gain: 0.75, near: 5, air: 0.12, tag: 'smoke', wobble: 0.04 });
  });
  on('noGrenade', () => play('denied', { gain: 0.6, tag: 'denied', wobble: 0.01 }));
  on('buy', ({ weapon }) => {
    fadeTag('buy', 0.015);
    play('buy', { group: 'feedback', gain: 0.6, rate: { rifle: 0.94, smg: 1.04, sniper: 0.86, grenade: 1.1, knife: 1.14 }[weaponOf(weapon)?.category] || 1, priority: PRIORITY.feedback, tag: 'buy', wobble: 0.01 });
  });
  on('sell', () => { fadeTag('buy', 0.015); play('buy', { group: 'feedback', gain: 0.5, rate: 0.78, priority: PRIORITY.feedback, tag: 'buy', wobble: 0.01 }); });
  on('chat', ({ team }) => play('chat', { group: 'ui', gain: 0.5, rate: team ? 0.84 : 1, wobble: 0 }));

  // ---------- Battle Royale ----------
  /** Som avulso: { name, position?, gain, near, rate, air, solid }. */
  on('calar', ({ tag, time = 0.06 }) => fadeTag(tag, time));
  on('som', ({ name, position, ...o }) => (position ? playAt(name, position, o) : play(name, o)));

  // Som contínuo (motor, vento, zumbido): quem quer ouvir repete o pedido a cada quadro; sem pedido, some sozinho.
  const loops = new Map();
  on('loop', ({ id, name, gain = 1, rate = 1, cutoff = 20000, position = null, near = 4 }) => {
    const buffer = bank.get(name)?.buffers[0]; if (!live() || !playing || !buffer) return;
    const t = ctx.currentTime; let l = loops.get(id), pan = 0;
    if (position) { const e = camera.matrixWorld.elements, x = position.x - e[12], y = position.y - e[13], z = position.z - e[14], d = Math.hypot(x, y, z); gain *= near / (near + Math.max(0, d - 1)); pan = d > 0.1 ? (x * e[0] + y * e[1] + z * e[2]) / d * 0.7 * Math.min(1, d / 2) : 0; }
    if (!l) {
      if (gain < 0.004) return; const f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner?.() ?? null; f.type = 'lowpass'; g.gain.value = 0; f.connect(g); if (p) { g.connect(p); p.connect(master.world); } else g.connect(master.world);
      l = { f, g, p, out: p || g, src: [0, 0.5].map((half) => { const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.connect(f); s.start(t, half * buffer.duration); return s; }) }; loops.set(id, l);
    }
    l.seen = t; l.g.gain.setTargetAtTime(gain, t, 0.12); l.f.frequency.setTargetAtTime(Math.min(cutoff, ctx.sampleRate * 0.49), t, 0.1); l.p?.pan.setTargetAtTime(pan, t, 0.08); for (const x of l.src) x.playbackRate.setTargetAtTime(rate, t, 0.1);
  });
  function tidy(all) { if (!ctx) return; const t = ctx.currentTime; for (const [id, l] of loops) if (all || t - l.seen > 0.25) { loops.delete(id); l.g.gain.cancelScheduledValues(t); l.g.gain.setTargetAtTime(0, t, all ? 0.03 : 0.12); for (const x of l.src) { x.stop(t + 0.8); x.onended = () => { x.disconnect(); l.out.disconnect(); }; } } }

  // ---------- Modo Destruição ----------
  // Tiro de bot: a mesma arma, no lugar dela. De longe o estalo se perde antes da cauda.
  on('botShot', ({ character, weapon, origin, end, hit, surface }) => {
    const g = SHOT[weapon]; if (!g || !origin || !live()) return;
    const who = character || weapon, hush = HUSH[weapon] || 1;
    for (const v of voices) if (v.tag === who) fade(v, v.tail ? 0.07 : 0.028);
    const o = { group: 'bots', priority: PRIORITY.bot, travel: true, tag: who };
    playAt(`shot.${weapon}`, origin, { ...o, gain: g[0] * 1.1, near: 6.5 * hush, air: 0.17 / hush, wobble: 0.03 });
    playAt(`tail.${weapon}`, origin, { ...o, gain: g[1] * 0.95, near: 10 * hush, air: 0.2 / hush, solid: 0.6, tail: true, wobble: 0.05 });
    if (hit === 'world' && end) impact(end, surface);
  });
  // Quem fez: o som do jogador fica no centro, o dos outros no lugar deles.
  const doer = (name, who, o) => (mine(who) ? play(name, o) : playAt(name, who.position, { near: 7, ...o }));
  on('drop', ({ id, position }) => playAt('drop', position, { gain: 0.6, rate: FALL[id] === 'heavy' ? 0.9 : FALL[id] ? 1 : 1.1 }));
  on('dropLand', ({ id, position }) => playAt(`fall.${FALL[id] || 'light'}`, position, { gain: 0.7, near: 5, rate: FALL_RATE[id] || 1, wobble: 0.05 }));
  let pickAt = -1, dealAt = -1, blastAt = -9, hurtAt = -1;
  on('pick', ({ id, position }) => { pickAt = now(); playAt('pick', position, { gain: 0.8, rate: id === 'c4' ? 0.8 : FALL[id] ? 0.95 : 1.12 }); });
  on('bombPick', ({ who }) => { if (now() - pickAt > 0.05 && now() - dealAt > 0.3) doer('pick', who, { gain: 0.8, rate: 0.8 }); }); // a C4 entregue no início da rodada não faz barulho
  on('plantStart', ({ who }) => { fadeTag('plant', 0.02); doer('c4.plant', who, { gain: 0.95, tag: 'plant', wobble: 0 }); });
  on('plantStop', () => fadeTag('plant', 0.03));
  const alert = (name, gain, delay = 0) => play(name, { group: 'feedback', priority: PRIORITY.feedback, gain, delay, tag: 'alert', wobble: 0 }); // o mapa inteiro ouve
  on('planted', ({ position }) => { fadeTag('plant', 0.03); alert('alert.plant', 0.5, 0.35); playAt('c4.armed', position, { gain: 1, near: 14, priority: PRIORITY.shot, wobble: 0 }); });
  on('bombTick', ({ position }) => {
    yieldTag('tick', 0.03); // no fim os bips quase se encostam: a reverberação do anterior sai da frente
    playAt('c4.beep', position, { gain: 0.8, near: 8, air: 0.05, solid: 0.85, priority: PRIORITY.shot, tag: 'tick', wobble: 0 });
  });
  on('kit', () => play('pick', { gain: 0.6 }));
  on('defuseStart', ({ who, time }) => { fadeTag('defuse', 0.02); doer(time < 6 ? 'c4.defuse.kit' : 'c4.defuse', who, { gain: 1, tag: 'defuse', wobble: 0 }); });
  on('defuseStop', () => fadeTag('defuse', 0.03));
  on('defused', ({ who }) => { fadeTag('defuse', 0.03); fadeTag('tick', 0.02); doer('c4.cut', who, { gain: 1, near: 12, priority: PRIORITY.shot, wobble: 0 }); });
  on('bombExplode', ({ position }) => {
    if (!live() || !position) return;
    blastAt = now();
    fadeTag('tick', 0.01); fadeTag('defuse', 0.01); for (const v of voices) if (v.group === 'bots') fade(v, 0.08); // nada compete com ela
    const o = { group: 'guns', priority: PRIORITY.feedback, travel: true, tag: 'c4', wobble: 0, solid: 0.35 };
    playAt('c4.body', position, { ...o, gain: 2, near: 34, air: 0.12 });
    playAt('boom.crack', position, { ...o, gain: 1.5, near: 14, air: 0.2, rate: 0.72 });
    playAt('c4.tail', position, { ...o, gain: 2.1, near: 60, air: 0.1, rate: 0.82 });
    playAt('c4.debris', position, { ...o, gain: 0.9, near: 20, air: 0.05, delay: 0.45, solid: 0.8 });
    const e = camera.matrixWorld.elements, d = Math.hypot(position.x - e[12], position.y - e[13], position.z - e[14]);
    deafen(0.7 * (1 - d / 22), 3.4, 1.1);
  });
  on('roundStart', () => {
    dealAt = now();
    for (const tag of ['plant', 'defuse', 'tick', 'verdict']) fadeTag(tag, 0.05);
    fadeTag('c4', 0.3);
    play('round.start', { group: 'feedback', gain: 0.55, wobble: 0 });
  });
  on('roundLive', () => play('round.live', { group: 'feedback', gain: 0.6, wobble: 0 }));
  // O resultado espera o estrondo da C4 baixar; o fim da partida troca o da rodada por um mais pesado.
  const verdict = (won, big) => { // vem depois da campainha
    if (!live()) return;
    fadeTag('verdict', 0.02);
    play(won ? 'win' : 'lose', { group: 'feedback', priority: PRIORITY.feedback, gain: big ? 0.95 : 0.7, rate: big ? 0.84 : 1, delay: Math.max(0.55, blastAt + 1.5 - now()), tag: 'verdict', wobble: 0 });
  };
  on('roundEnd', ({ won }) => { fadeTag('alert', 0.05); alert('alert.end', 0.42, Math.max(0.02, blastAt + 1.2 - now())); verdict(won, false); });
  on('matchEnd', ({ won }) => verdict(won, true));
  // Levar tiro: soco grave, do lado de onde a bala veio.
  on('playerHurt', ({ amount = 20, part, direction, helmet }) => {
    if (!live() || (hurtAt >= 0 && now() - hurtAt < 0.03)) return;
    hurtAt = now();
    const e = camera.matrixWorld.elements, long = direction ? Math.hypot(direction.x, direction.y, direction.z) : 0;
    const side = long > 0 ? -(direction.x * e[0] + direction.y * e[1] + direction.z * e[2]) / long : 0, head = part === 'head';
    play(head ? (helmet && has('hurt.capacete') ? 'hurt.capacete' : 'hurt.head') : 'hurt', { group: 'feedback', priority: PRIORITY.feedback, pan: side * 0.6 || 0, gain: head ? 1 : 0.7 + 0.3 * Math.min(1, Math.max(0, amount) / 60 || 0) });
  });
  on('playerDeath', () => { fadeTag('handling', 0.02); fadeTag('plant', 0.02); fadeTag('defuse', 0.02); play('die', { group: 'feedback', priority: PRIORITY.feedback, gain: 1.15, delay: 0.03 }); });

  /** Corpo de outra pessoa (passo, pulo, queda) nos dois ouvidos. O lado é medido no plano do chão: o pé fica 1,6 m abaixo do ouvido e isso não pode puxar o som para o meio. */
  function bodyAt(name, p, { gain = 1, ...o } = {}) {
    const e = camera.matrixWorld.elements, x = p.x - e[12], y = p.y - e[13], z = p.z - e[14], d = Math.hypot(x, y + 1.6, z), most = isle() ? REACH.ilha : REACH.arena; if (!(d < most)) return;
    const flat = Math.hypot(x, z), i = 1 / Math.max(flat, 0.05), rl = Math.hypot(e[0], e[2]) || 1, rx = e[0] / rl, rz = e[2] / rl, near = Math.min(1, flat / 0.6);
    const s = (x * rx + z * rz) * i * near, f = (x * rz - z * rx) * i * near, level = y + 1.6, up = Math.abs(level) > 1.8 ? Math.max(-1, Math.min(1, level / 3)) : 0; // andar de cima ou de baixo, não ladeira
    const shut = wall(x, y + 0.9, z, d), k = (1 - d / most) ** 2.2;
    play(name, { ...o, ears: { s, f, up }, gain: gain * (isle() ? 2.3 : 1.7) * k * (1 - 0.3 * shut), cutoff: Math.min(o.cutoff ?? 20000, 20000 / (1 + d * 0.16) * (up > 0.35 ? 1 : 1 - 0.72 * shut)), priority: d < 14 ? PRIORITY.normal : PRIORITY.step });
  }
  // Passos do próprio jogador ficam no centro; longe da câmera (outros personagens), são posicionados.
  const feet = (name, position, o, other = false) => {
    const e = camera.matrixWorld.elements, flat = position ? Math.hypot(position.x - e[12], position.z - e[14]) : 0;
    if (!position || flat <= (other ? 0.35 : 1.5)) return play(name, { ...o, gain: o.gain * MY_STEP }); // 0,35: assistindo pelos olhos de um aliado
    if (!arena()) return playAt(name, position, o);
    bodyAt(name, position, o);
  };
  function step(position, surface, gait, foot, other) {
    const f = foot === 'R' ? 'R' : 'L'; if (surface === 'sand' && isle() && position?.y > 6.2 && has(`step.grama.${f}`)) surface = 'grama'; // da praia para cima o chão é mato
    feet(`step.${surface}.${f}`, position, { gain: STEP_GAIN[gait], rate: gait === 'run' ? 0.96 : 1.02, cutoff: gait === 'crouch' ? 3200 : 20000, pan: f === 'L' ? -0.12 : 0.12, priority: PRIORITY.step, wobble: 0.05 }, other);
  }
  on('footstep', ({ position, surface, gait, foot }) => {
    if (!STEP_GAIN[gait]) return;
    ground = known(surface);
    step(position, ground, gait, foot);
  });
  // Bots da IA: a mesma passada do jogador, medida na velocidade real do corpo. Andar devagar é silencioso para todos.
  const strides = new Float32Array(48), down = { x: 0, y: -1, z: 0 }, sole = { x: 0, y: 0, z: 0 }, floor = {};
  const airs = new Float32Array(48), falls = new Float32Array(48); // segundos no ar e a maior velocidade de queda
  const soil = (p) => { sole.x = p.x; sole.y = p.y + 0.3; sole.z = p.z; const s = world.raycast(sole, down, 0.8, floor) ? floor.surface : 'concrete'; return s === 'sand' && isle() && p.y > 6.2 && has('step.grama.L') ? 'grama' : bank.has(`step.${s}.L`) ? s : 'concrete'; };
  const firm = (s) => (bank.has(`land.${s}`) ? s : 'sand');
  /** Pulo e queda dos outros: ninguém avisa, então saem do corpo deles. */
  function leaps(c, i, dt) {
    const v = c.velocity, was = airs[i];
    if (!c.alive || c.drive?.sky) { airs[i] = 0; falls[i] = 0; return; }
    if (!c.onGround) { airs[i] += dt; falls[i] = Math.max(falls[i], -v.y); if (was === 0 && v.y > 1.5) feet(`jump.${firm(soil(c.position))}`, c.position, { gain: 0.5, wobble: 0.06 }, true); return; }
    if (was > 0.18) { const k = Math.min(1, falls[i] / 11); feet(`land.${firm(soil(c.position))}`, c.position, { gain: 0.4 + 0.45 * k, rate: 1.12 - 0.27 * k }, true); }
    airs[i] = 0; falls[i] = 0;
  }
  function walkers(dt) {
    const e = camera.matrixWorld.elements, list = characters.list, n = Math.min(list.length, strides.length);
    for (let i = 0; i < n; i++) {
      const c = list[i], v = c.velocity; if (c.brain) leaps(c, i, dt);
      if (!c.alive || !c.brain || !c.onGround) { strides[i] = 0.5; continue; }
      const speed = Math.hypot(v.x, v.z), gait = c.crouching || softStep(speed, c.position.y, isle()) ? 'soft' : 'run';
      if (speed < 0.8) { strides[i] = 0.5; continue; }
      const before = strides[i], after = before + speed * dt / (0.75 + 0.2 * speed); strides[i] = after % 2;
      if (Math.floor(after) === Math.floor(before)) continue;
      const p = c.position, near = Math.hypot(p.x - e[12], p.z - e[14]); if (near > (gait === 'run' ? 30 : SOFT.far) || Math.abs(p.y + 1.6 - e[13]) > (gait === 'run' ? 30 : 1.5)) continue;
      const ground = soil(p), foot = Math.floor(after) % 2 ? 'L' : 'R';
      if (gait === 'run') step(p, ground, gait, foot, true); // passo leve: só quem está a 2 m escuta, baixinho; a 1 m, um pouco mais
      else feet(`step.${ground}.${foot}`, p, { gain: (SOFT.low + (SOFT.high - SOFT.low) * Math.min(Math.max((SOFT.far - near) / (SOFT.far - SOFT.close), 0), 1)) / 2, cutoff: 5000, priority: PRIORITY.normal, wobble: 0.05 }, true);
    }
  }
  on('jump', ({ position, surface }) => { ground = known(surface); feet(`jump.${ground}`, position, { gain: 0.24, wobble: 0.06, priority: PRIORITY.step }); });
  on('land', ({ position, surface, impact = 0.3 }) => {
    ground = known(surface); const k = Math.min(1, Math.max(0, impact));
    feet(`land.${ground}`, position, { gain: 0.22 + 0.5 * k, rate: 1.12 - 0.27 * k });
  });

  let session = false, overlay = false; // session: partida em andamento; overlay: compra ou chat abertos por cima do jogo
  function open(value) {
    playing = value;
    if (!value) { stopAll(); stopAir(); tidy(true); }
    clearDeaf();
    if (!ctx) return;
    takeBack();
    const t = ctx.currentTime;
    for (const g of [master.world.gain, master.guns.gain, master.bots.gain, master.back.gain, master.feedback.gain]) { g.cancelScheduledValues(t); g.setTargetAtTime(value ? 1 : 0, t, value ? 0.004 : 0.015); }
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

  // Cada tipo de botão tem o som dele; botões vizinhos do mesmo tipo soam em notas diferentes.
  const buttons = context ? null : listenButtons((name, rate) => play(name, { group: 'ui', gain: 0.9, rate, wobble: 0, tag: 'button' }), () => { boot(); if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); });
  on('button', ({ el, click }) => buttons?.touch(el, click)); // loja e fim de partida: o mouse está preso e o cursor é do jogo
  if (context) boot();
  let tick = -1;
  const api = {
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
    /** Para a trilha do Battle Royale: o contexto e a saída que passa por fora do abafamento. */
    /** Som de arquivo próprio (a voz da vitória nuclear), baixado só quando o modo precisa. */
    async fetch(name, url) { if (!ctx || bank.has(name)) return; bank.set(name, { buffers: [], last: -1 }); try { bank.get(name).buffers.push(await ctx.decodeAudioData(await (await fetch(base + url)).arrayBuffer())); } catch { bank.delete(name); } },
    ready: (name) => !!bank.get(name)?.buffers.length,
    setAmbient(v) { v = Math.min(1, Math.max(0, Number(v) || 0)); if (v === airLevel) return; airLevel = v; if (airSources) master.air.gain.setTargetAtTime(airGain(airReal), ctx.currentTime, 0.1); },
    get deck() { return live() && !context ? { ctx, out: master.ui, playing } : null; },
    update(dt) { if (loops.size) tidy(false); if (characters && playing && live() && arena()) walkers(dt); },
    stats: () => ({ state: ctx ? ctx.state : 'locked', ready: [...bank.values()].filter((s) => s.buffers.length).length, total: bank.size, supply, heard, playing, deaf: !!ctx && deafEnd > ctx.currentTime, voices: ctx ? voices.filter((v) => v.end > ctx.currentTime).length : 0 }),
  };
  return api;
}
