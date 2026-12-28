// No jogo real (navegador): partida com jogador, armas e itens de verdade; confere erros, dano no jogador e tira fotos.
import { open } from './browser.mjs'; import fs from 'node:fs';
const { page, errors, close } = await open({ width: 1280, height: 720 });
await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
const r = await page.evaluate(async () => {
  const g = __game; let { match, bots, drops } = g;
  if (!match) {
    const [{ createDrops }, { createMatch }, { createBots }] = await Promise.all(['drops', 'match', 'bots'].map((n) => import(`/src/${n}.js`)));
    drops = createDrops({ scene: g.scene, world: g.world, bus: g.bus }); match = createMatch({ ...g, drops }); bots = createBots({ ...g, match });
    match.onLoad = bots.load; g.bus.on('roundStart', bots.reset); g.weapons.setDrops?.(drops);
  }
  Object.assign(window, { match, bots, drops, own: !g.match });
  const seen = { hurt: 0, shots: 0, died: 0, by: true, nan: 0 }; window.seen = seen;
  g.bus.on('playerHurt', (e) => { seen.hurt++; if (!e.by?.brain && !seen.other) seen.other = String(e.by); }); g.bus.on('playerDeath', () => seen.died++); g.bus.on('botShot', () => seen.shots++);
  match.start('ct'); g.hud.setMode?.('playing'); document.body.dataset.mode = 'playing';
  window.go = (s) => { for (let i = 0; i < s * 60; i++) { g.player.update(1 / 60); g.characters.update(1 / 60); bots.update(1 / 60); g.weapons.update(1 / 60); g.grenades.update(1 / 60); drops.update(1 / 60); match.update(1 / 60); g.effects.update(1 / 60); } g.camera.updateMatrixWorld(); };
  go(13); return { phase: match.state.phase, n: g.characters.list.length };
});
const shot = async (name, fn) => { const url = await page.evaluate((f) => { const g = __game; eval(f); g.camera.fov = 65; g.camera.updateProjectionMatrix(); g.camera.updateMatrixWorld(); g.renderer.clear(); g.renderer.render(g.scene, g.camera); return g.renderer.domElement.toDataURL('image/png'); }, fn); fs.writeFileSync(`shots/bots-${name}.png`, Buffer.from(url.split(',')[1], 'base64')); };
await shot('atraves', `const c = g.characters.list.find((c) => c.team === 'ally' && c.alive), p = c.position; g.camera.position.set(p.x + Math.sin(c.yaw) * 14, p.y + 7, p.z + Math.cos(c.yaw) * 14); g.camera.lookAt(p.x, p.y + 1, p.z);`);
await shot('ombro', `const c = g.characters.list.find((c) => c.team === 'ally' && c.alive), p = c.position; g.camera.position.set(p.x + Math.sin(c.yaw) * 2.2 + 0.5, p.y + 1.9, p.z + Math.cos(c.yaw) * 2.2); g.camera.lookAt(p.x - Math.sin(c.yaw) * 6, p.y + 1.4, p.z - Math.cos(c.yaw) * 6);`);
const e = await page.evaluate(() => { // jogador parado na frente de um inimigo: tem de apanhar e morrer
  const g = __game; for (let k = 0; k < 8 && !seen.died; k++) { const f = g.characters.list.find((c) => c.team === 'enemy' && c.alive); if (!f || match.state.phase === 'freeze') { go(3); continue; } const p = g.player.state.position; for (let d = 9; d > 2; d--) { p.set(f.position.x - Math.sin(f.yaw) * d, f.position.y + 0.05, f.position.z - Math.cos(f.yaw) * d); if (g.world.canStand(p, 0.36, 1.8)) break; } go(4); }
  go(100); return { ...seen, score: match.state.score, round: match.state.round };
});
console.log(JSON.stringify([r, e, errors])); const fail = errors.length || !e.shots || !e.hurt || !e.died; console.log(fail ? 'FALHA' : 'TUDO OK'); await close(); process.exit(fail ? 1 : 0);
