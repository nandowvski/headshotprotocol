// Jogador em primeira pessoa: movimento, câmera, recuo e campo de visão.
// Tudo que varia no tempo usa solução exata (não passo a passo), para ser igual a 30 ou 240 quadros por segundo.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { shield } from './economy.js';

const P = CONFIG.player;
const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

const spring = (x = 0) => ({ x, v: 0 });
/** Mola com amortecimento crítico, exata para qualquer dt. w = rapidez (1/s). */
function follow(s, target, w, dt) {
  const d = s.x - target, k = s.v + w * d, e = Math.exp(-w * dt);
  s.x = target + (d + k * dt) * e;
  s.v = (s.v - w * k * dt) * e;
}
function snap(s, x) { s.x = x; s.v = 0; }

function pull(s, sign, amount) {
  if (amount === 0) return;
  // Freia a volta já em curso na mesma proporção; sem isto ela passaria de zero.
  if (s.v * sign > 0 && s.x * sign < 0) s.v *= Math.max(0, 1 + (sign * amount) / s.x);
  s.x += sign * amount;
}
/**
 * O que o jogador puxa contra o recuo é descontado do que ainda ia voltar, para a mira não passar do ponto.
 * Devolve a parte do movimento que sobra para a mira em si.
 */
function compensate(d, goal, kick) {
  const most = Math.abs(goal.x) > Math.abs(kick.x) ? goal.x : kick.x;
  if (d * most >= 0) return d;
  const c = Math.min(Math.abs(d), Math.abs(most)), sign = Math.sign(d);
  pull(goal, sign, Math.min(c, Math.max(0, -sign * goal.x))); pull(kick, sign, c);
  return d - sign * c;
}

// Aproximação do alvo: exponencial + parcela constante (LINEAR), para terminar em tempo finito.
const LINEAR = 0.1;
const ACCEL_K = Math.log((1 + LINEAR) / (0.05 + LINEAR)); // chega a 95% no tempo "accel"
const STOP_K = Math.log((1 + LINEAR) / LINEAR);           // chega a 0 no tempo "stop"

const AIR_STEP = 0.12;    // degrau tolerado no ar: evita travar na quina da caixa
const STAND_PRESS = -1;   // empurra de leve para o chão enquanto anda
const RECOIL_HOLD = 0.4;  // fração do tempo de volta em que o recuo fica parado (mantém o spray acumulando)
const MAX_FOV = 125;      // teto horizontal com todos os efeitos somados

export function createPlayer({ camera, world, input, bus }) {
  const state = {
    position: new THREE.Vector3(), velocity: new THREE.Vector3(), yaw: 0, pitch: 0, onGround: true, crouch: 0, prone: 0, running: false,
    speed: 0, stride: 0.5, landing: 0, health: P.health, alive: true, category: 'rifle',
  };
  const weight = { ...CONFIG.weight[state.category] };
  const move = new THREE.Vector3();
  const body = { radius: P.radius, height: P.standHeight, stepHeight: P.stepHeight, wasOnGround: true };
  const evStep = { position: state.position, surface: 'concrete', gait: 'walk', foot: 'L' };
  const evJump = { position: state.position, surface: 'concrete' };
  const evLand = { position: state.position, surface: 'concrete', impact: 0 };

  const evHurt = { amount: 0, health: 0, direction: new THREE.Vector3(), by: null, part: '', weapon: '', helmet: false }, evDeath = { by: null, part: '', weapon: '', helmet: false, how: 0, blast: false };
  const still = { x: 0, y: 0 };
  let frozen = false, fallen = 0, home = null; // home: ponto do último spawnAt; null = o nascimento do mapa

  let bodies = [], surface = 'concrete';
  let crouchT = 0, sinceGround = 0, buffer = 0, jumped = false;
  let ads = 0, adsFactor = 1, scoped = false;
  let stepOffset = 0;
  const dip = spring(), roll = spring(), bob = spring();
  const baseFov = spring(CONFIG.settings.fov), runFov = spring(), zoom = spring(); // zoom = ln(fator da mira)
  let fovSetting = CONFIG.settings.fov;
  // Recuo: "goal" é o deslocamento pedido pelas armas e volta a zero; "kick" é a câmera seguindo atrás.
  const goalP = spring(), goalY = spring(), kickP = spring(), kickY = spring();
  let turn = 0; // giro do mouse neste quadro (rad)
  let recoilHold = 0, recoilW = 12;

  // No jogo base, limit segue CONFIG.fast. Só o Battle Royale mexe nestes durante a partida: quem dirige o corpo no lugar do jogador (avião, paraquedas), o freio e a câmera livre.
  let driver = null;
  const limit = { speed: 1, low: false, leap: 0, prone: false }; basePace();
  const free = { on: false, yaw: 0, pitch: 0 };
  function basePace() { const F = CONFIG.fast; limit.speed = F.on ? F.pace : 1; limit.leap = F.on ? F.leap : 0; }
  function lookAround() {
    const l = input.consumeLook(), k = Math.exp(zoom.x);
    let up = -l.y * k, left = -l.x * k;
    if (free.on) { free.yaw = clamp(free.yaw + left, -2.6, 2.6); free.pitch = clamp(free.pitch + up, -P.maxPitch - state.pitch, P.maxPitch - state.pitch); turn = 0; return; }
    up = compensate(up, goalP, kickP); left = compensate(left, goalY, kickY);
    state.yaw += left; turn = left;
    state.pitch = clamp(state.pitch + up, -P.maxPitch, P.maxPitch);
  }

  function updateRecoil(dt) {
    const active = Math.max(0, dt - recoilHold); // parte do quadro depois da pausa
    recoilHold = Math.max(0, recoilHold - dt);
    if (active > 0) { follow(goalP, 0, recoilW, active); follow(goalY, 0, recoilW, active); }
    follow(kickP, goalP.x, 48, dt); follow(kickY, goalY.x, 48, dt);
  }

  // Deitado (só no Battle Royale): a câmera desce e o corpo ocupa 1,3 m para trás e 0,5 m para a frente. Se há parede ali, ele escorrega para onde cabe.
  let proneT = 0, tight = 0; const LONG = { back: 1.3, front: 0.5 }, LOW_EYE = 0.44, flat = new THREE.Vector3(), low3 = new THREE.Vector3(), lowHit = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), surface: '' };
  function roomTo(sx, sz, need, up) { low3.copy(state.position); low3.y += up; flat.set(sx, 0, sz); return world.raycast(low3, flat, need, lowHit) && lowHit.normal.y < 0.6 ? lowHit.distance : need; }
  function stretch(dt) {
    proneT = clamp(proneT + (limit.prone ? dt : -dt) / 0.42, 0, 1); state.prone = smooth(proneT); if (!proneT) { tight = 0; return; }
    const s = Math.sin(state.yaw), c = Math.cos(state.yaw); let back = LONG.back, front = LONG.front;
    for (const up of [0.3, 0.7]) { back = Math.min(back, roomTo(s, c, LONG.back, up)); front = Math.min(front, roomTo(-s, -c, LONG.front, up)); }
    const push = (LONG.back - back) - (LONG.front - front); // metros que faltam atrás, menos os que faltam na frente
    if (Math.abs(push) > 0.02) { const v = clamp(push * 9, -3, 3); move.x -= s * v; move.z -= c * v; }
    tight = back + front < 1.25 ? tight + dt : 0; if (tight > 0.25) { limit.prone = false; tight = 0; bus.emit('proneTight', state); }
  }
  function updateCrouch(dt) {
    const want = input.isDown('crouch') || limit.low || limit.prone || proneT > 0.35 || (crouchT > 0 && !world.canStand(state.position, P.radius, P.standHeight));
    crouchT = clamp(crouchT + (want ? dt : -dt) / P.crouchTime, 0, 1);
    state.crouch = smooth(crouchT);
    body.height = lerp(P.standHeight, P.crouchHeight, state.crouch) - 0.2 * state.prone;
  }

  /** Velocidade no chão. Deixa em move.x/z a média do quadro e em velocity o valor final. */
  function groundMove(dt, tx, tz, target) {
    const v = state.velocity;
    const ex = v.x - tx, ez = v.z - tz, e0 = Math.hypot(ex, ez);
    if (e0 < 1e-6) { v.x = move.x = tx; v.z = move.z = tz; return; }
    const stopping = target < 0.01;
    const tau = stopping ? weight.stop / STOP_K : weight.accel / ACCEL_K;
    const c = LINEAR * (stopping ? weight.run : target);
    const t = Math.min(dt, tau * Math.log((e0 + c) / c)); // instante em que alcança o alvo
    const decay = Math.exp(-t / tau);
    const end = t < dt ? 0 : Math.max(0, (e0 + c) * decay - c);
    const mean = ((e0 + c) * tau * (1 - decay) - c * t) / dt / e0;
    v.x = tx + ex * (end / e0); v.z = tz + ez * (end / e0);
    move.x = tx + ex * mean; move.z = tz + ez * mean;
  }

  /** No ar: guarda o embalo e corrige pouco; nunca passa da maior entre a velocidade atual e a desejada. */
  function airMove(dt, tx, tz, target) {
    const v = state.velocity, x0 = v.x, z0 = v.z;
    // O mouse vira a trajetória de leve, como quem gira o corpo no pulo.
    const most = P.airSteerMax * dt, a = clamp(turn * P.airSteer, -most, most);
    if (a !== 0) { const c = Math.cos(a), s = Math.sin(a); v.x = x0 * c + z0 * s; v.z = z0 * c - x0 * s; }
    // Quem pula correndo perde um pouco de embalo, sem tranco, até a velocidade de voo.
    const fast = Math.hypot(v.x, v.z), sail = limit.leap ? weight.run * limit.speed * limit.leap : weight.air;
    if (fast > sail) { const k = (sail + (fast - sail) * Math.exp(-14 * dt)) / fast; v.x *= k; v.z *= k; }
    if (target > 0.01) {
      const cap = Math.max(Math.hypot(v.x, v.z), Math.min(target, sail));
      v.x += (tx / target) * P.airAccel * dt; v.z += (tz / target) * P.airAccel * dt;
      const s = Math.hypot(v.x, v.z);
      if (s > cap) { v.x *= cap / s; v.z *= cap / s; }
    }
    move.x = (x0 + v.x) / 2; move.z = (z0 + v.z) / 2;
  }

  /** Contato com personagens: não entra no corpo, escorrega em volta e é empurrado de leve se for invadido. */
  function touchBodies(dt) {
    const p = state.position, v = state.velocity;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (!b.active || p.y >= b.position.y + b.height || p.y + body.height <= b.position.y) continue;
      let nx = p.x - b.position.x, nz = p.z - b.position.z;
      const reach = P.radius + b.radius, d = Math.hypot(nx, nz), gap = d - reach;
      if (gap > 1) continue;
      if (d > 1e-4) { nx /= d; nz /= d; } else { nx = Math.sin(state.yaw); nz = Math.cos(state.yaw); }
      const vn = move.x * nx + move.z * nz;
      const least = gap > 0 ? -gap / dt : Math.min(-gap / 0.08, 3.5); // folga que resta, ou empurrão para fora
      if (vn >= least) continue;
      let side = 0;
      if (vn < 0) {
        const tx = -nz, tz = nx, along = move.x * tx + move.z * tz;
        side = (along < 0 ? -1 : 1) * (Math.min(least, 0) - vn) * 0.45;
        move.x += tx * side; move.z += tz * side;
      }
      move.x += nx * (least - vn); move.z += nz * (least - vn);
      const into = v.x * nx + v.z * nz;
      if (gap <= 0 && into < 0) { v.x -= nx * into; v.z -= nz * into; }
    }
  }

  function walk(dt) {
    const p = state.position, v = state.velocity, m = frozen ? still : input.move;
    const k = 1 - Math.exp((-3 * dt) / P.blend), to = CONFIG.weight[state.category];
    for (const key in weight) weight[key] += (to[key] - weight[key]) * k;

    const moving = m.x !== 0 || m.y !== 0;
    state.running = moving && !input.isDown('walk') && crouchT < 0.5 && ads < 0.3 && !proneT;
    let target = 0;
    if (moving) {
      target = state.running ? weight.run : weight.walk;
      target = lerp(target, weight.walk * (scoped ? P.scopeFactor : P.adsFactor), ads);
      target *= lerp(1, P.crouchFactor, state.crouch) * lerp(1, 0.55, state.prone) * limit.speed;
    }
    const sin = Math.sin(state.yaw), cos = Math.cos(state.yaw);
    const tx = (m.x * cos - m.y * sin) * target, tz = (-m.x * sin - m.y * cos) * target;

    buffer = !frozen && !limit.low && !proneT && input.pressed('jump') ? P.jumpBuffer : Math.max(0, buffer - dt);
    const wasOnGround = state.onGround;
    sinceGround = wasOnGround ? 0 : sinceGround + dt;
    let leaping = false;
    if (buffer > 0 && !jumped && (wasOnGround || sinceGround <= P.coyoteTime)) {
      buffer = 0; jumped = leaping = true;
      state.onGround = false;
      v.y = P.jumpSpeed;
      if (limit.leap && state.running) { const go = Math.min(1, state.speed / weight.run) * limit.leap; v.x += (tx * go - v.x) * 0.8; v.z += (tz * go - v.z) * 0.8; } // impulso para a frente
      evJump.surface = surface;
      bus.emit('jump', evJump);
    }

    const grounded = state.onGround;
    if (grounded) groundMove(dt, tx, tz, target); else airMove(dt, tx, tz, target);
    touchBodies(dt); stretch(dt);
    move.y = grounded ? STAND_PRESS : v.y - (P.gravity * dt) / 2;

    const mx = move.x, my = move.y, mz = move.z, y0 = p.y, x0 = p.x, z0 = p.z, fall = v.y;
    body.stepHeight = grounded ? P.stepHeight : AIR_STEP;
    body.wasOnGround = grounded;
    const r = world.moveBody(p, move, dt, body);
    // Parede: tira da velocidade só a parte que o mundo barrou, e continua deslizando.
    const rx = move.x - mx, rz = move.z - mz, rl = Math.hypot(rx, rz);
    if (rl > 1e-6) {
      const into = (v.x * rx + v.z * rz) / rl;
      if (into < 0) { v.x -= (rx / rl) * into; v.z -= (rz / rl) * into; }
    }

    const landed = r.onGround && !leaping && (grounded || my <= 0);
    if (landed) {
      surface = r.surface || surface;
      if (!grounded) {
        const speed = Math.sqrt(Math.max(0, fall * fall + 2 * P.gravity * (y0 - p.y))), impact = clamp((speed - 1.5) / 10.5, 0, 1);
        if (impact > 0) {
          state.landing = Math.max(state.landing, impact);
          dip.v -= impact * 3;
          evLand.surface = surface; evLand.impact = impact; evLand.height = speed * speed / (2 * P.gravity); // m de queda livre
          bus.emit('land', evLand);
        }
      }
      v.y = 0; jumped = false;
    } else if (grounded) v.y = 0; // saiu da beirada: começa a cair do zero
    else if (my > 0 && move.y < my - 1e-6) v.y = Math.min(0, move.y); // bateu a cabeça
    else v.y = fall - P.gravity * dt;
    state.onGround = landed;

    // Degrau: a câmera sobe suave mesmo que o corpo suba de uma vez. Rampas ficam de fora.
    const dx = p.x - x0, dz = p.z - z0, dy = p.y - y0;
    const excess = grounded ? (landed ? dy : 0) : Math.max(0, dy - Math.max(0, my * dt));
    if (Math.abs(excess) > Math.hypot(dx, dz) * 1.1 + 0.015) stepOffset = clamp(stepOffset - excess, -0.6, 0.6);

    state.speed = Math.hypot(v.x, v.z);
    if (state.onGround && state.speed > 0.6) {
      const before = Math.floor(state.stride);
      state.stride += (state.speed * dt) / (0.75 + 0.2 * state.speed); // passada mais longa quanto mais rápido
      if (Math.floor(state.stride) > before) {
        evStep.surface = surface;
        evStep.gait = crouchT > 0.5 ? 'crouch' : state.running ? 'run' : 'walk';
        evStep.foot = Math.floor(state.stride) % 2 ? 'L' : 'R';
        bus.emit('footstep', evStep);
      }
    } else if (state.onGround) {
      const rest = Math.floor(state.stride) + 0.5; // parado: descansa entre dois passos, para o próximo sair logo
      state.stride += (rest - state.stride) * (1 - Math.exp(-6 * dt));
    }
    if (p.y < -10) respawn();
  }

  function updateEffects(dt) {
    state.landing *= Math.exp(-dt / 0.12);
    if (state.landing < 0.001) state.landing = 0;
    stepOffset *= Math.exp(-dt / 0.055);
    follow(dip, 0, 15, dt);
    const side = state.velocity.x * Math.cos(state.yaw) - state.velocity.z * Math.sin(state.yaw);
    // No chão inclina com o passo de lado; no ar, com o giro do mouse.
    follow(roll, state.onGround ? (-side / 6) * 0.014 : P.airLean * Math.tanh((turn / dt) * 0.35), 11, dt);
    follow(bob, state.onGround && state.speed > 0.3 ? (state.speed / 6) * lerp(1, 0.15, ads) : 0, 10, dt);

    const w = weight, over = state.running ? smooth((state.speed - w.walk * 0.9) / (w.run - w.walk * 0.9)) : 0;
    follow(baseFov, fovSetting, 12, dt);
    follow(runFov, w.fovBase + (state.onGround || state.running ? over * w.fovRun : 0), 8, dt);
    follow(zoom, ads * Math.log(adsFactor), 34, dt);
  }

  function place() {
    const p = state.position, phase = state.stride * Math.PI, sin = Math.sin(state.yaw), cos = Math.cos(state.yaw);
    const bx = Math.sin(phase) * 0.012 * bob.x, by = -Math.cos(phase * 2) * 0.02 * bob.x;
    const eye = Math.max(body.height - P.eyeOffset + by + dip.x + stepOffset - fallen * 1.3 - state.prone * (P.crouchHeight - 0.2 - P.eyeOffset - LOW_EYE), 0.3);
    camera.position.set(p.x + cos * bx, p.y + eye, p.z - sin * bx);
    camera.rotation.set(clamp(state.pitch + kickP.x + free.pitch, -P.maxPitch, P.maxPitch), state.yaw + kickY.x + free.yaw, roll.x, 'YXZ');
    const h = Math.min(baseFov.x + runFov.x, MAX_FOV) * DEG;
    const fov = (Math.atan(Math.tan(h / 2) * (9 / 16) * Math.exp(zoom.x)) * 2) / DEG;
    if (Math.abs(fov - camera.fov) > 1e-4) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }

  function respawn() {
    const at = home ?? world.spawn.position;
    state.position.set(at.x, at.y, at.z);
    state.velocity.set(0, 0, 0);
    state.yaw = (home ?? world.spawn).yaw; state.pitch = 0;
    state.onGround = true; state.running = false; state.speed = 0; state.stride = 0.5; state.landing = 0; state.crouch = crouchT = 0; state.prone = proneT = 0; limit.prone = false;
    body.height = P.standHeight;
    turn = sinceGround = buffer = stepOffset = recoilHold = 0; jumped = false;
    for (const s of [dip, roll, bob, goalP, goalY, kickP, kickY]) snap(s, 0);
    input.consumeLook();
  }

  function reset() { home = driver = null; frozen = false; basePace(); limit.low = false; limit.prone = false; free.on = false; free.yaw = free.pitch = 0; revive(); }
  function revive() {
    respawn();
    state.health = P.health; state.alive = true; fallen = 0;
    ads = 0; adsFactor = 1; scoped = false;
    Object.assign(weight, CONFIG.weight[state.category]);
    snap(baseFov, fovSetting); snap(runFov, weight.fovBase); snap(zoom, 0);
    place();
  }

  let gear = null; // { vest, helmet } de quem veste colete; null = o dano chega inteiro (treino e online, onde o servidor já descontou)
  /** Dano antes do colete. Devolve true se matou. `by` = 'player' ou o personagem que causou. */
  function damage(amount, { by = null, part = 'torso', direction, weapon = '', helmet = gear?.helmet, how = 0, blast = false } = {}) {
    if (!state.alive || !(amount > 0)) return false;
    evHurt.helmet = evDeath.helmet = part === 'head' && !!helmet; // antes de o colete ser gasto
    amount = shield(weapon, part, amount, gear);
    state.health = Math.max(0, state.health - amount);
    evHurt.amount = amount; evHurt.health = state.health; evHurt.by = by; evHurt.part = part; evHurt.weapon = weapon;
    if (direction) evHurt.direction.copy(direction); else evHurt.direction.set(0, 0, 0);
    if (state.health <= 0) { state.health = 0; state.alive = false; state.running = false; state.speed = 0; state.velocity.set(0, 0, 0); }
    bus.emit('playerHurt', evHurt);
    if (state.alive) return false;
    evDeath.by = by; evDeath.part = part; evDeath.weapon = weapon; evDeath.how = how; evDeath.blast = !!blast;
    bus.emit('playerDeath', evDeath);
    return true;
  }

  camera.rotation.order = 'YXZ';
  respawn();

  return {
    state,
    update(dt) {
      if (!state.alive) { // morto: não anda nem olha; quem põe a câmera é o match
        input.consumeLook(); turn = 0;
        if (dt > 0) { fallen += (1 - fallen) * (1 - Math.exp(-7 * dt)); updateRecoil(Math.min(dt, 0.1)); updateEffects(Math.min(dt, 0.1)); }
        place();
        return;
      }
      lookAround();
      if (!free.on && (free.yaw || free.pitch)) { const k = Math.exp(-14 * dt); free.yaw = Math.abs(free.yaw) < 1e-3 ? 0 : free.yaw * k; free.pitch = Math.abs(free.pitch) < 1e-3 ? 0 : free.pitch * k; }
      if (driver?.(dt)) { updateRecoil(Math.min(dt, 0.1)); updateEffects(Math.min(dt, 0.1)); place(); return; }
      if (dt > 0) {
        dt = Math.min(dt, 0.1);
        updateRecoil(dt);
        updateCrouch(dt);
        walk(dt);
        updateEffects(dt);
      }
      place();
    },
    reset, damage,
    /** Objeto com vest e helmet: damage() desconta e gasta o colete dele. */
    setGear(g) { gear = g; },
    /** Nasce vivo e com vida cheia em {x, y, z, yaw}. */
    spawnAt(spot) { home = { x: spot.x, y: spot.y ?? 0, z: spot.z, yaw: spot.yaw ?? 0 }; revive(); },
    /** Olha e troca de arma, mas não anda nem pula. */
    setFrozen(on) { frozen = !!on; },
    /** Battle Royale. fn(dt) devolve true quando já moveu o corpo neste quadro. limit: { speed, low, leap }; leap: velocidade no pulo em relação à corrida (0 = a velocidade de voo de CONFIG.weight). */
    setDriver(fn) { driver = fn; }, limit, free,
    setBodies(list) { bodies = list || []; },
    setCategory(cat) { if (CONFIG.weight[cat]) state.category = cat; },
    setAds(amount, fovFactor = 1, isScoped = false) {
      ads = clamp(amount, 0, 1); scoped = isScoped;
      if (fovFactor > 0) adsFactor = fovFactor;
    },
    /** Chute da câmera em radianos: pitch positivo sobe, yaw positivo vira para a esquerda. */
    addRecoil(pitch, yaw = 0, recoverTime = 0.35) {
      goalP.x = Math.min(goalP.x + pitch, P.maxPitch - state.pitch); goalY.x += yaw;
      goalP.v = goalY.v = 0;
      recoilHold = recoverTime * RECOIL_HOLD;
      recoilW = 4.7 / (recoverTime * (1 - RECOIL_HOLD));
    },
    /** Graus horizontais em tela 16:9, como no menu. */
    setFov(deg) { fovSetting = clamp(deg, 40, 120); },
  };
}
