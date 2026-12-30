// node tools/net.server.test.mjs : as regras da partida online, sem navegador. Mundo plano de mentira; o resto é o servidor de verdade.
import * as THREE from 'three';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { armored, killReward, priceOf } from '../src/economy.js';
import { createServer } from '../src/net/server.js';
import { F, packUp, readDown, readUp, packDown, clean, newer } from '../src/net/wire.js';

const M = CONFIG.modes.destruicao, V = (x, y, z) => new THREE.Vector3(x, y, z);
let ok = 0; const test = (name, fn) => { try { fn(); ok++; console.log('ok   ', name); } catch (e) { process.exitCode = 1; console.log('FALHA', name, '\n', e.stack.split('\n').slice(0, 5).join('\n')); } };

function flat(walls = []) { // chão em y = 0 e paredes em x = w, sem altura limite
  const row = (z, yaw) => [0, 1, 2, 3, 4].map((i) => ({ x: (i - 2) * 1.5, y: 0, z, yaw }));
  return {
    info: { spawns: { tr: row(20, 0), ct: row(-20, Math.PI) }, sites: { A: { x: 14, y: 0, z: 0 }, B: { x: -14, y: 0, z: 0 } } },
    siteAt: (x, z) => (Math.abs(z) > 5 ? null : x > 10 && x < 18 ? 'A' : x < -10 && x > -18 ? 'B' : null),
    raycast(o, d, max, out) {
      let best = max, n = null;
      if (d.y < -1e-9) { const t = -o.y / d.y; if (t >= 0 && t < best) { best = t; n = V(0, 1, 0); } }
      for (const w of walls) { const t = (w - o.x) / d.x; if (t > 0 && t < best) { best = t; n = V(-Math.sign(d.x), 0, 0); } }
      if (!n) return false; out.distance = best; out.normal.copy(n); out.point.copy(o).addScaledVector(d, best); out.surface = 'concrete'; return true;
    },
  };
}
/** Sala com nt TR e nc CT. Quem não é do dono entra com 'hi'. */
function game(nt, nc, { world = flat(), random = () => 0, enter = true } = {}) {
  const log = [], inbox = {}, s = createServer({ world, random, send(to, m, fast) { log.push([to, m, fast]); for (const id of to === null ? ids : [to]) (inbox[id] ??= []).push(m); } });
  const members = [...Array(nt)].map((_, i) => ({ id: `t${i}`, name: `T${i}`, side: 'tr' })).concat([...Array(nc)].map((_, i) => ({ id: `c${i}`, name: `C${i}`, side: 'ct' }))), ids = members.map((m) => m.id);
  s.room(members); s.start();
  let clock = 0, shot = 0;
  const g = {
    s, log, inbox, members, P: (id) => s.person(id),
    run(t, dt = 1 / 60) { for (let i = Math.round(t / dt); i > 0; i--) { s.update(dt); clock += dt * 1000; } },
    hi: (id, ses = 'a') => s.receive(id, { k: 'hi', s: ses, knife: 'karambit' }),
    pose(id, x, z, o = {}) { clock += 5; s.receive(id, packUp(s.state.rd & 255, { time: clock & 0xffff, x, y: 0, z, yaw: 0, pitch: 0, flags: F.ground, gun: 'ak47', ...o })); },
    hit(by, v, w, a, p = 'torso', o = {}) { const d = g.P(by).pos.distanceTo(g.P(v).pos); s.receive(by, { k: 'hit', n: ++shot, s: shot, v, w, a, p, d, ...o }); },
    kill(by, v) { const q = g.P(by), gun = q.inv.pistol; for (let i = 0; i < 12 && g.P(v).alive; i++) { g.hit(by, v, gun, 100, 'head'); g.run(0.3); } assert.equal(g.P(v).alive, false, `${by} mata ${v}`); },
    live() { let n = 0; while (s.phase !== 'live' && n++ < 4000) g.run(1 / 60); assert.equal(s.phase, 'live'); },
    next() { const r = s.state.rd; let n = 0; while (s.state.rd === r && s.phase !== 'end' && n++ < 4000) g.run(1 / 60); },
    last: (k) => log.filter((l) => l[1].k === k).at(-1)?.[1],
    buy: (id, w) => { s.receive(id, { k: 'buy', id: w }); return inbox[id].filter((m) => m.k === 'buy').at(-1)?.why; },
  };
  if (enter) for (const id of ids) g.hi(id);
  return g;
}

test('pacote de posições: ida e volta, e lixo vira nada', () => {
  const p = { time: 70000, x: -12.345, y: 1.1, z: 33.3, yaw: 7, pitch: -0.7, flags: 5, gun: 'awp', acts: [{ kind: 1, gun: 'awp', x: 1, y: 2, z: 3 }] };
  const q = readUp(packUp(9, p)); assert.equal(q.round, 9); assert.ok(Math.abs(q.pose.x - p.x) < 0.005 && Math.abs(q.pose.yaw - (7 - 2 * Math.PI)) < 0.001 && Math.abs(q.pose.pitch + 0.7) < 0.01);
  assert.equal(q.pose.time, 70000 & 0xffff); assert.deepEqual(q.pose.acts, p.acts); assert.equal(packUp(9, { ...p, acts: null }).length, 16);
  const d = readDown(packDown(3, [{ slot: 4, pose: q.pose }, { slot: 1, pose: q.pose }])); assert.deepEqual([d.round, d.list.length, d.list[1].slot], [3, 2, 1]);
  for (let i = 0; i < 3000; i++) { const b = new Uint8Array(Math.floor(Math.random() * 60)); for (let k = 0; k < b.length; k++) b[k] = Math.random() * 256; b[0] = 1 + (i & 1); readUp(b); readDown(b); }
  assert.equal(readUp(packUp(1, p).subarray(0, 12)), null); assert.ok(newer(3, 65530) && !newer(65530, 3)); assert.equal(clean(' a\u202eb\n ', 9), 'ab');
});
test('completar com bots: enche até 5, compra, sai para dar lugar a gente e passa para o novo dono', () => {
  const log = [], world = flat(), make = () => createServer({ world, random: Math.random, bots: true, send(to, m) { log.push([to, m]); } }), s = make(), run = (v, t) => { for (let i = 0; i < t * 20; i++) v.update(0.05); };
  const team = (v, side) => Array.from({ length: 12 }, (_, i) => v.person(`bot:${i + 1}`)).filter((p) => p?.side === side && p.in).length;
  s.room([{ id: 'a', name: 'A', side: 'tr' }, { id: 'b', name: 'B', side: 'tr' }]); s.start(); s.receive('a', { k: 'hi', s: 'x' }); s.receive('b', { k: 'hi', s: 'x' });
  assert.deepEqual([team(s, 'tr'), team(s, 'ct')], [3, 5]); assert.ok(!log.some(([to]) => String(to).startsWith('bot:'))); assert.equal(new Set(s.state.pl.map((p) => p.nm)).size, 10);
  s.room([{ id: 'a', side: 'tr' }, { id: 'b', side: 'tr' }, { id: 'c', name: 'C', side: 'ct' }]); s.receive('c', { k: 'hi', s: 'x' }); assert.equal(team(s, 'ct'), 4); assert.equal(s.person('c').in, true); // chegou na preparação
  const bot = s.state.pl.find((p) => p.bt && p.s === 'ct').id, tr = s.state.pl.find((p) => p.bt && p.s === 'tr').id; while (s.phase !== 'live') run(s, 0.1);
  const P = s.person(bot), Q = s.person(tr); for (let i = 1; i < 9 && Q.alive; i++) { s.receive(bot, { k: 'hit', n: i, s: i, v: tr, w: P.inv.pistol, a: 30, p: 'torso', d: P.pos.distanceTo(Q.pos) }); run(s, 0.4); } assert.equal(Q.alive, false); assert.equal(P.kills, 1);
  s.room([{ id: 'a', side: 'tr' }, { id: 'c', side: 'ct' }]); const r = s.state.rd; while (s.state.rd === r) run(s, 0.5); assert.deepEqual([team(s, 'tr'), team(s, 'ct')], [4, 4]); // B saiu
  const n = make(); assert.equal(n.restore(JSON.parse(JSON.stringify(s.saved))), true); n.room([{ id: 'c', side: 'ct' }]); n.receive('c', { k: 'hi', s: 'y' }); assert.equal(n.person(bot).kills, 1); assert.equal(team(n, 'ct'), 4);
  const m = n.state.rd; while (n.state.rd === m) run(n, 0.5); assert.deepEqual([team(n, 'tr'), team(n, 'ct')], [5, 4]);
});
test('quem passou muito tempo morto volta a andar na rodada seguinte', () => {
  const g = game(1, 1); g.live(); g.pose('c0', 0, 0); const P = g.P('c0'); assert.equal(P.pos.x, 0); g.s.lost('t0'); g.hi('t0'); const r = g.s.state.rd; while (g.s.state.rd === r) g.run(0.5);
  const at = P.poseAt; g.s.receive('c0', packUp(g.s.state.rd & 255, { time: 40000 + 5, x: 3, y: 0, z: 0, yaw: 0, pitch: 0, flags: F.ground, gun: 'usp' })); assert.equal(at, -1); assert.equal(P.pos.x, 3);
});
test('mensagem ruim não derruba nem muda a partida', () => {
  const g = game(1, 1); g.live();
  const junk = [null, 1, 'x', [], {}, { k: '__proto__' }, { k: 'constructor' }, { k: 'hit' }, { k: 'hit', v: 'c0', n: NaN, w: 'toString', p: 'head' }, { k: 'hit', v: 'c0', n: 1, s: 1, w: 'ak47', p: 'head', a: 1e9, d: 1 }, { k: 'buy', id: {} }, { k: 'buy', id: 'constructor' }, { k: 'drop', id: 'c4', p: [1, 2], v: [0, 0, 0] }, { k: 'drop', id: 'awp', p: [1, 2, 3], v: [0, 0, 0] }, { k: 'pick', u: 'x' }, { k: 'nade', id: 'he', o: [NaN, 0, 0], d: [1, 0, 0], v: [0, 0, 0], g: 1 }, { k: 'boom', g: 1, p: [0, 0, 0] }, { k: 'use', a: 7 }, { k: 'chat', x: { a: 1 } }];
  for (const j of junk) { g.s.receive('t0', j); g.s.receive('intruso', j); }
  g.run(0.5); assert.equal(g.P('c0').hp, 100); assert.equal(g.s.items.size, 0); assert.equal(g.s.phase, 'live'); assert.equal(g.s.has('intruso'), false);
});
test('preparação, compra e preços: vale a economia da casa', () => {
  const g = game(1, 1);
  assert.equal(g.s.phase, 'freeze'); assert.equal(g.s.state.tm, M.freezeFirst); assert.equal(g.P('t0').money, 800); assert.equal(g.P('t0').inv.pistol, 'glock'); assert.equal(g.P('c0').inv.pistol, 'usp'); assert.equal(g.P('c0').inv.knife, 'karambit'); assert.equal(g.P('t0').inv.bomb, 'c4');
  assert.equal(g.buy('t0', 'ak47'), 'pistol'); assert.equal(g.buy('t0', 'kit'), 'side'); assert.equal(g.buy('c0', 'kit'), ''); assert.equal(g.P('c0').money, 400);
  assert.equal(g.buy('t0', 'vest'), ''); assert.equal(g.P('t0').money, 150); assert.equal(g.buy('t0', 'he'), 'money');
  g.live(); assert.equal(g.buy('c0', 'he'), ''); g.run(M.buy + 0.5); assert.equal(g.buy('c0', 'flash'), 'time'); // tolerância com a rodada andando, depois fecha
});
test('loja: devolver pelo mesmo preço, colete só se furado e comprar jogando no chão', () => {
  const g = game(1, 1), q = g.P('t0'), sell = (w) => { g.s.receive('t0', { k: 'sell', id: w }); return g.inbox.t0.filter((m) => m.k === 'buy').at(-1).why; }, items = () => g.log.filter((l) => l[1].k === 'item').length;
  g.buy('t0', 'deagle'); assert.equal(q.money, 100); assert.equal(sell('deagle'), ''); assert.equal(q.money, 800); assert.equal(q.inv.pistol === 'deagle', false); assert.equal(sell('deagle'), 'sell'); assert.equal(sell('glock'), 'sell'); assert.equal(q.money, 800);
  g.buy('t0', 'he'); assert.equal(sell('he'), ''); assert.equal(sell('he'), 'sell'); assert.equal(q.money, 800);
  g.buy('t0', 'vest'); assert.equal(g.buy('t0', 'vest') !== '', true); assert.equal(sell('vest'), ''); assert.equal(q.vest, 0); assert.equal(q.money, 800);
  const n = items(); g.s.receive('t0', { k: 'buy', id: 'deagle', x: 1 }); assert.equal(q.money, 100); assert.notEqual(q.inv.pistol, 'deagle'); const drop = () => g.s.receive('t0', { k: 'drop', id: 'deagle', x: 1, p: [0, 1, 20], v: [0, 0, 0], m: 7, r: 35, t: 1 });
  drop(); assert.equal(items(), n + 1); drop(); assert.equal(items(), n + 1); assert.equal(sell('deagle'), 'sell'); // um presente pago, um só no chão, e sem dinheiro de volta
  q.money = 5000; g.buy('t0', 'vest'); q.vest = 60; q.helmet = true; assert.equal(sell('vest'), 'used'); assert.equal(g.buy('t0', 'vest'), ''); assert.equal(q.vest, 100); assert.equal(q.helmet, true); assert.equal(g.buy('t0', 'vest'), 'have');
});
test('acerto: colete, arma que tem, cadência, aliado e alvo morto', () => {
  const g = game(2, 1); g.buy('c0', 'vest'); g.live(); g.pose('t0', 0, 0); g.pose('t1', 0, 3); g.pose('c0', 5, 0);
  g.hit('t0', 'c0', 'ak47', 35); assert.equal(g.P('c0').hp, 100, 'não tem AK'); assert.equal(g.inbox.t0.at(-1).k, 'no');
  g.hit('t0', 'c0', 'glock', 20, 'torso', { h: 3 }); assert.equal(g.last('hurt').h, 3, 'no ar e varado chega a todos'); const a = armored('glock', 'torso', 20, { vest: 100 }); assert.equal(g.P('c0').hp, 100 - a.damage); assert.equal(g.P('c0').vest, a.vest);
  const m = g.last('hurt'); assert.equal(m.d, a.damage); assert.ok(m.dir[0] > 0.9, 'direção de quem atirou para quem levou');
  g.hit('t0', 'c0', 'glock', 900, 'leg'); assert.ok(m.hp - g.P('c0').hp <= 12, 'dano nunca passa do que a arma dá');
  const hp = g.P('c0').hp; for (let i = 0; i < 40; i++) g.hit('t1', 'c0', 'glock', 1, 'leg'); assert.ok(hp - g.P('c0').hp <= 6, 'cadência impossível é barrada');
  g.run(1); g.hit('t0', 't1', 'glock', 100, 'head'); assert.equal(g.P('t1').hp, 50, 'aliado: no máximo 50');
  g.run(1); const n = g.P('c0').hp; g.hit('t0', 'c0', 'glock', 20, 'torso', { d: 60 }); assert.equal(g.P('c0').hp, n, 'distância que não bate');
});
test('morte, prêmio, assistência e fim por eliminação', () => {
  const g = game(2, 2); g.live(); for (const [i, id] of ['t0', 't1', 'c0', 'c1'].entries()) g.pose(id, i * 2, 0);
  for (let i = 0; i < 3; i++) { g.hit('t0', 'c0', 'glock', 20); g.run(0.3); }
  const m0 = g.P('t1').money; g.kill('t1', 'c0'); assert.equal(g.P('t1').kills, 1); assert.equal(g.P('t0').assists, 1); assert.equal(g.P('c0').deaths, 1); assert.equal(g.last('hurt').as, 't0'); assert.equal(g.P('t1').money, m0 + killReward('glock'));
  assert.equal(g.s.phase, 'live'); g.kill('t1', 'c1'); assert.equal(g.s.phase, 'over'); assert.equal(g.s.state.sc.tr, 1);
  assert.equal(g.P('t1').money, m0 + 2 * killReward('glock') + M.money.winKills); assert.equal(g.P('c0').money, 800 + M.money.loss[0]);
});
test('troca de tiros: quem morreu primeiro não acerta mais ninguém', () => {
  const g = game(1, 1); g.live(); g.pose('t0', 0, 0); g.pose('c0', 5, 0);
  g.hit('t0', 'c0', 'glock', 100, 'head'); assert.equal(g.P('c0').alive, false);
  g.hit('c0', 't0', 'usp', 100, 'head'); assert.equal(g.P('t0').hp, 100); assert.equal(g.P('t0').alive, true); assert.equal(g.P('c0').kills, 0); // no mesmo instante
  g.run(0.2); g.hit('c0', 't0', 'usp', 22); assert.equal(g.P('t0').hp, 100);
});
test('guarda o que tem quem sobrevive; quem morre volta com a pistola do lado', () => {
  const g = game(1, 1); g.live(); g.pose('t0', 0, 0); g.pose('c0', 5, 0); g.kill('t0', 'c0'); g.next();
  assert.equal(g.s.state.rd, 2); assert.equal(g.buy('t0', 'ak47'), ''); assert.equal(g.buy('t0', 'vest'), ''); assert.equal(g.P('t0').money, 800 + 300 + 3500 - 2700 - 650); assert.equal(g.buy('t0', 'm4'), 'side');
  g.live(); g.pose('t0', 0, 0); g.pose('c0', 5, 0); g.kill('t0', 'c0'); g.next();
  assert.equal(g.P('t0').inv.primary, 'ak47'); assert.equal(g.P('t0').vest, 100); assert.equal(g.P('c0').inv.primary, null); assert.equal(g.P('c0').inv.pistol, 'usp'); assert.equal(priceOf('helmet', g.P('t0')), M.prices.refit);
});
test('C4: plantar leva 4 s, sair do lugar cancela, explode e mata por linha de visão', () => {
  const g = game(1, 2, { world: flat([30]) }); g.live(); g.pose('t0', 14, 0); g.pose('c0', 22, 0); g.pose('c1', 34, 0); // c1 atrás da parede em x = 30
  g.s.receive('t0', { k: 'use', a: 'plant' }); g.run(1); assert.equal(g.s.state.a.a, 'plant'); g.pose('t0', 15, 0); g.run(0.1); assert.equal(g.s.state.a, null); assert.ok(g.last('stop'));
  g.s.receive('t0', { k: 'use', a: 'plant' }); g.run(3.9); assert.equal(g.s.phase, 'live'); g.run(0.2); assert.equal(g.s.phase, 'planted'); assert.equal(g.s.state.b.s, 'A'); assert.equal(g.P('t0').money, 1100); assert.equal(g.P('t0').inv.bomb, null);
  g.pose('t0', -40, 0); g.run(M.bomb); assert.equal(g.s.phase, 'over'); assert.equal(g.s.state.r, 'bomb'); assert.equal(g.P('c0').alive, false); assert.equal(g.P('c1').hp, 100); assert.equal(g.P('t0').hp, 100); assert.equal(g.P('t0').kills, 0);
});
test('C4: desarmar em 8 s sem kit e 4 s com kit, só o CT e perto', () => {
  for (const kit of [false, true]) {
    const g = game(1, 1); if (kit) g.buy('c0', 'kit'); g.live(); g.pose('t0', 14, 0); g.s.receive('t0', { k: 'use', a: 'plant' }); g.run(4.1); g.pose('t0', 14, 4);
    g.s.receive('t0', { k: 'use', a: 'defuse' }); g.pose('c0', 20, 0); g.s.receive('c0', { k: 'use', a: 'defuse' }); g.run(1); assert.equal(g.s.state.a, null);
    g.pose('c0', 14.5, 0); g.run(kit ? 3.9 : 7.9); assert.equal(g.s.phase, 'planted'); g.run(0.2); assert.equal(g.s.state.r, 'defuse'); assert.equal(g.s.state.sc.ct, 1); assert.equal(g.P('c0').money, 800 - (kit ? 400 : 0) + 300 + M.money.win);
  }
});
test('tempo acaba: CT vence; TR todo morto com a C4 armada não acaba a rodada', () => {
  const g = game(1, 1); g.live(); g.run(M.round + 0.1); assert.equal(g.s.state.r, 'time'); assert.equal(g.s.state.w, 'ct'); g.next(); g.live();
  g.pose('t0', 14, 0); g.pose('c0', 14, 3); g.s.receive('t0', { k: 'use', a: 'plant' }); g.run(4.1); g.kill('c0', 't0'); assert.equal(g.s.phase, 'planted');
});
test('itens: um só pega, C4 cai de quem morre ou solta, CT não pega', () => {
  const g = game(2, 1); g.live(); for (const id of ['t0', 't1', 'c0']) g.pose(id, 0, 0);
  g.s.receive('t0', { k: 'drop', id: 'c4', m: 1, r: 0, p: [0, 1, 0], v: [0, 1, 0], t: 5 }); const it = g.last('item'); assert.equal(it.id, 'c4'); assert.equal(it.t, 5); assert.equal(g.s.state.b.st, 'dropped');
  g.s.receive('c0', { k: 'pick', u: it.u }); assert.equal(g.inbox.c0.at(-1).k, 'nopick'); g.s.receive('t1', { k: 'pick', u: it.u }); g.s.receive('t0', { k: 'pick', u: it.u });
  assert.equal(g.last('pick').by, 't1'); assert.equal(g.inbox.t0.filter((m) => m.k === 'nopick').length, 1); assert.equal(g.s.state.b.c, 't1');
  g.s.receive('t0', { k: 'drop', id: 'awp', m: 5, r: 5, p: [0, 1, 0], v: [0, 0, 0], t: 6 }); assert.equal(g.s.items.size, 0, 'não solta o que não tem');
  g.kill('c0', 't1'); g.run(2); assert.equal(g.s.state.b.st, 'dropped', 'sem aviso do morto, o servidor larga por ele'); assert.equal([...g.s.items.values()].filter((i) => i.id === 'c4').length, 1);
});
test('granada: dano do servidor, uma por compra, aliado leva metade', () => {
  const g = game(2, 1); assert.equal(g.buy('t0', 'he'), ''); assert.equal(g.buy('t0', 'he'), 'have'); g.live(); g.pose('t0', 0, 10); g.pose('t1', 2, 0); g.pose('c0', 0, 1.5);
  const n = { k: 'nade', id: 'he', g: 1, o: [0, 1.6, 10], d: [0, 0, -1], v: [0, 0, 0] }; g.s.receive('t0', n); g.s.receive('t0', { ...n, g: 2 }); assert.equal(g.log.filter((l) => l[1].k === 'nade').length, 1);
  g.run(1); g.s.receive('t0', { k: 'boom', g: 1, p: [0, 0.06, 0] }); g.s.receive('t0', { k: 'boom', g: 1, p: [0, 0.06, 0] });
  assert.ok(g.P('c0').hp < 30 && g.P('c0').hp >= 0); assert.ok(g.P('t1').hp >= 50 && g.P('t1').hp < 100); assert.equal(g.P('t0').hp, 100); assert.equal(g.log.filter((l) => l[1].k === 'hurt').length, 2);
});
test('granada de quem já morreu estoura, mas não machuca', () => {
  const g = game(2, 1); assert.equal(g.buy('t0', 'he'), ''); g.live(); g.pose('t0', 0, 10); g.pose('t1', 30, 30); g.pose('c0', 0, 1.5);
  g.s.receive('t0', { k: 'nade', id: 'he', g: 1, o: [0, 1.6, 10], d: [0, 0, -1], v: [0, 0, 0] }); g.run(0.5); g.kill('c0', 't0'); assert.equal(g.P('t0').alive, false); g.run(0.5);
  g.s.receive('t0', { k: 'boom', g: 1, p: [0, 0.06, 0] }); assert.equal(g.P('c0').hp, 100);
});
test('matar aliados: castigo de 5, 10 e 15 s e expulsão no quarto', () => {
  const g = game(5, 1); g.live(); const m0 = g.P('t0').money;
  for (let i = 1; i <= 4; i++) { g.pose('t0', 0, 0); g.pose(`t${i}`, 2, 0); for (let k = 0; k < 6 && g.P(`t${i}`).alive; k++) { g.hit('t0', `t${i}`, 'glock', 50, 'head'); g.run(0.4); } if (i === 1) assert.equal(g.P('t0').money, m0 - 300); }
  assert.equal(g.P('t0').kicked, true); assert.equal(g.inbox.t0.filter((m) => m.k === 'kick').length, 1); assert.deepEqual(g.inbox.t0.filter((m) => m.k === 'tk').map((m) => m.t), [5, 10, 15]); assert.equal(g.s.state.w, 'ct');
  g.next(); assert.equal(g.P('t0').in, false);
});
test('queda e volta: assiste até a próxima rodada, com dinheiro e placar guardados', () => {
  const g = game(2, 2); g.live(); for (const [i, id] of ['t0', 't1', 'c0', 'c1'].entries()) g.pose(id, i * 2, 0);
  g.kill('t0', 'c0'); const cash = g.P('t0').money; g.s.lost('t0'); assert.equal(g.s.state.b.st, 'dropped', 'quem cai larga a C4'); assert.equal(g.P('t0').deaths, 0); assert.equal(g.s.phase, 'live');
  g.run(3); g.hi('t0', 'b'); assert.equal(g.P('t0').in, false); assert.equal(g.inbox.t0.at(-2).k, 'hi'); g.kill('t1', 'c1'); g.next();
  assert.equal(g.P('t0').in, true); assert.equal(g.P('t0').kills, 1); assert.equal(g.P('t0').money, cash, 'quem estava fora não ganha o prêmio da rodada');
  const u = g.P('t0'); g.hi('t0', 'b'); assert.equal(u.in, true, 'mesma sessão só recebe o estado de novo');
});
test('entrou no meio: assiste e joga a próxima; saiu da sala: some', () => {
  const g = game(1, 1); g.live(); g.s.room([...g.members, { id: 'c9', name: 'Nova', side: 'ct' }]); g.hi('c9'); assert.equal(g.P('c9').in, false);
  g.pose('t0', 0, 0); g.pose('c0', 3, 0); g.kill('t0', 'c0'); assert.equal(g.s.phase, 'over'); g.next(); assert.equal(g.P('c9').in, true);
  g.s.room([...g.members]); assert.equal(g.P('c9').in, false); g.s.receive('c9', { k: 'chat', x: 'oi' }); assert.equal(g.last('chat'), undefined);
});
test('lado vazio: espera 30 s e dá a vitória ao outro; se voltar, continua', () => {
  const g = game(1, 1); g.live(); g.s.lost('c0'); assert.equal(g.s.phase, 'over'); g.next(); g.run(5); assert.equal(g.s.phase, 'freeze'); const t = g.s.state.tm; g.run(1); assert.equal(g.s.state.tm, t); assert.ok(g.s.state.wait > 0);
  g.hi('c0', 'z'); g.run(0.1); assert.equal(g.P('c0').in, true); assert.equal(g.s.state.wait, 0); g.live();
  g.s.lost('c0'); g.run(36); assert.equal(g.s.phase, 'end'); assert.equal(g.s.state.w, 'tr'); assert.equal(g.s.state.r, 'left');
  const h = game(1, 1, { enter: false }); h.hi('t0'); h.run(59); assert.equal(h.s.phase, 'freeze'); h.run(2); assert.equal(h.s.phase, 'end');
});
test('partida completa: 7 rodadas, troca de lado depois da 6ª, economia zerada', () => {
  const g = game(3, 2); let swaps = 0;
  for (let r = 1; r <= 13 && g.s.phase !== 'end'; r++) {
    const flip = r > M.swapAfter; if (r === M.swapAfter + 1) { swaps++; assert.equal(g.P('t0').side, 'ct'); assert.equal(g.P('t0').money, 800); assert.equal(g.P('t0').inv.pistol, 'usp'); assert.equal(g.P('t0').inv.primary, null); assert.equal(g.s.state.sc.ct, 4); assert.equal(g.s.state.sc.tr, 2); assert.equal(g.s.state.ps, true); assert.equal(g.P('c0').inv.bomb, 'c4'); }
    g.live(); const aWins = r % 3 !== 0; for (const [i, m] of g.members.entries()) g.pose(m.id, i * 2, 0);
    for (const m of g.members) if (m.id.startsWith(aWins ? 'c' : 't')) g.kill(aWins ? 't0' : 'c0', m.id);
    assert.equal(g.s.state.w, aWins !== flip ? 'tr' : 'ct'); g.next();
  }
  assert.equal(swaps, 1); assert.equal(g.s.phase, 'end'); assert.equal(g.s.state.w, 'ct'); assert.equal(g.s.state.sc.ct, 7); assert.equal(g.last('end').r, 'score');
});
test('desempate: 6 a 6 vira melhor de 3 trocando de lado, com 10.000', () => {
  const g = game(1, 1); let a = 0, b = 0;
  for (let r = 1; r <= 12; r++) { g.live(); g.pose('t0', 0, 0); g.pose('c0', 3, 0); const w = r % 2; g.kill(w ? 't0' : 'c0', w ? 'c0' : 't0'); w ? a++ : b++; if (r === 12) break; g.next(); }
  g.next(); assert.equal(g.s.state.ot, true); assert.equal(g.s.state.nd, 8); assert.equal(g.P('t0').money, 10000); assert.equal(g.P('t0').side, 'tr'); assert.equal(g.s.state.tm, M.freeze);
  for (let r = 0; r < 2; r++) { g.live(); g.pose('t0', 0, 0); g.pose('c0', 3, 0); g.kill('t0', 'c0'); g.next(); } assert.equal(g.s.phase, 'end'); assert.equal(g.s.state.w, g.P('t0').side);
});
test('dono caiu: outro retoma do começo da rodada com placar, dinheiro e armas', () => {
  const g = game(2, 2); g.live(); for (const [i, m] of g.members.entries()) g.pose(m.id, i * 2, 0); g.kill('t0', 'c0'); g.kill('t0', 'c1'); g.next(); g.buy('t0', 'galil'); g.live(); g.kill('t0', 'c0');
  const saved = JSON.parse(JSON.stringify(g.last('save').d)), h = game(0, 0); const out = [], s = createServer({ world: flat(), random: () => 0, send: (to, m) => out.push(m) });
  assert.equal(s.restore({ v: 1 }), false); assert.equal(s.restore(null), false); assert.equal(s.restore(saved), true); s.room(g.members.slice(1)); for (const m of g.members.slice(1)) s.receive(m.id, { k: 'hi', s: 'n' });
  assert.equal(s.state.rd, 2); assert.equal(s.state.sc.tr, 1); assert.equal(s.phase, 'freeze'); assert.equal(s.person('t1').money, 800 + M.money.winKills); assert.equal(s.person('t0').kills, 2); assert.equal(s.person('t0').on, false); assert.equal(s.person('t1').inv.bomb, 'c4'); assert.equal(s.person('c0').in, true);
  s.room(g.members); s.receive('t0', { k: 'hi', s: 'x' }); assert.equal(s.person('t0').in, true); assert.equal(s.person('t0').money, saved.people[0].money); void h;
});
test('dono caiu depois do ponto e antes da rodada seguinte: o ponto fica', () => {
  const g = game(1, 1); g.live(); g.pose('t0', 0, 0); g.pose('c0', 3, 0); g.kill('t0', 'c0'); assert.equal(g.s.phase, 'over'); const saved = JSON.parse(JSON.stringify(g.last('save').d));
  const s = createServer({ world: flat(), random: () => 0, send() {} }); assert.equal(s.restore(saved), true); s.room(g.members); for (const m of g.members) s.receive(m.id, { k: 'hi', s: 'n' });
  g.next(); assert.equal(s.phase, 'freeze'); assert.equal(s.state.rd, 2); assert.deepEqual(s.state.sc, { tr: 1, ct: 0 }); for (const id of ['t0', 'c0']) assert.equal(s.person(id).money, g.P(id).money, id);
});
test('chat: equipe só para a equipe, com freio', () => {
  const g = game(1, 1); g.run(0.5); g.s.receive('t0', { k: 'chat', x: '<b>oi</b>', t: 1 }); g.s.receive('t0', { k: 'chat', x: 'de novo', t: 0 }); assert.equal(g.inbox.c0.filter((m) => m.k === 'chat').length, 0); assert.equal(g.inbox.t0.filter((m) => m.k === 'chat').length, 1);
});
test('5 contra 5: partida inteira simulada, custo por quadro', () => {
  const g = game(5, 5); let frames = 0, spent = 0, kinds = 0;
  for (let r = 0; r < 15 && g.s.phase !== 'end'; r++) {
    g.live(); const t0 = performance.now(); let f = 0;
    for (let i = 0; i < 300; i++) { for (const [k, m] of g.members.entries()) g.pose(m.id, k * 2 + Math.sin(i / 20), 0); g.s.update(1 / 30); g.s.flush(); f++; }
    spent += performance.now() - t0; frames += f;
    const w = g.P('t0').side; for (const m of g.members) if (g.P(m.id).side !== w && g.P(m.id).in) g.kill('t0', m.id); g.next(); kinds++;
  }
  assert.equal(g.s.phase, 'end'); assert.equal(kinds, 7); console.log(`       servidor 5x5: ${(spent / frames).toFixed(3)} ms por quadro com 10 posições chegando`); assert.ok(spent / frames < 1);
});
console.log(`${ok} testes passaram`);
