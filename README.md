# Game Master's Dream

Mesa virtual (VTT) para jogar RPG de mesa online com amigos no mundo de Zehenia (projeto antes chamado Crônicas de Zehenia e DiceTag).
Angular 21 · Angular Material (M3) · Tailwind CSS 4 · Tiptap (editor de texto) · Vitest.

Visual: "o grimório do cartógrafo" (o mesmo do Worldbuilder's Dream): barras e cards de couro com filetes dourados
sobre um fundo marrom liso, texto em branco, páginas de pergaminho nos documentos e ouro só no destaque. Fontes Cinzel (títulos), EB Garamond (leitura), Inter (interface) e
JetBrains Mono (números), e ícones Material Symbols Rounded.

## Como narrar uma sessão

Só o dono do app instala algo; os jogadores usam só o navegador.

**Na primeira vez**
1. Instale o [Node.js](https://nodejs.org) (LTS) e o [Tailscale](https://tailscale.com/download), e entre numa conta do Tailscale.
2. Dê dois cliques em **`Iniciar mesa.cmd`** e crie a sua conta no terminal. Ela é a única que entra com senha.

**A cada sessão**
1. Dois cliques em **`Iniciar mesa.cmd`**: o app abre no navegador.
2. Em **Minhas mesas**, clique em **Abrir para os jogadores**.
3. No menu da mesa, **Gerar convite** e envie o link a UMA pessoa. Ele vale uma vez. O amigo escolhe um nome e entra.
4. Ao terminar, feche a janela do `Iniciar mesa`: a mesa sai da internet na hora.

Tudo o que é seu fica em `Documentos\Cronicas de Zehenia`, fora deste repositório. Imagens e sons ficam em `biblioteca`: coloque-os
lá pelo Explorador ou pela página **Arquivos**. Faça cópias dessa pasta de vez em quando: é o seu backup.
Esqueceu a senha? `npm run dono` na pasta `server`.

**Trazer o que está no navegador** (mundos, mesas e imagens criados em `localhost:4200`, que não aparecem em `localhost:3000`):
1. Com o `Iniciar mesa` fechado, rode `ng serve` e abra `localhost:4200/mesas`. Em **Neste navegador**, clique em **Salvar cópia**.
2. Abra o `Iniciar mesa` e, em **Mesas online**, clique em **Importar cópia** e escolha o arquivo `.zehenia`.

A importação só acrescenta: o navegador de origem e o arquivo não mudam. Guarde o arquivo: ele também é uma cópia de segurança.

## Como desenvolver

```bash
npm install
npm start                    # http://localhost:4200
npm run build                # confere as camadas (scripts/check-deps.mjs) e faz o build de produção em dist/
npm run check:deps           # só a conferência das camadas (features → shared → core)
npx ng test --watch=false    # testes das funções puras (utils/, state/) e da sessão da mesa
```

A cada envio ao GitHub, o Actions (`.github/workflows/verificacao.yml`) roda o build e os testes do front e o
`npm run check` do servidor, no Windows.

> Requer Node.js 20.19+ ou 22.12+.

### Servidor (back-end)

O back-end fica em [`server/`](server/README.md), com instruções completas para preparar, abrir e testar.
Resumo: `cd server && npm install && npm run setup && npm run seed`, depois `npm run dev` (porta 3000).
O `npm start` do front repassa `/api` e `/ws` para ele (`proxy.conf.json`). A mesa online e o mundo dela usam o
servidor; as mesas "Neste navegador" ainda usam o IndexedDB (o destino delas é uma decisão pendente, `SPEC.md` §6).

Hoje a mesa roda no computador do Mestre (`npm run mesa`, pelo Tailscale). O plano para deixá-la no ar o tempo todo
(servidor numa VPS, rumo à plataforma pública: caminhos comparados, custo e etapas) está em [`PUBLISH.md`](PUBLISH.md).

## Estrutura

Arquitetura detalhada (camadas, fluxos de dados e onde fica o estado) em [`ARCHITECTURE.md`](ARCHITECTURE.md).

```
src/
├── index.html                 # fontes (Cinzel, EB Garamond, Inter, JetBrains Mono, Material Symbols)
├── styles.scss                # tema Angular Material + estilos globais
├── styles/tailwind.css        # Tailwind + design tokens (cores, fontes, animações)
└── app/
    ├── app.config.ts          # providers globais
    ├── app.routes.ts          # rotas lazy (Shell + mesa em tela cheia)
    ├── core/                  # regras e dados, sem UI
    │   ├── config/            # app-settings (ex.: exigir conta ou não)
    │   ├── models/            # interfaces (User, GameTable, TableState, WorldItem, Point…)
    │   ├── services/          # auth, mesas, notícias, layout, storage (IndexedDB)
    │   └── utils/
    ├── shared/                # peças reutilizáveis
    │   ├── components/        # floating-window (janela arrastável), empty-state, color-picker,
    │   │                      # tag-editor (etiquetas), rich-text-editor (Tiptap)
    │   ├── directives/        # auto-focus
    │   ├── services/          # window-manager (janelas), blob-url (imagens)
    │   └── utils/             # viewport (pan/zoom puro)
    ├── layout/
    │   ├── shell/             # barra lateral + área de conteúdo
    │   └── sidebar/           # navegação, mundos, mesas, conta
    └── features/
        ├── home/              # landing: banner, atalhos, notícias
        ├── auth/              # entrada do dono e página do convite
        ├── library/           # página Arquivos (imagens e sons)
        ├── tables/            # "Minhas mesas" + diálogo de criação + atalhos da página inicial
        ├── game-table/        # a mesa de jogo (rota /mesa/:id, tela cheia)
        │   ├── components/    # map-stage (orquestrador), map-layers/ (desenhos, notas, névoa,
        │   │                  # tokens, paredes), barras, submenus, ficha de personagem (abas),
        │   │                  # janelas de NPC e token, mixer
        │   ├── services/      # table-session (estado + vínculo de tokens), sound-mixer
        │   ├── state/         # comandos puros da mesa, permissões, visão, ficha por campo, desfazer
        │   └── utils/         # geometria, visão (ray casting), simplificação de traços
        └── worldbuild/        # explorador de pastas (com seletor de mundo) + janelas flutuantes
            ├── components/    # explorer, document-editor, timeline-editor, image-viewer, item-card, race-card
            ├── directives/    # world-npc-sheet (ficha base dos NPCs do bestiário)
            ├── services/      # worldbuild (itens do mundo aberto + migrações), world-npc store
            └── utils/         # layout da linha do tempo em mapa mental, referências dos eventos
```

## Mesa de jogo

O mapa ocupa a tela inteira e as barras flutuam por cima — todas escondíveis:

- **Topo — cenas:** pastas e abas de mapas; adicionar (com imagem ou só grade), renomear, trocar mapa, ajustar grade,
  mover para pasta; botão de **vista isométrica** (mestre).
- **Esquerda — ferramentas:** selecionar (V), mover (M), régua em quadrados e metros (R), ping (P),
  desenhar (D), névoa de guerra (F, só mestre) com paredes (W), anotação (N), efeitos especiais (E), zoom. A grade
  é ligada e desligada nas opções da cena.
- **Direita — painel:** Chat (mensagens e rolagens), Fichas (personagens e NPCs — arraste para o mapa; a imagem enviada na ficha é a do
  token; personagens abrem a ficha completa), Lore (a árvore do mundo da mesa: o que o mestre muda ali muda o mundo;
  cada pasta tem um olho, valendo só para aquela mesa: os jogadores só leem as pastas que o mestre revelar), Sons (mixer), Ações (automações por personagem, NPC ou gerais do mestre).
- **Baixo — ações:** 10 espaços (teclas 1–0) com as ações de quem está agindo: o jogador vê as do personagem
  dele; o mestre escolhe no menu "Agindo" um personagem ou NPC fixo, as ações gerais ou seguir o token selecionado.
  À direita, o botão **Rolar** faz a rolagem básica (2d12 ou 3d6 + modificador na hora), somando se quiser as tags e
  defeitos dos temas e as etiquetas dos itens equipados e de status (como bônus ou penalidade) de quem
  está agindo — nada fica salvo. Ações automatizadas também podem usar as etiquetas dos itens equipados, como bônus ou
  penalidade; se o item for desequipado, a etiqueta sai da ação. No chat, cada rolagem mostra o resultado em destaque,
  os dados e o total e, separados, o modificador do personagem e o dos itens.
- **Janelas:** todo arquivo abre numa janela que pode ser movida, redimensionada, minimizada (vira uma barra
  estreita), maximizada e fixada.
- **Visão de Jogador:** sem a ferramenta Névoa, sem as cenas da barra superior e sem as abas Sons e Ações; move
  tokens de personagens, mas de NPCs só os que o mestre liberou, e cria ações na aba Automações da ficha.
- **Modo imersivo:** tecla `\` esconde/mostra todas as barras; no modo imersivo, o botão "Sair do modo imersivo"
  (canto superior direito) reabre todas de uma vez.

### Ficha de personagem
Clicar num personagem no painel abre a ficha, com quatro abas:
- **Ficha:** cards de tamanhos diferentes — **Básico** (imagem, nome, raça, sub-raça e rótulos), **Status**
  (barras Corpo, Mente e Espírito, começando em 24, e as etiquetas do personagem, que também aparecem no token), **Relações**
  (personagens com nível de 1 a 6 e descrição) e três **Temas** (nome, **Aspectos** com nível de 1 a 6, **Defeitos**
  com nível de -1 a -6 — o nível aparece num losango ao lado do nome: clique na metade de cima para subir, na de
  baixo para descer —, dois espaços de **Habilidade** abaixo de cada Aspecto e um **Objetivo** com 5 marcadores azuis de avanço e, à esquerda, 5 vermelhos de abandono) e, abaixo deles, os itens **Equipados** (clique
  abre o cartão do item numa janela) e os **Estudos e Treinos**: três etiquetas com SA (Sucessos Acumulados) e SN
  (Sucessos Necessários, definido pelo mestre). Ligado a uma rolagem, sem modificador, o estudo ganha 1 SA com 12+ e 2
  com sucesso crítico; ao alcançar o SN, mestre e jogador são avisados de que ele subiu de nível.
- **Tags mágicas:** qualquer tag de tema pode ser marcada como mágica (✦). Numa rolagem de 2d12, ela vale o **Poder**
  escolhido (de 1 até o nível dela) e gasta essa quantidade de **Espírito** (a Mana do personagem). Nas ações, o Poder
  fica salvo na configuração; no botão "Rolar", é escolhido na hora. Sem Espírito suficiente, a rolagem não acontece.
- **Inventário:** lista dos itens do personagem e, ao lado, o cartão do item selecionado (imagem, nome, descrição e etiquetas).
  Editar o cartão aqui vale só para aquele personagem (o item do Worldbuild não muda). A caixa à esquerda de cada
  item marca se ele está **equipado**. Itens que um jogador cria no inventário ficam só naquela mesa (não vão para o
  Worldbuild) e aparecem na aba **Lore** da mesa, visíveis a todos os jogadores.
- **Anotações:** caderno de texto rico com páginas. **Background** e **Jornal** são fixas (sempre as primeiras);
  as demais podem ser criadas, excluídas e arrastadas para reorganizar.
- **Automações:** as ações do personagem, criadas por ele ou pelo mestre, com botão para usar. Cada ação pode
  usar tags e defeitos dos temas: o nível atual delas entra no modificador e acompanha a ficha automaticamente.

### Habilidades da mesa
Cada mesa tem uma lista de **Habilidades** (botão na barra de ferramentas, acima dos Desafios), que só o mestre edita;
os jogadores a leem. Cada Habilidade tem um nome de uma palavra e dois níveis, cada um com **Efeito** e **Contra
Efeito** (para Falha ou Falha Crítica). Modificadores vão no texto com `@` (`@+2`, `@-1`, `@x2`, `@/2`) e valem sobre o
Aspecto a que a Habilidade está ligada; por enquanto não entram nas rolagens. Abaixo de cada Aspecto de personagem
ou NPC há dois espaços: o jogador preenche o primeiro com o Aspecto no nível 3 e o segundo no nível 6, e só o mestre
troca ou tira o que já foi escolhido. A mesma Habilidade nos dois espaços vira **Nível 2**. Ao rolar com um Aspecto
que tem Habilidades, um cartão pequeno lembra quais são.

### Ficha de NPC, bestiário e lojas
A ficha de NPC é igual à de personagem (inclusive os itens **equipados**), sem Anotações e sem Relações. As fichas base ficam no **bestiário**
(aba "NPCs" do Worldbuild); o NPC no painel da mesa é só uma referência a ela. As **automações** também ficam no
NPC do bestiário e valem em todas as mesas do mundo. Cada **token** de NPC colocado no
mapa é uma cópia individual — duplo clique abre a ficha daquele token, com status, etiquetas, temas e inventário
próprios, sem mexer no NPC do painel nem no bestiário. NPCs são do mestre, que pode:
- dar o **controle** de um NPC a um jogador específico (ele passa a ver, editar e usar o NPC);
- deixar a **ficha** e/ou o **inventário** de cada **token** de NPC visíveis para os jogadores (só leitura) — um
  token derrotado mostra o inventário sozinho;
- pôr **preços em Eiros** nos itens do inventário do NPC, criando uma loja. Com o inventário visível, o jogador
  seleciona um item e compra com os Eiros do personagem dele (campo no topo da aba Inventário da ficha); uma unidade
  do item vai para o inventário do personagem e a quantidade da loja baixa 1.
- Se alguma barra de status do NPC chegar a 0, o token dele ganha um **X vermelho** e os jogadores com acesso ao
  inventário podem **lootear** os itens, sem pagar.

Itens de inventário têm **quantidade**, e cada personagem pode **dar** um item a outro ("Dar para…" no cartão),
com as etiquetas e mudanças que fez nele.

### Tokens
Arraste a ficha de um personagem ou NPC do painel para o mapa para colocar o token. Ele tem imagem
circular, tamanho (de meio quadrado até 6, para criaturas enormes), visão, barras (ex.: PV 12/20) e etiquetas com cor e nível (ex.: Exaustão 2), tudo
configurado com **duplo clique no token**. Tokens de **personagem** são vinculados à ficha; cada token de
**NPC** é independente (cinco goblins, cinco PVs). Arraste para mover (snap à grade; Shift ou grade
escondida = livre), use **WASD/setas** para deslizar devagar, a alça para redimensionar e Delete para remover.

A velocidade do movimento com WASD/setas é configurada por ficha, na janela do token.

### Vista isométrica e camadas do mapa
O mestre pode ver a cena como uma mesa vista de lado (isométrica): o mapa se inclina e os tokens ficam de pé.
Nessa vista, o painel **Camadas** (barra de ferramentas) cria até 5 camadas empilhadas — térreo, telhados, céu… —
cada uma com sua imagem. Camada sem imagem é "ar": mostra a de baixo, e os tokens nela parecem voar, com sombra
no chão. O mestre escolhe a camada que os jogadores veem; trocar de camada desliza a pilha como um elevador.
PageUp/PageDown sobem e descem o token selecionado. Paredes e portas são de cada camada: são desenhadas na camada
em foco e só bloqueiam a visão nela.

### Ações, rolagens e chat
Cada ação rola **2d12** ou **3d6** + modificador. 2d12: abaixo de 0 falha crítica, até 11 falha, 12 a 17
sucesso parcial, 18 a 23 sucesso, 24+ sucesso crítico. 3d6: até 9 azar, 10–12 neutro, 13+ sorte. O resultado
vai para o **chat** da mesa, que também recebe mensagens digitadas.

### Efeitos especiais
Ferramenta **E**: arraste no mapa para lançar um dos 20 efeitos, na cor do elemento (fogo, gelo, água,
eletricidade, sombra…):
- **Golpes:** corte, garras, estocada, impacto
- **Disparos:** flecha, orbe, bola de fogo, raio, feixe, jato
- **Área:** explosão, onda de choque, fumaça, chuva de meteoros, erupção de estacas, vórtice
- **Magia:** cura, escudo, círculo de runas, teleporte

Uma ação pode ter efeito: ao usá-la, ele fica no mouse até você arrastar. Com **"Fixar no mapa"** ligado no menu da
ferramenta, o efeito fica na cena, repetindo, até ser removido pela lista do mesmo menu (por quem lançou ou pelo mestre).

### Névoa de guerra
Paredes em linha ou círculo e **portas** (abrem e fecham com um clique) bloqueiam a visão dos tokens — e também o
movimento dos tokens dos jogadores, que não atravessam paredes nem portas fechadas (o mestre move livre).
Paredes podem ser movidas e editadas ponto a ponto. Na visão de **Jogador** a névoa é opaca e só se abre
onde os tokens enxergam — e as áreas já exploradas continuam reveladas, escurecidas (memória da névoa).
Na de **Mestre** fica semitransparente, com o contorno das áreas visíveis.

### Desenho e anotações
Pincel com cores, espessuras, opacidade e borracha. Anotações são marcadores no mapa com título,
texto, cor e opção "só o mestre vê".

### Desfazer e refazer
**Ctrl+Z** desfaz e **Ctrl+Y** (ou Ctrl+Shift+Z) refaz o que se faz no mapa: colocar, mover, redimensionar e tirar
tokens, paredes e portas, desenhos, anotações, itens no chão e efeitos fixos. Cada pessoa desfaz só o que ela fez, na
cena aberta, até 100 passos; arrastar um token é um passo só. Vale também na mesa online. Rolagens, chat, compras,
cenas e camadas não são desfeitos.

Nas **fichas** (personagem, NPC e guilda), com a ficha em foco (basta clicar nela), as mesmas teclas desfazem e refazem
o que você mudou nela: textos, nomes, níveis, números, barras, itens, páginas e membros. Digitar seguido no mesmo campo
volta de uma vez, e o que outra pessoa mudou depois na mesma ficha fica.

### Itens no mapa
Itens podem ser **largados no chão**: o mestre arrasta um item da aba Lore (ou de "Itens da mesa") até o mapa, e
quem edita uma ficha arrasta um item do inventário (larga uma unidade, com a personalização). No mapa, o item é um
losango com a imagem e a quantidade. Um clique seleciona o item; o duplo clique abre o cartão completo e a lista de
quem pode **pegá-lo** — personagens e tokens de NPC, quem age primeiro e depois os mais próximos. A pilha inteira vai
para o inventário. O mestre move, redimensiona pela alça, escolhe a cor da borda, muda a quantidade e tira itens do
mapa (Delete no item selecionado). Com névoa, o jogador só vê os itens que algum token enxerga.

### Sons
Várias faixas tocando juntas, cada uma com volume e repetição, mais volume mestre e "Parar tudo".

## Mundos e Worldbuild

Cada usuário tem até **2 mundos**, e cada mundo é um **Worldbuild** separado (escolha e crie no cabeçalho do
explorador ou pela barra lateral). Cada mesa se passa num mundo, escolhido ao criá-la, e a aba Lore dela mostra os
itens desse mundo.

- **Explorador** (escondível): pastas livres, arrastar para mover, renomear com duplo clique, busca.
- **Janelas flutuantes**: cada item abre numa janela que pode ser movida, redimensionada e maximizada (duplo clique na barra).
- **Documentos**: editor rico (títulos, listas, citações, alinhamento), salvamento automático.
- **Linhas do tempo em mapa mental**: cartões livres ligados por setas (ramificações e eventos paralelos),
  criação de eventos conectados pelas alças, rótulos nas setas e organização automática.
- **Mapas e imagens**: envio por botão ou arrastando arquivos; zoom com a roda do mouse e navegação arrastando.
- **NPCs (bestiário)**: aba própria no explorador com as fichas base dos NPCs, usadas pelas mesas.
- **Itens**: aba própria no explorador para criar e listar os itens do mundo; cada item tem um cartão com
  imagem, nome e etiquetas e pode ir para o inventário dos personagens. Também acessível dentro da mesa.
- **Raças**: características, imagens padrão e modificadores de status; escolhidas na ficha (raça e sub-raça).

## Dados (provisório)

O back-end já existe ([`server/`](server/README.md)). A **mesa online** (seção "Mesas online" em Minhas mesas) o usa por
inteiro: conta do servidor, convites, a mesa em tempo real, o mundo da mesa, sons, pings e efeitos. O resto (contas, mesas e
mundos locais) fica no **IndexedDB do navegador** (`core/services/storage.service.ts`). Um mundo local pode ser enviado ao
servidor pelo menu da mesa online.

## Versões e branches

Fluxo completo em [`CONTRIBUTING.md`](CONTRIBUTING.md) e no [doc 05 dos padrões](docs/standards/05-VERSIONING-WORKFLOW.md).

- **`main`** é sempre a última versão estável e é protegida: só recebe PRs com os checks verdes, por **squash and merge**
  (1 PR = 1 commit). Até um ajuste visual passa por uma issue, uma branch e um PR.
- **Uma branch por issue**, criada a partir da `main`: `feat/<nº>-…`, `fix/<nº>-…`, `chore/<nº>-…`, `docs/<nº>-…`.
- **Commits e títulos de PR** no padrão Conventional Commits, em português: `feat(mesa): …`, `fix(servidor): …`.
- **Versões** seguem o [SemVer](https://semver.org/lang/pt-BR/), com uma versão só para o projeto: `package.json` e
  `server/package.json` andam juntos. Cada versão publicada ganha uma **tag anotada** (`v0.2.0`) e uma entrada no
  [`CHANGELOG.md`](CHANGELOG.md). O GitHub Desktop só envia as tags criadas nele: as criadas no terminal vão com
  `git push origin --tags` (Git Bash), e cada uma vira um Release no GitHub com o texto do CHANGELOG.
- **Antes de pedir revisão:** `npx ng test --watch=false` e `npm run build` na raiz; `npm run check` em `server/`.
- **Configuração do GitHub** (labels, proteção da `main`, squash, segurança, backlog da auditoria): `scripts/github-setup.sh`.

## Padrões e decisões

O projeto segue os padrões base em [`docs/standards/`](docs/standards/README.md). O estado atual contra eles está na
[auditoria](docs/audit/2026-11-27-auditoria-padroes.md) e as divergências intencionais, nos [ADRs](docs/adr/README.md).

| Item | Escolha | ADR |
|---|---|---|
| Renderização | CSR (SPA), entregue pelo próprio servidor | — |
| Hospedagem | Windows do Mestre + Tailscale Funnel | [0001](docs/adr/0001-hospedagem-windows-tailscale.md) |
| Back-end | Fastify 5 + zod, monólito | [0002](docs/adr/0002-backend-fastify.md) |
| Banco | SQLite (`node:sqlite`) | [0003](docs/adr/0003-banco-sqlite.md) |
| Autenticação | Própria: convite + senha + cookie `__Host-` | [0004](docs/adr/0004-autenticacao-propria.md) |
| Estado | Signals + services; mesa por comandos puros | — |
| Biblioteca de UI | Angular Material + CDK | [0005](docs/adr/0005-ui-angular-material.md) |
| CI / ambientes | GitHub Actions no Windows; sem staging hospedado | [0006](docs/adr/0006-ci-windows-sem-staging.md) |
| Painel do Mestre | Tela única do dono para mesas e convites | [0007](docs/adr/0007-painel-do-mestre.md) |
