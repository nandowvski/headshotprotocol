// Todos os números de ajuste do jogo. Unidades: metros, segundos, radianos (salvo indicação).
// Regras de dano vêm do roteiro da Fase 1: não mude sem o Nando pedir.
const gun = (o) => ({ kind: 'gun', inspect: 3, ballistics: 'hitscan', pellets: 1, head: 100, ...o });
const knife = (o) => ({ kind: 'knife', inspect: 2, category: 'knife', auto: false, mag: Infinity, reserve: Infinity,
  quick: { damage: 40, time: 0.42, hitAt: 0.3 }, heavy: { damage: 65, time: 0.95, hitAt: 0.42 }, // hitAt = fração do golpe
  backMultiplier: 2, reach: 1.7, equip: 0.55, ...o });

// Granada: segurar o botão tira o pino e segura armada; soltar arremessa. Esquerdo = longe, direito = curto por baixo.
const grenade = (o) => ({ kind: 'grenade', category: 'grenade', auto: false, inspect: 2.4, equip: 0.45, pull: 0.32, throwTime: 0.42, releaseAt: 0.3, // releaseAt = fração do arremesso
  long: { speed: 19, up: 0.12 }, short: { speed: 8.5, up: 0.22 }, ...o });

export const CONFIG = {
  // Destruição (beta). Tempos em segundos, distâncias em metros. O treino não lê nada daqui.
  modes: {
    destruicao: {
      map: 'fabrica', need: 7, swapAfter: 6, freeze: 15, round: 150, buy: 0, pause: 5, // buy: s de compra depois do freeze; pause: entre rodadas
      overtime: 2, // empate em need-1: melhor de 3, vence quem fizer 2, trocando de lado a cada rodada
      money: 800, prices: { he: 400, flash: 400, kit: 400 }, // por rodada; armas são grátis; kit só para o CT
      pistolRounds: [1], teamKill: [5, 10, 15], // rodadas só de pistola; s parado na rodada seguinte por aliado morto (o próximo expulsa)
      plant: 4, defuse: 8, defuseKit: 4, bomb: 30, slip: 0.5, defuseReach: 1.5, // slip: quanto dá para sair do lugar plantando antes de cancelar
      blast: { damage: 150, full: 6, radius: 12 }, // C4: dano cheio até full, some em radius
      deathCam: 1.1, // antes de assistir um aliado
      // HE e flash: 1 de cada. Arremesso longo atravessa o mapa: o pavio espera a granada encostar em algo (touch = tempo mínimo depois disso; limit = teto no ar).
      grenades: { count: 1, speed: 30, up: 0.12, fuse: { he: 1.9, flash: 1.6 }, touch: 0.35, limit: 6 },
    },
  },
  player: {
    radius: 0.36, standHeight: 1.8, crouchHeight: 1.25, eyeOffset: 0.14, // olho = altura - eyeOffset
    crouchTime: 0.16, crouchFactor: 0.65, adsFactor: 0.85, scopeFactor: 0.65,
    gravity: 31, jumpSpeed: 8.25, airAccel: 14, // pulo de 1,1 m em 0,53 s
    airSteer: 0.6, airSteerMax: 2.4, airLean: 0.05, // no ar o mouse curva a trajetória: fração do giro, teto (rad/s) e inclinação máxima do corpo (rad)
    stepHeight: 0.4, coyoteTime: 0.08, jumpBuffer: 0.16,
    maxPitch: 1.54, health: 100, blend: 0.18, // blend: tempo da transição de peso ao trocar de arma
  },
  // Peso por categoria: velocidade (m/s) e resposta. O normal é correr (run); Shift anda sem barulho (walk). air = velocidade máxima no ar: só a faca emenda com folga um pulo por caixa no treino. accel/stop = tempo até ~95% da velocidade / até parar.
  weight: {
    knife: { walk: 3.52, run: 6.74, air: 5.3, accel: 0.12, stop: 0.1, sway: 0.55, bob: 0.8, lag: 0.6, fovRun: 7, fovBase: 3 },
    pistol: { walk: 3.1, run: 5.88, air: 4.7, accel: 0.14, stop: 0.11, sway: 0.7, bob: 0.85, lag: 0.7, fovRun: 5, fovBase: 0 },
    rifle: { walk: 2.89, run: 5.46, air: 4.5, accel: 0.19, stop: 0.14, sway: 1, bob: 1, lag: 1, fovRun: 4, fovBase: 0 },
    grenade: { walk: 3.15, run: 5.99, air: 4.8, accel: 0.13, stop: 0.11, sway: 0.65, bob: 0.85, lag: 0.7, fovRun: 5, fovBase: 0 },
    sniper: { walk: 2.46, run: 4.63, air: 4.0, accel: 0.3, stop: 0.21, sway: 1.5, bob: 1.15, lag: 1.7, fovRun: 3, fovBase: 0 },
  },
  mouse: { radPerCount: 0.0011 }, // vezes a sensibilidade do menu (padrão 1)
  // Campo de visão HORIZONTAL em tela 16:9, em graus, como no menu.
  settings: { sens: 1, fov: 90, volume: 0.7, quality: 'medio', fps: true, autoReload: true, crouchToggle: false, scopeToggle: true, crossW: 9, crossH: 9, crossThick: 2, crossGap: 1, crossEdge: true, crossStyle: 'cruz', crossColor: '#f4f4f0' },
  character: { health: 100, corpseTime: 3, respawn: 4, radius: 0.36, height: 1.8 },
  training: { infinite: true }, // campo de treino: munição reserva e granadas não acabam (o pente gasta normalmente)
  moving: { factor: 0.75, speed: 1 }, // atirar andando, correndo ou no ar tira 25% do dano; abaixo de speed (m/s) conta como parado. headAlways na arma: na cabeça não perde nada
  // Todo obstáculo pode ser varado, desde que o caminho da bala por dentro dele seja curto (parede, chapa, canto de caixa).
  // keep = parte do dano que sobra; power < 1 fura melhor, > 1 fura pior (expoente). reach = metros que a bala aguenta por dentro,
  // somando os obstáculos; fade = quanto do dano ainda se perde até lá. Só as armas de deep passam de reach (a sniper vara o meio da caixa).
  // corner: só varando a esta distância (m) da borda do obstáculo quem tem headAlways ainda mata na cabeça; pelo meio, não.
  pierce: { keep: { glass: 0.9, wood: 0.65, metal: 0.6, concrete: 0.4, sand: 0.4 }, power: { rifle: 1, sniper: 0.5, pistol: 1.4 }, reach: 0.9, fade: { rifle: 0.5, sniper: 0.2, pistol: 0.5 }, deep: { sniper: true }, corner: 0.25, max: 4 },
  // Fogo amigo: o aliado leva metade do dano, nunca mais que meia vida por golpe (cabeça = 50).
  ally: { factor: 0.5, max: 50 },
  slots: { primary: ['ak47', 'm4', 'parafal', 'awp'], pistol: ['r9', 'deagle', 'python'], knife: ['m9', 'karambit', 'butterfly'], he: ['he'], flash: ['flash'] },
  // Fases da recarga em fração do tempo total; lógica, som e animação usam estes mesmos números.
  weapons: {
    ak47: gun({ category: 'rifle', name: 'AK-47', torso: 35, limb: 22, auto: true, rpm: 600, mag: 30, reserve: 90, reload: 2.45, phases: { magout: 0.2, magin: 0.52, bolt: 0.76 }, equip: 0.7, spreadHip: 0.011, spreadAds: 0.0012, spreadMove: 0.045, spreadAir: 0.11, spreadPerShot: 0.0026, spreadMax: 0.04, recoil: 1.15, recoilRecover: 0.38, adsFov: 0.72, adsTime: 0.2, falloff: [25, 70, 0.8] }),
    m4: gun({ category: 'rifle', name: 'M4', torso: 33, limb: 21, auto: true, rpm: 690, mag: 30, reserve: 90, reload: 2.2, phases: { magout: 0.2, magin: 0.52, bolt: 0.78 }, equip: 0.65, spreadHip: 0.0095, spreadAds: 0.001, spreadMove: 0.04, spreadAir: 0.1, spreadPerShot: 0.0021, spreadMax: 0.034, recoil: 0.9, recoilRecover: 0.34, adsFov: 0.72, adsTime: 0.19, falloff: [25, 70, 0.8] }),
    parafal: gun({ category: 'rifle', name: 'Parafal', torso: 45, limb: 28, auto: true, rpm: 480, mag: 20, reserve: 80, reload: 2.65, phases: { magout: 0.2, magin: 0.54, bolt: 0.78 }, equip: 0.78, spreadHip: 0.0115, spreadAds: 0.001, spreadMove: 0.05, spreadAir: 0.12, spreadPerShot: 0.0034, spreadMax: 0.045, recoil: 1.5, recoilRecover: 0.42, adsFov: 0.7, adsTime: 0.22, falloff: [30, 80, 0.85] }),
    r9: gun({ category: 'pistol', name: 'R9', head: 95, torso: 20, limb: 12, auto: false, rpm: 420, mag: 15, reserve: 60, reload: 1.35, phases: { magout: 0.18, magin: 0.52, bolt: 0.76 }, equip: 0.45, spreadHip: 0.008, spreadAds: 0.0015, spreadMove: 0.018, spreadAir: 0.07, spreadPerShot: 0.004, spreadMax: 0.03, recoil: 0.7, recoilRecover: 0.24, adsFov: 0.84, adsTime: 0.13, falloff: [18, 50, 0.7] }),
    deagle: gun({ category: 'pistol', name: 'Desert Eagle', headAlways: true, torso: 45, limb: 25, auto: false, rpm: 240, mag: 7, reserve: 35, reload: 1.65, phases: { magout: 0.18, magin: 0.52, bolt: 0.76 }, equip: 0.52, spreadHip: 0.0105, spreadAds: 0.0013, spreadMove: 0.032, spreadAir: 0.1, spreadPerShot: 0.014, spreadMax: 0.05, recoil: 2.2, recoilRecover: 0.36, adsFov: 0.82, adsTime: 0.15, falloff: [20, 55, 0.75] }),
    python: gun({ category: 'pistol', name: 'Python', torso: 55, limb: 30, auto: false, rpm: 140, mag: 6, reserve: 30, reload: 1.95, phases: { magout: 0.24, magin: 0.56, bolt: 0.78 }, equip: 0.55, spreadHip: 0.0105, spreadAds: 0.001, spreadMove: 0.034, spreadAir: 0.1, spreadPerShot: 0.017, spreadMax: 0.05, recoil: 2.7, recoilRecover: 0.42, adsFov: 0.82, adsTime: 0.16, falloff: [22, 60, 0.75] }),
    awp: gun({ category: 'sniper', name: 'AWP', headAlways: true, torso: 120, limb: 95, auto: false, rpm: 41, boltTime: 1.2, boltPhases: { open: 0.28, close: 0.62 }, mag: 5, reserve: 25, reload: 3.4, phases: { magout: 0.18, magin: 0.5, bolt: 0.72 }, equip: 0.95, spreadHip: 0.075, spreadAds: 0.0002, spreadMove: 0.06, spreadAir: 0.14, spreadPerShot: 0, spreadMax: 0.15, recoil: 3.2, recoilRecover: 0.55, adsFov: 0.25, scope: true, adsTime: 0.07, falloff: null }),
    m9: knife({ name: 'M9', equip: 0.45 }),
    karambit: knife({ name: 'Karambit', inspect: 1.05, equip: 0.8 }),
    butterfly: knife({ name: 'Butterfly', inspect: 0.8, equip: 1.0 }),
    he: grenade({ name: 'Granada explosiva', count: 3, fuse: 1.7, damage: 120, radius: 8.5 }),
    flash: grenade({ name: 'Flashbang', count: 3, fuse: 1.5, radius: 32, blind: 3.6 }), // blind: segundos no pior caso
    none: { kind: 'none', category: 'knife', name: 'Mãos vazias', auto: false, equip: 0.2 },
    // C4: fases do plantio em fração do tempo; taps = instantes das teclas; arm = quando a luz acende e ela desce para o chão.
    c4: { kind: 'bomb', category: 'knife', name: 'C4', auto: false, equip: 0.6, inspect: 2.4, plantPhases: { taps: [0.16, 0.25, 0.34, 0.43, 0.52, 0.61, 0.7], arm: 0.8 } },
  },
  quality: { // detail = nível das texturas e dos modelos; pr = teto da resolução interna; shadows = mapa de sombra estático (desenhado uma vez)
    baixo: { detail: 0, pr: 0.7, shadows: false, shadowSize: 512, particles: 0.4 },
    medio: { detail: 1, pr: 1, shadows: true, shadowSize: 1024, particles: 0.8 },
    alto: { detail: 2, pr: 1.5, shadows: true, shadowSize: 2048, particles: 1 },
  },
};
