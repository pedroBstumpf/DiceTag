# Sons: pastas e som ambiente — plano de implementação

> Execução: nativa (nesta sessão), tarefa a tarefa, um commit por funcionalidade.

**Meta:** pastas na aba Sons e ferramenta "Som ambiente" (círculo no mapa, volume pela distância do token ao centro).

**Arquitetura:** dados novos opcionais no `TableState`/`Scene`; mutações por comandos puros em `game-table/state/`
(com spec), espelhados no servidor (esquema + regra + projeção); som ambiente tocado localmente por um serviço irmão do
mixer, com o ganho vindo de função pura em `utils/`.

**Spec:** `docs/superpowers/specs/2026-12-03-sons-pastas-e-ambiente-design.md`

## Restrições globais

- Comentários e textos em PT-BR; componentes OnPush/standalone; signals; Tailwind.
- Comando leva o valor final; comando sem efeito devolve o mesmo objeto; ids gerados no serviço.
- Todo comando novo: esquema em `server/src/realtime/command-schemas.ts` e regra em `command-rules.ts`.
- Validação: `npm run build`, specs afetados, `server`: `npm run typecheck` + testes afetados, ESLint nos alterados.

## Foco da revisão

1. Mover pasta para dentro de uma descendente (ciclo) → recusado (mesmo estado).
2. Som numa pasta que foi excluída → aparece na pasta de cima/raiz, nunca some.
3. Excluir som usado por áreas → as áreas somem junto (local e servidor).
4. Token de outra camada dentro do círculo → não ouve.
5. Jogador online recebe o `blobId` do som da área da cena dele, mesmo sem o mestre tocar nada.

---

## Tarefa 1 — Pastas de sons (commit `feat(mesa): pastas na aba Sons`)

**Arquivos:** `core/models/table-session.model.ts` (`SoundFolder`, `TableState.soundFolders`, `TableEntry.folderId`),
`state/sound-folders.ts` + `.spec.ts`, `state/commands.ts`, `state/table-state.ts` (normalizar), `services/table-session.service.ts`,
`components/sound-list/*`, `server/src/realtime/{command-schemas,command-rules,projection}.ts` + teste da projeção.

**Interfaces:**
- `addSoundFolder(state, { folder: SoundFolder })`
- `renameSoundFolder(state, { folderId, name })` — vazio = mesmo estado
- `moveSoundFolder(state, { folderId, parentId: string | null })` — ciclo/si mesma = mesmo estado
- `removeSoundFolder(state, { folderId })` — filhos (pastas e sons) sobem para o `parentId` da excluída
- `moveSoundToFolder(state, { entryId, folderId: string | null })`
- `isSoundFolderInside(folders, folderId, ancestorId): boolean` (auxiliar, exportada para a interface)

Specs: cada comando (inclui ciclo, pasta inexistente, renomear vazio, remoção de pasta aninhada).

## Tarefa 2 — Som ambiente (commit `feat(mesa): som ambiente desenhado no mapa`)

**Arquivos:** modelo (`SoundZone`, `Scene.soundZones`, `TableTool` + `'sound'`), `state/sound-zones.ts` + spec,
`state/entries.ts` (`removeEntry` tira áreas), `state/undo.ts` + spec, `utils/sound-zones.ts` + spec,
`services/ambient-sound.service.ts`, sessão (`soundZones`, `soundZoneEntryId`, `selectedSoundZoneId`, add/update/remove),
`components/tool-bar/*`, `components/sound-zone-menu/`, `map-layers/sound-zones-layer/`, `map-stage/*`,
servidor (esquema, regras, `LIMITS.soundZonesPerScene`, projeção de cena e de entradas) + testes.

**Interfaces:**
- `addSoundZone(state, { sceneId, zone })`, `updateSoundZone(state, { sceneId, zone })`, `removeSoundZone(state, { sceneId, zoneId })`
- `zoneGain(zone: SoundZone, p: Point): number` = `max(0, 1 − d/r)`
- `zoneVolumes(zones: SoundZone[], listeners: Listener[]): Map<string, number>` com `Listener = Point & { level: number }`; maior ganho por som; arredonda a 2 casas
- inverso: add ↔ remove, update ↔ update(anterior)

## Tarefa 3 — Documentação (commit `docs(mesa): …`)

`docs/regras/mesa-de-jogo.md`, `mesa-online.md`, `estado.md`, `docs/GUIA-DA-MESA.md`.
