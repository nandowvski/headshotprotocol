// Resumo do dano da rodada (Destruição): quanto o jogador causou e levou, de quem e onde pegou.
// Quem avisa é a partida, pelo evento `wound { victim, by, part, amount, blast, weapon }`, só com golpe que valeu.
const PLACES = { head: 'cabeça', torso: 'tronco', arm: 'braço', thigh: 'coxa', leg: 'perna' };
const FULL = 100;

/** Contas, sem tela: dado um golpe, soma em dealt ou taken. Dano além da vida que restava não conta. */
export function createLedger() {
  const left = new Map(), dealt = new Map(), taken = new Map();
  const total = (m) => { let n = 0; for (const r of m.values()) n += r.amount; return Math.round(n); };
  function add(m, who, name, ally, e, amount) {
    let r = m.get(who); if (!r) m.set(who, r = { name, ally, amount: 0, places: new Map(), marks: [] });
    const at = e.weapon === 'c4' ? '' : e.blast ? 'explosão' : PLACES[e.part] ?? 'tronco'; // C4: o nome da linha já diz
    if (e.blast || e.weapon === 'c4') r.marks.push('blast'); else r.marks.push(e.part in PLACES ? e.part : 'torso');
    r.amount += amount; if (at) r.places.set(at, (r.places.get(at) ?? 0) + 1);
  }
  return {
    dealt, taken, get given() { return total(dealt); }, get got() { return total(taken); },
    reset() { left.clear(); dealt.clear(); taken.clear(); },
    /** Devolve true se o golpe é assunto do jogador. */
    hit(e) {
      const life = left.get(e.victim) ?? FULL, amount = Math.min(e.amount, life); if (!(amount > 0)) return false;
      left.set(e.victim, life - amount);
      if (e.victim === 'player') { const by = e.by && e.by !== 'player' ? e.by : null; add(taken, by ?? e.weapon ?? '', by?.name ?? (e.weapon === 'c4' ? 'C4' : 'Outro'), by?.team === 'ally', e, amount); return true; }
      if (e.by !== 'player') return false;
      add(dealt, e.victim, e.victim.name, e.victim.team === 'ally', e, amount); return true;
    },
  };
}
export const placesText = (r) => [...r.places].map(([k, n]) => (n > 1 ? `${k} x${n}` : k)).join(', ');

// ---------- Bonequinhos: verde = tiros que dei, vermelho = tiros que levei ----------
const SVG = 'http://www.w3.org/2000/svg', KEEP = 10; // KEEP: segundos na tela depois que a rodada seguinte começa (Nando, 30/12)
// Silhueta de 60 x 120 e onde cai cada marca. Várias no mesmo lugar abrem em volta dele.
const BODY = 'M30 4a9 9 0 0 1 9 9c0 5-3 9-5 10v3l10 3c4 1 6 4 6 8l3 25c0 4-6 5-7 1l-4-20v19l-1 14-2 36c0 5-9 5-9 0l-1-33-1 33c0 5-9 5-9 0l-2-36-1-14V43l-4 20c-1 4-7 3-7-1l3-25c0-4 2-7 6-8l10-3v-3c-2-1-5-5-5-10a9 9 0 0 1 9-9Z';
const SPOT = { head: [[30, 13]], torso: [[30, 42]], arm: [[11, 50], [49, 50]], thigh: [[24, 76], [36, 76]], leg: [[24, 100], [36, 100]] };
const FAN = [[0, 0], [5, 3], [-5, 4], [3, -6], [-4, -6], [0, 9], [8, -3], [-8, -2]], MOST = 24;
function doll(kind, marks) {
  const s = document.createElementNS(SVG, 'svg'), add = (tag, o) => { const e = document.createElementNS(SVG, tag); for (const k in o) e.setAttribute(k, o[k]); s.append(e); };
  s.setAttribute('viewBox', '0 0 60 120'); s.setAttribute('class', `boneco ${kind}`); add('path', { d: BODY });
  const n = {};
  for (const m of marks.slice(-MOST)) {
    if (m === 'blast') { add('circle', { class: 'onda', cx: 30, cy: 46, r: 13 }); continue; }
    const at = SPOT[m] ?? SPOT.torso, i = n[m] = (n[m] ?? -1) + 1, p = at[i % at.length], f = FAN[Math.floor(i / at.length) % FAN.length], k = m === 'torso' ? 1 : 0.55;
    add('circle', { class: 'tiro', cx: p[0] + f[0] * k, cy: p[1] + f[1] * k, r: 4.8 });
  }
  return s;
}

/** Quadro do dano, para qualquer modo: wound(evento `wound`) soma; show(segundos) abre; next() começa conta nova e deixa o quadro velho mais 10 s; update(dt) por quadro. */
export function createDamageReport(box) {
  const log = createLedger(), el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  let open = false, left = Infinity;
  function part(kind, title, sum, rows) {
    const side = el('section', kind), text = el('div'), head = el('h4'); head.append(el('span', '', title), el('b', '', sum));
    text.append(head, ...[...rows.values()].sort((a, b) => b.amount - a.amount).slice(0, 5).map((r) => { const p = el('p', r.ally ? 'ally' : ''); p.append(el('span', 'n', r.name), el('small', '', placesText(r)), el('b', '', Math.max(1, Math.round(r.amount)))); return p; }));
    side.append(doll(kind, [...rows.values()].flatMap((r) => r.marks)), text); return side;
  }
  function paint() { box.replaceChildren(part('dado', 'Dano causado', log.given, log.dealt), part('levado', 'Dano recebido', log.got, log.taken)); }
  const hide = () => { open = false; left = Infinity; box.classList.remove('on'); };
  return {
    wound(e) { if (log.hit(e) && open) paint(); }, // a C4 ainda pode pegar alguém depois do fim da rodada
    show(time = Infinity) { open = true; left = time; paint(); box.classList.add('on'); },
    next(keep = KEEP) { log.reset(); if (open) { open = false; left = keep; } },
    update(dt) { if (left < Infinity && (left -= dt) <= 0) hide(); },
    reset() { log.reset(); hide(); },
  };
}
