// node tools/view.shots.mjs [hip] [ads] [reload] [bolt] [misc] [aspect] [close] [side] [quality] [grenades] [throw] [world] : grava shots/view-*.png
import fs from 'node:fs'; import { openView } from './view-open.mjs';
const want = process.argv.slice(2), has = (k) => !want.length || want.includes(k);
const only = want.filter((k) => ['ak47', 'm4', 'parafal', 'awp', 'galil', 'sg553', 'aug', 'scout', 'mac10', 'mp8', 'glock', 'usp', 'fiveseven', 'r9', 'deagle'].includes(k)); // com nomes de armas, só elas; também [old]
const { page, close, errors } = await openView();
const NEW = ['galil', 'parafal', 'sg553', 'aug', 'mac10', 'mp8', 'scout', 'glock', 'usp', 'fiveseven'];
const guns = only.length ? only : ['ak47', 'm4', 'parafal', 'awp'];
const save = async (name) => {
  const url = await page.evaluate(() => T.renderer.domElement.toDataURL('image/png'));
  fs.writeFileSync(new URL(`../shots/view-${name}.png`, import.meta.url), Buffer.from(url.split(',')[1], 'base64'));
};
try {
  if (has('hip')) { await page.evaluate((g) => T.sheet(2, 2, 800, 450, (i) => (g[i] ? T.equip(g[i]) : false)), guns); await save('hip'); }
  if (has('ads')) { await page.evaluate((g) => T.sheet(2, 2, 800, 450, (i) => { if (!g[i]) return false; T.equip(g[i]); T.W.ads = 1; T.run(1); }), guns); await save('ads'); }
  if (has('reload')) for (const g of guns) { await page.evaluate((g) => { T.equip(g); T.sheet(4, 4, 400, 225, (i) => T.act('reload', (i + 1) / 17)); }, g); await save('reload-' + g); }
  if (has('bolt')) for (const id of ['awp', 'scout']) { await page.evaluate((id) => { T.equip(id); T.sheet(4, 3, 400, 225, (i) => T.act('bolt', (i + 0.5) / 12)); }, id); await save(id === 'awp' ? 'bolt' : 'bolt-' + id); }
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
  if (has('quality')) for (const [n, g] of [['', ['ak47', 'm4', 'awp']], ['2', ['deagle', 'butterfly', 'he']]]) { // linhas = arma, colunas = Baixo, Médio, Alto
    await page.evaluate((g) => { T.sheet(3, 3, 800, 450, (i) => { T.view.setQuality({ detail: i % 3 }); T.equip(g[Math.floor(i / 3)]); }); T.view.setQuality({ detail: 1 }); }, g); await save('quality' + n);
  }
  if (has('zoom')) { // detalhe ampliado dos três níveis
    await page.evaluate(() => { const { viewCamera: c } = T; T.sheet(1, 3, 1500, 560, (i) => { T.view.setQuality({ detail: i }); T.equip('ak47'); c.setViewOffset(1500, 560, 760, 280, 480, 280 * 0.64); }); c.clearViewOffset(); T.view.setQuality({ detail: 1 }); }); await save('zoom');
  }
  if (has('big')) for (const d of [0, 1, 2]) { await page.evaluate((d) => { T.view.setQuality({ detail: d }); T.sheet(1, 1, 1600, 900, () => T.equip('m4')); T.view.setQuality({ detail: 1 }); }, d); await save('big' + d); }
  if (has('grenades')) { await page.evaluate(() => { const { viewCamera: c } = T; T.view.setQuality({ detail: 2 });
    T.sheet(4, 2, 480, 400, (i) => { T.equip(i < 4 ? 'he' : 'flash'); if (i % 4 === 0) return; T.view.holder.position.set(0, 0, 0); T.view.holder.rotation.set(0, 0, 0); T.viewScene.updateMatrixWorld(); T.view.models[T.view.shown].handR.visible = i % 4 === 3;
      c.position.set(...[[0], [-0.2, 0.1, 0.18], [0.2, 0.06, -0.2], [-0.32, 0.1, 0.24]][i % 4]); c.lookAt(0, 0.005, 0); c.updateMatrixWorld(); });
    c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); for (const k of ['he', 'flash']) T.view.models[k].handR.visible = true; T.view.setQuality({ detail: 1 }); }); await save('grenades'); }
  if (has('throw')) for (const kind of ['long', 'short']) { // folha em tempo real: saque, pino, armada, arremesso
    await page.evaluate((kind) => { const c = T.CONFIG.weapons.he, { W } = T; T.equip('he'); W.throwKind = kind;
      const F = []; for (const [a, n] of [['equip', 4], ['pull', 7], ['hold', 1], ['throw', 8]]) for (let i = 0; i < n; i++) F.push([a, a === 'hold' ? 1 : (i + 0.5) / n]);
      const dur = { equip: c.equip, pull: c.pull, hold: 0.4, throw: c.throwTime }; let k = 0, t = 0;
      T.sheet(5, 4, 480, 270, (i) => { const [a, p] = F[i]; if (W.action !== a) { W.action = a; W.progress = 0; k = 0; }
        const n = Math.round((a === 'hold' ? dur.hold : p * dur[a] - k) * 240); for (let j = 0; j < n; j++) { k += 1 / 240; W.progress = a === 'hold' ? 1 : Math.min(1, k / dur[a]); T.step(1 / 240); } });
      W.throwKind = undefined; }, kind); await save('throw-' + kind); }
  if (has('world')) { await page.evaluate(async () => { const { worldModel } = await import('/src/view/grenades.js'); const { THREE } = T; const g = new THREE.Group(); T.equip('ak47');
      const sc = new THREE.Scene(), l = new THREE.DirectionalLight(0xfff0d8, 3); l.position.set(-2, 4, 3); sc.add(l, new THREE.HemisphereLight(0xdfe9f2, 0x9a8a70, 1.6), g);
      T.size(900, 400); T.renderer.setViewport(0, 0, 900, 400); T.renderer.setScissorTest(false); T.renderer.setClearColor(0xa9b4b8); T.renderer.clear();
      for (const [i, id] of ['he', 'flash', 'he', 'flash'].entries()) { const m = worldModel(id); m.position.x = i * 0.13 - 0.2; if (i > 1) m.rotation.set(0.5, 2.6, 0.9); g.add(m); }
      const c = new THREE.PerspectiveCamera(30, 900 / 400, 0.01, 10); c.position.set(0, 0.12, 0.55); c.lookAt(0, 0, 0); T.renderer.render(sc, c); }); await save('world'); }
  if (want.includes('look')) for (const g of guns) { await page.evaluate((g) => { T.equip(g); T.sheet(4, 2, 480, 270, (i) => T.act(i < 5 ? 'inspect' : 'equip', i < 5 ? (i + 1) / 6 : (i - 4) / 4)); }, g); await save('look-' + g); }
  if (want.includes('arsenal')) { // folha das armas novas: mão, mirando, os dois lados sem mãos
    const list = only.length ? only : NEW;
    await page.evaluate((g) => { const { viewCamera: c } = T; T.sheet.mark = false;
      T.sheet(4, g.length, 480, 270, (i) => { const id = g[i >> 2], k = i % 4; T.equip(id); const m = T.view.models[id]; m.handR.visible = m.handL.visible = true;
        c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.fov = 50;
        if (k === 1) { T.W.ads = 1; T.run(1); }
        if (k > 1) { T.view.holder.position.set(0, 0, 0); T.view.holder.rotation.set(0, 0, 0); m.handR.visible = m.handL.visible = false; T.viewScene.updateMatrixWorld();
          const small = T.CONFIG.weapons[id].category === 'pistol', s = k === 2 ? -1 : 1, z = small ? -0.06 : id === 'scout' ? -0.22 : T.CONFIG.weapons[id].category === 'smg' ? -0.02 : -0.18, d = small ? 0.36 : id === 'scout' ? 1.05 : T.CONFIG.weapons[id].category === 'smg' ? 0.62 : 0.95; c.position.set(d * s, small ? 0.06 : 0.16, z + (k === 3 ? 0 : 0.06)); c.lookAt(0, 0.03, z); }
        c.updateProjectionMatrix(); c.updateMatrixWorld(); });
      c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.updateMatrixWorld(); for (const id of g) T.view.models[id].handR.visible = T.view.models[id].handL.visible = true;
    }, list); await save('arsenal');
  }
  console.log('erros:', errors.length);
} finally { await close(); }
