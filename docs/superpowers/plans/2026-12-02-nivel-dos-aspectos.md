# Nível dos Aspectos em losango — plano

> Executado direto nesta sessão (o dono pediu "pode aplicar").

**Goal:** trocar os losangos de nível dos Aspectos e Defeitos (Personagem, NPC, Guilda) por um losango com o número, que sobe/desce 1 ao clicar na metade de cima/baixo.

**Spec:** `docs/superpowers/specs/2026-12-02-nivel-dos-aspectos-design.md`

## Global Constraints
- Aspecto 1..6 (`SHEET_MAX_LEVEL`); Defeito −1..−6; Guilda exibe ×2 (`GUILD_LEVEL_STEP`), guarda 1..6.
- Defeito: "subir" = mais forte (−2 → −3).
- Textos em PT-BR; OnPush; Tailwind; sem biblioteca nova.

## Review Focus
- Ficha só leitura: o losango não pode mudar o nível nem acender (dentro do `fieldset` desabilitado).
- Nível no limite (6 ou 1; −6 ou −1): a metade correspondente desabilitada.
- Defeito com nível 0/antigo inválido: o passo leva ao intervalo válido.
- Guilda: o número exibido em dobro, o valor emitido em níveis guardados.

### Task 1: `stepLevel` puro
**Files:** Create `src/app/features/game-table/utils/level-step.ts` + `level-step.spec.ts`
- `stepLevel(value: number, dir: 1 | -1, negative: boolean, max: number): number` — trabalha no tamanho (|value|),
  limita a 1..max e devolve com o sinal do modo. `canStep(value, dir, max): boolean`.
- Testes: 3,+1 → 4; 6,+1 → 6; 1,−1 → 1; defeito −2,+1 → −3; −1,−1 → −1; 0,+1 → 1 (dado antigo); canStep(6,1,6) = false.

### Task 2: componente `LevelDiamond`
**Files:** Create `src/app/features/game-table/components/level-diamond/level-diamond.ts`
- Inputs: `value` (obrigatório), `max` (= `SHEET_MAX_LEVEL`), `negative`, `step` (1), `label`. Output `picked: number`.
- Losango girado 45° com o número (×step, com sinal) no meio; dois botões transparentes (metade de cima/baixo) com
  `aria-label` "Subir …"/"Baixar …", tooltip, e a metade acende em amarelo no hover (`enabled:hover`).

### Task 3: usar nas fichas
**Files:** `character-sheet.html/.ts`, `guild-sheet.html/.ts`
- Personagem/NPC: `<app-level-diamond>` entre o input e o botão de magia (Aspecto) / remover (Defeito); "Tag" → "Aspecto".
- Guilda: o mesmo nos aspectos e no defeito, com `[step]="step"`.
- Validar: `npm run build`, spec do Task 1, `npx eslint` nos arquivos alterados.
