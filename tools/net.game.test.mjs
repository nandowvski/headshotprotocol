// node tools/net.game.test.mjs [local|rtc] : duas páginas do mesmo navegador jogam uma partida 1x1 inteira e os dois lados são comparados.
import { open } from './browser.mjs';
const KIND = process.argv[2] ?? 'local';
const A = await open({ width: 640, height: 360 }), errors = A.errors;
let fail = 0; const ok = (c, name, extra = '') => { console.log(c ? 'ok   ' : 'FALHA', name, extra); if (!c) { fail++; process.exitCode = 1; } };
const ctx = await A.page.context().browser().newContext({ viewport: { width: 640, height: 360 } }), url = A.page.url(); await A.page.close();
const visit = async (who) => { // no mesmo contexto: o BroadcastChannel liga as duas
  const p = await ctx.newPage();
  p.on('pageerror', (e) => { errors.push(String(e)); console.error('PAGEERROR', who, e.message); }); p.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) { errors.push(m.text()); console.error('CONSOLE', who, m.text()); } else if (/Rede:/.test(m.text())) console.log(who, m.text()); });
  await p.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)/, (r) => r.fulfill({ path: new URL(`../node_modules/three/${r.request().url().split(/three@[^/]+\//)[1]}`, import.meta.url).pathname, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } }));
  await p.goto(url); await p.waitForFunction(() => !!window.__game, null, { timeout: 30000 }); return p;
};
const pages = { a: await visit('A'), b: await visit('B') };
const both = (fn, arg) => Promise.all([pages.a.evaluate(fn, arg), pages.b.evaluate(fn, arg)]);
try {
  for (const id of ['a', 'b']) await pages[id].evaluate(async ({ id, KIND }) => {
    const g = __game, T = await import('/src/net/transport.js');
    const members = [{ id: 'a', name: 'Ana', side: 'tr' }, { id: 'b', name: 'Bia', side: 'ct' }];
    const transport = KIND === 'rtc' ? T.createRtc({ self: id, host: 'a', signal: T.localSignal('T1'), ice: async () => [], relay: false }) : T.createLocal({ code: 'T1', self: id, host: 'a', lag: 0.03, jitter: 0.015, loss: 0.02 });
    g.log = []; g.count = {};
    for (const e of ['roundStart', 'roundLive', 'roundEnd', 'matchEnd', 'sideSwap', 'planted', 'defused', 'bombExplode', 'kill', 'hit', 'playerHurt', 'botShot', 'playerDeath', 'pick', 'drop', 'explode', 'chatIn', 'noBuy', 'botReload', 'net', 'plantStart', 'defuseStart', 'bombTick', 'voice']) g.bus.on(e, (d) => { g.count[e] = (g.count[e] || 0) + 1; if (e !== 'bombTick') g.log.push([e, { ...d, killer: d.killer?.name ?? d.killer, victim: d.victim?.name ?? d.victim, by: d.by?.name ?? d.by, who: d.who?.name ?? d.who, character: d.character?.name }]); });
    await g.enterOnline({ code: 'T1', matchNo: 1, self: members.find((m) => m.id === id), owner: 'a', members, transport });
    let last = performance.now(); g.cost = []; // laço dos testes: tempo de verdade, com passo de até 50 ms
    const loop = () => { const now = performance.now(); let left = Math.min((now - last) / 1000, 0.5) * (g.fast ?? 1); last = now; while (left > 1e-6) { const dt = Math.min(left, 0.05); const t0 = performance.now(); g.step(dt); g.cost.push(performance.now() - t0); left -= dt; } };
    const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),16)']))); w.onmessage = loop; g.worker = w;
    g.wait = async (fn, s = 20) => { const t = performance.now(); while (!fn()) { if (performance.now() - t > s * 1000) return false; await new Promise((r) => setTimeout(r, 15)); } return true; };
    g.foe = () => g.characters.list[0];
    g.look = (p) => { const e = g.player.state; const dx = p.x - e.position.x, dz = p.z - e.position.z, dy = p.y - g.camera.position.y; e.yaw = Math.atan2(-dx, -dz); e.pitch = Math.atan2(dy, Math.hypot(dx, dz)); };
    g.go = (x, z, yaw) => { const p = g.player.state; p.position.set(x, 0, z); p.velocity.set(0, 0, 0); if (yaw !== undefined) p.yaw = yaw; };
    /** Mira na cabeça do boneco que está na tela e atira até o servidor confirmar. */
    g.shootFoe = async (n = 40) => { const c = g.foe(); for (let i = 0; i < n && c.alive; i++) { g.look({ x: c.position.x, y: c.position.y + 1.62, z: c.position.z }); await new Promise((r) => setTimeout(r, 60)); g.input.simulate('fire', true); await new Promise((r) => setTimeout(r, 40)); g.input.simulate('fire', false); await new Promise((r) => setTimeout(r, 170)); } return !c.alive; };
    g.snap = () => { const s = g.online.state; return { phase: s.phase, round: s.round, score: { ...s.score }, side: s.side, money: s.money, me: { ...s.me }, vest: s.vest, foe: g.foe() && { name: g.foe().name, alive: g.foe().alive, kills: g.foe().kills, deaths: g.foe().deaths, team: g.foe().team, side: g.foe().side, weapon: g.foe().weapon, at: g.foe().position.toArray(), money: g.foe().money, ping: g.foe().ping }, at: g.player.state.position.toArray(), alive: g.player.state.alive, bomb: s.bomb.state, carrier: s.bomb.carrier?.name ?? s.bomb.carrier, id: g.weapons.state.id, reason: s.reason, winner: s.winner }; };
  }, { id, KIND });
  const linked = await both(() => __game.wait(() => __game.online.linked && __game.characters.list[0]?.alive && __game.weapons.state.owned.pistol, 25));
  ok(linked.every(Boolean), `as duas entraram por ${KIND}`, JSON.stringify(await both(() => __game.online.transport.rtt(__game.online.owner))));
  if (!linked.every(Boolean)) throw new Error('sem ligação');
  let [a, b] = await both(() => __game.snap());
  ok(a.foe.name === 'Bia' && b.foe.name === 'Ana' && a.foe.team === 'enemy' && a.side === 'tr' && b.side === 'ct' && a.id === 'glock' && b.id === 'usp' && a.carrier === 'player', 'times, nomes, pistola do lado e C4', `${a.id} ${b.id}`);
  await pages.b.evaluate(() => { __game.weapons.buy('vest'); __game.bus.emit('chat', { text: 'oi <b>Ana</b>', team: false }); });
  await both(() => __game.wait(() => __game.online.state.phase === 'live', 25));
  // andar: a outra tela acompanha
  await pages.a.evaluate(() => { __game.go(0, -8, 0); }); await pages.b.evaluate(() => { __game.go(0, -14, Math.PI); });
  const spotOk = await both(() => { const { world, THREE } = __game, o = new THREE.Vector3(0, 1.6, -8), out = { point: new THREE.Vector3(), normal: new THREE.Vector3() }; return !world.raycast(o, new THREE.Vector3(0, 0, -1), 6, out); });
  let place = [0, -8, 0, -14];
  if (!spotOk[0]) place = await pages.a.evaluate(() => { // acha um trecho livre de 7 m perto do bomb A
    const { world, THREE } = __game, s = world.info.sites.A, out = { point: new THREE.Vector3(), normal: new THREE.Vector3() };
    for (let r = 0; r < 30; r += 1) for (let k = 0; k < 24; k++) { const x = s.x + Math.cos(k) * r, z = s.z + Math.sin(k) * r; for (let q = 0; q < 8; q++) { const dx = Math.sin(q * Math.PI / 4), dz = Math.cos(q * Math.PI / 4), o = new THREE.Vector3(x, 1, z), e = new THREE.Vector3(x + dx * 7, 0, z + dz * 7); if (world.siteAt(x, z) === 'A' && Math.abs(s.y) < 0.1 && world.canStand(new THREE.Vector3(x, 0, z)) && world.canStand(e) && !world.raycast(o, new THREE.Vector3(dx, 0, dz), 7.6, out)) return [x, z, e.x, e.z]; } }
    return null; });
  ok(!!place, 'lugar livre para o duelo', String(place));
  const rest1 = () => new Promise((r) => setTimeout(r, 1200)); // a última posição pode ser a que se perdeu: parado, ela é repetida em até 1 s
  const move = async () => { await pages.a.evaluate((p) => __game.go(p[0], p[1]), place); await pages.b.evaluate((p) => __game.go(p[2], p[3]), place); await new Promise((r) => setTimeout(r, 500)); };
  await move(); await rest1(); [a, b] = await both(() => __game.snap());
  const off = Math.hypot(a.at[0] - b.foe.at[0], a.at[2] - b.foe.at[2]), off2 = Math.hypot(b.at[0] - a.foe.at[0], b.at[2] - a.foe.at[2]); ok(off < 0.05 && off2 < 0.05, 'cada um vê o outro onde ele está', `${off.toFixed(3)} e ${off2.toFixed(3)} m`);
  // correr: suave na outra tela
  const walk = await Promise.all([pages.b.evaluate(async () => { const g = __game; g.player.state.yaw += Math.PI / 2; g.input.simulate('forward', true); await new Promise((r) => setTimeout(r, 900)); g.input.simulate('forward', false); return 1; }), pages.a.evaluate(async () => { const g = __game, c = g.foe(), out = []; let n = 0, last = c.position.clone(), t = 0; const un = g.step; g.step = (dt) => { un(dt); const d = c.position.distanceTo(last) / dt; last.copy(c.position); if (t > 0.25 && t < 0.8) out.push(d); t += dt; }; await new Promise((r) => setTimeout(r, 1200)); g.step = un; const m = out.reduce((x, y) => x + y, 0) / out.length; return { mean: m, dev: Math.sqrt(out.reduce((x, y) => x + (y - m) ** 2, 0) / out.length), max: Math.max(...out), n: out.length, delay: c.net.delay }; })]);
  ok(walk[1].max < 14, 'corrida vista na outra tela, sem salto', JSON.stringify(walk[1], (k, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)));
  await move();
  const heard = await pages.a.evaluate(() => __game.log.filter((l) => l[0] === 'chatIn').map((l) => l[1].text)); ok(heard[0] === 'oi <b>Ana</b>', 'chat chega como texto', heard[0]);
  // tiro: a vítima vê, sabe de onde e o placar bate
  const killed = await pages.a.evaluate(() => __game.shootFoe()); const seen = pages.b.evaluate(async () => [await __game.wait(() => __game.killcam.on, 3), __game.killcam.killer?.name]); await new Promise((r) => setTimeout(r, 500)); [a, b] = await both(() => __game.snap());
  const rep = await seen; ok(rep[0] && rep[1] === 'Ana', 'replay da morte pela tela de quem matou', String(rep));
  const la = await pages.a.evaluate(() => __game.log), lb = await pages.b.evaluate(() => __game.log), n = (l, e) => l.filter((x) => x[0] === e).length;
  ok(killed && !b.alive && a.me.kills === 1 && b.me.deaths === 1 && b.foe.kills === 1, 'A mata B e os dois concordam', JSON.stringify([a.me, b.me]));
  ok(n(la, 'kill') === 1 && n(lb, 'kill') === 1 && la.filter((x) => x[0] === 'hit' && x[1].killed).length === 1, 'morte contada uma vez só');
  const falas = [la, lb].map((l) => l.filter((x) => x[0] === 'voice').map((x) => x[1].name).join()); ok(falas[0] === 'first' && falas[1] === '', 'narrador: só quem matou ouve', falas.join(' | '));
  const dirB = lb.find((x) => x[0] === 'playerHurt')?.[1].direction; ok(n(lb, 'botShot') > 0 && dirB && Math.hypot(dirB.x, dirB.z) > 0.9, 'B vê o tiro e sabe de onde veio', JSON.stringify(dirB));
  ok(a.score.tr === 1 && b.score.tr === 1 && a.money === 800 + 300 + 3500 && b.money === 800 - 650 + 1400, 'placar e dinheiro iguais', `${a.money} ${b.money} fase ${a.phase}/${b.phase}`);
  // rodada 2: comprar, plantar, explodir
  await both(() => __game.wait(() => __game.online.state.round === 2, 15));
  const bought = await pages.a.evaluate(async () => { const g = __game, s = g.online.state, r = [g.weapons.buy('ak47'), g.weapons.buy('vest'), g.weapons.buy('awp')]; await new Promise((k) => setTimeout(k, 400)); return [r, s.money, s.vest, g.weapons.state.id, g.online.server.person('a').inv.primary, g.online.server.person('a').money]; });
  ok(bought[0].join() === 'true,true,false' && bought[1] === bought[5] && bought[3] === 'ak47' && bought[4] === 'ak47' && bought[2] === 100, 'compra na rodada seguinte, conferida pelo servidor', JSON.stringify(bought));
  await both(() => __game.wait(() => __game.online.state.phase === 'live', 25)); await move();
  const far = await pages.b.evaluate(() => { const s = __game.world.info.spawns.ct[0]; __game.go(s.x, s.z); return true; });
  const seenGun = await pages.b.evaluate(async () => { await new Promise((k) => setTimeout(k, 300)); return __game.foe().weapon; }); ok(seenGun === 'ak47' && far, 'B vê a arma na mão de A', seenGun);
  const site = await pages.a.evaluate(async () => { const g = __game, s = g.world.info.sites.A; if (!g.world.siteAt(g.player.state.position.x, g.player.state.position.z)) g.go(s.x, s.z); await new Promise((k) => setTimeout(k, 300)); g.input.simulate('use', true); const done = await g.wait(() => g.online.state.phase === 'planted', 7); g.input.simulate('use', false); return [done, g.online.state.hint]; });
  await new Promise((r) => setTimeout(r, 300)); [a, b] = await both(() => __game.snap()); ok(site[0] && b.phase === 'planted' && a.bomb === 'planted' && b.bomb === 'planted', 'A planta e a C4 aparece para os dois', `${a.phase} ${b.phase}`);
  await pages.a.evaluate(() => { const s = __game.world.info.spawns.tr[0]; __game.go(s.x, s.z); }); await both(() => { __game.fast = 6; }); await both(() => __game.wait(() => __game.online.state.phase !== 'planted', 20)); await both(() => { __game.fast = 1; });
  [a, b] = await both(() => __game.snap()); const boom = await both(() => __game.count.bombExplode); ok(a.score.tr === 2 && b.score.tr === 2 && boom.join() === '1,1' && a.reason === 'bomb', 'C4 explode nas duas telas e a rodada é do TR', JSON.stringify([a.score, boom]));
  // rodada 3: plantar e desarmar com kit
  await both(() => __game.wait(() => __game.online.state.round === 3, 15)); await pages.b.evaluate(() => __game.weapons.buy('kit')); await both(() => __game.wait(() => __game.online.state.phase === 'live', 25));
  await pages.a.evaluate(async (p) => { const g = __game, s = g.world.info.sites.A; g.go(p[0], p[1]); if (!g.world.siteAt(p[0], p[1])) g.go(s.x, s.z); await new Promise((k) => setTimeout(k, 300)); g.input.simulate('use', true); await g.wait(() => g.online.state.phase === 'planted', 7); g.input.simulate('use', false); const q = g.world.info.spawns.tr[0]; g.go(q.x, q.z); }, place);
  const def = await pages.b.evaluate(async () => { const g = __game; await g.wait(() => g.online.state.phase === 'planted', 7); const b = g.online.state.bomb.position; g.go(b.x + 0.3, b.z); await new Promise((k) => setTimeout(k, 300)); const t = performance.now(); g.input.simulate('use', true); const ok = await g.wait(() => g.online.state.phase === 'over', 9); g.input.simulate('use', false); return [ok, (performance.now() - t) / 1000, g.online.state.reason, g.count.defused]; });
  ok(def[0] && def[2] === 'defuse' && def[1] > 3.8 && def[1] < 5, 'B desarma com kit em 4 s', JSON.stringify(def)); [a, b] = await both(() => __game.snap()); ok(a.score.ct === 1 && b.score.ct === 1, 'placar 2 a 1 nos dois');
  // granada: a mesma jogada nas duas telas, dano do servidor
  await both(() => __game.wait(() => __game.online.state.round === 4, 15)); const levou = await pages.a.evaluate(() => { const w = __game.weapons; __game.online.state.money = 5000; w.buy('he'); w.buy('flash'); return [w.counts(), w.rules.nades?.flash]; }); ok(levou[0].he === 1 && levou[0].flash === 1 && levou[1] === 2, 'online cada compra dá uma granada só', JSON.stringify(levou)); const loja = await pages.a.evaluate(async () => { const g = __game, w = g.weapons, s = g.online.state, t = (ms) => new Promise((k) => setTimeout(k, ms)), o = []; await t(300); const m = s.money; w.sell('flash'); await t(500); o.push(w.counts().flash, s.money - m); const old = w.state.owned.pistol; w.buy('deagle'); await t(900); o.push(w.state.owned.pistol, s.money - m); w.sell('deagle'); await t(900); o.push(w.state.owned.pistol === old, s.money - m); w.buy('deagle', true); await t(1500); o.push(w.state.owned.pistol === old, s.money - m, g.drops.items.filter((i) => i.live && i.id === 'deagle').length); return o; });
  const chao = await pages.b.evaluate(() => __game.drops.items.filter((i) => i.live).map((i) => i.id)); ok(loja.join() === '0,400,deagle,-300,true,400,true,-300,1' && chao.join() === 'deagle', 'online: devolver, e comprar jogando no chão para o colega', JSON.stringify([loja, chao])); await both(() => __game.wait(() => __game.online.state.phase === 'live', 25)); await move(); await both(() => { __game.log.length = 0; });
  const nade = await pages.a.evaluate(async () => { const g = __game, c = g.foe(); g.weapons.select('he'); await new Promise((k) => setTimeout(k, 700)); g.look({ x: c.position.x, y: c.position.y + 1, z: c.position.z }); g.input.simulate('alt', true); await new Promise((k) => setTimeout(k, 500)); g.input.simulate('alt', false); await g.wait(() => g.count.explode === 1, 6); await new Promise((k) => setTimeout(k, 300)); const e = g.log.find((l) => l[0] === 'explode')[1].position; return [e.x, e.y, e.z, c.health]; });
  await new Promise((r) => setTimeout(r, 400)); const nb = await pages.b.evaluate(() => { const e = __game.log.find((l) => l[0] === 'explode')?.[1].position; return e ? [e.x, e.y, e.z, __game.player.state.health] : null; });
  ok(nb && Math.hypot(nade[0] - nb[0], nade[1] - nb[1], nade[2] - nb[2]) < 0.05 && Math.abs(Math.ceil(nade[3]) - Math.ceil(nb[3])) <= 1, 'granada cai no mesmo lugar nas duas telas e a vida bate', JSON.stringify([nade, nb]));
  // soltar e pegar
  const drop = await pages.a.evaluate(async () => { const g = __game; g.weapons.select('ak47'); await new Promise((k) => setTimeout(k, 100)); const id = g.weapons.drop(); await new Promise((k) => setTimeout(k, 500)); return [id, g.drops.items.filter((i) => i.live && i.uid).map((i) => i.id)]; });
  const dropB = await pages.b.evaluate(() => __game.drops.items.filter((i) => i.live && i.uid).map((i) => i.id)); ok(drop[0] && drop[1].join() === dropB.join() && dropB.includes(drop[0]), 'arma solta aparece no chão dos dois', JSON.stringify([drop, dropB]));
  const took = await pages.b.evaluate(async () => { const g = __game, it = g.drops.items.find((i) => i.live && i.uid && i.id !== 'deagle'); g.go(it.position.x, it.position.z); await g.wait(() => g.weapons.state.owned.primary, 4); await new Promise((k) => setTimeout(k, 400)); return g.weapons.state.owned.primary; }); const left = await both(() => __game.drops.items.filter((i) => i.live && i.uid && i.id !== 'deagle').length);
  ok(took === drop[0] && left.join() === '0,0', 'B pega e some para os dois', `${took} ${left}`);
  // até o fim: o tempo corre mais rápido na preparação; B mata sempre
  const pump = async () => { await both(() => { __game.fast = 6; }); await both(() => __game.wait(() => __game.online.state.phase === 'live' || __game.online.state.phase === 'end', 30)); await both(() => { __game.fast = 1; }); };
  let swapSeen = false;
  for (let i = 0; i < 12; i++) {
    const s = (await pages.a.evaluate(() => __game.snap())); if (s.phase === 'end') break;
    if (s.phase === 'live') { await move(); const w = await pages.b.evaluate(() => __game.shootFoe()); if (!w) { ok(false, `B mata na rodada ${s.round}`); break; } }
    await both((r) => __game.wait(() => __game.online.state.round > r || __game.online.state.phase === 'end', 15), s.round); await pump();
    [a, b] = await both(() => __game.snap()); if (a.round === 7) { swapSeen = a.side === 'ct' && b.side === 'tr' && b.foe.side === 'ct' && a.foe.team === 'enemy' && a.id === 'usp'; ok(swapSeen, 'troca de lado na 7ª, com pistola do lado novo', `${a.side} ${b.side} ${a.id} ${b.id}`); }
    if (JSON.stringify(a.score) !== JSON.stringify(b.score)) { ok(false, 'placar divergiu', JSON.stringify([a.score, b.score])); break; }
  }
  [a, b] = await both(() => __game.snap()); const ends = await both(() => __game.count.matchEnd);
  ok(a.phase === 'end' && b.phase === 'end' && a.winner === b.winner && ends.join() === '1,1' && a.score[b.side] === 7, 'a partida termina igual nos dois lados', JSON.stringify([a.score, b.score, a.winner]));
  ok(a.me.kills === b.foe.kills && b.me.kills === a.foe.kills && a.me.deaths === b.foe.deaths, 'placar individual igual', JSON.stringify([a.me, b.me]));
  const bad = await both(() => [__game.online.stats.bad, __game.online.transport.stats, performance.now() / 1000 - __game.online.transport.stats.since, __game.cost.slice().sort((x, y) => x - y)[Math.floor(__game.cost.length * 0.5)]]);
  for (const [i, [n0, st, secs, ms]] of bad.entries()) console.log(`       ${i ? 'cliente' : 'dono   '}: ${(st.sent / secs).toFixed(1)} envios/s, ${(st.sentBytes / secs / 1000).toFixed(2)} KB/s saindo; ${(st.got / secs).toFixed(1)} msgs/s, ${(st.gotBytes / secs / 1000).toFixed(2)} KB/s chegando; quadro inteiro ${ms.toFixed(2)} ms; ${n0} mensagens ruins`);
  ok(bad.every((x) => x[0] === 0), 'nenhuma mensagem deu erro');
  // sair devolve o treino
  const back = await both(() => { __game.exit(); return [__game.mode, __game.world.name, __game.characters.list.length > 5, __game.weapons.state.infinite, __game.online.active]; }); ok(back[0].join() === 'menu,treino,true,true,false', 'sair volta ao menu com o treino intacto', back[0].join());
} catch (e) { fail++; process.exitCode = 1; console.log('FALHA', e.stack); } finally { await A.close(); }
if (errors.length) { console.log('FALHA erros no console', errors.slice(0, 5)); process.exitCode = 1; }
console.log(fail ? `${fail} falhas` : 'TUDO OK');
process.exit();
