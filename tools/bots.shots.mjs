// Fotos da pose de mira dos bots e do contorno através da parede. Uso: node tools/bots.shots.mjs
import { open } from './browser.mjs'; import fs from 'node:fs';
const { page, close } = await open({ page: 'tools/characters.html', width: 1200, height: 700 });
await page.waitForFunction(() => window.ready);
const url = await page.evaluate(() => {
  const { THREE, make, renderer, camera } = T, W = 1200, H = 700, C = 4, R = 2; renderer.setScissorTest(true); renderer.shadowMap.enabled = false;
  const cases = [['idle', 0], ['idle', 0.6], ['idle', -0.6], ['crouch', 0], ['walk', 0, 1, 0], ['run', 0, 0, -1], ['run', 0, 0, 1, 1], ['wall', 0]];
  cases.forEach(([g, pitch, x = 0, z = 0, aim], i) => {
    const G = make([]); G.chars.load([{ team: 'ally', side: 'ct', name: 'x', position: new THREE.Vector3(), yaw: 0, brain: true }]);
    const c = G.chars.list[0]; G.chars.setXray(true);
    if (g === 'wall') { const m = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 0.1), new THREE.MeshBasicMaterial({ color: 0x776655 })); m.position.set(1, 0.55, -0.7); m.rotation.y = -0.9; G.scene.add(m); }
    for (let k = 0; k < 100; k++) { c.move.gait = g === 'wall' ? 'idle' : g; c.move.pitch = pitch; c.move.x = x; c.move.z = z; c.move.aim = aim; G.chars.update(1 / 60); }
    const p = c.position, a = i === 7 ? 0.9 : 0.95; camera.aspect = (W / C) / (H / R); camera.fov = 30; camera.updateProjectionMatrix();
    camera.position.set(p.x + Math.sin(a) * 4.6, 1.5, p.z - Math.cos(a) * 4.6); camera.lookAt(p.x, 0.95, p.z); camera.updateMatrixWorld();
    const vx = (i % C) * W / C, vy = H - H / R * (Math.floor(i / C) + 1); renderer.setViewport(vx, vy, W / C, H / R); renderer.setScissor(vx, vy, W / C, H / R); renderer.render(G.scene, camera);
  });
  return renderer.domElement.toDataURL('image/png');
});
fs.writeFileSync('shots/bots-pose.png', Buffer.from(url.split(',')[1], 'base64')); await close();
