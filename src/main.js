import * as THREE from 'three';
import { CONFIG } from './config.js';
import { createBus } from './bus.js';
import { createInput } from './input.js';
import { createWorld } from './world.js';
import { createPlayer } from './player.js';
import { createCharacters } from './characters.js';
import { createEffects } from './effects.js';
import { createGlass } from './glass.js';
import { createSmoke } from './smoke.js';
import { createGearbar } from './gearbar.js';
import { createGrenades } from './grenades.js';
import { createWeapons } from './weapons.js';
import { createView } from './view/rig.js';
import { createAudio } from './audio.js';
import { createMusic } from './music.js';
import { createHud } from './hud.js';
import { createOverlays } from './overlays.js';
import { createDrops } from './drops.js';
import { createMatch } from './match.js';
import { createBots } from './bots.js';
import { createOnline } from './net/client.js';
import { createLocal, createRtc, createSfu, localSignal, openTransport } from './net/transport.js';
import { createAccount } from './net/account.js';
import { createProfiles } from './perfil.js';
import { createKillcam } from './killcam.js';
import { createNames } from './nomes.js';
import { createUpdater } from './update.js';
import { createLobby } from './lobby.js';
import { ACTIONS_BR } from './keys.js';
import { createRoyale } from './br/partida.js';

const canvas = document.getElementById('game');
// Baixo abre sem suavização de bordas, que pesa muito em placa fraca. O navegador só aceita essa escolha ao abrir a página.
const savedQuality = () => { try { return JSON.parse(localStorage.getItem('headshot-protocol-settings'))?.quality; } catch { return null; } };
const smoothEdges = savedQuality() !== 'baixo';
const renderer = new THREE.WebGLRenderer({ canvas, antialias: smoothEdges, powerPreference: 'high-performance', stencil: false });
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false; // sombras do cenário: desenhadas só quando algo muda
renderer.toneMapping = THREE.ACESFilmicToneMapping; // cores de foto; o contorno de time usa toneMapped: false
renderer.toneMappingExposure = 1;
renderer.autoClear = false;
renderer.info.autoReset = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 260);
camera.rotation.order = 'YXZ';
// A arma é desenhada numa segunda passada, para nunca atravessar parede.
const viewScene = new THREE.Scene();
const viewCamera = new THREE.PerspectiveCamera(50, 1, 0.01, 6);

const bus = createBus();
const input = createInput({ canvas, bus });
const world = createWorld({ scene, renderer, bus });
const player = createPlayer({ camera, world, input, bus });
const characters = createCharacters({ scene, world, player, bus });
player.setBodies(characters.bodies);
const effects = createEffects({ scene, camera, world, bus });
const glass = createGlass({ scene, camera, world, player, bus });
const smoke = createSmoke({ scene, camera, world, bus, renderer });
const grenades = createGrenades({ scene, camera, world, characters, player, effects, bus });
const weapons = createWeapons({ camera, world, characters, player, grenades, input, bus, infinite: CONFIG.training.infinite });
const view = createView({ viewScene, viewCamera, camera, player, weapons, bus });
effects.setMuzzleSource((out) => view.muzzleWorld(out, hud.settings.hand === 'canhoto'));
const drops = createDrops({ scene, world, bus });
weapons.setDrops(drops);
const parts = { bus, world, player, weapons, characters, drops, input, camera, view, grenades };
const botMatch = createMatch(parts), online = createOnline(parts); // contra bots e pela rede: mesma interface, só um ligado por vez
const bots = createBots({ world, characters, player, match: botMatch, bus, effects, smoke });
botMatch.onLoad = bots.load;
const netBots = createBots({ world, characters, player: { state: player.state, damage: online.hurtMe }, match: online, bus, smoke, net: true }); // completam a sala; só pensam no computador do dono
online.setBrains(netBots);
let current = botMatch;
/** O que HUD e telas enxergam: a partida ligada agora, seja qual for. */
const match = {
  get state() { return current.state; }, get active() { return current.active; }, get royale() { return !!current.royale; }, get buyLeft() { return current.buyLeft; }, get planter() { return current.planter; },
  stop: () => current.stop(), update: (dt) => current.update(dt), watch: (dt, busy) => current.watch(dt, busy), hold: (who, kind) => current.hold(who, kind), buy: (id, gift) => current.buy(id, gift), buyKit: () => current.buyKit(), defuseTime: (who) => current.defuseTime(who),
};
effects.setEyes(() => (match.state.eyes.on ? match.state.watching : null));
const audio = createAudio({ bus, camera, world, characters });
const music = createMusic({ bus });
// Navegador que segura o som até o primeiro clique: uma tela de entrada pede esse clique antes do menu, e a música já começa ali.
bus.on('soundBlocked', () => {
  const enter = document.getElementById('enter'); if (enter.dataset.done || mode !== 'menu') return;
  enter.dataset.done = '1'; enter.hidden = false;
  const go = (e) => { if (e.type === 'keydown') { if (e.key === 'Escape' || e.ctrlKey || e.metaKey || e.altKey || /^F\d/.test(e.key)) return; e.preventDefault(); e.stopPropagation(); } enter.hidden = true; removeEventListener('keydown', go, true); };
  enter.addEventListener('click', go); addEventListener('keydown', go, true);
});
const hud = createHud({ bus, camera, onPlay: play, onRestart: restart, onExit: exit, onSettings: applySettings });
const overlays = createOverlays({ bus, input, weapons, characters, settings: hud.settings, save: hud.save, drawIcon: (id, c, skin) => view.drawIcon(renderer, id, c, false, skin), onSkins: view.setSkins, openGear: () => hud.showScreen('gear'), onRestart: restart, onExit: exit });
hud.setIcons((id, c) => view.drawIcon(renderer, id, c, true));
const gearbar = createGearbar({ weapons, drawIcon: (id, c) => view.drawIcon(renderer, id, c, true) });
hud.setMatch(match, world, characters, player);
overlays.setMatch(match, player);
bus.on('roundStart', () => { if (botMatch.active) bots.reset(); effects.reset(); smoke.reset(); });

const royale = createRoyale({ ...parts, renderer, scoreOpen: () => overlays.shown === 'score', smoke, scene, audio, settings: hud.settings, drawIcon: (id, c) => view.drawIcon(renderer, id, c), onAgain: async () => { await input.capture(); if (session) royale.nextGame(); else restart(); }, onExit: exit, onNeedClick: () => { if (!session || mode !== 'playing') return; mode = 'paused'; $('resume').textContent = 'Entrar na partida'; hud.setMode(mode); } });
let updater = null; // atualização sozinha, só fora dos testes
let mode = 'menu'; // menu | playing | paused
let menuTime = 0;
let entering = false;
const killcam = createKillcam({ scene, camera, characters, player, weapons, view, input, bus });
const names = createNames({ camera, world, characters, player, smoke, match, hidden: () => hud.blinded || killcam.on });
let game = 'treino', side = 'tr', place; // o que está sendo jogado

/** kind e side vêm do menu; "Continuar" chama sem nada. */
async function play(kind, team, map) {
  if (entering || mode === 'playing') return;
  entering = true;
  audio.unlock();
  hud.setNotice('Capturando o mouse...');
  const ok = await input.capture(); // tela cheia + captura do mouse, dentro do clique
  entering = false;
  hud.setNotice('');
  if (!ok) { hud.setNotice('O navegador não liberou o mouse. Espere um segundo e clique de novo no botão.'); return; }
  if (mode === 'menu' && session) { input.release(); return; } // ainda conectando
  const fresh = mode === 'menu' || (!!session && !session.entered);
  if (session) session.entered = true;
  else if (fresh) { if (kind) { game = kind; side = team ?? side; place = map ?? place; } begin(); }
  mode = 'playing';
  hud.setMode(mode);
  bus.emit('ui', { kind: fresh ? 'start' : 'resume' });
}
function pause() {
  if (mode !== 'playing') return;
  mode = 'paused';
  overlays.close(true); royale.closePack();
  input.release();
  hud.setMode(mode);
  bus.emit('ui', { kind: 'pause' });
}
function resetGame() { killcam.stop(); input.standUp(); player.reset(); weapons.reset(); view.reset(); characters.reset(); grenades.reset(); smoke.reset(); effects.reset(); drops.reset(); hud.reset(); overlays.reset(); }
function begin() {
  match.stop(); if (current === royale) current = botMatch; resetGame();
  if (game === 'destruicao') { bots.setLevel(hud.settings.level); botMatch.start(side, place); }
  if (game === 'royale') { current = royale; royale.start(side); }
  bindKeys(hud.settings);
  view.reset();
}
function restart() {
  if (session) return; // online ninguém reinicia sozinho
  begin(); if (mode === 'playing') { hud.setMode(mode); return; } play();
}
function exit() {
  if (session) { backToRoom(); return; }
  home();
}
function home() { match.stop(); if (current === royale) { current = botMatch; bindKeys(hud.settings); } resetGame(); mode = 'menu'; input.exitFullscreen(); hud.setMode(mode); bus.emit('ui', { kind: 'menu' }); updater?.check(); matchEdges(); }
bus.on('releaseInput', pause); // Esc, perda do mouse ou da janela

// ---------- Partida online ----------
let session = null; // { code, matchNo, self, owner, entered }: a partida em que estou agora
let ending = 0; // relógio que leva todos de volta para a sala
const $ = (id) => document.getElementById(id);
const words = { exit: $('exit').textContent, resume: $('resume').textContent };
const wire = document.createElement('p'); wire.id = 'wire'; wire.setAttribute('role', 'status'); wire.hidden = true;
wire.style.cssText = 'position:fixed;z-index:60;left:50%;top:140px;transform:translateX(-50%);margin:0;padding:6px 14px;max-width:80vw;background:#15171ae6;color:#f4f4f0;font-weight:700;border-left:4px solid #ffb02e;pointer-events:none';
document.body.append(wire);
let flash = '', flashFor = 0, wireText = '';
/** Aviso curto da conexão, por cima de tudo. */
function say(text, seconds = 5) { flash = text; flashFor = seconds; showWire(0); }
function showWire(dt) {
  if (flashFor > 0) flashFor -= dt;
  const s = current === online && online.active ? online.state : null;
  const text = flashFor > 0 ? flash : current === royale && royale.online ? (royale.linked ? '' : 'Conectando com o dono da sala...') : !s || s.phase === 'end' ? '' : !online.linked && !s.waiting ? 'Conectando com o dono da sala...' : s.empty > 0 ? `Esperando adversário. Sem ninguém, a partida acaba em ${s.empty} s.` : ''; // o resto do que é espera o HUD já diz
  if (text === wireText) return;
  wireText = wire.textContent = text; wire.hidden = !text;
}
bus.on('net', (e) => { if (e.kind === 'lost') say('A conexão caiu. Tentando voltar...', 4); else if (e.kind === 'back') say('Conexão de volta.', 2); else if (e.kind === 'fail') say(e.text, 6); else if (e.kind === 'host') say(e.self ? 'O dono saiu. Agora a partida roda no seu computador.' : 'O dono saiu. A rodada vai recomeçar com o novo dono.', 5); });

/** A partida da sala começou, ou a pessoa clicou em entrar. transport: só nos testes. */
async function enterOnline({ code, matchNo, map, self, owner, members, opts, client, clicked, transport }) {
  const br = map === 'ilha';
  if (session?.code === code && session.matchNo === matchNo) { if (clicked && (online.active || royale.online)) play(); return; }
  if (session) closeOnline();
  const mine = session = { code, matchNo, self, owner, members, entered: false };
  if (mode === 'playing') { overlays.close(true); input.release(); }
  const click = clicked || navigator.userActivation?.isActive ? input.capture() : null; // o mouse só pode ser preso logo depois de um clique
  audio.unlock(); say('Entrando na partida...', 20);
  let link = transport;
  // Battle Royale não usa o fio reserva do Supabase (players 99): são itens e bots demais para o plano grátis.
  try { link ??= await openTransport({ client, code, self: self.id, host: owner, players: map === 'ilha' ? 99 : members.length }); } catch (e) {
    if (session === mine) { closeOnline(); say(e.message, 9); }
    return;
  }
  if (session !== mine) { link.close(); return; }
  botMatch.stop(); resetGame(); current = br ? royale : online; bindKeys(hud.settings);
  if (br) royale.join({ transport: link, self, members: mine.members, owner: mine.owner, opts: opts ?? {} }); else online.join({ transport: link, self, members: mine.members, owner: mine.owner, matchNo, map, opts });
  if (link.host !== mine.owner) link.setHost(mine.owner);
  view.reset(); flashFor = 0; mode = 'paused'; hud.setMode(mode); label(); keepAwake(true);
  $('resume').textContent = 'Entrar na partida';
  if (click && await click && session === mine) play();
}
/** Fecha a partida aqui, sem mexer na sala. */
function closeOnline() {
  if (!session) return;
  session = null; clearTimeout(ending); ending = 0; keepAwake(false); flashFor = 0;
  overlays.close(true); input.release();
  if (current === online) { online.stop(); current = botMatch; } else if (current === royale) { royale.leave(); royale.stop(); current = botMatch; bindKeys(hud.settings); }
  for (const id in words) $(id).textContent = words[id];
  home(); showWire(0);
}
/** O dono encerra para todos; os outros só saem da partida e ficam na sala. */
function backToRoom() {
  const owner = session?.owner === session?.self.id; closeOnline();
  if (owner) lobby.finish().catch((e) => say(e.message));
}
function label() {
  if (!session) return;
  $('exit').textContent = session.owner === session.self.id ? 'Encerrar a partida para todos' : 'Sair da partida e voltar para a sala';
}
const closeSoon = () => { if (session && session.owner === session.self.id && !online.state.expelled && !ending) ending = setTimeout(backToRoom, 20000); }; // dá tempo de ver o placar
// KD da conta: no fim de cada rodada o dono manda o total de cada um na partida (o banco não soma a mesma partida duas vezes).
bus.on('roundEnd', () => {
  if (!session || !online.hosting || !account.user || online.withBots) return; // partida com bots não conta no KD
  const s = online.state, list = [{ id: session.self.id, kills: s.me.kills, deaths: s.me.deaths }, ...characters.list.filter((c) => c.net).map((c) => ({ id: c.id, kills: c.kills ?? 0, deaths: c.deaths ?? 0 }))];
  account.call('report_stats', { match_number: session.matchNo, list }).catch(() => {}); // a próxima rodada manda de novo
});
bus.on('matchEnd', closeSoon); bus.on('net', (e) => { if (e.kind === 'host' && e.self && online.state.phase === 'end') closeSoon(); });
const account = createAccount();
const people = createProfiles(account); people.self = () => account.user?.id;
overlays.setPeople(people);
const lobby = createLobby({ account, people, onMatch: enterOnline, onLeave: closeOnline, gate: !new URLSearchParams(location.search).has('test') });
lobby.on('room', (r) => {
  if (!session || r.code !== session.code) return;
  if (r.phase !== 'match' || r.matchNo !== session.matchNo) { closeOnline(); return; }
  if (current === royale && r.owner !== session.owner) { closeOnline(); say(r.owner === account.user?.id ? 'O dono saiu e a partida acabou. Agora a sala é sua.' : 'O dono saiu e a partida acabou. Vocês voltaram para a sala.', 7); if (r.owner === account.user?.id) lobby.finish().catch(() => {}); return; }
  session.members = r.members; session.owner = r.owner; label(); if (royale.online) royale.room({ members: r.members, owner: r.owner });
  if (online.active) online.room({ members: r.members, owner: r.owner });
});
addEventListener('pagehide', () => { if (session) { online.transport?.close(); royale.transport?.close(); } }); // avisa na hora que saiu

// Aba escondida: o navegador para os quadros, mas a partida dos outros depende desta aba. Um relógio num Worker continua batendo.
let awake = null;
function keepAwake(on) {
  if (!on) { awake?.terminate(); awake = null; return; }
  if (awake || testing) return;
  try {
    const url = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'], { type: 'text/javascript' }));
    awake = new Worker(url); awake.onmessage = () => { const now = performance.now(); if (now - last > 90 || document.hidden) advance(now); }; URL.revokeObjectURL(url);
  } catch { /* sem Worker: joga enquanto a aba estiver na frente */ }
}

let quality = null, keysFor = '';
/** O Battle Royale tem as próprias teclas; nos outros modos valem as do jogo. */
function bindKeys(s) { const br = current === royale, k = (br ? 'br' : '') + JSON.stringify(br ? s.keysBR : s.keys); if (keysFor !== k) { keysFor = k; if (br) input.setKeys(s.keysBR, ACTIONS_BR); else input.setKeys(s.keys); } }
function applySettings(s) {
  input.setSensitivity(s.sens, s.sensY);
  bindKeys(s);
  input.setCrouchToggle(s.crouchToggle);
  weapons.setAutoReload(s.autoReload);
  weapons.setScopeToggle(s.scopeRifle, s.scopeToggle);
  player.setFov(s.fov);
  audio.setVolume(s.volume); audio.setAmbient?.(s.ambient); music.setVolume(s.volume, s.music);
  if (quality !== s.quality) {
    quality = s.quality;
    const q = CONFIG.quality[quality];
    renderer.shadowMap.enabled = q.shadows;
    world.setQuality(q); effects.setQuality(q); smoke.setQuality(q); characters.setQuality(q); view.setQuality(q); royale.setQuality(q);
    scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
    renderer.shadowMap.needsUpdate = true;
    resize();
  }
}

/** Online o jogo não para na pausa: ela só solta o mouse. */
const running = () => mode === 'playing' || (mode === 'paused' && (current === online || (current === royale && royale.online)));
function step(dt) {
  player.state.lefty = hud.settings.hand === 'canhoto'; // os outros veem a arma na mão esquerda
  if (running()) {
    player.update(dt);
    bots.update(dt); if (online.hosting && online.withBots) netBots.update(dt);
    characters.update(dt);
    if (mode === 'playing') overlays.update(dt);
    weapons.update(dt);
    grenades.update(dt);
    smoke.update(dt);
    glass.update(dt);
    drops.update(dt);
    match.update(dt);
    killcam.update(dt, match.active);
    match.watch(dt, killcam.on);
    view.update(dt);
    effects.update(dt);
    camera.rotation.x += effects.shake.x; camera.rotation.y += effects.shake.y; camera.rotation.z += effects.shake.roll;
  } else if (mode === 'menu') {
    menuTime += dt;
    const c = world.menuCamera;
    camera.position.copy(c.position);
    camera.lookAt(c.target.x + Math.sin(menuTime * 0.25) * 1.5, c.target.y, c.target.z);
    characters.update(dt);
  }
  camera.updateMatrixWorld();
  names.update(dt, mode === 'playing');
  audio.update(dt);
  hud.update(dt, weapons.state, player.state);
  if (running()) gearbar.update();
  if (session || wireText) showWire(dt);
  input.endFrame();
}

function render() {
  renderer.info.reset();
  if (mode !== 'menu') smoke.prepare();
  renderer.clear();
  renderer.render(scene, camera);
  if (mode !== 'menu' && (killcam.on ? !killcam.scoped : match.state.eyes.on ? !match.state.eyes.scoped : !weapons.state.scoped && player.state.alive !== false && !match.state.falling)) {
    renderer.clearDepth();
    // Canhoto: a cena da arma é espelhada só na hora de desenhar; animação e mãos continuam pensando como destro.
    const left = hud.settings.hand === 'canhoto';
    if (left) viewScene.scale.x = -1;
    renderer.render(viewScene, viewCamera);
    if (left) { viewScene.scale.x = 1; viewScene.updateMatrixWorld(true); }
  }
}

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1) * (CONFIG.quality[quality]?.pr ?? 1) );
  renderer.setSize(w, h, false);
  camera.aspect = viewCamera.aspect = w / h;
  camera.updateProjectionMatrix();
  viewCamera.updateProjectionMatrix();
}
addEventListener('resize', resize);
/** Entrou ou saiu do Baixo: reabre a página, já no menu inicial e fora de sala, para valer a escolha das bordas. */
function matchEdges() {
  const saved = savedQuality();
  if (testing || !saved || saved !== quality || (saved !== 'baixo') === smoothEdges) return;
  setTimeout(() => { if (mode === 'menu' && !session && !lobby.room && document.body.dataset.screen === 'home') location.reload(); }, 60);
}
document.addEventListener('screen', ({ detail }) => { if (detail.name === 'home') matchEdges(); });

// ?test: sem laço automático; os testes chamam __game.step(dt) e __game.render().
const testing = new URLSearchParams(location.search).has('test');
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const t0 = performance.now();
  if (mode !== 'paused' || running()) { advance(now); render(); } else last = now;
  hud.frame(now, performance.now() - t0);
}
/** Até `now`. Online, atraso grande vira vários passos, para o relógio da partida não ficar para trás. */
function advance(now) {
  let left = Math.min(Math.max(now - last, 0) / 1000, current === online || royale.online ? 1 : 0.05); last = now;
  do { const dt = Math.min(left, 0.05); step(dt); left -= dt; } while (left > 1e-6);
}
if (!testing) updater = createUpdater({ free: (first) => mode === 'menu' && !session && !lobby.room && ![...document.querySelectorAll('#menu input')].some((i) => i.value && (i === document.activeElement || i.type === 'password')) && (first || ['home', 'login'].includes(document.body.dataset.screen)) });
hud.start();
resize();
hud.setMode('menu');
overlays.start();
if (testing) {
  window.__game = { music, THREE, CONFIG, scene, camera, viewScene, viewCamera, bus, input, world, player, characters, effects, grenades, smoke, glass, gearbar, weapons, drops, match: botMatch, facade: match, online, netBots, lobby, account, enterOnline, createLocal, createRtc, createSfu, localSignal, bots, royale, overlays, killcam, view, audio, hud, renderer, step, render, play, pause, restart, exit, get mode() { return mode; } };
  step(0); render();
} else requestAnimationFrame(frame);
