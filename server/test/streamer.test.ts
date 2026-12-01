import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { STREAMER_DEFAULTS } from '../src/domain';
import { call, createTestServer, openSocket, register, type TestServer, type TestSocket } from './helpers';

/**
 * Modo Streamer: a conexão `?view=streamer` do mestre vê o que os jogadores veem, não manda nada,
 * não aparece na lista de quem está na mesa e recebe a vista que o mestre mandar mostrar.
 */

let server: TestServer;
let port: number;
let gm: { id: string; cookie: string };
let player: { id: string; cookie: string };
let tableId: string;

const scene = { id: 's1', name: 'Cena', gridSize: 70, showGrid: true };
const secret = { id: 'n1', x: 0, y: 0, title: 'Armadilha', text: '', color: '#ef4444', gmOnly: true };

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

const streamerOf = (cookie: string) => openSocket(port, `${tableId}?view=streamer`, cookie);

/** Mestre com uma cena e uma anotação secreta. */
async function gmWithScene(): Promise<TestSocket> {
  const a = await openSocket(port, tableId, gm.cookie);
  await a.next('welcome');
  a.ws.send(JSON.stringify({ t: 'cmd', seq: 1, type: 'addScene', payload: { scene } }));
  await a.next('ack');
  a.ws.send(JSON.stringify({ t: 'cmd', seq: 2, type: 'addNote', payload: { sceneId: 's1', note: secret } }));
  await a.next('ack');
  return a;
}

describe('Modo Streamer', () => {
  it('só o mestre abre a visão do streamer', async () => {
    await expect(streamerOf(player.cookie)).rejects.toThrow('HTTP 403');
  });

  it('vê como jogador: sem segredos do mestre e sem comandos crus', async () => {
    const a = await gmWithScene();
    const s = await streamerOf(gm.cookie);
    const welcome = await s.next('welcome');
    expect(welcome.you).toMatchObject({ userId: gm.id, role: 'player', streamer: true });
    expect(JSON.stringify(welcome.state)).not.toContain('Armadilha');

    const visible = { ...secret, id: 'n2', title: 'Placa', gmOnly: false };
    a.ws.send(JSON.stringify({ t: 'cmd', seq: 3, type: 'addNote', payload: { sceneId: 's1', note: visible } }));
    await a.next('ack');
    const view = await s.next('state');
    expect(view.state.scenes[0].notes.map((n: { id: string }) => n.id)).toEqual(['n2']);
    expect(s.inbox.some((m) => m.t === 'cmd')).toBe(false);
    a.ws.close();
    s.ws.close();
  });

  it('não aparece na lista de quem está na mesa', async () => {
    const a = await openSocket(port, tableId, gm.cookie);
    await a.next('presence');
    const s = await streamerOf(gm.cookie);
    await s.next('welcome');
    const b = await openSocket(port, tableId, player.cookie);
    const people = (await b.next('presence')).people;
    expect(people.map((p: { userId: string }) => p.userId)).toEqual([gm.id, player.id]);
    for (const c of [a, s, b]) c.ws.close();
  });

  it('só olha: comando, rolagem e evento são recusados', async () => {
    const a = await gmWithScene();
    const s = await streamerOf(gm.cookie);
    await s.next('welcome');
    s.ws.send(JSON.stringify({ t: 'cmd', seq: 1, type: 'removeScene', payload: { sceneId: 's1' } }));
    expect((await s.next('error')).code).toBe('readonly');
    s.ws.send(JSON.stringify({ t: 'roll', seq: 2, roll: { dice: '3d6', modifier: 0 }, label: 'X', icon: 'casino' }));
    expect((await s.next('error')).code).toBe('readonly');
    s.ws.send(JSON.stringify({ t: 'event', event: { kind: 'ping', sceneId: 's1', x: 1, y: 1 } }));
    expect((await s.next('error')).code).toBe('readonly');
    // A cena continua lá
    a.ws.send(JSON.stringify({ t: 'sync' }));
    expect((await a.next('state')).state.scenes).toHaveLength(1);
    a.ws.close();
    s.ws.close();
  });

  it('a vista mandada pelo mestre chega só à visão do streamer', async () => {
    const a = await gmWithScene();
    const s = await streamerOf(gm.cookie);
    await s.next('welcome');
    const b = await openSocket(port, tableId, player.cookie);
    await b.next('welcome');
    b.ws.send(JSON.stringify({ t: 'event', event: { kind: 'streamerView', sceneId: 's1', view: { x: 5, y: 5, scale: 2 } } }));
    const event = { kind: 'streamerView', sceneId: 's1', view: { x: 100, y: 200, scale: 1.5 } };
    a.ws.send(JSON.stringify({ t: 'event', event }));
    // A primeira que chega é a do mestre: a da jogadora não passou
    expect((await s.next('event')).event).toEqual(event);
    b.ws.send(JSON.stringify({ t: 'sync' }));
    await b.next('state');
    expect(b.inbox.some((m) => m.t === 'event')).toBe(false);
    for (const c of [a, s, b]) c.ws.close();
  });

  it('configuração só pelo mestre; a visão do streamer recebe a nova', async () => {
    const a = await gmWithScene();
    const s = await streamerOf(gm.cookie);
    await s.next('welcome');
    const b = await openSocket(port, tableId, player.cookie);
    await b.next('welcome');
    const settings = { ...STREAMER_DEFAULTS, camera: 'fixed', holdSeconds: 8 };
    b.ws.send(JSON.stringify({ t: 'cmd', seq: 1, type: 'setStreamer', payload: { settings } }));
    expect((await b.next('nack')).reason).toMatch(/mestre/);
    a.ws.send(JSON.stringify({ t: 'cmd', seq: 9, type: 'setStreamer', payload: { settings: { ...settings, holdSeconds: 99 } } }));
    expect((await a.next('nack')).reason).toBeTruthy();
    a.ws.send(JSON.stringify({ t: 'cmd', seq: 10, type: 'setStreamer', payload: { settings } }));
    await a.next('ack');
    expect((await s.next('state')).state.streamer).toMatchObject({ camera: 'fixed', holdSeconds: 8 });
    for (const c of [a, s, b]) c.ws.close();
  });

  it('o mestre mostra uma ficha secreta só na transmissão, e para de mostrar', async () => {
    const a = await gmWithScene();
    a.ws.send(JSON.stringify({ t: 'cmd', seq: 3, type: 'addEntry', payload: { entry: { id: 'goblin', kind: 'npc', name: 'Goblin Secreto', createdAt: 1 } } }));
    await a.next('ack');
    const s = await streamerOf(gm.cookie);
    expect(JSON.stringify((await s.next('welcome')).state)).not.toContain('Goblin Secreto');
    const b = await openSocket(port, tableId, player.cookie);
    await b.next('welcome');

    a.ws.send(JSON.stringify({ t: 'event', event: { kind: 'showcase', id: 'goblin', sheetId: 'goblin' } }));
    expect((await s.next('state')).state.entries.some((e: { id: string }) => e.id === 'goblin')).toBe(true);
    expect((await s.next('event')).event).toEqual({ kind: 'showcase', id: 'goblin', sheetId: 'goblin' });
    // O mestre recebe o aviso (o botão da janela acende); a jogadora não recebe nada
    expect((await a.next('event')).event.id).toBe('goblin');
    b.ws.send(JSON.stringify({ t: 'sync' }));
    const playerView = await b.next('state');
    expect(JSON.stringify(playerView.state)).not.toContain('Goblin Secreto');
    expect(b.inbox.some((m) => m.t === 'event')).toBe(false);

    // A jogadora não escolhe o que a transmissão mostra; ficha inexistente não vale
    b.ws.send(JSON.stringify({ t: 'event', event: { kind: 'showcase', id: 'pc', sheetId: 'pc' } }));
    a.ws.send(JSON.stringify({ t: 'event', event: { kind: 'showcase', id: 'doc', sheetId: 'nao-existe' } }));
    expect((await s.next('event')).event).toEqual({ kind: 'showcase', id: 'doc' });

    a.ws.send(JSON.stringify({ t: 'event', event: { kind: 'showcase', id: null } }));
    expect((await s.next('event')).event).toEqual({ kind: 'showcase', id: null });
    for (const c of [a, s, b]) c.ws.close();
  });

  it('a rolagem grava de que ficha foi (para a câmera achar o token)', async () => {
    const a = await gmWithScene();
    a.ws.send(JSON.stringify({ t: 'cmd', seq: 3, type: 'addEntry', payload: { entry: { id: 'pc', kind: 'character', name: 'Heroína', createdAt: 1, ownerUserId: player.id } } }));
    await a.next('ack');
    const b = await openSocket(port, tableId, player.cookie);
    await b.next('welcome');
    b.ws.send(JSON.stringify({ t: 'roll', seq: 1, sheetId: 'pc', roll: { dice: '3d6', modifier: 0 }, label: 'Sorte', icon: 'casino' }));
    expect((await b.next('ack')).payload.sheetId).toBe('pc');
    a.ws.close();
    b.ws.close();
  });
});
