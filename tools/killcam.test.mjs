// node tools/killcam.test.mjs [fotos]: câmera da morte no jogo real, contra bots. Confere quem aparece, a mira de quem matou, pular e a volta ao normal.
import { open } from './browser.mjs'; import fs from 'node:fs';
const SHOTS = process.argv.includes('fotos'), { page, errors, close } = await open({ width: 1280, height: 720 });
let fail = 0; const ok = (c, n, x = '') => { console.log(c ? 'ok   ' : 'FALHA', n, x); if (!c) fail++; };
await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
await page.evaluate(() => {
  const g = __game; document.querySelector('#playBomb').click(); window.info = () => [g.mode, g.match.active, g.match.state.phase, g.player.state.alive, g.player.state.health];
  window.go = (s) => { for (let i = 0; i < s * 60; i++) g.step(1 / 60); };
  window.until = (f, s = 60) => { for (let i = 0; i < s * 60; i++) { if (f()) return true; g.step(1 / 60); } return false; };
  g.bus.on('playerDeath', (e) => { window.dead = { by: e.by?.name, weapon: e.weapon, obj: e.by }; });
  /** Fica na frente de um inimigo, longe o bastante para a cena ter graça, até morrer. */
  window.die = () => { window.dead = null; for (let k = 0; k < 60 && !dead; k++) { if (g.match.state.phase !== 'live' || !g.player.state.alive) { go(1); continue; }
    const f = g.characters.list.find((c) => c.team === 'enemy' && c.alive), p = g.player.state; let d = 11;
    for (; d > 2; d -= 0.5) { const x = f.position.x - Math.sin(f.yaw) * d, z = f.position.z - Math.cos(f.yaw) * d, v = new g.THREE.Vector3(x, f.position.y, z); if (g.world.canStand(v) && !g.world.raycast(new g.THREE.Vector3(x, f.position.y + 1.5, z), new g.THREE.Vector3(Math.sin(f.yaw), 0, Math.cos(f.yaw)), d - 0.4, { point: new g.THREE.Vector3(), normal: new g.THREE.Vector3() })) { p.position.copy(v); p.velocity.set(0, 0, 0); break; } }
    until(() => window.dead, 2.5); } return !!dead; };
});
await page.waitForFunction(() => __game.mode === 'playing', null, { timeout: 15000 });
const snap = async (name) => { if (!SHOTS) return; await page.evaluate(() => __game.render()); await page.screenshot({ path: `/tmp/killcam-${name}.png` }); };
try {
  for (let n = 0; n < 3; n++) {
    if (!n) console.log(await page.evaluate(() => { go(20); return info(); }));
    ok(await page.evaluate(() => die()), `morte ${n + 1}`, await page.evaluate(() => `${dead?.by} ${dead?.weapon}`));
    const r = await page.evaluate(() => { const g = __game, wait = until(() => g.killcam.on, 2); return { wait, same: g.killcam.killer === dead.obj, hud: document.querySelector('#hud').className, name: document.querySelector('#replayName').textContent, hidden: !g.characters.group.visible }; });
    ok(r.wait && r.same && r.name === await page.evaluate(() => dead.by) && /replay/.test(r.hud) && r.hidden, 'replay abre em quem matou', JSON.stringify(r)); await snap(`${n}-a`);
    const aim = await page.evaluate(() => { // ângulo entre a mira dele e o peito da vítima logo antes da morte; custo por quadro
      const g = __game, V = g.THREE.Vector3, me = g.scene.getObjectByName('replay').children[0].children[0].skeleton.bones[0], t0 = g.killcam.time; let best = 9, cost = 0, k = 0, at = [];
      while (g.killcam.on) { const a = performance.now(); g.step(1 / 60); cost += performance.now() - a; k++; const p = new V().setFromMatrixPosition(me.matrixWorld), d = p.sub(g.camera.position).normalize(), f = new V(0, 0, -1).applyQuaternion(g.camera.quaternion), ang = d.angleTo(f) * 57.3; at.push(ang); if (k === 95) window.mid = true; if (k === 98) break; }
      return { ang: Math.min(...at.slice(60)), first: at[0], cost: cost / k, k, onAt: g.killcam.on }; });
    ok(aim.ang < 12, 'a vítima está na mira dele', JSON.stringify(aim)); await snap(`${n}-b`);
    if (n === 1) { await page.evaluate(() => { go(0.1); __game.input.simulate('fire', true); __game.step(1 / 60); __game.input.simulate('fire', false); }); ok(!await page.evaluate(() => __game.killcam.on), 'clique pula'); }
    const end = await page.evaluate(() => { const g = __game, w = until(() => !g.killcam.on, 3); go(0.05); return { w, vis: g.characters.group.visible, hud: document.querySelector('#hud').className, puppets: g.scene.getObjectByName('replay').children.length, watching: g.match.state.watching?.name, allies: g.characters.list.filter((c) => c.team === 'ally' && c.alive).length }; });
    ok(end.w && end.vis && !/replay/.test(end.hud) && !end.puppets && (!!end.watching || !end.allies), 'volta e assiste ao aliado', JSON.stringify(end)); await snap(`${n}-c`);
    ok(await page.evaluate(() => until(() => __game.player.state.alive, 200) && !__game.killcam.on), 'renasce na rodada seguinte');
    await page.evaluate(() => { __game.step(1 / 60); go(0.6); }); await snap(`${n}-d`);
  }
} catch (e) { ok(false, e.message); }
ok(!errors.length, 'sem erros', errors.join(' | ').slice(0, 300)); await close(); process.exit(fail ? 1 : 0);
