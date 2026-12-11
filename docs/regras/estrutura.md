# Estrutura de pastas e rotas

Regras detalhadas, tiradas do `CLAUDE.md` (que tem o índice). Leia quando a tarefa tocar neste assunto e
atualize aqui quando a regra mudar.

```
src/
├── index.html                  # fontes: Cinzel, EB Garamond, Inter, JetBrains Mono, Material Symbols Rounded
├── styles.scss                 # tema Material (M3) + overrides + base + estilos do editor (.prose-editor)
├── styles/tailwind.css         # Tailwind 4: tokens (@theme static), texturas, animações, utilitários glass/page/leather
└── app/
    ├── app.ts / app.config.ts / app.routes.ts
    ├── core/                   # regras e dados — sem UI
    │   ├── guards/account.guards.ts    # accountGuard, ownerGuard: sem conta, tudo leva a /entrar
    │   ├── models/                     # interfaces e constantes de domínio
    │   │   ├── geometry.model.ts       # Point, Rect
    │   │   ├── user.model.ts
    │   │   ├── game-table.model.ts     # GameTable, GAME_SYSTEMS, TABLE_ACCENTS
    │   │   ├── table-session.model.ts  # Scene, TableEntry, TableState, tokens, paredes, traços, anotações,
    │   │   │                           # ficha (CharacterSheet, STATUS_BARS, withStatusBars), constantes + spec
    │   │   ├── guild.model.ts          # GuildSheet (ficha de guilda), GUILD_STATUS_BARS, normalizeGuild, guildAsSheet + spec
    │   │   ├── tag.model.ts            # Tag (etiqueta: texto, cor, nível) e TAG_COLORS
    │   │   ├── world-item.model.ts     # WorldItem (inclui `item`), TimelineEvent, TimelineLink, WORLD_ITEM_META, TIMELINE_COLORS
    │   │   ├── world.model.ts          # MAX_WORLDS = 2 (também no servidor)
    │   │   └── news.model.ts
    │   ├── services/
    │   │   ├── sheet-store.ts          # SheetStore: contrato da fonte de dados da ficha + inventário em comum
    │   │   ├── blob-reader.ts          # BlobReader: quem lê os arquivos da página (mesa: a sessão; Worldbuild: o mundo)
    │   │   ├── file-store.ts           # FileStore (put/get/remove/copy por id) + MemoryFileStore (na memória, antes da sala ou do mundo)
    │   │   ├── server-file-store.ts    # ServerFileStore: arquivos da mesa online em /api/files
    │   │   ├── server-api.service.ts   # cliente HTTP da API do servidor (/api, ServerError, SERVER_OFFLINE)
    │   │   ├── library.service.ts      # biblioteca do dono: listar, enviar, mover, apagar
    │   │   ├── host.service.ts         # abrir e fechar a mesa aos jogadores
    │   │   ├── server-account.service.ts # conta do servidor (cookie HttpOnly): entrar, sair, exportar, excluir
    │   │   ├── online-tables.service.ts  # mesas online: listar, criar, excluir, convidar, entrar, sair
    │   │   ├── server-worlds.service.ts # mundos do servidor: listar, criar, renomear, excluir; o último aberto; deskKey
    │   │   ├── layout.service.ts       # barra lateral (recolhida/mobile)
    │   │   └── news.service.ts         # notícias (vazio por enquanto)
    │   └── utils/id.ts                 # newId() com fallback fora de HTTPS
    │       utils/file-name.ts          # uploadName: nome com extensão coerente para o servidor + spec
    │       utils/image-metadata.ts     # tira EXIF/XMP/IPTC de JPEG, PNG e WebP antes do envio + spec
    │       utils/image-compression.ts  # PNG/JPEG grandes viram WebP antes do envio (canvas, sem biblioteca) + spec
    │       utils/blob-refs.ts          # ids de arquivo citados (campos *blobId e imagens do texto rico), usado também no servidor + spec
    │       utils/sheet-lists.ts        # listas da ficha/guilda por item (lists: diferença, aplicação, rajadas), também no servidor + spec
    │       utils/sheet-history.ts      # desfazer/refazer da ficha: passos, gestos, valores por item, pilhas + spec
    ├── shared/                 # reutilizável entre features
    │   ├── components/floating-window/ # JANELA FLUTUANTE (peça central da UX)
    │   ├── components/empty-state/
    │   ├── components/color-picker/    # bolinha de cor + paleta (mat-menu) + cor livre
    │   ├── components/context-menu/    # menu de botão direito genérico (itens com ícone, atalho e um nível de submenus)
    │   ├── utils/color.ts              # readableTextOn: texto claro/escuro sobre uma cor (etiquetas pretas) + spec
    │   ├── utils/undo-keys.ts          # Ctrl+Z / Ctrl+Y de painel com histórico próprio (a ficha) + spec
    │   ├── components/tag-editor/      # lista editável de etiquetas (cor, texto, nível): token, ficha, item
    │   ├── components/library-picker/  # escolher arquivos da biblioteca sem sair da mesa
    │   ├── components/rich-text-editor/ # Tiptap + barra de formatação (documentos e anotações da ficha); rich-image.ts = imagem pelo id do arquivo
    │   ├── directives/auto-focus.directive.ts
    │   ├── services/
    │   │   ├── window-manager.service.ts  # abre/fecha/foca janelas (fornecido por página)
    │   │   └── blob-url.service.ts        # object URLs com cache (imagens), lidas pelo BlobReader da página
    │   └── utils/viewport.ts           # pan/zoom puro (zoomAt, fitRect, screenToWorld) + spec
    ├── layout/
    │   ├── shell/              # barra lateral + área de conteúdo (todas as páginas exceto a mesa)
    │   └── sidebar/
    └── features/
        ├── home/               # landing
        ├── auth/sign-in/       # entrada do dono (rota entrar)
        ├── auth/invite/        # entrada do convidado, pelo link (rota convite)
        ├── auth/reset-password/ # página aberta pelo link de recuperação de senha
        ├── library/            # página Arquivos: imagens e sons, em pastas
        ├── tables/             # "Minhas mesas" + create-table-dialog + online-tables + host-panel (abrir a mesa)
        │                       # + services/quick-actions.service.ts (atalhos da Home e de Minhas mesas: criar mesa, abrir o Worldbuild)
        ├── worldbuild/
        │   ├── worldbuild.ts           # página: explorador (com seletor de mundo) + área de janelas
        │   ├── services/worldbuild.service.ts   # itens e mesa de trabalho do mundo aberto; migração de timelines antigas
        │   ├── services/world-npc.store.ts      # SheetStore das fichas base do bestiário (NPCs do Worldbuild)
        │   ├── directives/world-npc-sheet.directive.ts  # appWorldNpcSheet: a ficha usa o WorldNpcStore
        │   ├── utils/timeline-layout.ts         # layouts, setas e hit test do mapa mental + spec
        │   ├── utils/merge-item.ts              # junta duas edições do mesmo item (conflito no mundo online) + spec
        │   ├── utils/references.ts              # referências dos eventos da linha do tempo a itens do mundo + spec
        │   └── components/ explorer (abas Arquivos/Itens/NPCs/Raças/Linhas do tempo/Documentos/Mapas), race-card,
        │                   document-editor, timeline-editor, image-viewer,
        │                   item-card (ItemCard + ItemCardView)
        └── game-table/         # MESA DE JOGO (rota /mesa-online/:id, tela cheia, fora do Shell)
            ├── game-table.ts           # página: orquestra barras, janelas e atalhos
            ├── services/
            │   ├── table-session.service.ts  # FACHADA da mesa: signals, Blobs, sessão; toda mutação via dispatch + spec
            │   ├── table-room.ts (+ spec)    # conexão WebSocket com a sala da mesa online (seq, reconexão)
            │   ├── sound-mixer.service.ts    # um HTMLAudioElement por som
            │   ├── ambient-sound.service.ts  # som ambiente: áreas do mapa, pela posição dos tokens
            │   └── voice.service.ts          # voz da mesa online: microfone → Opus → sala; vozes recebidas → worklet
            ├── state/                  # puro + specs: comandos (estado, payload) → estado, permissões, visão
            │   ├── commands.ts         # TABLE_COMMANDS, TableCommand, applyCommand (catálogo de comandos)
            │   ├── scenes.ts levels.ts entries.ts tokens.ts drops.ts inventory.ts documents.ts fog.ts drawings.ts notes.ts chat.ts lore.ts
            │   ├── challenges.ts       # Barras de Desafio (criar, alterar por campo, remover; clampChallenge) + spec
            │   ├── scene-tags.ts       # Rótulos de Cena (criar, alterar por campo, remover; clampSceneTag) + spec
            │   ├── skills.ts           # Habilidades da mesa (addSkill, updateSkill, removeSkill) e skillSlotsChangeAllowed + spec
            │   ├── npc-automations.ts  # automações dos NPCs do bestiário (moram em WorldItem.abilities) + spec
            │   ├── streamer.ts         # Modo Streamer: configuração (setStreamer, normalizeStreamer) e acontecimentos (streamerFocuses) + spec
            │   ├── sheets.ts           # ficha por campo (patchSheet, SheetPatch com null = apagar) + spec
            │   ├── guilds.ts           # guilda por campo (patchGuild) e membros (setGuildMembers) + spec
            │   ├── layers.ts           # camadas Mapa, Tokens e Mestre: layerOf, withLayer, byLayer, setTokenLayer/setDropLayer + spec
            │   ├── undo.ts             # desfazer/refazer: o comando que volta atrás, gestos, pilhas + spec
            │   ├── permissions.ts      # canEdit, sheetAccess, canSeeLoreItem… com Viewer { role, userId }
            │   ├── player-view.ts      # o que o jogador vê sob a névoa e fora da camada do Mestre (tokens, itens, desenhos, anotações, portas)
            │   ├── sync.ts             # reconciliação da mesa online (confirmado + pendentes) e rajadas + spec
            │   └── table-state.ts helpers.ts  # EMPTY_STATE, normalizeState, mapScene/mapPlacement…
            ├── utils/                  # funções puras + specs Vitest
            │   ├── geometry.ts         # snap de token/canto, alça de tamanho, distâncias
            │   ├── visibility.ts       # visão por ray casting, paredes/portas → segmentos, ponto-em-polígono, doorSeen
            │   ├── walls.ts            # mover parede/alça, distância até a parede
            │   ├── fog-memory.ts       # máscara de áreas exploradas (bitset base64)
            │   ├── fog-fade.ts         # mistura entre quadros da névoa na mesa online (misturar ou trocar; progresso)
            │   ├── simplify.ts         # Ramer–Douglas–Peucker (traços)
            │   ├── projection.ts       # matriz 2D/isométrica, tela↔mundo, enquadramento, "em pé" (upright)
            │   ├── inventory.ts        # quantidade e transferência de unidades entre inventários + spec
            │   ├── selection.ts        # seleção de vários tokens (principal, Shift, caixa, formação) + spec
            │   ├── race.ts             # raça/sub-raça na ficha: rótulos e modificadores de status (aplicar/desfazer) + spec
            │   ├── dice.ts             # rolagem 2d12/3d6, faixas de resultado, effectiveModifier (fixo + níveis das tags ligadas) + spec
            │   ├── typing.ts           # aviso "digitando": ritmo (canNotifyTyping) e texto (typingText) + spec
            │   ├── voice-frame.ts      # formato dos quadros binários de voz (cliente e repassado), usado também no servidor + spec
            │   ├── voice.ts            # voz: "falando" com histerese, dono de cada voz, suporte do navegador, erros + spec
            │   ├── guild-hierarchy.ts  # linhas e cards da Hierarquia da guilda (até 7 por linha) + spec
            │   ├── system-components.ts # Componentes de Sistema: componentes de cada sistema de regras, por papel + spec
            │   └── effects.ts          # buildFx: os 20 efeitos descritos como dados (partes SVG + animações)
            └── components/
                ├── map-stage/          # ORQUESTRADOR do mapa: zoom, pan, tela↔mundo, roteamento por ferramenta, WASD
                ├── map-layers/         # camadas dentro do "mundo": drawings, notes, drops, fog, tokens, doors, walls, sound-zones, fx
                ├── scene-bar/          # barra superior: pastas e abas de cenas, vista isométrica (mestre)
                ├── levels-menu/        # painel "Camadas" (mestre): camada de trabalho, mover para camada e andares (isométrica)
                ├── tool-bar/           # barra esquerda: ferramentas (TABLE_TOOLS), Componentes de Sistema + submenus
                ├── system-components-menu/ # submenu "Componentes de Sistema" (componentes de cada sistema de regras)
                ├── draw-menu/ fog-menu/ fx-menu/  # submenus .glass das ferramentas Desenhar, Névoa e Efeitos
                ├── fx-picker/          # escolha de forma + cor de efeito (submenu e automação)
                ├── side-panel/         # barra direita: Chat, Fichas, Lore, Sons, Ações
                ├── chat-panel/         # aba Chat: mensagens e cartões de rolagem
                ├── roll-card/          # cartão de uma rolagem (chat e, grande, a visão do streamer)
                ├── streamer-overlay/   # visão do Modo Streamer: fila de acontecimentos, câmera e cartões
                ├── streamer-panel/     # painel do Modo Streamer (janela do mestre): abrir a aba, câmera, acontecimentos
                ├── sound-list/         # aba Sons: mixer em árvore de pastas
                ├── sound-zone-menu/    # submenu da ferramenta Som ambiente
                ├── action-bar/         # barra inferior: 10 espaços de ações (teclas 1–0) + botão "Rolar"
                ├── map-menu/           # botão direito no fundo do mapa: Ferramentas, Componentes de Sistema, Automações e Mapa (ContextMenu)
                ├── online-players/     # canto inferior esquerdo: quem está na mesa online (cards recolhíveis) + microfone
                ├── immersive-rails/    # modo imersivo: faixas finas de ícones (topo, direita, baixo) que abrem uma peça por vez
                ├── challenge-bars/     # Barras de Desafio da cena (presas à tela; mestre arrasta, configura e marca)
                ├── scene-tag-list/     # Janela dos Rótulos de Cena (lista da cena aberta; só o mestre edita)
                ├── quick-roll/         # painel da rolagem básica (dado, modificador, tags e etiquetas, não salvo)
                ├── entry-window/       # configuração da automação (dono, rolagem, tags, ícone, efeito)
                ├── character-sheet/    # FICHA de personagem e de NPC (abas; cards Básico, Status, Relações, Temas; Automações)
                ├── skill-list/         # janela "Habilidades da mesa" (mestre edita; jogador lê)
                ├── skill-card/         # cartão só leitura de uma Habilidade (SKILL_ICON; destaca o nível em uso)
                ├── skill-reminder/     # lembrete com os nomes das Habilidades dos Aspectos da rolagem
                ├── level-diamond/      # nível do Aspecto/Defeito num losango: metade de cima sobe, de baixo desce
                ├── guild-sheet/        # FICHA de guilda (abas Ficha, Inventário, Anotações, Hierarquia; "Rolar pela guilda")
                ├── guild-hierarchy/    # aba Hierarquia: cargos e cards (personagens, NPCs, imagens)
                ├── sheet-inventory/    # aba Inventário: lista de itens + cartão; equipado; no NPC, preços e compra (loja)
                ├── equipped-item-window/ # janela do cartão de um item equipado (lista "Equipados" da aba Ficha)
                ├── table-item-window/  # janela do cartão de um item criado na mesa (aba Lore)
                ├── drop-window/        # janela de um item largado no mapa: cartão + "Pegar com"
                ├── drop-document-window/ # janela de um documento largado no mapa: texto (jogador lê) + "Pegar com" (vira página de Anotações)
                ├── sheet-notes/        # aba Anotações: caderno com páginas (RichTextEditor)
                ├── level-pips/         # seletor de nível 1–6 em losangos (relações, objetivo)
                ├── token-editor/       # editor de tamanho, visão, barras e etiquetas
                ├── token-window/       # janela "Token" (duplo clique num token): único lugar das opções do token
                └── note-popover/       # edição de anotação junto ao marcador
```

Servidor (`server/`, pacote Node separado; detalhes em `ARCHITECTURE.md` §11 e `server/README.md`):
```
server/src/  main.ts · app.ts · context.ts · config/env.ts · db/ (SQLite + migrações + backup antes de migrar)
             domain/index.ts   # importa de src/app as regras puras (comandos, permissões, visão, dados, paredes, raça)
             repositories/ services/ security/ lib/ http/ (plugins + rotas) realtime/ (sala da mesa) ops/ (backup)
             storage/ (FileStorage: conteúdo dos arquivos por chave; DiskFileStorage hoje, R2 na publicação)
services/file-access.ts   # quem baixa um arquivo (jogador: só o que a projeção entrega)
services/files-sweep.ts   # limpeza dos arquivos sem uso (citados por mesas e mundos), na subida e diária
server/scripts/ (mesa, dono, setup, seed, smoke, e2e, reset-link, backup; lib/app-env.ts: pasta do app e permissões) · server/dev/ (página /dev/) · server/test/ · server/OPERATIONS.md
http/routes/frontend.ts   # entrega o app compilado (FRONTEND_DIR): lista fixa de arquivos, rotas do app → index.html, CSP
```
`proxy.conf.json` (raiz) liga o `ng serve` ao servidor em desenvolvimento.

Rotas (`app.routes.ts`, todas lazy):
- Abertas: `entrar` · `convite` · `redefinir-senha`. O resto exige conta (`accountGuard`); Home, Arquivos, Worldbuild e Painel do Mestre são só do dono (`ownerGuard`).
- `''` (Shell) → `''` Home · `mesas` Tables · `mestre` Painel do Mestre (dono) · `arquivos` Library · `worldbuild` Worldbuild do mundo aberto (aceita `?novo=<tipo>`, `?abrir=<id>`, `?servidor=<id do mundo>` e `?aba=<aba do explorador>`) · `redefinir-senha` recuperação de senha.
- `mesa-online/:id` → GameTablePage (tela cheia, **fora** do Shell), ligada à sala da mesa no servidor
- `mesa-online/:id/transmissao` → a mesma GameTablePage com `data: { streamer: true }` (visão do Modo Streamer, `ownerGuard`)
- `**` → redireciona para `''`
