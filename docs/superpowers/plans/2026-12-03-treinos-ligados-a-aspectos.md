# Treinos ligados a Aspectos — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Estudos/Treinos ligados a Aspectos e Defeitos treinam sozinhos ao usar a tag e sobem/reduzem o nível ao
completar; estudo livre cria o Aspecto no tema da mesma posição.

**Architecture:** um campo opcional `tagId` em `CharacterStudy`; toda a regra numa função pura
(`utils/studies.ts`) usada pela mesa local (`TableSessionService.trainStudies`) e pelo servidor (`rolls.ts`); a ficha
ganha o autocomplete no nome do estudo e a janela de rolagem esconde os estudos ligados.

**Tech Stack:** Angular 21 (signals, OnPush), Angular Material (`MatAutocompleteModule`), Vitest; servidor Node + zod.

**Spec:** `docs/superpowers/specs/2026-12-03-treinos-ligados-a-aspectos-design.md`

## Global Constraints

- SN ligado = `|nível| × 6` (`STUDY_SN_PER_LEVEL = 6`); Aspecto máximo `SHEET_MAX_LEVEL` (6); 30 Aspectos por tema.
- Textos exatos dos avisos: `⭐ {nome} subiu para o nível {n}!` · `⭐ Defeito {nome} diminuiu para −{n}!` (sinal
  "−", U+2212) · `⭐ Defeito {nome} superado!` · `⭐ Novo Aspecto: {nome} (nível 1)!` ·
  `⚠ {nome} completou, mas o tema já tem 30 Aspectos.` Guilda: `⭐ {nome} subiu de nível!` (`levelUpText`, igual hoje).
- Arquivos de `utils/`, `state/` e `core/models/` usados pelo servidor não importam Angular.
- Dados novos opcionais; ficha antiga abre igual. Comando sem efeito / função sem mudança devolve o mesmo objeto.
- PT-BR em comentários e textos; JSDoc + `// --- Seção ---`; OnPush; template sem spread nem `+`/`-` unário.
- Commits Conventional em PT-BR com `Refs #59`, um por tarefa.

## Review Focus

- **Rolagem que usa o Aspecto e também marca o estudo** (mesa local): treina uma vez só, não duas.
- **Mesa online com ação salva** (`useAction`): o servidor treina pelo `attributes` (ids de tema); o local também — os
  dois devolvem o mesmo SA/nível para a mesma rolagem.
- **Ficha antiga com estudo livre completo** (SA ≥ SN) treinada de novo: cria o Aspecto, sem quebrar.
- **Aspecto apagado depois de ligado:** o estudo aparece como livre na ficha e na janela, sem erro.
- **Jogador na mesa online ligando um estudo:** o servidor aceita (só muda `tagId`/`text`), e continua recusando SN.

Cada linha tem teste no Task que é dono do código (indicado lá).

---

### Task 1: Modelo e regra pura

**Files:**
- Modify: `src/app/core/models/table-session.model.ts:354-372` (`CharacterStudy.tagId?`, constantes)
- Create: `src/app/features/game-table/utils/studies.ts`
- Test: `src/app/features/game-table/utils/studies.spec.ts`

**Interfaces — Produces:**
- `CharacterStudy.tagId?: string`; `STUDY_SN_PER_LEVEL = 6`; `SHEET_MAX_THEME_TAGS = 30` (no modelo).
- `interface StudyLink { tag: ThemeTag; flaw: boolean; themeIndex: number }`
- `linkedTagOf(study: CharacterStudy, themes: readonly CharacterTheme[]): StudyLink | null` (null = sem `tagId` ou
  tag inexistente)
- `studyGoal(study, themes): number` — ligado: `|nível| × 6`; livre: `study.sn`
- `studyMaxed(study, themes): boolean` — ligado a Aspecto no nível 6
- `trainedTagIds(sheet: CharacterSheet): Set<string>` — ids das tags com estudo ligado (vínculo válido)
- `type StudyEvent = { kind: 'aspect-up'; name: string; level: number } | { kind: 'flaw-down'; name: string; level: number } | { kind: 'flaw-gone'; name: string } | { kind: 'aspect-new'; name: string } | { kind: 'theme-full'; name: string }`
- `trainSheetStudies(sheet: CharacterSheet, trained: ReadonlySet<string>, gain: number, newTagId: (studyId: string) => string): { sheet: CharacterSheet; events: StudyEvent[] }`
  — treina estudos com texto cujo `id` OU `tagId` (vínculo válido) está em `trained`; uma vez por estudo; sem mudança
  devolve o mesmo `sheet` e `[]`.
- `studyEventsText(events: readonly StudyEvent[]): string` — um aviso por linha (`\n`), textos das Global Constraints.

- [ ] **Step 1: Escrever `studies.spec.ts`** (ficha de teste: 3 temas; tema 0 com Aspecto `lamina` "Lâmina" nível 2 e
  Defeito `raiva` "Raiva" −2; `newTagId = (id) => 'novo-' + id`). Casos:
  - `linkedTagOf` acha Aspecto e Defeito (flaw true, themeIndex 0); `tagId` órfão → null.
  - `studyGoal`: ligado a `lamina` → 12; a `raiva` → 12; livre com `sn: 4` → 4. `studyMaxed` com Lâmina 6 → true.
  - Aspecto sobe com sobra: estudo `{tagId:'lamina', sa:11}`, `trained={'lamina'}`, gain 2 → Lâmina nível 3, SA 1,
    eventos `[{kind:'aspect-up', name:'Lâmina', level:3}]`.
  - Treina pelo id do estudo também, e uma vez só: `trained={'study-1','lamina'}`, sa 0, gain 1 → SA 1.
  - Aspecto no 6 não treina: mesmo objeto `sheet`, `[]`.
  - Defeito reduz: `{tagId:'raiva', sa:11}`, gain 1 → Raiva −1, SA 0, `[{kind:'flaw-down', name:'Raiva', level:-1}]`.
  - Defeito some: Raiva −1, `{tagId:'raiva', sa:5}`, gain 1 → Raiva fora de `flaws`; estudo `{id, text:'', sa:0, sn:0}`
    sem `tagId`; `[{kind:'flaw-gone', name:'Raiva'}]`.
  - Livre cria Aspecto no tema da posição: estudo índice 1 `{text:'Fogo', sa:3, sn:4}`, gain 2 →
    `themes[1].tags` termina com `{id:'novo-study-2', text:'Fogo', level:1}`; estudo `tagId:'novo-study-2'`, SA 1;
    `[{kind:'aspect-new', name:'Fogo'}]`.
  - Livre sem SN (sn 0): só soma SA, sem eventos.
  - Tema cheio: tema 1 com 30 tags → não cria; SA 5; `[{kind:'theme-full', name:'Fogo'}]`.
  - Falha crítica com SA 0: mesmo objeto. Estudo sem texto: não treina.
  - Órfão: `{tagId:'apagada', text:'Velha', sn:0}` treinado por `'study-1'` → só SA (comporta-se como livre).
  - `trainedTagIds`: `{'lamina'}` com um estudo ligado e outro órfão.
  - `studyEventsText`: os cinco textos exatos, unidos por `\n`.
- [ ] **Step 2: Rodar e ver falhar** — `npx ng test --watch=false --include=src/app/features/game-table/utils/studies.spec.ts` → FAIL (módulo não existe).
- [ ] **Step 3: Implementar** o modelo e `studies.ts` (laço "enquanto SA ≥ SN e SN > 0"; o estudo livre vira ligado e
  o laço continua com SN 6). Atualizar o JSDoc de `CharacterStudy` ("SN: o do mestre no estudo livre; ligado, calculado").
- [ ] **Step 4: Rodar e ver passar** — mesmo comando → PASS; e `npx ng test --watch=false --include=src/app/features/game-table/utils/dice.spec.ts` → PASS.
- [ ] **Step 5: Commit** — `feat(ficha): regra dos estudos ligados a aspectos e defeitos` (Refs #59).

### Task 2: Mesa local (serviço e janela de rolagem)

**Files:**
- Modify: `src/app/features/game-table/services/table-session.service.ts` (`trainStudies` ~1992, `quickRoll` ~909,
  `studyTagsOf` ~1973, novo `trainedTagIdsOf`)
- Modify: `src/app/features/game-table/components/quick-roll/quick-roll.ts` / `.html` (ícone na coluna Temas)
- Test: `src/app/features/game-table/services/table-session.service.spec.ts` (perto da linha 300)

**Interfaces:** Consumes Task 1. Produces: `trainedTagIdsOf(sheetId: string | null | undefined): Set<string>`
(público, no serviço); `trainStudies` devolve `string[]` = as linhas de aviso (`studyEventsText(...).split('\n')` ou
`levelUpText` na guilda), que `QuickRoll` já mostra com `levelUpText` → trocar para `lines.join('\n')`.

- [ ] **Step 1: Teste no spec do serviço** (mesa local, personagem com Aspecto "Lâmina" 1 e estudo ligado
  `{tagId, sa: 5}`): `quickRoll` com `config.attributes` contendo o id da Lâmina e resultado 12+ (use o mesmo jeito de
  fixar o sorteio que o teste da linha ~300) → Lâmina nível 2, SA 0, e o chat tem `⭐ Lâmina subiu para o nível 2!`.
  Também: `studyTagsOf` não lista o estudo ligado; `trainedTagIdsOf` contém o id da Lâmina.
- [ ] **Step 2: Rodar e ver falhar** — `npx ng test --watch=false --include=src/app/features/game-table/services/table-session.service.spec.ts` → FAIL.
- [ ] **Step 3: Implementar.** `trainStudies(sheetId, trainedIds, roll)`: guilda → laço antigo com `trainStudy` +
  `levelUpText`; personagem → `trainSheetStudies(data.sheet, new Set(trainedIds), gain, () => newId())`, grava com
  `updateSheet(sheetId, { themes, studies })` só se o `sheet` mudou, chat com `studyEventsText`. Em `quickRoll`
  (local), treinar com `[...studies, ...(config?.attributes ?? []).map(baseTagId)]`. `studyTagsOf`: personagem sem os
  estudos com vínculo válido (`linkedTagOf`). `QuickRoll`: nos botões da coluna Temas, ícone `school`
  (`!size-3.5 !text-[14px] text-amber-300`) quando `trainedTagIds().has(tag.id)`, com `matTooltip` "Treinado por um
  estudo: usar já treina" (no host do ícone, não no botão, que já tem dica).
- [ ] **Step 4: Rodar e ver passar** — o spec do serviço e o `quick-roll` no build: `npm run build` → sem erros.
- [ ] **Step 5: Commit** — `feat(mesa): treinar estudos ligados ao usar o aspecto na mesa local` (Refs #59).

### Task 3: Servidor

**Files:**
- Modify: `server/src/realtime/command-schemas.ts:106` (`study` + `tagId: id.optional()`; usar `SHEET_MAX_THEME_TAGS`
  no `.max(30)` dos temas, se o modelo já exporta)
- Modify: `server/src/realtime/rolls.ts:199-215`; `server/src/domain/index.ts` (exportar `trainSheetStudies`,
  `studyEventsText`)
- Test: `server/test/table-rules.test.ts:856-869` (atualizar) e casos novos no mesmo `describe`

**Interfaces:** Consumes Task 1.

- [ ] **Step 1: Testes.** (a) O caso existente "estudo ligado acumula SA…" passa a esperar o Aspecto novo: Esgrima
  (livre, SA 2, SN 3) + crítico/12+ → `themes[0].tags` com `{ text: 'Esgrima', level: 1 }` e chat
  `⭐ Novo Aspecto: Esgrima (nível 1)!`. (b) Estudo ligado a um Aspecto de Ana, rolagem com `roll([idDoAspecto])` sem
  `studies` → treina e sobe. (c) Jogador grava estudo com `tagId` novo (mesmo SN) → `ok`; mudando SN → recusa (o caso
  da linha 551 continua). (d) Guilda: `guild-rules.test.ts:146` continua passando sem mudança.
- [ ] **Step 2: Rodar e ver falhar** — `cd server && npx vitest run test/table-rules.test.ts` → FAIL nos novos.
- [ ] **Step 3: Implementar.** Em `rolls.ts`: `source.entry.kind === 'guild'` → caminho antigo; personagem/NPC com
  `saveSheet` → `trainSheetStudies(source.sheet, studyIds, gain, (sid) => \`${messageId}-${sid}\`)`; se mudou,
  `saveSheet(result.sheet)`; avisos com `studyEventsText` no `addChatMessage` `-nivel` de hoje.
- [ ] **Step 4: Rodar e ver passar** — `npx vitest run test/table-rules.test.ts test/guild-rules.test.ts test/realtime.test.ts` → PASS; `npm run typecheck` → sem erros.
- [ ] **Step 5: Commit** — `feat(mesa-online): servidor treina estudos ligados e sobe o nível` (Refs #59).

### Task 4: Ficha (autocomplete e card ligado) e documentação

**Files:**
- Modify: `src/app/features/game-table/components/character-sheet/character-sheet.ts:475-490` e `.html:452-513`
- Modify: `docs/regras/fichas.md:53-56`

**Interfaces:** Consumes Task 1 (`linkedTagOf`, `studyGoal`, `studyMaxed`, `trainedTagIds`).

- [ ] **Step 1: Componente.** `studyOptions(study)`: Aspectos e Defeitos da ficha com texto, filtrados pelo texto
  digitado (sem maiúsculas/acentos? só `toLowerCase().includes`), sem os já ligados a outro estudo; agrupados
  `{ label: 'Aspectos' | 'Defeitos', options: { id, text, level, theme }[] }`. `linkStudy(id, tag)` →
  `updateStudy(id, { tagId, text })`. `unlinkStudy(id)` → grava o estudo sem `tagId` (objeto sem a chave).
  Ao digitar: texto diferente do nome da tag ligada → sem `tagId`. No `blur`: texto igual (trim, sem maiúsculas) ao de
  um Aspecto/Defeito livre → liga. `studyPercent` usa `studyGoal`.
- [ ] **Step 2: Template.** `matAutocomplete` no input do nome (`mat-optgroup` por grupo; opção "Lâmina · Tema 1 · 2");
  linha "Treina: {nome} · nível {n}" (Defeito: "Defeito {nome} · −{n}") com `link` e botão × (`aria-label`
  "Desfazer vínculo"); SN ligado mostra `studyGoal`, desligado, `title` "Nível × 6"; "nível máximo" com `studyMaxed`;
  livre: dica "Aspecto novo: nasce no Tema {i+1} ao completar". Texto de ajuda do fim da seção reescrito com a regra nova.
  O destaque "Subiu de nível!" vira "Completo: sobe na próxima rolagem que treinar".
- [ ] **Step 3: Docs.** `fichas.md`: reescrever o item **Estudos e Treinos** com o vínculo, SN calculado, treino
  automático, subida/redução, Aspecto novo no tema da posição, avisos e guilda igual.
- [ ] **Step 4: Validar** — `npm run build` → sem erros nem avisos novos (orçamento de estilo do `character-sheet`);
  `npx eslint src/app/features/game-table/components/character-sheet/` → sem saída; `npx ng test --watch=false --include=src/app/features/game-table/**/*.spec.ts` → PASS.
- [ ] **Step 5: Commit** — `feat(ficha): ligar estudo a aspecto ou defeito pelo nome` (Refs #59).
