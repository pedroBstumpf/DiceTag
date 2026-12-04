# Contas, servidor local, biblioteca e Painel do Mestre

Regras detalhadas, tiradas do `CLAUDE.md` (que tem o índice). Leia quando a tarefa tocar neste assunto e
atualize aqui quando a regra mudar.

## Contas (só por convite)
- **Não há cadastro.** `users.kind` = `owner` ou `guest`; o banco admite um dono só (índice `users_one_owner`).
- **Dono:** e-mail e senha, criados e alterados só pelo terminal (`npm run dono`, ou `npm run mesa` na primeira vez).
  Nenhuma rota cria ou altera o dono. Só ele cria mesas e mundos e acessa a biblioteca (`requireOwner`).
- **Convidado:** nasce por `POST /invites/redeem` (público, com limite de taxa) com o **nome da mesa e uma senha**
  (obrigatória; sem e-mail). Depois entra de qualquer aparelho em `/entrar` ("E-mail ou nome": com `@` = dono, sem = convidado).
  O nome é o login: único entre os convidados com senha, comparado sem maiúsculas, acentos e espaços extras
  (`users.login_name` = `loginNameOf`, migração 4, índice único; sem `@`; repetido = 409 "Esse nome já está em uso. Escolha
  outro."). Renomear (`PATCH /me`) muda o login junto. O id da conta diz o que é de quem (id curto na tela, `shortAccountId`).
  Sessão de `GUEST_SESSION_DAYS` (180) que cai depois de `GUEST_SESSION_IDLE_DAYS` (30) sem usar o app; ele entra de
  novo pelo nome e pela senha (o antigo, sem senha, por um link de retorno do mestre). Limites próprios de envio (`GUEST_MAX_UPLOAD_MB`,
  `GUEST_QUOTA_MB`). Tirá-lo da última mesa encerra a sessão (a conta continua; ele entra, mas sem mesas). Excluir a conta pede a senha.
  **Convidado antigo** (sem senha, `login_name` NULL): segue pela sessão; "Criar senha" no menu da conta (`/auth/password/create`).
  Ninguém lê as senhas (só o hash): quem esqueceu usa o link de retorno.
- **Convite:** 192 bits, uso único, 7 dias, só o hash no banco; vai como link (`/convite#codigo=…`), com o código no fragmento.
  A página pergunta antes o que o código é (`POST /invites/info`: `new` ou `return` com o nome e `nameTaken`).
  **Link de retorno** (`/tables/:id/members/:userId/access-link`, `target_user_id`): devolve a uma conta existente, uma vez,
  **definindo uma senha nova** (e um nome novo se o atual já é de outra conta); encerra as outras sessões da conta.
- O `AuthService` local continua só como dono dos dados guardados no navegador do dono (visitante fixo `guest`, `requireAuth: false`).
- **Senhas no servidor:** contas usam senha de 8 a 128 caracteres (sem as mais comuns), scrypt com pimenta e sessão por cookie HttpOnly; o papel na mesa vem da conta (dono = mestre, convite = jogador).
- **Recuperação de senha** (conta do servidor): `POST /auth/password/forgot` e `/reset`, token de uso único, 30 minutos, só o
  HMAC no banco; o link usa `PUBLIC_URL` e leva o token no fragmento da URL. E-mail por `MAIL_PROVIDER` (`none`, `log` só em
  desenvolvimento, `resend`); sem serviço de e-mail, `npm run reset-link -- <e-mail>`.
- Contas locais (provisórias): e-mail único (normalizado em minúsculas), senha com mínimo de 6 caracteres, hash SHA-256 (`dicetag:` + senha).
  Sessão = id do usuário em `localStorage['dicetag.session']`. **É provisório** — não é segurança real.
- Todos os dados são separados por usuário (o visitante tem os próprios dados).

## Cópia do navegador (`.zehenia`) — `utils/browser-copy.ts`, `BrowserCopyService`, `CopyImport`
- O IndexedDB é separado por endereço, e o servidor do `npm run mesa` só aceita a própria origem: o que foi criado em
  `localhost:4200` não chega a ele direto. Por isso a passagem é um arquivo, **sem relaxar a checagem de origem**.
- **Salvar** ("Neste navegador" → "Salvar cópia"): só lê. Leva `tables`, `worlds:*`, `worldbuild:*`, `table-state:*` e `blob:*` (`isCopyKey`);
  **nunca `users`** (hashes das senhas locais). A seção aparece também sem servidor (`ng serve` sozinho).
- **Importar** (Mesas online → "Importar cópia", só o dono): só acrescenta. Mundo vai para o de mesmo nome, senão um vazio (renomeado), senão
  um novo (limite de `MAX_WORLDS`). **Ids dos itens são mantidos** (a mesa acha NPCs, itens e pastas reveladas por eles); os de arquivos
  são regerados. O que parece já estar no servidor vem desmarcado. Mesa que falha é removida.
- **Mesa:** `stateForServer` troca arquivos e contas: personagem fica **sem dono** (o amigo usa "Vincular à minha conta"), o controle de NPC
  é tirado e o resto passa ao dono. `PUT /tables/:id/state` só aceita o dono do app, mesa sem estado e sala fechada: nunca sobrescreve uma partida.

## Iniciar a mesa (`npm run mesa`, `Iniciar mesa.cmd`)
- **Pasta do app** (`scripts/lib/app-env.ts`): `Documentos\Cronicas de Zehenia` (ou `ZEHENIA_HOME`), FORA do repositório: `dados/`
  (SQLite), `arquivos-da-mesa/`, `biblioteca/` e `segredos.env`. O `server/.env` e `server/data` são só de desenvolvimento.
- **Dois processos:** `scripts/mesa.ts` (confia no teclado: dono, compilação, túnel) e o servidor, compilado com esbuild e rodando
  com `--permission` do Node (`sandboxArgs`): só lê o código, o app e a pasta do app, só grava na pasta do app e não executa
  programas. Pede o túnel por IPC, com operações fixas (`services/host-control.ts`). Sem `npm run mesa`, `NO_HOST_CONTROL`.
- **Túnel** (`scripts/lib/funnel.ts`): `tailscale funnel localhost:<porta>` em primeiro plano, sem shell: morre com a mesa. O processo
  principal caindo derruba o servidor (`disconnect`). Ao iniciar, desliga um túnel que tenha sobrado.
- **`/api/host`:** só o dono vê; abrir, fechar e abrir a pasta exigem `isDirectLocal` (127.0.0.1, sem cabeçalhos de proxy, Host
  local). O endereço `*.ts.net` vira origem aceita (`allowPublicOrigin`). Painel: `HostPanel`, em Minhas mesas.
- **Testes sem o Tailscale real:** `TAILSCALE_ARGV` aponta para `scripts/lib/tailscale-falso.mjs`.
- **Backup no Google Drive** (`src/ops/drive-backup.ts` + teste; agenda em `scripts/lib/drive-backup.ts`): o processo principal
  (nunca o servidor isolado) grava em `ZEHENIA_BACKUP_DIR` ou `<Meu Drive>\Cronicas de Zehenia - backup` (Google Drive para
  computador, `findDriveFolder`): `banco/` (cópia `VACUUM INTO` conferida e cifrada, 14 mais novas), `arquivos-da-mesa/` (cifrados,
  só os novos) e `biblioteca/` (espelho legível, `planMirror`). Cifra AES-256-GCM (`ZHB1 | iv | dados | etiqueta`) com a `BACKUP_KEY`,
  criada no primeiro backup e guardada só no `segredos.env` (que não vai para a nuvem; `backupKey`). Quando: ao abrir, a cada hora e,
  só o banco, ao fechar (com prazo de 4 s). `--sem-backup` desliga (o `npm run e2e` usa). `npm run restaurar` monta e confere uma cópia.

## Biblioteca de arquivos (só o dono) — `features/library`, `services/library.service.ts`
- Pasta real com `imagens/` e `sons/` (seções fixas) e subpastas: o que for colocado pelo Explorador do Windows aparece. A lista vem do disco.
- **Presa à pasta, em duas camadas:** `security/library-path.ts` (só nomes comuns separados por `/`; recusa `..`, `\`, absolutos,
  unidades, ADS, reservados e ocultos; atalhos não são seguidos) e `--permission` do Node. Tipo conferido pelos bytes; cada seção aceita o seu.
- Os jogadores nunca recebem estes arquivos: `LibraryPicker` (mapa da cena, sons, imagem da ficha) devolve um `File`, enviado à mesa pelo
  caminho de sempre, e essa cópia vai sem metadados.

## Painel do Mestre (`features/gm`, rota `mestre`, ADR-0007)
- Tela única do dono: `HostPanel` (abrir para os jogadores), criar mesa (nome + mundo) e um `GmTableCard` por mesa com
  jogadores/limite, convites pendentes, cenas, quem está na sala agora e a última gravação, mais as ações: abrir, convidar
  (link mostrado uma vez), jogadores (link de retorno, tirar da mesa), editar dados (`PATCH /tables/:id`), cancelar
  convites, preparar o mundo e excluir (confirmação nomeando a mesa).
- Resumo por `GET /api/gm/overview` (`GmService`; servidor: `routes/gm.ts`, `TablesRepository.gmOverview`,
  `RealtimeHub.presence`): só o dono, papel conferido no SQL, só contagens e datas (nada de fichas, chat ou mapa),
  `Cache-Control: no-store`. As ações usam as rotas de `/api/tables`, que conferem o papel: o painel não tem poderes próprios.
- Sem o servidor (só `ng serve`), mostra o aviso de que o painel usa as mesas online. `gm` → `tables` em `FEATURE_DEPS`.
