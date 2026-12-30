# Fase 2: online, economia do CS e arsenal
O pedido do Nando está resumido aqui. DESTRUICAO.md, DESTRUICAO-2.md e CONTRACT.md continuam valendo; onde divergirem, vale este arquivo e o CONFIG.
Regra de ouro: não quebrar Treino nem Destruição contra bots. FPS (150 a 200) e fluidez vencem gráfico. Custo zero: só planos grátis. Textos em pt-BR simples, sem travessão. Nada de botão que não funciona. Sem erros no console.

## Regras da casa (todos na mesma pasta ao mesmo tempo)
- Só edite os seus arquivos. Em arquivo dividido, mude só o seu trecho, com Edit, relendo antes; nunca reescreva o arquivo inteiro nem desfaça o de outro.
- Sem commit, push, build de index.html, git stash, checkout, reset.
- 4 núcleos para todos: rode só os testes do que mudou. Entregue o principal primeiro; meta de uns 25 minutos.
- Sem subagentes.

## Donos
- **arsenal**: src/view/*, src/sounds.js, src/audio.js, arma na mão do boneco em src/charmodel.js, PATTERNS em src/weapons.js, tools/{view,sidearms,audio,weapons.shots}*
- **regras**: src/match.js, src/economy.js, src/weapons.js (fora PATTERNS), src/overlays.js, src/hud.js (HUD da partida), src/info.js, src/bots.js, src/player.js, src/grenades.js (só colete), src/ballistics.js, loja e placar em dev.html e css, tools/{match,weapons,tela,bots,live}*
- **rede**: src/net/{server,client,transport}.js (novos), src/main.js, src/characters.js, gancho de rede em src/grenades.js, tools/net*
- **social**: src/net/account.js, src/lobby.js (novos), telas do menu em dev.html e css, showScreen em src/hud.js, tools/social*

## Decidido em src/config.js e src/economy.js (já escritos)
Armas novas: galil, sg553, mac10, glock (TR); parafal, aug, mp8, usp, fiveseven (CT); scout. cfg ganhou `side`, `price`, `strong` (mata na cabeça com capacete), `light` (luneta leve), `weight` (peso próprio, senão category). Peso certo: `CONFIG.weight[cfg.weight ?? cfg.category]`.
Economia, colete, preços e tempos: funções de economy.js. Não duplique contas.
Cabeça: R9, Glock, USP e Five-Seven matam sem capacete e não com ele; submetralhadora nunca mata de uma vez; em movimento o máximo é 75, menos Deagle e AWP.

## state do match (match.js e net/client.js expõem o MESMO formato; hud, overlays, minimap e weapons só leem isto)
Tudo que já existe em match.state, mais:
- `money, kit, vest (0 a 100), helmet, given {he, flash}, prices`
- `buy: { phase: 'open'|'late'|'closed', left }`: open = antes de liberar, late = tolerância com a rodada andando; `canBuy` = phase !== 'closed' e jogador vivo
- `me: { kills, deaths, assists, teamKills, ping }`; personagens ganham `assists, money, ping, vest, helmet, kit` (ping null = bot)
- `online: bool`, `waiting: ''|'spectate'|'host'` (entrou no meio e assiste / esperando o dono voltar), `selfName`
- Métodos do match usados por fora: `active, state, start, stop, update, hold(who, kind), buy(id) -> '' ou motivo de recusa (economy.refusal, ou 'time'), defuseTime(who), planter, buyLeft`. `buy('vest'|'helmet'|'kit')` e granadas/armas passam todas por ele. `buyKit()` continua como atalho.
- weapons.buy(id): na partida, chama `rules.pay(id)`, que é match.buy(id) e devolve '' ou o motivo; só entrega a arma se ''. No online a compra é validada na hora pelas mesmas contas e confirmada pelo servidor.
Fim de rodada: quem está vivo guarda armas, munição (cheia de novo), granadas, colete, capacete e kit. Morto volta com pistola inicial do lado (CONFIG.modes.destruicao.start) e a faca escolhida no menu. Troca de lado: tudo zera e o dinheiro volta a 800; desempate: 10.000 por rodada. Só dá para usar arma do outro lado pegando do chão. Matar aliado: −300, mais a punição que já existe.

## Online
Um jogador (o dono da sala) roda `net/server.js` no próprio navegador; todos, inclusive ele, jogam por `net/client.js`. Quem atira decide o acerto na própria tela (o que você viu é o que vale); o servidor aplica colete, vida, morte, dinheiro, C4, tempo e placar.
- **transport**: `{ self, host, peers, ready, send(to|null, msg, fast), on('message', fn(from, msg)), on('state', fn), rtt(id), rate, close() }`. fast = pode perder e chegar fora de ordem. Três: `loopback/BroadcastChannel` (testes em duas abas), `rtc` (WebRTC por TURN, `iceTransportPolicy: 'relay'` sempre em produção: ninguém vê IP), `realtime` (só Supabase, até 4 jogadores, quando a ponte ainda não tem chave).
- Limite do Supabase grátis: 100 mensagens por segundo somando enviada + cada entrega. realtime fica abaixo de 70/s no total: 1x1 uns 15 envios/s por jogador, 2x2 uns 7/s, bem menos com todo mundo parado. Dono manda em `room:CODIGO`; os outros mandam em `room:CODIGO:up`, que só o dono escuta. Canais privados. Sinalização do WebRTC em `room:CODIGO`.
- rtc: canal rápido (ordered false, maxRetransmits 0) uns 30/s com binário compacto ou JSON curto, e canal confiável para eventos.
- Personagens dos outros: interpolação com atraso pequeno e adaptado (uns 100 ms em 15/s, 50 a 60 ms em 30/s), extrapolação curta, sem teleporte. Nunca trabalhar por quadro no que não mudou.
- Caiu: os outros continuam; volta com o mesmo código e entra na rodada seguinte. Dono caiu: quem o banco escolher como novo dono (rooms.owner) retoma do último estado, recomeçando a rodada com placar e dinheiro guardados.
- Entrou no meio: assiste até a próxima rodada.

## Banco (já criado; projeto Supabase gjmkhgwgczbnsuqwyifc)
URL https://gjmkhgwgczbnsuqwyifc.supabase.co, chave pública sb_publishable_MDvr6AYpQLFmghUhmw961Q_tnbyEwe-
Tabelas (só leitura pelo cliente, com RLS): profiles(id, name, last_seen), friendships(a pediu, b, accepted), messages(id, sender, receiver, body, seen), rooms(code, owner, private, map, phase 'lobby'|'match', match_no), room_members(code, player, name, side, ready, joined_at, seen_at), invites(sender, receiver, code). Todas, menos profiles, no realtime (postgres_changes).
RPC: create_room(is_private) → código; join_room(room) → código; leave_room(); set_side(to_side 'tr'|'ct'); set_ready(is_ready); set_private(is_private); start_match() → número; end_match(); pulse() a cada 20 s → { room, friends: [{id, name, accepted, mine, online, playing, open, unread}], invites: [{from, name, code}] }; add_friend(friend_name) → 'pedido'|'aceito'|'ja_amigo'|'ja_pedido'; answer_friend(friend, accept) (false também desfaz a amizade); send_message(friend, text_body); read_messages(friend); invite_friend(friend); drop_invite(friend); follow_friend(friend) → código.
Erros (message): sem_login, sem_perfil, sala_nao_existe, sala_cheia, lado_cheio, lado_invalido, partida_andando, fora_da_sala, so_o_dono, jogador_nao_existe, e_voce, muitos_pedidos, nao_e_amigo, devagar, sala_privada.
Edge Functions (POST /functions/v1/...): cadastro {name, password} → {ok} ou {error: nome_invalido|senha_curta|muitas_contas|nome_usado|falhou}; depois entrar com signInWithPassword, e-mail `${nome minúsculo}@jogador.headshotprotocol.example`. ponte (com o token de quem entrou, e só dentro de uma sala; código em supabase/ponte.ts) sem corpo → {iceServers} (chave TURN) ou {sfu: true} (chave de app do SFU, a que existe hoje) ou {error}. No SFU: op open → {sid, sdp}; answer {sid, sdp}; pub {sid, name} e sub {sid, other, name} → {ids: [garantido, rápido]}; cada um só mexe na própria sessão e só assina quem está na mesma sala (private.sfu). rename_me(new_name) → {name, left}: a primeira escolha do nick não conta (profiles.renames começa em -1), depois são 2 trocas; o usuário do login nunca muda.

## Ligação social → rede
`createLobby({ account, onMatch, onLeave })`. Quando rooms.phase vira 'match' (ou ao entrar numa sala já em partida), chama `onMatch({ code, matchNo, self: {id, name}, owner, members: [{id, name, side}], client })`, client = supabase-js já logado. A cada mudança de members ou owner durante a partida: `lobby.on('room', fn(room))`. `lobby.finish()` (dono, no fim) chama end_match e volta todos ao lobby; `lobby.leave()` sai da sala. main.js captura o mouse no clique: quem não clicou agora vê um botão "Entrar na partida".
Módulo rede: `createOnline({ bus, world, player, weapons, characters, drops, input, camera, grenades })` com a interface de match acima e `join({ transport, self, members, owner, matchNo })`, `room({members, owner})`, `chat(text, team)`. main.js escolhe quem é o `match` ativo por um objeto-fachada, para hud e overlays não saberem a diferença.
Chat: overlays emite `chat { text, team }`; mensagem de outro chega em `chatIn { name, text, team, side }`.


## Completar com bots (30/12)
O dono marca "Completar com bots" e a dificuldade na sala; os dois times vão até 5. `createServer({ bots: true })` cria pessoas `bot:N` (linha com `bt: 1`), que entram e saem no começo da rodada conforme chega gente. Corpo e cabeça deles vivem só no jogo do dono: `crew` em net/client.js, com uma segunda `createBots({ net: true })`, falando com o servidor pelas mesmas mensagens de uma pessoa (pose, hit, use, pick). Para os outros são personagens de rede comuns. Dono caiu: o novo dono recebe os bots pelo `save`.
Banco sem mudança: a dificuldade é guardada em rooms.opts como combinação de size e team (tabela BOTS em lobby.js), porque set_opts só aceita os campos do Battle Royale. Quando o banco for mexido por outro motivo, vale criar um campo próprio. Partida com bots não conta no KD. Teste: tools/net.bots.test.mjs.
