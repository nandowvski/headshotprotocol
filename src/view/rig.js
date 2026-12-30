// Arma em primeira pessoa: função pura de weapons.state e player.state mais molas.
// Monta todos os modelos uma vez, mistura qualquer interrupção de animação e cuida de clarão e cápsulas.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { PALETTE } from '../look.js';
import { MODELS as RIFLES } from './rifles.js';
import { MODELS as PISTOLS } from './pistols.js';
import { MODELS as KNIVES } from './knives.js';
import { MODELS as GRENADES } from './grenades.js';
import { MODELS as BOMB } from './bomb.js';
import { MODELS as FISTS } from './fists.js';
import { addMarks } from './marks.js';
import { dress } from './skins.js';
import { skinOf } from '../skins.js';
import { key, Spring, clamp, clamp01, lerp, smooth, VIEW_MATERIALS, makeViewMaterial, makeEnvironment, mergePieces, turn, finerRounds } from './util.js';

const DEFS = { ...RIFLES, ...PISTOLS, ...KNIVES, ...GRENADES, ...BOMB, ...FISTS };
const BLEND = 0.17; // s para desfazer a diferença quando uma ação é interrompida
const DROP = 0.085; // s para a arma antiga sair da tela
const FLASH = 0.04;
const SUN = new THREE.Vector3(-27, 44, 25).normalize(); // o mesmo sol de world.js
const CASE_SIZE = { pistol: 0.75, smg: 0.78, rifle: 1, sniper: 1.45, scout: 1.15 }; // por peso (weight) ou categoria
const QUIET = new Set(['usp']); // silenciador: quase sem clarão
const MAX_CASES = 14;
// Recuo visual da arma na mão, vezes CONFIG.recoil: para trás (m), cano para cima (rad), giro (rad).
const KICK = {
  rifle: { z: 0.024, pitch: 0.021, roll: 0.018 },
  smg: { z: 0.02, pitch: 0.026, roll: 0.024 },
  pistol: { z: 0.014, pitch: 0.05, roll: 0.02 },
  sniper: { z: 0.026, pitch: 0.026, roll: 0.008 },
};

class Tracked { // um nó animado: guarda o que foi mostrado e o erro que ainda está sendo desfeito
  constructor(o) { this.o = o; this.pp = new THREE.Vector3(); this.pq = new THREE.Quaternion(); this.ep = new THREE.Vector3(); this.eq = new THREE.Quaternion(); this.bp = o.position.clone(); this.bq = o.quaternion.clone(); }
}
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qi = new THREE.Quaternion();
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1), _far = new THREE.Vector3();
const KEYS = ['px', 'py', 'pz', 'rx', 'ry', 'rz'];
// Inspeção: mostra um lado, depois o outro, e volta. [t, x,y,z, arfagem,guinada,rolagem]
const LOOK = {
  rifle: [[0, 0, 0, 0, 0, 0, 0], [0.2, -0.07, 0.03, -0.03, 0.28, -0.75, 0.5], [0.46, -0.08, 0.035, -0.03, 0.34, -0.85, 0.42], [0.62, -0.1, 0.045, -0.06, 0.3, 0.8, -0.55], [0.84, -0.09, 0.05, -0.06, 0.24, 0.9, -0.65], [1, 0, 0, 0, 0, 0, 0]],
  pistol: [[0, 0, 0, 0, 0, 0, 0], [0.2, -0.06, 0.05, 0.0, 0.35, -0.9, 0.3], [0.46, -0.07, 0.055, 0.0, 0.4, -1.05, 0.2], [0.62, -0.09, 0.05, -0.02, 0.3, 0.9, -0.5], [0.84, -0.09, 0.055, -0.02, 0.25, 1.05, -0.6], [1, 0, 0, 0, 0, 0, 0]],
  grenade: [[0, 0, 0, 0, 0, 0, 0], [0.22, -0.06, 0.04, 0, 0.1, -0.8, 0.2], [0.55, -0.06, 0.045, 0, 0.2, 0.9, -0.2], [0.8, -0.05, 0.04, 0, 0.5, 0.4, 0.3], [1, 0, 0, 0, 0, 0, 0]],
};
LOOK.sniper = LOOK.rifle;
LOOK.smg = [[0, 0, 0, 0, 0, 0, 0], [0.2, -0.05, 0.045, -0.02, 0.3, -0.85, 0.42], [0.46, -0.06, 0.05, -0.02, 0.36, -0.98, 0.34], [0.62, -0.08, 0.05, -0.05, 0.3, 0.85, -0.55], [0.84, -0.08, 0.055, -0.05, 0.24, 0.98, -0.65], [1, 0, 0, 0, 0, 0, 0]];
const heft = (cfg) => cfg?.weight ?? cfg?.category; // peso próprio da arma, senão o da categoria
const zero = () => ({ px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 });

/** Dobra confortável do punho, em radianos. */
const BEND = 0.6, ELBOW_Y = -0.4, ELBOW_Z = 0.15;

export function createView({ viewScene, viewCamera, camera, player, weapons, bus }) {
  const holder = new THREE.Group();
  holder.rotation.order = 'YXZ';
  viewScene.add(holder);

  // Luz: mesma direção do sol do cenário, girada para o espaço da câmera; o ambiente dá o preenchimento e os reflexos.
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.9);
  const sunDir = SUN.clone();
  viewScene.add(sun);
  const envs = [null, makeEnvironment(), null]; // por nível; o de Alto nasce na primeira vez que for escolhido
  viewScene.environment = envs[1];
  viewScene.environmentIntensity = 1;
  // Baixo e Médio não usam ambiente: uma luz de céu e chão faz o preenchimento. Alto ganha um contraluz frio que recorta as arestas.
  const fill = new THREE.HemisphereLight(0xdfe9f2, 0x9a8a70, 2.1), rim = new THREE.DirectionalLight(0xd4e2fb, 2.2);
  rim.position.set(-0.75, 0.55, -0.6);
  fill.visible = true; rim.visible = false; // começa no Médio
  viewScene.add(fill, rim);

  const models = {};
  for (const id in DEFS) {
    const def = DEFS[id]; finerRounds(id in RIFLES); const b = def.build(); finerRounds(false);
    const m = { id, def, ...b, out: zero(), prev: zero(), err: zero(), nodes: [], hands: [], t: 1, fresh: true, action: 'idle', progress: 0, throwKind: '' };
    const seen = new Set();
    const track = (o) => { if (o?.isObject3D && o !== b.root && !seen.has(o)) { seen.add(o); m.nodes.push(new Tracked(o)); } };
    for (const k in b.parts) [].concat(b.parts[k]).forEach(track);
    track(b.handR); track(b.handL);
    const hand = (o, elbow) => { if (o) m.hands.push({ o, elbow, c: o.userData.curl, base: o.userData.curl.slice(), was: o.userData.curl.slice(), err: new Float32Array(21) }); }; // base, was e err: o mesmo que Tracked, para os dedos
    hand(b.handR, new THREE.Vector3(0.3, -0.5, 0.12)); hand(b.handL, new THREE.Vector3(-0.3, -0.56, 0.02));
    m.root.scale.setScalar(def.scale ?? 1);
    m.root.traverse((o) => { o.frustumCulled = false; });
    holder.add(m.root);
    models[id] = m;
  }

  // ---------- clarão ----------
  // Um só desenho aditivo: miolo quente e halo virados para a câmera, mais duas lâminas de fogo cruzadas ao longo do cano.
  const flash = new THREE.Group();
  const flashMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: { uAge: { value: 0 }, uSeed: { value: 0 } },
    vertexShader: `attribute float tongue; varying vec2 vUv; varying float vTongue;
      void main() { vUv = uv; vTongue = tongue; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uAge, uSeed; varying vec2 vUv; varying float vTongue;
      void main() {
        vec2 p = vUv * 2.0 - 1.0; float heat;
        if (vTongue > 0.5) { // lâmina: larga na boca do cano, some na ponta
          float x = vUv.x, w = 0.5 * sqrt(x) * (1.0 - x) + 0.05 * sin(x * 17.0 + uSeed * 9.0) * x * (1.0 - x) + 0.02;
          heat = smoothstep(w * 2.0, 0.0, abs(p.y)) * (1.0 - x) * smoothstep(0.0, 0.05, x) * 1.3;
        } else {
          float r = length(p), a = atan(p.y, p.x);
          float rays = 0.62 + 0.2 * sin(a * 3.0 + uSeed * 6.0) + 0.18 * sin(a * 7.0 - uSeed * 11.0);
          heat = exp(-r * r * 26.0) * 1.5 + 0.55 * exp(-r * 4.6 / rays) * smoothstep(1.0, 0.55, r);
        }
        heat *= 1.0 - 0.6 * uAge;
        vec3 c = mix(vec3(1.0, 0.3, 0.06), vec3(1.0, 0.72, 0.32), smoothstep(0.1, 0.5, heat));
        gl_FragColor = vec4(mix(c, vec3(1.0, 0.95, 0.82), smoothstep(0.5, 1.0, heat)) * heat, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const flashGeo = new THREE.BufferGeometry();
  {
    const P = [], U = [], T = [], quad = (a, b, c, d, t) => { P.push(...a, ...b, ...c, ...a, ...c, ...d); U.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1); T.push(t, t, t, t, t, t); };
    quad([-1.25, -1.25, 0], [1.25, -1.25, 0], [1.25, 1.25, 0], [-1.25, 1.25, 0], 0);
    quad([0, -0.5, 0.05], [0, -0.5, -2.3], [0, 0.5, -2.3], [0, 0.5, 0.05], 1);
    quad([-0.5, 0, 0.05], [-0.5, 0, -2.3], [0.5, 0, -2.3], [0.5, 0, 0.05], 1);
    flashGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); flashGeo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); flashGeo.setAttribute('tongue', new THREE.Float32BufferAttribute(T, 1));
  }
  const flashMesh = new THREE.Mesh(flashGeo, flashMat);
  flashMesh.frustumCulled = false;
  flash.add(flashMesh);
  viewScene.add(flash);
  let flashT = 1, flashSize = 0.1, flashShown = false;

  // ---------- cápsulas ----------
  const caseGeo = mergePieces([turn([[-0.017, 0.0001], [-0.017, 0.0058], [-0.0152, 0.0058], [-0.0148, 0.0047], [-0.0135, 0.0047], [-0.013, 0.0058], [0.008, 0.0054], [0.012, 0.004], [0.018, 0.004], [0.0165, 0.0001]], PALETTE.brass, undefined, undefined, 9)]);
  const cases = new THREE.InstancedMesh(caseGeo, null, MAX_CASES);
  const caseMaterials = [0, 1, 2].map(makeViewMaterial); // materiais próprios: instâncias usam outro shader
  cases.material = caseMaterials[1];
  cases.frustumCulled = false;
  cases.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  viewScene.add(cases);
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
    sway: new Spring(9), lag: new Spring(9), bob: new Spring(9), act: new Spring(12), tense: new Spring(10), kickCrouch: new Spring(14),
  };
  let shown = null, lower = 1, raising = 0.3, ads = 0, time = 0, bobPhase = 0, lastStride = 0, lastYaw = 0, lastPitch = 0, lastCrouch = 0;
  let warm = true, landHit = 0;
  const rest = { action: 'idle', progress: 0, shotAge: 9, ads: 0, mag: 1, id: '', throwKind: 'long' };
  const muzzleView = new THREE.Vector3(0.1, -0.1, -0.8);

  let W = weapons.state, P = player.state; // de quem é a mão na tela
  const weight = () => CONFIG.weight[heft(CONFIG.weapons[W.id])] ?? CONFIG.weight.rifle;

  function kick(e) {
    const cfg = CONFIG.weapons[e.weapon], k = cfg && KICK[cfg.category];
    if (!k || !shown) return;
    const s = cfg.recoil, a = 1 - ads * 0.72, side = Math.random() * 2 - 1;
    S.kickZ.kick(k.z * s * (1 - ads * 0.35));
    S.kickP.kick(k.pitch * s * a);
    S.kickR.kick(k.roll * s * side * a);
    S.kickY.kick(k.roll * 0.4 * s * -side * a);
    flashT = 0; flashShown = false;
    flashSize = (cfg.category === 'sniper' ? 0.15 : cfg.category === 'pistol' ? 0.062 + s * 0.012 : cfg.category === 'smg' ? 0.082 : 0.1) * (QUIET.has(e.weapon) ? 0.45 : 1) * lerp(1, 0.85, ads) * (0.9 + Math.random() * 0.25);
    flashMesh.rotation.z = Math.random() * Math.PI * 2;
    flashMat.uniforms.uSeed.value = Math.random();
    if (!cfg.boltTime && e.weapon !== 'python') eject((CASE_SIZE[cfg.category] ?? 1) * (e.weapon === 'deagle' ? 1.25 : 1));
  }
  bus.on('shot', (e) => { if (W === weapons.state) kick(e); });
  bus.on('bolt', (e) => { if (e.phase === 'open' && e.weapon === shown) eject(CASE_SIZE[heft(CONFIG.weapons[e.weapon])] ?? CASE_SIZE.sniper); });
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
    for (const h of m.hands) h.c.set(h.base);
    m.def.pose(m, state, o);
    if (state.action === 'inspect' && CONFIG.weapons[m.id].kind !== 'knife' && CONFIG.weapons[m.id].kind !== 'bomb') for (let i = 0; i < 6; i++) o[KEYS[i]] += key(LOOK[CONFIG.weapons[m.id].category] ?? LOOK.rifle, state.progress, i + 1);
    for (const n of m.nodes) { n.bp.copy(n.o.position); n.bq.copy(n.o.quaternion); }
    for (const h of m.hands) h.base.set(h.c);
    // Na granada pino, armada, arremesso e novo saque já emendam um no outro: misturar aí só atrasaria o gesto.
    const flows = m.def.freeze && state.throwKind === m.throwKind && (m.action === 'hold' ? state.action === 'throw'
      : (m.action === 'pull' && (state.action === 'hold' || state.action === 'throw') && (1 - m.progress) * CONFIG.weapons[m.id].pull <= dt + 0.002)
      || (m.action === 'throw' && state.action === 'equip' && (1 - m.progress) * CONFIG.weapons[m.id].throwTime <= dt + 0.002));
    const cut = !m.fresh && !flows && !(state.action === 'inspect' && m.action === 'inspect') && (state.action !== m.action || state.progress < m.progress - 1e-4 || (m.def.freeze && state.throwKind !== m.throwKind && state.action !== 'idle' && state.action !== 'equip'));
    m.action = state.action; m.progress = state.progress; m.throwKind = state.throwKind;
    if (m.fresh) { m.t = 1; m.fresh = false; }
    else if (cut) {
      m.t = 0;
      for (const n of m.nodes) {
        n.ep.copy(n.pp).sub(n.o.position);
        n.eq.copy(n.pq).multiply(_qa.copy(n.o.quaternion).invert());
      }
      for (const h of m.hands) for (let i = 0; i < 21; i++) h.err[i] = h.was[i] - h.c[i];
      for (let i = 0; i < 6; i++) m.err[KEYS[i]] = m.prev[KEYS[i]] - o[KEYS[i]];
    } else m.t = Math.min(1, m.t + dt / BLEND);
    const w = 1 - smooth(0, 1, m.t);
    if (w > 0) {
      for (const n of m.nodes) {
        n.o.position.addScaledVector(n.ep, w);
        n.o.quaternion.premultiply(_qb.copy(_qi).slerp(n.eq, w));
      }
      for (const h of m.hands) for (let i = 0; i < 21; i++) h.c[i] += h.err[i] * w;
      for (let i = 0; i < 6; i++) o[KEYS[i]] += m.err[KEYS[i]] * w;
    }
    for (const n of m.nodes) { n.pp.copy(n.o.position); n.pq.copy(n.o.quaternion); }
    for (const h of m.hands) h.was.set(h.c);
    for (let i = 0; i < 6; i++) m.prev[KEYS[i]] = o[KEYS[i]];
    return o;
  }

  function aimArms(m) { // dedos na pegada do momento; o antebraço sempre aponta do pulso para o cotovelo, fora da tela
    for (const h of m.hands) {
      const arm = h.o.userData.arm;
      if (!arm || !h.o.visible) continue;
      h.o.userData.flex();
      h.o.getWorldQuaternion(_qa);
      _v.copy(arm.position).applyMatrix4(h.o.matrixWorld);
      _w.copy(h.elbow).sub(_v).normalize(); const ry = _w.y, rz = _w.z; _far.copy(_w); _w.applyQuaternion(_qb.copy(_qa).invert());
      const bend = Math.acos(Math.min(1, Math.max(-1, _w.z))); // punho não dobra além do natural: passou disso, o cotovelo abre
      if (bend > BEND) { const a = BEND + (bend - BEND) * 0.25, r = Math.sin(a) / (Math.hypot(_w.x, _w.y) || 1); _w.set(_w.x * r, _w.y * r, Math.cos(a)); }
      _w.applyQuaternion(_qa); // mas o braço sempre vem de baixo e de trás: nunca passa na frente da câmera
      const back = Math.min(1, Math.max(0, _w.y > ELBOW_Y && _w.y > ry ? (_w.y - ELBOW_Y) / (_w.y - ry) : 0, _w.z < ELBOW_Z && _w.z < rz ? (ELBOW_Z - _w.z) / (rz - _w.z) : 0));
      _w.lerp(_far, back).normalize().applyQuaternion(_qa.invert());
      arm.quaternion.setFromUnitVectors(_z, _w);
      arm.updateMatrixWorld(true);
    }
  }

  function update(dt) {
    const s = W, p = P, cfg = CONFIG.weapons[s.id], wt = weight();
    dt = Math.max(dt, 0);
    time += dt;

    // Troca: a antiga desce, a nova sobe.
    if (!shown) { show(s.id); lower = 1; }
    if (shown !== s.id) {
      lower = Math.min(1, lower + dt / DROP);
      if (lower >= 1) { show(s.id); raising = cfg?.kind === 'knife' ? 0.13 : Math.max(0.2, (cfg?.equip ?? 0.6) * 0.55); } // a faca sobe logo: o giro da puxada tem que aparecer
    } else lower = Math.max(0, lower - dt / raising);
    const m = models[shown], current = shown === s.id;
    if (!current) { rest.shotAge += dt; rest.id = shown; } else { rest.shotAge = s.shotAge; rest.mag = s.mag; rest.throwKind = s.throwKind; }
    if (current || !m.def.freeze) { rest.action = 'idle'; rest.progress = 0; } else { rest.action = m.action; rest.progress = m.progress; } // granada: desce no gesto em que estava
    if (cfg?.kind === 'knife') { // braços da faca: passo a passo, com a intensidade da corrida
      const q = m.gait ??= {}, go = clamp01(S.move.x) * (0.35 + 0.65 * clamp01(S.run.x)) * (1 - 0.8 * clamp01(S.act.x)); q.run = clamp01(S.run.x) * (1 - 0.6 * clamp01(S.act.x)); q.swing = Math.sin(bobPhase * Math.PI) * go; q.beat = -Math.cos(bobPhase * Math.PI * 2) * go; q.time = time;
    }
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
    const run = S.run.update(p.running && ground ? clamp01((speed - wt.walk * 0.6) / (wt.run - wt.walk * 0.6)) : 0, dt) * free * 0.3; // correr é o normal: a arma quase não abaixa
    const lowered = run * (1 - busy) * (cfg?.kind === 'knife' ? 0.35 : cfg?.kind === 'grenade' ? 0.5 : 1);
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

    // Granada armada: braço firme, com um tremor miúdo de tensão.
    const tense = S.tense.update(current && s.action === 'hold' ? 1 : 0, dt);
    const tx = Math.sin(time * 31) * 0.0005 * tense, ty = (Math.sin(time * 23 + 1) * 0.0006 - 0.003) * tense;

    // Composição. Em telas estreitas a arma chega mais perto do centro; em largas, afasta um pouco.
    const wide = clamp(viewCamera.aspect / (16 / 9), 0.8, 1.1);
    const hip = m.def.hip, at = m.def.ads ?? hip;
    const arc = aim * free * 4; // leve arco no caminho da mira
    holder.position.set(
      lerp(hip.p[0] * wide, at.p[0], aim) + (sx + bx + b2 - side * 0.008) * calm - lowered * 0.012 - crouch * 0.008 * free + tx,
      lerp(hip.p[1], at.p[1], aim) + (sy + by + b1 + air) * calm - land * lerp(1, 0.12, aim) - arc * 0.006 - lowered * 0.022 + crouch * 0.01 * free - dip * free - low * 0.3 + ty,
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
      flash.quaternion.copy(holder.quaternion);
      flash.scale.setScalar(flashSize * (1 - 0.3 * clamp01(flashT / FLASH)));
      flashMat.uniforms.uAge.value = clamp01(flashT / FLASH);
    } else flash.visible = false;
    flashT += dt;

    updateCases(dt, dy);
    _qa.copy(camera.quaternion).invert();
    sun.position.copy(sunDir).applyQuaternion(_qa);
    viewScene.environmentRotation.y = -p.yaw;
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
    cases.visible = alive;
  }

  // Aquecimento: no primeiro desenho tudo está visível (longe, fora da tela), para geometrias e shaders já
  // irem para a placa de vídeo. Trocar de arma ou atirar depois disso não engasga.
  function keepWarm() {
    for (const id in models) { const m = models[id]; m.root.visible = true; if (id !== shown) m.root.position.set(0, -50, 0); }
    if (!flash.visible) { flash.position.set(0, -50, 0); flash.visible = true; }
    cases.visible = true;
  }
  flashMesh.onAfterRender = () => {
    if (!warm) return;
    warm = false;
    for (const id in models) models[id].root.visible = id === shown;
  };

  /** Posição, no mundo, da boca do cano. Corrige a diferença entre o campo de visão da arma e o do jogo. */
  function muzzleWorld(out, left = false) {
    const k = Math.tan(camera.fov * Math.PI / 360) / camera.zoom / Math.tan(viewCamera.fov * Math.PI / 360);
    return out.set(muzzleView.x * (left ? -k : k), muzzleView.y * k, muzzleView.z).applyQuaternion(camera.quaternion).add(camera.position);
  }

  function reset() {
    for (const k in S) S[k].reset();
    const wt = weight();
    S.sway.reset(wt.sway); S.lag.reset(wt.lag); S.bob.reset(wt.bob);
    for (const id in models) { models[id].fresh = true; if (!warm) models[id].root.visible = false; }
    for (const c of pool) c.life = 0;
    shown = null; lower = 1; raising = 0.35; ads = 0; time = 0; bobPhase = 0; flashT = 1; flashShown = true; landHit = 0;
    lastYaw = P.yaw; lastPitch = P.pitch; lastStride = P.stride ?? 0; lastCrouch = P.crouch ?? 0;
    flash.visible = false;
  }

  /** 0 Baixo: Lambert liso e mãos simples; 1 Médio; 2 Alto: material rico, reflexos melhores, contraluz e gravações. */
  let detail = 1;
  // Skins: cada faca guarda a dela. Na mão de outra pessoa (câmera da morte, assistir) aparece a original: o jogo não sabe a skin dos outros.
  let skins = {};
  function wear(id, skin = W === weapons.state ? skinOf(skins, id) : '') { if (CONFIG.weapons[id]?.kind === 'knife') dress(models[id].root, skin, detail); }
  function setSkins(map) { skins = { ...map }; for (const id of CONFIG.slots.knife) wear(id); warm = true; } // compila a pedra já no menu, fora da partida
  function setQuality(q) {
    const d = clamp(Math.round(q?.detail ?? 1), 0, 2);
    if (d === detail) return;
    detail = d;
    for (const id in models) {
      const m = models[id];
      m.root.traverse((o) => {
        if (VIEW_MATERIALS.includes(o.material)) o.material = VIEW_MATERIALS[d];
        if (o.userData.levels) o.geometry = o.userData.levels[d ? 1 : 0];
      });
      wear(id);
      if (d === 2 && !m.marks) m.marks = addMarks(m);
      if (m.marks) m.marks.visible = d === 2;
    }
    cases.material = caseMaterials[d];
    if (d) viewScene.environment = envs[d] ??= makeEnvironment(true);
    viewScene.environmentIntensity = d === 2 ? 1.28 : 1;
    fill.visible = d < 2; rim.visible = d === 2;
    warm = true; // o próximo quadro compila e envia tudo deste nível de uma vez: nada engasga no primeiro tiro ou na recarga
  }
  /** Desenha a arma de lado, sem as mãos, num canvas 2D (cartões do inventário). */
  const side = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 10), box = new THREE.Box3(), part = new THREE.Box3(), size = new THREE.Vector3(), mid = new THREE.Vector3(), clearColor = new THREE.Color();
  const icons = new Map(); // cada desenho é feito uma vez só; depois é cópia, sem parar o jogo
  /** bare: silhueta clara. Sem ele, a arma colorida. Os dois com fundo transparente. */
  function drawIcon(renderer, id, canvas, bare = false, skin = skinOf(skins, id)) {
    const key = `${id}|${bare ? '' : skin}|${bare}|${canvas.width}x${canvas.height}`; let c = icons.get(key);
    if (!c) { c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; wear(id, bare ? '' : skin); paintIcon(renderer, id, c, bare); wear(id); icons.set(key, c); }
    const g = canvas.getContext('2d'); g.clearRect(0, 0, canvas.width, canvas.height); g.drawImage(c, 0, 0);
  }
  function paintIcon(renderer, id, canvas, bare) {
    const m = models[id], w = canvas.width, h = canvas.height, seen = viewScene.children.map((o) => o.visible), roots = Object.values(models).map((o) => o.root.visible);
    const homes = m.hands.map((x) => { const p = x.o.parent; p.remove(x.o); return p; });
    for (const o of viewScene.children) if (!o.isLight && !o.children.includes(holder) && o !== holder) o.visible = false;
    for (const k in models) models[k].root.visible = k === id;
    holder.position.set(0, 0, 0); holder.rotation.set(0, 0, 0); m.root.position.set(0, 0, 0); m.root.rotation.set(0, 0, 0);
    m.def.pose(m, rest, zero()); // peças no lugar (pente encaixado), mesmo que a arma nunca tenha sido sacada ou esteja recarregando
    if (CONFIG.weapons[id].kind === 'knife') { m.parts.swing.rotation.set(0, 0, 0); m.parts.swing.position.set(0, 0, 0); } // de perfil, sem a inclinação da mão
    sun.position.set(-0.55, 0.75, -0.2);
    holder.updateMatrixWorld(true);
    box.makeEmpty();
    m.root.traverse((o) => { if (o.isMesh && o.visible) { o.geometry.computeBoundingBox(); box.union(part.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)); } });
    box.getSize(size); box.getCenter(mid);
    const half = Math.max(size.z / 2 / (w / h), size.y / 2) * 1.12;
    side.top = half; side.bottom = -half; side.right = half * w / h; side.left = -side.right; side.updateProjectionMatrix();
    side.position.set(mid.x - 3, mid.y, mid.z); side.lookAt(mid);
    const ratio = renderer.getPixelRatio(), alpha = renderer.getClearAlpha(), full = renderer.getSize(new THREE.Vector2());
    renderer.getClearColor(clearColor);
    renderer.setViewport(0, 0, w / ratio, h / ratio);
    const g = canvas.getContext('2d', { willReadFrequently: true });
    const take = (back) => { renderer.setClearColor(back, 1); renderer.clear(); renderer.render(viewScene, side); g.drawImage(renderer.domElement, 0, renderer.domElement.height - h, w, h, 0, 0, w, h); return g.getImageData(0, 0, w, h); };
    if (bare) { take(0xff00ff); mask(canvas); }
    else { // o canvas principal não guarda transparência: o que muda entre o fundo preto e o branco é o vão
      const dark = take(0x000000), light = take(0xffffff), d = dark.data, l = light.data;
      for (let i = 0; i < d.length; i += 4) { const a = 255 - Math.max(0, l[i + 1] - d[i + 1]), k = a ? 255 / a : 0; for (let j = 0; j < 3; j++) d[i + j] = Math.min(255, d[i + j] * k * 1.12 + 6); d[i + 3] = a; }
      g.putImageData(dark, 0, 0);
    }
    renderer.setViewport(0, 0, full.x, full.y); renderer.setClearColor(clearColor, alpha);
    m.hands.forEach((x, i) => homes[i].add(x.o));
    viewScene.children.forEach((o, i) => { o.visible = seen[i]; });
    Object.values(models).forEach((o, i) => { o.root.visible = roots[i]; });
  }
  /** Silhueta clara: o canvas principal não guarda transparência, então o fundo é uma cor que nenhuma arma tem. */
  function mask(canvas) {
    const g = canvas.getContext('2d'), im = g.getImageData(0, 0, canvas.width, canvas.height), d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      const away = Math.min(1, Math.max(0, 1 - (Math.min(d[i], d[i + 2]) - d[i + 1]) / 200)), tone = 150 + 105 * Math.min(1, (d[i + 1] / 255) * 1.7); // o volume continua legível
      d[i] = d[i + 1] = d[i + 2] = tone; d[i + 3] = away * away * 255;
    }
    g.putImageData(im, 0, 0);
  }
  /** Opcional: direção (para o sol) usada no cenário. */
  function setSun(direction) { sunDir.copy(direction).normalize(); }

  reset();
  /** Mostra a arma de outra pessoa (câmera da morte): estados no formato de weapons.state e player.state. null volta para a sua. */
  function act(w, p) { W = w ?? weapons.state; P = w ? p : player.state; for (const id of CONFIG.slots.knife) wear(id); reset(); if (w && DEFS[W.id]) { show(W.id); lower = 0; } }
  return { act, kick, muzzleWorld, update, reset, setQuality, setSkins, setSun, drawIcon, models, holder, get shown() { return shown; }, get acting() { return W === weapons.state ? null : W; } };
}
