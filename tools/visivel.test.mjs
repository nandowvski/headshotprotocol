// node tools/visivel.test.mjs : tudo o que existe no Battle Royale aparece na tela. Fotografa cada baú com e sem o desenho dele, nas três qualidades, e conta itens e brilhos.
import { open } from './browser.mjs';
const { page, errors, close } = await open({ width: 480, height: 300 }); let fail = 0; const ok = (c, n, x = '') => { console.log(c ? 'ok   ' : 'FALHA', n, x); if (!c) fail++; };
await page.waitForFunction(() => window.__game);
await page.evaluate(() => { const g = __game; g.input.capture = async () => true; g.input.release = () => {}; localStorage.setItem('headshot-protocol-br-dicas', '1'); });
for (const level of ['baixo', 'medio', 'alto']) {
  const r = await page.evaluate(async (level) => {
    const g = __game, V = g.THREE.Vector3; document.querySelector(`input[name=quality][value=${level}]`).click(); await g.play('royale', 'big'); const tap = (k) => { g.input.simulate(k, true); g.step(1 / 60); g.input.simulate(k, false); }; tap('inspect'); let n = 0; while (g.royale.warming && n++ < 3000) g.step(1 / 60); for (let i = 0; i < 90; i++) g.step(1 / 60); tap('inspect'); n = 0; while (g.royale.mine && n++ < 4000) g.step(1 / 60);
    const S = g.royale.server, d = g.royale.visual.drawn, gl = g.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, shot = () => { g.renderer.clear(); g.renderer.render(g.scene, g.camera); const b = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
    const seen = (at, meshes) => { // melhor vista de um ponto livre em volta: quantos pixels mudam quando o objeto some
      let best = 0; for (let k = 0; k < 8 && best < 200; k++) for (const r of [1.5, 1]) { const p = new V(at.x + Math.cos(k * 0.785) * r, at.y + 0.05, at.z + Math.sin(k * 0.785) * r); if (!g.world.canStand(p)) continue; g.camera.position.set(p.x, at.y + 1.6, p.z); g.camera.lookAt(at.x, at.y + 0.25, at.z); g.camera.updateMatrixWorld(); const a = shot(); const was = meshes.map((m) => m.visible); for (const m of meshes) m.visible = false; const b = shot(); meshes.forEach((m, i) => { m.visible = was[i]; }); let c = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) c++; best = Math.max(best, c * 480 * 300 / (w * h)); }
      return best; };
    const lost = [], small = []; for (const c of S.chests) { const px = seen(c, d.chests); if (px < 200) lost.push([c.i, c.x.toFixed(0), c.y.toFixed(1), c.z.toFixed(0), px.toFixed(0)].join()); small.push(px); }
    S.actors.get('eu').shield = 99; S.time = 119.9; for (let i = 0; i < 30; i++) g.step(1 / 60); const pc = S.computer ? seen(S.computer, g.royale.visual.root.children.filter((o) => o.isGroup)) : 0; const all = g.royale.visual.drawn;
    return { chests: S.chests.length, lost, least: Math.min(...small), items: S.items.size, drawn: all.items, beams: all.beams, pc };
  }, level);
  ok(!r.lost.length, `${level}: todos os baús aparecem`, `${r.chests} baús, o menos visível ocupa ${r.least.toFixed(0)} pixels ${r.lost.join(' ')}`); ok(r.drawn === r.items && r.beams === r.items, `${level}: todos os itens e brilhos desenhados`, `${r.items} itens, ${r.drawn} desenhos, ${r.beams} brilhos`); ok(r.pc > 60, `${level}: o computador aparece`, `${r.pc.toFixed(0)} pixels`);
}
ok(!errors.length, 'console limpo', errors.join(' | ')); await close(); console.log(fail ? `${fail} FALHA(S)` : 'TUDO OK'); process.exit(fail ? 1 : 0);
