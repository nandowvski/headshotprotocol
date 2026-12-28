// node tools/ceu.test.mjs : procura buraco preto no céu, de vários pontos de cada mapa, olhando em volta.
import { open } from './browser.mjs';
const { page, errors, close } = await open({ width: 480, height: 270 });
let fail = 0; await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
for (const map of ['treino', 'fabrica']) {
  const r = await page.evaluate((map) => {
    const g = __game, c = g.camera, gl = g.renderer.getContext(), V = g.THREE.Vector3; g.world.load(map); g.render();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4), b = g.world.bounds, out = []; let n = 0;
    const X = [b.minX, b.maxX], Z = [b.minZ, b.maxZ], m = (a, u) => a[0] + (a[1] - a[0]) * u;
    for (const [u, v] of [[0.06, 0.1], [0.06, 0.5], [0.06, 0.9], [0.5, 0.5], [0.94, 0.1], [0.94, 0.5], [0.94, 0.9]]) for (let k = 0; k < 12; k++) for (const pitch of [0.12, 0.6]) {
      c.fov = 90; c.updateProjectionMatrix(); c.position.set(m(X, u), 9, m(Z, v)); c.rotation.set(pitch, k * Math.PI / 6, 0); c.updateMatrixWorld();
      g.renderer.setRenderTarget(null); g.renderer.clear(); g.renderer.render(g.scene, c); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); n++;
      let black = 0; for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] === 0) black++;
      if (black > w * h * 0.002) out.push([Math.round(c.position.x), Math.round(c.position.z), k * 30, pitch, +(black / w / h * 100).toFixed(1)]);
    }
    return { n, out, size: [X, Z], ceu: g.scene.getObjectByName('ceu').visible };
  }, map);
  if (r.out.length || !r.ceu) fail++; console.log(r.out.length ? 'FALHA' : 'ok   ', map, `${r.out.length} de ${r.n} vistas com buraco preto`, JSON.stringify(r.size), 'céu', r.ceu, JSON.stringify(r.out.slice(0, 5)));
}
if (errors.length) fail++; await close(); process.exit(fail ? 1 : 0);
