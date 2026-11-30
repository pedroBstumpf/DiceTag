# Ficha de guilda — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** terceiro tipo de ficha (guilda) na mesa local e online: modelo próprio, janela própria com aba Hierarquia,
membros escolhidos pelo mestre, rolagem pela guilda.

**Architecture:** `GuildSheet` mora em `TableEntry.guild` (kind `'guild'`), com comandos próprios (`patchGuild`,
`setGuildMembers`). Para reaproveitar inventário, anotações, equipados e rolagens sem duplicar, a sessão expõe a guilda
às peças comuns por uma **projeção pura** `guildAsSheet(guild): CharacterSheet` (níveis dobrados, defeito como lista de
um, pesquisas como estudos) e traduz de volta as gravações dessas peças (`inventory`, `notes`, `eiros`, `relations`,
`studies` → `researches`) num `patchGuild`. O servidor usa a mesma projeção nas rolagens.

**Tech Stack:** Angular 21 (zoneless, OnPush, signals), Tailwind 4, Material, Vitest; servidor Node + zod.

**Spec:** `docs/superpowers/specs/2026-11-30-ficha-guilda-design.md`

## Global Constraints

- Regras puras em `core/models`, `state/`, `utils/` sem Angular (o servidor importa via `server/src/domain/index.ts`).
- Comando leva o valor final; patch por campo com `null` = apagar; dados novos opcionais com padrão na leitura.
- Comando novo em `TABLE_COMMANDS` exige esquema em `command-schemas.ts` e regra em `command-rules.ts`.
- OnPush + signals; Tailwind; textos e comentários em PT-BR; ouro só no destaque.
- Nenhuma biblioteca nova. Validação: `npm run build`, specs afetados, `server/`: `npm run typecheck` + testes afetados.
- Valores fixos: níveis guardados 1–6 (defeito −1…−6), `GUILD_LEVEL_STEP` = 2; `GUILD_RANK_MAX_MEMBERS` = 7;
  barras `guild-defense` Defesa `#ef4444`, `guild-intrigue` Intriga `#22c55e`, `guild-magic` Magia `#4f86f7`,
  `guild-wealth` Riqueza `#a855f7`, `guild-population` População `#eab308`, 24/24; 3 temas; 3 pesquisas.

## Review Focus

1. Jogador que não é membro: não recebe a guilda (projeção), não edita (`patchGuild` recusado), não rola por ela.
2. Membro tentando mudar o máximo das barras, o SN das pesquisas ou a lista de membros: recusado no servidor.
3. Membro pondo na hierarquia um NPC que não vê (para descobrir nome/imagem): recusado no servidor.
4. Guilda antiga/sem dados (`guild` ausente): abre com 3 temas, 5 barras, 3 pesquisas, Background/Jornal.
5. Excluir guilda / tirar card de imagem / excluir linha: imagens apagadas; personagem excluído some da hierarquia.

---

### Task 1: Modelo da guilda (puro) + spec

**Files:** Create `src/app/core/models/guild.model.ts`, `guild.model.spec.ts`. Modify `table-session.model.ts`
(`TableEntryKind` + `'guild'`, `TableEntry.guild?`, `memberUserIds?`, `TABLE_ENTRY_META.guild` = `{ icon: 'castle',
label: 'Guilda', color: 'text-emerald-300' }`). Export via `server/src/domain/index.ts`.

**Produces:** `GuildAspect`, `GuildTheme`, `GuildMember`, `GuildRank`, `GuildSheet`, `GUILD_STATUS_BARS`,
`GUILD_LEVEL_STEP`, `GUILD_RANK_MAX_MEMBERS`, `GUILD_RESEARCH_COUNT` (= 3), `defaultGuild()`, `normalizeGuild(raw)`,
`withGuildBars(bars)`, `isGuildBar(bar)`, `guildValue(level)` (= level × 2), `guildAsSheet(guild): CharacterSheet`,
`guildBlobIds(guild): string[]`.

- [ ] Specs: `normalizeGuild(undefined)` → 3 temas com `flaw` vazio (`level -1`), 5 barras 24/24, 3 pesquisas,
  notas com `background`/`journal`, hierarquia `[]`; barras salvas mantêm valor/máximo; `guildAsSheet` dobra tags
  (3 → 6) e defeito (−2 → −4), defeito sem texto fica fora, `studies` = `researches`, sem `magic`; `guildBlobIds`
  junta imagem, inventário e cards de imagem.
- [ ] Implementar; rodar `npx ng test --watch=false --include=src/app/core/models/guild.model.spec.ts`.

### Task 2: Comandos e permissões (puros) + specs

**Files:** Create `state/guilds.ts`, `guilds.spec.ts`. Modify `state/commands.ts`, `state/sheets.ts` (generalizar
`applySheetPatch` em `applyFieldPatch<T>`), `state/inventory.ts` (holder da guilda), `state/permissions.ts` (+spec),
`state/sync.ts` (+spec), `state/table-state.ts` (normalizar guildas, se necessário).

**Produces:** `GuildPatch`, `guildPatchOf(patch)`, `patchGuild(state, { entryId, patch })`,
`setGuildMembers(state, { entryId, userIds })`, `isGuildMember(entry, viewer)`; `canEdit` (guilda = mestre, membro
ou mesa local); `sheetAccess` (guilda: tudo ou nada); `inventoryHolder` aceita guilda (`keepEmpty: false`) e grava em
`entry.guild`; `isSheetTyping` aceita `patchGuild` só com `relations|themes|researches|notes|hierarchy`, chave
`guild:<id>:<campos>`.

- [ ] Specs: patch por campo não apaga outro; `null` apaga `blobId`; patch vazio/entrada não-guilda = mesmo estado;
  membros por valor final; `transferItem` personagem → guilda e guilda → personagem; `canEdit`/`sheetAccess` para
  mestre, membro, não-membro, mesa local; rajada da guilda.
- [ ] Implementar; rodar os specs de `state/`.

### Task 3: Sessão (fachada) — leitura, gravação, rolagem, exclusão

**Files:** Modify `services/table-session.service.ts`, `core/services/sheet-store.ts` (`SheetData.kind`/`SheetLevel`
com `'guild'`).

**Produces:** `guilds` (computed, as visíveis: mestre todas; jogador as de que é membro; local todas),
`guildOf(entry): GuildSheet`, `updateGuild(id, patch: Partial<GuildSheet>)`, `setGuildMembers(id, userIds)`,
`setGuildImage(id, file)`, `addGuildImageMember(id, rankId, file)`, `removeGuildBlob(blobId)`.
`sheetOf`/`sheetData` devolvem a projeção (`kind: 'guild'`, `level: 'guild'`, `bars`/`tags` da guilda);
`updateSheet(guildId, patch)` traduz para `patchGuild`; `updateStatus(guildId, …)` grava `bars` (com
`withGuildBars`)/`tags`; `setSheetImage` → `setGuildImage`; `studyTagsOf` aceita guilda (tema "Pesquisas e
Construções"); `removeEntry` apaga `guildBlobIds`; `addEntry('guild')` cria com `guild: defaultGuild()`.

- [ ] Build passa; spec da fachada (`table-session.service.spec.ts`) continua passando.

### Task 4: Peças comuns aceitam guilda

**Files:** Modify `sheet-inventory.ts|html` ("Dar para…" — personagem: personagens + guildas que edita; guilda:
personagens; sem largar no mapa para guilda), `sheet-notes.ts` (sem mudança se `sheetOf` projeta),
`level-pips.ts` (input `step`, padrão 1: número e rótulos × step), `quick-roll.ts` (input `forSheet`), `action-bar.ts`
(guildas no "Agindo" do mestre; sem criar ação com guilda agindo).

- [ ] Build passa.

### Task 5: Janela da guilda + Hierarquia + painel

**Files:** Create `components/guild-sheet/guild-sheet.ts|html`, `components/guild-hierarchy/guild-hierarchy.ts|html`.
Modify `side-panel.ts|html` (seção "Guildas", "+" do mestre), `game-table.ts|html` (tipo de janela `guild`, 880×700).

- Abas Ficha · Inventário · Anotações · Hierarquia; aviso "editando"; "Rolar pela guilda" (abre `QuickRoll` com
  `forSheet`); Membros (só mestre, caixas com `session.players`); Básico; Status (5 barras + etiquetas);
  Relações; 3 temas (aspectos com `LevelPips step=2`, um defeito, objetivo); Equipados; Pesquisas e Construções.
- Hierarquia: linhas (cargo editável, subir/descer, excluir com confirmação se tiver cards), até 7 cards (personagem,
  NPC, imagem enviada/biblioteca; legenda do card de imagem; ×), filete dourado entre linhas, clique abre a ficha.

- [ ] Build passa; conferir lint dos arquivos novos.

### Task 6: Servidor

**Files:** Modify `server/src/realtime/command-schemas.ts` (esquema da guilda + `GUILD_SCHEMA_IS_COMPLETE`, entrada
`kind` + campos, `patchGuild`, `setGuildMembers`), `command-rules.ts` (`canEditEntry` guilda; `patchGuild` com
`playerGuildPatch`; `setGuildMembers` só mestre; `updateEntry` de jogador sem `guild`/`memberUserIds`),
`sheet-rules.ts` (`playerGuildPatch`: SN, máximo e presença das 5 barras, itens novos, membros da hierarquia
visíveis), `projection.ts` (guilda só para membros; NPCs citados na hierarquia vão com nome e token, sem ficha),
`rolls.ts` (guilda via `guildAsSheet`, treino grava `patchGuild { researches }`), `room.ts` (aviso para guilda).
Testes: `server/test/` (regras, projeção, rolagem). `src/app/core/utils/browser-copy.ts`: `memberUserIds` sai.

- [ ] Testes: não-membro recusado; membro mudando máximo/SN/membros recusado; NPC invisível na hierarquia recusado;
  projeção sem guilda para não-membro; rolagem pela guilda com níveis dobrados e treino das pesquisas.
- [ ] `npm run typecheck` e os testes afetados.

### Task 7: Documentação e validação final

- [ ] `CLAUDE.md` (estrutura, regras "Ficha de guilda"), `SPEC.md` §6.2 item 6 "feita", `server/README.md` se o
  protocolo mudar.
- [ ] `npm run build`, specs afetados, lint dos arquivos alterados, `server/` typecheck + testes afetados.
- [ ] Um commit `feat(mesa): ficha de guilda …`.
