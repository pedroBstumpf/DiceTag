import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { normalizeSheet } from '../src/domain';
import { call, createTestServer, openSocket, register, type TestServer, type TestSocket } from './helpers';

/**
 * "Mostrar aos jogadores": o mestre abre uma ficha na tela de todos, em só leitura. O jogador
 * recebe só a parte mostrada, enquanto estiver sendo mostrada, e quem entra depois recebe a lista.
 */

let server: TestServer;
let port: number;
let gm: { id: string; cookie: string };
let player: { id: string; cookie: string };
let tableId: string;

const scene = { id: 's1', name: 'Cena', gridSize: 70, showGrid: true };
/** Ficha do token com um segredo nos rótulos e uma poção no inventário. */
const tokenSheet = { ...normalizeSheet(undefined), labels: ['Segredo do Goblin'], inventory: [{ id: 'linha', itemId: 'pocao', quantity: 1 }] };

beforeEach(async () => {
  server = await createTestServer();
  await server.app.http.listen({ host: '127.0.0.1', port: 0 });
  port = (server.app.http.server.address() as AddressInfo).port;
  gm = await register(server, 'gm@exemplo.com', 'Mestre');
  player = await register(server, 'p@exemplo.com', 'Jogadora');
  tableId = (await call(server, gm.cookie, 'POST', '/api/tables', { name: 'M', system: '', description: '', maxPlayers: 4, accent: '#4f86f7' })).json().table.id;
  const { code } = (await call(server, gm.cookie, 'POST', `/api/tables/${tableId}/invites`)).json();
  await call(server, player.cookie, 'POST', '/api/invites/accept', { code });
});

afterEach(async () => {
  await server.close();
});

/** Mestre com uma cena aberta, um NPC secreto e um token dele com ficha própria. */
async function gmWithGoblin(): Promise<TestSocket> {
  const a = await openSocket(port, tableId, gm.cookie);
  await a.next('welcome');
  const commands = [
    ['addScene', { scene }],
    ['setActiveScene', { sceneId: 's1' }],
    ['addEntry', { entry: { id: 'goblin', kind: 'npc', name: 'Goblin', createdAt: 1, sheet: { ...tokenSheet, labels: ['Segredo da base'] } } }],
    ['placeToken', { sceneId: 's1', placement: { id: 't1', entryId: 'goblin', x: 100, y: 100, sheet: tokenSheet } }],
  ] as const;
  for (const [i, [type, payload]] of commands.entries()) {
    a.ws.send(JSON.stringify({ t: 'cmd', seq: i + 1, type, payload }));
    await a.next('ack');
  }
  return a;
}

const present = (id: string, active: boolean, extra: object = {}) => JSON.stringify({ t: 'event', event: { kind: 'present', id, active, ...extra } });
const tokenOf = (state: { scenes: { tokens?: { id: string }[] }[] }) => state.scenes.flatMap((s) => s.tokens ?? []).find((t) => t.id === 't1') as Record<string, unknown> | undefined;

describe('Mostrar aos jogadores', () => {
  it('só o inventário: a jogadora recebe o inventário do token, sem o resto da ficha, até o mestre parar', async () => {
    const a = await gmWithGoblin();
    const b = await openSocket(port, tableId, player.cookie);
    const welcome = await b.next('welcome');
    expect(tokenOf(welcome.state)?.sheet).toBeUndefined();

    a.ws.send(present('npc:t1', true, { sheetId: 'npc:t1', part: 'inventory' }));
    expect((await b.next('event')).event).toEqual({ kind: 'presented', items: [{ id: 'npc:t1', sheetId: 'npc:t1', part: 'inventory' }] });
    expect((await a.next('event')).event.kind).toBe('presented');
    const shown = await b.next('state');
    expect(tokenOf(shown.state)).toMatchObject({ inventoryPublic: true, sheet: { inventory: tokenSheet.inventory } });
    expect(tokenOf(shown.state)?.sheetPublic).toBeUndefined();
    expect(JSON.stringify(shown.state)).not.toContain('Segredo');

    a.ws.send(present('npc:t1', false));
    expect((await b.next('event')).event).toEqual({ kind: 'presented', items: [] });
    const after = await b.next('state');
    expect(tokenOf(after.state)?.sheet).toBeUndefined();
    for (const c of [a, b]) c.ws.close();
  });

  it('a ficha inteira do token e a do NPC do painel; quem entra depois recebe o que está sendo mostrado', async () => {
    const a = await gmWithGoblin();
    a.ws.send(present('npc:t1', true, { sheetId: 'npc:t1', part: 'sheet' }));
    await a.next('event');
    a.ws.send(present('goblin', true, { sheetId: 'goblin' }));
    await a.next('event');

    const b = await openSocket(port, tableId, player.cookie);
    const welcome = await b.next('welcome');
    expect(tokenOf(welcome.state)).toMatchObject({ sheetPublic: true, sheet: { labels: ['Segredo do Goblin'] } });
    expect(welcome.state.entries.find((e: { id: string }) => e.id === 'goblin')?.sheet?.labels).toEqual(['Segredo da base']);
    expect((await b.next('event')).event.items).toHaveLength(2);
    for (const c of [a, b]) c.ws.close();
  });

  it('a jogadora não mostra nada a ninguém; a visão do streamer não recebe', async () => {
    const a = await gmWithGoblin();
    const b = await openSocket(port, tableId, player.cookie);
    await b.next('welcome');
    b.ws.send(present('npc:t1', true, { sheetId: 'npc:t1' }));
    const s = await openSocket(port, `${tableId}?view=streamer`, gm.cookie);
    await s.next('welcome');
    a.ws.send(JSON.stringify({ t: 'sync' }));
    await a.next('state');
    expect(a.inbox.some((m) => m.t === 'event')).toBe(false);

    a.ws.send(present('npc:t1', true, { sheetId: 'npc:t1' }));
    await b.next('event');
    s.ws.send(JSON.stringify({ t: 'sync' }));
    expect(tokenOf((await s.next('state')).state)?.sheet).toBeUndefined();
    expect(s.inbox.some((m) => m.t === 'event' && m.event.kind === 'presented')).toBe(false);
    for (const c of [a, b, s]) c.ws.close();
  });
});
