// Regras do Battle Royale: raridade, calibre, dano, colete, zona e o que nasce em cada lugar. Só números e funções puras; nada aqui vale nos outros modos.
import { CONFIG } from '../config.js';

export const RARE = 0, EPIC = 1, LEGEND = 2;
export const TIERS = [{ name: 'Raro', color: '#3f9bff' }, { name: 'Épico', color: '#b45cff' }, { name: 'Lendário', color: '#ffb52e' }, { name: 'Básico', color: '#e4e7ea' }]; // o básico é só nome e cor: no dano vale como raro
export const GUNS = [['glock', 'usp', 'r9', 'fiveseven', 'mac10', 'mp8'], ['m4', 'galil', 'parafal', 'sg553', 'scout', 'deagle', 'python'], ['ak47', 'aug', 'awp']];
/** Versão de teste: uma arma por raridade (básica e rara no primeiro grupo). O arsenal inteiro (GUNS) é do protocolo 2. */
export const BASIC_GUNS = [['glock', 'mp8'], ['m4'], ['awp']], BASIC = 3;
export const KNIVES = CONFIG.slots.knife;
const tierOf = {}; GUNS.forEach((l, t) => l.forEach((id) => { tierOf[id] = t; })); KNIVES.forEach((id) => { tierOf[id] = RARE; });
export const gunTier = (id) => tierOf[id] ?? RARE;

export const CALIBERS = { mm9: '9 mm', c556: '5.56', c762: '7.62', c50: '.50' };
const CAL = { m4: 'c556', galil: 'c556', parafal: 'c556', sg553: 'c556', aug: 'c556', ak47: 'c762', scout: 'c762', awp: 'c50' };
/** Calibre de uma arma de fogo ('' para o resto). */
export const caliber = (id) => (CONFIG.weapons[id]?.kind === 'gun' ? CAL[id] ?? 'mm9' : '');
export const AMMO_PACK = { mm9: 40, c556: 30, c762: 30, c50: 8 };

/** Cura e energético: s parado (o energético toma andando), quanto da vida volta, e a tecla. */
export const SUPPLIES = {
  energetico: { name: 'Energético', key: 'slot4', time: 2, walk: true, max: 4 },
  bandagem: { name: 'Bandagem', key: 'slot5', time: 3, heal: 25, max: 10 },
  avancada: { name: 'Bandagem avançada', key: 'slot6', time: 5, heal: 50, max: 5 },
  kit: { name: 'Kit médico', key: 'slot7', time: 7, heal: 100, max: 3 },
};
export const BOOST = { time: 40, speed: 1.15, zone: 0.85 };

/** hold: parte do dano que o colete segura contra arma rara, épica e lendária. */
export const VESTS = {
  epico: { name: 'Colete épico', tier: EPIC, hold: [0.3, 0.3, 0.12], wear: 130 },
  lendario: { name: 'Colete lendário', tier: LEGEND, hold: [0.35, 0.42, 0.5], wear: 190 },
  souvenir: { name: 'Colete souvenir', tier: LEGEND, hold: [0.4, 0.5, 0.6], wear: 240 },
};
/** Dano na cabeça com o capacete, de arma rara e épica. A lendária e a Scout matam com um tiro, com ou sem ele. */
export const HELMETS = { epico: { name: 'Capacete épico', tier: EPIC, head: [45, 60] }, lendario: { name: 'Capacete lendário', tier: LEGEND, head: [35, 50] } };
const BARE_HEAD = [80, 100], VEST_HEAD = [65, 80]; // sem capacete; com colete, a épica não mata de um tiro só
const TORSO = { awp: 85, scout: 50, ak47: 34, aug: 32, deagle: 48, python: 55 }, LIMB = 0.65;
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
  const w = CONFIG.weapons[id], gun = w?.kind === 'gun';
  if (gun && part === 'head') {
    const t = gunTier(id), h = HELMETS[who.helmet]; if (t === LEGEND || id === 'scout') return 200;
    return h ? h.head[t] : (who.vest ? VEST_HEAD : BARE_HEAD)[t];
  }
  if (gun && who.vest?.left > 0 && part !== 'leg') { const v = VESTS[who.vest.kind], held = amount * v.hold[gunTier(id)]; who.vest.left -= held; amount -= held; if (who.vest.left <= 0) { who.vest = null; } }
  return Math.max(1, Math.round(amount));
}

export const FREE_TIME = 300; // s em que quem morre volta
export const POINTS = [10, 7, 5, 3, 2]; export const pointsFor = (place) => POINTS[place - 1] ?? 1;
/** big: até 32; mini: 5 a 10. Tempos em segundos desde que o avião decola. */
export const MODES = {
  big: { name: 'Você e 32 bots', players: 33, zone: { wait: 100, close: 840 }, drops: [180, 360, 540, 720] },
  mini: { name: 'Mínimo, 5 a 10 jogadores', players: 10, zone: { wait: 70, close: 600 }, drops: [180, 360] },
};
export const TEAMS = { solo: 1, dupla: 2, esquadrao: 4 };
const START = 330, END = 5;
/** Círculo seguro no instante t. Fecha devagar e sem parar, do tamanho da ilha até 5 m, escorregando para o ponto final. */
export function zoneAt(t, mode, last, out = {}) {
  const { wait, close } = mode.zone, u = Math.min(Math.max((t - wait) / (close - wait), 0), 1), k = 1 - (1 - u) ** 1.35;
  out.r = START + (END - START) * k; const m = Math.min(1, k * 1.12); out.x = last.x * m; out.z = last.z * m; return out;
}
export const zoneDamage = (t, mode) => 3 + 8 * Math.min(1, Math.max(0, (t - mode.zone.wait) / (mode.zone.close - mode.zone.wait))); // por segundo fora

// ---------- O que nasce ----------
const pick = (list, rnd) => list[Math.floor(rnd() * list.length)];
export const itemTier = (it) => (it.what === 'glock' || it.what === 'mm9' || it.what === 'bandagem' || it.kind === 'knife' ? BASIC : it.kind === 'gun' || it.kind === 'knife' ? gunTier(it.what) : it.kind === 'vest' ? VESTS[it.what].tier : it.kind === 'helmet' ? HELMETS[it.what].tier : it.kind === 'device' ? LEGEND : it.kind === 'med' ? { bandagem: 0, energetico: 0, avancada: 1, kit: 2 }[it.what] : { mm9: 0, c556: 1, c762: 2, c50: 2 }[it.what]);
export function itemName(it) {
  return { gun: () => CONFIG.weapons[it.what].name, knife: () => CONFIG.weapons[it.what].name, ammo: () => `Munição ${CALIBERS[it.what]} (${it.n})`, vest: () => VESTS[it.what].name, helmet: () => HELMETS[it.what].name, med: () => SUPPLIES[it.what].name, device: () => 'Aparelho de ressurreição' }[it.kind]();
}
const withAmmo = (id, packs) => { const c = caliber(id), out = [{ kind: 'gun', what: id, mag: CONFIG.weapons[id].mag }]; for (let i = 0; i < packs; i++) out.push({ kind: 'ammo', what: c, n: AMMO_PACK[c] }); return out; };
/** Lista de itens de um ponto do chão. tier: o da região; sure: garante arma, munição e bandagem (regiões raras). */
export function groundLoot(tier, rnd, sure = false, guns = GUNS) {
  const r = rnd();
  if (sure) return [...withAmmo(pick(guns[0], rnd), 2), { kind: 'med', what: 'bandagem' }];
  if (r < 0.5) { const t = tier === LEGEND ? (rnd() < 0.3 ? LEGEND : rnd() < 0.55 ? EPIC : RARE) : tier === EPIC ? (rnd() < 0.42 ? EPIC : RARE) : RARE; return withAmmo(pick(guns[t], rnd), 1 + (rnd() < 0.5 ? 1 : 0)); }
  if (r < 0.58) return [{ kind: 'knife', what: pick(KNIVES, rnd) }];
  if (r < 0.76) return [{ kind: 'med', what: rnd() < 0.6 ? 'bandagem' : rnd() < 0.55 ? 'energetico' : tier && rnd() < 0.3 ? 'kit' : 'avancada' }];
  if (r < 0.88 && tier) return [{ kind: rnd() < 0.5 ? 'vest' : 'helmet', what: tier === LEGEND && rnd() < 0.35 ? 'lendario' : 'epico' }];
  const used = new Set(guns.flat().map(caliber)), c = pick((tier === LEGEND ? ['mm9', 'c556', 'c762', 'c50'] : tier ? ['mm9', 'c556', 'c762'] : ['mm9', 'mm9', 'c556']).filter((k) => used.has(k)), rnd); return [{ kind: 'ammo', what: c, n: AMMO_PACK[c] }];
}
export function chestTier(tier, rnd) { const r = rnd(); return tier === LEGEND ? (r < 0.45 ? LEGEND : EPIC) : tier === EPIC ? (r < 0.12 ? LEGEND : r < 0.7 ? EPIC : RARE) : r < 0.2 ? EPIC : RARE; }
export function chestLoot(tier, rnd) {
  const out = withAmmo(pick(GUNS[tier], rnd), 2);
  out.push({ kind: 'med', what: tier === LEGEND ? 'kit' : tier === EPIC ? 'avancada' : 'bandagem' });
  if (tier) out.push({ kind: rnd() < 0.5 ? 'vest' : 'helmet', what: tier === LEGEND ? 'lendario' : 'epico' }); else out.push({ kind: 'med', what: 'energetico' });
  return out;
}
export const dropLoot = () => [{ kind: 'device', what: 'device' }, ...withAmmo('awp', 3), { kind: 'vest', what: 'lendario' }, { kind: 'helmet', what: 'lendario' }, { kind: 'med', what: 'kit' }];
/** Código do computador: letra-número-letra ou número-letra-número, sem os que se confundem. */
export function nuclearCode(rnd) { const L = 'ABCDEFGHJKLMNPRSTUVXZ', N = '23456789', l = () => L[Math.floor(rnd() * L.length)], n = () => N[Math.floor(rnd() * N.length)]; return rnd() < 0.5 ? `${l()}${n()}${l()}` : `${n()}${l()}${n()}`; }
/** Sorteio com semente: a mesma partida nasce igual para todos. */
export function lottery(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
