# Camadas do mapa (Mapa, Tokens, Mestre) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada andar da cena ganha as camadas Mapa, Tokens e Mestre para tokens, itens no chão e desenhos; o mestre
escolhe a camada em que trabalha; o jogador vê Mapa e Tokens e mexe só em Tokens; a camada do Mestre não sai do
servidor para o jogador; desenhos passam a ter andar; "Camadas do mapa" (isométrica) vira "Andares".

**Architecture:** Campo opcional `layer` (`'map' | 'gm'`, ausente = Tokens) em `TokenPlacement`, `DroppedItem` e
`Stroke` (+ `Stroke.level`). Regras puras em `state/layers.ts` e `state/player-view.ts`, usadas pela tela e pelo
servidor (`projection.ts`, `vision.ts`, `command-rules.ts`). A sessão ganha a camada ativa do mestre e redefine
`visibleTokens`/`visibleDrops`/`drawings` como "do andar em foco, na camada de trabalho" — o que já é interativo no
mapa passa a valer só para a camada ativa sem mexer em cada gesto.

**Tech Stack:** Angular 21 (signals, OnPush), Angular Material, Tailwind 4, Vitest (front e `server/`), Zod (servidor).

**Spec:** `docs/superpowers/specs/2026-12-10-camadas-do-mapa-design.md`

## Global Constraints

- Dados novos opcionais; gravar Tokens = **sem** o campo `layer` (nunca `layer: 'tokens'` no estado).
- Desenho sem `level` = térreo (0).
- Comandos com valor final (`setTokenLayer { placementId, layer }`, `setDropLayer { dropId, layer }`); comando sem
  efeito devolve o mesmo objeto; inverso em `inverseOf` (Ctrl+Z).
- `state/`, `utils/` e `core/models/` sem Angular (o servidor importa).
- Comando novo exige esquema em `command-schemas.ts` e regra em `command-rules.ts`.
- Textos em PT-BR; "Andar/Andares" para os níveis isométricos; "Camada" só para Mapa/Tokens/Mestre.
- Ícones das camadas: Mapa `map`, Tokens `token`, Mestre `shield_person`.
- Camada Mestre desenhada com opacidade 60% (só o mestre a recebe).
- Validação (máquina com pouca memória): `npm run build`, specs afetados com
  `npx ng test --watch=false --include=<arquivos>`, e em `server/`: `npm run typecheck` + `npx vitest run test/table-rules.test.ts`.
- Commits Conventional em PT-BR com `Refs #116` e a linha `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Cena salva antes da feature (sem `layer`, desenho sem `level`) → tudo na camada Tokens, desenhos só no térreo
   (teste na Task 1 e na Task 2).
2. Mestre troca a camada ativa com tokens selecionados → a seleção some; Delete/WASD/Ctrl+C não alcançam objetos de
   outra camada (Task 4: `setActiveLayer` limpa seleção; conferido no teste manual da Task 6).
3. Personagem do jogador posto pelo mestre na camada Mapa → o jogador não o move, nem por `updatePlacement` só com
   `x` (teste na Task 3).
4. NPC só com token na camada Mestre → a ficha/entrada dele não vai ao jogador (projeção por `onMap`; teste na Task 2).
5. Desfazer "Mover para camada" volta a camada antiga e, voltando para Tokens, remove o campo (teste na Task 1).

---

### Task 1: Modelo, comandos de camada e esquemas

**Files:**
- Modify: `src/app/core/models/table-session.model.ts` (tipos e meta; campos em `TokenPlacement`, `DroppedItem`, `Stroke`)
- Create: `src/app/features/game-table/state/layers.ts`, `src/app/features/game-table/state/layers.spec.ts`
- Modify: `src/app/features/game-table/state/commands.ts` (registrar), `state/undo.ts` (inversos), `state/undo.spec.ts`
- Modify: comando `dropFromInventory` (grep `export function dropFromInventory` em `state/`): aceitar `layer?`
- Modify: `server/src/domain/index.ts` (exportar `layerOf`, `withLayer`, `SceneLayer`)
- Modify: `server/src/realtime/command-schemas.ts`, `server/src/realtime/command-rules.ts`

**Interfaces:**
- Produces (model): `type SceneLayer = 'map' | 'tokens' | 'gm'`; `type StoredLayer = Exclude<SceneLayer, 'tokens'>`;
  `SCENE_LAYERS: readonly SceneLayer[] = ['map', 'tokens', 'gm']`;
  `SCENE_LAYER_META: Record<SceneLayer, { icon: string; label: string }>` (`map`/Mapa, `token`/Tokens, `shield_person`/Mestre);
  `TokenPlacement.layer?: StoredLayer`, `DroppedItem.layer?: StoredLayer`, `Stroke.layer?: StoredLayer`, `Stroke.level?: number`.
- Produces (`state/layers.ts`): `layerOf(item: { layer?: StoredLayer }): SceneLayer`;
  `withLayer<T extends { layer?: StoredLayer }>(item: T, layer: SceneLayer): T` (Tokens remove o campo);
  `byLayer<T>(items: readonly T[], of: (item: T) => SceneLayer): Record<SceneLayer, T[]>`;
  comandos `setTokenLayer(state, { placementId: string; layer: SceneLayer }): TableState` e
  `setDropLayer(state, { dropId: string; layer: SceneLayer }): TableState`.
- Produces (payload): `dropFromInventory` aceita `layer?: StoredLayer` e grava no item criado.

- [ ] **Step 1: Write the failing tests** em `layers.spec.ts`:
  - `layerOf({})` → `'tokens'`; `layerOf({ layer: 'gm' })` → `'gm'`.
  - `withLayer({ id: 'a', layer: 'map' }, 'tokens')` → `{ id: 'a' }` sem a chave `layer` (`'layer' in r` = false);
    `withLayer({ id: 'a' }, 'gm')` → `{ id: 'a', layer: 'gm' }`.
  - `byLayer` separa `[{layer:'map'},{},{layer:'gm'},{}]` em 1/2/1, mantendo a ordem.
  - `setTokenLayer` move só o token pedido; mesma camada → mesmo objeto (`toBe(state)`); token inexistente → mesmo objeto.
  - `setDropLayer` idem para item no chão.
  - Em `undo.spec.ts` ('tokens: ordem, trava e transformação' ou novo `it('camada: token e item no chão')`):
    `inverseOf(state, setTokenLayer gm)` em token sem camada → `[{ type: 'setTokenLayer', payload: { placementId, layer: 'tokens' } }]`;
    aplicar ida e volta deixa o token sem a chave `layer`; mesma camada → `null`. Idem `setDropLayer`.
- [ ] **Step 2: Run** `npx ng test --watch=false --include=src/app/features/game-table/state/layers.spec.ts --include=src/app/features/game-table/state/undo.spec.ts` → FAIL (módulo não existe).
- [ ] **Step 3: Implement** modelo, `layers.ts` (usar `mapPlacement` de `helpers.ts`; para itens, o mesmo padrão de
  `findDrop`/`mapScene` de `drops.ts`), registrar os dois comandos em `TABLE_COMMANDS` (bloco "Tokens" e "Itens largados
  no mapa"), casos em `inverseOf` (como `setTokenLock`: devolve `layerOf` atual; `null` se igual), `layer` no
  `dropFromInventory`.
- [ ] **Step 4: Run** o mesmo comando → PASS.
- [ ] **Step 5: Servidor.** Em `command-schemas.ts`: `const storedLayer = z.enum(['map', 'gm'])`,
  `const sceneLayer = z.enum(['map', 'tokens', 'gm'])`; `layer: storedLayer.optional()` em `placementFields`, `drop`,
  `stroke` (e `level: level.optional()` em `stroke`) e em `dropFromInventory`; `setTokenLayer` e `setDropLayer` como
  `z.strictObject({ placementId: id, layer: sceneLayer })` / `{ dropId: id, layer: sceneLayer }`. Em `command-rules.ts`:
  `setTokenLayer: gmOnly()` (bloco Tokens), `setDropLayer: gmOnly()` (bloco Itens). Exportar o necessário em `domain/index.ts`.
- [ ] **Step 6: Teste no servidor** em `table-rules.test.ts` ('ordem, trava e giro…' ou novo `it`): `setTokenLayer`
  e `setDropLayer` recusados para `ana`, aceitos para `gm`; `{ layer: 'tokens' }` passa no esquema; `{ layer: 'chao' }`
  → `reason: 'formato'`.
- [ ] **Step 7: Run** em `server/`: `npm run typecheck` e `npx vitest run test/table-rules.test.ts` → PASS.
- [ ] **Step 8: Commit** `feat(mesa): camadas Mapa, Tokens e Mestre nos dados e comandos de camada` (Refs #116).

### Task 2: Quem vê (tela e servidor)

**Files:**
- Modify: `src/app/features/game-table/state/player-view.ts`, `state/player-view.spec.ts`
- Modify: `server/src/realtime/projection.ts` (`projectScene`), `server/src/realtime/vision.ts` (só se `visionSourcesOf` não bastar)
- Test: `server/test/table-rules.test.ts`

**Interfaces:**
- Consumes: `layerOf` (Task 1).
- Produces: `visionSourcesOf` ignora tokens `gm`; `visibleTokensFor(tokens, role, fog, grid)` e
  `visibleDropsFor(drops, role, fog)` tiram `gm` para `role === 'player'` (com ou sem névoa);
  novo `visibleStrokesFor(strokes: readonly Stroke[], role: TableRole, level: number): Stroke[]` = do andar `level`
  (`levelOf`), e para o jogador sem os `gm`.

- [ ] **Step 1: Failing tests** em `player-view.spec.ts`: token `gm` com visão ligada não gera origem; jogador sem
  névoa não recebe token/item `gm` (personagem `gm` também some); mestre recebe todos; `visibleStrokesFor` devolve só
  o andar pedido (traço sem `level` = 0) e tira `gm` só do jogador.
- [ ] **Step 2: Run** `npx ng test --watch=false --include=src/app/features/game-table/state/player-view.spec.ts` → FAIL.
- [ ] **Step 3: Implement** as quatro funções.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Projeção.** Em `projectScene`: `drawings: visibleStrokesFor(scene.drawings ?? [], 'player', level)`.
  Conferir que `PlayerScene.tokens` (vision.ts) não precisa filtrar: `visibleTokensFor` já tira `gm` na projeção e em
  `tokenInView`, e `visionSourcesOf` na visão.
- [ ] **Step 6: Teste no servidor** (novo `it('camada do Mestre não chega ao jogador')`): cena com `t-orc` em
  `layer: 'gm'`, um item `gm`, um traço `gm` e um traço do andar 1 → `viewOf(state)` sem esses três e sem o traço do
  andar 1; a entrada `npc-orc` some se só `t-orc` e `t-orc2` estiverem em `gm`; `viewOf(state, gm)` com tudo.
- [ ] **Step 7: Run** `npm run typecheck` e `npx vitest run test/table-rules.test.ts` em `server/` → PASS.
- [ ] **Step 8: Commit** `feat(mesa): a camada do Mestre não vai ao jogador e desenhos por andar` (Refs #116).

### Task 3: Quem mexe (regras do servidor para o jogador)

**Files:**
- Modify: `server/src/realtime/command-rules.ts`
- Test: `server/test/table-rules.test.ts`

**Interfaces:**
- Consumes: `layerOf` (Task 1).
- Produces: função interna `playerReachable(state, placementId): boolean` (token existe e `layerOf === 'tokens'`).

- [ ] **Step 1: Failing tests** (novo `it('jogador só mexe na camada Tokens')`), com `t-ana` em `layer: 'map'`:
  `moveToken`, `moveTokens`, `updatePlacement { patch: { x } }`, `removeToken`, `setTokenLock` → recusados para `ana`,
  aceitos para `gm` (exceto travado); `updatePlacement { patch: { layer: 'map' } }` por `ana` em token de Tokens →
  recusado; `addStroke` de `ana` com `stroke.layer: 'gm'` → recusado; `eraseStrokes`/`restoreStrokes` de `ana` com traço
  `map` → recusados, com traço sem camada → aceitos; `pickUpDrop` de `ana` em item `map` → recusado;
  `dropFromInventory` de `ana` com `layer: 'gm'` → aceito com `payload.layer` ausente.
- [ ] **Step 2: Run** `npx vitest run test/table-rules.test.ts` → FAIL.
- [ ] **Step 3: Implement:** jogador (não mestre) só passa se `playerReachable` em `updatePlacement`, `moveToken`,
  `moveTokens`, `removeToken` e `placementEditor`; `p.patch.layer !== undefined` → `deny(ONLY_GM)` para o jogador;
  `addStroke` recusa `stroke.layer` do jogador; `eraseStrokes`/`restoreStrokes` recusam traço fora de Tokens;
  `pickUpDrop` recusa item fora de Tokens; `dropFromInventory` do jogador tira `layer` do payload.
- [ ] **Step 4: Run** → PASS (e `npm run typecheck`).
- [ ] **Step 5: Commit** `feat(servidor): jogador só mexe na camada Tokens` (Refs #116).

### Task 4: Sessão — camada ativa e objetos novos na camada certa

**Files:**
- Modify: `src/app/features/game-table/services/table-session.service.ts`
- Modify: `src/app/features/game-table/state/tokens.ts` (`copyPlacement`), `state/drops.ts` (`copyDrop`) + specs deles

**Interfaces:**
- Consumes: `layerOf`, `withLayer`, `byLayer`, comandos (Task 1); `visibleStrokesFor`, filtros (Task 2).
- Produces (sessão):
  - `activeLayer = signal<SceneLayer>('tokens')`; `workLayer = computed<SceneLayer>` (jogador: sempre `'tokens'`);
    `setActiveLayer(layer: SceneLayer): void` (limpa seleção de token e de item).
  - `layerTokens = computed<Record<SceneLayer, ResolvedToken[]>>` (andar em foco); `visibleTokens` = `layerTokens()[workLayer()]`.
  - `layerDrops` / `visibleDrops` e `layerStrokes` / `drawings` com a mesma regra (`drawings` = traços do andar em
    foco na camada de trabalho; `clearDrawings` limpa só esses).
  - `setTokenLayer(placementId: string, layer: SceneLayer): void` e `setDropLayer(dropId: string, layer: SceneLayer): void`
    (dispatch; tira o objeto da seleção).
  - `toggleIsometric` não fecha mais o painel (`levelsOpen`), que agora existe em 2D.
- Produces (puro): `copyPlacement(source, at: { id; x; y; level; layer: SceneLayer })` e `copyDrop(source, at: { …; layer: SceneLayer })`.

- [ ] **Step 1: Failing tests:** em `tokens.spec.ts`/`drops.spec.ts`, colar com `layer: 'gm'` grava `layer: 'gm'`; colar
  objeto `map` com `layer: 'tokens'` tira a chave.
- [ ] **Step 2: Run** `npx ng test --watch=false --include=src/app/features/game-table/state/tokens.spec.ts --include=src/app/features/game-table/state/drops.spec.ts` → FAIL.
- [ ] **Step 3: Implement** `copyPlacement`/`copyDrop` e a sessão: `placeToken` (arrastar do painel), `pasteTokens`,
  `addDrop`/`dropFromInventory`/colar item e `addStroke` gravam `layer` = `workLayer()` (`withLayer`) e o traço grava
  `level` do andar em foco (só se > 0, como os outros).
- [ ] **Step 4: Run** os specs → PASS; `npm run build` sem erros.
- [ ] **Step 5: Commit** `feat(mesa): camada ativa do mestre e objetos novos na camada dela` (Refs #116).

### Task 5: Mapa desenhado em camadas

**Files:**
- Modify: `src/app/features/game-table/components/map-stage/map-stage.html` (e `.ts` se precisar de helpers)

**Interfaces:**
- Consumes: `session.layerTokens()`, `layerDrops()`, `layerStrokes()`, `workLayer()` (Task 4).

- [ ] **Step 1: Implement** a ordem do spec §5.6 dentro do andar em foco: grade → camada Mapa (`app-drawings-layer`,
  `app-drops-layer`, `app-tokens-layer` com `.map`) → anotações → desenhos e itens de Tokens → névoa → tokens de Tokens →
  portas/paredes/som/efeitos → camada Mestre (os três, num invólucro `opacity-60`, só se `session.role() === 'gm'`).
  Cada grupo é interativo (`interactive`, eventos) só quando é a `workLayer()`; os outros, só exibição (como os tokens
  de outros andares). O rascunho do pincel e o "apagando" ficam no grupo da camada de trabalho.
- [ ] **Step 2: Run** `npm run build` → sem erros nem avisos.
- [ ] **Step 3: Commit** `feat(mesa): mapa desenhado por camadas` (Refs #116).

### Task 6: Painel, menus, nome "Andares" e documentação

**Files:**
- Modify: `components/levels-menu/levels-menu.ts` (painel "Camadas"), `components/tool-bar/tool-bar.html`,
  `components/token-menu/token-menu.ts|html`, `components/map-menu/map-menu.ts`, `components/scene-bar/scene-bar.html`
  (dica da isométrica), e todo texto de interface que chama andar de "camada" (`grep -rn "amada" src/app/features/game-table`)
- Modify: `docs/regras/mesa-de-jogo.md`, `docs/regras/mesa-online.md`, `docs/regras/estado.md`, `docs/GUIA-DA-MESA.md`
  (se citar camadas)

**Interfaces:**
- Consumes: `activeLayer`, `setActiveLayer`, `setTokenLayer`, `setDropLayer`, `SCENE_LAYERS`, `SCENE_LAYER_META`.

- [ ] **Step 1: Painel** (`levels-menu`): título "Camadas"; três botões (ícone + nome) com a ativa em
  `bg-astral-400 text-ink-950`; seção "Andares" (só na isométrica) com a lista atual e textos "andar"
  ("Novo andar acima", "Máximo de N andares", "Mostrar este andar aos jogadores", "Excluir andar"…); seção do
  selecionado (token principal ou item no chão): "Camada" com os três botões (a atual marcada) e, na isométrica, o
  andar ↓ ↑ de hoje (só token). Dica final atualizada.
- [ ] **Step 2: Barra de ferramentas:** botão `layers` para o mestre também em 2D, dica "Camadas e andares
  (PageUp/PageDown: andares)"; selo com o ícone da camada ativa quando não for Tokens (no lugar do número do andar
  quando os dois existirem, o selo da camada tem prioridade).
- [ ] **Step 3: Menus:** `TokenMenu` (mestre): submenu "Mover para camada" com os três itens, a atual com `check`
  (token e item no chão). `MapMenu`: item "Camadas" em 2D e na isométrica (dica `PgUp/PgDn` só na isométrica).
- [ ] **Step 4: Nome Andares** em toda a interface (painel, dicas, `MapMenu`, scene-bar, mensagens de confirmação).
- [ ] **Step 5: Run** `npm run build`, `npx eslint` nos arquivos alterados, e os specs das Tasks 1, 2 e 4 → PASS.
- [ ] **Step 6: Docs:** `mesa-de-jogo.md` (seção de camadas, "Andares", ordem de desenho, menu), `mesa-online.md`
  (projeção: camada do Mestre e desenhos por andar), `estado.md` (linha de camadas); marcar o spec como implementado.
- [ ] **Step 7: Commit** `feat(mesa): painel de camadas, mover para camada e andares` e
  `docs(regras): camadas Mapa, Tokens e Mestre e andares` (Refs #116).
- [ ] **Step 8: Teste manual com o dono** (`npm run mesa`, mestre e jogador): trocar de camada, mover entre camadas,
  colar, desenhar e apagar por camada e por andar, jogador não move o que está na camada Mapa nem vê a do Mestre.
