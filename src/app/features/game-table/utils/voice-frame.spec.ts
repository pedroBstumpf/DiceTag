import {
  CLIENT_HEADER_BYTES,
  VOICE_MAX_OPUS_BYTES,
  encodeClientFrame,
  encodeRelayFrame,
  parseClientFrame,
  parseRelayFrame,
} from './voice-frame';

describe('quadros de voz', () => {
  const opus = new Uint8Array([10, 20, 30, 40]);

  it('o quadro do cliente volta igual ao ser conferido', () => {
    const frame = encodeClientFrame(513, opus);
    expect(frame.byteLength).toBe(CLIENT_HEADER_BYTES + opus.byteLength);
    const parsed = parseClientFrame(frame);
    expect(parsed?.seq).toBe(513);
    expect([...(parsed?.opus ?? [])]).toEqual([...opus]);
  });

  it('seq dá a volta em 65536', () => {
    expect(parseClientFrame(encodeClientFrame(65536 + 7, opus))?.seq).toBe(7);
  });

  it('recusa tipo errado, quadro sem áudio e áudio grande demais', () => {
    const wrongType = encodeClientFrame(1, opus);
    wrongType[0] = 2;
    expect(parseClientFrame(wrongType)).toBeNull();
    expect(parseClientFrame(new Uint8Array([1, 0, 0]))).toBeNull();
    expect(parseClientFrame(new Uint8Array(0))).toBeNull();
    expect(parseClientFrame(encodeClientFrame(1, new Uint8Array(VOICE_MAX_OPUS_BYTES)))).not.toBeNull();
    expect(parseClientFrame(encodeClientFrame(1, new Uint8Array(VOICE_MAX_OPUS_BYTES + 1)))).toBeNull();
  });

  it('o quadro repassado leva o voiceId da sala, o seq e o mesmo áudio', () => {
    const client = parseClientFrame(encodeClientFrame(300, opus));
    if (!client) throw new Error('quadro inválido');
    const relay = parseRelayFrame(encodeRelayFrame(42, client));
    expect(relay?.voiceId).toBe(42);
    expect(relay?.seq).toBe(300);
    expect([...(relay?.opus ?? [])]).toEqual([...opus]);
  });

  it('quadro repassado malformado é ignorado', () => {
    expect(parseRelayFrame(new Uint8Array([1, 0, 1, 0, 1]))).toBeNull();
    expect(parseRelayFrame(new Uint8Array([9, 0, 1, 0, 1, 5]))).toBeNull();
  });
});
