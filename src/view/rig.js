// Arma em primeira pessoa: função pura de weapons.state e player.state mais molas.
// Monta todos os modelos uma vez, mistura qualquer interrupção de animação e cuida de clarão e cápsulas.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { PALETTE, toon } from '../look.js';
import { MODELS as RIFLES } from './rifles.js';
import { MODELS as PISTOLS } from './pistols.js';
import { MODELS as KNIVES } from './knives.js';
import { Spring, clamp, clamp01, lerp, smooth, makeInk, mergePieces, piece, cyl } from './util.js';

const DEFS = { ...RIFLES, ...PISTOLS, ...KNIVES };
const BLEND = 0.17; // s para desfazer a diferença quando uma ação é interrompida
const DROP = 0.085; // s para a arma antiga sair da tela
const FLASH = 0.04;
const SUN = new THREE.Vector3(-22, 50, 26).normalize(); // o mesmo sol de world.js
const CASE_SIZE = { pistol: 0.75, rifle: 1, sniper: 1.45 };
const MAX_CASES = 14;
// Recuo visual da arma na mão, vezes CONFIG.recoil: para trás (m), cano para cima (rad), giro (rad).
const KICK = {
  rifle: { z: 0.024, pitch: 0.021, roll: 0.018 },
  pistol: { z: 0.014, pitch: 0.05, roll: 0.02 },
  sniper: { z: 0.026, pitch: 0.026, roll: 0.008 },
};

class Tracked { // um nó animado: guarda o que foi mostrado e o erro que ainda está sendo desfeito
  constructor(o) { this.o = o; this.pp = new THREE.Vector3(); this.pq = new THREE.Quaternion(); this.ep = new THREE.Vector3(); this.eq = new THREE.Quaternion(); this.bp = o.position.clone(); this.bq = o.quaternion.clone(); }
}
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qi = new THREE.Quaternion();
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1);
const KEYS = ['px', 'py', 'pz', 'rx', 'ry', 'rz'];
const zero = () => ({ px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 });

export function createView({ viewScene, viewCamera, camera, player, weapons, bus }) {
  const holder = new THREE.Group();
  holder.rotation.order = 'YXZ';
  viewScene.add(holder);

  // Luz: mesma direção do sol do cenário, girada para o espaço da câmera, com bastante preenchimento.
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.0);
  const sunDir = SUN.clone();
  viewScene.add(sun, new THREE.HemisphereLight(0xe4fbff, 0xffd9b8, 2.15));

  const models = {};
  for (const id in DEFS) {
    const def = DEFS[id], b = def.build();
    const m = { id, def, ...b, out: zero(), prev: zero(), err: zero(), nodes: [], hands: [], t: 1, fresh: true, action: 'idle', progress: 0 };
    const seen = new Set();
    const track = (o) => { if (o?.isObject3D && o !== b.root && !seen.has(o)) { seen.add(o); m.nodes.push(new Tracked(o)); } };
    for (const k in b.parts) [].concat(b.parts[k]).forEach(track);
    track(b.handR); track(b.handL);
    if (b.handR) m.hands.push({ o: b.handR, elbow: new THREE.Vector3(0.3, -0.5, 0.12) });
    if (b.handL) m.hands.push({ o: b.handL, elbow: new THREE.Vector3(-0.3, -0.56, 0.02) });
    m.root.scale.setScalar(def.scale ?? 1);
    m.root.traverse((o) => { o.frustumCulled = false; });
    holder.add(m.root);
    models[id] = m;
  }

  // ---------- clarão ----------
  const flash = new THREE.Group();
  const star = (r, inner, n, color, z, seed) => {
    const s = new THREE.Shape();
    for (let i = 0; i < n * 2; i++) {
      const a = i / (n * 2) * Math.PI * 2, k = i % 2 ? inner : 0.72 + 0.28 * Math.abs(Math.sin(i * 2.3 + seed));
      s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r * k, Math.sin(a) * r * k);
    }
    return piece(new THREE.ShapeGeometry(s), color, [0, 0, z]);
  };
  const flashMesh = new THREE.Mesh(mergePieces([star(1, 0.42, 7, 0xff7a2f, 0, 1), star(0.8, 0.42, 7, PALETTE.lemon, 0.01, 1), star(0.46, 0.55, 7, 0xfffbe6, 0.02, 1)]).geometry,
    new THREE.MeshBasicMaterial({ vertexColors: true }));
  flashMesh.frustumCulled = false;
  flash.add(flashMesh);
  viewScene.add(flash);
  let flashT = 1, flashSize = 0.1, flashShown = false;

  // ---------- cápsulas ----------
  const caseGeo = mergePieces([cyl(0.0042, 0.0058, 0.03, 0xffc02e, undefined, undefined, 7), cyl(0.0064, 0.0064, 0.005, 0xd98a1f, [0, 0, 0.0165], undefined, 7)]);
  const caseMat = toon(0xffffff, { unique: true, vertexColors: true });
  const cases = new THREE.InstancedMesh(caseGeo.geometry, caseMat, MAX_CASES);
  const caseInk = new THREE.InstancedMesh(caseGeo.hull, makeInk(), MAX_CASES);
  caseInk.instanceMatrix = cases.instanceMatrix;
  caseInk.name = 'outline';
  cases.frustumCulled = caseInk.frustumCulled = false;
  cases.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  viewScene.add(cases, caseInk);
  const pool = Array.from({ length: MAX_CASES }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), axis: new THREE.Vector3(1, 0, 0), spin: 0, size: 1 }));
  let caseIndex = 0, casesAlive = false;
  const _mat = new THREE.Matrix4(), _sc = new THREE.Vector3();

  function eject(big) {
    const m = models[shown];
    if (!m?.eject) return;
    const c = pool[caseIndex = (caseIndex + 1) % MAX_CASES];
    m.eject.getWorldPosition(c.p);
    c.size = big; c.life = 0.7;
    const r = Math.random;
    c.v.set(1.25 + r() * 0.5, 0.95 + r() * 0.45, 0.12 + r() * 0.3);
    m.eject.getWorldQuaternion(c.q);
    c.axis.set(r() - 0.5, 1, r() - 0.5).normalize();
    c.spin = 14 + r() * 12;
  }

  // ---------- estado ----------
  const S = {
    swayX: new Spring(15), swayY: new Spring(15), swayRoll: new Spring(9), run: new Spring(11), move: new Spring(12), strafe: new Spring(9), fwd: new Spring(9),
    air: new Spring(11), land: new Spring(13), crouch: new Spring(16), kickZ: new Spring(30), kickP: new Spring(27), kickR: new Spring(20), kickY: new Spring(20),
    sway: new Spring(9), lag: new Spring(9), bob: new Spring(9), act: new Spring(12), kickCrouch: new Spring(14),
  };
  let shown = null, lower = 1, raising = 0.3, ads = 0, time = 0, bobPhase = 0, lastStride = 0, lastYaw = 0, lastPitch = 0, lastCrouch = 0;
  let outlines = true, warm = true, landHit = 0;
  const rest = { action: 'idle', progress: 0, shotAge: 9, ads: 0, mag: 1, id: '' };
  const muzzleView = new THREE.Vector3(0.1, -0.1, -0.8);

  const weight = () => CONFIG.weight[CONFIG.weapons[weapons.state.id]?.category] ?? CONFIG.weight.rifle;

  bus.on('shot', (e) => {
    const cfg = CONFIG.weapons[e.weapon], k = cfg && KICK[cfg.category];
    if (!k || !shown) return;
    const s = cfg.recoil, a = 1 - ads * 0.72, side = Math.random() * 2 - 1;
    S.kickZ.kick(k.z * s * (1 - ads * 0.35));
    S.kickP.kick(k.pitch * s * a);
    S.kickR.kick(k.roll * s * side * a);
    S.kickY.kick(k.roll * 0.4 * s * -side * a);
    flashT = 0; flashShown = false;
    flashSize = (cfg.category === 'sniper' ? 0.15 : cfg.category === 'pistol' ? 0.062 + s * 0.012 : 0.1) * lerp(1, 0.85, ads) * (0.9 + Math.random() * 0.25);
    flashMesh.rotation.z = Math.random() * Math.PI * 2;
    if (e.weapon !== 'awp' && e.weapon !== 'python') eject(CASE_SIZE[cfg.category] * (e.weapon === 'deagle' ? 1.25 : 1));
  });
  bus.on('bolt', (e) => { if (e.phase === 'open' && e.weapon === shown) eject(CASE_SIZE.sniper); });
  bus.on('land', (e) => { landHit = clamp01(e.impact ?? 0.5); });

  function show(id) {
    if (shown && !warm) models[shown].root.visible = false;
    shown = id;
    const m = models[id];
    m.fresh = true; m.root.visible = true;
    for (const c of pool) c.life = 0;
  }

  function runPose(m, state, dt) {
    const o = m.out;
    for (let i = 0; i < 6; i++) o[KEYS[i]] = 0;
    for (const n of m.nodes) { n.o.position.copy(n.bp); n.o.quaternion.copy(n.bq); } // pose sem mistura: a função pode deixar um nó como estava
    m.def.pose(m, state, o);
    for (const n of m.nodes) { n.bp.copy(n.o.position); n.bq.copy(n.o.quaternion); }
    const cut = !m.fresh && (state.action !== m.action || state.progress < m.progress - 1e-4);
    m.action = state.action; m.progress = state.progress;
    if (m.fresh) { m.t = 1; m.fresh = false; }
    else if (cut) {
      m.t = 0;
      for (const n of m.nodes) {
        n.ep.copy(n.pp).sub(n.o.position);
        n.eq.copy(n.pq).multiply(_qa.copy(n.o.quaternion).invert());
      }
      for (let i = 0; i < 6; i++) m.err[KEYS[i]] = m.prev[KEYS[i]] - o[KEYS[i]];
    } else m.t = Math.min(1, m.t + dt / BLEND);
    const w = 1 - smooth(0, 1, m.t);
    if (w > 0) {
      for (const n of m.nodes) {
        n.o.position.addScaledVector(n.ep, w);
        n.o.quaternion.premultiply(_qb.copy(_qi).slerp(n.eq, w));
      }
      for (let i = 0; i < 6; i++) o[KEYS[i]] += m.err[KEYS[i]] * w;
    }
    for (const n of m.nodes) { n.pp.copy(n.o.position); n.pq.copy(n.o.quaternion); }
    for (let i = 0; i < 6; i++) m.prev[KEYS[i]] = o[KEYS[i]];
    return o;
  }

  function aimArms(m) { // o antebraço sempre aponta do pulso para o cotovelo, fora da tela
    for (const h of m.hands) {
      const arm = h.o.userData.arm;
      if (!arm || !h.o.visible) continue;
      h.o.getWorldQuaternion(_qa);
      _v.copy(arm.position).applyMatrix4(h.o.matrixWorld);
      _w.copy(h.elbow).sub(_v).normalize().applyQuaternion(_qa.invert());
      arm.quaternion.setFromUnitVectors(_z, _w);
      arm.updateMatrixWorld(true);
    }
  }

  function update(dt) {
    const s = weapons.state, p = player.state, cfg = CONFIG.weapons[s.id], wt = weight();
    dt = Math.max(dt, 0);
    time += dt;

    // Troca: a antiga desce, a nova sobe.
    if (!shown) { show(s.id); lower = 1; }
    if (shown !== s.id) {
      lower = Math.min(1, lower + dt / DROP);
      if (lower >= 1) { show(s.id); raising = Math.max(0.2, (cfg?.equip ?? 0.6) * 0.55); }
    } else lower = Math.max(0, lower - dt / raising);
    const m = models[shown], current = shown === s.id;
    if (!current) { rest.shotAge += dt; rest.id = shown; } else { rest.shotAge = s.shotAge; rest.mag = s.mag; }
    const pose = runPose(m, current ? s : rest, dt);
    const low = lower * lower * (3 - 2 * lower);

    // Mira: segue a lógica, com teto de velocidade para o caso de ela ser cortada de repente.
    ads += clamp((current ? s.ads : 0) - ads, -dt * 14, dt * 14);
    const aim = m.def.ads ? smooth(0, 1, ads) : 0, free = 1 - aim;

    // Peso da arma, com transição suave.
    const swayK = S.sway.update(wt.sway, dt), lagK = S.lag.update(wt.lag, dt), bobK = S.bob.update(wt.bob, dt);

    // Atraso ao virar: o giro da câmera desloca a arma ao contrário e a mola a traz de volta.
    let dy = p.yaw - lastYaw, dp = p.pitch - lastPitch;
    lastYaw = p.yaw; lastPitch = p.pitch;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    if (Math.abs(dy) > 0.9) dy = 0;
    if (Math.abs(dp) > 0.9) dp = 0;
    S.swayX.omega = S.swayY.omega = 17 / Math.max(0.4, lagK);
    S.swayRoll.omega = 11 / Math.max(0.4, lagK);
    S.swayX.x += dy * 0.55; S.swayY.x -= dp * 0.55; S.swayRoll.x += dy * 0.5;
    const sx = Math.tanh(S.swayX.update(0, dt) * 2.2) * 0.075 * swayK, sy = Math.tanh(S.swayY.update(0, dt) * 2.2) * 0.06 * swayK;
    const sr = Math.tanh(S.swayRoll.update(0, dt) * 2) * 0.13 * swayK;

    // Movimento.
    const ground = p.onGround ? 1 : 0, speed = p.speed ?? 0;
    const cos = Math.cos(p.yaw), sin = Math.sin(p.yaw), vx = p.velocity.x, vz = p.velocity.z;
    const side = S.strafe.update(clamp((vx * cos - vz * sin) / wt.run, -1, 1), dt);
    const ahead = S.fwd.update(clamp((-vx * sin - vz * cos) / wt.run, -1, 1), dt);
    const busy = S.act.update(!current || s.action !== 'idle' || (s.shotAge ?? 9) < 0.35 ? 1 : 0, dt);
    const gait = S.move.update(ground * clamp01(speed / wt.walk), dt);
    const run = S.run.update(p.running && ground ? clamp01((speed - wt.walk * 0.6) / (wt.run - wt.walk * 0.6)) : 0, dt) * free;
    const lowered = run * (1 - busy) * (cfg?.kind === 'knife' ? 0.35 : 1);
    let ds = (p.stride ?? 0) - lastStride;
    lastStride = p.stride ?? 0;
    if (ds > 0 && ds < 0.6) bobPhase = (bobPhase + ds) % 2;
    const amp = gait * bobK * lerp(1, 0.06, aim) * (1 + run * 1.5) * (1 - 0.45 * (p.crouch ?? 0));
    const bx = Math.sin(bobPhase * Math.PI) * 0.0085 * amp, by = -Math.cos(bobPhase * Math.PI * 2) * 0.0052 * amp;
    const br = Math.sin(bobPhase * Math.PI) * 0.014 * amp;

    const air = S.air.update(ground ? 0 : clamp(-p.velocity.y * 0.0065, -0.035, 0.05), dt);
    if (landHit) { S.land.kick(0.018 + landHit * 0.045); landHit = 0; }
    const land = S.land.update(0, dt);
    const cr = p.crouch ?? 0, crouch = S.crouch.update(cr, dt);
    const rate = dt > 0 ? clamp((cr - lastCrouch) / dt * 0.004, -0.03, 0.03) : 0;
    lastCrouch = cr;
    const dip = S.kickCrouch.update(rate, dt);

    const kz = 0.09 * Math.tanh(S.kickZ.update(0, dt) / 0.09), kp = 0.42 * Math.tanh(S.kickP.update(0, dt) / 0.42);
    const kr = S.kickR.update(0, dt), ky = S.kickY.update(0, dt);

    const calm = lerp(1, 0.05, aim), breath = lerp(1, 0.04, aim) * (0.6 + 0.4 * swayK);
    const b1 = Math.sin(time * 1.7) * 0.0018 * breath, b2 = Math.sin(time * 0.93 + 1) * 0.0012 * breath;

    // Composição. Em telas estreitas a arma chega mais perto do centro; em largas, afasta um pouco.
    const wide = clamp(viewCamera.aspect / (16 / 9), 0.8, 1.1);
    const hip = m.def.hip, at = m.def.ads ?? hip;
    const arc = aim * free * 4; // leve arco no caminho da mira
    holder.position.set(
      lerp(hip.p[0] * wide, at.p[0], aim) + (sx + bx + b2 - side * 0.008) * calm - lowered * 0.012 - crouch * 0.008 * free,
      lerp(hip.p[1], at.p[1], aim) + (sy + by + b1 + air) * calm - land * lerp(1, 0.12, aim) - arc * 0.006 - lowered * 0.022 + crouch * 0.01 * free - dip * free - low * 0.3,
      lerp(hip.p[2], at.p[2], aim) + kz + (ahead * 0.012) * calm + lowered * 0.04 + low * 0.06);
    holder.rotation.set(
      lerp(hip.r[0], at.r[0], aim) + kp + (sy * 0.9 + b1 * 2 + by * 0.8 - air * 1.6) * calm - land * 0.7 * lerp(1, 0.1, aim) - lowered * 0.13 - low * 0.75,
      lerp(hip.r[1], at.r[1], aim) + ky + (-sx * 0.9 + b2 * 2 + bx * 0.8) * calm + lowered * 0.34,
      lerp(hip.r[2], at.r[2], aim) + kr + (sr + br - side * 0.05) * calm + crouch * 0.055 * free + lowered * 0.1 + low * 0.25 + arc * 0.02);
    m.root.position.set(pose.px, pose.py, pose.pz);
    m.root.rotation.set(pose.rx, pose.ry, pose.rz);
    holder.updateMatrixWorld(true);
    aimArms(m);
    if (m.muzzle) m.muzzle.getWorldPosition(muzzleView); else muzzleView.set(0.12, -0.12, -0.5);

    // Clarão: ao menos um quadro inteiro, mesmo em FPS baixo.
    const on = (flashT < FLASH || !flashShown) && flashT < 0.5 && current && !!m.muzzle;
    if (on) {
      flash.visible = true; flashShown = true;
      flash.position.copy(muzzleView);
      flash.scale.setScalar(flashSize * (1 - 0.45 * clamp01(flashT / FLASH)));
    } else flash.visible = false;
    flashT += dt;

    updateCases(dt, dy);
    _qa.copy(camera.quaternion).invert();
    sun.position.copy(sunDir).applyQuaternion(_qa);
    if (warm) keepWarm();
  }

  function updateCases(dt, dy) {
    let alive = false;
    for (let i = 0; i < MAX_CASES; i++) {
      const c = pool[i];
      if (c.life > 0) {
        c.life -= dt; alive = true;
        c.p.x += c.v.x * dt + dy * -c.p.z; // fica no lugar quando a câmera gira
        c.p.y += c.v.y * dt - 4.9 * dt * dt; c.p.z += c.v.z * dt;
        c.v.y -= 9.8 * dt;
        c.q.premultiply(_qb.setFromAxisAngle(c.axis, c.spin * dt));
        _sc.setScalar(c.size);
      } else _sc.setScalar(0);
      _mat.compose(c.p, c.q, _sc);
      cases.setMatrixAt(i, _mat);
    }
    if (alive || casesAlive) cases.instanceMatrix.needsUpdate = true;
    casesAlive = alive;
    cases.visible = alive; caseInk.visible = alive && outlines;
  }

  // Aquecimento: no primeiro desenho tudo está visível (longe, fora da tela), para geometrias e shaders já
  // irem para a placa de vídeo. Trocar de arma ou atirar depois disso não engasga.
  function keepWarm() {
    for (const id in models) { const m = models[id]; m.root.visible = true; if (id !== shown) m.root.position.set(0, -50, 0); }
    if (!flash.visible) { flash.position.set(0, -50, 0); flash.visible = true; }
    cases.visible = caseInk.visible = true;
  }
  flashMesh.onAfterRender = () => {
    if (!warm) return;
    warm = false;
    for (const id in models) models[id].root.visible = id === shown;
    flashMesh.onAfterRender = () => {};
  };

  /** Posição, no mundo, da boca do cano. Corrige a diferença entre o campo de visão da arma e o do jogo. */
  function muzzleWorld(out) {
    const k = Math.tan(camera.fov * Math.PI / 360) / camera.zoom / Math.tan(viewCamera.fov * Math.PI / 360);
    return out.set(muzzleView.x * k, muzzleView.y * k, muzzleView.z).applyQuaternion(camera.quaternion).add(camera.position);
  }

  function reset() {
    for (const k in S) S[k].reset();
    const wt = weight();
    S.sway.reset(wt.sway); S.lag.reset(wt.lag); S.bob.reset(wt.bob);
    for (const id in models) { models[id].fresh = true; if (!warm) models[id].root.visible = false; }
    for (const c of pool) c.life = 0;
    shown = null; lower = 1; raising = 0.35; ads = 0; time = 0; bobPhase = 0; flashT = 1; flashShown = true; landHit = 0;
    lastYaw = player.state.yaw; lastPitch = player.state.pitch; lastStride = player.state.stride ?? 0; lastCrouch = player.state.crouch ?? 0;
    flash.visible = false;
  }

  function setQuality(q) {
    outlines = q.outlines !== false;
    viewScene.traverse((o) => { if (o.name === 'outline' && o !== caseInk) o.visible = outlines; });
  }
  /** Opcional: direção (para o sol) usada no cenário. */
  function setSun(direction) { sunDir.copy(direction).normalize(); }

  reset();
  return { muzzleWorld, update, reset, setQuality, setSun, models, holder, get shown() { return shown; } };
}
