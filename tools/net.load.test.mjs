// node tools/net.load.test.mjs : mensagens e bytes por segundo, no servidor de verdade com jogadores de mentira. Relógio simulado.
import assert from 'node:assert/strict';
import { createServer } from '../src/net/server.js';
import { createRealtime, realtimeRate } from '../src/net/transport.js';
import { fakePlayer, flatWorld } from './net.rig.mjs';
const size = (m) => (m instanceof Uint8Array ? m.length : JSON.stringify(m).length), DT = 1 / 60, SECS = 60;
const members = (n) => Array.from({ length: n * 2 }, (_, i) => ({ id: `00000000-0000-4000-8000-00000000000${i}`, name: `Jogador${i}`, side: i % 2 ? 'ct' : 'tr' }));
for (const n of [1, 2, 3, 5]) { // rtc: 30 por segundo
  const list = members(n), ids = list.map((m) => m.id), host = ids[0]; let up = 0, upN = 0, down = 0, downN = 0, peak = 0, second = 0, at = 0;
  const s = createServer({ world: flatWorld(), send(to, m) { const k = to === null ? ids.length - 1 : to === host ? 0 : 1; down += size(m) * k; downN += k; second += size(m) * k; } });
  s.room(list); s.start(); for (const id of ids) s.receive(id, { k: 'hi', s: 'x' });
  const play = ids.map((_, i) => fakePlayer(i, 30)); while (s.phase !== 'live') s.update(DT);
  down = downN = 0; let flush = 0, cost = 0, hits = 0;
  for (let t = 0; t < SECS; t += DT) {
    const t0 = performance.now();
    ids.forEach((id, i) => { const b = play[i](DT, s.state.rd); if (b) { s.receive(id, b); if (i) { up += b.length; upN++; } } });
    if (Math.random() < DT * n) { const a = Math.floor(Math.random() * ids.length); s.receive(ids[a], { k: 'hit', n: ++hits, s: hits, v: ids[(a + 1) % ids.length], w: 'glock', a: 0.6, p: 'leg', d: 5 }); }
    s.update(DT); if ((flush -= DT) <= 0) { flush += 1 / 30; s.flush(); } cost += performance.now() - t0;
    if ((at += DT) >= 1) { peak = Math.max(peak, second); second = 0; at = 0; }
  }
  const k = ids.length - 1; console.log(`rtc ${n}x${n}: dono envia ${(downN / SECS).toFixed(0)} msgs/s, ${(down / SECS / 1000).toFixed(1)} KB/s (pico ${(peak / 1000).toFixed(1)}); cada um dos outros recebe ${(down / SECS / 1000 / k).toFixed(2)} KB/s e envia ${(upN / SECS / k).toFixed(0)} msgs/s, ${(up / SECS / 1000 / k).toFixed(2)} KB/s; servidor ${(cost / SECS * DT * 1000 / 1000).toFixed(3)} ms por quadro`);
  assert.ok(down / SECS < 70000);
}
/** Supabase de mentira: conta cada envio e cada entrega, como a cota deles. */
function fakeSupabase(count) {
  const topics = new Map();
  return () => ({
    channel(topic) { const on = {}, c = { state: 'closed', topic, on(_, { event }, fn) { on[event] = fn; return c; }, subscribe(f) { c.state = 'joined'; if (!topics.has(topic)) topics.set(topic, new Set()); topics.get(topic).add(c); queueMicrotask(() => f('SUBSCRIBED')); return c; }, send({ event, payload }) { const text = JSON.stringify(payload); count(1, text.length); for (const o of topics.get(topic)) if (o !== c) { count(1, 0); o.take(event, JSON.parse(text)); } }, take(e, payload) { on[e]?.({ payload }); }, httpSend(event, payload) { const text = JSON.stringify(payload); count(1, text.length); const go = () => { for (const o of topics.get(topic) ?? []) { count(1, 0); o.take(event, JSON.parse(text)); } }; return new Promise((r) => { const wait = (k) => (k ? setImmediate(wait, k - 1) : (go(), r())); wait(Math.floor(Math.random() * 12)); }); } }; return c; },
    removeChannel(c) { topics.get(c.topic)?.delete(c); return Promise.resolve(); },
  });
}
for (const [a, b] of [[1, 1], [1, 2], [2, 2]]) for (const moving of [true, false]) { // só Supabase
  let msgs = 0, bytes = 0, worst = 0, sec = 0, got = 0; const client = fakeSupabase((n, size0) => { msgs += n; sec += n; bytes += size0; });
  const list = members(3).slice(0, a + b).map((m, i) => ({ ...m, side: i < a ? 'tr' : 'ct' })), ids = list.map((m) => m.id), host = ids[0], T = ids.map((id) => createRealtime({ client: client(), code: 'ABC234', self: id, host, players: ids.length }));
  await new Promise((r) => setTimeout(r, 5));
  const s = createServer({ world: flatWorld(), send(to, m, fast) { if (to !== host) T[0].send(to, m, fast); } }); s.room(list); s.start();
  T[0].on('message', (from, m) => s.receive(from, m)); T.slice(1).forEach((t) => t.on('message', () => got++)); s.receive(host, { k: 'hi', s: 'x' }); T.slice(1).forEach((t) => t.send(host, { k: 'hi', s: 'x' }));
  const play = ids.map((_, i) => fakePlayer(i, T[i].rate)); const tick = () => { s.update(DT); T.forEach((t) => t.tick(DT)); }; while (s.phase !== 'live') { tick(); await new Promise(setImmediate); }
  msgs = bytes = sec = 0; let at = 0, flush = 0, hits = 0;
  for (let t = 0; t < SECS; t += DT) {
    ids.forEach((id, i) => { const p = play[i](DT, s.state.rd, moving); if (p) { if (i) T[i].send(host, p, true); else s.receive(id, p); } });
    if (moving && Math.random() < DT * 5) { hits++; T[1].send(host, { k: 'hit', n: hits, s: hits, v: host, w: 'usp', a: 0.6, p: 'leg', d: 5 }); }
    if ((flush -= DT) <= 0) { flush += 1 / T[0].rate; s.flush(); } tick(); await new Promise(setImmediate); // o HTTP de mentira demora até 0,2 s e troca a ordem
    if ((at += DT) >= 1) { worst = Math.max(worst, sec); sec = 0; at = 0; }
  }
  console.log(`realtime ${a}x${b} ${moving ? 'em combate' : 'todos parados'}: ${realtimeRate(ids.length)} envios/s por jogador no máximo; ${(msgs / SECS).toFixed(1)} mensagens/s da cota (pior segundo ${worst}), ${(bytes / SECS / 1000).toFixed(1)} KB/s`);
  assert.ok(msgs / SECS <= 70 && worst <= 80, 'passou da cota'); assert.ok(got > 0); assert.equal([...ids].every((id) => s.connected(id)), true, 'todos entraram');
}
process.exit(0);
