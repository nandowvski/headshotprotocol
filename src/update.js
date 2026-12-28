// Mantém o jogo na versão mais nova sem Ctrl+F5: compara a versão desta página com versao.txt (o build escreve as duas) e recarrega quando não atrapalha.
const KEY = 'hp.versao';

/** free(first): dá para recarregar agora? first = a página acabou de abrir. */
export function createUpdater({ free, every = 60000 }) {
  const mine = document.querySelector('meta[name=versao]')?.content ?? 'dev';
  let busy = false, first = true;
  async function check() {
    if (busy || mine === 'dev' || document.hidden) return;
    busy = true;
    try {
      const r = await fetch(`versao.txt?${Date.now()}`, { cache: 'no-store' }), news = r.ok ? (await r.text()).trim() : '';
      if (/^[0-9a-f]{12}$/.test(news) && news !== mine && free(first) && sessionStorage.getItem(KEY) !== news) {
        // 'reload' troca a cópia guardada no navegador; só recarrega se a página nova já chegou ao servidor
        const page = await (await fetch(location.pathname, { cache: 'reload' })).text();
        if (page.includes(`name="versao" content="${news}"`) && free(first)) { sessionStorage.setItem(KEY, news); location.reload(); return; } // uma tentativa por versão: nunca entra em laço
      }
    } catch { /* sem internet: tenta de novo depois */ } finally { busy = false; first = false; }
  }
  setInterval(() => { if (free(false)) check(); }, every);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && free(false)) check(); });
  check();
  return { check, version: mine };
}
