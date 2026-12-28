import * as THREE from 'three';
import { CONFIG } from './config.js';
import { createBus } from './bus.js';
import { createInput } from './input.js';
import { createWorld } from './world.js';
import { createPlayer } from './player.js';
import { createCharacters } from './characters.js';
import { createEffects } from './effects.js';
import { createGrenades } from './grenades.js';
import { createWeapons } from './weapons.js';
import { createView } from './view/rig.js';
import { createAudio } from './audio.js';
import { createHud } from './hud.js';
import { createOverlays } from './overlays.js';

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false; // sombras do cenário: desenhadas só quando algo muda
renderer.toneMapping = THREE.ACESFilmicToneMapping; // cores de foto; o contorno de time usa toneMapped: false
renderer.toneMappingExposure = 1;
renderer.autoClear = false;
renderer.info.autoReset = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 160);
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
const grenades = createGrenades({ scene, camera, world, characters, player, effects, bus });
const weapons = createWeapons({ camera, world, characters, player, grenades, input, bus, infinite: CONFIG.training.infinite });
const view = createView({ viewScene, viewCamera, camera, player, weapons, bus });
effects.setMuzzleSource(view.muzzleWorld);
const audio = createAudio({ bus, camera });
const hud = createHud({ bus, camera, onPlay: play, onRestart: restart, onExit: exit, onSettings: applySettings });
const overlays = createOverlays({ bus, input, weapons, characters, settings: hud.settings, save: hud.save, drawIcon: (id, c) => view.drawIcon(renderer, id, c), openGear: () => hud.showScreen('gear') });

let mode = 'menu'; // menu | playing | paused
let menuTime = 0;
let entering = false;

async function play() {
  if (entering || mode === 'playing') return;
  entering = true;
  audio.unlock();
  hud.setNotice('Capturando o mouse...');
  const ok = await input.capture(); // tela cheia + captura do mouse, dentro do clique
  entering = false;
  hud.setNotice('');
  if (!ok) { hud.setNotice('O navegador não liberou o mouse. Espere um segundo e clique de novo no botão.'); return; }
  const fresh = mode === 'menu';
  if (fresh) resetGame();
  mode = 'playing';
  hud.setMode(mode);
  bus.emit('ui', { kind: fresh ? 'start' : 'resume' });
}
function pause() {
  if (mode !== 'playing') return;
  mode = 'paused';
  overlays.close(true);
  input.release();
  hud.setMode(mode);
  bus.emit('ui', { kind: 'pause' });
}
function resetGame() { input.standUp(); player.reset(); weapons.reset(); view.reset(); characters.reset(); grenades.reset(); effects.reset(); hud.reset(); overlays.reset(); }
function restart() { resetGame(); play(); }
function exit() { resetGame(); mode = 'menu'; input.exitFullscreen(); hud.setMode(mode); bus.emit('ui', { kind: 'menu' }); }
bus.on('releaseInput', pause); // Esc, perda do mouse ou da janela

let quality = null, keysFor = '';
function applySettings(s) {
  input.setSensitivity(s.sens);
  if (keysFor !== JSON.stringify(s.keys)) { keysFor = JSON.stringify(s.keys); input.setKeys(s.keys); }
  input.setCrouchToggle(s.crouchToggle);
  weapons.setAutoReload(s.autoReload);
  weapons.setScopeToggle(s.scopeToggle);
  player.setFov(s.fov);
  audio.setVolume(s.volume);
  if (quality !== s.quality) {
    quality = s.quality;
    const q = CONFIG.quality[quality];
    renderer.shadowMap.enabled = q.shadows;
    world.setQuality(q); effects.setQuality(q); characters.setQuality(q); view.setQuality(q);
    scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
    renderer.shadowMap.needsUpdate = true;
    resize();
  }
}

function step(dt) {
  if (mode === 'playing') {
    player.update(dt);
    characters.update(dt);
    overlays.update(dt);
    weapons.update(dt);
    grenades.update(dt);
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
  audio.update(dt);
  hud.update(dt, weapons.state, player.state);
  input.endFrame();
}

function render() {
  renderer.info.reset();
  renderer.clear();
  renderer.render(scene, camera);
  if (mode !== 'menu' && !weapons.state.scoped) { renderer.clearDepth(); renderer.render(viewScene, viewCamera); }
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

// ?test: sem laço automático; os testes chamam __game.step(dt) e __game.render().
const testing = new URLSearchParams(location.search).has('test');
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const t0 = performance.now();
  const dt = Math.min(Math.max(now - last, 0) / 1000, 0.05);
  last = now;
  if (mode !== 'paused') { step(dt); render(); }
  hud.frame(now, performance.now() - t0);
}
hud.start();
resize();
hud.setMode('menu');
overlays.start();
if (testing) {
  window.__game = { THREE, CONFIG, scene, camera, viewScene, viewCamera, bus, input, world, player, characters, effects, grenades, weapons, overlays, view, audio, hud, renderer, step, render, play, pause, restart, exit, get mode() { return mode; } };
  step(0); render();
} else requestAnimationFrame(frame);
