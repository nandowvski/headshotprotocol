// Bancada da primeira pessoa: estados falsos de jogador e arma, controlados pelo teste.
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { createBus } from '../src/bus.js';
import { createView } from '../src/view/rig.js';
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, preserveDrawingBuffer: true });
renderer.autoClear = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping; // igual a main.js
const viewScene = new THREE.Scene(), viewCamera = new THREE.PerspectiveCamera(50, 1, 0.01, 6), camera = new THREE.PerspectiveCamera(58.7, 1, 0.05, 160);
camera.rotation.order = 'YXZ';
const bus = createBus();
const player = { state: { position: new THREE.Vector3(), velocity: new THREE.Vector3(), yaw: 0, pitch: 0, onGround: true, crouch: 0, running: false, speed: 0, stride: 0, landing: 0 } };
const weapons = { state: { id: 'ak47', action: 'idle', progress: 0, shotAge: 9, shotIndex: 0, ads: 0, scoped: false, mag: 30, reserve: 90 } };
const view = createView({ viewScene, viewCamera, camera, player, weapons, bus });
const W = weapons.state, P = player.state;
function size(w, h) { renderer.setSize(w, h, false); renderer.domElement.style.width = w + 'px'; camera.aspect = viewCamera.aspect = w / h; camera.updateProjectionMatrix(); viewCamera.updateProjectionMatrix(); }
function step(dt = 1 / 60) { W.shotAge += dt; camera.rotation.set(P.pitch, P.yaw, 0); camera.updateMatrixWorld(); view.update(dt); }
function run(s, dt = 1 / 60) { for (let i = Math.round(s / dt); i > 0; i--) step(dt); }
/** Desenha uma folha de contatos: cada quadro chama setup(i). */
function sheet(cols, rows, w, h, setup, bg = 0xa9b4b8) {
  size(w, h); renderer.setSize(cols * w, rows * h, false); renderer.domElement.style.width = cols * w + 'px';
  renderer.setClearColor(bg); renderer.setScissorTest(false); renderer.clear();
  for (let i = 0; i < cols * rows; i++) {
    if (setup(i) === false) continue;
    const x = (i % cols) * w, y = (rows - 1 - Math.floor(i / cols)) * h;
    renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.setScissorTest(true);
    renderer.clearDepth(); renderer.render(viewScene, viewCamera);
    if (!sheet.mark) continue; // risco vermelho no centro da tela
    renderer.setScissor(x + w / 2 - 4, y + h / 2, 9, 1); renderer.setClearColor(0xff0000); renderer.clear(); renderer.setClearColor(bg);
  }
  renderer.setScissorTest(false);
}
sheet.mark = true;
function equip(id) { Object.assign(W, { id, action: 'idle', progress: 0, shotAge: 9, ads: 0, scoped: false }); view.reset(); run(1.2); }
/** Percorre a ação com passo pequeno até o progresso pedido (molas assentadas). */
function act(action, progress) { W.action = action; W.progress = progress; run(0.5); }
window.T = { THREE, CONFIG, renderer, viewScene, viewCamera, camera, bus, player, weapons, view, W, P, size, step, run, sheet, equip, act };
