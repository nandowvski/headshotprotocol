// node tools/view.shots.mjs [hip] [ads] [reload] [bolt] [misc] [aspect] [close] [side] : grava shots/view-*.png
import fs from 'node:fs'; import { openView } from './view-open.mjs';
const want = process.argv.slice(2), has = (k) => !want.length || want.includes(k);
const only = want.filter((k) => ['ak47', 'm4', 'parafal', 'awp'].includes(k));
const { page, close, errors } = await openView();
const guns = only.length ? only : ['ak47', 'm4', 'parafal', 'awp'];
const save = async (name) => {
  const url = await page.evaluate(() => T.renderer.domElement.toDataURL('image/png'));
  fs.writeFileSync(new URL(`../shots/view-${name}.png`, import.meta.url), Buffer.from(url.split(',')[1], 'base64'));
};
try {
  if (has('hip')) { await page.evaluate((g) => T.sheet(2, 2, 800, 450, (i) => (g[i] ? T.equip(g[i]) : false)), guns); await save('hip'); }
  if (has('ads')) { await page.evaluate((g) => T.sheet(2, 2, 800, 450, (i) => { if (!g[i]) return false; T.equip(g[i]); T.W.ads = 1; T.run(1); }), guns); await save('ads'); }
  if (has('reload')) for (const g of guns) { await page.evaluate((g) => { T.equip(g); T.sheet(4, 4, 400, 225, (i) => T.act('reload', (i + 1) / 17)); }, g); await save('reload-' + g); }
  if (has('bolt')) { await page.evaluate(() => { T.equip('awp'); T.sheet(4, 3, 400, 225, (i) => T.act('bolt', (i + 0.5) / 12)); }); await save('bolt'); }
  if (has('misc')) {
    await page.evaluate(() => T.sheet(4, 2, 400, 225, (i) => {
      const { P, W, bus } = T; T.equip('ak47');
      Object.assign(P, { running: false, speed: 0, crouch: 0, onGround: true }); P.velocity.set(0, 0, 0);
      const fire = (id) => { T.equip(id); if (i === 3) { W.ads = 1; T.run(0.5); } W.shotAge = 0; bus.emit('shot', { weapon: id }); T.step(1 / 60); };
      if (i === 0) { P.running = true; P.speed = 5.9; P.velocity.set(0, 0, -5.9); T.run(1); }
      if (i === 1) { P.crouch = 1; T.run(1); }
      if (i === 2 || i === 3) fire('ak47'); if (i === 4) fire('awp');
      if (i === 5) for (let k = 0; k < 8; k++) { W.shotAge = 0; bus.emit('shot', { weapon: 'ak47' }); T.run(0.1); }
      if (i === 6) { for (let k = 0; k < 10; k++) { P.yaw += 0.06; T.step(); } }
      if (i === 7) { P.velocity.x = 4.2; P.speed = 4.2; T.run(0.6); }
      if (i === 7) { P.velocity.x = 0; P.speed = 0; }
    })); await save('misc');
  }
  if (has('aspect')) for (const [n, w, h] of [['43', 800, 600], ['219', 1260, 540]]) { await page.evaluate(([w, h, g]) => T.sheet(1, 1, w, h, () => T.equip(g)), [w, h, guns[0]]); await save('aspect-' + n); }
  if (has('close')) { // modelo de perto, três quartos por cima, dos dois lados
    await page.evaluate((g) => {
      const { viewCamera: c } = T;
      T.sheet(2, 4, 960, 420, (i) => { const id = g[i >> 1]; if (!id) return false; T.equip(id); T.view.holder.position.set(0, 0, 0); T.view.holder.rotation.set(0, 0, 0); T.viewScene.updateMatrixWorld();
        const s = i % 2 ? 1 : -1; c.position.set(0.5 * s, 0.3, 0.12); c.lookAt(0, 0.05, -0.14); c.updateMatrixWorld(); });
      c.position.set(0, 0, 0); c.rotation.set(0, 0, 0);
    }, guns); await save('close');
  }
  if (has('side')) { // vista lateral dos modelos
    await page.evaluate((g) => {
      const { viewCamera: c } = T;
      T.sheet(2, 4, 960, 400, (i) => { const id = g[i >> 1]; if (!id) return false; T.equip(id); T.view.holder.position.set(0, 0, 0); T.view.holder.rotation.set(0, 0, 0); T.viewScene.updateMatrixWorld();
        const s = i % 2 ? -1 : 1; const h = T.view.models[id]; h.handR.visible = h.handL.visible = s > 0; c.position.set(1.02 * s, 0.24, -0.2); c.lookAt(0, 0.02, -0.2); c.updateMatrixWorld(); });
      c.position.set(0, 0, 0); c.rotation.set(0, 0, 0);
    }, guns); await save('side');
  }
  console.log('erros:', errors.length);
} finally { await close(); }
