# SPEC — Preparação para o back-end e o multiplayer

Decisões de arquitetura e pendências que **precisam ser resolvidas antes ou durante a fase de back-end**.
Cada item diz o que é, por que importa, o que já foi preparado e **quando** fazer.
Complementa o [`ARCHITECTURE.md`](ARCHITECTURE.md) (como o app é hoje) e o [`CLAUDE.md`](CLAUDE.md) (regras de negócio).

---

## 0. Já feito (base para o que vem abaixo)

| O quê | Onde | Para que serve no back-end |
|---|---|---|
| Toda mutação da mesa é um **comando puro** `(estado, payload) → novo estado`, com payload serializável | `features/game-table/state/*.ts`, catálogo em `state/commands.ts` | É o que o cliente envia e o servidor aplica (a mesma função dos dois lados) |
| Ponto único de alteração: `TableSessionService.dispatch(type, payload)` | `table-session.service.ts` | É ali que o comando passa a ir para a rede |
| **Regras de permissão puras** (`canEdit`, `sheetAccess`, `canSeeLoreItem`, `canEditTableItem`…) com quem olha (`Viewer`) como parâmetro | `state/permissions.ts` | O servidor valida cada comando com as mesmas regras |
| **O que o jogador vê** sob a névoa (tokens, anotações, portas) | `state/player-view.ts` | Base do filtro do estado enviado a cada jogador |
| Rolagem com sorteio injetável (`rollDice(config, random, levels)`) | `utils/dice.ts` | O servidor rola com o próprio gerador |
| **Servidor** (HTTP + WebSocket, SQLite) com contas e sessões reais, mesas, membros, convites, mundos e arquivos | `server/` ([guia](server/README.md)) | Base dos repositórios do §2; o front usa só ele desde a #95 (o modo local saiu) |
| Sala da mesa com snapshot + versão, comandos validados (formato e permissão) e aplicados com `applyCommand` | `server/src/realtime/` | §1 itens 1–3 e 5; falta a reconciliação no cliente (item 4) |
| Projeção por jogador (cena aberta, sem notas secretas, fichas de NPC liberadas, sem ações do mestre) com **visão calculada no servidor**: com névoa, só tokens, anotações, itens, efeitos e portas à vista, sem as paredes; os polígonos vão no campo `vision` | `realtime/projection.ts`, `realtime/vision.ts` | §3.1; a memória da névoa também é marcada pelo servidor (`Room.explore`) |
| Ficha validada no servidor (esquema estrito com os limites das regras; raça aplicada pelo servidor; máximo das barras só do mestre; itens revelados) e gravada por campo (`patchSheet`) | `realtime/sheet-rules.ts`, `state/sheets.ts` | §1 "ficha gravada inteira": feito |
| Comandos com o valor final (portas, liberações de token, Lore) e desfazer como comando inverso | `state/fog.ts`, `state/tokens.ts`, `state/lore.ts`, `state/undo.ts` | §1 e §4: feito |
| Rolagem no servidor (`crypto.randomInt`, níveis da ficha atual, gasto de Espírito) | `realtime/rolls.ts` | §3.2 |
| Papel vindo da conta (dono = mestre, convite = jogador) e permissões por comando | `realtime/command-rules.ts` | §3.3 |
| **Mesa online no front**: conta do servidor, mesas e convites (`core/services/server-*.ts`, `online-tables.service.ts`) e a mesa de jogo ligada à sala (`TableRoom`), com reconciliação no cliente | `features/game-table/state/sync.ts`, `services/table-room.ts` | §1 item 4 (feito); arquivos e Worldbuild da mesa online no servidor; eventos efêmeros (ping, efeitos) e sons em tempo real |
| Itens que mudam de lugar em um comando só, com preço e estoque conferidos no servidor | `state/inventory.ts`, `realtime/command-rules.ts` | §1 "transferItem…": feito |
| Rolagem no servidor com itens equipados, estudos e NPC do bestiário | `realtime/rolls.ts` | §3.2: feito |

---

> **Decisão de produto (v0.4.0):** o app é só por convite e roda no computador do dono (`npm run mesa` + Tailscale Funnel). Ver `server/OPERATIONS.md` §1.

## 1. Sincronização em tempo real e conflitos

### Problema
Hoje o `TableState` inteiro (cenas, tokens, fichas, chat de até 300 mensagens, máscara da névoa em
base64) é regravado a cada alteração. No multiplayer, mandar a mesa inteira pela rede porque alguém
moveu um token não escala. Também é preciso decidir o que acontece quando duas pessoas mexem na mesma
coisa ao mesmo tempo.

### Decisão: servidor autoritativo com comandos ordenados

1. **Cada mesa é uma sala** no servidor (WebSocket), com um **log de comandos ordenado** e um
   número de versão que só cresce.
2. O cliente **aplica o comando na hora** (resposta imediata na tela) e o envia como
   `{ type, payload, clientSeq }`.
3. O servidor **valida** o comando (permissões, §3), **aplica a mesma função** de `state/`, grava,
   dá a ele a próxima versão e o **repassa** aos outros clientes da sala.
4. **Reconciliação no cliente:** ele guarda os comandos ainda não confirmados. Ao receber um comando
   de outra pessoa, volta ao último estado confirmado, aplica o comando recebido e reaplica os seus
   pendentes. Comando recusado é descartado, e a tela volta ao estado do servidor.
5. **Entrada na mesa:** o cliente baixa um *snapshot* (estado + versão) e passa a receber os comandos
   seguintes. Periodicamente, o servidor grava um snapshot novo, para não reaplicar o log desde o começo.

**Conflitos:** a ordem do servidor decide, e o último comando a chegar vence, campo a campo. Isso basta
para um VTT porque os comandos são **finos e com valores absolutos** (`moveToken` leva a posição final,
não um deslocamento). Se dois jogadores arrastam o mesmo token, ganha o último, e todos veem o mesmo resultado.

Não usar CRDT no estado da mesa: é complexo demais para o ganho. A exceção é o texto rico (ver abaixo).

### Ajustes necessários nos comandos (fazer no início da fase de back-end)

| Hoje | Problema com duas pessoas | Mudança |
|---|---|---|
| ~~`toggleDoor`, `toggleTokenPublic`, `toggleLoreReveal`~~ | ~~Dois cliques ao mesmo tempo se anulam~~ | **Feito (v0.7):** `setDoorOpen { open }`, `setTokenPublic { part, value }`, `setLoreReveal { folderId, revealed }`; o mesmo valor de novo não muda nada |
| ~~Ficha gravada inteira~~ | ~~Um apaga a alteração do outro~~ | **Feito (v0.7):** `patchSheet { sheetId, patch }` leva só os campos alterados (`null` apaga um campo) e quem aplica junta com a ficha atual. **Feito (#77):** as listas com id vão por item (`lists`: novos, campos alterados de cada item, removidos e ordem; `core/utils/sheet-lists.ts`), no lugar de comandos por item separados; o servidor junta à ficha atual, confere com o esquema estrito e repassa os valores finais. Mesmo campo do mesmo item: vale o último |
| ~~`transferItem`, `buyItem`, `lootItem` (várias gravações no cliente)~~ | ~~Dois jogadores comprando a última unidade duplicam o item~~ | **Feito:** um comando só, executado no servidor, que confere estoque e Eiros (`state/inventory.ts`) |
| `updateScene { patch }` genérico | O servidor não sabe o que está sendo alterado (permissão) | **Decidido manter (v0.7):** ele já é só do mestre e o esquema confere cada campo (`strictObject`). Comandos específicos só quando um campo da cena passar a ser do jogador |
| ~~Memória da névoa (`setExplored`) gravada pelo cliente~~ | ~~Só marcava com o mestre na cena e com a aba dele aberta~~ | **Feito (v0.7):** a sala marca (`Room.explore`, `nextExplored`) com a visão dos jogadores na camada deles; o mestre informa o tamanho do mapa (`Scene.mapSize`, `setMapSize`). Uma máscara só, do grupo |

### O que não vira comando
Pings, efeitos especiais, cursor e token **durante o arraste** são **eventos efêmeros**: são
repassados, mas não entram no log nem são gravados. O token envia `moveToken` ao soltar e, durante
o arraste, só pré-visualizações.

### Texto rico (documentos, anotações da ficha)
- **Primeira versão:** o último a gravar vence, por documento, com um aviso "Fulano está editando".
- **Se houver edição simultânea de verdade:** Yjs + `y-prosemirror`, que o Tiptap já suporta. É a
  única parte que justifica CRDT.

### Quando
**No início da fase de back-end**, junto com o protocolo da sala. A preparação que dava para fazer
sem servidor (comandos puros e ponto único de `dispatch`) já está feita. Fazer o resto antes seria
desenhar o protocolo às cegas.

---

## 2. Repositórios por domínio (no lugar do `StorageService` chave/valor)

> **Situação (#95):** o `StorageService`, o `AuthService` local e o IndexedDB saíram. O front fala direto com o servidor
> pelos serviços de `core/services/server-*.ts`, `online-tables.service.ts`, o `WorldbuildService` e o `FileStore`
> (`ServerFileStore`; `MemoryFileStore` antes da sala ou do mundo). As interfaces abaixo ficam como desenho de referência.

### Problema
O `StorageService` (`get`/`set`/`delete` de chaves como `worldbuild:<userId>`) **não** é a interface que
uma API real teria. Uma API trabalha com operações de domínio ("listar mesas", "salvar ficha").
O mesmo vale para o `AuthService`: autenticação real usa tokens de acesso, expiração e renovação, e não
contas guardadas no IndexedDB.

### Decisão
Interfaces de repositório por domínio, fornecidas por injeção de dependência, como já é feito com o
`SheetStore`. Na fase de back-end, escreve-se a implementação HTTP/WebSocket e troca-se só o provedor.

```ts
abstract class TablesRepository {        // "Minhas mesas"
  abstract list(): Promise<GameTable[]>;
  abstract create(data: NewGameTable): Promise<GameTable>;
  abstract remove(id: string): Promise<void>;   // o servidor apaga estado e arquivos
}

abstract class TableSessionRepository {  // a mesa aberta (ver §1)
  abstract open(tableId: string): Promise<{ state: TableState; version: number }>;
  abstract send(command: TableCommand): void;
  abstract onCommand(fn: (command: TableCommand, version: number) => void): () => void;
}

abstract class WorldRepository {         // mundos do usuário e o Worldbuild de cada um
  abstract worlds(): Promise<World[]>;
  abstract list(worldId: string): Promise<WorldItem[]>;
  abstract save(worldId: string, item: WorldItem): Promise<void>;
  abstract remove(worldId: string, ids: string[]): Promise<void>;
}

abstract class FilesRepository {         // mapas, imagens, áudios — feito como FileStore (core/services/file-store.ts)
  abstract upload(file: Blob): Promise<string>;      // devolve o id
  abstract url(id: string): Promise<string>;         // object URL hoje; URL assinada no servidor
  abstract remove(id: string): Promise<void>;
}

abstract class AuthGateway {             // sessão real: tokens, expiração, renovação
  abstract user: Signal<User | null>;
  abstract login(email: string, password: string): Promise<void>;
  abstract logout(): Promise<void>;
}
```

Na época, cada um teria também uma implementação sobre o IndexedDB, para **modo offline ou de testes** (descartado na #95).

### Por que não agora
- O formato do `TableSessionRepository` (snapshot, envio de comandos, assinatura) é **definido pelo
  protocolo do §1**. Criar agora um "carregar/salvar a mesa inteira" seria criar a interface errada.
- Com uma única implementação, a camada extra não traz ganho hoje.

### Quando
**Primeiro passo da fase de back-end**, junto com a escolha da API. Ordem sugerida: `FilesRepository`
(é o mais isolado: hoje as chaves `blob:` estão espalhadas em vários serviços), depois `AuthGateway`,
`TablesRepository`, `WorldRepository` e, por último, o `TableSessionRepository` junto com o §1.

---

## 3. O navegador do jogador não é confiável

Hoje permissões, visão e rolagens rodam no navegador. Localmente isso é aceitável. No multiplayer,
há três riscos clássicos de VTT.

### 3.1 Névoa, tokens escondidos e segredos do mestre
**Risco:** se o servidor enviar o estado completo, qualquer jogador abre as ferramentas do navegador e
vê os tokens escondidos, as notas do mestre, as fichas de NPC e a lore não revelada.

**Decisão:** o servidor monta, para cada jogador, uma **projeção** do estado com só o que ele pode ver:

| Dado | Regra (já pura no cliente) |
|---|---|
| Tokens fora da visão | `visibleTokensFor` (`state/player-view.ts`) |
| Anotações "só mestre" e fora da visão | `visibleNotesFor` |
| Portas não vistas | `visibleDoorsFor` |
| Fichas e inventários de NPC | `sheetAccess` (`state/permissions.ts`): só o que o mestre liberou naquele token |
| Itens da lore não revelados | `canSeeLoreItem` |
| Ações do mestre e de NPCs não controlados | não enviar |

- **Visão calculada no servidor:** os polígonos de visão (`computeVisibilityPolygon`) são calculados
  pelo servidor com as posições oficiais, e o jogador recebe os polígonos e as entidades visíveis, **não as
  paredes** (elas revelariam a planta do mapa).
- Quando um token se move, o servidor recalcula o que cada jogador vê e envia o que **entrou** ou
  **saiu** da visão dele.
- **Imagem do mapa:** o jogador recebe o mapa inteiro, e a névoa é desenhada por cima. Um jogador
  determinado consegue ver o mapa sem névoa. Decisão: **aceitar no começo**, como fazem os VTTs mais
  usados. Se virar problema, o servidor recorta o mapa por jogador, o que é caro.

### 3.2 Rolagens de dados
**Risco:** dado rolado no navegador pode ser manipulado.

**Decisão:** rolagens que importam (ações e "Rolar") são feitas **no servidor**:
1. o cliente envia a intenção (`useAction { actionId, sheetId }` ou `quickRoll { dice, modifier, tags }`), sem resultado;
2. o servidor recalcula o modificador com as tags **atuais** da ficha (não confia no número enviado),
   sorteia com gerador criptográfico (`rollDice(config, randomInt, levels)`), aplica Estudos e Treinos
   e grava a mensagem do chat;
3. todos recebem o resultado ao mesmo tempo.

As funções de `utils/dice.ts` já são puras e recebem o sorteio como parâmetro, então funcionam no servidor sem mudança.

### 3.3 Permissões
**Risco:** `sheetAccess` e `canEdit` hoje só escondem botões. Qualquer comando pode ser enviado "na mão".

**Decisão:**
- O servidor confere **cada comando** antes de aplicar, com as funções de `state/permissions.ts` e uma
  tabela "comando → regra" (ex.: `moveToken` exige `canEdit` da ficha do token; `setFog` exige mestre).
- O **papel** deixa de ser escolhido na mesa: vem da conta e do convite (dono da mesa = mestre). O botão
  Mestre/Jogador da barra de ações sai, ou passa a ser uma "visão de jogador" só para o mestre.
- O mundo da mesa é do mestre: os jogadores leem só o que ele revelar na aba Lore (o servidor não envia o resto).

### Quando
No **back-end**, junto com o §1. Não há como fazer antes: sem servidor, não há quem aplique as regras.
O que dava para preparar (regras e visão como funções puras, sorteio injetável) já está feito.
**Regra a manter daqui até lá:** toda permissão ou visibilidade nova entra em `state/permissions.ts` ou
`state/player-view.ts`, nunca só no template.

---

## 4. Outras pendências antes do back-end

| Item | Por que importa | Quando |
|---|---|---|
| **Exportar/importar mesa e Worldbuild** | Feito na v0.5.0 como cópia inteira do navegador (`.zehenia`); saiu com o modo local (#95). Exportar uma mesa do servidor continua pendente (§6, item 4). |
| **Arquivos esquecidos ao excluir uma mesa:** `purgeTableData` não apaga as imagens das camadas, as imagens personalizadas de inventário nem as das cópias de ficha dos tokens | Ocupa espaço sem uso; no servidor, vira custo de armazenamento | Ao criar o `FilesRepository` (§2), ou antes, se o espaço virar problema |
| **Ciclo entre features** `game-table` ↔ `worldbuild` | Dificulta separar módulos | **Em parte (v0.7):** `BlobUrlService` foi para `shared/` (lê pelo `BlobReader` da página) e o `QuickActionsService` para `features/tables`. Falta a ficha: o Worldbuild usa a `CharacterSheetView` da mesa, que usa o `TableSessionService` direto em ~40 pontos (única exceção em `scripts/check-deps.mjs`). Ver §6 |
| ~~**Verificação automática das dependências**~~ | ~~A regra só existia no papel~~ | **Feito (v0.7):** `scripts/check-deps.mjs` no `prebuild` (e no CI) |
| ~~**OnPush**~~ | ~~Nenhum componente usava~~ | **Feito (v0.7):** todos os componentes |
| ~~**`GameTablesService.load()`** sem proteção contra trocar de usuário~~ | ~~Lista de mesas de outra conta por um instante~~ | **Resolvido (#95):** o serviço saiu com o modo local |
| ~~**Desfazer (Ctrl+Z)** só nos desenhos~~ | ~~No multiplayer, precisa virar comando inverso~~ | **Feito (v0.7):** Ctrl+Z/Ctrl+Y de todas as ações do mapa como comandos inversos (`state/undo.ts`), conferidos pelo servidor |

---

## 5. Ordem sugerida da fase de back-end

1. ~~Exportar/importar (§4)~~: feito (cópia do navegador; saiu com o modo local, #95).
2. `FilesRepository` e `AuthGateway` (§2), com autenticação real e convites (o papel vem da conta).
3. `TablesRepository` e `WorldRepository` (§2).
4. Ajustes nos comandos (§1: "definir" em vez de alternar, fichas por campo, transferência atômica).
5. Sala da mesa: snapshot + log de comandos + reconciliação (§1), com o `TableSessionRepository`.
6. Validação de permissões no servidor (§3.3) e rolagens no servidor (§3.2).
7. Projeção por jogador com visão calculada no servidor (§3.1).
8. Eventos efêmeros (ping, efeitos, arraste) e, se necessário, edição colaborativa de texto (Yjs).

Situação (v0.7): 1, 4, 5, 6, 7 e a parte de ping/efeitos do 8 estão feitos; 2 e 3 estão feitos no servidor, e
o front usa só o servidor desde a #95 (sem as interfaces de repositório).

---

## 6. Guardado para depois

Pendências conhecidas, em ordem sugerida. Nenhuma bloqueia o uso com os amigos.

| # | Item | Por que importa | O que fazer |
|---|---|---|---|
| 1 | ~~**Testes reais na máquina principal**~~ — **feito (2026-12-07)** | Tailscale Funnel e backup só tinham sido testados com versões de mentira | O dono abriu a mesa pelo Tailscale e jogou com os amigos: tudo funcionou. O Google Drive saiu do padrão: o backup fica em `<pasta do app>\backups` (backup e `npm run restaurar` conferidos) |
| 2 | ~~**Remover as mesas e contas locais** (navegador)~~ — **feito (#95)** | Eram dois caminhos de código: "Neste navegador" (IndexedDB, contas de mentira) e o servidor | Saíram as mesas, os mundos, a conta e a cópia do navegador; não havia dados a levar (decisão do dono). A mesa sem sala ficou só para os testes (`openInMemory`) |
| 3 | **Tailscale embutido** (ponte `tsnet`) | Tiraria a instalação do Tailscale | Desenho em `docs/superpowers/specs/2026-11-06-tailscale-embutido-design.md`. **Guardado (2026-12-07):** o Tailscale instalado atende; se for retomado, o `.exe` da ponte é baixado à mão (o repositório continua privado). Com o caminho B do `PUBLISH.md` (VPS), deixa de ser necessário |
| 4 | **Exportar uma mesa do servidor** | A cópia `.zehenia` saiu com o modo local (#95): hoje não há como exportar | Rota do dono que monta o arquivo com a mesa e os arquivos dela |
| 5 | **Arquivos esquecidos** | Excluir mesa não apaga imagens das camadas, do inventário e das cópias de ficha dos tokens; desfazer o "colar" de token de NPC com imagens deixa as cópias | Varredura de arquivos sem referência no servidor |
| 6 | **A ficha fora de `game-table`** | Última exceção da regra de camadas | A `CharacterSheetView` (e inventário, anotações) passar a usar só o `SheetStore`, com as operações da mesa (ações, janelas, rolagens) num contrato próprio; depois, mover para uma feature de fichas |
| 7 | **Funcionalidades em aberto** | — | ~~**Ctrl+Z da ficha**~~ (feito, #93); **mais de 2 mundos** por usuário (vai ser feito); mural de notícias; trancas nas portas. **Descartados** (2026-11-27): peso no inventário e trocar o mundo de uma mesa já criada |
| 8 | **Testes de componentes** | Com o OnPush, pegariam a tela que deixa de atualizar | Começar pelas camadas do mapa e pela ficha |
| 9 | **Dependências de desenvolvimento** | `npm audit` aponta 2 alertas moderados no Vitest do servidor (só desenvolvimento) | Atualizar o Vitest quando houver versão compatível, com autorização do dono do projeto |
| 10 | **Modo Streamer** — **feito** (2026-12-01), sem as câmeras | Uma terceira visão da partida, para transmitir | Ver §6.1. Falta: câmeras dos jogadores (vídeo do item 7 de §6.2) e testar com o OBS |
| 11 | **Próximas features** (fila definida em 2026-11-30) | Pedidas pelo dono do projeto, uma de cada vez | Ver §6.2: ordem, branch e critérios de cada uma |

### 6.1 Modo Streamer (ideia anotada em 2026-11-27; feito em 2026-12-01, sem as câmeras)

Uma **terceira visão** do jogo, além da do mestre e da do jogador, pensada para transmissão (stream):

- O mestre cria a visão do streamer, que **abre sozinha em outra aba** do navegador.
- A aba mostra **só o mapa**, sem barras nem painéis, e **foca automaticamente nos eventos**: quando um personagem
  rola um dado, quando um item é posto no mapa e quando outras coisas acontecem, a câmera vai até lá e mostra o que
  importa.
- **Rolagens** aparecem com o resultado na tela e depois o chat some.
- O mestre **controla tudo durante a partida** por um **painel do Modo Streamer** dentro do app (o que a visão
  acompanha, o que mostra e quando).

Pontos a decidir quando a feature começar (spec → plano): o que a visão enxerga sob a névoa (provavelmente o mesmo
que os jogadores: um `Viewer` próprio em `state/player-view.ts` e `server/src/realtime/projection.ts`), como a aba
se autentica na mesa online sem uma conta de jogador, e quais eventos geram foco (lista configurável no painel).

Acrescentado em 2026-11-30: a aba também mostra as **câmeras dos jogadores e do mestre** (depende do item 7 de §6.2)
e o foco automático inclui **personagem morrendo** e **efeito especial usado**, além de rolagens e itens no mapa.

Decidido em 2026-12-01: a visão do streamer é **outra aba no mesmo navegador do mestre**, capturada como janela pelo
OBS. Então ela pode usar a sessão do dono (sem link nem conta nova), entrando na sala como "só olhar" e com a projeção
do jogador. As vozes já chegam pela sala (item 7): a aba pode ouvi-las sem falar; cuidado com o som duplicado se a
captura pegar o áudio do computador inteiro. As câmeras dependem da parte de vídeo do item 7, ainda não feita.

### 6.2 Fila das próximas features (definida em 2026-11-30, nenhuma iniciada)

Uma de cada vez, na ordem abaixo: das mais simples para as mais complexas, e as que servem de base antes das que
dependem delas. Cada uma tem a sua branch, criada a partir da `main` em 2026-11-30 (sem nº de issue, porque as issues
ainda não existem: ao abrir a issue, renomear com `git branch -m feat/<nº>-<descrição>`). Antes de começar cada uma:
atualizar a branch (`git pull --rebase origin main`), spec curta → plano → código.

| # | Feature | Branch | Depende de | Tamanho |
|---|---|---|---|---|
| 1 | ~~Poder Final no cartão de rolagem~~ **feita** (#32) | `feat/poder-final-rolagem` | — | Pequena |
| 2 | ~~Avançar e voltar músicas e sons~~ **feita** (#34) | `feat/avancar-musica` | — | Pequena/média |
| 3 | ~~Ficha sem envio a cada tecla~~ **feita** | `perf/ficha-sem-envio-por-tecla` | — | Pequena |
| 4 | ~~Jogadores online na mesa~~ **feita** | `feat/jogadores-online` | — | Média |
| 5 | ~~"Fulano está digitando / editando esta ficha"~~ **feita** | `feat/aviso-digitando` | 4 | Média |
| 6 | ~~Ficha de guilda~~ **feita** | `feat/ficha-guilda` | explicação do dono | Média/grande |
| 7 | Câmera e voz na mesa — **voz feita** (pelo servidor); câmera pendente | `feat/camera-e-voz` | 4 | Grande |
| 8 | ~~Modo Streamer~~ **feito** (sem as câmeras) | `feat/modo-streamer` | 4, 7 | Grande |

**1. Poder Final no cartão de rolagem.** O Poder Final = modificador da rolagem ajustado pelo resultado + modificador
de itens (que se soma depois da rolagem). Ajuste do modificador da rolagem (a parte do personagem, `characterModifier`):
falha crítica → vira negativo · falha → 1 · sucesso parcial → metade · sucesso → igual · sucesso crítico → dobro.
Mostrar o Poder Final em destaque no cartão do chat (`chat-panel`).
*Feita (#32), com as decisões do dono do projeto:* falha crítica = `−|mod|`, nunca abaixo de −2; a metade arredonda
para cima; só 2d12. Os itens somam sempre ao modificador do personagem **antes** do ajuste pelo resultado, mesmo fora
do total da rolagem (corrigido em #78; antes só entravam com "Somar itens ao total", depois do ajuste). Calculado na exibição (`finalPower`), sem mudar o servidor. Regra completa em
`docs/regras/fichas.md` ("Poder Final").

**2. Avançar e voltar músicas e sons.** Barra de posição (e tempo) em cada faixa do mixer (`sound-list`) para pular
partes. Local: `audio.currentTime`. Online: comando novo com o valor final (ex.: `seekSound { id, offsetMs }`; o
servidor recalcula o horário de início, como no `setSoundPlaying`), com esquema em `command-schemas.ts` e regra em
`command-rules.ts` (só o mestre); as outras máquinas reposicionam por `trackOffset`. Arrastar a barra = rajada
(`burstKey`), só o último valor.

**3. Ficha sem envio a cada tecla.** Hoje os campos de texto da ficha (nome da relação, tema, objetivo, estudos, tags)
usam `(input)`: cada tecla vira um `patchSheet` enviado ao servidor, gravado e repassado a todos (é o "ver o outro
digitando em tempo real"). Trocar por envio depois de uma pausa curta e ao sair do campo (debounce + `blur`), com a tela
de quem digita atualizando na hora. Menos mensagens, gravações e redesenhos; o aviso do item 5 cobre o "alguém está
mexendo aqui". *Feita:* na sessão, não nos campos — a digitação (relações, temas, estudos e as anotações, que mandavam
todas as páginas a cada tecla) virou rajada enviada após 800 ms de pausa ou a cada 3 s (`isSheetTyping` em
`state/sync.ts`); fechar a página ou sair da mesa envia o que esperava. Detalhes no `CLAUDE.md` ("Rajadas").

**4. Jogadores online na mesa.** Cards com o nome de quem está conectado no canto inferior esquerdo da mesa (mesmo
lugar onde ficarão as câmeras). O servidor já conta a presença (`RealtimeHub.presence`): passar a enviar à sala a lista
(conta, nome, papel) quando alguém entra ou sai (mensagem nova no protocolo da sala, `TableRoom`). Mesa local: só você.
Respeitar o modo imersivo e não cobrir o mapa (cards pequenos, escondíveis).
*Feita:* mensagem `presence` da sala e cards `OnlinePlayers`. O próprio card aparece sempre, mesmo sozinho (online
ou na mesa local), porque ali também vai ficar a própria câmera. Detalhes no `CLAUDE.md` ("Quem está na mesa").

**5. Aviso "está digitando / editando".** No chat: "{nome} está digitando". Na ficha aberta: "{nome} está editando esta
ficha". Evento passageiro pela sala (`sendEvent`, sem gravar), enviado no máximo a cada ~2 s enquanto a pessoa digita
e que some sozinho depois de ~4 s sem novo aviso. O da ficha só vai para quem pode abrir aquela ficha (regra em
`state/permissions.ts`, reaplicada no servidor). Nome vem da lista do item 4.
*Feita:* como planejado, com o aviso do chat numa linha fixa acima do campo e o da ficha na barra de abas (não empurra
o conteúdo). Mandar a mensagem tira o "digitando" na hora. Detalhes no `CLAUDE.md` ("Aviso digitando").

**6. Ficha de guilda.** Terceiro tipo de ficha, além de personagem e NPC.
*Feita:* modelo próprio (`GuildSheet` em `TableEntry.guild`, comandos `patchGuild`/`setGuildMembers`), membros escolhidos
pelo mestre, cinco status (Defesa, Intriga, Magia, Riqueza, População), temas com níveis de 2 a 12 e um defeito,
Pesquisas e Construções, aba Hierarquia (cargos + até 7 cards por linha) e rolagem pela guilda. Desenho em
`docs/superpowers/specs/2026-11-30-ficha-guilda-design.md`; regras no `CLAUDE.md` ("Ficha de guilda").

**7. Câmera e voz na mesa.** Quadrados pequenos no canto inferior esquerdo (nos cards do item 4), cada pessoa liga e
desliga a própria câmera e o microfone, sem programa externo. WebRTC nativo do navegador (sem biblioteca nova), em malha
(cada um liga a cada um; serve para ~6 pessoas), com a sinalização (oferta, resposta, candidatos) passando pela sala
WebSocket que já existe, só entre membros da mesma mesa. *A decidir na spec:* o Tailscale Funnel só passa HTTPS (TCP);
o áudio e o vídeo vão direto entre as máquinas e, em algumas redes, precisam de um servidor TURN (serviço externo ou
próprio) — escolher sem expor dados desnecessários (STUN público revela o IP aos outros participantes); ajustar a CSP;
permissão de câmera/microfone exige HTTPS (o Funnel e o `localhost` atendem).
*Voz feita (2026-12-01), sem STUN/TURN, por decisão do dono do projeto:* a voz vai **pelo servidor**, como quadros
Opus binários na sala (WebCodecs + AudioWorklet, sem biblioteca), repassados às outras contas da sala; microfone
desligado ao entrar. Desenho em `docs/superpowers/specs/2026-12-01-voz-pelo-servidor-design.md`; regras no `CLAUDE.md`
("Voz na mesa"). **Câmera fica para depois**, com WebRTC e a decisão de STUN/TURN acima (a `Permissions-Policy` hoje
proíbe a câmera: liberá-la junto).

**8. Modo Streamer.** Ver §6.1, com as câmeras do item 7 e os focos novos (morte de personagem, efeito especial).
*Feito (2026-12-01), sem as câmeras:* aba `/mesa-online/:id/transmissao` do mestre, entrando na sala com
`?view=streamer` (o servidor a projeta como jogador sem personagem e ela só olha); câmera automática em rolagens, itens
no mapa, personagem caído e efeitos; cartão de rolagem; painel do mestre (câmera automática, seguindo um token ou
parada; acontecimentos; tempo; "mostrar o que estou vendo"). Desenho em
`docs/superpowers/specs/2026-12-01-modo-streamer-design.md`; regras no `CLAUDE.md` ("Modo Streamer").
