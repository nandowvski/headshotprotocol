// Folhas de contato: poses paradas, sequências de movimento e quedas. Uso: node tools/characters.shots.mjs [nome...]
import { open } from './browser.mjs';
const only = process.argv.slice(2);
const { page, errors, close } = await open({ page: 'tools/characters.html', width: 1500, height: 900 });
await page.waitForFunction(() => window.ready);
const L = 400;
const sheets = {
  // [descrição, bots, quadro -> tempo, ângulos]
  still: { cols: 5, rows: 2, bots: [{ position: [0, 0, 0] }, { position: [2, 0, 0], team: 'ally' }], cells: [[0, 0.5], [0, 1.57], [0, -1.57], [0, 3.6], [0, 0], [1, 0.5], [1, 1.57], [1, -1.57], [1, 3.6], [1, -0.6]].map(([w, a]) => ({ t: 1, who: w, a })), dist: 4.2 },
  face: { cols: 3, rows: 2, bots: [{ position: [0, 0, 0] }, { position: [2, 0, 0], team: 'ally' }], cells: [[0, 0], [0, 0.6], [0, -1.5], [1, 0], [1, 0.6], [1, 2.6]].map(([w, a]) => ({ t: 1, who: w, a, y: 1.45 })), dist: 1.7 },
};
for (const g of ['walk', 'run', 'crouch', 'jump']) sheets[g] = { cols: 6, rows: 3, bots: [{ position: [0, 0, 0], route: [{ x: 0, z: -L, gait: g }] }], cells: Array.from({ length: 18 }, (_, i) => ({ t: g === 'jump' ? 2 + (i % 6) * 0.13 + 0 : 2 + (i % 6) * (g === 'run' ? 0.085 : g === 'crouch' ? 0.13 : 0.11), who: 0, a: [1.57, 0.6, 3.14][Math.floor(i / 6)] })), dist: 4.6, short: g === 'jump' };
sheets.start = { cols: 6, rows: 3, bots: [{ position: [0, 0, 0], yaw: 0, route: [{ x: 0, z: -7, gait: 'run' }, { x: -7, z: -7, gait: 'run' }, { x: -7, z: 0, gait: 'run' }] }], cells: Array.from({ length: 18 }, (_, i) => ({ t: i < 6 ? i * 0.09 : 1.2 + (i - 6) * 0.1, who: 0, a: i < 6 ? 1.57 : 0, abs: true })), dist: 4.6 };
for (const [n, d] of [['deathback', [0, 0, 1]], ['deathfront', [0, 0, -1]], ['deathside', [1, 0, 0.2]]]) sheets[n] = { cols: 6, rows: 2, bots: [{ position: [0, 0, 0] }], kill: d, cells: Array.from({ length: 12 }, (_, i) => ({ t: 0.5 + [0.05, 0.2, 0.35, 0.5, 0.7, 1.4][i % 6], who: 0, a: i < 6 ? (d[0] ? 0 : 1.57) : (d[0] ? 1.2 : 0.4), y: 0.6 })), dist: 8 };
sheets.runkill = { cols: 6, rows: 1, bots: [{ position: [0, 0, 0], route: [{ x: 0, z: -L, gait: 'run' }] }], kill: [1, 0, 0], killAt: 2, cells: Array.from({ length: 6 }, (_, i) => ({ t: 2 + [0.05, 0.2, 0.35, 0.5, 0.7, 1.4][i], who: 0, a: 1.2, y: 0.6 })), dist: 8 };
sheets.fallen = { cols: 4, rows: 2, bots: [{ position: [0, 0, 0] }], cells: [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0]].flatMap((d) => [0.4, 1.9].map((a, j) => ({ t: 2.5, who: 0, a, y: 0.1, kill: d, j }))).sort((a, b) => a.j - b.j), dist: 6 };
sheets.ramp = { cols: 6, rows: 1, bots: [{ position: [-3, 0, 0], yaw: -1.57, route: [{ x: 30, z: 0, gait: 'walk' }] }], extra: { slope: 0.35 }, cells: Array.from({ length: 6 }, (_, i) => ({ t: 1.6 + i * 0.35, who: 0, a: 3.14, abs: true, floorOff: true })), dist: 7 };
// Níveis de qualidade lado a lado: linhas = Baixo, Médio, Alto
sheets.quality = { cols: 5, rows: 3, bots: [{ position: [0, 0, 0] }, { position: [3, 0, 0], team: 'ally' }], cells: [0, 1, 2].flatMap((q) => [[0, 0.5], [0, 3.6], [1, 0.5], [1, -1.2]].map(([w, a]) => ({ t: 1, who: w, a, q })).concat({ t: 1, who: 0, a: 0.4, y: 1.35, q, dist: 2 })), dist: 4 };
sheets.detail = { cols: 3, rows: 2, bots: [{ position: [0, 0, 0] }, { position: [3, 0, 0], team: 'ally' }], cells: [0, 1].flatMap((w) => [0, 1, 2].map((q) => ({ t: 1, who: w, a: 0.35, y: 1.3, q }))), dist: 1.9 };
sheets.alto = { cols: 3, rows: 1, bots: [{ position: [0, 0, 0] }, { position: [3, 0, 0], team: 'ally' }], cells: [[0, 0.35], [1, 0.5], [0, 2.6]].map(([w, a]) => ({ t: 1, who: w, a, y: 1.1, q: 2 })), dist: 2.3 };
sheets.blind = { cols: 6, rows: 3, bots: [{ position: [0, 0, 0], team: 'ally' }], blind: 2, cells: Array.from({ length: 18 }, (_, i) => ({ t: 0.5 + [0.08, 0.2, 0.5, 1.4, 1.85, 2.4][i % 6], who: 0, a: [0, 1.0, -1.0][Math.floor(i / 6)], y: 1 })), dist: 4 };
sheets.blast = { cols: 6, rows: 2, bots: [{ position: [0, 0, 0] }], kill: [0, 0, 1], blast: true, cells: Array.from({ length: 12 }, (_, i) => ({ t: 0.5 + [0.05, 0.15, 0.25, 0.4, 0.6, 1.4][i % 6], who: 0, a: i < 6 ? 1.57 : 0.6, y: 0.6 })), dist: 9 };
sheets.blastlive = { cols: 6, rows: 1, bots: [{ position: [0, 0, 0] }], kill: [0, 0, 1], blast: true, amount: 60, cells: Array.from({ length: 6 }, (_, i) => ({ t: 0.5 + [0.04, 0.08, 0.14, 0.22, 0.35, 0.8][i], who: 0, a: 1.57 })), dist: 4.2 };
const ARMS = ['ak47', 'mac10', 'awp', 'glock', 'm9', 'he', 'c4', null];
for (const [n, aim] of [['armas', 0], ['armasmira', 1]]) sheets[n] = { cols: 8, rows: 2, aim, bots: [{ position: [0, 0, 0] }, { position: [3, 0, 0], team: 'ally' }], cells: [0.6, -1.57].flatMap((a, j) => ARMS.map((arm) => ({ t: 1, who: j, a, arm }))), dist: 4 };
for (const [name, s] of Object.entries(sheets)) {
  if (only.length && !only.includes(name)) continue;
  await page.evaluate((s) => {
    const { THREE, renderer, make, camera } = T, W = innerWidth, H = innerHeight, cw = W / s.cols, ch = H / s.rows;
    if (s.short) s.bots[0].route = [{ x: 0, z: -17, gait: 'jump' }, { x: 0, z: -200, gait: 'run' }];
    const order = s.cells.map((c, i) => ({ ...c, i })).sort((a, b) => a.t - b.t);
    let G = make(s.bots, s.extra), t = 0, killed = false; const dt = 1 / 240;
    if (s.extra?.slope) { const m = new THREE.Mesh(new THREE.PlaneGeometry(40, 8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x98855f })); m.rotation.z = Math.atan(s.extra.slope); m.position.set(20 * Math.cos(m.rotation.z), 20 * Math.sin(m.rotation.z) - 0.002, 0); G.scene.add(m); }
    renderer.setScissorTest(true); renderer.autoClear = true;
    for (const c of order) {
      if (c.kill) { G = make(s.bots); t = 0; killed = false; s.kill = c.kill; }
      while (t < c.t - 1e-6) { if (s.kill && !killed && t >= (s.killAt ?? 0.5) - 1e-6) { killed = true; G.chars.damage(G.chars.list[0], s.amount ?? 100, { part: 'head', direction: new THREE.Vector3(...s.kill), blast: s.blast, distance: 1 }); } if (s.blind && !killed && t >= 0.5) { killed = true; G.chars.blind(G.chars.list[0], s.blind); } G.chars.update(dt); t += dt; }
      if (c.arm !== undefined) { const o = G.chars.list[c.who]; o.shown = o.weapon = c.arm; o.rig.setWeapon(c.arm); o.drive.aim = s.aim; for (let k = 0; k < 120; k++) o.rig.update(1 / 60, o.drive); }
      G.chars.setQuality({ detail: c.q ?? 1 }); const dist = c.dist ?? s.dist, ch0 = G.chars.list[c.who], p = ch0.position, a = c.abs ? c.a : ch0.yaw + Math.PI + c.a, y = c.y ?? 0.92;
      camera.aspect = cw / ch; camera.fov = 30; camera.updateProjectionMatrix();
      camera.position.set(p.x + Math.sin(a) * dist, y + p.y + (c.kill ? 1.8 : 0.3), p.z + Math.cos(a) * dist); camera.lookAt(p.x, y + p.y, p.z);
      const col = c.i % s.cols, row = Math.floor(c.i / s.cols);
      G.chars.list.forEach((o, i) => { o.rig.root.visible = i === c.who; });
      renderer.setViewport(col * cw, H - (row + 1) * ch, cw, ch); renderer.setScissor(col * cw, H - (row + 1) * ch, cw, ch);
      renderer.render(G.scene, camera);
      G.chars.list.forEach((o) => { o.rig.root.visible = true; });
    }
  }, s);
  await page.screenshot({ path: `shots/characters-${name}.png` });
}
console.log('erros', errors);
await close();
