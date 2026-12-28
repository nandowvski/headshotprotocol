// Smoke, 2 flashbangs, tecla 4 e quadro de equipamento. node tools/smoke.test.mjs [prints] [pasta]
import { open } from './browser.mjs'; import fs from 'node:fs';
const prints = process.argv[2] === 'prints', dir = process.argv[3] ?? '/tmp/smoke'; fs.mkdirSync(dir, { recursive: true });
const { page, errors, close } = await open(prints ? { width: 1280, height: 720 } : {});
let bad = 0; const ok = (c, m) => { console.log(c ? 'ok' : 'FALHOU', m); if (!c) bad++; };
await page.evaluate(() => {
  const g = __game, { THREE } = g; g.run = (s, dt = 1 / 60) => { for (let i = 0; i < s / dt; i++) g.step(dt); };
  g.go = async (kind) => { g.input.capture = async () => true; await g.play(kind, 'tr'); g.run(0.3); };
  g.stand = (x, y, z, tx, ty, tz) => { g.player.spawnAt({ x, y, z, yaw: Math.atan2(-(tx - x), -(tz - z)) }); g.player.state.pitch = Math.atan2(ty - (y + 1.6), Math.hypot(tx - x, tz - z)); };
  g.tap = (k) => { g.input.press?.(k); };
});
const shot = async (name) => { await page.evaluate(() => { __game.render(); __game.hud.frame(performance.now(), 5); }); await page.screenshot({ path: `${dir}/${name}.png` }); };
if (prints) {
  await page.evaluate(async () => { const g = __game; await g.go('treino'); g.bus.emit('smoke', { position: new g.THREE.Vector3(0, 0.06, 0) }); g.stand(0, 0, 13, 0, 1.4, 0); g.run(0.35); });
  await shot('1-crescendo'); await page.evaluate(() => __game.run(3)); await shot('2-cheia');
  await page.evaluate(() => { const g = __game, V = g.THREE.Vector3; for (const [x, y] of [[-1.2, 1.7], [0.4, 1.3], [1.3, 2]]) g.bus.emit('botShot', { weapon: 'ak47', origin: new V(0.2, 1.6, 12.8), end: new V(x * 2, y, -13), character: g.characters.list[0] }); g.run(0.15); });
  await shot('3-furos'); await page.evaluate(() => { const g = __game; g.run(1.6); g.bus.emit('explode', { position: new g.THREE.Vector3(0.5, 0.1, 0.5), surface: 'concrete' }); g.run(0.5); });
  await shot('4-explosiva'); await page.evaluate(() => __game.run(2.3)); await shot('5-voltando');
  await page.evaluate(() => { const g = __game; g.stand(0, 0, 2.5, 0, 1.4, -20); g.run(2.4); }); await shot('6-dentro');
}
if (!prints) {
  const r = await page.evaluate(async () => {
    const g = __game, V = g.THREE.Vector3, out = {}, W = g.weapons, I = g.input;
    await g.go('treino'); let key = ''; const pressed = I.pressed; I.pressed = (a) => a === key || pressed.call(I, a);
    const tap = (k) => { key = k; g.step(1 / 60); key = ''; g.run(0.1); return W.state.id; };
    out.cycle = [tap('slot4'), tap('slot4'), tap('slot4'), tap('slot4'), tap('slot7'), tap('slot5'), tap('slot1')];
    // visão: tampa, furo deixa ver, explosiva abre, volta, acaba
    const a = new V(0, 1.6, 9), b = new V(0, 1.5, -9), S = g.smoke; out.free = S.blocks(a, b);
    const t0 = performance.now(); g.bus.emit('smoke', { position: new V(0, 0.06, 0) }); g.run(2.5); out.fill = performance.now() - t0; out.cells = S.list[0].cells; out.reach = S.list[0].reach; out.full = S.blocks(a, b); out.beside = S.blocks(new V(7, 1.6, 9), new V(7, 1.5, -9));
    g.bus.emit('shot', { weapon: 'ak47', origin: a, end: b, hit: null }); g.run(0.2); out.hole = S.blocks(a, b); g.run(1.6); out.closed = S.blocks(a, b);
    g.bus.emit('explode', { position: new V(0, 0.1, 0), surface: 'concrete' }); g.run(0.6); out.blast = S.blocks(a, b); g.run(4); out.back = S.blocks(a, b); g.run(14); out.end = S.active;
    let n = performance.now(); g.bus.emit('smoke', { position: new V(0, 0.06, 0) }); g.run(2); n = performance.now(); for (let i = 0; i < 2000; i++) S.blocks(a, new V(3, 1.5, -9)); out.us = (performance.now() - n) / 2; S.reset();
    // arremesso de verdade
    tap('slot7'); let popped = null; g.bus.on('smoke', (e) => { popped = e.position.clone(); }); g.grenades.throwOne('smoke', new V(0, 1.6, 5), new V(0, 0.1, -1), 'short'); g.run(2); out.popped = !!popped && popped.y < 0.3; S.reset();
    out.ads = {}; for (const id of Object.keys(g.CONFIG.weapons)) if (g.CONFIG.weapons[id].kind === 'gun') { const down = I.isDown; W.setInventory({ [g.CONFIG.slots.primary.includes(id) ? 'primary' : 'pistol']: id }); g.run(1.2); W.setScopeToggle(false, false); key = 'alt'; I.isDown = (k) => k === 'alt'; g.step(1 / 60); key = ''; g.run(0.5); out.ads[id] = W.state.ads > 0.9; I.isDown = down; g.run(0.5); }
    // partida: 2 flashbangs, 1 de cada das outras
    await g.exit(); await g.play('destruicao', 'tr'); g.run(0.2); g.match.state.money = 16000; const buy = (id) => W.buy(id);
    out.buy = [buy('flash'), buy('flash'), buy('flash'), buy('smoke'), buy('smoke'), buy('he'), buy('he')]; out.counts = W.counts(); out.left = g.match.state.money;
    g.run(0.6); out.bar = [...document.querySelectorAll('#gearbar p')].filter((e) => !e.hidden).map((e) => e.textContent); W.select('flash'); g.run(0.6); W.drop(); out.after = [W.counts().flash, W.state.id];
    return out;
  });
  console.log(JSON.stringify(r));
  ok(r.cycle.join() === 'he,flash,smoke,he,smoke,flash,ak47', `tecla 4 troca: ${r.cycle}`);
  ok(!r.free && r.full && !r.beside, 'fumaça tampa a visão só de quem está atrás'); ok(!r.hole && r.closed, 'tiro abre o furo e ele fecha'); ok(!r.blast && r.back, 'explosiva abre e a fumaça volta'); ok(r.end === 0, 'acaba sozinha');
  ok(r.reach > 3 && r.reach < 4.5, `raio ${r.reach.toFixed(1)} m, ${r.cells} células`); ok(r.us < 40, `${r.us.toFixed(1)} µs por pergunta de visão`); ok(r.popped, 'arremesso vira fumaça no chão');
  ok(Object.keys(r.ads).filter((k) => r.ads[k]).sort().join() === 'aug,awp,galil,parafal,scout,sg553', `botão direito mira: ${Object.keys(r.ads).filter((k) => r.ads[k])}`);
  ok(r.buy.join() === 'true,true,false,true,false,true,false' && r.counts.flash === 2 && r.left === 16000 - 1500, `compra: ${r.buy} sobra ${r.left}`); ok(r.after[0] === 1 && r.after[1] === 'flash', 'G larga uma flashbang só'); 
}
console.log(errors.length ? errors.join('\n').slice(0, 1500) : 'sem erros'); await close(); process.exit(bad || errors.length ? 1 : 0);
