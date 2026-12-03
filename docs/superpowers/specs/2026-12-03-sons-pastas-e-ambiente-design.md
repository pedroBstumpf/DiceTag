# Sons: pastas na aba Sons e som ambiente no mapa — desenho

Issue #67 · branch `feat/67-atualizacao-dos-sons` · dois commits de funcionalidade (pastas; som ambiente).

## Intenção

O mestre quer **organizar** os sons da mesa, que hoje são uma lista corrida, e criar **sons de ambiente** presos a
lugares do mapa (cachoeira, fogueira, taverna, floresta): o jogador ouve quando o personagem dele está na área, mais
alto quanto mais perto do centro. É imersão: o som "mora" no mapa e o mestre não precisa ligar e desligar na mão.

## Metas

1. **Pastas na aba Sons**, como o explorador da Lore: criar pasta (na raiz ou dentro de outra), renomear, excluir,
   recolher/abrir, arrastar sons e pastas para dentro de uma pasta ou para a raiz.
2. **Ferramenta "Som ambiente"** na barra esquerda (só mestre): desenha um **círculo** no mapa ligado a um som da mesa.
3. **Volume pela posição do token:** dentro do círculo, volume máximo no centro e zero na borda; fora, silêncio.

## Fora do escopo

- Paredes abafando o som; som estéreo/panorâmico (esquerda/direita); formatos que não sejam círculo.
- Pastas para outros tipos de arquivo da mesa (fichas, NPCs).
- Mostrar as áreas aos jogadores.

## Contra-metas (falharia mesmo "funcionando")

- Áreas atrapalhando a visão do mapa do mestre fora da ferramenta.
- Som de área tocando para o mestre o tempo todo enquanto ele monta a cena.
- Som cortando "seco" ao cruzar a borda (o volume zero na borda evita).
- Jogador ouvindo área de outra cena ou de outra camada.

## Abordagens consideradas (formato da área)

| | Como | Troca |
|---|---|---|
| **A) Círculo — escolhida** | Clica no centro e arrasta até o raio. | Centro óbvio para a regra de volume; conta simples; reaproveita o jeito da parede circular. Não encaixa perfeito em salas retas. |
| B) Polígono livre | Ponto a ponto, como a parede em linha. | Encaixa em salas, mas o "centro" de forma irregular pode cair fora da área e o volume perto das bordas fica desigual. |
| C) Os dois | — | Dobro de ferramenta e de testes. |

O dono escolheu **A**. Sobre quem ouve, escolheu **posição do token + volume pelo centro** (as alternativas eram
"todos ouvem enquanto a cena está aberta" e só "dentro/fora").

## Decisões do dono

- Área em **círculo**.
- Ouve-se pela **posição do token**; volume **cresce em direção ao centro**.
- Tudo na mesma branch, **um commit para as pastas e outro para o som ambiente** (mais o de documentação).

## Desenho

### 1. Pastas de sons

**Modelo** (`core/models/table-session.model.ts`, campos opcionais, padrão na leitura):
- `SoundFolder { id: string; name: string; parentId?: string }` — `parentId` ausente = raiz.
- `TableState.soundFolders?: SoundFolder[]` (padrão `[]` em `normalizeState`).
- `TableEntry.folderId?: string` — só para `kind: 'sound'`; ausente ou pasta inexistente = raiz.

**Comandos** (puros, `game-table/state/sounds.ts` ou no arquivo de sons existente, com spec; registrados em `TABLE_COMMANDS`):
- `addSoundFolder { folder }` — o serviço gera o `id` (`newId()`).
- `renameSoundFolder { folderId, name }` — nome vazio é ignorado (devolve o mesmo estado).
- `moveSoundFolder { folderId, parentId: string | null }` — recusa (mesmo estado) mover para si mesma ou para uma
  descendente (evita ciclo).
- `removeSoundFolder { folderId }` — subpastas e sons dela sobem para a pasta de cima (`parentId` da excluída).
- `setSoundFolder { entryIds: string[]; folderId: string | null }` — valor final, não "alternar".

**Servidor:** esquema em `command-schemas.ts` (`strictObject`, limites de nome e de quantidade de pastas em `LIMITS`)
e regra `gmOnly` em `command-rules.ts` (a aba Sons é do mestre). `projection.ts`: jogador recebe `soundFolders: []`
(como `sceneFolders`) e as entradas de som sem `folderId`.

**Interface** (`components/sound-list/`): a lista vira árvore, no visual do explorador da Lore (`explorer.html`):
- Botão "Nova pasta" junto ao envio de arquivos; no menu "⋮" de cada pasta: Nova subpasta, Renomear, Mover para a raiz,
  Excluir (com `confirm`, avisando que o conteúdo vai para a pasta de cima).
- Pasta recolhível (seta + `folder`/`folder_open`); estado aberto/fechado só na sessão (signal), não persistido.
- Arrastar som ou pasta sobre uma pasta move para ela; sobre a área vazia, para a raiz. Usa um tipo de arraste próprio
  (`application/x-sound-tree`) para não confundir com o arraste para a Quickbar (`QUICKBAR_DRAG_TYPE`), que continua.
- Arquivos soltos sobre uma pasta entram nela (`uploadSound` ganha `folderId?`).
- Ordem: pastas primeiro, depois sons, cada grupo por nome (`localeCompare` pt-BR).
- Linha do som (play, volume, repetir, barra de posição) não muda; só ganha recuo pela profundidade.

### 2. Som ambiente

**Modelo:**
- `SoundZone { id: string; cx: number; cy: number; r: number; entryId: string; level?: number }` — centro e raio em px
  do mapa; `entryId` = som da mesa; `level` = camada (padrão 0, como paredes).
- `Scene.soundZones?: SoundZone[]` (padrão `[]`).
- `TableTool` ganha `'sound'`.

**Comandos** (`game-table/state/sound-zones.ts` + spec): `addSoundZone { sceneId, zone }`,
`updateSoundZone { sceneId, zone }` (substitui inteiro: mover, raio, trocar o som), `removeSoundZone { sceneId, zoneId }`.
Excluir um som da mesa remove as áreas que o usam, dentro do comando `removeEntry` (`state/entries.ts`), para o
servidor fazer o mesmo. **Ctrl+Z:** casos em `inverseOf` (`state/undo.ts`): add ↔ remove, update ↔ update com a
zona anterior.

**Servidor:** esquemas (números finitos, `r` entre um mínimo e um máximo, limite `soundZonesPerScene` em `LIMITS`) e
regras `gmOnly` + o som existir e ser `kind: 'sound'`. **Projeção para o jogador** (`projectScene`): mantém só as
`soundZones` da camada dele; `entryVisible` passa a aceitar também os sons usados pelas áreas da cena projetada (o
jogador precisa do `blobId` para tocar; o download do arquivo já é liberado aos membros da mesa). `projectEntry`
continua tirando o nome do som.

**Regra de volume** (função pura em `game-table/utils/sound-zones.ts` + spec):
- `zoneGain(zone, point) = max(0, 1 − d / r)`, `d` = distância do ponto ao centro (linear: 1 no centro, 0 na borda).
- `zoneVolumes(zones, listeners)` → `Map<entryId, gain>`: para cada som, o **maior** ganho entre as áreas daquele som e
  os ouvintes, contando só ouvinte na mesma camada da área. Ganho 0 = fora do mapa.
- Volume final no áudio = `gain × volume da faixa × volume mestre × volume local`.

**Ouvintes** (quem "ouve" nesta máquina), calculados no front, na cena ativa:
- **Jogador:** os tokens cuja ficha ele pode editar (`canEdit(entry, viewer)`: personagem dele, NPC que controla).
- **Mestre:** os tokens selecionados; nenhum selecionado = não ouve as áreas.
- **Mesa local:** mesma regra do mestre (só há uma pessoa).
- **Modo Streamer (espectador):** mudo, como o resto do mixer (o áudio da transmissão sai da aba do mestre).

**Reprodução** (`SoundMixerService`, seção "Som ambiente", ou serviço irmão `AmbientSoundService` se o mixer ficar
grande — escolha do construtor):
- Um `HTMLAudioElement` **por som usado em áreas**, separado da faixa do mixer (o mesmo som pode estar tocando na aba
  Sons e numa área sem um interferir no outro). Sempre em repetição.
- Um `computed` com igualdade por valor dá o mapa `entryId → gain` (arredondado, ex.: 2 casas, para não reagir a
  cada pixel). Um `effect` aplica: ganho > 0 e parado → carrega (se preciso) e toca; ganho 0 → pausa; muda o volume.
  O volume desliza ~300 ms até o valor novo (rampa por `requestAnimationFrame`) para não "degrau" ao mover token.
- Não passa pelo servidor nem pela lista `playing`; não aparece como "tocando" na aba Sons. Ao trocar de cena ou sair
  da mesa, para. Bloqueio de autoplay segue o `blocked`/`unblock` existente.
- Efeitos assíncronos seguem as armadilhas do CLAUDE.md (onCleanup antes do `await`, cancelamento conferido).

**Ferramenta** (`TABLE_TOOLS` em `tool-bar.ts`): `{ id: 'sound', icon: 'spatial_audio', label: 'Som ambiente',
key: 'O', gmOnly: true }`. (`S`/`A` colidem com WASD dos tokens; `O` de "sOm" está livre.)
- **Menu da ferramenta** (como `FogMenu`/`DrawMenu`): escolhe o **som** das próximas áreas (lista dos sons, com as
  pastas) e, com uma área selecionada, troca o som dela e tem "Excluir área". Sem sons na mesa: aviso "Envie um som na
  aba Sons".
- **Mapa** (nova camada `map-layers/sound-zones-layer/`, SVG): só com a ferramenta ligada e só para o mestre. Círculo
  com preenchimento radial em ouro translúcido (mais forte no centro, mostra a regra de volume), contorno fino, ícone e
  nome do som no centro. Área selecionada: contorno destacado + alça na borda para o raio.
- **Gestos:** no vazio, apertar = centro, arrastar = raio, soltar cria (raio mínimo, ex.: meio quadrado; clique sem
  arrastar não cria). Sobre uma área: clique seleciona, arrastar move; alça da borda muda o raio. `Delete` exclui a
  selecionada; `Esc` limpa a seleção. Funciona na vista isométrica pelo mesmo `toMap` das outras ferramentas.
- Sem som escolhido no menu, desenhar usa o primeiro som da lista; sem nenhum som, o gesto não cria e o menu avisa.

### 3. Documentação

`docs/regras/mesa-de-jogo.md` (seções Sons e Atalhos), `docs/regras/mesa-online.md` (projeção dos sons),
`docs/regras/estado.md`, `docs/GUIA-DA-MESA.md` (como usar). `CLAUDE.md` não muda.

## Validação

- Specs: comandos de pastas e de áreas, `inverseOf` dos casos novos, `zoneGain`/`zoneVolumes`, projeção no servidor.
- `npm run build`, os specs afetados (`npx ng test --watch=false --include=...`), em `server/`: `npm run typecheck` +
  testes afetados; ESLint nos arquivos mudados.

## Deixado ao construtor

- Arquivo exato dos comandos de pastas (arquivo de sons existente ou novo), nomes finais de constantes e limites.
- Mixer único ou serviço irmão para o som ambiente.
- Detalhes visuais da camada dentro do design system (ouro só no destaque).
