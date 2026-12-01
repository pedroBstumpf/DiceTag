# Voz na mesa online, pelo servidor — desenho

Data: 2026-12-01 · Item 7 da fila (SPEC §6.2), parte "voz". Branch `feat/camera-e-voz`.

## Por quê

O Modo Streamer (item 8) depende de "câmera e voz". O dono do projeto decidiu fazer o item 7 primeiro, **só a voz por
enquanto**, e **sem STUN nem TURN** (os dois ficam para quando o vídeo vier). Sem STUN, a ligação direta entre
navegadores (WebRTC) não conecta amigos que entram pelo link do Tailscale Funnel. Por isso a voz vai **pelo servidor
do dono**, na mesma conexão da sala.

## Decisões do dono

- Só voz; vídeo depois, com WebRTC e STUN/TURN (a decidir).
- Voz pelo servidor (aceitos: atraso de ~0,2–0,4 s e o upload do dono carregando a voz de todos).
- Microfone **desligado** ao entrar; o navegador só pede permissão no primeiro clique.

## Abordagens consideradas

| Abordagem | Prós | Contras | Escolha |
|---|---|---|---|
| Voz pelo servidor (WebSocket da sala) | Funciona em qualquer rede, ninguém vê o IP de ninguém, sem serviço externo | Atraso um pouco maior; upload do dono; binário novo no WebSocket | **Escolhida** |
| WebRTC sem STUN | Atraso mínimo | Só conecta na mesma rede: não serve para o link público | Descartada |
| Esperar e fazer voz e vídeo juntos por WebRTC | Uma solução só | Adia a voz e o Streamer | Descartada pelo dono |

## Como funciona

1. **Navegador, sem biblioteca:** `getUserMedia` (eco, ruído e ganho automáticos, mono) → `AudioContext` 48 kHz →
   worklet `voice-capture` (quadros de 20 ms) → `AudioEncoder` (WebCodecs) em Opus 24 kbps com DTX.
2. **Transporte:** cada pacote vai como mensagem **binária** na sala: `[1][seq u16][opus ≤ 1 KB]`
   (`utils/voice-frame.ts`, compartilhado com o servidor).
3. **Servidor:** confere o formato, conta num balde próprio (60/s, rajada 120; o balde geral é de 20/s) e repassa às
   conexões da mesma sala, menos as da mesma conta, como `[1][voiceId u16][seq u16][opus]`. Só repassa de quem anunciou
   `{ t: 'mic', on: true }`. Destinatário com a fila de envio acima de 64 KB perde o quadro (voz atrasada não serve).
4. **Quem fala:** `{ t: 'voices', speakers: [{ voiceId, userId }] }` a todos quando alguém liga, desliga ou sai falando;
   quem entra recebe a lista atual.
5. **Ouvir:** um `AudioDecoder` por `voiceId` → worklet `voice-playback` (reserva de 100 ms, fila de no máximo 400 ms,
   mistura, ganho por voz, nível de cada uma) → volume das vozes → saída.
6. **Tela:** botão do microfone e menu (volume das vozes, microfone) ao lado da contagem dos `OnlinePlayers`; nos cards,
   anel aceso em quem fala e o ícone do microfone, que silencia a pessoa só para mim.

## Segurança (BACKEND_SECURITY.md §17)

- **O que muda:** o WebSocket deixa de derrubar toda mensagem binária. Passa a aceitar **só** o quadro de voz, num
  formato fixo e pequeno; qualquer outro binário conta como mensagem inválida (muitas fecham a conexão, como hoje).
- **Riscos e mitigação:**
  - abuso de banda: balde próprio por conexão e tamanho máximo de 1 KB por quadro; conexões e contas já limitadas;
  - fila crescendo no servidor: quadro descartado para quem está lento (nunca acumula);
  - remetente forjado: o `voiceId` vem da conexão, nunca do quadro;
  - vazamento entre mesas: repasse só dentro da sala, que já exige sessão, origem e participação;
  - permissão do navegador: `Permissions-Policy` nova libera só o microfone, só desta origem.
- **Privacidade:** a voz passa pelo servidor sem cifra de ponta a ponta (como o chat), mas não é lida, gravada nem
  registrada. Ninguém vê o IP de ninguém.
- **Testes:** `server/test/voice.test.ts` (repasse, mesma conta, outra mesa, microfone desligado, formato e taxa) e o
  cabeçalho em `frontend.test.ts`; o e2e liga o microfone falso do Chrome e confere o anel na outra máquina.

## Limites conhecidos

- Voz e mensagens grandes da mesa dividem a conexão (TCP): um estado grande pode dar um soluço curto.
- O cancelamento de eco do navegador não pega todo som tocado pela página: fone de ouvido é o recomendado.
- Navegador sem WebCodecs de áudio: o botão fica desligado com o motivo (Chrome, Edge e Firefox atuais têm).
- Câmera: fica para depois (com STUN/TURN). O Modo Streamer poderá ouvir as vozes pela mesma sala, sem falar.
