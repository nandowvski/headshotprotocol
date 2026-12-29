// Itens no chão: armas, facas, granadas e a C4 (solta ou plantada). Física simples de passo fixo, igual em qualquer FPS.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { worldItem } from './view/world.js';
import { worldBomb, lightColor } from './view/bomb.js';

const STEP = 1 / 120, GRAVITY = 17, MAX = 28, WALL = 0.16, WAIT = 0.6; // WAIT: tempo até poder ser pego
const HIGH = 2.2, LOW = -0.8; // altura do item em relação aos pés para ainda alcançar

/**
 * Item: { id, kind, mag, reserve, position, velocity, rest, age, planted }. nearest(position, reach, test) devolve o mais perto que pode ser pego.
 * Eventos: drop {id, position}, dropLand {id, position}, pick {id, position, who}.
 */
export function createDrops({ scene, world, bus }) {
  const ray = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), surface: '' };
  const dir = new THREE.Vector3(), from = new THREE.Vector3(), axisY = new THREE.Vector3(0, 1, 0), tilt = new THREE.Quaternion(), turn = new THREE.Quaternion(), goal = new THREE.Quaternion();
  const make = (mesh, extra) => {
    mesh.name = 'item'; mesh.visible = false; scene.add(mesh);
    return { id: '', kind: '', mag: 0, reserve: 0, live: false, rest: false, planted: false, age: 0, order: 0, half: 0.03, yaw: 0, spin: 0, roll: 0, mesh, position: new THREE.Vector3(), prev: new THREE.Vector3(), velocity: new THREE.Vector3(), origin: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0), ...extra };
  };
  const bomb = worldBomb(); // só existe uma C4
  const c4 = make(bomb.mesh, { half: 0 });
  // Brilho da C4 visto de longe: um quadradinho aditivo virado para a câmera.
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xff2a18, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, map: dot() }));
  glow.scale.setScalar(0.5); glow.position.copy(bomb.light.position); bomb.mesh.add(glow);
  const first = worldItem('m9'), pool = [];
  for (let i = 0; i < MAX; i++) pool.push(make(new THREE.Mesh(first.geometry, first.material)));
  const items = [c4, ...pool];
  const evDrop = { id: '', position: null }, evLand = { id: '', position: null }, evPick = { id: '', position: null, who: null };
  let left = 0, count = 0, blink = 0;

  /** Solta um item. ammo {mag, reserve}: sem ele, vem cheio. */
  function spawn(id, position, velocity, ammo) {
    let it = null;
    if (id === 'c4') it = c4;
    else { // livre, ou o mais antigo do chão
      for (const p of pool) if (!p.live) { it = p; break; }
      if (!it) { it = pool[0]; for (const p of pool) if (p.order < it.order) it = p; }
      const w = worldItem(id);
      it.mesh.geometry = w.geometry; it.mesh.material = w.material; it.half = w.half;
    }
    const cfg = CONFIG.weapons[id];
    it.id = id; it.kind = cfg.kind; it.order = ++count;
    it.mag = ammo?.mag ?? cfg.mag ?? 1; it.reserve = ammo?.reserve ?? cfg.reserve ?? 0;
    it.live = true; it.rest = it.planted = false; it.age = 0; it.gift = false;
    it.position.copy(position); it.prev.copy(position); it.origin.copy(position);
    if (velocity) it.velocity.copy(velocity); else it.velocity.set(0, 0, 0);
    it.normal.set(0, 1, 0);
    it.yaw = Math.atan2(-it.velocity.x, -it.velocity.z); it.spin = 5 * (count % 2 ? 1 : -1); it.roll = 0.9;
    it.mesh.visible = true; pose(it, it.position);
    evDrop.id = id; evDrop.position = it.position; bus.emit('drop', evDrop);
    return it;
  }
  /** C4 plantada: fica parada, não pode ser pega e pisca a cada bombTick. */
  function plant(position, yaw = 0) {
    Object.assign(c4, { id: 'c4', kind: 'bomb', live: true, rest: true, planted: true, age: 0, yaw, roll: 0, order: ++count });
    c4.position.copy(position); c4.prev.copy(position); c4.velocity.set(0, 0, 0); c4.normal.set(0, 1, 0);
    c4.mesh.visible = true; pose(c4, c4.position);
    return c4;
  }
  function hide(it) { it.live = false; it.planted = false; it.mesh.visible = false; }
  function take(it, who = 'player') {
    if (!it?.live) return false;
    hide(it);
    evPick.id = it.id; evPick.position = it.position; evPick.who = who; bus.emit('pick', evPick);
    return true;
  }
  /** Nada entre o corpo e o item? Assim ninguém pega através da parede. */
  function clear(position, it) {
    from.set(position.x, position.y + 1, position.z);
    dir.copy(it.position).sub(from); dir.y += 0.12;
    const d = dir.length();
    return d < 0.2 || !world.raycast(from, dir.multiplyScalar(1 / d), d - 0.12, ray, true);
  }
  function nearest(position, reach = 0.95, test = null) {
    let best = null, far = reach * reach;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.live || it.planted || it.age < WAIT) continue;
      const x = it.position.x - position.x, y = it.position.y - position.y, z = it.position.z - position.z, d = x * x + z * z;
      if (d > far || y > HIGH || y < LOW || (test && !test(it)) || !clear(position, it)) continue;
      far = d; best = it;
    }
    return best;
  }

  function move(it) {
    it.prev.copy(it.position); it.age += STEP;
    if (it.rest) return;
    const p = it.position, v = it.velocity;
    v.y -= GRAVITY * STEP;
    let time = STEP;
    for (let i = 0; i < 3 && time > 1e-6; i++) {
      const speed = v.length();
      if (speed < 1e-4) break;
      dir.copy(v).multiplyScalar(1 / speed);
      const reach = speed * time;
      if (!world.raycast(p, dir, reach + WALL * 4, ray, true)) { p.addScaledVector(v, time); break; }
      const into = -v.dot(ray.normal), slope = into / speed, floor = ray.normal.y > 0.6, r = floor ? it.half + 0.004 : WALL;
      if (into <= 0) { p.addScaledVector(v, time); break; }
      const free = Math.max(ray.distance - r / Math.max(slope, 0.05), 0);
      if (free >= reach) { p.addScaledVector(v, time); break; }
      p.addScaledVector(dir, free); time -= free / speed;
      if (floor) {
        p.y = Math.max(p.y, ray.point.y + it.half);
        if (into > 1.6) { v.addScaledVector(ray.normal, into * 1.25).multiplyScalar(0.55); it.spin *= 0.5; if (it.roll > 0.5) land(it); it.roll *= 0.4; } else {
          v.addScaledVector(ray.normal, into).multiplyScalar(Math.exp(-STEP * 9)); // arrasta e para
          it.spin *= 0.9; it.roll *= 0.8;
          if (it.roll > 0.5) land(it);
          if (v.lengthSq() < 0.05) { it.rest = true; it.normal.copy(ray.normal); it.roll = 0; it.spin = 0; land(it); return; }
        }
      } else v.addScaledVector(ray.normal, into * 1.2).multiplyScalar(0.7);
    }
    if (it.age > 8) { it.rest = true; it.roll = 0; } // nunca fica se mexendo para sempre
    if (p.y < -8) { p.copy(it.origin); v.set(0, 0, 0); } // caiu para fora: volta de onde saiu
    it.yaw += it.spin * STEP;
  }
  function land(it) {
    if (it.landed === it.order) return; // um som por queda
    it.landed = it.order;
    evLand.id = it.id; evLand.position = it.position; bus.emit('dropLand', evLand);
  }
  function pose(it, at) {
    it.mesh.position.copy(at);
    tilt.setFromUnitVectors(axisY, it.normal); turn.setFromAxisAngle(axisY, it.yaw);
    goal.copy(tilt).multiply(turn);
    if (it.roll > 0.01) { turn.setFromAxisAngle(dir.set(1, 0, 0), it.roll * 0.8); goal.multiply(turn); }
    it.mesh.quaternion.copy(goal);
  }

  bus.on('bombTick', () => { blink = 1; });
  function update(dt) {
    left += dt;
    while (left >= STEP) { left -= STEP; for (const it of items) if (it.live) move(it); }
    const a = left / STEP;
    for (const it of items) if (it.live && !it.planted && (!it.rest || it.mesh.position.distanceToSquared(it.position) > 1e-8)) { from.lerpVectors(it.prev, it.position, a); pose(it, from); }
    if (c4.live) {
      blink = Math.max(0, blink - dt * 7);
      const k = c4.planted ? blink : 0.35;
      lightColor(bomb.light, k); glow.material.opacity = k * 0.9; glow.visible = k > 0.02;
    }
  }
  function reset() { left = blink = 0; for (const it of items) hide(it); }
  /** Monta agora os modelos que faltam, para a primeira arma solta não engasgar. */
  function warm() { for (const id in CONFIG.weapons) if (id !== 'none' && id !== 'c4') worldItem(id); }

  // Um modelo por folga do navegador, logo depois de abrir o jogo.
  if (globalThis.requestIdleCallback) {
    const todo = Object.keys(CONFIG.weapons).filter((id) => id !== 'none' && id !== 'c4');
    const next = () => { worldItem(todo.pop()); if (todo.length) requestIdleCallback(next); };
    requestIdleCallback(next);
  }

  return { items, spawn, plant, nearest, take, remove: hide, reset, update, warm, bomb: c4 };
}

/** Bolinha macia, em dados puros: funciona também fora do navegador. */
function dot() {
  const N = 32, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const r = Math.hypot(x - 15.5, y - 15.5) / 15.5, k = Math.max(0, 1 - r) ** 2 * 255, o = (y * N + x) * 4;
    d[o] = d[o + 1] = d[o + 2] = k; d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
