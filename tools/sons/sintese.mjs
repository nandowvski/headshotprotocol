// Grava os sons sintetizados em arquivos crus (camadas da montagem). Uso: node tools/sons/sintese.mjs PASTA
import fs from 'node:fs'; import { synthesize } from '../../src/sounds.js';
const dir = process.argv[2]; fs.mkdirSync(dir, { recursive: true });
for (const _ of synthesize((n, v, ch) => ch.forEach((c, i) => fs.writeFileSync(`${dir}/${n}.${v}.${i}.f32`, Buffer.from(new Float32Array(c).buffer))))) ;
