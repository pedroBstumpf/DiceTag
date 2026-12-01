import {
  QUIET,
  SPEAK_HOLD_MS,
  clampVoiceVolume,
  micErrorText,
  micUsers,
  nextSpeaking,
  rmsLevel,
  voiceOwners,
  voiceUnsupportedReason,
} from './voice';

describe('voz: quem está falando', () => {
  it('acende com som alto e não apaga nas pausas curtas', () => {
    const on = nextSpeaking(QUIET, 0.05, 1000);
    expect(on.speaking).toBe(true);
    // Abaixo do limite, mas antes do tempo de espera: continua aceso (e é o mesmo objeto)
    expect(nextSpeaking(on, 0, 1000 + SPEAK_HOLD_MS - 1)).toBe(on);
    expect(nextSpeaking(on, 0, 1000 + SPEAK_HOLD_MS).speaking).toBe(false);
  });

  it('histerese: entre os dois limites, mantém como estava', () => {
    const on = nextSpeaking(QUIET, 0.05, 0);
    expect(nextSpeaking(on, 0.015, 5000).speaking).toBe(true);
    expect(nextSpeaking(QUIET, 0.015, 5000)).toBe(QUIET);
  });

  it('nível RMS', () => {
    expect(rmsLevel([])).toBe(0);
    expect(rmsLevel([0.5, -0.5, 0.5, -0.5])).toBeCloseTo(0.5);
  });
});

describe('voz: de quem é cada voz', () => {
  const speakers = [
    { voiceId: 1, userId: 'mestre' },
    { voiceId: 4, userId: 'ana' },
    { voiceId: 5, userId: 'ana' },
  ];

  it('número da conexão → conta, e as contas com microfone', () => {
    expect(voiceOwners(speakers).get(5)).toBe('ana');
    expect([...micUsers(speakers)]).toEqual(['mestre', 'ana']);
  });
});

describe('voz: navegador e erros', () => {
  const ok = { secure: true, microphone: true, codecs: true, worklet: true };

  it('funciona com tudo; sem https o motivo é a conexão', () => {
    expect(voiceUnsupportedReason(ok)).toBe('');
    expect(voiceUnsupportedReason({ ...ok, secure: false, codecs: false })).toContain('https');
    expect(voiceUnsupportedReason({ ...ok, codecs: false })).toContain('Chrome');
  });

  it('volume entre 0 e 1', () => {
    expect(clampVoiceVolume(2)).toBe(1);
    expect(clampVoiceVolume(-1)).toBe(0);
    expect(clampVoiceVolume('abc')).toBe(1);
    expect(clampVoiceVolume('0.3')).toBe(0.3);
  });

  it('erro do microfone em português', () => {
    expect(micErrorText('NotAllowedError')).toContain('bloqueado');
    expect(micErrorText('NotFoundError')).toContain('Nenhum microfone');
    expect(micErrorText('Outro')).toBe('Não foi possível ligar o microfone.');
  });
});
