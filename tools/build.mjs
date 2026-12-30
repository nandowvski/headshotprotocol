// Junta src/ e css/ num único index.html (sem minificar). Three.js continua vindo do CDN.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { createHash } from 'node:crypto'; import { build } from 'esbuild';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const at = (f) => path.join(root, f);
const out = await build({ entryPoints: [at('src/main.js')], bundle: true, format: 'esm', external: ['three'], write: false, charset: 'utf8', target: 'es2022' });
const js = out.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
let html = fs.readFileSync(at('dev.html'), 'utf8');
html = html.replace('<link rel="stylesheet" href="css/style.css">', () => `<style>\n${fs.readFileSync(at('css/style.css'), 'utf8')}</style>`)
  .replace('<link rel="stylesheet" href="css/tema.css">', () => `<style>\n${fs.readFileSync(at('css/tema.css'), 'utf8')}</style>`)
  .replace('<link rel="stylesheet" href="css/br.css">', () => `<style>\n${fs.readFileSync(at('css/br.css'), 'utf8')}</style>`)
  .replace('<script type="module" src="src/main.js"></script>', () => `<script type="module">\n${js}</script>`);
const version = createHash('sha256').update(html).digest('hex').slice(0, 12); // a página pergunta por versao.txt para saber se ficou velha
html = html.replace('name="versao" content="dev"', `name="versao" content="${version}"`);
fs.writeFileSync(at('index.html'), html); fs.writeFileSync(at('versao.txt'), `${version}\n`);
console.log('index.html', (html.length / 1024).toFixed(0), 'KB');
