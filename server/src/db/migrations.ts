/**
 * Migrações do banco, em ordem. Nunca altere uma migração já publicada: acrescente outra
 * no fim da lista (o banco registra as aplicadas em `schema_migrations`; ver `database.ts`).
 *
 * Datas em milissegundos (como o front-end). Ids gerados no servidor (`newId`).
 */
export const MIGRATIONS: readonly string[] = [
  // 1 — contas, sessões, mundos, mesas, convites, estado das mesas e arquivos
  `
  CREATE TABLE users (
    id            TEXT PRIMARY KEY,
    email         TEXT NOT NULL UNIQUE,
    name          TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at    INTEGER NOT NULL
  ) STRICT;

  -- Sessão: só o HMAC do token fica no banco (vazar o banco não entrega sessões válidas)
  CREATE TABLE sessions (
    token_hash   TEXT PRIMARY KEY,
    user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at   INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    expires_at   INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX sessions_user ON sessions(user_id);

  CREATE TABLE worlds (
    id         TEXT PRIMARY KEY,
    owner_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    created_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX worlds_owner ON worlds(owner_id);

  -- Itens do Worldbuild (pastas, documentos, NPCs…) como JSON validado na entrada
  CREATE TABLE world_items (
    world_id   TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
    id         TEXT NOT NULL,
    data       TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (world_id, id)
  ) STRICT;

  CREATE TABLE game_tables (
    id          TEXT PRIMARY KEY,
    owner_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    world_id    TEXT NOT NULL REFERENCES worlds(id) ON DELETE RESTRICT,
    name        TEXT NOT NULL,
    system      TEXT NOT NULL,
    description TEXT NOT NULL,
    max_players INTEGER NOT NULL,
    accent      TEXT NOT NULL,
    created_at  INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX game_tables_world ON game_tables(world_id);

  -- Papel vem da conta: o dono é o mestre; quem entra por convite é jogador
  CREATE TABLE table_members (
    table_id  TEXT NOT NULL REFERENCES game_tables(id) ON DELETE CASCADE,
    user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role      TEXT NOT NULL CHECK (role IN ('gm', 'player')),
    joined_at INTEGER NOT NULL,
    PRIMARY KEY (table_id, user_id)
  ) STRICT;
  CREATE INDEX table_members_user ON table_members(user_id);

  -- Convite: só o HMAC do código fica no banco
  CREATE TABLE table_invites (
    code_hash  TEXT PRIMARY KEY,
    table_id   TEXT NOT NULL REFERENCES game_tables(id) ON DELETE CASCADE,
    created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    max_uses   INTEGER NOT NULL,
    uses       INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE INDEX table_invites_table ON table_invites(table_id);

  -- Estado da mesa (snapshot) + versão que só cresce (um a cada comando aceito)
  CREATE TABLE table_states (
    table_id   TEXT PRIMARY KEY REFERENCES game_tables(id) ON DELETE CASCADE,
    state      TEXT NOT NULL,
    version    INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  ) STRICT;

  -- Arquivos enviados (o conteúdo fica em disco, em FILES_DIR/<id>)
  CREATE TABLE files (
    id         TEXT PRIMARY KEY,
    owner_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    table_id   TEXT REFERENCES game_tables(id) ON DELETE SET NULL,
    world_id   TEXT REFERENCES worlds(id) ON DELETE SET NULL,
    mime       TEXT NOT NULL,
    size       INTEGER NOT NULL,
    sha256     TEXT NOT NULL,
    created_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX files_owner ON files(owner_id);
  CREATE INDEX files_table ON files(table_id);
  CREATE INDEX files_world ON files(world_id);
  `,
  // 2 — recuperação de senha: só o HMAC do token fica no banco, com prazo curto
  `
  CREATE TABLE password_resets (
    token_hash TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX password_resets_user ON password_resets(user_id);
  `,
  // 3 — o app tem um dono (a conta mais antiga, em bancos que já existiam) e convidados sem senha;
  // o índice garante, no próprio banco, que nunca haverá dois donos. Convite com `target_user_id`
  // é um "link de retorno": devolve a uma conta existente o acesso perdido.
  `
  ALTER TABLE users ADD COLUMN kind TEXT NOT NULL DEFAULT 'guest' CHECK (kind IN ('owner', 'guest'));
  UPDATE users SET kind = 'owner' WHERE id = (SELECT id FROM users ORDER BY created_at, rowid LIMIT 1);
  CREATE UNIQUE INDEX users_one_owner ON users(kind) WHERE kind = 'owner';
  ALTER TABLE table_invites ADD COLUMN target_user_id TEXT REFERENCES users(id) ON DELETE CASCADE;
  `,
  // 4 — convidado com senha entra pelo nome da mesa: `login_name` é esse nome normalizado
  // (`lib/login-name.ts`), único no banco; convidados antigos (sem senha) ficam com NULL
  `
  ALTER TABLE users ADD COLUMN login_name TEXT;
  CREATE UNIQUE INDEX users_login_name ON users(login_name) WHERE login_name IS NOT NULL;
  `,
  // 5 — versão de cada item do Worldbuild (sobe a cada gravação): quem grava informa a versão que leu
  // e o servidor recusa (409) se o item mudou nesse meio-tempo, em vez de apagar a outra mudança
  `
  ALTER TABLE world_items ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
  `,
  // 6 — arquivos: conteúdo compartilhado e limpeza dos sem uso. `content_key` é a chave do conteúdo
  // no armazenamento (a do primeiro envio daquele conteúdo; envios iguais apontam para ela; nos
  // antigos, o próprio id) e `unused_since` marca desde quando nada cita o arquivo
  `
  ALTER TABLE files ADD COLUMN content_key TEXT NOT NULL DEFAULT '';
  UPDATE files SET content_key = id;
  ALTER TABLE files ADD COLUMN unused_since INTEGER;
  CREATE INDEX files_sha256 ON files(sha256, size);
  CREATE INDEX files_content ON files(content_key);
  `,
  // 7 — contadores de tentativas (falhas de login, limite das rotas de autenticação) no banco: um
  // reinício do servidor não zera a contagem de quem está atacando. `key` é o HMAC da chave (e-mail
  // e IP não ficam guardados); vencidos são apagados pela limpeza periódica
  `
  CREATE TABLE throttle_counters (
    key        TEXT PRIMARY KEY,
    count      INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  ) WITHOUT ROWID;
  CREATE INDEX throttle_counters_expires ON throttle_counters(expires_at);
  `,
];
