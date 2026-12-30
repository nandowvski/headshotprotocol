// Battle Royale deste lado da tela: liga a ilha, leva o jogador do avião ao fim da partida e mostra o que o servidor decide.
// Mesma forma de match.js, mas com active sempre falso: nada das regras da Destruição vale aqui, e nada daqui vale lá.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Rig } from '../charmodel.js';
import * as R from './regras.js';
import { SEA } from './terreno.js';
import { createServer } from './servidor.js';
import { createBots } from './bots.js';
import { createSpectator } from '../spectator.js';
import { createVisual, shapeOf, keyOf as itemKey, FIGURES } from './visual.js';
import { createFigures } from './figuras.js';
import { createRoyaleHud } from './hud.js';
import { createBackpack } from './mochila.js';
import { createScore } from './trilha.js';
import { createCollateral } from '../colateral.js';
import { createKeypad } from './teclado.js';
import { botLevel, wireLevel } from './nivel.js';
import { createFinder } from './acha-pc.js'; // finder: ajuda temporária de teste
import { FALL_TIME } from './segredos.js';
import { keyName } from '../keys.js';
import { ACT, clean, isObject, num, r2, seen } from '../net/wire.js';
import { FL, RATE, cleanAsk, cleanSave, cleanThrow, createHost, createMirror, packPoses, readPoses } from './rede.js';

const HAZE = new THREE.Fog(0xc3d6e0, 90, 1100); // ar da ilha: o longe clareia e dá noção de distância
const YARD = { x: -40, z: -160, r: 11, shown: 11 }, WARM = 14, WARM_NET = 25, WARM_MAX = 45; // sala de espera: pátio do Porto, bots à vista, s de espera sozinho, com amigos e no máximo esperando alguém carregar
const FALL = 25, DIVE = 36, GLIDE = 7.5, OPEN = 62; // m/s caindo, mergulhando e de paraquedas; altura em que ele abre
const NAMES = ['Sagui', 'Tatu', 'Onça', 'Jacaré', 'Carcará', 'Sucuri', 'Lobo-guará', 'Tucano', 'Capivara', 'Piranha', 'Gavião', 'Arara', 'Jaguatirica', 'Quati', 'Harpia', 'Boto', 'Tamanduá', 'Caipora', 'Saci', 'Curupira', 'Boitatá', 'Cangaceiro', 'Vaqueiro', 'Pescador', 'Garimpeiro', 'Seringueiro', 'Jangadeiro', 'Tropeiro', 'Bandeirante', 'Sabiá', 'Marimbondo', 'Cascavel'];
let ME = 'eu'; // meu número na partida: na rede, o da conta
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function createRoyale({ bus, world, player, weapons, characters, input, camera, scene, view, grenades = null, smoke = null, settings, drawIcon, audio, onAgain, onExit, renderer, onNeedClick = () => {}, scoreOpen = () => false }) {
  const state = { eyes: { on: false, scoped: false }, watching: null, phase: 'end', falling: false }, figures = createFigures(renderer, shapeOf), hud = createRoyaleHud({ settings, figures, onAgain, onExit, onWatch: async () => { await input.capture(); hud.closeEnd(); } });
  const watcher = createSpectator({ bus, world, player, characters, input, camera, view, state, rules: { watchThird: true, deathCam: 1.2, canWatch: (c) => c.team === 'ally' || !teamLeft() } }); // a mesma câmera da Destruição: olhos do aliado, e Espaço troca para terceira pessoa
  const pad = createKeypad({ bus, input }); let nuke = null;
  const finder = createFinder({ root: scene, camera, blocked: () => pad.open });
  const score = createScore({ deck: () => audio?.deck ?? null });
  let on = false, server = null, bots = null, visual = null, size = 'big', me = null, lens = null;
  const pool = {}, bag = {}, by = new Map(), fliers = []; // by: id → personagem; fliers: quem está no avião ou caindo
  let squad = 1, watching = null, pings = [], callT = 0, eyeLow = 0;
  let mapOn = false, want = null, warming = false, net = null, slots = [], names = null; // net: a partida pela rede; slots: ids na ordem das vagas
  const shots = new Map(), pend = new Set(), asks = new Map(), acts = []; let hitN = 0, poseIn = 0, helloIn = 0, saveIn = 0, savedAs = '';
  let mine = null, work = null, aimed = null, look = 0, endIn = 0, result = null, warned = '', nextZone = {}, self = null, prompt = null;
  const ray = { distance: 0, point: v3(), normal: v3(), surface: '' }, a = v3(), b = v3(), DOWN = v3(0, -1, 0), pos = v3();
  const fit = { radius: 0.36, height: 1.8, stepHeight: 0.4, wasOnGround: false };
  const ground = (x, z) => world.groundAt(x, z);
  ground.free = (x, y, z) => world.canStand(b.set(x, y + 0.04, z), 0.12, 0.3);
  ground.under = (p) => { a.set(p.x, p.y + 0.6, p.z); return world.raycast(a, DOWN, 60, ray) ? ray.point.y + 0.02 : p.y; };
  ground.clear = (x, z) => { const y = ground(x, z); for (const [u, v] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]) { a.set(x + u, y + 40, z + v); if (!world.raycast(a, DOWN, 60, ray) || Math.abs(ray.point.y - y) > 1) return false; } return true; }; // céu aberto e quase plano: onde um drop pode cair
  ground.top = (x, z) => { const y = world.groundAt(x, z); a.set(x, y + 70, z); return world.raycast(a, DOWN, 90, ray) ? ray.point.y : y; }; // onde uma coisa que cai do céu bate: telhado ou chão
  const SKY = v3(0, 1, 0); ground.covered = (p) => { a.set(p.x, p.y + 0.5, p.z); return p.y < 1.5 || world.raycast(a, SKY, 70, ray); }; // embaixo de um teto, ou debaixo da terra
  const keyOf = (a) => keyName(settings.keysBR[a]), nameOf = (id) => (id === ME ? 'Você' : by.get(id)?.name ?? '');
  const GUN = (id) => (id === 'zona' ? 'a zona' : id === 'bomba' ? 'bomba' : id === 'raio' ? 'raio' : id === 'queda' ? 'queda' : id === 'none' ? 'soco' : CONFIG.weapons[id]?.name ?? '');

  wireLevel();
  // ---------- Começo e fim ----------
  /** kind: 'big' ou 'mini', com a equipe depois de dois-pontos ('big:dupla'). Sozinho contra bots. */
  function start(kind = 'big') {
    const [k0, k1] = String(kind).split(':'); size = R.MODES[k0] ? k0 : 'big'; squad = R.TEAMS[k1] ?? 1; ME = 'eu'; names = null;
    lead([{ id: ME, name: 'Você', squad: 0 }], R.MODES[size].players - (R.MODES[size].players % squad), firstTime() ? 32 : WARM);
  }
  /** O que a partida anterior deixou neste navegador: onde a zona fechou e se um raio acertou alguém. Serve só para sortear diferente. */
  const PAST = 'headshot-protocol-br-anterior', past = () => { try { const q = JSON.parse(localStorage.getItem(PAST)); return q && Number.isFinite(q.x) && Number.isFinite(q.z) ? { x: q.x, z: q.z, bolt: q.bolt === true } : null; } catch { return null; } }, remember = (q) => { try { localStorage.setItem(PAST, JSON.stringify({ ...past(), ...q })); } catch { /* sem memória no navegador */ } };
  const firstTime = () => { try { return !localStorage.getItem('headshot-protocol-br-dicas'); } catch { return false; } };
  /** Monta a partida em quem manda nela: gente primeiro, bots completando as equipes e as vagas. */
  function lead(humans, total, warm) {
    names ??= [...NAMES].sort(() => Math.random() - 0.5); const people = [], groups = new Map(); let team = 0;
    for (const h of humans) { const key = h.squad > 0 && squad > 1 ? h.squad : `s${h.id}`; if (!groups.has(key)) groups.set(key, { team: team++, n: 0 }); const g = groups.get(key); g.n++; people.push({ id: h.id, name: h.name, team: g.team, bot: false }); }
    let n = 0; const bot = (t) => people.push({ id: `bot${n}`, name: names[n++ % names.length], team: t, bot: true });
    for (const g of groups.values()) while (g.n++ < squad) bot(g.team); while (people.length + squad <= total) { for (let i = 0; i < squad; i++) bot(team); team++; }
    stage(people); for (const p of people) p.pos = p.id === ME ? player.state.position : p.bot ? by.get(p.id).position : v3(YARD.x, 7, YARD.z);
    server = createServer({ info: world.info, mode: size, people, seed: (Math.random() * 2 ** 32) >>> 0, ground, emit: hear, warm, past: past() }); remember({ x: Math.round(server.last.x), z: Math.round(server.last.z), bolt: false }); me = server.actors.get(ME); server.plane.y = 185; server.plane.speed = 26; server.plane.t = 0;
    bots = createBots({ level: botLevel(), world, characters, server, bus, smoke, info: world.info, report: (id, kind, gun, at) => net?.host?.act(id, { kind, gun, x: at.x, y: at.y, z: at.z }) }); for (const c of characters.list) if (!c.net) bots.add(c, server.actors.get(c.id));
    dress(); let i = 0; for (const c of characters.list) if (!c.net) { c.idle = i++ < YARD.shown ? { x: 0, z: 0, wait: 0 } : null; if (c.idle) { const q = i * 2.4, d = 3 + i * 0.7; c.position.set(YARD.x + Math.cos(q) * d, 0, YARD.z + Math.sin(q) * d); c.position.y = ground(c.position.x, c.position.z); c.yaw = Math.random() * 6; c.idle.x = c.position.x; c.idle.z = c.position.z; } c.rig.root.visible = !!c.idle; }
    if (server.phase === 'warm') gather(); else board();
  }
  /** O mundo, os corpos e as mãos vazias: igual para quem manda e para quem só joga. */
  function stage(people) {
    const mine0 = people.find((p) => p.id === ME); hud.closeEnd(); pad.close(); pack.toggle(false); nuke = null; document.body.classList.remove('nuke');
    world.load('ilha'); characters.setOutline(false); characters.setRemote(strike);
    characters.load(people.filter((p) => p.id !== ME).map((p) => ({ id: p.id, name: p.name, team: p.team === mine0.team ? 'ally' : 'enemy', brain: true, held: true, net: !!net && (!p.bot || !hosting()), weapon: 'none', position: v3(0, 400, 0) })));
    player.reset(); weapons.setInfinite(false); weapons.setInventory({});
    weapons.setRules({ locked: true, use: false, buy: false, royale: true, punch: true, ballistics: 'queda', range: 300, damage: R.bodyDamage, toss, nades: { he: R.NADES.he.max, flash: R.NADES.flash.max, smoke: R.NADES.smoke.max } });
    for (const k in R.NADES) extra[k] = 0; grenades?.reset(); smoke?.reset(); grenades?.setMode({ ...CONFIG.modes.destruicao.grenades, mine: true, self: (amount, hit) => server.handle(ME, { type: 'hit', to: ME, weapon: 'he', part: 'torso', amount, distance: hit.distance, point: hit.point, direction: hit.direction }), thrown: lob });
    for (const k in R.CALIBERS) pool[k] = 0; for (const k in R.SUPPLIES) bag[k] = 0; weapons.share(pool, R.caliber); weapons.setInventory({});
    by.clear(); for (const c of characters.list) { by.set(c.id, c); c.bits = FL.hide; c.puppet = !c.net; c.rig.root.visible = false; } slots = people.map((p) => p.id);
    lens ??= [camera.near, camera.far]; camera.near = 0.08; camera.far = 1100; camera.updateProjectionMatrix(); fliers.length = 0; mine = null;
    left.clear(); blooded = false; chain = 0; chainAt = -99; both.reset(); blow.id = null; shots.clear(); pend.clear(); asks.clear(); acts.length = 0; pings.length = 0; watching = null; watcher.reset(); watcher.restart(); eyeLow = 0; player.limit.low = false; mapOn = false; want = null; work = aimed = result = null; endIn = 0; warned = ''; blooded = false; calm = true; chain = 0; chainAt = -99; pulseT = outT = 0; heard.table = heard.series = null;
  }
  function dress() {
    scene.fog = HAZE; visual ??= createVisual({ scene, camera, info: world.info, ground, nature: () => world.scenery?.nature }); figures.paint(FIGURES); visual.weather.set(server); visual.weather.setDetail(CONFIG.quality[settings.quality]?.detail ?? 1); falling.length = 0; redSaid = false; visual.bombs.reset(server.craters); visual.root.visible = true; visual.dirty(); visual.chests(server.chests); setSecrets(); hud.setMap(world.scenery.mapImage());
    if (!self) { self = { rig: new Rig('ally'), drive: { position: pos, velocity: v3(), yaw: 0, onGround: false, crouch: false, blind: 0, pitch: 0, aim: 0, brain: false } }; self.rig.setOutline(false); self.rig.setWeapon('none'); scene.add(self.rig.root); }
    self.rig.setDetail(CONFIG.quality[settings.quality]?.detail ?? 1); self.rig.reset(self.drive); self.rig.root.visible = false; on = true; state.phase = 'live'; document.body.dataset.game = 'royale'; bus.emit('trails', { on: true }); hud.show(true);
  }
  /** Sala de espera: todo mundo solto no pátio do Porto até o avião decolar. */
  function gather() {
    warming = true; state.falling = false; visual.plane.visible = false; const k = slots.indexOf(ME) * 0.9, x = YARD.x + Math.cos(k) * 5, z = YARD.z + Math.sin(k) * 5; player.spawnAt({ x, y: ground(x, z) + 0.02, z, yaw: Math.atan2(x - YARD.x, z - YARD.z) });
    if (firstTime()) hud.tips(true); hud.note('Sala de espera', net ? 'Ande por aí enquanto todo mundo entra. O soco aqui não machuca.' : `O avião já vem. Aperte ${keyOf('inspect')} para decolar agora.`, 6);
  }
  /** O avião decola com todos dentro. */
  function board() {
    warming = false; const f = server.plane; fliers.length = 0; player.spawnAt({ x: f.x, y: f.y, z: f.z, yaw: Math.atan2(-f.dx, -f.dz) }); player.state.pitch = -0.35; weapons.setInventory({});
    mine = { a: me, c: null, stage: 'plane', open: 0, v: v3(), yaw: player.state.yaw, tone: 0 }; fliers.push(mine);
    for (const c of characters.list) { c.idle = null; c.bits = FL.hide; c.rig.root.visible = false; if (c.net) continue; c.puppet = true; const s = target(); fliers.push({ a: server.actors.get(c.id), c, stage: 'plane', open: 0, v: v3(), yaw: 0, tone: 1 + c.index, to: s, at: jumpAt(s) }); }
    state.falling = true; player.setDriver(drive); hud.note(`Aperte ${keyOf('inspect')} para pular do avião`, `Veja a ilha inteira com ${keyOf('map')}. Segure ${keyOf('free')} para olhar em volta sem virar o corpo.`, 9); place();
  }
  /** Bots passeando no pátio enquanto se espera. */
  function stroll(dt) {
    for (const c of characters.list) if (c.idle) {
      const o = c.idle, p = c.position, x = o.x - p.x, z = o.z - p.z, d = Math.hypot(x, z); if (d < 0.3) { c.velocity.set(0, 0, 0); if ((o.wait -= dt) <= 0) { const q = Math.random() * 6.283, w = Math.random() * YARD.r; o.x = YARD.x + Math.cos(q) * w; o.z = YARD.z + Math.sin(q) * w; o.wait = 1 + Math.random() * 5; } } else { const v = 2.1; c.velocity.set(x / d * v, 0, z / d * v); c.yaw += Math.atan2(Math.sin(Math.atan2(-x, -z) - c.yaw), Math.cos(Math.atan2(-x, -z) - c.yaw)) * Math.min(1, dt * 6); p.x += c.velocity.x * dt; p.z += c.velocity.z * dt; p.y = ground(p.x, p.z); }
      c.onGround = c.drive.onGround = true; c.drive.aim = 0; c.drive.sky = c.drive.hang = 0; c.drive.yaw = c.yaw;
    }
  }
  function target() { const r = world.info.regions, s = world.info.posts, q = Math.random() < 0.7 ? r[Math.floor(Math.random() * r.length)] : s[Math.floor(Math.random() * s.length)]; return { x: q.x + (Math.random() - 0.5) * 46, z: q.z + (Math.random() - 0.5) * 46 }; }
  /** Metro da rota em que o bot salta: um pouco antes de passar ao lado do destino. */
  function jumpAt(s) { const f = server.plane; return Math.min(Math.max((s.x - f.x) * f.dx + (s.z - f.z) * f.dz - 45 - Math.random() * 50, 130), f.long - 150); }
  /** Só a porta sorteada existe. */
  function setSecrets() {
    nuke = null; audio?.fetch('voz.nuclear', 'sons/vitoria-nuclear.mp3'); audio?.fetch('voo.turbina', 'sons/turbina.mp3'); for (const [k, v] of [['sirene', 'fecha'], ['aviso', 'aviso'], ['fora', 'fora'], ['campo', 'parede']]) audio?.fetch(`zona.${k}`, `sons/zona-${v}.mp3`); for (const k of ['bandagem', 'avancada', 'kit', 'lata']) audio?.fetch(`uso.${k}`, `sons/cura-${k}.mp3`); audio?.fetch('br.bomba', 'sons/bomba.mp3'); for (const [k, v] of [['chuva', 'chuva'], ['temporal', 'chuva-forte'], ['trovao', 'trovao-perto'], ['trovoada', 'trovao-longe'], ['fogo', 'fogo'], ['choque', 'choque'], ['aparelho', 'aparelho-liga'], ['bipe', 'aparelho-bipe']]) audio?.fetch(`br.${k}`, `sons/${v}.mp3`); audio?.fetch('br.assobio', 'sons/bomba-queda.mp3'); for (let i = 0; i < world.info.pits.length; i++) world.toggle(`door${i}`, true); visual.secrets.set(server.panels); server.panels.forEach((v, i) => { if (v?.open) world.toggle(`door${i}`, false); }); setComputer();
  }
  /** O computador surge aos 2 minutos, olhando para o lado mais livre do canto; quem entra depois já o encontra no lugar. */
  function setComputer() {
    const c = server.computer; let yaw = 0, far = 0;
    if (c) for (let k = 0; k < 4; k++) { const y = k * Math.PI / 2; a.set(c.x, c.y + 0.5, c.z); b.set(-Math.sin(y), 0, -Math.cos(y)); const d = world.raycast(a, b, 12, ray, true) ? ray.distance : 12; if (d > far) { far = d; yaw = y; } }
    visual.secrets.computer(c, yaw);
  }
  function stop() {
    if (!on) return; finder.update(false); bus.emit('trails', { on: false }); grenades?.setMode(null); grenades?.reset(); smoke?.reset(); pad.close(); watcher.reset(); document.body.classList.remove('nuke'); pack.toggle(false); on = false; state.phase = 'end'; state.falling = false; hud.show(false); closeNet(); warming = false; hud.tips(false); server = bots = me = null; fliers.length = 0; player.setDriver(null); player.limit.low = false; // player.reset(), logo abaixo, devolve a velocidade do jogo base
    
    visual?.weather.stop(); scene.fog = null; if (visual) visual.root.visible = false; if (self) self.rig.root.visible = false;
    weapons.reset(); weapons.setRules(); weapons.setInfinite(CONFIG.training.infinite); characters.setRemote(null); characters.setOutline(true);
    if (lens) { [camera.near, camera.far] = lens; camera.updateProjectionMatrix(); lens = null; }
    world.load('treino'); characters.load(world.bots); player.reset(); weapons.reset(); document.body.dataset.game = 'treino';
  }

  // ---------- Avião, queda e paraquedas ----------
  function place() { const f = server.plane, s = f.t * f.speed; f.nx = f.x + f.dx * s; f.nz = f.z + f.dz * s; visual.plane.position.set(f.nx, f.y, f.nz); visual.plane.rotation.y = Math.atan2(-f.dx, -f.dz); for (const q of fliers) if (q.stage === 'plane') q.a.pos.set(f.nx, f.y - 1, f.nz); }
  function jump(q) { q.stage = 'fall'; q.open = 0; q.v.set(server.plane.dx * 16, -4, server.plane.dz * 16); if (q.c) { q.c.rig.root.visible = true; } else { self.rig.root.visible = true; self.rig.reset(self.drive); hud.note('Queda livre', 'WASD e mouse guiam. O paraquedas abre sozinho perto do chão.', 5); bus.emit('som', { name: 'voo.salto', gain: 0.75, wobble: 0.02 }); } }
  /** O paraquedas estala ao abrir: o meu no centro, o dos outros de onde ele está. */
  function snap(q) { bus.emit('som', q.c ? { name: 'voo.abre', position: q.a.pos, gain: 0.7, near: 12 } : { name: 'voo.abre', gain: 0.85, wobble: 0.02 }); }
  /** Sons contínuos do momento: motor do avião, vento da queda, pano do paraquedas e a parede da zona. */
  const edge = v3(); let pulseT = 0, outT = 0, calm = true;
  const parts = R.PARTS, vaultAt = (p, r) => { for (let i = 0; i < server.panels.length; i++) if (server.panels[i] && !server.panels[i].open) { const d = world.info.pits[i].door; if (Math.hypot(d.x - p.x, d.z - p.z) < r) return i; } return -1; };
  function noises(dt) {
    const f = visual.plane, loop = (id, name, o) => bus.emit('loop', { id, name, ...o });
    if (f.visible) { const jet = audio?.ready?.('voo.turbina'), k = jet ? 0.35 : 1; loop('motor', 'voo.motor', mine?.stage === 'plane' ? { gain: 0.42 * k } : { gain: 0.9 * k, position: f.position, near: 16, cutoff: 2600 }); if (jet) loop('turbina', 'voo.turbina', mine?.stage === 'plane' ? { gain: 0.6, cutoff: 6500 } : { gain: 1.5, position: f.position, near: 20, cutoff: 1500 + 900000 / (120 + Math.hypot(f.position.x - camera.position.x, f.position.y - camera.position.y, f.position.z - camera.position.z)) }); } // longe, sobra o ronco; perto, o assobio da turbina
    if (mine && mine.stage !== 'plane') { const v = mine.v.length(), chute = mine.stage === 'chute'; loop('vento', 'voo.vento', { gain: chute ? 0.16 + v * 0.008 : Math.min(0.75, 0.12 + v * 0.017), rate: 0.72 + Math.min(0.6, v * 0.014), cutoff: chute ? 1500 : 1800 + v * 170 }); if (chute) loop('vela', 'voo.vela', { gain: 0.34 * mine.open }); }
    const near = parts.secret ? vaultAt(camera.position, 3.6) : -1; if (near >= 0) { const q = world.info.pits[near].door, d = Math.hypot(q.x - camera.position.x, (1.2 - camera.position.y) * 1.3, q.z - camera.position.z); if (d < 3.6) loop('sala', 'sala.zumbido', { gain: 0.5 * Math.min(1, (3.6 - d) / 2.2), position: { x: q.x, y: 1.2, z: q.z }, near: 30 }); } // só se ouve a 2 ou 3 m
    const z = server.zone, x = camera.position.x - z.x, w = camera.position.z - z.z, d = Math.hypot(x, w) || 1, off = d - z.r;
    const alarm = (name, gain) => bus.emit('som', { name, gain, group: 'feedback', priority: 3, wobble: 0 }), t = server.time, q = server.mode.zone;
    if (!warming && !nuke && t >= q.wait && t < q.close) { if ((pulseT += dt) >= 60) { pulseT = 0; alarm('zona.aviso', 0.22); } } // lembrete enquanto ela anda
    if (!mine && off > 0 && me.state === 'play') { if ((outT -= dt) <= 0) { outT = 2.4; alarm('zona.fora', 0.35); } } else outT = 0; // eu estou do lado de fora
    if (!mine && off > -55) { edge.set(z.x + x / d * z.r, camera.position.y, z.z + w / d * z.r); if (off > 0) loop('zona', 'zona.campo', { gain: 0.5, rate: 0.9 }); else loop('zona', 'zona.campo', { gain: 0.7, position: edge, near: 9 }); }
    for (const c of server.crates) if (!c.fell && c.land <= server.time) { c.fell = true; bus.emit('som', { name: 'drop.chega', position: c, gain: 1, near: 22 }); }
  }
  /** Um quadro de queda. wx, wz: para onde quer ir (até 1); dive: de 0 a 1. */
  function sink(q, dt, wx, wz, dive) {
    const p = q.a.pos, chute = q.stage === 'chute', top = chute ? 11 : 19, k = 1 - Math.exp(-(chute ? 1.6 : 2.2) * dt);
    q.v.x += (wx * top - q.v.x) * k; q.v.z += (wz * top - q.v.z) * k; q.v.y += (-(chute ? GLIDE : FALL + (DIVE - FALL) * dive) - q.v.y) * (1 - Math.exp(-(chute ? 3.2 : 1.4) * dt));
    const h = p.y - world.groundAt(p.x, p.z); q.open += ((chute ? 1 : 0) - q.open) * (1 - Math.exp(-6 * dt)); if (!chute && h < OPEN) { q.stage = 'chute'; snap(q); }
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
    if (!chute && input.pressed('inspect') && mine.v.y < -10) { mine.stage = 'chute'; snap(mine); }
    if (sink(mine, dt, wx, wz, Math.max(0, -s.pitch - 0.5))) land(mine);
    return true;
  }
  function air(dt) {
    const f = server.plane, was = f.t * f.speed; if (server.mirror) f.t = server.time; else f.t += dt; const s = f.t * f.speed; place(); visual.plane.visible = s < f.long + 260; visual.begin();
    if (mine?.stage === 'plane' && s > 90 && (input.pressed('inspect') || s > f.long - 130)) jump(mine);
    for (let i = fliers.length - 1; i >= 0; i--) {
      const q = fliers[i], p = q.a.pos;
      if (q.c) {
        const c = q.c, boss = server.list.find((o) => !o.bot && o.team === q.a.team && o.state !== 'out'), body = boss && by.get(boss.id), mate = !!boss, off = boss === me ? !mine || mine.stage !== 'plane' : mate && !(body.bits & FL.hide), v = boss === me ? mine?.v : body?.velocity; c.puppet = true; if (off && v) { q.to.x = boss.pos.x + v.x * 0.6 + (c.index % 2 ? 7 : -7); q.to.z = boss.pos.z + v.z * 0.6 + (c.index % 4 > 1 ? 8 : -5); } // o aliado pula e pousa comigo
        if (q.stage === 'plane') { if (mate ? off || s > f.long - 130 : was < q.at && s >= q.at) jump(q); else continue; }
        const x = q.to.x - p.x, z = q.to.z - p.z, l = Math.hypot(x, z) || 1, k = Math.min(1, l / 9); if (sink(q, dt, x / l * k, z / l * k, 0.1)) { land(q); continue; }
        c.yaw = Math.atan2(-q.v.x, -q.v.z); c.velocity.copy(q.v); c.onGround = false; c.drive.aim = 0; c.drive.sky = 1; c.drive.hang = q.stage === 'chute' ? 1 : 0; if (q.open > 0.03) visual.chute(p, c.yaw, q.open, q.tone);
      } else if (q.stage !== 'plane') { q.yaw = player.state.yaw; const d = self.drive; d.velocity.copy(q.v); d.yaw = q.yaw; d.sky = 1; d.hang = q.stage === 'chute' ? 1 : 0; pos.copy(p); self.rig.update(dt, d); if (q.open > 0.03) visual.chute(p, q.yaw, q.open, 0); }
    }
    for (const c of characters.list) if (c.net && c.alive) { const k = c.bits; c.rig.root.visible = !(k & FL.hide); c.drive.sky = k & FL.sky ? 1 : 0; c.drive.hang = k & FL.sky && k & FL.chute ? 1 : 0; c.drive.prone = lying(k) && !(k & FL.down); if (k & FL.sky && k & FL.chute && !(k & FL.hide)) visual.chute(c.position, c.yaw, 1, 1 + c.index); }
    visual.crates(server.crates, server.time); visual.end();
    for (const c of server.crates) if (c.land <= server.time && me.state === 'play') { const p = me.pos, x = p.x - c.x, z = p.z - c.z, d = Math.hypot(x, z); if (d < 1.25 && p.y < c.y + 1 && p.y > c.y - 1.5) { const k = d > 0.01 ? 1.25 / d : 0; p.x = c.x + (k ? x * k : 1.25); p.z = c.z + z * k; } } // a caixa do drop é sólida
  }
  /** No ar a câmera fica atrás do corpo (ou do avião); o ALT gira só ela. */
  function eyes() {
    const s = player.state, plane = mine.stage === 'plane', yaw = s.yaw + player.free.yaw, pitch = s.pitch + player.free.pitch, back = plane ? 34 : 6.2, rise = plane ? 6 : 1.9;
    camera.rotation.set(pitch, yaw, 0, 'YXZ'); a.set(0, 0, 1).applyEuler(camera.rotation); b.copy(plane ? visual.plane.position : me.pos); b.y += rise;
    let d = back; if (!plane && world.raycast(b, a, back + 0.3, ray, true)) d = Math.max(0.6, ray.distance - 0.3); camera.position.copy(b).addScaledVector(a, d);
  }

  // ---------- O que o servidor conta ----------
  /** Carimbo e narrador, só em som: First Blood é do primeiro abate feito por uma pessoa; Headshot vence a contagem; abates em até 20 s contam juntos. */
  let blooded = false, chain = 0, chainAt = -99, shotNow = 0; const both = createCollateral(), blow = { id: null, t: -9, shot: 0 }; // blow: meu último golpe que valeu, e a bala dele
  /** A kill saiu agora, da minha mão? Ponto que vem de quem eu tinha derrubado antes (o amigo acabou com a equipe, a zona, o sangue) não fala nada. */
  const mineNow = (e) => e.killer === ME && blow.id === e.victim && Math.abs(server.time - blow.t) < 0.5;
  function praise(head, kill, shot = 0) {
    if (kill) { chain = server.time - chainAt < 20 ? chain + 1 : 1; chainAt = server.time; bus.emit('streak', { count: chain }); }
    if (kill && both.hit(shot)) { bus.emit('voice', { name: 'colateral' }); return; }
    const name = kill && !blooded ? 'first' : head ? 'headshot' : kill && chain > 1 ? String(Math.min(chain, 9)) : ''; if (name) bus.emit('voice', { name });
  }
  function hear(e) { if (net?.host) { if (e.type === 'end') e.series = tally(e.table); if (e.type === 'dead') { const g = net.host.guests.get(e.id); if (g) g.save = null; } net.host.tell(e); } const f = heard[e.type]; if (f) f(e); }
  const falling = []; let redSaid = false; // bombas no ar
  /** Zona vermelha: avisa quem está nela, toca o assobio e a explosão de cada bomba. */
  function raid() {
    const t = server.time, p = watching && me.state === 'out' ? watching.pos : me.pos, near = !mine && server.inRed(p); if (near && !redSaid) { hud.note('Zona vermelha', 'Bombas caindo do céu. Entre numa casa ou saia correndo.', 5); bus.emit('som', { name: 'zona.aviso', gain: 0.35, rate: 1.25, group: 'feedback', priority: 3, wobble: 0 }); } redSaid = near;
    visual.bombs.update(falling, t);
    for (let i = falling.length - 1; i >= 0; i--) { const b = falling[i]; if (b.t > t) continue; falling.splice(i, 1); if (!b.roof) visual.bombs.crater(b.x, b.z); const d = Math.hypot(b.x - camera.position.x, b.z - camera.position.z); if (d < 320) bus.emit('bombaCaiu', { position: b.at, surface: b.roof || visual.bombs.soil(b.x, b.z) === 'cimento' ? 'concrete' : 'sand' }); if (d < 420) bus.emit('som', { name: 'br.bomba', position: b.at, gain: 1.7, near: 26, group: 'guns', priority: 3, travel: true, air: 0.12, solid: 0.7, wobble: 0.05 }); }
  }
  /** Chuva: som contínuo, abafado embaixo de um teto, e o estalo do fogo na árvore mais perto. */
  let shelter = false, shelterT = 0;
  function sky(dt) {
    const w = visual.weather; w.update(dt, server.time); const k = w.rain; if ((shelterT -= dt) <= 0) { shelterT = 0.25; shelter = !!ground.covered(camera.position); }
    if (k > 0.02) { const loop = (id, gain, cut) => bus.emit('loop', { id, name: `br.${id}`, gain: gain * (shelter ? 0.5 : 1), cutoff: shelter ? 1100 : cut }); loop('chuva', 0.4 * Math.min(1, k * 1.6), 9000); if (k > 0.5) loop('temporal', 0.32 * (k - 0.5) * 2, 7000); }
    const f = w.fire; if (f) bus.emit('loop', { id: 'fogo', name: 'br.fogo', gain: 1, position: { x: f.x, y: f.y + 2, z: f.z }, near: 6 });
  }
  /** Quem levou o raio: faíscas na tela por 5 segundos, tranco e chiado. Os outros ouvem o choque de onde ele está. */
  function jolt(e) { const mine_ = e.id === ME, c = by.get(e.id); bus.emit('som', mine_ ? { name: 'br.choque', gain: 0.8, group: 'feedback', priority: 4, wobble: 0 } : { name: 'br.choque', position: c?.position, gain: 0.5, near: 7 }); if (mine_) { hud.sparks(5); hud.note('Um raio acertou você!', e.hp > 1 ? `Você ficou com ${Math.round(e.hp)} de vida. Procure um teto até a tempestade passar.` : '', 5); } }
  /** Aparelho de ressurreição em uso: bipes que vão acelerando, ouvidos de longe por todo mundo. */
  function beeps(dt) {
    for (const q of server.list) { if (!q.helper || !q.tool) { q.beep = 0; continue; } if ((q.beep = (q.beep ?? 0) - dt) > 0) continue; const k = Math.min(1, q.helped / R.DEVICE.time); q.beep = 1 - 0.72 * k; if (k > 0.08) bus.emit('som', { name: 'br.bipe', position: q === me ? null : q.pos, gain: q === me ? 0.5 : 0.8, near: 20, solid: 0.6, rate: 1 + 0.12 * k, wobble: 0 }); }
  }
  bus.on('land', (e) => { if (on && !warming && !mine && e.height > 9 && me.state === 'play' && me.pos.y > SEA) server.handle(ME, { type: 'tumble', h: e.height }); });
  const heard = {
    bolt(e) {
      visual.weather.strike(e); if (e.tree >= 0) visual.weather.ignite(e.tree, server.time); if (e.on && !server.mirror) remember({ bolt: true }); const d = Math.hypot(e.x - camera.position.x, e.y - camera.position.y, e.z - camera.position.z), near = d < 110; // primeiro o clarão, depois o trovão
      bus.emit('som', { name: near ? 'br.trovao' : 'br.trovoada', gain: near ? 1.1 : Math.max(0.28, 0.75 - d / 900), delay: d / 340, wobble: 0.08, cutoff: shelter ? 2200 : 20000 });
    },
    bomb(e) { const b = { x: e.x, y: e.y, z: e.z, t: e.t, roof: !!e.roof, at: v3(e.x, e.y + 0.15, e.z) }; falling.push(b); const d = Math.hypot(e.x - camera.position.x, e.z - camera.position.z); if (d < 130) bus.emit('som', { name: 'br.assobio', position: b.at, gain: 0.9, near: 16, delay: Math.max(0, e.t - server.time - 2), wobble: 0.08 }); },
    takeoff() { board(); },
    items(e) { visual?.dirty(); if (e.from === ME) for (const it of e.list) left.add(it.id); },
    taken(e) { visual.dirty(); if (e.by === ME) { const { it } = e, ask = asks.get(e.item); asks.delete(e.item); want = ask?.want ?? null; bus.emit('pick', { id: it.what, position: me.pos }); if (ask?.auto) hud.got(R.itemName(it), it.tier); stow(it); want = null; } },
    airdrop() { hud.note('Um drop está caindo', 'Quadrado vermelho no mapa. Traz AWP e munição .50.', 6); },
    crate() { visual.dirty(); },
    chest(e) { const c = server.chests[e.i]; visual.chests(server.chests); visual.dirty(); bus.emit('som', { name: 'bau.abre', position: c, gain: 0.8, near: 4 }); },
    hurt(e) {
      const who = e.by === ME ? 'player' : by.get(e.by) ?? null; if (e.weapon === 'raio') jolt(e);
      if (e.by === ME) { blow.id = e.id; blow.t = server.time; blow.shot = net && !net.host ? shots.get(e.n) ?? 0 : shotNow; } else if (e.id === blow.id) blow.id = null;
      if (e.id === ME) { if (work) cancel(); player.state.health = e.hp + e.amount; player.damage(e.amount, { by: who, part: e.part, weapon: e.weapon, direction: e.direction, helmet: !!me.helmet, how: e.how ?? 0 }); return; }
      const c = by.get(e.id); if (c?.alive) characters.damage(c, e.amount, { sure: true, health: e.hp, by: who, part: e.part, weapon: e.weapon, point: e.point, direction: e.direction, distance: e.distance, walls: e.walls, how: e.how, helmet: !!server.actors.get(e.id).helmet, quiet: (e.by !== ME && !close(c)) || (e.by === ME && pend.delete(e.n)) });
    },
    down(e) {
      if (e.by === ME && e.id !== ME && e.part === 'head') praise(true, false);
      bots?.alarm(server.actors.get(e.id));
      const by0 = e.by ? nameOf(e.by) : '', c = by.get(e.id); hud.kill(by0, 'derrubou', nameOf(e.id), e.by === ME || e.id === ME);
      if (c) { c.health = R.DOWN_LIFE; if (server.actors.get(e.id).team === me.team) { hud.note(`${c.name} caiu`, `Chegue perto e segure ${keyOf('use')} por ${R.RAISE} segundos.`, 4); callT = 0; } return; }
      pack.toggle(false); pad.close(); cancel(); mapOn = false; player.state.health = R.DOWN_LIFE; bus.emit('som', { name: 'br.caiu', gain: 1, group: 'feedback', priority: 4, wobble: 0 }); hud.note('Você caiu', e.team ? 'Arraste-se até um lugar seguro: um aliado pode levantar você.' : '', 4.5);
    },
    up(e) { const c = by.get(e.id); if (c) c.health = e.hp; else { player.state.health = e.hp; hud.note('De pé', e.how === 'device' ? `O aparelho salvou você, com ${R.DEVICE.hp} de vida.` : `${nameOf(e.by)} levantou você.`, 2.5); } bus.emit('som', { name: 'reviver', position: c ? c.position : null, gain: 0.8, near: 6 }); },
    help(e) { if (e.on && e.tool) bus.emit('som', { name: 'br.aparelho', position: e.id === ME ? null : server.actors.get(e.id).pos, gain: 0.8, near: 20, solid: 0.6, wobble: 0 }); if (e.id === ME && e.on && e.by !== ME) hud.note(`${nameOf(e.by)} está levantando você`, 'Fique parado.', 2.5); },
    ping(e) { if (e.team !== me.team) return; const i = pings.findIndex((q) => q.id === e.id); if (i >= 0) pings.splice(i, 1); pings.push({ ...e, t: 9 }); bus.emit('som', { name: 'marca', gain: 0.5, rate: e.kind === 'inimigo' ? 0.8 : 1 }); },
    kill(e) { if (mineNow(e)) { praise(e.part === 'head', true, blow.shot); blow.id = null; } if (e.killer && !server.actors.get(e.killer)?.bot) blooded = true; hud.kill(e.killer ? nameOf(e.killer) : '', GUN(e.weapon), nameOf(e.victim), e.killer === ME || e.victim === ME); if (e.killer === ME) hud.note(`Você derrubou ${nameOf(e.victim)}`, server.free ? 'Ele volta de paraquedas: no primeiro minuto quem morre volta.' : '', 3); },
    dead(e) {
      if (nuke && nuke.t < FALL_TIME) { nuke.dead.push(e); return; } // morrem quando o míssil chega
      if (e.id !== ME) { const c = by.get(e.id); if (c?.alive) characters.damage(c, 999, { sure: true, health: 0, by: null, part: 'torso', weapon: 'none', quiet: true }); if (c) c.gone = e.back ? 0 : 20; return; }
      bus.emit('som', { name: 'br.morte', gain: 1, group: 'feedback', priority: 4, wobble: 0 });
      if (player.state.alive) { player.state.health = 1; player.damage(999, { by: null, part: 'torso', weapon: 'none' }); }
      pack.toggle(false); mapOn = false; cancel(); spill(); weapons.setInventory({}); const k = by.get(e.by), why = k ? `${k.name} derrubou você com ${GUN(e.weapon)}.` : e.weapon === 'zona' ? 'A zona pegou você.' : e.weapon === 'raio' ? 'Um raio atingiu você.' : e.weapon === 'bomba' ? 'Uma bomba da zona vermelha acertou você.' : '';
      if (e.back) hud.note('Você caiu', `${why} No primeiro minuto você volta de paraquedas.`, 4.5); else { result = why; watching = null; watcher.fell(); if (teamLeft()) hud.note('Você está fora', 'Agora você acompanha a sua equipe.', 5); else { if (k?.alive) state.watching = k; hud.note('Você está fora', `${why} Agora você assiste aos outros jogadores.`.trim(), 5); } } // sem equipe, começa por quem derrubou
    },
    back(e) {
      const p = server.actors.get(e.id), c = by.get(e.id), q = { a: p, c: c ?? null, stage: 'fall', open: 0, v: v3(0, -8, 0), yaw: 0, tone: c ? 1 + c.index : 0, to: null }; a.set(e.x, world.groundAt(e.x, e.z) + 125, e.z);
      if (c) { characters.revive(c, a, 0); c.weapon = 'none'; if (c.net) { c.bits = FL.sky; return; } c.puppet = true; q.to = { x: e.x + (Math.random() - 0.5) * 60, z: e.z + (Math.random() - 0.5) * 60 }; } else { const yaw = player.state.yaw; player.spawnAt({ x: a.x, y: a.y, z: a.z, yaw }); player.state.pitch = -0.4; weapons.setInventory({}); weapons.setRules({ locked: true }); mine = q; state.falling = true; self.rig.root.visible = true; self.rig.reset(self.drive); player.setDriver(drive); hud.note('De volta', 'Você caiu sem nada: ache uma arma de novo.', 4); }
      fliers.push(q);
    },
    panel(e) {
      if (e.by === ME) pad.answer(e.ok, e.ok ? '' : 'Código errado', e.lock ?? 0); const p = world.info.pits[e.pit].door; bus.emit('som', { name: e.ok ? 'painel.abre' : 'painel.erro', position: { x: p.x, y: 1.3, z: p.z }, gain: 0.9, near: 5 });
      if (e.ok) { world.toggle(`door${e.pit}`, false); visual.secrets.open(e.pit); if (e.by === ME) hud.note('Bunker aberto', squad > 1 ? 'Tem colete e capacete Souvenir para a equipe inteira.' : 'Tem colete e capacete Souvenir e armas lendárias.', 5); }
    },
    computer() { setComputer(); },
    nuke(e) {
      if (!e.ok) { if (e.by === ME) pad.answer(false, 'Código errado', 3); bus.emit('som', { name: 'painel.erro', gain: 0.5 }); return; }
      pad.close(); const z = server.zone; nuke = { t: 0, by: e.by, name: server.actors.get(e.by).name, dead: [], at: { x: z.x, y: ground(z.x, z.z), z: z.z } }; hud.note('Míssil a caminho', '', 3.4); bus.emit('som', { name: 'nuke.sirene', gain: 0.8, wobble: 0 }); bus.emit('som', { name: 'nuke.queda', gain: 0.7, wobble: 0 });
    },
    heal(e) { if (e.id === ME) { player.state.health = e.hp; } },
    end(e) { if (e.why === 'nuke') { result = e.who === ME ? 'Você achou o computador e digitou o código.' : `${nameOf(e.who)} achou o computador e disparou o míssil.`; endIn = 11; heard.table = e.table; heard.series = e.series; return; } if (me.state !== 'out') result = 'Você foi o último de pé.'; result ??= ''; endIn = Math.max(endIn, 2); heard.table = e.table; heard.series = e.series; if (hud.ended) show(); },
  };
  const close = (c) => Math.hypot(c.position.x - camera.position.x, c.position.z - camera.position.z) < 90;
  function show() { const place = me.place || 1; hud.finish({ id: ME, live: server.phase === 'play' && me.state === 'out', place, kills: me.kills, damage: me.damage, lived: me.lived || server.time, sub: result ?? '', table: server.phase === 'end' ? heard.table : null, series: server.phase === 'end' ? heard.series : null, online: net && { boss: hosting(), owner: nameOf(net.owner), over: server.phase === 'end' } }); }
  /** Golpe do jogador num corpo: quem decide é o servidor. */
  function strike(c, amount, info) {
    let dead = false;
    const m = { type: 'hit', to: c.id, weapon: info.weapon, part: info.part, amount, distance: info.distance, point: info.point, direction: info.direction, how: info.how, walls: info.walls };
    if (server.mirror) { // mostra na hora, com o colete dele na conta; vida e morte só valem quando o dono confirma
      const q = server.actors.get(c.id); if (server.phase !== 'play' || me.state !== 'play' || q.team === me.team || (q.state !== 'play' && q.state !== 'down')) return false;
      m.n = ++hitN; if (pend.size > 60) pend.clear(); pend.add(m.n); if (shots.size > 60) shots.clear(); shots.set(m.n, info.shot ?? 0); const d = R.settle(info.weapon, info.part, amount, { vest: q.state === 'down' || !q.vest ? null : { ...q.vest }, helmet: q.helmet }); characters.announce(c, Math.min(d, 100), { ...info, helmet: !!q.helmet }, false); dead = q.hp - d < 0.5;
    }
    const q = server.actors.get(c.id), was = q.state, mirror = server.mirror && dead; shotNow = info.shot ?? 0; server.handle(ME, m); shotNow = 0;
    return mirror || !c.alive || (was === 'play' && q.state !== 'play'); // caiu: a bala que vara segue para quem está atrás
  }

  // ---------- Mochila ----------
  const own = (slot) => weapons.state.owned[slot], front = (k = 0.9) => { const s = player.state, x = s.position.x - Math.sin(s.yaw) * k, z = s.position.z - Math.cos(s.yaw) * k; a.set(x, s.position.y + 1, z); return { x, y: world.raycast(a, DOWN, 12, ray) ? ray.point.y + 0.01 : s.position.y, z }; };
  /** Soltar de propósito: o que eu larguei não volta sozinho para a mochila, só com a tecla de pegar. */
  const left = new Set(); let auto = false, autoT = 0;
  const leave = (m) => server.handle(ME, m);
  /** Vale pegar sozinho? Só o que faz falta: lugar vazio, munição das armas que levo, cura que ainda cabe, colete ou capacete melhor. */
  const nades = () => { const n = weapons.counts(); for (const k in R.NADES) n[k] += extra[k]; return n; }, extra = { he: 0, flash: 0, smoke: 0 }; // extra: peguei outra enquanto uma saía da mão
  function stock() { if (weapons.state.action === 'throw') return; for (const k in extra) if (extra[k]) { const n = weapons.counts()[k] + extra[k]; extra[k] = 0; weapons.setCount(k, n); } }
  /** Minha granada saiu da mão: as outras telas repetem a mesma jogada. */
  function lob(id, o, d, s, v) { if (!net) return; const m = { k: 'nade', id, s, o: [o.x, o.y, o.z], d: [d.x, d.y, d.z], v: [v.x, v.y, v.z] }; if (net.host) net.host.all({ ...m, by: ME }); else net.transport.send(net.owner, m); }
  function lobbed(from, m, p) { const c = by.get(from), t = c && from !== ME ? cleanThrow(m, p) : null; if (!t) return null; grenades?.throwOne(t.id, a.set(t.o.x, t.o.y, t.o.z), b.set(t.d.x, t.d.y, t.d.z), t.s, c, t.v); return { k: 'nade', by: from, id: t.id, s: t.s, o: m.o, d: m.d, v: m.v }; }
  const weight = () => R.load(pool, bag, me.device, nades()), limit = () => R.capacity(me.vest);
  /** Quantas balas deste monte ainda cabem no peso. */
  const fits = (it) => Math.min(it.n, Math.floor((limit() - weight()) / R.AMMO_KG[it.what] + 1e-6));
  function grab(it) { asks.set(it.id, { want, auto, t: server.time }); server.handle(ME, { type: 'take', item: it.id, swap: true, n: it.kind === 'ammo' ? fits(it) : undefined }); }
  function needs(it) {
    if (left.has(it.id) || refusal(it)) return false; if (it.kind === 'ammo' && (fits(it) < it.n || (pool[it.what] >= R.AMMO_PACK[it.what] * 2 && weight() > limit() * 0.7))) return false; // não enche a mochila de bala sozinho: sobra lugar para cura
    if (it.kind === 'gun') return !own('primary') || !own('pistol'); if (it.kind === 'knife') return !own('knife'); if (it.kind === 'med' || it.kind === 'nade') return true;
    if (it.kind === 'ammo') return pool[it.what] > 0 || ['primary', 'pistol'].some((s) => own(s) && R.caliber(own(s)) === it.what);
    if (it.kind === 'helmet') return !me.helmet || R.HELMETS[it.what].tier > R.HELMETS[me.helmet].tier;
    if (it.kind === 'vest') { const v = me.vest, n = it.left ?? R.VESTS[it.what].wear; return !v || (R.VESTS[it.what].tier >= R.VESTS[v.kind].tier && n > v.left); }
    return false;
  }
  /** Passou por cima de algo que faz falta: pega sozinho, um item por vez. */
  function sweep(dt) {
    if ((autoT -= dt) > 0) return; const p = me.pos; for (const [id, q] of asks) if (server.time - q.t > 0.8) asks.delete(id); if (asks.size) return; // um pedido por vez
    for (const it of server.items.values()) {
      if (Math.abs(it.x - p.x) > 1.1 || Math.abs(it.z - p.z) > 1.1 || Math.hypot(it.x - p.x, it.z - p.z) > 1.1 || Math.abs(it.y - p.y) > 0.9 || !needs(it)) continue;
      a.set(p.x, p.y + 1, p.z); b.set(it.x, it.y + 0.3, it.z).sub(a); const l = b.length(); if (world.raycast(a, b.multiplyScalar(1 / l), l - 0.1, ray, true)) continue; // do outro lado da parede não vale
      auto = true; grab(it); auto = false; autoT = 0.05; return;
    }
  }
  function toss(id, mag) { if (!server || !me || me.state !== 'play') return; leave({ type: 'drop', goods: [{ kind: { knife: 'knife', grenade: 'nade' }[CONFIG.weapons[id].kind] ?? 'gun', what: id, mag }], ...front() }); }
  function spill() { // tudo o que eu levava fica onde caí
    const goods = []; for (const s of ['primary', 'pistol']) if (own(s)) goods.push({ kind: 'gun', what: own(s), mag: weapons.ammo[own(s)].mag }); if (own('knife')) goods.push({ kind: 'knife', what: own('knife') });
    for (const k in pool) { if (pool[k] > 0) goods.push({ kind: 'ammo', what: k, n: pool[k] }); pool[k] = 0; } for (const k in bag) { for (let i = 0; i < bag[k]; i++) goods.push({ kind: 'med', what: k }); bag[k] = 0; }
    { const n = nades(); for (const k in n) { for (let i = 0; i < n[k]; i++) goods.push({ kind: 'nade', what: k }); extra[k] = 0; } }
    if (goods.length) server.handle(ME, { type: 'drop', last: true, goods, x: me.pos.x, y: ground.under(me.pos), z: me.pos.z });
  }
  function refusal(it) { return it.kind === 'gun' && (own('primary') === it.what || own('pistol') === it.what) ? 'Você já tem esta arma' : it.kind === 'knife' && own('knife') === it.what ? 'Você já tem esta faca' : it.kind === 'med' && bag[it.what] >= R.SUPPLIES[it.what].max ? 'Não cabe mais' : it.kind === 'nade' && nades()[it.what] >= R.NADES[it.what].max ? 'Não cabe mais' : (it.kind === 'ammo' ? fits(it) < 1 : R.weigh(it) > 0 && R.weigh(it) > limit() - weight() + 1e-6) ? 'Mochila cheia: solte algum peso' : it.kind === 'helmet' && me.helmet === it.what ? 'Você já tem este capacete' : it.kind === 'vest' && me.vest?.kind === it.what && me.vest.left >= (it.left ?? R.VESTS[it.what].wear) ? 'O seu está melhor' : ''; }
  function stow(it) {
    if (it.kind === 'ammo') { pool[it.what] += it.n; return; } if (it.kind === 'med') { bag[it.what]++; return; } if (it.kind === 'nade') { extra[it.what]++; stock(); return; }
    if (it.kind === 'knife') { const old = own('knife'), held = weapons.state.kind === 'knife' || !!want?.hand; if (old) { toss(old, 1); weapons.clearSlot('knife'); } weapons.give(it.what); if (held) weapons.select(it.what); return; }
    if (it.kind !== 'gun') return;
    const slot = want?.slot ? want.slot : !own('primary') ? 'primary' : !own('pistol') ? 'pistol' : weapons.state.kind === 'gun' ? weapons.state.slot : 'primary', old = own(slot), held = want ? want.hand : !!old && weapons.state.id === old;
    if (old) toss(old, weapons.ammo[old].mag); weapons.carry(it.what, slot, it.mag ?? CONFIG.weapons[it.what].mag); if (held) weapons.select(it.what);
  }
  // ---------- Mochila aberta (Tab) ----------
  const NEARBY = 2.6, pack = createBackpack({ bus, input, figures, keyOf: itemKey, drawIcon, keys: keyOf, act: {
    pool, bag, ammo: weapons.ammo, me: () => me, slots: () => ({ primary: own('primary'), pistol: own('pistol'), knife: own('knife') }), hand: () => (weapons.state.id === 'none' ? '' : weapons.state.id === own('primary') ? 'primary' : weapons.state.id === own('pistol') ? 'pistol' : 'knife'),
    near() { const p = me.pos, e = camera.position; return [...server.items.values()].filter((i) => { if (Math.hypot(i.x - p.x, i.z - p.z) > NEARBY || Math.abs(i.y - p.y) > 1.6) return false; a.set(i.x, i.y + 0.35, i.z).sub(e); const l = a.length(); return !world.raycast(e, a.multiplyScalar(1 / l), l - 0.25, ray, true); }).slice(0, 18); },
    take(it, slot = null, hand = false) { const no = refusal(it); if (no) { tell(no); return; } want = slot || hand ? { slot, hand } : null; grab(it); want = null; },
    wield(slot) { if (own(slot)) weapons.select(own(slot)); },
    swap() { const x = own('primary'), y = own('pistol'), h = weapons.state.id, mx = x && weapons.ammo[x].mag, my = y && weapons.ammo[y].mag; for (const s of ['primary', 'pistol']) if (own(s)) weapons.clearSlot(s); if (x) weapons.carry(x, 'pistol', mx); if (y) weapons.carry(y, 'primary', my); if (h === x || h === y) weapons.select(h); },
    weight, limit, nades,
    drop(it, part = false) {
      const at = front(); if (it.kind === 'vest' || it.kind === 'helmet') { leave({ type: 'strip', what: it.kind, ...at }); return; }
      if (it.kind === 'ammo') { if (!pool[it.what]) return; leave({ type: 'drop', goods: [{ kind: 'ammo', what: it.what, n: part ? Math.min(pool[it.what], R.AMMO_PACK[it.what]) : pool[it.what] }], ...at }); pool[it.what] -= part ? Math.min(pool[it.what], R.AMMO_PACK[it.what]) : pool[it.what]; return; }
      if (it.kind === 'med') { if (bag[it.what] > 0) { if (work?.what === it.what) cancel(); bag[it.what]--; leave({ type: 'drop', goods: [{ kind: 'med', what: it.what }], ...at }); } return; }
      if (it.kind === 'nade') { const n = nades()[it.what]; if (n <= 0 || weapons.state.action === 'throw') return; weapons.setCount(it.what, n - 1); extra[it.what] = 0; leave({ type: 'drop', goods: [{ kind: 'nade', what: it.what }], ...at }); return; }
      const id = own(it.kind); if (!id) return; const mag = weapons.ammo[id]?.mag ?? 1; weapons.clearSlot(it.kind); toss(id, mag);
    },
    use: (id) => startUse(id), arm: (id) => { if (nades()[id] > 0) { pack.toggle(false); weapons.select(id); } },
  } });
  /** O que está ao alcance e mais perto do centro da tela. */
  function aim() {
    const e = camera.position, p = me.pos; b.set(0, 0, -1).applyQuaternion(camera.quaternion); let best = null, score = 2.4;
    const rate = (x, y, z) => { if (Math.hypot(x - p.x, z - p.z) > 2.3 || Math.abs(y - p.y) > 2) return 9; const dx = x - e.x, dy = y - e.y, dz = z - e.z, l = Math.hypot(dx, dy, dz) || 1; return l * 0.25 + (1 - (dx * b.x + dy * b.y + dz * b.z) / l) * 3; };
    for (const it of server.items.values()) { const s = rate(it.x, it.y + 0.1, it.z); if (s < score) { score = s; best = { it }; } }
    server.crates.forEach((c, i) => { if (!c.open && c.land <= server.time && Math.hypot(c.x - p.x, c.z - p.z) < 2.6 && Math.abs(c.y - p.y) < 2) { score = 0; best = { crate: { ...c, i, tier: R.LEGEND } }; } });
    for (const c of server.chests) if (!c.open) { const s = rate(c.x, c.y + 0.4, c.z); if (s < score) { score = s; best = { chest: c }; } }
    if (parts.secret && p.y < 1.5) { const pit = vaultAt(p, 2.6); if (pit >= 0) return { panel: true, pit }; }
    if (parts.nuke && server.computer) { const c = server.computer; if (Math.hypot(c.x - p.x, c.z - p.z) < 1.9 && Math.abs(c.y - p.y) < 1.2) { a.set(c.x - e.x, c.y + 0.3 - e.y, c.z - e.z).normalize(); if (a.dot(b) > 0.9) return { pc: true }; } }
    if (best && !best.crate) { const o = best.it ?? best.chest ?? best.crate; a.set(o.x, o.y + 0.35, o.z).sub(e); const l = a.length(); if (world.raycast(e, a.multiplyScalar(1 / l), l - 0.25, ray, true)) best = null; }
    return best;
  }
  /** Baú fechado chama baixinho: o raro bem alto, o lendário quase nada. Metros e volume por raridade. */
  const HUM = [[15, 0.62], [9, 0.36], [4.5, 0.17]]; let humT = 0;
  function hums(dt) {
    if ((humT -= dt) > 0) return; humT = 0.35; const e = camera.position;
    for (const c of server.chests) if (!c.open && server.time > (c.sing ?? 0)) { const [r, gain] = HUM[c.tier]; if (Math.hypot(c.x - e.x, (c.y - e.y) * 1.6, c.z - e.z) > r) continue; c.sing = server.time + 1.9 + Math.random() * 0.5; bus.emit('som', { name: `bau.${c.tier}`, position: { x: c.x, y: c.y + 0.4, z: c.z }, gain, near: r * 0.3, solid: 0.7 }); }
  }
  function cancel() { if (work && work.k < 0.97) bus.emit('calar', { tag: 'cura' }); work = null; weapons.setRules({ locked: false }); }
  let soundT = 0;
  const tell = (text) => { if (pack.open) pack.say(text); else hud.note(text, '', 1.6); }; // com a mochila aberta o aviso sai nela
  function startUse(id) { if (work || !bag[id]) return; if (R.SUPPLIES[id].heal && me.hp >= 100) { tell('Sua vida já está cheia'); return; } work = { what: id, k: 0 }; weapons.setRules({ locked: true }); soundT = 0; }
  function use(dt) {
    if (work) {
      const kind = work.what === 'energetico' ? 'lata' : work.what; if (soundT === 0 && audio?.ready?.(`uso.${kind}`)) { soundT = 99; bus.emit('som', { name: `uso.${kind}`, gain: 0.9, tag: 'cura', wobble: 0 }); } // gravação do tamanho exato do uso
      if ((soundT -= dt) <= 0) { soundT = work.what === 'energetico' ? 9 : 1.15; bus.emit('som', { name: work.what === 'energetico' ? 'cura.lata' : 'cura.pano', gain: 0.7, tag: 'cura' }); }
      const s = R.SUPPLIES[work.what]; if ((!s.walk && (player.state.speed > 0.8 || !player.state.onGround)) || input.pressed('fire')) { cancel(); return; }
      if ((work.k += dt / s.time) >= 1) { const w = work.what; cancel(); bag[w]--; server.handle(ME, { type: 'heal', what: w }); bus.emit('kit', {}); } return;
    }
    if (input.pressed('heal')) { startUse(R.bandage(me.hp, bag)); return; }
    for (const id in R.SUPPLIES) if (input.pressed(R.SUPPLIES[id].key) && bag[id] > 0) { startUse(id); return; }
  }

  // ---------- Quadro ----------
  bus.on('botShot', (e) => { if (on && Math.hypot(e.origin.x - camera.position.x, e.origin.z - camera.position.z) < 190) hud.blip(e.origin.x, e.origin.z); });
  function cull() { // corpos longe ou fora da tela animam menos vezes
    b.set(0, 0, -1).applyQuaternion(camera.quaternion); look++;
    for (const c of characters.list) { const x = c.position.x - camera.position.x, y = c.position.y - camera.position.y, z = c.position.z - camera.position.z, d = Math.hypot(x, y, z) || 1, seen = (x * b.x + y * b.y + z * b.z) / d > 0.35; c.far = d > 55; c.skip = d > 14 && (seen ? d > 150 ? (look + c.index) % 4 > 0 : d > 70 && (look + c.index) % 2 > 0 : (look + c.index) % 8 > 0); }
  }
  const mates = () => (server ? server.list.filter((q) => q !== me && q.team === me.team) : []);
  const v4 = new THREE.Vector3(), mark = [];
  /** Nomes dos aliados, pedidos de ajuda e marcações, no lugar deles na tela. */
  function marks() {
    mark.length = 0; const put = (x, y, z, o) => { v4.set(x, y, z); const d = v4.distanceTo(camera.position); v4.project(camera); const behind = v4.z > 1; let X = v4.x, Y = v4.y; if (behind || Math.abs(X) > 0.94 || Math.abs(Y) > 0.86) { if (!o.keep) return; if (behind) { X = -X; Y = -Y; } const k = Math.max(Math.abs(X) / 0.94, Math.abs(Y) / 0.86, 0.001); if (behind || k > 1) { X /= k; Y /= k; } } mark.push({ ...o, x: (X + 1) / 2, y: (1 - Y) / 2, far: Math.round(d) }); };
    for (const q of mates()) if (q.state !== 'out' && q.state !== 'wait' && q !== watching) put(q.pos.x, q.pos.y + (q.state === 'down' ? 0.9 : 2.1), q.pos.z, { kind: q.state === 'down' ? 'caido' : 'aliado', text: q.name, keep: q.state === 'down' });
    for (const q of pings) put(q.x, q.y + 0.4, q.z, { kind: q.kind, text: q.name, keep: true }); return mark;
  }
  function ping() {
    if (!input.pressed('ping') || (me.state !== 'play' && me.state !== 'down')) return; b.set(0, 0, -1).applyQuaternion(camera.quaternion); a.copy(camera.position); let d = world.raycast(a, b, 420, ray, true) ? ray.distance : 420, kind = 'lugar', name = 'Aqui'; const to = v3().copy(a).addScaledVector(b, d);
    for (const q of server.list) { if (q.team === me.team || (q.state !== 'play' && q.state !== 'down')) continue; v4.set(q.pos.x - a.x, q.pos.y + 1 - a.y, q.pos.z - a.z); const l = v4.length(); if (l < d + 1 && v4.dot(b) / l > 0.9985 - Math.min(0.02, 0.5 / l / l)) { kind = 'inimigo'; name = 'Inimigo'; to.set(q.pos.x, q.pos.y + 1, q.pos.z); d = l; } }
    if (kind === 'lugar' && aimed?.it) { kind = 'item'; name = R.itemName(aimed.it); to.set(aimed.it.x, aimed.it.y, aimed.it.z); }
    server.handle(ME, { type: 'ping', kind, name, x: to.x, y: to.y, z: to.z });
  }
  /** Aliado caído ao alcance: segurar a tecla levanta com a mão; quem tem o aparelho segura a outra tecla. */
  function rescue() {
    const q = mates().find((m) => m.state === 'down' && Math.hypot(m.pos.x - me.pos.x, m.pos.z - me.pos.z) < 2.2 && Math.abs(m.pos.y - me.pos.y) < 1.5), still = player.state.speed < 0.6 && !work, tool = !!me.device && still && input.isDown('inspect'), hold = !tool && still && input.isDown('use');
    const now = me.helping ? server.actors.get(me.helping) : null; if (now && (now !== q || !(now.tool ? tool : hold))) server.handle(ME, { type: now.tool ? 'device' : 'help', to: now.id, on: false }); if (!q) return false;
    if (tool && !q.helper) server.handle(ME, { type: 'device', to: q.id, on: true });
    if (q.helper === me && q.tool) { prompt = { key: 'inspect', text: `Usando o aparelho em ${q.name}` }; return true; }
    if (hold && !q.helper) server.handle(ME, { type: 'help', to: q.id, on: true });
    if (server.inRed(q.pos)) { prompt = { key: 'use', text: `Espere a zona vermelha passar para levantar ${q.name}` }; return true; }
    prompt = { key: 'use', text: q.helper === me ? `Levantando ${q.name}` : `Segure para levantar ${q.name}${me.device ? `, ou ${keyOf('inspect')} por ${R.DEVICE.time} segundos para usar o aparelho` : ''}` }; return true;
  }
  /** Fora da partida, a câmera segue quem da equipe ainda joga; sem ninguém da equipe, qualquer um. */
  const teamLeft = () => !!me && mates().some((q) => q.state !== 'out'); let seenId = '';
  function follow(dt) {
    if (hud.ended) return; if (state.watching?.team === 'enemy' && teamLeft()) state.watching = null;
    watcher.update(dt); watching = state.watching ? server.actors.get(state.watching.id) : null;
    if (net && !hosting() && watching?.id !== seenId) { seenId = watching?.id ?? ''; net.transport.send(net.owner, { k: 'olho', id: seenId }); } // o dono manda as posições de perto de quem eu assisto
    if (input.pressed('use')) { input.release(); show(); }
  }
  /** Câmera do míssil: longe, olhando a ilha inteira. */
  function witness() { const z = nuke.at; camera.position.set(z.x - 250, z.y + 120, z.z + 210); camera.lookAt(z.x, z.y + 60 + 60 * Math.min(1, nuke.t / FALL_TIME), z.z); state.falling = true; }
  /** Vitória nuclear: o míssil cai, o clarão, o cogumelo e só então o nome de quem venceu. */
  function blast(dt) {
    const was = nuke.t; nuke.t += dt; visual.secrets.nuke(nuke.t, nuke.at); const hit = (t) => was < t && nuke.t >= t;
    if (hit(FALL_TIME)) {
      document.body.classList.add('nuke'); hud.flash(); const o = { priority: 4, group: 'guns', wobble: 0 }; bus.emit('som', { ...o, name: 'c4.body', gain: 1.6, rate: 0.6 }); bus.emit('som', { ...o, name: 'c4.tail', gain: 1.8, rate: 0.55 }); bus.emit('som', { ...o, name: 'boom.tail', gain: 1.2, rate: 0.5, delay: 0.5 });
      for (const e of nuke.dead) { const c = by.get(e.id); if (c?.alive) characters.damage(c, 999, { sure: true, health: 0, by: null, part: 'torso', weapon: 'c4', quiet: true }); else if (e.id === ME) { player.state.health = 100; player.damage(100, { by: null, part: 'torso', weapon: 'c4' }); } heard.dead(e); }
    }
    if (hit(FALL_TIME + 1.4)) { hud.nuclear(nuke.name); bus.emit('som', { name: 'voz.nuclear', gain: 1.1, group: 'feedback', priority: 4, wobble: 0 }); }
    if (hit(FALL_TIME + 2)) document.body.classList.remove('nuke');
  }
  /** Z deita e levanta; pular ou agachar também levanta. Só com o pé no chão e fora da água. */
  const lying = (k) => (k & (FL.sky | FL.chute)) === FL.chute; let layT = 0;
  function lay(alive) {
    const l = player.limit, wet = me.pos.y < SEA - 0.3; if (l.prone && (!alive || wet || mine)) l.prone = false; if (!alive || mine) return; if (layT > 0) return;
    const was = l.prone; if (l.prone ? input.pressed('prone') || input.pressed('jump') || input.pressed('crouch') : input.pressed('prone') && player.state.onGround && !wet) l.prone = !l.prone;
    if (l.prone !== was) { layT = 0.35; bus.emit('som', { name: 'br.deita', gain: 0.35, group: 'self' }); }
  }
  bus.on('proneTight', () => { if (on) hud.note('Sem espaço para deitar', 'Chegue mais para longe da parede.', 2); });
  /** Ninguém fica preso no limbo: enterrado ou fora do mundo por 3 segundos, volta para cima do chão, no último lugar bom. Vale para mim e para os bots de quem hospeda. */
  let sunk = 0; const good = v3();
  function haul(dt) {
    if (mine || (me.state !== 'play' && me.state !== 'down')) sunk = 0;
    else if (!world.buried(me.pos)) { sunk = 0; if (player.state.onGround) good.copy(me.pos); }
    else if ((sunk += dt) >= 3) { sunk = 0; const { x, z } = me.pos, y = world.groundAt(x, z); a.set(x, y + 0.1, z); if (y < SEA || !world.canStand(a)) a.copy(good).setY(good.y + 0.1); player.state.position.copy(a); player.state.velocity.set(0, 0, 0); hud.note('De volta à ilha', 'Você tinha caído para fora do mapa.', 3); }
    for (const c of characters.list) if (!c.net && !c.puppet && c.alive) { if (!world.buried(c.position)) c.sunk = 0; else if ((c.sunk = (c.sunk ?? 0) + dt) >= 3) { c.sunk = 0; c.position.y = Math.max(SEA - 0.8, world.groundAt(c.position.x, c.position.z)) + 0.1; c.velocity.set(0, 0, 0); } }
  }
  function update(dt) {
    if (net) wire(dt);
    score.setVolume(settings.music ?? 0.5); score.play(!on ? '' : warming ? 'sala' : mine ? (mine.stage === 'plane' ? 'voo' : 'queda') : server.phase === 'end' && me.place === 1 ? 'fim' : ''); score.update();
    if (!on) return;
    server.update(dt); if (net?.host) net.host.update(dt); if (!on) return; if (warming) { waiting(dt); return; } if (me.state === 'play') me.hp = Math.min(me.hp, 100);
    air(dt); bots?.update(dt, camera.position, net ? crowd() : []); cull();
    for (const c of characters.list) if (!c.alive && c.gone > 0 && (c.gone -= dt) <= 0) c.rig.root.visible = false;
    const s = player.state, alive = s.alive && me.state === 'play';
    layT = Math.max(0, layT - dt); haul(dt); if (mine && s.alive) eyes(); const down = me.state === 'down'; eyeLow += ((down ? 1 : 0) - eyeLow) * (1 - Math.exp(-8 * dt)); if (eyeLow > 0.01 && s.alive) camera.position.y -= 0.42 * eyeLow;
    if (!mine) state.falling = down; if (me.state === 'out' && !nuke && server.phase === 'play') { follow(dt); state.falling = true; } if (nuke) witness();
    for (const c of characters.list) { const q = server.actors.get(c.id); c.drive.down = q.state === 'down'; if (c.net) continue; if (q.state === 'down') c.drive.sky = c.drive.hang = 0; else if (!c.puppet || c.onGround) if (q.state === 'play') c.drive.sky = 0; }
    ping(); for (let i = pings.length - 1; i >= 0; i--) if ((pings[i].t -= dt) <= 0) pings.splice(i, 1);
    if ((callT -= dt) <= 0) { callT = 3.2; for (const q of mates()) if (q.state === 'down') bus.emit('som', { name: 'ajuda', position: q.pos, gain: 0.7, near: 12, solid: 0.4 }); }
    player.free.on = s.alive && input.isDown('free'); weapons.setRules({ locked: !alive || !!work || pack.open || pad.open || player.free.on || Math.abs(player.free.yaw) > 0.05 });
    player.limit.low = down; player.limit.leap = R.LEAP; player.limit.speed = down ? (me.helper === me ? 0.02 : 0.55) : R.PACE * (me.boost > 0 ? R.BOOST.speed : 1) * (alive && me.pos.y < SEA - 0.45 ? 0.62 : 1) * (work && R.SUPPLIES[work.what].walk ? 0.7 : 1);
    stock(); me.speed = s.speed; me.low = s.crouch > 0.5; me.prone = s.prone > 0.5; lay(alive);
    if (alive && input.pressed('bag')) pack.toggle(!pack.open); if (pack.open && !alive) pack.toggle(false); pack.update(dt, work && { name: R.SUPPLIES[work.what].name, left: (1 - work.k) * R.SUPPLIES[work.what].time, k: work.k }); if (input.pressed('map')) mapOn = !mapOn;
    prompt = null; aimed = null; hums(dt);
    if (nuke) { /* fim: nada mais para usar */ } else if (alive) {
      const busy = rescue(); if (!busy) use(dt); if (!work) sweep(dt); aimed = busy || work || pack.open ? null : aim();
      if (aimed?.panel) { prompt = { key: 'use', text: 'Digitar o código da porta' }; const { pit } = aimed; if (input.pressed('use')) pad.show({ kind: 'porta', title: 'Código da porta', size: 3, send: (code) => server.handle(ME, { type: 'panel', pit, code }) }); } else if (aimed?.pc) {
        prompt = { key: 'use', text: 'Usar o computador' }; if (input.pressed('use')) pad.show({ kind: 'pc', title: 'Lançamento', size: 3, letters: true, send: (code) => server.handle(ME, { type: 'nuke', code }) });
      } else if (aimed) {
        const no = aimed.it ? refusal(aimed.it) : ''; prompt = { key: 'use', text: aimed.crate ? 'Abrir o drop' : aimed.chest ? `Abrir o baú (${R.TIERS[aimed.chest.tier].name})` : no ? `${R.itemName(aimed.it)}: ${no.toLowerCase()}` : `Pegar ${R.itemName(aimed.it)} (${R.TIERS[aimed.it.tier].name})`, tier: (aimed.it ?? aimed.chest ?? aimed.crate).tier };
        if (input.pressed('use') && !no) if (aimed.it) grab(aimed.it); else server.handle(ME, aimed.crate ? { type: 'crate', i: aimed.crate.i } : { type: 'chest', i: aimed.chest.i });
      }
    } else if (down) { const using = me.helper === me, hold = input.isDown('inspect');
      if (me.device && (using || !me.helper)) { prompt = { key: 'inspect', text: using ? 'Continue segurando' : `Segure por ${R.DEVICE.time} segundos para usar o aparelho` }; if (hold && !using) server.handle(ME, { type: 'device', on: true }); else if (!hold && using) server.handle(ME, { type: 'device', on: false }); } } else if (mine?.stage === 'plane' && server.plane.t * server.plane.speed > 90) prompt = { key: 'inspect', text: 'Pular do avião' }; else if (mine?.stage === 'fall') prompt = { key: 'inspect', text: 'Abrir o paraquedas' };
    pad.update(dt); if (pad.open && !alive) pad.close(); if (nuke) blast(dt); finder.update(!net && !nuke && server.phase === 'play', server.computer, server.code, R.PC_TIME - server.time); noises(dt); beeps(dt); raid(); sky(dt); visual.zone(server.zone); visual.update(dt, server.items); world.scenery?.update(dt, camera.position); paint(dt);
    if (endIn > 0 && (endIn -= dt) <= 0) { input.release(); show(); }
  }
  /** Um quadro da sala de espera. */
  function waiting(dt) {
    if (!server.mirror) { stroll(dt); if (net?.host && server.warm < 6 && net.host.waiting && (net.held += dt) < WARM_MAX) server.warm = 6; if (!net && input.pressed('inspect')) { server.warm = 0; } }
    visual.begin(); for (const c of characters.list) if (c.net) c.rig.root.visible = !(c.bits & FL.hide); visual.end(); cull();
    player.limit.speed = R.PACE; player.limit.leap = R.LEAP; player.free.on = input.isDown('free'); weapons.setRules({ locked: player.free.on || Math.abs(player.free.yaw) > 0.05 }); me.speed = player.state.speed; if (me.pos.y < SEA - 0.6 || Math.hypot(me.pos.x - YARD.x, me.pos.z - YARD.z) > 60) { const y = ground(YARD.x, YARD.z); player.spawnAt({ x: YARD.x, y: y + 0.02, z: YARD.z, yaw: player.state.yaw }); }
    prompt = net ? null : { key: 'inspect', text: 'Decolar agora' }; aimed = null; if (input.pressed('map')) mapOn = !mapOn; visual.update(dt, server.items); world.scenery?.update(dt, camera.position); paint(dt);
    const n = Math.ceil(server.warm); if (n !== warned && n <= 5 && n > 0) { warned = n; bus.emit('som', { name: 'tecla', gain: 0.6, rate: n === 1 ? 1.5 : 1, wobble: 0 }); hud.note(`Decolando em ${n}`, '', 1.1); }
  }

  // ---------- Pela rede ----------
  const hosting = () => !!net && net.owner === net.self.id;
  const crowd = () => server.list.filter((p) => !p.bot && p !== me).map((p) => (p.state === 'out' ? server.actors.get(net.host?.guests.get(p.id)?.eye)?.pos : p.pos)).filter(Boolean); // quem está fora conta onde está quem ele assiste
  /** opts: { size, team, games }; members: [{ id, name, squad }]. */
  function join({ transport, self: who, members, owner, opts }) {
    closeNet(); names = null; net = { transport, self: who, members, owner, opts, serial: 0, game: 1, sums: new Map(), inbox: [], host: null, held: 0, down: false, said: 0, bad: 0 };
    net.off = [transport.on('message', (from, m) => { if (net && net.inbox.length < 6000 && (hosting() ? from !== who.id : from === net.owner)) net.inbox.push([from, m]); }), transport.on('state', link)];
    transport.setAllowed?.((id) => net?.members.some((m) => m.id === id)); transport.setPlayers?.(members.length); ME = who.id; if (hosting()) launch(); else helloIn = 0;
  }
  function closeNet() { if (!net) return; const n = net; net = null; for (const f of n.off) f?.(); n.transport.close(); ME = 'eu'; }
  /** O dono começa uma partida (a primeira, a segunda da série, ou outra depois). */
  function launch() {
    const { opts } = net, humans = net.members.slice(0, 8), known = new Set(humans.map((m) => m.id)); if (!known.has(net.self.id)) humans[0] = { id: net.self.id, name: net.self.name, squad: 0 }; size = R.MODES[opts.size] ? opts.size : 'big'; squad = R.TEAMS[opts.team] ?? 1; net.held = 0; net.serial = (net.serial + 1) & 255; net.host = null;
    lead(humans.map((m) => ({ id: m.id, name: clean(m.name, 24) || 'Jogador', squad: m.squad })), size === 'mini' ? 10 : 32, WARM_NET);
    for (const p of server.list) if (p.id === ME) p.name = clean(net.self.name, 24) || 'Jogador';
    net.host = createHost({ transport: net.transport, self: ME, server, slots, serial: net.serial, meta: { game: net.game, games: net.opts.games === 2 ? 2 : 1, squad }, poseOf }); for (const id of net.transport.peers) if (net.ready?.has(id) && net.host.guests.has(id)) net.host.start(net.host.guests.get(id));
  }
  /** Botão do dono na tela de fim. */
  function nextGame() { if (!hosting() || server?.phase !== 'end') return; const games = net.opts.games === 2 ? 2 : 1; if (net.game >= games) { net.game = 1; net.sums.clear(); } else net.game++; launch(); }
  /** Pontos da série: por equipe, colocação mais abates. */
  function tally(table) {
    const games = net.opts.games === 2 ? 2 : 1, teams = new Map(); for (const r of table) { const t = teams.get(r.team) ?? { names: [], ids: [], place: r.place, kills: 0 }; t.names.push(r.name); t.ids.push(r.id); t.kills += r.kills; teams.set(r.team, t); }
    for (const [k, t] of teams) { const o = net.sums.get(k) ?? { names: t.names, ids: t.ids, games: [], points: 0, kills: 0 }; o.games[net.game - 1] = { place: t.place, kills: t.kills, points: R.pointsFor(t.place) + t.kills }; o.points = o.games.reduce((n, g) => n + (g?.points ?? 0), 0); o.kills = o.games.reduce((n, g) => n + (g?.kills ?? 0), 0); net.sums.set(k, o); }
    return { game: net.game, games, rows: [...net.sums.values()].sort((x, y) => y.points - x.points || y.kills - x.kills) };
  }
  /** A posição de alguém para a rede. */
  function poseOf(id, now) {
    if (id === ME) return myPose(now); const c = by.get(id), g = net.host?.guests.get(id); if (g) return g.last; const f = fliers.find((q) => q.c === c), q = server.actors.get(id); if (!c) return null;
    return { time: Math.round(now) & 0xffff, x: c.position.x, y: c.position.y, z: c.position.z, yaw: c.yaw, pitch: c.move.pitch, gun: c.weapon, flags: (c.crouching ? FL.crouch : 0) | (c.onGround ? FL.ground : 0) | (c.drive.aim ? FL.aim : 0) | (c.drive.scope ? FL.scope : 0) | (c.alive ? FL.alive : 0) | (q.state === 'down' ? FL.down : 0) | (f && f.stage !== 'plane' ? FL.sky : 0) | (f?.stage === 'chute' ? FL.chute : 0) | (!c.rig.root.visible || f?.stage === 'plane' ? FL.hide : 0) };
  }
  function myPose(now) { const s = player.state, p = me.pos; return { time: Math.round(now) & 0xffff, x: p.x, y: p.y, z: p.z, yaw: s.yaw, pitch: s.pitch, gun: weapons.state.id ?? 'none', flags: (s.crouch > 0.5 ? FL.crouch : 0) | (s.onGround ? FL.ground : 0) | (weapons.state.ads > 0.3 ? FL.aim : 0) | seen(s, weapons.state) | (s.alive ? FL.alive : 0) | (me.state === 'down' ? FL.down : 0) | (mine && mine.stage !== 'plane' ? FL.sky : 0) | (mine?.stage === 'chute' || (!mine && s.prone > 0.5) ? FL.chute : 0) | (mine?.stage === 'plane' ? FL.hide : 0) }; }
  const act = (kind, gun, at) => { if (!on || !net || !server) return; const a = { kind, gun, x: at.x, y: at.y, z: at.z }; if (net.host) net.host.act(ME, a); else if (acts.length < 6) acts.push(a); };
  bus.on('shot', (e) => act(e.hit === 'world' ? ACT.world : e.hit ? ACT.body : ACT.miss, e.weapon, e.end)); bus.on('swing', (e) => act(e.heavy ? ACT.heavy : ACT.quick, e.weapon, player.state.position)); bus.on('reload', (e) => { if (e.phase === 'start') act(ACT.reload, e.weapon, player.state.position); });
  const heardShot = { character: null, weapon: '', origin: v3(), end: v3(), hit: null, surface: '', normal: ray.normal }, d1 = v3();
  /** O que outra pessoa (ou um bot do dono) fez: clarão, som e marca na parede. */
  function shown(c, a) {
    c.net.shot = 0.6; if (a.kind === ACT.reload) { bus.emit('botReload', { character: c, weapon: a.gun }); return; } if (a.kind > ACT.body) { if (a.gun === 'none') c.rig.jab = 1; return; } if (CONFIG.weapons[a.gun].kind !== 'gun') return;
    const o = heardShot; o.character = c; o.weapon = a.gun; characters.muzzle(c, o.origin); o.end.set(a.x, a.y, a.z); d1.subVectors(o.end, o.origin); const l = d1.length(); if (l < 0.01) return; d1.multiplyScalar(1 / l); o.hit = a.kind === ACT.body ? 'character' : null; o.surface = '';
    if (a.kind === ACT.world) { b.copy(o.end).addScaledVector(d1, -0.4); if (world.raycast(b, d1, 0.8, ray)) { o.hit = 'world'; o.surface = ray.surface; } } bus.emit('botShot', o);
  }
  function moved(c, pose, did) { characters.pose(c, pose); c.bits = pose.flags; c.weapon = pose.gun; for (const a of did) shown(c, a); }
  function link(e) {
    if (!net) return; if (e.up === null) { bus.emit('net', { kind: 'fail', text: e.text }); return; }
    if (hosting()) { if (e.up === false && e.id) { net.ready?.delete(e.id); net.host?.lost(e.id); } return; } if (e.id && e.id !== net.owner) return;
    if (e.up) { if (net.down) bus.emit('net', { kind: 'back' }); net.down = false; helloIn = 0; net.linked = false; } else if (!net.down) { net.down = true; net.linked = false; player.setFrozen(true); bus.emit('net', { kind: 'lost', text: e.text ?? '' }); }
  }
  /** Mochila de agora, para o dono guardar. */
  function pocket() { const g = (s) => (own(s) ? [own(s), weapons.ammo[own(s)].mag] : null); return { one: g('primary'), two: g('pistol'), knife: own('knife') ?? null, pool: { ...pool }, bag: { ...bag }, nades: nades() }; }
  /** Entrega o que chegou e manda o que é meu. */
  function wire(dt) {
    const box = net.inbox; net.inbox = [];
    for (const [from, m] of box) { if (!net) return; try { (hosting() ? serve : receive)(from, m); } catch (e) { if (++net.bad <= 3) console.warn('Rede: mensagem ignorada', e); } }
    if (!net) return; net.transport.tick?.(dt); if (hosting()) return;
    if (!net.linked) { if (!net.down && (helloIn -= dt) <= 0) { helloIn = 2; net.transport.send(net.owner, { k: 'hi', n: net.serial, save: server && me?.state === 'play' ? pocket() : null }); } return; }
    if (me.state !== 'out' && me.state !== 'wait' && (poseIn -= dt) <= 0) { poseIn = Math.max(poseIn + 1 / Math.min(RATE, net.transport.rate), 0); net.transport.send(net.owner, packPoses(3, net.serial, [{ slot: 0, pose: myPose(performance.now()), acts: acts.splice(0) }]), true); }
    if ((saveIn -= dt) <= 0) { saveIn = 2; if (me.state === 'play') { const d = pocket(), t = JSON.stringify(d); if (t !== savedAs) { savedAs = t; net.transport.send(net.owner, { k: 'save', d }); } } }
  }
  // ---------- Vidros: quem quebra conta ao dono, e o dono conta a todos ----------
  const xyz = (l, lim) => (Array.isArray(l) && l.length === 3 && l.every((q) => num(q, -lim, lim) !== null) ? b.set(...l).clone() : null);
  /** Vidro quebrado por outra pessoa. Só o dono repassa, e uma vez só. */
  function crash(m) { if (world.breakPane(m.i, { point: xyz(m.p, 1000), direction: xyz(m.d, 1.01), remote: true })) net.host?.all({ k: 'vidro', n: net.serial, i: m.i, p: m.p, d: m.d }); }
  bus.on('glassBreak', (e) => { if (!on || !net || e.remote) return; const m = { k: 'vidro', n: net.serial, i: e.id, p: e.point.toArray().map(r2), d: e.direction.toArray().map(r2) }; if (net.host) net.host.all(m); else if (net.linked) net.transport.send(net.owner, m, false); });
  /** Dono: pedidos dos outros. */
  function serve(from, m) {
    const h = net.host; if (!h) return;
    if (isObject(m) && m.k === 'vidro') { const g = h.guests.get(from); if (g && !g.gone && m.n === net.serial) crash(m); return; } // vale até para quem está terminando de entrar
    { const g = h.guests.get(from); if (g && !g.live && !g.gone && m?.k !== 'hi') { const now = performance.now(); if (now - (g.askedAt ?? -9999) > 1000) { g.askedAt = now; net.transport.send(from, { k: 'oi' }); } return; } } // travou uns segundos e voltou a falar sem saber que caiu: pede para entrar de novo, com tudo em dia
    if (m instanceof Uint8Array) { const r = h.pose(from, m), c = by.get(from), p = server.actors.get(from); if (!r || !c || p.state === 'out' || p.state === 'wait') return; p.pos.set(r.pose.x, r.pose.y, r.pose.z); p.low = !!(r.pose.flags & FL.crouch); p.prone = lying(r.pose.flags); p.speed = c.velocity.length(); moved(c, r.pose, r.acts); for (const a of r.acts) h.act(from, a); return; }
    if (!isObject(m)) return; const g = h.guests.get(from);
    if (m.k === 'hi') { (net.ready ??= new Set()).add(from); if (!g || g.gone) { net.transport.send(from, { k: 'no', gone: !!g }); return; } if (m.save && m.n === net.serial) g.save = cleanSave(m.save); h.start(g); if (world.broken.size) net.transport.send(from, { k: 'vidro', n: net.serial, l: [...world.broken] }, false); return; }
    if (!g?.live) return; const p = server.actors.get(from);
    if (m.k === 'olho') { g.eye = typeof m.id === 'string' && server.actors.has(m.id) ? m.id : ''; return; }
    if (m.k === 'nade') { const now = performance.now(); if (p.state !== 'play' || now - (g.lobAt ?? -999) < 400) return; const o = lobbed(from, m, p.pos); if (o) { g.lobAt = now; h.all(o); } return; }
    if (m.k === 'a') { const q = cleanAsk(m.m, p); if (q) server.handle(from, q); } else if (m.k === 'save') { if (p.state === 'play') g.save = cleanSave(m.d); } else if (m.k === 'chat') { const x = clean(typeof m.x === 'string' ? m.x.slice(0, 400) : '', 120); if (x) { h.all({ k: 'chat', id: from, x }); chatIn(from, x); } }
  }
  const chatIn = (id, x) => { const p = server?.actors.get(id); if (p && id !== ME) bus.emit('chatIn', { name: p.name, text: x, team: false, side: '' }); };
  bus.on('chat', (e) => { if (!on || !net || typeof e.text !== 'string') return; const x = clean(e.text, 120); if (net.host) net.host.all({ k: 'chat', id: ME, x }); else net.transport.send(net.owner, { k: 'chat', x }); });
  /** Convidado: o que o dono conta. */
  function receive(from, m) {
    if (m instanceof Uint8Array) { const l = net.linked && readPoses(m, 4, net.serial); if (l) for (const { slot, pose, acts: did } of l) { const c = by.get(slots[slot]); if (!c?.alive) continue; if (!c.net.n) c.position.set(pose.x, pose.y, pose.z); moved(c, pose, did); } return; }
    if (!isObject(m)) return; if (m.k === 'go') { enter(m); return; } if (m.k === 'oi') { if (net.linked) { net.linked = false; helloIn = 0; } return; }
    if (m.k === 'no') { if (!net.said++) bus.emit('net', { kind: 'fail', text: m.gone ? 'Você ficou mais de 2 minutos fora e saiu desta partida. Entre na próxima.' : 'Esta partida já começou sem você. Espere na sala: na próxima você entra.' }); helloIn = 5; return; }
    if (!net.linked || m.n !== undefined && m.n !== net.serial) return;
    if (m.k === 'vidro') { if (Array.isArray(m.l)) for (const i of m.l.slice(0, 5000)) world.breakPane(i, { quiet: true, remote: true }); else crash(m); return; }
    if (m.k === 'nade') { lobbed(m.by, m, null); return; }
    if (m.k === 'it') { if (Array.isArray(m.l)) server.add(m.l); visual.dirty(); } else if (m.k === 'e') server.event(m.e); else if (m.k === 's') server.state(m); else if (m.k === 'chat') chatIn(m.id, clean(typeof m.x === 'string' ? m.x.slice(0, 400) : '', 120));
  }
  /** Começou (ou voltei para) a partida que roda no computador do dono. */
  function enter(m) {
    if (!Array.isArray(m.people) || !m.people.every(Array.isArray) || !m.people.some((p) => p[0] === ME) || !isObject(m.plane)) return; const ended = hud.ended, holes = m.n === net.serial && world.name === 'ilha' ? [...world.broken] : []; net.serial = m.n; net.game = m.game; net.linked = true; net.down = false; size = R.MODES[m.size] ? m.size : 'big'; squad = [1, 2, 4].includes(m.squad) ? m.squad : 1; savedAs = ''; player.setFrozen(false);
    stage(m.people.slice(0, 40).map(([id, name, team, bot]) => ({ id, name: clean(name, 24) || 'Jogador', team, bot: !!bot }))); for (const i of holes) world.breakPane(i, { quiet: true, remote: true }); // montar a ilha de novo conserta os vidros
    server = createMirror({ m, info: world.info, me: ME, place: (id) => (id === ME ? player.state.position : by.get(id).position), send: (q) => net.transport.send(net.owner, { k: 'a', m: q }), emit: (e) => hear(e) }); me = server.actors.get(ME); bots = null; dress();
    for (const c of characters.list) { const q = server.actors.get(c.id); if (q.state === 'out' || q.state === 'wait') { c.alive = false; c.state = 'gone'; c.body.active = false; } else c.health = q.hp || 100; }
    if (server.phase === 'warm') gather(); else back(m.me ?? {}); if (ended) onNeedClick();
  }
  /** Volta de quem caiu da internet, ou entrada de quem demorou a carregar. */
  function back(q) {
    warming = false; const at = isObject(q.pos) ? q.pos : null, s = cleanSave(q.save), fly = server.plane.t * server.plane.speed < server.plane.long - 140; hud.tips(false);
    if (me.state === 'air' && !q.sky && fly) { board(); return; } if (me.state === 'out') { state.falling = true; player.state.alive = false; result = ''; seenId = ''; if (server.phase === 'end') endIn = 1; return; }
    if (me.state === 'play' || me.state === 'down') { player.spawnAt({ x: at?.x ?? 0, y: (at?.y ?? 20) + 0.05, z: at?.z ?? 0, yaw: at?.yaw ?? 0 }); player.state.health = me.hp; state.falling = false; if (s) { Object.assign(pool, s.pool); Object.assign(bag, s.bag); for (const k in s.nades) weapons.setCount(k, s.nades[k]); if (s.knife) weapons.give(s.knife); for (const [g, slot] of [[s.one, 'primary'], [s.two, 'pistol']]) if (g) weapons.carry(g[0], slot, g[1]); const best = s.one ?? s.two; if (best) weapons.select(best[0]); } hud.note('De volta', 'Sua mochila está como você deixou.', 3); return; }
    if (me.state === 'air') heard.back({ id: ME, x: at?.x ?? server.zone.x, z: at?.z ?? server.zone.z });
  }
  function room({ members, owner }) { if (!net) return true; if (owner !== net.owner) return false; if (hosting()) for (const m of net.members) if (!members.some((q) => q.id === m.id)) net.host?.leave(m.id); net.members = members; net.transport.setPlayers?.(members.length); return true; }

  const raising = () => { const q = me.helping ? server.actors.get(me.helping) : me.state === 'down' && me.helper ? me : null; const time = q?.tool ? R.DEVICE.time : R.RAISE; return q ? { text: q.tool ? 'Usando o aparelho' : q === me ? `${nameOf(me.helper.id)} está levantando você` : `Levantando ${q.name}`, k: q.helped / time, time } : null; };
  function paint(dt) {
    const s0 = player.state, t = server.time, free = server.free, w = server.mode.zone, away = Math.hypot(me.pos.x - server.zone.x, me.pos.z - server.zone.z) - server.zone.r;
    const step = t < w.wait ? ['A zona fecha em', w.wait - t] : null;
    if (warming) { /* ainda não começou */ } else if (warned === '' && t >= w.wait - 10 && t < w.wait && calm) { calm = false; hud.note('A zona fecha em 10 segundos', 'Veja o círculo azul no mapa.', 4); bus.emit('som', { name: 'zona.aviso', gain: 0.32, group: 'feedback', priority: 3, wobble: 0 }); } else if (warned === '' && t >= w.wait) { warned = 'zone'; pulseT = 0; bus.emit('som', { name: 'zona.sirene', gain: 0.4, group: 'feedback', priority: 4, wobble: 0 }); hud.note('A zona começou a fechar', 'Fique dentro do círculo azul do mapa.', 5); } else if (warned === 'zone' && !free) { warned = 'real'; hud.note('Agora é para valer', 'Quem morrer está fora da partida.', 5); }
    const seen = me.state === 'out' && watching ? watching : null;
    hud.update(dt, { id: ME, warm: warming, alive: server.alive, kills: me.kills, free, clock: warming ? server.warm : free ? R.FREE_TIME - t : Math.max(0, w.close - t), part: warming ? server.warm / WARM_NET : free ? 1 - t / R.FREE_TIME : (w.close - t) / (w.close - R.FREE_TIME), phase: warming ? 'Decolagem em' : free ? 'Quem morre volta' : 'Zona fecha', hp: seen ? seen.hp : me.state === 'out' || me.state === 'wait' ? 0 : me.hp, air: !!mine, boostOf: R.BOOST.time, bag, nades: nades(), vest: (seen ?? me).vest, helmet: (seen ?? me).helmet, weapon: weapons.state.id, boost: me.boost, prompt, work: raising() ?? (work && { text: `Usando ${R.SUPPLIES[work.what].name}`, k: work.k, time: R.SUPPLIES[work.what].time }), device: me.device, down: me.state === 'down' ? { left: me.left, full: me.full, help: !!me.helper, self: me.helper === me } : null, marks: marks(), mates: squad > 1 ? mates() : [], teams: squad > 1 ? server.teamsAlive : 0, watching: me.state === 'out' ? watching?.name : '', third: watcher.third, swap: !!state.watching && !state.watching.drive.down && !state.watching.drive.sky, spy: !!seen && seen.team !== me.team, others: !!seen && server.list.filter((q) => q !== me && (q.team === me.team || !teamLeft()) && (q.state === 'play' || q.state === 'air' || q.state === 'down')).length > 1, pings,
      outside: away > 0 && me.state === 'play', away, zone: server.zone, red: warming ? null : server.red, next: step ? null : R.zoneAt(Math.min(t + 60, w.close), server.mode, server.last, nextZone), flight: warming || mine?.stage === 'plane' ? server.plane : null, regions: world.info.regions, me: seen ? seen.pos : me.pos, yaw: seen ? camera.rotation.y : player.state.yaw, map: mapOn && !pack.open, crates: server.crates, table: input.isDown('score') || scoreOpen(), pointer: scoreOpen(), code: parts.nuke && mine?.stage === 'plane' ? server.code : '',
      list: () => [...server.list].sort((x, y) => (x.state === 'out') - (y.state === 'out') || x.place - y.place || y.kills - x.kills) });
  }

  return {
    state, start, stop, update, join, room, nextGame, leave: closeNet, royale: true, get online() { return !!net; }, get linked() { return !net || hosting() || !!net.linked; }, get transport() { return net?.transport; }, get net() { return net; }, get me() { return ME; }, get warming() { return warming; }, active: false, closePack: () => pack.toggle(false), pack, watch(dt, busy) { if (state.watching && (me?.state !== 'out' || nuke)) state.watching = null; watcher.show(dt, busy); }, hold() {}, buy: () => false, buyKit: () => false, defuseTime: () => 8, buyLeft: 0, planter: null,
    get on() { return on; }, get server() { return server; }, get bots() { return bots; }, get mine() { return mine; }, redraw() { visual.chests(server.chests); visual.dirty(); }, get visual() { return visual; }, get bag() { return bag; }, get pool() { return pool; }, hud,
    setQuality(q) { self?.rig.setDetail(q.detail); visual?.weather.setDetail(q.detail); },
  };
}
