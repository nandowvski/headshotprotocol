// Perfil de um jogador: KD, abates, mortes e partidas online, com o pedido de amizade. O mesmo quadro serve no menu e no placar (Tab).
// Nome de outra pessoa entra sempre por textContent.
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const FRESH = 20000; // ms que uma leitura vale
export const kd = (c) => (c.kills / Math.max(1, c.deaths)).toFixed(2).replace('.', ',');
const TIE = { friend: 'Vocês são amigos', sent: 'Pedido de amizade enviado', self: 'Este é você' };

export function createProfiles(account) {
  const known = new Map(); // id -> { at, card, error, wait }
  /** Lê do banco no máximo uma vez a cada FRESH. Devolve o que já se sabe; onChange() quando chegar. */
  function ask(id, onChange = () => {}) {
    if (!account.user) return { card: null, error: 'Entre na sua conta para ver perfis.' };
    const old = known.get(id);
    if (old && (old.wait || performance.now() - old.at < FRESH)) { if (old.wait) old.wait.then(onChange); return old; }
    const now = { at: performance.now(), card: old?.card ?? null, error: '', wait: null };
    known.set(id, now);
    now.wait = account.call('player_card', { who: id }).then((c) => { now.card = c; }, (e) => { now.error = e.message; now.at = -FRESH; }).then(() => { now.wait = null; });
    now.wait.then(onChange);
    return now;
  }
  account.on('user', () => known.clear());

  /** Quadro do perfil dentro de `box`. */
  function panel(box) {
    let id = '', name = '', say = '', busy = false;
    function paint() {
      if (!id) { box.hidden = true; return; }
      const { card, error } = known.get(id) ?? ask(id), tie = card?.tie;
      const head = el('header'), title = el('h3', '', card?.name ?? name), shut = el('button', 'x', 'Fechar'); shut.type = 'button'; shut.dataset.do = 'close';
      head.append(title, shut);
      const parts = [head];
      if (card) {
        const big = el('p', 'kd'); big.append(el('strong', '', kd(card)), ' KD'); parts.push(big);
        const list = el('dl'); for (const [k, v] of [['Kills', card.kills], ['Mortes', card.deaths], ['Partidas', card.matches]]) { const d = el('div'); d.append(el('dt', '', k), el('dd', '', String(v))); list.append(d); }
        parts.push(list);
        if (tie === 'none' || tie === 'asked') { const b = el('button', 'go', tie === 'asked' ? 'Aceitar pedido de amizade' : 'Adicionar como amigo'); b.type = 'button'; b.dataset.do = 'add'; b.disabled = busy; parts.push(b); } else parts.push(el('p', 'tie', TIE[tie] ?? ''));
      } else parts.push(el('p', 'tie', error || 'Carregando...'));
      if (say) parts.push(el('p', 'say', say));
      box.replaceChildren(...parts); box.hidden = false;
    }
    async function add() {
      const c = known.get(id)?.card, who = id; if (!c || busy) return;
      busy = true; say = ''; paint();
      try { const r = await account.call('add_friend', { friend_name: c.name }); c.tie = r === 'pedido' || r === 'ja_pedido' ? 'sent' : 'friend'; account.pulse(); } catch (e) { if (id === who) say = e.message; }
      busy = false; paint();
    }
    return {
      open(who, label = '') { id = who; name = label; say = ''; ask(who, paint); paint(); },
      close() { id = ''; paint(); },
      /** Clique que veio do cursor desenhado ou do mouse de verdade. */
      act(target) { const b = target?.closest?.('[data-do]'); if (!b || !box.contains(b)) return false; if (b.dataset.do === 'close') this.close(); else add(); return true; },
      get id() { return id; },
    };
  }
  return { ask, panel };
}
