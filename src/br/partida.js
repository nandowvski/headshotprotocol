// Battle Royale deste lado da tela: liga a ilha, leva o jogador do avião ao fim da partida e mostra o que o servidor decide.
// Mesma forma de match.js, mas com active sempre falso: nada das regras da Destruição vale aqui, e nada daqui vale lá.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Rig } from '../charmodel.js';
import * as R from './regras.js';
import { SEA } from './terreno.js';
import { createServer } from './servidor.js';
import { createBots } from './bots.js';
import { createVisual } from './visual.js';
import { createRoyaleHud } from './hud.js';
import { createBackpack } from './mochila.js';
import { keyName } from '../keys.js';

const HAZE = new THREE.Fog(0xc3d6e0, 90, 1100); // ar da ilha: o longe clareia e dá noção de distância
const ME = 'eu', FALL = 25, DIVE = 36, GLIDE = 7.5, OPEN = 62; // m/s caindo, mergulhando e de paraquedas; altura em que ele abre
const NAMES = ['Sagui', 'Tatu', 'Onça', 'Jacaré', 'Carcará', 'Sucuri', 'Lobo-guará', 'Tucano', 'Capivara', 'Piranha', 'Gavião', 'Arara', 'Jaguatirica', 'Quati', 'Harpia', 'Boto', 'Tamanduá', 'Caipora', 'Saci', 'Curupira', 'Boitatá', 'Cangaceiro', 'Vaqueiro', 'Pescador', 'Garimpeiro', 'Seringueiro', 'Jangadeiro', 'Tropeiro', 'Bandeirante', 'Sabiá', 'Marimbondo', 'Cascavel'];
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function createRoyale({ bus, world, player, weapons, characters, input, camera, scene, view, settings, drawIcon, onAgain, onExit }) {
  const state = { eyes: { on: false, scoped: false }, watching: null, phase: 'end', falling: false }, hud = createRoyaleHud({ settings, onAgain, onExit });
  let on = false, server = null, bots = null, visual = null, size = 'big', me = null, lens = null;
  const pool = {}, bag = {}, by = new Map(), fliers = []; // by: id → personagem; fliers: quem está no avião ou caindo
  let mapOn = false, want = null;
  let mine = null, work = null, aimed = null, look = 0, endIn = 0, result = null, warned = '', nextZone = {}, self = null, prompt = null;
  const ray = { distance: 0, point: v3(), normal: v3(), surface: '' }, a = v3(), b = v3(), DOWN = v3(0, -1, 0), pos = v3();
  const fit = { radius: 0.36, height: 1.8, stepHeight: 0.4, wasOnGround: false };
  const ground = (x, z) => world.groundAt(x, z);
  ground.free = (x, y, z) => world.canStand(b.set(x, y + 0.04, z), 0.12, 0.3);
  ground.under = (p) => { a.set(p.x, p.y + 0.6, p.z); return world.raycast(a, DOWN, 60, ray) ? ray.point.y + 0.02 : p.y; };
  ground.clear = (x, z) => { const y = ground(x, z); for (const [u, v] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]) { a.set(x + u, y + 40, z + v); if (!world.raycast(a, DOWN, 60, ray) || Math.abs(ray.point.y - y) > 1) return false; } return true; }; // céu aberto e quase plano: onde um drop pode cair
  const keyOf = (a) => keyName(settings.keysBR[a]), nameOf = (id) => (id === ME ? 'Você' : by.get(id)?.name ?? '');
  const GUN = (id) => (id === 'zona' ? 'a zona' : id === 'none' ? 'soco' : CONFIG.weapons[id]?.name ?? '');

  // ---------- Começo e fim ----------
  function start(kind = 'big') {
    size = R.MODES[kind] ? kind : 'big'; const n = R.MODES[size].players - 1;
    world.load('ilha'); characters.setOutline(false); characters.setRemote(strike);
    const names = [...NAMES].sort(() => Math.random() - 0.5);
    characters.load(Array.from({ length: n }, (_, i) => ({ id: `bot${i}`, name: names[i % names.length], team: 'enemy', brain: true, held: true, weapon: 'none', position: v3(0, 400, 0) })));
    player.reset(); weapons.setInfinite(false); weapons.setInventory({});
    weapons.setRules({ locked: true, use: false, buy: false, royale: true, punch: true, ballistics: 'queda', range: 300, damage: R.bodyDamage, toss });
    for (const k in R.CALIBERS) pool[k] = 0; for (const k in R.SUPPLIES) bag[k] = 0; weapons.share(pool, R.caliber); weapons.setInventory({});
    by.clear(); for (const c of characters.list) { by.set(c.id, c); c.puppet = true; c.rig.root.visible = false; }
    lens ??= [camera.near, camera.far]; camera.near = 0.08; camera.far = 1100; camera.updateProjectionMatrix();
    const people = [{ id: ME, name: 'Você', team: 0, bot: false, pos: player.state.position }, ...characters.list.map((c, i) => ({ id: c.id, name: c.name, team: i + 1, bot: true, pos: c.position }))];
    server = createServer({ info: world.info, mode: size, people, seed: (Math.random() * 2 ** 32) >>> 0, ground, emit: hear }); me = server.actors.get(ME); server.plane.y = 185; server.plane.speed = 26;
    bots = createBots({ world, characters, server, bus, info: world.info }); for (const c of characters.list) bots.add(c, server.actors.get(c.id));
    scene.fog = HAZE; visual ??= createVisual({ scene, camera, info: world.info }); visual.root.visible = true; visual.dirty(); visual.chests(server.chests); hud.setMap(world.scenery.mapImage());
    if (!self) { self = { rig: new Rig('ally'), drive: { position: pos, velocity: v3(), yaw: 0, onGround: false, crouch: false, blind: 0, pitch: 0, aim: 0, brain: false } }; self.rig.outline.visible = false; self.rig.setWeapon('none'); scene.add(self.rig.root); }
    self.rig.setDetail(CONFIG.quality[settings.quality]?.detail ?? 1); self.rig.reset(self.drive); self.rig.root.visible = false;
    const f = server.plane; fliers.length = 0; player.state.yaw = Math.atan2(-f.dx, -f.dz); player.state.pitch = -0.35;
    mine = { a: me, c: null, stage: 'plane', open: 0, v: v3(), yaw: player.state.yaw, tone: 0 }; fliers.push(mine);
    for (const c of characters.list) { const s = target(); fliers.push({ a: server.actors.get(c.id), c, stage: 'plane', open: 0, v: v3(), yaw: 0, tone: 1 + c.index, to: s, at: jumpAt(s) }); }
    left.clear(); mapOn = false; want = null; work = aimed = result = null; endIn = 0; warned = ''; on = true; state.phase = 'live'; state.falling = true; player.setDriver(drive);
    document.body.dataset.game = 'royale'; hud.show(true); hud.note(`Aperte ${keyOf('inspect')} para pular do avião`, `Veja a ilha inteira com ${keyOf('map')}. Segure ${keyOf('free')} para olhar em volta sem virar o corpo.`, 9);
    server.plane.t = 0; place();
  }
  function target() { const r = world.info.regions, s = world.info.posts, q = Math.random() < 0.7 ? r[Math.floor(Math.random() * r.length)] : s[Math.floor(Math.random() * s.length)]; return { x: q.x + (Math.random() - 0.5) * 46, z: q.z + (Math.random() - 0.5) * 46 }; }
  /** Metro da rota em que o bot salta: um pouco antes de passar ao lado do destino. */
  function jumpAt(s) { const f = server.plane; return Math.min(Math.max((s.x - f.x) * f.dx + (s.z - f.z) * f.dz - 45 - Math.random() * 50, 130), f.long - 150); }
  function stop() {
    if (!on) return; pack.toggle(false); on = false; state.phase = 'end'; state.falling = false; hud.show(false); server = bots = me = null; fliers.length = 0; player.setDriver(null); player.limit.speed = 1; player.limit.leap = 0; player.limit.low = false; // o jogo base volta à velocidade dele
    
    scene.fog = null; if (visual) visual.root.visible = false; if (self) self.rig.root.visible = false;
    weapons.reset(); weapons.setRules(); weapons.setInfinite(CONFIG.training.infinite); characters.setRemote(null); characters.setOutline(true);
    if (lens) { [camera.near, camera.far] = lens; camera.updateProjectionMatrix(); lens = null; }
    world.load('treino'); characters.load(world.bots); player.reset(); weapons.reset(); document.body.dataset.game = 'treino';
  }

  // ---------- Avião, queda e paraquedas ----------
  function place() { const f = server.plane, s = f.t * f.speed; f.nx = f.x + f.dx * s; f.nz = f.z + f.dz * s; visual.plane.position.set(f.nx, f.y, f.nz); visual.plane.rotation.y = Math.atan2(-f.dx, -f.dz); for (const q of fliers) if (q.stage === 'plane') q.a.pos.set(f.nx, f.y - 3, f.nz); }
  function jump(q) { q.stage = 'fall'; q.open = 0; q.v.set(server.plane.dx * 16, -4, server.plane.dz * 16); if (q.c) { q.c.rig.root.visible = true; } else { self.rig.root.visible = true; self.rig.reset(self.drive); hud.note('Queda livre', 'WASD e mouse guiam. O paraquedas abre sozinho perto do chão.', 5); bus.emit('throw', { weapon: 'he', kind: 'long' }); } }
  /** Um quadro de queda. wx, wz: para onde quer ir (até 1); dive: de 0 a 1. */
  function sink(q, dt, wx, wz, dive) {
    const p = q.a.pos, chute = q.stage === 'chute', top = chute ? 11 : 19, k = 1 - Math.exp(-(chute ? 1.6 : 2.2) * dt);
    q.v.x += (wx * top - q.v.x) * k; q.v.z += (wz * top - q.v.z) * k; q.v.y += (-(chute ? GLIDE : FALL + (DIVE - FALL) * dive) - q.v.y) * (1 - Math.exp(-(chute ? 3.2 : 1.4) * dt));
    const h = p.y - world.groundAt(p.x, p.z); q.open += ((chute ? 1 : 0) - q.open) * (1 - Math.exp(-6 * dt)); if (!chute && h < OPEN) { q.stage = 'chute'; if (!q.c) bus.emit('footstep', { position: p, surface: 'sand', gait: 'run', foot: 'L' }); }
    if (h > 45) { p.addScaledVector(q.v, dt); return false; }
    b.copy(q.v); return world.moveBody(p, b, dt, fit).onGround;
  }
  function land(q) {
    const d = q.c?.drive ?? self.drive; d.sky = d.hang = 0;
    q.stage = 'done'; fliers.splice(fliers.indexOf(q), 1); server.handle(q.a.id, { type: 'ground' });
    if (q.c) { const c = q.c; c.velocity.set(0, 0, 0); c.onGround = true; c.puppet = false; c.rig.reset(c.drive); bots.landed(q.a); return; }
    self.rig.root.visible = false; mine = null; state.falling = false; player.setDriver(null); player.state.velocity.set(0, 0, 0); player.state.onGround = true; player.state.pitch = Math.max(player.state.pitch, -0.2); weapons.setRules({ locked: false });
    bus.emit('land', { position: q.a.pos, surface: 'sand', impact: 0.35 }); hud.note('Ache uma arma', 'Branco básico, azul raro, roxo épico, dourado lendário. ' + `${keyOf('use')} pega e ${keyOf('bag')} abre a mochila.`, 6);
  }
  function drive(dt) { // no lugar do andar, enquanto o jogador está no ar
    const s = player.state; s.onGround = false; s.speed = 0; if (!mine || !on) return true;
    if (mine.stage === 'plane') return true;
    const m = input.move, sin = Math.sin(s.yaw), cos = Math.cos(s.yaw), chute = mine.stage === 'chute', idle = !m.x && !m.y;
    const wx = idle ? mine.v.x / 30 : m.x * cos - m.y * sin, wz = idle ? mine.v.z / 30 : -m.x * sin - m.y * cos;
    if (!chute && input.pressed('inspect') && mine.v.y < -10) { mine.stage = 'chute'; }
    if (sink(mine, dt, wx, wz, Math.max(0, -s.pitch - 0.5))) land(mine);
    return true;
  }
  function air(dt) {
    const f = server.plane, was = f.t * f.speed; f.t += dt; const s = f.t * f.speed; place(); visual.plane.visible = s < f.long + 260; visual.begin();
    if (mine?.stage === 'plane' && s > 90 && (input.pressed('inspect') || s > f.long - 130)) jump(mine);
    for (let i = fliers.length - 1; i >= 0; i--) {
      const q = fliers[i], p = q.a.pos;
      if (q.c) {
        const c = q.c; c.puppet = true; if (q.stage === 'plane') { if (was < q.at && s >= q.at) jump(q); else continue; }
        const x = q.to.x - p.x, z = q.to.z - p.z, l = Math.hypot(x, z) || 1, k = Math.min(1, l / 9); if (sink(q, dt, x / l * k, z / l * k, 0.1)) { land(q); continue; }
        c.yaw = Math.atan2(-q.v.x, -q.v.z); c.velocity.copy(q.v); c.onGround = false; c.drive.aim = 0; c.drive.sky = 1; c.drive.hang = q.stage === 'chute' ? 1 : 0; if (q.open > 0.03) visual.chute(p, c.yaw, q.open, q.tone);
      } else if (q.stage !== 'plane') { q.yaw = player.state.yaw; const d = self.drive; d.velocity.copy(q.v); d.yaw = q.yaw; d.sky = 1; d.hang = q.stage === 'chute' ? 1 : 0; pos.copy(p); self.rig.update(dt, d); if (q.open > 0.03) visual.chute(p, q.yaw, q.open, 0); }
    }
    visual.crates(server.crates, server.time); visual.end();
    for (const c of server.crates) if (c.land <= server.time && me.state === 'play') { const p = me.pos, x = p.x - c.x, z = p.z - c.z, d = Math.hypot(x, z); if (d < 1.25 && p.y < c.y + 1 && p.y > c.y - 1.5) { const k = d > 0.01 ? 1.25 / d : 0; p.x = c.x + (k ? x * k : 1.25); p.z = c.z + z * k; } } // a caixa do drop é sólida
  }
  /** No ar a câmera fica atrás do corpo (ou do avião); o ALT gira só ela. */
  function eyes() {
    const s = player.state, plane = mine.stage === 'plane', yaw = s.yaw + player.free.yaw, pitch = s.pitch + player.free.pitch, back = plane ? 34 : 6.2, rise = plane ? 6 : 1.9;
    camera.rotation.set(pitch, yaw, 0, 'YXZ'); a.set(0, 0, 1).applyEuler(camera.rotation); b.copy(plane ? visual.plane.position : me.pos); b.y += rise;
    let d = back; if (!plane && world.raycast(b, a, back + 0.3, ray)) d = Math.max(0.6, ray.distance - 0.3); camera.position.copy(b).addScaledVector(a, d);
  }

  // ---------- O que o servidor conta ----------
  function hear(e) { const f = heard[e.type]; if (f) f(e); }
  const heard = {
    items(e) { visual?.dirty(); if (leaving) for (const it of e.list) left.add(it.id); },
    taken(e) { visual.dirty(); if (e.by === ME) { const { it } = e; bus.emit('pick', { id: it.what, position: me.pos }); if (auto) hud.got(R.itemName(it), it.tier); stow(it); } },
    airdrop() { hud.note('Um drop está caindo', 'Quadrado vermelho no mapa. Traz AWP e munição .50.', 6); },
    crate() { visual.dirty(); },
    chest(e) { const c = server.chests[e.i]; visual.chests(server.chests); visual.dirty(); bus.emit('som', { name: 'bau.abre', position: c, gain: 0.8, near: 4 }); },
    hurt(e) {
      const who = e.by === ME ? 'player' : by.get(e.by) ?? null;
      if (e.id === ME) { if (work) cancel(); player.state.health = e.hp + e.amount; player.damage(e.amount, { by: who, part: e.part, weapon: e.weapon, direction: e.direction, helmet: !!me.helmet, how: e.how ?? 0 }); return; }
      const c = by.get(e.id); if (c?.alive) characters.damage(c, e.amount, { sure: true, health: e.hp, by: who, part: e.part, weapon: e.weapon, point: e.point, direction: e.direction, distance: e.distance, walls: e.walls, how: e.how, helmet: !!server.actors.get(e.id).helmet, quiet: e.by !== ME && !close(c) });
    },
    kill(e) { hud.kill(e.killer ? nameOf(e.killer) : '', GUN(e.weapon), nameOf(e.victim), e.killer === ME || e.victim === ME); if (e.killer === ME) hud.note(`Você derrubou ${nameOf(e.victim)}`, server.free ? 'Ele volta de paraquedas: a partida de verdade começa aos 5 minutos.' : '', 3); },
    dead(e) {
      if (e.id !== ME) { const c = by.get(e.id); c.gone = e.back ? 0 : 20; return; }
      pack.toggle(false); mapOn = false; cancel(); spill(); weapons.setInventory({}); const k = by.get(e.by), why = k ? `${k.name} derrubou você com ${GUN(e.weapon)}.` : e.weapon === 'zona' ? 'A zona pegou você.' : '';
      if (e.back) hud.note('Você caiu', `${why} Nos primeiros 5 minutos você volta de paraquedas.`, 4.5); else { result = why; endIn = 2.6; }
    },
    back(e) {
      const p = server.actors.get(e.id), c = by.get(e.id), q = { a: p, c: c ?? null, stage: 'fall', open: 0, v: v3(0, -8, 0), yaw: 0, tone: c ? 1 + c.index : 0, to: null }; a.set(e.x, world.groundAt(e.x, e.z) + 125, e.z);
      if (c) { characters.revive(c, a, 0); c.weapon = 'none'; c.puppet = true; q.to = { x: e.x + (Math.random() - 0.5) * 60, z: e.z + (Math.random() - 0.5) * 60 }; } else { const yaw = player.state.yaw; player.spawnAt({ x: a.x, y: a.y, z: a.z, yaw }); player.state.pitch = -0.4; weapons.setInventory({}); weapons.setRules({ locked: true }); mine = q; state.falling = true; self.rig.root.visible = true; self.rig.reset(self.drive); player.setDriver(drive); hud.note('De volta', 'Você caiu sem nada: ache uma arma de novo.', 4); }
      fliers.push(q);
    },
    heal(e) { if (e.id === ME) { player.state.health = e.hp; } },
    end(e) { if (me.state !== 'out') result = 'Você foi o último de pé.'; result ??= ''; endIn = Math.max(endIn, 2); heard.table = e.table; if (hud.ended) show(); },
  };
  const close = (c) => Math.hypot(c.position.x - camera.position.x, c.position.z - camera.position.z) < 90;
  function show() { const place = me.place || 1; hud.finish({ id: ME, place, kills: me.kills, damage: me.damage, lived: me.lived || server.time, sub: result ?? '', table: server.phase === 'end' ? heard.table : null }); }
  /** Golpe do jogador num corpo: quem decide é o servidor. */
  function strike(c, amount, info) { server.handle(ME, { type: 'hit', to: c.id, weapon: info.weapon, part: info.part, amount, distance: info.distance, point: info.point, direction: info.direction, how: info.how, walls: info.walls }); return !c.alive; }

  // ---------- Mochila ----------
  const own = (slot) => weapons.state.owned[slot], front = (k = 0.9) => { const s = player.state, x = s.position.x - Math.sin(s.yaw) * k, z = s.position.z - Math.cos(s.yaw) * k; a.set(x, s.position.y + 1, z); return { x, y: world.raycast(a, DOWN, 12, ray) ? ray.point.y + 0.01 : s.position.y, z }; };
  /** Soltar de propósito: o que eu larguei não volta sozinho para a mochila, só com a tecla de pegar. */
  const left = new Set(); let leaving = false, auto = false, autoT = 0;
  function leave(m) { leaving = true; server.handle(ME, m); leaving = false; }
  /** Vale pegar sozinho? Só o que faz falta: lugar vazio, munição das armas que levo, cura que ainda cabe, colete ou capacete melhor. */
  const weight = () => R.load(pool, bag, me.device), limit = () => R.capacity(me.vest);
  /** Quantas balas deste monte ainda cabem no peso. */
  const fits = (it) => Math.min(it.n, Math.floor((limit() - weight()) / R.AMMO_KG[it.what] + 1e-6));
  function grab(it) { server.handle(ME, { type: 'take', item: it.id, swap: true, n: it.kind === 'ammo' ? fits(it) : undefined }); }
  function needs(it) {
    if (left.has(it.id) || refusal(it)) return false; if (it.kind === 'ammo' && (fits(it) < it.n || (pool[it.what] >= R.AMMO_PACK[it.what] * 2 && weight() > limit() * 0.7))) return false; // não enche a mochila de bala sozinho: sobra lugar para cura
    if (it.kind === 'gun') return !own('primary') || !own('pistol'); if (it.kind === 'knife') return !own('knife'); if (it.kind === 'med') return true;
    if (it.kind === 'ammo') return pool[it.what] > 0 || ['primary', 'pistol'].some((s) => own(s) && R.caliber(own(s)) === it.what);
    if (it.kind === 'helmet') return !me.helmet || R.HELMETS[it.what].tier > R.HELMETS[me.helmet].tier;
    if (it.kind === 'vest') { const v = me.vest, n = it.left ?? R.VESTS[it.what].wear; return !v || (R.VESTS[it.what].tier >= R.VESTS[v.kind].tier && n > v.left); }
    return false;
  }
  /** Passou por cima de algo que faz falta: pega sozinho, um item por vez. */
  function sweep(dt) {
    if ((autoT -= dt) > 0) return; const p = me.pos;
    for (const it of server.items.values()) {
      if (Math.abs(it.x - p.x) > 1.1 || Math.abs(it.z - p.z) > 1.1 || Math.hypot(it.x - p.x, it.z - p.z) > 1.1 || Math.abs(it.y - p.y) > 0.9 || !needs(it)) continue;
      a.set(p.x, p.y + 1, p.z); b.set(it.x, it.y + 0.3, it.z).sub(a); const l = b.length(); if (world.raycast(a, b.multiplyScalar(1 / l), l - 0.1, ray)) continue; // do outro lado da parede não vale
      auto = true; grab(it); auto = false; autoT = 0.05; return;
    }
  }
  function toss(id, mag) { if (!server || !me || me.state !== 'play') return; leave({ type: 'drop', goods: [{ kind: CONFIG.weapons[id].kind === 'knife' ? 'knife' : 'gun', what: id, mag }], ...front() }); }
  function spill() { // tudo o que eu levava fica onde caí
    const goods = []; for (const s of ['primary', 'pistol']) if (own(s)) goods.push({ kind: 'gun', what: own(s), mag: weapons.ammo[own(s)].mag }); if (own('knife')) goods.push({ kind: 'knife', what: own('knife') });
    for (const k in pool) { if (pool[k] > 0) goods.push({ kind: 'ammo', what: k, n: pool[k] }); pool[k] = 0; } for (const k in bag) { for (let i = 0; i < bag[k]; i++) goods.push({ kind: 'med', what: k }); bag[k] = 0; }
    if (goods.length) server.handle(ME, { type: 'drop', last: true, goods, x: me.pos.x, y: ground.under(me.pos), z: me.pos.z });
  }
  function refusal(it) { return it.kind === 'gun' && (own('primary') === it.what || own('pistol') === it.what) ? 'Você já tem esta arma' : it.kind === 'knife' && own('knife') === it.what ? 'Você já tem esta faca' : it.kind === 'med' && bag[it.what] >= R.SUPPLIES[it.what].max ? 'Não cabe mais' : (it.kind === 'ammo' ? fits(it) < 1 : R.weigh(it) > limit() - weight() + 1e-6) ? 'Mochila cheia: solte algum peso' : it.kind === 'helmet' && me.helmet === it.what ? 'Você já tem este capacete' : it.kind === 'vest' && me.vest?.kind === it.what && me.vest.left >= (it.left ?? R.VESTS[it.what].wear) ? 'O seu está melhor' : ''; }
  function stow(it) {
    if (it.kind === 'ammo') { pool[it.what] += it.n; return; } if (it.kind === 'med') { bag[it.what]++; return; }
    if (it.kind === 'knife') { const old = own('knife'), held = weapons.state.kind === 'knife'; if (old) { toss(old, 1); weapons.clearSlot('knife'); } weapons.give(it.what); if (held) weapons.select(it.what); return; }
    if (it.kind !== 'gun') return;
    const slot = want?.slot ? want.slot : !own('primary') ? 'primary' : !own('pistol') ? 'pistol' : weapons.state.kind === 'gun' ? weapons.state.slot : 'primary', old = own(slot), held = want ? want.hand : !!old && weapons.state.id === old;
    if (old) toss(old, weapons.ammo[old].mag); weapons.carry(it.what, slot, it.mag ?? CONFIG.weapons[it.what].mag); if (held) weapons.select(it.what);
  }
  // ---------- Mochila aberta (Tab) ----------
  const NEARBY = 2.6, pack = createBackpack({ bus, input, drawIcon, keys: keyOf, act: {
    pool, bag, ammo: weapons.ammo, me: () => me, slots: () => ({ primary: own('primary'), pistol: own('pistol'), knife: own('knife') }), hand: () => (weapons.state.id === 'none' ? '' : weapons.state.id === own('primary') ? 'primary' : weapons.state.id === own('pistol') ? 'pistol' : 'knife'),
    near() { const p = me.pos, e = camera.position; return [...server.items.values()].filter((i) => { if (Math.hypot(i.x - p.x, i.z - p.z) > NEARBY || Math.abs(i.y - p.y) > 1.6) return false; a.set(i.x, i.y + 0.35, i.z).sub(e); const l = a.length(); return !world.raycast(e, a.multiplyScalar(1 / l), l - 0.25, ray); }).slice(0, 18); },
    take(it, slot = null, hand = false) { const no = refusal(it); if (no) { hud.note(no, '', 1.6); return; } want = slot || hand ? { slot, hand } : null; grab(it); if (hand && it.kind === 'knife') weapons.select(it.what); want = null; },
    wield(slot) { if (own(slot)) weapons.select(own(slot)); },
    swap() { const x = own('primary'), y = own('pistol'), h = weapons.state.id, mx = x && weapons.ammo[x].mag, my = y && weapons.ammo[y].mag; for (const s of ['primary', 'pistol']) if (own(s)) weapons.clearSlot(s); if (x) weapons.carry(x, 'pistol', mx); if (y) weapons.carry(y, 'primary', my); if (h === x || h === y) weapons.select(h); },
    weight, limit,
    drop(it, part = false) {
      const at = front(); if (it.kind === 'vest' || it.kind === 'helmet') { leave({ type: 'strip', what: it.kind, ...at }); return; }
      if (it.kind === 'ammo') { leave({ type: 'drop', goods: [{ kind: 'ammo', what: it.what, n: part ? Math.min(pool[it.what], R.AMMO_PACK[it.what]) : pool[it.what] }], ...at }); pool[it.what] -= part ? Math.min(pool[it.what], R.AMMO_PACK[it.what]) : pool[it.what]; return; }
      if (it.kind === 'med') { if (bag[it.what] > 0) { bag[it.what]--; leave({ type: 'drop', goods: [{ kind: 'med', what: it.what }], ...at }); } return; }
      const id = own(it.kind); if (!id) return; const mag = weapons.ammo[id]?.mag ?? 1; weapons.clearSlot(it.kind); toss(id, mag);
    },
    use: (id) => startUse(id),
  } });
  /** O que está ao alcance e mais perto do centro da tela. */
  function aim() {
    const e = camera.position, p = me.pos; b.set(0, 0, -1).applyQuaternion(camera.quaternion); let best = null, score = 2.4;
    const rate = (x, y, z) => { if (Math.hypot(x - p.x, z - p.z) > 2.3 || Math.abs(y - p.y) > 2) return 9; const dx = x - e.x, dy = y - e.y, dz = z - e.z, l = Math.hypot(dx, dy, dz) || 1; return l * 0.25 + (1 - (dx * b.x + dy * b.y + dz * b.z) / l) * 3; };
    for (const it of server.items.values()) { const s = rate(it.x, it.y + 0.1, it.z); if (s < score) { score = s; best = { it }; } }
    server.crates.forEach((c, i) => { if (!c.open && c.land <= server.time && Math.hypot(c.x - p.x, c.z - p.z) < 2.6 && Math.abs(c.y - p.y) < 2) { score = 0; best = { crate: { ...c, i, tier: R.LEGEND } }; } });
    for (const c of server.chests) if (!c.open) { const s = rate(c.x, c.y + 0.4, c.z); if (s < score) { score = s; best = { chest: c }; } }
    if (best && !best.crate) { const o = best.it ?? best.chest ?? best.crate; a.set(o.x, o.y + 0.35, o.z).sub(e); const l = a.length(); if (world.raycast(e, a.multiplyScalar(1 / l), l - 0.25, ray)) best = null; }
    return best;
  }
  /** Baú fechado chama baixinho: o raro bem alto, o lendário quase nada. Metros e volume por raridade. */
  const HUM = [[15, 0.62], [9, 0.36], [4.5, 0.17]]; let humT = 0;
  function hums(dt) {
    if ((humT -= dt) > 0) return; humT = 0.35; const e = camera.position;
    for (const c of server.chests) if (!c.open && server.time > (c.sing ?? 0)) { const [r, gain] = HUM[c.tier]; if (Math.hypot(c.x - e.x, (c.y - e.y) * 1.6, c.z - e.z) > r) continue; c.sing = server.time + 1.9 + Math.random() * 0.5; bus.emit('som', { name: `bau.${c.tier}`, position: { x: c.x, y: c.y + 0.4, z: c.z }, gain, near: r * 0.3, solid: 0.7 }); }
  }
  function cancel() { work = null; weapons.setRules({ locked: false }); }
  function startUse(id) { if (work || !bag[id]) return; if (R.SUPPLIES[id].heal && me.hp >= 100) { hud.note('Sua vida já está cheia', '', 1.6); return; } work = { what: id, k: 0 }; weapons.setRules({ locked: true }); bus.emit('buy', { weapon: 'm9' }); }
  function use(dt) {
    if (work) {
      const s = R.SUPPLIES[work.what]; if ((!s.walk && (player.state.speed > 0.8 || !player.state.onGround)) || input.pressed('fire')) { cancel(); return; }
      if ((work.k += dt / s.time) >= 1) { const w = work.what; cancel(); bag[w]--; server.handle(ME, { type: 'heal', what: w }); bus.emit('kit', {}); } return;
    }
    for (const id in R.SUPPLIES) if (input.pressed(R.SUPPLIES[id].key) && bag[id] > 0) { startUse(id); return; }
  }

  // ---------- Quadro ----------
  bus.on('botShot', (e) => { if (on && Math.hypot(e.origin.x - camera.position.x, e.origin.z - camera.position.z) < 190) hud.blip(e.origin.x, e.origin.z); });
  function cull() { // corpos longe ou fora da tela animam menos vezes
    b.set(0, 0, -1).applyQuaternion(camera.quaternion); look++;
    for (const c of characters.list) { const x = c.position.x - camera.position.x, y = c.position.y - camera.position.y, z = c.position.z - camera.position.z, d = Math.hypot(x, y, z) || 1, seen = (x * b.x + y * b.y + z * b.z) / d > 0.35; c.far = d > 55; c.skip = d > 14 && (seen ? d > 150 ? (look + c.index) % 4 > 0 : d > 70 && (look + c.index) % 2 > 0 : (look + c.index) % 8 > 0); }
  }
  function update(dt) {
    if (!on) return;
    server.update(dt); if (!on) return; if (me.state === 'play') me.hp = Math.min(me.hp, 100);
    air(dt); bots.update(dt, camera.position); cull();
    for (const c of characters.list) if (!c.alive && c.gone > 0 && (c.gone -= dt) <= 0) c.rig.root.visible = false;
    const s = player.state, alive = s.alive && me.state === 'play';
    if (mine && s.alive) eyes();
    player.free.on = s.alive && input.isDown('free'); weapons.setRules({ locked: !alive || !!work || pack.open || player.free.on || Math.abs(player.free.yaw) > 0.05 });
    player.limit.leap = R.LEAP; player.limit.speed = R.PACE * (me.boost > 0 ? R.BOOST.speed : 1) * (alive && me.pos.y < SEA - 0.45 ? 0.62 : 1) * (work && R.SUPPLIES[work.what].walk ? 0.7 : 1);
    me.speed = s.speed; me.low = s.crouch > 0.5;
    if (alive && input.pressed('bag')) pack.toggle(!pack.open); if (pack.open && (!alive || work)) pack.toggle(false); pack.update(dt); if (input.pressed('map')) mapOn = !mapOn;
    prompt = null; aimed = null; hums(dt);
    if (alive) {
      use(dt); if (!work) sweep(dt); aimed = work || pack.open ? null : aim();
      if (aimed) {
        const no = aimed.it ? refusal(aimed.it) : ''; prompt = { key: 'use', text: aimed.crate ? 'Abrir o drop' : aimed.chest ? `Abrir o baú (${R.TIERS[aimed.chest.tier].name})` : no ? `${R.itemName(aimed.it)}: ${no.toLowerCase()}` : `Pegar ${R.itemName(aimed.it)} (${R.TIERS[aimed.it.tier].name})`, tier: (aimed.it ?? aimed.chest ?? aimed.crate).tier };
        if (input.pressed('use') && !no) server.handle(ME, aimed.crate ? { type: 'crate', i: aimed.crate.i } : aimed.chest ? { type: 'chest', i: aimed.chest.i } : { type: 'take', item: aimed.it.id, swap: true, n: aimed.it.kind === 'ammo' ? fits(aimed.it) : undefined });
      }
    } else if (mine?.stage === 'plane' && server.plane.t * server.plane.speed > 90) prompt = { key: 'inspect', text: 'Pular do avião' }; else if (mine?.stage === 'fall') prompt = { key: 'inspect', text: 'Abrir o paraquedas' };
    visual.zone(server.zone); visual.update(dt, server.items); world.scenery?.update(dt, camera.position); paint(dt);
    if (endIn > 0 && (endIn -= dt) <= 0) { input.release(); show(); }
  }
  function paint(dt) {
    const s0 = player.state, t = server.time, free = server.free, w = server.mode.zone, away = Math.hypot(me.pos.x - server.zone.x, me.pos.z - server.zone.z) - server.zone.r;
    const step = t < w.wait ? ['A zona fecha em', w.wait - t] : null;
    if (warned === '' && t >= w.wait) { warned = 'zone'; hud.note('A zona começou a fechar', 'Fique dentro do círculo azul do mapa.', 5); } else if (warned === 'zone' && !free) { warned = 'real'; hud.note('Agora é para valer', 'Quem morrer está fora da partida.', 5); }
    hud.update(dt, { id: ME, alive: server.alive, kills: me.kills, free, clock: free ? R.FREE_TIME - t : Math.max(0, w.close - t), part: free ? 1 - t / R.FREE_TIME : (w.close - t) / (w.close - R.FREE_TIME), phase: free ? 'Quem morre volta' : 'Zona fecha', hp: s0.alive ? me.hp : 0, air: !!mine, boostOf: R.BOOST.time, bag, vest: me.vest, helmet: me.helmet, weapon: weapons.state.id, boost: me.boost, prompt, work: work && { text: `Usando ${R.SUPPLIES[work.what].name}`, k: work.k, time: R.SUPPLIES[work.what].time },
      outside: away > 0 && me.state === 'play', away, zone: server.zone, next: step ? null : R.zoneAt(Math.min(t + 60, w.close), server.mode, server.last, nextZone), flight: mine?.stage === 'plane' ? server.plane : null, regions: world.info.regions, me: me.pos, yaw: player.state.yaw, map: mapOn && !pack.open, crates: server.crates, table: input.isDown('score'),
      list: () => [...server.list].sort((x, y) => (x.state === 'out') - (y.state === 'out') || x.place - y.place || y.kills - x.kills) });
  }

  return {
    state, start, stop, update, royale: true, active: false, closePack: () => pack.toggle(false), pack, watch() {}, hold() {}, buy: () => false, buyKit: () => false, defuseTime: () => 8, buyLeft: 0, planter: null,
    get on() { return on; }, get server() { return server; }, get bots() { return bots; }, get mine() { return mine; }, redraw() { visual.chests(server.chests); visual.dirty(); }, get bag() { return bag; }, get pool() { return pool; }, hud,
    setQuality(q) { self?.rig.setDetail(q.detail); },
  };
}
