// Figuras dos itens do Battle Royale: o modelo de verdade, fotografado uma vez num quadro à parte e copiado para a mochila e o HUD.
import * as THREE from 'three';

const N = 160, TURN = { kit: [0.5, -0.4, 0], avancada: [0.5, -0.4, 0], device: [0.4, -0.4, 0], vest: [1.12, 0.32, 0], helmet: [0.12, -0.62, 0], bandagem: [0.25, 0.5, 0], energetico: [0.18, 0.5, 0] };
export function createFigures(renderer, shapeOf) {
  const done = new Map(), wait = [], shots = N * 2; let kit = null, ready = false;
  function studio() {
    const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 20), key = new THREE.DirectionalLight(0xfff3e2, 3.1), rim = new THREE.DirectionalLight(0xa9d0ff, 1.7);
    key.position.set(-2, 4, 3.4); rim.position.set(3, 1.5, -2.5); scene.add(key, rim, new THREE.HemisphereLight(0xe9f2ff, 0x6b6258, 1.5)); cam.position.set(0, 2.6, 6); cam.lookAt(0, 0, 0);
    return { scene, cam, target: new THREE.WebGLRenderTarget(shots, shots, { samples: 4 }), box: new THREE.Box3(), v: new THREE.Vector3() };
  }
  function shoot(id) {
    kit ??= studio(); const { scene, cam, target, box, v } = kit, { geometry, material } = shapeOf(id), m = new THREE.Mesh(geometry, material), hold = new THREE.Group(), t = TURN[id] ?? TURN[id.split('_')[0]] ?? [0, -0.6, 0]; m.rotation.set(...t); hold.add(m); scene.add(hold);
    // centro e tamanho como a câmera vê
    cam.updateMatrixWorld(); m.updateMatrixWorld(true); box.makeEmpty(); const p = geometry.attributes.position, step = Math.max(1, Math.floor(p.count / 3000)); for (let i = 0; i < p.count; i += step) box.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).applyMatrix4(cam.matrixWorldInverse));
    const r = Math.max(box.max.x - box.min.x, box.max.y - box.min.y) / 2 * 1.06, x = (box.max.x + box.min.x) / 2, y = (box.max.y + box.min.y) / 2; cam.left = x - r; cam.right = x + r; cam.top = y + r; cam.bottom = y - r; cam.updateProjectionMatrix();
    const old = renderer.getRenderTarget(), color = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), px = new Uint8Array(shots * shots * 4);
    renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(target, 0, 0, shots, shots, px); renderer.setRenderTarget(old); renderer.setClearColor(color, alpha); scene.remove(hold);
    const big = document.createElement('canvas'), g = big.getContext('2d'); big.width = big.height = shots; const im = g.createImageData(shots, shots), d = im.data;
    for (let y2 = 0; y2 < shots; y2++) for (let x2 = 0; x2 < shots; x2++) { const a = ((shots - 1 - y2) * shots + x2) * 4, b = (y2 * shots + x2) * 4, w = px[a + 3] / 255; if (!w) continue; for (let k = 0; k < 3; k++) d[b + k] = 255 * Math.min(1, px[a + k] / 255 / w) ** (1 / 2.2); d[b + 3] = px[a + 3]; }
    g.putImageData(im, 0, 0); const c = document.createElement('canvas'); c.width = c.height = N; const q = c.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(big, 0, 0, N, N); return c;
  }
  const fill = (c, id) => { let s = done.get(id); if (!s) done.set(id, s = shoot(id)); c.getContext('2d').drawImage(s, 0, 0); };
  return {
    /** Canvas com a figura. Antes da primeira partida ela fica na fila: nada é desenhado no menu. */
    of(id) { const c = document.createElement('canvas'); c.width = c.height = N; c.className = 'fig'; if (ready) fill(c, id); else wait.push([c, id]); return c; },
    paint(ids) { ready = true; for (const id of ids) if (!done.has(id)) done.set(id, shoot(id)); for (const [c, id] of wait.splice(0)) fill(c, id); if (kit) { kit.target.dispose(); kit = null; } },
  };
}
