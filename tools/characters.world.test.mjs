// Personagens no jogo completo: rotas no mapa real, contato com o jogador real, tiros das armas e fotos.
import { open } from './browser.mjs';
const { page, errors, close } = await open();
let bad = 0; const ok = (c, n, i = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FALHA', n, i); };
await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
const routes = await page.evaluate(() => {
  const g = __game, L = g.characters.list, r = L.map((c) => ({ rota: !!c.route, n: 0, stuck: 0, clip: 0, drift: 0, slide: 0, maxStep: 0 })), w = L.map((c) => c.waypoint); let resp = 0, min = 9; g.bus.on('respawn', () => resp++);
  g.player.state.position.set(0, 50, 0);
  const last = L.map((c) => c.position.clone()), p = new g.THREE.Vector3();
  for (let i = 0; i < 180 * 60; i++) {
    g.characters.update(i % 600 < 300 ? 1 / 60 : 1 / 144);
    L.forEach((c, k) => { const q = r[k]; if (c.waypoint !== w[k]) { w[k] = c.waypoint; q.n++; } q.stuck = Math.max(q.stuck, c.stuck); q.maxStep = Math.max(q.maxStep, c.position.distanceTo(last[k])); last[k].copy(c.position); p.copy(c.position); p.y += 0.03; if (i % 7 === 0 && !g.world.canStand(p, 0.34, c.body.height - 0.1)) q.clip++; q.drift = Math.max(q.drift, c.position.distanceTo(c.home)); for (let j = 0; j < k; j++) min = Math.min(min, c.position.distanceTo(L[j].position)); });
  }
  return { r, resp, min };
});
for (const q of routes.r) ok(q.clip === 0 && q.maxStep < 0.16 && (q.rota ? q.n > 12 && q.stuck < 1.6 : q.drift < 0.02), q.rota ? 'rota no mapa real, 2 min' : 'parado fica no lugar', JSON.stringify(q));
ok(routes.resp === 0 && routes.min > 0.71, 'sem renascer sozinho, sem sobrepor', JSON.stringify([routes.resp, routes.min]));
const touch = await page.evaluate(() => {
  const g = __game, s = g.player.state, L = g.characters.list, out = []; g.characters.reset(); g.player.reset(); g.weapons.reset();
  for (const c of L) { // corre contra cada bot por 4 s
    g.player.reset(); g.characters.reset(); for (let i = 0; i < 30; i++) g.characters.update(1 / 60);
    let a0 = null; for (let k = 0; k < 16 && a0 === null; k++) { const a = k * 0.3927, p = c.position.clone(); let free = true; for (let d = 0.8; d <= 2.2; d += 0.2) { p.set(c.position.x + Math.sin(a) * d, c.position.y + 0.02, c.position.z + Math.cos(a) * d); free = free && g.world.canStand(p, 0.36, 1.8); } if (free) { a0 = a; s.position.copy(p); } }
    const c0 = c.position.clone(); let min = 9, far = 0, jump = 0, cam = g.camera.position.clone(), low = 0; s.velocity.set(0, 0, 0);
    g.input.simulate('forward', true);
    for (let i = 0; i < 480; i++) { s.yaw = Math.atan2(s.position.x - c.position.x, s.position.z - c.position.z); g.player.update(1 / 120); g.characters.update(1 / 120); g.input.endFrame(); const d = Math.hypot(s.position.x - c.position.x, s.position.z - c.position.z); min = Math.min(min, d); far = Math.max(far, c.position.distanceTo(c0)); if (d < 0.62) low++; if (i > 2) jump = Math.max(jump, g.camera.position.distanceTo(cam)); cam.copy(g.camera.position); }
    g.input.simulate('forward', false);
    out.push({ min: +min.toFixed(3), low, camStep: +jump.toFixed(3), moved: +far.toFixed(2), started: a0 !== null });
  }
  return out;
});
for (const t of touch) ok(t.min > 0.6 && t.moved > 0.15 && t.camStep < 0.12, 'jogador correndo contra o bot (dist. mín.; soma dos raios 0,72)', JSON.stringify(t));
// tiros pela câmera em alvo andando: cabeça mata; um palmo ao lado erra
const shots = await page.evaluate(() => {
  const g = __game, { THREE } = g, out = {}, r = { n: 0, head: 0, side: 0, kill: 0 }; g.characters.reset();
  const move = g.characters.list.filter((c) => c.route), o = new THREE.Vector3(), h = new THREE.Vector3(), d = new THREE.Vector3(), sd = new THREE.Vector3();
  for (let i = 0; i < 1500; i++) { g.characters.update(1 / 60); if (i % 5) continue; for (const c of move) { if (!c.alive) continue; h.set(0, 0.2, 0).applyMatrix4(c.rig.bones[2].matrixWorld); const a = i * 0.7; o.set(h.x + Math.sin(a) * 20, 1.66, h.z + Math.cos(a) * 20); d.copy(h).sub(o).normalize(); r.n++; if (g.characters.raycast(o, d, 60, out) && out.character === c && out.part === 'head') r.head++; else if (out.character && out.character !== c) { r.head++; r.blocked = (r.blocked || 0) + 1; } else (r.why ??= []).push(`${c.index}>${out.character?.index}:${out.part}`); sd.set(d.z, 0, -d.x).normalize(); d.copy(h).addScaledVector(sd, 0.42).sub(o).normalize(); if (!(g.characters.raycast(o, d, 60, out) && out.character === c)) r.side++; } }
  return r;
});
ok(shots.head === shots.n && shots.side === shots.n, 'cabeça em movimento acerta, um palmo ao lado erra', JSON.stringify(shots));
// corpo caído não atravessa parede
const fall = await page.evaluate(() => {
  const g = __game, { THREE } = g, out = { n: 0, bad: 0, heap: 0 }, a = new THREE.Vector3(), b = new THREE.Vector3(), o = { point: new THREE.Vector3(), normal: new THREE.Vector3() };
  for (let k = 0; k < 60; k++) {
    g.characters.reset(); for (let i = 0; i < 40 + k * 23; i++) g.characters.update(1 / 60);
    for (const c of g.characters.list) g.characters.damage(c, 100, { part: 'head', direction: new THREE.Vector3(Math.sin(k * 0.8), 0, Math.cos(k * 0.8)) });
    for (let i = 0; i < 90; i++) g.characters.update(1 / 60);
    for (const c of g.characters.list) { out.n++; a.copy(c.position).setY(c.position.y + 0.3); b.set(0, 0.2, 0).applyMatrix4(c.rig.bones[2].matrixWorld); b.sub(a); const l = b.length(); if (g.world.raycast(a, b.divideScalar(l), l - 0.05, o)) { out.bad++; (out.why ??= []).push([k, c.index, ...a.toArray().map((v) => +v.toFixed(2)), ...b.toArray().map((v) => +v.toFixed(2)), +o.distance.toFixed(2), +l.toFixed(2), o.surface]); } }
  }
  g.characters.reset(); return out;
});
ok(fall.bad === 0, 'corpo caído não atravessa parede', JSON.stringify(fall));
// fotos no jogo
await page.evaluate(() => { const g = __game; g.characters.reset(); g.player.state.position.set(0, 50, 0); document.body.dataset.mode = 'playing'; });
for (const [i, t] of [[0, 1], [1, 1], [2, 1], [3, 2.2], [4, 2.6], [5, 3.1]]) {
  const has = await page.evaluate(([i, t]) => { const g = __game, c = g.characters.list[i]; if (!c) return false; for (let k = 0; k < t * 60; k++) g.characters.update(1 / 60); let a = c.yaw + Math.PI + 0.5; const p = new g.THREE.Vector3(); for (let k = 0; k < 12; k++) { a += 0.5; p.set(c.position.x + Math.sin(a) * 4, 1.6, c.position.z + Math.cos(a) * 4); if (g.world.canStand(p, 0.3, 0.3)) break; } g.camera.position.copy(p); g.camera.fov = 45; g.camera.updateProjectionMatrix(); g.camera.lookAt(c.position.x, 0.95, c.position.z); g.camera.updateMatrixWorld(); g.renderer.clear(); g.renderer.render(g.scene, g.camera); return g.renderer.domElement.toDataURL(); }, [i, t]);
  if (has) (await import('node:fs')).writeFileSync(`shots/characters-map${i}.png`, Buffer.from(has.split(',')[1], 'base64'));
}
// explosão no mapa real: corpo jogado para todo lado nunca atravessa parede
const boom = await page.evaluate(() => {
  const g = __game, { THREE } = g, out = { n: 0, bad: 0, far: 0 }, a = new THREE.Vector3(), b = new THREE.Vector3(), o = { point: new THREE.Vector3(), normal: new THREE.Vector3() }, at = new Map();
  g.player.state.position.set(0, 50, 0);
  for (let k = 0; k < 48; k++) {
    g.characters.reset(); for (let i = 0; i < 40 + k * 23; i++) g.characters.update(1 / 60);
    for (const c of g.characters.list) { at.set(c, c.position.clone()); g.characters.damage(c, 100, { direction: new THREE.Vector3(Math.sin(k * 0.8), 0.2, Math.cos(k * 0.8)), distance: 1, blast: true, weapon: 'he' }); }
    for (let i = 0; i < 90; i++) g.characters.update(1 / 60);
    for (const c of g.characters.list) { out.n++; const p = at.get(c); out.far = Math.max(out.far, Math.hypot(c.position.x - p.x, c.position.z - p.z)); a.copy(p).setY(p.y + 0.9); b.copy(c.position).setY(c.position.y + 0.3).sub(a); let l = b.length(); const w1 = l > 0.1 && g.world.raycast(a, b.divideScalar(l), l, o); a.copy(c.position).setY(c.position.y + 0.3); b.set(0, 0.2, 0).applyMatrix4(c.rig.bones[2].matrixWorld).sub(a); l = b.length(); if (w1 || g.world.raycast(a, b.divideScalar(l), l - 0.05, o)) out.bad++; }
  }
  g.characters.reset(); return out;
});
ok(boom.bad === 0 && boom.far <= 1.55, 'explosão no mapa: não atravessa parede, até 1,5 m', JSON.stringify(boom));
// os três níveis no mapa, mesma vista
for (const [d, nome] of [[0, 'baixo'], [1, 'medio'], [2, 'alto']]) {
  const url = await page.evaluate((d) => { const g = __game; g.characters.reset(); g.characters.setQuality({ detail: d }); g.characters.update(1 / 60); const [c] = g.characters.list; let a = c.yaw + Math.PI + 0.1; const p = new g.THREE.Vector3(); for (let k = 0; k < 12; k++) { a += 0.5; p.set(c.position.x + Math.sin(a) * 3.2, 1.6, c.position.z + Math.cos(a) * 3.2); if (g.world.canStand(p, 0.3, 0.3)) break; } g.camera.position.copy(p); g.camera.fov = 40; g.camera.updateProjectionMatrix(); g.camera.lookAt(c.position.x, 1, c.position.z); g.camera.updateMatrixWorld(); g.renderer.clear(); g.renderer.render(g.scene, g.camera); return g.renderer.domElement.toDataURL(); }, d);
  (await import('node:fs')).writeFileSync(`shots/characters-map-${nome}.png`, Buffer.from(url.split(',')[1], 'base64'));
}
ok(errors.length === 0, 'console sem erros', errors.join('|').slice(0, 300));
await close(); console.log(bad ? `${bad} FALHAS` : 'TUDO OK'); process.exit(bad ? 1 : 0);
