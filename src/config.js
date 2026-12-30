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
      map: 'fabrica', maps: { fabrica: 'A Fábrica', paraiso: 'Paraíso' }, need: 7, swapAfter: 6, freeze: 10, freezeFirst: 15, freezeLast: 8, buy: 10, round: 150, pause: 5, // freeze: compra antes de liberar (First: 1ª de cada metade; Last: rodada decisiva); buy: tolerância de compra depois de liberar; pause: entre rodadas
      overtime: 2, // empate em need-1: melhor de 3, vence quem fizer 2, trocando de lado a cada rodada
      prices: { he: 400, flash: 400, smoke: 300, kit: 400, vest: 650, helmet: 1100, refit: 450 }, // helmet = colete + capacete; refit = só o capacete, para quem já tem colete inteiro. Preço das armas: price em weapons
      // Economia do CS com os ajustes do Nando (submetralhadora 400, faca 600). loss: bônus por derrotas seguidas.
      money: { start: 800, max: 16000, overtime: 10000, win: 3250, winKills: 3500, loss: [1400, 1900, 2400, 2900, 3400], plant: 300, defuse: 300, teamKill: -300, reward: { pistol: 300, smg: 400, rifle: 300, sniper: 300, knife: 600, grenade: 300 } },
      start: { tr: 'glock', ct: 'usp' }, assist: 40, // assist: dano mínimo num inimigo que um aliado abateu
      pistolRounds: [1, 7], teamKill: [5, 10, 15], // rodadas só de pistola; s parado na rodada seguinte por aliado morto (o próximo expulsa)
      plant: 4, defuse: 8, defuseKit: 4, bomb: 30, slip: 0.5, defuseReach: 1.5, // slip: quanto dá para sair do lugar plantando antes de cancelar
      blast: { damage: 150, full: 6, radius: 12 }, // C4: dano cheio até full, some em radius
      deathCam: 1.1, // antes de assistir um aliado
      watchThird: true, // morto pode trocar a câmera do aliado para terceira pessoa; competitivo e clã-fronto ficam sem isto (só primeira)
      // carry: quantas de cada por rodada. Arremesso longo atravessa o mapa: o pavio espera a granada encostar em algo (touch = tempo mínimo depois disso; limit = teto no ar).
      grenades: { carry: { he: 1, flash: 2, smoke: 1 }, speed: 30, up: 0.12, fuse: { he: 1.9, flash: 1.6, smoke: 1.5 }, touch: 0.35, limit: 6 },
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
  // Movimentação um pouco mais rápida no Treino e na Destruição (contra bots e online), EM TESTE. `on: false` devolve a de antes. O Battle Royale tem os números dele em br/regras.js.
  // pace = velocidade do jogador; leap = velocidade no pulo em relação à corrida; bots = velocidade dos bots que pensam (os alvos do Treino seguem a rota de sempre).
  fast: { on: true, pace: 1.15, leap: 1, bots: 1.1 },
  // Peso por categoria: velocidade (m/s) e resposta. O normal é correr (run); Shift anda sem barulho (walk). air = velocidade máxima no ar: só a faca emenda com folga um pulo por caixa no treino. accel/stop = tempo até ~95% da velocidade / até parar.
  weight: {
    knife: { walk: 3.52, run: 6.74, air: 5.3, accel: 0.12, stop: 0.1, sway: 0.55, bob: 0.8, lag: 0.6, fovRun: 7, fovBase: 3 },
    pistol: { walk: 3.1, run: 5.88, air: 4.7, accel: 0.14, stop: 0.11, sway: 0.7, bob: 0.85, lag: 0.7, fovRun: 5, fovBase: 0 },
    smg: { walk: 3.02, run: 5.73, air: 4.65, accel: 0.15, stop: 0.12, sway: 0.8, bob: 0.9, lag: 0.8, fovRun: 5, fovBase: 0 },
    scout: { walk: 2.83, run: 5.35, air: 4.45, accel: 0.2, stop: 0.15, sway: 1.1, bob: 1, lag: 1.2, fovRun: 4, fovBase: 0 }, // sniper leve: weight na arma aponta para cá
    rifle: { walk: 2.89, run: 5.46, air: 4.5, accel: 0.19, stop: 0.14, sway: 1, bob: 1, lag: 1, fovRun: 4, fovBase: 0 },
    grenade: { walk: 3.15, run: 5.99, air: 4.8, accel: 0.13, stop: 0.11, sway: 0.65, bob: 0.85, lag: 0.7, fovRun: 5, fovBase: 0 },
    sniper: { walk: 2.46, run: 4.63, air: 4.0, accel: 0.3, stop: 0.21, sway: 1.5, bob: 1.15, lag: 1.7, fovRun: 3, fovBase: 0 },
  },
  mouse: { radPerCount: 0.0011 }, // vezes a sensibilidade do menu (padrão 1)
  // Campo de visão HORIZONTAL em tela 16:9, em graus, como no menu.
  settings: { sens: 1, fov: 90, hand: 'destro', volume: 0.7, music: 0.7, ambient: 0.6, quality: 'alto', fps: true, autoReload: true, crouchToggle: false, scopeToggle: true, scopeRifle: true, crossW: 9, crossH: 9, crossThick: 2, crossGap: 1, crossEdge: true, crossStyle: 'cruz', crossMove: 'abre', crossColor: '#f4f4f0' },
  character: { health: 100, corpseTime: 3, respawn: 4, radius: 0.36, height: 1.8 },
  training: { infinite: true }, // campo de treino: munição reserva e granadas não acabam (o pente gasta normalmente)
  moving: { factor: 0.75, speed: 1 }, // atirar andando, correndo ou no ar tira 25% do dano; abaixo de speed (m/s) conta como parado. headAlways na arma: na cabeça não perde nada
  // Todo obstáculo pode ser varado, desde que o caminho da bala por dentro dele seja curto (parede, chapa, canto de caixa).
  // keep = parte do dano que sobra; power < 1 fura melhor, > 1 fura pior (expoente). reach = metros que a bala aguenta por dentro,
  // somando os obstáculos; fade = quanto do dano ainda se perde até lá. Só as armas de deep passam de reach (a sniper vara o meio da caixa).
  // corner: só varando a esta distância (m) da borda do obstáculo quem tem headAlways ainda mata na cabeça; pelo meio, não.
  pierce: { keep: { glass: 0.9, wood: 0.65, metal: 0.6, concrete: 0.4, sand: 0.4 }, power: { rifle: 1, smg: 1.4, sniper: 0.5, pistol: 1.4 }, reach: 0.9, fade: { rifle: 0.5, smg: 0.5, sniper: 0.2, pistol: 0.5 }, deep: { sniper: true }, corner: 0.25, max: 4 },
  // Fogo amigo: o aliado leva metade do dano, nunca mais que meia vida por golpe (cabeça = 50).
  ally: { factor: 0.5, max: 50 },
  // Fumaça. Metros e segundos. cells: quantas células enche (volume); reach: até onde vai num corredor; squash: achata a bola; thick: opacidade por metro; blind: metros de fumaça que tampam a visão.
  smoke: { cell: 0.4, cells: 1500, reach: 6.8, squash: 1.18, max: 10, grow: 2, life: 18, fade: 2.5, thick: 5.5, blind: 0.7,
    hole: { open: 0.05, hold: 0.45, close: 1, pistol: 0.22, smg: 0.22, rifle: 0.29, sniper: 0.42 }, // furo da bala: raio por tipo de arma
    blast: { radius: 4.3, open: 0.14, hold: 1.5, close: 2.4 } }, // explosiva: abre, segura e a fumaça volta
  // Colete e capacete. keep = parte do dano que passa; wear = quanto do dano segurado gasta o colete; o capacete só segura o que está em helmet.
  armor: { keep: { pistol: 0.75, smg: 0.8, rifle: 0.72, sniper: 0.92, grenade: 0.55, c4: 0.8 }, wear: 0.5, parts: ['torso', 'thigh', 'arm'], helmet: { smg: 0.65, pistol: 0.7 } },
  slots: { primary: ['ak47', 'm4', 'galil', 'parafal', 'sg553', 'aug', 'mac10', 'mp8', 'scout', 'awp'], pistol: ['glock', 'usp', 'r9', 'fiveseven', 'deagle', 'python'], knife: ['m9', 'karambit', 'butterfly'], he: ['he'], flash: ['flash'], smoke: ['smoke'] },
  // Fases da recarga em fração do tempo total; lógica, som e animação usam estes mesmos números.
  weapons: {
    // side: só esse lado compra (sem side, os dois). price em dólares. strong: na cabeça mata mesmo com capacete.
    ak47: gun({ category: 'rifle', name: 'AK-47', side: 'tr', price: 2700, strong: true, torso: 35, limb: 22, auto: true, rpm: 600, mag: 30, reserve: 90, reload: 2.45, phases: { magout: 0.2, magin: 0.52, bolt: 0.76 }, equip: 0.7, spreadHip: 0.011, spreadAds: 0.0012, spreadMove: 0.045, spreadAir: 0.11, spreadPerShot: 0.0026, spreadMax: 0.04, recoil: 0.72, recoilRecover: 0.38, adsFov: 0.72, adsTime: 0.2, falloff: [25, 70, 0.8] }),
    m4: gun({ category: 'rifle', name: 'M4A4', side: 'ct', price: 3100, strong: true, torso: 33, limb: 21, auto: true, rpm: 690, mag: 30, reserve: 90, reload: 2.2, phases: { magout: 0.2, magin: 0.52, bolt: 0.78 }, equip: 0.65, spreadHip: 0.0095, spreadAds: 0.001, spreadMove: 0.04, spreadAir: 0.1, spreadPerShot: 0.0021, spreadMax: 0.034, recoil: 0.58, recoilRecover: 0.34, adsFov: 0.72, adsTime: 0.19, falloff: [25, 70, 0.8] }),
    // Galil e Parafal: rifle barato de cada lado, quase iguais, com luneta leve (light: zoom fraco e ainda com espalhamento de rifle).
    galil: gun({ category: 'rifle', name: 'Galil', side: 'tr', price: 1800, strong: true, torso: 30, limb: 19, auto: true, rpm: 620, mag: 35, reserve: 90, reload: 2.6, phases: { magout: 0.2, magin: 0.54, bolt: 0.78 }, equip: 0.72, spreadHip: 0.0125, spreadAds: 0.0024, spreadMove: 0.048, spreadAir: 0.12, spreadPerShot: 0.0029, spreadMax: 0.043, recoil: 0.76, recoilRecover: 0.4, adsFov: 0.5, scope: true, light: true, adsTime: 0.24, falloff: [25, 70, 0.78] }),
    sg553: gun({ category: 'rifle', name: 'SG 553', side: 'tr', price: 3000, strong: true, torso: 34, limb: 21, auto: true, rpm: 560, mag: 30, reserve: 90, reload: 2.6, phases: { magout: 0.2, magin: 0.52, bolt: 0.77 }, equip: 0.74, spreadHip: 0.0105, spreadAds: 0.0008, spreadMove: 0.046, spreadAir: 0.11, spreadPerShot: 0.0023, spreadMax: 0.037, recoil: 0.68, recoilRecover: 0.38, adsFov: 0.68, optic: true, adsTime: 0.23, falloff: [30, 80, 0.86] }),
    aug: gun({ category: 'rifle', name: 'AUG', side: 'ct', price: 3300, strong: true, torso: 32, limb: 20, auto: true, rpm: 620, mag: 30, reserve: 90, reload: 2.7, phases: { magout: 0.2, magin: 0.52, bolt: 0.77 }, equip: 0.74, spreadHip: 0.0098, spreadAds: 0.0007, spreadMove: 0.043, spreadAir: 0.105, spreadPerShot: 0.0021, spreadMax: 0.034, recoil: 0.6, recoilRecover: 0.36, adsFov: 0.68, optic: true, adsTime: 0.23, falloff: [30, 80, 0.86] }),
    // Submetralhadoras: cadência altíssima, dano de corpo um pouco abaixo da pistola, e a cabeça não mata de uma vez.
    mac10: gun({ category: 'smg', name: 'MAC-10', side: 'tr', price: 1050, head: 72, torso: 18, limb: 11, auto: true, rpm: 880, mag: 30, reserve: 100, reload: 2.1, phases: { magout: 0.2, magin: 0.54, bolt: 0.78 }, equip: 0.48, spreadHip: 0.0165, spreadAds: 0.0075, spreadMove: 0.027, spreadAir: 0.08, spreadPerShot: 0.0031, spreadMax: 0.056, recoil: 0.82, recoilRecover: 0.28, adsFov: 0.84, adsTime: 0.14, falloff: [12, 38, 0.6] }),
    mp8: gun({ category: 'smg', name: 'MP8', side: 'ct', price: 1250, head: 76, torso: 19, limb: 12, auto: true, rpm: 830, mag: 30, reserve: 120, reload: 2.0, phases: { magout: 0.2, magin: 0.54, bolt: 0.78 }, equip: 0.48, spreadHip: 0.0155, spreadAds: 0.0066, spreadMove: 0.026, spreadAir: 0.08, spreadPerShot: 0.0029, spreadMax: 0.052, recoil: 0.76, recoilRecover: 0.28, adsFov: 0.84, adsTime: 0.14, falloff: [13, 40, 0.62] }),
    parafal: gun({ category: 'rifle', name: 'Parafal', side: 'ct', price: 1950, strong: true, torso: 32, limb: 20, auto: true, rpm: 580, mag: 30, reserve: 90, reload: 2.65, phases: { magout: 0.2, magin: 0.54, bolt: 0.78 }, equip: 0.78, spreadHip: 0.012, spreadAds: 0.0022, spreadMove: 0.048, spreadAir: 0.12, spreadPerShot: 0.0029, spreadMax: 0.042, recoil: 0.76, recoilRecover: 0.4, adsFov: 0.5, scope: true, light: true, adsTime: 0.24, falloff: [27, 74, 0.8] }),
    // Pistolas iniciais, de graça: glock dispara mais rápido, usp é mais certeira.
    glock: gun({ category: 'pistol', name: 'Glock', side: 'tr', price: 0, torso: 20, limb: 12, auto: false, rpm: 440, mag: 20, reserve: 100, reload: 1.45, phases: { magout: 0.18, magin: 0.52, bolt: 0.76 }, equip: 0.42, spreadHip: 0.0092, spreadAds: 0.0024, spreadMove: 0.016, spreadAir: 0.07, spreadPerShot: 0.0042, spreadMax: 0.032, recoil: 0.48, recoilRecover: 0.24, adsFov: 0.84, adsTime: 0.13, falloff: [15, 45, 0.65] }),
    usp: gun({ category: 'pistol', name: 'USP', side: 'ct', price: 0, torso: 22, limb: 13, auto: false, rpm: 360, mag: 12, reserve: 48, reload: 1.5, phases: { magout: 0.18, magin: 0.52, bolt: 0.76 }, equip: 0.45, spreadHip: 0.0076, spreadAds: 0.0014, spreadMove: 0.019, spreadAir: 0.07, spreadPerShot: 0.0046, spreadMax: 0.03, recoil: 0.55, recoilRecover: 0.25, adsFov: 0.84, adsTime: 0.13, falloff: [18, 50, 0.7] }),
    fiveseven: gun({ category: 'pistol', name: 'Five-Seven', side: 'ct', price: 500, torso: 24, limb: 14, auto: false, rpm: 400, mag: 20, reserve: 80, reload: 1.5, phases: { magout: 0.18, magin: 0.52, bolt: 0.76 }, equip: 0.45, spreadHip: 0.0085, spreadAds: 0.0016, spreadMove: 0.018, spreadAir: 0.07, spreadPerShot: 0.0044, spreadMax: 0.031, recoil: 0.6, recoilRecover: 0.26, adsFov: 0.84, adsTime: 0.13, falloff: [20, 55, 0.75] }),
    r9: gun({ category: 'pistol', name: 'R9', price: 300, torso: 20, limb: 12, auto: false, rpm: 420, mag: 15, reserve: 60, reload: 1.35, phases: { magout: 0.18, magin: 0.52, bolt: 0.76 }, equip: 0.45, spreadHip: 0.008, spreadAds: 0.0015, spreadMove: 0.018, spreadAir: 0.07, spreadPerShot: 0.004, spreadMax: 0.03, recoil: 0.55, recoilRecover: 0.24, adsFov: 0.84, adsTime: 0.13, falloff: [18, 50, 0.7] }),
    deagle: gun({ category: 'pistol', name: 'Desert Eagle', price: 700, strong: true, headAlways: true, torso: 45, limb: 25, auto: false, rpm: 240, mag: 7, reserve: 35, reload: 1.65, phases: { magout: 0.18, magin: 0.52, bolt: 0.76 }, equip: 0.52, spreadHip: 0.0105, spreadAds: 0.0013, spreadMove: 0.032, spreadAir: 0.1, spreadPerShot: 0.014, spreadMax: 0.05, recoil: 1.8, recoilRecover: 0.36, adsFov: 0.82, adsTime: 0.15, falloff: [20, 55, 0.75] }),
    python: gun({ category: 'pistol', name: 'Python', price: 600, strong: true, torso: 55, limb: 30, auto: false, rpm: 140, mag: 6, reserve: 30, reload: 1.95, phases: { magout: 0.24, magin: 0.56, bolt: 0.78 }, equip: 0.55, spreadHip: 0.0105, spreadAds: 0.001, spreadMove: 0.034, spreadAir: 0.1, spreadPerShot: 0.017, spreadMax: 0.05, recoil: 2.2, recoilRecover: 0.42, adsFov: 0.82, adsTime: 0.16, falloff: [22, 60, 0.75] }),
    scout: gun({ category: 'sniper', name: 'Scout', weight: 'scout', price: 1700, strong: true, torso: 82, limb: 60, auto: false, rpm: 48, boltTime: 1.05, boltPhases: { open: 0.28, close: 0.62 }, mag: 10, reserve: 60, reload: 2.9, phases: { magout: 0.18, magin: 0.5, bolt: 0.72 }, equip: 0.8, spreadHip: 0.055, spreadAds: 0.0002, spreadMove: 0.042, spreadAir: 0.09, spreadPerShot: 0, spreadMax: 0.12, recoil: 2.1, recoilRecover: 0.45, adsFov: 0.27, scope: true, adsTime: 0.07, falloff: null }),
    awp: gun({ category: 'sniper', name: 'AWP', price: 4750, strong: true, headAlways: true, torso: 120, limb: 95, auto: false, rpm: 41, boltTime: 1.2, boltPhases: { open: 0.28, close: 0.62 }, mag: 5, reserve: 25, reload: 3.4, phases: { magout: 0.18, magin: 0.5, bolt: 0.72 }, equip: 0.95, spreadHip: 0.075, spreadAds: 0.0002, spreadMove: 0.06, spreadAir: 0.14, spreadPerShot: 0, spreadMax: 0.15, recoil: 3.2, recoilRecover: 0.55, adsFov: 0.25, scope: true, adsTime: 0.07, falloff: null }),
    m9: knife({ name: 'M9', equip: 0.75 }),
    karambit: knife({ name: 'Karambit', inspect: 1.05, equip: 0.8 }),
    butterfly: knife({ name: 'Butterfly', inspect: 0.8, equip: 1.0 }),
    he: grenade({ name: 'Granada explosiva', count: 3, fuse: 1.7, damage: 120, radius: 8.5 }),
    flash: grenade({ name: 'Flashbang', count: 3, fuse: 1.5, radius: 32, blind: 3.6 }), // blind: segundos no pior caso
    smoke: grenade({ name: 'Granada de fumaça', count: 3, fuse: 1.5 }), // tamanho, tempo e furos em CONFIG.smoke
    none: { kind: 'none', category: 'knife', name: 'Mãos vazias', auto: false, equip: 0.2, reach: 1.5, quick: { damage: 20, head: 35, time: 0.46, hitAt: 0.36 } }, // o soco só existe no Battle Royale
    // C4: fases do plantio em fração do tempo; taps = instantes das teclas; arm = quando a luz acende e ela desce para o chão.
    c4: { kind: 'bomb', category: 'knife', name: 'C4', auto: false, equip: 0.6, inspect: 2.4, plantPhases: { taps: [0.16, 0.25, 0.34, 0.43, 0.52, 0.61, 0.7], arm: 0.8 } },
  },
  quality: { // detail = nível das texturas e dos modelos; pr = teto da resolução interna; shadows = mapa de sombra estático (desenhado uma vez)
    baixo: { detail: 0, pr: 0.7, shadows: false, shadowSize: 512, particles: 0.4 },
    medio: { detail: 1, pr: 0.9, shadows: true, shadowSize: 1024, particles: 0.8 },
    alto: { detail: 2, pr: 1.5, shadows: true, shadowSize: 2048, particles: 1 },
  },
};
