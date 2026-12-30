// Câmera da morte: guarda os últimos segundos de todos e, quando você morre, mostra a cena pelos olhos de quem matou.
// Só imagem e som: a partida segue por baixo, com os corpos de verdade escondidos enquanto bonecos repetem o que foi gravado.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { Rig, wrap } from './charmodel.js';
import { seen } from './net/wire.js';

const STEP = 1 / 30, FRAMES = 110, SIZE = 11; // gravação: 3,6 s
const BEFORE = 1.7, AFTER = 0.3, WAIT = 0.7; // s antes e depois da morte que aparecem; s vendo o próprio lugar antes
const WARM = 0.3; // os bonecos começam um pouco antes, para entrar já andando
const X = 0, VX = 3, YAW = 6, PITCH = 7, AIM = 8, FLAGS = 9, ALIVE = 1, GROUND = 2, CROUCH = 4, SCOPE = 8, LEFT = 16; // 8 e 16: os de net/wire.js divididos por 32

export function createKillcam({ scene, camera, characters, player, weapons, view, input, bus }) {
  const group = new THREE.Group(); group.name = 'replay'; group.visible = false; scene.add(group);
  const ring = Array.from({ length: FRAMES }, () => ({ t: -1, a: new Float32Array(SIZE * 17), guns: [] }));
  const shots = Array.from({ length: 80 }, () => ({ t: -1, who: null, weapon: '', hit: null, surface: '', end: new THREE.Vector3(), origin: new THREE.Vector3(), normal: new THREE.Vector3(), flat: false }));
  const mine = []; // golpes que eu levei nesta vida: { t, part, dir, size, helmet }
  let cast = [], n = 0, shotN = 0, clock = 0, acc = 0, plan = null, on = false, t = 0;
  const now = new Float32Array(SIZE), spare = { ally: [], enemy: [] }, puppets = [];
  let killer = 0, eye = 1.66, boom = -9, scoped = false;

  // ---------- Gravar ----------
  function forget() { n = 0; for (const s of shots) s.t = -1; }
  function put(a, i, p, v, yaw, pitch, aim, flags) { const o = i * SIZE; a[o] = p.x; a[o + 1] = p.y; a[o + 2] = p.z; a[o + 3] = v.x; a[o + 4] = v.y; a[o + 5] = v.z; a[o + YAW] = yaw; a[o + PITCH] = pitch; a[o + AIM] = aim; a[o + FLAGS] = flags; }
  function record() {
    const list = characters.list;
    if (cast.length !== list.length || cast.some((c, i) => c !== list[i])) { cast = [...list]; forget(); }
    const f = ring[n++ % FRAMES], p = player.state; f.t = clock;
    put(f.a, 0, p.position, p.velocity, p.yaw, p.pitch, 1, (p.alive ? ALIVE : 0) | (p.onGround ? GROUND : 0) | (p.crouch > 0.5 ? CROUCH : 0) | (seen(p, weapons.state) >> 5)); if (p.alive) f.guns[0] = weapons.state.id; else f.guns[0] = ring[(n - 2 + FRAMES) % FRAMES].guns[0] ?? 'none';
    for (let i = 0; i < list.length; i++) { const c = list[i]; put(f.a, i + 1, c.position, c.velocity, c.yaw, c.drive.pitch, c.drive.aim, (c.alive ? ALIVE : 0) | (c.onGround ? GROUND : 0) | (c.crouching ? CROUCH : 0) | (c.drive.scope ? SCOPE : 0) | (c.drive.lefty ? LEFT : 0)); f.guns[i + 1] = c.weapon; }
  }
  function keep(who, e) {
    if (e.replay || !e.end) return;
    const s = shots[shotN++ % shots.length]; s.t = clock; s.who = who; s.weapon = e.weapon; s.hit = e.hit; s.surface = e.surface ?? ''; s.end.copy(e.end); if (e.origin) s.origin.copy(e.origin); else s.origin.copy(player.state.position).setY(player.state.position.y + 1.4); s.flat = !!e.normal; if (e.normal) s.normal.copy(e.normal);
  }
  bus.on('botShot', (e) => keep(e.character, e)); bus.on('shot', (e) => keep('player', e));
  bus.on('playerDeath', ({ by, weapon }) => { plan = by && by !== 'player' && by.drive && weapon !== 'c4' ? { by, weapon, at: clock } : null; });

  bus.on('playerHurt', ({ part, amount, direction, helmet }) => { if (mine.length > 24) mine.shift(); mine.push({ t: clock, part, dir: direction.clone(), size: part === 'head' && helmet ? 0.05 : 0.07 + 0.05 * Math.min(1, amount / 100) }); });

  // ---------- Ler ----------
  /** Preenche `now` com o corpo i no instante `at` e devolve a arma dele. */
  function read(i, at) {
    const first = Math.max(0, n - FRAMES + 1); let k = n - 1; while (k > first && ring[(k - 1) % FRAMES].t > at) k--;
    const b = ring[k % FRAMES], a = k > first ? ring[(k - 1) % FRAMES] : b, o = i * SIZE, u = b.t > a.t ? Math.min(Math.max((at - a.t) / (b.t - a.t), 0), 1) : 1;
    for (let j = X; j < SIZE; j++) now[j] = a.a[o + j] + (b.a[o + j] - a.a[o + j]) * u;
    now[YAW] = a.a[o + YAW] + wrap(b.a[o + YAW] - a.a[o + YAW]) * u; now[FLAGS] = (u < 0.5 ? a : b).a[o + FLAGS];
    return (u < 0.5 ? a : b).guns[i];
  }
  const oldest = () => ring[Math.max(0, n - FRAMES + 1) % FRAMES].t;

  // ---------- Repetir ----------
  const act = { id: 'none', action: 'idle', progress: 0, shotAge: 9, ads: 0, mag: 30, reserve: 90, kind: 'gun', throwKind: 'long', raise: 0, turn: 0, scoped: false };
  const me = { yaw: 0, pitch: 0, velocity: new THREE.Vector3(), speed: 0, onGround: true, running: false, stride: 0, crouch: 0, alive: true };
  const ev = { on: false, name: '', weapon: '', scoped: false }, evShot = { replay: true, character: null, weapon: '', origin: new THREE.Vector3(), end: null, hit: null, surface: '', normal: null };
  const tell = () => { ev.on = on; ev.scoped = scoped; bus.emit('replay', ev); };

  function pose(p, i, at, dt) {
    const gun = read(i, at), d = p.drive, alive = !!(now[FLAGS] & ALIVE);
    d.position.set(now[X], now[X + 1], now[X + 2]); d.velocity.set(now[VX], now[VX + 1], now[VX + 2]); d.yaw = now[YAW]; d.pitch = alive ? now[PITCH] : 0; d.aim = now[AIM]; d.scope = !!(now[FLAGS] & SCOPE); d.lefty = !!(now[FLAGS] & LEFT); d.onGround = !!(now[FLAGS] & GROUND); d.crouch = alive && !!(now[FLAGS] & CROUCH);
    if (gun) p.rig.setWeapon(gun);
    if (alive && !p.alive) { p.alive = true; p.rig.reset(d); }
    if (!alive && p.alive) {
      p.alive = false; let x = d.position.x, z = d.position.z; // cai para longe de quem atirou
      if (i === 0) { x -= camera.position.x; z -= camera.position.z; } else { x = Math.sin(d.yaw); z = Math.cos(d.yaw); }
      p.rig.die(x, z, d.yaw);
    }
    p.rig.update(dt, d);
    if (i) p.rig.copyBlood(cast[i - 1].rig, performance.now() - (clock - at) * 1000);
    else for (; p.hurt < mine.length && mine[p.hurt].t <= at; p.hurt++) { const m = mine[p.hurt]; p.rig.wound(m.part, null, m.dir, m.size); }
  }
  function begin() {
    const { by, weapon, at } = plan; killer = cast.indexOf(by) + 1; t = Math.max(at - BEFORE, oldest() + 0.05);
    if (!killer || at - t < 0.4) { plan = null; return; }
    const level = characters.list[0]?.rig.level ?? 1, ground = characters.list[0]?.drive.ground;
    for (let i = 0; i <= cast.length; i++) {
      if (i === killer) { puppets[i] = null; continue; }
      const team = i ? cast[i - 1].team : 'ally', rig = spare[team].pop() ?? new Rig(team), p = puppets[i] = { rig, team, alive: true, hurt: 0, drive: { position: new THREE.Vector3(), velocity: new THREE.Vector3(), yaw: 0, onGround: true, crouch: false, blind: 0, pitch: 0, aim: 1, brain: true, ground } };
      rig.setDetail(level); group.add(rig.root); rig.root.visible = true; rig.scale = 1;
      const from = Math.max(t - WARM, oldest()), gun = read(i, from); p.alive = false; rig.setWeapon(gun ?? null);
      if (now[FLAGS] & ALIVE) for (let q = from; q < t; q += 0.05) pose(p, i, q, 0.05);
      else { p.alive = true; pose(p, i, from, 0); for (let q = 0; q < 12; q++) p.rig.update(0.1, p.drive); } // já estava caído
    }
    on = true; group.visible = true; characters.group.visible = false; boom = -9; scoped = false; act.id = '';
    read(killer, t); eye = now[FLAGS] & CROUCH ? CONFIG.player.crouchHeight : CONFIG.player.standHeight; me.stride = 0;
    ev.name = by.name; ev.weapon = weapon; tell(); show(0); view.act(act, me);
  }
  function stop() {
    plan = null; if (!on) return;
    on = scoped = false; group.visible = false; characters.group.visible = true; view.act(null); tell();
    for (const p of puppets) if (p) { group.remove(p.rig.root); spare[p.team].push(p.rig); } puppets.length = 0;
  }
  function show(dt) {
    const from = t; t += dt;
    const id = read(killer, t) || 'none', cfg = CONFIG.weapons[id], low = !!(now[FLAGS] & CROUCH), fast = Math.hypot(now[VX], now[VX + 2]);
    eye += ((low ? CONFIG.player.crouchHeight : CONFIG.player.standHeight) - eye) * (1 - Math.exp(-14 * dt));
    camera.position.set(now[X], now[X + 1] + eye - CONFIG.player.eyeOffset, now[X + 2]); camera.rotation.set(now[PITCH], now[YAW], 0);
    me.yaw = now[YAW]; me.pitch = now[PITCH]; me.velocity.set(now[VX], now[VX + 1], now[VX + 2]); me.speed = fast; me.onGround = !!(now[FLAGS] & GROUND); me.running = fast > 3.6; me.crouch = low ? 1 : 0; if (me.onGround) me.stride += fast * dt * 0.55;
    const aims = now[AIM] > 0.5;
    act.id = id; act.kind = cfg?.kind ?? 'none'; act.shotAge = t - boom; act.action = 'idle'; act.progress = 0;
    if (cfg?.boltTime && act.shotAge < cfg.boltTime) { act.action = 'bolt'; act.progress = act.shotAge / cfg.boltTime; }
    const hit = t - (plan.at - 0.12); // a facada que matou
    if (act.kind === 'knife' && plan.weapon === id && hit >= 0 && hit < cfg.quick.time) { act.action = 'quick'; act.progress = hit / cfg.quick.time; }
    const zoom = cfg?.category === 'sniper' && aims && act.action === 'idle'; if (zoom !== scoped) { scoped = zoom; tell(); }
    if (scoped) { const half = Math.tan(camera.fov * Math.PI / 360) * cfg.adsFov; camera.fov = Math.atan(half) * 360 / Math.PI; camera.updateProjectionMatrix(); } // o player.js devolve o campo normal a cada quadro
    camera.updateMatrixWorld();
    for (let i = 0; i < puppets.length; i++) if (puppets[i]) pose(puppets[i], i, t, dt);
    for (const s of shots) if (s.t > from && s.t <= t) {
      const his = s.who === plan.by; evShot.character = s.who === 'player' ? null : s.who; evShot.weapon = s.weapon; evShot.origin.copy(s.origin); evShot.end = s.end; evShot.hit = s.hit; evShot.surface = ''; evShot.normal = null; // a marca na parede já está lá
      if (his) { boom = s.t; view.kick(evShot); view.muzzleWorld(evShot.origin); }
      bus.emit('botShot', evShot);
    }
  }

  /** Depois da partida e antes da arma na mão. active: há partida de Destruição rodando. */
  function update(dt, active) {
    if (!active) { stop(); if (n) forget(); return; }
    clock += dt; acc += dt; if (acc >= STEP) { acc %= STEP; record(); }
    if (player.state.alive) { stop(); if (player.state.health >= 100) mine.length = 0; return; }
    if (!plan) return;
    if (!on) { if (clock >= plan.at + WAIT) begin(); return; }
    if (t > plan.at + AFTER || (clock > plan.at + WAIT + 0.25 && (input.pressed('fire') || input.pressed('alt')))) { stop(); return; }
    show(dt);
  }
  return { update, stop, get on() { return on; }, get scoped() { return scoped; }, get time() { return t; }, get killer() { return on ? plan.by : null; } };
}
