// node tools/deitar.test.mjs : deitar no Battle Royale. Câmera, rastejar, tiro deitado, parede atrás e volta.
import { open } from './browser.mjs';
const { page, errors, close } = await open({ width: 960, height: 540 }); let fail = 0; const ok = (c, n, x = '') => { console.log(c ? 'ok   ' : 'FALHA', n, x); if (!c) fail++; };
await page.waitForFunction(() => window.__game);
await page.evaluate(async () => {
  const g = __game; g.input.capture = async () => true; g.input.release = () => {}; await g.play('royale', 'big'); g.run = (s) => { const me = g.royale.server.actors.get('eu'); for (let i = 0; i < s * 60; i++) { me.hp = 100; me.shield = 9; g.step(1 / 60); } };
  g.press = (k) => { g.input.simulate(k, true); g.step(1 / 60); g.input.simulate(k, false); g.step(1 / 60); }; g.press('inspect'); let c = 0; while (g.royale.warming && c++ < 3000) g.step(1 / 60); g.run(1); g.press('inspect'); c = 0; while (g.royale.mine && c++ < 4000) g.step(1 / 60);
  g.go = (x, z, yaw = 0, y) => { const p = g.player.state; p.position.set(x, y ?? g.world.groundAt(x, z) + 0.02, z); p.velocity.set(0, 0, 0); p.yaw = yaw; p.pitch = 0; g.run(0.3); }; g.eye = () => g.camera.position.y - g.player.state.position.y;
  const r = g.world.info.regions.find((q) => q.id === 'fazenda'); g.field = [r.x + 4, r.z - 18];
});
let r = await page.evaluate(() => { const g = __game, p = g.player.state; g.go(...g.field); const up = g.eye(); g.press('prone'); g.run(0.6); const low = g.eye(), z = p.position.z; g.input.simulate('forward', true); g.run(1); g.input.simulate('forward', false); const far = z - p.position.z; g.run(0.3); return [up, low, far, p.prone]; });
ok(r[0] > 1.5 && r[1] > 0.35 && r[1] < 0.55 && r[3] === 1, 'Z deita e a câmera desce', r.map((v) => v.toFixed(2)).join(' ')); ok(r[2] > 0.5 && r[2] < 1.9, 'rasteja devagar', `${r[2].toFixed(2)} m em 1 s`);
r = await page.evaluate(() => { const g = __game, p = g.player.state; g.weapons.carry('m4', 'primary', 30); g.weapons.select('m4'); g.run(1.5); const n = g.weapons.ammo.m4.mag; g.input.simulate('fire', true); g.run(0.5); g.input.simulate('fire', false); g.run(0.3); const out = [n - g.weapons.ammo.m4.mag, p.prone]; g.press('jump'); g.run(0.8); out.push(p.prone, g.eye(), p.onGround); g.press('prone'); g.run(0.6); out.push(p.prone); g.press('prone'); g.run(0.8); out.push(p.prone); return out; });
ok(r[0] > 2 && r[1] === 1, 'atira deitado', `${r[0]} tiros`); ok(r[2] === 0 && r[3] > 1.5 && r[4], 'Espaço levanta'); ok(r[5] === 1 && r[6] === 0, 'Z de novo levanta');
// encostado em cada parede da ilha, de costas: o corpo escorrega e nunca fica com as pernas dentro dela
r = await page.evaluate(() => { const g = __game, p = g.player.state, V = g.THREE.Vector3, w = g.world, hit = { point: new V(), normal: new V() }; let n = 0, kept = 0, bad = 0, worst = 9, inside = 0;
  for (const [[x, z], W, D, deg] of w.info.foot.slice(0, 60)) { const a = deg * Math.PI / 180, dir = [Math.sin(a), Math.cos(a)], gx = x + Math.cos(a) * W * 0.32 + dir[0] * (D / 2 + 0.4), gz = z - Math.sin(a) * W * 0.32 + dir[1] * (D / 2 + 0.4), y = w.groundAt(gx, gz); if (y < 5 || !w.canStand(new V(gx, y + 0.05, gz))) continue;
    n++; g.go(gx, gz, a + Math.PI); p.yaw = Math.atan2(-dir[0], -dir[1]) + (n % 3 - 1) * 0.5 ; g.press('prone'); g.run(1.2); if (p.prone < 1) { kept++; continue; } const s = [Math.sin(p.yaw), Math.cos(p.yaw)]; const d = w.raycast(new V(p.position.x, p.position.y + 0.3, p.position.z), new V(s[0], 0, s[1]), 1.3, hit) && hit.normal.y < 0.6 ? hit.distance : 1.3; worst = Math.min(worst, d); if (d < 1.15) bad++; if (!w.canStand(p.position, 0.34, 1)) inside++; g.press('prone'); g.run(0.7); }
  return [n, kept, bad, worst, inside]; });
ok(r[0] > 20 && !r[2] && !r[4], 'de costas para a parede, as pernas não entram nela', `${r[0]} casas, ${r[1]} sem espaço, menor folga ${r[3].toFixed(2)} m`);
r = await page.evaluate(() => { const g = __game, p = g.player.state; g.go(...g.field); g.press('prone'); g.run(0.6); g.royale.server.actors.get('eu').hp = 1; const w = g.weapons.state.spread; g.press('bag'); g.run(0.2); g.press('bag'); g.run(0.2); return [p.prone, g.keys?.prone ?? '']; }); ok(r[0] === 1, 'mochila abre deitado');
ok(!errors.length, 'console limpo', errors.join(' | ')); await close(); console.log(fail ? `${fail} FALHA(S)` : 'TUDO OK'); process.exit(fail ? 1 : 0);
