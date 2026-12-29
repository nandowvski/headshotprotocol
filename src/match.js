// Partida do modo Destruição: rodadas, C4, placar, compra, troca de lado e câmera de quem morreu.
// O treino nem passa por aqui: com active = false, update não faz nada.
//
// Quem segura E chama hold(who, 'plant'|'defuse') a cada quadro; é só um pedido. Quem anda o tempo é update(dt), uma vez por quadro,
// então a ordem entre match e bots não importa e o empate entre desarme e explosão é decidido pelo instante exato, em qualquer FPS.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { EXTRAS, botShop, charge, clampMoney, freezeTime, killReward, refund, refusal, roundPay, shield } from './economy.js';

const M = CONFIG.modes.destruicao;
const NAMES = { ally: ['Carcará', 'Jaguar', 'Sabiá', 'Tatu', 'Guará'], enemy: ['Lobo', 'Víbora', 'Falcão', 'Urso', 'Escorpião'] };
const HEIGHTS = [1.05, 1.6, 0.4]; // pontos do corpo que a explosão precisa enxergar
const SITE_HIGH = 1.7; // m acima do chão do bomb em que ainda dá para plantar (em cima de caixa, sim; no Céu, não)
const EPS = 1e-9;
const other = (side) => (side === 'tr' ? 'ct' : 'tr');

export function createMatch({ bus, world, player, weapons, characters, drops, input, camera, grenades = null, random = Math.random }) {
  const bomb = { state: 'carried', carrier: null, position: new THREE.Vector3(), site: null, left: 0 };
  const state = {
    side: 'tr', phase: 'end', time: 0, round: 0, score: { tr: 0, ct: 0 }, need: M.need, canBuy: false, winner: null, reason: null,
    bomb, action: null, hint: null, watching: null, me: { kills: 0, deaths: 0, assists: 0, teamKills: 0, ping: null },
    overtime: false, pistol: false, expelled: false, penalty: 0, // penalty: s que o jogador ainda fica parado por matar aliado
    money: 0, kit: false, vest: 0, helmet: false, given: { he: 0, flash: 0, smoke: 0 }, prices: M.prices, buy: { phase: 'closed', left: 0 }, // given: granadas que já teve nesta rodada
    online: false, waiting: '', selfName: '',
  };
  let active = false;
  const losses = { tr: 0, ct: 0 }; // derrotas seguidas de cada lado
  const dealt = new Map(); // vítima -> Map(quem -> dano nesta rodada), para a assistência
  let tick = 0, deadFor = 0, tail = 0; // tail: quanto a C4 ainda conta depois de a rodada acabar
  let planter = null; // quem plantou
  const action = { kind: '', who: null, progress: 0, time: 0 }; // o objeto que aparece em state.action
  let spent = 0; // segundos já feitos da ação atual
  const start0 = new THREE.Vector3(); // onde a ação começou
  let asked = null, askedKind = ''; // pedido deste quadro de quem está fazendo a ação
  let nextWho = null, nextKind = ''; // pedido de quem ainda não começou
  let camFixed = false, owed = 0; // owed: punição a cumprir na próxima rodada
  const camPos = new THREE.Vector3(), camRot = new THREE.Euler(0, 0, 0, 'YXZ'), aim = new THREE.Vector3(), dir = new THREE.Vector3(), eye = new THREE.Vector3(), spot = new THREE.Vector3(), push = new THREE.Vector3();
  let camYaw = 0, camPitch = 0;
  const ray = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), surface: '' };
  const hurt = { by: null, part: 'torso', weapon: 'c4', blast: true, point: new THREE.Vector3(), direction: new THREE.Vector3(), distance: 0 };
  const evTick = { position: bomb.position, left: 0 }, evAt = { position: bomb.position };
  const evKill = { killer: null, victim: null, weapon: '', head: false, part: '', how: 0, blast: false };

  // ---------- Quem é quem ----------
  const isPlayer = (who) => who === 'player';
  const alive = (who) => (isPlayer(who) ? player.state.alive : !!who?.alive);
  const sideOf = (who) => (isPlayer(who) ? state.side : who.side);
  const placeOf = (who) => (isPlayer(who) ? player.state.position : who.position);
  const grounded = (who) => (isPlayer(who) ? player.state.onGround : who.onGround !== false);
  function living(side) {
    let n = state.side === side && player.state.alive ? 1 : 0;
    for (const c of characters.list) if (c.alive && c.side === side) n++;
    return n;
  }
  const fighting = () => state.phase === 'live' || state.phase === 'planted';

  // ---------- Montar e desmontar ----------
  function spotsFor(side) {
    const list = [], mine = world.info.spawns[side], theirs = world.info.spawns[other(side)];
    const add = (team, s, p, i) => list.push({ team, side: s, name: NAMES[team][i], position: new THREE.Vector3(p.x, p.y, p.z), yaw: p.yaw, brain: true, weapon: M.start[s] });
    for (let i = 0; i < 4; i++) add('ally', side, mine[i + 1], i);
    for (let i = 0; i < 5; i++) add('enemy', other(side), theirs[i], i);
    return list;
  }
  /** Entra os 10 na partida. Também serve para trocar de lado (o placar de cada um continua). */
  function cast() {
    const kept = characters.list.length === 9 && state.round > 0 ? characters.list.map((c) => [c.kills, c.deaths, c.assists]) : null;
    characters.load(spotsFor(state.side));
    characters.setXray?.(true);
    characters.list.forEach((c, i) => {
      Object.assign(c, { assists: 0, ping: null, money: 0, vest: 0, helmet: false, kit: false, given: { he: 0, flash: 0, smoke: 0 }, guns: { primary: null, pistol: M.start[c.side] } });
      if (kept) [c.kills, c.deaths, c.assists] = kept[i];
    });
  }

  /** Começa do zero, também no meio de outra partida. side: 'tr' ou 'ct'; map: uma chave de M.maps. */
  function start(side = 'tr', map = M.map) {
    if (active) clear();
    world.load?.(map in M.maps ? map : M.map);
    active = true;
    state.side = side === 'ct' ? 'ct' : 'tr';
    state.round = 0; state.score.tr = state.score.ct = 0; state.me.kills = state.me.deaths = state.me.assists = state.me.teamKills = 0;
    state.need = M.need; state.overtime = state.expelled = false; strip(state); state.penalty = owed = 0; state.pistol = M.pistolRounds.includes(1);
    weapons.setInfinite(false);
    grenades?.setMode?.({ ...M.grenades, shield }); player.setGear?.(state);
    cast(); allMoney(M.money.start);
    api.onLoad?.(); // ganchos de quem precisa do mapa e dos personagens prontos (bots.load)
    startRound();
  }
  /** Sai da partida em qualquer momento e devolve mapa, personagens e regras do treino. */
  function stop() {
    if (!active) return;
    clear();
    active = false;
    state.phase = 'end'; strip(state); state.money = 0; player.setGear?.(null);
    weapons.setRules(); weapons.setInfinite(CONFIG.training.infinite);
    grenades?.setMode?.(null);
    player.setFrozen(false);
    characters.setXray?.(false);
    world.load?.('treino');
    characters.load(world.bots);
    player.reset(); weapons.reset();
  }
  /** Solta tudo que estava em andamento. */
  function clear() {
    cancel();
    asked = nextWho = null; state.hint = null; state.watching = null; state.winner = state.reason = null;
    planter = null; camFixed = false; deadFor = tail = 0; closeShop(); dealt.clear();
    bomb.state = 'carried'; bomb.carrier = null; bomb.site = null; bomb.left = 0;
    weapons.clearSlot('bomb'); drops.reset(); grenades?.reset();
  }

  // ---------- Rodada ----------
  function startRound() {
    // Quem sobrevive guarda tudo; quem morreu volta com a pistola do lado.
    const had = state.round > 0 && player.state.alive ? { ...weapons.state.owned, count: weapons.counts?.() } : null;
    if (!had) strip(state);
    for (const c of characters.list) if (!c.alive) strip(c);
    clear();
    state.bought = {}; for (const c of characters.list) c.bought = {};
    state.round++;
    state.pistol = M.pistolRounds.includes(state.round);
    let keep = had ?? {};
    if (state.round === M.swapAfter + 1 || state.overtime) {
      const s = state.score, t = s.tr; s.tr = s.ct; s.ct = t; // o placar acompanha o time
      state.side = other(state.side);
      keep = {}; strip(state); cast(); // troca de lado: tudo zera
      allMoney(state.overtime ? M.money.overtime : M.money.start);
      api.onSwap?.();
      bus.emit('sideSwap', { side: state.side });
    }
    state.phase = 'freeze'; state.time = freezeTime(state.round, state.score, state.need);
    for (const id in state.given) state.given[id] = keep[id] ? keep.count?.[id] ?? 1 : 0;
    supply();
    const spots = world.info.spawns[state.side], foes = world.info.spawns[other(state.side)], turn = state.round - 1;
    player.spawnAt(spots[turn % 5]);
    player.setFrozen(true);
    let a = turn, b = turn;
    for (const c of characters.list) {
      const p = c.team === 'ally' ? spots[++a % 5] : foes[++b % 5];
      characters.revive(c, spot.set(p.x, p.y, p.z), p.yaw);
    }
    weapons.setRules({ locked: true, use: true, buy: true, bomb: state.side === 'tr', nades: M.grenades.carry, pay: buy, sell, shield });
    weapons.setInventory({ primary: keep.primary, pistol: keep.pistol ?? M.start[state.side], knife: keep.knife ?? weapons.loadout?.knife ?? CONFIG.slots.knife[0], he: keep.he, flash: keep.flash, smoke: keep.smoke, count: keep.count });
    // C4: na primeira rodada de TR vai para o jogador; depois, sorteio.
    const first = state.side === 'tr' && (state.round === 1 || state.round === M.swapAfter + 1);
    const tr = characters.list.filter((c) => c.side === 'tr');
    const pick = first ? tr.length : Math.floor(random() * (state.side === 'tr' ? tr.length + 1 : tr.length));
    bomb.carrier = tr[pick] ?? 'player';
    if (isPlayer(bomb.carrier)) weapons.give('c4');
    bomb.position.copy(placeOf(bomb.carrier));
    openShop('open', state.time);
    bus.emit('roundStart', { round: state.round });
  }

  // ---------- Dinheiro e loja ----------
  const purseOf = (who) => (isPlayer(who) ? state : who);
  function earn(who, amount) { const p = who && purseOf(who); if (p) p.money = clampMoney(p.money + amount); }
  function allMoney(amount) { state.money = amount; for (const c of characters.list) c.money = amount; losses.tr = losses.ct = 0; }
  /** Perde colete, capacete, kit e armas (o jogador guarda as armas em weapons.js). */
  function strip(who) {
    who.kit = who.helmet = false; who.vest = 0; who.given.he = who.given.flash = who.given.smoke = 0;
    if (who.guns) { who.guns.primary = null; who.guns.pistol = M.start[who.side]; }
  }
  /** Horário da loja: 'open' antes de liberar, 'late' na tolerância. */
  function openShop(phase, left) {
    const b = state.buy;
    b.left = Math.max(left, 0); b.phase = left > 0 ? phase : 'closed';
    const can = left > 0 && player.state.alive;
    if (can !== state.canBuy) { state.canBuy = can; weapons.setRules({ buy: can }); }
  }
  function closeShop() { state.buy.phase = 'closed'; state.buy.left = 0; state.canBuy = false; }
  /** Compra: cobra e entrega colete, capacete e kit em quem comprou. Arma e granada quem entrega é weapons.js. Devolve '' ou o motivo. */
  function pay(who, id, gift) {
    const why = refusal(id, who, state.pistol);
    if (why) return why;
    charge(who, id, gift);
    return '';
  }
  /** Devolve uma compra desta rodada. */
  function sell(id) { return !active || !state.canBuy || !player.state.alive ? 'time' : refund(state, id); }
  /** Compra do jogador. '' = feita; senão, o motivo: 'time', 'side', 'pistol', 'have' ou 'money'. gift: arma jogada no chão para um colega. */
  function buy(id, gift = false) {
    if (!active || !state.canBuy || !player.state.alive) return 'time';
    if (!EXTRAS.includes(id) && !Object.values(CONFIG.slots).some((l) => l.includes(id))) return 'have';
    const why = pay(state, id, gift);
    if (!why && id === 'kit') bus.emit('kit', { who: 'player' });
    return why;
  }
  function buyKit() {
    const reason = buy('kit');
    if (reason) bus.emit('noBuy', { reason, id: 'kit' });
    return !reason;
  }
  /** Compras dos bots: cada um com o seu dinheiro; o time decide junto se guarda ou gasta. */
  function supply() {
    const s = state.score;
    for (const side of ['tr', 'ct']) {
      const all = state.overtime || state.round === M.swapAfter || s[other(side)] === state.need - 1;
      botShop(characters.list.filter((c) => c.side === side), { pistol: state.pistol, all, random }, (c, id) => {
        const slot = CONFIG.slots.primary.includes(id) ? 'primary' : CONFIG.slots.pistol.includes(id) ? 'pistol' : '';
        if (c.guns[slot] === id || pay(c, id)) return false;
        if (slot) c.guns[slot] = id;
        return true;
      });
    }
    for (const c of characters.list) c.weapon = c.guns.primary ?? c.guns.pistol;
  }
  const defuseTime = (who) => ((isPlayer(who) ? state.kit : who?.kit) ? M.defuseKit : M.defuse);
  function goLive() {
    state.phase = 'live'; state.time = M.round;
    state.penalty = owed; owed = 0;
    player.setFrozen(state.penalty > 0);
    openShop('late', M.buy);
    weapons.setRules({ locked: false });
    bus.emit('roundLive', { penalty: state.penalty });
  }
  function endRound(winner, reason) {
    if (!fighting()) return;
    cancel();
    tail = bomb.state === 'planted' ? bomb.left : 0; // ainda explode, se der tempo, mas não muda o resultado
    state.phase = 'over'; state.time = M.pause; state.winner = winner; state.reason = reason;
    closeShop(); weapons.setRules({ buy: false });
    state.score[winner]++;
    const paid = roundPay(winner, reason, losses);
    earn('player', paid[state.side]); for (const c of characters.list) earn(c, paid[c.side]);
    bus.emit('roundEnd', { winner, reason, won: winner === state.side });
  }
  function nextRound() {
    const s = state.score;
    if (s.tr < state.need && s.ct < state.need) {
      if (!state.overtime && s.tr === M.need - 1 && s.ct === M.need - 1) { state.overtime = true; state.need = M.need - 1 + M.overtime; bus.emit('overtime'); }
      startRound(); return;
    }
    clear(); // o vencedor continua em score
    state.phase = 'end'; state.time = 0;
    state.winner = s.tr >= state.need ? 'tr' : 'ct';
    player.setFrozen(true); weapons.setRules({ locked: true });
    bus.emit('matchEnd', { won: state.winner === state.side, score: s });
  }
  /** Jogador matou um aliado: fica parado no começo da próxima rodada; passou do limite, sai da partida. */
  function betray() {
    const n = ++state.me.teamKills, time = M.teamKill[n - 1];
    if (time) { owed = time; bus.emit('teamKill', { count: n, time }); return; }
    clear();
    state.expelled = true; state.phase = 'end'; state.time = 0; state.penalty = owed = 0;
    state.winner = other(state.side);
    player.setFrozen(true); weapons.setRules({ locked: true, buy: false });
    bus.emit('matchEnd', { won: false, expelled: true, score: state.score });
  }
  /** Alguém morreu: acabou a rodada? */
  function count() {
    if (!fighting()) return;
    if (!living('ct')) endRound('tr', 'kills');
    else if (!living('tr') && state.phase !== 'planted') endRound('ct', 'kills');
  }

  // ---------- C4 ----------
  /** Este `who` pode fazer isto agora? moving = já começou (vale o lugar de onde começou). */
  function can(who, kind, moving) {
    if (!who || !alive(who) || !grounded(who)) return false;
    const p = placeOf(who);
    if (kind === 'plant') {
      if (state.phase !== 'live' || bomb.state !== 'carried' || bomb.carrier !== who) return false;
      if (moving && Math.hypot(p.x - start0.x, p.z - start0.z) > M.slip) return false;
      return !!siteFor(p);
    }
    if (kind !== 'defuse' || state.phase !== 'planted' || sideOf(who) !== 'ct') return false;
    const b = bomb.position, d = Math.hypot(p.x - b.x, p.z - b.z);
    if (d > M.defuseReach || Math.abs(p.y - b.y) > 1.4) return false;
    if (d < 0.5) return true;
    eye.set(p.x, p.y + 1.1, p.z); dir.set(b.x, b.y + 0.12, b.z).sub(eye); // nada de desarmar através da parede
    const l = dir.length();
    return !world.raycast(eye, dir.multiplyScalar(1 / l), l - 0.12, ray, true);
  }
  function siteFor(p) {
    const s = world.siteAt?.(p.x, p.z) ?? null;
    return s && Math.abs(p.y - (world.info?.sites?.[s]?.y ?? 0)) < SITE_HIGH ? s : null;
  }

  /** Pedido de quem está segurando E neste quadro. Devolve true se está fazendo ou vai começar. Parar de chamar cancela. */
  function hold(who, kind) {
    if (!active || !fighting()) return false;
    if (state.action) {
      if (action.who === who && action.kind === kind) { asked = who; askedKind = kind; return true; }
      return false; // só um por vez: o segundo CT espera a vez
    }
    if (nextWho && nextWho !== who) return false;
    if (!can(who, kind, false)) return false;
    nextWho = who; nextKind = kind;
    return true;
  }
  function begin(who, kind) {
    action.who = who; action.kind = kind; action.progress = 0; spent = 0;
    action.time = kind === 'plant' ? M.plant : defuseTime(who);
    start0.copy(placeOf(who));
    state.action = action;
    if (isPlayer(who)) weapons.setRules({ locked: true });
    if (kind === 'plant') bus.emit('plantStart', { who, site: siteFor(start0) }); else bus.emit('defuseStart', { who, time: action.time });
  }
  /** Fecha a ação. done = terminou; sem done, foi cancelada e avisa. */
  function cancel(done = false) {
    if (!state.action) return;
    const { who, kind } = action;
    state.action = null; asked = nextWho = null; spent = 0;
    if (isPlayer(who)) {
      if (!done && kind === 'plant') weapons.plant(null);
      weapons.setRules({ locked: false });
    }
    if (!done) bus.emit(kind === 'plant' ? 'plantStop' : 'defuseStop', { who });
  }

  function planted(who) {
    const p = placeOf(who), yaw = isPlayer(who) ? player.state.yaw : who.yaw;
    bomb.site = siteFor(p);
    // Um passo à frente, se couber; senão, nos pés.
    spot.set(p.x - Math.sin(yaw) * 0.45, p.y, p.z - Math.cos(yaw) * 0.45);
    eye.set(p.x, p.y + 0.5, p.z); dir.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    if (!world.siteAt(spot.x, spot.z) || world.raycast(eye, dir, 0.65, ray, true)) spot.copy(p);
    eye.copy(spot).setY(p.y + 0.5);
    if (world.raycast(eye, dir.set(0, -1, 0), 1.2, ray) && ray.normal.y > 0.7 && Math.abs(ray.point.y - p.y) < 0.45) spot.y = ray.point.y; else spot.copy(p);
    bomb.position.copy(spot);
    bomb.state = 'planted'; bomb.carrier = null; bomb.left = M.bomb;
    planter = who; tick = 0; earn(who, M.money.plant);
    cancel(true);
    if (isPlayer(who)) weapons.clearSlot('bomb');
    drops.plant(bomb.position, yaw);
    state.phase = 'planted';
    bus.emit('planted', { who, site: bomb.site, position: bomb.position });
  }
  function defused(who) {
    cancel(true);
    bomb.state = 'defused'; earn(who, M.money.defuse);
    bus.emit('defused', { who });
    endRound('ct', 'defuse');
  }
  function explode() {
    cancel();
    bomb.state = 'exploded'; bomb.left = 0;
    drops.remove(drops.bomb);
    bus.emit('bombExplode', evAt);
    if (state.phase === 'planted') endRound('tr', 'bomb'); // o resultado vem antes das mortes da explosão
    const b = M.blast;
    eye.copy(bomb.position); eye.y += 0.35;
    const reach = (p) => { // dano num corpo
      const d = Math.hypot(p.x - eye.x, p.y + 1 - eye.y, p.z - eye.z);
      if (d >= b.radius) return 0;
      let seen = 0;
      for (const h of HEIGHTS) {
        dir.set(p.x - eye.x, p.y + h - eye.y, p.z - eye.z); const l = dir.length();
        if (l < 0.05 || !world.raycast(eye, dir.multiplyScalar(1 / l), l - 0.05, ray, true)) seen++;
      }
      if (!seen) return 0;
      hurt.distance = d; hurt.point.set(p.x, p.y + 1.1, p.z); hurt.direction.copy(hurt.point).sub(eye).normalize();
      return Math.round(b.damage * (d <= b.full ? 1 : 1 - (d - b.full) / (b.radius - b.full)) * (seen === HEIGHTS.length ? 1 : 0.7));
    };
    for (const c of characters.list) if (c.alive) { const n = reach(c.position); if (n > 0) characters.damage(c, shield('c4', 'torso', n, c), hurt); }
    if (player.state.alive) { const n = reach(player.state.position); if (n > 0) player.damage(n, hurt); }
  }
  /** Bipes entre dois instantes da contagem: de 1 s de intervalo no começo a 0,1 s no fim. */
  function beep(dt) {
    tick -= dt;
    if (tick > 0) return;
    evTick.left = bomb.left; bus.emit('bombTick', evTick);
    tick = Math.max(tick, -0.05) + 0.1 + 0.9 * Math.min(1, bomb.left / M.bomb);
  }

  function updateBomb() {
    if (bomb.state === 'carried' && bomb.carrier) { bomb.position.copy(placeOf(bomb.carrier)); return; }
    if (bomb.state !== 'dropped') return;
    bomb.position.copy(drops.bomb.position);
    // Bot TR pega andando por cima; o jogador pega pelo weapons.js.
    for (const c of characters.list) {
      if (!c.alive || c.side !== 'tr' || Math.abs(c.position.x - bomb.position.x) > 1 || Math.abs(c.position.z - bomb.position.z) > 1) continue;
      if (drops.nearest(c.position, 1, isBomb)) { drops.take(drops.bomb, c); return; }
    }
  }
  const isBomb = (it) => it.id === 'c4';

  /** A ação deste quadro. Devolve quantos segundos dela couberam até terminar, ou Infinity se não termina agora. */
  function work(dt) {
    if (state.action && (asked !== action.who || askedKind !== action.kind || !can(action.who, action.kind, true))) cancel();
    asked = null;
    if (!state.action && nextWho && can(nextWho, nextKind, false)) begin(nextWho, nextKind);
    nextWho = null;
    if (!state.action) return Infinity;
    const need = action.time, rest = need - spent;
    spent += dt;
    action.progress = Math.min(spent / need, 1);
    if (isPlayer(action.who) && action.kind === 'plant') weapons.plant(action.progress);
    return rest <= dt + EPS ? rest : Infinity;
  }

  // ---------- Eventos de fora ----------
  bus.on('drop', (e) => {
    if (!active || e.id !== 'c4') return;
    bomb.state = 'dropped'; bomb.carrier = null; bomb.position.copy(e.position);
    if (state.action?.kind === 'plant') cancel();
    bus.emit('bombDrop', evAt);
  });
  bus.on('pick', (e) => {
    if (!active || e.id !== 'c4') return;
    bomb.state = 'carried'; bomb.carrier = e.who ?? 'player';
    bus.emit('bombPick', { who: bomb.carrier });
  });
  /** Dano que cada um causou em cada um, já com colete, só entre inimigos. */
  function note(victim, by, amount) {
    if (!active || !by || by === victim || sideOf(by) === sideOf(victim)) return;
    let m = dealt.get(victim); if (!m) dealt.set(victim, m = new Map());
    m.set(by, (m.get(by) ?? 0) + amount);
  }
  bus.on('hit', (e) => note(e.character, e.by === undefined ? 'player' : e.by, e.damage));
  bus.on('playerHurt', (e) => note('player', e.by, e.amount));
  function credit(killer, victim, e) {
    const weapon = e.weapon, head = e.part === 'head';
    if (killer && killer !== victim) {
      const foe = sideOf(killer) !== sideOf(victim), tally = (who, key) => { const t = isPlayer(who) ? state.me : who; t[key] = (t[key] || 0) + 1; };
      if (foe) {
        tally(killer, 'kills'); earn(killer, killReward(weapon));
        for (const [who, amount] of dealt.get(victim) ?? []) if (who !== killer && amount >= M.assist && sideOf(who) === sideOf(killer)) tally(who, 'assists');
      } else if (weapon !== 'c4') earn(killer, M.money.teamKill);
    }
    evKill.killer = killer ?? null; evKill.victim = victim; evKill.weapon = weapon ?? ''; evKill.head = head; evKill.part = e.part; evKill.how = e.how; evKill.blast = e.blast;
    bus.emit('kill', evKill);
  }
  bus.on('death', (e) => {
    if (!active) return;
    const c = e.character;
    if (state.action && action.who === c) cancel();
    push.set((random() - 0.5) * 2, 1.4, (random() - 0.5) * 2).addScaledVector(c.velocity, 0.4);
    spot.copy(c.position); spot.y += 1.05;
    if (c.weapon) drops.spawn(c.weapon, spot, push);
    if (bomb.state === 'carried' && bomb.carrier === c) { push.x *= -1; drops.spawn('c4', spot, push); }
    credit(e.by === undefined ? 'player' : e.by, c, e);
    if ((e.by === undefined || e.by === 'player') && c.team === 'ally' && e.weapon !== 'c4') betray();
    count();
  });
  bus.on('playerDeath', (e) => {
    if (!active) return;
    if (state.action && isPlayer(action.who)) cancel();
    weapons.die();
    weapons.setRules({ locked: true, buy: false });
    strip(state); state.me.deaths++; state.canBuy = false; state.hint = null;
    deadFor = 0; camFixed = false;
    credit(e.by, 'player', e);
    count();
  });

  // ---------- Câmera de quem morreu ----------
  function watchNext(step = 1) {
    const list = characters.list, n = list.length, at = state.watching ? list.indexOf(state.watching) : -1;
    for (let k = 1; k <= n; k++) {
      const c = list[(((at + step * k) % n) + n) % n];
      if (c.alive && c.team === 'ally') { if (c !== state.watching) { state.watching = c; camYaw = c.yaw; camPitch = c.move?.pitch ?? 0; } return; }
    }
    state.watching = null;
  }
  function watch(dt) {
    if (player.state.alive) return;
    deadFor += dt;
    const next = input.pressed('fire'), back = input.pressed('alt'); // esquerdo: próximo aliado; direito: o anterior
    if (deadFor < M.deathCam && !next && !back) return; // primeiro, o próprio lugar (quem põe é o player.js)
    deadFor = Math.max(deadFor, M.deathCam);
    if (!state.watching?.alive || next || back) watchNext(back && !next ? -1 : 1);
    const c = state.watching;
    if (c) {
      const k = 1 - Math.exp(-dt * 12), turn = c.yaw - camYaw;
      camYaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * k;
      camPitch += ((c.move?.pitch ?? 0) * 0.7 - 0.08 - camPitch) * k;
      camRot.set(camPitch, camYaw, 0);
      aim.set(c.position.x, c.position.y + (c.crouching ? 1.25 : 1.75), c.position.z);
      dir.set(0.42, 0.18, 1.9).applyEuler(camRot);
      const l = dir.length();
      dir.multiplyScalar(1 / l);
      const room = world.raycast(aim, dir, l + 0.2, ray) ? Math.max(ray.distance - 0.2, 0.05) : l;
      camPos.copy(aim).addScaledVector(dir, room);
      camFixed = true;
    }
    if (camFixed) { camera.position.copy(camPos); camera.rotation.copy(camRot); } // sem aliado vivo: parada onde estava
  }

  // ---------- Quadro ----------
  function update(dt) {
    if (!active) return;
    if (dt > 0) advance(dt);
    const p = player.state;
    state.hint = !p.alive || !fighting() || state.action ? null : can('player', 'plant', false) ? 'plant' : can('player', 'defuse', false) ? 'defuse' : null;
    weapons.setRules(state.hint || state.action?.who === 'player' ? NO_USE : USE);
    watch(dt);
  }
  const USE = { use: true }, NO_USE = { use: false };

  function advance(dt) {
    updateBomb();
    if (state.phase === 'end') return;
    if (state.phase === 'freeze') {
      state.time -= dt; openShop('open', state.time);
      if (state.time > 0) return;
      dt = -state.time; goLive(); // a sobra do quadro já é da rodada
    }
    if (state.phase === 'over') {
      if (tail > 0 && bomb.state === 'planted') { tail -= dt; bomb.left = Math.max(tail, 0); if (tail <= 0) explode(); else beep(dt); }
      state.time -= dt;
      if (state.time <= 0) nextRound();
      return;
    }
    if (state.penalty > 0 && (state.penalty -= dt) <= 0) { state.penalty = 0; if (fighting()) player.setFrozen(false); }
    if (state.buy.left > 0) openShop('late', state.buy.left - dt);
    if (player.state.alive && input.isDown('use')) hold('player', state.phase === 'planted' ? 'defuse' : 'plant');
    const done = work(dt);
    if (state.phase === 'live') {
      if (done <= state.time + EPS) { const over = dt - done; planted(action.who); fuse(over); return; }
      state.time -= dt;
      if (state.time <= 0) { state.time = 0; endRound('ct', 'time'); } // plantar pela metade não segura o relógio
      return;
    }
    if (done <= bomb.left + EPS) { defused(action.who); return; }
    fuse(dt);
  }
  function fuse(dt) {
    bomb.left -= dt;
    if (bomb.left <= EPS) { explode(); return; }
    beep(dt);
  }

  const api = { state, start, stop, update, hold, buy, buyKit, defuseTime, onLoad: null, onSwap: null, get active() { return active; }, get buyLeft() { return state.buy.left; }, get planter() { return planter; } };
  return api;
}
