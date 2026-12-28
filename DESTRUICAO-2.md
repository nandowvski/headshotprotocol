# Segunda leva do Destruição (28/12)
O modo já está ligado em src/main.js e publicado. DESTRUICAO.md e CONTRACT.md continuam valendo; onde divergirem, vale este arquivo e o CONFIG.
Regras atuais: freeze 15 s com compra, rodada 2:30, 1ª rodada só de pistola, vence quem faz 7, 6 a 6 vira MD3 trocando de lado, matar aliado custa 5/10/15 s parado e o 4º expulsa, bots.setLevel('facil'|'medio'|'dificil'|'tryhard').
Todos na mesma pasta ao mesmo tempo. Regras da casa:
- Só edite os seus arquivos. Em arquivo dividido, mude só o trecho seu, com Edit, relendo antes; nunca reescreva o arquivo inteiro nem desfaça o que é de outro.
- Sem commit, sem push, sem build de index.html, sem git stash/checkout/reset.
- 4 núcleos para todo mundo: rode só os testes do que mudou. Meta: terminar em uns 12 minutos de trabalho; entregue o principal primeiro.
- O treino continua igual, salvo onde o pedido vale para ele também.
- FPS vem antes de gráfico (chamadas de desenho e triângulos contam). Textos pt-BR simples.
Donos:
- regras: src/match.js (menos a função watch), src/weapons.js, src/config.js, src/overlays.js, dinheiro e kit em src/hud.js e dev.html, tools/match*, tools/weapons.test, tools/tela.test
- camera: src/killcam.js (novo), src/main.js, src/characters.js, src/charmodel.js, função watch de src/match.js, aviso do replay em hud.js e dev.html
- maos: src/view/*, configurações da arma na tela em hud.js e dev.html (paintSettings, fields, checks)
- textura: src/world.js, src/map.js, texturas e luz, src/config.js só em quality
- mapa: src/maps/fabrica.js e tools/fabrica*
- bots: src/bots.js, src/nav.js, src/grenades.js e tools/bots*, tools/grenades.test
- som: src/audio.js, src/sounds.js, src/effects.js e tools/audio*, tools/effects*
Eventos novos: `botThrow {character, weapon:'he'|'flash', position}` (bots emite, som toca), `botReload {character, weapon}` (já existe), `buy` continua; `kit {who}` ao comprar kit; `replay {on, killer}` da câmera da morte.
state do match ganha: money, kit (bool), prices {he, flash, kit}. c.kit nos CTs bots.
