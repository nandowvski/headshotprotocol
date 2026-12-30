// Personagens: bots do treino (parados e em rota), corpos dirigidos pela IA (c.move) ou pela rede (c.net), vida, dano, morte, colisão entre corpos e hitbox.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { Rig, BONE_PART, MUZZLE, wrap, sunDirection } from './charmodel.js';
import { hasScope } from './net/wire.js';

const CC = CONFIG.character, GRAVITY = CONFIG.player.gravity;
const GAIT = { idle: 0, walk: 2.1, run: 4.9, crouch: 1.35, jump: 4.6 }; // m/s dos bots
const JUMP_SPEED = 6.2, CROUCH_HEIGHT = CONFIG.player.crouchHeight, SHRINK = 0.45, POP = 0.32;
const REACH = 0.55; // distância para considerar o ponto da rota alcançado
const BLIND_FADE = 0.8; // nos últimos instantes de cegueira o braço vai baixando
const THROW = [1.45, 0.6], THROW_FAR = 8.5, DRAG = 7; // corpo jogado pela explosão: metros de perto e de longe; freio do corpo no chão
const BRAIN_TURN = 14, SETTLED = 2.6; // IA: giro máximo do corpo (rad/s); corpo caído para de animar depois deste tempo
const MAX_LIST = 40; // o Battle Royale usa até 31 corpos
const KEEP = 24, GUESS = 0.12; // rede: posições guardadas de cada um; s que o corpo ainda segue em frente se a próxima atrasar
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function createCharacters({ scene, world, player, bus }) {
  const list = [], bodies = [];
  const group = new THREE.Group(); group.name = 'personagens'; scene.add(group);

  const down = new THREE.Vector3(0, -1, 0), from = new THREE.Vector3(), dir = new THREE.Vector3(), push = new THREE.Vector3();
  const rayOut = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), surface: '' };
  const probe = { distance: 0, normal: new THREE.Vector3(), bone: 0 };
  /** Altura e inclinação do chão num ponto, para o pé assentar em rampa e degrau. */
  function ground(x, y, z, out) {
    from.set(x, y + 0.55, z);
    if (world.raycast?.(from, down, 1.05, rayOut) && rayOut.normal.y > 0.6) { out.y = rayOut.point.y; out.nx = rayOut.normal.x; out.nz = rayOut.normal.z; }
  }

  // Sombra redonda barata: uma chamada de desenho para todos.
  const named = { enemy: 0, ally: 0 }, spare = { enemy: [], ally: [] }; // spare: bonecos guardados para a próxima troca
  let detail = 1, xray = false, lined = true; // lined: contorno de time (no Battle Royale não há)
  const blobGeo = new THREE.RingGeometry(0, 1.25, 20, 4).rotateX(-Math.PI / 2), bpos = blobGeo.attributes.position;
  const fade = new Float32Array(bpos.count * 4).fill(1); // borda macia: alfa por vértice
  for (let i = 0; i < bpos.count; i++) { const k = 1 - Math.hypot(bpos.getX(i), bpos.getZ(i)) / 1.25; fade[i * 4 + 3] = clamp(k * k * (3 - 2 * k) * 1.25, 0, 1); }
  blobGeo.setAttribute('color', new THREE.BufferAttribute(fade, 4));
  const blob = new THREE.InstancedMesh(blobGeo, new THREE.MeshBasicMaterial({ color: 0x15171a, vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), MAX_LIST * 3); // corpo + dois pés (só no Alto)
  blob.frustumCulled = false; blob.raycast = () => {}; blob.name = 'sombras'; blob.renderOrder = -2; blob.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(blob);
  const bm = new THREE.Matrix4(), bq = new THREE.Quaternion(), bp = new THREE.Vector3(), bs = new THREE.Vector3(), upV = new THREE.Vector3(0, 1, 0), bn = new THREE.Vector3(), by = new THREE.Quaternion();
  const gOut = { y: 0, nx: 0, nz: 0 };

  function make(spot, index) {
    const position = new THREE.Vector3(), velocity = new THREE.Vector3();
    const body = { position, velocity, radius: CC.radius, height: CC.height, active: true };
    const team = spot.team === 'ally' ? 'ally' : 'enemy', rig = spare[team].pop() || new Rig(team);
    rig.setDetail(detail); rig.setXray(xray); rig.setOutline(lined); group.add(rig.root);
    const c = {
      index, team, position, velocity, body, rig, yaw: 0, health: CC.health, alive: true, state: 'alive', time: 0, spawnAge: 9,
      home: new THREE.Vector3().copy(spot.position), homeYaw: spot.yaw || 0, route: spot.route?.length ? spot.route : null, waypoint: 0, gait: 'idle',
      drive: { position, velocity, yaw: 0, onGround: true, crouch: false, blind: 0, pitch: 0, aim: 0, brain: !!spot.brain, ground },
      name: spot.name || `${team === 'ally' ? 'Aliado' : 'Inimigo'} ${++named[team]}`, deaths: 0, kills: 0, side: spot.side || null, weapon: spot.weapon || (spot.side === 'ct' ? 'm4' : 'ak47'), brain: !!spot.brain, held: !!spot.held, puppet: false, skip: false, late: 0, far: false, seen: false, ghost: 0, // held: o dano quem decide é o servidor; puppet: outro módulo move o corpo; skip: não anima neste quadro; far: sem sombra
     
      move: { x: 0, z: 0, yaw: spot.yaw || 0, pitch: 0, gait: 'idle', jump: false, aim: undefined }, blindTime: 0, thrown: false,
      opts: { radius: CC.radius, height: CC.height, stepHeight: CONFIG.player.stepHeight, wasOnGround: true },
      onGround: true, jumped: false, jumpWait: 0, legLength: 0, stuck: 0, best: Infinity, hop: 0, shoved: 0, yawVel: 0, nudgeX: 0, nudgeZ: 0, dodge: index % 2 ? 1 : -1, crouching: false, returning: false,
      id: spot.id ?? null, net: spot.net ? netState() : null, shown: '', assists: 0, money: 0, ping: null, vest: 0, helmet: false, kit: false,
      isBehind(p) { // arco de ~100° nas costas
        const x = p.x - position.x, z = p.z - position.z, l = Math.hypot(x, z);
        return l > 1e-4 && (x * Math.sin(c.yaw) + z * Math.cos(c.yaw)) / l >= 0.6428;
      },
    };
    list.push(c); bodies.push(body);
    place(c, c.home, true);
    return c;
  }

  function place(c, at, instant) {
    c.position.copy(at); c.velocity.set(0, 0, 0);
    c.yaw = c.homeYaw; c.health = CC.health; c.alive = true; c.state = 'alive'; c.time = 0; c.yawVel = c.nudgeX = c.nudgeZ = 0;
    c.waypoint = c.route ? nearestAhead(c) : 0; c.jumped = false; c.stuck = 0; c.best = Infinity; c.hop = 0; c.jumpWait = 0; c.legLength = 0; c.shoved = 0; c.returning = false; c.blindTime = c.drive.blind = 0; c.thrown = false;
    c.onGround = c.opts.wasOnGround = c.drive.onGround = true; c.crouching = c.drive.crouch = false; c.drive.yaw = c.yaw;
    c.seen = false; c.ghost = 0; c.drive.pitch = 0; c.drive.aim = c.brain ? 1 : 0; c.drive.scope = false;
    const m = c.move; m.x = m.z = m.pitch = 0; m.yaw = c.yaw; m.gait = 'idle'; m.jump = false; m.aim = undefined;
    c.body.active = true; c.body.height = CC.height; c.opts.height = CC.height;
    if (c.net) { c.net.n = 0; c.net.ex = c.net.ey = c.net.ez = 0; c.net.shot = 0; }
    c.spawnAge = instant ? 9 : 0;
    c.rig.root.visible = true;
    c.rig.reset(c.drive);
    if (!instant) { c.rig.scale = 0.15; c.rig.update(0, c.drive); }
  }

  /** Rota fechada: ao nascer, começa pelo ponto seguinte ao mais próximo. */
  function nearestAhead(c) {
    let bi = 0, bd = Infinity;
    c.route.forEach((w, i) => { const d = Math.hypot(w.x - c.position.x, w.z - c.position.z); if (d < bd) { bd = d; bi = i; } });
    return bd < 1.2 ? (bi + 1) % c.route.length : bi;
  }

  const clearLine = (c, x, z) => {
    from.set(c.position.x, c.position.y + 0.6, c.position.z); dir.set(x - from.x, 0, z - from.z);
    const l = dir.length(); if (l < 0.01) return true;
    return !world.raycast(from, dir.multiplyScalar(1 / l), l, rayOut);
  };
  /** Travou ou foi empurrado: volta para o ponto de rota mais próximo com caminho livre. */
  function recover(c) {
    let bi = -1, bd = Infinity;
    for (let i = 0; i < c.route.length; i++) {
      if (i === c.waypoint && c.stuck > 2.5) continue;
      const w = c.route[i], d = Math.hypot(w.x - c.position.x, w.z - c.position.z);
      if (d > REACH && d < bd && clearLine(c, w.x, w.z)) { bd = d; bi = i; }
    }
    if (bi >= 0) { c.waypoint = bi; c.best = Infinity; c.legLength = 0; }
  }

  /** Ofuscado: freia onde está, sem mexer na rota, e no fim retoma de onde parou. */
  function dazed(c, dt) {
    c.blindTime = Math.max(0, c.blindTime - dt);
    const u = clamp(c.blindTime / BLIND_FADE, 0, 1); c.drive.blind = u * u * (3 - 2 * u);
    c.gait = 'idle'; c.stuck = 0; c.best = Infinity;
    if (c.jumpWait > 0) { c.jumpWait = 0; c.jumped = false; c.drive.crouch = c.crouching; } // desiste do pulo que ia dar
    if (c.onGround) { const k = Math.exp(-10 * dt); c.velocity.x *= k; c.velocity.z *= k; }
    c.yawVel *= Math.exp(-12 * dt); c.yaw = wrap(c.yaw + c.yawVel * dt);
  }

  function think(c, dt) {
    if (c.blindTime > 0) { dazed(c, dt); return; }
    let tx = c.home.x, tz = c.home.z, gait = 'idle', want = 0;
    if (c.route) {
      let w = c.route[c.waypoint], d = Math.hypot(w.x - c.position.x, w.z - c.position.z);
      if (d < REACH) { c.waypoint = (c.waypoint + 1) % c.route.length; c.best = Infinity; c.legLength = 0; c.jumped = false; w = c.route[c.waypoint]; d = Math.hypot(w.x - c.position.x, w.z - c.position.z); }
      if (!c.legLength) c.legLength = Math.max(d, 0.1);
      tx = w.x; tz = w.z; gait = GAIT[w.gait] ? w.gait : 'walk'; want = GAIT[gait];
      if (d < c.best - 0.05) { c.best = d; c.stuck = 0; } else c.stuck += dt;
      if (c.stuck > 1.6 && c.hop <= 0) { c.hop = 1.6; c.dodge = -c.dodge; recover(c); }
      if (c.stuck > 9 && !nearPlayer(c, 3)) { respawnAt(c); return; } // último recurso, nunca na cara do jogador
      c.hop -= dt;
      // pulo no meio do trecho, com uma agachadinha antes
      if (gait === 'jump' && !c.jumped && d < c.legLength * 0.5 + 0.9 && c.onGround && Math.hypot(c.velocity.x, c.velocity.z) > 2.6) { c.jumped = true; c.jumpWait = 0.11; }
    } else { // parado: se for empurrado, espera e volta andando para o lugar
      const d = Math.hypot(tx - c.position.x, tz - c.position.z);
      const busy = Math.hypot(tx - playerBody.position.x, tz - playerBody.position.z) < 1.3; // o jogador está no lugar dele
      if (d > 0.35 && !nearPlayer(c, 1.1) && !busy) c.shoved += dt; else if (d <= 0.35 && !c.returning) c.shoved = 0;
      if (c.shoved > 0.9) c.returning = true;
      if (c.returning) { gait = 'walk'; want = clamp(d * 2.6, 0.5, 1.7); if (d < 0.09) { c.returning = false; c.shoved = 0; want = 0; gait = 'idle'; } if (nearPlayer(c, 0.85) || busy) want = 0; c.stuck += dt; if (c.stuck > 12) { c.stuck = 0; c.returning = false; c.home.copy(c.position); } } else c.stuck = 0;
    }
    c.gait = gait;
    let dx = tx - c.position.x, dz = tz - c.position.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    // desvia de corpos à frente
    if (want > 0) {
      for (let i = -1; i < list.length; i++) {
        const o = i < 0 ? playerBody : list[i].body;
        if (o === c.body || !o.active) continue;
        const ox = o.position.x - c.position.x, oz = o.position.z - c.position.z, od = Math.hypot(ox, oz), range = 1.1 + want * 0.35;
        if (od > range || od < 1e-3 || Math.abs(o.position.y - c.position.y) > 1.6 || od > l + 0.3) continue;
        const ahead = (ox * dx + oz * dz) / od;
        if (ahead < 0.2) continue;
        const cross = dx * oz - dz * ox, s = Math.abs(cross) > 0.12 ? -Math.sign(cross) : c.dodge, k = clamp((range - od) / (range - 0.7), 0, 1) * ahead * 1.6;
        dx += -dz * s * k; dz += dx * s * k; const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
      }
    }
    // giro suave: aceleração e velocidade de giro limitadas
    const goal = want > 0 ? Math.atan2(-dx, -dz) : c.homeYaw, err = wrap(goal - c.yaw), turnTop = want > 3 ? 4.6 : 3.6;
    const yv = clamp(err * 6, -turnTop, turnTop);
    c.yawVel += (yv - c.yawVel) * (1 - Math.exp(-12 * dt));
    c.yaw = wrap(c.yaw + c.yawVel * dt);
    const speed = want * clamp(Math.cos(err) * 1.1, want > 0 ? 0.28 : 0, 1);
    const vx = -Math.sin(c.yaw) * speed, vz = -Math.cos(c.yaw) * speed;
    if (c.onGround) { const k = 1 - Math.exp(-(want ? 7 : 10) * dt); c.velocity.x += (vx - c.velocity.x) * k; c.velocity.z += (vz - c.velocity.z) * k; }
    if (c.jumpWait > 0) { c.jumpWait -= dt; if (c.jumpWait <= 0 && c.onGround) { c.velocity.y = JUMP_SPEED; c.onGround = false; } }
    const low = gait === 'crouch';
    if (low !== c.crouching && (low || world.canStand(c.position, CC.radius, CC.height))) c.crouching = low;
    c.drive.crouch = c.crouching || c.jumpWait > 0;
    c.opts.height = c.body.height = c.crouching ? CROUCH_HEIGHT : CC.height;
  }

  /** Corpo dirigido pela IA: obedece a c.move, com o mesmo peso (velocidade) do jogador. */
  function steer(c, dt) {
    const m = c.move, d = c.drive, gun = CONFIG.weapons[c.weapon], w = CONFIG.weight[gun?.weight ?? gun?.category] || CONFIG.weight.rifle;
    c.blindTime = Math.max(0, c.blindTime - dt); c.ghost = Math.max(0, c.ghost - dt);
    const u = clamp(c.blindTime / BLIND_FADE, 0, 1); d.blind = u * u * (3 - 2 * u);
    const low = m.gait === 'crouch';
    if (low !== c.crouching && (low || world.canStand(c.position, CC.radius, CC.height))) c.crouching = low;
    d.crouch = c.crouching; c.opts.height = c.body.height = c.crouching ? CROUCH_HEIGHT : CC.height;
    const top = m.gait === 'idle' ? 0 : c.crouching ? w.walk * CONFIG.player.crouchFactor : m.gait === 'run' ? w.run : w.walk;
    c.gait = m.gait;
    const l = Math.hypot(m.x, m.z), s = (l > 1 ? top / l : top) * (c.pace ?? 1), tx = m.x * s || 0, tz = m.z * s || 0;
    if (c.onGround) { const k = 1 - Math.exp(-(tx || tz ? 11 : 16) * dt); c.velocity.x += (tx - c.velocity.x) * k; c.velocity.z += (tz - c.velocity.z) * k; }
    if (m.jump) { m.jump = false; if (c.onGround && !c.crouching) { c.velocity.y = CONFIG.player.jumpSpeed; c.onGround = false; } }
    c.yaw = wrap(c.yaw + clamp(wrap((Number.isFinite(m.yaw) ? m.yaw : c.yaw) - c.yaw), -BRAIN_TURN * dt, BRAIN_TURN * dt)); c.yawVel = 0;
    d.pitch = clamp(m.pitch || 0, -1.3, 1.3); d.aim = m.aim ?? (m.gait === 'run' ? 0 : 1); d.scope = m.aim === 1 && hasScope(c.weapon); // bot mirando em alguém com arma de luneta
  }

  // ---------- Corpo de outra pessoa ----------
  // Cada posição traz o relógio de quem mandou. O corpo é mostrado um pouco no passado (delay), entre duas posições que já chegaram,
  // e essa folga cresce ou encolhe com o ritmo e a irregularidade da chegada. Se a próxima atrasa, segue em frente por GUESS.
  function netState() {
    return { n: 0, buf: Array.from({ length: KEEP }, () => ({ t: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, flags: 2 })), last16: 0, offset: 0, gap: 0.05, jitter: 0.01, delay: 0.1, at: 0, px: 0, py: 0, pz: 0, ex: 0, ey: 0, ez: 0, shot: 0 };
  }
  let clock = 0;
  const sample = (n, i) => n.buf[(((i % KEEP) + KEEP) % KEEP)];
  /** Chegou uma posição de c: { time (ms, 16 bits), x, y, z, yaw, pitch, flags }. Fora de ordem é ignorada. */
  function pose(c, q) {
    const n = c.net; if (!n || !c.alive) return;
    let t = 0;
    if (n.n) {
      const d = (q.time - n.last16) & 0xffff; if (!d || d >= 0x8000) return;
      const last = sample(n, n.n - 1), step = d / 1000; t = last.t + step;
      if (step < 0.35) n.gap += (step - n.gap) * 0.1;
      if (step > n.gap * 2.5) Object.assign(sample(n, n.n++), last, { t: t - n.gap }); // estava parado: só começou a se mexer agora
    } else { t = 1; n.at = 0; }
    n.last16 = q.time;
    const o = t - clock;
    if (n.n < 1 || Math.abs(o - n.offset) > 1) { n.offset = o; n.at = t - n.delay; } else {
      n.jitter += (Math.abs(o - n.offset) - n.jitter) * 0.08;
      n.offset += (o - n.offset) * (o > n.offset ? 0.3 : 0.03);
    }
    n.delay = clamp(n.gap + 2 * n.jitter + 0.01, 0.04, 0.32);
    const s = sample(n, n.n++); s.t = t; s.x = q.x; s.y = q.y; s.z = q.z; s.yaw = q.yaw; s.pitch = q.pitch; s.flags = q.flags;
  }
  function follow(c, dt) {
    const n = c.net, d = c.drive, p = c.position, v = c.velocity;
    c.blindTime = Math.max(0, c.blindTime - dt); const u = clamp(c.blindTime / BLIND_FADE, 0, 1); d.blind = u * u * (3 - 2 * u);
    n.shot = Math.max(0, n.shot - dt);
    if (!n.n) { v.set(0, 0, 0); d.aim = 1; return; }
    const want = clock + n.offset - n.delay, off = want - n.at - dt;
    n.at = Math.abs(off) > 0.5 ? want : n.at + dt * (1 + clamp(off * 3, -0.12, 0.3)); // o relógio dele anda um pouco mais rápido ou devagar, sem pular
    const top = n.n - 1, low = Math.max(0, n.n - KEEP + 1); let i = top;
    while (i > low && sample(n, i - 1).t > n.at) i--;
    const b = sample(n, i), a = i > low ? sample(n, i - 1) : b, span = b.t - a.t;
    let x = b.x, y = b.y, z = b.z, yaw = b.yaw, pitch = b.pitch, vx = 0, vy = 0, vz = 0;
    if (span > 1e-4) {
      vx = (b.x - a.x) / span; vy = (b.y - a.y) / span; vz = (b.z - a.z) / span;
      const over = n.at - b.t; // > 0: passou da última que chegou
      if (over <= 0) { const k = clamp(1 + over / span, 0, 1); x = a.x + (b.x - a.x) * k; y = a.y + (b.y - a.y) * k; z = a.z + (b.z - a.z) * k; yaw = a.yaw + wrap(b.yaw - a.yaw) * k; pitch = a.pitch + (b.pitch - a.pitch) * k; } else {
        const e = Math.min(over, GUESS); if (vx * vx + vz * vz > 100) vx = vz = 0;
        x += vx * e; z += vz * e; if (!(b.flags & 2)) y += vy * e; if (over > GUESS) vx = vy = vz = 0;
      }
    }
    // O caminho mudou depois de um palpite errado: a diferença some aos poucos. Salto grande (nasceu, voltou) vai direto.
    const jx = n.px + vx * dt - x, jy = n.py + vy * dt - y, jz = n.pz + vz * dt - z, j = jx * jx + jy * jy + jz * jz;
    if (j > 0.0036) { if (j > 6) n.ex = n.ey = n.ez = 0; else { n.ex += jx; n.ey += jy; n.ez += jz; } }
    const k = Math.exp(-14 * dt); n.ex *= k; n.ey *= k; n.ez *= k; n.px = x; n.py = y; n.pz = z;
    if (n.ex * n.ex + n.ey * n.ey + n.ez * n.ez > 6) n.ex = n.ey = n.ez = 0;
    p.set(x + n.ex, y + n.ey, z + n.ez); v.set(vx, vy, vz);
    c.yaw = wrap(yaw); c.yawVel = 0; c.move.yaw = c.yaw; c.move.pitch = d.pitch = clamp(pitch, -1.3, 1.3);
    const f = (n.at >= b.t ? b : a).flags, speed = Math.hypot(vx, vz);
    c.crouching = d.crouch = !!(f & 1); c.onGround = !!(f & 2); c.opts.height = c.body.height = c.crouching ? CROUCH_HEIGHT : CC.height;
    c.gait = speed < 0.3 ? 'idle' : c.crouching ? 'crouch' : speed > 3.6 ? 'run' : 'walk';
    d.aim = f & 4 || n.shot > 0 || c.gait !== 'run' ? 1 : 0;
    d.scope = !!(f & 256) && hasScope(c.weapon); d.lefty = !!(f & 512); // F.scope e F.left em net/wire.js
  }

  const playerBody = { position: player.state.position, velocity: player.state.velocity, radius: CONFIG.player.radius, height: CONFIG.player.standHeight, active: true };
  const nearPlayer = (c, r) => Math.hypot(c.position.x - playerBody.position.x, c.position.z - playerBody.position.z) < r && Math.abs(c.position.y - playerBody.position.y) < 2;

  function move(c, dt) {
    c.velocity.y -= GRAVITY * dt;
    c.opts.wasOnGround = c.onGround && c.velocity.y <= 0;
    const vx = c.velocity.x, vz = c.velocity.z, x = c.position.x, z = c.position.z;
    const r = world.moveBody(c.position, c.velocity, dt, c.opts);
    c.onGround = r.onGround;
    if (c.onGround && c.velocity.y < 0) c.velocity.y = 0;
    if (dt > 0 && r.hitWall) { // velocidade real, para as pernas não correrem contra a parede
      const rx = (c.position.x - x) / dt, rz = (c.position.z - z) / dt;
      if (rx * rx + rz * rz < vx * vx + vz * vz) { c.velocity.x = rx; c.velocity.z = rz; }
    }
    if (c.position.y < -8) { if (c.brain) { c.position.copy(c.home); c.velocity.set(0, 0, 0); } else respawnAt(c); }
  }

  /** Tira a sobreposição dos corpos; a parte do jogador é resolvida também em player.js. */
  function shove(c, x, z, dt) {
    const l = Math.hypot(x, z); if (l < 1e-5 || dt <= 0) return;
    const m = Math.min(l, 0.12);
    push.set(x / l * m / dt, 0, z / l * m / dt);
    const y = c.velocity.y, og = c.opts.wasOnGround; c.opts.wasOnGround = c.onGround;
    world.moveBody(c.position, push, dt, c.opts);
    c.opts.wasOnGround = og; c.velocity.y = y;
  }
  function separate(dt) {
    const nk = 1 - Math.exp(-9 * dt);
    for (let i = 0; i < list.length; i++) { // encostou: o bot cede devagar, com começo e fim suaves
      const a = list[i]; if (!a.alive || a.net || a.puppet) continue; // quem vem da rede está onde a rede diz
      const x = a.position.x - playerBody.position.x, z = a.position.z - playerBody.position.z, d = Math.hypot(x, z);
      const touch = playerBody.active && d > 1e-3 && d < CC.radius + playerBody.radius + 0.05 && Math.abs(a.position.y - playerBody.position.y) < 1.5;
      a.nudgeX += ((touch ? x / d * 1.4 : 0) - a.nudgeX) * nk; a.nudgeZ += ((touch ? z / d * 1.4 : 0) - a.nudgeZ) * nk;
      if (a.nudgeX * a.nudgeX + a.nudgeZ * a.nudgeZ > 1e-3) shove(a, a.nudgeX * dt, a.nudgeZ * dt, dt);
    }
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < list.length; i++) {
      const a = list[i]; if (!a.alive || a.net || a.puppet) continue;
      for (let j = i + 1; j <= list.length; j++) {
        const isP = j === list.length, b = isP ? null : list[j], o = isP ? playerBody : b.body;
        if (!o.active || (!isP && (!b.alive || a.ghost > 0 || b.ghost > 0))) continue;
        if (a.position.y >= o.position.y + o.height || o.position.y >= a.position.y + a.body.height) continue;
        let dx = a.position.x - o.position.x, dz = a.position.z - o.position.z; const d = Math.hypot(dx, dz), min = CC.radius + o.radius;
        if (d >= min) continue;
        const gap = min - d + 0.001;
        if (d < 1e-3) { dx = Math.cos(i * 2.4); dz = Math.sin(i * 2.4); } else { dx /= d; dz /= d; }
        if (isP) { // empurrão leve: cede no máximo ~2,2 m/s
          if (pass === 0) { const g = Math.min(gap, 2.2 * dt); shove(a, dx * g, dz * g, dt); const vn = a.velocity.x * dx + a.velocity.z * dz; if (vn < 0) { a.velocity.x -= dx * vn; a.velocity.z -= dz * vn; } }
        } else {
          shove(a, dx * gap * 0.5, dz * gap * 0.5, dt); shove(b, -dx * gap * 0.5, -dz * gap * 0.5, dt);
          const vn = (a.velocity.x - b.velocity.x) * dx + (a.velocity.z - b.velocity.z) * dz;
          if (vn < 0) { a.velocity.x -= dx * vn * 0.5; a.velocity.z -= dz * vn * 0.5; b.velocity.x += dx * vn * 0.5; b.velocity.z += dz * vn * 0.5; }
        }
      }
    }
  }

  // ---------- Vida ----------
  const free = (p, self) => {
    if (playerBody.active && Math.hypot(p.x - playerBody.position.x, p.z - playerBody.position.z) < 1.5 && Math.abs(p.y - playerBody.position.y) < 2.2) return false;
    for (const o of list) if (o !== self && o.alive && Math.hypot(p.x - o.position.x, p.z - o.position.z) < 0.8 && Math.abs(p.y - o.position.y) < 1.9) return false;
    return true;
  };
  function respawnAt(c) {
    const p = push; p.copy(c.home);
    let ok = free(p, c);
    for (let i = 0; i < 8 && !ok; i++) { // alguém em cima do ponto: nasce ao lado, no mesmo piso
      const a = i * Math.PI / 4; p.set(c.home.x + Math.cos(a) * 1.9, c.home.y, c.home.z + Math.sin(a) * 1.9);
      gOut.y = NaN; ground(p.x, p.y, p.z, gOut);
      if (!(Math.abs(gOut.y - c.home.y) < 0.05) || !free(p, c) || !world.canStand(p, CC.radius, CC.height)) continue;
      from.set(c.home.x, c.home.y + 0.6, c.home.z); dir.set(Math.cos(a), 0, Math.sin(a));
      ok = !world.raycast(from, dir, 1.9 + CC.radius, rayOut);
    }
    if (!ok) return false;
    place(c, dir.copy(p), false);
    evRespawn.character = c; bus.emit('respawn', evRespawn);
    return true;
  }

  /** Recoloca um personagem inteiro, sem animação de nascer. Também funciona com quem está vivo. */
  function revive(c, position, yaw = c.homeYaw) { c.home.copy(position); c.homeYaw = yaw; place(c, c.home, true); }

  /** Troca todos os personagens. `list` e `bodies` são sempre os mesmos arrays; os bonecos são reaproveitados. */
  function load(spots = []) {
    for (const c of list) { group.remove(c.rig.root); spare[c.team].push(c.rig); }
    list.length = bodies.length = 0; named.enemy = named.ally = 0;
    spots.slice(0, MAX_LIST).forEach(make);
    blob.count = detail === 2 ? list.length * 3 : list.length;
    shadows();
  }
  /** Contorno azul dos aliados através da parede (só no Destruição). Inimigo nunca. */
  function setXray(on) { xray = !!on; for (const c of list) c.rig.setXray(xray); }

  /** Contorno de time em volta de todos. Ligado sempre, menos no Battle Royale. */
  function setOutline(on) { lined = !!on; for (const c of list) c.rig.setOutline(lined); }

  const evHit = { character: null, by: 'player', part: '', damage: 0, killed: false, waiting: false, shot: 0, blast: false, weapon: undefined, walls: 0, moving: false, point: new THREE.Vector3(), direction: new THREE.Vector3(), distance: 0, helmet: false };
  const evDeath = { character: null, by: 'player', part: '', weapon: undefined, how: 0, blast: false, position: new THREE.Vector3() }, evRespawn = { character: null };

  /** Granada de luz. Repetir vale o maior tempo restante; morte e reinício limpam. */
  function blind(c, seconds) {
    if (!c || !c.alive || !(seconds > 0)) return;
    c.blindTime = Math.max(c.blindTime, seconds);
  }

  let remote = null; // online: quem decide é o servidor, por aqui passa todo golpe local
  /** O golpe na tela: pano, número, marcador e som. Não tira vida. */
  function announce(c, amount, { part = 'torso', point, direction, distance = 0, blast = false, weapon, walls = 0, moving = false, by = 'player', helmet = c.helmet, shot = 0, waiting = false } = {}, killed = false, quiet = false) {
    if (direction) evHit.direction.copy(direction); else evHit.direction.set(Math.sin(c.yaw), 0, Math.cos(c.yaw));
    if (point) evHit.point.copy(point); else evHit.point.copy(c.position).setY(c.position.y + 1.2);
    evHit.character = c; evHit.shot = shot; evHit.waiting = waiting; evHit.by = by; evHit.part = part; evHit.damage = amount; evHit.killed = killed; evHit.distance = distance; evHit.blast = !!blast; evHit.weapon = weapon; evHit.walls = walls; evHit.moving = moving; evHit.helmet = part === 'head' && !!helmet;
    if (!quiet) { wound(c, killed); bus.emit('hit', evHit); }
  }
  /** Sangue no corpo, com o golpe que está em evHit. O capacete que segurou sangra pouco; o golpe que mata mancha mais. */
  function wound(c, killed) {
    const { part, damage: d, direction, point, blast, helmet } = evHit;
    if (blast) { for (let i = Math.min(5, 1 + Math.round(d / 22)); i > 0; i--) c.rig.wound(i % 3 === 2 ? 'thigh' : i % 3 ? 'torso' : 'arm', null, direction, 0.05 + Math.random() * 0.05); return; }
    const size = (part === 'head' ? 0.07 : 0.066) + 0.05 * Math.min(1, d / 100);
    c.rig.wound(part, point.distanceToSquared(c.position) < 6 ? point : null, direction, killed ? size * 1.5 : part === 'head' && helmet ? 0.05 : size);
  }
  /** info.sure: veio do servidor, com info.health = vida que sobrou; info.quiet: a tela já mostrou este golpe. */
  function damage(c, amount, info = {}) {
    if (!c.alive || !(amount > 0)) return false;
    if ((c.net || c.held) && !info.sure) return remote ? remote(c, amount, info) : false;
    const { part = 'torso', distance = 0, blast = false, weapon, by = 'player' } = info;
    c.health = info.sure ? info.health : Math.max(0, c.health - amount);
    if (c.health < 1e-6) c.health = 0;
    const killed = c.health === 0;
    announce(c, amount, info, killed, true);
    if (!info.quiet) wound(c, killed); // antes de a pose mudar: o furo fica onde a bala entrou
    let dx = evHit.direction.x, dz = evHit.direction.z; const l = Math.hypot(dx, dz);
    if (l < 0.05) { dx = Math.sin(c.yaw); dz = Math.cos(c.yaw); } else { dx /= l; dz /= l; }
    if (killed) {
      c.deaths++; c.blindTime = c.drive.blind = 0;
      c.alive = false; c.state = 'dead'; c.time = 0; c.body.active = false; c.jumpWait = 0; c.drive.crouch = false;
      if (blast) {
        const far = THROW[0] + (THROW[1] - THROW[0]) * clamp(distance / THROW_FAR, 0, 1);
        const room = fallDirection(c, dx, dz, far), away = clamp(dir.x * dx + dir.z * dz + 0.3, 0, 1); // parede atrás: cai de lado, quase sem voo
        const v = Math.min(far, room) * away * DRAG;
        c.velocity.set(dir.x * v, Math.max(0, c.velocity.y) + 1.7 * away * Math.min(1, room / far), dir.z * v); c.thrown = true; c.onGround = false;
        c.rig.die(dir.x, dir.z, c.yaw, 0.52);
      } else {
        fallDirection(c, dx, dz);
        c.rig.die(dir.x, dir.z, c.yaw);
      }
    } else if (blast) {
      const k = clamp(amount / 70, 0, 1); c.rig.blast(dx, dz, c.yaw, k);
      c.velocity.x += dx * 2.2 * k; c.velocity.z += dz * 2.2 * k; // meio passo para trás
    } else c.rig.flinch(part, dx, dz, c.yaw, amount / 45);
    if (!info.quiet) bus.emit('hit', evHit);
    if (killed) { evDeath.character = c; evDeath.by = by; evDeath.part = part; evDeath.weapon = weapon; evDeath.how = info.how ?? 0; evDeath.blast = !!blast; evDeath.position.copy(c.position); bus.emit('death', evDeath); }
    return killed;
  }
  /** Cai na direção do tiro; correndo, o embalo ajuda. Se houver parede, escolhe o lado livre mais próximo. */
  const TRY = [0, 0.5, -0.5, 1, -1, 1.57, -1.57, 2.2, -2.2, Math.PI];
  function fallDirection(c, dx, dz, extra = 0) { // devolve os metros livres além do corpo deitado
    dx += c.velocity.x * 0.14; dz += c.velocity.z * 0.14;
    const base = Math.hypot(dx, dz) > 0.05 ? Math.atan2(dx, dz) : c.yaw;
    from.set(c.position.x, c.position.y + 0.45, c.position.z);
    let far = -1, bestA = base, room = 0;
    for (const t of TRY) {
      dir.set(Math.sin(base + t), 0, Math.cos(base + t));
      const need = 1.75 + extra + Math.max(0, (c.velocity.x * dir.x + c.velocity.z * dir.z) / 7); // corpo deitado + embalo
      const d = (world.raycast(from, dir, need, rayOut) ? rayOut.distance : need) / need;
      if (d > far + 0.03) { far = d; bestA = base + t; room = d * need - 1.75; }
      if (far >= 1) break;
    }
    dir.set(Math.sin(bestA), 0, Math.cos(bestA));
    return Math.max(0, room);
  }

  const out0 = { distance: 0, normal: new THREE.Vector3(), bone: -1 };
  /** ignore: personagem que atirou (ele não acerta a si mesmo), ou um Set com os que a bala já atravessou. */
  function raycast(origin, direction, maxDist, out, ignore) {
    let best = maxDist, found = null;
    const dl = direction.lengthSq() || 1;
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (!c.alive || c === ignore || ignore?.has?.(c)) continue;
      const x = c.position.x - origin.x, y = c.position.y + (c.drive.prone ? 0.3 : 0.9) - origin.y, z = c.position.z - origin.z; // esfera larga que contém qualquer pose
      const t = Math.max(0, (x * direction.x + y * direction.y + z * direction.z) / dl), ex = x - direction.x * t, ey = y - direction.y * t, ez = z - direction.z * t;
      if (ex * ex + ey * ey + ez * ez > 1.7) continue;
      if (c.rig.raycast(origin.x, origin.y, origin.z, direction.x, direction.y, direction.z, best, probe)) {
        best = probe.distance; found = c; out0.distance = best; out0.bone = probe.bone; out0.normal.copy(probe.normal);
      }
    }
    if (!found) return false;
    out.character = found; out.part = BONE_PART[out0.bone]; out.distance = best;
    (out.point ??= new THREE.Vector3()).copy(direction).multiplyScalar(best).add(origin);
    (out.normal ??= new THREE.Vector3()).copy(out0.normal);
    return true;
  }

  // ---------- Quadro ----------
  function animate(c, dt) {
    const rig = c.rig;
    if (c.alive) {
      c.spawnAge += dt;
      if (c.spawnAge < POP) { const u = c.spawnAge / POP - 1; rig.scale = 0.15 + 0.85 * (1 + 2.4 * u * u * u + 1.4 * u * u); } else rig.scale = 1;
    } else if (!c.brain && c.time > CC.corpseTime - SHRINK) { const u = clamp((CC.corpseTime - c.time) / SHRINK, 0, 1); rig.scale = Math.max(u * u * (3 - 2 * u), 0.001); }
    c.drive.yaw = c.yaw; c.drive.onGround = c.onGround;
    rig.update(dt, c.drive);
  }
  const muzzle = new THREE.Vector3();
  /** Boca do cano no mundo, na pose deste quadro. */
  function muzzleOf(c, out = muzzle) { const m = c.rig.muzzle; return (m?.isVector3 ? out.copy(m) : out.fromArray(m ?? MUZZLE)).applyMatrix4(c.rig.bones[13].matrixWorld); }

  function shadows() {
    if (detail === 0) return; // Baixo: sem sombra no chão, nem os raios para achá-lo
    for (let i = 0; i < list.length; i++) {
      const c = list[i], r = c.rig, s = r.root.visible && !c.far ? r.scale : 0;
      gOut.y = c.position.y; gOut.nx = gOut.nz = 0; 
      const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), px = c.position.x + cy * r.pelvis.x + sy * r.pelvis.z, pz = c.position.z - sy * r.pelvis.x + cy * r.pelvis.z;
      from.set(px, c.position.y + 0.5, pz);
      if (s > 0 && world.raycast(from, down, 5, rayOut)) { gOut.y = rayOut.point.y; bn.copy(rayOut.normal); } else bn.set(0, 1, 0);
      const h = Math.max(0, c.position.y - gOut.y), near = 1 - 0.45 * Math.min(1, h / 1.5), lie = c.alive ? 0 : clamp(c.time / 0.7, 0, 1);
      bq.setFromUnitVectors(upV, bn.y > 0.3 ? bn : upV);
      by.setFromAxisAngle(upV, c.yaw + Math.atan2(r.fallDir.x, r.fallDir.z) * (c.alive ? 0 : 1));
      bp.set(px, gOut.y + 0.012, pz); bs.set((0.4 + 0.02 * lie) * near * s, 1, (0.4 + 0.5 * lie) * near * s);
      const wide = detail === 2 ? 1 + 0.25 * (1 - lie) : 1; bs.x *= wide; bs.z *= wide;
      blob.setMatrixAt(i, bm.compose(bp, bq.multiply(by), bs));
      if (detail === 2) for (let k = 0; k < 2; k++) { // Alto: contato macio embaixo de cada pé, some quando o pé sobe
        const f = r.feet[k], e = r.bones[k ? 12 : 9].matrixWorld.elements, up = clamp((e[13] - f.y - 0.085) / 0.16, 0, 1), q = s * (1 - lie) * (1 - up) * (c.onGround ? 1 : 0);
        bn.set(f.nx, Math.sqrt(Math.max(0.05, 1 - f.nx * f.nx - f.nz * f.nz)), f.nz); bq.setFromUnitVectors(upV, bn); by.setFromAxisAngle(upV, f.yaw);
        bp.set(e[12] - Math.sin(f.yaw) * 0.045, f.y + 0.014, e[14] - Math.cos(f.yaw) * 0.045); bs.set(0.105 * q, 1, 0.2 * q);
        blob.setMatrixAt(list.length + i * 2 + k, bm.compose(bp, bq.multiply(by), bs));
      }
    }
    blob.instanceMatrix.needsUpdate = true;
  }

  function update(dt) {
    dt = Math.min(Math.max(dt, 0), 0.1); clock += dt;
    playerBody.active = player.state.alive !== false;
    playerBody.height = CONFIG.player.standHeight + (CROUCH_HEIGHT - CONFIG.player.standHeight) * (player.state.crouch || 0);
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.shown !== c.weapon) { c.shown = c.weapon; c.rig.setWeapon?.(c.weapon); }
      if (c.puppet) { if (!c.alive) c.time += dt; continue; }
      if (c.alive && c.net) { follow(c, dt); continue; }
      if (c.alive) { if (c.brain) steer(c, dt); else think(c, dt); move(c, dt); continue; }
      c.time += dt;
      if (c.brain && c.time > SETTLED && c.onGround) continue; // corpo parado até a próxima rodada
      if (c.state === 'dead') {
        const k = Math.exp(-DRAG * dt); // embalo do corpo
        if (c.thrown && dt > 0) { // jogado pela explosão: velocidade média do quadro, para a distância ser igual em qualquer FPS
          const m = (1 - k) / (DRAG * dt); c.velocity.x *= m; c.velocity.z *= m;
          move(c, dt); c.velocity.x *= k / m; c.velocity.z *= k / m;
        } else { c.velocity.x *= k; c.velocity.z *= k; move(c, dt); }
        if (c.time < 1.2) { // parede no caminho da queda: o corpo recua aos poucos em vez de atravessar
          const f = c.rig.fallDir, cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
          dir.set(cy * f.x + sy * f.z, 0, -sy * f.x + cy * f.z); from.set(c.position.x, c.position.y + 0.3, c.position.z);
          if (world.raycast(from, dir, 1.6, rayOut)) { const back = (rayOut.distance - 1.6) * (1 - Math.exp(-9 * dt)); shove(c, dir.x * back, dir.z * back, dt); }
        }
        if (c.time >= CC.corpseTime && !c.brain) { c.state = 'gone'; c.rig.root.visible = false; }
      } else if (c.time >= CC.respawn) respawnAt(c);
    }
    separate(dt);
    for (let i = 0; i < list.length; i++) {
      const c = list[i]; if (!c.rig.root.visible || !(c.alive || !c.brain || c.time <= SETTLED + 0.1)) { c.late = 0; continue; }
      if (c.skip) { c.late += dt; continue; } // longe: o tempo pulado entra no próximo quadro, senão as pernas ficam para trás do corpo
      animate(c, Math.min(dt + c.late, 0.2)); c.late = 0;
    }
    shadows();
  }

  function reset() { for (const c of list) { place(c, c.home, true); c.deaths = 0; } shadows(); }
  /** 0 Baixo: cor chapada, malha enxuta, sem sombra. 1 Médio. 2 Alto: relevo, costuras, brilho e sombra de contato. Contorno e hitbox iguais em todos. */
  function setQuality(q) {
    detail = clamp(Math.round(q?.detail ?? 1), 0, 2);
    if (world.sun?.position) sunDirection.value.copy(world.sun.position).sub(world.sun.target ? world.sun.target.position : down.set(0, 0, 0)).normalize();
    down.set(0, -1, 0);
    for (const c of list) c.rig.setDetail(detail);
    blob.visible = detail > 0; blob.count = detail === 2 ? list.length * 3 : list.length; blob.material.opacity = detail === 2 ? 0.5 : 0.6;
    shadows();
  }

  load(world.bots);
  return { group, list, bodies, load, revive, setXray, setOutline, muzzle: muzzleOf, raycast, damage, blind, update, reset, setQuality,
    pose, announce, /** fn(c, dano, info): recebe os golpes locais em quem vem da rede e devolve se mataria. */ setRemote(fn) { remote = fn; } };
}
