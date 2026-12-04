# Pendências e próximos passos

Regras detalhadas, tiradas do `CLAUDE.md` (que tem o índice). Leia quando a tarefa tocar neste assunto e
atualize aqui quando a regra mudar.

As decisões para o back-end e o multiplayer estão no **`SPEC.md`**: sincronização por comandos e conflitos,
repositórios por domínio, servidor autoritativo (névoa, rolagens, permissões) e outras pendências. O que ficou
**guardado para depois** está no `SPEC.md` §6 (testes reais na máquina principal, destino das mesas e contas locais,
exportar a mesa do servidor, a ficha fora de `game-table`…).

- "Dar para" e compra passam uma unidade por vez; relações por nome livre (sem vínculo com fichas da mesa).
  Peso no inventário e trocar o mundo de uma mesa já criada foram **descartados** pelo dono do projeto.
- **Modo Streamer:** feito (ver "Modo Streamer" na seção da mesa online). Falta: as câmeras dos jogadores na visão do
  streamer (dependem da parte de vídeo do item 7) e testar com o OBS de verdade.
- **Fila das próximas features** (2026-11-30): `SPEC.md` §6.2 — Poder Final, avançar músicas, ficha sem envio por
  tecla, jogadores online, aviso "digitando", ficha de guilda, câmera e voz, Modo Streamer. Uma de cada vez, nessa ordem,
  cada uma na sua branch (já criadas). Da "câmera e voz", só a voz está feita (pelo servidor); a câmera espera a decisão
  sobre STUN/TURN. O Modo Streamer está feito (sem as câmeras dos jogadores).
- A lista de jogadores para o controle do NPC vem dos donos dos personagens (`session.players`), não dos membros da mesa.
- Efeitos não saem do token automaticamente. (Na mesa online, efeitos, pings, sons e chat já chegam a todos; na mesa
  local, só a própria tela os vê.)
- Persistir janelas abertas, visibilidade das barras e pincel por mesa.
- Imagens de token substituídas durante a sessão só liberam a URL antiga ao sair da mesa (`BlobUrlService`).
- Névoa: visão só por token; portas sem tranca nem permissão (qualquer papel abre/fecha).
- Paredes bloqueiam o movimento só pelo centro do token (o corpo do token pode encostar/sobrepor a parede).
- **Estudos ligados x edição simultânea:** a rolagem online regrava `themes` e `studies` inteiros (subida de nível,
  Aspecto novo). Se o **mestre** estiver editando os temas da mesma ficha nessa hora, o patch dele (array inteiro,
  enviado depois) desfaz a subida. O próprio jogador já está coberto (as rajadas saem antes da rolagem). Pequenos
  ajustes adiados da revisão: o aviso de tema cheio se repete a cada rolagem; desligar um estudo que nasceu livre
  mantém o SN do mestre e pode recriar o Aspecto; faltam testes de `flaw-gone` no servidor e do ligar/desligar na ficha.
- Ctrl+Z não cobre fichas, cenas, camadas nem remoções que apagam imagens; desfazer o "colar" de um token de NPC com
  imagens próprias deixa as cópias das imagens sem uso. **Ctrl+Z da ficha é prioridade** (o dono do projeto esperava
  que já existisse).
- **Terminar de ligar o front ao servidor:** a mesa online e o mundo dela já usam o servidor; contas e mesas locais
  continuam em paralelo. **Decidido: o modo local sai** (SPEC §6).
- Mundos: limite fixo de 2 por usuário — **vai passar a mais de 2** (decidido).
- **B11 — TOTP obrigatório para o dono (pré-requisito da VPS, `PUBLISH.md`):** o dono (mestre e administrador) entra
  só com a senha. Com o servidor ligado 24 horas e a página de entrada aberta a qualquer um, a conta dele precisa de um
  segundo fator (código de app autenticador, com códigos de recuperação) antes de publicar. Auditoria de 2026-11-27
  (B11) e ADR-0004.
- Mural de notícias alimentado por API/CMS (`NewsService.posts`).
- Testes de componentes (hoje têm testes as funções puras de `utils/` e `state/`, as regras da ficha no modelo, a
  `FxLayer` e a fachada `TableSessionService`, num teste de integração). Com o OnPush, um teste de tela pegaria o
  componente que não atualiza.
