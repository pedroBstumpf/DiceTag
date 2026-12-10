# Peças centrais da UX (janelas, layout da mesa, mapa)

Regras detalhadas, tiradas do `CLAUDE.md` (que tem o índice). Leia quando a tarefa tocar neste assunto e
atualize aqui quando a regra mudar.

## `FloatingWindow` (`shared/components/floating-window`)
Janela reutilizável usada no Worldbuild e na Mesa. Recursos: arrastar pela barra de título, redimensionar
(bordas direita, inferior e canto), **minimizar** (só a barra fica, estreita — largura do título + botões, até 22rem; o conteúdo é escondido, não destruído),
**maximizar** (duplo clique na barra), **fixar** (trava posição/tamanho), foco/z-index. Botões próprios do conteúdo
entram na barra de título pelo atributo `windowActions` (ex.: o "mostrar na transmissão" do Modo Streamer).
Usa `model()` para `geometry`, `maximized`, `minimized`, `pinned`. Limita-se ao elemento pai (`position: relative`).
No mobile (<768px), aberta ocupa a área inteira.

## `WindowManagerService` (`shared/services`)
Fornecido **por página** (`providers: [WindowManagerService]`). Uma janela por `id` de conteúdo; abrir de novo
foca/restaura. Abertura em cascata, tamanho por tipo. Padrão no template: `@for (win of windows.windows(); track win.id)`
com os pares `[x]`/`(xChange)` ligados a `windows.patch(win.id, {...})`.
Na mesa, janelas "Token" usam o id `token:<id da colocação>` e fecham sozinhas se o token sair do mapa.

## `ContextMenu` (`shared/components/context-menu`)
Menu de botão direito genérico: `mat-menu` numa âncora invisível no ponto do clique (`[at]`, `{ x, y }` da janela; um
objeto novo reabre; `(closed)` → quem usa limpa o ponto). Recebe `[items]: ContextMenuItem[]` (ícone, nome, `hint` à
direita como o atalho, `active` = dourado e preenchido, `disabled`, `divider`, cor do ícone) e chama o `run` do item;
`children` abre um submenu ao passar o mouse (um nível). Lista vazia não abre. Quem usa monta os itens num `computed`
(ex.: `MapMenu`, o do fundo do mapa). Menus novos de botão direito pelo app devem partir dele.

## Layout da mesa (`game-table.html`) — camadas da página
0. `MapStage` ocupa a tela inteira.
1. Barras sobrepostas com `glass` (painel de couro): topo (cenas), esquerda (ferramentas + submenus), direita (painel 320px), baixo (ações).
2. Camada de janelas (`pointer-events-none`; janelas com `pointer-events-auto`) acima das barras.
3. Abas nas bordas para reabrir barras escondidas.
4. **Modo imersivo** (`session.immersive`, um signal próprio; tecla `\` ou o botão da barra de cenas): as quatro barras
   viram **faixas finas só de ícones**, lisas e translúcidas até o mouse chegar. Esquerda = a própria `ToolBar` com
   `compact`; topo, direita e baixo = `ImmersiveRails` (cenas e sair; as abas do painel da mesa, `SIDE_PANEL_TABS`,
   com o ponto do chat novo; barra de ações e quem está na mesa). Cada ícone abre **só a peça dele** e, clicado de
   novo, fecha (`session.peek`: `scenes`, `side` = a aba, `actions`, `people`); a aba aparece sozinha num painel ao
   lado da faixa (`SidePanel` com `only`). No modo imersivo, `togglePanel` abre e fecha a peça (o "esconder" de cada
   barra a fecha). Sair (`toggleImmersive`) mostra todas as barras. O mapa enquadra só as faixas (`RAIL_SPACE`); a
   barra de ações fica acima da faixa de baixo (`actionsArea`). O "visto" do chat mora na sessão (`chatSeen`).
O `MapStage` recebe `insets` para enquadrar o mapa só na área livre entre as barras.

## Mapa (`map-stage` + `map-layers/`)
- `map-stage` é o **orquestrador**: vista (`Viewport` + matriz 2D/isométrica), zoom/pan, conversão tela↔mundo,
  pilha de andares do mapa (e, no andar em foco, as camadas Mapa, Tokens e Mestre) e roteamento do ponteiro conforme a ferramenta. Camadas só desenham e emitem eventos
  (`tokenDown`, `noteDown`, `dropDown`).
- Ordem no "mundo", de baixo para cima: **1** mapa · **2** grade · **3** desenhos · **4** notas · **4b** itens no chão · **5** névoa ·
  **6** tokens visíveis · **7** portas e paredes · **8** efeitos, régua e ping · **9** interface (popover, avisos — fora do mundo).
- Na ferramenta Selecionar, token ou anotação sob o cursor tem prioridade; o fundo desenha a caixa de seleção
  (o mapa se move com o botão do meio ou a ferramenta Mover).
- Mutações de cena passam pelo `TableSessionService` (`moveToken`, `updateToken`, `addWall`, `removeWall`,
  `addStroke`, `eraseStrokes`, `undo`/`redo`, `addNote`…), que as aplica como comandos de `state/` (`dispatch`),
  sempre com o debounce de persistência.
- Teclas que dependem da ferramenta/seleção (Enter, Esc, Delete, WASD/setas) chegam via `MapStage.handleKey`;
  soltar tecla e perder o foco via `handleKeyUp` / `stopKeyMove`.
