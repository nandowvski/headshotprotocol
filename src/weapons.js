// Lógica das armas: máquina de estados, munição, espalhamento, recuo, tiro, faca e arremesso de granada. Não cria nenhum modelo 3D.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { EXTRAS } from './economy.js';
import { BALLISTICS, HOW, MAX_RANGE, createShot, friendly, pierced, shotDamage } from './ballistics.js';

const DEG = Math.PI / 180;
const KITS = Object.keys(CONFIG.slots); // slots que se compra
const SLOTS = [...KITS, 'bomb']; // teclas 1 em diante e ordem da roda do mouse; a C4 só existe no Destruição
const PICK = { reach: 0.95, use: 1.9 }; // m: andar por cima pega; com E, troca
const NADES = ['he', 'flash', 'smoke']; // ordem em que a tecla 4 troca
const DIRECT = { slot1: 'primary', slot2: 'pistol', slot3: 'knife', slot5: 'flash', slot6: 'bomb', slot7: 'smoke' };
const CLICK_BUFFER = 0.1; // clique dado um pouco antes da hora ainda vale
const KNIFE_BUFFER = 0.18;
const SCOPED_AT = 0.85;

// Desenho fixo do spray: [subida, lado] por tiro, em graus, multiplicado por CONFIG.recoil. Lado positivo = esquerda.
const PATTERNS = {
  // AK: sobe forte, puxa para a esquerda, varre para a direita e volta.
  ak47: [
    [0.26, 0], [0.36, -0.03], [0.44, 0.04], [0.48, 0.03], [0.5, -0.06], [0.5, -0.1], [0.47, -0.12], [0.43, -0.05], [0.38, 0.12], [0.32, 0.26],
    [0.27, 0.34], [0.23, 0.36], [0.21, 0.3], [0.2, 0.2], [0.21, 0.06], [0.22, -0.14], [0.2, -0.3], [0.18, -0.38], [0.17, -0.42], [0.17, -0.38],
    [0.18, -0.3], [0.19, -0.16], [0.2, 0.02], [0.19, 0.18], [0.18, 0.28], [0.17, 0.32], [0.17, 0.3], [0.17, 0.22], [0.17, 0.1], [0.17, 0],
  ],
  // M4: mais dócil; leve para a direita e depois balanço largo para a esquerda.
  m4: [
    [0.22, 0], [0.32, 0.02], [0.38, -0.03], [0.42, -0.06], [0.43, -0.1], [0.42, -0.14], [0.39, -0.16], [0.35, -0.14], [0.31, -0.06], [0.28, 0.06],
    [0.25, 0.18], [0.23, 0.26], [0.21, 0.3], [0.2, 0.32], [0.19, 0.28], [0.19, 0.2], [0.2, 0.08], [0.2, -0.06], [0.19, -0.18], [0.18, -0.26],
    [0.17, -0.3], [0.17, -0.28], [0.17, -0.2], [0.18, -0.08], [0.18, 0.06], [0.17, 0.16], [0.16, 0.22], [0.16, 0.2], [0.16, 0.12], [0.16, 0.02],
  ],
  // Parafal: menos coice que antes, ainda em ziguezague; depois do 12º tiro varre largo para os dois lados.
  parafal: [
    [0.34, 0], [0.42, 0.06], [0.46, -0.08], [0.48, 0.05], [0.47, -0.12], [0.44, -0.16], [0.4, -0.1], [0.35, 0.12], [0.31, 0.24], [0.28, 0.28],
    [0.26, 0.22], [0.25, 0.04], [0.24, -0.18], [0.23, -0.3], [0.22, -0.32], [0.21, -0.2], [0.21, 0.02], [0.21, 0.22], [0.2, 0.32], [0.19, 0.3],
    [0.19, 0.16], [0.19, -0.04], [0.19, -0.22], [0.18, -0.3], [0.18, -0.28], [0.18, -0.14], [0.18, 0.06], [0.17, 0.2], [0.17, 0.24], [0.17, 0.12],
  ],
  // Galil: tão difícil quanto a Parafal, com o desenho virado para o outro lado e uma varrida longa no fim do pente de 35.
  galil: [
    [0.33, 0], [0.41, -0.05], [0.46, 0.07], [0.49, 0.09], [0.48, 0.14], [0.44, 0.13], [0.39, 0.03], [0.35, -0.14], [0.31, -0.25], [0.28, -0.3],
    [0.26, -0.26], [0.25, -0.1], [0.24, 0.12], [0.23, 0.27], [0.22, 0.33], [0.21, 0.27], [0.21, 0.08], [0.2, -0.14], [0.2, -0.28], [0.19, -0.33],
    [0.19, -0.27], [0.19, -0.1], [0.18, 0.1], [0.18, 0.25], [0.18, 0.31], [0.18, 0.26], [0.18, 0.12], [0.17, -0.06], [0.17, -0.2], [0.17, -0.28],
    [0.17, -0.28], [0.17, -0.18], [0.17, -0.02], [0.17, 0.12], [0.17, 0.16],
  ],
  // SG 553: sobe firme e deriva para a direita; os primeiros dez tiros são os mais retos dos rifles do TR.
  sg553: [
    [0.25, 0], [0.34, 0.02], [0.41, 0.03], [0.45, 0.05], [0.46, 0.06], [0.45, 0.08], [0.42, 0.11], [0.38, 0.15], [0.33, 0.21], [0.29, 0.27],
    [0.26, 0.3], [0.24, 0.27], [0.22, 0.17], [0.21, 0.02], [0.21, -0.15], [0.2, -0.28], [0.19, -0.35], [0.18, -0.36], [0.18, -0.3], [0.18, -0.18],
    [0.18, -0.02], [0.18, 0.14], [0.18, 0.25], [0.17, 0.3], [0.17, 0.28], [0.17, 0.2], [0.17, 0.08], [0.16, -0.06], [0.16, -0.14], [0.16, -0.08],
  ],
  // AUG: a mais mansa das de luneta; balanço curto e regular.
  aug: [
    [0.21, 0], [0.31, -0.02], [0.38, -0.02], [0.42, 0.03], [0.43, 0.07], [0.41, 0.11], [0.38, 0.14], [0.34, 0.12], [0.3, 0.04], [0.27, -0.08],
    [0.25, -0.19], [0.23, -0.26], [0.21, -0.29], [0.2, -0.27], [0.19, -0.18], [0.19, -0.04], [0.19, 0.11], [0.19, 0.22], [0.18, 0.28], [0.17, 0.28],
    [0.17, 0.21], [0.17, 0.09], [0.17, -0.05], [0.17, -0.16], [0.17, -0.22], [0.16, -0.21], [0.16, -0.13], [0.16, -0.01], [0.16, 0.08], [0.16, 0.03],
  ],
  // Submetralhadoras: coice pequeno por tiro, mas a cadência abre o spray e joga a arma de um lado para o outro.
  mac10: [
    [0.3, 0], [0.38, 0.08], [0.44, -0.1], [0.47, -0.16], [0.46, -0.24], [0.43, -0.2], [0.39, 0.04], [0.35, 0.28], [0.32, 0.42], [0.3, 0.46],
    [0.28, 0.38], [0.27, 0.14], [0.26, -0.18], [0.25, -0.42], [0.25, -0.52], [0.24, -0.48], [0.24, -0.28], [0.24, 0.04], [0.23, 0.34], [0.23, 0.5],
    [0.23, 0.52], [0.22, 0.36], [0.22, 0.06], [0.22, -0.26], [0.22, -0.46], [0.22, -0.48], [0.22, -0.3], [0.22, 0], [0.21, 0.26], [0.21, 0.3],
  ],
  mp8: [
    [0.28, 0], [0.36, -0.06], [0.42, 0.06], [0.45, 0.13], [0.44, 0.2], [0.41, 0.19], [0.37, 0.04], [0.33, -0.18], [0.3, -0.33], [0.28, -0.38],
    [0.27, -0.34], [0.26, -0.18], [0.25, 0.08], [0.24, 0.31], [0.23, 0.42], [0.23, 0.42], [0.23, 0.28], [0.22, 0.04], [0.22, -0.22], [0.22, -0.38],
    [0.21, -0.42], [0.21, -0.32], [0.21, -0.1], [0.21, 0.16], [0.21, 0.34], [0.2, 0.38], [0.2, 0.26], [0.2, 0.04], [0.2, -0.16], [0.2, -0.2],
  ],
};
const KICK_SIDE = [0.1, -0.13, 0.05, -0.06, 0.14, -0.1]; // desvio lateral dos tiros únicos (fração da subida)

// Leque da faca em graus [lado, altura]: do centro para fora; o centro sempre tem prioridade.
const KNIFE_FAN = [[0, 0], [4, 0], [-4, 0], [0, 5], [0, -5], [8, 0], [-8, 0], [8, 4], [-8, 4], [8, -4], [-8, -4], [12, 0], [-12, 0]];

const clamp01 = (v) => Math.min(Math.max(v, 0), 1);
const smooth = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

export function createWeapons({ camera, world, characters, player, grenades, input, bus, drops = null, infinite = false }) {
  const env = { world, characters };
  const shot = createShot();
  const right = new THREE.Vector3(), up = new THREE.Vector3(), forward = new THREE.Vector3();

  const loadout = {}; // modelo de cada slot ao começar
  for (const slot of KITS) loadout[slot] = CONFIG.slots[slot][0];
  const recent = [...SLOTS]; // slots, do usado por último ao mais antigo: é o que o Q segue
  let previous = ''; // última arma que não é granada: volta para a mão quando elas acabam
  const ammo = {}, chosen = {}, slotOf = {}, interval = {};
  for (const slot of SLOTS) for (const id of CONFIG.slots[slot] ?? ['c4']) {
    slotOf[id] = slot;
    ammo[id] = { mag: 0, reserve: 0 };
    interval[id] = CONFIG.weapons[id].rpm ? Math.max(60 / CONFIG.weapons[id].rpm, CONFIG.weapons[id].boltTime || 0) : 0;
  }

  const state = {
    id: '', name: '', kind: 'gun', slot: 'primary', category: 'rifle', mag: 0, reserve: 0,
    action: 'idle', progress: 0,
    shotAge: 99, // segundos desde o último tiro
    shotIndex: 0, // quantos tiros já saíram nesta rajada
    ads: 0, scoped: false, light: false, spread: 0, // scoped: luneta aberta (a arma some da tela); light: e é a leve, com retículo próprio em vez da tela de sniper
    throwKind: 'long', infinite,
    owned: chosen, // o que há em cada slot: { primary, pistol, knife, he, flash, bomb } com id ou null
    turn: 0, raise: 0, // inspeção: quantas voltas já deu nesta e o quanto a arma está erguida (0 a 1)
  };
  /** Limites da partida; o treino usa sempre estes. O match muda e devolve com setRules(). */
  // locked: não atira; use: E pega do chão; bomb: pode pegar a C4; nades > 0: quantas de cada granada, compradas
  // pay(id): cobra e devolve '' ou o motivo da recusa (só na partida); shield(arma, parte, dano, quem): desconta o colete de quem levou (no online quem faz isso é o servidor)
  const FREE = { locked: false, use: true, buy: true, bomb: false, nades: 0, pay: null, sell: null, shield: null,
    // Só no Battle Royale: royale liga o modo; toss(id, pente) recebe o que foi solto; damage(id, parte, metros, parte do dano que sobrou); range em metros; punch: soco de mãos vazias.
    royale: false, toss: null, damage: null, ballistics: '', range: 0, punch: false };
  const rules = { ...FREE };
  let resume = ''; // o que estava na mão antes de começar a plantar
  let cfg = null;
  let time = 0, duration = 0; // ação atual
  let cool = 0; // > 0: falta esse tempo para poder atirar; < 0: já está pronta há esse tempo
  let click = 0, altClick = 0, held = 0, altHeld = 0; // cliques guardados e há quanto tempo o gatilho está apertado
  let autoReload = false, scopeClick = { rifle: false, sniper: false }, scopeOn = false; // scopeClick: um clique abre a luneta, outro fecha (por tipo de arma)
  let reaim = false; // atirou de ferrolho: segurar o botão não reabre a luneta
  let dried = false, wantReload = false, struck = false;
  let aim = 0, aiming = false;
  let again = false; // F apertado de novo durante a inspeção
  let heat = 0, moving = 0, airborne = 0;

  // Um objeto por evento, sempre reaproveitado (quem ouve copia o que precisar).
  const evShot = { weapon: '', origin: shot.origin, direction: shot.direction, end: shot.end, hit: null, moving: false };
  const evReload = { weapon: '', phase: '' }, evBolt = { weapon: '', phase: '' }, evAds = { weapon: '', active: false };
  const evOne = { weapon: '' }, evThrow = { weapon: '', kind: '' }, evSwing = { weapon: '', heavy: false };
  const evImpact = { point: null, normal: null, surface: '' };
  const evKnife = { weapon: '', heavy: false, target: '', point: null, normal: null, surface: '' };
  const hitInfo = { by: 'player', weapon: '', part: '', point: null, direction: shot.direction, distance: 0, walls: 0, moving: false, how: 0, shot: 0 }; let bullet = 0; // shot: número da bala, para saber quem morreu com a mesma

  function reloadEvent(phase) { evReload.weapon = state.id; evReload.phase = phase; bus.emit('reload', evReload); }
  function boltEvent(phase) { evBolt.weapon = state.id; evBolt.phase = phase; bus.emit('bolt', evBolt); }
  function setAiming(on) {
    if (aiming === on) return;
    aiming = on;
    evAds.weapon = state.id; evAds.active = on;
    bus.emit('ads', evAds);
  }

  function begin(action, seconds, elapsed = 0) {
    state.action = action;
    duration = seconds; time = elapsed;
    state.progress = seconds > 0 ? clamp01(time / seconds) : 0;
  }
  /** F: olha a arma. Segurando ou apertando de novo, emenda outra volta sem parar. */
  function inspect(late = 0) {
    begin('inspect', cfg.inspect, late);
    again = false;
    evOne.weapon = state.id; bus.emit('inspect', evOne);
  }
  function updateInspect(dt) {
    const spinning = state.action === 'inspect';
    if (input.pressed('inspect') && state.kind !== 'none') { if (state.action === 'idle') { state.turn = 0; inspect(); } else if (spinning) again = true; }
    const up = state.action === 'inspect' && (state.progress < 0.72 || again || input.isDown('inspect'));
    state.raise = clamp01(state.raise + (up ? dt : -dt) / 0.2);
  }
  function finish() {
    const left = time - duration;
    state.action = 'idle'; state.progress = 0; time = 0;
    cool = Math.max(cool, -left);
  }

  /** Coloca a arma na mão, já zerada de qualquer ação anterior. */
  function hold(id) {
    state.fists = rules.punch;
    if (state.action === 'reload') reloadEvent('cancel');
    setAiming(false);
    cfg = CONFIG.weapons[id];
    state.id = id; state.name = cfg.name; state.kind = cfg.kind; state.slot = slotOf[id] ?? 'primary'; state.category = cfg.category;
    state.mag = ammo[id]?.mag ?? 0; state.reserve = ammo[id]?.reserve ?? 0;
    state.action = 'idle'; state.progress = 0; state.shotAge = 99; state.shotIndex = 0;
    state.ads = 0; state.scoped = state.light = false; state.turn = 0; state.raise = 0; again = false;
    time = cool = click = altClick = held = altHeld = heat = aim = 0;
    dried = wantReload = struck = scopeOn = false;
    if (state.kind !== 'none') {
      chosen[state.slot] = id;
      recent.splice(recent.indexOf(state.slot), 1); recent.unshift(state.slot);
      if (state.kind !== 'grenade' && state.kind !== 'bomb') previous = id;
    }
    player.setCategory(weightOf(cfg));
  }

  const weightOf = (w) => w.weight ?? w.category;
  const isNade = (id) => CONFIG.weapons[id].kind === 'grenade';
  /** Tem algo que se possa usar neste slot? */
  const has = (slot) => !!chosen[slot] && !(isNade(chosen[slot]) && ammo[chosen[slot]].mag <= 0);
  const onHand = (slot) => state.kind !== 'none' && state.slot === slot;
  /** O melhor que sobrou, na ordem dos slots; 'none' = mãos vazias. */
  function best() { for (const slot of SLOTS) if (has(slot)) return chosen[slot]; return 'none'; }
  const fallback = () => (previous && chosen[slotOf[previous]] === previous ? previous : best());

  function select(id) {
    if (id === state.id || !slotOf[id] || id === 'none') return;
    evOne.weapon = id;
    if (isNade(id) && ammo[id].mag <= 0) { bus.emit('noGrenade', evOne); return; }
    if (!chosen[slotOf[id]]) return; // slot vazio: só pegando do chão ou comprando
    draw(id);
  }
  function pickSlot(slot) {
    if (onHand(slot)) return;
    if (chosen[slot]) select(chosen[slot]);
    else if (NADES.includes(slot)) { evOne.weapon = slot; bus.emit('noGrenade', evOne); }
  }

  function draw(id) {
    hold(id);
    if (id === 'none') return;
    begin('equip', cfg.equip);
    evOne.weapon = id;
    bus.emit('equip', evOne);
  }

  let nadeHeld = 0;
  function readSelection(dt) {
    if (state.action === 'plant') return;
    let slot = null;
    for (const key in DIRECT) if (input.pressed(key) && (!rules.royale || key < 'slot4')) slot = DIRECT[key];
    if (rules.royale && slot && !chosen[slot]) { if (slot === 'knife' && state.kind !== 'none' && state.action !== 'throw') draw('none'); return; } // sem faca, a tecla 3 guarda a arma e levanta os punhos
    let turn = input.pressed(rules.royale ? 'nade' : 'slot4');
    if (rules.royale) { nadeHeld = !turn && input.isDown('nade') ? nadeHeld + dt : 0; if (nadeHeld > 0.7 && state.kind === 'grenade') { turn = true; nadeHeld = 0; } } // Battle Royale: segurar a tecla também vai passando
    if (turn) { // 4: a primeira granada que tiver; de novo, a próxima
      const i = NADES.findIndex(onHand); slot = NADES[0];
      for (let n = 1; n <= NADES.length; n++) { const s = NADES[(i + n) % NADES.length]; if (has(s)) { slot = s; break; } }
    }
    if (slot === 'flash' && has('bomb') && (onHand('flash') || !has('flash'))) slot = 'bomb'; // 5 de novo: C4
    if (!slot) {
      const step = (input.pressed('wheelDown') ? 1 : 0) - (input.pressed('wheelUp') ? 1 : 0);
      if (step) {
        let i = state.kind === 'none' ? (step > 0 ? -1 : 0) : SLOTS.indexOf(state.slot);
        for (let n = 0; n < SLOTS.length && !slot; n++) { i = (i + step + SLOTS.length) % SLOTS.length; if (has(SLOTS[i])) slot = SLOTS[i]; } // a roda pula slot vazio e granada que acabou
      }
    }
    if (slot) { pickSlot(slot); return; }
    // Q: volta para a arma anterior, e Q de novo retorna. Granada que acabou é pulada.
    if (input.pressed('last')) {
      const slot = recent.find((s) => !onHand(s) && has(s));
      if (slot) select(chosen[slot]);
    }
  }

  function advance(dt) {
    cool -= dt;
    state.shotAge += dt;
    if (state.action === 'idle' || state.action === 'plant') return; // no plantio quem marca o tempo é o match
    if (state.action === 'hold') { if (!input.isDown(throwButton())) release(); return; }
    const before = time;
    time += dt;
    const passed = (at) => before < at * duration && time >= at * duration;
    switch (state.action) {
      case 'reload':
        if (passed(cfg.phases.magout)) reloadEvent('magout');
        if (passed(cfg.phases.magin)) {
          const a = ammo[state.id], n = Math.min(cfg.mag - a.mag, a.reserve);
          a.mag += n; if (!infinite) a.reserve -= n;
          state.mag = a.mag; state.reserve = a.reserve;
          reloadEvent('magin');
        }
        if (passed(cfg.phases.bolt)) reloadEvent('bolt');
        break;
      case 'bolt':
        if (passed(cfg.boltPhases.open)) boltEvent('open');
        if (passed(cfg.boltPhases.close)) boltEvent('close');
        break;
      case 'throw':
        if (passed(cfg.releaseAt)) launch();
        break;
      case 'quick': case 'heavy':
        if (!struck && time >= cfg[state.action].hitAt * duration) { struck = true; strike(state.action === 'heavy'); }
        break;
    }
    if (time >= duration) {
      const was = state.action;
      if (was === 'inspect' && (again || input.isDown('inspect'))) { state.turn++; inspect(Math.min(time - duration, duration * 0.5)); return; }
      finish();
      if (was === 'reload') reloadEvent('end');
      else if (was === 'pull') { if (input.isDown(throwButton())) { state.action = 'hold'; state.progress = 1; } else release(); }
      else if (was === 'throw') { if (state.mag > 0) draw(state.id); else { chosen[state.slot] = null; draw(fallback()); } }
    } else state.progress = time / duration;
  }

  // ---------- Granada ----------
  const throwButton = () => (state.throwKind === 'long' ? 'fire' : 'alt');
  function pullPin(kind) {
    click = altClick = cool = 0;
    state.throwKind = kind;
    begin('pull', cfg.pull);
    evOne.weapon = state.id; bus.emit('pin', evOne);
  }
  function release() {
    begin('throw', cfg.throwTime);
    evThrow.weapon = state.id; evThrow.kind = state.throwKind; bus.emit('throw', evThrow);
  }
  function launch() {
    if (!infinite) ammo[state.id].mag--;
    state.mag = ammo[state.id].mag;
    readCamera();
    grenades.throwOne(state.id, shot.origin, forward, state.throwKind);
  }

  function tryReload() {
    wantReload = false;
    if (state.kind !== 'gun' || state.mag >= cfg.mag || state.reserve <= 0) return;
    scopeOn = false; // recarregar fecha a luneta
    begin('reload', cfg.reload);
    state.shotIndex = 0;
    click = 0;
    reloadEvent('start');
  }

  function updateAim(dt) {
    const can = state.kind === 'gun' && state.action === 'idle' && !!(cfg.scope || cfg.optic); // botão direito só mira em quem tem luneta: snipers, Galil, Parafal, SG e AUG
    const byClick = (cfg.scope || cfg.optic) && scopeClick[cfg.category];
    if (byClick && input.pressed('alt') && state.action !== 'reload') scopeOn = !scopeOn;
    if (!input.isDown('alt') || input.pressed('alt')) reaim = false;
    setAiming(can && (byClick ? scopeOn : input.isDown('alt') && !reaim));
    if (state.kind === 'gun') {
      const step = dt / cfg.adsTime;
      aim = aiming ? Math.min(aim + step, 1) : Math.max(aim - step, 0);
    } else aim = 0;
    state.ads = smooth(aim);
    const open = !!cfg.scope && state.ads > SCOPED_AT;
    state.scoped = open; state.light = open && !!cfg.light;
    player.setAds(state.ads, state.kind === 'gun' ? cfg.adsFov : 1, open && !cfg.light);
  }

  /** Cone real do próximo tiro: é também o que a mira do HUD mostra. */
  function updateSpread(dt) {
    const p = player.state;
    const runSpeed = CONFIG.weight[weightOf(cfg)].run;
    const target = Math.pow(clamp01((p.speed / runSpeed - 0.1) / 0.9), 1.2);
    moving += (target - moving) * (1 - Math.exp(-dt / (target > moving ? 0.05 : 0.08)));
    airborne += ((p.onGround ? 0 : 1) - airborne) * (1 - Math.exp(-dt / (p.onGround ? 0.09 : 0.03)));
    if (state.kind !== 'gun') { state.spread = 0; heat = 0; return; }
    // No automático o calor só começa a baixar quando a rajada para.
    const wait = cfg.auto ? interval[state.id] * 1.25 : 0;
    const cooling = Math.min(Math.max(state.shotAge - wait, 0), dt);
    if (cooling > 0) heat *= Math.exp(-cooling / (cfg.recoilRecover * 0.45));
    if (state.shotAge > cfg.recoilRecover && state.shotAge > interval[state.id] * 1.25) state.shotIndex = 0;
    // A sniper só fica precisa com a luneta aberta de verdade. A luneta leve é mira de rifle.
    const sniper = cfg.scope && !cfg.light, focus = sniper ? clamp01((state.ads - 0.7) / 0.3) : state.ads;
    // Parado ou agachado a bala sai exatamente no centro da mira, até na rajada (o recuo continua mexendo a mira); só o movimento e o pulo espalham.
    // A sniper sem luneta é a exceção.
    const low = clamp01(p.crouch) * (1 - airborne), exact = low * (sniper ? focus : 1);
    const stir = sniper ? 1 : clamp01(Math.max(moving * 5, airborne)); // 0 parado
    const cone = (lerp(cfg.spreadHip, cfg.spreadAds, focus) + heat * lerp(1, 0.45, focus)) * (1 - exact) * lerp(1, stir, sniper ? focus : 1)
      + cfg.spreadMove * moving * lerp(1, 0.6, focus) * lerp(1, 0.35, low)
      + cfg.spreadAir * airborne;
    state.spread = cone < (sniper && focus < 1 ? 1e-4 : 8e-4) ? 0 : cone; // resto da freada não conta
  }

  function readCamera() {
    shot.origin.copy(camera.position);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
  }
  /** Direção a partir do centro da mira, desviada em tangentes (x para a direita, y para cima). */
  function aimAt(x, y) { shot.direction.copy(forward).addScaledVector(right, x).addScaledVector(up, y).normalize(); }

  function fire(late) {
    const id = state.id;
    ammo[id].mag--;
    state.mag = ammo[id].mag;
    cool = interval[id] - late;
    state.shotAge = late;
    state.shotIndex++;
    readCamera();
    for (let i = 0; i < cfg.pellets; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.tan(state.spread) * Math.sqrt(Math.random()); // uniforme no disco
      aimAt(Math.cos(a) * r, Math.sin(a) * r);
      fly(id, i === 0);
    }
    // Coice depois do tiro: a bala sai exatamente onde a mira estava.
    const pattern = PATTERNS[id];
    if (pattern) {
      const k = pattern[Math.min(state.shotIndex, pattern.length) - 1];
      player.addRecoil(k[0] * cfg.recoil * DEG, k[1] * cfg.recoil * DEG, cfg.recoilRecover);
    } else {
      const side = KICK_SIDE[state.mag % KICK_SIDE.length];
      player.addRecoil(cfg.recoil * DEG, cfg.recoil * side * DEG, cfg.recoilRecover);
    }
    heat += cfg.spreadPerShot * Math.max(1 - heat / cfg.spreadMax, 0);
    if (cfg.boltTime) { scopeOn = false; reaim = true; begin('bolt', cfg.boltTime, late); } // a luneta fecha no tiro e só abre com outro clique
  }

  /** Uma bala até o fim: vara obstáculos perdendo dano e atravessa a cabeça de quem ela mata. */
  function fly(id, first) {
    const p = player.state;
    evShot.moving = !p.onGround || p.speed > CONFIG.moving.speed;
    const pace = evShot.moving ? CONFIG.moving.factor : 1; // em movimento, 25% menos dano
    let left = 1, gone = 0, walls = 0, inside = 0, corner = true; // dano que sobra, metros já percorridos até shot.origin, obstáculos varados, metros por dentro deles, se varou só perto de bordas
    const range = rules.range || MAX_RANGE; shot.travel = 0; shot.passed.clear(); hitInfo.shot = ++bullet;
    for (;;) {
      BALLISTICS[rules.ballistics || cfg.ballistics](env, shot, range - gone, cfg); gone += shot.travel;
      if (first) { evShot.weapon = id; evShot.hit = shot.hit; bus.emit('shot', evShot); first = false; }
      if (shot.hit === 'character') {
        const b = shot.body;
        b.distance += gone;
        // Deagle e AWP: na cabeça o movimento não tira nada, e varar bem no canto também não. Pelo meio, tira.
        const sure = cfg.headAlways && b.part === 'head', k = sure ? 1 : pace, rest = sure && corner && inside <= CONFIG.pierce.reach ? 1 : left;
        const killed = hurt(b, rules.damage ? rules.damage(id, b.part, b.distance, left * (b.part === 'head' ? 1 : pace)) : shotDamage(cfg, b.part, b.distance, rest * k), walls, k < 1);
        // Cabeça de quem morreu não segura a bala: ela segue e pega quem está atrás (morto já não conta na próxima busca).
        // De sniper, o corpo inteiro: mata quem está na frente e quem está atrás com o mesmo dano.
        if (killed && (b.part === 'head' || cfg.category === 'sniper')) { shot.passed.add(b.character); continue; } // online ele só cai quando o servidor confirma: a bala não pode bater nele de novo
      } else if (shot.hit === 'world') {
        const w = shot.world, at = w.distance;
        mark(w);
        if (cfg.headAlways) corner &&= world.nearEdge(shot.origin, shot.direction, w, CONFIG.pierce.corner);
        // O chão segura; o resto a bala vara e sai do outro lado, se o caminho por dentro for curto o bastante para a arma.
        if (++walls <= CONFIG.pierce.max && world.exit(shot.origin, shot.direction, at, w)) {
          const path = w.distance - at, keep = pierced(cfg, w.surface, path, inside += path);
          if (!keep) break;
          left *= keep;
          gone += w.distance;
          mark(w);
          shot.origin.copy(w.point);
          if (gone < range) continue;
        }
      }
      break;
    }
    shot.origin.copy(camera.position); shot.passed.clear(); hitInfo.shot = 0;
  }
  function mark(w) { evImpact.point = w.point; evImpact.normal = w.normal; evImpact.surface = w.surface; bus.emit('impact', evImpact); }

  function hurt(body, amount, walls = 0, moving = false) {
    hitInfo.weapon = state.id; hitInfo.walls = walls; hitInfo.moving = moving;
    hitInfo.how = (player.state.onGround ? 0 : HOW.air) | (walls ? HOW.wall : 0) | (cfg.category === 'sniper' && !state.scoped ? HOW.noscope : 0);
    if (!rules.royale) amount = friendly(body.character.team, amount);
    if (rules.shield) amount = rules.shield(state.id, body.part, amount, body.character);
    hitInfo.part = body.part; hitInfo.point = body.point; hitInfo.distance = body.distance;
    return characters.damage(body.character, amount, hitInfo);
  }

  function strike(heavy) {
    readCamera();
    evKnife.weapon = state.id; evKnife.heavy = heavy;
    for (let i = 0; i < KNIFE_FAN.length; i++) {
      aimAt(Math.tan(KNIFE_FAN[i][0] * DEG), Math.tan(KNIFE_FAN[i][1] * DEG));
      BALLISTICS.hitscan(env, shot, cfg.reach);
      if (shot.hit !== 'character') continue;
      const b = shot.body, c = b.character;
      const damage = cfg.kind === 'none' && b.part === 'head' ? cfg.quick.head : cfg[heavy ? 'heavy' : 'quick'].damage * (c.isBehind(player.state.position) ? cfg.backMultiplier ?? 1 : 1);
      evKnife.target = 'character'; evKnife.point = b.point; evKnife.normal = b.normal; evKnife.surface = null;
      bus.emit('knifeHit', evKnife);
      hurt(b, damage);
      return;
    }
    aimAt(0, 0);
    if (world.raycast(shot.origin, shot.direction, cfg.reach, shot.world)) {
      evKnife.target = 'world'; evKnife.point = shot.world.point; evKnife.normal = shot.world.normal; evKnife.surface = shot.world.surface;
      bus.emit('knifeHit', evKnife);
    }
  }

  function swing(heavy, late) {
    struck = false;
    click = altClick = cool = 0;
    begin(heavy ? 'heavy' : 'quick', cfg[heavy ? 'heavy' : 'quick'].time, late);
    evSwing.weapon = state.id; evSwing.heavy = heavy;
    bus.emit('swing', evSwing);
  }

  function useTrigger() {
    const firing = input.isDown('fire');
    if (state.action !== 'idle' || cool > 1e-9 || rules.locked || (state.kind === 'none' && !rules.punch) || state.kind === 'bomb') return;
    const ready = Math.max(-cool, 0);
    if (state.kind === 'none') { if (click > 0 || firing) { state.shotIndex++; swing(false, 0); } return; } // cada soco com uma mão
    if (state.kind === 'knife') {
      if (altClick > 0 || input.isDown('alt')) swing(true, Math.min(ready, altClick > 0 ? KNIFE_BUFFER - altClick : altHeld));
      else if (click > 0 || firing) swing(false, Math.min(ready, click > 0 ? KNIFE_BUFFER - click : held));
      return;
    }
    if (state.kind === 'grenade') {
      if (state.mag <= 0) return;
      if (click > 0 || firing) pullPin('long'); else if (altClick > 0 || input.isDown('alt')) pullPin('short');
      return;
    }
    const auto = cfg.auto && firing;
    if (click <= 0 && !auto) return;
    if (state.mag <= 0) {
      click = 0;
      if (!dried) { dried = true; evOne.weapon = state.id; bus.emit('dryfire', evOne); }
      return;
    }
    // Sobra de tempo: se já queria atirar quando a arma ficou pronta, o próximo tiro não perde cadência.
    const wanted = Math.max(auto ? held : 0, click > 0 ? CLICK_BUFFER - click : 0);
    click = 0;
    fire(Math.min(ready, wanted));
  }

  function update(dt) {
    if (rules.royale && ammo[state.id]) state.reserve = ammo[state.id].reserve;
    if (input.pressed('drop')) drop();
    if (drops) collect();
    advance(dt);
    click = Math.max(click - dt, 0);
    altClick = Math.max(altClick - dt, 0);
    held = input.isDown('fire') ? held + dt : 0;
    altHeld = input.isDown('alt') ? altHeld + dt : 0;
    readSelection(dt);
    const buffer = state.kind === 'knife' ? KNIFE_BUFFER : CLICK_BUFFER;
    if (input.pressed('fire')) { click = buffer; held = 0; dried = false; }
    if (input.pressed('alt')) { altClick = buffer; altHeld = 0; }
    if (autoReload && state.kind === 'gun' && state.mag <= 0 && state.reserve > 0 && (state.action === 'idle' || state.action === 'inspect') && cool <= 0) wantReload = true;
    if (input.pressed('reload')) wantReload = state.action !== 'reload';
    if (wantReload && state.action === 'idle') tryReload(); // R durante o ferrolho ou a troca vale assim que terminar
    // Atirar, mirar ou recarregar corta a inspeção na hora: ela nunca atrapalha o combate.
    if (state.action === 'inspect' && (click > 0 || altClick > 0 || input.isDown('fire') || input.isDown('alt') || wantReload)) { state.action = 'idle'; state.progress = time = 0; if (wantReload) tryReload(); }
    updateInspect(dt);
    updateAim(dt);
    updateSpread(dt);
    useTrigger();
  }

  // ---------- Soltar, pegar e inventário ----------
  const evWhere = new THREE.Vector3(), push = new THREE.Vector3();
  const spare = { mag: 0, reserve: 0 };
  const most = (id) => rules.nades?.[id] ?? (rules.nades || CONFIG.weapons[id].count);
  const emptyFor = (it) => slotOf[it.id] && (!has(slotOf[it.id]) || (isNade(it.id) && !!rules.nades && ammo[it.id].mag < most(it.id))) && (it.id !== 'c4' || rules.bomb);
  const swapFor = (it) => it.id !== 'c4' && !isNade(it.id) && !!chosen[slotOf[it.id]];

  function launchItem(id, speed, lift, mag = ammo[id].mag, reserve = ammo[id].reserve, gift = false) {
    if (rules.toss) { rules.toss(id, mag); return; }
    readCamera();
    evWhere.copy(shot.origin); evWhere.y -= 0.22;
    push.copy(forward).multiplyScalar(speed); push.y += lift;
    if (player.state.velocity) push.addScaledVector(player.state.velocity, 0.6);
    spare.mag = mag; spare.reserve = reserve; spare.gift = gift;
    const it = drops?.spawn(id, evWhere, push, spare); spare.gift = false;
    if (it) it.gift = gift; // presente: não volta sozinho para quem jogou, só com E
  }
  /** Tira o item do slot sem deixar nada no chão. Se estava na mão, passa para o próximo. */
  function clearSlot(slot) {
    if (!chosen[slot]) return;
    const held = onHand(slot), back = resume;
    chosen[slot] = null;
    if (previous && slotOf[previous] === slot) previous = '';
    if (held) { resume = ''; draw(back && chosen[slotOf[back]] === back && has(slotOf[back]) ? back : fallback()); }
  }
  /** G: joga no chão o que está na mão, com a munição que tiver. Devolve o id, ou null se não deu. */
  function drop() {
    const id = state.id, slot = state.slot;
    if (state.kind === 'none' || player.state.alive === false) return null;
    if (state.action === 'throw' || (state.kind === 'grenade' && state.mag <= 0)) return null; // a granada já está saindo da mão
    resume = '';
    if (isNade(id) && rules.nades && state.mag > 1) { launchItem(id, 4.2, 1.5, 1); state.mag = --ammo[id].mag; draw(id); return id; } // tem mais de uma: larga uma só
    launchItem(id, 4.2, 1.5);
    chosen[slot] = null;
    if (previous === id) previous = '';
    draw(best());
    return id;
  }
  /** Pega: entra no slot com a munição dada (cheia, se faltar). Vai para a mão se ela estava vazia ou se trocou a arma que segurava. */
  function give(id, load) {
    const slot = slotOf[id];
    if (!slot) return;
    const was = onHand(slot);
    if (isNade(id) && has(slot) && rules.nades) ammo[id].mag += load?.mag ?? 1; else if (load) { ammo[id].mag = load.mag; ammo[id].reserve = load.reserve; } else fill(id);
    chosen[slot] = id;
    if (state.id === id) { state.mag = ammo[id].mag; state.reserve = ammo[id].reserve; return; }
    if (was || (state.kind === 'none' && !(rules.royale && isNade(id)))) draw(id); // no Battle Royale a granada achada não vai sozinha para a mão vazia
  }
  function collect() {
    if (player.state.alive === false || state.action === 'plant') return;
    const at = player.state.position;
    let it = drops.nearest(at, PICK.reach, (q) => !q.gift && emptyFor(q));
    if (it) { take(it); return; }
    if (!rules.use || !input.pressed('use')) return;
    it = drops.nearest(at, PICK.use, emptyFor) ?? drops.nearest(at, PICK.use, swapFor);
    if (!it) return;
    const slot = slotOf[it.id], old = chosen[slot];
    if (old && has(slot)) { launchItem(old, 2.2, 1.2); chosen[slot] = null; if (previous === old) previous = ''; }
    const id = it.id;
    take(it);
    if (state.id !== id || old === id) draw(id); // trocou: já vem para a mão
  }
  function take(it) {
    spare.mag = it.mag; spare.reserve = it.reserve;
    const id = it.id;
    drops.take(it, 'player');
    give(id, spare);
  }
  /** Morreu: larga a principal (ou a pistola, se só tinha ela) e a C4 e fica de mãos vazias. */
  function die() {
    for (const slot of [chosen.primary ? 'primary' : 'pistol', 'bomb']) if (chosen[slot]) launchItem(chosen[slot], 1.2, 1.5);
    setInventory({});
  }
  /** Começo de rodada: o inventário inteiro { slot: id }, cheio, com a primeira arma na mão. Slot que faltar fica vazio. Sem argumento, vale a escolha do menu. */
  function setInventory(items = loadout) {
    for (const k in before) before[k] = null;
    if (state.action === 'reload') reloadEvent('cancel');
    state.action = 'idle';
    for (const slot of SLOTS) {
      const id = items[slot] ?? null;
      chosen[slot] = id && slotOf[id] === slot ? id : null;
      if (chosen[slot]) { fill(id); if (isNade(id) && items.count?.[id] > 0) ammo[id].mag = items.count[id]; }
    }
    recent.splice(0, recent.length, ...SLOTS);
    previous = resume = '';
    draw(best());
  }
  /** Quem manda no plantio é o match: progress 0 a 1 enquanto segura E, null ao cancelar. Terminou: clearSlot('bomb'). */
  function plant(progress) {
    if (progress === null) {
      if (state.action !== 'plant') return;
      const back = resume; resume = '';
      state.action = 'idle'; state.progress = 0;
      if (back && back !== 'c4' && has(slotOf[back])) draw(back);
      return;
    }
    if (state.action !== 'plant') {
      if (!chosen.bomb) return;
      resume = state.id === 'none' ? '' : state.id;
      if (state.id !== 'c4') hold('c4');
      state.action = 'plant'; state.raise = 0;
    }
    state.progress = clamp01(progress);
  }
  /** Quantas granadas de cada tipo estão com o jogador. */
  function counts() { const n = {}; for (const id of NADES) n[id] = has(id) ? ammo[id].mag : 0; return n; }
  /** Acerta a quantidade com a do servidor. */
  function setCount(id, n) {
    if (!isNade(id) || (state.id === id && state.action === 'throw')) return;
    if (n <= 0) { clearSlot(slotOf[id]); return; }
    if (!chosen[slotOf[id]]) { give(id, { mag: n, reserve: 0 }); return; }
    ammo[id].mag = n; if (state.id === id) state.mag = n;
  }
  function setInfinite(on) { infinite = state.infinite = !!on; }
  /** Sem argumento, volta ao livre do treino. Pode mudar só uma parte. */
  function setRules(part) { Object.assign(rules, part ?? FREE); }

  function fill(id) {
    const w = CONFIG.weapons[id];
    ammo[id].mag = w.kind === 'grenade' ? (rules.nades ? 1 : w.count) : w.mag ?? 1;
    ammo[id].reserve = w.reserve ?? 0;
  }
  const evNo = { reason: '', id: '' };
  function refuse(id, reason) { evNo.id = id; evNo.reason = reason; bus.emit('noBuy', evNo); return false; }
  /**
   * Compra: a arma vem cheia e já na mão. No treino é de graça e troca a do slot; na partida quem cobra é rules.pay, e a antiga cai no chão.
   * Devolve false se não deu; o motivo sai em noBuy { reason, id }.
   */
  function buy(id, gift = false) {
    const slot = slotOf[id], extra = EXTRAS.includes(id);
    if (gift && !extra && slot !== 'knife') return present(id);
    if (!extra && (!slot || slot === 'bomb')) return false;
    if (!rules.buy || player.state.alive === false || state.action === 'plant') return refuse(id, 'time');
    if (extra && !rules.pay) return refuse(id, 'free'); // colete, capacete e kit só servem na partida
    if (rules.pay) {
      if (slot && !isNade(id) && chosen[slot] === id) return refuse(id, 'have');
      const why = rules.pay(id);
      if (why) return refuse(id, why);
    }
    if (extra) { if (id !== 'kit') { evOne.weapon = id; bus.emit('buy', evOne); } return true; }
    const old = chosen[slot];
    if (!isNade(id)) before[slot] = old !== id ? old : null;
    if (rules.pay && old && old !== id && !isNade(old) && slot !== 'knife') { launchItem(old, 2.2, 1.2); chosen[slot] = null; if (previous === old) previous = ''; }
    if (isNade(id) && rules.nades && has(slot)) ammo[id].mag++; else fill(id);
    chosen[slot] = id;
    if (isNade(id) && state.id === id) state.mag = ammo[id].mag; else draw(id);
    evOne.weapon = id; bus.emit('buy', evOne);
    return true;
  }
  /** Ctrl na loja: paga e joga a arma no chão, para um colega; o que está comigo não muda. */
  function present(id) {
    const cfg = CONFIG.weapons[id];
    if (!slotOf[id] || slotOf[id] === 'bomb') return false;
    if (!rules.buy || player.state.alive === false || state.action === 'plant') return refuse(id, 'time');
    const why = rules.pay?.(id, true); if (why) return refuse(id, why);
    launchItem(id, 4.6, 1.5, cfg.mag && cfg.kind !== 'grenade' ? cfg.mag : 1, cfg.reserve ?? 0, true);
    evOne.weapon = id; bus.emit('buy', evOne);
    return true;
  }
  const before = {}; // slot → o que foi trocado pela última compra
  /** Botão direito na loja: devolve o que foi comprado nesta rodada e ainda não foi usado. */
  function sell(id) {
    const slot = slotOf[id], extra = EXTRAS.includes(id), cfg = CONFIG.weapons[id];
    if (!rules.sell || (!extra && (!slot || slot === 'bomb'))) return false;
    if (!rules.buy || player.state.alive === false || state.action === 'plant') return refuse(id, 'time');
    if (!extra && (chosen[slot] !== id || !has(slot))) return refuse(id, 'sell');
    if (cfg?.kind === 'gun' && (ammo[id].mag < cfg.mag || ammo[id].reserve < cfg.reserve)) return refuse(id, 'used');
    const why = rules.sell(id); if (why) return refuse(id, why);
    if (!extra) {
      if (isNade(id)) setCount(id, ammo[id].mag - 1); else {
        const old = before[slot]; before[slot] = null; clearSlot(slot);
        const it = old && drops?.nearest(player.state.position, 5, (q) => q.id === old); if (it) take(it); // a antiga, que caiu no chão, volta
      }
    }
    evOne.weapon = id; bus.emit('sell', evOne);
    return true;
  }
  function setAutoReload(on) { autoReload = on; }
  function setScopeToggle(rifle, sniper) { if (rifle !== scopeClick.rifle || sniper !== scopeClick.sniper) { scopeClick = { rifle, sniper }; scopeOn = false; } }
  function setLoadout(map) { for (const slot of KITS) if (CONFIG.slots[slot].includes(map[slot])) loadout[slot] = map[slot]; }

  // Battle Royale: os dois primeiros slots levam qualquer arma de fogo, e a reserva é uma só por calibre.
  const homeSlot = { ...slotOf };
  /** Põe a arma num dos slots ('primary' ou 'pistol'), com a munição do pente, no lugar da que estiver lá. */
  function carry(id, slot, mag) {
    clearSlot(slot);
    slotOf[id] = slot; ammo[id].mag = mag; chosen[slot] = id;
    if (state.kind === 'none') draw(id);
  }
  /** pool[calibre] = balas soltas; caliber(id) diz o calibre. */
  function share(pool, caliber) { for (const id in ammo) { const k = caliber(id); if (k) Object.defineProperty(ammo[id], 'reserve', { configurable: true, enumerable: true, get: () => pool[k], set: (v) => { pool[k] = v; } }); } }
  function unshare() { for (const id in ammo) { Object.defineProperty(ammo[id], 'reserve', { configurable: true, enumerable: true, writable: true, value: 0 }); slotOf[id] = homeSlot[id]; } }

  function reset() {
    if (rules.royale) unshare();
    for (const id in ammo) fill(id);
    for (const slot of SLOTS) chosen[slot] = loadout[slot] ?? null;
    moving = airborne = 0;
    previous = resume = '';
    recent.splice(0, recent.length, ...SLOTS);
    hold(chosen.primary);
    player.setAds(0, 1, false);
    updateSpread(0);
  }
  reset();

  return {
    state, loadout, update, reset, select, buy, sell, setLoadout, setAutoReload, setScopeToggle,
    ammo, carry, share, drop, give, die, plant, clearSlot, has, counts, setCount, setInventory, setInfinite, setRules, rules,
    /** Liga os itens do chão (createDrops), quando não vieram na criação. */
    setDrops(d) { drops = d; },
  };
}
