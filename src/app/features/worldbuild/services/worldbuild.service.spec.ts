import { TestBed } from '@angular/core/testing';
import { DEFAULT_STATUS_MAX, defaultToken } from '../../../core/models/table-session.model';
import { WorldItem } from '../../../core/models/world-item.model';
import { ServerApiService, ServerError } from '../../../core/services/server-api.service';
import { StorageService } from '../../../core/services/storage.service';
import { WorldsService } from '../../../core/services/worlds.service';
import { WorldbuildService } from './worldbuild.service';

/** IndexedDB em memória (o jsdom não tem IndexedDB). */
class MemoryStorage {
  readonly data = new Map<string, unknown>();
  async get<T>(key: string): Promise<T | undefined> {
    return this.data.get(key) as T | undefined;
  }
  async set<T>(key: string, value: T): Promise<void> {
    this.data.set(key, value);
  }
  async delete(key: string): Promise<void> {
    this.data.delete(key);
  }
  async requestPersistence(): Promise<boolean> {
    return false;
  }
}

async function settle(): Promise<void> {
  for (let i = 0; i < 8; i++) {
    TestBed.tick();
    await new Promise((r) => setTimeout(r));
  }
}

const item = (id: string, type: WorldItem['type'] = 'document', parentId: string | null = null): WorldItem => ({
  id,
  type,
  name: id,
  parentId,
  createdAt: 0,
  updatedAt: 0,
});

/** Worldbuild com mundos: carrega o mundo aberto e a mesa de trabalho dele. */
describe('WorldbuildService (mundos)', () => {
  let storage: MemoryStorage;

  function start(): { service: WorldbuildService; worlds: WorldsService } {
    TestBed.configureTestingModule({ providers: [{ provide: StorageService, useValue: storage }] });
    return { service: TestBed.inject(WorldbuildService), worlds: TestBed.inject(WorldsService) };
  }

  beforeEach(() => {
    localStorage.clear();
    storage = new MemoryStorage();
  });

  it('carrega os itens do primeiro mundo da chave antiga do Worldbuild', async () => {
    storage.data.set('worldbuild:guest', [item('meu')]);
    const { service } = start();
    await settle();
    expect(service.items().map((i) => i.id)).toEqual(['meu']);
    expect(service.loaded()).toBe(true);
  });

  it('mesa de trabalho: janelas salvas por mundo voltam ao reabrir o mundo', async () => {
    const { service, worlds } = start();
    await settle();
    const win = { id: 'doc', geometry: { x: 40, y: 60, width: 500, height: 400 }, maximized: false, minimized: true, pinned: true, z: 3 };
    service.saveDesk([win]);
    const other = (await worlds.create('B'))!;
    await settle();
    // Trocar de mundo grava a mesa do anterior e começa vazia no novo
    expect(storage.data.get('desk:guest:default')).toEqual([win]);
    expect(service.desk()).toEqual([]);
    worlds.select('default');
    await settle();
    expect(service.desk()).toEqual([win]);
    expect(storage.data.has(`desk:guest:${other.id}`)).toBe(false);
  });

  it('trocar de mundo carrega os itens do outro mundo (e grava o anterior)', async () => {
    const { service, worlds } = start();
    await settle();
    service.create('document', null, 'Doc do mundo 1');
    const second = (await worlds.create('B'))!;
    await settle();
    expect(service.items()).toEqual([]);
    expect(service.title()).toBe('B');
    service.create('race', null, 'Elfo');
    worlds.select('default');
    await settle();
    expect(service.items().map((i) => i.name)).toEqual(['Doc do mundo 1']);
    expect((storage.data.get(`worldbuild:guest:${second.id}`) as WorldItem[]).map((i) => i.name)).toEqual(['Elfo']);
  });
});

/**
 * Servidor de mentira para o mundo online do dono: guarda item + versão e responde como a API
 * (`?version=` desatualizada = 409 com o item atual).
 */
class FakeWorldApi {
  readonly server = new Map<string, { item: WorldItem; version: number }>();
  readonly gets: string[] = [];
  readonly puts: { id: string; version: number | null; item: WorldItem }[] = [];

  get<T>(path: string): Promise<T> {
    this.gets.push(path);
    if (path === '/worlds') return Promise.resolve({ worlds: [{ id: 'w1', name: 'Mundo' }] } as T);
    if (path === '/worlds/w1/items') {
      const list = [...this.server.values()];
      return Promise.resolve({ items: list.map((s) => s.item), versions: Object.fromEntries(list.map((s) => [s.item.id, s.version])) } as T);
    }
    const found = this.server.get(path.slice('/worlds/w1/items/'.length));
    return found ? Promise.resolve(found as T) : Promise.reject(new ServerError(404, 'Item não encontrado.'));
  }

  put<T>(path: string, item: WorldItem): Promise<T> {
    const match = /\?version=(\d+)$/.exec(path);
    const version = match ? Number(match[1]) : null;
    this.puts.push({ id: item.id, version, item });
    const current = this.server.get(item.id);
    if (version !== null && version !== (current?.version ?? 0)) {
      return Promise.reject(new ServerError(409, 'Este item mudou em outro lugar.', current ?? { item: null, version: 0 }));
    }
    const saved = { item, version: (current?.version ?? 0) + 1 };
    this.server.set(item.id, saved);
    return Promise.resolve(saved as T);
  }

  post<T>(): Promise<T> {
    return Promise.resolve({} as T);
  }
}

describe('WorldbuildService (mundo do servidor, dono)', () => {
  let api: FakeWorldApi;
  // Já no padrão atual das barras (statusBase): a migração não regrava o NPC ao abrir
  const lobo = (mana: number, name = 'Lobo'): WorldItem => ({
    ...item('lobo', 'npc'),
    name,
    statusBase: DEFAULT_STATUS_MAX,
    token: { ...defaultToken('npc'), bars: [{ id: 'mana', label: 'Espírito', value: mana, max: 12, color: '#000' }] },
  });
  const manaOf = (i: WorldItem | undefined) => i?.token?.bars[0]?.value;

  async function start(): Promise<WorldbuildService> {
    TestBed.configureTestingModule({
      providers: [
        { provide: StorageService, useValue: new MemoryStorage() },
        { provide: ServerApiService, useValue: api },
      ],
    });
    const service = TestBed.inject(WorldbuildService);
    service.openOnline({ worldId: 'w1', tableId: 't1', canEdit: true });
    await advance(0);
    return service;
  }

  /** Passa o tempo (gravação agrupada em 1 s) e deixa as promessas terminarem. */
  async function advance(ms: number): Promise<void> {
    for (let i = 0; i < 4; i++) {
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(i === 0 ? ms : 0);
    }
  }

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    api = new FakeWorldApi();
    api.server.set('lobo', { item: lobo(5), version: 1 });
    api.server.set('doc', { item: item('doc'), version: 1 });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('grava com a versão lida e guarda a nova', async () => {
    const service = await start();
    service.rename('doc', 'Crônica');
    await advance(1100);
    service.rename('doc', 'Crônica 2');
    await advance(1100);
    expect(api.puts.map((p) => p.version)).toEqual([1, 2]);
    expect(api.server.get('doc')?.item.name).toBe('Crônica 2');
  });

  it('conflito (409): junta a mudança do servidor com a desta tela e grava de novo', async () => {
    const service = await start();
    // O servidor gastou Mana do NPC (rolagem) depois que esta tela leu o item
    api.server.set('lobo', { item: lobo(2), version: 2 });
    service.rename('lobo', 'Lobo Alfa');
    await advance(1100);
    expect(api.puts.map((p) => p.version)).toEqual([1, 2]);
    const saved = api.server.get('lobo')!;
    expect(saved.item.name).toBe('Lobo Alfa');
    expect(manaOf(saved.item)).toBe(2);
    expect(manaOf(service.byId().get('lobo'))).toBe(2);
  });

  it('aviso da sala: busca só o desatualizado e junta com o que ainda não foi enviado', async () => {
    const service = await start();
    api.server.set('lobo', { item: lobo(2), version: 2 });
    service.rename('lobo', 'Lobo Alfa');
    service.syncRemote([
      { id: 'lobo', version: 2 },
      { id: 'doc', version: 1 },
    ]);
    await advance(0);
    expect(api.gets.filter((g) => g.startsWith('/worlds/w1/items/'))).toEqual(['/worlds/w1/items/lobo']);
    expect(service.byId().get('lobo')?.name).toBe('Lobo Alfa');
    expect(manaOf(service.byId().get('lobo'))).toBe(2);
    // A edição pendente vai com a versão nova, sem conflito
    await advance(1100);
    expect(api.puts.map((p) => p.version)).toEqual([2]);
  });

  it('aviso de exclusão: o item some da tela; excluído em outro lugar durante a gravação também', async () => {
    const service = await start();
    api.server.delete('doc');
    service.syncRemote([{ id: 'doc', version: null }]);
    await advance(0);
    expect(service.byId().has('doc')).toBe(false);

    api.server.delete('lobo');
    service.rename('lobo', 'Lobo Alfa');
    await advance(1100);
    expect(service.byId().has('lobo')).toBe(false);
    expect(service.notice()?.text).toContain('excluído em outro lugar');
  });
});
