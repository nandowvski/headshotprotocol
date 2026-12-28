// Granadas no mapa de verdade: voo igual em qualquer FPS, dano, parede protege, aliado, clarão e contagem.
import { open } from './browser.mjs';
const { page, errors, close } = await open({ width: 640, height: 360 });
await page.click('#toModes'); await page.click('#play');
const out = await page.evaluate(async () => {
  const g = __game, { THREE } = g, V = (x, y, z) => new THREE.Vector3(x, y, z), res = [], ok = (c, n) => res.push(`${c ? 'ok   ' : 'FALHA'} ${n}`);
  for (let i = 0; i < 80 && g.mode !== 'playing'; i++) await new Promise((r) => setTimeout(r, 50));
  const log = []; for (const e of ['bounce', 'explode', 'flash', 'hit']) g.bus.on(e, (d) => log.push([e, d.position?.clone(), d.damage, d.character, d.blind, d.killed, d.blast]));
  const G = g.grenades, dir = V(1, 0.05, 0).normalize();
  // mesmo lugar em qualquer FPS
  const spots = []; for (const f of [30, 60, 144, 240]) { g.player.reset(); g.characters.reset(); G.reset(); log.length = 0; G.throwOne('he', V(-23, 1.6, 0), dir, 'long'); for (let i = 0; i < f * 2; i++) G.update(1 / f); spots.push(log.find((l) => l[0] === 'explode')[1]); }
  ok(spots.every((s) => s.distanceTo(spots[0]) < 1e-6), `cai no mesmo lugar em 30 a 240 FPS: ${spots[0].toArray().map((v) => v.toFixed(1))}`);
  // 400 arremessos ao acaso: nunca sai do mapa nem entra no chão
  const lost = [], balls = g.scene.children.filter((o) => o.name === 'granada'); let bad = 0, r = 5; const R = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 400; k++) { const from = V(-26 + R() * 52, 0, -18 + R() * 36); if (!g.world.canStand(from, 0.4, 1.8)) continue; from.y = 1.6; G.reset(); log.length = 0; G.throwOne('flash', from, V(R() - 0.5, R() * 0.9 - 0.45, R() - 0.5).normalize(), R() < 0.5 ? 'long' : 'short'); let peak = 0; for (let i = 0; i < 110; i++) { G.update(1 / 60); for (const m of balls) if (m.visible) peak = Math.max(peak, m.position.y); } const p = log.find((l) => l[0] === 'flash')?.[1]; if (!p || p.y < 0.03 || (peak < 4 && (Math.abs(p.x) > 28 || Math.abs(p.z) > 20))) { bad++; lost.push([from, p].map((q) => q?.toArray().map((v) => v.toFixed(2)).join())); } }
  ok(bad === 0, `400 arremessos: ${bad} fora do lugar ${lost.slice(0, 4).join(' | ')}`);
  // dano por distância em inimigo parado
  const list = g.characters.list, foe = list.find((c) => c.team === 'enemy' && !c.route), pal = list.find((c) => c.team === 'ally' && !c.route);
  const drop = (at) => { G.reset(); log.length = 0; G.throwOne('he', at, V(0, -1, 0), 'short'); for (let i = 0; i < 120; i++) G.update(1 / 60); };
  const row = []; for (const d of [1, 2, 3, 4, 6, 8, 10]) { g.characters.reset(); drop(foe.position.clone().add(V(0, 0.5, d))); const h = log.find((l) => l[0] === 'hit' && l[3] === foe); row.push(h ? h[2] + (h[5] ? '†' : '') : 0); }
  ok(String(row[0]).includes('†') && row.at(-1) === 0 && row.slice(1).every((v, i) => parseInt(v) <= parseInt(row[i])), `dano a 1,2,3,4,6,8,10 m: ${row}`);
  g.characters.reset(); drop(pal.position.clone().add(V(0.8, 0.5, 0))); const a = log.find((l) => l[0] === 'hit' && l[3] === pal); ok(a && a[2] === 50 && !a[5], `aliado leva no máximo meia vida: ${a?.[2]}`);
  // parede protege
  g.characters.reset(); foe.position.set(-2, 0, 12.3); drop(V(-3.8, 0.5, 12.3)); ok(!log.some((l) => l[0] === 'hit' && l[3] === foe), 'parede de 2,5 m protege da explosão');
  // clarão: de frente, de costas, atrás da parede
  g.characters.reset(); g.weapons.reset();
  const seen = (yaw, x, z) => { G.reset(); log.length = 0; const s = g.player.state; s.position.set(x, 0, z); s.yaw = yaw; s.pitch = 0; g.player.update(1e-4); G.throwOne('flash', V(-6, 0.8, 0), V(0, -1, 0), 'short'); for (let i = 0; i < 110; i++) G.update(1 / 60); return log.find((l) => l[0] === 'flash')[4]; };
  const front = seen(-Math.PI / 2, -12, 0), back = seen(Math.PI / 2, -12, 0); ok(front > 0.9 && back < 0.35 && back > 0, `cegueira de frente ${front.toFixed(2)}, de costas ${back.toFixed(2)}`);
  ok(list.some((c) => c.blindTime > 1), 'bots ficam cegos');
  for (const kind of ['long', 'short']) { G.reset(); G.throwOne('he', V(-27.7, 1.6, 0), V(-1, 0, 0), kind); let x = 0; for (let i = 0; i < 60; i++) { G.update(1 / 60); for (const m of g.scene.children) if (m.name === 'granada' && m.visible) x = Math.min(x, m.position.x); } ok(x > -28, `arremesso ${kind} colado na parede fica dentro: x ${x.toFixed(2)}`); }
  // ciclo completo pelo teclado, com desenho
  g.player.reset(); g.weapons.reset(); g.characters.reset(); g.hud.reset(); log.length = 0;
  g.input.simulate('slot4', true); g.step(1 / 60); g.input.simulate('slot4', false); for (let i = 0; i < 60; i++) g.step(1 / 60); g.input.simulate('fire', true); for (let i = 0; i < 60; i++) g.step(1 / 60); g.input.simulate('fire', false); for (let i = 0; i < 160; i++) g.step(1 / 60);
  ok(log.some((l) => l[0] === 'explode') && g.weapons.state.mag === 3 && document.getElementById('mag').textContent === '∞', 'ciclo pelo teclado, granada infinita'); g.render();
  return res;
});
console.log(out.join('\n'));
if (errors.length || out.some((l) => l.startsWith('FALHA'))) process.exitCode = 1;
await close();
