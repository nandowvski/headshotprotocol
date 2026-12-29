// node tools/maos.mjs [ids] : encaixa as mãos em cada arma (tudo, se não disser quais) e reescreve src/view/maos.js. Prints de conferência em /tmp/maos.
import { mkdirSync, writeFileSync } from 'node:fs';
import { open } from './browser.mjs';
mkdirSync('/tmp/maos', { recursive: true });
const all = ['m9', 'karambit', 'butterfly', 'he', 'flash', 'smoke', 'c4', 'r9', 'glock', 'usp', 'fiveseven', 'deagle', 'python', 'ak47', 'm4', 'parafal', 'awp', 'galil', 'sg553', 'aug', 'scout', 'mac10', 'mp8'];
const old = await import('../src/view/maos.js').then((m) => m.GRIPS, () => ({})), ids = process.argv[2]?.split(',') ?? all, made = {}, line = [...ids];
await Promise.all(Array.from({ length: Math.min(6, ids.length) }, async () => {
  const { page, close, errors } = await open({ page: 'tools/sidearms.html', width: 1600, height: 1200 });
  for (let id; (id = line.shift());) {
    const r = (await page.evaluate(async (id) => { const { run } = await import('/tools/maos.pegadas.js'); return run([id], (window.G = {})); }, id))[id];
    await page.evaluate((id) => G.sheet(id), id); await page.locator('#c').screenshot({ path: `/tmp/maos/${id}.png` });
    made[id] = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.pose])); for (const k in r) console.log(id.padEnd(9), k.padEnd(5), r[k].log);
  }
  if (errors.length) console.log(errors); await close();
}));
const rows = all.filter((id) => made[id] ?? old[id]).map((id) => `  ${id}: {\n${Object.entries(made[id] ?? old[id]).map(([k, v]) => `    ${k}: [${v.join(', ')}],`).join('\n')}\n  },`).join('\n');
writeFileSync(new URL('../src/view/maos.js', import.meta.url), `// GERADO por tools/maos.mjs: não editar à mão. Pegada de cada mão: [x, y, z, rotação x, y, z, 21 juntas (ver hands.js)].\n// R e L = segurando a arma; mag, bolt e boltR são relativas à peça parada; pinca = polegar e indicador se tocando (x, y, z é o ponto entre eles, na mão direita).\nexport const GRIPS = {\n${rows}\n};\n`);
