// Dinheiro, preços, colete e tempos de compra do Destruição. Contas puras: servem a partida com bots, o servidor online e a loja.
import { CONFIG } from './config.js';

const M = CONFIG.modes.destruicao, A = CONFIG.armor;
export const carryMax = (id) => M.grenades.carry[id] ?? 0; // granadas de cada tipo por rodada
export const EXTRAS = ['vest', 'helmet', 'kit']; // o que se compra e não é arma

export const clampMoney = (v) => Math.min(Math.max(Math.round(v), 0), M.money.max);
/** Este lado pode comprar? (arma, granada ou extra) */
export const allowedFor = (id, side) => (id === 'kit' ? side === 'ct' : !CONFIG.weapons[id]?.side || CONFIG.weapons[id].side === side);
export const itemsFor = (slot, side) => CONFIG.slots[slot].filter((id) => allowedFor(id, side));
/** Preço agora. gear = { vest, helmet }: quem já tem colete inteiro paga só a diferença do capacete. */
export function priceOf(id, gear) {
  if (id === 'helmet' && gear?.vest >= 100 && !gear.helmet) return M.prices.refit;
  return M.prices[id] ?? CONFIG.weapons[id]?.price ?? 0;
}
/**
 * Por que não dá para comprar: '' (dá), 'side', 'pistol', 'have' ou 'money'. Tempo e estar vivo ficam com quem chama.
 * who = { side, money, vest, helmet, kit, given: { he, flash, smoke } }; pistol = rodada de pistola.
 */
export function refusal(id, who, pistol) {
  if (!allowedFor(id, who.side)) return 'side';
  if (pistol && (id === 'helmet' || CONFIG.slots.primary.includes(id))) return 'pistol';
  if (id === 'vest' && who.vest >= 100) return 'have';
  if (id === 'helmet' && who.helmet) return 'have'; // capacete não gasta: colete furado se refaz comprando só o colete
  if (id === 'kit' && who.kit) return 'have';
  if (carryMax(id) && who.given?.[id] >= carryMax(id)) return 'have';
  return priceOf(id, who) > who.money ? 'money' : '';
}
/** Compra: cobra, entrega o que não é arma e anota em who.bought como desfazer. gift: a arma vai para o chão e não volta mais. */
export function charge(who, id, gift = false) {
  const price = priceOf(id, who), was = { price, vest: who.vest, helmet: who.helmet };
  who.money -= price;
  if (id === 'vest') who.vest = 100; else if (id === 'helmet') { who.vest = 100; who.helmet = true; } else if (id === 'kit') who.kit = true; else if (who.given && id in who.given) who.given[id]++;
  if (!gift) ((who.bought ??= {})[id] ??= []).push(was);
}
/** Devolve o que foi comprado nesta rodada, pelo mesmo preço. '' = feito; 'sell' = não foi comprado agora. */
export function refund(who, id) {
  const list = who.bought?.[id]; if (!list?.length) return 'sell';
  if ((id === 'vest' || id === 'helmet') && who.vest < 100) return 'used';
  if (id === 'vest' && who.bought.helmet?.length) refund(who, 'helmet'); // o capacete veio por cima deste colete
  const was = list.pop(); who.money = clampMoney(who.money + was.price);
  if (id === 'vest' || id === 'helmet') { who.vest = was.vest; who.helmet = was.helmet; } else if (id === 'kit') who.kit = false; else if (who.given && id in who.given) who.given[id] = Math.max(0, who.given[id] - 1);
  return '';
}
/** Prêmio por eliminação. C4 e queda não pagam. */
export const killReward = (weapon) => M.money.reward[CONFIG.weapons[weapon]?.kind === 'grenade' ? 'grenade' : CONFIG.weapons[weapon]?.kind === 'knife' ? 'knife' : CONFIG.weapons[weapon]?.kind === 'gun' ? CONFIG.weapons[weapon].category : ''] ?? 0;
/** Fim de rodada. losses = { tr, ct } derrotas seguidas (é atualizado aqui). Devolve { tr, ct }: quanto cada jogador de cada lado ganha. */
export function roundPay(winner, reason, losses) {
  const loser = winner === 'tr' ? 'ct' : 'tr', out = { tr: 0, ct: 0 };
  losses[winner] = 0; losses[loser]++;
  out[winner] = reason === 'kills' ? M.money.winKills : M.money.win;
  out[loser] = M.money.loss[Math.min(losses[loser], M.money.loss.length) - 1];
  return out;
}
/** Segundos de compra antes de liberar. */
export function freezeTime(round, score, need) {
  if (M.pistolRounds.includes(round)) return M.freezeFirst;
  return score.tr === need - 1 && score.ct === need - 1 ? M.freezeLast : M.freeze;
}
/**
 * Colete e capacete num golpe. gear = { vest: 0 a 100, helmet: bool }. Não altera gear.
 * Devolve { damage, vest }: dano que passa e quanto sobra do colete.
 */
export function armored(weapon, part, amount, gear) {
  const cfg = CONFIG.weapons[weapon] ?? {}, kind = weapon === 'c4' ? 'c4' : cfg.kind === 'grenade' ? 'grenade' : cfg.kind === 'gun' ? cfg.category : '';
  const same = { damage: amount, vest: gear?.vest ?? 0 };
  if (!gear || !kind) return same; // a faca passa
  if (part === 'head' && kind !== 'grenade' && kind !== 'c4') { // o capacete não gasta
    const keep = gear.helmet && !cfg.strong ? A.helmet[kind] : undefined;
    return keep ? { damage: Math.round(amount * keep), vest: same.vest } : same;
  }
  if (!(gear.vest > 0) || !(A.parts.includes(part) || kind === 'grenade' || kind === 'c4')) return same;
  const damage = Math.round(amount * A.keep[kind]), wear = (amount - damage) * A.wear;
  if (wear <= gear.vest) return { damage, vest: Math.round((gear.vest - wear) * 10) / 10 };
  return { damage: Math.round(amount - gear.vest / A.wear), vest: 0 }; // acabou no meio do golpe: segura só o que restava
}
/** O golpe em alguém com { vest, helmet }: gasta o colete dele e devolve o dano que passa. Quem causa o dano chama isto antes de tirar a vida. */
export function shield(weapon, part, amount, who) {
  if (!(who?.vest > 0) && !who?.helmet) return amount;
  const r = armored(weapon, part, amount, who);
  who.vest = r.vest;
  return r.damage;
}

// ---------- Compras dos bots ----------
const priceTag = (id) => CONFIG.weapons[id].price, kindOf = (id) => CONFIG.weapons[id]?.category;
/**
 * Um time de bots gasta o próprio dinheiro. team = [{ side, money, vest, helmet, kit, given, guns: { primary, pistol } }].
 * take(bot, id) tenta comprar e devolve true se deu. all = não adianta guardar (última rodada da metade ou da partida).
 * Devolve o plano: 'pistol', 'eco' (junta dinheiro), 'force' (o que der) ou 'full'. Granada não: os bots ainda não sabem usar.
 */
export function botShop(team, { pistol = false, all = false, random = Math.random }, take) {
  if (!team.length) return 'eco';
  const side = team[0].side, guns = itemsFor('primary', side), rifles = guns.filter((id) => kindOf(id) === 'rifle').sort((a, b) => priceTag(a) - priceTag(b));
  const [cheap, main, fancy] = rifles, smg = guns.find((id) => kindOf(id) === 'smg'), pistols = itemsFor('pistol', side).filter((id) => id !== M.start[side] && priceTag(id) > 0);
  const some = (list) => list[Math.floor(random() * list.length)], order = team.map((c) => [random(), c]).sort((a, b) => a[0] - b[0]).map((e) => e[1]);
  const vest = M.prices.vest, least = priceTag(cheap) + vest, good = priceTag(main) + M.prices.helmet;
  if (pistol) {
    for (const c of order) { const r = random(); if (r < 0.45) take(c, 'vest'); else if (r < 0.75) take(c, some(pistols)); else if (r < 0.9 && take(c, 'kit')) take(c, 'r9'); }
    return 'pistol';
  }
  const worth = team.reduce((s, c) => s + c.money + (kindOf(c.guns.primary) && kindOf(c.guns.primary) !== 'smg' ? priceTag(main) : 0), 0) / team.length;
  const plan = all || worth >= good ? 'full' : worth >= least * 1.35 || (worth >= least && random() < 0.5) ? 'force' : 'eco';
  let snipers = team.filter((c) => kindOf(c.guns.primary) === 'sniper').length, kits = team.filter((c) => c.kit).length;
  for (const c of order) {
    const r = random();
    if (plan === 'eco') { // só uma pistola melhor, se ainda sobrar para a próxima
      if (c.guns.primary) { if (c.money >= least) take(c, 'vest'); } else if (r < 0.3) { const id = some(pistols); if (c.money >= priceTag(id) + 900) take(c, id); }
      continue;
    }
    const had = kindOf(c.guns.primary), m = c.money;
    if (!had || (had === 'smg' && m >= good)) {
      if (!snipers && m >= priceTag('awp') + vest && r < 0.5) { if (take(c, 'awp')) snipers++; }
      else if (!snipers && m >= priceTag('scout') + vest && r > 0.94) { if (take(c, 'scout')) snipers++; }
      else if (m >= priceTag(fancy) + vest && r > 0.75) take(c, fancy);
      else if (m >= priceTag(main) + vest) take(c, main);
      else if (m >= least) take(c, cheap);
      else if (!had && m >= priceTag(smg)) take(c, smg);
      else if (!had && r < 0.6) take(c, some(pistols));
    }
    if (!c.helmet || c.vest < 60) take(c, 'helmet') || take(c, 'vest');
    if (side === 'ct' && kits < 2 && take(c, 'kit')) kits++;
  }
  return plan;
}
