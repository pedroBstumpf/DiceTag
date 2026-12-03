# CLAUDE.md — Game Master's Dream

Contexto do projeto para o Claude Code. Leia antes de qualquer alteração.
Idioma de trabalho: **português do Brasil** (respostas, comentários no código e textos da interface).
Visão da arquitetura (camadas, fluxos de dados, onde fica o estado): [`ARCHITECTURE.md`](ARCHITECTURE.md).
Regras obrigatórias de segurança para qualquer código em `server/`: [`BACKEND_SECURITY.md`](BACKEND_SECURITY.md).

---

## 1. Resumo executivo

**Game Master's Dream** (antes Crônicas de Zehenia e, antes disso, DiceTag) é um VTT (Virtual Tabletop): um aplicativo web para jogar RPG de mesa
online com amigos, no mundo de Zehenia.
A meta final inclui simular eventos, calcular rolagens, manter fichas, criar mapas, tocar sons e
organizar toda a atmosfera de uma campanha.

**Estado atual (MVP de interface; servidor pronto; a mesa online e o mundo dela já funcionam entre máquinas):**

| Área | Status |
|---|---|
| Landing page (banner com logo, atalhos, mural de notícias vazio) | Pronto |
| Barra lateral global (páginas, grupos que abrem e fecham — **Mesas de jogo**, **Worldbuild**, **Mundos** —, cada um com o "+" de criar, e conta) | Pronto |
| **Mundos**: até 2 Worldbuilds separados por usuário; cada mesa se passa num mundo | Pronto |
| **Só por convite**: um dono (e-mail e senha, criado no terminal) e convidados (nome da mesa + senha, criados por link de uso único; entram de qualquer aparelho); sem cadastro | Pronto |
| **Arquivos**: biblioteca do dono (imagens e sons, em pastas) numa única pasta do computador, com o servidor preso a ela | Pronto |
| **`npm run mesa` / `Iniciar mesa.cmd`** e o botão "Abrir para os jogadores" (Tailscale Funnel) | Pronto; testado com um Tailscale de mentira, falta o real |
| Minhas mesas (criar, listar, excluir com limpeza dos dados, abrir) | Pronto |
| Worldbuild (pastas, documentos rich text, **linha do tempo em mapa mental**, mapas/imagens, **itens com cartão**) | Pronto |
| **Mesa de jogo** (mapa em camadas, 4 barras escondíveis, janelas flutuantes) | Pronto |
| **Vista isométrica** por cena + **camadas do mapa** (até 5, "ar" para voo) + **pastas de cenas** | Pronto |
| Sons: **mixer** com faixas simultâneas, volume/repetição por faixa e volume mestre | Pronto |
| **Tokens** (imagem, tamanho, visão, barras e etiquetas com cor/nível; vínculo personagem/NPC; WASD com velocidade configurável) | Pronto |
| **Névoa de guerra + paredes + portas** (visão por ray casting, por papel, memória de áreas exploradas) | Pronto |
| **Pincel** (desenho livre, borracha) e **anotações** no mapa | Pronto |
| **Desfazer/refazer** (Ctrl+Z / Ctrl+Y) das ações do mapa, como comandos (valem na mesa online) | Pronto |
| **Itens no mapa** (largar da Lore ou do inventário; abrir o cartão; pegar com personagem ou NPC) | Pronto |
| **Ficha de personagem** (abas Ficha, Inventário, Anotações, Automações; cards Básico, Status, Relações, 3 Temas; nível dos Aspectos num losango) | Pronto |
| **Habilidades da mesa** (lista do mestre; nível 1 e 2 com efeito e contra efeito; modificadores `@`; 2 espaços por Aspecto, liberados nos níveis 3 e 6; lembrete na rolagem) | Pronto; os modificadores ainda não entram nas rolagens |
| **Ficha de NPC** (igual à de personagem, sem Anotações; controle por jogador; ficha/inventário públicos; **loja em Eiros**) | Pronto |
| **Ficha de guilda** (modelo próprio; membros escolhidos pelo mestre; 5 status, temas de 2 a 12, Pesquisas e Construções, **Hierarquia**; rola pelo "Rolar") | Pronto |
| **Automações** (dono personagem/NPC/geral, ícone, rolagem 2d12/3d6 + modificador, efeito especial) | Pronto |
| **Rolagem de dados** (2d12: falha crítica…sucesso crítico; 3d6: azar/neutro/sorte) + **chat** da mesa | Pronto |
| **Efeitos especiais** no mapa (20 efeitos em 4 grupos; 13 cores por elemento) | Pronto |
| **Barras de Desafio** (presas à tela, por cena: jogadores, avanço em losangos e nível de 4 a 24; só o mestre) | Pronto |
| **Servidor** (`server/`: API HTTP + sala da mesa por WebSocket, SQLite, contas/convites reais, visão no servidor, LGPD, backup) | Pronto, testado, auditado contra o `BACKEND_SECURITY.md` |
| **Cópia do navegador** (arquivo `.zehenia`): leva mundos, mesas e imagens de um endereço ou navegador para o servidor | Pronto; testado com uma cópia de dados reais |
| **Mesa online**: conta do servidor, convites, mesa ligada à sala (WebSocket), Worldbuild e bestiário no servidor, sons, pings e efeitos em tempo real | Pronto (testado com dois navegadores: `npm run e2e` em `server/`) |
| **Recuperação de senha** da conta do servidor (por e-mail ou por `npm run reset-link`) e remoção de metadados (EXIF) das imagens enviadas | Pronto |
| **Mesa online robusta**: comandos com o valor final, ficha por campo, memória da névoa marcada pelo servidor | Pronto |
| **Voz na mesa online** (pelo servidor, sem serviço externo: microfone, anel de quem fala, silenciar para mim) | Pronto; câmera pendente |
| **Modo Streamer** (aba "só olhar" com a visão dos jogadores, câmera automática, cartão de rolagem, painel do mestre) | Pronto; sem as câmeras dos jogadores |
| **Qualidade**: OnPush em todos os componentes, camadas verificadas no build, CI no GitHub (Windows) | Pronto |
| Front-end usando o servidor em tudo (contas e mesas locais substituídas) | Não iniciado: as duas coisas convivem. **Decidido: o modo local sai** (SPEC §6) |

Fora da mesa online, as telas guardam tudo **no navegador (IndexedDB)**. A **mesa online** (seção "Mesas online" em Minhas
mesas) usa a conta, as mesas, os convites, a sala e o mundo do servidor.

---

## 2. Diretrizes do dono do projeto (obrigatórias)

1. **Stack:** Angular + Tailwind + Angular Material. App leve, responsivo e fluido.
2. **Código limpo e comentado:** comentários em PT-BR explicando a responsabilidade de cada trecho
   (cabeçalho JSDoc em cada classe + separadores `// --- Seção ---`). Estrutura de pastas profissional padrão Angular.
3. **Simplicidade:** sempre a solução mais rápida, prática e profissional. Não criar problemas ao resolver outros.
   Não adicionar bibliotecas sem necessidade real.
4. **Design moderno e simples:** janelas arrastáveis e redimensionáveis, barras escondíveis, componentes intuitivos.
5. **UX de VTT:** experiência fluida e imersiva. A interface **não pode atrapalhar a visão** do que importa (o mapa, a história).

---

## 3. Stack e comandos

- **Angular 21** (standalone, **zoneless** — não há zone.js), TypeScript 5.9
- **Angular Material 21** (tema M3, escuro) + **CDK** (drag-drop, layout)
- **Tailwind CSS 4** via PostCSS (`.postcssrc.json`), tema em `src/styles/tailwind.css` (sem `tailwind.config.js`)
- **Tiptap 3** (editor rich text dos documentos e das anotações da ficha — `RichTextEditor`)
- **Vitest** (via `@angular/build:unit-test`) para funções puras em `utils/`
- Desenho do mapa sem bibliotecas: **SVG** (desenhos, paredes, setas) e **`<canvas>`** (névoa)
- Node 20.19+ ou 22.12+

```bash
# Front-end (raiz)
npm install                  # .npmrc usa legacy-peer-deps=true (contorna erro de peer deps do npm com vitest)
npm start                    # http://localhost:4200
npm run build                # SEMPRE rodar após alterações para validar (deve terminar sem erros)
npx ng test --watch=false    # testes Vitest (*.spec.ts), uma execução (usa bastante memória: vários processos)
npm run test:ci              # o mesmo, com cobertura em coverage/ (o CI usa este)
npm run lint                 # ESLint (typescript-eslint strict + angular-eslint com a11y); dívida antiga em eslint-suppressions.json
npm run lint:prune           # depois de corrigir código antigo: tira do eslint-suppressions.json o que não vale mais
npm run typecheck            # tsc do app e dos specs, sem gerar arquivos
npm run audit                # npm audit (alto/crítico reprova); exceções sem correção em scripts/audit.mjs, com data

# Servidor (pasta server/) — guia completo em server/README.md
npm install && npm run setup # dependências + .env com segredos aleatórios (nunca versionar o .env)
npm run seed                 # contas de exemplo (senha = SEED_PASSWORD do .env) e uma mesa
npm run dev                  # http://localhost:3000 (o ng serve repassa /api e /ws: proxy.conf.json)
                             # jeito leve: `npm run build` na raiz + `npm start` aqui = app inteiro em :3000
                             # (FRONTEND_DIR no .env; sem o ng serve)
npm test                     # testes de unidade e integração, um arquivo por vez
npm run mesa                 # o jeito de narrar: inicia tudo, com o servidor isolado (também: Iniciar mesa.cmd, na raiz)
npm run dono                 # cria o dono ou troca os dados dele, inclusive a senha (só pelo terminal)
npm run smoke                # ponta a ponta contra o servidor aberto
npm run e2e                  # dois navegadores reais na mesma mesa, por `npm run mesa` isolado (precisa do Chrome e
                             # de `npm run build` na raiz; usa pasta temporária e um Tailscale de mentira)
npm run reset-link -- <e-mail> # link de recuperação de senha, sem serviço de e-mail
npm run backup               # cópia do banco e dos arquivos + conferência (servidor hospedado: server/OPERATIONS.md)
npm run backup-drive         # backup da pasta do app no Google Drive, agora (o npm run mesa já faz sozinho)
npm run restaurar            # decifra um backup do Drive numa pasta nova e o confere (não mexe na pasta do app)
```

**Antes de iniciar servidores ou testes, pergunte ao dono do projeto** (a máquina tem pouca memória livre).

Configuração relevante do `angular.json` (produção):
- `optimization.fonts: false` → não tenta embutir Google Fonts no build (evita travar em redes restritas).
- `optimization.styles.inlineCritical: false` → nenhum CSS/`onload` inline no `index.html` (a CSP do servidor, que
  entrega o app no jeito leve, só aceita scripts de arquivo).
- Budgets: inicial 800kB aviso / 1.5MB erro; estilo por componente 6kB / 12kB.
  O aviso subiu para **850kB** quando o CSS global do Tailwind crescia com cada tela nova; desde que os diálogos de conta
  e de nova mesa passaram a carregar só quando abertos, o inicial está em ~676kB (o CSS, ~109kB, só ~18kB comprimido, e
  ~70% dele são as classes do Tailwind usadas nos templates). Evite importar coisas pesadas fora das rotas lazy.
- **`npm run build` roda antes o `scripts/check-deps.mjs`** (`prebuild`; também `npm run check:deps`): reprova import que
  quebra a regra de camadas (ver §5). O GitHub Actions (`.github/workflows/verificacao.yml`) roda build e testes do
  front e o `npm run check` do servidor a cada push.

---

## 4. Estrutura de pastas

```
src/
├── index.html                  # fontes: Cinzel, EB Garamond, Inter, JetBrains Mono, Material Symbols Rounded
├── styles.scss                 # tema Material (M3) + overrides + base + estilos do editor (.prose-editor)
├── styles/tailwind.css         # Tailwind 4: tokens (@theme static), texturas, animações, utilitários glass/page/leather
└── app/
    ├── app.ts / app.config.ts / app.routes.ts
    ├── core/                   # regras e dados — sem UI
    │   ├── guards/account.guards.ts    # accountGuard, ownerGuard: sem conta, tudo leva a /entrar
    │   ├── config/app-settings.ts      # flags globais (requireAuth)
    │   ├── models/                     # interfaces e constantes de domínio
    │   │   ├── geometry.model.ts       # Point, Rect
    │   │   ├── user.model.ts
    │   │   ├── game-table.model.ts     # GameTable, GAME_SYSTEMS, TABLE_ACCENTS
    │   │   ├── table-session.model.ts  # Scene, TableEntry, TableState, tokens, paredes, traços, anotações,
    │   │   │                           # ficha (CharacterSheet, STATUS_BARS, withStatusBars), constantes + spec
    │   │   ├── guild.model.ts          # GuildSheet (ficha de guilda), GUILD_STATUS_BARS, normalizeGuild, guildAsSheet + spec
    │   │   ├── tag.model.ts            # Tag (etiqueta: texto, cor, nível) e TAG_COLORS
    │   │   ├── world-item.model.ts     # WorldItem (inclui `item`), TimelineEvent, TimelineLink, WORLD_ITEM_META, TIMELINE_COLORS
    │   │   ├── world.model.ts          # World (mundo), MAX_WORLDS = 2, DEFAULT_WORLD_ID, worldbuildKey
    │   │   └── news.model.ts
    │   ├── services/
    │   │   ├── storage.service.ts      # wrapper chave/valor do IndexedDB (get/set/delete)
    │   │   ├── auth.service.ts         # contas locais + visitante
    │   │   ├── sheet-store.ts          # SheetStore: contrato da fonte de dados da ficha + inventário em comum
    │   │   ├── blob-reader.ts          # BlobReader: quem lê os arquivos da página (mesa: a sessão; Worldbuild: o mundo)
    │   │   ├── file-store.ts           # FileStore (put/get/remove/copy por id) + LocalFileStore (IndexedDB, blob:<id>)
    │   │   ├── server-file-store.ts    # ServerFileStore: arquivos da mesa online em /api/files
    │   │   ├── game-tables.service.ts  # CRUD de mesas (excluir apaga table-state e blobs)
    │   │   ├── server-api.service.ts   # cliente HTTP da API do servidor (/api, ServerError, SERVER_OFFLINE)
    │   │   ├── library.service.ts      # biblioteca do dono: listar, enviar, mover, apagar
    │   │   ├── host.service.ts         # abrir e fechar a mesa aos jogadores
    │   │   ├── world-import.service.ts # envia ao servidor um mundo guardado neste navegador + spec
    │   │   ├── browser-copy.service.ts # salva a cópia do navegador e a traz ao servidor
    │   │   ├── server-account.service.ts # conta do servidor (cookie HttpOnly): entrar, sair, exportar, excluir
    │   │   ├── online-tables.service.ts  # mesas online: listar, criar, excluir, convidar, entrar, sair
    │   │   ├── server-worlds.service.ts # lista dos mundos do servidor (barra lateral, Worldbuild) e o último aberto
    │   │   ├── worlds.service.ts       # mundos do usuário (lista, aberto, criar/renomear/excluir) + spec
    │   │   ├── layout.service.ts       # barra lateral (recolhida/mobile)
    │   │   └── news.service.ts         # notícias (vazio por enquanto)
    │   └── utils/id.ts                 # newId() com fallback fora de HTTPS
    │       utils/browser-copy.ts       # formato do arquivo .zehenia, conteúdo e ajustes da mesa para o servidor + spec
    │       utils/file-name.ts          # uploadName: nome com extensão coerente para o servidor + spec
    │       utils/image-metadata.ts     # tira EXIF/XMP/IPTC de JPEG, PNG e WebP antes do envio + spec
    ├── shared/                 # reutilizável entre features
    │   ├── components/floating-window/ # JANELA FLUTUANTE (peça central da UX)
    │   ├── components/empty-state/
    │   ├── components/color-picker/    # bolinha de cor + paleta (mat-menu) + cor livre
    │   ├── utils/color.ts              # readableTextOn: texto claro/escuro sobre uma cor (etiquetas pretas) + spec
    │   ├── components/tag-editor/      # lista editável de etiquetas (cor, texto, nível): token, ficha, item
    │   ├── components/library-picker/  # escolher arquivos da biblioteca sem sair da mesa
    │   ├── components/rich-text-editor/ # Tiptap + barra de formatação (documentos e anotações da ficha)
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
        ├── tables/             # "Minhas mesas" + create-table-dialog + online-tables + host-panel (abrir a mesa) + copy-import (trazer uma cópia)
        │                       # + services/quick-actions.service.ts (atalhos da Home e de Minhas mesas: criar mesa, abrir o Worldbuild)
        ├── worldbuild/
        │   ├── worldbuild.ts           # página: explorador (com seletor de mundo) + área de janelas
        │   ├── services/worldbuild.service.ts   # itens e mesa de trabalho do mundo aberto; migração de timelines antigas
        │   ├── services/world-npc.store.ts      # SheetStore das fichas base do bestiário (NPCs do Worldbuild)
        │   ├── directives/world-npc-sheet.directive.ts  # appWorldNpcSheet: a ficha usa o WorldNpcStore
        │   ├── utils/timeline-layout.ts         # layouts, setas e hit test do mapa mental + spec
        │   ├── utils/references.ts              # referências dos eventos da linha do tempo a itens do mundo + spec
        │   └── components/ explorer (abas Arquivos/Itens/NPCs/Raças/Linhas do tempo/Documentos/Mapas), race-card,
        │                   document-editor, timeline-editor, image-viewer,
        │                   item-card (ItemCard + ItemCardView)
        └── game-table/         # MESA DE JOGO (rotas /mesa/:id e /mesa-online/:id, tela cheia, fora do Shell)
            ├── game-table.ts           # página: orquestra barras, janelas e atalhos
            ├── services/
            │   ├── table-session.service.ts  # FACHADA da mesa: signals, Blobs, sessão; toda mutação via dispatch + spec
            │   ├── table-room.ts             # conexão WebSocket com a sala da mesa online (seq, reconexão)
            │   ├── sound-mixer.service.ts    # um HTMLAudioElement por som
            │   └── voice.service.ts          # voz da mesa online: microfone → Opus → sala; vozes recebidas → worklet
            ├── state/                  # puro + specs: comandos (estado, payload) → estado, permissões, visão
            │   ├── commands.ts         # TABLE_COMMANDS, TableCommand, applyCommand (catálogo de comandos)
            │   ├── scenes.ts levels.ts entries.ts tokens.ts drops.ts inventory.ts fog.ts drawings.ts notes.ts chat.ts lore.ts
            │   ├── challenges.ts       # Barras de Desafio (criar, alterar por campo, remover; clampChallenge) + spec
            │   ├── skills.ts           # Habilidades da mesa (addSkill, updateSkill, removeSkill) e skillSlotsChangeAllowed + spec
            │   ├── npc-automations.ts  # automações dos NPCs do bestiário (moram em WorldItem.abilities) + spec
            │   ├── streamer.ts         # Modo Streamer: configuração (setStreamer, normalizeStreamer) e acontecimentos (streamerFocuses) + spec
            │   ├── sheets.ts           # ficha por campo (patchSheet, SheetPatch com null = apagar) + spec
            │   ├── guilds.ts           # guilda por campo (patchGuild) e membros (setGuildMembers) + spec
            │   ├── undo.ts             # desfazer/refazer: o comando que volta atrás, gestos, pilhas + spec
            │   ├── permissions.ts      # canEdit, sheetAccess, canSeeLoreItem… com Viewer { role, userId }
            │   ├── player-view.ts      # o que o jogador vê sob a névoa (tokens, anotações, portas)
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
            │   └── effects.ts          # buildFx: os 20 efeitos descritos como dados (partes SVG + animações)
            └── components/
                ├── map-stage/          # ORQUESTRADOR do mapa: zoom, pan, tela↔mundo, roteamento por ferramenta, WASD
                ├── map-layers/         # camadas dentro do "mundo": drawings, notes, drops, fog, tokens, doors, walls, fx
                ├── scene-bar/          # barra superior: pastas e abas de cenas, vista isométrica (mestre)
                ├── levels-menu/        # painel de camadas do mapa (mestre, isométrica)
                ├── tool-bar/           # barra esquerda: ferramentas (TABLE_TOOLS) + submenus
                ├── draw-menu/ fog-menu/ fx-menu/  # submenus .glass das ferramentas Desenhar, Névoa e Efeitos
                ├── fx-picker/          # escolha de forma + cor de efeito (submenu e automação)
                ├── side-panel/         # barra direita: Chat, Fichas, Lore, Sons, Ações
                ├── chat-panel/         # aba Chat: mensagens e cartões de rolagem
                ├── roll-card/          # cartão de uma rolagem (chat e, grande, a visão do streamer)
                ├── streamer-overlay/   # visão do Modo Streamer: fila de acontecimentos, câmera e cartões
                ├── streamer-panel/     # painel do Modo Streamer (janela do mestre): abrir a aba, câmera, acontecimentos
                ├── sound-list/         # aba Sons: mixer
                ├── action-bar/         # barra inferior: 10 espaços de ações (teclas 1–0) + botão "Rolar"
                ├── online-players/     # canto inferior esquerdo: quem está na mesa online (cards recolhíveis) + microfone
                ├── challenge-bars/     # Barras de Desafio da cena (presas à tela; mestre arrasta, configura e marca)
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
server/scripts/ (mesa, dono, setup, seed, smoke, e2e, reset-link, backup; lib/app-env.ts: pasta do app e permissões) · server/dev/ (página /dev/) · server/test/ · server/OPERATIONS.md
http/routes/frontend.ts   # entrega o app compilado (FRONTEND_DIR): lista fixa de arquivos, rotas do app → index.html, CSP
```
`proxy.conf.json` (raiz) liga o `ng serve` ao servidor em desenvolvimento.

Rotas (`app.routes.ts`, todas lazy):
- Abertas: `entrar` · `convite` · `redefinir-senha`. O resto exige conta (`accountGuard`); Home, Arquivos, Worldbuild e `mesa/:id` são só do dono (`ownerGuard`).
- `''` (Shell) → `''` Home · `mesas` Tables · `mestre` Painel do Mestre (dono) · `arquivos` Library · `worldbuild` Worldbuild do mundo aberto (aceita `?novo=<tipo>`, `?abrir=<id>`, `?servidor=<id do mundo>`, `?local=1` e `?aba=<aba do explorador>`) · `redefinir-senha` recuperação de senha.
- `mesa/:id` → GameTablePage (tela cheia, **fora** do Shell)
- `mesa-online/:id` → a mesma GameTablePage com `data: { online: true }` (mesa do servidor)
- `mesa-online/:id/transmissao` → a mesma GameTablePage com `data: { online: true, streamer: true }` (visão do Modo Streamer, `ownerGuard`)
- `**` → redireciona para `''`

---

## 5. Convenções de código

- **Componentes standalone**, nomes de arquivo sem sufixo (`home.ts`, classe `Home`) — padrão Angular 20+.
  Template em `.html` separado; templates muito curtos podem ser inline.
- **Estado com signals** (`signal`, `computed`, `effect`, `input`, `model`, `output`, `viewChild`).
  Injeção com `inject()`. Sem `NgModule`, sem RxJS onde signal resolve.
- **Todo componente é `ChangeDetectionStrategy.OnPush`.** Consequência: dado mostrado na tela tem de ser signal,
  input ou vir de um evento do próprio componente. Um campo comum alterado depois de um `await`, `setTimeout` ou
  `.then` **não atualiza a tela**: use um `signal`. Campos comuns só para controle interno (arraste, temporizador).
- **Camadas:** `core` ← `shared` ← `layout`/`features`; uma feature só usa outra se estiver em `FEATURE_DEPS` de
  `scripts/check-deps.mjs` (hoje: mesa → Worldbuild, Home → Minhas mesas). Exceção nova vai em `KNOWN_EXCEPTIONS`, com
  o motivo, e é avisada ao dono do projeto. O `npm run build` reprova o resto.
- **Controle de fluxo novo** no template: `@if`, `@for` (sempre com `track`), `@switch`, `@let`.
- **Estilo com Tailwind** nas classes do template. Evitar `.scss` por componente. Estilos globais só em `styles.scss`.
- **Classes do Tailwind dentro de strings TS** (ex.: `color: 'text-astral-300'` nos `*_META`) funcionam
  porque o Tailwind 4 escaneia os `.ts` — escreva a classe completa, nunca concatene partes.
- **Comentários em PT-BR**: JSDoc no topo de cada classe/serviço; `// --- Seção ---` para agrupar.
- **Textos da interface em PT-BR.**
- **Ícones:** `<mat-icon>` usa a fonte **Material Symbols Rounded**, peso 300 (configurado em `app.config.ts`).
  Use nomes de ícone do Material Symbols. Classe `.icon-filled` deixa o ícone preenchido.
- **Templates tipados (strict):** indexar `Record` com valor vindo de `let-` de `ng-template` dá erro TS7053.
  Solução padrão do projeto: método helper tipado no componente (`metaOf(item)`), não `$any`.
  Evite também spread (`[...]`) e `+`/`-` unários em expressões de template: use um método.
- **Lógica geométrica pura** (visão, colisão, layouts, simplificação) fica em `utils/`, sem Angular,
  sempre com `*.spec.ts` ao lado.
- **Dados novos nos modelos são opcionais**, com valor padrão na leitura (`normalizeState` em
  `game-table/state/table-state.ts`, `migrateTimeline` no `WorldbuildService`): dados salvos antigos sempre abrem.
- **Mutações da mesa são comandos** (preparação do multiplayer, ver `SPEC.md`): nova alteração do `TableState`
  = função pura `(estado, payload) → novo estado` no arquivo do assunto em `game-table/state/`, registrada em
  `TABLE_COMMANDS` e chamada pelo serviço com `this.dispatch('nome', payload)`. O payload é serializável: ids
  (`newId()`), horários e sorteios são gerados no serviço, nunca no comando. Nada de `state.update` direto.
  Blobs e o Worldbuild continuam no serviço. Comando sem efeito devolve o mesmo objeto.
  O comando leva o **valor final**, nunca "alternar" (`setDoorOpen { open }`, não `toggleDoor`): dois cliques ao mesmo
  tempo não se anulam. Alteração de ficha vai **por campo** (`patchSheet`, só os campos mudados; `null` apaga um campo,
  porque `undefined` some no JSON). Ação nova do mapa que deva ter Ctrl+Z ganha o caso dela em `inverseOf`
  (`state/undo.ts`), usando só comandos que já existem.
- **Permissões e visibilidade novas** entram em `state/permissions.ts` ou `state/player-view.ts` (puras, com
  `Viewer`), nunca só no template: o servidor vai reaplicá-las.
- **Front ↔ servidor:** arquivos de `state/`, `utils/` e `core/models/` usados por `server/src/domain` não podem
  importar Angular. Novo comando em `TABLE_COMMANDS` exige esquema em `server/src/realtime/command-schemas.ts` e
  regra em `command-rules.ts` (o servidor não compila sem eles); campo novo em `CharacterSheet` também exige
  esquema (`SHEET_SCHEMA_IS_COMPLETE`) e, se for regra do mestre, a conferência em `realtime/sheet-rules.ts`;
  nova regra de visibilidade vai também para `server/src/realtime/projection.ts`. A visão (origens e polígonos)
  é calculada por `visionSourcesOf`/`visionPolygonsOf` em `state/player-view.ts`, usadas pelos dois lados.
- **Código em `server/`** segue o [`BACKEND_SECURITY.md`](BACKEND_SECURITY.md): rota nova nasce protegida (só
  `config: PUBLIC` a abre), consultas com o dono/participação no SQL, todo payload com `strictObject` e limites,
  eventos de segurança por `audit()`.
- **Commits:** em branch `<tipo>/<nº da issue>-<descrição>` a partir da `main`, no formato Conventional Commits em PT-BR
  (`feat(mesa): …`, `fix(mesas): …`), com corpo explicando o que mudou. O hook `commit-msg` (husky + commitlint) recusa
  mensagens fora do formato e o `pre-commit` roda o ESLint nos arquivos alterados. Merge na `main` só por PR com
  **squash** (fluxo em `CONTRIBUTING.md`). Código novo não pode entrar no `eslint-suppressions.json`.

### Armadilhas já resolvidas (não reintroduzir)

- **Effects que chamam métodos que leem signals** passam a rastreá-los. Use `untracked()` quando o effect
  deve reagir só a um signal (ex.: `GameTablePage` carrega a mesa só quando o `id` muda). Esse bug já
  causou recarga do estado a cada alteração.
- **Effects que carregam Blobs** (imagens/sons) devem depender de um `computed` estreito (só `blobId`,
  ou `mapKey` com `equal` customizado), senão recarregam a cada edição de qualquer outro item.
- **Effects assíncronos** (que fazem `await`) registram o `onCleanup` **antes** do `await` e marcam
  o carregamento como cancelado; depois do `await`, conferem o cancelamento antes de gravar o resultado.
  Sem isso, um arquivo lento da cena anterior aparece na cena nova.
- **Dados por usuário** (`WorldbuildService`): ao trocar de usuário, gravar as pendências na chave antiga
  antes de trocar, e descartar carregamentos que terminem depois da troca.
- Parâmetros de URL que criam dados (`?novo=`) são validados contra uma lista de tipos permitidos.
- **Duplo clique com captura de ponteiro:** após `setPointerCapture`, o `dblclick` nativo é redirecionado
  ao elemento que capturou e perde o alvo. Mapa e quadro da linha do tempo detectam o duplo clique
  manualmente (`isDoubleTap`: mesmo alvo, < 350ms, < 6px).
- **Cálculos caros só quando os dados mudam:** visão usa `computed` com igualdade por valor das origens
  (editar volume de um som não recalcula a névoa); a névoa redesenha agrupada em `requestAnimationFrame`.
- **Mutação de token por id** muda só a cena que o contém (outras cenas mantêm a referência).
- **Memória da névoa x troca de cena:** o tamanho do mapa chega à sessão junto com o id da cena
  (`worldSize`). Sem isso, enquanto o mapa novo carrega, a memória seria recriada com o tamanho
  da cena anterior e apagada. O efeito que grava a memória não se realimenta porque salvar a
  máscara não muda as origens de visão (computed com igualdade por valor).
- **Atalhos da mesa** são escutados na `window`: editores com teclas próprias (linha do tempo) chamam
  `stopPropagation()` em Delete/Esc para não disparar ações do mapa.
- `@theme static` no Tailwind é necessário porque `styles.scss` usa as variáveis `--color-*`.
- `@import "tailwindcss" source("..")` fixa a busca de classes em `src/`: sem isso, ela parte da pasta do comando, e
  um `ng serve` dentro de `server/` gera o app sem estilos.
- Host de componente: classe estática + `[class]` dinâmico se combinam (usado no `FloatingWindow`).
- Persistência com **debounce de 300ms** + `flush()` em `pagehide`/destroy — manter esse padrão.

---

## 6. Design system

**Tema:** "o grimório do cartógrafo" (o mesmo visual do Worldbuilder's Dream) — um livro antigo de capa de couro.
Regra **60/30/10**: couro escuro com filetes dourados nas barras e painéis (60%), texto branco, pergaminho nas páginas de
leitura (30%) e **ouro só no destaque** (10%: ação principal — um botão primário por contexto —, item ativo, seleção,
foco). Painéis opacos com sombra quente; **nada de vidro fosco** (`backdrop-blur`).

Tokens (`src/styles/tailwind.css`), use sempre por nome. **Os nomes antigos ficaram** (para não mexer em ~1.500 classes)
e agora valem as cores do kit:

| Token | Uso |
|---|---|
| `ink-950 … ink-600` | **Couro** (superfícies). 950 = fundo, 900/850 = painéis, 800/700 = elevação e campos, 600 = trilhos e bordas fortes |
| `astral-300 … 600` | **Ouro**: ações, foco, seleção, item ativo. 300 = hover/foco, 400 = destaque, 500 = filetes, 600 = ouro sobre pergaminho |
| `star-300 … 500` | **Branco puro**: títulos e realces |
| `slate-*`, `white` (Tailwind) | **Branco puro**: todo o texto é branco (tons de pergaminho sobre couro ficavam parecidos demais). `slate-600` = branco a 55% (dicas de campo, desativados). Só o ouro destaca |
| `red-*`, `emerald-*` (Tailwind) | Trocados por **lacre** (erro) e **musgo** (sucesso) |
| `couro-*`, `pergaminho-*`, `ouro-*`, `lacre`, `lacre-claro`, `musgo`, `tinta`, `bronze`, `cobre`, `latao` | Nomes do kit, para código novo |

Variáveis CSS (`:root` em `tailwind.css`): `--rule` (borda dourada a 40%), `--rule-inner` (filete interno), `--rule-strong`,
`--divider`, `--accent-glow`, `--texture-leather`, `--texture-parchment` (ruído procedural em SVG) e `--vignette-page`.
Com `prefers-contrast: more`, as texturas somem e os filetes ficam sólidos.

- **Fontes:** `font-display` = **Cinzel** (títulos, inscrições), `font-book` = **EB Garamond** (nomes, títulos de janela,
  texto de leitura e documentos), `font-sans` = **Inter** (interface), `font-mono` = **JetBrains Mono** (medidas, como o
  rótulo da régua). Utilitário `inscription` = Cinzel em caixa-alta com 0,08em (títulos de barra e de seção).
- **Cantos:** 6px nos controles (`rounded-lg`, botões Material), 10px nos painéis (`rounded-xl`).
- **Utilitário `glass`** (o nome ficou do visual antigo): **painel de couro**, 95% opaco, textura, borda `--rule` e filete
  interno a 4px (`outline` com `outline-offset: -4px`). Usar em barras, submenus e popovers sobre o mapa e na
  `FloatingWindow`. `glass-sm` = marrom liso, sem textura nem filete interno, para peças pequenas (abas das bordas, pílulas, rótulos).
  `leather` = só o couro (fundo + textura), para barras fixas da página (barra lateral, cabeçalho, explorador), com a borda à parte.
  **Textura de couro só nas barras laterais e nos cards de informação** (`glass`, `leather`, diálogos); menus, peças pequenas
  e o fundo das partes mais fundas são marrom liso.
- **Utilitário `page`:** folha de pergaminho (texto em couro e vinheta, sem textura). Usado nos **documentos** do Worldbuild
  (`RichTextEditor` com `[paper]="true"`; `.page .prose-editor` troca as cores do texto) e na **cena sem mapa** (papel
  quadriculado, com a grade em sépia; sobre mapas a grade é dourada).
- **Utilitário `divider-gem`:** divisor com losango dourado no meio (`<div class="divider-gem"><i></i></div>`).
- **Ferramenta ligada** (barra de ferramentas, vista isométrica): fundo de ouro sólido com ícone em couro
  (`bg-astral-400 text-ink-950`). **Abas** (painel da mesa, ficha): filete dourado embaixo da aba ativa.
- **Foco visível:** anel ouro-300 de 2px, a 2px do controle (ouro-700 no pergaminho), na camada `base` do Tailwind
  (`outline-none` e os anéis próprios dos campos continuam valendo). Seleção de texto em ouro.
- **Utilitários da ficha** (`tailwind.css`): `sheet-card` (card), `sheet-title` (título do card, inscrição dourada), `sheet-label`
  (rótulo de campo em caixa alta) e `sheet-input` (campo de texto). A ficha usa container queries
  (`@container` + `@2xl:`/`@xl:`), porque o tamanho que importa é o da janela, não o da tela.
- **Fundo:** marrom liso (`couro-950`) no `body`, sem textura (como o fundo do mapa no Worldbuilder's Dream).
- **Animações:** `animate-fade-in` (entrada de painéis/janelas: sobe 6px e cresce de 98%, 200ms), `animate-ping-once`
  (ping no mapa), `animate-eq` (barras de equalizador do som tocando), `animate-halo` (halo dourado pulsando). Anime só
  `transform` e `opacity`.
- **Interface dentro do mapa** (tokens, paredes, marcadores): tamanhos em px de tela convertidos com
  `ui(px) = px / scale`; textos com mínimo legível `legible(mundo, mínimoTela)`. Cores fixas da interface do mapa
  (régua, paredes, contorno da visão, brilho da seleção) em ouro; a névoa é um preto quente (couro-950).
  As **paletas de dados** (etiquetas, notas, pincel, barras Corpo/Mente/Espírito, cores dos efeitos) não mudaram: são
  guardadas nas fichas e servem para distinguir as coisas.
- Material: primary = ouro (`ouro-400`, texto em `couro-950`), superfícies = couro, texto = branco (overrides em
  `styles.scss`). Diálogo = painel de couro (com textura) e filete dourado; menu = marrom liso com filete dourado; dica
  (tooltip) em Cinzel caixa-alta; aviso (snackbar) com filete dourado à esquerda.
- Logo: `public/images/gmd-logo.jpg` (a logo inteira, 768×768: árvore celta sobre um d20 e o nome; capa da página
  inicial) e `gmd-emblem.png` (recorte da árvore com o d20, sem o texto, 96px: barra lateral e telas de entrada);
  `public/favicon.png` (o mesmo recorte, 64px). Na barra lateral o nome aparece em duas linhas ("Game Master's" / "Dream").
- **Nome:** só o nome exibido mudou. Caminhos e identificadores continuam com `zehenia` (pasta `Documentos\Cronicas de Zehenia`,
  backup, `zehenia.db`, `ZEHENIA_*`, a extensão `.zehenia`, o projeto `zehenia` do `angular.json`): renomeá-los perderia os dados.

---

## 7. Regras de negócio

### Contas (só por convite)
- **Não há cadastro.** `users.kind` = `owner` ou `guest`; o banco admite um dono só (índice `users_one_owner`).
- **Dono:** e-mail e senha, criados e alterados só pelo terminal (`npm run dono`, ou `npm run mesa` na primeira vez).
  Nenhuma rota cria ou altera o dono. Só ele cria mesas e mundos e acessa a biblioteca (`requireOwner`).
- **Convidado:** nasce por `POST /invites/redeem` (público, com limite de taxa) com o **nome da mesa e uma senha**
  (obrigatória; sem e-mail). Depois entra de qualquer aparelho em `/entrar` ("E-mail ou nome": com `@` = dono, sem = convidado).
  O nome é o login: único entre os convidados com senha, comparado sem maiúsculas, acentos e espaços extras
  (`users.login_name` = `loginNameOf`, migração 4, índice único; sem `@`; repetido = 409 "Esse nome já está em uso. Escolha
  outro."). Renomear (`PATCH /me`) muda o login junto. O id da conta diz o que é de quem (id curto na tela, `shortAccountId`).
  Sessão de `GUEST_SESSION_DAYS` (180), sem cair por inatividade. Limites próprios de envio (`GUEST_MAX_UPLOAD_MB`,
  `GUEST_QUOTA_MB`). Tirá-lo da última mesa encerra a sessão (a conta continua; ele entra, mas sem mesas). Excluir a conta pede a senha.
  **Convidado antigo** (sem senha, `login_name` NULL): segue pela sessão; "Criar senha" no menu da conta (`/auth/password/create`).
  Ninguém lê as senhas (só o hash): quem esqueceu usa o link de retorno.
- **Convite:** 192 bits, uso único, 7 dias, só o hash no banco; vai como link (`/convite#codigo=…`), com o código no fragmento.
  A página pergunta antes o que o código é (`POST /invites/info`: `new` ou `return` com o nome e `nameTaken`).
  **Link de retorno** (`/tables/:id/members/:userId/access-link`, `target_user_id`): devolve a uma conta existente, uma vez,
  **definindo uma senha nova** (e um nome novo se o atual já é de outra conta); encerra as outras sessões da conta.
- O `AuthService` local continua só como dono dos dados guardados no navegador do dono (visitante fixo `guest`, `requireAuth: false`).
- **Senhas no servidor:** contas usam senha de 8 a 128 caracteres (sem as mais comuns), scrypt com pimenta e sessão por cookie HttpOnly; o papel na mesa vem da conta (dono = mestre, convite = jogador).
- **Recuperação de senha** (conta do servidor): `POST /auth/password/forgot` e `/reset`, token de uso único, 30 minutos, só o
  HMAC no banco; o link usa `PUBLIC_URL` e leva o token no fragmento da URL. E-mail por `MAIL_PROVIDER` (`none`, `log` só em
  desenvolvimento, `resend`); sem serviço de e-mail, `npm run reset-link -- <e-mail>`.
- Contas locais (provisórias): e-mail único (normalizado em minúsculas), senha com mínimo de 6 caracteres, hash SHA-256 (`dicetag:` + senha).
  Sessão = id do usuário em `localStorage['dicetag.session']`. **É provisório** — não é segurança real.
- Todos os dados são separados por usuário (o visitante tem os próprios dados).

### Mesas (`GameTablesService`)
- Campos: nome (obrigatório, até 60), sistema (texto livre com sugestões `GAME_SYSTEMS`), descrição (até 400),
  jogadores (1–20), cor de destaque (`TABLE_ACCENTS`), dono (`ownerId`) e **mundo** (`worldId`, escolhido na criação;
  ausente = o primeiro mundo, `DEFAULT_WORLD_ID`). Ao abrir a mesa, `GameTablePage` abre o mundo dela
  (`WorldsService.select`): a aba Lore, o bestiário, os itens do inventário e as raças vêm desse mundo.
- Lista mostra só as mesas do usuário atual, mais recentes primeiro.
- Excluir uma mesa apaga também `table-state:<id>` e os Blobs dela (mapas, áudios, imagens de token).

### Worldbuild (`WorldbuildService`)
- Tipos: `folder`, `document` (HTML do Tiptap em `content`), `timeline` (`events[]` + `links[]`), `image` (`blobId`),
  `item` (cartão: `blobId` opcional = imagem, nome, `description` e `tags: Tag[]`; a descrição também pode ser
  personalizada no inventário, como nome e etiquetas), `npc` (bestiário: `sheet` + `token` padrão;
  padrões em `npcSheetOf` / `npcTokenOf`), `race` (Raça: `traits` = características em texto, sem cor nem nível — raças antigas com `tags` valem pelo
  texto, `raceTraitsOf` —, imagens padrão opcionais `maleBlobId` /
  `femaleBlobId` — só guardadas por enquanto — e `statusMods` por barra de status; editor `RaceCard`, menu Criar →
  "Raça"; `setRaceImage` / `clearRaceImage`; excluir apaga as imagens).
- **Bestiário (NPCs):** aba **NPCs** do explorador (e "NPC" no menu Criar). A ficha base abre com a mesma
  `CharacterSheetView` + `WorldNpcStore` (diretiva `appWorldNpcSheet`), sem Anotações e sem os espaços de Habilidade
  dos Aspectos. A aba **Automações** edita ali mesmo (nome, dados, modificador; ícone, tags e efeito só na mesa) as `WorldItem.abilities`
  do NPC, que valem em todas as mesas do mundo (ver "Ações automatizadas").
  Excluir um NPC do Worldbuild apaga a imagem e as imagens personalizadas do inventário dele.
- **Abas do explorador** (ícones com o nome na dica e contador; `LIST_VIEWS` em `explorer.ts`): **Arquivos** (árvore) e
  uma lista plana por tipo — Itens, NPCs, Raças, Linhas do tempo, Documentos e Mapas —, com busca e botão "Novo"
  (em Mapas, envia imagens); a aba Arquivos tem "Nova pasta". Valem no Worldbuild e na janela de explorador da mesa.
- **Itens do mundo:** aba **Itens** do explorador; itens também ficam na árvore. O cartão (`ItemCard`) é editável na janela do item e só
  leitura no inventário da ficha. Trocar a imagem usa `setImage` (apaga a anterior). Como os demais itens, aparecem
  na aba Lore da mesa e abrem em janela lá.
- **Mesa de trabalho** (página Worldbuild): as janelas abertas ficam salvas **por mundo** (`WorldbuildService.desk` /
  `saveDesk`, chave `desk:<usuário>:<mundo>`, debounce de 300ms + `flush`) e voltam iguais ao recarregar
  (`WindowManagerService.restore`; janelas de itens excluídos são descartadas). **Pastas** também abrem como janela
  ("Abrir na mesa de trabalho" no menu da pasta, `Explorer.folderWindows`): `FolderView` mostra o conteúdo e cada item
  clicado abre a janela dele. Na mesa de jogo as janelas não são salvas (e pastas não abrem como janela).
- Árvore por `parentId` (`null` = raiz). Ordenação: pastas primeiro, depois nome (pt-BR, numérico).
- Nomes padrão sem repetição na mesma pasta ("Novo documento 2"...).
- Mover: proibido mover uma pasta para dentro dela mesma ou de um descendente.
- Excluir pasta exclui todo o conteúdo e apaga os Blobs de imagem.
- Arquivos soltos no explorador: apenas imagens são aceitas.

### Mundos (`WorldsService`, `core/`)
- **Com a conta do dono, o Worldbuild é o do servidor:** a barra lateral lista os mundos do servidor (`ServerWorldsService`) e `/worldbuild`
  sem parâmetro vai ao último usado (`Worldbuild.goToServerWorld`; enquanto decide, `resolving` esconde a tela e impede criar itens ou
  gravar janelas no mundo local). Mundos locais só aparecem em "Neste navegador" se tiverem conteúdo, e abrem com `?local=1`.
  Sem servidor, ou sem mundos nele, vale o mundo local, como abaixo.
- Cada usuário tem até **`MAX_WORLDS` = 2** mundos; cada um é um Worldbuild separado (`worldbuild:<usuário>:<mundo>`).
  O primeiro (`DEFAULT_WORLD_ID`, "Meu mundo") usa a chave antiga `worldbuild:<usuário>`: nada foi migrado.
  Lista em `worlds:<usuário>` (sem lista salva = só o primeiro); o mundo aberto fica em `localStorage dicetag.world.<usuário>`.
- `WorldbuildService` carrega sempre o **mundo aberto** (`activeId`): trocar de mundo grava as pendências na chave antiga.
- Página Worldbuild: seletor no cabeçalho do explorador (`Explorer.worldSwitcher`): trocar, criar (até 2), renomear,
  excluir. **Excluir** apaga itens e Blobs e só é permitido se **nenhuma mesa** se passa no mundo e se sobrar outro.
  Na mesa, o explorador não troca de mundo (é o da mesa). Barra lateral: grupo "Mundos" lista os mundos (abre o Worldbuild) e cria um mundo no servidor.

### Barra lateral (`layout/sidebar`)
- **Quem vê o quê:** `owner()` = conta do dono **ou** `ServerAccountService.localOnly` (sem servidor, só o `ng serve`: sem conta,
  tudo neste navegador — a mesma regra do `ownerGuard`). Sem servidor, o "+" cria a mesa (`GameTablesService`, no mundo aberto)
  e o mundo (`WorldsService`) neste navegador.
- Páginas soltas (dono: Início, **Painel do Mestre** — só com a conta do servidor —, Arquivos) e três **grupos que abrem e fecham** (quais estão abertos fica em
  `localStorage dicetag.sidebarGroups`; padrão: todos abertos). Com a barra recolhida, o ícone do grupo expande a barra e o abre.
  - **Mesas de jogo:** mesas online (`OnlineTablesService`, carregadas pela barra quando há conta; abrem `/mesa-online/:id`) e,
    para o dono, as deste navegador ("Neste navegador", `/mesa/:id`); até 6 + "Ver todas" / "Gerenciar mesas e convites" (`/mesas`).
    "+" (dono) = campo de nome ali mesmo (Enter cria, Esc cancela): mesa online no mundo que o Worldbuild abriria
    (`ServerWorldsService.preferred`).
  - **Worldbuild** (dono): os tipos de item (Pastas e arquivos, Documentos, Linhas do tempo, NPCs, Raças, Itens, Mapas) do mundo
    que o Worldbuild mostra ("em <mundo>"). Clique = `/worldbuild?aba=<tipo>` (o explorador abre nessa aba: `Explorer.startView`,
    `EXPLORER_VIEWS`); "+" = `?novo=<tipo>` (Mapas: abre a aba, onde fica o envio). Na página do Worldbuild, mantém o mundo aberto
    (`queryParamsHandling: merge`). O `?aba=` só é limpo depois de o mundo ser decidido (antes, cancelaria a navegação dele).
  - **Mundos** (dono): mundos do servidor e os deste navegador com conteúdo; "+" = campo de nome → `ServerWorldsService.create`
    (`POST /worlds`; desabilitado no limite de `MAX_WORLDS`) e abre o mundo novo.

### Linha do tempo (mapa mental)
- Eventos são cartões livres no quadro (`x`/`y` = canto superior esquerdo; tamanho fixo `TIMELINE_CARD`),
  ligados por `TimelineLink { id, from, to, label? }`. Data é **texto livre** (calendários de fantasia).
- **Migração** (só em `WorldbuildService`, ao carregar): eventos sem posição viram coluna e, se não havia
  `links`, cada evento é ligado ao seguinte.
- Duplo clique no fundo / "+ Evento" cria; alças "+" do cartão selecionado: clique cria evento conectado
  naquela direção, arrastar até outro cartão cria a seta. Shift ao mover alinha à grade (24px).
- Delete remove o evento (e suas setas) ou a seta selecionada. "Organizar automaticamente" = árvore da
  esquerda para a direita a partir dos eventos sem entrada (`treeLayout`).
- **Referências** (`TimelineEvent.refs` = ids de itens do mundo): na edição do evento, busca (sem acento) por qualquer
  item que não seja pasta nem a própria linha do tempo (`referenceCandidates`, `utils/references.ts` + spec) e chips com
  ×; no cartão, chips clicáveis abrem o item na janela dele (`TimelineEditor.openItem` → `open()` do Worldbuild ou da
  mesa). Itens excluídos somem das referências (`resolveReferences`). Na mesa, o jogador só abre o que o mestre revelou
  (`GameTablePage.open` não abre nada sem permissão e avisa).

### Mesa de jogo (`TableSessionService`, um por mesa aberta)
- **Cenas:** nome, mapa opcional (`blobId`), `gridSize` (20–300px, padrão 70), `showGrid`, `tokens`, `fog`,
  `walls`, `drawings`, `notes`. Uma cena ativa. Cena sem mapa = "papel quadriculado" de 2100×1400.
  Excluir a cena apaga os Blobs do mapa e das camadas.
- **Pastas de cenas** (`TableState.sceneFolders`, `Scene.folderId`; só o mestre organiza): na barra superior, cada
  pasta é um botão que abre a lista das cenas dela (a cena aberta aparece como "Pasta › Cena"); cenas fora de
  pastas são abas. Excluir a pasta mantém as cenas (saem da pasta). Renomear cena de pasta: campo no botão da pasta.

### Cópia do navegador (`.zehenia`) — `utils/browser-copy.ts`, `BrowserCopyService`, `CopyImport`
- O IndexedDB é separado por endereço, e o servidor do `npm run mesa` só aceita a própria origem: o que foi criado em
  `localhost:4200` não chega a ele direto. Por isso a passagem é um arquivo, **sem relaxar a checagem de origem**.
- **Salvar** ("Neste navegador" → "Salvar cópia"): só lê. Leva `tables`, `worlds:*`, `worldbuild:*`, `table-state:*` e `blob:*` (`isCopyKey`);
  **nunca `users`** (hashes das senhas locais). A seção aparece também sem servidor (`ng serve` sozinho).
- **Importar** (Mesas online → "Importar cópia", só o dono): só acrescenta. Mundo vai para o de mesmo nome, senão um vazio (renomeado), senão
  um novo (limite de `MAX_WORLDS`). **Ids dos itens são mantidos** (a mesa acha NPCs, itens e pastas reveladas por eles); os de arquivos
  são regerados. O que parece já estar no servidor vem desmarcado. Mesa que falha é removida.
- **Mesa:** `stateForServer` troca arquivos e contas: personagem fica **sem dono** (o amigo usa "Vincular à minha conta"), o controle de NPC
  é tirado e o resto passa ao dono. `PUT /tables/:id/state` só aceita o dono do app, mesa sem estado e sala fechada: nunca sobrescreve uma partida.

### Iniciar a mesa (`npm run mesa`, `Iniciar mesa.cmd`)
- **Pasta do app** (`scripts/lib/app-env.ts`): `Documentos\Cronicas de Zehenia` (ou `ZEHENIA_HOME`), FORA do repositório: `dados/`
  (SQLite), `arquivos-da-mesa/`, `biblioteca/` e `segredos.env`. O `server/.env` e `server/data` são só de desenvolvimento.
- **Dois processos:** `scripts/mesa.ts` (confia no teclado: dono, compilação, túnel) e o servidor, compilado com esbuild e rodando
  com `--permission` do Node (`sandboxArgs`): só lê o código, o app e a pasta do app, só grava na pasta do app e não executa
  programas. Pede o túnel por IPC, com operações fixas (`services/host-control.ts`). Sem `npm run mesa`, `NO_HOST_CONTROL`.
- **Túnel** (`scripts/lib/funnel.ts`): `tailscale funnel localhost:<porta>` em primeiro plano, sem shell: morre com a mesa. O processo
  principal caindo derruba o servidor (`disconnect`). Ao iniciar, desliga um túnel que tenha sobrado.
- **`/api/host`:** só o dono vê; abrir, fechar e abrir a pasta exigem `isDirectLocal` (127.0.0.1, sem cabeçalhos de proxy, Host
  local). O endereço `*.ts.net` vira origem aceita (`allowPublicOrigin`). Painel: `HostPanel`, em Minhas mesas.
- **Testes sem o Tailscale real:** `TAILSCALE_ARGV` aponta para `scripts/lib/tailscale-falso.mjs`.
- **Backup no Google Drive** (`src/ops/drive-backup.ts` + teste; agenda em `scripts/lib/drive-backup.ts`): o processo principal
  (nunca o servidor isolado) grava em `ZEHENIA_BACKUP_DIR` ou `<Meu Drive>\Cronicas de Zehenia - backup` (Google Drive para
  computador, `findDriveFolder`): `banco/` (cópia `VACUUM INTO` conferida e cifrada, 14 mais novas), `arquivos-da-mesa/` (cifrados,
  só os novos) e `biblioteca/` (espelho legível, `planMirror`). Cifra AES-256-GCM (`ZHB1 | iv | dados | etiqueta`) com a `BACKUP_KEY`,
  criada no primeiro backup e guardada só no `segredos.env` (que não vai para a nuvem; `backupKey`). Quando: ao abrir, a cada hora e,
  só o banco, ao fechar (com prazo de 4 s). `--sem-backup` desliga (o `npm run e2e` usa). `npm run restaurar` monta e confere uma cópia.

### Biblioteca de arquivos (só o dono) — `features/library`, `services/library.service.ts`
- Pasta real com `imagens/` e `sons/` (seções fixas) e subpastas: o que for colocado pelo Explorador do Windows aparece. A lista vem do disco.
- **Presa à pasta, em duas camadas:** `security/library-path.ts` (só nomes comuns separados por `/`; recusa `..`, `\`, absolutos,
  unidades, ADS, reservados e ocultos; atalhos não são seguidos) e `--permission` do Node. Tipo conferido pelos bytes; cada seção aceita o seu.
- Os jogadores nunca recebem estes arquivos: `LibraryPicker` (mapa da cena, sons, imagem da ficha) devolve um `File`, enviado à mesa pelo
  caminho de sempre, e essa cópia vai sem metadados.

### Painel do Mestre (`features/gm`, rota `mestre`, ADR-0007)
- Tela única do dono: `HostPanel` (abrir para os jogadores), criar mesa (nome + mundo) e um `GmTableCard` por mesa com
  jogadores/limite, convites pendentes, cenas, quem está na sala agora e a última gravação, mais as ações: abrir, convidar
  (link mostrado uma vez), jogadores (link de retorno, tirar da mesa), editar dados (`PATCH /tables/:id`), cancelar
  convites, preparar o mundo e excluir (confirmação nomeando a mesa).
- Resumo por `GET /api/gm/overview` (`GmService`; servidor: `routes/gm.ts`, `TablesRepository.gmOverview`,
  `RealtimeHub.presence`): só o dono, papel conferido no SQL, só contagens e datas (nada de fichas, chat ou mapa),
  `Cache-Control: no-store`. As ações usam as rotas de `/api/tables`, que conferem o papel: o painel não tem poderes próprios.
- Sem o servidor (só `ng serve`), mostra o aviso de que o painel usa as mesas online. `gm` → `tables` em `FEATURE_DEPS`.

### Mesa online (servidor) — `OnlineTables`, rota `mesa-online/:id`
- **Conta** (`ServerAccountService`, `core/`): a do dono ou a do convidado, com sessão por cookie HttpOnly (o token nunca
  chega ao JavaScript). As rotas esperam `ensureChecked()`.
  `ServerApiService` chama `/api` com URLs relativas (proxy do `ng serve`); erros do servidor viram `ServerError` em
  PT-BR e servidor desligado vira o aviso `SERVER_OFFLINE`.
- **Minhas mesas → "Mesas online"** (`features/tables/online-tables`): menu da conta (Baixar meus dados, Excluir a conta,
  Sair), criar mesa pelo nome (dono) e, por mesa, o papel da conta, "Gerar convite" (link de uso único, mostrado uma vez),
  "Jogadores" (nome + id, link de retorno, tirar da mesa), "Excluir mesa" ou "Sair da mesa" e "Abrir mesa online". O convidado
  só vê as mesas dele; as mesas locais são do dono, em "Neste navegador".
- **A mesa online é a mesma `GameTablePage`** (input `online` = dado da rota): busca a mesa (`OnlineTablesService.get`,
  com o motivo na tela se não abrir) e chama `session.connect(id)`. A conexão é a `TableRoom`
  (`services/table-room.ts`: WebSocket, `seq`, reconexão até 5 vezes; fechamentos 4401/4403/4404 são definitivos).
- **Na sessão** (`TableSessionService`): com sala, `dispatch` aplica pela reconciliação pura de `state/sync.ts`
  (confirmado + pendentes = tela; `ack` confirma com o payload final, `nack` desfaz e avisa, `cmd` de outra pessoa entra
  no confirmado, `state` do jogador substitui) e envia; `flush` não grava nada (o estado online nunca vai para o
  IndexedDB). **Rajadas** (`burstKey`: mover tokens, memória da névoa e controles de volume) vão agrupadas a cada `BURST_MS` = 100 ms, só com
  o último valor (`mergeBurst`/`squashPending`), por causa do limite de mensagens do servidor. **Digitação na ficha**
  (`isSheetTyping`: `patchSheet` só com relações, temas, estudos ou anotações, sem barras) também é rajada, por ficha e
  campos, mas vai depois de uma pausa: `TYPING_PAUSE_MS` = 800 ms sem teclas, ou a cada `TYPING_MAX_MS` = 3 s digitando
  sem parar (`scheduleTyping`). Quem digita vê na hora; os outros, ao parar (não há mais "ver o outro digitando").
  Qualquer outro comando, `flush` (fechar a página) e `disconnect` enviam antes o que esperava. Por isso, na tela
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
  sozinho; até a lista chegar, só você; na mesa local, só você, com o papel da barra de ações).
  Na tela, `OnlinePlayers` (`components/online-players`):
  cards pequenos no canto inferior esquerdo (inicial, nome, "Mestre", "(você)"), recolhíveis até só a contagem e
  escondidos no modo imersivo. É o lugar das câmeras (SPEC §6.2, item 7, ainda pendentes).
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
    documento, linha do tempo, mapa e raça (`SHOWCASE_TYPES`; projetado no espaço `[windowActions]` da
    `FloatingWindow`). Clique = evento `{ kind: 'showcase', id, sheetId? }` (`sheetId` = a ficha da mesa que a janela
    exibe, `showcaseSheetOf`); de novo, ou fechar a janela, ou "Parar de mostrar" no painel = `id: null`. O servidor
    (só aceita do mestre) guarda em `Room.showcase` (passageiro), reenvia o estado à visão do streamer com a ficha
    inteira (`withShowcase` em `projection.ts`: entrada completa; token de NPC numa cena fictícia `#vitrine` que vem
    antes das outras e nunca é a aberta) e avisa as conexões do mestre (o botão acende: `session.showcase`) e do
    streamer, inclusive a quem entra depois. A visão do streamer mostra a janela no meio, entre as colunas, com o mesmo
    corpo das janelas (`ng-template #windowBody` da `GameTablePage`, `content(id, trusted)`), `inert` e só leitura
    (`sheetAccess` libera a ficha mostrada, sem editar; a faixa "Somente leitura" some, `CharacterSheetView.onStream`;
    na transmissão a ficha tem todas as abas, e a projeção leva junto as ações dela).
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
  digitado e as etiquetas de status vão como número (são livres também na mesa local).
- **Névoa do jogador:** usa os polígonos `vision` do servidor (`serverVision`), que não envia as paredes.
- **Memória da névoa no servidor:** a sala (`Room.explore`, agrupado em 200 ms depois de cada mudança) soma à memória
  da cena aberta o que os jogadores enxergam na camada deles, com as posições oficiais (`nextExplored` em
  `utils/fog-memory.ts`, a mesma função da mesa local), e grava por um `setExplored` do "servidor". Funciona com o
  mestre em outra cena ou com a aba dele em segundo plano. O servidor não lê a imagem do mapa: o mestre informa o
  tamanho ao abrir a cena (`Scene.mapSize`, comando `setMapSize`, só do mestre). Na mesa local, quem marca é o navegador.
- **Barra superior:** situação da conexão (Online, Reconectando…, Desconectado com o motivo na dica).
- **Arquivos** (`FileStore`, SPEC §2): `SheetStore.files` é a `LocalFileStore` (IndexedDB) e o `connect` troca por
  uma `ServerFileStore` da mesa (mapas, camadas, tokens/fichas, sons, itens da mesa, imagens personalizadas do
  inventário vão para `/api/files`; o servidor confere tipo, cotas e quem baixa). Gravar arquivo = `uploadFile`
  (null + aviso `uploadFailed` se o servidor recusar; nada muda). Ler = `session.getBlob` / `BlobUrlService`: primeiro
  o navegador (mesas antigas), depois o servidor. Nunca gravar `blob:` direto no `StorageService`.
  **`ServerFileStore.put` é o único caminho de envio:** imagens saem dali sem metadados (`withoutImageMetadata`), com a
  orientação da foto preservada.
- **Mundo da mesa online** (`WorldbuildService.openOnline`/`closeOnline`): as mesmas telas, com os itens vindos do
  servidor. O dono (mestre) lê e grava o mundo (`/worlds/:id/items`, um item por vez, agrupado em 1 s, com nova tentativa
  se a conexão falhar). O jogador lê `/tables/:id/lore` (`projectLore`: pastas reveladas + o mínimo do que a mesa mostra a
  ele, fora da árvore: NPCs à vista, Raças e o cartão dos itens que aparecem para ele) e busca de novo com a mensagem
  `world` ou quando `loreNeeds` muda. Quem controla um NPC do bestiário grava por `PATCH /tables/:id/npcs/:itemId`.
  Minhas mesas → menu da mesa: "Preparar o mundo da mesa" (`/worldbuild?servidor=<id>`) e "Enviar … deste navegador"
  (`WorldImportService`; o mundo local não muda).
- **Pings e efeitos** (`TableRoom.sendEvent`, mensagem `event`): repassados sem gravar; o efeito leva a semente, então
  todas as máquinas desenham o mesmo. A névoa vale (`eventVisibleTo`).
- **Sons:** `TableState.playing` + comandos `setSoundPlaying`/`stopAllSounds` (horário carimbado pelo servidor; avançar ou
  voltar = `setSoundPlaying` com `offset`, ver "Sons (mixer)"). O mixer
  online segue essa lista em todas as máquinas e entra no ponto certo da faixa (`trackOffset`, `utils/sound.ts`). O jogador
  recebe só o som que está tocando, sem o nome. Param quando o último sai da mesa. Navegador bloqueou o som: aviso, e o
  primeiro clique libera. Cada máquina tem o próprio volume (botão na barra superior, `dicetag.soundVolume`).
- **Fichas dos outros:** com `Viewer.shared` (mesa online), o personagem de outro jogador abre em só leitura.
- **Limites:** a ficha é gravada por campo, mas cada campo vai inteiro (duas pessoas mexendo no inventário ao mesmo
  tempo: vale a última lista); depois de 5 tentativas de reconexão (cerca de 30 s), é preciso recarregar a página.

### Vista isométrica e camadas do mapa
- `Scene.isometric` (mestre, botão na barra superior): a vista vira `matrix(...)` = escala × `isoMatrix()` (gira 45° e
  achata, `ISO_SQUASH`) — puro em `utils/projection.ts`. **Toda conversão tela↔mundo usa `project`/`unproject`**
  e deslocamentos do mouse usam `screenDelta` (inversa da matriz); nunca dividir só pelo zoom. WASD move na
  direção da **tela**. Trocar a vista anima e reenquadra (`projectedBounds`).
- Elementos "de pé" (tokens, marcadores, botões de porta, efeitos cura/fumaça/teleporte) recebem
  `uprightMatrix` = inversa da vista × leve achatamento (`TOKEN_TILT`). Rótulos de texto (régua) ficam fora do mundo.
- **Camadas** (`Scene.levels`, acima do térreo; térreo = `blobId` da cena; máx. `MAX_MAP_LEVELS` = 5; tokens com
  `TokenPlacement.level`): controladas pelo mestre no painel "Camadas" da barra de ferramentas (só na isométrica).
  Imagens das camadas são esticadas ao tamanho do térreo. Camada **sem imagem = ar**: mostra a de baixo.
- **Quem vê o quê:** `Scene.playerLevel` (persistido, o "olho") = camada dos jogadores; o mestre olha qualquer
  uma (`currentLevel`, sessão; ao abrir a cena começa na dos jogadores). Excluir camada desce os tokens dela.
- **Desenho (map-stage):** todas as camadas são "mundos" empilhados com a mesma vista; a camada em foco fica
  parada e recebe ferramentas/névoa/desenhos/notas; as de baixo descem `LEVEL_GAP_SQUARES` por nível e escurecem.
  Acima: camadas **com mapa** mostram só o contorno da logo acima (sem tokens, para não confundir) e somem na 2D;
  camadas **sem mapa ("ar")** mostram os tokens voando nelas (na 2D, sobre o mapa). Tokens de camadas acima
  projetam **sombra** no "chão" sólido mais próximo abaixo. Transições só durante a troca (`animating`), para pan/zoom seguirem leves.
- Névoa, desenhos e anotações são da cena (desenhados na camada em foco); a visão usa os tokens da camada em foco.
- **Paredes e portas são de cada camada** (`Wall.level`, ausente = térreo): `session.walls()` traz só as da camada em
  foco (computed com igualdade por itens), `addWall` grava na camada em foco e só elas bloqueiam a visão. Excluir
  uma camada apaga as paredes dela e desce as de cima. Delete só remove a parede selecionada se ela for da camada em foco.
- Atalhos (mestre, isométrica): **PageUp/PageDown** sobem/descem o token selecionado (a vista acompanha) ou, sem
  seleção, a camada em foco.
- **Régua e visão:** 1 quadrado = **1,5 m** (`METERS_PER_SQUARE`).
- **Arquivos da mesa (`TableEntry`):** `character`, `npc` (com `token`), `sound` (`blobId`, `volume`, `loop`),
  `automation` (`role: 'gm' | 'player'` + `icon`). Excluir a ficha remove os tokens dela e apaga os Blobs.
- **Ficha x imagem:** o card Básico mostra a imagem; enviar ali usa `setTokenImage` (a imagem da ficha **é** a do
  token). Ficha, token e avatares cortam a imagem igual: `object-cover object-top` (retratos mostram o rosto).
- **Janela por tipo:** personagem, NPC e token de NPC (`npc:<id do token>`) abrem a ficha completa
  (`CharacterSheetView`, janela `sheet`, 880×700); NPC do bestiário aberto pelo explorador = janela `npc`
  (`appWorldNpcSheet`); automação abre a `EntryWindow`; item equipado (`equip:…`) abre a `EquippedItemWindow`. Sem permissão, `content()` → null (não abre).
- **Aba Lore = a árvore do mundo da mesa.** É o mesmo `Explorer` do Worldbuild, embutido no painel (não há cópia nem
  organização própria da mesa): o que o mestre cria, renomeia, move ou exclui ali (com confirmação) **muda o mundo**, e
  o que muda no Worldbuild aparece na mesa (mesmo `WorldbuildService`). Itens abrem nos mesmos editores.
- **Lore x jogadores:** cada pasta tem um **olho** que vale **só nesta mesa** (`TableState.lore.revealed` = ids das pastas
  do mundo, comando `setLoreReveal { folderId, revealed }`; fechado por padrão). Revelar uma pasta revela tudo dentro dela, inclusive
  subpastas (no explorador, o olho delas fica aceso e esmaecido). O jogador vê o explorador em **só leitura**
  (`Explorer` `readonly` + filtro `visible`; pastas reveladas aparecem na raiz) e só abre o que está em pasta revelada
  (`canSeeLoreItem`, que sobe pelos `parentId`); abre em só leitura (`readonly` em DocumentEditor/RichTextEditor
  `editable`, TimelineEditor, ItemCard e na ficha do NPC do bestiário). Mesas antigas tinham pastas e nomes próprios na
  aba Lore: `normalizeState` os descarta e a mesa abre sem nada revelado.
- **Itens criados na mesa** (`TableState.items`) ficam na seção "Itens da mesa", abaixo do explorador, **visíveis a
  todos** (registro dos feitos dos jogadores). Abrem na janela `TableItemWindow` (tipo `table-item`): editável por
  quem criou e pelo mestre.
- **Itens no mapa ("drops", `Scene.drops: DroppedItem { x, y, level?, size?, color?, item: InventoryEntry }`):** pilha de um item com a
  personalização de quem largou (sem preço nem "equipado"; `unitOf` em `utils/inventory.ts`). Comandos em `state/drops.ts`
  (`addDrop`, `moveDrop`, `setDropQuantity`, `updateDrop` — tamanho e cor —, `removeDrop`) + spec. **Largar** = arrastar até o mapa (`ITEM_DRAG_TYPE`, JSON
  `ItemDragData`): do explorador da aba Lore (itens do tipo `item`) e de "Itens da mesa" só o **mestre**; do inventário,
  quem edita a ficha (fichas da mesa, não a base do bestiário), **uma unidade** por arraste (comando `dropFromInventory`, em
  `state/inventory.ts`, como `transferItem` e `pickUpDrop`: imagem duplicada enquanto sobra unidade). Alinha ao centro do quadrado com a grade visível; vai para a
  camada em foco. Camada `drops-layer` (losango com imagem e "×N", borda na cor `color` — padrão `DROP_COLOR` —, lado
  `size` em quadrados — padrão `DROP_SIZE` = 0,8; Selecionar). **Clique** seleciona (`session.selectedDropId`,
  exclusivo com a seleção de tokens: `selectDrop` limpa os tokens e `selectToken` limpa o item); o mestre arrasta,
  usa a **alça** (passos de 0,5, como os tokens) e **Delete** tira do mapa; Esc desmarca. **Duplo clique** abre a
  janela `DropWindow` (`drop:<id>`, fecha sozinha quando o item sai do mapa): cartão só leitura, cor da borda
  (`ColorPicker`, mestre) e **"Pegar com"** (`pickupCandidates`:
  personagens — mestre: todos; jogador: os dele — e tokens de NPC que a conta edita, na cena ativa; quem age primeiro,
  depois os mais próximos). `pickUpDrop` leva a **pilha inteira** (`addOne` com `count`) e a imagem; exige editar a ficha
  e ver o item. Mestre (`canManageDrops`): arrasta, muda a quantidade e "Tirar do mapa" (apaga a imagem). Jogador com
  névoa só vê os que algum token enxerga agora (`visibleDropsFor`). Excluir cena/mesa apaga as imagens; excluir camada
  desce os itens dela.
- **Grade:** escondida (menu da cena: "Remover grade") = tokens e paredes se movem livres; visível = alinham (Shift = livre).
  Não há botão nem atalho de grade na barra de ferramentas.
- **Papel (`role`)**: na mesa local, alternado manualmente na barra de ações (Mestre/Jogador, `session.setRole`), sem
  permissões reais; na mesa online, vem da conta (dono = mestre, convite = jogador) e o servidor confere cada comando.
  As regras de acesso às fichas usam o papel + a conta (`canEdit`, `canOpen`…; ver "Ficha de NPC").
- **O que o jogador não vê/faz:** ferramenta **Névoa** (`ToolDef.gmOnly`, `toolAllowed`; sem atalhos F/W; trocar para
  jogador sai dela), **cenas** da barra superior (fica só voltar, título da mesa e os botões de painel, imersivo e tela
  cheia), abas **Sons** e **Ações** do painel direito, **mover/redimensionar/remover tokens** que não pode editar
  (`canEdit`: NPC só com controle; `MapStage.canMoveToken`, sem alça) e **criar ações pela barra de baixo** (cria na
  aba Automações da própria ficha).
- Estado de sessão **não persistido**: ferramenta ativa, papel, visibilidade das barras, janelas abertas,
  tokens selecionados, pincel, modo de parede, sons tocando, pilhas de desfazer/refazer, efeitos na tela, tokens copiados (Ctrl+C).

### Ficha de personagem (`CharacterSheetView`, `TableEntry.sheet`)
- Personagens jogadores (`character`) e NPCs (ver "Ficha de NPC"). Dados em `CharacterSheet { race, subrace, size?, age?, labels,
  relations, themes, inventory, notes, eiros }`, lidos sempre por `session.sheetOf(entry)` (preenche padrões: **3 temas** e as **páginas fixas** das anotações) e
  gravados por `updateSheet(entryId, patch)`, que manda só os campos alterados (comando `patchSheet`, `state/sheets.ts`;
  quem aplica junta com a ficha atual). NPC-referência grava no bestiário; token de NPC antigo, ainda sem cópia própria,
  recebe a primeira cópia inteira (`updatePlacement`). No servidor, o patch do jogador é juntado à ficha gravada e passa
  pelas mesmas regras da ficha inteira (`playerSheetPatch` em `realtime/sheet-rules.ts`).
- **Aba Ficha** — cards em grade (container query):
  - **Básico:** imagem (= token), nome, raça, sub-raça, jogador dono ("Vincular à minha conta") e **rótulos** (texto livre, Enter adiciona).
    **Raça e sub-raça** são listas com as Raças do mundo aberto (na mesa, o mundo dela). Escolher aplica (`applyRace`, puro em `utils/race.ts` + spec):
    as características da raça viram **rótulos** e os `statusMods` somam ao **máximo** de Corpo/Mente/Espírito (o valor atual
    acompanha, entre 0 e o máximo; máximo ≥ 1). Raça e sub-raça somam; trocar ou limpar um campo desfaz só o que ele
    aplicou (`CharacterSheet.appliedRaces`; `raceRef`/`subraceRef` guardam a escolha). Fichas antigas com texto livre
    mostram o texto até uma raça ser escolhida. Características que já eram rótulos não são duplicadas nem removidas.
    **Tamanho e Idade** (personagem e NPC, ao lado de Raça e Sub-raça): listas fixas, gravadas como o **número** da
    opção (`CharacterSheet.size`/`age`, 1 a 6; ausente = nenhum; o servidor só aceita inteiros de 1 a 6). Tamanho
    (`SHEET_SIZES`): Ínfimo 1 · Pequeno 2 · Médio 3 · Grande 4 · Gigante 5 · Colossal 6. Idade (`SHEET_AGES`): Criança 1 ·
    Jovem 2 · Adulto 3 · Velho 4 · Ancião 5 · Ancestral 6. Ainda não mudam regras (só ficam na ficha).
  - **Status:** três barras fixas **Corpo** (vermelha), **Mente** (verde), **Espírito** (azul) + **etiquetas** do personagem.
    Barras e etiquetas ficam no **token da ficha** (`TableEntry.token.bars/tags`), então aparecem no mapa.
    `withStatusBars` garante as três barras (ids `status-*`, rótulo e cor fixos) em personagens novos (`defaultToken`),
    antigos (`normalizeState`) e em toda gravação (`updateEntryToken`); a janela "Token" não as renomeia nem remove.
    Fichas novas (personagem e NPC) começam com as três barras em **12/12** (`DEFAULT_STATUS_MAX`; a guilda, 24/24).
    **Conversão do padrão antigo (24):** ao abrir, mesas sem `TableState.statusBase` e NPCs do bestiário sem
    `WorldItem.statusBase` passam as barras de status ainda cheias em 24 (+ o que a raça somou, `appliedRaces`) para
    12 (+ raça), uma vez só (`rebaseStatusBars`; `normalizeState`, também no servidor, e `rebaseNpcItem` no
    `WorldbuildService`, que grava de volta os NPCs convertidos no mundo do servidor). Barras alteradas ficam.
    **No mapa**, cada barra do token só aparece quando está abaixo do máximo (`TokensLayer.affectedBars`).
    **Máximo das barras de status:** na mesa, só o mestre edita à mão (`canEditStatusMax` em `state/permissions.ts`;
    campo desabilitado na ficha e na janela "Token", `TokenEditor.lockStatusMax`). O jogador muda o valor atual, e o
    máximo dele só muda pela raça. Fora da mesa (bestiário no Worldbuild) quem edita a ficha edita o máximo.
  - **Relações** (personagem, NPC e guilda): nome, sinal (botão **+/−**: positiva ou negativa), nível **1–6** ou
    **−1 a −6** (`LevelPips`, vermelho quando negativa) e descrição. O servidor aceita −6…−1 e 1…6 (nunca 0).
  - **Temas (3):** nome + tags (**Aspectos**) com nível **1–6** (cada tag pode ser **mágica**, ver "Tags mágicas") e, embaixo, **Defeitos** (`flaws`) com nível **-1 a -6**
    (`LevelDiamond`: o número num losango ao lado do nome, antes do ícone de magia; a metade de cima sobe 1, a de baixo
    desce 1, cada uma acende em amarelo; no Defeito, "subir" o deixa mais forte, −2 → −3; regra pura `stepLevel` em
    `utils/level-step.ts` + spec; o mesmo na guilda, com `step`). Abaixo de cada Aspecto (personagem e NPC da mesa),
    os dois espaços de **Habilidade** (ver "Habilidades da mesa"). Fichas antigas ganham `flaws: []` em `sheetOf`. Só personagem: **Objetivo** abaixo dos
    defeitos (`goal`, texto, + `goalProgress` de 0 a `GOAL_STEPS` = 5 marcadores azuis; clicar no último aceso desmarca)
    e, à esquerda dos azuis, 5 marcadores vermelhos de **abandono** (`goalAbandon`, crescem para a esquerda:
    `LevelPips` com `negative` + `reverse`); todos acesos = "Objetivo abandonado".
  - **Equipados** (personagem e NPC, abaixo dos temas, fora do `fieldset` para quem só lê também abrir): itens com
    `InventoryEntry.equipped` (caixa à esquerda de cada item na aba Inventário, `canEquip`). Clique (só na mesa) abre a
    janela `equip:<id da ficha>:<id no inventário>` (`EquippedItemWindow`: o mesmo `ItemCardView` do inventário,
    editável por quem edita a ficha). A linha do inventário (personalização x original) é montada por `inventoryRow`
    (`utils/inventory.ts`; as fontes vêm de `itemSources` em `sheet-inventory`). Transferir um item (`addOne`) não leva
    o "equipado".
  - **Estudos e Treinos** (só personagem, abaixo dos Equipados): `CharacterSheet.studies`, sempre `SHEET_STUDY_COUNT` = 3
    (`CharacterStudy { text, sa, sn }`; etiqueta sem cor). SN só o mestre edita. Ligado a uma rolagem (painel "Rolar" ou
    ação, via `studyTagsOf` em `rollTagsOf`, nível 0 = sem modificador): `studyGain` (só 2d12: 12+ → 1 SA, sucesso crítico → 2, **falha crítica → −1**, SA nunca abaixo de 0) e
    `trainStudy` (`utils/dice.ts`); `session.trainStudies` grava e, ao alcançar o SN, avisa no chat e devolve os nomes
    (`levelUps`) para o aviso "⭐ … subiu de nível!" de quem rolou.
- **Aba Inventário** (`SheetInventory`): `InventoryEntry { itemId, table? }` referencia um item do mundo (Worldbuild do
  mundo da mesa) ou da mesa (`TableState.items`); a lista mostra os nomes e, ao lado, o cartão **editável** (`ItemCardView`). Editar ali é
  **cópia sob demanda**: só o que mudou vai para a entrada (`name`, `tags`, `blobId`) e vale no lugar do original —
  o item do mundo e os outros inventários não mudam. "Voltar ao item original" limpa a personalização; imagens
  personalizadas são apagadas ao trocar, voltar, tirar o item ou excluir o personagem. "+ Item" busca itens das
  fontes (itens do mundo — o jogador só vê os revelados na aba Lore, `canSeeLoreItem` — e itens da mesa) ou cria um novo: o **mestre** cria
  no Worldbuild; o **jogador** cria só **nesta mesa** (`session.createTableItem`, `InventoryEntry.table`), nunca no
  Worldbuild. Fichas base do bestiário (`npc-base`/`world`) não usam itens da mesa. Item da mesa (`TableItem`, com
  `ownerUserId` e imagem própria): quem o criou e o mestre editam **o próprio item** pelo cartão do inventário
  (`canEditTableItem`, `updateTableItem`, `setTableItemImage`); os demais personalizam a cópia, como sempre. A origem de cada entrada é resolvida
  por `inventoryRow(entry, itemSources(...))`. Original excluído sem personalização aparece como "Item excluído".
  Etiquetas novas de item começam **verdes** (`ITEM_TAG_COLOR`).
- **Aba Anotações** (`SheetNotes`): caderno de texto rico em páginas (`NotePage { title, content }`). As páginas fixas
  **Background** e **Jornal** (`FIXED_NOTE_PAGES`, ids `background`/`journal`) ficam sempre no topo, sem excluir, mover
  nem renomear — garantidas por `withFixedNotePages` em `normalizeSheet` (a antiga "Página 1" vazia some). As demais
  são reordenadas arrastando (CDK `cdkDropList`, estilos globais `.cdk-drag-*` em `styles.scss`). O `RichTextEditor` lê o conteúdo só ao ser criado: a página aberta é renderizada num `@for` com
  `track` pelo id para recriar o editor ao trocar de página.
- **Aba Automações** (antes "Habilidades"; renomeada para não confundir com as Habilidades da mesa): as automações do
  personagem (`automationsOf`), criadas por ele ou pelo mestre; "Usar" rola como a barra de ações (`onActionUsed`).
- **Tags na rolagem:** na configuração de uma ação de personagem, o jogador liga tags e defeitos dos temas
  (`RollConfig.attributes` = ids das tags). O **nível atual** é lido na hora (`tagLevelsOf` → `effectiveModifier`),
  então subir a tag na ficha atualiza todas as ações que a usam. Fórmulas exibidas usam `session.formulaOf(action)`.
  Tag apagada vale 0; trocar o dono da ação limpa as tags ligadas.
- **Tags mágicas** (`ThemeTag.magic`, só tags, não defeitos; botão `auto_awesome` em cada tag do tema na ficha): numa
  rolagem de 2d12 valem o **Poder** escolhido (1 até o nível atual, `powerOf`) no lugar do nível e gastam essa Mana da
  barra **Espírito** (`MANA_BAR` = `status-spirit`). Na ação, o Poder fica salvo em `RollConfig.powers` (id → Poder;
  ausente = o nível; se a tag descer, é limitado ao nível) e é editado na `EntryWindow`; no "Rolar", é escolhido na hora.
  Regras puras em `utils/dice.ts` (`withPowers` troca nível por Poder; `manaCost` soma o Poder das mágicas ligadas; 3d6
  não gasta) + spec. Na sessão: `actionLevels` (usado por `useAction` e `formulaOf`), `manaCostOf`, `manaOf`,
  `manaShortfall` e `spendMana` (via `updateStatus`; nunca abaixo de 0). **Sem Espírito suficiente, não rola**:
  `useAction` devolve `RollRefused { refused }` (a página mostra o aviso) e o `QuickRoll` não chama `quickRoll`.
  `RollResult.mana` guarda o gasto (cartão do chat: ícone `auto_awesome`, "−N"). Ação de NPC usada sem o token dele
  selecionado gasta do Espírito da ficha do NPC (no bestiário, se for referência).
- **Etiquetas de itens equipados na rolagem** (ações e botão "Rolar"): `session.itemTagsOf` (id `itemTagId` =
  `item:<linha do inventário>:<etiqueta>`, valor = nível, sem nível 1); `rollTagsOf` = temas + itens, usado por
  `tagLevelsOf`. Ao mudar o inventário de uma ficha de entrada (`updateSheet` com `inventory`), `pruneItemTags` tira das
  ações dela as etiquetas de itens que não estão mais equipados (`keepValidItemTags`, puro + spec).
  Na ação, a etiqueta de item alterna desligada → bônus → **penalidade** (id com o prefixo `-`, `NEGATED_TAG_PREFIX`;
  `effectiveModifier` subtrai). Regras de sinal e de prefixo em `utils/dice.ts` (`baseTagId`, `attributeSign`).
  **Itens não somam ao total por padrão:** continuam selecionáveis e aparecem no cartão do chat, mas só entram no total
  (e no resultado) com a chave "Somar itens ao total" ligada — na ação `RollConfig.addItems` (`EntryWindow`), no "Rolar"
  um sinal do `QuickRoll` (não salvo, começa desligado). `effectiveModifier` só soma etiquetas de itens com `addItems`.
- **Cartão de rolagem no chat:** resultado (Sucesso, Falha…) grande no topo, dados e total no centro e, embaixo, o
  modificador do **personagem** (ícone `person`: fixo + temas + status) e o dos **itens** (ícone `shield`; fora do total,
  só o escudo fica apagado — o número nunca é riscado, para continuar legível). `RollResult.itemModifier` guarda o valor dos itens e `RollResult.itemsAdded` se ele
  entrou no total; rolagens antigas (sem `itemsAdded`) somaram os itens. `characterModifier` (puro) separa a parte do
  personagem nos dois casos.
- **Poder Final** (só 2d12; destaque dourado no cartão do chat, com a conta na dica): o modificador do personagem
  ajustado pelo resultado + o dos itens, que só conta se entrou no total ("Somar itens ao total"). Ajuste
  (`powerModifier`): falha crítica → negativo, nunca abaixo de −2 (`MIN_CRITICAL_FAILURE_POWER`) · falha → 1 · sucesso
  parcial → metade, arredondada para cima · sucesso → igual · sucesso crítico → dobro. **Modificador do personagem 0**
  (mesmo com itens somados): valor fixo por resultado, −2 · 0 · 1 · 2 · 4 (`ZERO_MODIFIER_POWER`), e os itens somam
  por cima. Calculado na exibição
  (`finalPower`, `utils/dice.ts` + spec) a partir do que o `RollResult` já guarda: não é gravado, vale para rolagens
  antigas e não muda o servidor.

### Ficha de NPC (mesma `CharacterSheetView`, `isNpc`)
- Igual à do personagem, **sem a aba Anotações** (abas Ficha, Inventário, Automações). Tem o card Relações (desde a
  ficha de guilda, com relações positivas ou negativas).
  NPCs também têm as barras de status (`hasSheet`). Ações de NPC também usam as tags dos temas.
- **Três níveis** (`SheetData.level`), todos pela mesma tela e pelo `SheetStore`:
  1. **Bestiário** (`world`): a ficha base no Worldbuild do mundo.
  2. **NPC da mesa** (`npc-base`): `TableEntry.worldNpcId` é **só uma referência** — ficha,
     imagem e token padrão vêm da base (`worldNpcOf`, `tokenOf`, `sheetOf`, `updateSheet`, `updateEntryToken` gravam
     lá); o nome acompanha o original (`entries` substitui pelo nome atual). Ações, controle e visibilidade são da
     mesa. "+" de NPCs no painel = bestiário (`session.bestiary`) ou "Novo NPC no Worldbuild". Tirar da mesa não apaga
     a base. NPCs antigos, com dados na entrada, continuam (`level: 'npc'`).
  3. **Token** (`npc-token`, id `npc:<id do token>`): ao colocar, o token copia a ficha (`TokenPlacement.sheet`, com
     imagens do inventário duplicadas), além de tamanho, barras e etiquetas; nome próprio em `TokenPlacement.name`.
     **Duplo clique** no token de NPC abre essa ficha (atalhos para "Opções do token" e "Ficha do NPC"). Alterar a
     cópia não mexe no NPC do painel nem no bestiário. Tokens antigos usam a ficha do NPC até a primeira alteração.
- **Loja e loot** só nos tokens e em NPCs antigos (`trades`); na ficha base o inventário é o "molde" das cópias.
- O bestiário é lido na sessão por `worldNpcMap` (computed com igualdade por referência dos NPCs): editar outros
  itens do Worldbuild não recalcula tokens e fichas da mesa.
- **Do mestre:** só o mestre cria, exclui e configura NPCs. "Controle" (topo da aba Ficha, só mestre) =
  `TableEntry.controllerUserId`: um jogador (conta dona de personagens da mesa, `session.players`) que passa a ver,
  editar e controlar o NPC (barra de ações ao selecionar o token, aba Ações, arrastar para o mapa).
- **Público, por token:** na ficha de cada **token** de NPC, botões "visível para os jogadores / só do mestre" na aba
  Ficha (`TokenPlacement.sheetPublic`) e na aba Inventário (`TokenPlacement.inventoryPublic`). Token **derrotado**
  (barra de status em 0) mostra o inventário aos jogadores sempre — só aquele token. O NPC do painel (ficha base) só
  abre para quem o edita: o jogador não o vê no painel; vê NPCs pelos tokens (duplo clique), só as abas liberadas,
  em **somente leitura**. Sem nada liberado, o duplo clique não abre nada.
- **Regras (único lugar: `game-table/state/permissions.ts`, puras; o `TableSessionService` só repassa o `Viewer`):** `canEdit` (mestre; NPC → só `controlsNpc`; personagens seguem livres),
  `sheetAccess(sheetId)` → `{ edit, sheet, inventory }`, `canOpenSheet`, `myNpcs`; o `actor` do jogador inclui o NPC
  que ele controla.
- **Somente leitura** = `<fieldset [disabled]>` em volta do conteúdo editável (desabilita inputs/botões nativos;
  `styles.scss` tira os eventos de mouse). A lista do inventário fica fora, para poder selecionar e comprar.
- **Loja:** `InventoryEntry.price` (Eiros, `CURRENCY`) na coluna ao lado dos itens do NPC (vazio = não está à venda).
  O personagem tem `CharacterSheet.eiros` (topo da aba Inventário). Jogador vendo a loja compra com o personagem dele
  (`session.buyer`: o selecionado ou o primeiro da conta): `buyItem` desconta os Eiros e passa **uma unidade**.
- **Quantidade:** `InventoryEntry.quantity` (ausente = 1), coluna "Qtd." em todos os inventários. Na loja, comprar ou
  lootear baixa 1 e a linha fica com 0 ("Esgotado", o mestre repõe); no personagem, a linha some ao zerar.
- **Transferência única** (`transferItem(from, inventoryId, to, cost)`, um comando só, `state/inventory.ts`; no servidor, o preço vem da loja e o estoque é conferido): usada por compra, loot e "Dar para". Leva a
  personalização (nome, etiquetas, imagem) e nunca o preço; quem recebe empilha num item idêntico sem imagem própria
  ou ganha linha nova. Imagem: duplicada enquanto sobra unidade na origem; movida quando a linha some.
  Regras puras em `utils/inventory.ts` (`quantityOf`, `takeOne`, `addOne`) + spec.
- **NPC derrotado** (`isDown`: alguma barra de status em 0; `isDefeated`: na ficha ou em qualquer token dele): o token
  ganha um **X vermelho** e, com o inventário visível, o jogador vê **"Lootear"** em vez de "Comprar" (pega sem pagar).
- **"Dar para…"** (cartão do item, inventário de personagem, quem edita a ficha): lista os outros personagens da mesa
  e as guildas de que a conta é membro, e passa uma unidade com a personalização do dono. Do inventário da guilda,
  lista os personagens.

### Ficha de guilda (`GuildSheetView`, `TableEntry.guild`, modelo próprio) — `core/models/guild.model.ts` + spec
- **Terceiro tipo de ficha** (`kind: 'guild'`), com modelo próprio (`GuildSheet`) e comandos próprios: `patchGuild`
  (por campo, `null` apaga; `state/guilds.ts`) e `setGuildMembers` (valor final). Painel direito, aba Fichas, seção
  **Guildas**: só o mestre cria ("+") e exclui; o jogador vê só as de que é membro (sem nenhuma, a seção some).
  Não vai ao mapa (sem token; itens dela não são largados no chão) e não tem ações (barra de baixo vazia com ela agindo).
- **Membros** (`TableEntry.memberUserIds`, só o mestre; caixas no topo da aba Ficha com `session.players`): veem,
  editam e rolam pela guilda (`isGuildMember`; `canEdit` da guilda = mestre ou membro; na mesa local, qualquer um).
  Os outros não a recebem (projeção do servidor) nem a abrem.
- **Conteúdo:** imagem (`GuildSheet.blobId`), nome, **Relações** positivas (1 a 6) ou negativas (−1 a −6; botão +/−
  ao lado dos losangos, que ficam vermelhos), **Status** com cinco barras fixas
  `GUILD_STATUS_BARS` (Defesa vermelho, Intriga verde, Magia azul, Riqueza roxo, População amarelo; 24/24,
  `GUILD_STATUS_MAX`; `withGuildBars`) + etiquetas, **3 temas** (`GuildTheme`: aspectos, **um** defeito e objetivo com avanço/abandono),
  **Equipados**, **Pesquisas e Construções** (`researches`, 3, as regras dos Estudos), **Inventário** com Eiros (o
  tesouro) e **Anotações** (de todos os membros; o servidor não as esconde). Sem raça, rótulos, tag mágica, Automações nem espaços de Habilidade.
- **Níveis valem 2** (`GUILD_LEVEL_STEP`): guardados de 1 a 6 (defeito −1 a −6) e exibidos/rolados em dobro (2 a 12;
  `LevelDiamond` com `step`). Máximo das barras e SN das pesquisas: só o mestre (como na ficha; conferido no servidor por
  `playerGuildPatch` em `realtime/sheet-rules.ts`).
- **Peças comuns por projeção:** `sheetOf`/`sheetData` devolvem a guilda como ficha (`guildAsSheet`: aspectos e
  defeito dobrados, defeito sem texto fora, pesquisas como estudos; `SheetData.kind`/`level` = `'guild'`) e
  `updateSheet`/`updateStatus` traduzem de volta (`guildFieldsOf`) num `patchGuild`. Assim `SheetInventory`,
  `SheetNotes`, `EquippedItemWindow`, `transferItem` (`inventoryHolder` aceita guilda) e as rolagens servem às duas.
- **Rolagem:** "Rolar pela guilda" na janela (membros e mestre; `QuickRoll` com `forSheet`) e a guilda no menu
  "Agindo" do mestre. A guilda rola **4d12** no lugar do 2d12 (`GUILD_DICE_KINDS` = 4d12 e 3d6; o `QuickRoll` troca os
  dados conforme quem rola), com as faixas do 2d12 em dobro: < 0 falha crítica · < 24 falha · 24–35 sucesso parcial ·
  36–47 sucesso · 48+ sucesso crítico (`rollOutcome`). O servidor recusa 2d12 da guilda e 4d12 de qualquer outra ficha.
  Sai no chat em nome da guilda; aspectos +2×nível, defeito −2×nível, itens equipados, etiquetas e pesquisas (treino:
  falha não treina). Tem Poder Final, como o 2d12. Sem Mana. As tags da guilda **não** entram nas rolagens dos personagens. No servidor,
  `rolls.ts` usa a mesma projeção e grava o treino com `patchGuild { researches }`.
- **Hierarquia** (`GuildRank { title, members }`, `GuildHierarchy`, regras em `utils/guild-hierarchy.ts` + spec): linhas
  sem limite, a primeira é o topo; cargo em texto livre à esquerda; até `GUILD_RANK_MAX_MEMBERS` = 7 cards por linha:
  personagem ou NPC da mesa (`entryId`; imagem e nome da ficha; clique abre a ficha, se a conta puder) ou imagem
  enviada (`blobId` + legenda). A mesma ficha não se repete na linha; ficha excluída some na leitura (`liveMembers`).
  Estar na hierarquia não dá acesso. O servidor manda aos membros os NPCs citados (nome e token, sem a ficha) e só
  aceita do jogador card novo de personagem ou de NPC que ele já vê (controla ou com token na cena aberta).
- **Excluir** a guilda apaga a imagem, as do inventário e as dos cards de imagem (`guildBlobIds`). Cópia do navegador:
  `memberUserIds` sai (como `controllerUserId`). Ctrl+Z não cobre a guilda (como a ficha).

### Ações automatizadas (automações)
- **Dono** (`TableEntry.ownerEntryId`): personagem = ação do jogador dele; NPC = ação do mestre para aquele NPC
  (vale para cada token dele); ausente = ação geral do mestre. O papel **deriva do dono** (`role` é legado:
  automações antigas sem dono aparecem como gerais do mestre). Excluir a ficha exclui as ações dela.
- **Automações de NPC do bestiário moram no NPC do mundo** (`WorldItem.abilities`, ações sem dono; o campo gravado
  manteve o nome antigo para não perder dados). Na mesa, cada
  NPC-referência ganha as dele como ações (`npcAutomationsOf` em `state/npc-automations.ts` + spec; `entries` as inclui com
  `ownerEntryId` = a referência; o mesmo NPC duas vezes na mesa: ficam com a primeira). `addEntry`/`updateEntry`/
  `removeEntry` gravam no NPC do mundo (`automationHome`); trocar o dono move a ação entre mesa e mundo **com o mesmo id**.
  Tirar o NPC da mesa não apaga as automações. Ações antigas de NPC-referência gravadas na mesa são movidas para o NPC
  do mundo ao abrir a mesa (effect no `TableSessionService`, só com o NPC do mundo carregado).
- **Personagem x conta:** `ownerUserId` = conta que criou (ausente = de qualquer um); "Vincular à minha conta" na ficha.
- **Quem age** (`session.actor`, único lugar da regra): mestre = o que ele escolhe no menu "Agindo" da barra
  (`gmActing`): uma ficha **fixa** (não muda ao clicar em tokens), "Ações gerais" (null) ou "Token selecionado"
  (`ACT_SELECTION`, o padrão: segue a seleção); jogador = personagem dele ou NPC que controla, se selecionado, ou o
  primeiro personagem dele. `actorSheetId` = a ficha cujas tags valem (com o token do NPC que age selecionado, a cópia
  dele); "Usar" numa ficha rola com as tags daquela ficha (`useAction(action, sheetId)`), em nome dela no chat.
  A barra de baixo (`hotbar`, até 10; teclas 1–9 e 0) mostra as ações de quem age; espaço vazio (só mestre) cria
  uma ação já com esse dono; o jogador cria as dele na aba Automações da ficha.
- **Rolagem básica** ("Rolar", à direita da barra de baixo, mestre e jogador; `QuickRoll` num overlay do CDK): 2d12 ou
  3d6 + modificador escolhido na hora, **não salvo**. No 2d12 (o 3d6 usa só o modificador fixo) soma tags/defeitos dos temas, etiquetas dos itens equipados (só com "Somar itens ao total") e etiquetas de status da ficha de
  quem age (`actorSheetId`); cada etiqueta (de status ou de item) vira bônus ou penalidade (clique: + → − → fora; sem nível vale 1), regra
  pura em `quickModifier` (`utils/dice.ts`). `session.quickRoll` grava no chat ("Rolagem", ícone `casino`).
- **Rolagem** (`RollConfig { dice: '2d12' | '3d6', modifier, attributes? }`, puro em `utils/dice.ts`):
  2d12 → total < 0 falha crítica · < 12 falha · 12–17 sucesso parcial · 18–23 sucesso · **24+ sucesso crítico**
  (4d12, só da guilda: as mesmas faixas em dobro);
  3d6 → até 9 azar · 10–12 neutro · 13+ sorte. O modificador passa sempre por `effectiveModifier(roll, levels)`:
  valor fixo + nível atual das tags dos temas ligadas em `roll.attributes` (defeitos subtraem).
  **3d6 não usa etiquetas** (`rollUsesTags`): nem temas, itens, status ou estudos; vale só o modificador fixo. As tags
  ligadas a uma ação que passou para 3d6 continuam salvas (valem de novo se ela voltar a 2d12), mas são ignoradas, e a
  `EntryWindow` e o `QuickRoll` escondem as etiquetas no 3d6.
- **Usar** (`useAction`): rola, grava no chat em nome de quem agiu, mostra um aviso e, se a ação tiver
  `effect`, arma o efeito (`armedFx`): ferramenta Efeitos ativa até o próximo arraste; depois volta à
  ferramenta anterior. Esc ou trocar de ferramenta desarma.
- Ícones: `AUTOMATION_ICONS` (Material Symbols).

### Chat (`TableState.chat`)
- `ChatMessage { author, role, userId, at, text? | roll? }`; guarda as últimas `MAX_CHAT_MESSAGES` (300).
- Texto em nome da conta ("Mestre" no papel de mestre); rolagens em nome do personagem/NPC que agiu.
- Aba à esquerda de Fichas, aberta por padrão; ponto dourado quando chega mensagem com outra aba aberta.
  Enter envia, Shift+Enter quebra linha; o mestre pode limpar o chat.

### Efeitos especiais (ferramenta `fx`, tecla E)
- 20 formas em `FX_KINDS` (grupos `FX_GROUPS`): **Golpes** corte, garras, estocada, impacto · **Disparos** flecha,
  orbe, bola de fogo, raio, feixe, jato · **Área** explosão, onda, fumaça, meteoros, erupção, vórtice ·
  **Magia** cura, escudo, runa, teleporte. 14 cores por elemento (`FX_COLORS`, com "Trevas" = preto).
- `radial: true` = arrastar do centro até a borda (não gira; "para cima" é para cima na tela; clique simples
  usa raio de 1,5 quadrado); os demais vão da origem ao alvo e giram na direção do arraste.
- **Arquitetura orientada a dados:** `buildFx(kind, color, from, to, ctx)` (puro, `utils/effects.ts`) devolve um
  `FxDrawing` (gradientes + partes SVG com atributos e animação). `fx-layer` só desenha as partes (diretiva
  `appFxPart` + template recursivo com prefixo `svg:`). Novo efeito = nova função no `BUILDERS`.
- Montado **uma vez** no lançamento (`castFx`, semente aleatória própria — `seededRandom`); a duração é calculada
  pelas partes (`lastEnd`) e o efeito sai da tela ao terminar. **Transitórios**, não são salvos.
- **Mais lentos:** `buildFx` estica todas as durações e atrasos por `FX_TIME_SCALE` (1,8; `stretchParts`). Para
  acelerar ou desacelerar todos os efeitos, mude só essa constante.
- **Fixos no mapa:** chave "Fixar no mapa" no menu da ferramenta (`session.fxFixed`, sessão). Com ela, `castFx` grava
  um `FixedFx { kind, color, from, to, seed, scale, level?, ownerUserId }` em `Scene.effects` (comandos `addFixedFx`,
  `removeFixedFx`, `clearFixedFx` em `state/fixed-fx.ts` + spec). `session.fixedEffects` remonta o desenho igual
  (mesma semente e zoom); a `FxLayer` (input `fixed`) o recria a cada ciclo (`fixedCycles`: duração + 300ms de pausa,
  contados de quando cada efeito apareceu), reiniciando as animações juntas. O relógio (`now`, `Date.now()` a cada
  200ms) é lido pelo `computed` que o template usa: lê-lo só na expressão `track` do `@for` não redesenha no zoneless. O menu lista os fixos da camada em foco; remove quem lançou e o mestre
  (`canRemoveFixedFx`). Excluir a camada apaga os efeitos dela.
- Animações genéricas `@keyframes fx-*` em `tailwind.css`, parametrizadas por variáveis CSS (`--dx/--dy`,
  `--s0/--s1`, `--o0`, `--rot`, `--sy`). **Todas começam invisíveis** (partes com atraso usam fill-mode `both`).
  `opacity` é da animação: translucidez fixa vai em `fill-opacity`/`stroke-opacity`.
- Giro/escala em SVG usam `transform-box: fill-box`; para girar em torno da origem, o grupo tem um círculo
  invisível centrado (caixa simétrica). Brilho com filtro `userSpaceOnUse` (linhas retas têm caixa de altura zero).
- Para conferir o visual, gere capturas congelando a animação: `fxCss(part, offsetMs, paused)` adianta/pausa
  cada parte (página HTML estática + Chrome headless `--screenshot`).

### Sons (mixer — `SoundMixerService`)
- Um `HTMLAudioElement` por som, independente de janelas (sons não abrem janela). Ao sair da mesa, tudo para.
- Volume efetivo = `volume` da faixa (padrão 0.8) × volume mestre (`TableState.soundMaster`, padrão 1).
  `volume`, `loop` (padrão `true`) e o mestre são persistidos; tocando/pausado não.
- Envio de vários arquivos `audio/*` (ou extensão de áudio) pelo botão ou arrastando para a aba Sons.
- **Avançar e voltar:** barra de posição em cada faixa carregada (tempo atual e duração, `formatTrackTime`), com a
  posição em `SoundMixerService.progress` (no máximo uma mudança por segundo de faixa). Arrastar só mostra o ponto;
  soltar (ou as setas do teclado) chama `seek`, limitado por `clampSeek` (`utils/sound.ts` + spec). Mesa local: pula
  só nesta máquina, tocando ou pausada. Mesa online: a barra aparece enquanto a faixa toca, e soltar envia
  `setSoundPlaying` com `offset` (ms); o servidor carimba `startedAt` = agora − `offset` e todas as máquinas pulam.

### Tokens — regra de vínculo (único lugar: `resolveToken` / `splitTokenPatch` em `state/tokens.ts`)
- `TableEntry.token` (ficha): `blobId`, `size` (0.5–6 quadrados; `TOKEN_SIZES` vai até 6 para criaturas enormes), `vision { enabled, range (m) }`, `speed?`, `bars`, `tags`
  (`TokenTag.level` opcional, ex.: Exaustão 2). Cores de barras/etiquetas: paleta `TOKEN_COLORS` ou cor livre.
  Padrão (`defaultToken`): tamanho 3 (`DEFAULT_TOKEN_SIZE`; fichas que já existiam mantêm o seu), visão 18 m (ligada para personagem, desligada para NPC).
- `Scene.tokens: TokenPlacement { id, entryId, x, y (centro), size?, vision?, bars?, tags? }`.
- **Personagem:** vinculado — tamanho, visão, barras e etiquetas vêm da ficha; alterar qualquer token altera a ficha e todos.
- **NPC:** ao ser colocado, copia tamanho, **visão**, barras, etiquetas **e a ficha** para a própria colocação (cada goblin
  tem seu PV, sua visão, seus temas e seu inventário — ver "Ficha de NPC"). Ligar a visão de um goblin não liga a dos
  outros. Tokens antigos sem `vision` usam a do NPC até a primeira alteração. "Usar como padrão do NPC" grava a visão também.
- Imagem e velocidade vêm **sempre da ficha** (inclusive para NPC).
- **Ficha x token:** clicar na ficha no painel abre só a ficha. Colocar no mapa **só arrastando** a ficha
  do painel. Duplo clique: personagem → janela "Token" (imagem, tamanho, visão, barras, etiquetas); NPC → ficha do
  token, com o botão "Opções do token" (na janela "Token", "Usar como padrão do NPC" → `saveTokenAsDefault` grava no
  token padrão — no bestiário, se for referência).
- Selecionar: clique seleciona, arrastar move com snap (Shift livre), alça redimensiona em passos de 0,5,
  Delete remove do mapa. **WASD/setas** com token selecionado: desliza na velocidade da ficha
  (`TokenSettings.speed`, padrão 2 quadrados/s, 0,5–12, editada na janela "Token"; vem sempre da ficha, inclusive no NPC; Shift ×2,5);
  ao soltar, alinha à grade se ela estiver visível. **Paredes bloqueiam o jogador:** no papel de jogador, mover
  (arrastar, WASD, alinhar à grade) não atravessa paredes nem portas fechadas da camada do token
  (`rules.wallsBlockMovement` + `movePathBlocked` em `utils/walls.ts`, pelo centro do token; aplicado em
  `session.moveToken`/`moveTokens` via `canMoveTokenTo`). No WASD, encostado numa parede, o token desliza pelo eixo
  livre. O mestre move livre.
- **Seleção de vários tokens** (regras puras em `utils/selection.ts`; na sessão, `selectedTokenIds` + o **principal**
  `selectedTokenId`, alterados só por `selectToken` / `toggleTokenSelection` / `selectTokens`):
  - arrastar no **fundo** com Selecionar desenha a **caixa de seleção** (pega os tokens da camada em foco que a conta pode
    mover, pelo centro na tela — vale na isométrica); Shift + caixa soma; clique no fundo limpa. Por isso o fundo **não
    move mais o mapa** em Selecionar: use o botão do meio ou a ferramenta Mover (M);
  - **Shift + clique** põe/tira um token da seleção; clique simples num token do grupo seleciona só ele;
  - arrastar um token selecionado move o **grupo** na mesma formação (o arrastado alinha à grade, os outros seguem o
    mesmo deslocamento; comando `moveTokens`); **WASD** move o grupo na velocidade do principal e alinha ao soltar;
    **Delete** remove todos; Esc limpa. O principal é o que tem a alça e o que janela, ficha, "quem age" e PageUp/PageDown usam.
  - `movableSelection` = selecionados da camada em foco que a conta pode mover (`canEdit`), o principal primeiro.
- **Copiar e colar** (`Ctrl+C` / `Ctrl+V`, só tokens que a conta edita — `canEdit`): `copyTokens` guarda na sessão cópias
  dos `TokenPlacement` selecionados como estavam (o principal primeiro); `MapStage.pasteTokens` cola o principal sob o mouse
  (fora do mapa: centro da área livre), alinhado à grade se visível, e os demais **na mesma formação**, na camada em foco e
  em qualquer cena da mesa; o grupo colado fica selecionado. A cópia é exata e independente (`copyPlacement` em
  `state/tokens.ts`: tamanho, visão, barras, etiquetas, nome, ficha do NPC, liberações), com id novo; as imagens do
  inventário do NPC são duplicadas. Personagem colado continua vinculado à ficha. Texto selecionado na página tem
  prioridade no Ctrl+C.

### Névoa de guerra e paredes
- `Scene.fog { enabled, memory? }` por cena; `Scene.walls`: `LineWall` (polilinha), `CircleWall` (vira 24 lados
  no cálculo) ou `DoorWall` (`points [a, b]`, `open`: fechada bloqueia, aberta não).
- Modos da ferramenta Névoa: linha (W), círculo, **porta** (arrastar de batente a batente), **editar paredes**
  (selecionar; arrastar corpo = move tudo, em passos de quadrado; arrastar alça = move o ponto/raio; Delete
  remove) e apagar.
- **Portas** têm camada própria, sempre visível; o botão no meio abre/fecha (ferramenta Selecionar, qualquer papel).
- **Memória da névoa** (`Scene.explored`, padrão ligada): áreas já vistas ficam reveladas e escurecidas;
  "Esquecer áreas exploradas" limpa. Trocar o mapa (outro tamanho) recomeça a memória.
- Visão: `computeVisibilityPolygon` (ray casting com ±ε nos vértices, limitado ao alcance) para cada token
  com visão ligada; recalcula só quando token, parede ou cena mudam.
- **Jogador:** névoa opaca, removida na união das áreas visíveis (e parcialmente nas exploradas); tokens
  fora da visão atual ficam ocultos (personagens sempre aparecem); o token aparece se **qualquer parte** dele
  (o círculo do tamanho dele) toca uma área visível, não só o centro (`circleTouchesPolygon`);
  anotações e portas aparecem se visíveis ou já exploradas (as anotações "só mestre" somem).
- **Mestre:** névoa a ~45% e contorno das áreas visíveis.
- Paredes visíveis durante a ferramenta Névoa ou sempre (opção do mestre). Linha: snap aos cantos da grade
  (Shift livre); Enter / duplo clique / clicar no ponto inicial finaliza; Esc cancela.

### Desenhos e anotações
- `Scene.drawings: Stroke { points (simplificados com RDP), color, width, opacity }`. Borracha remove os
  traços tocados ao soltar. Ctrl+Z / Ctrl+Y desfazem e refazem, como o resto do mapa (ver "Desfazer e refazer").

### Desfazer e refazer (Ctrl+Z / Ctrl+Y ou Ctrl+Shift+Z) — `state/undo.ts` + spec
- Cada ação do mapa guarda o **comando que a desfaz** (`inverseOf`, com o estado de antes); desfazer é enviar esse
  comando, então na mesa online ele passa pelas regras do servidor como qualquer outro. O refazer é o desfazer do
  desfazer (`inverseOfAll`). Pilhas por cena e por pessoa, só na sessão (`UNDO_LIMIT` = 100); ação nova apaga o refazer.
- Guardado no `dispatch` do `TableSessionService`, só quando o comando muda algo. Gestos contínuos (arrastar, WASD,
  mover parede ou anotação) viram um passo só (`undoKey`, a menos de `UNDO_MERGE_MS` = 800 ms um do outro): desfazer
  volta ao começo. Colar e apagar vários tokens = um passo (`historyStep`; `removeTokens`).
- Cobre: tokens (colocar, mover, tamanho/camada/opções, tirar, liberar ficha/inventário), o token da ficha
  (`updateEntry` só com `token`), paredes e portas, desenhos, anotações, itens no chão, efeitos fixos e Barras de
  Desafio (o inverso de `updateChallenge` volta a barra inteira: baixar o nível também corta o avanço).
- Não cobre: rolagens, chat, compras e transferências, fichas, cenas e camadas, nem remoções que apagam imagens (token de
  NPC ou item no chão com imagem própria). Campo que não existia antes da alteração não tem como voltar e fica de fora.
- `Scene.notes: MapNote { x, y, title, text, color, gmOnly }`. Clique com a ferramenta Anotação cria;
  marcadores arrastáveis com Anotação ou Selecionar; clique abre o popover; Esc fecha.

### Barras de Desafio (`Scene.challenges`, `state/challenges.ts` + spec, `ChallengeBars`)
- Faixa horizontal **presa à tela** (não acompanha zoom nem arraste do mapa), à frente do mapa e abaixo das barras da
  mesa e das janelas (`app-challenge-bars`, `z-[5]` em `game-table.html`). É da **cena**: trocar de cena mostra as dela.
- `ChallengeBar { title, level, progress, characterIds, x, y, width }`: título opcional; **nível** de 4 a 24
  (`CHALLENGE_MIN_LEVEL`/`CHALLENGE_MAX_LEVEL`, padrão 8) = quantidade de losangos de **avanço** no centro;
  personagens atribuídos (nenhum, alguns ou todos; avatares à esquerda); posição e largura em fração da tela
  (largura mínima `CHALLENGE_MIN_WIDTH`, e no mínimo 16rem na tela). `clampChallenge` mantém tudo nos limites (avanço
  nunca acima do nível, barra dentro da tela).
- **Só o mestre** cria (botão `sports_score` na barra de ferramentas, abaixo das ferramentas: cria no meio da tela e abre
  a configuração, que aparece **acima** da barra), arrasta (alça à esquerda), redimensiona (borda direita, só a largura), marca o avanço (clique no
  losango marca até ele; no último aceso, desmarca só ele: `progressAfterClick`) e configura no painel da engrenagem
  (título — enviado no `change`, não por tecla —, nível com −/+, personagens, remover). Arrastar fica só nesta tela
  até soltar (um comando). Os jogadores só veem.
- Comandos `addChallenge`, `updateChallenge` (valor final, por campo), `removeChallenge`; no servidor, esquema em
  `command-schemas.ts` e regra "só o mestre" em `command-rules.ts` (até 20 por cena). A projeção do jogador leva as
  barras da cena dele sem filtro.

### Habilidades da mesa (`TableState.skills`, `core/models/skill.model.ts`, `state/skills.ts` + spec, `SkillList`)
- **Uma lista por mesa**, só o mestre edita (cria, renomeia, escreve, exclui); os jogadores abrem em só leitura (a
  projeção leva a lista inteira). Botão `military_tech` (`SKILL_ICON`) na barra de ferramentas, acima do de Desafios →
  janela `skills` ("Habilidades da mesa", busca, botão "Habilidade" do mestre).
- `Skill { id, name, level1, level2 }`, cada nível com `SkillText { effect, counter }` (Efeito e Contra Efeito, para
  Falha ou Falha Crítica). **Nome = uma palavra** (`skillName` tira os espaços; o servidor recusa com `regex(/^\S+$/)`),
  até `SKILL_NAME_MAX` = 40; textos até `SKILL_TEXT_MAX` = 4000; até `MAX_SKILLS` = 200 por mesa.
- **Modificadores** escritos no texto com `@` (`@+2`, `@-1`, `@x2`, `@/2`; também `−`, `×`, `*`, `÷`): sempre sobre o
  **Aspecto** a que a Habilidade está atribuída. `skillTextParts`/`skillModifiers` (`utils/skills.ts` + spec) os
  destacam em ouro no cartão. **Ainda não entram nas rolagens.**
- **Espaços nos Aspectos** (só personagem e NPC da mesa; nem guilda nem bestiário): dois "+" abaixo de cada Aspecto,
  guardados no próprio Aspecto (`ThemeTag.skills`, `[id | null, id | null]`, ausente = vazios). Para o jogador que edita
  a ficha, o primeiro abre com o Aspecto no **nível 3** e o segundo no **6** (`SKILL_SLOT_LEVELS`, `slotUnlocked`); os
  dois aceitam qualquer Habilidade. A **mesma nos dois espaços = Nível 2** (`aspectSkills`). Só o mestre troca ou tira
  uma Habilidade já escolhida e preenche espaços em qualquer nível. Baixar o nível do Aspecto não tira a Habilidade.
  O servidor confere a ficha do jogador com `skillSlotsChangeAllowed` (em `playerSheetChange`, `realtime/sheet-rules.ts`).
  Habilidade excluída some das fichas (o id fica, ignorado na leitura).
- **Lembrete na rolagem:** rolar (2d12, ação ou "Rolar") com um Aspecto que tem Habilidades mostra um cartão pequeno com
  o ícone e os nomes ("(Nível 2)" quando for o caso): no painel "Rolar" enquanto o Aspecto está ligado, e acima da
  barra de ações por `SKILL_REMINDER_MS` = 6 s ao usar uma ação (`session.skillReminder`). Só lembra; não muda nada.
- Comandos `addSkill`, `updateSkill { skillId, patch }`, `removeSkill { skillId }`; no servidor, esquemas em
  `command-schemas.ts` e "só o mestre" em `command-rules.ts`. Atribuir vai pela ficha (`setAspectSkill` → `updateSheet`).

### Atalhos da mesa (ignorados ao digitar)
`V` selecionar · `M` mover mapa · `R` régua · `P` ping · `D` desenhar · `F` névoa · `W` parede (névoa em modo linha) ·
`N` anotação · `E` efeitos especiais · `+`/`-` zoom · `1`–`0` ações · `\` modo imersivo · `Delete` remove os tokens selecionados (ou o
item no chão selecionado, ou a parede selecionada, no modo editar) · `Esc` cancela parede/fecha anotação/desarma efeito de ação/limpa seleção · `Enter` finaliza parede ·
**`Ctrl+Z`** desfaz a última ação do mapa · **`Ctrl+Y`/`Ctrl+Shift+Z`** refaz · **`Ctrl+C`/`Ctrl+V`** copia os tokens selecionados / cola sob o mouse · **`WASD`/setas** movem os tokens selecionados (nesse caso W/D não trocam de ferramenta) ·
**Shift + clique** soma/tira um token da seleção · arrastar no fundo (Selecionar) = caixa de seleção ·
**`PageUp`/`PageDown`** (mestre, isométrica) sobem/descem o token selecionado ou a camada em foco.
Botão do meio do mouse sempre move o mapa; roda do mouse = zoom no cursor.

---

## 8. Peças centrais da UX

### `FloatingWindow` (`shared/components/floating-window`)
Janela reutilizável usada no Worldbuild e na Mesa. Recursos: arrastar pela barra de título, redimensionar
(bordas direita, inferior e canto), **minimizar** (só a barra fica, estreita — largura do título + botões, até 22rem; o conteúdo é escondido, não destruído),
**maximizar** (duplo clique na barra), **fixar** (trava posição/tamanho), foco/z-index. Botões próprios do conteúdo
entram na barra de título pelo atributo `windowActions` (ex.: o "mostrar na transmissão" do Modo Streamer).
Usa `model()` para `geometry`, `maximized`, `minimized`, `pinned`. Limita-se ao elemento pai (`position: relative`).
No mobile (<768px), aberta ocupa a área inteira.

### `WindowManagerService` (`shared/services`)
Fornecido **por página** (`providers: [WindowManagerService]`). Uma janela por `id` de conteúdo; abrir de novo
foca/restaura. Abertura em cascata, tamanho por tipo. Padrão no template: `@for (win of windows.windows(); track win.id)`
com os pares `[x]`/`(xChange)` ligados a `windows.patch(win.id, {...})`.
Na mesa, janelas "Token" usam o id `token:<id da colocação>` e fecham sozinhas se o token sair do mapa.

### Layout da mesa (`game-table.html`) — camadas da página
0. `MapStage` ocupa a tela inteira.
1. Barras sobrepostas com `glass` (painel de couro): topo (cenas), esquerda (ferramentas + submenus), direita (painel 320px), baixo (ações).
2. Camada de janelas (`pointer-events-none`; janelas com `pointer-events-auto`) acima das barras.
3. Abas nas bordas para reabrir barras escondidas e, no modo imersivo (`session.immersive()`), o botão
   "Sair do modo imersivo" no canto superior direito (`toggleImmersive`: reabre todas de uma vez).
O `MapStage` recebe `insets` para enquadrar o mapa só na área livre entre as barras.

### Mapa (`map-stage` + `map-layers/`)
- `map-stage` é o **orquestrador**: vista (`Viewport` + matriz 2D/isométrica), zoom/pan, conversão tela↔mundo,
  pilha de camadas do mapa e roteamento do ponteiro conforme a ferramenta. Camadas só desenham e emitem eventos
  (`tokenDown`, `noteDown`, `dropDown`).
- Ordem no "mundo", de baixo para cima: **1** mapa · **2** grade · **3** desenhos · **4** notas · **4b** itens no chão · **5** névoa ·
  **6** tokens visíveis · **7** portas e paredes · **8** efeitos, régua e ping · **9** interface (popover, avisos — fora do mundo).
- Na ferramenta Selecionar, token ou anotação sob o cursor tem prioridade; o fundo desenha a caixa de seleção
  (o mapa se move com o botão do meio ou a ferramenta Mover).
- Mutações de cena passam pelo `TableSessionService` (`moveToken`, `updateToken`, `addWall`, `removeWall`,
  `addStroke`, `eraseStrokes`, `undo`/`redo`, `addNote`…), que as aplica como comandos de `state/` (`dispatch`),
  sempre com o debounce de persistência.
- Teclas que dependem da ferramenta/seleção (Enter, Esc, Delete, WASD/setas) chegam via `MapStage.handleKey`;
  soltar tecla e perder o foco via `handleKeyUp` / `stopKeyMove`.

---

## 9. Persistência (IndexedDB, banco `dicetag`, store `kv`)

| Chave | Conteúdo |
|---|---|
| `users` | `StoredUser[]` |
| `tables` | `GameTable[]` (todas; filtradas por `ownerId`) |
| `worlds:<userId>` | `World[]` (mundos do usuário; ausente = só o primeiro) |
| `worldbuild:<userId>` | `WorldItem[]` do primeiro mundo (`DEFAULT_WORLD_ID`; itens, NPCs do bestiário, raças…) |
| `worldbuild:<userId>:<worldId>` | `WorldItem[]` dos outros mundos |
| `table-state:<tableId>` | `TableState` (cenas com tokens/névoa/memória/paredes/portas/desenhos/anotações/itens no chão/camadas/vista, pastas de cenas, cena ativa, arquivos — com a ficha do personagem em `sheet`, as guildas em `guild` e os NPCs como referência ao bestiário —, tokens de NPC com ficha própria, volume mestre, chat, organização da Lore, itens criados na mesa por jogadores) |
| `blob:<id>` | `Blob` de imagem/mapa/áudio/imagem de token (via `LocalFileStore`; na mesa online, no servidor) |
| `desk:<userId>:<worldId>` | `OpenWindow[]`: janelas da mesa de trabalho do Worldbuild daquele mundo (posição, tamanho, estado) |
| `localStorage: dicetag.session` | id do usuário logado |
| `localStorage: dicetag.world.<userId>` | último mundo aberto pelo usuário |
| `localStorage: dicetag.serverWorld` | último mundo do servidor aberto |
| `localStorage: dicetag.sidebarCollapsed` | preferência da barra lateral |

O banco e as chaves do `localStorage` mantêm o prefixo `dicetag` (nome antigo do projeto) — assim como o prefixo
do hash das senhas — para não perder dados, sessões e contas já salvos. **Não renomear.**

**Armazenamento persistente:** `StorageService.requestPersistence()` chama `navigator.storage.persist()` (uma vez por
sessão) ao criar uma mesa ou um item do Worldbuild/Lore, para o navegador não apagar o IndexedDB quando falta espaço.
Não protege contra o usuário limpar os dados do site.

Para conectar um backend: o `StorageService` chave/valor e o `AuthService` local **não** são a interface de uma
API; serão trocados por repositórios por domínio fornecidos por injeção de dependência. Plano em `SPEC.md` §2.

---

## 10. Pendências e próximos passos sugeridos

As decisões para o back-end e o multiplayer estão no **`SPEC.md`**: sincronização por comandos e conflitos,
repositórios por domínio, servidor autoritativo (névoa, rolagens, permissões) e outras pendências. O que ficou
**guardado para depois** está no `SPEC.md` §6 (testes reais na máquina principal, destino das mesas e contas locais,
exportar a mesa do servidor, a ficha fora de `game-table`…).

- "Dar para" e compra passam uma unidade por vez; relações por nome livre (sem vínculo com fichas da mesa).
  Peso no inventário e trocar o mundo de uma mesa já criada foram **descartados** pelo dono do projeto.
- **Modo Streamer:** feito (ver "Modo Streamer" na seção da mesa online). Falta: as câmeras dos jogadores na visão do
  streamer (dependem da parte de vídeo do item 7) e testar com o OBS de verdade.
- **Fila das próximas features** (2026-11-30): `SPEC.md` §6.2 — Poder Final, avançar músicas, ficha sem envio por
  tecla, jogadores online, aviso "digitando", ficha de guilda, câmera e voz, Modo Streamer. Uma de cada vez, nessa ordem,
  cada uma na sua branch (já criadas). Da "câmera e voz", só a voz está feita (pelo servidor); a câmera espera a decisão
  sobre STUN/TURN. O Modo Streamer está feito (sem as câmeras dos jogadores).
- A lista de jogadores para o controle do NPC vem dos donos dos personagens (`session.players`), não dos membros da mesa.
- Efeitos não saem do token automaticamente. (Na mesa online, efeitos, pings, sons e chat já chegam a todos; na mesa
  local, só a própria tela os vê.)
- Persistir janelas abertas, visibilidade das barras e pincel por mesa.
- Imagens de token substituídas durante a sessão só liberam a URL antiga ao sair da mesa (`BlobUrlService`).
- Névoa: visão só por token; portas sem tranca nem permissão (qualquer papel abre/fecha).
- Paredes bloqueiam o movimento só pelo centro do token (o corpo do token pode encostar/sobrepor a parede).
- Ctrl+Z não cobre fichas, cenas, camadas nem remoções que apagam imagens; desfazer o "colar" de um token de NPC com
  imagens próprias deixa as cópias das imagens sem uso. **Ctrl+Z da ficha é prioridade** (o dono do projeto esperava
  que já existisse).
- **Terminar de ligar o front ao servidor:** a mesa online e o mundo dela já usam o servidor; contas e mesas locais
  continuam em paralelo. **Decidido: o modo local sai** (SPEC §6).
- Mundos: limite fixo de 2 por usuário — **vai passar a mais de 2** (decidido).
- Mural de notícias alimentado por API/CMS (`NewsService.posts`).
- Testes de componentes (hoje têm testes as funções puras de `utils/` e `state/`, as regras da ficha no modelo, a
  `FxLayer` e a fachada `TableSessionService`, num teste de integração). Com o OnPush, um teste de tela pegaria o
  componente que não atualiza.

---

## 11. Como trabalhar neste projeto (para o Claude Code)

1. Leia os arquivos envolvidos antes de editar; siga o padrão existente da feature.
2. Mudanças pequenas e focadas; não refatore o que não foi pedido.
3. Novos componentes: `features/<feature>/components/<nome>/<nome>.ts|.html`, standalone, Tailwind, comentários em PT-BR.
   Novas camadas do mapa: `features/game-table/components/map-layers/<nome>-layer/`.
4. Reaproveite `FloatingWindow`, `WindowManagerService`, `EmptyState`, `AutoFocus`, `ColorPicker`, `TagEditor`,
   `RichTextEditor`, `TokenEditor`, `LevelPips`, tokens, `.glass` e os utilitários `sheet-*`.
5. Valide com `npm run build` e `npx ng test --watch=false` ao final; corrija erros e avisos introduzidos.
6. Atualize este `CLAUDE.md` (e o `README.md`) quando mudar arquitetura, regras ou convenções.

### Busca de código
Para encontrar código, use a ferramenta de busca do semble antes de abrir arquivos.
Só leia um arquivo inteiro se a busca não trouxer o que você precisa.
