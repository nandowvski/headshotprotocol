// Granadas no ar: voo, quique, pavio, dano da explosão e quem fica cego com a flashbang.
// Passo fixo: a mesma jogada cai no mesmo lugar em qualquer FPS.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { blastDamage, flashStrength, friendly } from './ballistics.js';
import { worldModel } from './view/grenades.js';

const STEP = 1 / 120, RADIUS = 0.06, GRAVITY = 15, MAX = 6;
const BOUNCE = { sand: 0.28, concrete: 0.46, metal: 0.5, wood: 0.4 };
const SLIDE = 0.72; // quanto sobra da velocidade ao longo da superfície depois de um quique
const HEIGHTS = [1.05, 1.6, 0.4]; // pontos do corpo que a explosão precisa enxergar

export function createGrenades({ scene, camera, world, characters, player, effects, bus }) {
  const ray = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), surface: '' };
  const dir = new THREE.Vector3(), to = new THREE.Vector3(), eye = new THREE.Vector3(), look = new THREE.Vector3();
  const pool = [];
  for (const id of ['he', 'flash', 'smoke']) for (let i = 0; i < MAX; i++) {
    const mesh = worldModel(id);
    mesh.name = 'granada'; mesh.visible = false;
    scene.add(mesh);
    pool.push({ id, mesh, live: false, rest: false, fuse: 0, rolled: 0, surface: 'sand', pos: new THREE.Vector3(), prev: new THREE.Vector3(), vel: new THREE.Vector3(), axis: new THREE.Vector3(1, 0, 0), spin: 0 });
  }
  let mode = null; // regras próprias do modo (CONFIG.modes.destruicao.grenades); null = treino
  let left = 0; // sobra de tempo menor que um passo
  const evBounce = { weapon: '', position: null, surface: '', speed: 0 };
  const evExplode = { position: new THREE.Vector3(), surface: '' }, evSmoke = { position: new THREE.Vector3() }, evFlash = { position: new THREE.Vector3(), blind: 0, time: 0 };
  const hit = { part: 'torso', point: new THREE.Vector3(), direction: new THREE.Vector3(), distance: 0, blast: true, weapon: 'he', by: 'player' };

  /** Vê o alvo a partir do ponto? */
  function sees(from, x, y, z) {
    to.set(x - from.x, y - from.y, z - from.z);
    const d = to.length();
    return d < 0.05 || !world.raycast(from, to.multiplyScalar(1 / d), d - 0.05, ray, true); // o vidro não protege
  }

  // Online: a mesma jogada voa em todas as telas, a partir dos mesmos números arredondados. net = { thrown(id, origem, direção, forma, embalo) → número, boom(número, lugar) }.
  let net = null;
  const from = new THREE.Vector3(), way = new THREE.Vector3(), push = new THREE.Vector3();
  const round = (v) => v.set(Math.round(v.x * 1000) / 1000, Math.round(v.y * 1000) / 1000, Math.round(v.z * 1000) / 1000);
  /** by = quem jogou: 'player' ou o personagem. velocity: embalo de quem jogou, quando vem da rede. */
  function throwOne(id, origin, direction, kind, by = 'player', velocity = null) {
    let g = null;
    for (const p of pool) if (p.id === id && !p.live) { g = p; break; }
    if (!g) return;
    push.copy(velocity ?? (by === 'player' ? player.state.velocity : by.velocity));
    if (net && by === 'player') { origin = round(from.copy(origin)); direction = round(way.copy(direction)); g.tag = net.thrown(id, origin, direction, kind, round(push)); }
    if (mode?.thrown && by === 'player') { origin = round(from.copy(origin)); direction = round(way.copy(direction)); mode.thrown(id, origin, direction, kind, round(push)); }
    const cfg = CONFIG.weapons[id], t = mode && kind === 'long' ? mode : cfg[kind];
    // Sai um pouco à frente da mão; encostado na parede, sai antes dela.
    world.smashLine?.(origin, direction, 0.6 + RADIUS); // encostado na janela
    const room = world.raycast(origin, direction, 0.6 + RADIUS, ray) ? Math.max(ray.distance - RADIUS * 2, 0) : 0.6;
    g.pos.copy(origin).addScaledVector(direction, room);
    if (kind === 'short' && !world.raycast(g.pos, dir.set(0, -1, 0), 0.4 + RADIUS, ray)) g.pos.y -= 0.35;
    g.prev.copy(g.pos);
    g.vel.copy(direction); g.vel.y += t.up;
    g.vel.normalize().multiplyScalar(t.speed).addScaledVector(push, 0.6);
    g.by = by; g.wait = !!mode && kind === 'long'; g.touched = false; g.air = 0; g.dud = false;
    g.axis.set(-direction.z, 0.25, direction.x).normalize();
    g.spin = kind === 'long' ? -11 : -5;
    g.fuse = mode?.fuse[id] ?? cfg.fuse; g.rest = false; g.live = true; g.rolled = 0;
    g.mesh.visible = true; g.mesh.position.copy(g.pos); g.mesh.quaternion.identity();
  }

  function move(g) {
    if (!g.dud && (g.by === 'player' ? player.state.alive === false : g.by.alive === false)) g.dud = true; // quem jogou morreu: estoura, mas não machuca (Nando, 30/12)
    g.prev.copy(g.pos);
    g.fuse -= STEP; g.air += STEP;
    if (g.wait && !g.touched && g.fuse < mode.touch && g.air < mode.limit) g.fuse = mode.touch; // lance longo: não explode antes de chegar
    if (g.fuse <= 0) { detonate(g); return; }
    if (g.rest) return;
    g.vel.y -= GRAVITY * STEP;
    let time = STEP;
    for (let i = 0; i < 3 && time > 1e-6; i++) {
      const speed = g.vel.length();
      if (speed < 1e-4) return;
      dir.copy(g.vel).multiplyScalar(1 / speed);
      const reach = speed * time;
      if (!world.raycast(g.pos, dir, reach + RADIUS * 6, ray)) { g.pos.addScaledVector(g.vel, time); return; }
      const into = -g.vel.dot(ray.normal), slope = into / speed; // de raspão, a borda encosta bem antes do centro
      const free = slope > 1e-3 ? ray.distance - RADIUS / slope : reach;
      if (free >= reach) { g.pos.addScaledVector(g.vel, time); return; }
      if (ray.pane >= 0 && world.smash(ray, dir)) { i--; continue; } // vidro de janela: quebra e segue no mesmo embalo, para voar igual em todas as telas
      if (free > 0) g.pos.addScaledVector(dir, free);
      const gap = to.copy(g.pos).sub(ray.point).dot(ray.normal);
      if (gap < RADIUS) g.pos.addScaledVector(ray.normal, RADIUS - gap);
      time -= Math.max(free, 0) / speed;
      g.surface = ray.surface;
      g.touched = true;
      if (into <= 0) { g.pos.addScaledVector(ray.normal, 0.002); continue; }
      const back = into > 0.9 ? BOUNCE[ray.surface] ?? 0.4 : 0;
      const slide = into > 0.9 ? SLIDE : Math.exp(-STEP * (ray.surface === 'sand' ? 7 : 2.6)); // quique ou rolagem
      g.vel.addScaledVector(ray.normal, into).multiplyScalar(slide).addScaledVector(ray.normal, into * back);
      if (into > 0.9) {
        g.spin *= 0.7;
        evBounce.weapon = g.id; evBounce.position = g.pos; evBounce.surface = ray.surface; evBounce.speed = into;
        bus.emit('bounce', evBounce);
      } else if (ray.normal.y > 0.7) {
        g.spin = -g.vel.length() / RADIUS;
        if (g.vel.length() < 0.25) { g.rest = true; g.spin = 0; }
      }
    }
  }

  function detonate(g) {
    g.live = false; g.mesh.visible = false;
    if (g.id === 'he') explode(g); else if (g.id === 'flash') dazzle(g); else { evSmoke.position.copy(g.pos); bus.emit('smoke', evSmoke); }
  }

  function explode(g) {
    const cfg = CONFIG.weapons.he;
    evExplode.position.copy(g.pos); evExplode.surface = g.surface;
    eye.copy(g.pos); eye.y += 0.12; // um pouco acima do chão, para a beirada de um degrau não proteger
    bus.emit('explode', evExplode);
    if (net) { if (g.by === 'player') net.boom(g.tag, g.pos); return; } // o dano vem do servidor
    if (g.dud) return;
    if (mode?.mine && g.by !== 'player') return; // Battle Royale: o dano é contado na tela de quem jogou
    for (const c of characters.list) {
      if (!c.alive) continue;
      const p = c.position, d = Math.hypot(p.x - eye.x, p.y + 1 - eye.y, p.z - eye.z);
      if (d >= cfg.radius) continue;
      let seen = 0;
      for (const h of HEIGHTS) if (sees(eye, p.x, p.y + h, p.z)) seen++;
      if (!seen) continue;
      const mate = (g.by === 'player' ? 'ally' : g.by.team) === c.team && c !== g.by;
      const amount = friendly(mate ? 'ally' : 'enemy', Math.round(blastDamage(cfg, d) * (seen === HEIGHTS.length ? 1 : 0.7)));
      if (amount < 1) continue;
      hit.by = g.by;
      hit.point.set(p.x, p.y + 1.1, p.z);
      hit.direction.copy(hit.point).sub(eye).normalize();
      hit.distance = d;
      characters.damage(c, mode?.shield ? mode.shield('he', 'torso', amount, c) : amount, hit);
    }
    // Fora do treino o jogador também se machuca: com a própria granada, dano cheio; com a de aliado, metade.
    const me = player.state;
    if (!mode || me.alive === false) return;
    const p = me.position, d = Math.hypot(p.x - eye.x, p.y + 1 - eye.y, p.z - eye.z);
    if (d >= cfg.radius) return;
    let seen = 0;
    for (const h of HEIGHTS) if (sees(eye, p.x, p.y + h, p.z)) seen++;
    if (!seen) return;
    const amount = friendly(g.by !== 'player' && g.by.team === 'ally' ? 'ally' : 'enemy', Math.round(blastDamage(cfg, d) * (seen === HEIGHTS.length ? 1 : 0.7)));
    if (amount < 1) return;
    hit.point.set(p.x, p.y + 1.1, p.z); hit.direction.copy(hit.point).sub(eye).normalize(); hit.distance = d; hit.by = g.by;
    if (mode.self) mode.self(amount, hit); else player.damage(amount, hit);
  }

  function dazzle(g) {
    const cfg = CONFIG.weapons.flash;
    eye.copy(g.pos); eye.y += 0.1;
    const cam = camera.position;
    let blind = 0;
    if (player.state.alive !== false && sees(eye, cam.x, cam.y, cam.z)) {
      look.set(0, 0, -1).applyQuaternion(camera.quaternion);
      to.copy(eye).sub(cam); const d = to.length();
      blind = flashStrength(d, d > 0.01 ? look.dot(to) / d : 1);
    }
    evFlash.position.copy(g.pos); evFlash.blind = blind; evFlash.time = blind * cfg.blind;
    bus.emit('flash', evFlash);
    for (const c of characters.list) {
      if (!c.alive) continue;
      const p = c.position;
      if (!sees(eye, p.x, p.y + 1.6, p.z)) continue;
      const dx = eye.x - p.x, dz = eye.z - p.z, d = Math.hypot(dx, eye.y - p.y - 1.6, dz), flat = Math.hypot(dx, dz);
      const facing = flat > 0.01 ? (-Math.sin(c.yaw) * dx - Math.cos(c.yaw) * dz) / flat : 1;
      const k = flashStrength(d, facing);
      if (k > 0.1) characters.blind(c, k * cfg.blind);
    }
  }

  return {
    throwOne,
    /** CONFIG.modes.destruicao.grenades, ou null para o treino. shield(weapon, part, amount, who): desconta o colete dos bots. */
    setMode(m) { mode = m; },
    /** Liga ou desliga (null) o gancho da partida online. */
    setNet(n) { net = n; },
    get active() { let n = 0; for (const g of pool) if (g.live) n++; return n; },
    update(dt) {
      left += dt;
      while (left >= STEP) { left -= STEP; for (const g of pool) if (g.live) move(g); }
      const a = left / STEP;
      for (const g of pool) {
        if (!g.live) continue;
        g.mesh.position.lerpVectors(g.prev, g.pos, a);
        if (g.spin) g.mesh.rotateOnWorldAxis(g.axis, g.spin * dt);
        if (!g.rest) effects.trail?.(g.mesh.position, dt);
      }
    },
    reset() { left = 0; for (const g of pool) { g.live = false; g.mesh.visible = false; } },
  };
}
