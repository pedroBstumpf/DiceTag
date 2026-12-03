import { RoomStatus, TableRoom } from './table-room';

/** WebSocket de mentira: o teste decide quando a conexão abre (`welcome`) e quando cai. */
class FakeSocket {
  static readonly OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 0;
  binaryType = '';
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  readonly sent: unknown[] = [];

  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }

  send(data: unknown): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = 3;
  }

  welcome(): void {
    this.readyState = 1;
    this.onmessage?.({ data: JSON.stringify({ t: 'welcome', tableId: 'm1', you: { userId: 'u', name: 'U', role: 'player' }, version: 1, state: {}, vision: null }) });
  }

  drop(code = 1006): void {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

describe('TableRoom (reconexão)', () => {
  let statuses: { status: RoomStatus; reason?: string }[];
  let access: number;
  let room: TableRoom | null;
  const last = () => FakeSocket.all[FakeSocket.all.length - 1];

  function open(): TableRoom {
    room = new TableRoom('m1', () => undefined, (status, reason) => statuses.push({ status, reason }));
    return room;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    FakeSocket.all = [];
    statuses = [];
    access = 200;
    room = null;
    vi.stubGlobal('WebSocket', FakeSocket);
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: access }))));
  });

  afterEach(() => {
    room?.close();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('pronta para enviar só depois do welcome; a queda volta a "não pronta"', () => {
    const r = open();
    expect(r.ready).toBe(false);
    last().welcome();
    expect(r.ready).toBe(true);
    last().drop();
    expect(r.ready).toBe(false);
  });

  it('não desiste: a espera dobra até 15 s e continua tentando', async () => {
    open();
    last().welcome();
    for (let i = 0; i < 8; i++) {
      const before = FakeSocket.all.length;
      last().drop();
      const wait = Math.min(1000 * 2 ** i, 15_000);
      await vi.advanceTimersByTimeAsync(wait - 1);
      expect(FakeSocket.all.length).toBe(before);
      await vi.advanceTimersByTimeAsync(1);
      expect(FakeSocket.all.length).toBe(before + 1);
    }
    expect(statuses.some((s) => s.status === 'offline')).toBe(false);
    expect(statuses[statuses.length - 1].status).toBe('connecting');
  });

  it('a rede voltou ou a aba ficou visível: tenta na hora, sem esperar a vez', async () => {
    open();
    last().welcome();
    last().drop();
    await vi.advanceTimersByTimeAsync(1000);
    last().drop();
    const before = FakeSocket.all.length;
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(FakeSocket.all.length).toBe(before + 1);
    last().drop();
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(FakeSocket.all.length).toBe(before + 2);
  });

  it('a sessão terminou (401) ou a conta saiu da mesa (404): para de tentar, com o motivo', async () => {
    open();
    last().welcome();
    last().drop();
    await vi.advanceTimersByTimeAsync(1000);
    access = 401;
    last().drop();
    await vi.advanceTimersByTimeAsync(60_000);
    const final = statuses[statuses.length - 1];
    expect(final.status).toBe('offline');
    expect(final.reason).toContain('sessão');
    const count = FakeSocket.all.length;
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSocket.all.length).toBe(count);
  });

  it('sem resposta da API (servidor reiniciando): continua tentando', async () => {
    open();
    last().welcome();
    last().drop();
    await vi.advanceTimersByTimeAsync(1000);
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('rede'))));
    const before = FakeSocket.all.length;
    last().drop();
    await vi.advanceTimersByTimeAsync(2000);
    expect(FakeSocket.all.length).toBe(before + 1);
  });

  it('fechar de vez: nenhuma tentativa depois', async () => {
    const r = open();
    last().welcome();
    r.close();
    room = null;
    last().drop();
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });
});
