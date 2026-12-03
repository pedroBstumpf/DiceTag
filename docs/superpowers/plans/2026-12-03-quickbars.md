# Quickbars Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 5 barras de 10 espaços por conta, montadas à mão por arrastar e soltar, guardadas no `TableState`.

**Architecture:** Dado `TableState.quickbars` (userId → barras de `QuickbarRef | null`), um comando puro `setQuickbar`
(barra inteira, valor final), regra pura `canPinToQuickbar` usada pela tela e pelo servidor, projeção por conta no
servidor. A barra de ações lê `session.quickbarSlots()`; a página da mesa decide o que o clique faz.

**Tech Stack:** Angular 21 (signals, OnPush), Vitest, servidor Node + zod.

**Spec:** `docs/superpowers/specs/2026-12-03-quickbars-design.md`

## Global Constraints

- `QUICKBAR_COUNT = 5`, `QUICKBAR_SLOTS = 10`, `QUICKBAR_DRAG_TYPE = 'application/x-dicetag-quickbar'`.
- `state/` e `core/models/` sem Angular; comando leva o valor final; payload serializável.
- Servidor: `strictObject`, `userId` carimbado por `ctx.viewer.userId`.
- Textos e comentários em PT-BR; componentes OnPush; nada de `state.update` direto.

## Review Focus

- Jogador soltando objeto que não pode ver (Lore não revelada, NPC alheio, som) → recusado na tela e no servidor.
- Objeto apagado depois de posto na barra → espaço aparece vazio, clique não faz nada.
- Primeira mudança numa barra ≠ 1 sem barras salvas → a barra 1 inicial é gravada antes (não se perde).
- Estado de jogador nunca leva barras de outra conta.
- Mesa antiga sem `quickbars` / com forma inválida → abre (normalize).

---

### Task 1: Modelo e regras puras (`state/quickbar.ts` + spec)

**Files:** Modify `src/app/core/models/table-session.model.ts`, `state/commands.ts`, `state/table-state.ts`;
Create `state/quickbar.ts`, `state/quickbar.spec.ts`.

**Produces:**
- `QuickbarRef`, `Quickbar`, `QUICKBAR_COUNT`, `QUICKBAR_SLOTS`, `QUICKBAR_DRAG_TYPE`, `TableState.quickbars?`.
- `normalizeQuickbars(raw): Record<string, Quickbar[]>`; `emptyQuickbars(): Quickbar[]`.
- `setQuickbar(state, { userId, bar, slots }): TableState` (igual = mesmo objeto; bar fora de 0–4 = mesmo).
- `sameRef(a, b): boolean`.
- `canPinToQuickbar(ref, state, viewer, loreVisible: (id) => boolean): boolean`.
- `ownQuickbars(state, userId): Record<string, Quickbar[]>` (só a chave da conta).

Tests: grava barra na conta e cria as outras vazias; igual devolve o mesmo objeto; barra inválida ignorada;
espaços cortados em 10; normalize corrige formas; canPin: mestre tudo; jogador sem som, automação só de ficha dele,
lore pelo `loreVisible`, guilda só membro, NPC só controlado ou presente no estado; ownQuickbars filtra.

### Task 2: Servidor

**Files:** `server/src/realtime/command-schemas.ts`, `command-rules.ts`, `entry-access.ts` (novo: `canEditEntry`
sai de command-rules, que reexporta, para a projeção não importar as regras), `projection.ts`,
`server/src/domain/index.ts`; testes em `server/test/`.

- Esquema: `setQuickbar: strictObject({ userId: accountId, bar: int 0–4, slots: array(ref|null).max(10) })`.
- Regra: carimba userId; jogador: cada ref nova (não presente na barra salva) passa em `canPinToQuickbar` com o
  estado projetado (`projectState(ctx.state, viewer, ctx.playerScene())`) e `loreVisible` pelo `ctx.world`.
- Projeção: `quickbars: ownQuickbars(state, viewer.userId)`.

### Task 3: Sessão

**File:** `services/table-session.service.ts`.
- `quickbarKey`, `myQuickbars`, `activeQuickbar`, `quickbarSlots`, `setQuickbarSlot`, `moveQuickbarSlot`,
  `canPin(ref)`, `armFx(fx, label)` (o `armEffect` usa ele), `hotbar` removido.

### Task 4: Barra e página

**Files:** `components/action-bar/*`, `game-table.ts/html`.
- Setas, contador, arrastar/soltar, menu de clique direito, `activated` output; `GameTablePage.activateSlot(ref)`.

### Task 5: Origens de arraste

**Files:** `side-panel.*`, `sound-list.*`, `character-sheet` (aba Automações), `worldbuild/.../explorer.*`, `fx-picker.*`.

### Task 6: Documentação

`docs/regras/fichas.md`, `mesa-de-jogo.md`, `mesa-online.md`, `ARCHITECTURE.md`, `docs/GUIA-DA-MESA.md`.
