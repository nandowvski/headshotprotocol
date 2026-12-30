// Regras do Battle Royale: raridade, calibre, dano, colete, zona e o que nasce em cada lugar. Só números e funções puras; nada aqui vale nos outros modos.
import { CONFIG } from '../config.js';

export const RARE = 0, EPIC = 1, LEGEND = 2;
export const TIERS = [{ name: 'Raro', color: '#3f9bff' }, { name: 'Épico', color: '#b45cff' }, { name: 'Lendário', color: '#ffb52e' }, { name: 'Básico', color: '#e4e7ea' }]; // o básico é só nome e cor: no dano vale como raro
export const GUNS = [['glock', 'usp', 'r9', 'fiveseven', 'mac10', 'mp8'], ['m4', 'galil', 'parafal', 'sg553', 'scout', 'deagle', 'python'], ['ak47', 'aug', 'awp']];
export const BASIC = 3; // número do nível "Básico" em TIERS
export const KNIVES = CONFIG.slots.knife;
const tierOf = {}; GUNS.forEach((l, t) => l.forEach((id) => { tierOf[id] = t; })); KNIVES.forEach((id) => { tierOf[id] = RARE; });
export const gunTier = (id) => tierOf[id] ?? RARE;

export const CALIBERS = { mm9: '9 mm', c556: '5.56', c762: '7.62', c50: '.50' };
const CAL = { pistol: 'mm9', smg: 'c556', rifle: 'c762', sniper: 'c50' }; // por tipo de arma, como o Nando pediu
/** Calibre de uma arma de fogo ('' para o resto). */
export const caliber = (id) => (CONFIG.weapons[id]?.kind === 'gun' ? CAL[CONFIG.weapons[id].category] ?? 'mm9' : '');
export const AMMO_PACK = { mm9: 30, c556: 50, c762: 60, c50: 10 };

/** Cura e energético: s parado (o energético toma andando), quanto da vida volta, e a tecla. */
export const SUPPLIES = {
  energetico: { name: 'Energético', key: 'boost', time: 2, walk: true, max: 4 },
  bandagem: { name: 'Bandagem', key: 'heal', time: 3, heal: 25, max: 10 },
  avancada: { name: 'Bandagem avançada', key: 'heal', time: 5, heal: 50, max: 5 },
  kit: { name: 'Kit médico', key: 'slot7', time: 7, heal: 100, max: 3 },
};
/** Só no Battle Royale: quanto tudo anda mais rápido que no jogo base (jogador e bots) e a velocidade no pulo em relação à corrida. */
export const PACE = 1.35, BOT_PACE = 1.22, LEAP = 1.15;
export const BOOST = { time: 40, speed: 1.15, zone: 0.85 };

/** Peso (kg) do que vai na mochila. As armas da mão, a faca, o colete e o capacete vão no corpo e não contam. */
export const AMMO_KG = { mm9: 0.012, c556: 0.014, c762: 0.02, c50: 0.12 }, MED_KG = { energetico: 0.5, bandagem: 0.3, avancada: 0.8, kit: 2 }, DEVICE_KG = 1.5;
/** A tecla das bandagens é uma só: faltando mais do que a simples cura, vai a avançada. */
export const bandage = (hp, bag) => (bag.avancada > 0 && (100 - hp > SUPPLIES.bandagem.heal || !(bag.bandagem > 0)) ? 'avancada' : 'bandagem');
/** Granadas: peso (kg) e quantas de cada cabem. */
export const NADES = { he: { kg: 0.6, max: 3 }, flash: { kg: 0.4, max: 3 }, smoke: { kg: 0.5, max: 3 } };
export const PACK_KG = 10, CARRY = { raro: 14, epico: 18, lendario: 22, souvenir: 25 }; // peso total com cada colete (Nando, 29/12); sem colete é escolha do Claude
/** Perdeu ou trocou o colete com a mochila cheia: nada cai, só não entra mais nada até aliviar o peso. */
export const capacity = (vest) => CARRY[vest?.kind] ?? PACK_KG;
export function load(pool, bag, devices = 0, nades = {}) { let w = devices * DEVICE_KG; for (const k in nades) w += nades[k] * NADES[k].kg; for (const k in pool) w += pool[k] * AMMO_KG[k]; for (const k in bag) w += bag[k] * MED_KG[k]; return w; }
export const weigh = (it) => (it.kind === 'ammo' ? (it.n ?? 1) * AMMO_KG[it.what] : it.kind === 'med' ? MED_KG[it.what] : it.kind === 'device' ? DEVICE_KG : it.kind === 'nade' ? NADES[it.what].kg : 0);
export const kilos = (v) => `${v.toFixed(1).replace('.', ',')} kg`;
/** Partes do protocolo 2 que já estão ligadas. */
export const PARTS = { chests: true, down: true, devices: true, secret: true, nuke: true };

/** hold: parte do dano que o colete segura contra arma rara, épica e lendária. */
export const VESTS = {
  raro: { name: 'Colete raro', tier: RARE, hold: [0.22, 0.2, 0.05], wear: 90 },
  epico: { name: 'Colete épico', tier: EPIC, hold: [0.3, 0.3, 0.12], wear: 130 },
  lendario: { name: 'Colete lendário', tier: LEGEND, hold: [0.35, 0.42, 0.5], wear: 190 },
  souvenir: { name: 'Colete souvenir', tier: LEGEND, hold: [0.4, 0.5, 0.6], wear: 240 },
};
/** Dano na cabeça com o capacete, de arma rara e épica. A lendária e a Scout matam com um tiro, com ou sem ele. */
export const HELMETS = { epico: { name: 'Capacete épico', tier: EPIC, head: [45, 60] }, lendario: { name: 'Capacete lendário', tier: LEGEND, head: [35, 50] }, souvenir: { name: 'Capacete souvenir', tier: LEGEND, head: [28, 42] } };
const BARE_HEAD = [80, 100], VEST_HEAD = [65, 80]; // sem capacete; com colete, a épica não mata de um tiro só
// Scout: 50 até 30/12 (Nando pediu mais dano); a AWP continua acima.
const TORSO = { awp: 85, scout: 70, ak47: 34, aug: 32, deagle: 48, python: 55 }, LIMB = 0.65;
export const DOWN_LIFE = 100;

/** Dano no corpo antes do colete. A distância e a parede tiram um pouco (left = o que sobrou depois de varar). */
export function bodyDamage(id, part, distance, left = 1) {
  const w = CONFIG.weapons[id]; if (!w || w.kind !== 'gun') return 0;
  let d = TORSO[id] ?? w.torso; if (part === 'arm' || part === 'leg') d *= id === 'awp' ? 0.8 : LIMB;
  if (w.falloff) { const [a, b, min] = w.falloff, k = Math.min(Math.max((distance - a) / (b * 1.6 - a), 0), 1); d *= 1 + (min - 1) * k; }
  return Math.max(1, d * left);
}
/** Dano final em quem veste `who` = { vest: { kind, left } | null, helmet: 'epico' | 'lendario' | '' }. Gasta o colete. */
export function settle(id, part, amount, who) {
  const w = CONFIG.weapons[id], gun = w?.kind === 'gun'; if (id === 'none') return Math.round(amount * (who.vest?.left > 0 ? PUNCH_VEST : 1));
  if (gun && part === 'head') {
    const t = gunTier(id), h = HELMETS[who.helmet]; if (t === LEGEND || id === 'scout') return 200;
    return h ? h.head[t] : (who.vest ? VEST_HEAD : BARE_HEAD)[t];
  }
  if (gun && who.vest?.left > 0 && part !== 'leg') { const v = VESTS[who.vest.kind], held = amount * v.hold[gunTier(id)]; who.vest.left -= held; amount -= held; if (who.vest.left <= 0) { who.vest = null; } }
  if (w?.kind === 'grenade' && who.vest?.left > 0) { const held = amount * VESTS[who.vest.kind].hold[0]; who.vest.left -= held; amount -= held; if (who.vest.left <= 0) who.vest = null; } // estilhaço também gasta o colete
  return Math.max(1, Math.round(amount));
}

export const FREE_TIME = 60; // s em que quem morre volta (Nando, 30/12: 1 minuto; eram 3)
export const PC_TIME = 120; // s até o computador nuclear surgir, já ligado, numa casa sorteada (Nando, 30/12)
export const POINTS = [10, 7, 5, 3, 2]; export const pointsFor = (place) => POINTS[place - 1] ?? 1;
/** big: até 32; mini: 5 a 10. Tempos em segundos desde que o avião decola. */
export const MODES = {
  big: { name: 'Você e 32 bots', players: 33, red: { r: 44, start: 55, every: 0.85 }, zone: { wait: 50, close: 390 }, drops: [75, 155, 235, 315] },
  mini: { name: 'Mínimo, 5 a 10 jogadores', players: 10, red: { r: 32, start: 45, every: 1.1 }, zone: { wait: 35, close: 280 }, drops: [65, 160] },
};
export const DEVICES = 10; // aparelhos de ressurreição espalhados, fora os dos drops
export const TEAMS = { solo: 1, dupla: 2, esquadrao: 4 };
export const RAISE = 10; // s segurando a tecla para levantar alguém
export const DEVICE = { time: 8, hp: 25 }; // aparelho de ressurreição: s segurando a tecla e a vida com que a pessoa volta (Nando, 30/12)
export const BOLT = 80; // dano do raio, com ou sem colete (Nando, 30/12)
/** Queda: só de bem alto (mais de 9 m), de 5 a 10 de dano, sem contar colete. Queda nunca mata: sobra 1 de vida. */
export const fallDamage = (h) => (h < 9 ? 0 : Math.round(Math.min(10, 5 + (h - 9) * 0.5)));
export const PUNCH_VEST = 0.65; // com qualquer colete, uns 8 socos em vez de 5
const START = 396, END = 5;
/** Círculo seguro no instante t. Fecha sem parar (Nando, 30/12: 6 e meio na partida grande e uns 4 e meio na curta; eram 5 e 3 e meio), do tamanho da ilha até 5 m, escorregando para o ponto final. */
export function zoneAt(t, mode, last, out = {}) {
  const { wait, close } = mode.zone, u = Math.min(Math.max((t - wait) / (close - wait), 0), 1), k = 1 - (1 - u) ** 1.35;
  out.r = START + (END - START) * k; const m = Math.min(1, k * 1.25); out.x = last.x * m; out.z = last.z * m; return out;
}
/** Zona vermelha (Nando, 30/12): menor, andando devagar pela ilha, com bombas caindo do céu, sempre inteira dentro do círculo seguro e em cima da terra.
 *  Encolhe com o círculo e some quando ele fica pequeno, para não estragar o fim da partida. O caminho sai só da semente e do círculo, então é igual em todas as telas. */
const LAND = [234, 198, 194, 206, 206, 206, 216, 200, 200, 216, 214, 228, 242, 236, 240, 226, 210, 196, 156, 156, 158, 186, 192, 204], safe = {}; // até onde o centro dela pode ir em cada direção (24 fatias), com 40 m de terra em volta
export function redAt(t, mode, seed, last, out = {}) {
  const a = (seed % 6283) / 1000, b = ((seed >>> 8) % 6283) / 1000, u = t * 1.35 * (seed & 1 ? 1 : -1), z = zoneAt(t, mode, last, safe); out.on = t >= mode.red.start && z.r > 80; out.r = Math.min(mode.red.r, z.r * 0.4);
  let x = 0.85 * Math.sin(a + u * 0.021) + 0.2 * Math.sin(b + u * 0.011), y = 0.85 * Math.sin(b + u * 0.017) + 0.2 * Math.cos(a + u * 0.012); const n = Math.hypot(x, y), room = Math.min(z.r, 300) - out.r; if (n > 1) { x /= n; y /= n; }
  x = z.x + x * room; y = z.z + y * room; const m = Math.hypot(x, y), w = ((Math.atan2(y, x) / 6.28319 + 1) % 1) * 24, i = Math.floor(w) % 24, far = LAND[i] + (LAND[(i + 1) % 24] - LAND[i]) * (w % 1); if (m > far) { x *= far / m; y *= far / m; } out.x = x; out.z = y; return out;
}
/** kill: m em que a bomba derruba na hora quem está a céu aberto; reach: até onde ainda machuca; fall: s de queda; speed: m/s. */
export const BOMB = { kill: 4.2, reach: 11, hurt: 90, fall: 2.2, speed: 48 };
export const zoneDamage = (t, mode) => 3 + 8 * Math.min(1, Math.max(0, (t - mode.zone.wait) / (mode.zone.close - mode.zone.wait))); // por segundo fora

// ---------- O que nasce ----------
const pick = (list, rnd) => list[Math.floor(rnd() * list.length)];
export const itemTier = (it) => (it.what === 'glock' || it.what === 'mm9' || it.what === 'bandagem' || it.kind === 'knife' ? BASIC : it.kind === 'gun' || it.kind === 'knife' ? gunTier(it.what) : it.kind === 'vest' ? VESTS[it.what].tier : it.kind === 'helmet' ? HELMETS[it.what].tier : it.kind === 'device' ? LEGEND : it.kind === 'nade' ? (it.what === 'he' ? EPIC : RARE) : it.kind === 'med' ? { bandagem: 0, energetico: 0, avancada: 1, kit: 2 }[it.what] : { c556: 0, c762: 1, c50: 2 }[it.what]);
export function itemName(it) {
  return { gun: () => CONFIG.weapons[it.what].name, knife: () => CONFIG.weapons[it.what].name, nade: () => CONFIG.weapons[it.what].name, ammo: () => `Munição ${CALIBERS[it.what]} (${it.n})`, vest: () => VESTS[it.what].name, helmet: () => HELMETS[it.what].name, med: () => SUPPLIES[it.what].name, device: () => 'Aparelho de ressurreição' }[it.kind]();
}
const withAmmo = (id, packs) => { const c = caliber(id), out = [{ kind: 'gun', what: id, mag: CONFIG.weapons[id].mag }]; for (let i = 0; i < packs; i++) out.push({ kind: 'ammo', what: c, n: AMMO_PACK[c] }); return out; };
export function chestTier(tier, rnd) { const r = rnd(); return tier === LEGEND ? (r < 0.45 ? LEGEND : EPIC) : tier === EPIC ? (r < 0.12 ? LEGEND : r < 0.7 ? EPIC : RARE) : r < 0.2 ? EPIC : RARE; }
/** Sorteio com peso: { ak47: 5, aug: 4 }. */
function draw(odds, rnd) { let sum = 0; for (const k in odds) sum += odds[k]; let r = rnd() * sum; for (const k in odds) if ((r -= odds[k]) < 0) return k; return Object.keys(odds)[0]; }
const CHEST = [{ mp8: 3, mac10: 3, fiveseven: 2, r9: 1, usp: 1 }, { m4: 3, galil: 2, parafal: 3, sg553: 3, scout: 2, deagle: 1, python: 1 }, { ak47: 5, aug: 5, awp: 1 }];
/** As armas de cada casa: a cota é por tipo, e aqui sai qual delas. */
const HOUSE_GUNS = { pistol: { glock: 5, usp: 2, r9: 2, fiveseven: 1.5, deagle: 0.5, python: 0.4 }, smg: { mp8: 1, mac10: 1 }, rifle: { m4: 3, galil: 3, parafal: 2.5, sg553: 2.5 }, gold: { ak47: 3, aug: 2 } };
const NADE_ODDS = { he: 4, flash: 3, smoke: 3 };
export function chestLoot(tier, rnd) {
  const out = withAmmo(draw(CHEST[tier], rnd), 2);
  out.push({ kind: 'med', what: tier === LEGEND ? 'kit' : tier === EPIC ? 'avancada' : 'bandagem' });
  if (tier) out.push({ kind: rnd() < 0.5 ? 'vest' : 'helmet', what: tier === LEGEND ? 'lendario' : 'epico' }); else out.push({ kind: 'med', what: 'energetico' });
  if (rnd() < 0.4) out.push({ kind: 'nade', what: draw(NADE_ODDS, rnd) });
  return out;
}
export const dropLoot = (parts = PARTS) => [...(parts.devices ? [{ kind: 'device', what: 'device' }] : []), ...withAmmo('awp', 5), ...withAmmo('ak47', 2), { kind: 'vest', what: 'lendario' }, { kind: 'helmet', what: 'lendario' }, { kind: 'med', what: 'kit' }, { kind: 'nade', what: 'he' }, { kind: 'nade', what: 'smoke' }];
/** Bunkers com porta de código: 3 ou 4 dos 10 da ilha por partida (Nando, 30/12). Dentro, um colete e um capacete Souvenir para cada pessoa da equipe e duas das três lendárias. */
export const vaults = (rnd) => 3 + Math.floor(rnd() * 2);
const VAULT_GUNS = [['ak47', 'awp'], ['aug', 'ak47'], ['awp', 'aug']];
export function vaultLoot(squad, rnd) {
  const wear = []; for (let i = 0; i < squad; i++) wear.push({ kind: 'vest', what: 'souvenir' }, { kind: 'helmet', what: 'souvenir' }); const two = pick(VAULT_GUNS, rnd);
  return { wear, guns: two.map((id) => withAmmo(id, 2)) };
}
/** Por casa: em quantas de cada 10 aparece. A munição que não veio com a arma completa a conta dela. Em 30/12 o Nando achou item demais: um terço a menos no total, e toda casa segue com pelo menos uma arma. */
export const HOUSE = { pistol: 6, smg: 5, rifle: 3, scout: 1, awp: 0.2, vest: 4.5, c556: 5, c762: 3, c50: 1, helmet: 2.5, knife: 9.5, bandagem: 4.5, energetico: 1.5, avancada: 2, kit: 1, he: 1.2, flash: 0.9, smoke: 0.9 };
/** Escolhe casas até que, de qualquer casa, as `size` mais próximas (contando ela) tenham ao menos uma: é o "a cada 10 casas que eu entro" do Nando. */
function spread(homes, size, rnd) {
  const near = homes.map((h) => new Set(homes.map((o, i) => [Math.hypot(o.x - h.x, o.z - h.z), i]).sort((a, b) => a[0] - b[0]).slice(0, size).map((q) => q[1]))), out = [];
  while (near.length) { // a que atende mais vizinhanças, com um pouco de sorte
    let best = -1, top = -1; for (let i = 0; i < homes.length; i++) { let n = 0; for (const g of near) if (g.has(i)) n++; if (n && (n *= 0.6 + 0.4 * rnd()) > top) { top = n; best = i; } }
    out.push(best); for (let i = near.length - 1; i >= 0; i--) if (near[i].has(best)) near.splice(i, 1);
  }
  return out;
}
/**
 * Sorteia casa por casa, em cota (de 10 casas, 6 têm colete, e não "60% de chance"): pistola, submetralhadora, rifle, Scout e AWP (a mais difícil).
 * tiers: raridade da região de cada casa. O dourado sai nas regiões lendárias: 1 AK ou AUG a cada 10 casas de lá (no mínimo 1 por partida em cada); nas raras (praia, vila, floresta) nada dourado.
 * Devolve, para cada casa, a lista de montes; cada monte fica junto num ponto, e a arma sempre com a munição dela.
 */
export function houseLoot(homes, rnd) {
  const count = homes.length, gold = []; const out = Array.from({ length: count }, () => []), all = out.map((_, i) => i), mix = (l) => { for (let i = l.length - 1; i > 0; i--) { const k = Math.floor(rnd() * (i + 1)); [l[i], l[k]] = [l[k], l[i]]; } return l; };
  const quota = (k) => Math.min(count, Math.ceil(HOUSE[k] / 10 * count - 1e-9)), some = (k, first = []) => [...first, ...mix(all.filter((i) => !first.includes(i)))].slice(0, quota(k)), give = (list, make) => list.forEach((h, n) => out[h].push(make(n)));
  for (const g of new Set(homes.filter((h) => h.tier === LEGEND).map((h) => h.region))) { const l = mix(all.filter((i) => homes[i].region === g)); gold.push(...l.slice(0, Math.ceil(l.length / 10))); }
  const best = mix(all.filter((i) => homes[i].tier === LEGEND && !gold.includes(i))), rifle = some('rifle', gold), smg = some('smg', mix(all.filter((i) => !rifle.includes(i)))), awp = best.slice(0, quota('awp')), scout = spread(homes, Math.round(10 / HOUSE.scout), rnd);
  give(smg, () => withAmmo(draw(HOUSE_GUNS.smg, rnd), 1)); give(rifle, (n) => withAmmo(draw(n < gold.length ? HOUSE_GUNS.gold : HOUSE_GUNS.rifle, rnd), 1)); give(awp, () => withAmmo('awp', 1)); give(scout, () => withAmmo('scout', 1));
  const armed = new Set([...smg, ...rifle, ...awp, ...scout]); give(some('pistol', mix(all.filter((i) => !armed.has(i)))), () => withAmmo(draw(HOUSE_GUNS.pistol, rnd), 1)); // primeiro as casas que ficaram sem arma
  const loose = (c, had) => give(some(c, had).filter((h) => !had.includes(h)), () => [{ kind: 'ammo', what: c, n: AMMO_PACK[c] }]); loose('c556', smg); loose('c762', rifle); loose('c50', [...new Set([...awp, ...scout])]);
  for (const kind of ['vest', 'helmet']) for (const h of some(kind)) out[h].push([{ kind, what: homes[h].tier === LEGEND && rnd() < 0.4 ? 'lendario' : kind === 'vest' && rnd() < 0.5 ? 'raro' : 'epico' }]);
  give(some('knife'), () => [{ kind: 'knife', what: pick(KNIVES, rnd) }]); for (const k of ['bandagem', 'energetico', 'avancada', 'kit']) give(some(k), () => [{ kind: 'med', what: k }]); for (const k in NADES) give(some(k), () => [{ kind: 'nade', what: k }]);
  return out;
}
/** Ponto fora de casa (contêiner, torre, praia). */
export function openLoot(rnd) { const r = rnd(); return r < 0.35 ? withAmmo(draw(HOUSE_GUNS.pistol, rnd), 1) : r < 0.5 ? withAmmo(draw(HOUSE_GUNS.smg, rnd), 1) : r < 0.72 ? [{ kind: 'med', what: rnd() < 0.65 ? 'bandagem' : 'energetico' }] : r < 0.8 ? [{ kind: 'helmet', what: 'epico' }] : [{ kind: 'ammo', what: 'mm9', n: AMMO_PACK.mm9 }]; }
/** Código do computador: letra-número-letra ou número-letra-número, sem os que se confundem. */
export function nuclearCode(rnd) { const L = 'ABCDEFGHJKLMNPRSTUVXZ', N = '23456789', l = () => L[Math.floor(rnd() * L.length)], n = () => N[Math.floor(rnd() * N.length)]; return rnd() < 0.5 ? `${l()}${n()}${l()}` : `${n()}${l()}${n()}`; }
/** Sorteio com semente: a mesma partida nasce igual para todos. */
export function lottery(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
