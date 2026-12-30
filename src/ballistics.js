// Como o tiro viaja. Nesta fase tudo é instantâneo (hitscan).
import { CONFIG } from './config.js';
import * as THREE from 'three';

export const MAX_RANGE = 200;
/** Como foi o tiro que matou, somados: no ar, varando parede, sniper sem luneta. É o que a lista de mortes mostra. */
export const HOW = { air: 1, wall: 2, noscope: 4 };

/** Resultado reaproveitável de um tiro. */
export function createShot() {
  const v = () => new THREE.Vector3();
  return {
    origin: v(), direction: v(), end: v(), hit: null, travel: 0, passed: new Set(), // passed: quem esta bala já atravessou; hit: 'world' | 'character' | null
    world: { distance: 0, point: v(), normal: v(), surface: 'concrete' },
    body: { character: null, part: 'torso', distance: 0, point: v(), normal: v() },
  };
}

/** Raio do centro da câmera: vence o que estiver mais perto, cenário ou personagem. */
function hitscan(env, shot, maxDist = MAX_RANGE) {
  let limit = maxDist;
  shot.hit = null;
  let solid = env.world.raycast(shot.origin, shot.direction, limit, shot.world);
  // Vidro de janela quebra inteiro no primeiro tiro e a bala segue como se ele não existisse; quem está na frente dele segura a bala antes.
  while (solid && shot.world.pane >= 0 && !env.characters.raycast(shot.origin, shot.direction, shot.world.distance, shot.body, shot.passed) && env.world.smash(shot.world, shot.direction)) solid = env.world.raycast(shot.origin, shot.direction, limit, shot.world);
  if (solid) { shot.hit = 'world'; limit = shot.world.distance; }
  if (env.characters.raycast(shot.origin, shot.direction, limit, shot.body, shot.passed) && shot.body.distance <= limit) shot.hit = 'character';
  if (shot.hit) shot.end.copy(shot.hit === 'character' ? shot.body.point : shot.world.point);
  else shot.end.copy(shot.origin).addScaledVector(shot.direction, maxDist);
  return shot;
}

// Lugar para armas futuras com tempo de viagem: registre aqui, por exemplo, `projectile: fn(env, shot)` e
// aponte CONFIG.weapons[id].ballistics para ela. weapons.js só conhece este registro.
export const BALLISTICS = { hitscan, queda };

// Battle Royale: a bala cai. O arco é percorrido em trechos retos, no mesmo instante. m/s por tipo de arma: quanto mais devagar, mais ela cai. Sniper era 600 até 30/12: a 120 m a bala mirada na cabeça já pegava no peito.
const SPEED = { sniper: 1800, rifle: 430, smg: 300, pistol: 280 }, LEG = 25, FALL = 9.8;
const from = new THREE.Vector3(), aim = new THREE.Vector3(), next = new THREE.Vector3(), start = new THREE.Vector3();
/** No fim, origin e direction são os do último trecho, e travel diz quantos metros vieram antes dele. */
function queda(env, shot, maxDist, cfg) {
  const v = SPEED[cfg?.category] ?? 430; let gone = 0;
  start.copy(shot.origin); aim.copy(shot.direction); from.copy(start);
  for (;;) {
    const s = Math.min(gone + LEG, maxDist), t = s / v;
    next.copy(start).addScaledVector(aim, s); next.y -= FALL * t * t / 2;
    shot.origin.copy(from); shot.direction.copy(next).sub(from); const l = shot.direction.length(); shot.direction.multiplyScalar(1 / l);
    hitscan(env, shot, l); shot.travel = gone;
    if (shot.hit || s >= maxDist) return shot;
    gone = s; from.copy(next);
  }
}

/** Parte do dano que sobra ao varar `path` metros deste material; 0 = a bala parou. total = metros já varados por esta bala, com estes. */
export function pierced(cfg, surface, path, total = path) {
  const P = CONFIG.pierce, kind = cfg.category;
  if (total > P.reach && !P.deep[kind]) return 0;
  return (P.keep[surface] ?? P.keep.concrete) ** (P.power[kind] ?? 1) * (1 - (P.fade[kind] ?? 0.5) * Math.min(path / P.reach, 1));
}
/** Dano de um tiro enfraquecido por parede ou por movimento (left = parte que sobrou). Aí, na cabeça, vale o maior entre cabeça e tronco: na AWP o tronco tira mais que a cabeça. */
export const shotDamage = (cfg, part, distance, left) => (left === 1 ? gunDamage(cfg, part, distance) : Math.max(1, Math.round((part === 'head' ? Math.max(cfg.head, cfg.torso) : gunDamage(cfg, part, distance)) * left)));
/** Dano da explosão a uma distância (m) do centro: cheio no meio, zero na borda. */
export const blastDamage = (cfg, distance) => (distance >= cfg.radius ? 0 : cfg.damage * (1 - (distance / cfg.radius) ** 2) ** 2);

/** Clarão, de 0 a 1: distância e para onde a pessoa está olhando (1 = para a granada). De costas ainda pega um pouco. */
export function flashStrength(distance, facing) {
  const far = Math.min(Math.max((1 - distance / CONFIG.weapons.flash.radius) * 1.5, 0), 1);
  const t = Math.min(Math.max((facing + 0.25) / 0.85, 0), 1);
  return far * (0.18 + 0.82 * t * t * (3 - 2 * t));
}

/** Dano final. Na cabeça não importa a distância; a distância só reduz tronco e membros. Arredonda uma única vez. */
/** Fogo amigo: o aliado leva só uma parte, com teto por golpe. */
export const friendly = (team, amount) => (team === 'ally' ? Math.min(Math.round(amount * CONFIG.ally.factor), CONFIG.ally.max) : amount);
export function gunDamage(cfg, part, distance) {
  if (part === 'head') return cfg.head;
  const base = part === 'torso' || part === 'thigh' ? cfg.torso : cfg.limb;
  if (!cfg.falloff) return base;
  const [start, end, min] = cfg.falloff;
  const k = Math.min(Math.max((distance - start) / (end - start), 0), 1);
  return Math.round(base * (1 + (min - 1) * k));
}
