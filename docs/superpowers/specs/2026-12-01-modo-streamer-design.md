# Modo Streamer — desenho

Data: 2026-12-01 · Item 8 da fila (SPEC §6.1 e §6.2). Branch `feat/modo-streamer`.

## Por quê

O dono do projeto quer transmitir a partida (OBS). Hoje a única tela é a do mestre, cheia de barras e segredos. O Modo
Streamer é uma **terceira visão**: só o mapa, com o que os jogadores veem, e a câmera indo sozinha até o que acontece.

## Decisões do dono

- A visão do streamer é **outra aba no mesmo navegador do mestre**, capturada como janela pelo OBS.
- Aprovado (2026-12-01): aba só olhar, com a visão dos jogadores; muda; câmera automática em quatro acontecimentos
  (rolagem, item no mapa, personagem caído, efeito); cartão de rolagem que some; painel do mestre.
- Câmeras dos jogadores: só quando a parte de vídeo do item 7 existir.

## Abordagens

| Abordagem | Prós | Contras | Escolha |
|---|---|---|---|
| Conexão "streamer" da conta do mestre, com a projeção do jogador no servidor | Nenhum segredo chega à aba; sem conta nem link novo; reaproveita a sala | Mexe na sala (papel x projeção) | **Escolhida** |
| A aba recebe o estado do mestre e esconde na tela | Sem mudança no servidor | Segredos do mestre no navegador da transmissão; um erro de tela vaza tudo | Descartada |
| Link de streamer com código (como convite) | Funciona em outro computador ou no OBS Browser Source | Rota pública nova, mais segurança; o dono não precisa | Descartada |

## Como funciona

**Abrir:** no painel do Modo Streamer (janela da mesa online do mestre, botão na barra de cenas), "Abrir a visão do
streamer" abre `/mesa-online/:id/transmissao` (rota só do dono) numa aba nova.

**Servidor:** o WebSocket aceita `?view=streamer` só de quem é mestre da mesa. Essa conexão (`Client.streamer`):
- recebe o estado com a **projeção do jogador** e um leitor fictício que não é dono de nada (`STREAMER_VIEWER_ID`);
- não envia nada: comandos, rolagens, eventos, microfone e voz são recusados (só `sync`);
- não aparece em `presence`, não recebe voz nem "digitando";
- recebe o evento `streamerView` (só o mestre envia): a vista que o mestre mandou mostrar, ou `null` = vista geral.

**Rolagem com dono:** `ChatMessage.sheetId` (opcional) = a ficha que rolou, gravado pelo servidor (`rolls.ts`). Assim a
aba acha o token de quem rolou.

**Configuração (gravada na mesa):** `TableState.streamer: StreamerSettings`, comando `setStreamer { settings }` (valor
final, só o mestre): câmera `auto` · `follow` (segue um token) · `fixed`; quais acontecimentos movem a câmera
(`rolls`, `drops`, `down`, `fx`); mostrar as rolagens na tela; tempo em cada acontecimento (2 a 15 s, padrão 5).

**Na aba do streamer:**
- só o mapa (com as Barras de Desafio); sem barras, janelas, atalhos nem ponteiro; muda (sons e vozes não tocam: a aba
  do mestre já toca e o OBS captura o áudio dela);
- compara cada estado com o anterior (`state/streamer.ts`, puro): mensagem nova de rolagem, item novo no chão da cena,
  personagem que caiu (`isDown` passou a valer); efeitos chegam pelo evento da sala;
- fila de acontecimentos: um de cada vez, a câmera desliza até o ponto, segura o tempo configurado e volta à vista base
  (a vista geral, ou a última que o mestre mandou mostrar); em `follow`, a base é o token seguido; em `fixed`, a câmera
  não se move (os cartões aparecem igual);
- cartão de rolagem grande (o mesmo do chat, extraído para `RollCard`) e uma legenda curta para os outros acontecimentos.

## Ajustes depois do primeiro teste do dono (2026-12-01)

- Acontecimentos novos: **token andando** (a câmera dá zoom e segue o grupo enquanto ele anda) e **ping**; efeitos e
  pings são centralizados.
- Layout em colunas: **rolagens e legendas à direita** (não cobrem mais o mapa, que se enquadra no meio) e, **à
  esquerda**, os cards de quem está na mesa (mestre no topo), com um quadrado no lugar da câmera futura.

## Mostrar uma janela na transmissão (2026-12-01)

O mestre pode mostrar na visão do streamer qualquer ficha ou objeto da mesa (personagem, NPC, guilda, item,
documento, mapa, raça…): botão de TV na barra da janela; de novo (ou fechar a janela) tira. A visão do streamer
recebe só aquela ficha inteira (o servidor a acrescenta à projeção dela) e a mostra no meio da tela, só leitura.

Ao vivo: como as duas abas ficam no mesmo navegador, a rolagem, a aba aberta e as edições de itens do mundo
(documentos, cartões) vão da aba do mestre à do streamer por um `BroadcastChannel`, na hora; as fichas da mesa vão
pelo servidor, e a digitação na ficha mostrada não espera a pausa.

## Fora do escopo

Câmeras dos jogadores; foco em outros acontecimentos; som na aba do streamer; Modo Streamer na mesa local.
