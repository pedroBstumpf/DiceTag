# Design system ("o grimório do cartógrafo")

Regras detalhadas, tiradas do `CLAUDE.md` (que tem o índice). Leia quando a tarefa tocar neste assunto e
atualize aqui quando a regra mudar.

**Tema:** "o grimório do cartógrafo" (o mesmo visual do Worldbuilder's Dream) — um livro antigo de capa de couro.
Regra **60/30/10**: couro escuro com filetes dourados nas barras e painéis (60%), texto branco, pergaminho nas páginas de
leitura (30%) e **ouro só no destaque** (10%: ação principal — um botão primário por contexto —, item ativo, seleção,
foco). Painéis opacos com sombra quente; **nada de vidro fosco** (`backdrop-blur`).

Tokens (`src/styles/tailwind.css`), use sempre por nome. **Os nomes antigos ficaram** (para não mexer em ~1.500 classes)
e agora valem as cores do kit:

| Token | Uso |
|---|---|
| `ink-950 … ink-600` | **Couro** (superfícies). 950 = fundo, 900/850 = painéis, 800/700 = elevação e campos, 600 = trilhos e bordas fortes |
| `astral-300 … 600` | **Ouro**: ações, foco, seleção, item ativo. 300 = hover/foco, 400 = destaque, 500 = filetes, 600 = ouro sobre pergaminho |
| `star-300 … 500` | **Branco puro**: títulos e realces |
| `slate-*`, `white` (Tailwind) | **Branco puro**: todo o texto é branco (tons de pergaminho sobre couro ficavam parecidos demais). `slate-600` = branco a 55% (dicas de campo, desativados). Só o ouro destaca |
| `red-*`, `emerald-*` (Tailwind) | Trocados por **lacre** (erro) e **musgo** (sucesso) |
| `couro-*`, `pergaminho-*`, `ouro-*`, `lacre`, `lacre-claro`, `musgo`, `tinta`, `bronze`, `cobre`, `latao` | Nomes do kit, para código novo |

Variáveis CSS (`:root` em `tailwind.css`): `--rule` (borda dourada a 40%), `--rule-inner` (filete interno), `--rule-strong`,
`--divider`, `--accent-glow`, `--texture-leather`, `--texture-parchment` (ruído procedural em SVG) e `--vignette-page`.
Com `prefers-contrast: more`, as texturas somem e os filetes ficam sólidos.

- **Fontes:** `font-display` = **Cinzel** (títulos, inscrições), `font-book` = **EB Garamond** (nomes, títulos de janela,
  texto de leitura e documentos), `font-sans` = **Inter** (interface), `font-mono` = **JetBrains Mono** (medidas, como o
  rótulo da régua). Utilitário `inscription` = Cinzel em caixa-alta com 0,08em (títulos de barra e de seção).
- **Cantos:** 6px nos controles (`rounded-lg`, botões Material), 10px nos painéis (`rounded-xl`).
- **Utilitário `glass`** (o nome ficou do visual antigo): **painel de couro**, 95% opaco, textura, borda `--rule` e filete
  interno a 4px (`outline` com `outline-offset: -4px`). Usar em barras, submenus e popovers sobre o mapa e na
  `FloatingWindow`. `glass-sm` = marrom liso, sem textura nem filete interno, para peças pequenas (abas das bordas, pílulas, rótulos).
  `leather` = só o couro (fundo + textura), para barras fixas da página (barra lateral, cabeçalho, explorador), com a borda à parte.
  **Textura de couro só nas barras laterais e nos cards de informação** (`glass`, `leather`, diálogos); menus, peças pequenas
  e o fundo das partes mais fundas são marrom liso.
- **Utilitário `page`:** folha de pergaminho (texto em couro e vinheta, sem textura). Usado nos **documentos** do Worldbuild
  (`RichTextEditor` com `[paper]="true"`; `.page .prose-editor` troca as cores do texto) e na **cena sem mapa** (papel
  quadriculado, com a grade em sépia; sobre mapas a grade é dourada).
- **Utilitário `divider-gem`:** divisor com losango dourado no meio (`<div class="divider-gem"><i></i></div>`).
- **Ferramenta ligada** (barra de ferramentas, vista isométrica): fundo de ouro sólido com ícone em couro
  (`bg-astral-400 text-ink-950`). **Abas** (painel da mesa, ficha): filete dourado embaixo da aba ativa.
- **Foco visível:** anel ouro-300 de 2px, a 2px do controle (ouro-700 no pergaminho), na camada `base` do Tailwind
  (`outline-none` e os anéis próprios dos campos continuam valendo). Seleção de texto em ouro.
- **Utilitários da ficha** (`tailwind.css`): `sheet-card` (card), `sheet-title` (título do card, inscrição dourada), `sheet-label`
  (rótulo de campo em caixa alta) e `sheet-input` (campo de texto). A ficha usa container queries
  (`@container` + `@2xl:`/`@xl:`), porque o tamanho que importa é o da janela, não o da tela.
- **Fundo:** marrom liso (`couro-950`) no `body`, sem textura (como o fundo do mapa no Worldbuilder's Dream).
- **Animações:** `animate-fade-in` (entrada de painéis/janelas: sobe 6px e cresce de 98%, 200ms), `animate-ping-once`
  (ping no mapa), `animate-eq` (barras de equalizador do som tocando), `animate-halo` (halo dourado pulsando). Anime só
  `transform` e `opacity`.
- **Interface dentro do mapa** (tokens, paredes, marcadores): tamanhos em px de tela convertidos com
  `ui(px) = px / scale`; textos com mínimo legível `legible(mundo, mínimoTela)`. Cores fixas da interface do mapa
  (régua, paredes, contorno da visão, brilho da seleção) em ouro; a névoa é um preto quente (couro-950).
  As **paletas de dados** (etiquetas, notas, pincel, barras Corpo/Mente/Espírito, cores dos efeitos) não mudaram: são
  guardadas nas fichas e servem para distinguir as coisas.
- Material: primary = ouro (`ouro-400`, texto em `couro-950`), superfícies = couro, texto = branco (overrides em
  `styles.scss`). Diálogo = painel de couro (com textura) e filete dourado; menu = marrom liso com filete dourado; dica
  (tooltip) em Cinzel caixa-alta; aviso (snackbar) com filete dourado à esquerda.
- Logo: `public/images/gmd-logo.jpg` (a logo inteira, 768×768: árvore celta sobre um d20 e o nome; capa da página
  inicial) e `gmd-emblem.png` (recorte da árvore com o d20, sem o texto, 96px: barra lateral e telas de entrada);
  `public/favicon.png` (o mesmo recorte, 64px). Na barra lateral o nome aparece em duas linhas ("Game Master's" / "Dream").
- **Nome:** só o nome exibido mudou. Caminhos e identificadores continuam com `zehenia` (pasta `Documentos\Cronicas de Zehenia`,
  backup, `zehenia.db`, `ZEHENIA_*`, a extensão `.zehenia`, o projeto `zehenia` do `angular.json`): renomeá-los perderia os dados.
