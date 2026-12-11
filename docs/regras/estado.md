# Estado do projeto

O que está pronto e o que falta, área por área (tirado do `CLAUDE.md`; atualize ao terminar uma feature).

**Game Master's Dream** (antes Crônicas de Zehenia e, antes disso, DiceTag) é um VTT (Virtual Tabletop): um aplicativo web para jogar RPG de mesa
online com amigos, no mundo de Zehenia.
A meta final inclui simular eventos, calcular rolagens, manter fichas, criar mapas, tocar sons e
organizar toda a atmosfera de uma campanha.

**Estado atual (MVP de interface; servidor pronto; a mesa online e o mundo dela já funcionam entre máquinas):**

| Área | Status |
|---|---|
| Landing page (banner com logo, atalhos, mural de notícias vazio) | Pronto |
| Barra lateral global (páginas, grupos que abrem e fecham — **Mesas de jogo**, **Worldbuild**, **Mundos** —, cada um com o "+" de criar, e conta) | Pronto |
| **Mundos**: até 2 Worldbuilds separados por usuário; cada mesa se passa num mundo | Pronto |
| **Só por convite**: um dono (e-mail e senha, criado no terminal) e convidados (nome da mesa + senha, criados por link de uso único; entram de qualquer aparelho); sem cadastro | Pronto |
| **Arquivos**: biblioteca do dono (imagens e sons, em pastas) numa única pasta do computador, com o servidor preso a ela | Pronto |
| **`npm run mesa` / `Iniciar mesa.cmd`** e o botão "Abrir para os jogadores" (Tailscale Funnel) | Pronto; testado com um Tailscale de mentira, falta o real |
| Minhas mesas (criar, listar, excluir com limpeza dos dados, abrir) | Pronto |
| Worldbuild (pastas, documentos rich text **com imagens**, **linha do tempo em mapa mental**, mapas/imagens, **itens com cartão**) | Pronto |
| **Mesa de jogo** (mapa em camadas, 4 barras escondíveis, janelas flutuantes) | Pronto |
| **Vista isométrica** por cena + **andares** (até 5, "ar" para voo; antes "camadas do mapa") + **pastas de cenas** | Pronto |
| **Camadas Mapa, Tokens e Mestre** em cada andar (tokens, itens no chão e desenhos; a do Mestre é secreta, nem vai ao jogador), "Mover para camada" | Pronto |
| Sons: **mixer** com faixas simultâneas, volume/repetição por faixa e volume mestre | Pronto |
| Sons: **pastas** na aba Sons (subpastas, arrastar) e **som ambiente** (círculo no mapa, volume pela distância do token ao centro) | Pronto |
| **Tokens** (imagem, tamanho, visão, barras e etiquetas com cor/nível; vínculo personagem/NPC; WASD com velocidade configurável; menu de botão direito: frente/trás, trava, espelhar e giro livre pela alça; mestre: atribuir, mostrar ficha/inventário aos jogadores) | Pronto |
| **Névoa de guerra + paredes + portas** (visão por ray casting, por papel, memória de áreas exploradas) | Pronto |
| **Pincel** (desenho livre, borracha) e **anotações** no mapa | Pronto |
| **Desfazer/refazer** (Ctrl+Z / Ctrl+Y) das ações do mapa, como comandos (valem na mesa online) | Pronto |
| **Desfazer/refazer na ficha** (personagem, NPC e guilda; por item, sem apagar o que outra pessoa mudou) | Pronto |
| **Itens no mapa** (largar da Lore ou do inventário; abrir o cartão; pegar com personagem ou NPC) | Pronto |
| **Documentos no mapa** (o mestre larga um documento da Lore: token retangular, em formato de página, com a imagem do documento; quem o vê lê, mesmo em pasta não revelada; pegar com um personagem vira página nas Anotações) | Pronto |
| **Componentes de Sistema** (botão da barra de ferramentas com as ferramentas do Sistema Próprio: Habilidades, Rótulos de Cena, Barra de Desafio; pronto para outros sistemas) | Pronto; ainda não escolhe pelo sistema da mesa |
| **Ficha de personagem** (abas Ficha, Inventário, Anotações com imagens, Automações; cards Básico, Status, Relações, 3 Temas; nível dos Aspectos num losango) | Pronto |
| **Habilidades da mesa** (lista do mestre; nível 1 e 2 com efeito e contra efeito; modificadores `@`; 2 espaços por Aspecto, liberados nos níveis 3 e 6; lembrete na rolagem) | Pronto; os modificadores ainda não entram nas rolagens |
| **Ficha de NPC** (igual à de personagem, sem Anotações; controle por jogador; ficha/inventário públicos; **loja em Eiros**) | Pronto |
| **Ficha de guilda** (modelo próprio; membros escolhidos pelo mestre; 5 status, temas de 2 a 12, Pesquisas e Construções, **Hierarquia**; rola pelo "Rolar") | Pronto |
| **Automações** (dono personagem/NPC/geral, ícone, rolagem 2d12/3d6 + modificador, efeito especial) | Pronto |
| **Rolagem de dados** (2d12: falha crítica…sucesso crítico; 3d6: azar/neutro/sorte) + **chat** da mesa (na mesa online, também mensagens privadas) | Pronto |
| **Quem está na mesa online** (ping de cada pessoa; o mestre expulsa da sessão pelo menu do jogador) | Pronto |
| **Efeitos especiais** no mapa (20 efeitos em 4 grupos; 13 cores por elemento) | Pronto |
| **Barras de Desafio** (presas à tela, por cena: jogadores, avanço em losangos e nível de 4 a 24; só o mestre) | Pronto |
| **Rótulos de Cena** (condições da cena, nível 1 a 12, janela na barra de ferramentas; somam ou subtraem na janela Rolar; só o mestre edita) | Pronto |
| **Servidor** (`server/`: API HTTP + sala da mesa por WebSocket, SQLite, contas/convites reais, visão no servidor, LGPD, backup) | Pronto, testado, auditado contra o `BACKEND_SECURITY.md` |
| **Mesa online**: conta do servidor, convites, mesa ligada à sala (WebSocket), Worldbuild e bestiário no servidor, sons, pings e efeitos em tempo real | Pronto (testado com dois navegadores: `npm run e2e` em `server/`) |
| **Recuperação de senha** da conta do servidor (por e-mail ou por `npm run reset-link`) e remoção de metadados (EXIF) das imagens enviadas | Pronto |
| **Mesa online robusta**: comandos com o valor final, ficha por campo, memória da névoa marcada pelo servidor | Pronto |
| **Voz na mesa online** (pelo servidor, sem serviço externo: microfone, anel de quem fala, silenciar para mim) | Pronto; câmera pendente |
| **Modo Streamer** (aba "só olhar" com a visão dos jogadores, câmera automática, cartão de rolagem, painel do mestre) | Pronto; sem as câmeras dos jogadores |
| **Mostrar aos jogadores** (o mestre abre uma ficha ou só o inventário na tela de todos, em só leitura) | Pronto para fichas da mesa; itens do mundo, documentos e mapas ainda não |
| **Qualidade**: OnPush em todos os componentes, camadas verificadas no build, CI no GitHub (Windows) | Pronto |
| **Só o servidor**: contas, mesas, mundos e arquivos no servidor; o modo local (IndexedDB) e a cópia do navegador saíram | Pronto (issue #95) |

Todas as telas usam o **servidor**: a conta, as mesas, os convites, a sala e os mundos. No navegador ficam só
preferências (`persistencia.md`).
