# Histórico de versões

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/); versões em
[SemVer](https://semver.org/lang/pt-BR/). Enquanto o projeto estiver em `0.x`, uma versão "menor"
pode trazer mudanças incompatíveis. Como versionar e organizar as branches: `README.md`, seção
"Versões e branches".

## [Não publicado]

### Adicionado
- **Desfazer e refazer no mapa:** Ctrl+Z desfaz e Ctrl+Y (ou Ctrl+Shift+Z) refaz tokens (colocar, mover, tamanho,
  tirar), paredes e portas, desenhos, anotações, itens no chão e efeitos fixos. Cada pessoa desfaz o que ela fez, na
  cena aberta; arrastar é um passo só. Vale na mesa online (o servidor confere como qualquer outra ação).
- **Desfazer e refazer na ficha:** com a ficha (personagem, NPC ou guilda) em foco, Ctrl+Z desfaz e Ctrl+Y refaz o
  que você mudou nela: textos, nomes, níveis, números, barras, itens, páginas e membros. Digitar seguido no mesmo
  campo volta de uma vez; o que outra pessoa mudou depois na ficha fica. Rolagens, compras e imagens ficam de fora.
- Verificação automática no GitHub (Actions) a cada envio: build e testes do front e `npm run check` do servidor.

### Mudado
- **Memória da névoa marcada pelo servidor** na mesa online, com a visão dos jogadores: funciona com o mestre em outra
  cena ou com a aba dele em segundo plano. O mestre informa o tamanho do mapa ao abrir a cena.
- **Ficha gravada por campo:** duas pessoas mexendo em partes diferentes da mesma ficha não apagam mais a alteração uma
  da outra.
- Portas, liberações de ficha do token e pastas da Lore guardam o valor final: dois cliques ao mesmo tempo não se anulam.

### Removido
- **Modo local (dados no navegador):** mesas, mundos e conta "Neste navegador" e a cópia `.zehenia` (salvar e
  importar) saíram. Tudo fica no servidor: sem ele, o app mostra "Sem conexão com o servidor". O menu de mundos do
  Worldbuild passa a criar, renomear e excluir os mundos do servidor; as janelas abertas de cada mundo continuam
  lembradas neste navegador. A rota `/mesa/:id` e o seletor Mestre/Jogador da mesa local saíram.

### Desempenho
- Todos os componentes passam a ser OnPush: o Angular confere só o que mudou.

### Interno
- `npm run build` reprova import que quebra as camadas do app (`scripts/check-deps.mjs`); o `BlobUrlService` foi para
  `shared` e o `QuickActionsService` para `features/tables`.

## [0.6.0] — 2026-11-26

O app ganha nome e visual novos, backup automático e contas de convidado com senha.

### Adicionado
- **Backup automático no Google Drive:** o `Iniciar mesa` copia o banco (cifrado), os arquivos da mesa (cifrados) e a
  biblioteca para a pasta do Google Drive para computador, ao abrir, a cada hora e ao fechar. `npm run restaurar` monta
  e confere uma cópia numa pasta nova. A chave fica só no `segredos.env`, que não vai para a nuvem.
- **Convidado com nome e senha:** o convite pede um nome (o login, único) e uma senha; o amigo entra de qualquer aparelho
  pela página Entrar ("E-mail ou nome"). O link de retorno define uma senha nova. Convidados antigos criam a senha pelo
  menu da conta, e a conta pode trocar a senha.
- **Barra lateral com grupos** que abrem e fecham: Mesas de jogo (online e deste navegador), Worldbuild (atalhos por tipo
  de item) e Mundos, cada um com o "+" de criar.
- Guia para instalar, testar o backup e o Tailscale e jogar com os amigos (`docs/GUIA-DA-MESA.md`).

### Mudado
- **Novo nome exibido: Game Master's Dream**, com logo nova. Caminhos e arquivos continuam com `zehenia`, para não perder dados.
- **Visual do grimório do cartógrafo:** couro escuro com filetes dourados, pergaminho nas páginas de leitura, ouro só no
  destaque e texto em branco puro.

### Corrigido
- Na mesa online, tokens movidos por outra pessoa deslizam em vez de pular, e a névoa acompanha o movimento sem saltos.
- Sem o servidor (só o `ng serve`), a barra lateral escondia o Worldbuild, os mundos e as mesas deste navegador.
- Convidado antigo com nome inválido ou repetido ficava sem como criar a senha.

## [0.5.0] — 2026-11-05

### Adicionado
- **Cópia do navegador:** "Salvar cópia" baixa um arquivo `.zehenia` com os mundos, as mesas e as imagens guardados no navegador, e
  "Importar cópia" leva o que você escolher para o servidor do `Iniciar mesa`. O navegador de origem não muda. O arquivo também é
  uma cópia de segurança, e nunca inclui as senhas locais.
- As mesas trazidas mantêm cenas, fichas, tokens, ações e histórico. Personagens chegam sem dono, para cada amigo vincular o dele.

### Corrigido
- O Worldbuild da barra lateral abria um "Meu mundo" vazio, guardado no navegador. Agora, com a conta do dono, a barra lista os mundos do
  servidor e o link abre o último usado; mundos locais com conteúdo aparecem em "Neste navegador".
- `ng serve` executado dentro de `server/` gerava o app sem estilos: o Tailwind agora procura as classes sempre em `src/`.

## [0.4.0] — 2026-11-05

O app passa a ser só por convite e a rodar no computador de quem o possui.

### Adicionado
- **`npm run mesa` e `Iniciar mesa.cmd`:** iniciam tudo com um comando. O botão **Abrir para os jogadores** coloca a mesa na internet pelo
  Tailscale Funnel, sem abrir portas, e fechar a janela a tira de lá.
- **Convites:** link de uso único; o amigo entra só com um nome, sem cadastro nem senha. Link de retorno para quem troca de aparelho.
- **Arquivos:** biblioteca de imagens e sons, em pastas, numa pasta real do computador; também pelo Explorador do Windows, e
  disponível na mesa para mapas, sons e imagens de ficha.
- `npm run dono`: cria o dono ou troca os dados dele, inclusive a senha.

### Mudado
- **Sem cadastro.** Só o dono entra com senha e cria mesas e mundos. Sem conta, tudo leva à página de entrada.
- O que é do dono fica em `Documentos\Cronicas de Zehenia`, fora do repositório.

### Segurança
- O servidor roda isolado pelo modelo de permissões do Node: não lê nem grava fora da pasta do app e não executa programas.
- Abrir e fechar a mesa só valem do próprio computador, mesmo com a senha do dono.
- Caminhos da biblioteca conferidos contra saída da pasta, inclusive por atalhos.
- Limites menores de envio para convidados.

### Corrigido
- "Vincular à minha conta" e "é meu" na ficha comparavam com a conta local: não funcionavam na mesa online.

## [0.3.0] — 2026-11-04

A mesa online passa a funcionar de verdade entre duas máquinas.

### Adicionado
- **Worldbuild e bestiário no servidor:** a Lore, as raças, os itens e os NPCs da mesa online vêm do servidor. O jogador
  recebe só o que pode ver. Minhas mesas ganhou "Preparar o mundo da mesa" e "Enviar … deste navegador".
- **Tempo real:** pings, efeitos e sons aparecem para todos; quem chega depois entra no ponto certo da música; cada máquina
  tem o próprio volume.
- **Recuperação de senha** da conta do servidor, por e-mail ou por `npm run reset-link`.
- `npm run e2e`: teste com dois navegadores reais na mesma mesa.

### Corrigido
- Item largado pelo jogador no mapa se perdia; comprar, lootear e pegar do chão podiam falhar ou duplicar itens. Agora cada
  operação é um comando só, com preço e estoque conferidos pelo servidor.
- Rolagens online somam itens equipados, treinam estudos e usam a ficha dos NPCs do bestiário; o "Rolar" gasta Espírito.
- A ficha de outro jogador aparecia como editável, e o servidor recusava cada alteração.
- Mexer no controle de volume podia estourar o limite de mensagens e derrubar a conexão.

### Segurança
- Imagens enviadas ao servidor saem sem metadados (EXIF, localização).
- O nome de um efeito agora é conferido pelo servidor antes de ser repassado aos outros jogadores.

### Desempenho
- Pacote inicial de 847 kB para 682 kB: os diálogos de conta e de nova mesa carregam só quando abertos.

## [0.2.0] — 2026-11-04

### Adicionado
- Servidor (`server/`): API HTTP, sala da mesa por WebSocket, SQLite, contas e convites reais,
  visão calculada no servidor, rolagens no servidor, LGPD e backup.
- Mesa online: conta do servidor, mesas com convites e a mesa de jogo ligada à sala.
- Arquivos da mesa online guardados no servidor.
- O servidor entrega o app compilado (um processo só, sem o `ng serve`).

### Segurança
- `.env` e bancos cobertos também pelo `.gitignore` da raiz: uma branch sem `server/.gitignore`
  não pode mais enviar os segredos por engano.
- Dependência `fast-uri` atualizada (alertas moderados do `npm audit`).

### Corrigido
- `tsx`, que executa o servidor, passou para as dependências de produção: `npm ci --omit=dev` não
  quebra mais o `npm start`.

## [0.1.0] — 2026-10-09

### Adicionado
- MVP de interface, com tudo salvo no navegador (IndexedDB): landing, mundos, Worldbuild, mesas,
  mesa de jogo (mapa em camadas, vista isométrica, névoa, tokens, desenhos, efeitos), fichas de
  personagem e NPC, automações, rolagens, chat e sons.

[Não publicado]: https://github.com/pedroBStumpf/DiceTag/compare/v0.6.0...HEAD
[0.6.0]: https://github.com/pedroBStumpf/DiceTag/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/pedroBStumpf/DiceTag/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/pedroBStumpf/DiceTag/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/pedroBStumpf/DiceTag/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/pedroBStumpf/DiceTag/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/pedroBStumpf/DiceTag/releases/tag/v0.1.0
