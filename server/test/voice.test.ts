import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { VOICE_MAX_OPUS_BYTES, encodeClientFrame, parseRelayFrame } from '../src/domain';
import { call, createTestServer, openSocket, register, type TestServer, type TestSocket } from './helpers';

/**
 * Voz da mesa pela sala (WebSocket): quadros binários num formato fixo, repassados só a quem está
 * na mesma sala (menos a própria conta), com o remetente dado pela conexão e só com o microfone ligado.
 */

let server: TestServer;
let port: number;
let gm: { id: string; cookie: string };
let player: { id: string; cookie: string };
let tableId: string;

const OPUS = new Uint8Array([0xfc, 0xff, 0xfe, 1, 2, 3]);
const frame = (seq: number, opus = OPUS) => Buffer.from(encodeClientFrame(seq, opus));

beforeEach(async () => {
  server = await createTestServer();
  await server.app.http.listen({ host: '127.0.0.1', port: 0 });
  port = (server.app.http.server.address() as AddressInfo).port;
  gm = await register(server, 'gm@exemplo.com', 'Mestre');
  player = await register(server, 'p@exemplo.com', 'Jogadora');
  tableId = await createTable(gm.cookie);
  const { code } = (await call(server, gm.cookie, 'POST', `/api/tables/${tableId}/invites`)).json();
  await call(server, player.cookie, 'POST', '/api/invites/accept', { code });
});

afterEach(async () => {
  await server.close();
});

async function createTable(cookie: string): Promise<string> {
  return (await call(server, cookie, 'POST', '/api/tables', { name: 'M', system: '', description: '', maxPlayers: 4, accent: '#4f86f7' })).json().table.id;
}

/** Abre o socket e consome o `welcome` e a lista inicial de vozes. */
async function join(cookie: string, table = tableId): Promise<TestSocket & { initialVoices: any[] }> {
  const socket = await openSocket(port, table, cookie);
  await socket.next('welcome');
  const { speakers } = await socket.next('voices');
  return { ...socket, initialVoices: speakers };
}

/** Garante que nada binário ficou para trás: a resposta ao `sync` chega depois de tudo o que foi enviado antes. */
async function settle(socket: TestSocket): Promise<void> {
  socket.ws.send(JSON.stringify({ t: 'sync' }));
  await socket.next('state');
}

describe('voz da mesa', () => {
  it('quem entra recebe quem fala; ligar, desligar e sair falando avisam a todos', async () => {
    const a = await join(gm.cookie);
    expect(a.initialVoices).toEqual([]);
    const b = await join(player.cookie);
    b.ws.send(JSON.stringify({ t: 'mic', on: true }));
    const speakers = (await a.next('voices')).speakers;
    expect(speakers).toEqual([{ voiceId: expect.any(Number), userId: player.id }]);
    expect((await b.next('voices')).speakers).toEqual(speakers);

    // Quem chega depois já sabe que a jogadora está falando
    const late = await join(gm.cookie);
    expect(late.initialVoices).toEqual(speakers);

    b.ws.close();
    expect((await a.next('voices')).speakers).toEqual([]);
    a.ws.close();
    late.ws.close();
  });

  it('o quadro chega aos outros com o número da conexão, nunca à mesma conta', async () => {
    const a = await join(gm.cookie);
    const otherTab = await join(gm.cookie);
    const b = await join(player.cookie);
    a.ws.send(JSON.stringify({ t: 'mic', on: true }));
    const [{ voiceId }] = (await b.next('voices')).speakers;

    a.ws.send(frame(7));
    const relay = parseRelayFrame(await b.nextBinary());
    expect(relay?.voiceId).toBe(voiceId);
    expect(relay?.seq).toBe(7);
    expect([...(relay?.opus ?? [])]).toEqual([...OPUS]);

    // A outra aba do mestre não recebe a própria voz
    await settle(otherTab);
    expect(otherTab.binary).toHaveLength(0);
    for (const s of [a, otherTab, b]) s.ws.close();
  });

  it('sem o microfone ligado, o quadro é ignorado (sem derrubar a conexão)', async () => {
    const a = await join(gm.cookie);
    const b = await join(player.cookie);
    a.ws.send(frame(1));
    a.ws.send(JSON.stringify({ t: 'mic', on: true }));
    await b.next('voices');
    a.ws.send(frame(2));
    expect(parseRelayFrame(await b.nextBinary())?.seq).toBe(2);

    a.ws.send(JSON.stringify({ t: 'mic', on: false }));
    expect((await b.next('voices')).speakers).toEqual([]);
    a.ws.send(frame(3));
    await settle(b);
    expect(b.binary).toHaveLength(0);
    a.ws.close();
    b.ws.close();
  });

  it('outra mesa não ouve', async () => {
    const otherTable = await createTable(gm.cookie);
    const elsewhere = await join(gm.cookie, otherTable);
    const a = await join(gm.cookie);
    const b = await join(player.cookie);
    b.ws.send(JSON.stringify({ t: 'mic', on: true }));
    await a.next('voices');
    b.ws.send(frame(1));
    expect(parseRelayFrame(await a.nextBinary())?.seq).toBe(1);
    await settle(elsewhere);
    expect(elsewhere.binary).toHaveLength(0);
    for (const s of [elsewhere, a, b]) s.ws.close();
  });

  it('binário fora do formato e "mic" malformado contam como inválidos; muitos fecham a conexão', async () => {
    const a = await join(gm.cookie);
    a.ws.send(JSON.stringify({ t: 'mic', on: true }));
    await a.next('voices');

    a.ws.send(Buffer.from([9, 0, 1, 2]));
    expect((await a.next('error')).code).toBe('invalid');
    a.ws.send(frame(1, new Uint8Array(VOICE_MAX_OPUS_BYTES + 1)));
    expect((await a.next('error')).code).toBe('invalid');
    a.ws.send(JSON.stringify({ t: 'mic', on: 'sim' }));
    expect((await a.next('error')).code).toBe('invalid');
    a.ws.send(JSON.stringify({ t: 'mic', on: true, extra: 1 }));
    expect((await a.next('error')).code).toBe('invalid');

    for (let i = 0; i < 25; i++) a.ws.send(Buffer.from([9]));
    expect((await a.closed).code).toBe(1008);
  });
});
