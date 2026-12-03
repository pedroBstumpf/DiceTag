import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { normalizeState, type CharacterSheet, type TableState, type WorldItem } from '../src/domain';
import { playersAffected } from '../src/realtime/world-change';
import { call, createTestServer, openSocket, register, type TestServer, type TestSocket } from './helpers';

/**
 * Mundo da mesa online em sincronia (issue #73):
 * - cada item tem versão: gravar com a versão lida e já desatualizada responde 409 com o item atual;
 * - o mestre na sala recebe quais itens mudaram (id + versão), inclusive os gravados pelo jogador
 *   que controla um NPC do bestiário e pelo próprio servidor;
 * - os jogadores só são avisados quando a mudança pode alterar o que eles veem.
 */

let server: TestServer;
let port: number;
let gm: { id: string; cookie: string };
let player: { id: string; cookie: string };
let tableId: string;
let worldId: string;

const item = (id: string, type: string, parentId: string | null, name: string) => ({ id, type, parentId, name, createdAt: 1, updatedAt: 1 });
const put = (it: { id: string; name: string }, version?: number) =>
  call(server, gm.cookie, 'PUT', `/api/worlds/${worldId}/items/${it.id}${version === undefined ? '' : `?version=${version}`}`, it);
/** Espera um pouco mais que o agrupamento do aviso aos jogadores (1,5 s). */
const quietPeriod = () => new Promise((resolve) => setTimeout(resolve, 1800));

beforeEach(async () => {
  server = await createTestServer();
  await server.app.http.listen({ host: '127.0.0.1', port: 0 });
  port = (server.app.http.server.address() as AddressInfo).port;
  gm = await register(server, 'gm@exemplo.com', 'Mestre');
  player = await register(server, 'p@exemplo.com', 'Jogadora');
  tableId = (await call(server, gm.cookie, 'POST', '/api/tables', { name: 'M', system: '', description: '', maxPlayers: 4, accent: '#4f86f7' })).json().table.id;
  worldId = server.ctx.tables.findForMember(tableId, gm.id)!.worldId;
  const { code } = (await call(server, gm.cookie, 'POST', `/api/tables/${tableId}/invites`)).json();
  await call(server, player.cookie, 'POST', '/api/invites/accept', { code });
});

afterEach(async () => {
  await server.close();
});

async function joinBoth(): Promise<{ a: TestSocket; b: TestSocket }> {
  const a = await openSocket(port, tableId, gm.cookie);
  const b = await openSocket(port, tableId, player.cookie);
  await a.next('welcome');
  await b.next('welcome');
  return { a, b };
}

describe('versão dos itens do mundo', () => {
  it('cada gravação sobe a versão; a lista e o item trazem a versão atual', async () => {
    const doc = item('doc', 'document', null, 'Crônica');
    expect((await put(doc)).json()).toMatchObject({ version: 1 });
    expect((await put({ ...doc, name: 'Crônica 2' }, 1)).json()).toMatchObject({ version: 2, item: { name: 'Crônica 2' } });

    const list = (await call(server, gm.cookie, 'GET', `/api/worlds/${worldId}/items`)).json();
    expect(list.versions).toEqual({ doc: 2 });
    const one = await call(server, gm.cookie, 'GET', `/api/worlds/${worldId}/items/doc`);
    expect(one.json()).toMatchObject({ version: 2, item: { name: 'Crônica 2' } });
  });

  it('versão desatualizada: 409 com o item atual, e nada é gravado', async () => {
    const doc = item('doc', 'document', null, 'Crônica');
    await put(doc);
    await put({ ...doc, name: 'Da outra aba' }, 1);
    const stale = await put({ ...doc, name: 'Desta aba' }, 1);
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ version: 2, item: { name: 'Da outra aba' } });
    expect(server.ctx.worlds.findItem(worldId, 'doc')).toMatchObject({ name: 'Da outra aba' });
  });

  it('versão 0 = item novo: conflito se já existe; versão de um item excluído: conflito com item null', async () => {
    const doc = item('doc', 'document', null, 'Crônica');
    expect((await put(doc, 0)).statusCode).toBe(200);
    expect((await put(doc, 0)).statusCode).toBe(409);
    await call(server, gm.cookie, 'DELETE', `/api/worlds/${worldId}/items/doc`);
    const gone = await put(doc, 1);
    expect(gone.statusCode).toBe(409);
    expect(gone.json()).toMatchObject({ item: null, version: 0 });
  });

  it('o item de outra conta continua fechado', async () => {
    await put(item('doc', 'document', null, 'Crônica'));
    expect((await call(server, player.cookie, 'GET', `/api/worlds/${worldId}/items/doc`)).statusCode).toBe(404);
  });
});

describe('aviso ao mestre', () => {
  it('o jogador grava a ficha base do NPC que controla: o mestre recebe o id e a versão nova', async () => {
    await put(item('lobo', 'npc', null, 'Lobo'));
    const { a, b } = await joinBoth();
    a.ws.send(JSON.stringify({ t: 'cmd', seq: 1, type: 'addEntry', payload: { entry: { id: 'ref', kind: 'npc', name: 'Lobo', createdAt: 1, worldNpcId: 'lobo', controllerUserId: player.id } } }));
    await a.next('ack');

    const saved = await call(server, player.cookie, 'PATCH', `/api/tables/${tableId}/npcs/lobo`, { tags: [{ id: 't1', text: 'Feroz', color: '#ff0000' }] });
    expect(saved.statusCode).toBe(200);
    expect((await a.next('world')).items).toEqual([{ id: 'lobo', version: 2 }]);
    // O jogador é avisado (o NPC é usado na mesa), mas sem ids nem versões
    expect(await b.next('world')).toEqual({ t: 'world' });
    a.ws.close();
    b.ws.close();
  });

  it('exclusão chega ao mestre com versão null', async () => {
    await put(item('doc', 'document', null, 'Crônica'));
    const { a, b } = await joinBoth();
    await call(server, gm.cookie, 'DELETE', `/api/worlds/${worldId}/items/doc`);
    expect((await a.next('world')).items).toEqual([{ id: 'doc', version: null }]);
    a.ws.close();
    b.ws.close();
  });
});

describe('aviso aos jogadores', () => {
  it('documento fora das pastas reveladas: só o mestre é avisado', async () => {
    const { a, b } = await joinBoth();
    await put(item('segredo', 'document', null, 'Plano do vilão'));
    expect((await a.next('world')).items).toEqual([{ id: 'segredo', version: 1 }]);
    await quietPeriod();
    expect(b.inbox.some((m) => m.t === 'world')).toBe(false);
    a.ws.close();
    b.ws.close();
  });

  it('item que entra ou sai de uma pasta revelada avisa os jogadores', async () => {
    await put(item('pasta', 'folder', null, 'Pública'));
    await put(item('doc', 'document', null, 'Crônica'));
    const { a, b } = await joinBoth();
    a.ws.send(JSON.stringify({ t: 'cmd', seq: 1, type: 'setLoreReveal', payload: { folderId: 'pasta', revealed: true } }));
    await a.next('ack');

    await put(item('doc', 'document', 'pasta', 'Crônica'), 1);
    await b.next('world');
    await put(item('doc', 'document', null, 'Crônica'), 2);
    await b.next('world');
    a.ws.close();
    b.ws.close();
  });
});

describe('playersAffected (regra pura)', () => {
  const world = new Map<string, WorldItem>();
  const parentOf = (id: string) => world.get(id)?.parentId;
  const state = (patch: Partial<TableState> = {}): TableState => ({ ...normalizeState(undefined), ...patch });
  const doc = (parentId: string | null): WorldItem => ({ id: 'doc', type: 'document', name: 'Doc', parentId, createdAt: 1, updatedAt: 1 });
  world.set('pasta', { id: 'pasta', type: 'folder', name: 'Pasta', parentId: null, createdAt: 1, updatedAt: 1 });
  world.set('sub', { id: 'sub', type: 'folder', name: 'Sub', parentId: 'pasta', createdAt: 1, updatedAt: 1 });
  const revealed = state({ lore: { revealed: ['pasta'] } });

  it('nada revelado e nada usado na mesa: ninguém é avisado', () => {
    expect(playersAffected(state(), { id: 'doc', version: 1, before: null, after: doc(null) }, parentOf)).toBe(false);
  });

  it('dentro de uma pasta revelada (em qualquer nível), antes ou depois', () => {
    expect(playersAffected(revealed, { id: 'doc', version: 1, before: null, after: doc('sub') }, parentOf)).toBe(true);
    expect(playersAffected(revealed, { id: 'doc', version: 2, before: doc('sub'), after: doc(null) }, parentOf)).toBe(true);
    expect(playersAffected(revealed, { id: 'doc', version: null, before: doc('pasta'), after: null }, parentOf)).toBe(true);
    expect(playersAffected(revealed, { id: 'doc', version: 1, before: null, after: doc(null) }, parentOf)).toBe(false);
  });

  it('Raças, NPCs usados na mesa e itens citados nos inventários sempre avisam', () => {
    const race: WorldItem = { id: 'elfo', type: 'race', name: 'Elfo', parentId: null, createdAt: 1, updatedAt: 1 };
    expect(playersAffected(state(), { id: 'elfo', version: 1, before: null, after: race }, parentOf)).toBe(true);
    const npc: WorldItem = { id: 'lobo', type: 'npc', name: 'Lobo', parentId: null, createdAt: 1, updatedAt: 1 };
    const withNpc = state({ entries: [{ id: 'ref', kind: 'npc', name: 'Lobo', createdAt: 1, worldNpcId: 'lobo' }] });
    expect(playersAffected(withNpc, { id: 'lobo', version: 2, before: npc, after: npc }, parentOf)).toBe(true);
    expect(playersAffected(state(), { id: 'lobo', version: 2, before: npc, after: npc }, parentOf)).toBe(false);
    const sword: WorldItem = { id: 'espada', type: 'item', name: 'Espada', parentId: null, createdAt: 1, updatedAt: 1 };
    // Só o inventário importa para a regra
    const sheet = { inventory: [{ id: 'i1', itemId: 'espada', quantity: 1 }] } as unknown as CharacterSheet;
    const withSword = state({ entries: [{ id: 'pc', kind: 'character', name: 'Ana', createdAt: 1, sheet }] });
    expect(playersAffected(withSword, { id: 'espada', version: 2, before: sword, after: sword }, parentOf)).toBe(true);
  });
});
