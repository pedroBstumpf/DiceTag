# Mesa de jogo: cenas, mapa, tokens, névoa, sons, efeitos

Regras detalhadas, tiradas do `CLAUDE.md` (que tem o índice). Leia quando a tarefa tocar neste assunto e
atualize aqui quando a regra mudar.

## Mesa de jogo (`TableSessionService`, um por mesa aberta)
- **Cenas:** nome, mapa opcional (`blobId`), `gridSize` (20–300px, padrão 70), `showGrid`, `tokens`, `fog`,
  `walls`, `drawings`, `notes`. Uma cena ativa. Cena sem mapa = "papel quadriculado" de 2100×1400.
  Excluir a cena apaga os Blobs do mapa e das camadas.
- **Pastas de cenas** (`TableState.sceneFolders`, `Scene.folderId`; só o mestre organiza): na barra superior, cada
  pasta é um botão que abre a lista das cenas dela (a cena aberta aparece como "Pasta › Cena"); cenas fora de
  pastas são abas. Excluir a pasta mantém as cenas (saem da pasta). Renomear cena de pasta: campo no botão da pasta.

## Vista isométrica e andares
- `Scene.isometric` (mestre, botão na barra superior): a vista vira `matrix(...)` = escala × `isoMatrix()` (gira 45° e
  achata, `ISO_SQUASH`) — puro em `utils/projection.ts`. **Toda conversão tela↔mundo usa `project`/`unproject`**
  e deslocamentos do mouse usam `screenDelta` (inversa da matriz); nunca dividir só pelo zoom. WASD move na
  direção da **tela**. Trocar a vista anima e reenquadra (`projectedBounds`).
- Elementos "de pé" (tokens, marcadores, botões de porta, efeitos cura/fumaça/teleporte) recebem
  `uprightMatrix` = inversa da vista × leve achatamento (`TOKEN_TILT`). Rótulos de texto (régua) ficam fora do mundo.
- **Andares** (antes chamados de "camadas"; no código continuam `level`: `Scene.levels`, acima do térreo; térreo =
  `blobId` da cena; máx. `MAX_MAP_LEVELS` = 5; tokens com `TokenPlacement.level`): controlados pelo mestre na seção
  "Andares" do painel "Camadas" da barra de ferramentas (só na isométrica). Andar novo se chama "Andar N".
  Imagens dos andares são esticadas ao tamanho do térreo. Andar **sem imagem = ar**: mostra o de baixo.
- **Quem vê o quê:** `Scene.playerLevel` (persistido, o "olho") = andar dos jogadores; o mestre olha qualquer
  um (`currentLevel`, sessão; ao abrir a cena começa no dos jogadores). Excluir andar desce os tokens dele.
- **Desenho (map-stage):** todos os andares são "mundos" empilhados com a mesma vista; o andar em foco fica
  parado e recebe ferramentas/névoa/desenhos/notas; os de baixo descem `LEVEL_GAP_SQUARES` por nível e escurecem.
  Acima: andares **com mapa** mostram só o contorno do logo acima (sem tokens, para não confundir) e somem na 2D;
  andares **sem mapa ("ar")** mostram os tokens voando neles (na 2D, sobre o mapa). Tokens de andares acima
  projetam **sombra** no "chão" sólido mais próximo abaixo. Transições só durante a troca (`animating`), para pan/zoom seguirem leves.
- Névoa e anotações são da cena (desenhadas no andar em foco); a visão usa os tokens do andar em foco.
  **Desenhos têm andar** (`Stroke.level`, ausente = térreo): `addStroke` grava o andar em foco e só os dele aparecem.
- **Paredes e portas são de cada andar** (`Wall.level`, ausente = térreo): `session.walls()` traz só as do andar em
  foco (computed com igualdade por itens), `addWall` grava no andar em foco e só elas bloqueiam a visão. Excluir
  um andar apaga as paredes dele e desce as de cima. Delete só remove a parede selecionada se ela for do andar em foco.
- Atalhos (mestre, isométrica): **PageUp/PageDown** sobem/descem o token selecionado (a vista acompanha) ou, sem
  seleção, o andar em foco.

## Camadas: Mapa, Tokens e Mestre
- Cada andar tem três **camadas** (`SceneLayer` = `'map' | 'tokens' | 'gm'`, `SCENE_LAYERS`/`SCENE_LAYER_META`).
  Ganham camada só **tokens, itens no chão e desenhos** (`layer?: StoredLayer` em `TokenPlacement`, `DroppedItem` e
  `Stroke`; **sem campo = Tokens**, então dados antigos abrem iguais e voltar para Tokens remove o campo). Funções puras
  em `state/layers.ts` + spec: `layerOf`, `withLayer`, `byLayer` e os comandos `setTokenLayer`/`setDropLayer` (valor
  final; inversos em `undo.ts`, com Ctrl+Z).
- **Mapa:** objetos fixos no mapa, abaixo de tudo. **Tokens:** onde se joga. **Mestre:** secreta, só o mestre vê
  (o servidor nem envia ao jogador: tokens, fichas de NPC, itens e desenhos dela ficam de fora da projeção, e ela não
  dá visão — `visionSourcesOf` a ignora).
- **Camada de trabalho:** o mestre escolhe no painel "Camadas" (botão `layers` da barra de ferramentas, também em 2D;
  selo com o ícone da camada quando não é Tokens) — `session.activeLayer`/`setActiveLayer` (só na sessão; trocar limpa
  a seleção). O jogador fica sempre em Tokens (`workLayer`). O que o mestre coloca, cola, larga ou desenha entra na
  camada de trabalho, e **só ela responde ao clique** (seleção, caixa, borracha, menu); as outras são só exibição.
- **Ordem de desenho no andar em foco** (`map-stage.html`, dois `ng-template` por camada): grade → camada Mapa
  (desenhos, itens, tokens) → anotações → desenhos e itens da camada Tokens → névoa → tokens da camada Tokens →
  portas, paredes, som, efeitos → camada Mestre (translúcida, `opacity-60`, só para o mestre) → régua e pings.
- **Mover para camada** (mestre): no botão direito do token e do item no chão (`TokenMenu`, submenu com ✓ na atual)
  e no painel, para o objeto selecionado. O objeto sai da seleção.
- **Jogador** (servidor, `command-rules.ts`): só mexe no que está na camada Tokens (`canEditPlacement`, pegar item,
  borracha); não muda a camada de nada, e o que ele larga do inventário vai sempre para Tokens, no andar dele.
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
  `state/inventory.ts`, como `transferItem` e `pickUpDrop`: imagem duplicada enquanto sobra unidade). Alinha ao centro do quadrado com a grade visível; vai para o
  andar em foco e a camada de trabalho. Camada `drops-layer` (losango com imagem e "×N", borda na cor `color` — padrão `DROP_COLOR` —, lado
  `size` em quadrados — padrão `DROP_SIZE` = 0,8; Selecionar). **Mouse em cima** amplia o item até ~180 px na tela
  (`hoverScale` em `utils/drop-hover.ts` + spec, no mínimo 1,5×; só `transform`), por cima das outras peças; volta ao
  apertar o botão (arrastar) e não vale no selecionado com a alça do mestre. **Clique** seleciona (`session.selectedDropId`,
  exclusivo com a seleção de tokens: `selectDrop` limpa os tokens e `selectToken` limpa o item); o mestre arrasta,
  usa a **alça** (passos de 0,5, como os tokens) e **Delete** tira do mapa; Esc desmarca. **Duplo clique** abre a
  janela `DropWindow` (`drop:<id>`, fecha sozinha quando o item sai do mapa): cartão só leitura, cor da borda
  (`ColorPicker`, mestre) e **"Pegar com"** (`pickupCandidates`:
  personagens — mestre: todos; jogador: os dele — e tokens de NPC que a conta edita, na cena ativa; quem age primeiro,
  depois os mais próximos). `pickUpDrop` leva a **pilha inteira** (`addOne` com `count`) e a imagem; exige editar a ficha
  e ver o item. Mestre (`canManageDrops`): arrasta, muda a quantidade e "Tirar do mapa" (apaga a imagem). Jogador com
  névoa só vê os que algum token enxerga agora (`visibleDropsFor`). Excluir cena/mesa apaga as imagens; excluir andar
  desce os itens dele.
- **Documentos no mapa** (`DroppedItem.kind: 'document'`, `item.itemId` = id do documento no mundo; `isDocumentDrop` em
  `state/drops.ts`): o **mestre** arrasta um documento do explorador da aba Lore até o mapa (`dropItem` reconhece o tipo
  do item do mundo). No mapa é um item no chão como os outros (cor, tamanho, camada, ordem, copiar/colar, Delete), sem
  quantidade, mas desenhado como **token retangular em formato de página** (largura = 3/4 da altura, `PAGE_RATIO` em
  `drops-layer`; o `size` vale para a altura) com a **imagem do documento** (`WorldItem.blobId`, escolhida ao lado do
  título no editor do documento; sem imagem, o ícone `description`). A imagem vem do documento, não do item no chão:
  trocá-la na Lore troca o token. **Duplo clique** abre a janela `DropDocumentWindow` (tipo
  `drop-document`, id `drop:<id>`): o texto do documento, **só leitura para o jogador** — mesmo em pasta não revelada:
  estar à vista no mapa basta (o servidor manda o texto e a imagem em `projectLore` só enquanto o jogador vê o
  documento) — e
  editável para o mestre (é o documento da Lore). Embaixo, **"Pegar com"**: só **personagens** (`canHoldDocument`; NPC e
  guilda não pegam), os da conta (mestre: todos), quem age primeiro e depois os mais próximos. Pegar
  (`session.pickUpDocument`): as imagens do texto são copiadas para a mesa (`files.copy` + `replaceRichTextBlobIds`) e
  o comando **`pickUpDocument { dropId, sheetId, page }`** (`state/documents.ts` + spec) põe a página (id novo, nome do
  documento, texto) no fim das Anotações do personagem e tira o documento do mapa; o original fica na Lore. Recusa
  caderno cheio (`MAX_NOTE_PAGES`) e página repetida. `pickUpDrop` nunca leva um documento ao inventário. Servidor
  (`command-rules.ts`): personagem que a conta edita; jogador só na camada Tokens e com o documento à vista (`dropInView`),
  como os itens; a página chega limpa pelo esquema (`notePage`). Sem Ctrl+Z (como pegar item).
- **Grade:** escondida (menu da cena: "Remover grade") = tokens e paredes se movem livres; visível = alinham (Shift = livre).
  Não há botão nem atalho de grade na barra de ferramentas.
- **Papel (`role`)**: vem da conta (dono = mestre, convite = jogador) e o servidor confere cada comando (sem sala, nos
  testes, `session.setRole` escolhe).
  As regras de acesso às fichas usam o papel + a conta (`canEdit`, `canOpen`…; ver "Ficha de NPC").
- **O que o jogador não vê/faz:** ferramenta **Névoa** (`ToolDef.gmOnly`, `toolAllowed`; sem atalhos F/W; trocar para
  jogador sai dela), **cenas** da barra superior (fica só voltar, título da mesa e os botões de painel, imersivo e tela
  cheia), abas **Sons** e **Ações** do painel direito, **mover/redimensionar/remover tokens** que não pode editar
  (`canEdit`: NPC só com controle; `MapStage.canMoveToken`, sem alça) e **criar ações pela barra de baixo** (cria na
  aba Automações da própria ficha).
- Estado de sessão **não persistido**: ferramenta ativa, papel, visibilidade das barras, janelas abertas,
  tokens selecionados, pincel, modo de parede, sons tocando, pilhas de desfazer/refazer, efeitos na tela, tokens copiados (Ctrl+C).

## Chat (`TableState.chat`)
- `ChatMessage { author, role, userId, at, text? | roll? }`; guarda as últimas `MAX_CHAT_MESSAGES` (300).
- Texto em nome da conta ("Mestre" no papel de mestre); rolagens em nome do personagem/NPC que agiu.
- Aba à esquerda de Fichas, aberta por padrão; ponto dourado quando chega mensagem com outra aba aberta.
  Enter envia, Shift+Enter quebra linha; o mestre pode limpar o chat.
- **Mensagem privada** (só na mesa online; regra em `docs/regras/mesa-online.md`): `ChatMessage.to`/`toName`. Acima do
  campo, "Para" escolhe Todos ou uma pessoa que está na mesa; a privada aparece com fundo de pergaminho (amarelado),
  cadeado e "em particular para …".

## Efeitos especiais (ferramenta `fx`, tecla E)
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
  200ms) é lido pelo `computed` que o template usa: lê-lo só na expressão `track` do `@for` não redesenha no zoneless. O menu lista os fixos do andar em foco; remove quem lançou e o mestre
  (`canRemoveFixedFx`). Excluir o andar apaga os efeitos dele.
- Animações genéricas `@keyframes fx-*` em `tailwind.css`, parametrizadas por variáveis CSS (`--dx/--dy`,
  `--s0/--s1`, `--o0`, `--rot`, `--sy`). **Todas começam invisíveis** (partes com atraso usam fill-mode `both`).
  `opacity` é da animação: translucidez fixa vai em `fill-opacity`/`stroke-opacity`.
- Giro/escala em SVG usam `transform-box: fill-box`; para girar em torno da origem, o grupo tem um círculo
  invisível centrado (caixa simétrica). Brilho com filtro `userSpaceOnUse` (linhas retas têm caixa de altura zero).
- Para conferir o visual, gere capturas congelando a animação: `fxCss(part, offsetMs, paused)` adianta/pausa
  cada parte (página HTML estática + Chrome headless `--screenshot`).

## Sons (mixer — `SoundMixerService`)
- Um `HTMLAudioElement` por som, independente de janelas (sons não abrem janela). Ao sair da mesa, tudo para.
- **Só com a aba à mostra** (`SoundMixerService.audible`, vale para a música e para o som ambiente; a voz não muda):
  aba escondida (`document.visibilityState`: outra aba, navegador minimizado) = áudios com `muted`, **sem parar** (a
  música segue no mesmo ponto que a dos outros); na volta, as faixas que o navegador pausou recomeçam no ponto certo.
  Exceção: a aba do mestre com a **visão do streamer aberta** no mesmo navegador (o áudio da transmissão sai dela)
  segue tocando — a visão do streamer se anuncia pelo canal do `ShowcaseMirror` (`streamer`/`who`; `streamerOpen`).
- Volume efetivo = `volume` da faixa (padrão 0.8) × volume mestre (`TableState.soundMaster`, padrão 1).
  `volume`, `loop` (padrão `true`) e o mestre são persistidos; tocando/pausado não.
- Envio de vários arquivos `audio/*` (ou extensão de áudio) pelo botão ou arrastando para a aba Sons.
- **Avançar e voltar:** barra de posição em cada faixa carregada (tempo atual e duração, `formatTrackTime`), com a
  posição em `SoundMixerService.progress` (no máximo uma mudança por segundo de faixa). Arrastar só mostra o ponto;
  soltar (ou as setas do teclado) chama `seek`, limitado por `clampSeek` (`utils/sound.ts` + spec). A barra aparece enquanto a faixa toca, e soltar envia
  `setSoundPlaying` com `offset` (ms); o servidor carimba `startedAt` = agora − `offset` e todas as máquinas pulam.
- **Pastas** (`TableState.soundFolders`: `{ id, name, parentId? }`; `TableEntry.folderId`; só o mestre): a aba vira uma
  árvore como o explorador da Lore (`soundTreeRows`, `utils/sound-tree.ts` + spec): pastas primeiro, depois sons, por
  nome; aberta/fechada só na sessão. Criar (raiz ou subpasta), renomear (duplo clique ou menu), mover para a raiz,
  excluir (o conteúdo sobe para a pasta de cima). Arrastar o nome de um som ou pasta sobre uma pasta move para ela; na
  área vazia, para a raiz (tipo de arraste próprio, `application/x-dicetag-sound-tree`; o do som continua levando-o à
  Quickbar). Arquivos soltos sobre uma pasta entram nela. Som com pasta que não existe aparece na raiz. Comandos em
  `state/sound-folders.ts` (+ spec); `moveSoundFolder` recusa ciclos.

## Som ambiente (ferramenta "Som ambiente", tecla `O`, só o mestre)
- `Scene.soundZones: SoundZone { id, cx, cy, r, entryId, level? }`: círculo no mapa ligado a um som da mesa. Comandos
  `addSoundZone`/`updateSoundZone` (substitui a área inteira)/`removeSoundZone` em `state/sound-zones.ts` (+ spec), com
  Ctrl+Z (`inverseOf`). Excluir o som (`removeEntry`) apaga as áreas dele em todas as cenas.
- **Volume** (`utils/sound-zones.ts` + spec): `zoneGain` = `1 − distância/raio` (1 no centro, 0 na borda e fora);
  `zoneVolumes` dá o maior ganho de cada som entre as áreas e os **ouvintes** do mesmo andar, arredondado a 2 casas.
  Volume final = ganho × volume da faixa × volume mestre × volume local.
- **Ouvintes** (`session.ambientListeners`): o jogador, pelos tokens que pode editar (personagem dele, NPC liberado); o
  mestre, pelos tokens selecionados (sem seleção, não ouve as áreas). Visão do streamer: muda.
- **Reprodução** (`AmbientSoundService`, fornecido e criado na página da mesa): um áudio por som usado em áreas,
  separado do mixer (o mesmo som pode tocar na aba Sons e numa área), sempre em repetição; o volume desliza em 300 ms
  e, em zero, a faixa pausa. Não passa pelo servidor nem pela lista `playing` e não aparece como "tocando" na aba Sons.
- **Mapa** (`map-layers/sound-zones-layer`, só o mestre e só com a ferramenta ligada): círculo em ouro translúcido,
  mais forte no centro, com o ponto do centro e o nome do som. Arrastar no mapa desenha (raio mínimo de meio quadrado;
  clique sem arrastar não cria); clicar no **centro ou na borda** de uma área seleciona e arrasta (por isso dá para
  desenhar uma área dentro de outra); a alça da borda da selecionada muda o raio; `Delete` exclui, `Esc` desmarca. O
  comando vai ao soltar (um passo de Ctrl+Z). Submenu (`sound-zone-menu`): som das próximas áreas (agrupado pelas
  pastas) e, com uma área selecionada, trocar o som dela, raio em metros e excluir.

## Tokens — regra de vínculo (único lugar: `resolveToken` / `splitTokenPatch` em `state/tokens.ts`)
- `TableEntry.token` (ficha): `blobId`, `size` (0.5–6 quadrados; `TOKEN_SIZES` vai até 6 para criaturas enormes), `vision { enabled, range (m) }`, `speed?`, `bars`, `tags`
  (`TokenTag.level` opcional, ex.: Exaustão 2). Cores de barras/etiquetas: paleta `TOKEN_COLORS` ou cor livre.
  Padrão (`defaultToken`): tamanho 3 (`DEFAULT_TOKEN_SIZE`; fichas que já existiam mantêm o seu), visão 18 m (ligada para personagem, desligada para NPC).
- `Scene.tokens: TokenPlacement { id, entryId, x, y (centro), size?, vision?, bars?, tags?, locked?, flipX?, flipY?, rotation? }`.
  A ordem da lista é a ordem de desenho (o último fica por cima).
- **Personagem:** vinculado — tamanho, visão, barras e etiquetas vêm da ficha; alterar qualquer token altera a ficha e todos.
- **NPC:** ao ser colocado, copia tamanho, **visão**, barras, etiquetas **e a ficha** para a própria colocação (cada goblin
  tem seu PV, sua visão, seus temas e seu inventário — ver "Ficha de NPC"). Ligar a visão de um goblin não liga a dos
  outros. Tokens antigos sem `vision` usam a do NPC até a primeira alteração. "Usar como padrão do NPC" grava a visão também.
- Imagem e velocidade vêm **sempre da ficha** (inclusive para NPC).
- **Ficha x token:** clicar na ficha no painel abre só a ficha. Colocar no mapa **só arrastando** a ficha
  do painel. **Duplo clique** (`GameTablePage.openToken`): quem pode editar o token (`canEdit`, personagem ou NPC) abre a
  janela "Token" (imagem, tamanho, visão, barras, etiquetas; "Abrir ficha" leva à ficha); quem não pode (jogador × NPC que
  não controla) abre a ficha do token só se liberada. Na janela "Token", "Usar como padrão do NPC" → `saveTokenAsDefault`
  grava no token padrão — no bestiário, se for referência.
- Selecionar: clique seleciona, arrastar move com snap (Shift livre), alça redimensiona em passos de 0,5,
  Delete remove do mapa. **WASD/setas** com token selecionado: desliza na velocidade da ficha
  (`TokenSettings.speed`, padrão 2 quadrados/s, 0,5–12, editada na janela "Token"; vem sempre da ficha, inclusive no NPC; Shift ×2,5);
  ao soltar, alinha à grade se ela estiver visível. **Paredes bloqueiam o jogador:** no papel de jogador, mover
  (arrastar, WASD, alinhar à grade) não atravessa paredes nem portas fechadas do andar do token
  (`rules.wallsBlockMovement` + `movePathBlocked` em `utils/walls.ts`, pelo centro do token; aplicado em
  `session.moveToken`/`moveTokens` via `canMoveTokenTo`). No WASD, encostado numa parede, o token desliza pelo eixo
  livre. O mestre move livre.
- **Seleção de vários tokens** (regras puras em `utils/selection.ts`; na sessão, `selectedTokenIds` + o **principal**
  `selectedTokenId`, alterados só por `selectToken` / `toggleTokenSelection` / `selectTokens`):
  - arrastar no **fundo** com Selecionar desenha a **caixa de seleção** (pega os tokens da camada de trabalho no andar em foco que a conta pode
    mover, pelo centro na tela — vale na isométrica); Shift + caixa soma; clique no fundo limpa. Por isso o fundo **não
    move mais o mapa** em Selecionar: use o botão do meio ou a ferramenta Mover (M);
  - **Shift + clique** põe/tira um token da seleção; clique simples num token do grupo seleciona só ele;
  - arrastar um token selecionado move o **grupo** na mesma formação (o arrastado alinha à grade, os outros seguem o
    mesmo deslocamento; comando `moveTokens`); **WASD** move o grupo na velocidade do principal e alinha ao soltar;
    **Delete** remove todos; Esc limpa. O principal é o que tem a alça e o que janela, ficha, "quem age" e PageUp/PageDown usam.
  - `movableSelection` = selecionados da camada de trabalho no andar em foco que a conta pode mover (`canEdit`), o principal primeiro.
- **Menu de botão direito** (`TokenMenu`, `components/token-menu/`; a camada emite `tokenMenu`/`dropMenu` no
  `contextmenu`, sempre com `preventDefault`, e o `MapStage` seleciona o token e passa o ponto do clique à página, que
  abre o `mat-menu` numa âncora invisível ali). Token, para quem o edita: **Trazer para a frente / Enviar para trás**
  (comando `setTokenOrder { placementId, index }`, índice final: fim/início de `scene.tokens`), **Travar posição /
  Destravar** (`setTokenLock`), **Transformação** (espelhar na horizontal/vertical, girar 90°, redefinir:
  `setTokenTransform { placementId, flipX, flipY, rotation }`, valores finais; giro em graus inteiros 0–359, neutros
  ficam ausentes). Mestre na mesa online, também: **Atribuir a** (comando `assignEntry { entryId, userId | null }`:
  personagem = `ownerUserId`, NPC = `controllerUserId` — vale para todos os tokens dele; lista `assignablePlayers` =
  donos de personagem + jogadores na sala), **Mostrar ficha** e **Mostrar inventário** (aos jogadores, ver
  `mesa-online.md`; "Loja aberta" liga o `inventoryPublic` do token do NPC). Item no chão (mestre): frente/trás
  (`setDropOrder`). Mestre, no token e no item: **Mover para camada** (Mapa, Tokens ou Mestre; ✓ na atual). Jogador sem permissão não ganha menu (nem o do navegador). Os quatro comandos de ordem, trava e
  transformação têm Ctrl+Z (`inverseOf`).
- **Botão direito no fundo do mapa** (mestre e jogador; `MapMenu`, `components/map-menu/`, sobre o `ContextMenu` genérico
  de `shared/`): o `MapStage` emite `backgroundMenu` no `contextmenu` do fundo (token e item no chão param o evento antes;
  campos de texto ficam com o menu do navegador; no meio de um gesto não abre). Grupos abertos ao passar o mouse:
  **Ferramentas** (as de `TABLE_TOOLS` do papel, com a tecla e a ligada em dourado), **Componentes de Sistema** (os
  mesmos do submenu da barra, ver abaixo; um divisor entre sistemas), **Automações** (os espaços com objeto da Quickbar à mostra, com a tecla 1–0,
  e "Rolar dados") e **Mapa** (Enquadrar para todos; mestre com cena aberta: grade, vista isométrica, Camadas do mapa na
  isométrica, trocar a imagem do mapa e, com a biblioteca, mapa da biblioteca). Escolher Desenhar, Névoa, Efeitos, Som ou
  Camadas mostra a barra de ferramentas se estiver escondida (as opções ficam ao lado dela); "Rolar dados" mostra a barra
  de ações e abre o painel (`session.showPanel`, `session.quickRollOpen`).
- **Trava** (`locked`): o token não muda de posição — não começa arraste, sai do grupo arrastado e do WASD
  (`session.movingSelection`, sem os travados; `movableSelection` continua valendo para Delete), `canMoveTokenTo` recusa,
  e o comando `moveToken`/`moveTokens` o ignora; o servidor recusa mover token travado para todos, inclusive o mestre
  (destrava antes). Tamanho, barras e giro continuam valendo. Cadeado no canto do token. Quem edita o token trava e
  destrava (o jogador destrava mesmo se o mestre travou).
- **Transformação** só na imagem (barras, etiquetas, cadeado e alças ficam retos; vale na isométrica, dentro do token
  "em pé"). **Giro livre**: o token principal selecionado que a conta edita tem a **alça de girar** (canto superior
  esquerdo, `rotate_right`); arrastar gira em volta do centro pelo ângulo do ponteiro no mapa, Shift encaixa de 15 em
  15°; durante o arraste só a tela local muda (`MapStage.rotatePreview` → `TokensLayer.rotatePreview`) e, ao soltar, vai
  um `setTokenTransform` (um Ctrl+Z).
- **Copiar e colar** (`Ctrl+C` / `Ctrl+V`, só tokens que a conta edita — `canEdit`): `copyTokens` guarda na sessão cópias
  dos `TokenPlacement` selecionados como estavam (o principal primeiro); `MapStage.pasteTokens` cola o principal sob o mouse
  (fora do mapa: centro da área livre), alinhado à grade se visível, e os demais **na mesma formação**, no andar em foco, na camada de trabalho e
  em qualquer cena da mesa; o grupo colado fica selecionado. A cópia é exata e independente (`copyPlacement` em
  `state/tokens.ts`: tamanho, visão, barras, etiquetas, nome, ficha do NPC, liberações), com id novo; as imagens do
  inventário do NPC são duplicadas. Personagem colado continua vinculado à ficha. Texto selecionado na página tem
  prioridade no Ctrl+C.
  **Itens no chão** (só o mestre, `canManageDrops`): Ctrl+C com um item selecionado → `session.copyDrop` guarda a cópia;
  `MapStage.pasteDrop` cola no mesmo ponto dos tokens (`pastePoint`) com `session.pasteDrop`: cópia exata (`copyDrop` em
  `state/drops.ts` + spec: item, quantidade, tamanho, cor; ids novos; andar em foco e camada de trabalho; qualquer cena) pelo comando
  `addDrop` (um Ctrl+Z), com a imagem personalizada duplicada antes (`files.copy`; se a original já foi apagada, a cópia
  fica sem ela); o item colado fica selecionado. Vale o **último copiado**: copiar tokens esquece o item, e vice-versa.

## Névoa de guerra e paredes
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

## Desenhos e anotações
- `Scene.drawings: Stroke { points (simplificados com RDP), color, width, opacity }`. Borracha remove os
  traços tocados ao soltar. Ctrl+Z / Ctrl+Y desfazem e refazem, como o resto do mapa (ver "Desfazer e refazer").

## Desfazer e refazer (Ctrl+Z / Ctrl+Y ou Ctrl+Shift+Z) — `state/undo.ts` + spec
- Cada ação do mapa guarda o **comando que a desfaz** (`inverseOf`, com o estado de antes); desfazer é enviar esse
  comando, então na mesa online ele passa pelas regras do servidor como qualquer outro. O refazer é o desfazer do
  desfazer (`inverseOfAll`). Pilhas por cena e por pessoa, só na sessão (`UNDO_LIMIT` = 100); ação nova apaga o refazer.
- Guardado no `dispatch` do `TableSessionService`, só quando o comando muda algo. Gestos contínuos (arrastar, WASD,
  mover parede ou anotação) viram um passo só (`undoKey`, a menos de `UNDO_MERGE_MS` = 800 ms um do outro): desfazer
  volta ao começo. Colar e apagar vários tokens = um passo (`historyStep`; `removeTokens`).
- Cobre: tokens (colocar, mover, tamanho/andar/camada/opções, tirar, liberar ficha/inventário), o token da ficha
  (`updateEntry` só com `token`), paredes e portas, desenhos, anotações, itens no chão, efeitos fixos e Barras de
  Desafio (o inverso de `updateChallenge` volta a barra inteira: baixar o nível também corta o avanço).
- Não cobre: rolagens, chat, compras e transferências, cenas e andares, nem remoções que apagam imagens (token de
  NPC ou item no chão com imagem própria). Campo que não existia antes da alteração não tem como voltar e fica de fora.
- **Fichas** têm o desfazer próprio, com o foco nelas (a tecla não chega ao mapa): `fichas.md`, "Desfazer e refazer na
  ficha".
- `Scene.notes: MapNote { x, y, title, text, color, gmOnly }`. Clique com a ferramenta Anotação cria;
  marcadores arrastáveis com Anotação ou Selecionar; clique abre o popover; Esc fecha.

## Componentes de Sistema (`utils/system-components.ts` + spec, `SystemComponentsMenu`)
- Ferramentas próprias de um **sistema de regras** (não do VTT em geral), fora da lista de ferramentas: um botão só na
  barra de ferramentas (`extension`, "Componentes de Sistema") abre ao lado dela um submenu com os componentes,
  agrupados pelo nome do sistema; escolher um faz a ação e fecha o submenu. O botão leva o selo com o número de
  Rótulos de Cena da cena aberta. No botão direito do fundo do mapa, o grupo "Componentes de Sistema" traz os mesmos.
- `GAME_SYSTEM_COMPONENTS`: lista de sistemas `{ id, name, components }`; componente = `{ id, icon, label, gmOnly?,
  needsScene? }`, e cada `SystemComponentId` tem a ação dele na barra (`ToolBar.runComponent`) e no `MapMenu`.
  `systemComponentsFor(role)` tira os `gmOnly` do jogador e os sistemas que ficam vazios.
- Hoje só há o **Sistema Próprio** (Habilidades da mesa, Rótulos de Cena, Nova Barra de Desafio — esta só do mestre e
  com cena aberta), mostrado em todas as mesas: `GameTable.system` é texto livre e ainda não escolhe os componentes.
  **Sistema novo:** entra em `GAME_SYSTEM_COMPONENTS` com os componentes dele (id novo em `SystemComponentId` + a ação
  na barra e no menu); quando houver mais de um, ligar a escolha ao sistema da mesa.

## Barras de Desafio (`Scene.challenges`, `state/challenges.ts` + spec, `ChallengeBars`)
- Faixa horizontal **presa à tela** (não acompanha zoom nem arraste do mapa), à frente do mapa e abaixo das barras da
  mesa e das janelas (`app-challenge-bars`, `z-[5]` em `game-table.html`). É da **cena**: trocar de cena mostra as dela.
- `ChallengeBar { title, level, progress, characterIds, x, y, width }`: título opcional; **nível** de 4 a 24
  (`CHALLENGE_MIN_LEVEL`/`CHALLENGE_MAX_LEVEL`, padrão 8) = quantidade de losangos de **avanço** no centro;
  fichas atribuídas em `characterIds` (personagens, NPCs e guildas: nenhuma, algumas ou todas; avatares à esquerda, a
  guilda com a imagem dela, `avatarBlobId`; o nome do campo ficou de quando só havia personagens); posição e largura em fração da tela
  (largura mínima `CHALLENGE_MIN_WIDTH`, e no mínimo 16rem na tela). `clampChallenge` mantém tudo nos limites (avanço
  nunca acima do nível, barra dentro da tela). Ao abrir, `normalizeState` passa as barras por `validChallenges`: barra
  gravada sem id, título, personagens ou números válidos é descartada (aparecia como faixa vazia "Nível" em 0,0, sem controles).
- **Só o mestre** cria ("Nova Barra de Desafio", em Componentes de Sistema: cria no meio da tela e abre
  a configuração, que aparece **acima** da barra), arrasta (alça à esquerda), redimensiona (borda direita, só a largura), marca o avanço (clique no
  losango marca até ele; no último aceso, desmarca só ele: `progressAfterClick`) e configura no painel da engrenagem
  (título — enviado no `change`, não por tecla —, nível com −/+, "Atribuída a" em grupos Personagens/NPCs/Guildas,
  remover). Arrastar fica só nesta tela
  até soltar (um comando). Os jogadores só veem.
- Comandos `addChallenge`, `updateChallenge` (valor final, por campo), `removeChallenge`; no servidor, esquema em
  `command-schemas.ts` e regra "só o mestre" em `command-rules.ts` (até 20 por cena). A projeção do jogador leva as
  barras da cena dele sem filtro e os NPCs atribuídos a elas com nome e imagem, sem a ficha (`listedNpcs` em
  `projection.ts`). Guilda atribuída só aparece a quem é membro (os outros não recebem a guilda).

## Rótulos de Cena (`Scene.sceneTags`, `state/scene-tags.ts` + spec, `SceneTagList`)
- Condições da **cena** ("Escuridão", "Chuva forte"): `SceneTag { id, name, level }`, nível de 1 a 12
  (`SCENE_TAG_MIN_LEVEL`/`SCENE_TAG_MAX_LEVEL`), nome até `SCENE_TAG_NAME_MAX`, até `MAX_SCENE_TAGS` = 50 por cena.
  `clampSceneTag` mantém o nível inteiro nos limites e apara o nome.
- Item `label` (`SCENE_TAG_ICON`) em Componentes de Sistema (o botão do grupo leva o número de rótulos da cena
  aberta) → janela `scene-tags` ("Rótulos de Cena", `FloatingWindow`: arrasta e redimensiona). Lista simples da cena
  aberta: o **mestre** cria (nome + losango de nível, Enter), renomeia (no `change`), muda o nível no losango e exclui;
  o **jogador** vê a lista só para leitura.
- **Na rolagem** ("Rolar", `QuickRoll`): coluna "Rótulos de Cena" com os mesmos rótulos para todos os personagens
  (não na guilda). Cada um vale o nível e alterna como as Etiquetas: soma → subtrai → fora. Ver `fichas.md`.
- Comandos `addSceneTag`, `updateSceneTag` (valor final, por campo), `removeSceneTag`; no servidor, esquema em
  `command-schemas.ts` (também no esquema da cena) e regra "só o mestre" em `command-rules.ts`. A projeção do jogador
  leva os rótulos da cena dele sem filtro. Sem Ctrl+Z.

## Quickbars (barra de baixo, `ActionBar`; desenho em `docs/superpowers/specs/2026-12-03-quickbars-design.md`)
- **Por conta, montadas à mão:** `TableState.quickbars` = id da conta (sem sala, nos testes: `local`) →
  `QUICKBAR_COUNT` (5) barras de `QUICKBAR_SLOTS` (10) espaços `QuickbarRef | null`. A referência aponta para o objeto,
  que continua no lugar dele: `entry` (automação, personagem, NPC, guilda, som), `lore` (item do mundo, nunca pasta),
  `tableItem` (`TableState.items`), `inventory` (`sheetId` + `inventoryId`: uma linha do inventário de uma ficha, com a
  personalização; abre na `EquippedItemWindow`, id `equippedWindowId` em `state/helpers.ts`) ou `fx` (forma + cor). Nada
  entra sozinho; o "Agindo" não troca a barra. Espaço vazio: sempre o ícone `add_link` (não muda com o papel).
- **Comando `setQuickbar { userId, bar, slots }`** (`state/quickbar.ts` + spec): a barra inteira, valor final (pôr,
  tirar e trocar dois espaços = um comando). Sem Ctrl+Z. `normalizeQuickbars` corrige formas estragadas.
- **Barra inicial:** enquanto a conta não gravou nenhuma barra, a 1 é calculada (`initialQuickbar`: jogador = ações do
  primeiro personagem dele; mestre = as gerais). A primeira mudança grava antes a barra 1 (`writeQuickbar`).
- **Quem põe o quê (`canPinToQuickbar`, tela e servidor):** mestre tudo; jogador só o que recebe — fichas presentes,
  guilda de que é membro, ações dos personagens dele e dos NPCs que controla, Lore em pasta revelada, itens da mesa,
  itens de inventários que ele recebe (mesmo fora da Lore revelada; `inventoryHolder` no estado projetado — o NPC do
  bestiário, cujo inventário mora no mundo, fica de fora) e efeitos; som nunca. O servidor só confere o que é **novo** na barra (reorganizar o que perdeu o acesso continua valendo).
- **Arrastar** (`QUICKBAR_DRAG_TYPE`, JSON de `QuickbarRef`; o mapa não aceita esse tipo): aba Fichas, aba Ações,
  aba Automações da ficha, aba Inventário da ficha (na mesa, quem vê o inventário; largar no mapa continua só de quem
  edita), "Itens da mesa" (todos; largar no mapa continua só do mestre), nome do som na aba Sons,
  explorador da Lore (também no só leitura do jogador, aí só para a barra) e as formas do menu de Efeitos
  (`FxPicker` com `pinnable`, com a cor escolhida). Soltar em espaço ocupado substitui; arrastar um espaço até outro troca.
- **Clique / teclas 1–0** (`GameTablePage.activateSlot`, a partir de `resolveQuickbarSlot` em `utils/quickbar-slots.ts`
  + spec): automação usa (`onActionUsed`), ficha/Lore/item abre (`open`), som toca/para (`SoundMixerService.toggle`),
  efeito fica "na mão" para um lançamento (`session.armFx`, o mesmo do efeito de uma ação). O que foi apagado ou a conta
  não vê aparece vazio. Clique direito: Configurar (automação), Abrir, Tirar da barra. Setas ▲▼ com "n/5" ao lado do
  Rolar trocam a barra à mostra (`activeQuickbar`, só na sessão; dão a volta).

## Atalhos da mesa (ignorados ao digitar)
`V` selecionar · `M` mover mapa · `R` régua · `P` ping · `D` desenhar · `F` névoa · `W` parede (névoa em modo linha) ·
`N` anotação · `E` efeitos especiais · `O` som ambiente (mestre) · `+`/`-` zoom · `1`–`0` espaços da Quickbar à mostra · `\` modo imersivo (só os ícones) · `Delete` remove os tokens selecionados (ou o
item no chão selecionado, a parede selecionada, no modo editar, ou a área de som selecionada) · `Esc` cancela parede/fecha anotação/desarma efeito de ação/limpa seleção · `Enter` finaliza parede ·
**`Ctrl+Z`** desfaz a última ação do mapa · **`Ctrl+Y`/`Ctrl+Shift+Z`** refaz · **`Ctrl+C`/`Ctrl+V`** copia os tokens (ou o item no chão, mestre) selecionados / cola sob o mouse · **`WASD`/setas** movem os tokens selecionados (nesse caso W/D não trocam de ferramenta) ·
**Shift + clique** soma/tira um token da seleção · arrastar no fundo (Selecionar) = caixa de seleção ·
**`PageUp`/`PageDown`** (mestre, isométrica) sobem/descem o token selecionado ou o andar em foco.
Botão do meio do mouse sempre move o mapa; roda do mouse = zoom no cursor.
