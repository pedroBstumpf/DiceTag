# Fichas (personagem, NPC, guilda), automações e Habilidades

Regras detalhadas, tiradas do `CLAUDE.md` (que tem o índice). Leia quando a tarefa tocar neste assunto e
atualize aqui quando a regra mudar.

## Ficha de personagem (`CharacterSheetView`, `TableEntry.sheet`)
- Personagens jogadores (`character`) e NPCs (ver "Ficha de NPC"). Dados em `CharacterSheet { race, subrace, size?, age?, labels,
  relations, themes, inventory, notes, eiros, storyPoints? }`, lidos sempre por `session.sheetOf(entry)` (preenche padrões: **3 temas** e as **páginas fixas** das anotações) e
  gravados por `updateSheet(entryId, patch)`, que manda só os campos alterados (comando `patchSheet`, `state/sheets.ts`;
  quem aplica junta com a ficha atual). **Listas com `id` vão por item** (`core/utils/sheet-lists.ts` + spec): o serviço
  compara a lista da tela com a ficha atual (`splitListFields`) e manda em `patchSheet.lists` só os itens novos, os
  campos alterados de cada item, os removidos e a ordem final (só se mudou). Listas por item: `SHEET_LISTS` (relações,
  temas — e, dentro deles, Aspectos e Defeitos —, estudos, inventário, anotações) e `GUILD_LISTS` (as mesmas da guilda,
  pesquisas no lugar dos estudos, e a hierarquia com os cards de cada cargo). Duas pessoas em itens diferentes, ou em
  campos diferentes do mesmo item, não se apagam; mesmo campo do mesmo item: vale o último. Itens fora da `order` (de
  outra pessoa) ficam no fim; aplicar a mesma diferença duas vezes dá o mesmo resultado. Rótulos (texto sem id) e
  barras continuam inteiros; o campo inteiro em `patch` continua aceito. NPC-referência grava no bestiário; token de
  NPC antigo, ainda sem cópia própria, recebe a primeira cópia inteira (`updatePlacement`). No servidor, as listas por
  item são juntadas à ficha gravada e conferidas pelo esquema estrito do campo (`realtime/sheet-lists.ts`), e o patch do
  jogador passa pelas mesmas regras da ficha inteira (`playerSheetPatch` em `realtime/sheet-rules.ts`); o mestre e quem
  enviou recebem os valores finais. A rolagem grava só os Aspectos e estudos que mudaram (`patchSheet`/`patchGuild` com `lists`).
- **Desfazer e refazer na ficha** (Ctrl+Z / Ctrl+Y ou Ctrl+Shift+Z; `core/utils/sheet-history.ts` + spec, pilhas no
  `SheetStore`): vale na ficha de personagem, de NPC (mesa, token e bestiário do Worldbuild) e de guilda. Clicar em
  qualquer ponto da ficha a deixa com o foco (host `tabindex="-1"`); a tecla para nela e não chega ao mapa
  (`shared/utils/undo-keys.ts`). Cada alteração vira um **passo** com os valores de antes e de depois só dos campos que
  mudaram, guardado por quem grava (`recordSheetChange`, antes de aplicar): campos da ficha (`updateSheet`), barras e
  etiquetas (`updateStatus`), nome (`renameSheet`), campos da guilda (`updateGuild`) e membros (`setGuildMembers`).
  Desfazer grava os valores de antes **por cima da ficha atual, por item** (as mesmas listas de `SHEET_LISTS`/
  `GUILD_LISTS`, mais barras e etiquetas): o que outra pessoa mudou depois (outro item ou outro campo do mesmo item)
  fica; passa pelo caminho de sempre (na mesa online, pelas regras do servidor). Pilhas por ficha e por pessoa, só na
  sessão (`SHEET_UNDO_LIMIT` = 100); alteração nova apaga o refazer. Digitar no mesmo campo, ou clicar seguido no mesmo
  nível, vira um passo só (`stepKey`, a menos de `SHEET_UNDO_MERGE_MS` = 1 s); criar, apagar e reordenar itens são
  sempre passos próprios. Escolher a raça (ficha + barras) volta num passo só (`sheetGesture`). Num campo de texto, a
  tecla tira o foco antes (o texto digitado é gravado e vira passo), desfaz depois da tela atualizar e devolve o foco.
  O editor rico (anotações, Tiptap) tem o desfazer próprio. **Fora do Ctrl+Z da ficha** (`withoutSheetHistory`):
  resultado de rolagem (treino de estudos, Espírito gasto), compras e transferências, troca de imagem e remoções que
  apagam imagens (item do inventário com imagem própria, card de imagem da hierarquia) e as automações (Ações).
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
    **Pontos de Estória** (só personagem, abaixo da imagem): dois losangos grandes, preenchidos ou não
    (`CharacterSheet.storyPoints`, 0 a `SHEET_STORY_POINTS` = 2; ausente = 0; o servidor só aceita inteiros nesse
    intervalo). Clicar num losango vazio preenche até ele; num preenchido, esvazia a partir dele (o patch leva o valor
    final). Ainda não mudam regras (só ficam na ficha).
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
    (`CharacterStudy { text, sa, sn, tagId? }`; etiqueta sem cor). Ganho de SA: `studyGain` (só 2d12: 12+ → 1 SA,
    sucesso crítico → 2, **falha crítica → −1**, SA nunca abaixo de 0). Regras em `utils/studies.ts` (+ spec), as
    mesmas no servidor (`rolls.ts`):
    - **Ligado** (`tagId` = id de um Aspecto ou Defeito da ficha; o nome do estudo sugere os da ficha com
      `mat-autocomplete`, e digitar exatamente o nome de um livre liga ao sair do campo; um já ligado a outro estudo não
      aparece): usar a tag numa rolagem (painel "Rolar" ou ação, via `attributes`) já treina; **SN = |nível| × 6**
      (`studyGoal`, calculado, ninguém edita). Ao completar (`trainSheetStudies`, em laço): o Aspecto sobe 1 (até 6;
      no 6 não treina mais: "nível máximo"), o Defeito perde 1 de ônus (−2 → −1; −1 completo: o Defeito sai e o card
      fica vazio); a **sobra de SA continua**. Não aparece para marcar na rolagem (`studyTagsOf` o tira); a coluna Temas
      da janela de rolagem mostra o ícone `school` na tag treinada (`trainedTagIdsOf`). Tag apagada: o estudo volta a
      ser livre. Ligar/desligar é do jogador (só muda `tagId`/`text`).
    - **Livre (Aspecto novo):** SN só o mestre edita; marcado na rolagem; ao completar, o Aspecto nasce no nível 1 no
      **tema da mesma posição** (estudo 1 → tema 1…) e o estudo passa a treiná-lo (SN 6, com a sobra). Tema com
      `SHEET_MAX_THEME_TAGS` (30) Aspectos: não cria e avisa.
    - `session.trainStudies` grava temas e estudos, avisa no chat (`studyEventsText`: "⭐ Lâmina subiu para o nível
      3!", "⭐ Defeito Raiva diminuiu para −1!", "⭐ Defeito Raiva superado!", "⭐ Novo Aspecto: Fogo (nível 1)!") e
      devolve as linhas (`levelUps`) para a notificação de quem rolou. Guilda (pesquisas): como antes, só o aviso
      "⭐ … subiu de nível!" (`trainStudy`).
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
  `track` pelo id para recriar o editor ao trocar de página. Aceita **imagens** (botão, colar ou arrastar; arquivos da
  mesa, `uploadNoteImage`; regra em `worldbuild.md`, "Imagens no texto rico"). Até `MAX_NOTE_PAGES` (100) páginas.
  **Documento pego do mapa** (ver `mesa-de-jogo.md`, "Documentos no mapa") entra como página nova no fim, com o nome
  e uma cópia do texto e das imagens do documento.
- **Aba Automações** (antes "Habilidades"; renomeada para não confundir com as Habilidades da mesa): as automações do
  personagem (`automationsOf`), criadas por ele ou pelo mestre; "Usar" rola como a barra de ações (`onActionUsed`).
- **Tags na rolagem:** na configuração de uma ação de personagem, o jogador liga tags e defeitos dos temas
  (`RollConfig.attributes` = ids das tags). O **nível atual** é lido na hora (`tagLevelsOf` → `effectiveModifier`),
  então subir a tag na ficha atualiza todas as ações que a usam. Fórmulas exibidas usam `session.formulaOf(action)`.
  Tag apagada vale 0; trocar o dono da ação limpa as tags ligadas.
- **Aspectos mágicos** (`ThemeTag.magic`, só tags, não defeitos; botão `auto_awesome` em cada tag do tema na ficha):
  somam o nível ao modificador como os demais. Uma rolagem de 2d12 com **algum** Aspecto mágico ligado gasta um
  **Custo** único da barra **Espírito** (`MANA_BAR` = `status-spirit`), escolhido por quem rola entre 1 e o
  **modificador total** da rolagem (2d12+7 → de 1 a 7; modificador ≤ 0 → 1); o efeito do Custo é narrativo. Não há mais
  gasto por Aspecto (o antigo Poder, `RollConfig.powers`, é obsoleto e ignorado; o esquema do servidor ainda o aceita
  para ações salvas antigas). Na ação, o Custo fica salvo em `RollConfig.spirit` (ausente = 1; limitado na hora ao
  modificador atual) e é editado na `EntryWindow`; no "Rolar", é o campo Custo da base da janela.
  Regras puras em `utils/dice.ts` (`usesMagic`, `maxSpirit`, `clampSpirit`; `manaCost` = Custo limitado, 0 sem Aspecto
  mágico ou no 3d6) + spec. O servidor recalcula o modificador e limita o Custo (`performRoll`). Na sessão:
  `manaCostOf`, `manaOf`, `manaShortfall` e `spendMana` (via `updateStatus`; nunca abaixo de 0). **Sem Espírito suficiente, não rola**:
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
  **+ o dos itens** (`powerBase`), e só então ajustado pelo resultado. Os itens entram **sempre**, mesmo fora do total
  da rolagem ("Somar itens ao total" decide só o total dos dados). Ajuste da soma
  (`powerModifier`): falha crítica → negativo, nunca abaixo de −2 (`MIN_CRITICAL_FAILURE_POWER`) · falha → 1 (mesmo
  com itens) · sucesso parcial → metade, arredondada para cima · sucesso → igual · sucesso crítico → dobro (da soma com
  os itens). **Soma 0** (personagem + itens): valor fixo por resultado, −2 · 0 · 1 · 2 · 4 (`ZERO_MODIFIER_POWER`).
  Calculado na exibição
  (`finalPower`, `utils/dice.ts` + spec) a partir do que o `RollResult` já guarda: não é gravado, vale para rolagens
  antigas e não muda o servidor.

## Ficha de NPC (mesma `CharacterSheetView`, `isNpc`)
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

## Ficha de guilda (`GuildSheetView`, `TableEntry.guild`, modelo próprio) — `core/models/guild.model.ts` + spec
- **Terceiro tipo de ficha** (`kind: 'guild'`), com modelo próprio (`GuildSheet`) e comandos próprios: `patchGuild`
  (por campo, `null` apaga; `state/guilds.ts`) e `setGuildMembers` (valor final). Painel direito, aba Fichas, seção
  **Guildas**: só o mestre cria ("+") e exclui; o jogador vê só as de que é membro (sem nenhuma, a seção some).
  Não vai ao mapa (sem token; itens dela não são largados no chão) e não tem ações (barra de baixo vazia com ela agindo).
- **Membros** (`TableEntry.memberUserIds`, só o mestre; caixas no topo da aba Ficha com `session.players`): veem,
  editam e rolam pela guilda (`isGuildMember`; `canEdit` da guilda = mestre ou membro; sem sala, nos testes, qualquer um).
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
- **Excluir** a guilda apaga a imagem, as do inventário e as dos cards de imagem (`guildBlobIds`). Ctrl+Z / Ctrl+Y valem na guilda como na ficha (ver "Desfazer e
  refazer na ficha").

## Ações automatizadas (automações)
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
  A barra de baixo são as **Quickbars** da conta (ver `mesa-de-jogo.md`): as ações entram nela arrastadas (aba
  Ações ou aba Automações da ficha); o "Agindo" não troca mais a barra, só decide de quem são as tags. Espaço vazio
  (só mestre) cria uma ação de quem age já posta naquele espaço; o jogador cria as dele na aba Automações da ficha.
- **Rolagem básica** ("Rolar", à direita da barra de baixo, mestre e jogador; `QuickRoll` num overlay do CDK): 2d12 ou
  3d6 + modificador escolhido na hora, **não salvo**. No 2d12 (o 3d6 usa só o modificador fixo) soma tags/defeitos dos temas, etiquetas dos itens equipados (só com "Somar itens ao total") e etiquetas de status da ficha de
  quem age (`actorSheetId`); cada etiqueta (de status ou de item) vira bônus ou penalidade (clique: + → − → fora; sem nível vale 1), regra
  pura em `quickModifier` (`utils/dice.ts`). `session.quickRoll` grava no chat ("Rolagem", ícone `casino`).
  **Janela em colunas:** no topo, o dado e o modificador; no meio, uma coluna por assunto, nesta ordem: Temas (tags e
  defeitos), Itens (todos os equipados; no pé, "Somar itens ao total"), Etiquetas (as
  condições), **Rótulos de Cena** (os da cena aberta, iguais para todos; não aparecem na rolagem da guilda) e Estudos
  e Treinos. Os Rótulos de Cena valem o nível e alternam como as Etiquetas (clique: soma → subtrai → fora; `cycleSign`)
  e vão ao servidor dentro do número do modificador, como as etiquetas de status. Coluna vazia não aparece e cada uma rola por dentro; a largura acompanha o número de
  colunas (`columnCount`), empilhadas no celular, duas a partir de `sm` e todas lado a lado a partir de `lg` (com
  cinco colunas, três no `lg` e as cinco no `xl`). Na base,
  o **Custo** de Espírito (sempre no lugar, desativado até ligar um Aspecto mágico), o lembrete de Habilidades, a
  fórmula e o botão Rolar.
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

## Habilidades da mesa (`TableState.skills`, `core/models/skill.model.ts`, `state/skills.ts` + spec, `SkillList`)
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
  dois aceitam qualquer Habilidade. Espaço vazio = só o botão "+" (sem texto; o nível que o libera fica na dica);
  escolhido, o espaço mostra o nome da Habilidade. A **mesma nos dois espaços = Nível 2** (`aspectSkills`). Só o mestre troca ou tira
  uma Habilidade já escolhida e preenche espaços em qualquer nível. Baixar o nível do Aspecto não tira a Habilidade.
  O servidor confere a ficha do jogador com `skillSlotsChangeAllowed` (em `playerSheetChange`, `realtime/sheet-rules.ts`).
  Habilidade excluída some das fichas (o id fica, ignorado na leitura).
- **Lembrete na rolagem:** rolar (2d12, ação ou "Rolar") com um Aspecto que tem Habilidades mostra um cartão pequeno com
  o ícone e os nomes ("(Nível 2)" quando for o caso): no painel "Rolar" enquanto o Aspecto está ligado, e acima da
  barra de ações por `SKILL_REMINDER_MS` = 6 s ao usar uma ação (`session.skillReminder`). Só lembra; não muda nada.
- Comandos `addSkill`, `updateSkill { skillId, patch }`, `removeSkill { skillId }`; no servidor, esquemas em
  `command-schemas.ts` e "só o mestre" em `command-rules.ts`. Atribuir vai pela ficha (`setAspectSkill` → `updateSheet`).
