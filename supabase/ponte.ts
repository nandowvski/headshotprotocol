// Função `ponte`: liga os jogadores de uma sala pela Cloudflare, sem ninguém ver o IP de ninguém. A chave nunca sai daqui.
// Aceita os dois tipos de chave: TURN (devolve credenciais) ou app do SFU (abre sessões e canais de dados, um pedido por vez).
import { createClient } from 'jsr:@supabase/supabase-js@2';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const say = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
// Aceita o valor colado com espaços, aspas ou o nome na frente.
const clean = (v?: string) => (v ?? '').trim().replace(/^[A-Z_]+\s*[=:]\s*/, '').replace(/^Bearer\s+/i, '').replace(/["'\s]/g, '');
const API = 'https://rtc.live.cloudflare.com/v1';
let kind = ''; // 'turn' ou 'sfu', descoberto uma vez

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: who } = await db.auth.getUser((req.headers.get('authorization') ?? '').replace(/^Bearer /i, ''));
  if (!who?.user) return say(401, { error: 'sem_login' });
  const p = who.user.id;
  let id = clean(Deno.env.get('TURN_KEY_ID')), key = clean(Deno.env.get('TURN_KEY_API_TOKEN'));
  if (!id || !key) { // salvos com outro nome: reconhece pelo formato
    const mine = Object.entries(Deno.env.toObject()).filter(([n]) => !/^(SUPABASE_|SB_|DENO_)/.test(n));
    const like = (re: RegExp) => mine.map(([, v]) => clean(v)).find((v) => re.test(v)) ?? '';
    id ||= like(/^[0-9a-f]{32}$/); key ||= like(/^[0-9a-f]{64}$/);
    if (!id || !key) { console.error('sem chave; nomes salvos:', mine.map(([n]) => n).join(' ')); return say(503, { error: 'ponte_sem_chave' }); }
  }
  if (id.length > key.length) [id, key] = [key, id]; // salvos trocados
  const call = (path: string, method = 'POST', body?: unknown) => fetch(`${API}/${path}`, { method, headers: { Authorization: `Bearer ${key}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const app = `apps/${encodeURIComponent(id)}/sessions`;
  const allowed = async () => (await db.rpc('relay_allowed', { p })).data === true;
  const bad = async (r: Response, step: string) => { console.error('cloudflare', step, r.status, (await r.text()).slice(0, 200)); return say(502, { error: 'ponte_falhou', step }); };
  let b: Record<string, unknown> = {};
  try { b = (await req.json()) ?? {}; } catch { /* pedido sem corpo */ }

  if (!b.op) {
    if (kind !== 'sfu') {
      if (!await allowed()) return say(403, { error: 'ponte_no_limite' });
      const r = await call(`turn/keys/${encodeURIComponent(id)}/credentials/generate-ice-servers`, 'POST', { ttl: 14400 });
      if (r.ok) { kind = 'turn'; return say(200, await r.json()); }
      if (r.status !== 404) return bad(r, 'turn');
      const s = await call(`${app}/new`); if (!s.ok) return bad(s, 'chave');
      kind = 'sfu';
    }
    return say(200, { sfu: true });
  }
  if (b.op === 'open') {
    if (!await allowed()) return say(403, { error: 'ponte_no_limite' });
    const r = await call(`${app}/new`); if (!r.ok) return bad(r, 'sessao');
    const { sessionId } = await r.json();
    const e = await call(`${app}/${sessionId}/datachannels/establish`, 'POST', { dataChannel: { location: 'remote', dataChannelName: 'server-events' } }); if (!e.ok) return bad(e, 'transporte');
    const { sessionDescription } = await e.json();
    await db.rpc('sfu_save', { p, sid: sessionId });
    return say(200, { sid: sessionId, sdp: sessionDescription?.sdp });
  }
  const sid = String(b.sid ?? ''), other = b.other === undefined ? null : String(b.other);
  if (!/^[\w-]{8,128}$/.test(sid) || (other !== null && !/^[\w-]{8,128}$/.test(other))) return say(400, { error: 'pedido' });
  if ((await db.rpc('sfu_ok', { p, sid, other })).data !== true) return say(403, { error: 'fora_da_sala' });
  if (b.op === 'answer') {
    if (typeof b.sdp !== 'string' || b.sdp.length > 20000) return say(400, { error: 'pedido' });
    const r = await call(`${app}/${sid}/renegotiate`, 'PUT', { sessionDescription: { type: 'answer', sdp: b.sdp } }); if (!r.ok) return bad(r, 'resposta');
    return say(200, { ok: true });
  }
  if (b.op === 'pub' || b.op === 'sub') { // dois canais por ligação: `name`-s garante a entrega, `name`-q pode perder
    const name = String(b.name ?? ''); if (!/^[\w-]{4,80}$/.test(name) || (b.op === 'sub' && !other)) return say(400, { error: 'pedido' });
    const where = b.op === 'pub' ? { location: 'local' } : { location: 'remote', sessionId: other, canReply: true };
    const r = await call(`${app}/${sid}/datachannels/new`, 'POST', { dataChannels: [{ ...where, dataChannelName: `${name}-s`, ordered: true }, { ...where, dataChannelName: `${name}-q`, ordered: false, maxRetransmits: 0 }] });
    if (!r.ok) return bad(r, String(b.op));
    const { dataChannels: d } = await r.json();
    if (!Number.isInteger(d?.[0]?.id) || !Number.isInteger(d?.[1]?.id)) { console.error('cloudflare', b.op, JSON.stringify(d).slice(0, 300)); return say(502, { error: 'ponte_falhou', step: b.op }); }
    return say(200, { ids: [d[0].id, d[1].id] });
  }
  return say(400, { error: 'pedido' });
});
