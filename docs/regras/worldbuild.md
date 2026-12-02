# Mesas, mundos, Worldbuild e barra lateral

Regras detalhadas, tiradas do `CLAUDE.md` (que tem o índice). Leia quando a tarefa tocar neste assunto e
atualize aqui quando a regra mudar.

## Mesas (`GameTablesService`)
- Campos: nome (obrigatório, até 60), sistema (texto livre com sugestões `GAME_SYSTEMS`), descrição (até 400),
  jogadores (1–20), cor de destaque (`TABLE_ACCENTS`), dono (`ownerId`) e **mundo** (`worldId`, escolhido na criação;
  ausente = o primeiro mundo, `DEFAULT_WORLD_ID`). Ao abrir a mesa, `GameTablePage` abre o mundo dela
  (`WorldsService.select`): a aba Lore, o bestiário, os itens do inventário e as raças vêm desse mundo.
- Lista mostra só as mesas do usuário atual, mais recentes primeiro.
- Excluir uma mesa apaga também `table-state:<id>` e os Blobs dela (mapas, áudios, imagens de token).

## Worldbuild (`WorldbuildService`)
- Tipos: `folder`, `document` (HTML do Tiptap em `content`), `timeline` (`events[]` + `links[]`), `image` (`blobId`),
  `item` (cartão: `blobId` opcional = imagem, nome, `description` e `tags: Tag[]`; a descrição também pode ser
  personalizada no inventário, como nome e etiquetas), `npc` (bestiário: `sheet` + `token` padrão;
  padrões em `npcSheetOf` / `npcTokenOf`), `race` (Raça: `traits` = características em texto, sem cor nem nível — raças antigas com `tags` valem pelo
  texto, `raceTraitsOf` —, imagens padrão opcionais `maleBlobId` /
  `femaleBlobId` — só guardadas por enquanto — e `statusMods` por barra de status; editor `RaceCard`, menu Criar →
  "Raça"; `setRaceImage` / `clearRaceImage`; excluir apaga as imagens).
- **Bestiário (NPCs):** aba **NPCs** do explorador (e "NPC" no menu Criar). A ficha base abre com a mesma
  `CharacterSheetView` + `WorldNpcStore` (diretiva `appWorldNpcSheet`), sem Anotações e sem os espaços de Habilidade
  dos Aspectos. A aba **Automações** edita ali mesmo (nome, dados, modificador; ícone, tags e efeito só na mesa) as `WorldItem.abilities`
  do NPC, que valem em todas as mesas do mundo (ver "Ações automatizadas").
  Excluir um NPC do Worldbuild apaga a imagem e as imagens personalizadas do inventário dele.
- **Abas do explorador** (ícones com o nome na dica e contador; `LIST_VIEWS` em `explorer.ts`): **Arquivos** (árvore) e
  uma lista plana por tipo — Itens, NPCs, Raças, Linhas do tempo, Documentos e Mapas —, com busca e botão "Novo"
  (em Mapas, envia imagens); a aba Arquivos tem "Nova pasta". Valem no Worldbuild e na janela de explorador da mesa.
- **Itens do mundo:** aba **Itens** do explorador; itens também ficam na árvore. O cartão (`ItemCard`) é editável na janela do item e só
  leitura no inventário da ficha. Trocar a imagem usa `setImage` (apaga a anterior). Como os demais itens, aparecem
  na aba Lore da mesa e abrem em janela lá.
- **Mesa de trabalho** (página Worldbuild): as janelas abertas ficam salvas **por mundo** (`WorldbuildService.desk` /
  `saveDesk`, chave `desk:<usuário>:<mundo>`, debounce de 300ms + `flush`) e voltam iguais ao recarregar
  (`WindowManagerService.restore`; janelas de itens excluídos são descartadas). **Pastas** também abrem como janela
  ("Abrir na mesa de trabalho" no menu da pasta, `Explorer.folderWindows`): `FolderView` mostra o conteúdo e cada item
  clicado abre a janela dele. Na mesa de jogo as janelas não são salvas (e pastas não abrem como janela).
- Árvore por `parentId` (`null` = raiz). Ordenação: pastas primeiro, depois nome (pt-BR, numérico).
- Nomes padrão sem repetição na mesma pasta ("Novo documento 2"...).
- Mover: proibido mover uma pasta para dentro dela mesma ou de um descendente.
- Excluir pasta exclui todo o conteúdo e apaga os Blobs de imagem.
- Arquivos soltos no explorador: apenas imagens são aceitas.

## Mundos (`WorldsService`, `core/`)
- **Com a conta do dono, o Worldbuild é o do servidor:** a barra lateral lista os mundos do servidor (`ServerWorldsService`) e `/worldbuild`
  sem parâmetro vai ao último usado (`Worldbuild.goToServerWorld`; enquanto decide, `resolving` esconde a tela e impede criar itens ou
  gravar janelas no mundo local). Mundos locais só aparecem em "Neste navegador" se tiverem conteúdo, e abrem com `?local=1`.
  Sem servidor, ou sem mundos nele, vale o mundo local, como abaixo.
- Cada usuário tem até **`MAX_WORLDS` = 2** mundos; cada um é um Worldbuild separado (`worldbuild:<usuário>:<mundo>`).
  O primeiro (`DEFAULT_WORLD_ID`, "Meu mundo") usa a chave antiga `worldbuild:<usuário>`: nada foi migrado.
  Lista em `worlds:<usuário>` (sem lista salva = só o primeiro); o mundo aberto fica em `localStorage dicetag.world.<usuário>`.
- `WorldbuildService` carrega sempre o **mundo aberto** (`activeId`): trocar de mundo grava as pendências na chave antiga.
- Página Worldbuild: seletor no cabeçalho do explorador (`Explorer.worldSwitcher`): trocar, criar (até 2), renomear,
  excluir. **Excluir** apaga itens e Blobs e só é permitido se **nenhuma mesa** se passa no mundo e se sobrar outro.
  Na mesa, o explorador não troca de mundo (é o da mesa). Barra lateral: grupo "Mundos" lista os mundos (abre o Worldbuild) e cria um mundo no servidor.

## Barra lateral (`layout/sidebar`)
- **Quem vê o quê:** `owner()` = conta do dono **ou** `ServerAccountService.localOnly` (sem servidor, só o `ng serve`: sem conta,
  tudo neste navegador — a mesma regra do `ownerGuard`). Sem servidor, o "+" cria a mesa (`GameTablesService`, no mundo aberto)
  e o mundo (`WorldsService`) neste navegador.
- Páginas soltas (dono: Início, **Painel do Mestre** — só com a conta do servidor —, Arquivos) e três **grupos que abrem e fecham** (quais estão abertos fica em
  `localStorage dicetag.sidebarGroups`; padrão: todos abertos). Com a barra recolhida, o ícone do grupo expande a barra e o abre.
  - **Mesas de jogo:** mesas online (`OnlineTablesService`, carregadas pela barra quando há conta; abrem `/mesa-online/:id`) e,
    para o dono, as deste navegador ("Neste navegador", `/mesa/:id`); até 6 + "Ver todas" / "Gerenciar mesas e convites" (`/mesas`).
    "+" (dono) = campo de nome ali mesmo (Enter cria, Esc cancela): mesa online no mundo que o Worldbuild abriria
    (`ServerWorldsService.preferred`).
  - **Worldbuild** (dono): os tipos de item (Pastas e arquivos, Documentos, Linhas do tempo, NPCs, Raças, Itens, Mapas) do mundo
    que o Worldbuild mostra ("em <mundo>"). Clique = `/worldbuild?aba=<tipo>` (o explorador abre nessa aba: `Explorer.startView`,
    `EXPLORER_VIEWS`); "+" = `?novo=<tipo>` (Mapas: abre a aba, onde fica o envio). Na página do Worldbuild, mantém o mundo aberto
    (`queryParamsHandling: merge`). O `?aba=` só é limpo depois de o mundo ser decidido (antes, cancelaria a navegação dele).
  - **Mundos** (dono): mundos do servidor e os deste navegador com conteúdo; "+" = campo de nome → `ServerWorldsService.create`
    (`POST /worlds`; desabilitado no limite de `MAX_WORLDS`) e abre o mundo novo.

## Linha do tempo (mapa mental)
- Eventos são cartões livres no quadro (`x`/`y` = canto superior esquerdo; tamanho fixo `TIMELINE_CARD`),
  ligados por `TimelineLink { id, from, to, label? }`. Data é **texto livre** (calendários de fantasia).
- **Migração** (só em `WorldbuildService`, ao carregar): eventos sem posição viram coluna e, se não havia
  `links`, cada evento é ligado ao seguinte.
- Duplo clique no fundo / "+ Evento" cria; alças "+" do cartão selecionado: clique cria evento conectado
  naquela direção, arrastar até outro cartão cria a seta. Shift ao mover alinha à grade (24px).
- Delete remove o evento (e suas setas) ou a seta selecionada. "Organizar automaticamente" = árvore da
  esquerda para a direita a partir dos eventos sem entrada (`treeLayout`).
- **Referências** (`TimelineEvent.refs` = ids de itens do mundo): na edição do evento, busca (sem acento) por qualquer
  item que não seja pasta nem a própria linha do tempo (`referenceCandidates`, `utils/references.ts` + spec) e chips com
  ×; no cartão, chips clicáveis abrem o item na janela dele (`TimelineEditor.openItem` → `open()` do Worldbuild ou da
  mesa). Itens excluídos somem das referências (`resolveReferences`). Na mesa, o jogador só abre o que o mestre revelou
  (`GameTablePage.open` não abre nada sem permissão e avisa).
