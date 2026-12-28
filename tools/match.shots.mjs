// node tools/match.shots.mjs : folha da C4 na mão (saque, parada, plantio) e itens no chão. Saída em shots/match-*.png
import { openView } from './view-open.mjs';
const { page, close, errors } = await openView();
try {
  await page.evaluate(async () => {
    const { THREE, W, renderer, sheet, equip, step, run } = T;
    for (const d of [1]) T.view.setQuality({ detail: d });
    equip('c4'); W.mag = 1;
    const seq = [['equip', 0.3], ['idle', 0], ['inspect', 0.35], ['plant', 0.1], ['plant', 0.16], ['plant', 0.205], ['plant', 0.25], ['plant', 0.52], ['plant', 0.7], ['plant', 0.84], ['plant', 0.92], ['plant', 0.98]];
    sheet(4, 3, 480, 270, (i) => { const [a, p] = seq[i]; T.act(a, p); });
  });
  await page.setViewportSize({ width: 1920, height: 810 });
  await page.locator('#c').screenshot({ path: 'shots/match-c4.png' });
  await page.evaluate(async () => {
    const { THREE, renderer } = T, { worldItem } = await import('/src/view/world.js'), { worldBomb, lightColor } = await import('/src/view/bomb.js');
    const s = new THREE.Scene(); s.background = new THREE.Color(0x9aa0a0);
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.6); sun.position.set(-3, 5, 3); s.add(sun, new THREE.HemisphereLight(0xdfe9f2, 0x9a8a70, 1.6));
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 5), new THREE.MeshLambertMaterial({ color: 0x98958c })); floor.rotation.x = -Math.PI / 2; s.add(floor);
    ['ak47', 'm4', 'parafal', 'awp', 'r9', 'deagle', 'python', 'm9', 'karambit', 'butterfly', 'he', 'flash'].forEach((id, i) => { const w = worldItem(id), m = new THREE.Mesh(w.geometry, w.material); m.position.set(i < 4 ? -1.4 + i * 0.8 : -1.5 + (i - 4) * 0.42, w.half, i < 4 ? -0.6 : 0.55); m.rotation.y = i < 4 ? 0.3 : 0.6; s.add(m); });
    const b = worldBomb(); b.mesh.position.set(0, 0, 1.15); lightColor(b.light, 1); s.add(b.mesh);
    const c = new THREE.PerspectiveCamera(45, 16 / 9, 0.05, 30); c.position.set(0, 2.3, 2.6); c.lookAt(0, 0, 0.15);
    T.size(1280, 720); renderer.setScissorTest(false); renderer.setViewport(0, 0, 1280, 720); renderer.clear(); renderer.render(s, c);
  });
  await page.locator('#c').screenshot({ path: 'shots/match-chao.png' });
} finally { await close(); }
if (errors.length) process.exitCode = 1;
