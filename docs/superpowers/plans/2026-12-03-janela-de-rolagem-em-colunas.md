# Janela de rolagem em colunas — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a janela de rolagem (`QuickRoll`) abre larga, com colunas Temas · Itens · Etiquetas · Estudos e Treinos, dado e
modificador no topo e Espírito, Habilidades, fórmula e Rolar na base.

**Architecture:** só layout. O template `quick-roll.html` é reorganizado em três faixas (topo, colunas, base); a
classe `QuickRoll` ganha um `computed` com o número de colunas visíveis, para dimensionar a janela. Nenhuma regra de
rolagem, comando ou payload muda.

**Tech Stack:** Angular 21 (standalone, zoneless, OnPush, signals), Tailwind 4, CDK Overlay.

**Spec:** `docs/superpowers/specs/2026-12-03-janela-de-rolagem-em-colunas-design.md`

## Global Constraints

- Textos da interface e comentários em PT-BR; `// --- Seção ---` e o JSDoc da classe atualizados.
- Estilo com Tailwind no template; sem `.scss` novo; ícones `mat-icon` (Material Symbols); sem `backdrop-blur`.
- Ouro só no destaque (o botão Rolar continua o único primário); animação só `transform`/`opacity`.
- Template tipado: nada de spread ou `+`/`-` unário em expressões; use métodos/`computed`.
- `npm run build` sem erros nem avisos novos (orçamento de estilo por componente: 6kB aviso).
- Comportamento igual ao de hoje: mesma `modifier()`, `serverConfig()`, cliques (+ → − → fora), foco inicial no
  modificador e Enter rola, Esc fecha, 3d6 sem etiquetas, guilda com 4d12/3d6 e pesquisas.

## Review Focus

- **Personagem com muita coisa (ex.: 30 etiquetas, 6 itens):** a janela não passa da altura da tela; cada coluna rola
  por dentro e a base (Rolar) continua visível sem rolar a janela.
- **Ficha com só uma coluna (ex.: NPC só com temas):** a janela fica estreita (uma coluna), não uma janela larga vazia.
- **Tela estreita (375px) e janela baixa:** colunas empilham ou viram 2×2; tudo alcançável, sem estourar a largura
  (`max-w-[calc(100vw-2rem)]`).
- **Troca 2d12 → 3d6 com a janela aberta:** colunas somem e a largura volta à mínima, sem a janela "pular" para fora
  da tela (o overlay se reposiciona).
- **Guilda (`forSheet`), abrindo para baixo do botão da ficha:** a janela larga cabe e se alinha pela direita.

Estes casos são de layout e não têm teste automático no projeto (Vitest só cobre `utils/`): são conferidos no Task 2
com capturas de tela.

---

### Task 1: Layout em colunas no `QuickRoll`

**Files:**
- Modify: `src/app/features/game-table/components/quick-roll/quick-roll.html` (inteiro)
- Modify: `src/app/features/game-table/components/quick-roll/quick-roll.ts:25-40` (JSDoc, `host`) e um `computed` novo
- Modify: `docs/regras/fichas.md:216-219` (descrição da Rolagem básica)

**Interfaces:**
- Consumes: os signals e métodos já existentes de `QuickRoll` (`themeGroups`, `itemGroups`, `statusTags`, `studies`,
  `pickedMagic`, `manaCost`, `mana`, `manaShort`, `skillNames`, `formula`, `usesTags`, `dice`, `diceKinds`, `fixed`…).
- Produces: `readonly columnCount: Signal<number>` em `QuickRoll` — quantas colunas aparecem (0 a 4; 0 no 3d6).

- [ ] **Step 1: `columnCount` e largura do host em `quick-roll.ts`**

`columnCount = computed(() => usesTags() ? [themeGroups, itemGroups, statusTags, studies].filter(n => n().length).length : 0)`.
Host: tirar `w-80`; manter `block max-w-[calc(100vw-2rem)]`. A largura vem do template: classe por número de colunas
escolhida num método/`computed` (`widthClass`) com as classes completas escritas (`w-80` para 0–1, `w-[34rem]` 2,
`w-[50rem]` 3, `w-[64rem]` 4 — nunca concatenar partes). Atualizar o JSDoc da classe com o novo arranjo.

- [ ] **Step 2: Reescrever `quick-roll.html` em três faixas**

1. **Topo:** cabeçalho atual + linha com a escolha do dado e o modificador (−, campo `#fixedInput` com `appAutoFocus`
   e `(keydown.enter)="roll()"`, +).
2. **Colunas** (só se `usesTags()` e `columnCount() > 0`): contêiner `grid` com `grid-cols-1` em telas estreitas,
   `sm:grid-cols-2` e o número real de colunas a partir de `lg` (classe completa por contagem, via o mesmo `computed`
   do Step 1); `min-h-0 flex-1`, divisórias `border-white/5` entre colunas. Cada coluna: título no estilo dos
   `h4` atuais (Temas · Itens · Etiquetas · Estudos e Treinos, os mesmos rótulos de hoje, também na guilda) e corpo com
   `overflow-y-auto`. Conteúdo de cada coluna = o bloco atual correspondente, sem mudar os botões:
   - Temas: grupos por tema; no pé, o bloco "Poder das tags mágicas" (sem a linha de gasto, que vai para a base).
   - Itens: grupos por item; no pé, o interruptor "Somar itens ao total".
   - Etiquetas: as de status. Estudos e Treinos: os estudos.
   Coluna vazia não é renderizada (`@if`).
3. **Mensagens** no lugar das colunas: 3d6 → a atual; 2d12 sem nada → a atual ("Sem tags para somar…").
4. **Base:** à esquerda o gasto de Espírito (só com `pickedMagic().length`, mesmo texto e cor de insuficiente de hoje)
   e o `app-skill-reminder` (flex-1, `min-w-0`); à direita fórmula + botão Rolar (classes atuais).

A janela: `glass flex max-h-[80vh] flex-col`, as colunas ocupam o meio e só elas rolam.

- [ ] **Step 3: Atualizar `docs/regras/fichas.md` (Rolagem básica)**

Acrescentar: janela em colunas (Temas, Itens, Etiquetas, Estudos e Treinos; vazias somem), dado e modificador no
topo, Espírito/Habilidades/Rolar na base, largura pelo número de colunas.

- [ ] **Step 4: Validar**

Run: `npm run build` → "Application bundle generation complete", sem erro nem aviso novo de orçamento.
Run: `npx eslint src/app/features/game-table/components/quick-roll/` → sem saída.

- [ ] **Step 5: Commit**

```bash
git add src/app/features/game-table/components/quick-roll docs/regras/fichas.md
git commit  # feat(mesa): janela de rolagem em colunas — corpo com o que mudou; Refs #57
```

### Task 2: Conferência visual e ajustes

**Files:**
- Modify (só se a conferência pedir): `quick-roll.html`, `quick-roll.ts`, `action-bar.ts:84-87` (`rollPositions`)

**Interfaces:**
- Consumes: `columnCount` do Task 1.

- [ ] **Step 1: Capturas** (perguntar ao dono antes de subir o `ng serve`; memória curta)

Mesa local, personagem com temas (inclui uma tag mágica e um defeito), 2+ itens equipados com etiquetas, 8+ etiquetas
de status e 2 estudos. Capturas (Chrome headless + CDP, como em `local-tooling`): 1440×900 e 375×740, em 2d12 e 3d6;
uma ficha só com temas; a rolagem da guilda.

- [ ] **Step 2: Conferir cada item da Review Focus nas capturas e corrigir o que falhar**

- [ ] **Step 3: Validar de novo (build + eslint, como no Task 1) e commit dos ajustes, se houver**

```bash
git commit  # fix(mesa): ajustes de layout da janela de rolagem; Refs #57
```
