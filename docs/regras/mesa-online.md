# Mesa online (servidor): sala, voz, Modo Streamer

Regras detalhadas, tiradas do `CLAUDE.md` (que tem o índice). Leia quando a tarefa tocar neste assunto e
atualize aqui quando a regra mudar.

## Mesa online (servidor) — `OnlineTables`, rota `mesa-online/:id`
- **Conta** (`ServerAccountService`, `core/`): a do dono ou a do convidado, com sessão por cookie HttpOnly (o token nunca
  chega ao JavaScript). As rotas esperam `ensureChecked()`.
  `ServerApiService` chama `/api` com URLs relativas (proxy do `ng serve`); erros do servidor viram `ServerError` em
  PT-BR e servidor desligado vira o aviso `SERVER_OFFLINE`.
- **Minhas mesas → "Mesas online"** (`features/tables/online-tables`): menu da conta (Baixar meus dados, Excluir a conta,
  Sair), criar mesa pelo nome (dono) e, por mesa, o papel da conta, "Gerar convite" (link de uso único, mostrado uma vez),
  "Jogadores" (nome + id, link de retorno, tirar da mesa), "Excluir mesa" ou "Sair da mesa" e "Abrir mesa online". O convidado
  só vê as mesas dele.
- **A mesa de jogo é sempre online** (`GameTablePage`, rota `mesa-online/:id`): busca a mesa (`OnlineTablesService.get`,
  com o motivo na tela se não abrir) e chama `session.connect(id)`. A conexão é a `TableRoom`
  (`services/table-room.ts` + spec com WebSocket falso: WebSocket, `seq`, `ready` = conectada e com o `welcome`).
  **Reconexão** sem limite de tentativas: espera dobrando de 1 s até `MAX_RETRY_MS` = 15 s, e na hora com os eventos
  `online` (rede de volta) e `visibilitychange` (aba visível). Fechamentos 4401/4403/4404/4410 são definitivos; depois
  de uma tentativa que falhou, `GET /api/tables/:id` diz se ainda adianta (401 = sessão terminou, 404 = não participa
  mais: para, com o motivo; sem resposta ou outra, continua). A partir da segunda falha seguida, a tela avisa uma vez
  ("Sem conexão com o servidor. Tentando de novo…").
- **Na sessão** (`TableSessionService`): com sala, `dispatch` aplica pela reconciliação pura de `state/sync.ts`
  (confirmado + pendentes = tela; `ack` confirma com o payload final, `nack` desfaz e avisa, `cmd` de outra pessoa entra
  no confirmado, `state` do jogador substitui) e envia; `flush` só envia as rajadas pendentes (o estado não é
  gravado no navegador). **Rajadas** (`burstKey`: mover tokens, memória da névoa e controles de volume) vão agrupadas a cada `BURST_MS` = 100 ms, só com
  o último valor (`mergeBurst`/`squashPending`), por causa do limite de mensagens do servidor. **Digitação na ficha**
  (`isSheetTyping`: `patchSheet` só com relações, temas, estudos ou anotações, inteiros ou por item em `lists`, sem
  barras) também é rajada, por ficha e campos; as diferenças por item da rajada são somadas (`composeFieldPatches` em
  `core/utils/sheet-lists.ts`: nenhuma página editada nela se perde), e vai depois de uma pausa: `TYPING_PAUSE_MS` = 800 ms sem teclas, ou a cada `TYPING_MAX_MS` = 3 s digitando
  sem parar (`scheduleTyping`). Quem digita vê na hora; os outros, ao parar (não há mais "ver o outro digitando").
  Qualquer outro comando, `flush` (fechar a página) e `disconnect` enviam antes o que esperava. **Sem conexão**
  (`!room.ready`), as rajadas ficam guardadas e na tela; no `welcome` da reconexão, `restartSync` pega dos pendentes
  as rajadas (enviadas sem resposta ou ainda guardadas: `replayAfterReconnect`, uma por chave, o último valor, sem a
  memória da névoa, que online o servidor marca), reaplica sobre o estado novo e reenvia. Os demais comandos sem
  conexão são desfeitos com aviso (reenviar criar/apagar/mensagem poderia duplicar). Por isso, na tela
  de quem assiste, o token **desliza** entre as posições recebidas (`TokensLayer.glide`: transição de 100 ms em
  `left/top`, igual a `BURST_MS`); os tokens que a própria tela está movendo (`pendingMoveIds` em `state/sync.ts` →
  `session.localMoves`, atualizado junto com o estado) não deslizam. A névoa faz o mesmo: na mesa online
  (`FogLayer.smooth`), cada quadro novo se mistura ao anterior em 100 ms (`utils/fog-fade.ts` + spec; composição
  `lighter` = mistura exata, sem piscar); quadros a menos de 50 ms um do outro (arrasto desta tela) trocam na hora.
- **Papel da conta:** `welcome.you.role`; `setRole` não faz nada online e a barra de ações mostra só o rótulo. A conta
  usada nas regras (`viewer`, chat, dono de personagem/item/efeito) é `me` = a do servidor.
- **Quem está na mesa:** mensagem `presence { people }` (conta, nome, papel; uma linha por conta, mestre primeiro e
  depois por nome: `presenceOf` em `server/src/realtime/presence.ts` + teste), enviada a todos por `Room.broadcastPresence`
  quando alguém entra ou sai (o `RealtimeHub.presence` do Painel do Mestre conta pela mesma função). Na sessão,
  `session.presence` (a lista do servidor) e `session.people` (o que os cards mostram: **sempre com você**, mesmo
  sozinho; até a lista chegar, só você; sem sala — `openInMemory`, usado pelos testes —, só você, com o papel de `setRole`).
  Na tela, `OnlinePlayers` (`components/online-players`):
  cards pequenos no canto inferior esquerdo (inicial, nome, "Mestre", "(você)"), recolhíveis até só a contagem e
  escondidos no modo imersivo. É o lugar das câmeras (SPEC §6.2, item 7, ainda pendentes).
- **Ping:** o `RealtimeHub` manda a cada `LATENCY_MS` = 5 s (e ao entrar) um ping do WebSocket com o horário; o pong
  que devolve o mesmo horário dá `Client.ping` (pong com outro conteúdo não vale; sem resposta numa rodada inteira, o
  ping passa a ser o tempo esperado). Vai em `presence` (`ping`, ms, arredondado em 10 ms, o melhor entre as abas da
  conta; `presenceOf` + teste) e a lista só é reenviada quando muda (`Room.refreshPresence`). Na tela, o ponto no
  canto do círculo do card fica verde (< 100 ms), amarelo (< 250 ms) ou vermelho; cinza = medindo (`utils/ping.ts` +
  spec), com o valor na dica.
- **Opções do jogador (mestre):** três pontos em cada jogador do card (`canManage`), com um menu (`playerMenu`) onde
  entram as opções novas. Hoje: **Expulsar da sessão** (confirma antes) → mensagem `kick { userId }` (só do mestre;
  não tira o mestre nem quem não está na sala). O servidor fecha as conexões do jogador com **4410** e guarda a conta em
  `Room.kicked`: quem tenta voltar é aberto e fechado na hora com o mesmo motivo, até a sala fechar (todos saírem).
  Continua membro da mesa ("Jogadores" em Minhas mesas é que tira da mesa). Auditoria: `ws.expulso_da_sessao`. No
  `TableRoom`, 4410 é fechamento definitivo, com o aviso.
- **Mensagem privada no chat:** `addChatMessage` com `message.to` (conta de quem recebe). A regra do servidor exige que
  o destino esteja na sala agora e não seja quem envia (`RuleContext.people`) e carimba `toName` ("Mestre" para o
  mestre). Só quem envia e quem recebe a veem (`chatVisibleTo`/`visibleChat` em `state/player-view.ts` + spec): a
  projeção filtra o chat de todos, **inclusive o do mestre** (que não lê as privadas entre jogadores; ficam só no
  banco), o `Room.apply` não manda o comando cru ao mestre de fora, e a visão do streamer não vê nenhuma. A
  exportação de dados da conta também usa a projeção. Na tela: "Para" acima do campo (Todos ou uma pessoa da mesa;
  quem sai da mesa volta a ser Todos), campo e mensagem com fundo de pergaminho. O "digitando" não é enviado na privada.
- **Voz na mesa** (`VoiceService`, nos `providers` da `GameTablePage`; desenho em
  `docs/superpowers/specs/2026-12-01-voz-pelo-servidor-design.md`): vai **pelo servidor**, sem STUN/TURN nem ligação
  direta entre navegadores (decisão do dono: ninguém vê o IP de ninguém, sem serviço externo).
  - **Falar:** botão do microfone ao lado da contagem dos `OnlinePlayers` (sempre à mão, mesmo com a lista recolhida),
    **desligado ao entrar**. `getUserMedia` (eco, ruído e ganho automáticos) → worklet `voice-capture`
    (`public/voice-worklet.js`: JS puro, servido como arquivo por causa da CSP) em quadros de 20 ms → `AudioEncoder`
    Opus 24 kbps com DTX → quadro binário `[1][seq u16][opus]` (`utils/voice-frame.ts`) → `session.sendVoice` →
    `TableRoom.sendVoice` (descarta com a fila de envio acima de 32 KB). Ligar/desligar manda `{ t: 'mic', on }`
    (`session.setMic`, reenviado ao reconectar). Desligar para a trilha (o indicador do navegador apaga); sair da mesa
    ou cair de vez também desliga.
  - **Servidor:** o WebSocket aceita binário **só** nesse formato (`parseClientFrame`; outro binário = mensagem
    inválida), num balde próprio (`Client.voice`, 60/s, rajada 120, fora do balde geral de 20/s), e repassa só com
    `mic` ligado, às conexões da sala de **outras contas**, como `[1][voiceId u16][seq u16][opus]`
    (`Room.relayVoice`; `voiceId` dado pela sala, `nextVoiceId`). Destinatário com a fila acima de 64 KB perde o quadro.
    Não lê, não grava, não registra. `voices { speakers: [{ voiceId, userId }] }` vai a todos quando alguém liga,
    desliga ou sai falando, e a quem entra.
  - **Ouvir:** `TableRoom` (`binaryType = 'arraybuffer'`) → `session.onVoiceFrame` → um `AudioDecoder` por `voiceId` →
    worklet `voice-playback` (reserva de 100 ms, fila de no máximo 400 ms, mistura, ganho por voz, níveis) → volume das
    vozes → saída. Contexto bloqueado pelo navegador: `voice.blocked` avisa e o primeiro clique libera (como o mixer).
  - **Na tela:** anel dourado em quem fala (`voice.speaking`, por conta, histerese de `utils/voice.ts`, atributo
    `data-speaking` no card, usado pelo e2e); ícone do microfone em quem fala, que **silencia só para mim**
    (`mutedForMe`, só na sessão); menu com o volume das vozes (`dicetag.voiceVolume`) e o microfone
    (`dicetag.voiceDevice`). Navegador sem WebCodecs de áudio ou fora de https/localhost: botão desligado com o motivo
    (`voiceUnsupportedReason`). Erro ao ligar (bloqueado, ocupado, ausente): aviso em português (`micErrorText`).
  - **Cabeçalho:** o servidor envia `Permissions-Policy` (`PERMISSIONS_POLICY` em `routes/frontend.ts`): microfone só
    desta origem; câmera, localização e captura de tela proibidas (liberar a câmera quando o vídeo vier).
  - **Limites:** voz e mensagens grandes dividem a conexão (um estado grande pode dar um soluço); o cancelamento de eco
    não pega todo som tocado pela página (fone de ouvido é o recomendado); o upload do dono carrega todas as vozes
    (~24 kbps por pessoa falando).
- **Modo Streamer** (desenho em `docs/superpowers/specs/2026-12-01-modo-streamer-design.md`): uma terceira visão, para
  transmitir. É **outra aba no navegador do mestre** (decisão do dono), capturada como janela pelo OBS.
  - **Abrir:** botão `live_tv` na barra de cenas (mestre, mesa online) → janela `streamer` (`StreamerPanel`) → "Abrir a
    visão do streamer" = `/mesa-online/:id/transmissao` numa aba nova (`ownerGuard`; input `streamer` da `GameTablePage`).
  - **Servidor:** o WebSocket aceita `?view=streamer` só do mestre da mesa (senão 403). A conexão (`Client.streamer`)
    olha como um **jogador sem personagem** (`viewerOf` → `{ role: 'player', userId: STREAMER_VIEWER_ID }`): toda
    decisão de projeção e envio da sala usa `viewerOf(c)`, nunca `c.role` (que continua o da conta, para a conferência
    periódica). Só pode mandar `sync` (o resto = erro `readonly`, e o `TableRoom` nem envia); fica fora da `presence`
    (`presenceOf`), não recebe voz nem "digitando". `welcome.you` = `{ role: 'player', streamer: true }`.
  - **Na aba:** o mapa (sem ponteiro), as Barras de Desafio e o `StreamerOverlay`, com duas colunas
    (`STREAMER_COLUMNS`, também os `insets` do mapa, que enquadra e centraliza só no meio): à **esquerda**, os cards de
    quem está na mesa (`session.presence`, o mestre no topo), cada um com o quadrado onde ficará a câmera (por enquanto
    a inicial e `videocam_off`) e o microfone ligado; à **direita**, os cartões de rolagem (`RollCard` grande) e as
    legendas dos outros acontecimentos, o mais novo em cima (até `MAX_FEED` = 3), que aparecem na hora (não esperam a
    câmera) e somem depois de `holdSeconds` + 4 s. Sem barras, janelas, atalhos nem avisos (eles apareceriam na
    transmissão; só a situação da conexão, no centro do topo, quando não está online).
    **Muda:** `session.spectator` desliga o mixer e a voz (o áudio da transmissão sai da aba do mestre). O mundo é lido
    com `canEdit: false` (nunca grava).
  - **Acontecimentos** (`streamerFocuses`, puro, comparando cada estado com o retrato anterior; primeiro estado ou outra
    cena = nada): rolagem nova (`ChatMessage.sheetId`, gravado pelo servidor em `rolls.ts`, leva ao token de quem rolou
    — `tokenOfSheet`; rolagem sem ficha, como a rápida do mestre sem token, não move a câmera), **token que andou**
    (os que andaram no mesmo estado viram um acontecimento só, no centro deles, com a chave `follow`), item novo no chão
    da cena, personagem que passou a `isDown`; **efeito** e **ping** pelos eventos da sala (`session.remoteFx`,
    `session.remotePing`). Fila de até 4 (`MAX_QUEUE`), um de cada vez: a câmera desliza e dá zoom
    (`MapStage.focusOn`, ~10 quadrados na menor direção), segura `holdSeconds` e volta à base. O mesmo grupo andando
    de novo **é seguido** (a câmera acompanha e o tempo recomeça), sem entrar na fila.
  - **Configuração** (`TableState.streamer`, comando `setStreamer { settings }`, valor final, só o mestre; padrões em
    `STREAMER_DEFAULTS`/`normalizeStreamer`): câmera `auto` (base = vista mandada pelo mestre ou o mapa inteiro),
    `follow` (base = o token `followTokenId`, acompanhando quando ele anda) ou `fixed` (não se move; cartões aparecem);
    quais acontecimentos movem a câmera (`rolls`, `moves`, `drops`, `down`, `fx`, `pings`; mesas com a configuração
    antiga ganham os novos ligados); mostrar os cartões de rolagem; tempo de 2 a 15 s (padrão 5). Os jogadores
    também recebem a configuração no estado (inofensiva).
  - **Mostrar uma janela na transmissão:** o mestre (mesa online) tem o botão `live_tv` na barra de título das janelas de
    ficha (personagem, NPC, token de NPC, guilda, NPC do bestiário), item (do mundo, da mesa, equipado, no chão),
    documento, linha do tempo, mapa e raça (`SHOW_TARGETS` em `game-table.ts`, que diz também quais vão "Para os
    jogadores": o botão abre um menu com os destinos; projetado no espaço `[windowActions]` da `FloatingWindow`).
    "Na transmissão" = evento `{ kind: 'showcase', id, sheetId? }` (`sheetId` = a ficha da mesa que a janela
    exibe, `showcaseSheetOf`); de novo, ou fechar a janela, ou "Parar de mostrar" no painel = `id: null`. O servidor
    (só aceita do mestre) guarda em `Room.showcase` (passageiro), reenvia o estado à visão do streamer com a ficha
    inteira (`withShowcase` em `projection.ts`: entrada completa; token de NPC numa cena fictícia `#vitrine` que vem
    antes das outras e nunca é a aberta) e avisa as conexões do mestre (o botão acende: `session.showcase`) e do
    streamer, inclusive a quem entra depois. A visão do streamer mostra a janela no meio, entre as colunas, com o mesmo
    corpo das janelas (`ng-template #windowBody` da `GameTablePage`, `content(id, trusted)`), `inert` e só leitura
    (`sheetAccess` libera a ficha mostrada, sem editar; a faixa "Somente leitura" some, `CharacterSheetView.onStream`;
    na transmissão a ficha tem todas as abas, e a projeção leva junto as ações dela).
  - **Mostrar aos jogadores** (o mesmo mecanismo, outro destino; partes puras em `state/presentation.ts` + spec): o mestre
    manda o evento `{ kind: 'present', id, active, sheetId?, part? }` (`part`: só `'sheet'` ou só `'inventory'`; sem parte
    = a janela inteira) pelo item "Para os jogadores" do botão `live_tv` ou pelo menu de botão direito do token ("Mostrar
    ficha", "Mostrar inventário", que também abrem a janela na tela do mestre). O servidor (só do mestre) guarda a lista
    passageira em `Room.presented` (`updatePresented`: até `MAX_PRESENTED` = 8, a mais antiga sai; mesma janela = troca),
    manda a lista inteira `{ kind: 'presented', items }` ao mestre e aos jogadores (não à visão do streamer), também a quem
    entra depois (`sendShowcase`), e reprojeta o estado dos jogadores com `withPresented` (`projection.ts`): token de NPC
    com as liberações da parte ligadas e a ficha cortada como numa liberação comum (fora da vista, na cena fictícia
    `#vitrine`), NPC do painel e guilda com a entrada (só o inventário, se for a parte). A parte não mostrada nunca sai
    (teste em `server/test/presentation.test.ts`). No cliente, `session.presented` guarda a lista; `sheetAccess` soma a
    leitura da parte (`presentedAccess` em `permissions.ts`, nunca edição); a guilda abre para quem não é membro enquanto
    mostrada (só leitura pelo `canEditGuild`). O jogador recebe a janela aberta na tela dele (efeito na `GameTablePage`,
    que espera a ficha chegar no estado; fechar não reabre) e ela fecha quando o mestre para — salvo se ele mesmo já a
    tinha aberto. Fechar a janela no mestre para de mostrar nos dois destinos. Hoje só fichas vão aos jogadores; itens do
    mundo, documentos e mapas dependem de o servidor entregar conteúdo do mundo ao jogador (rota da Lore).
  - **Ao vivo, como na tela do mestre:** a aba do mestre e a visão do streamer ficam no mesmo navegador, então o
    `ShowcaseMirror` (`services/showcase-mirror.service.ts`, nos `providers` da página, canal
    `BroadcastChannel('zehenia-vitrine:<mesa>')` aberto em `openOnline`) leva na hora o que não passa pelo servidor: a
    **rolagem** de cada área da janela (diretiva `appScrollMirror`, `directives/scroll-mirror.directive.ts`: áreas
    pelas classes `overflow-*-auto/scroll`, em ordem, e a posição como fração, porque as janelas têm tamanhos
    diferentes), a **aba** das fichas (`publishTab` em `selectTab`; na transmissão, `tab` segue o espelho) e o **item do
    mundo** mostrado a cada alteração (`WorldbuildService.mirrorItem`, só no mundo de leitura). A aba do mestre guarda
    a última rolagem e aba de cada janela e manda ao passar a mostrá-la. As fichas da mesa vão pelo servidor: a
    digitação na ficha mostrada sai na rajada de 100 ms, sem esperar a pausa (`typingOnStream`). O `RichTextEditor` só
    leitura acompanha o `content` novo (documentos e anotações; `SheetNotes` passa `editable` pela permissão da ficha).
  - **Vista do mestre:** "Mostrar ao streamer o que estou vendo" = evento `{ kind: 'streamerView', sceneId, view }`
    (`MapStage.currentView`: centro no mundo e zoom; `null` = "Voltar à vista geral"); o servidor só aceita do mestre e
    só entrega às conexões streamer. A aba mostra com `MapStage.showView` e guarda como base da câmera automática.
  - **Limites:** a visão do streamer recebe o mundo pela rota da Lore com a conta do mestre (tudo do mundo, para desenhar
    os tokens; nada disso aparece na tela); a vista mandada usa o mesmo zoom, então telas de tamanhos diferentes mostram
    áreas diferentes; câmeras dos jogadores esperam a parte de vídeo do item 7 (os quadrados já estão no lugar); a aba
    não toca as vozes, então os cards não mostram quem está falando, só o microfone ligado.
  - **e2e:** a seção "Modo Streamer" abre a aba no mesmo contexto do mestre (`Page.open(cdp, gm.context)`), confere as
    colunas, a câmera indo até um ping e o cartão de rolagem, e fecha a janela (`Page.close`) e espera o limite de
    requisições (`calm`): a aba carrega o app inteiro pelo mesmo IP.
- **Aviso "digitando" / "editando esta ficha":** evento passageiro da sala `{ kind: 'typing', sheetId?, done? }` (sem
  `sheetId` = chat; `done` = mandou a mensagem). `session.notifyTyping(sheetId?)` envia no máximo a cada
  `TYPING_NOTICE_MS` = 2 s por lugar (chat: `(input)` do campo; ficha: todo `updateSheet`/`updateStatus`); quem recebe
  mostra por `TYPING_SHOW_MS` = 4 s, renovado a cada aviso (`markTyping`). Regras e texto em `utils/typing.ts` + spec
  ("Ana e Bruno estão digitando…"). O servidor (`Room.broadcastTyping`) nunca devolve à mesma conta e, na ficha, só
  repassa se quem avisa a edita e a quem pode abri-la (`sheetEditNoticeVisible` em `state/permissions.ts` + spec): o NPC
  secreto do mestre não vaza. Na tela: linha fixa acima do campo do chat (`session.chatTypists`) e, na ficha, a ponta
  direita da barra de abas (`SheetStore.editorsOf`, vazio fora da mesa online). Não é gravado.
- **Rolagens no servidor:** `useAction` devolve `RollSent` e `quickRoll` devolve `null`; o resultado chega no chat e em
  `session.serverRoll` (aviso da página). O servidor soma temas e itens equipados (`equippedTagLevels`), gasta a Mana e
  treina os estudos (`realtime/rolls.ts`). O "Rolar" envia o que foi escolhido (`RollConfig` com os ids); só o modificador
  digitado e as etiquetas de status vão como número (livres).
- **Névoa do jogador:** usa os polígonos `vision` do servidor (`serverVision`), que não envia as paredes.
- **Camadas no servidor** (Mapa, Tokens e Mestre, `mesa-de-jogo.md`): a projeção (`projection.ts`) não envia ao jogador
  nada da camada do Mestre — tokens (e com eles a ficha do NPC), itens no chão e desenhos (`visibleTokensFor`,
  `visibleDropsFor`, `visibleStrokesFor`, as mesmas do navegador) — e os desenhos vão só os do andar dele; a camada do
  Mestre também não dá visão (`visionSourcesOf`). Regras (`command-rules.ts`): `setTokenLayer`/`setDropLayer` só do
  mestre; o jogador só mexe no que está na camada Tokens (`canEditPlacement`, `pickUpDrop`, borracha), não manda
  `layer` em `updatePlacement`/`addStroke`, e o que ele larga do inventário (`dropFromInventory`) perde o `layer` e vai
  para o andar dele.
- **Memória da névoa no servidor:** a sala (`Room.explore`, agrupado em 200 ms depois de cada mudança) soma à memória
  da cena aberta o que os jogadores enxergam no andar deles, com as posições oficiais (`nextExplored` em
  `utils/fog-memory.ts`, a mesma do navegador), e grava por um `setExplored` do "servidor". Funciona com o
  mestre em outra cena ou com a aba dele em segundo plano. O servidor não lê a imagem do mapa: o mestre informa o
  tamanho ao abrir a cena (`Scene.mapSize`, comando `setMapSize`, só do mestre).
- **Barra superior:** situação da conexão (Online, Reconectando…, Desconectado com o motivo na dica).
- **Arquivos** (`FileStore`, SPEC §2): `SheetStore.files` começa como `MemoryFileStore` e o `connect` troca por
  uma `ServerFileStore` da mesa (mapas, andares, tokens/fichas, sons, itens da mesa, imagens personalizadas do
  inventário vão para `/api/files`; o servidor confere tipo, cotas e quem baixa). Gravar arquivo = `uploadFile`
  (null + aviso `uploadFailed` se o servidor recusar; nada muda). Ler = `session.getBlob` / `BlobUrlService`, do servidor.
  **`ServerFileStore.put` é o único caminho de envio:** imagens saem dali sem metadados (`withoutImageMetadata`), com a
  orientação da foto preservada, e PNG/JPEG a partir de 200 KB viram WebP no navegador (`compressImage`, canvas,
  qualidade 0,9; fica o original se o navegador não gerar WebP, se a imagem passar de 40 MP ou se economizar menos de 10%).
  GIF (animação) e áudio vão como estão.
- **Arquivos no servidor** (`FilesRepository`, `storage/`): o conteúdo fica num `FileStorage` trocável (`DiskFileStorage`
  hoje, R2 na publicação, `PUBLISH.md`), por uma chave opaca; as rotas não montam caminhos.
  - **Conteúdo compartilhado:** cada envio tem o próprio registro (id, dono, mesa/mundo, cota), mas conteúdo igual (mesmo
    SHA-256 e tamanho) é guardado uma vez, na chave do primeiro envio (`files.content_key`, migração 6). Apagar um registro
    só apaga o conteúdo quando nenhum outro aponta para ele. Na subida, `maintain()` junta repetidos antigos e apaga
    conteúdo sem registro. A cota conta cada registro.
  - **Sem uso:** `sweepUnusedFiles` (na subida e uma vez por dia) junta os ids citados em campos `*blobId` e nas imagens
    do texto rico (`<img data-blob-id>` no campo `content` de documentos e páginas de Anotações; nunca em texto comum,
    como o chat) (`collectBlobIds`, `core/utils/blob-refs.ts`) de todos os estados de mesa (gravados e das salas abertas) e itens de
    mundo. Arquivo não citado ganha `files.unused_since`; citado de novo, perde; sem uso há mais de `FILES_UNUSED_DAYS`
    (30), sai. O backup guarda os cifrados que já copiou.
  - **Quem baixa** (`services/file-access.ts`): além do filtro do banco (quem enviou, membro da mesa ou de uma mesa do
    mundo do arquivo), o **jogador** só baixa o que está citado no que ele recebe (`Room.stateSeenBy`: estado projetado
    com as fichas mostradas, mais `projectLore`). O mestre e quem enviou, sempre. O conjunto fica 60 s em cache e é
    recalculado quando falta o id pedido (o que acabou de aparecer desce na hora). Excluir continua pelo banco (403/404).
- **Mundo da mesa online** (`WorldbuildService.openOnline`/`closeOnline`): as mesmas telas, com os itens vindos do
  servidor. O dono (mestre) lê e grava o mundo (`/worlds/:id/items`, um item por vez, agrupado em 1 s, com nova tentativa
  se a conexão falhar). O jogador lê `/tables/:id/lore` (`projectLore`: pastas reveladas + o mínimo do que a mesa mostra a
  ele, fora da árvore: NPCs à vista, Raças, o cartão dos itens que aparecem para ele e o texto e a imagem dos documentos
  largados no chão que ele vê) e busca de novo com a mensagem
  `world` ou quando `loreNeeds` muda. Quem controla um NPC do bestiário grava por `PATCH /tables/:id/npcs/:itemId`.
- **Versão dos itens do mundo** (issue #73): cada item tem versão no banco (`world_items.version`, sobe a cada gravação).
  O dono grava com `?version=<lida>` (0 = item novo); se o item mudou em outro lugar (outra aba, o jogador que controla
  o NPC, o gasto de Mana numa rolagem), o servidor responde 409 com o item e a versão atuais, e o `WorldbuildService`
  junta as edições (`utils/merge-item.ts`: campo a campo, entrando nos objetos; listas e textos são um valor só; o mesmo
  campo mudado dos dois lados fica com o local) e grava de novo. Item excluído em outro lugar: vale a exclusão.
- **Aviso `world`:** o mestre recebe `items: [{ id, version }]` (null = excluído), agrupado em 150 ms, de toda mudança no
  mundo da mesa, e busca só os desatualizados (`syncRemote`, `GET /worlds/:id/items/:itemId`). O jogador recebe o aviso
  sem ids, só quando a mudança pode alterar o que ele vê (`realtime/world-change.ts`, `playersAffected`: Raças, NPCs
  usados na mesa, itens citados nos inventários e no chão, e itens que entram, saem ou mudam numa pasta revelada). A sala
  só recalcula a visão quando muda um NPC usado na mesa.
  Minhas mesas → menu da mesa: "Preparar o mundo da mesa" (`/worldbuild?servidor=<id>`).
- **Pings e efeitos** (`TableRoom.sendEvent`, mensagem `event`): repassados sem gravar; o efeito leva a semente, então
  todas as máquinas desenham o mesmo. A névoa vale (`eventVisibleTo`).
- **Sons:** `TableState.playing` + comandos `setSoundPlaying`/`stopAllSounds` (horário carimbado pelo servidor; avançar ou
  voltar = `setSoundPlaying` com `offset`, ver "Sons (mixer)"). O mixer
  online segue essa lista em todas as máquinas e entra no ponto certo da faixa (`trackOffset`, `utils/sound.ts`). O jogador
  recebe só o som que está tocando e os das áreas de som ambiente do andar dele (`soundZones` da cena projetada),
  sem o nome e sem as pastas da aba Sons (`soundFolders: []`, sem `folderId`). Pastas e áreas são comandos só do
  mestre; a área precisa apontar para um som que existe. O volume do som ambiente é calculado em cada máquina. Param quando o último sai da mesa. Navegador bloqueou o som: aviso, e o
  primeiro clique libera. Cada máquina tem o próprio volume (botão na barra superior, `dicetag.soundVolume`).
- **Quickbars:** comando `setQuickbar` com a conta carimbada pelo servidor (`ctx.viewer.userId`); o jogador só
  acrescenta o que passa em `canPinToQuickbar` no estado projetado dele e na Lore revelada (`ctx.world`). A projeção
  (`ownQuickbars`) manda a cada jogador só as barras dele, com as fichas, os itens da mesa e as linhas de inventário que
  ele não recebe como espaço vazio. O mestre recebe todas (comando cru), mas a tela mostra só as dele. `canEditEntry` mora em
  `realtime/entry-access.ts` (as regras usam a projeção sem import circular).
- **Fichas dos outros:** com `Viewer.shared` (mesa online), o personagem de outro jogador abre em só leitura.
- **Limites:** a ficha é gravada por campo e as listas com id por item (`fichas.md`); duas pessoas no **mesmo campo do
  mesmo item** (o mesmo texto de uma página, a quantidade do mesmo item): vale o último. Rótulos e barras vão inteiros.
  O que não é rajada, feito durante uma queda, não é feito (aviso na tela).
