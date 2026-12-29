// Partidas simuladas aceleradas, sem navegador: mapa, personagens, regras e itens reais; só jogador, armas e teclado são dublês.
// Uso: [MAPA=paraiso] node tools/bots.test.mjs [rodadas] [v = detalhes]
import * as THREE from 'three';
import { CONFIG } from '../src/config.js';
import { createBus } from '../src/bus.js';
import { createWorld } from '../src/world.js';
import { createCharacters } from '../src/characters.js';
import { createDrops } from '../src/drops.js';
import { shield } from '../src/economy.js';
import { createMatch } from '../src/match.js';
import { createBots } from '../src/bots.js';
const ROUNDS = Number(process.argv[2] || 24), VERBOSE = process.argv[3] === 'v', DT = 1 / 60, EYE = CONFIG.player.eyeOffset;
let bad = 0; const ok = (c, n, i = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FALHA', n, i); };
let seed = Number(process.env.SEED || 5); Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

const bus = createBus(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), world = createWorld({ scene, bus });
const ps = { position: new THREE.Vector3(), velocity: new THREE.Vector3(), yaw: 0, pitch: 0, crouch: 0, alive: true, health: 100, onGround: true, speed: 0 };
const player = {
  state: ps, gear: null, setGear(g) { this.gear = g; }, setFrozen() {}, setBodies() {}, reset() { ps.alive = true; ps.health = 100; },
  spawnAt(p) { ps.position.set(p.x, p.y, p.z); ps.yaw = p.yaw; ps.alive = true; ps.health = 100; },
  damage(n, { by, part, weapon, direction }) { if (!ps.alive) return; n = shield(weapon, part, n, this.gear); ps.health = Math.max(0, ps.health - n); bus.emit('playerHurt', { amount: n, health: ps.health, direction, by, part }); if (!ps.health) { ps.alive = false; bus.emit('playerDeath', { by, part, weapon }); } },
};
const no = () => {}, weapons = { loadout: { knife: 'm9' }, state: { owned: {} }, setInfinite: no, setRules: no, setInventory: no, plant: no, clearSlot: no, has: () => false, reset: no, give: no, die() { if (match.state.bomb.carrier === 'player') drops.spawn('c4', new THREE.Vector3().copy(ps.position).setY(ps.position.y + 1), new THREE.Vector3(0, 1, 0)); } };
const input = { isDown: () => false, pressed: () => false };
const characters = createCharacters({ scene, world, player, bus }), drops = createDrops({ scene, world, bus });
const match = createMatch({ bus, world, player, weapons, characters, drops, input, camera });
const bots = createBots({ world, characters, player, match, bus, effects: null });

const R = { tr: 0, ct: 0, why: {}, plants: 0, defuses: 0, kills: 0, team: 0, wallHit: 0, wallSee: 0, jam: 0, jamAt: [], nan: 0, siteA: 0, len: [], head: 0, dist: [], fling: 0 };
const a = new THREE.Vector3(), d = new THREE.Vector3(), out = { point: new THREE.Vector3(), normal: new THREE.Vector3() };
const clear = (from, x, y, z, slack = 0.05) => { d.set(x, y, z).sub(from); const l = d.length(); return l < 0.1 || !world.raycast(from, d.multiplyScalar(1 / l), l - slack, out, true); };
const eyeOf = (c) => a.set(c.position.x, c.position.y + (c.crouching ? CONFIG.player.crouchHeight : 1.8) - EYE, c.position.z);
bus.on('roundEnd', (e) => { const f = ps.alive ? 'jogador parado' : '4 x 4'; (R.short ??= {})[f] ??= [0, 0]; R.short[f][e.winner === 'tr' ? 0 : 1]++; R[e.winner]++; R.why[e.reason] = (R.why[e.reason] || 0) + 1; R.len.push(match.state.phase === 'over' ? roundT : 0); if (VERBOSE) console.log(`rodada ${match.state.round} ${e.winner} ${e.reason} ${roundT.toFixed(0)}s vivos ${characters.list.filter((c) => c.alive).map((c) => c.side).join(',')}`); });
bus.on('planted', (e) => { R.plants++; if (e.site === 'A') R.siteA++; if (VERBOSE) console.log('  plantou', e.site, roundT.toFixed(0)); }); bus.on('defused', () => R.defuses++);
bus.on('kill', (e) => { R.kills++; if (e.head) R.head++; const s = (w) => (w === 'player' ? match.state.side : w?.side); if (e.killer && s(e.killer) === s(e.victim)) R.team++; const p = (w) => (w === 'player' ? ps.position : w.position); if (e.killer) R.dist.push(p(e.killer).distanceTo(p(e.victim))); });
bus.on('hit', (e) => { if (e.by?.brain && !clear(eyeOf(e.by), e.point.x, e.point.y, e.point.z)) R.wallHit++; });
// Ninguém joga pelo jogador: em 3 de cada 4 rodadas ele sai logo no começo junto com um inimigo, e fica 4 x 4; na outra fica parado e apanha dos bots.
let roundT = 0, live = 0, slow = 0; bus.on('roundLive', () => { roundT = 0; if (live++ % 4) { const foes = characters.list.filter((c) => c.team === 'enemy'); characters.damage(foes[live % 5], 999, { by: null }); player.damage(999, { by: null }); } });

match.onLoad = bots.load; bus.on('roundStart', bots.reset);
// Economia: dinheiro sempre dentro do limite, cada um só com arma do lado, e quanto se gastou por rodada.
const E = { plans: {}, bad: 0, armor: 0, awp: 0, guns: {}, n: 0, lens: new Set() };
bus.on('roundStart', () => { E.lens.add(match.state.time); let double = { tr: 0, ct: 0 }; for (const c of characters.list) { E.n++; const w = CONFIG.weapons[c.weapon]; E.guns[c.weapon] = (E.guns[c.weapon] || 0) + 1; if (c.vest > 0) E.armor++; if (c.weapon === 'awp') double[c.side]++; if (c.money < 0 || c.money > 16000 || (w.side && w.side !== c.side) || (match.state.pistol && w.category !== 'pistol')) E.bad++; } E.awp = Math.max(E.awp, double.tr, double.ct); });
let blindShots = 0, covers = 0, holds = 0, moves = 0, flashAt = 0; const kinds = new Map();
bus.on('botShot', (e) => { if (e.character.blindTime > 0.25) blindShots++; });
const track = new Map(); let botMs = 0, charMs = 0, frames = 0, worst = 0;
function step() {
  characters.update(DT);
  const t0 = performance.now(); bots.update(DT); const t = performance.now() - t0; botMs += t; if (frames > 6000) worst = Math.max(worst, t); if (t > 4) slow++; frames++;
  if ((flashAt += DT) > 11) { flashAt = 0; const l = characters.list.filter((c) => c.alive); if (l.length && match.state.phase !== 'freeze') characters.blind(l[Math.floor(Math.random() * l.length)], 2.5); }
  drops.update(DT); match.update(DT); roundT += DT;
  globalThis.onStep?.({ bots, match, roundT, characters });
  for (const b of bots.brains) {
    const c = b.c; if (!c.alive) { track.delete(c); continue; }
    if (![c.position.x, c.position.y, c.position.z, c.yaw, c.move.x, c.move.z, c.move.yaw, c.move.pitch, c.health].every(Number.isFinite)) R.nan++;
    if (b.goalKind === 'cover' && kinds.get(b) !== 'cover') covers++; kinds.set(b, b.goalKind); if (b.done) holds++; else moves++;
    let q = track.get(c); if (!q) track.set(c, q = { x: c.position.x, z: c.position.z, t: 0, target: null });
    if (b.target && b.target !== q.target) { const u = b.target; eyeOf(c); if (!clear(a, u.pos.x, u.pos.y + u.height - 0.16, u.pos.z) && !clear(a, u.pos.x, u.pos.y + u.height * 0.62, u.pos.z)) R.wallSee++; }
    q.target = b.target;
    if (Math.hypot(c.move.x, c.move.z) < 0.5 || Math.hypot(c.position.x - q.x, c.position.z - q.z) > 0.5) { q.x = c.position.x; q.z = c.position.z; q.t = 0; } else if ((q.t += DT) > 3) { R.jam++; q.t = 0; R.jamAt.push([match.state.round, c.side, b.goalKind, +c.position.x.toFixed(1), +c.position.y.toFixed(1), +c.position.z.toFixed(1), 'indo para', ...[b.wp, b.job.n, b.job.points[Math.min(b.wp, b.job.n - 1)]].concat([bots.nav.x, bots.nav.y, bots.nav.z].map((l) => +l[b.job.points[Math.min(b.wp, b.job.n - 1)]]?.toFixed(1)))]); }
  }
}
let played = 0;
for (let g = 0; played < ROUNDS; g++) {
  match.start(g % 2 ? 'ct' : 'tr', process.env.MAPA);
  while (match.state.phase !== 'end' && played < ROUNDS) { const r = match.state.round; let n = 0; while (match.state.round === r && match.state.phase !== 'end' && n++ < 60 * 200) step(); played++; }
}
const S = bots.stats, avg = (l) => l.reduce((s, v) => s + v, 0) / (l.length || 1);
console.log(JSON.stringify({ rodadas: played, tr: R.tr, ct: R.ct, motivos: R.why, plantou: R.plants, noA: R.siteA, desarmou: R.defuses, duracao: +avg(R.len).toFixed(1), mortes: R.kills, cabeca: R.head, distancia: +avg(R.dist).toFixed(1), 'tr x ct': R.short, tiros: S.shots, acertos: +(S.hits / S.shots).toFixed(3) }));
const ms = botMs / frames;
console.log(JSON.stringify({ comColete: +(E.armor / E.n).toFixed(2), armas: E.guns, assistencias: characters.list.reduce((s, c) => s + c.assists, 0) }));
ok(E.bad === 0 && E.awp <= 1, 'dinheiro no limite, armas do lado, pistola na rodada de pistola, uma AWP por time', JSON.stringify([E.bad, E.awp]));
ok(E.lens.has(15) && E.lens.has(10), 'preparação de 15 e 10 s', [...E.lens].join());
ok(Object.keys(E.guns).length >= 8 && E.armor > E.n * 0.4, 'compras variadas e com colete');
ok(S.nav < Math.max(300, S.nodes * 0.02), 'navegação montada (ms)', JSON.stringify({ nav: +S.nav.toFixed(0), tudo: +S.load.toFixed(0), pontos: S.nodes }));
ok(ms < 0.6, 'custo da IA por quadro (ms)', JSON.stringify({ media: +ms.toFixed(3), pior: +worst.toFixed(1), acimaDe4ms: slow, quadros: frames }));
ok(R.nan === 0, 'nenhum NaN', R.nan);
ok(R.jam === 0, 'ninguém preso por mais de 3 s', JSON.stringify(R.jamAt.slice(0, 12)));
ok(R.wallHit === 0 && R.wallSee === 0, 'ninguém vê nem acerta através de parede', JSON.stringify([R.wallSee, R.wallHit]));
ok(R.plants >= played * 0.2, 'TR planta', `${R.plants}/${played}`);
ok(R.defuses >= 1, 'CT desarma às vezes', R.defuses);
ok(R.tr >= played * 0.2 && R.ct >= played * 0.2, 'os dois lados ganham', `${R.tr} x ${R.ct}`);
ok(S.hits / S.shots > 0.1 && S.hits / S.shots < 0.45, 'acerto plausível', (S.hits / S.shots).toFixed(3));
ok(blindShots === 0, 'ofuscado não atira', blindShots);
ok(covers > 0, 'recua para se proteger', JSON.stringify({ recuos: covers, parado: +(holds / (holds + moves)).toFixed(2) }));
ok(R.team <= R.kills * 0.03, 'quase nenhuma morte por fogo amigo', `${R.team}/${R.kills}`);
{ // sair da partida devolve o treino, e trocar de elenco não acumula nada
  const count = () => { let n = 0; scene.traverse(() => n++); return n; };
  match.stop(); const n0 = count(), l = characters.list, b = characters.bodies;
  for (let i = 0; i < 6; i++) { match.start('ct', process.env.MAPA); for (let k = 0; k < 30; k++) step(); match.stop(); }
  ok(count() === n0 && l === characters.list && b === characters.bodies && l.length === world.bots.length && l.every((c) => !c.brain && !c.rig.xray?.visible), 'volta ao treino, sem sobra na cena', JSON.stringify([n0, count(), l.length]));
}
console.log(bad ? `${bad} FALHA(S)` : 'TUDO OK'); process.exit(bad ? 1 : 0);
