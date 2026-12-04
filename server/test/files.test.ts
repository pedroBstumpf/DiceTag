import { copyFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sweepUnusedFiles } from '../src/services/files-sweep';
import { ORIGIN, PNG_1X1, call, createTestServer, multipart, redeem, register, type TestServer } from './helpers';

let server: TestServer;
beforeEach(async () => {
  server = await createTestServer();
});
afterEach(async () => {
  await server.close();
});

const DAY = 24 * 60 * 60_000;
/** Outro PNG válido (mesmo cabeçalho, bytes a mais no fim): conteúdo diferente do `PNG_1X1`. */
const OTHER_PNG = Buffer.concat([PNG_1X1, Buffer.from('outro')]);

const upload = (cookie: string, tableId: string, content: Buffer) => {
  const form = multipart(content);
  return server.app.http.inject({
    method: 'POST',
    url: `/api/files?tableId=${tableId}`,
    headers: { cookie, origin: ORIGIN, 'content-type': form.contentType },
    payload: form.body,
  });
};

async function gmWithTable() {
  const gm = await register(server, 'gm@exemplo.com');
  const { table } = (await call(server, gm.cookie, 'POST', '/api/tables', { name: 'Mesa', system: '', description: '', maxPlayers: 2, accent: '#4f86f7' })).json();
  return { gm, table: table as { id: string; worldId: string } };
}

const stored = () => readdirSync(server.config.FILES_DIR);
const unusedSince = (id: string) => (server.ctx.db.prepare('SELECT unused_since FROM files WHERE id = ?').get(id) as { unused_since: number | null }).unused_since;
const saveState = (tableId: string, state: unknown) => server.ctx.tables.saveState(tableId, JSON.stringify(state), 1, Date.now());

describe('arquivos: conteúdo compartilhado', () => {
  it('o mesmo conteúdo enviado duas vezes vira dois registros e um arquivo só', async () => {
    const { gm, table } = await gmWithTable();
    const a = (await upload(gm.cookie, table.id, PNG_1X1)).json().file;
    const b = (await upload(gm.cookie, table.id, PNG_1X1)).json().file;
    expect(a.id).not.toBe(b.id);
    expect(stored()).toEqual([a.id]);
    // A cota conta os dois registros
    expect(server.ctx.files.usedBytes(gm.id)).toBe(PNG_1X1.length * 2);
    const c = (await upload(gm.cookie, table.id, OTHER_PNG)).json().file;
    expect(stored().sort()).toEqual([a.id, c.id].sort());
  });

  it('apagar um registro mantém o conteúdo enquanto outro o usa', async () => {
    const { gm, table } = await gmWithTable();
    const a = (await upload(gm.cookie, table.id, PNG_1X1)).json().file;
    const b = (await upload(gm.cookie, table.id, PNG_1X1)).json().file;

    expect((await call(server, gm.cookie, 'DELETE', `/api/files/${a.id}`)).statusCode).toBe(204);
    const still = await call(server, gm.cookie, 'GET', `/api/files/${b.id}`);
    expect(still.statusCode).toBe(200);
    expect(still.rawPayload.equals(PNG_1X1)).toBe(true);
    expect(stored()).toHaveLength(1);

    expect((await call(server, gm.cookie, 'DELETE', `/api/files/${b.id}`)).statusCode).toBe(204);
    expect(stored()).toHaveLength(0);
  });

  it('excluir a mesa apaga os registros e o conteúdo', async () => {
    const { gm, table } = await gmWithTable();
    await upload(gm.cookie, table.id, PNG_1X1);
    await upload(gm.cookie, table.id, PNG_1X1);
    expect((await call(server, gm.cookie, 'DELETE', `/api/tables/${table.id}`)).statusCode).toBe(204);
    expect(stored()).toHaveLength(0);
  });

  it('na subida, repetidos antigos passam a um conteúdo só e o que não tem registro sai', async () => {
    const { gm, table } = await gmWithTable();
    const a = (await upload(gm.cookie, table.id, PNG_1X1)).json().file;
    const b = (await upload(gm.cookie, table.id, OTHER_PNG)).json().file;
    // Como antes da migração 6: o mesmo conteúdo guardado no id de cada envio
    copyFileSync(join(server.config.FILES_DIR, a.id), join(server.config.FILES_DIR, b.id));
    server.ctx.db.prepare('UPDATE files SET sha256 = (SELECT sha256 FROM files WHERE id = ?), size = ?, content_key = id WHERE id = ?').run(a.id, PNG_1X1.length, b.id);
    writeFileSync(join(server.config.FILES_DIR, 'sem-registro'), 'x');

    expect(await server.ctx.files.maintain()).toBe(2);
    expect(stored()).toEqual([a.id]);
    const res = await call(server, gm.cookie, 'GET', `/api/files/${b.id}`);
    expect(res.statusCode).toBe(200);
    expect(res.rawPayload.equals(PNG_1X1)).toBe(true);
  });
});

describe('arquivos: o jogador só baixa o que a projeção entrega', () => {
  async function withPlayer() {
    const { gm, table } = await gmWithTable();
    const { code } = (await call(server, gm.cookie, 'POST', `/api/tables/${table.id}/invites`)).json();
    const player = await redeem(server, code, 'Ana');
    return { gm, table, player };
  }
  const get = (cookie: string, id: string) => call(server, cookie, 'GET', `/api/files/${id}`).then((r) => r.statusCode);

  it('mapa da cena aberta desce; o de uma cena escondida, não (nem para quem sabe o id)', async () => {
    const { gm, table, player } = await withPlayer();
    const open = (await upload(gm.cookie, table.id, PNG_1X1)).json().file;
    const hidden = (await upload(gm.cookie, table.id, OTHER_PNG)).json().file;
    saveState(table.id, {
      activeSceneId: 'aberta',
      entries: [],
      chat: [],
      scenes: [
        { id: 'aberta', name: 'Ponte', gridSize: 70, showGrid: true, blobId: open.id },
        { id: 'covil', name: 'Covil', gridSize: 70, showGrid: true, blobId: hidden.id },
      ],
    });
    expect(await get(player.cookie, open.id)).toBe(200);
    expect(await get(player.cookie, hidden.id)).toBe(404);
    // O mestre baixa tudo
    expect(await get(gm.cookie, hidden.id)).toBe(200);
  });

  it('o que acabou de aparecer desce na hora (sem esperar o cache)', async () => {
    const { gm, table, player } = await withPlayer();
    const map = (await upload(gm.cookie, table.id, OTHER_PNG)).json().file;
    const scene = (blobId?: string) => ({ activeSceneId: 's', entries: [], chat: [], scenes: [{ id: 's', name: 'S', gridSize: 70, showGrid: true, ...(blobId && { blobId }) }] });
    saveState(table.id, scene());
    expect(await get(player.cookie, map.id)).toBe(404);
    saveState(table.id, scene(map.id));
    expect(await get(player.cookie, map.id)).toBe(200);
  });

  it('arquivo do mundo: só o de um item em pasta revelada; o próprio envio sempre', async () => {
    const { gm, table, player } = await withPlayer();
    const worldUpload = (content: Buffer) => {
      const form = multipart(content);
      const headers = { cookie: gm.cookie, origin: ORIGIN, 'content-type': form.contentType };
      return server.app.http.inject({ method: 'POST', url: `/api/files?worldId=${table.worldId}`, headers, payload: form.body });
    };
    const shown = (await worldUpload(PNG_1X1)).json().file;
    const secret = (await worldUpload(OTHER_PNG)).json().file;
    const put = (item: { id: string } & Record<string, unknown>) => call(server, gm.cookie, 'PUT', `/api/worlds/${table.worldId}/items/${item.id}`, item);
    expect((await put({ id: 'pasta', type: 'folder', name: 'Pública', parentId: null, createdAt: 1, updatedAt: 1 })).statusCode).toBe(200);
    expect((await put({ id: 'mapa', type: 'document', name: 'Mapa', parentId: 'pasta', createdAt: 1, updatedAt: 1, blobId: shown.id })).statusCode).toBe(200);
    expect((await put({ id: 'npc', type: 'npc', name: 'Espião', parentId: null, createdAt: 1, updatedAt: 1, blobId: secret.id })).statusCode).toBe(200);
    saveState(table.id, { activeSceneId: 's', entries: [], chat: [], lore: { revealed: ['pasta'] }, scenes: [{ id: 's', name: 'S', gridSize: 70, showGrid: true }] });

    expect(await get(player.cookie, shown.id)).toBe(200);
    expect(await get(player.cookie, secret.id)).toBe(404);
    const own = (await upload(player.cookie, table.id, Buffer.concat([PNG_1X1, Buffer.from('meu')]))).json().file;
    expect(await get(player.cookie, own.id)).toBe(200);
  });
});

describe('arquivos: limpeza dos sem uso', () => {
  it('citado pela mesa fica; sem uso é marcado e só sai depois do prazo', async () => {
    const { gm, table } = await gmWithTable();
    const used = (await upload(gm.cookie, table.id, PNG_1X1)).json().file;
    const loose = (await upload(gm.cookie, table.id, OTHER_PNG)).json().file;
    saveState(table.id, { scenes: [{ id: 's1', mapBlobId: used.id }], entries: [] });
    const now = Date.now();

    expect(await sweepUnusedFiles(server.ctx, () => [], now)).toEqual({ marked: 1, restored: 0, deleted: 0 });
    expect(unusedSince(used.id)).toBeNull();
    expect(unusedSince(loose.id)).toBe(now);

    // Antes do prazo nada sai; depois, o sem uso é apagado (registro e conteúdo)
    expect((await sweepUnusedFiles(server.ctx, () => [], now + 29 * DAY)).deleted).toBe(0);
    expect(await sweepUnusedFiles(server.ctx, () => [], now + 31 * DAY)).toEqual({ marked: 0, restored: 0, deleted: 1 });
    expect((await call(server, gm.cookie, 'GET', `/api/files/${loose.id}`)).statusCode).toBe(404);
    expect(stored()).toEqual([used.id]);
  });

  it('citado de novo (Ctrl+Z, sala aberta ainda não gravada, item do mundo) volta a contar como usado', async () => {
    const { gm, table } = await gmWithTable();
    const file = (await upload(gm.cookie, table.id, PNG_1X1)).json().file;
    const now = Date.now();
    await sweepUnusedFiles(server.ctx, () => [], now);
    expect(unusedSince(file.id)).toBe(now);

    // Só na sala aberta
    expect((await sweepUnusedFiles(server.ctx, () => [{ entries: [{ token: { blobId: file.id } }] }], now + DAY)).restored).toBe(1);
    expect(unusedSince(file.id)).toBeNull();

    // Só num item do mundo
    await sweepUnusedFiles(server.ctx, () => [], now + 2 * DAY);
    const item = { id: 'npc-1', type: 'npc', name: 'Orc', parentId: null, createdAt: 1, updatedAt: 1, token: { blobId: file.id } };
    expect((await call(server, gm.cookie, 'PUT', `/api/worlds/${table.worldId}/items/npc-1`, item)).statusCode).toBe(200);
    expect((await sweepUnusedFiles(server.ctx, () => [], now + 40 * DAY)).deleted).toBe(0);
    expect(unusedSince(file.id)).toBeNull();
  });
});
