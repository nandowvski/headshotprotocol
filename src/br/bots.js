// Bots fáceis do Battle Royale: rodam só em quem é o servidor. Sem malha de caminhos: andam para um ponto, sentem a parede e contornam.
// Longe da câmera deslizam pelo relevo, sem colisão, para 31 deles não pesarem.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { createPathfinder } from './caminho.js';
import { LEVELS } from './nivel.js';
import { gunTier, bodyDamage, BOT_PACE } from './regras.js';
import { hasScope } from '../net/wire.js';

const NEAR = 120, FAR = 140; // m: dentro de NEAR anda com colisão, fora de FAR desliza
const FEEL = [0, 0.6, -0.6, 1.15, -1.15, 1.8, -1.8];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createBots({ world, characters, player, server, bus, info, smoke = null, random = Math.random, report = null, level = LEVELS.facil }) {
  const SIGHT = level.sight;
  const ray = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), surface: '' };
  const from = new THREE.Vector3(), dir = new THREE.Vector3(), end = new THREE.Vector3(), to = new THREE.Vector3();
  const evShot = { character: null, weapon: '', origin: new THREE.Vector3(), end, hit: null, surface: '', normal: ray.normal };
  const route = createPathfinder(world);
  const open = info.posts, minds = [];
  const between = (a, b) => a + random() * (b - a);

  /** c: o personagem; a: o ator no servidor. */
  function add(c, a) { c.pace = BOT_PACE; minds.push({ c, a, wait: random() * 0.2, goal: null, until: 0, bend: 0, bendFor: 0, best: Infinity, stuck: 0, gunAt: 0, foe: null, seenFor: 0, cool: 0, burst: 0, mag: 20, rest: 0, heal: 0, loots: 0, idle: 0, air: null }); }
  const eye = (a, out) => out.set(a.pos.x, a.pos.y + (a.state === 'down' ? 0.7 : a.prone ? 0.4 : a.low ? 1.05 : 1.5), a.pos.z);

  function sees(a, b) {
    eye(a, from); eye(b, dir).sub(from); const l = dir.length(); if (l > SIGHT || l < 0.01) return l < 1;
    dir.multiplyScalar(1 / l); return !world.raycast(from, dir, l - 0.3, ray, true) && !hidden(l) && !smoke?.blocks(from, to.copy(from).addScaledVector(dir, l));
  }
  /** Moita no caminho? Só tampa a visão: quem está dentro some até de perto, menos a 3 m. l: distância até o alvo; `from` e `dir` já estão prontos. */
  const patch = new Map(), CELL = 8; for (const b of info.bushes ?? []) { const k = `${Math.floor(b.x / CELL)},${Math.floor(b.z / CELL)}`; patch.has(k) ? patch.get(k).push(b) : patch.set(k, [b]); }
  function hidden(l) {
    if (l < 3) return false; let last = '';
    for (let d = 2; d < l + 4; d += 4) { // anda pela linha olhando os canteiros em volta
      const x = from.x + dir.x * Math.min(d, l), z = from.z + dir.z * Math.min(d, l), i = Math.floor(x / CELL - 0.5), k = Math.floor(z / CELL - 0.5), id = `${i},${k}`; if (id === last) continue; last = id;
      for (let u = 0; u < 2; u++) for (let v = 0; v < 2; v++) for (const b of patch.get(`${i + u},${k + v}`) ?? []) { const t = Math.min(l, (b.x - from.x) * dir.x + (b.z - from.z) * dir.z); if (t > 1.2 && Math.hypot(from.x + dir.x * t - b.x, from.z + dir.z * t - b.z) < b.s * 0.72 && from.y + dir.y * t < b.y + b.s * 0.68) return true; }
    }
    return false;
  }
  function setGoal(m, x, z, time = 40) { m.goal = { x, z }; m.until = time; m.best = Infinity; m.stuck = 0; }
  function chooseGoal(m) {
    const { a } = m, p = a.pos, z = server.zone, out = Math.hypot(p.x - z.x, p.z - z.z);
    if (out > z.r - 12) { const q = random() * 6.283, r = Math.max(0, Math.min(z.r * 0.55, z.r - 14)) * Math.sqrt(random()); setGoal(m, z.x + Math.cos(q) * r, z.z + Math.sin(q) * r, 60); return; }
    const lead = server.list.find((q) => q.team === a.team && q !== a && (q.state === 'play') && (!q.bot || q.id < a.id));
    if (lead && a.gun) { const d = Math.hypot(p.x - lead.pos.x, p.z - lead.pos.z); if (d > 9) { setGoal(m, lead.pos.x + between(-5, 5), lead.pos.z + between(-5, 5), d > 60 ? 12 : 4); return; } if (random() < 0.6) { m.idle = between(0.8, 2.5); return; } }
    if (a.gun && random() < 0.25) { m.idle = between(1.5, 5); return; }
    // o ponto aberto mais perto dentro da zona, com um pouco de acaso
    let best = null, bd = Infinity;
    for (let i = 0; i < 18; i++) { const s = open[Math.floor(random() * open.length)], d = Math.hypot(s.x - p.x, s.z - p.z) + (Math.hypot(s.x - z.x, s.z - z.z) > z.r - 10 ? 999 : 0); if (d > 6 && d < bd) { bd = d; best = s; } }
    if (best && bd < 900) setGoal(m, best.x, best.z, 45); else setGoal(m, z.x + between(-z.r, z.r) * 0.5, z.z + between(-z.r, z.r) * 0.5, 30);
  }
  /** Chegou num ponto: pega a melhor coisa por perto. Nunca lendário nem o Souvenir. */
  function loot(m) {
    const { a, c } = m; let gun = null, gd = 15, gear = null, hd = 10;
    for (const it of server.items.values()) {
      const d = Math.hypot(it.x - a.pos.x, it.z - a.pos.z); if (it.tier === 2 || d > 15) continue;
      if (it.kind === 'gun' && d < gd && (!a.gun || gunTier(it.what) > gunTier(a.gun))) { gd = d; gun = it; }
      if ((it.kind === 'vest' ? !a.vest : it.kind === 'helmet' && !a.helmet) && d < hd && random() < 0.5) { hd = d; gear = it; }
    }
    if (gun) { server.handle(a.id, { type: 'take', item: gun.id }); arm(m, gun.what); }
    if (gear) server.handle(a.id, { type: 'take', item: gear.id });
  }
  function arm(m, id) { m.a.gun = id; m.c.weapon = id; m.mag = CONFIG.weapons[id].mag; m.cool = 1; }

  /** Sente o caminho à frente e desvia. */
  function steer(m, yaw) {
    const p = m.a.pos, blocked = (a, h, l) => { from.set(p.x, p.y + h, p.z); dir.set(-Math.sin(a), 0, -Math.cos(a)); return world.raycast(from, dir, l, ray) && ray.normal.y < 0.6; };
    if (m.bendFor > 0) { m.bendFor -= 0.18; if (!blocked(yaw + m.bend, 0.9, 1.5)) return yaw + m.bend; }
    for (const f of FEEL) {
      if (blocked(yaw + f, 0.9, 2.4)) continue;
      if (blocked(yaw + f, 0.3, 1.3) && ray.normal.y < 0.6) m.c.move.jump = true; // coisa baixa: pula
      m.bend = f; m.bendFor = f ? 0.8 : 0; return yaw + f;
    }
    m.bend = Math.PI; m.bendFor = 0.8; return yaw + Math.PI;
  }

  /** Quem este bot vai levantar. Pessoa caída vem antes de tudo, até de uma briga; bot caído, só sem inimigo à vista. Vai um só: o mais perto. */
  function patient(m) {
    let best = null, bd = 160;
    for (const q of server.list) {
      if (q.team !== m.a.team || q === m.a || q.state !== 'down' || (q.helper && q.helper !== m.a) || (q.bot && m.foe) || server.inRed(q.pos)) continue;
      const d = Math.hypot(q.pos.x - m.a.pos.x, q.pos.z - m.a.pos.z) - (q.bot ? 0 : 1000); if (d >= bd) continue;
      const mine = Math.hypot(q.pos.x - m.a.pos.x, q.pos.y - m.a.pos.y, q.pos.z - m.a.pos.z) - (m.save === q ? 4 : 0); // quem já está indo não troca à toa
      if (minds.some((o) => o !== m && o.a.team === m.a.team && o.a.state === 'play' && !(q.bot && o.foe) && Math.hypot(q.pos.x - o.a.pos.x, q.pos.y - o.a.pos.y, q.pos.z - o.a.pos.z) - (o.save === q ? 4 : 0) < mine)) continue;
      bd = d; best = q;
    }
    return best;
  }
  /** Corre até o caído e levanta. Todo quadro, para fazer curva em porta sem passar do ponto. */
  function rescue(m, dt) {
    const { a, c } = m, p = a.pos, q = m.save, mv = c.move, x = q.pos.x - p.x, z = q.pos.z - p.z, d = Math.hypot(x, z), level = Math.abs(q.pos.y - p.y) < 1.4;
    m.foe = null; m.idle = 0; m.goal = null; mv.pitch = 0; mv.aim = 0;
    if (d < (a.helping === q.id ? 2 : 1.5) && level) { mv.x = mv.z = 0; mv.gait = 'crouch'; mv.yaw = Math.atan2(-x, -z); m.way = null; if (!q.helper) server.handle(a.id, { type: 'help', to: q.id, on: true }); return; }
    mv.gait = 'run'; let yaw = Math.atan2(-x, -z); m.look = (m.look ?? 0) - dt;
    if (c.puppet) m.way = null;
    else if (d < 45) {
      if (m.look <= 0 && (!m.way?.length || Math.hypot(m.aim.x - q.pos.x, m.aim.z - q.pos.z) > 1.5 || m.lag > 1.2)) { m.way = route(p, q.pos); m.aim = { x: q.pos.x, z: q.pos.z }; m.look = m.way ? 0.6 : 2; m.lag = 0; }
      while (m.way?.length && Math.hypot(m.way[0].x - p.x, m.way[0].z - p.z) < 0.55) { m.way.shift(); m.lag = 0; }
      if (m.way?.length) { const w = m.way[0]; yaw = Math.atan2(p.x - w.x, p.z - w.z); m.lag = (m.lag ?? 0) + dt; if (m.lag > 0.7 && w.y > p.y + 0.3) mv.jump = true; mv.yaw = yaw; mv.x = -Math.sin(yaw); mv.z = -Math.cos(yaw); return; }
    }
    if ((m.feel = (m.feel ?? 0) - dt) <= 0) { m.feel = 0.18; m.course = c.puppet ? yaw : steer(m, yaw); } mv.yaw = m.course; mv.x = -Math.sin(m.course); mv.z = -Math.cos(m.course);
  }

  function think(m, dt) {
    const { a, c } = m, p = a.pos, mv = c.move;
    if (a.state === 'down') { mv.gait = 'crouch'; mv.aim = 0; if (random() < 0.1 || !m.goal) m.goal = { x: p.x + between(-8, 8), z: p.z + between(-8, 8) }; const y = Math.atan2(p.x - m.goal.x, p.z - m.goal.z); mv.yaw = y; mv.x = -Math.sin(y) * 0.45; mv.z = -Math.cos(y) * 0.45; m.foe = m.save = null; if (a.helper) mv.x = mv.z = 0; return; }
    if ((m.save = patient(m))) return; // amigo caído: rescue() leva até ele
    // Inimigo: o mais perto que ele enxerga.
    let foe = null, fd = a.gun ? SIGHT : 9;
    for (const q of server.list) {
      if (q.team === a.team || (q.state !== 'play' && !(q.state === 'down' && m.foe === q && m.grim)) || q.shield > 0) continue;
      const d = Math.hypot(q.pos.x - p.x, q.pos.y - p.y, q.pos.z - p.z) * (q === m.foe ? 0.8 : 1); if (d < fd && sees(a, q)) { fd = d; foe = q; }
    }
    if (m.c.blindTime > 0.3) foe = null; // flashbang: não enxerga ninguém
    if (foe !== m.foe) { m.foe = foe; m.seenFor = 0; m.cool = between(0.7, 1.4) * (foe?.bot ? 1 : level.react); m.grim = random() < 0.25; m.strafe = random() < 0.5 ? 1 : -1; }
    if (foe) {
      m.seenFor += dt; m.heal = 0; const x = foe.pos.x - p.x, z = foe.pos.z - p.z, d = Math.hypot(x, z), yaw = Math.atan2(-x, -z);
      mv.yaw = yaw; mv.pitch = Math.atan2(foe.pos.y - p.y - (foe.state === 'down' ? 0.6 : 0.1), Math.max(d, 0.5)); mv.aim = 1;
      if (!a.gun) { mv.gait = 'run'; const y = d < 1.3 ? null : steer(m, yaw); mv.x = y === null ? 0 : -Math.sin(y); mv.z = y === null ? 0 : -Math.cos(y); return; }
      if ((m.goFor = (m.goFor ?? 0) - dt) <= 0) { m.go = m.go ? 0 : (m.strafe = random() < 0.4 ? -m.strafe : m.strafe); m.goFor = m.go ? between(0.9, 2) : between(0.5, 1.1); } const go = m.go; // anda de lado um trecho inteiro, para e atira
      mv.gait = go ? 'walk' : m.goFor > 0.7 && d < 25 ? 'crouch' : 'walk'; const y = yaw + go * 1.57; mv.x = go ? -Math.sin(y) : 0; mv.z = go ? -Math.cos(y) : 0;
      if (d > 45) { const f = steer(m, yaw); mv.gait = 'run'; mv.x = -Math.sin(f); mv.z = -Math.cos(f); }
      return;
    }
    mv.pitch = 0; mv.aim = undefined;
    if (server.inRed(p) && !(m.flee > server.time)) { const r = server.red, l = Math.hypot(p.x - r.x, p.z - r.z) || 1, k = (r.r + 16) / l; m.flee = server.time + 5; m.idle = 0; setGoal(m, r.x + (p.x - r.x) * k, r.z + (p.z - r.z) * k, 9); } // zona vermelha: corre para fora dela
    if (!(m.flee > server.time) && a.hp < 70 && !m.foe && a.gun) { mv.x = mv.z = 0; mv.gait = 'crouch'; if ((m.heal += dt) > 5) { m.heal = 0; server.handle(a.id, { type: 'heal', what: 'bandagem' }); } if (Math.hypot(p.x - server.zone.x, p.z - server.zone.z) < server.zone.r) return; }
    if (m.idle > 0) { m.idle -= dt; mv.x = mv.z = 0; mv.gait = 'idle'; if (random() < 0.06) mv.yaw = c.yaw + between(-1.4, 1.4); return; }
    if (!m.goal || (m.until -= dt) <= 0) { chooseGoal(m); if (!m.goal) return; }
    const x = m.goal.x - p.x, z = m.goal.z - p.z, d = Math.hypot(x, z);
    if (d < 1.8) { m.goal = null; if (!a.gun || m.loots < 4) { m.loots++; loot(m); m.idle = between(0.5, 1.6); } return; }
    if (d < m.best - 0.4) { m.best = d; m.stuck = 0; } else if ((m.stuck += dt) > 3.5) { m.goal = null; m.bend = between(-2.5, 2.5); m.bendFor = 1.5; return; }
    if (!a.gun && server.time - m.landed > 28) { loot(m); if (!a.gun) arm(m, random() < 0.6 ? 'glock' : 'r9'); }
    const yaw = c.puppet ? Math.atan2(-x, -z) : steer(m, Math.atan2(-x, -z)); mv.yaw = yaw; mv.x = -Math.sin(yaw); mv.z = -Math.cos(yaw); mv.gait = 'run';
  }

  /** Aperta o gatilho: a chance decide, e quem está perto vê e ouve o tiro. */
  function shoot(m, dt, seen, here) { // seen: alguém da partida está perto; here: eu estou
    const { a, c } = m, q = m.foe; if (!q || a.state !== 'play' || m.seenFor < (q?.bot ? 0.35 : 0.35 * level.react)) return; m.cool -= dt; if (m.cool > 0) return;
    const d = Math.hypot(q.pos.x - a.pos.x, q.pos.y - a.pos.y, q.pos.z - a.pos.z), w = CONFIG.weapons[a.gun];
    if (!a.gun) { if (d < 1.7) { m.cool = 1; c.rig.jab = 1; server.hurt(q, a, 'none', 'torso', 20); report?.(a.id, 4, 'none', a.pos); if (here) bus.emit('knifeHit', { weapon: 'none', heavy: false, target: 'character', point: end.set(q.pos.x, q.pos.y + 1.2, q.pos.z), normal: ray.normal.set(0, 1, 0), surface: null, fist: true }); } return; }
    if (Math.abs(wrap(c.yaw - c.move.yaw)) > 0.3) return;
    if (m.mag <= 0) { m.mag = w.mag; m.cool = w.reload + 0.6; m.burst = 0; if (seen) report?.(a.id, 3, a.gun, a.pos); if (here) bus.emit('botReload', { character: c, weapon: a.gun }); return; }
    m.mag--; m.burst++; const run = q.speed > 2.5 ? 0.6 : 1, chance = Math.min(0.9, Math.max(0.05, 0.42 - d / (q.bot ? 130 : level.far)) * (q.bot ? 1 : level.aim)) * run * (q.prone ? 0.62 : q.low ? 0.8 : 1) * (q.bot ? 0.9 : 0.72), hit = random() < chance;
    const long = w.auto ? 3 + Math.floor(random() * 4) : 1 + Math.floor(random() * 2);
    m.cool = m.burst >= long ? (m.burst = 0, between(0.7, 1.5) * (q.bot ? 1 : level.react)) : w.boltTime ? w.boltTime + between(0.4, 1.2) : Math.max(60 / w.rpm, w.auto ? 0.09 : 0.28);
    const r = random(), part = r < (q.bot ? 0.06 : level.head) ? 'head' : r < 0.7 ? 'torso' : 'leg', tall = q.state === 'down' ? 0.5 : part === 'head' ? 1.6 : part === 'torso' ? 1.15 : 0.5;
    end.set(q.pos.x, q.pos.y + tall, q.pos.z); if (!hit) { const s = 0.5 + d * 0.03; end.x += between(-s, s); end.y += between(-0.4, s); end.z += between(-s, s); }
    characters.muzzle(c, evShot.origin); evShot.character = c; evShot.weapon = a.gun; evShot.hit = null;
    if (seen) {
      dir.copy(end).sub(evShot.origin); const l = dir.length(); dir.multiplyScalar(1 / l); world.smashLine(evShot.origin, dir, hit ? l : 160);
      if (!hit) { if (world.raycast(evShot.origin, dir, 160, ray)) { end.copy(ray.point); evShot.hit = 'world'; evShot.surface = ray.surface; } else end.copy(evShot.origin).addScaledVector(dir, 160); } else evShot.hit = 'character';
      report?.(a.id, evShot.hit === 'world' ? 1 : evShot.hit ? 2 : 0, a.gun, end); if (here) bus.emit('botShot', evShot); m.shown = 1.2;
    }
    if (hit) server.hurt(q, a, a.gun, part, bodyDamage(a.gun, part, d), { direction: { x: dir.x, y: dir.y, z: dir.z } });
  }

  return {
    minds, add,
    /** eyes: de onde a minha câmera olha; people: onde estão as outras pessoas. */
    update(dt, eyes, people = []) {
      for (const m of minds) {
        const { a, c } = m; if (a.state === 'air' || a.state === 'wait' || a.state === 'out') { m.foe = m.goal = m.save = m.way = null; continue; }
        const d0 = Math.hypot(a.pos.x - eyes.x, a.pos.z - eyes.z); let d = d0; for (const p of people) d = Math.min(d, Math.hypot(a.pos.x - p.x, a.pos.z - p.z));
        if (c.puppet ? d < NEAR && world.canStand(a.pos, 0.36, 1.8) : false) { c.puppet = false; c.onGround = true; c.velocity.y = 0; } else if (!c.puppet && d > FAR && c.onGround) c.puppet = true;
        if (a.gun ? c.weapon !== (a.state === 'down' ? 'none' : a.gun) : c.weapon !== 'none') c.weapon = a.state === 'down' ? 'none' : a.gun || 'none';
        const pace = c.puppet ? 0.35 : 0.18; m.wait -= dt; if (m.wait <= 0) { think(m, pace); m.wait += pace; }
        if (m.save && a.state === 'play') { if (m.save.state === 'down') rescue(m, dt); else { m.save = m.way = null; m.wait = 0; } }
        shoot(m, dt, d < 170, d0 < 170);
        if (c.puppet) { // desliza
          const w = CONFIG.weight[CONFIG.weapons[c.weapon]?.category] ?? CONFIG.weight.rifle, s = c.move.gait === 'run' ? w.run : c.move.gait === 'idle' ? 0 : w.walk, k = Math.min(1, dt * 8), pace = BOT_PACE;
          c.velocity.set(c.move.x * s * pace, 0, c.move.z * s * pace); a.pos.x += c.velocity.x * dt; a.pos.z += c.velocity.z * dt; a.pos.y += (world.groundAt(a.pos.x, a.pos.z) - a.pos.y) * k; c.yaw = wrap(c.yaw + wrap(c.move.yaw - c.yaw) * k); c.onGround = true;
          c.crouching = c.drive.crouch = c.move.gait === 'crouch'; c.drive.aim = m.foe ? 1 : 0; c.drive.scope = !!m.foe && hasScope(c.weapon);
        }
        a.speed = Math.hypot(c.velocity.x, c.velocity.z); a.low = c.crouching;
      }
    },
    /** Alguém caiu: os amigos dele decidem já, sem esperar a vez. */
    alarm(q) { for (const m of minds) if (m.a.team === q.team) m.wait = 0; },
    /** Chegou ao chão: começa sem nada. */
    landed(a) { const m = minds.find((q) => q.a === a); if (!m) return; m.landed = server.time; m.loots = 0; m.goal = null; m.foe = null; m.heal = 0; a.gun = ''; const s = near(a.pos); if (s) setGoal(m, s.x, s.z, 25); },
  };
  function near(p) { let b = null, bd = 90; for (const s of open) { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < bd) { bd = d; b = s; } } return b; }
}
