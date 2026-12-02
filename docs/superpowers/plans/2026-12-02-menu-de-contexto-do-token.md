# Menu de contexto do token e "Mostrar aos jogadores" — plano de implementação

> **Para agentes:** SUB-SKILL: superpowers:executing-plans (execução nativa, aprovada pelo dono: "pode implementar").
> Passos com `- [ ]`.

**Objetivo:** botão direito no token (frente/trás, trava, transformação; mestre: atribuir, mostrar ficha/inventário),
duplo clique abrindo a janela "Token", giro livre pela alça e "mostrar aos jogadores" como destino do mecanismo de
"mostrar na transmissão".

**Arquitetura:** comandos puros novos em `game-table/state/` (ordem, trava, transformação) com esquema e regra no
servidor; apresentações aos jogadores como lista passageira no `Room`, com a parte pura (lista, estado projetado,
acesso) em `state/presentation.ts`, usada pelos dois lados; menu como componente da página da mesa, aberto pelo
`MapStage`.

**Stack:** Angular 21 (zoneless, signals, OnPush), Angular Material (`mat-menu`), Vitest, servidor Node + zod.

**Spec:** `docs/superpowers/specs/2026-12-02-menu-de-contexto-do-token-design.md`

## Restrições globais

- Comando leva o valor final; sem efeito devolve o mesmo objeto; payload serializável; nada de `state.update` direto.
- Dados novos opcionais em `TokenPlacement`: `locked?`, `flipX?`, `flipY?`, `rotation?` (inteiro 0–359). Desligado = ausente.
- Comando novo em `TABLE_COMMANDS` exige esquema em `server/src/realtime/command-schemas.ts` e regra em `command-rules.ts`.
- Textos em PT-BR; ícones Material Symbols; sem `backdrop-blur`; animação só de opacity/transform.
- Branch `feat/53-front-update`, commits Conventional em PT-BR com `Refs #53`.
- Validação: `npm run build`, specs afetados (`npx ng test --watch=false --include=...`), `server/`: `npm run typecheck`
  e os `npx vitest run test/...` afetados, `npx eslint` nos arquivos alterados.

## Foco da revisão

1. Token travado em grupo selecionado: os outros se movem, o travado fica (front e servidor).
2. Mostrar só o inventário de um token de NPC secreto: o estado do jogador não leva `sheet` do token além do inventário.
3. Jogador que entra depois de o mestre mostrar algo recebe as apresentações ativas.
4. Mestre fecha a janela mostrada: para na transmissão e para os jogadores, e a janela do jogador fecha.
5. Menu nativo do navegador nunca aparece sobre token/item, inclusive para quem não ganha menu.

---

### Task 1: comandos puros (ordem, trava, transformação) e desfazer

**Files:** Modify `src/app/core/models/table-session.model.ts` (campos em `TokenPlacement`),
`src/app/features/game-table/state/tokens.ts`, `state/drops.ts`, `state/commands.ts`, `state/undo.ts`;
Test `state/tokens.spec.ts`, `state/drops.spec.ts`, `state/undo.spec.ts`.

**Interfaces (Produces):**
- `setTokenOrder(state, p: { placementId: string; index: number }): TableState` — move dentro de `scene.tokens`, índice limitado.
- `setDropOrder(state, p: { dropId: string; index: number }): TableState` — idem em `scene.drops`.
- `setTokenLock(state, p: { placementId: string; locked: boolean }): TableState` — `locked: false` = campo ausente.
- `setTokenTransform(state, p: { placementId: string; flipX: boolean; flipY: boolean; rotation: number }): TableState` —
  rotação normalizada para inteiro 0–359; falsos/0 = campos ausentes.
- `isTokenLocked(p: TokenPlacement): boolean`; `moveToken`/`moveTokens` ignoram token travado.
- `TokenTransform = { flipX: boolean; flipY: boolean; rotation: number }` e `transformOf(p): TokenTransform`.

- [ ] Testes: ordem (frente/trás/limite/mesmo índice → mesmo objeto); trava liga/desliga e mesmo valor → mesmo objeto;
  `moveToken` em travado → mesmo estado; `moveTokens` move só os destravados; transformação normaliza `-90 → 270`,
  `370 → 10`, e `{false,false,0}` remove os campos; inversos de cada comando novo restauram o estado anterior.
- [ ] Rodar e ver falhar; implementar; registrar em `TABLE_COMMANDS`; casos em `inverseOf`; rodar e ver passar.
- [ ] Commit `feat(mesa): comandos de ordem, trava e transformação do token`.

### Task 2: servidor — esquemas e regras dos comandos novos

**Files:** Modify `server/src/realtime/command-schemas.ts` (campos em `placementFields`, 4 comandos),
`server/src/realtime/command-rules.ts`; Test: o arquivo de testes de regras de tokens existente em `server/test/`.

- Regras: `setTokenOrder`, `setTokenLock`, `setTokenTransform` = mestre ou `canEditPlacement`; `setDropOrder` = `gmOnly()`.
  `moveToken`/`moveTokens`/`updatePlacement` com x/y recusam token travado **antes** do atalho do mestre
  (`'Token travado.'`). Esquema: `rotation: z.int().min(0).max(359)`, `index: z.int().min(0).max(10_000)`.
- [ ] Testes: jogador trava o próprio token e destrava; jogador não trava NPC que não controla; mestre não move travado;
  jogador não reordena itens no chão. Rodar, implementar, `npm run typecheck`, rodar. Commit
  `feat(servidor): regras da ordem, trava e transformação do token`.

### Task 3: apresentações aos jogadores (puro + servidor)

**Files:** Create `src/app/features/game-table/state/presentation.ts` + `.spec.ts`; Modify `state/permissions.ts`,
`server/src/realtime/protocol.ts`, `room.ts`, `hub.ts`; Test `server/test/streamer.test.ts` (ou arquivo novo
`server/test/presentation.test.ts`).

**Interfaces (Produces):**
- `Presentation = { id: string; sheetId?: string; part?: 'sheet' | 'inventory' }`, `MAX_PRESENTED = 8`.
- `updatePresented(list, change: { id: string; active: boolean; sheetId?: string; part?: ... }): Presentation[]`.
- `presentedState(full: TableState, items: readonly Presentation[]): TableState` — token de NPC (`npc:<id>`): liga
  `sheetPublic`/`inventoryPublic` conforme a parte (sem parte = os dois); usado ANTES de projetar para jogadores.
- `withPresentedEntries(projected, full, items)` — entradas (NPC do painel, guilda): entrada completa, como `withShowcase`.
- `presentedAccess(access: SheetAccess, items, sheetId): SheetAccess` (em `permissions.ts`): soma leitura.
- Evento do cliente: `{ kind: 'showcase', to: 'players', id, active, sheetId?, part? }` (só do mestre). Servidor →
  mestre e jogadores: `{ kind: 'presented', items: Presentation[] }` (lista inteira, a cada mudança e ao entrar).
- [ ] Testes puros (lista: limite 8, substitui mesmo id, remove; estado: só inventário não liga `sheetPublic`).
- [ ] Teste do servidor: mestre mostra inventário de NPC secreto → jogador recebe estado com `inventoryPublic` e sem
  `sheetPublic`; jogador não consegue mostrar; quem entra depois recebe `presented`; parar devolve o estado normal.
- [ ] Implementar, typecheck, rodar. Commit `feat(mesa-online): mostrar fichas aos jogadores`.

### Task 4: serviço da mesa

**Files:** Modify `src/app/features/game-table/services/table-session.service.ts`.

**Interfaces (Produces):** `bringTokenToFront(id)`, `sendTokenToBack(id)`, `bringDropToFront(id)`, `sendDropToBack(id)`,
`setTokenLocked(id, locked)`, `flipToken(id, axis: 'x' | 'y')`, `rotateTokenTo(id, deg)`, `resetTokenTransform(id)`,
`assignToken(entryId, userId: string | null)`, `assignablePlayers` (computed `{ userId, label }[]`), `presented` (signal),
`setPresented(id, active, sheetId?, part?)`; `sheetAccess` passa por `presentedAccess`; movimentos ignoram travados
(inclusive WASD e grupo).
- [ ] Implementar; `npm run build`. Commit junto com a Task 5.

### Task 5: mapa — duplo clique, botão direito, transformação, cadeado e alça de girar

**Files:** Modify `components/map-layers/tokens-layer/*`, `drops-layer/*`, `components/map-stage/map-stage.ts|html`,
`game-table.ts` (`openToken`).
- Camadas emitem `tokenMenu`/`dropMenu` `{ event: MouseEvent, id }` no `contextmenu` (sempre `preventDefault`).
- Imagem do token com `transform: rotate(..) scale(±1, ±1)`; cadeado `lock` quando travado; alça `rotate_right` no
  token selecionado que a conta edita (modo `'rotate'` em `TokenPointerDown`), gesto `rotate` no `MapStage` com prévia
  local (`rotatePreview` input da camada), Shift = passos de 15°, um `rotateTokenTo` ao soltar.
- Token travado não inicia arraste e não entra no grupo.
- `openToken`: `canEdit` → janela "Token"; senão, ficha se `canOpenSheet`.
- [ ] `npm run build`; commit `feat(mesa): duplo clique nas opções, giro livre e trava do token`.

### Task 6: menu de contexto e "mostrar" na página da mesa

**Files:** Create `components/token-menu/token-menu.ts|html`; Modify `game-table.ts|html`.
- `TokenMenu` (mat-menu, âncora invisível na posição do clique): itens da tabela do spec §6.2, com submenus
  Transformação, Atribuir a, Mostrar inventário (+ "Loja aberta").
- `SHOW_TARGETS` substitui `SHOWCASE_TYPES`; botão `live_tv` vira menu (Na transmissão / Para os jogadores).
- Fechar a janela do mestre para os dois destinos. Jogador: effect em `session.presented` abre as novas e fecha as removidas.
- [ ] `npm run build`, specs da mesa afetados, eslint. Commit `feat(mesa): menu de contexto do token`.

### Task 7: documentação

- `docs/regras/mesa-de-jogo.md`, `docs/regras/mesa-online.md`, `docs/GUIA-DA-MESA.md`, `docs/regras/estado.md`.
- [ ] Commit `docs(mesa): menu de contexto, trava, giro e mostrar aos jogadores`.
