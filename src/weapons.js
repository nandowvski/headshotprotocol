// Lógica das armas: máquina de estados, munição, espalhamento, recuo, tiro, faca e arremesso de granada. Não cria nenhum modelo 3D.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { BALLISTICS, MAX_RANGE, createShot, friendly, pierced, shotDamage } from './ballistics.js';

const DEG = Math.PI / 180;
const SLOTS = Object.keys(CONFIG.slots); // teclas 1 em diante e ordem da roda do mouse
const SLOT_KEYS = SLOTS.map((_, i) => `slot${i + 1}`);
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
  // Parafal: coice grande em cada tiro, em ziguezague.
  parafal: [
    [0.4, 0], [0.48, 0.08], [0.52, -0.1], [0.54, 0.06], [0.52, -0.16], [0.48, -0.2], [0.44, -0.12], [0.38, 0.16], [0.34, 0.3], [0.3, 0.32],
    [0.28, 0.22], [0.27, -0.06], [0.26, -0.28], [0.26, -0.36], [0.25, -0.3], [0.25, -0.1], [0.25, 0.18], [0.24, 0.3], [0.24, 0.24], [0.24, 0.08],
  ],
};
const KICK_SIDE = [0.1, -0.13, 0.05, -0.06, 0.14, -0.1]; // desvio lateral dos tiros únicos (fração da subida)

// Leque da faca em graus [lado, altura]: do centro para fora; o centro sempre tem prioridade.
const KNIFE_FAN = [[0, 0], [4, 0], [-4, 0], [0, 5], [0, -5], [8, 0], [-8, 0], [8, 4], [-8, 4], [8, -4], [-8, -4], [12, 0], [-12, 0]];

const clamp01 = (v) => Math.min(Math.max(v, 0), 1);
const smooth = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

export function createWeapons({ camera, world, characters, player, grenades, input, bus, infinite = false }) {
  const env = { world, characters };
  const shot = createShot();
  const right = new THREE.Vector3(), up = new THREE.Vector3(), forward = new THREE.Vector3();

  const loadout = {}; // modelo de cada slot ao começar
  for (const slot of SLOTS) loadout[slot] = CONFIG.slots[slot][0];
  const recent = [...SLOTS]; // slots, do usado por último ao mais antigo: é o que o Q segue
  let previous = ''; // última arma que não é granada: volta para a mão quando elas acabam
  const ammo = {}, chosen = {}, slotOf = {}, interval = {};
  for (const slot of SLOTS) for (const id of CONFIG.slots[slot]) {
    slotOf[id] = slot;
    ammo[id] = { mag: 0, reserve: 0 };
    interval[id] = CONFIG.weapons[id].rpm ? Math.max(60 / CONFIG.weapons[id].rpm, CONFIG.weapons[id].boltTime || 0) : 0;
  }

  const state = {
    id: '', name: '', kind: 'gun', slot: 'primary', category: 'rifle', mag: 0, reserve: 0,
    action: 'idle', progress: 0,
    shotAge: 99, // segundos desde o último tiro
    shotIndex: 0, // quantos tiros já saíram nesta rajada
    ads: 0, scoped: false, spread: 0,
    throwKind: 'long', infinite,
    turn: 0, raise: 0, // inspeção: quantas voltas já deu nesta e o quanto a arma está erguida (0 a 1)
  };
  let cfg = null;
  let time = 0, duration = 0; // ação atual
  let cool = 0; // > 0: falta esse tempo para poder atirar; < 0: já está pronta há esse tempo
  let click = 0, altClick = 0, held = 0, altHeld = 0; // cliques guardados e há quanto tempo o gatilho está apertado
  let autoReload = false, scopeToggle = false, scopeOn = false; // scopeToggle: um clique abre a luneta, outro fecha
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
  const hitInfo = { part: '', point: null, direction: shot.direction, distance: 0, walls: 0, moving: false };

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
    if (input.pressed('inspect')) { if (state.action === 'idle') { state.turn = 0; inspect(); } else if (spinning) again = true; }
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
    if (state.action === 'reload') reloadEvent('cancel');
    setAiming(false);
    cfg = CONFIG.weapons[id];
    state.id = id; state.name = cfg.name; state.kind = cfg.kind; state.slot = slotOf[id]; state.category = cfg.category;
    state.mag = ammo[id].mag; state.reserve = ammo[id].reserve;
    state.action = 'idle'; state.progress = 0; state.shotAge = 99; state.shotIndex = 0;
    state.ads = 0; state.scoped = false; state.turn = 0; state.raise = 0; again = false;
    time = cool = click = altClick = held = altHeld = heat = aim = 0;
    dried = wantReload = struck = scopeOn = false;
    chosen[state.slot] = id;
    recent.splice(recent.indexOf(state.slot), 1); recent.unshift(state.slot);
    if (state.kind !== 'grenade') previous = id;
    player.setCategory(state.category);
  }

  function select(id) {
    if (id === state.id || !slotOf[id]) return;
    evOne.weapon = id;
    if (CONFIG.weapons[id].kind === 'grenade' && ammo[id].mag <= 0) { bus.emit('noGrenade', evOne); return; }
    draw(id);
  }

  function draw(id) {
    hold(id);
    begin('equip', cfg.equip);
    evOne.weapon = id;
    bus.emit('equip', evOne);
  }

  function readSelection() {
    let slot = null;
    for (let i = 0; i < SLOTS.length; i++) if (input.pressed(SLOT_KEYS[i])) slot = SLOTS[i];
    if (!slot) {
      const step = (input.pressed('wheelDown') ? 1 : 0) - (input.pressed('wheelUp') ? 1 : 0);
      if (step) {
        let i = SLOTS.indexOf(state.slot);
        do { i = (i + step + SLOTS.length) % SLOTS.length; slot = SLOTS[i]; } while (ammo[chosen[slot]].mag <= 0 && CONFIG.weapons[chosen[slot]].kind === 'grenade'); // a roda pula granada que acabou
      }
    }
    if (slot) { if (slot !== state.slot) select(chosen[slot]); return; }
    // Q: volta para a arma anterior, e Q de novo retorna. Granada que acabou é pulada.
    if (input.pressed('last')) {
      const slot = recent.find((s) => s !== state.slot && !(CONFIG.weapons[chosen[s]].kind === 'grenade' && ammo[chosen[s]].mag <= 0));
      if (slot) select(chosen[slot]);
    }
  }

  function advance(dt) {
    cool -= dt;
    state.shotAge += dt;
    if (state.action === 'idle') return;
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
      else if (was === 'throw') { if (state.mag > 0) draw(state.id); else select(previous); }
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
    const can = state.kind === 'gun' && (state.action === 'idle');
    if (scopeToggle && cfg.scope && input.pressed('alt') && state.action !== 'reload') scopeOn = !scopeOn;
    setAiming(can && (scopeToggle && cfg.scope ? scopeOn : input.isDown('alt')));
    if (state.kind === 'gun') {
      const step = dt / cfg.adsTime;
      aim = aiming ? Math.min(aim + step, 1) : Math.max(aim - step, 0);
    } else aim = 0;
    state.ads = smooth(aim);
    state.scoped = !!cfg.scope && state.ads > SCOPED_AT;
    player.setAds(state.ads, state.kind === 'gun' ? cfg.adsFov : 1, state.scoped);
  }

  /** Cone real do próximo tiro: é também o que a mira do HUD mostra. */
  function updateSpread(dt) {
    const p = player.state;
    const runSpeed = CONFIG.weight[state.category].run;
    const target = Math.pow(clamp01((p.speed / runSpeed - 0.1) / 0.9), 1.2);
    moving += (target - moving) * (1 - Math.exp(-dt / (target > moving ? 0.05 : 0.08)));
    airborne += ((p.onGround ? 0 : 1) - airborne) * (1 - Math.exp(-dt / (p.onGround ? 0.09 : 0.03)));
    if (state.kind !== 'gun') { state.spread = 0; heat = 0; return; }
    // No automático o calor só começa a baixar quando a rajada para.
    const wait = cfg.auto ? interval[state.id] * 1.25 : 0;
    const cooling = Math.min(Math.max(state.shotAge - wait, 0), dt);
    if (cooling > 0) heat *= Math.exp(-cooling / (cfg.recoilRecover * 0.45));
    if (state.shotAge > cfg.recoilRecover && state.shotAge > interval[state.id] * 1.25) state.shotIndex = 0;
    // A sniper só fica precisa com a luneta aberta de verdade.
    const focus = cfg.scope ? clamp01((state.ads - 0.7) / 0.3) : state.ads;
    // Agachado no chão a bala sai exatamente no centro da mira, até na rajada (o recuo continua mexendo a mira).
    // A sniper sem luneta é a exceção.
    const low = clamp01(p.crouch) * (1 - airborne), exact = low * (cfg.scope ? focus : 1);
    const cone = (lerp(cfg.spreadHip, cfg.spreadAds, focus) + heat * lerp(1, 0.45, focus)) * (1 - exact)
      + cfg.spreadMove * moving * lerp(1, 0.6, focus) * lerp(1, 0.35, low)
      + cfg.spreadAir * airborne;
    state.spread = cone < 1e-4 ? 0 : cone;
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
    if (cfg.boltTime) begin('bolt', cfg.boltTime, late);
  }

  /** Uma bala até o fim: vara obstáculos perdendo dano e atravessa a cabeça de quem ela mata. */
  function fly(id, first) {
    const p = player.state;
    evShot.moving = !p.onGround || p.speed > CONFIG.moving.speed;
    const pace = evShot.moving ? CONFIG.moving.factor : 1; // em movimento, 25% menos dano
    let left = 1, gone = 0, walls = 0, inside = 0, corner = true; // dano que sobra, metros já percorridos até shot.origin, obstáculos varados, metros por dentro deles, se varou só perto de bordas
    for (;;) {
      BALLISTICS[cfg.ballistics](env, shot, MAX_RANGE - gone);
      if (first) { evShot.weapon = id; evShot.hit = shot.hit; bus.emit('shot', evShot); first = false; }
      if (shot.hit === 'character') {
        const b = shot.body;
        b.distance += gone;
        // Deagle e AWP: na cabeça o movimento não tira nada, e varar bem no canto também não. Pelo meio, tira.
        const sure = cfg.headAlways && b.part === 'head', k = sure ? 1 : pace, rest = sure && corner && inside <= CONFIG.pierce.reach ? 1 : left;
        const killed = hurt(b, shotDamage(cfg, b.part, b.distance, rest * k), walls, k < 1);
        // Cabeça de quem morreu não segura a bala: ela segue e pega quem está atrás (morto já não conta na próxima busca).
        if (killed && b.part === 'head') continue;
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
          if (gone < MAX_RANGE) continue;
        }
      }
      break;
    }
    shot.origin.copy(camera.position);
  }
  function mark(w) { evImpact.point = w.point; evImpact.normal = w.normal; evImpact.surface = w.surface; bus.emit('impact', evImpact); }

  function hurt(body, amount, walls = 0, moving = false) {
    hitInfo.walls = walls; hitInfo.moving = moving;
    amount = friendly(body.character.team, amount);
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
      const damage = cfg[heavy ? 'heavy' : 'quick'].damage * (c.isBehind(player.state.position) ? cfg.backMultiplier : 1);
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
    if (state.action !== 'idle' || cool > 1e-9) return;
    const ready = Math.max(-cool, 0);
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
    advance(dt);
    click = Math.max(click - dt, 0);
    altClick = Math.max(altClick - dt, 0);
    held = input.isDown('fire') ? held + dt : 0;
    altHeld = input.isDown('alt') ? altHeld + dt : 0;
    readSelection();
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

  function fill(id) {
    const w = CONFIG.weapons[id];
    ammo[id].mag = w.kind === 'grenade' ? w.count : w.mag;
    ammo[id].reserve = w.reserve ?? 0;
  }
  /** Compra: vem cheia e já na mão. */
  function buy(id) {
    if (!slotOf[id]) return;
    fill(id);
    draw(id);
    evOne.weapon = id; bus.emit('buy', evOne);
  }
  function setAutoReload(on) { autoReload = on; }
  function setScopeToggle(on) { if (on !== scopeToggle) { scopeToggle = on; scopeOn = false; } }
  function setLoadout(map) { for (const slot of SLOTS) if (CONFIG.slots[slot].includes(map[slot])) loadout[slot] = map[slot]; }

  function reset() {
    for (const id in ammo) fill(id);
    for (const slot of SLOTS) chosen[slot] = loadout[slot];
    moving = airborne = 0;
    recent.splice(0, recent.length, ...SLOTS);
    hold(chosen.primary);
    player.setAds(0, 1, false);
    updateSpread(0);
  }
  reset();

  return { state, update, reset, select, buy, setLoadout, setAutoReload, setScopeToggle };
}
