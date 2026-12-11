# Mesas, mundos, Worldbuild e barra lateral

Regras detalhadas, tiradas do `CLAUDE.md` (que tem o índice). Leia quando a tarefa tocar neste assunto e
atualize aqui quando a regra mudar.

## Mesas (`OnlineTablesService`, no servidor)
- Campos: nome (obrigatório, até 60), sistema (texto livre com sugestões `GAME_SYSTEMS`), descrição (até 400),
  jogadores (1–20), cor de destaque (`TABLE_ACCENTS`), dono (`ownerId`) e **mundo** (`worldId`, escolhido na criação —
  `CreateTableDialog`, padrão `ServerWorldsService.preferred`; ausente = o primeiro mundo do dono). Ao abrir a mesa,
  a sessão abre o mundo dela (`WorldbuildService.openOnline`): a aba Lore, o bestiário, os itens do inventário e as raças
  vêm desse mundo.
- Lista (Minhas mesas): as mesas de que a conta participa, mais recentes primeiro.
- Excluir uma mesa (só o dono) apaga no servidor o estado e os arquivos dela (mapas, áudios, imagens de token).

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
- **Imagens no texto rico** (documentos do mundo e páginas de Anotações das fichas): nó próprio do Tiptap (`RichImage`,
  `shared/components/rich-text-editor/rich-image.ts`), sem biblioteca nova. No HTML a imagem é só
  `<img data-blob-id="<id>">` (`RICH_TEXT_IMAGE_ATTR`), sem `src`: a tela busca o arquivo pelo id (`BlobUrlService.load`)
  e mostra um quadro tracejado se ele não chegar. Entra pelo botão da barra do editor, colando ou arrastando arquivos de
  imagem; só onde quem usa o editor passa `uploadImage` (documento: arquivo do **mundo**, `storeBlob`; Anotações:
  arquivo da **mesa**, `uploadNoteImage`). O servidor limpa o HTML aceitando `img` só com esse atributo e um id válido
  (`security/rich-text.ts`). Os ids citados no texto contam como arquivos em uso (`collectBlobIds` lê o campo `content`;
  `richTextBlobIds`): a limpeza de arquivos não os apaga e o jogador baixa os do que recebe. Apagar o documento ou a
  página não apaga as imagens na hora (o mesmo id pode ter sido colado em outro texto): a limpeza do servidor cuida delas.
- **Imagem do documento** (`WorldItem.blobId` no documento, opcional): miniatura em formato de página ao lado do título
  no `DocumentEditor` (enviar/trocar: `setImage`, que apaga a anterior; tirar: `clearImage`; em só leitura aparece só se
  existir). É a imagem do token do documento no mapa (`mesa-de-jogo.md`, "Documentos no mapa"); excluir o documento a
  apaga (`worldItemBlobIds`).
- **Itens do mundo:** aba **Itens** do explorador; itens também ficam na árvore. O cartão (`ItemCard`) é editável na janela do item e só
  leitura no inventário da ficha. Trocar a imagem usa `setImage` (apaga a anterior). Como os demais itens, aparecem
  na aba Lore da mesa e abrem em janela lá.
- **Mesa de trabalho** (página Worldbuild): as janelas abertas ficam salvas **por mundo** (`WorldbuildService.desk` /
  `saveDesk`, `localStorage` `dicetag.desk.<mundo>` — `deskKey` —, só do dono, debounce de 300ms + `flush`) e voltam iguais ao recarregar
  (`WindowManagerService.restore`; janelas de itens excluídos são descartadas). **Pastas** também abrem como janela
  ("Abrir na mesa de trabalho" no menu da pasta, `Explorer.folderWindows`): `FolderView` mostra o conteúdo e cada item
  clicado abre a janela dele. Na mesa de jogo as janelas não são salvas (e pastas não abrem como janela).
- Árvore por `parentId` (`null` = raiz). Ordenação: pastas primeiro, depois nome (pt-BR, numérico).
- Nomes padrão sem repetição na mesma pasta ("Novo documento 2"...).
- Mover: proibido mover uma pasta para dentro dela mesma ou de um descendente.
- Excluir pasta exclui todo o conteúdo e apaga os Blobs de imagem.
- Arquivos soltos no explorador: apenas imagens são aceitas.

## Mundos (`ServerWorldsService`, `core/`; no servidor)
- Os mundos são do **dono** e ficam no servidor (`/worlds`). O dono nasce com um ("Meu mundo") e tem até **`MAX_WORLDS` = 2**;
  cada um é um Worldbuild separado.
- `/worldbuild` (só o dono) abre o mundo de `?servidor=<id>`; sem parâmetro, vai ao último usado (`localStorage dicetag.serverWorld`,
  `ServerWorldsService.preferred`; `Worldbuild.goToServerWorld`). Enquanto decide, `resolving` esconde a tela e impede criar itens
  ou gravar janelas. Sem resposta do servidor (lista vazia), a página mostra "Sem conexão com o servidor" com "Tentar de novo".
- `WorldbuildService` carrega o mundo aberto (`openOnline`); trocar de mundo envia antes as pendências do anterior. Sem mundo
  aberto, a lista fica vazia e nada é gravado.
- Página Worldbuild: seletor no cabeçalho do explorador (`Explorer.worldSwitcher`): trocar (navega para `?servidor=`), criar
  ("Mundo 2"…, até 2), renomear (`PATCH /worlds/:id`; `WorldbuildService.retitle`), excluir (`DELETE /worlds/:id`). **Excluir** apaga
  itens e arquivos e o servidor só permite se **nenhuma mesa** se passa no mundo e se sobrar outro (o motivo aparece no aviso).
  Na mesa, o explorador não troca de mundo (é o da mesa). Barra lateral: grupo "Mundos" lista os mundos (abre o Worldbuild) e cria um mundo no servidor.

## Barra lateral (`layout/sidebar`)
- **Quem vê o quê:** `owner` = `ServerAccountService.isOwner` (a mesma regra do `ownerGuard`). O convidado vê só as mesas dele.
- Páginas soltas (dono: Início, **Painel do Mestre**, Arquivos) e três **grupos que abrem e fecham** (quais estão abertos fica em
  `localStorage dicetag.sidebarGroups`; padrão: todos abertos). Com a barra recolhida, o ícone do grupo expande a barra e o abre.
  - **Mesas de jogo:** mesas do servidor (`OnlineTablesService`, carregadas pela barra quando há conta; abrem `/mesa-online/:id`);
    até 6 + "Ver todas" / "Gerenciar mesas e convites" (`/mesas`).
    "+" (dono) = campo de nome ali mesmo (Enter cria, Esc cancela): mesa online no mundo que o Worldbuild abriria
    (`ServerWorldsService.preferred`).
  - **Worldbuild** (dono): os tipos de item (Pastas e arquivos, Documentos, Linhas do tempo, NPCs, Raças, Itens, Mapas) do mundo
    que o Worldbuild mostra ("em <mundo>"). Clique = `/worldbuild?aba=<tipo>` (o explorador abre nessa aba: `Explorer.startView`,
    `EXPLORER_VIEWS`); "+" = `?novo=<tipo>` (Mapas: abre a aba, onde fica o envio). Na página do Worldbuild, mantém o mundo aberto
    (`queryParamsHandling: merge`). O `?aba=` só é limpo depois de o mundo ser decidido (antes, cancelaria a navegação dele).
  - **Mundos** (dono): mundos do servidor; "+" = campo de nome → `ServerWorldsService.create`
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
