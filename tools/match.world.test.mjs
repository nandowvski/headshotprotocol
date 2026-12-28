// node tools/match.world.test.mjs : Destruição com mapa, personagens e bots de verdade, no navegador (liga aqui o que main.js ligar no jogo).
import { open } from './browser.mjs';
const { page, errors, close } = await open({ width: 960, height: 540 });
const shot = async (n) => { await page.evaluate(() => __game.render()); await page.screenshot({ path: `shots/match-${n}.png` }); };
try {
  await page.click('#toModes'); await page.click('#play'); // treino: liga o desenho da arma na mão
  await page.evaluate(async () => {
    for (let i = 0; i < 80 && __game.mode !== 'playing'; i++) await new Promise((r) => setTimeout(r, 50));
    const g = __game, { createDrops } = await import('/src/drops.js'), { createMatch } = await import('/src/match.js'), { createBots } = await import('/src/bots.js');
    const { scene, world, bus, player, weapons, characters, input, camera, grenades, effects } = g;
    if (!g.match) {
      g.drops = createDrops({ scene, world, bus }); weapons.setDrops(g.drops);
      g.match = createMatch({ bus, world, player, weapons, characters, drops: g.drops, input, camera, grenades });
      g.bots = createBots({ world, characters, player, match: g.match, bus, effects }); g.match.onLoad = () => g.bots.load(); bus.on('roundStart', () => g.bots.reset());
      g.tick = (dt) => { player.update(dt); g.bots.update(dt); characters.update(dt); weapons.update(dt); grenades.update(dt); g.drops.update(dt); g.match.update(dt); g.view.update(dt); effects.update(dt); camera.updateMatrixWorld(); g.hud.update(dt, weapons.state, player.state); input.endFrame(); };
    } else g.tick = (dt) => g.step(dt); // main.js já ligou tudo
        g.run = (s, dt = 1 / 60) => { for (let i = Math.round(s / dt); i > 0; i--) g.tick(dt); };
    g.log = []; for (const e of ['roundEnd', 'planted', 'defused', 'bombExplode', 'kill', 'matchEnd', 'sideSwap', 'bombPick', 'playerDeath', 'plantStop', 'defuseStop', 'explode']) bus.on(e, (d) => g.log.push([e, d.reason ?? d.site ?? '', d.position?.clone()]));
  });
  const a = await page.evaluate(() => { // granada da Base TR ao Bomb A
    const g = __game, { THREE } = g, M = g.CONFIG.modes.destruicao, out = [];
    const t0 = performance.now(); g.match.start('tr'); out.push(`start ${(performance.now() - t0).toFixed(0)} ms`); g.run(g.match.state.time + 0.1);
    const sites = g.world.info.sites, spawn = g.world.info.spawns.tr[0], from = new THREE.Vector3(), dir = new THREE.Vector3(), good = { A: [], B: [] };
    for (const s of ['A', 'B']) for (const p of g.world.info.spawns.tr) {
      from.set(p.x, 1.66, p.z); const yaw = Math.atan2(-(sites[s].x - p.x), -(sites[s].z - p.z));
      for (let deg = 20; deg <= 70; deg += 5) for (const off of [-0.04, 0, 0.04]) {
        const e = deg * Math.PI / 180, y = yaw + off; dir.set(-Math.sin(y) * Math.cos(e), Math.sin(e), -Math.cos(y) * Math.cos(e)); g.log.length = 0; g.grenades.reset(); g.player.state.velocity.set(0, 0, 0);
        g.grenades.throwOne('he', from, dir, 'long'); let t = 0; while (g.grenades.active && t < 8) { g.grenades.update(1 / 60); t += 1 / 60; }
        const at = g.log.find((l) => l[0] === 'explode')?.[2]; if (at && g.world.siteAt(at.x, at.z) === s) good[s].push(`${deg}° ${t.toFixed(1)}s`);
      }
    }
    out.push(`distância TR-A ${Math.hypot(sites.A.x - spawn.x, sites.A.z - spawn.z).toFixed(0)} m, TR-B ${Math.hypot(sites.B.x - spawn.x, sites.B.z - spawn.z).toFixed(0)} m; caem no A ${good.A.length} [${good.A.slice(0, 6)}], no B ${good.B.length} [${good.B.slice(0, 4)}]`);
    g.ok1 = good.A.length > 0; g.match.start('tr'); g.run(1); return [g.ok1, ...out];
  });
  console.log(a[0] ? 'ok   ' : 'FALHA', 'granada da Base TR cai no Bomb A:', a.slice(1).join(' | ')); if (!a[0]) process.exitCode = 1;
  await shot('freeze');
  await page.evaluate(() => { const g = __game, s = g.world.info.sites.A; g.run(g.match.state.time + 1); for (const c of g.characters.list) if (c.side === 'ct') c.position.set(-60, 0, -40); // longe: aqui só interessa plantar
    g.player.state.position.set(s.x, s.y, s.z); g.player.state.velocity.set(0, 0, 0); g.input.simulate('use', true); g.run(2.1); }); await shot('plantando');
  const p = await page.evaluate(() => { const g = __game; g.run(2.2); g.input.simulate('use', false); const r = [g.match.state.phase, g.match.state.bomb.site]; g.player.state.pitch = -1.05; g.weapons.select('glock'); g.run(0.1); g.weapons.drop(); g.run(1); while (g.drops.bomb.mesh.children[1].material.opacity < 0.5) g.run(1 / 60); return r; });
  console.log(p[0] === 'planted' && p[1] === 'A' ? 'ok   ' : 'FALHA', 'jogador planta no bomb A', p.join()); if (p[0] !== 'planted') process.exitCode = 1;
  await shot('plantada');
  for (const side of ['tr', 'ct']) {
    const r = await page.evaluate((side) => { // partida inteira só com bots; o jogador fica parado
      const g = __game, s = g.match.state, t0 = performance.now(), n = {}; g.log.length = 0; g.match.start(side); let frames = 0, seen = 0; const why = [];
      while (s.phase !== 'end' && performance.now() - t0 < 45000) { g.tick(1 / 30); frames++; if (s.watching) seen++; if (g.log.length) { for (const l of g.log) { n[l[0]] = (n[l[0]] || 0) + 1; if (l[0] === 'roundEnd') why.push(`${s.winner}:${l[1]}`); } g.log.length = 0; } }
      const bad = !Number.isFinite(g.camera.position.x) || g.characters.list.length !== 9; g.k = g.characters.list.map((c) => `${c.name} ${c.kills}/${c.deaths}`);
      return { ended: s.phase === 'end', bad, score: { ...s.score }, round: s.round, why, n, seen, us: ((performance.now() - t0) / frames * 1000).toFixed(0), min: (frames / 1800).toFixed(1), k: g.k };
    }, side);
    const ok = !r.bad && r.why.length >= 3; console.log(ok ? 'ok   ' : 'FALHA', `partida de bots (${side})`, JSON.stringify(r)); if (!ok) process.exitCode = 1;
  }
  await page.evaluate(() => { const g = __game; g.match.start('tr'); g.run(16); g.player.damage(100, { by: g.characters.list[5], weapon: 'ak47', part: 'head' }); g.run(2.5); }); await shot('assistindo');
  const s = await page.evaluate(() => { const g = __game; g.match.stop(); g.run(1); return [g.world.name, g.characters.list.length, g.weapons.state.id, g.player.state.alive, g.weapons.state.infinite, g.drops.items.filter((i) => i.live).length]; });
  console.log(s.join() === 'treino,' + s[1] + ',ak47,true,true,0' && s[1] > 0 ? 'ok   ' : 'FALHA', 'sair volta ao treino', s.join());
  await page.evaluate(() => { const g = __game; g.player.state.pitch = -0.5; for (let i = 0; i < 5; i++) { g.weapons.drop(); g.run(0.35); } g.run(1); }); await shot('soltas');
} finally { await close(); }
if (errors.length) { console.log('FALHA erros', errors.slice(0, 5)); process.exitCode = 1; }
