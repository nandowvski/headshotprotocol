// node tools/player.world.test.mjs   -> jogador no mapa de verdade + pausa/continuar com captura real, no jogo completo
import { open } from './browser.mjs';
const { page, errors, close } = await open();
let fails = 0; const ok = (c, n, i = '') => { if (!c) fails++; console.log(`${c ? 'ok  ' : 'FALHA'} ${n} ${i}`); };
try {
  await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
  await page.click('#toModes'); await page.click('#play'); await page.waitForFunction(() => __game.mode === 'playing', null, { timeout: 6000 });
  const r = await page.evaluate(() => {
    const g = window.__game, { player, world, input, CONFIG } = g, s = player.state, out = {}, V = g.THREE.Vector3; player.setBodies([]);
    const step = (f) => { player.update(1 / f); input.endFrame(); }, all = ['forward', 'back', 'left', 'right', 'jump', 'crouch', 'walk'], off = () => all.forEach((a) => input.simulate(a, false));
    // caixas em que dá para subir: 4 lados, 4 taxas de quadros
    const crates = world.colliders.filter((c) => { const w = c.max.x - c.min.x, d = c.max.z - c.min.z; return c.min.y < 0.05 && c.max.y > 0.45 && c.max.y <= 1.02 && w > 0.7 && d > 0.7 && w < 4 && d < 4; });
    let tries = 0, good = 0; const bad = [];
    for (const c of crates) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const cx = (c.min.x + c.max.x) / 2, cz = (c.min.z + c.max.z) / 2, half = dx ? (c.max.x - c.min.x) / 2 : (c.max.z - c.min.z) / 2, top = c.max.y;
      const at = (d, y) => new V(cx - dx * (half + d), y, cz - dz * (half + d)); let clear = world.canStand(new V(cx, top + 0.02, cz), 0.36, 2.2);
      for (let d = 0.4; d <= 3; d += 0.2) clear = clear && world.canStand(at(d, 0.02), 0.36, 3); if (!clear) continue;
      for (const f of [30, 60, 144, 240]) { tries++; player.reset(); s.position.copy(at(2.9, 0)); s.yaw = Math.atan2(-dx, -dz); off(); input.simulate('forward', true); if (f !== 60) input.simulate('sprint', true); let on = false;
        for (let i = 0; i < 2.5 * f && !on; i++) { const gap = (cx - s.position.x) * dx + (cz - s.position.z) * dz - half; input.simulate('jump', gap < 1.5); step(f); const y = s.position.y, now = (cx - s.position.x) * dx + (cz - s.position.z) * dz - half; on = (s.onGround && y > top - 0.02) || (now < -0.4 && y >= top - 0.02); } if (on) good++; else bad.push([cx.toFixed(1), cz.toFixed(1), top.toFixed(2), dx, dz, f].join(',')); }
    }
    Object.assign(out, { crates: crates.length, tries, good, bad: bad.slice(0, 8) });
    // De caixa em caixa (0,5 → 1,0 → 1,5 m): com um pulo por caixa sem parar, e parado no meio de cada uma
    const z = 12.75, hop = {}, still = {}, mids = [[-20.45, 0.5], [-18.15, 1], [-15.65, 1.5]];
    for (const cat of ['knife', 'pistol', 'rifle', 'sniper', 'grenade']) {
      let good2 = 0, n2 = 0, good3 = 0, n3 = 0;
      const chain = (f, gap) => { player.reset(); player.setCategory(cat); off(); s.position.set(-24.5, 0, z); s.yaw = -Math.PI / 2; for (let i = 0; i < f * 0.5; i++) step(f); input.simulate('forward', true); let best = 0, wait = false;
        for (let i = 0; i < 4 * f; i++) { const y = s.position.y, first = y < 0.01 && -21 - s.position.x - 0.36 < gap; input.simulate('jump', s.onGround && !wait && (first || y > 0.4)); wait = s.onGround && !wait && (first || y > 0.4); step(f); if (s.onGround) { best = Math.max(best, s.position.y); if (y > 0.4 && s.position.y < 0.01) break; } if (best > 1.45) break; } return best > 1.45; };
      for (const f of [60, 144]) for (let gap = 0.2; gap < 2; gap += 0.1) { n2++; if (chain(f, gap)) good2++; }
      for (const f of [60, 144]) for (const k of [0, 1]) for (const from of [-0.3, 0, 0.3]) { n3++; player.reset(); player.setCategory(cat); off(); s.position.set(mids[k][0] + from, mids[k][1], z); s.yaw = -Math.PI / 2; for (let i = 0; i < f * 0.5; i++) step(f); input.simulate('forward', true); input.simulate('jump', true); for (let i = 0; i < f * 0.7; i++) step(f); if (s.position.y > mids[k + 1][1] - 0.01 && s.onGround) good3++; }
      hop[cat] = `${good2}/${n2}`; still[cat] = `${good3}/${n3}`;
    }
    Object.assign(out, { hop, still });
    // passeio aleatório no mapa
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; let broken = 0, jerk = 0, flick = 0, air = 0, prevG = true, reset = 0; player.reset(); off(); let py = g.camera.position.y; const spawn = world.spawn.position;
    for (let i = 0; i < 60000; i++) { const f = [30, 60, 144, 240][(i / 500 | 0) % 4]; if (rnd() < 0.03) input.simulate(all[rnd() * 7 | 0], rnd() < 0.6); if (rnd() < 0.02) input.simulate('forward', true); input.simulateLook((rnd() - 0.48) * 40, 0); const before = s.position.clone(); step(f); if (before.distanceTo(s.position) > 1) reset++; const p = s.position; if (!Number.isFinite(p.x + p.y + p.z) || p.y < -0.05 || !world.canStand(new V(p.x, p.y + 0.02, p.z), 0.33, 1.2)) broken++; jerk = Math.max(jerk, Math.abs(g.camera.position.y - py) * f); py = g.camera.position.y; if (prevG && !s.onGround && s.velocity.y <= 0) flick++; prevG = s.onGround; }
    Object.assign(out, { broken, reset, jerk: jerk.toFixed(1), leftGround: flick }); off(); return out;
  });
  ok(r.crates > 0 && r.good === r.tries, 'sobe nas caixas do mapa', JSON.stringify(r)); ok(!r.broken && !r.reset, 'passeio aleatório de 60 mil quadros no mapa');
  const pause = await page.evaluate(async () => {
    const g = window.__game; g.player.reset(); g.input.simulate('forward', true); for (let i = 0; i < 40; i++) { g.input.simulateLook(9, 2); g.step(1 / 60); }
    const c = g.camera, a = [c.quaternion.clone(), c.position.clone(), c.fov]; document.exitPointerLock(); await new Promise((r) => setTimeout(r, 200)); const paused = g.mode; window.__a = a; return paused;
  });
  await page.mouse.move(300, 200); await page.mouse.move(700, 400); await page.click('#resume'); await page.waitForFunction(() => __game.mode === 'playing', null, { timeout: 6000 });
  const d = await page.evaluate(() => { const g = window.__game, c = g.camera, [q, p, f] = window.__a; const d0 = [q.angleTo(c.quaternion), p.distanceTo(c.position), Math.abs(f - c.fov)]; g.step(1 / 240); return { d0, angle: q.angleTo(c.quaternion), pos: p.distanceTo(c.position), fire: g.weapons.state.shotAge, fwd: g.input.isDown('forward') }; });
  ok(pause === 'paused' && d.d0.every((x) => x < 1e-6) && d.angle < 0.002 && d.pos < 0.04 && !d.fwd, 'pausar e continuar com captura real não mexe na câmera', JSON.stringify(d));
  ok(!errors.length, 'sem erro no console', errors.join(' | '));
} finally { await close(); }
console.log(fails ? `${fails} FALHAS` : 'tudo certo'); process.exit(fails ? 1 : 0);
