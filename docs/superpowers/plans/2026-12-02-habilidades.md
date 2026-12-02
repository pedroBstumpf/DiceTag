# Habilidades da mesa — plano

> Executado direto nesta sessão (o dono aprovou o desenho e pediu para continuar).

**Goal:** lista de Habilidades por mesa (só o mestre edita), dois espaços por Aspecto (níveis 3 e 6), lembrete na
rolagem e a aba "Habilidades" das fichas renomeada para "Automações".

**Architecture:** dados em `TableState.skills` e `ThemeTag.skills`; comandos puros em `state/skills.ts`, regras de
texto em `utils/skills.ts`; servidor confere esquema, "só o mestre" e a trava do Jogador em `playerSheetChange`.

**Spec:** `docs/superpowers/specs/2026-12-02-habilidades-design.md`

## Global Constraints
- `SKILL_SLOT_LEVELS = [3, 6]`; `SKILL_NAME_MAX = 40`; `SKILL_TEXT_MAX = 4000`; `MAX_SKILLS = 200`.
- Modificadores: `@` + operador (`+ - − x × * / ÷`) + número; normalizados para `+ - × ÷`.
- Nada aplicado nas rolagens. Campo gravado `WorldItem.abilities` não muda de nome.
- OnPush, signals, Tailwind, textos PT-BR, sem biblioteca nova.

## Review Focus
- Jogador tentando trocar/tirar uma Habilidade já escolhida (servidor recusa; tela não oferece).
- Jogador preenchendo o espaço do nível 6 com o Aspecto no nível 5 (recusado).
- Habilidade excluída da lista com fichas que a usam (some da ficha, sem erro).
- Mesma Habilidade nos dois espaços = Nível 2; em Aspectos diferentes = Nível 1 em cada.
- Texto com `@` solto ou `@abc` (não é modificador; fica como texto).

### Task 1: modelo + regras puras
**Files:** create `core/models/skill.model.ts`; modify `table-session.model.ts` (`TableState.skills`, `ThemeTag.skills`);
create `features/game-table/utils/skills.ts` + spec; create `features/game-table/state/skills.ts` + spec; register
commands in `state/commands.ts`.
- Specs: `skillName(' Golpe Duplo ')` = `'GolpeDuplo'`; `skillModifiers('a @+2 b @x3 @/2 @−1 @abc')` =
  `[+2, ×3, ÷2, -1]`; `aspectSkills` com `['a','a']` → `[{a, level 2}]`, `['a','b']` → dois Nível 1, id sumido ignorado;
  `slotUnlocked(3,0)` true, `slotUnlocked(5,1)` false; comandos add/update/remove (sem efeito = mesmo objeto);
  `skillSlotsChangeAllowed`: preencher vazio com nível ok → null; nível baixo → motivo; trocar/tirar → motivo;
  Habilidade inexistente → motivo; Aspecto novo com Habilidade no nível 3 → null.

### Task 2: servidor
**Files:** `server/src/domain/index.ts` (exportar), `command-schemas.ts` (3 comandos + `skills` no `themeTag`),
`command-rules.ts` (gmOnly + limite), `sheet-rules.ts` (`playerSheetChange` chama `skillSlotsChangeAllowed`) + testes.
- Validar: `npm run typecheck` e os testes afetados em `server/`.

### Task 3: sessão + janela da lista + botão
**Files:** `table-session.service.ts` (`skills`, `addSkill/updateSkill/removeSkill`, `aspectSkillNames`, `skillReminder`),
create `components/skill-list/skill-list.ts|.html`, `tool-bar` (botão + output), `game-table.ts|.html` (janela `skills`).

### Task 4: espaços nos Aspectos + lembrete
**Files:** `character-sheet.html|.ts` (espaços, menu de escolha, chip com card), `quick-roll` (card de lembrete),
`game-table` (lembrete das Automações).

### Task 5: Automações + documentação
**Files:** textos e nomes internos da aba (character-sheet, action-bar, side-panel, session, `state/npc-abilities.ts` →
`npc-automations.ts`); CLAUDE.md, SPEC.md §6.2 se couber.
- Validar: `npm run build`, specs afetados, `npx eslint` nos arquivos alterados, `npm run typecheck` no servidor.
