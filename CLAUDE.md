# CLAUDE.md — Game Master's Dream

Contexto do projeto para o Claude Code. Leia antes de qualquer alteração.
Idioma de trabalho: **português do Brasil** (respostas, comentários no código e textos da interface).
Visão da arquitetura (camadas, fluxos de dados, onde fica o estado): [`ARCHITECTURE.md`](ARCHITECTURE.md).
Regras obrigatórias de segurança para qualquer código em `server/`: [`BACKEND_SECURITY.md`](BACKEND_SECURITY.md).

Este arquivo é carregado em **toda** conversa: fica aqui só o que vale para qualquer alteração. As regras de cada parte
do app estão em [`docs/regras/`](docs/regras/) (índice na seção 7): leia o arquivo do assunto antes de mexer nele.

---

## 1. Resumo

**Game Master's Dream** (antes Crônicas de Zehenia e, antes disso, DiceTag) é um VTT (Virtual Tabletop): um aplicativo
web para jogar RPG de mesa online com amigos, no mundo de Zehenia (mesa com mapa, névoa, tokens, fichas, rolagens,
sons, voz, Worldbuild e Modo Streamer). O que está pronto e o que falta: [`docs/regras/estado.md`](docs/regras/estado.md).

- **Tudo no servidor** (`server/`): a conta, as mesas, os convites, a sala da mesa (WebSocket, rota `mesa-online/:id`),
  os mundos e os arquivos. No navegador ficam só preferências (`localStorage`). Para testar, o servidor precisa estar
  aberto (`npm run dev` em `server/` + `npm start`, contas de `npm run seed`).
- **Só por convite:** um dono (mestre; criado no terminal) e convidados (jogadores); sem cadastro.
- Planos e decisões do back-end e do multiplayer: `SPEC.md`; decisões registradas: `docs/adr/`.

---

## 2. Diretrizes do dono do projeto (obrigatórias)

1. **Stack:** Angular + Tailwind + Angular Material. App leve, responsivo e fluido.
2. **Código limpo e comentado:** comentários em PT-BR explicando a responsabilidade de cada trecho
   (cabeçalho JSDoc em cada classe + separadores `// --- Seção ---`). Estrutura de pastas profissional padrão Angular.
3. **Simplicidade:** sempre a solução mais rápida, prática e profissional. Não criar problemas ao resolver outros.
   Não adicionar bibliotecas sem necessidade real.
4. **Design moderno e simples:** janelas arrastáveis e redimensionáveis, barras escondíveis, componentes intuitivos.
5. **UX de VTT:** experiência fluida e imersiva. A interface **não pode atrapalhar a visão** do que importa (o mapa, a história).

---

## 3. Stack e comandos

- **Angular 21** (standalone, **zoneless** — não há zone.js), TypeScript 5.9
- **Angular Material 21** (tema M3, escuro) + **CDK** (drag-drop, layout)
- **Tailwind CSS 4** via PostCSS (`.postcssrc.json`), tema em `src/styles/tailwind.css` (sem `tailwind.config.js`)
- **Tiptap 3** (editor rich text dos documentos e das anotações da ficha — `RichTextEditor`)
- **Vitest** (via `@angular/build:unit-test`) para funções puras em `utils/`
- Desenho do mapa sem bibliotecas: **SVG** (desenhos, paredes, setas) e **`<canvas>`** (névoa)
- Node 20.19+ ou 22.12+

```bash
# Front-end (raiz)
npm install                  # .npmrc usa legacy-peer-deps=true (contorna erro de peer deps do npm com vitest)
npm start                    # http://localhost:4200
npm run build                # SEMPRE rodar após alterações para validar (deve terminar sem erros)
npx ng test --watch=false    # testes Vitest (*.spec.ts), uma execução (usa bastante memória: vários processos)
npm run test:ci              # o mesmo, com cobertura em coverage/ (o CI usa este)
npm run lint                 # ESLint (typescript-eslint strict + angular-eslint com a11y); dívida antiga em eslint-suppressions.json
npm run lint:prune           # depois de corrigir código antigo: tira do eslint-suppressions.json o que não vale mais
npm run typecheck            # tsc do app e dos specs, sem gerar arquivos
npm run audit                # npm audit (alto/crítico reprova); exceções sem correção em scripts/audit.mjs, com data

# Servidor (pasta server/) — guia completo em server/README.md
npm install && npm run setup # dependências + .env com segredos aleatórios (nunca versionar o .env)
npm run seed                 # contas de exemplo (senha = SEED_PASSWORD do .env) e uma mesa
npm run dev                  # http://localhost:3000 (o ng serve repassa /api e /ws: proxy.conf.json)
                             # jeito leve: `npm run build` na raiz + `npm start` aqui = app inteiro em :3000
                             # (FRONTEND_DIR no .env; sem o ng serve)
npm test                     # testes de unidade e integração, um arquivo por vez
npm run mesa                 # o jeito de narrar: inicia tudo, com o servidor isolado (também: Iniciar mesa.cmd, na raiz)
npm run dono                 # cria o dono ou troca os dados dele, inclusive a senha (só pelo terminal)
npm run smoke                # ponta a ponta contra o servidor aberto
npm run e2e                  # dois navegadores reais na mesma mesa, por `npm run mesa` isolado (precisa do Chrome e
                             # de `npm run build` na raiz; usa pasta temporária e um Tailscale de mentira)
npm run reset-link -- <e-mail> # link de recuperação de senha, sem serviço de e-mail
npm run backup               # cópia do banco e dos arquivos + conferência (servidor hospedado: server/OPERATIONS.md)
npm run backup-drive         # backup da pasta do app agora, em <pasta do app>\backups (o npm run mesa já faz sozinho)
npm run restaurar            # decifra um backup numa pasta nova e o confere (não mexe na pasta do app)
```

**Antes de iniciar servidores ou testes, pergunte ao dono do projeto** (a máquina tem pouca memória livre).

Configuração relevante do `angular.json` (produção):
- `optimization.fonts: false` → não tenta embutir Google Fonts no build (evita travar em redes restritas).
- `optimization.styles.inlineCritical: false` → nenhum CSS/`onload` inline no `index.html` (a CSP do servidor, que
  entrega o app no jeito leve, só aceita scripts de arquivo).
- Budgets: inicial 800kB aviso / 1.5MB erro; estilo por componente 6kB / 12kB.
  O aviso subiu para **850kB** quando o CSS global do Tailwind crescia com cada tela nova; desde que os diálogos de conta
  e de nova mesa passaram a carregar só quando abertos, o inicial está em ~676kB (o CSS, ~109kB, só ~18kB comprimido, e
  ~70% dele são as classes do Tailwind usadas nos templates). Evite importar coisas pesadas fora das rotas lazy.
- **`npm run build` roda antes o `scripts/check-deps.mjs`** (`prebuild`; também `npm run check:deps`): reprova import que
  quebra a regra de camadas (ver §5). O GitHub Actions (`.github/workflows/verificacao.yml`) roda build e testes do
  front e o `npm run check` do servidor a cada push.

---

## 4. Estrutura (resumo)

Árvore completa, arquivo por arquivo, e as rotas: [`docs/regras/estrutura.md`](docs/regras/estrutura.md).

```
src/app/
├── core/       # regras e dados, sem UI: models/, services/ (storage, contas, servidor, mundos…), guards/, utils/
├── shared/     # reutilizável: FloatingWindow, ColorPicker, TagEditor, RichTextEditor, LibraryPicker, WindowManagerService…
├── layout/     # shell (barra lateral + conteúdo) e sidebar
└── features/   # home, auth, library, tables (Minhas mesas), gm (Painel do Mestre), worldbuild, game-table
    └── game-table/                  # MESA DE JOGO (/mesa-online/:id, tela cheia, fora do Shell)
        ├── services/table-session.service.ts  # FACHADA da mesa: signals, Blobs, sessão; toda mutação via dispatch
        ├── state/        # puro + specs: comandos (TABLE_COMMANDS), permissões, visão do jogador, sincronização
        ├── utils/        # funções puras + specs (geometria, visão, dados, inventário, efeitos…)
        └── components/   # map-stage (orquestrador do mapa), map-layers/, barras, fichas, janelas
server/         # pacote Node separado: API HTTP + sala por WebSocket, SQLite (ARCHITECTURE.md §11, server/README.md)
```

---

## 5. Convenções de código

- **Componentes standalone**, nomes de arquivo sem sufixo (`home.ts`, classe `Home`) — padrão Angular 20+.
  Template em `.html` separado; templates muito curtos podem ser inline.
- **Estado com signals** (`signal`, `computed`, `effect`, `input`, `model`, `output`, `viewChild`).
  Injeção com `inject()`. Sem `NgModule`, sem RxJS onde signal resolve.
- **Todo componente é `ChangeDetectionStrategy.OnPush`.** Consequência: dado mostrado na tela tem de ser signal,
  input ou vir de um evento do próprio componente. Um campo comum alterado depois de um `await`, `setTimeout` ou
  `.then` **não atualiza a tela**: use um `signal`. Campos comuns só para controle interno (arraste, temporizador).
- **Camadas:** `core` ← `shared` ← `layout`/`features`; uma feature só usa outra se estiver em `FEATURE_DEPS` de
  `scripts/check-deps.mjs` (hoje: mesa → Worldbuild, Home → Minhas mesas). Exceção nova vai em `KNOWN_EXCEPTIONS`, com
  o motivo, e é avisada ao dono do projeto. O `npm run build` reprova o resto.
- **Controle de fluxo novo** no template: `@if`, `@for` (sempre com `track`), `@switch`, `@let`.
- **Estilo com Tailwind** nas classes do template. Evitar `.scss` por componente. Estilos globais só em `styles.scss`.
- **Classes do Tailwind dentro de strings TS** (ex.: `color: 'text-astral-300'` nos `*_META`) funcionam
  porque o Tailwind 4 escaneia os `.ts` — escreva a classe completa, nunca concatene partes.
- **Comentários em PT-BR**: JSDoc no topo de cada classe/serviço; `// --- Seção ---` para agrupar.
- **Textos da interface em PT-BR.**
- **Ícones:** `<mat-icon>` usa a fonte **Material Symbols Rounded**, peso 300 (configurado em `app.config.ts`).
  Use nomes de ícone do Material Symbols. Classe `.icon-filled` deixa o ícone preenchido.
  **Tamanho padrão: 20px** (`.mat-icon.material-symbols-rounded` em `styles.scss`) e botões de ícone do Material com
  36px (`icon-button-overrides`), para as barras ocuparem menos da tela; tamanho próprio vai com `!size-*`/`!text-[..]`.
- **Templates tipados (strict):** indexar `Record` com valor vindo de `let-` de `ng-template` dá erro TS7053.
  Solução padrão do projeto: método helper tipado no componente (`metaOf(item)`), não `$any`.
  Evite também spread (`[...]`) e `+`/`-` unários em expressões de template: use um método.
- **Lógica geométrica pura** (visão, colisão, layouts, simplificação) fica em `utils/`, sem Angular,
  sempre com `*.spec.ts` ao lado.
- **Dados novos nos modelos são opcionais**, com valor padrão na leitura (`normalizeState` em
  `game-table/state/table-state.ts`, `migrateTimeline` no `WorldbuildService`): dados salvos antigos sempre abrem.
- **Mutações da mesa são comandos** (preparação do multiplayer, ver `SPEC.md`): nova alteração do `TableState`
  = função pura `(estado, payload) → novo estado` no arquivo do assunto em `game-table/state/`, registrada em
  `TABLE_COMMANDS` e chamada pelo serviço com `this.dispatch('nome', payload)`. O payload é serializável: ids
  (`newId()`), horários e sorteios são gerados no serviço, nunca no comando. Nada de `state.update` direto.
  Blobs e o Worldbuild continuam no serviço. Comando sem efeito devolve o mesmo objeto.
  O comando leva o **valor final**, nunca "alternar" (`setDoorOpen { open }`, não `toggleDoor`): dois cliques ao mesmo
  tempo não se anulam. Alteração de ficha vai **por campo** (`patchSheet`, só os campos mudados; `null` apaga um campo,
  porque `undefined` some no JSON), e as listas com id **por item** (`lists`, `core/utils/sheet-lists.ts`: lista nova com id
  entra em `SHEET_LISTS`/`GUILD_LISTS` e no esquema do servidor). Ação nova do mapa que deva ter Ctrl+Z ganha o caso dela em `inverseOf`
  (`state/undo.ts`), usando só comandos que já existem.
- **Permissões e visibilidade novas** entram em `state/permissions.ts` ou `state/player-view.ts` (puras, com
  `Viewer`), nunca só no template: o servidor vai reaplicá-las.
- **Front ↔ servidor:** arquivos de `state/`, `utils/` e `core/models/` usados por `server/src/domain` não podem
  importar Angular. Novo comando em `TABLE_COMMANDS` exige esquema em `server/src/realtime/command-schemas.ts` e
  regra em `command-rules.ts` (o servidor não compila sem eles); campo novo em `CharacterSheet` também exige
  esquema (`SHEET_SCHEMA_IS_COMPLETE`) e, se for regra do mestre, a conferência em `realtime/sheet-rules.ts`;
  nova regra de visibilidade vai também para `server/src/realtime/projection.ts`. A visão (origens e polígonos)
  é calculada por `visionSourcesOf`/`visionPolygonsOf` em `state/player-view.ts`, usadas pelos dois lados.
- **Código em `server/`** segue o [`BACKEND_SECURITY.md`](BACKEND_SECURITY.md): rota nova nasce protegida (só
  `config: PUBLIC` a abre), consultas com o dono/participação no SQL, todo payload com `strictObject` e limites,
  eventos de segurança por `audit()`.
- **Commits:** em branch `<tipo>/<nº da issue>-<descrição>` a partir da `main`, no formato Conventional Commits em PT-BR
  (`feat(mesa): …`, `fix(mesas): …`), com corpo explicando o que mudou. O hook `commit-msg` (husky + commitlint) recusa
  mensagens fora do formato e o `pre-commit` roda o ESLint nos arquivos alterados. Merge na `main` só por PR com
  **squash** (fluxo em `CONTRIBUTING.md`). Código novo não pode entrar no `eslint-suppressions.json`.

### Armadilhas já resolvidas (não reintroduzir)

- **Effects que chamam métodos que leem signals** passam a rastreá-los. Use `untracked()` quando o effect
  deve reagir só a um signal (ex.: `GameTablePage` carrega a mesa só quando o `id` muda). Esse bug já
  causou recarga do estado a cada alteração.
- **Effects que carregam Blobs** (imagens/sons) devem depender de um `computed` estreito (só `blobId`,
  ou `mapKey` com `equal` customizado), senão recarregam a cada edição de qualquer outro item.
- **Effects assíncronos** (que fazem `await`) registram o `onCleanup` **antes** do `await` e marcam
  o carregamento como cancelado; depois do `await`, conferem o cancelamento antes de gravar o resultado.
  Sem isso, um arquivo lento da cena anterior aparece na cena nova.
- **Troca de mundo** (`WorldbuildService.openOnline`): enviar as pendências do mundo anterior antes de trocar, e
  descartar carregamentos que terminem depois da troca (`loadSeq`).
- Parâmetros de URL que criam dados (`?novo=`) são validados contra uma lista de tipos permitidos.
- **Duplo clique com captura de ponteiro:** após `setPointerCapture`, o `dblclick` nativo é redirecionado
  ao elemento que capturou e perde o alvo. Mapa e quadro da linha do tempo detectam o duplo clique
  manualmente (`isDoubleTap`: mesmo alvo, < 350ms, < 6px).
- **Cálculos caros só quando os dados mudam:** visão usa `computed` com igualdade por valor das origens
  (editar volume de um som não recalcula a névoa); a névoa redesenha agrupada em `requestAnimationFrame`.
- **Mutação de token por id** muda só a cena que o contém (outras cenas mantêm a referência).
- **Memória da névoa x troca de cena:** o tamanho do mapa chega à sessão junto com o id da cena
  (`worldSize`). Sem isso, enquanto o mapa novo carrega, a memória seria recriada com o tamanho
  da cena anterior e apagada. O efeito que grava a memória não se realimenta porque salvar a
  máscara não muda as origens de visão (computed com igualdade por valor).
- **Atalhos da mesa** são escutados na `window`: editores com teclas próprias (linha do tempo) chamam
  `stopPropagation()` em Delete/Esc para não disparar ações do mapa.
- `@theme static` no Tailwind é necessário porque `styles.scss` usa as variáveis `--color-*`.
- `@import "tailwindcss" source("..")` fixa a busca de classes em `src/`: sem isso, ela parte da pasta do comando, e
  um `ng serve` dentro de `server/` gera o app sem estilos.
- Host de componente: classe estática + `[class]` dinâmico se combinam (usado no `FloatingWindow`).
- Gravação agrupada (debounce) + `flush()` em `pagehide`/destroy — manter esse padrão.

---

## 6. Design system (essencial)

Tema "o grimório do cartógrafo": livro antigo de capa de couro. Detalhes (tokens, variáveis, utilitários, Material):
[`docs/regras/design-system.md`](docs/regras/design-system.md).

- **60/30/10:** couro escuro com filetes dourados nas barras e painéis, texto branco, pergaminho nas páginas de leitura,
  **ouro só no destaque** (um botão primário por contexto, item ativo, seleção, foco). Nada de vidro fosco (`backdrop-blur`).
- **Tokens por nome:** `ink-*` = couro (superfícies), `astral-*` = ouro, `star-*`/`slate-*`/`white` = texto branco
  (`slate-600` = dicas e desativados), `red-*`/`emerald-*` = lacre/musgo. Código novo pode usar `couro-*`, `pergaminho-*`, `ouro-*`.
- **Utilitários:** `glass` (painel de couro: barras, submenus, janelas), `glass-sm` (peças pequenas, liso), `leather`
  (barras fixas da página), `page` (pergaminho), `divider-gem`, `sheet-card`/`sheet-title`/`sheet-label`/`sheet-input` (fichas).
- **Fontes:** `font-display` Cinzel (títulos), `font-book` EB Garamond (nomes, leitura), `font-sans` Inter (interface),
  `font-mono` JetBrains Mono (medidas); `inscription` = Cinzel em caixa-alta.
- **Ferramenta ligada:** `bg-astral-400 text-ink-950`; **aba ativa:** filete dourado embaixo. Cantos: 6px controles, 10px painéis.
- **Animações:** só `transform` e `opacity` (`animate-fade-in` na entrada de painéis e janelas).

---

## 7. Onde estão as regras de cada parte (`docs/regras/`)

Antes de mexer numa parte, leia o arquivo dela; ao mudar uma regra, atualize o arquivo (e este índice, se ele mudar de assunto).

| Arquivo | Quando ler |
|---|---|
| [`estado.md`](docs/regras/estado.md) | O que está pronto e o que falta, área por área |
| [`estrutura.md`](docs/regras/estrutura.md) | Onde fica cada arquivo do front e do servidor; rotas |
| [`design-system.md`](docs/regras/design-system.md) | Cores, tokens, utilitários, fontes, Material, logo |
| [`contas-e-servidor.md`](docs/regras/contas-e-servidor.md) | Contas e convites, senhas, `npm run mesa`, túnel, backup, biblioteca, Painel do Mestre |
| [`worldbuild.md`](docs/regras/worldbuild.md) | Mesas (lista), Worldbuild, bestiário, raças, itens, mundos, barra lateral, linha do tempo |
| [`mesa-de-jogo.md`](docs/regras/mesa-de-jogo.md) | Cenas, vista isométrica e camadas, Lore, itens no chão, papel, chat, efeitos, sons, tokens, névoa, desenhos, desfazer, Barras de Desafio, atalhos |
| [`mesa-online.md`](docs/regras/mesa-online.md) | Sala (WebSocket), sincronização e rajadas, presença, voz, Modo Streamer, "digitando", rolagens e névoa no servidor, arquivos, mundo online |
| [`fichas.md`](docs/regras/fichas.md) | Ficha de personagem, NPC e guilda, inventário e loja, rolagens e Poder Final, automações, Habilidades da mesa |
| [`interface.md`](docs/regras/interface.md) | `FloatingWindow`, `WindowManagerService`, camadas da página da mesa, modo imersivo, `MapStage` |
| [`persistencia.md`](docs/regras/persistencia.md) | O que fica no servidor e as chaves do `localStorage` (não renomear o prefixo `dicetag`) |
| [`pendencias.md`](docs/regras/pendencias.md) | Pendências conhecidas e próximos passos |

Outros documentos: `ARCHITECTURE.md` (camadas e fluxos), `BACKEND_SECURITY.md` (obrigatório em `server/`), `SPEC.md`
(decisões do multiplayer e fila de features, §6), `PUBLISH.md` (plano de publicação: VPS rumo à plataforma pública),
`CONTRIBUTING.md` e `docs/standards/` (fluxo de trabalho),
`docs/adr/` (decisões), `docs/GUIA-DA-MESA.md` (guia de uso).

---

## 8. Como trabalhar neste projeto (para o Claude Code)

1. Leia os arquivos envolvidos antes de editar; siga o padrão existente da feature.
2. Mudanças pequenas e focadas; não refatore o que não foi pedido.
3. Novos componentes: `features/<feature>/components/<nome>/<nome>.ts|.html`, standalone, Tailwind, comentários em PT-BR.
   Novas camadas do mapa: `features/game-table/components/map-layers/<nome>-layer/`.
4. Reaproveite `FloatingWindow`, `WindowManagerService`, `ContextMenu` (botão direito), `EmptyState`, `AutoFocus`, `ColorPicker`, `TagEditor`,
   `RichTextEditor`, `TokenEditor`, `LevelPips`, tokens, `.glass` e os utilitários `sheet-*`.
5. Valide com `npm run build` e `npx ng test --watch=false` ao final; corrija erros e avisos introduzidos.
6. Quando mudar arquitetura, regras ou convenções, atualize o arquivo do assunto em `docs/regras/` (e o `README.md`);
   este `CLAUDE.md` só muda quando o que vale para toda alteração mudar. Mantenha-o curto.

### Busca de código
Para encontrar código, use a ferramenta de busca do semble antes de abrir arquivos.
Só leia um arquivo inteiro se a busca não trouxer o que você precisa.
