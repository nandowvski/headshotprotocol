// node tools/morto.test.mjs [fotos]: granada de quem morreu não machuca (bots e Battle Royale) e C4 plantada pulsa no minimapa dos dois times.
import { open } from './browser.mjs';
const SHOTS = process.argv.includes('fotos'), { page, errors, close } = await open({ width: 1366, height: 768 });
let fail = 0; const ok = (c, n, x = '') => { console.log(c ? 'ok   ' : 'FALHA', n, x); if (!c) fail++; };
await page.waitForFunction(() => window.__game);
await page.evaluate(() => {
  const g = __game; g.input.capture = async () => true; g.input.release = () => {};
  /** Solta uma explosiva no pé de c; die: o dono morre com ela no ar. Devolve a vida que c perdeu. */
  window.nade = (c, die, life = () => c.health) => {
    const V = g.THREE.Vector3, at = c.position.clone().add(new V(0.5, 0.6, 0)), was = life(); let boom = 0; const off = g.bus.on('explode', () => boom++);
    g.grenades.reset(); g.grenades.throwOne('he', at, new V(0, -1, 0), 'short'); g.grenades.update(0.2);
    if (die) { g.player.state.alive = false; g.grenades.update(0.05); g.player.state.alive = true; } // já de volta quando estoura: continua sem machucar
    for (let i = 0; i < 400 && !boom; i++) g.grenades.update(1 / 60);
    off?.(); return { boom, lost: Math.round(was - life()) };
  };
});
try {
  for (const side of ['tr', 'ct']) {
    await page.evaluate(async (side) => { const g = __game; await g.play('destruicao', side, 'fabrica'); let n = 0; while (g.match.state.phase !== 'live' && n++ < 3000) g.step(1 / 60); g.bots.update = () => {}; }, side);
    if (side === 'tr') {
      const r = await page.evaluate(() => { const [a, b] = __game.characters.list.filter((c) => c.team === 'enemy' && c.alive); return [nade(a, true), nade(b, false)]; });
      ok(r[0].boom === 1 && r[0].lost === 0, 'bots: dono morto, a granada estoura e não machuca', JSON.stringify(r[0])); ok(r[1].boom === 1 && r[1].lost > 0, 'bots: dono vivo, machuca', JSON.stringify(r[1]));
    }
    const r = await page.evaluate(() => { const g = __game, b = g.match.state.bomb, p = g.player.state.position; b.state = 'planted'; b.position.set(p.x + 5, p.y, p.z + 3); b.left = 25; const cv = document.querySelector('#map'), red = () => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 225 && d[i + 1] < 90 && d[i + 2] < 80) n++; return n; }, v = []; g.characters.list.forEach((c) => { c.seen = false; }); for (let i = 0; i < 20; i++) { g.step(0.05); v.push(red()); } return { low: Math.min(...v), top: Math.max(...v), phase: g.match.state.side }; });
    ok(r.low > 8 && r.top > r.low * 1.3, `minimapa do ${side}: círculo vermelho pulsa`, JSON.stringify(r));
    if (SHOTS) { await page.evaluate(() => { __game.step(0.05); __game.render(); }); await page.locator('#map').screenshot({ path: `/tmp/c4-${side}.png` }); }
    await page.evaluate(() => { __game.pause(); __game.exit(); });
  }
  await page.evaluate(async () => { const g = __game; await g.play('royale', 'mini'); g.press = (k) => { g.input.simulate(k, true); g.step(1 / 60); g.input.simulate(k, false); g.step(1 / 60); }; g.press('inspect'); let c = 0; while (g.royale.warming && c++ < 3000) g.step(1 / 60); for (c = 0; c < 60; c++) g.step(1 / 60); g.press('inspect'); c = 0; while (g.royale.mine && c++ < 5000) { g.royale.server.actors.get('eu').shield = 9; g.step(1 / 60); } });
  const r = await page.evaluate(() => { const g = __game, s = g.royale.server, me = s.actors.get('eu'), q = g.world.info.regions.find((x) => x.id === 'fazenda'), x = q.x + 4, z = q.z - 18; me.shield = 0; const foe = g.characters.list.find((c) => c.team === 'enemy' && s.actors.get(c.id).state !== 'out'), f = s.actors.get(foe.id); foe.position.set(x, g.world.groundAt(x, z) + 0.02, z); f.pos.x = x; f.pos.z = z; const life = () => f.hp; const go = (die) => { f.state = 'play'; f.shield = 0; f.hp = 100; foe.alive = true; f.vest = null; me.state = 'play'; return nade(foe, die, life); }; return [go(true), go(false)]; });
  ok(r[0].boom === 1 && r[0].lost === 0, 'Battle Royale: dono morto não machuca', JSON.stringify(r[0])); ok(r[1].lost > 0, 'Battle Royale: dono vivo machuca', JSON.stringify(r[1]));
} catch (x) { ok(false, x.message); }
ok(!errors.length, 'sem erros', errors.join(' | ').slice(0, 300)); await close(); process.exit(fail ? 1 : 0);
