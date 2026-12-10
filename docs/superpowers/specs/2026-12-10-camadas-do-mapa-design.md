# Camadas do mapa (Mapa, Tokens, Mestre) — desenho

Issue #116 · branch `feat/116-map-layers` · 2026-12-10 · **Implementado** (regras em `docs/regras/mesa-de-jogo.md` e `mesa-online.md`)

## 1. Intenção

Como no Roll20 e em outros VTTs, cada andar da cena passa a ter três **camadas**:

- **Mapa:** a imagem do mapa e os objetos que o mestre fixar ali (cenário: árvores, móveis). Fixos: ninguém os
  seleciona nem move fora da camada; o jogador nunca.
- **Tokens:** a camada normal de jogo (a de hoje).
- **Mestre:** objetos que só o mestre vê (emboscadas, armadilhas, anotações desenhadas).

O mestre escolhe a camada em que trabalha pelo botão `layers` da barra de ferramentas (o mesmo das camadas
isométricas de hoje). O jogador não troca de camada: vê Mapa e Tokens e mexe só na de Tokens.

## 2. Objetivos, não objetivos, anti-objetivos

- **Objetivos:** camada em tokens, itens no chão e desenhos; troca de camada ativa (mestre); "Mover para camada" no
  botão direito do token e do item e no painel; a camada do Mestre nunca sai do servidor para o jogador; desenhos
  passam a pertencer a um andar (hoje aparecem em todos).
- **Não objetivos:** camada em anotações (já têm "só o mestre"), efeitos fixos, áreas de som e paredes; trocar a
  camada de um desenho depois de feito (desenho não tem seleção); camada de iluminação/paredes à parte.
- **Anti-objetivos:** esconder a camada do Mestre só na tela (o jogador lê os dados recebidos); dados salvos antigos
  mudarem de comportamento.

## 3. Nomes

- O que hoje se chama "Camadas do mapa" (andares da vista isométrica: `levels`, `MapLevel`, `currentLevel`) passa a
  se chamar **Andares** em toda a interface e na documentação (`levels-menu`, dicas da barra, `MapMenu`,
  `docs/regras/`). O código mantém `level` (renomear dados salvos não vale o risco).
- "Camada" passa a ser só Mapa / Tokens / Mestre. Tipo: `SceneLayer = 'map' | 'tokens' | 'gm'`.

## 4. Abordagens

1. **Campo `layer` em cada objeto** (escolhida): `TokenPlacement`, `DroppedItem` e `Stroke` ganham `layer?:
   'map' | 'gm'` (ausente = Tokens). Dados antigos abrem iguais; as listas da cena continuam as mesmas; filtros puros
   decidem quem vê e quem mexe.
2. **Uma lista por camada na cena** (`scene.layers.map.tokens`…): descartada, muda tudo o que lê `scene.tokens`
   (comandos, servidor, visão, undo) e exige migração.
3. **Camada só no front** (filtro de tela): descartada, a camada do Mestre vazaria ao jogador.

## 5. Desenho

### 5.1 Dados (`core/models/table-session.model.ts`)
- `export type SceneLayer = 'map' | 'tokens' | 'gm'`; `layerOf(obj) = obj.layer ?? 'tokens'` (em `state/helpers.ts`,
  ao lado de `levelOf`). Gravar `'tokens'` = remover o campo.
- `TokenPlacement.layer?`, `DroppedItem.layer?`, `Stroke.layer?`, `Stroke.level?` (andar; ausente = 0).

### 5.2 Camada ativa (sessão)
- `session.activeLayer = signal<SceneLayer>('tokens')`, só na tela do mestre (não vai ao estado). Jogador: sempre
  `'tokens'` (computed `workLayer`). Troca de cena não muda a camada ativa.
- Criar token, item no chão (largar/colar) e desenho grava `layer` = camada ativa (no payload, como `level`).
- Desenho grava também o andar em foco (`level`).

### 5.3 Quem vê (puro, `state/player-view.ts`, também no servidor)
- Jogador: tira tudo com `layer === 'gm'` (tokens, itens, desenhos). Desenhos: só os do andar dele.
- Tokens na camada do Mestre não são origem de visão para os jogadores (`visionSourcesOf` ignora `gm`).
- Mestre: vê tudo; desenhos só do andar em foco.
- `server/src/realtime/projection.ts` e `vision.ts` aplicam o mesmo (tokens, drops, drawings).

### 5.4 Quem mexe (puro, `state/permissions.ts`, também no servidor)
- Mestre: seleciona, move, apaga, gira, trava e cola só objetos da camada ativa (os outros ficam visíveis e não
  respondem ao clique; a caixa de seleção pega só a camada ativa; a borracha só apaga desenhos da camada ativa).
- Jogador: só objetos da camada Tokens; não move token da camada Mapa (nem o próprio personagem), não pega item fora
  da camada Tokens, não apaga desenho fora dela, não cria objeto fora dela.
- O menu do botão direito do token/item abre só para objetos da camada ativa (os outros não respondem ao clique).

### 5.5 Comandos novos (valor final)
- `setTokenLayer { placementId, layer }` e `setDropLayer { dropId, layer }` (só mestre); inversos no `inverseOf`
  (Ctrl+Z). Mover um objeto para outra camada tira-o da seleção.
- Esquema em `command-schemas.ts` e regra em `command-rules.ts`; regras novas de criação (`layer` em `addToken`,
  `addDrop`/largar, `addStroke`, colar) e de mover/apagar/pegar conforme 5.4.

### 5.6 Desenho no mapa (`map-stage.html`)
Ordem dentro do andar em foco: imagem → grade → **camada Mapa** (desenhos, itens, tokens) → anotações → **Tokens**
(desenhos, itens) → névoa → tokens da camada Tokens → portas/paredes/som/efeitos → **camada Mestre** (desenhos,
itens, tokens; opacidade 60%, só o mestre). A camada Mapa fica abaixo da névoa (escurece nas áreas exploradas como a
imagem). Tokens da camada Mapa seguem as mesmas regras de visibilidade dos outros tokens para o jogador.

### 5.7 Painel (botão `layers`, só mestre, agora também em 2D)
- Título "Camadas"; no topo, três botões (Mapa / Tokens / Mestre) com a camada ativa em dourado.
- Seção **Andares** (só na isométrica): a lista de hoje, com os textos trocados para "andar".
- Seção do token/item selecionado: "Camada" (três botões) e, na isométrica, "Andar" (↓ ↑).
- Indicador da camada ativa fora de Tokens: o botão `layers` da barra mostra a inicial (M/G) num selo, para o mestre
  não esquecer que está noutra camada.

### 5.8 Menus
- `TokenMenu` (token e item no chão, mestre): submenu **Mover para camada ▸** Mapa / Tokens / Mestre (a atual
  marcada).
- `MapMenu` (fundo): "Camadas do mapa" vira "Camadas" e aparece também em 2D.

## 6. Restrições
- Dados novos opcionais, padrão na leitura; `normalizeState` não precisa migrar.
- Comandos com payload serializável; nada de `state.update` direto.
- Front e servidor usam as mesmas funções puras (sem Angular em `state/`).
- Mesa online: projeção por jogador; o streamer vê como jogador (sem a camada do Mestre).

## 7. Decisões do dono (2026-12-10)
- Três camadas por andar; nome "Andares" para os níveis isométricos.
- Ganham camada: tokens, itens no chão e desenhos.
- "Mover para camada" no botão direito do token e do item e no painel.
- O jogador não troca de camada; vê Mapa e Tokens.
- Desenhos passam a pertencer a um andar.

## 8. Chamadas minhas (a conferir)
- Objeto novo entra na camada ativa; colar também.
- Camada Mapa abaixo da névoa; camada Mestre por cima, 60% para o mestre.
- Jogador não pega item da camada Mapa; tokens na camada Mestre não dão visão.
- Desenho não troca de camada depois de feito.
- Selo no botão `layers` quando a camada ativa não é Tokens.

## 9. Fica para quem implementa
- Nomes internos de signals e computeds; divisão dos `tokens-layer` em três instâncias ou um filtro por camada.
- Textos de dica do painel.
