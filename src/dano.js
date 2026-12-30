// Resumo do dano da rodada (Destruição): quanto o jogador causou e levou, de quem e onde pegou.
// Quem avisa é a partida, pelo evento `wound { victim, by, part, amount, blast, weapon }`, só com golpe que valeu.
const PLACES = { head: 'cabeça', torso: 'tronco', arm: 'braço', thigh: 'coxa', leg: 'perna' };
const FULL = 100;

/** Contas, sem tela: dado um golpe, soma em dealt ou taken. Dano além da vida que restava não conta. */
export function createLedger() {
  const left = new Map(), dealt = new Map(), taken = new Map();
  const total = (m) => { let n = 0; for (const r of m.values()) n += r.amount; return Math.round(n); };
  function add(m, who, name, ally, e, amount) {
    let r = m.get(who); if (!r) m.set(who, r = { name, ally, amount: 0, places: new Map() });
    const at = e.weapon === 'c4' ? '' : e.blast ? 'explosão' : PLACES[e.part] ?? 'tronco'; // C4: o nome da linha já diz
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

export function createDamageReport(box) {
  const log = createLedger(), el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  let open = false;
  function part(title, sum, rows) {
    const head = el('h4'); head.append(el('span', '', title), el('b', '', sum));
    return [head, ...[...rows.values()].sort((a, b) => b.amount - a.amount).slice(0, 5).map((r) => { const p = el('p', r.ally ? 'ally' : ''); p.append(el('span', 'n', r.name), el('small', '', placesText(r)), el('b', '', Math.max(1, Math.round(r.amount)))); return p; })];
  }
  function paint() { box.replaceChildren(...part('Dano causado', log.given, log.dealt), ...part('Dano recebido', log.got, log.taken)); }
  return {
    wound(e) { if (log.hit(e) && open) paint(); }, // a C4 ainda pode pegar alguém depois do fim da rodada
    show() { open = true; paint(); box.classList.add('on'); },
    reset() { open = false; log.reset(); box.classList.remove('on'); },
  };
}
