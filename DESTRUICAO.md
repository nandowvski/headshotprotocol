# Modo Destruição beta, mapa A Fábrica: contrato entre módulos

Leia também CONTRACT.md. Código em ES modules, comentários curtos em pt-BR, textos do jogo em pt-BR sem travessões. FPS alto acima de tudo: nada de objeto novo por quadro.
O **Treino não pode mudar em nada**: mesmos números, mesmo mapa, mesmos bots, mesmos testes passando.
Nenhum agente faz commit, push ou build de index.html; quem integra é o coordenador (src/main.js é só dele). Cada um mexe só nos seus arquivos.
Página de teste: dev.html (carrega src/ direto). Ver tools/browser.mjs e tools/*.test.mjs. Testes rápidos (até 1 minuto cada); a máquina tem 4 núcleos e é dividida com outros agentes.

## Regras do Nando
- 5x5 (jogador + 4 aliados contra 5), TR contra CT, bombs A e B. Beta, com bots.
- Uma C4 por time TR. TR dentro do bomb **segura E** por 4 s e planta (barra de tempo). Soltar E, sair do lugar ou morrer cancela.
- C4 explode 30 s depois de plantada. CT perto dela segura E por 6 s e desarma.
- G solta no chão o que está na mão: rifle, sniper, pistola, faca, granada, flash e a C4. Dá para pegar do chão.
- Minimapa embaixo na tela com a posição do jogador; zoom do minimapa nas configurações.
- Aliados aparecem através da parede; inimigos nunca.
- Dano, hitbox, varar parede e penalidade de movimento são as regras que já existem (ballistics.js), para todos.
## Escolhas nossas (o Nando pode mudar)
- O jogador escolhe TR ou CT no lobby. Rodada: 8 s de preparação parados (freeze, pode comprar com B, grátis), 1:45 de rodada, vence quem fizer 7. Troca de lado depois de 6 rodadas.
- Compra só no freeze e nos 10 s seguintes. Munição não é infinita: a do CONFIG. 1 HE e 1 flash por rodada.
- Quem morre assiste um aliado vivo até acabar a rodada. Ninguém renasce no meio dela.
- Sem tempo: vence o CT. C4 plantada: o relógio da rodada para e só conta a bomba. TR todo morto com C4 plantada: o CT ainda precisa desarmar.

## Donos
- **mapa**: src/world.js, src/map.js, src/maps/fabrica.js, tools/world*.mjs
- **bots**: src/characters.js, src/charmodel.js, src/bots.js, src/nav.js, tools/characters*.mjs, tools/bots.test.mjs
- **regras**: src/match.js, src/drops.js, src/weapons.js, src/player.js, src/grenades.js, src/view/*, src/keys.js, src/config.js, tools/{weapons,player,grenades,view,match}*.mjs
- **tela**: src/hud.js, src/overlays.js, src/minimap.js, src/info.js, css/, dev.html, tools/live.ui.test.mjs
- **som**: src/audio.js, src/sounds.js, src/effects.js, tools/{audio,effects}*.mjs

## world (mapa)
Tudo que já existe continua igual. Novo:
- `world.load(name)`: 'treino' (padrão ao criar) ou 'fabrica'. Troca colisão, tiro, malha, chão, luz e sombra; atualiza no próprio objeto `world.name, spawn, bots, menuCamera, bounds{minX,maxX,minZ,maxZ}`. A malha de cada mapa fica guardada depois da primeira vez; o mapa que não está em uso sai da cena. Nada muda se o nome já é o atual.
- `world.info` (null no treino): `{ spawns:{ tr:[{x,y,z,yaw} x5], ct:[...x5] }, sites:{ A:{x,y,z,poly:[[x,z]...]}, B:{...} }, rooms:[{name,x,z}], plan:{ floor:[ [[x,z]...] ], solids:[ [[x,z]...] ] } }`. `plan` são polígonos vistos de cima para o minimapa: áreas onde se anda e os obstáculos maiores.
- `world.siteAt(x, z)` devolve 'A', 'B' ou null.
- Caixas giradas em torno de Y (paredes diagonais da planta) valem para moveBody, canStand, raycast, exit, nearEdge.
- `raycast(...,clear=true)` ignora vidro (já existe).
- fabrica: `world.bots` é [] (quem cria os 9 bots é o match).
## characters (bots)
- `characters.load(spots)`: troca todos os personagens. spot = {team:'ally'|'enemy', side:'tr'|'ct', name, position:Vector3, yaw, route?, brain?:true}. No treino: `characters.load(world.bots)`. `list` e `bodies` são sempre os MESMOS arrays (mude o conteúdo). Repetir a troca não vaza memória.
- Personagem com brain: `think` do treino não roda; quem move é bots.js pela entrada `c.move = {x,z (direção desejada, 0 a 1), yaw (para onde olhar), pitch, gait:'idle'|'walk'|'run'|'crouch', jump:false}`. Não renasce sozinho; `characters.revive(c, position, yaw)` recoloca. O corpo morto fica até a próxima rodada.
- c.side, c.weapon ('ak47' TR, 'm4' CT, algum com 'awp'), c.kills.
- `characters.damage(c, amount, info)`: info.by = quem atirou ('player' se faltar, ou o personagem). Vai no evento 'hit' como `by` e no 'death' como `by`, `part`, `weapon`.
- `characters.setXray(on)`: contorno azul de ALIADO desenhado também através da parede (depthTest separado, barato). Inimigo nunca. Ligado só no Destruição.
- `createBots({ world, characters, player, match, bus, effects })` em src/bots.js: `load()` (monta a navegação do mapa atual), `reset()` (início de rodada), `update(dt)`. IA: rotas variadas por rodada, o portador da C4 vai a um bomb e planta com `match.hold(c,'plant',dt)`, os outros protegem; TR pega C4 caída; CT se divide entre A e B, gira ao plantar, desarma com `match.hold(c,'defuse',dt)`. Só enxergam com linha de visão (world.raycast clear), num cone, com tempo de reação humano; mira com erro, rajadas, recuo; dificuldade média num objeto CONFIG local. Não atiram através de aliado. Flash cega (c.blindTime).
- Tiro do bot: hitscan contra mundo, personagens e jogador (cilindros/caixas: cabeça, tronco, pernas), dano com shotDamage; emite 'botShot' {character, weapon, origin, direction, end}; no jogador chama `player.damage`.
- src/nav.js: grade montada com world.canStand/moveBody a partir dos spawns, A* sem travar o quadro (reparta o trabalho), caminho alisado. Montagem abaixo de 300 ms.
## player, weapons, drops, match (regras)
- `player.state.alive` (sempre true no treino), `player.state.health`. `player.damage(amount, {by, part, direction, weapon})` emite 'playerHurt' {amount, health, direction, by, part}; ao zerar 'playerDeath' {by, part, weapon}. `player.spawnAt({x,y,z,yaw})`. `player.setFrozen(bool)`: olha e troca de arma, não anda. Vivo de novo com spawnAt ou reset.
- weapons: `setInfinite(bool)`; `setInventory({primary,pistol,knife,he,flash} com id ou null)`; `state.owned`; `drop()` solta o item da mão e troca para o próximo; `give(id, {mag,reserve})`; mãos vazias = kind 'none' sem travar nada. No treino G também solta, e cai no chão como no Destruição.
- `createDrops({scene, world, bus, view?})` em drops.js: itens no chão com física simples e modelo da arma, `spawn(id, position, velocity, ammo)`, `nearest(position)`, `take(item)`, `reset()`, `update(dt)`. Andar por cima pega se o slot estiver vazio; E perto troca pelo da mão do mesmo slot. O item não volta para quem soltou por 0,6 s. A C4 é id 'c4' (kind 'bomb').
- C4 na mão: tecla 5 de novo depois da flash, ou `slot6` tecla 6; segurar E planta com ela em qualquer mão. keys.js: ações novas `use` (E), `drop` (G), `slot6` (6).
- `createMatch({ bus, world, player, weapons, characters, drops, input, camera })` em match.js: `active`, `start(side)`, `stop()`, `update(dt)`, `hold(who, 'plant'|'defuse', dt)` chamado a cada quadro enquanto segura (who = 'player' ou personagem; para de chamar = cancela).
- `match.state = { side, phase:'freeze'|'live'|'planted'|'over'|'end', time, round, score:{tr,ct}, need:7, canBuy, winner, reason:'kills'|'bomb'|'defuse'|'time', bomb:{state:'carried'|'dropped'|'planted'|'defused'|'exploded', carrier:'player'|personagem|null, position:Vector3, site, left}, action:null|{kind,who,progress}, hint:null|'plant'|'defuse', watching:personagem|null, me:{kills,deaths} }`. O mesmo objeto sempre.
- Câmera de quem morreu: atrás do ombro do aliado `watching`; clique troca de aliado; sem aliado vivo fica parada.
- C4 explodindo mata perto (raio 12 m a 100% até 6 m), com world.raycast.
- Morto larga a arma principal e a C4.
## Eventos do bus (além dos atuais)
roundStart{round}, roundLive, plantStart{who,site}, plantStop, planted{who,site,position}, defuseStart{who}, defuseStop, defused{who}, bombTick{position,left} (quem emite é o match, cada vez mais rápido), bombExplode{position}, roundEnd{winner,reason,won}, matchEnd{won,score}, sideSwap{side}, drop{id,position}, pick{id,position}, dropLand{id,position}, bombDrop{position}, bombPick{who}, playerHurt, playerDeath, botShot, kill{killer,victim,weapon,head} (killer/victim = 'player' ou personagem; quem emite é o match, também para mortes entre bots).
**hit e death têm `by`**: marcador de acerto, números, caveiras, avisos Kill/Headshot, placar e sons de feedback só valem quando by é 'player'.
## hud, overlays, minimap (tela)
- Lobby: Destruição (beta) jogável, com escolha TR ou CT; Treino igual; Competitivo, Deathmatch e Clã-fronto "em breve". `createHud` recebe `onPlay(kind, side)`: kind 'treino'|'destruicao'. Os ids #toModes e #play (treino) continuam; novo `#playBomb`.
- `hud.setMatch(match, world, characters, player)`; `hud.update` lê match.state quando match.active: relógio e placar no topo, faixa de vitória, barra de plantar e desarmar com segundos, dica "Segure E para plantar", ícone de quem carrega a C4, lista de mortes no canto, vida baixando com aviso vermelho de onde veio o tiro, nome de quem está sendo assistido, aviso de compra.
- minimap.js: canvas pequeno na parte de baixo (não cobre vida nem munição), gira com o jogador, planta de world.info.plan, letras A e B, aliados azuis, inimigos só quando algum do time está vendo (c.seen, posto por bots.js), C4 caída ou plantada. Redesenha a no máximo 30 vezes por segundo a partir de uma planta já desenhada fora da tela. Configuração `mapZoom` 0,5 a 2, padrão 1, em settings.
- Placar no Tab com os 10 jogadores, kills e mortes.
## som e efeitos
- Sons novos: soltar, cair e pegar arma; plantar (teclas e armar), bip da C4 posicional que acelera, desarmar (chave, cortar), explosão grande da C4, vitória, derrota, início de rodada, ser atingido, morrer. Tiro de bot: som da arma na posição, com distância e abafado atrás de parede.
- effects: traçante e clarão do tiro de bot, explosão da C4 maior que a HE. Luz piscando na C4 plantada: modelo é de drops.js.
## O mapa, nas palavras do Nando (vence a planta onde divergir)
Planta: /mnt/project-files/plantas/a-fabrica.png (abra a imagem). Nome "A Fábrica". Coordenadas: x = px*0,078, z = py*0,078, centradas em 0; ajuste a escala se precisar.
- Fábrica com muitas caixas, encomendas e empilhadeiras em todos os locais. Tem subníveis e um nível superior.
- Duto liga a Base CT à Garagem (dá para passar agachado). Depois da Garagem vem o Depósito, ligado a outro depósito que fica no Bomb A.
- A ligação TR → Bomb A se chama **Corredor**. A ligação para o Bomb B é o **Corredor B**, livre. O **Galinheiro** (gaiolas com galinhas) é a sala que a planta chama de Checkers, entre o Squeaky e o Bomb B (Nando, 28/12 11:08).
- **Céu** no Bomb B: plataforma alta com escada que dá para subir.
- Meio: ninguém nasce vendo o outro time; vários obstáculos obrigam a andar para se ver. **Nenhuma linha de visão entre os spawns TR e CT, nem da saída imediata de um para a do outro.**
- Tamanho: pouco mais da metade de um mapa de CS. Não pode ser grande: uns 10 a 13 s de corrida de cada base até um bomb.
- Granada por cima de tudo: **sem parede invisível para granada** (paredes param no topo que se vê; a céu aberto, sem teto sobre os trechos principais; `cap`/`my1` só vale para corpo). De dentro da Base TR tem de dar para jogar uma granada que cai no Bomb A.
## Granadas no Destruição (regras)
Alcance maior que no treino para o lance acima: CONFIG.modes.destruicao com velocidade do arremesso longo e pavio próprios (treino fica igual). A granada não explode antes de percorrer o lance; teste com o mapa quando ele existir.

## Nomes, mira e dano (30/12)

- `src/nomes.js`: nome do inimigo ao lado da mira (some atrás de parede, smoke, mato do Battle Royale e com o clarão da flash) e nome dos aliados sobre a cabeça, através da parede. No Battle Royale os aliados continuam em `src/br/partida.js`.
- Evento `wound { victim, by, part, amount, blast, weapon }`: todo ferimento, com ou sem servidor. `src/dano.js` soma por rodada e mostra o resumo no `roundEnd`. Nada conta além dos 100 de vida.
- Quem já morreu não acerta mais ninguém: o servidor recusa o tiro e a faca (vale a ordem em que chegam ao dono da sala). Granada de quem morreu ainda estoura, mas não machuca (`dud` em `src/grenades.js`; `nades` limpo na morte em `src/net/server.js`). 
- O aviso de C4 plantada não diz o bomb.
- `settings.crossMove`: `abre` (padrão) ou `fixa`. Cantos vermelhos com 35 de vida ou menos (`LOW` em `src/hud.js`).
- Teste: `node tools/nomes.test.mjs [fotos]`.
- Quadro do dano com dois bonequinhos (`createDamageReport` em `src/dano.js`): verde = tiros dados, vermelho = levados. Serve a outro modo: `wound(e)` soma, `show(segundos)` abre, `next()` começa conta nova e deixa o quadro velho mais 10 s, `update(dt)` por quadro, `reset()` limpa.
- Som de kill só para quem matou. Online, aviso, caveira e narrador esperam o servidor confirmar (`killSure`; o `hit` previsto traz `waiting`). No Battle Royale, ponto por alguém que eu tinha derrubado antes, e que o amigo, a zona ou o sangue terminou, conta mas não fala nada (`mineNow` em `src/br/partida.js`).
- Collateral shot: `shot` (número da bala, `weapons.js`) vai no `hit` e no `killSure`; `createCollateral()` em `src/colateral.js` diz se a mesma bala já tinha matado alguém. Fala em `sons/voz-colateral.mp3` (`tools/sons/colateral.py`). Só o Ace ganha dela.
- Online, a bala que vara não bate de novo em quem ela já atravessou (`shot.passed`). Teste: `node tools/kills.test.mjs [fotos]`.
