# Ficha de guilda — desenho

Feature 6 da fila (`SPEC.md` §6.2), branch `feat/ficha-guilda`. Conversa com o dono do projeto em 2026-11-30.

## 1. Intenção

Os jogadores participam de uma organização (guilda, ordem, reino) que tem números, história, tesouro e gente
próprios. A ficha de guilda é um **terceiro tipo de ficha**, ao lado de personagem e NPC: o Narrador a cria na mesa e
decide quais jogadores fazem parte dela; esses jogadores **veem, editam e rolam pela guilda** juntos.

## 2. O que o dono decidiu

- **Modelo separado** (não um modo da ficha de personagem): tipo de dado, janela e comandos próprios.
- No painel direito, aba **Fichas**, uma terceira seção **"Guildas"** (depois de Personagens e NPCs), onde as guildas
  são criadas e listadas.
- Conteúdo, comparado à ficha de personagem:
  - **Igual:** imagem, nome, **Relações**, **Equipados**, **Inventário** (exatamente igual, com Eiros) e **Anotações**.
  - **Não tem:** raça, sub-raça, rótulos de personagem, tag mágica, aba Habilidades.
  - **Status:** cinco barras em vez de Corpo/Mente/Espírito — **Defesa** (vermelho), **Intriga** (verde),
    **Magia** (azul), **Riqueza** (roxo), **População** (amarelo).
  - **Três temas.** Cada nível de cada aspecto (tag) **vale 2**: de 2 a 12. Cada tema tem **um Defeito** (também de
    2 a 12) e **um Objetivo**, que avança ou é abandonado como o do personagem.
  - **Pesquisas e Construções** no lugar de Estudos e Treinos.
  - **Aba Hierarquia** no lugar de Habilidades (ver §5).
- **A guilda rola:** pode agir no botão "Rolar". As tags da guilda **não** somam nas rolagens dos personagens membros.

## 3. Objetivos, fora do escopo, o que seria fracasso

**Objetivos:** a guilda funciona na mesa local e na online, com as mesmas regras no servidor (permissões, campos do
mestre, rolagem); vários membros editam ao mesmo tempo sem perder dados (patch por campo, como a ficha).

**Fora do escopo:** token de guilda no mapa; ações/habilidades da guilda (barra de baixo); comprar nas lojas com o
dinheiro da guilda; desfazer (Ctrl+Z) na ficha de guilda (a ficha de personagem também não tem); guildas no Worldbuild
(a guilda é da mesa).

**Fracasso, mesmo funcionando:** um jogador que não é membro ver ou mexer na guilda (online, o servidor tem de barrar);
a ficha de personagem ficar mais difícil de manter por causa da guilda; dados antigos deixarem de abrir.

## 4. Abordagens consideradas

1. **Mesma janela da ficha de personagem, com um modo "guilda".** Menos código, mas a `CharacterSheetView` (já grande)
   ganharia mais condições, e guilda e personagem ficariam presos ao mesmo modelo. **Recusada pelo dono.**
2. **Modelo separado, reaproveitando as peças (escolhida).** `GuildSheet` própria, janela `GuildSheetView` própria,
   comando `patchGuild` próprio. Reaproveita os componentes que não dependem do tipo de ficha: `SheetInventory`,
   `SheetNotes`, `LevelPips`, `TagEditor`, `ItemCardView`, `EquippedItemWindow`. Para isso, inventário e anotações
   passam a ler e gravar por uma interface estreita ("quem tem inventário/anotações"), e não mais direto da
   `CharacterSheet`.
3. **Modelo separado, sem reaproveitar.** Copiar inventário e anotações para a guilda. Recusada: duplicaria a parte mais
   delicada (cópia sob demanda, imagens, transferências, loja) e as duas cópias se afastariam.

## 5. Desenho

### 5.1 Dados (`core/models/guild.model.ts`, novo; puro, sem Angular — o servidor importa)

- `TableEntryKind` ganha `'guild'`. A entrada leva `guild?: GuildSheet` (padrão `defaultGuild()`, lido por
  `normalizeGuild`, como `normalizeSheet`) e `memberUserIds?: string[]` (contas que fazem parte; só o mestre altera).
- `GuildSheet`:
  - `blobId?` — imagem da guilda.
  - `relations: CharacterRelation[]` — mesmo tipo e mesma tela do personagem (nível 1–6, sem dobrar).
  - `bars: TokenBar[]` — as cinco barras fixas `GUILD_STATUS_BARS` (ids `guild-defense`, `guild-intrigue`,
    `guild-magic`, `guild-wealth`, `guild-population`; cores vermelho, verde, azul, roxo, amarelo), garantidas por
    `withGuildBars` como `withStatusBars`. Começam em 24/24 (`DEFAULT_STATUS_MAX`).
  - `tags: Tag[]` — etiquetas do card de Status (ver §7, decisão minha).
  - `themes: GuildTheme[]` — sempre 3. `GuildTheme { id, name, tags: GuildAspect[], flaw: GuildAspect, goal,
    goalProgress, goalAbandon }`, com `GuildAspect { id, text, level }`. **`level` guardado de 1 a 6** (os losangos de
    sempre); o valor exibido e usado na rolagem é `level × GUILD_LEVEL_STEP` (2) → 2 a 12. O defeito guarda 1–6 e vale
    −2 a −12. Defeito vazio (`text` vazio) não entra nas rolagens.
  - `researches: CharacterStudy[]` — sempre 3 ("Pesquisas e Construções"), mesma regra de SA/SN dos Estudos.
  - `inventory: InventoryEntry[]`, `eiros: number`, `notes: NotePage[]` (com as páginas fixas Background e Jornal).
  - `hierarchy: GuildRank[]` — `GuildRank { id, title, members: GuildMember[] }` (até `GUILD_RANK_MAX_MEMBERS` = 7;
    linhas sem limite). `GuildMember { id, entryId?, blobId?, name? }`: `entryId` = personagem ou NPC da mesa;
    sem `entryId`, é um card de imagem (`blobId`) com legenda opcional (`name`).
- `hasSheet('guild')` continua **falso** (a guilda não tem `CharacterSheet` nem token). Funções novas para o que é
  comum: "tem inventário" (personagem, NPC, guilda) e "tem anotações" (personagem, guilda).

### 5.2 Comandos (`state/guilds.ts` + spec)

- Criar e excluir: os comandos de entrada que já existem (`addEntry`/`removeEntry`), com `kind: 'guild'`.
- `patchGuild { entryId, patch }` — por campo, `null` apaga (mesma ideia do `patchSheet`). Digitação nos textos
  (relações, temas, pesquisas, anotações, cargos) entra na rajada de digitação (`isSheetTyping` estendido).
- `setGuildMembers { entryId, userIds }` — valor final, só o mestre.
- Inventário: `transferItem`, `dropFromInventory`, `pickUpDrop` e afins passam a achar o inventário por um helper
  ("inventário da ficha `id`": personagem/NPC/token de NPC/guilda), em vez de ler `sheet.inventory` direto.

### 5.3 Permissões (`state/permissions.ts` + spec)

- `isGuildMember(entry, viewer)`; `canEdit` da guilda = mestre ou membro. Mesa local (sem `shared`): todos.
- `sheetAccess` para guilda: membro/mestre = tudo; os outros = nada (nem veem a guilda na lista).
- Campos do mestre, como na ficha: **máximo das barras** e **SN das pesquisas** (`canEditStatusMax`); a lista de
  membros. O resto, qualquer membro.
- Aviso "editando esta ficha" (`sheetEditNoticeVisible`) vale para guildas: só membros e mestre recebem.

### 5.4 Painel e janela

- **Aba Fichas → seção "Guildas"**: "+" só para o mestre (cria "Nova guilda" e abre a janela); cada linha mostra a
  imagem/ícone (`groups` ou `castle`), o nome, renomear com duplo clique e excluir (só mestre, com confirmação
  nomeando a guilda). O jogador vê só as guildas de que é membro; sem nenhuma, a seção não aparece para ele.
  Guildas não são arrastáveis para o mapa.
- **Janela `GuildSheetView`** (`components/guild-sheet/`, tipo `guild`, mesmo tamanho da ficha, 880×700), abas
  **Ficha · Inventário · Anotações · Hierarquia**, aviso "editando" na barra de abas, como a ficha.
  - Topo da aba Ficha, **só o mestre**: "Membros" — lista de jogadores (`session.players`) com caixas de seleção.
  - Botão **"Rolar pela guilda"** no cabeçalho da janela (membros e mestre): abre o `QuickRoll` com a guilda como
    quem age.
  - **Básico:** imagem (enviar, biblioteca para o dono), nome. Sem raça, rótulos nem jogador dono.
  - **Status:** as cinco barras (mesmo controle de valor/máximo) + etiquetas.
  - **Relações:** igual ao personagem.
  - **Temas:** nome; aspectos com `LevelPips` mostrando o valor dobrado (rótulo "2…12" ao lado do losango aceso, ou
    o número); **um** Defeito (texto + losangos negativos, valor −2 a −12); Objetivo com avanço/abandono, igual.
  - **Equipados:** igual (abre `equip:<id da guilda>:<id no inventário>`).
  - **Pesquisas e Construções:** os três cards de SA/SN, com o texto de ajuda adaptado.
- **Inventário:** o `SheetInventory` de sempre, com Eiros no topo. Sem preço/loja (é coisa de NPC). "Dar para…" da
  guilda lista os personagens; "Dar para…" de um personagem passa a listar também as guildas de que a conta é
  membro (para guardar itens no tesouro). Itens da guilda **não** são largados no mapa (a guilda não tem token).
- **Anotações:** o `SheetNotes`, compartilhado entre os membros (diferente do personagem, cujas anotações o servidor
  esconde dos outros).

### 5.5 Aba Hierarquia (`components/guild-hierarchy/`)

Um organograma de cima para baixo: cada linha é um nível, a de cima é o topo da guilda.

```
 ┌────────────────────────────────────────────────────────────────┐
 │ [Rei            ]      (●) Aldren                               │
 │                          │                                     │
 │ [Capitães       ]   (●) Mira   (●) Torvin   (+)                 │
 │                          │                                     │
 │ [Soldados       ]   (●) (●) (●) (●) (●) (●) (●)   ← 7 = cheio   │
 │                                                                │
 │ + Nova linha                                                   │
 └────────────────────────────────────────────────────────────────┘
```

- À esquerda, o **cargo** (campo de texto livre: "Capitão", "Líder", "Rei", "Soldado", "Cabo"…).
- À direita, até **7 mini-cards** centralizados: imagem redonda/quadrada pequena + nome embaixo; um filete dourado
  liga o centro de uma linha ao da seguinte (efeito de árvore).
- Card **"+"** enquanto houver menos de 7: menu com **Personagens** e **NPCs** da mesa e **Enviar imagem** (e
  "Imagem da biblioteca" para o dono). Personagem/NPC mostra a imagem e o nome atuais da ficha; clicar abre a ficha
  dele, se a conta puder abri-la. Card de imagem mostra a imagem e uma legenda editável.
- Cada linha: subir/descer, excluir (confirma se tiver cards). Cada card: tirar (×).
- Ficha de personagem/NPC excluída: o card some na leitura. Imagens dos cards de imagem são apagadas ao tirar o card,
  excluir a linha ou excluir a guilda.
- Pôr alguém na hierarquia **não** dá acesso à guilda (acesso é a lista "Membros" do mestre).

### 5.6 Rolagem da guilda

- A guilda pode ser **quem age** no `QuickRoll`: o mestre também a escolhe no menu "Agindo" da barra de baixo; o
  jogador membro usa o botão "Rolar pela guilda". A barra de baixo fica vazia com a guilda agindo (não há ações).
- Etiquetas disponíveis no 2d12: aspectos dos temas (+2×nível), defeitos (−2×nível), etiquetas dos itens equipados
  (com "Somar itens ao total"), etiquetas de status e as pesquisas (treino, como os estudos: `studyGain`).
  3d6 = só o modificador fixo, como hoje. Sem Mana.
- No chat a rolagem sai **em nome da guilda**. Pesquisa que alcança o SN avisa "⭐ … subiu de nível!" como o estudo.
- As tags da guilda não aparecem nas rolagens dos personagens.

### 5.7 Mesa online e servidor

- `command-schemas.ts`: esquema de `GuildSheet` com limites (textos, 3 temas, 3 pesquisas, linhas da hierarquia,
  7 cards) e `GUILD_SCHEMA_IS_COMPLETE`; esquemas de `patchGuild` e `setGuildMembers`.
- `command-rules.ts`: `patchGuild` = mestre ou membro, com os campos do mestre conferidos (máximo das barras, SN);
  `setGuildMembers` = só mestre; transferências de/para guilda conferem que a conta edita as duas pontas como hoje.
- `projection.ts`: a guilda só vai para o mestre e os membros. Para o membro, os personagens e NPCs citados na
  hierarquia chegam com o mínimo para desenhar o card (nome e imagem), mesmo NPCs que ele não veria de outro jogo —
  o mestre, ao pôr o NPC na hierarquia, revela nome e imagem aos membros.
- `rolls.ts`: guilda como quem rola (níveis dobrados, treino das pesquisas, nome no chat).
- `room.ts`: aviso "editando" para guildas.
- `browser-copy.ts` (`stateForServer`): membros da guilda são tirados ao importar (as contas locais não existem no
  servidor); as imagens da guilda (ficha, inventário, hierarquia) entram em `stateBlobIds` e são trocadas.
- Exportar meus dados (LGPD, `account.service.ts`): nada muda (a guilda não é de uma conta).

## 6. Restrições

- Regras puras em `state/`/`utils/`/`core/models`, sem Angular, com spec; o servidor importa as mesmas.
- Comandos com o valor final; patch por campo; dados novos opcionais com padrão na leitura.
- OnPush, signals, Tailwind, textos e comentários em PT-BR, design do grimório (60/30/10, ouro só no destaque).
- Nenhuma biblioteca nova. Validar com `npm run build`, os specs afetados e, no servidor, `npm run typecheck` + os
  testes afetados.

## 7. Decisões minhas (o dono pode corrigir)

1. Acesso por lista de contas escolhida pelo mestre (`memberUserIds`); quem não é membro não vê a guilda.
2. Só o mestre cria, exclui e escolhe membros.
3. Etiquetas no card de Status, como no personagem (servem nas rolagens).
4. Um Defeito por tema (não uma lista).
5. Níveis guardados de 1 a 6 e exibidos/rolados em dobro.
6. A guilda não vai ao mapa; itens dela não são largados no mapa.
7. Inventário da guilda com Eiros e "Dar para…" nos dois sentidos; compra em lojas continua do personagem.
8. Anotações compartilhadas entre os membros.
9. Membros da hierarquia são separados dos membros com acesso.
10. Os NPCs na hierarquia mostram nome e imagem aos membros.
11. Botão "Rolar pela guilda" na janela para o jogador; menu "Agindo" para o mestre.

## 8. Fica para quem constrói

Nomes de funções e arquivos além dos citados; o ícone da guilda; o desenho exato dos cards e do filete da árvore;
como generalizar `SheetInventory`/`SheetNotes` (interface estreita no `SheetStore` ou entrada própria); a ordem de
leitura dos dados no `TableSessionService`; os limites numéricos dos esquemas.
