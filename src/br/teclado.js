// Painel de código do Battle Royale (porta da sala secreta e computador). Digita no teclado; enquanto está aberto o corpo fica parado.
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

export function createKeypad({ bus, input }) {
  const root = el('div'); root.id = 'brPad'; root.hidden = true; root.setAttribute('role', 'dialog'); root.innerHTML = '<h2></h2><p class="cells"></p><p class="say" role="status"></p><small>Digite no teclado. Esc fecha.</small>'; document.body.append(root);
  const cells = root.querySelector('.cells'), say = root.querySelector('.say'); let open = null, text = '', lock = 0;
  const paint = () => cells.replaceChildren(...Array.from({ length: open.size }, (_, i) => el('span', i === text.length ? 'now' : '', text[i] ?? '')));
  const api = {
    get open() { return !!open; },
    /** o: { title, size, letters, kind: 'porta' | 'pc', send(código) } */
    show(o) { open = o; text = ''; lock = 0; root.hidden = false; root.dataset.kind = o.kind; root.querySelector('h2').textContent = o.title; say.textContent = o.say ?? ''; paint(); input.setUi('typing'); },
    close() { if (!open) return; open = null; root.hidden = true; input.setUi(null); },
    /** Resposta do servidor. wait: segundos travado. */
    answer(ok, message, wait = 0) { if (!open) return; say.textContent = message; root.classList.toggle('bad', !ok); text = ''; lock = wait; if (ok) api.close(); else paint(); },
    update(dt) { if (open && lock > 0) { lock = Math.max(0, lock - dt); say.textContent = lock > 0 ? `Travado. Tente de novo em ${Math.ceil(lock)} s` : ''; if (!lock) root.classList.remove('bad'); } },
  };
  addEventListener('keydown', (e) => {
    if (!open || e.code === 'Escape' || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); e.stopPropagation(); if (e.repeat || lock > 0) return;
    if (e.key === 'Backspace') { text = text.slice(0, -1); paint(); return; }
    const c = e.key.length === 1 ? e.key.toUpperCase() : ''; if (!(open.letters ? /^[A-Z0-9]$/ : /^[0-9]$/).test(c) || text.length >= open.size) return;
    root.classList.remove('bad'); say.textContent = ''; text += c; paint(); bus.emit('som', { name: 'tecla', gain: 0.5 }); if (text.length === open.size) open.send(text);
  }, true);
  bus.on('uiEsc', (e) => { if (open) { api.close(); e.handled = true; } });
  bus.on('releaseInput', () => { if (open) { open = null; root.hidden = true; } });
  return api;
}
