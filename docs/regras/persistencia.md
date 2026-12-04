# Persistência: o servidor guarda tudo; o navegador, só preferências

Regras detalhadas, tiradas do `CLAUDE.md` (que tem o índice). Leia quando a tarefa tocar neste assunto e
atualize aqui quando a regra mudar.

Contas, mesas (`TableState`), mundos (`WorldItem`) e arquivos ficam **no servidor** (SQLite e a pasta de arquivos;
ver `server/README.md` e `ARCHITECTURE.md` §11). O app não grava dados do jogo no navegador: sem o servidor, as páginas
mostram "Sem conexão com o servidor" com "Tentar de novo". O modo local (IndexedDB) saiu na issue #95.

No navegador ficam só preferências, no `localStorage`:

| Chave | Conteúdo |
|---|---|
| `dicetag.serverWorld` | último mundo aberto no Worldbuild (`ServerWorldsService`) |
| `dicetag.desk.<worldId>` | `OpenWindow[]`: janelas da mesa de trabalho do Worldbuild daquele mundo (posição, tamanho, estado); só do dono. Apagada ao excluir o mundo |
| `dicetag.sidebarCollapsed` | barra lateral recolhida |
| `dicetag.sidebarGroups` | grupos abertos da barra lateral |
| `dicetag.soundVolume` | volume dos sons da mesa nesta máquina |
| `dicetag.voiceVolume` / `dicetag.voiceDevice` | volume das vozes e microfone escolhido |

As chaves mantêm o prefixo `dicetag` (nome antigo do projeto) para não perder as preferências já salvas. **Não renomear.**

Navegadores que usaram o modo local ainda têm o banco IndexedDB `dicetag`, agora sem uso. O app não o apaga sozinho
(pode haver dados de outra pessoa no mesmo navegador): quem quiser, limpa pelos dados do site.
