// Shift anda sem barulho e correr faz barulho, com toda arma, em todos os modos. node tools/shift.test.mjs
import { CONFIG } from '../src/config.js';
import { softStep } from '../src/audio.js';
import { PACE, BOT_PACE, BOOST } from '../src/br/regras.js';
let bad = 0; const ok = (v, what) => { if (!v) { bad++; console.log('FALHA', what); } };
for (const [k, w] of Object.entries(CONFIG.weight)) {
  ok(softStep(w.walk * PACE * BOOST.speed, 8, true), `ilha, Shift com ${k}`); ok(!softStep(w.run * PACE, 8, true), `ilha, correr com ${k}`); ok(!softStep(w.run * BOT_PACE, 8, true), `ilha, bot correndo com ${k}`);
  ok(softStep(w.walk * PACE * 0.62, 3, true), `na água, Shift com ${k}`); ok(!softStep(w.run * PACE * 0.62, 3, true), `na água, correr com ${k}`);
  const p = CONFIG.fast.on ? CONFIG.fast.pace : 1; ok(softStep(w.walk * p, 0, false), `outros modos, Shift com ${k}`); ok(!softStep(w.run * p, 0, false), `outros modos, correr com ${k}`);
}
console.log(bad ? `${bad} falhas` : 'TUDO OK'); process.exit(bad ? 1 : 0);
