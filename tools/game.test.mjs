// Teste do jogo completo (index.html final), jogando pela entrada simulada. Uso: node tools/build.mjs && node tools/game.test.mjs
import { open } from './browser.mjs';
const { page, errors, close } = await open({ page: 'index.html' });
await page.waitForTimeout(300);
await page.click('#toModes'); await page.click('#play');
await page.waitForFunction(() => __game.mode === 'playing', null, { timeout: 8000 });
const out = await page.evaluate(() => {
  window.__game.weapons.setScopeToggle(false); // aqui a mira é sempre segurada
  const g = window.__game, C = g.CONFIG, W = C.weapons, log = [], fails = [];
  const ok = (c, m) => { if (!c) fails.push(m); };
  const run = (s, f) => { for (let i = 0; i < Math.round(s * 120); i++) { f?.(i); g.step(1 / 120); } };
  const tap = (a) => { g.input.simulate(a, true); g.step(1 / 120); g.input.simulate(a, false); g.step(1 / 120); };
  const p = g.player.state, V = new g.THREE.Vector3();
  const hits = []; g.bus.on('hit', (h) => hits.push({ part: h.part, damage: h.damage, killed: h.killed, c: h.character }));
  const bots = g.characters.list, still = bots[0];
  // Acha, varrendo a mira de verdade, uma direção que o raycast do jogo diz ser a parte pedida, e atira nela com o botão.
  const o = {};
  const stand = (b, d, back) => { const a = b.yaw + (back ? Math.PI : 0); p.position.set(b.position.x - Math.sin(a) * d, b.position.y, b.position.z - Math.cos(a) * d); p.velocity.set(0, 0, 0); };
  const heights = { head: 1.62, torso: 1.2, thigh: 0.68, leg: 0.3, arm: 1.2 };
  const aim = (b, part) => {
    const e = g.camera.position; const need = [];
    for (let h = heights[part] - 0.25; h < heights[part] + 0.25; h += 0.02) for (let s = -0.4; s <= 0.4; s += 0.02) {
      const dx = b.position.x - e.x, dz = b.position.z - e.z, d = Math.hypot(dx, dz);
      V.set(b.position.x - dz / d * s, b.position.y + h, b.position.z + dx / d * s).sub(e).normalize();
      if (g.characters.raycast(e, V, 60, o) && o.part === part && o.character === b) need.push([V.x, V.y, V.z]);
    }
    if (!need.length) return false;
    // centro da maior concentração
    let best = need[0], bs = -1; for (const n of need) { let c = 0; for (const m of need) if (Math.hypot(n[0] - m[0], n[1] - m[1], n[2] - m[2]) < 0.02) c++; if (c > bs) { bs = c; best = n; } }
    p.yaw = Math.atan2(-best[0], -best[2]); p.pitch = Math.asin(best[1]); return true;
  };
  const fresh = () => { g.characters.reset(); run(0.05); };
  const table = {};
  for (const id of Object.keys(W)) {
    const w = W[id]; if (w.kind !== 'gun' && w.kind !== 'knife') continue; g.weapons.reset(); g.weapons.select(id); run(1.2);
    table[id] = {};
    for (const part of ['head', 'torso', 'thigh', 'arm', 'leg']) {
      fresh(); const back = false;
      stand(still, w.kind === 'knife' ? 1.0 : 3.5, back); run(0.3); 
      if (w.kind === 'gun') { g.input.simulate('alt', true); run(0.6); }
      if (!aim(still, part)) { ok(0, `${id} ${part}: sem mira`); continue; }
      g.step(1 / 120); aim(still, part); hits.length = 0; tap('fire'); run(w.kind === 'knife' ? 0.6 : 0.05);
      g.input.simulate('alt', false); run(1.6);
      const h = hits[0]; table[id][part] = h ? h.damage + (h.killed ? '†' : '') : '-';
      ok(hits.length === 1, `${id} ${part}: ${hits.length} acertos`); if (!h) continue;
      if (w.kind === 'gun') {
        ok(h.part === part, `${id}: mirou ${part}, acertou ${h.part}`);
        const want = part === 'head' ? w.head : part === 'torso' || part === 'thigh' ? w.torso : w.limb;
        ok(h.damage === want, `${id} ${part}: ${h.damage} != ${want}`);
        if (part === 'head') ok(h.killed === (w.category !== 'smg'), `${id} cabeça`);
        if (id === 'awp' && part !== 'head') ok(h.killed === (part === 'torso' || part === 'thigh'), `awp ${part}`);
      } else ok(h.damage === 40, `${id} rápido ${h.damage}`);
    }
    if (w.kind === 'knife') for (const [act, back, want] of [['alt', 0, 65], ['fire', 1, 80], ['alt', 1, 130]]) {
      fresh(); stand(still, 1.0, back); run(0.3); aim(still, 'torso'); hits.length = 0; tap(act); run(1.2);
      ok(hits.length === 1 && hits[0].damage === want, `${id} ${act} costas=${back}: ${hits.map((h) => h.damage)} != ${want}`); table[id][act + (back ? ' costas' : '')] = hits[0]?.damage;
    }
  }
  log.push(['dano', table]);
  // Bots andando: um tiro de R9 na cabeça e um palmo ao lado.
  g.weapons.reset(); g.weapons.select('r9'); run(1);
  let mk = 0, tries = 0, miss = 0;
  for (const b of bots.filter((c) => c.route)) for (let k = 0; k < 8; k++) {
    g.weapons.reset(); g.weapons.select('r9'); fresh(); run(1 + k * 1.7);
    // acompanha de cima do ombro, 4 m atrás, com linha livre
    stand(b, 4, true); run(0.02); g.input.simulate('alt', true); let t = 0;
    for (; t < 60; t++) { g.step(1 / 120); aim(b, 'head'); }
    if (!aim(b, 'head')) { g.input.simulate('alt', false); continue; }
    V.set(-Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), -Math.cos(p.yaw) * Math.cos(p.pitch)); const wo = {};
    if (g.world.raycast(g.camera.position, V, 30, wo) && wo.distance < 4) { g.input.simulate('alt', false); continue; }
    tries++; hits.length = 0; tap('fire'); g.input.simulate('alt', false); run(0.1);
    if (hits[0]?.part === 'head' && (b.team === 'ally' ? hits[0].damage === 50 && !hits[0].killed : hits[0].damage === 100 && hits[0].killed)) mk++; else log.push(['errou andando', hits.map((h) => h.part)]);
  }
  log.push(['cabeça em bot andando', `${mk}/${tries}`]); ok(tries > 5 && mk === tries, `andando ${mk}/${tries}`);
  // Uma bala, duas ou três cabeças coladas: todas morrem. Aliado na frente (não morre) segura a bala. No tronco, só a sniper atravessa quem ela mata.
  {
    const foes = bots.filter((b) => b.team === 'enemy').slice(0, 3), pal = bots.find((b) => b.team === 'ally');
    const lane = (order, part, gun = 'awp') => {
      g.weapons.reset(); fresh(); g.weapons.select(gun); run(1.2); g.input.simulate('alt', true); run(0.6);
      p.position.set(-20, 0, 0); run(0.02); order.forEach((b, i) => { b.route = null; b.position.set(-14 + i * 0.75, 0, 0); b.yaw = order[0].yaw; });
      let h = []; for (let t = 0; t < 3; t++) { g.step(1 / 240); order.forEach((b, i) => { b.position.set(-14 + i * 0.75, 0, 0); b.velocity.set(0, 0, 0); }); aim(order[0], part); }
      hits.length = 0; g.input.simulate('fire', true); g.weapons.update(1e-4); g.input.simulate('fire', false); g.input.simulate('alt', false); h = hits.map((x) => [x.part, x.killed, x.c.name]); run(1.4); return h;
    };
    const two = lane([foes[0], foes[1], foes[2]], 'head'), blocked = lane([pal, foes[0]], 'head'), body = lane([foes[0], foes[1]], 'torso'), rifle = lane([foes[0], foes[1]], 'torso', 'ak47');
    log.push(['atravessar', JSON.stringify([two, blocked, body, rifle])]);
    ok(two.length >= 2 && two.every((x) => x[0] === 'head' && x[1]), 'bala não atravessou a cabeça'); ok(blocked.length === 1 && !blocked[0][1], 'aliado vivo não segurou'); ok(body.length === 2 && body.every((x) => x[1]), 'sniper não atravessou o corpo'); ok(rifle.length === 1 && !rifle[0][1], 'rifle atravessou o tronco');
  }
  // Varar no jogo de verdade: contêiner e parede perto da rampa, com a mira por trás do obstáculo.
  {
    const wall = (i, id, x, z, part) => { g.weapons.reset(); fresh(); g.weapons.select(id); run(1.3); p.position.set(x, 0, z); g.input.simulate('alt', true); run(0.6); for (let t = 0; t < 3; t++) { p.position.set(x, 0, z); p.velocity.set(0, 0, 0); g.step(1 / 240); aim(bots[i], part); } hits.length = 0; g.input.simulate('fire', true); g.weapons.update(1e-4); g.input.simulate('fire', false); g.input.simulate('alt', false); const r = hits.map((h) => [Math.round(h.damage), h.killed]); run(1.4); return r; };
    // [bot, arma, x, z, parte]: AK pelo meio do contêiner não passa, pelo canto passa; sniper passa pelo meio sem matar.
    const got = [[9, 'ak47', 15.8, -8, 'torso'], [9, 'awp', 15.8, -8, 'head'], [9, 'ak47', 12, -17.3, 'torso'], [11, 'ak47', -10, 12.25, 'torso'], [11, 'awp', -10, 12.25, 'head'], [13, 'ak47', 0, -13, 'torso'], [13, 'awp', 0, -13, 'torso'], [14, 'ak47', 5.5, -15, 'torso'], [14, 'awp', 5.5, -15, 'torso'], [15, 'ak47', 10.7, -13, 'torso'], [15, 'r9', 10.7, -13, 'torso'], [9, 'deagle', 15.8, -8, 'head'], [14, 'deagle', 5.5, -15, 'head'], [9, 'awp', 11.5, -17.8, 'head'], [9, 'deagle', 11.5, -17.8, 'head']].map((a) => wall(...a)[0] ?? null);
    log.push(['varar', JSON.stringify(got)]);
    const d = got.map((r) => r?.[0] ?? 0);
    ok(!got[0] && !got[11] && got[12]?.[1] === false && got[13]?.[1] === true && got[14]?.[1] === true && got.slice(1, 11).every(Boolean), 'quem vara e quem não vara'); ok(d[1] > 60 && d[1] < 100 && !got[1][1] && d[2] < 20 && !got[4][1] && got[6][1] && !got[8][1] && d[5] > d[7] && d[7] > d[9] && d[9] > d[3], 'dano varado');
  }
  // Aviso: Headshot na cabeça, Kill no resto do corpo, x2 quando uma granada pega dois
  {
    const say = (list) => { g.characters.reset(); g.step(1 / 60); const foes = bots.filter((b) => b.team === 'enemy'); list.forEach(([part, dmg, blast], i) => g.characters.damage(foes[i], dmg, { part, blast })); const e = document.getElementById('headshot'), r = [document.getElementById('headshotText').textContent, e.classList.contains('kill'), e.classList.contains('go')].join(); g.step(1 / 60); e.classList.remove('go'); return r; };
    const said = [say([['torso', 100]]), say([['leg', 100]]), say([['head', 100]]), say([['head', 95]]), say([['torso', 100, true], ['torso', 100, true]]), say([['torso', 40]])];
    log.push(['aviso', said.join(' | ')]); ok(said.join('|') === 'Kill,true,true|Kill,true,true|Headshot,false,true|Headshot,false,false|Kill x2,true,true|Kill x2,true,false', 'aviso de kill');
  }
  // Onde fica cada parte no corpo de verdade: ombro a cotovelo = tronco, cotovelo a mão = braço, coxa, canela e pé.
  {
    fresh(); run(0.3); const m = still.rig.bones, at = (i) => new g.THREE.Vector3().setFromMatrixPosition(m[i].matrixWorld), got = [];
    const probe = (a, b, k) => { const q = at(a).lerp(at(b), k), seen = {}; for (let i = 0; i < 24; i++) { const d = new g.THREE.Vector3(Math.sin(i * 0.2618), 0, Math.cos(i * 0.2618)), from = q.clone().addScaledVector(d, -3); if (g.characters.raycast(from, d, 6, o) && o.character === still && o.point.distanceTo(q) < 0.1) seen[o.part] = (seen[o.part] || 0) + 1; } return Object.keys(seen).join('+'); };
    for (const [up, fore, thigh, shin, foot] of [[3, 4, 7, 8, 9], [5, 6, 10, 11, 12]]) got.push(probe(up, fore, 0.5), probe(thigh, shin, 0.5), probe(shin, foot, 0.5));
    log.push(['partes', got.join(' ')]); ok(got[0].includes('torso') && !got[0].includes('arm') || got[0].startsWith('torso'), 'braço de cima'); ok(got[1] === 'thigh' && got[4] === 'thigh', 'coxa'); ok(got[2] === 'leg' && got[5] === 'leg', 'canela');
  }
  // Renascer
  fresh(); g.weapons.select('ak47'); run(1); stand(still, 4); run(0.2); aim(still, 'head'); g.input.simulate('alt', true); run(0.4); aim(still, 'head'); hits.length = 0; tap('fire'); g.input.simulate('alt', false);
  ok(hits[0]?.killed, 'ak não matou'); run(5); aim(still, 'head'); g.input.simulate('alt', true); run(0.4); aim(still, 'head'); hits.length = 0; tap('fire'); g.input.simulate('alt', false); ok(hits[0]?.killed, 'bot não renasceu');
  // Recarga cancelada por troca; Q; todas as teclas de categoria
  g.weapons.reset(); tap('fire'); run(0.3); tap('reload'); run(0.4); ok(g.weapons.state.action === 'reload', 'não recarregou'); tap('slot2'); run(1); tap('slot1'); run(1); ok(g.weapons.state.mag === 29, 'recarga não cancelou');
  tap('slot3'); run(1); tap('slot2'); run(1); const seen = []; for (let i = 0; i < 4; i++) { tap('last'); run(0.4); seen.push(g.weapons.state.id); } log.push(['Q', seen.join(' ')]); ok(seen.join() === 'm9,glock,m9,glock', 'Q não alternou');
  // Desempenho de CPU e desenho
  g.weapons.reset(); g.player.reset(); g.input.simulate('forward', true); g.input.simulate('fire', true);
  const t0 = performance.now(); run(10); log.push(['ms de lógica por quadro', ((performance.now() - t0) / 1200).toFixed(3)]);
  g.input.simulate('forward', false); g.input.simulate('fire', false);
  let mc = 0, mt = 0; g.player.reset(); for (let i = 0; i < 12; i++) { p.yaw = i * Math.PI / 6; g.step(1 / 60); g.render(); mc = Math.max(mc, g.renderer.info.render.calls); mt = Math.max(mt, g.renderer.info.render.triangles); }
  log.push(['pior quadro', `${mc} desenhos, ${mt} triângulos`]);
  return { log, fails };
});
for (const l of out.log) console.log(l[0] + ':', l[1]);
// Bagunça: entradas aleatórias com pausa, continuar, reiniciar, sair e qualidade no meio.
const fuzz = await page.evaluate(async () => {
  const g = __game, A = ['forward', 'back', 'left', 'right', 'jump', 'crouch', 'walk', 'fire', 'alt', 'reload', 'slot1', 'slot2', 'slot3', 'slot4', 'slot5', 'last', 'buy', 'chatAll', 'chatTeam', 'score'];
  let r = 7; const R = () => (r = (r * 16807) % 2147483647) / 2147483647; let bad = 0, pauses = 0, jump = 0;
  for (let k = 0; k < 40; k++) {
    for (let i = 0; i < 400; i++) { if (R() < 0.2) g.input.simulate(A[R() * A.length | 0], R() < 0.6); if (R() < 0.3) g.input.simulateLook((R() - 0.5) * 300, (R() - 0.5) * 80); g.step(1 / (30 + R() * 200)); const q = g.player.state.position; if (!Number.isFinite(q.x + q.y + q.z) || q.y < -0.5) bad++; }
    const before = [g.camera.rotation.x, g.camera.rotation.y, ...g.player.state.position.toArray()]; g.pause(); pauses++;
    document.querySelector(`input[value=${['baixo', 'medio', 'alto'][k % 3]}]`).click(); g.step(1 / 60); g.render();
    if (k % 8 === 5) { g.restart(); } else if (k % 8 === 7) { g.exit(); g.step(1 / 60); g.play(); } else { await g.play(); }
    for (let w = 0; w < 100 && g.mode !== 'playing'; w++) await new Promise((r2) => setTimeout(r2, 50));
    if (![5, 7].includes(k % 8)) { const now = [g.camera.rotation.x, g.camera.rotation.y, ...g.player.state.position.toArray()]; jump = Math.max(jump, ...now.map((v, i) => Math.abs(v - before[i]))); }
    if (g.mode !== 'playing') return { bad, pauses, stuck: k };
  }
  return { bad, pauses, jump };
});
console.log('bagunça:', fuzz);
if (fuzz.bad || fuzz.stuck !== undefined || fuzz.jump > 1e-6) out.fails.push('bagunça');
if (errors.length) out.fails.push('console: ' + errors.slice(0, 3));
console.log(out.fails.length ? 'FALHAS:\n' + out.fails.join('\n') : 'TUDO OK');
await close();
process.exitCode = out.fails.length ? 1 : 0;
