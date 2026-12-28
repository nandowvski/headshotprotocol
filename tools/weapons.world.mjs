// node tools/weapons.world.mjs : tiros, furos e poeira no mapa de verdade (src/world.js), sem os outros módulos.
import { open } from './browser.mjs';
import assert from 'node:assert/strict';
const { page, errors, close } = await open({ page: 'tools/weapons.html' });
try {
  await page.waitForFunction(() => window.T);
  const r = await page.evaluate(async () => {
    const { THREE, renderer, CONFIG } = T;
    const { createWorld } = await import('/src/world.js'), { createEffects } = await import('/src/effects.js'), { createWeapons } = await import('/src/weapons.js'), { createBus } = await import('/src/bus.js');
    const scene = new THREE.Scene(), bus = createBus(), camera = new THREE.PerspectiveCamera(59, innerWidth / innerHeight, 0.05, 160); camera.rotation.order = 'YXZ';
    renderer.shadowMap.enabled = true;
    const world = createWorld({ scene, renderer, bus }); world.setQuality(CONFIG.quality.medio);
    const effects = createEffects({ scene, camera, world, bus });
    effects.setMuzzleSource((o) => o.set(0.2, -0.16, -0.7).applyQuaternion(camera.quaternion).add(camera.position));
    const down = new Set(), press = new Set(), st = { position: camera.position, speed: 0, onGround: true, crouch: 0 };
    const weapons = createWeapons({ camera, world, characters: { raycast: () => false }, player: { state: st, setCategory() {}, setAds() {}, addRecoil() {} }, input: { isDown: (a) => down.has(a), pressed: (a) => press.has(a) }, bus });
    const n = { shot: 0, impact: 0, void: 0, badNormal: 0, surfaces: {} };
    bus.on('shot', (e) => { n.shot++; if (!e.hit) n.void++; });
    bus.on('impact', (e) => { n.impact++; n.surfaces[e.surface] = (n.surfaces[e.surface] || 0) + 1; if (Math.abs(e.normal.length() - 1) > 1e-3) n.badNormal++; });
    const s = world.spawn; camera.position.copy(s.position).y += 1.66;
    const step = () => { weapons.update(1 / 60); effects.update(1 / 60); press.clear(); };
    for (let k = 0; k < 20; k++) { weapons.reset(); down.add('fire'); press.add('fire'); for (let i = 0; i < 185; i++) { camera.rotation.set(Math.sin(i * 0.7 + k) * 0.35, i * 0.21 + k, 0); step(); } }
    down.clear(); for (let i = 0; i < 60; i++) step(); weapons.reset(); camera.rotation.set(-0.03, s.yaw, 0);
    for (let i = 0; i < 8; i++) { press.add('fire'); camera.rotation.y = s.yaw + (i - 4) * 0.06; for (let j = 0; j < 7; j++) step(); }
    press.add('fire'); step(); step(); camera.updateMatrixWorld(); renderer.info.reset(); renderer.render(scene, camera); n.calls = renderer.info.render.calls; return n;
  });
  await page.screenshot({ path: 'shots/weapons-mapa.png' }); console.log(JSON.stringify(r));
  assert.ok(r.shot > 500 && r.badNormal === 0 && r.shot === r.impact + r.void); assert.deepEqual(errors, []); console.log('TUDO CERTO');
} finally { await close(); }
