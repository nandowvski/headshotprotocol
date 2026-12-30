// Câmera de quem morreu: vê um aliado vivo, bot ou pessoa, em primeira pessoa. Usada pela partida contra bots e pela online.
// Espaço troca para terceira pessoa só onde o modo deixa (rules.watchThird); sem isso, a câmera fica presa nos olhos dele.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { wrap } from './charmodel.js';

const HIDDEN = 7; // camada que nenhuma câmera desenha: o corpo assistido continua animado (é ele que leva os tiros), só não aparece

/** state: o da partida; ganha `watching` (quem) e `eyes` { on: primeira pessoa, scoped, swap: dá para trocar }. */
export function createSpectator({ bus, world, player, characters, input, camera, view = null, state, rules }) {
  const eyes = state.eyes = { on: false, scoped: false, swap: !!rules.watchThird };
  const pos = new THREE.Vector3(), rot = new THREE.Euler(0, 0, 0, 'YXZ'), aim = new THREE.Vector3(), dir = new THREE.Vector3();
  const ray = { distance: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), surface: '' };
  let third = false, fixed = false, deadFor = 0, yaw = 0, pitch = 0, fresh = true, height = 0, hidden = null;
  let gun = '', since = 9, reload = 9, steady = 0; // s desde que puxou a arma; s desde que começou a recarregar; s mirando
  const act = { id: '', action: 'idle', progress: 0, shotAge: 9, ads: 0, mag: 30, reserve: 90, kind: 'none', throwKind: 'long', raise: 0, turn: 0, scoped: false };
  const me = { yaw: 0, pitch: 0, velocity: new THREE.Vector3(), speed: 0, onGround: true, running: false, stride: 0, crouch: 0, alive: true };

  const GONE = 1 << HIDDEN, masks = new WeakMap(); // camadas de antes, para devolver (a fumaça usa outras)
  const vanish = (o) => { const m = o.layers.mask; if (m !== GONE) { masks.set(o, (masks.get(o) ?? 0) | (m & ~GONE)); o.layers.mask = GONE; } };
  const appear = (o) => { if (masks.has(o)) { o.layers.mask = masks.get(o) | (o.layers.mask & ~GONE); masks.delete(o); } };
  /** Só o corpo de quem está emprestando os olhos some. */
  function hide(c) { if (hidden && hidden !== c) hidden.rig.root.traverse(appear); hidden = c; if (c) c.rig.root.traverse(vanish); }
  function leave() { if (hidden) hide(null); eyes.on = eyes.scoped = false; if (view?.acting === act) view.act(null); }

  bus.on('botShot', (e) => { if (eyes.on && !e.replay && e.character === state.watching) { act.shotAge = 0; view.kick(e); } });
  bus.on('botReload', (e) => { if (e.character === state.watching) reload = 0; });

  function pick(step) {
    const list = characters.list, n = list.length, at = state.watching ? list.indexOf(state.watching) : -1;
    for (let k = 1; k <= n; k++) {
      const c = list[(((at + step * k) % n) + n) % n];
      if (c.alive && (rules.canWatch ? rules.canWatch(c) : c.team === 'ally')) { if (c !== state.watching) { state.watching = c; fresh = true; } return; }
    }
    state.watching = null;
  }

  /** Dentro do quadro da partida: escolhe quem e põe a câmera. */
  function update(dt, playing = true) {
    if (player.state.alive) return;
    deadFor += dt;
    const next = input.pressed('fire'), back = input.pressed('alt'); // esquerdo: próximo aliado; direito: o anterior
    if (playing && deadFor < rules.deathCam && !next && !back) return; // primeiro, o próprio lugar (quem põe é o player.js)
    deadFor = Math.max(deadFor, rules.deathCam);
    if (!state.watching?.alive || next || back) pick(back && !next ? -1 : 1);
    const c = state.watching;
    if (c) {
      const first = !third && !!view && !c.drive?.down && !c.drive?.sky, look = c.drive?.pitch ?? 0, tall = c.drive?.prone ? 0.58 : c.crouching ? CONFIG.player.crouchHeight : CONFIG.player.standHeight;
      if (fresh) { fresh = false; yaw = c.yaw; pitch = look; height = tall; gun = ''; reload = 9; steady = 0; act.shotAge = 9; me.stride = 0; }
      const k = 1 - Math.exp(-dt * (first ? 30 : 12)); yaw += wrap(c.yaw - yaw) * k; pitch += ((first ? look : look * 0.7 - 0.08) - pitch) * k; height += (tall - height) * (1 - Math.exp(-14 * dt));
      rot.set(pitch, yaw, 0);
      if (first) pos.set(c.position.x, c.position.y + height - CONFIG.player.eyeOffset, c.position.z);
      else {
        aim.set(c.position.x, c.position.y + (c.drive?.down || c.drive?.prone ? 0.9 : c.crouching ? 1.25 : 1.75), c.position.z); dir.set(0.42, 0.18, 1.9).applyEuler(rot);
        const l = dir.length(); dir.multiplyScalar(1 / l);
        pos.copy(aim).addScaledVector(dir, world.raycast(aim, dir, l + 0.2, ray) ? Math.max(ray.distance - 0.2, 0.05) : l);
      }
      fixed = true;
    } else if (!playing && !fixed) { const s = world.info.spawns[state.side][0]; pos.set(s.x, s.y + 3.2, s.z); rot.set(-0.15, s.yaw, 0); fixed = true; }
    if (fixed) { camera.position.copy(pos); camera.rotation.copy(rot); } // sem aliado vivo: parada onde estava
  }

  /** Depois da câmera da morte e antes da arma na mão. busy: a câmera da morte está no ar. */
  function show(dt, busy) {
    const c = player.state.alive || busy ? null : state.watching;
    if (c?.alive && eyes.swap && input.pressed('jump')) { third = !third; fresh = true; }
    if (!c?.alive || third || !view || fresh || c.drive?.down || c.drive?.sky) { leave(); return; }
    const id = c.weapon || 'none', cfg = CONFIG.weapons[id], work = state.action?.who === c && state.action.kind === 'plant' ? state.action : null;
    const fast = Math.hypot(c.velocity.x, c.velocity.z), first = view.acting !== act;
    if (gun !== id) { since = gun ? 0 : 9; gun = id; reload = 9; act.shotAge = 9; } else since += dt;
    act.shotAge += dt; reload += dt;
    me.yaw = yaw; me.pitch = pitch; me.velocity.copy(c.velocity); me.speed = fast; me.onGround = c.onGround; me.running = fast > 3.6; me.crouch = c.crouching ? 1 : 0; if (c.onGround) me.stride += fast * dt * 0.55;
    act.id = work ? 'c4' : id; act.kind = work ? 'bomb' : cfg?.kind ?? 'none'; act.action = 'idle'; act.progress = 0;
    if (work) { act.action = 'plant'; act.progress = work.progress; }
    else if (cfg?.reload && reload < cfg.reload) { act.action = 'reload'; act.progress = reload / cfg.reload; }
    else if (cfg?.boltTime && act.shotAge < cfg.boltTime) { act.action = 'bolt'; act.progress = act.shotAge / cfg.boltTime; }
    else if (cfg?.equip && since < cfg.equip) { act.action = 'equip'; act.progress = since / cfg.equip; }
    steady = cfg?.category === 'sniper' && act.action === 'idle' && c.drive?.aim > 0.5 && fast < 1.2 ? steady + dt : 0; // parado e mirando: vê pela luneta
    eyes.on = true; eyes.scoped = steady > 0.2; hide(c);
    if (eyes.scoped) { const half = Math.tan(camera.fov * Math.PI / 360) * cfg.adsFov; camera.fov = Math.atan(half) * 360 / Math.PI; camera.updateProjectionMatrix(); } // o player.js devolve o campo normal a cada quadro
    if (first) view.act(act, me);
  }

  return {
    update, show,
    /** O jogador acabou de cair: conta de novo o tempo no próprio lugar. */
    fell() { deadFor = 0; fixed = false; },
    /** Rodada nova ou partida desmontada. */
    reset() { leave(); state.watching = null; deadFor = 0; fixed = false; fresh = true; },
    /** Partida nova começa em primeira pessoa. */
    restart() { third = false; },
    get third() { return third; },
  };
}
