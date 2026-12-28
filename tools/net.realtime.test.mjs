// node tools/net.realtime.test.mjs : dois jogadores de mentira numa sala de verdade, só pelo Supabase (sem a ponte). Usa contas que já existem:
//   HP_NOME1, HP_SENHA1, HP_NOME2, HP_SENHA2 no ambiente (nunca no repositório). HP_HTTP=1 testa o caminho de 3 e 4 jogadores.
import assert from 'node:assert/strict';
import { createAccount } from '../src/net/account.js';
import { createServer } from '../src/net/server.js';
import { createRealtime } from '../src/net/transport.js';
import { fakePlayer, flatWorld } from './net.rig.mjs';
const E = process.env, need = ['HP_NOME1', 'HP_SENHA1', 'HP_NOME2', 'HP_SENHA2'].filter((k) => !E[k]);
if (need.length) { console.log(`Faltam variáveis de ambiente: ${need.join(', ')}. Nada foi testado.`); process.exit(2); }
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const A = createAccount({ storage: store() }), B = createAccount({ storage: store() }), rest = (ms) => new Promise((r) => setTimeout(r, ms)), DT = 1 / 60, SECS = 20;
const until = async (fn, s, what) => { const t = performance.now(); while (!fn()) { if (performance.now() - t > s * 1000) throw new Error(`não aconteceu: ${what}`); await rest(20); } };
let T = [], timer = 0;
try {
  await A.signIn(E.HP_NOME1, E.HP_SENHA1); await B.signIn(E.HP_NOME2, E.HP_SENHA2);
  const code = await A.call('create_room', { is_private: true }); await B.call('join_room', { room: code });
  await A.call('set_side', { to_side: 'tr' }); await B.call('set_side', { to_side: 'ct' }); await A.call('set_ready', { is_ready: true }); await B.call('set_ready', { is_ready: true }); await A.call('start_match');
  const a = A.user.id, b = B.user.id, players = E.HP_HTTP ? 3 : 2;
  T = [createRealtime({ client: A.client, code, self: a, host: a, players }), createRealtime({ client: B.client, code, self: b, host: a, players })];
  const s = createServer({ world: flatWorld(), send(to, m, fast) { if (to !== a) T[0].send(to, m, fast); } }); s.room([{ id: a, name: 'A', side: 'tr' }, { id: b, name: 'B', side: 'ct' }]); s.start(); s.receive(a, { k: 'hi', s: 'a' });
  let poses = 0, welcome = false, sent = 0, arrived = 0, measuring = false, refused = 0; const got = new Set(), play = T.map((t, i) => fakePlayer(i, t.rate));
  T[0].on('message', (from, m) => { if (from !== b) refused++; if (m instanceof Uint8Array && measuring) arrived++; s.receive(from, m); });
  T[1].on('message', (_, m) => { if (m instanceof Uint8Array) { if (measuring) poses++; } else { got.add(m.k); if (m.k === 'hi') welcome = true; } });
  let last = performance.now(), flush = 0, hi = 0;
  timer = setInterval(() => {
    const n = performance.now(), dt = Math.min((n - last) / 1000, 0.2); last = n;
    if (!welcome && (hi -= dt) <= 0) { hi = 1; T[1].send(a, { k: 'hi', s: 'b' }); }
    const p = play[0](dt, s.state.rd), q = play[1](dt, s.state.rd); if (p) s.receive(a, p); if (q && welcome) { T[1].send(a, q, true); if (measuring) sent++; }
    s.update(dt); if ((flush -= dt) <= 0) { flush = 1 / T[0].rate; s.flush(); } T.forEach((t) => t.tick(dt));
  }, DT * 1000);
  await until(() => welcome && T[0].ready, 20, 'os dois se ligarem'); await until(() => s.phase === 'live', 40, 'rodada valendo'); await rest(2000);
  const before = T.map((t) => t.stats.sent), at = performance.now(); measuring = true; await rest(SECS * 1000); measuring = false;
  const secs = (performance.now() - at) / 1000, out = T.map((t, i) => (t.stats.sent - before[i]) / secs), quota = (out[0] + out[1]) * 2; // 1x1: cada envio tem uma entrega
  console.log(`código da sala ok; ida e volta ${T[1].rtt(a)?.toFixed(0)} ms; dono ${out[0].toFixed(1)} e convidado ${out[1].toFixed(1)} envios/s; cota ${quota.toFixed(1)} mensagens/s; posições no convidado ${(poses / secs).toFixed(1)}/s; do convidado para o dono chegaram ${arrived} de ${sent}`);
  assert.ok(quota < 70, 'passou da cota'); assert.ok(poses / secs > T[0].rate * 0.6, 'posições do dono não chegam'); assert.ok(arrived > sent * 0.8, 'posições do convidado se perdem'); assert.equal(refused, 0); assert.ok(got.has('round') || got.has('hi'));
  console.log('TUDO OK');
} catch (e) { process.exitCode = 1; console.log('FALHA', e.message); } finally {
  clearInterval(timer); T.forEach((t) => t.close()); await rest(400);
  for (const c of [B, A]) await c.call('leave_room').catch(() => {});
  process.exit();
}
