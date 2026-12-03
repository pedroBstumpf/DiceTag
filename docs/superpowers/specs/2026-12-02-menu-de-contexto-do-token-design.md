# Menu de contexto do token e "Mostrar aos jogadores" — desenho

Data: 2026-12-02 · Estado: em revisão pelo dono do projeto

## 1. Intenção

Na mesa, o mestre e os jogadores mexem nos tokens o tempo todo, e hoje cada opção mora num lugar diferente (janela
"Token", ficha, seletor "Controle" dentro da ficha do NPC). O pedido junta as ações do dia a dia num **menu de
botão direito** sobre o token e corrige o **duplo clique**, que hoje abre a ficha do NPC em vez das opções do token
(a ficha já fica no painel lateral e pode ser aberta pela janela "Token").

O mestre ganha, no mesmo menu, um jeito de **mostrar a ficha ou o inventário a todos os jogadores de uma vez**. Esse
"mostrar" será usado depois em todos os objetos do app (itens, documentos, mapas…), então nasce como um mecanismo
reaproveitável, e não como uma ação só do token.

## 2. Objetivos

1. Duplo clique num token abre a janela "Token" (opções), para personagem e para NPC.
2. Botão direito num token abre um menu com: trazer para a frente / enviar para trás, travar/destravar,
   transformação (espelhar na horizontal, espelhar na vertical, girar).
3. Só para o mestre, no mesmo menu: **Atribuir a** (jogador que controla), **Mostrar ficha** e
   **Mostrar inventário** (com a opção de abrir a loja).
4. Botão direito num item no chão: trazer para a frente / enviar para trás.
5. "Mostrar aos jogadores" como **destino novo do mecanismo de "mostrar na transmissão"** (Modo Streamer), usável por
   qualquer janela que o mecanismo aceite.

## 3. Não objetivos

- Mostrar aos jogadores itens do mundo, documentos, linha do tempo, mapas e raças: o mecanismo fica pronto para eles,
  mas agora só as **fichas da mesa** (personagem, NPC, token de NPC, guilda) podem ir aos jogadores. Os outros tipos
  dependem de o servidor entregar ao jogador conteúdo do mundo que ele não vê (rota da Lore), e são outro trabalho.
- Menu de botão direito no mapa vazio, em paredes, portas, desenhos e anotações: continua como hoje.
- Rotação livre com alça no mapa (só passos fixos, ver §6.4).
- Mudar a ordem entre camadas diferentes (um item no chão nunca passa por cima de um token: são camadas separadas).
- Modo local: "Atribuir a" e "Mostrar" só existem na mesa online (o modo local vai sair, SPEC §6).

## 4. Anti-objetivos (seria um fracasso mesmo funcionando)

- O jogador conseguir **editar** algo que o mestre mostrou, ou continuar vendo depois que o mestre parou de mostrar.
- **Vazar** dados secretos: mostrar só o inventário de um NPC não pode mandar a ficha inteira dele ao navegador do
  jogador (nem escondido no estado).
- O menu cobrir o mapa ou abrir no lugar errado; o menu nativo do navegador aparecer por cima do nosso.
- Quebrar o Modo Streamer que já funciona.

## 5. Abordagens consideradas

1. **Ampliar o "mostrar na transmissão" (escolhida).** O evento `showcase` ganha um destino (transmissão ou
   jogadores) e a parte mostrada. Um só caminho decide o que o servidor libera e para quem, e qualquer janela que hoje
   vai à transmissão pode ir aos jogadores trocando só uma lista. Custo: mexe num caminho que já funciona; os testes
   do Modo Streamer (`server/test/streamer.test.ts`, e2e) têm de continuar passando.
2. **Mecanismo novo, separado do streamer.** Não toca no existente, mas duplica a parte delicada (projeção e
   permissão) e obriga a ligar cada objeto futuro em dois lugares.
3. **Só mandar "abra a janela X".** O jogador só abriria o que já pode ver: a ficha secreta de um NPC não apareceria.
   Descartada por não atender o pedido.

O dono do projeto escolheu a 1.

## 6. O que foi decidido

### 6.1 Duplo clique

`GameTablePage.openToken`: quem **pode editar** o token (`session.canEdit(entry)`) abre a janela "Token"
(`TOKEN_WINDOW + placementId`), seja personagem ou NPC. Quem não pode (jogador × NPC que não controla) continua como
hoje: abre a ficha própria do token só se ela (ou o inventário) estiver liberada (`canOpenSheet`). O botão "Abrir
ficha" da janela "Token" continua sendo o caminho para a ficha.

### 6.2 Menu de botão direito

- Abre com `contextmenu` sobre o token (camada de tokens) e sobre o item no chão (camada de itens), na ferramenta
  Selecionar (quando a camada recebe o ponteiro). O evento faz `preventDefault()` (sem o menu do navegador) e
  `stopPropagation()`.
- Abrir o menu **seleciona** o token (como um clique), para o usuário ver em quem está mexendo.
- Fecha com Esc, clique fora ou ao escolher uma opção (comportamento padrão de menu).
- Aparece no ponto do clique; os itens são os do design system (couro escuro, ícone de 20px, texto em PT-BR).

Itens, na ordem, para o **token** (cada um só aparece se a conta pode fazer aquilo):

| Item | Quem vê | Efeito |
|---|---|---|
| Trazer para a frente | quem edita o token | o token passa a ser desenhado por cima dos outros da cena |
| Enviar para trás | quem edita o token | o token passa a ser desenhado por baixo dos outros |
| Travar posição / Destravar | quem edita o token (ver §9) | liga/desliga a trava |
| Transformação ▸ | quem edita o token | submenu, §6.4 |
| — separador — | mestre | |
| Atribuir a ▸ | mestre, mesa online | submenu, §6.5 |
| Mostrar ficha | mestre, mesa online | §6.6 |
| Mostrar inventário ▸ | mestre, mesa online | submenu: "Mostrar aos jogadores" e a caixa "Loja aberta", §6.6 |

Para o **item no chão**: "Trazer para a frente" e "Enviar para trás", para quem pode gerenciar os itens
(`session.canManageDrops()`). Um jogador que não pode editar nada não ganha menu (o do navegador também não aparece
sobre o token: o `preventDefault` vale sempre).

### 6.3 Frente e trás

- Os tokens são desenhados na ordem de `scene.tokens`; os itens no chão, na de `scene.drops`. "Frente" = fim da
  lista; "trás" = início. A ordem vale dentro da cena inteira (todas as camadas de nível), o que dá o mesmo efeito
  visível dentro de cada camada.
- Comandos com **valor final** (a posição na lista), para dois cliques simultâneos não se anularem:
  `setTokenOrder { placementId, index }` e `setDropOrder { dropId, index }`. O serviço calcula `index`
  (0 para trás, último para frente). Índice fora da lista é limitado; sem mudança, devolve o mesmo estado.
- Ctrl+Z: casos novos em `inverseOf` com o índice anterior.

### 6.4 Trava e transformação

Campos novos e opcionais em `TokenPlacement` (padrão na leitura: sem trava, sem transformação). São do **token
colocado**, inclusive no personagem (cada token do personagem tem os seus); não vão para a ficha.

- `locked?: boolean` — token travado **não muda de posição**: arrastar, arrastar em grupo, WASD/setas e qualquer
  `moveToken`/`moveTokens`/`updatePlacement` com x/y são recusados (no front, o token travado não inicia arraste e sai
  do grupo; no servidor, a regra recusa). Redimensionar, editar barras e abrir janelas continuam valendo. O token
  travado mostra um pequeno cadeado (ícone `lock`) no canto, legível em qualquer zoom, como as outras marcas do token.
  Comando `setTokenLock { placementId, locked }`.
- `flipX?: boolean`, `flipY?: boolean`, `rotation?: number` (graus inteiros, guardado entre 0 e 359) — aplicados
  **só à imagem** do token (barras, etiquetas, nome e cadeado ficam no lugar). Funciona também na vista isométrica
  (a transformação vai dentro do token "em pé"). Comando `setTokenTransform { placementId, flipX, flipY, rotation }`
  com os três valores finais.
- **Giro livre, clicando e arrastando** (pedido do dono): o token selecionado que a conta edita ganha uma **alça de
  girar** (ícone `rotate_right`, no canto oposto ao da alça de redimensionar, mesmo tamanho mínimo legível). Arrastar a
  alça gira a imagem em volta do centro do token, acompanhando o ângulo do ponteiro; **Shift** encaixa em passos de 15°.
  Durante o arraste só a tela local muda (prévia); ao soltar, vai **um** `setTokenTransform` (um Ctrl+Z). Token
  travado também pode girar (a trava é só de posição).
- Submenu "Transformação": Espelhar na horizontal, Espelhar na vertical, Girar 90° (horário), Redefinir (só aparece se
  há alguma transformação), e uma linha de ajuda "Para girar livremente, arraste a alça ↻ do token". Os valores finais
  são calculados no serviço.
- Ctrl+Z: `inverseOf` para os dois comandos, com os valores anteriores.

### 6.5 Atribuir a

Reaproveita o que existe; o submenu é um atalho:
- **NPC:** grava `controllerUserId` na entrada do NPC (o mesmo que o seletor "Controle" da ficha). Vale para **todos os
  tokens daquele NPC**; o submenu diz isso numa linha de ajuda.
- **Personagem:** grava `ownerUserId` na entrada do personagem.
- Opções: "Somente o mestre" (NPC) ou "Ninguém" (personagem, = qualquer um assume, como hoje), e um item por jogador;
  o atual fica marcado. Sem Ctrl+Z (é configuração, não ação do mapa).
- Lista de jogadores (decisão minha): `session.players()` (donos de personagem) **mais** os jogadores na sala agora
  (`session.presence()`, papel jogador, sem a visão do streamer), sem repetir. Só `players()` não serviria para
  atribuir um personagem a quem ainda não tem nenhum.

### 6.6 Mostrar (mecanismo reaproveitável)

**Evento.** O `showcase` da sala passa a levar o destino e a parte:
`{ kind: 'showcase', to: 'stream' | 'players', id: string | null, sheetId?, part?: 'sheet' | 'inventory' }`.
`to` ausente = `'stream'` (compatível com o que existe). `part` ausente = a janela inteira. Para os jogadores, `id: null`
precisa dizer **qual** apresentação termina: o evento de parar leva `stop: id` (ou o desenho equivalente que o
construtor achar mais limpo, desde que valor final e só do mestre).

**Servidor (`Room`).**
- Transmissão: como hoje (uma janela por vez).
- Jogadores: uma lista passageira de apresentações (até 8, as mais antigas saem), cada uma com `id`, `sheetId` e
  `part`. Só aceita do mestre; ficha que não existe é ignorada como hoje.
- A projeção de cada **jogador** (não só do streamer) recebe o que está sendo mostrado, **só a parte mostrada**:
  token de NPC com `part: 'inventory'` = como se `inventoryPublic` estivesse ligado naquele token (sem a ficha);
  `part: 'sheet'` = como `sheetPublic`; fichas de entrada (NPC do painel, guilda) = a entrada como o streamer recebe,
  sem as partes não mostradas. O jeito exato (reaproveitar `withShowcase` com a parte, ou fingir as liberações no
  token antes de projetar) fica com o construtor, mas tem de ter teste provando que a parte não mostrada não sai.
- Quem entra depois recebe as apresentações ativas (como `sendShowcase`).
- Ao mudar a lista, as conexões dos jogadores recebem o estado de novo e o evento; as do mestre, o evento (para os
  botões acenderem).

**Cliente.**
- `session.showcase` continua sendo o da transmissão; um signal novo, `session.presented`, guarda as apresentações aos
  jogadores.
- `sheetAccess`: para o jogador, a ficha apresentada soma (sem tirar nada do que ele já pode) `sheet: true` ou
  `inventory: true` conforme a parte, sempre com `edit: false` se ele não edita a ficha. A aba da ficha só aparece se
  liberada, então "Mostrar inventário" abre direto no Inventário.
- Jogador, ao receber uma apresentação nova: a janela abre na tela dele (`windows.open`), por cima, como qualquer
  janela; ele fecha quando quiser e não pode reabrir pelo evento antigo. Quando o mestre para, a janela do jogador
  fecha (ele perderia o acesso de qualquer forma).
- Mestre: o botão `live_tv` da barra de título vira um pequeno menu com os destinos possíveis para aquele tipo de
  janela ("Na transmissão", "Para os jogadores"), cada um aceso quando ativo. Os destinos por tipo ficam numa tabela
  só (`SHOW_TARGETS: Record<tipo, destinos[]>`), que substitui `SHOWCASE_TYPES`: o tipo novo do futuro entra ali.
  Fechar a janela no mestre para de mostrá-la em todos os destinos.
- Menu do token: "Mostrar ficha" abre a ficha do token (personagem: a entrada; NPC: `npc:<token>`) na tela do mestre,
  se não estiver aberta, e a apresenta aos jogadores com `part: 'sheet'`; clicar de novo para de mostrar (o item fica
  marcado enquanto mostra). "Mostrar inventário ▸ Mostrar aos jogadores" faz o mesmo com `part: 'inventory'`.
  A caixa "Loja aberta" liga/desliga o `inventoryPublic` do token (o que já libera a compra; comando `setTokenPublic`
  com valor final). No personagem, que os jogadores já podem ler, "Loja aberta" não aparece.

### 6.7 Servidor e documentação

- Comandos novos (`setTokenOrder`, `setDropOrder`, `setTokenLock`, `setTokenTransform`) com esquema em
  `command-schemas.ts` e regra em `command-rules.ts`: quem edita o token (`canEditPlacement`) ou o mestre; itens: quem
  gerencia itens. As regras de movimento recusam token travado para todos (inclusive o mestre: ele destrava antes).
- Esquema do evento `showcase` ampliado em `protocol.ts`.
- Atualizar `docs/regras/mesa-de-jogo.md` (menu, duplo clique, trava, transformação, ordem), `docs/regras/mesa-online.md`
  (mostrar aos jogadores) e `docs/GUIA-DA-MESA.md`.

## 7. Restrições

- Regras do `CLAUDE.md`: comandos puros com valor final em `game-table/state/`, permissões em `state/permissions.ts`,
  dados novos opcionais, servidor com esquema e regra, OnPush/signals, sem bibliotecas novas (o menu usa o
  Angular Material/CDK que já estão no projeto).
- Sem `backdrop-blur`; animação só de `opacity`/`transform`.
- Máquina com pouca memória: validação com build + specs afetados + testes do servidor afetados (memória do projeto).

## 8. Deixado ao construtor

- Como posicionar o menu no ponto do clique (`mat-menu` com âncora invisível ou `cdkContextMenuTriggerFor`), desde que
  o visual seja o dos menus que o app já usa.
- Onde exatamente o `contextmenu` é escutado (camadas emitem um evento novo, como `tokenDown`; o `MapStage` abre o
  menu) e como o cadeado aparece no token.
- (Conferido: `tokensByLevel` preserva a ordem dos tokens resolvidos e não puxa o selecionado para cima; basta
  confirmar que `resolvedTokens` segue `scene.tokens`.)
- Formato exato do "parar" de uma apresentação aos jogadores e da lista no `Room`.

## 9. Decisões

Do dono do projeto (2026-12-02):
- **Quem trava e quem destrava:** quem edita o token trava e destrava, inclusive o jogador quando o mestre travou.
- **Giro livre**, clicando e arrastando (alça no token).

Minhas, aprovadas junto com o resto:
- Transformação só na imagem; barras e etiquetas ficam retas.
- Trava bloqueia só a posição (não o tamanho).
- Até 8 apresentações ao mesmo tempo para os jogadores.
- Frente/trás vai ao extremo (não um passo de cada vez).
