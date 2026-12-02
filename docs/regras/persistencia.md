# Persistência no navegador (IndexedDB, banco dicetag, store kv)

Regras detalhadas, tiradas do `CLAUDE.md` (que tem o índice). Leia quando a tarefa tocar neste assunto e
atualize aqui quando a regra mudar.

| Chave | Conteúdo |
|---|---|
| `users` | `StoredUser[]` |
| `tables` | `GameTable[]` (todas; filtradas por `ownerId`) |
| `worlds:<userId>` | `World[]` (mundos do usuário; ausente = só o primeiro) |
| `worldbuild:<userId>` | `WorldItem[]` do primeiro mundo (`DEFAULT_WORLD_ID`; itens, NPCs do bestiário, raças…) |
| `worldbuild:<userId>:<worldId>` | `WorldItem[]` dos outros mundos |
| `table-state:<tableId>` | `TableState` (cenas com tokens/névoa/memória/paredes/portas/desenhos/anotações/itens no chão/camadas/vista, pastas de cenas, cena ativa, arquivos — com a ficha do personagem em `sheet`, as guildas em `guild` e os NPCs como referência ao bestiário —, tokens de NPC com ficha própria, volume mestre, chat, organização da Lore, itens criados na mesa por jogadores) |
| `blob:<id>` | `Blob` de imagem/mapa/áudio/imagem de token (via `LocalFileStore`; na mesa online, no servidor) |
| `desk:<userId>:<worldId>` | `OpenWindow[]`: janelas da mesa de trabalho do Worldbuild daquele mundo (posição, tamanho, estado) |
| `localStorage: dicetag.session` | id do usuário logado |
| `localStorage: dicetag.world.<userId>` | último mundo aberto pelo usuário |
| `localStorage: dicetag.serverWorld` | último mundo do servidor aberto |
| `localStorage: dicetag.sidebarCollapsed` | preferência da barra lateral |

O banco e as chaves do `localStorage` mantêm o prefixo `dicetag` (nome antigo do projeto) — assim como o prefixo
do hash das senhas — para não perder dados, sessões e contas já salvos. **Não renomear.**

**Armazenamento persistente:** `StorageService.requestPersistence()` chama `navigator.storage.persist()` (uma vez por
sessão) ao criar uma mesa ou um item do Worldbuild/Lore, para o navegador não apagar o IndexedDB quando falta espaço.
Não protege contra o usuário limpar os dados do site.

Para conectar um backend: o `StorageService` chave/valor e o `AuthService` local **não** são a interface de uma
API; serão trocados por repositórios por domínio fornecidos por injeção de dependência. Plano em `SPEC.md` §2.
