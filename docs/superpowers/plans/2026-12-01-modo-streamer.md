# Modo Streamer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Uma aba "só olhar" da mesa online, com a visão dos jogadores, câmera automática e painel do mestre.

**Architecture:** Conexão `?view=streamer` da conta do mestre, projetada no servidor como jogador sem personagem e
sem poder enviar nada; a aba detecta acontecimentos comparando estados (função pura em `state/streamer.ts`) e move a
câmera do `MapStage`; o mestre configura por um comando gravado na mesa e manda a própria vista por um evento da sala.

**Tech Stack:** Angular 21 (signals, OnPush, zoneless), Tailwind 4, servidor Node (ws + zod), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-modo-streamer-design.md`

## Global Constraints

- Textos e comentários em PT-BR; JSDoc em cada classe; `// --- Seção ---`.
- Todo componente OnPush; dado de tela em signal.
- Comando novo exige esquema em `command-schemas.ts` e regra em `command-rules.ts`; payload com valor final.
- Dado novo no modelo é opcional, com padrão na leitura (`normalizeStreamer`).
- Servidor: `strictObject`, toda string com máximo, número com faixa (BACKEND_SECURITY §5).
- Arquivos de `state/` e `utils/` sem Angular (o servidor importa).
- Perguntar ao dono antes de rodar testes.

## Review Focus

- Estado antigo sem `streamer` → `normalizeStreamer` devolve os padrões (spec em `state/streamer.spec.ts`).
- Primeiro estado recebido (ou troca de cena) não pode gerar focos de tudo o que já existia (spec: `prev` null → `[]`).
- Jogador tentando `?view=streamer` → recusado 403 (teste do servidor).
- Conexão streamer enviando comando/evento/voz → nada aplicado nem repassado (teste do servidor).
- Comando do mestre não pode chegar cru à conexão streamer (teste: ela recebe `state`, nunca `cmd`).

---

### Task 1: Modelo e regras puras do streamer

**Files:**
- Modify: `src/app/core/models/table-session.model.ts` (ChatMessage.sheetId?, StreamerSettings, TableState.streamer?)
- Create: `src/app/features/game-table/state/streamer.ts`, `streamer.spec.ts`
- Modify: `src/app/features/game-table/state/commands.ts` (registrar `setStreamer`)

**Interfaces (Produces):**
- `type StreamerCamera = 'auto' | 'follow' | 'fixed'`; `type StreamerEvent = 'rolls' | 'drops' | 'down' | 'fx'`
- `interface StreamerSettings { camera; followTokenId?: string; events: Record<StreamerEvent, boolean>; showRolls: boolean; holdSeconds: number }`
- `STREAMER_DEFAULTS`, `STREAMER_MIN_HOLD = 2`, `STREAMER_MAX_HOLD = 15`
- `normalizeStreamer(s?: Partial<StreamerSettings>): StreamerSettings` (limita `holdSeconds`)
- `setStreamer(state, { settings: StreamerSettings }): TableState` (mesmo objeto se igual)
- `interface StreamerSnapshot { sceneId: string | null; chatIds: ReadonlySet<string>; dropIds: ReadonlySet<string>; down: ReadonlySet<string> }`
- `streamerSnapshot(state: TableState, tokens: readonly ResolvedToken[]): StreamerSnapshot`
- `interface StreamerFocus { kind: StreamerEvent; at: Point | null; label: string; message?: ChatMessage }`
- `streamerFocuses(prev: StreamerSnapshot | null, state, tokens, settings): StreamerFocus[]` — `prev` null ou outra cena → `[]`;
  rolagem nova → foco com `at` do token de `message.sheetId` (`npc:<id>` = colocação; senão o primeiro token da ficha)
  ou null, `at` null também se `events.rolls` false; rolagem só entra se `showRolls` ou `events.rolls`; item novo no chão
  (se `events.drops`); personagem que passou a `isDown` (se `events.down`).

- [ ] Specs: padrões e limites de `normalizeStreamer`; `setStreamer` grava; `prev` null → `[]`; rolagem nova com sheetId
  → `at` do token; sem token → `at` null; item novo → foco; personagem que cai → foco, que já estava caído → nada;
  acontecimento desligado → fora.
- [ ] Implementar; `npx ng test --watch=false --include=src/app/features/game-table/state/streamer.spec.ts` passa.

### Task 2: Servidor — conexão streamer, comando e evento

**Files:**
- Modify: `server/src/realtime/{hub,room,protocol,presence,command-schemas,command-rules,rolls}.ts`, `server/src/domain/index.ts`
- Test: `server/test/streamer.test.ts`

**Interfaces:**
- WebSocket `/ws/tables/:id?view=streamer`: só papel `gm`; senão 403.
- `Client.streamer: boolean`; `STREAMER_VIEWER_ID = '#transmissao'`; `viewerOf(c): Viewer` (streamer → `{ role: 'player', userId: STREAMER_VIEWER_ID }`).
- Toda decisão de projeção/envio na sala usa `viewerOf(c)`; `presenceOf` ignora streamer; voz e "digitando" não vão a ele.
- `welcome.you`: `{ userId, name, role: 'player', streamer: true }` para a conexão streamer.
- Evento `{ kind: 'streamerView', sceneId, view: { x, y, scale } | null }`: só do mestre (não streamer), entregue só às conexões streamer.
- `setStreamer`: esquema estrito (holdSeconds 2–15, followTokenId id opcional), regra só o mestre.
- `rolls.ts`: `sheetId` na mensagem quando a rolagem é de uma ficha.

- [ ] Testes: jogador com `?view=streamer` → 403; streamer recebe `state` projetado (sem anotação secreta) e nunca `cmd`;
  streamer fora da `presence`; comando do streamer não aplica; `streamerView` do mestre chega só ao streamer;
  `setStreamer` do jogador recusado; rolagem com `sheetId`.
- [ ] `npx vitest run test/streamer.test.ts test/realtime.test.ts test/voice.test.ts` passa; `npm run typecheck`.

### Task 3: Sessão e transporte no front

**Files:** `services/table-room.ts`, `services/table-session.service.ts`, `services/sound-mixer.service.ts`, `services/voice.service.ts`

**Interfaces:**
- `new TableRoom(tableId, onMessage, onStatus, onVoice, { streamer })`: URL com `?view=streamer`; com streamer, `send` só deixa passar `sync`.
- `session.connect(tableId, opts?: { streamer?: boolean })`; `session.spectator` (signal); `session.streamerSettings` (computed);
  `session.setStreamerSettings(s)`; `session.sendStreamerView(view | null)`; `session.streamerView` (signal com `{ view, at }`);
  `session.remoteFx` (signal `{ from, to, at }` a cada efeito recebido).
- Mixer e voz não fazem nada com `spectator`.

- [ ] Implementar; `npm run typecheck`.

### Task 4: Tela — rota, aba do streamer, cartão, painel

**Files:**
- `app.routes.ts` (rota `mesa-online/:id/transmissao`, `ownerGuard`, `data: { online: true, streamer: true }`)
- Create: `components/roll-card/roll-card.ts` (extraído do chat), `components/streamer-overlay/streamer-overlay.ts`,
  `components/streamer-panel/streamer-panel.ts`
- Modify: `components/chat-panel/chat-panel.ts` (usa `RollCard`), `components/map-stage/map-stage.ts`
  (`focusOn(p, squares)`, `overview()`, `currentView()` e `showView(view)` animados), `components/scene-bar/*`
  (botão do painel, só mestre na mesa online), `game-table.ts|html` (modo streamer e janela `streamer`).

- [ ] Implementar; `npm run build` e `npm run lint` nos arquivos.

### Task 5: Documentação e commit

- [ ] CLAUDE.md (status, pastas, seção "Modo Streamer"), SPEC §6.1/§6.2, ARCHITECTURE, server/README.
- [ ] Um commit `feat(mesa): modo streamer para transmitir a mesa online`.
