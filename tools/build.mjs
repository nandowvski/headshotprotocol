// Junta src/ e css/ num único index.html (sem minificar). Three.js continua vindo do CDN.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createHash } from 'node:crypto'; import { execFileSync } from 'node:child_process'; import { build } from 'esbuild';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const at = (f) => path.join(root, f);
const out = await build({ entryPoints: [at('src/main.js')], bundle: true, format: 'esm', external: ['three'], write: false, charset: 'utf8', target: 'es2022' });
const js = out.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
let html = fs.readFileSync(at('dev.html'), 'utf8');
html = html.replace('<link rel="stylesheet" href="css/style.css">', () => `<style>\n${fs.readFileSync(at('css/style.css'), 'utf8')}</style>`)
  .replace('<link rel="stylesheet" href="css/tema.css">', () => `<style>\n${fs.readFileSync(at('css/tema.css'), 'utf8')}</style>`)
  .replace('<link rel="stylesheet" href="css/br.css">', () => `<style>\n${fs.readFileSync(at('css/br.css'), 'utf8')}</style>`)
  .replace('<script type="module" src="src/main.js"></script>', () => `<script type="module">\n${js}</script>`);
const version = createHash('sha256').update(html).digest('hex').slice(0, 12); // a página pergunta por versao.txt para saber se ficou velha
// Número que a pessoa vê no menu: o publicado na main mais 10, ou o mesmo se o jogo não mudou. Conta sempre a partir da main,
// então montar várias vezes não pula número, e quem junta a main e monta de novo pega o seguinte.
const git = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 30000 }).trim();
const published = (f) => { try { return git('show', `origin/main:${f}`); } catch { return ''; } };
try { git('fetch', '-q', 'origin', 'main'); } catch { console.warn('Sem acesso à main: o número pode estar atrasado. Monte de novo antes de publicar.'); }
const before = Number(published('numero.txt')) || 0, number = !before ? 20 : published('versao.txt') === version ? before : before + 10, shown = (number / 1000).toFixed(3);
html = html.replace('<small id="version">dev</small>', `<small id="version">v${shown}</small>`);
html = html.replace('name="versao" content="dev"', `name="versao" content="${version}"`);
fs.writeFileSync(at('index.html'), html); fs.writeFileSync(at('versao.txt'), `${version}\n`); fs.writeFileSync(at('numero.txt'), `${number}\n`);
console.log('index.html', (html.length / 1024).toFixed(0), 'KB, versão', shown);
