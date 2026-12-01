/**
 * Voz na mesa online: regras puras usadas pelo `VoiceService` (sem Angular nem áudio de verdade).
 *
 * - quem está "falando" (nível do som com histerese e um tempo de espera, para o anel do card
 *   não piscar a cada sílaba);
 * - de quem é cada voz (o número da conexão nos quadros → a conta);
 * - se este navegador consegue usar a voz e, se não, por quê.
 */

/** Taxa de amostragem da voz (Opus trabalha em 48 kHz). */
export const VOICE_SAMPLE_RATE = 48_000;
/** Amostras por quadro: 20 ms a 48 kHz. */
export const VOICE_FRAME_SAMPLES = 960;
/** Taxa do Opus: voz clara e leve (o upload do dono repassa a voz de todos). */
export const VOICE_BITRATE = 24_000;

/** Nível (RMS, 0–1) a partir do qual alguém passa a "falar"… */
export const SPEAK_ON_LEVEL = 0.02;
/** …e abaixo do qual pode parar (histerese: entre os dois, continua como estava). */
export const SPEAK_OFF_LEVEL = 0.01;
/** Tempo baixo antes de apagar o anel (pausas entre palavras não apagam). */
export const SPEAK_HOLD_MS = 400;

/** Situação de "falando" de uma voz: se está acesa e quando teve som alto pela última vez. */
export interface SpeakingState {
  speaking: boolean;
  lastLoud: number;
}

export const QUIET: SpeakingState = { speaking: false, lastLoud: 0 };

/**
 * Próxima situação de "falando" com o nível medido agora: acende acima de `SPEAK_ON_LEVEL`;
 * apaga só depois de `SPEAK_HOLD_MS` abaixo de `SPEAK_OFF_LEVEL`. Devolve o mesmo objeto se
 * nada mudou (quem guarda pode comparar por referência).
 */
export function nextSpeaking(prev: SpeakingState, level: number, now: number): SpeakingState {
  if (level >= SPEAK_ON_LEVEL) return { speaking: true, lastLoud: now };
  if (prev.speaking && level > SPEAK_OFF_LEVEL) return { speaking: true, lastLoud: now };
  if (prev.speaking && now - prev.lastLoud >= SPEAK_HOLD_MS) return { speaking: false, lastLoud: prev.lastLoud };
  return prev;
}

/** Nível RMS (0–1) de um trecho de áudio. */
export function rmsLevel(samples: ArrayLike<number>): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

/** Conexão com microfone ligado, como vem da sala. */
export interface VoiceSpeakerRef {
  voiceId: number;
  userId: string;
}

/** Conta dona de cada número de voz (uma conta pode falar de mais de uma aba). */
export function voiceOwners(speakers: readonly VoiceSpeakerRef[]): ReadonlyMap<number, string> {
  return new Map(speakers.map((s) => [s.voiceId, s.userId]));
}

/** Contas com o microfone ligado (em qualquer aba). */
export function micUsers(speakers: readonly VoiceSpeakerRef[]): ReadonlySet<string> {
  return new Set(speakers.map((s) => s.userId));
}

/** Volume das vozes limitado a 0–1 (valor estranho = 1). */
export function clampVoiceVolume(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 1;
}

/** O que o navegador oferece para a voz (preenchido pelo serviço a partir de `window`). */
export interface VoiceEnvironment {
  secure: boolean;
  microphone: boolean;
  codecs: boolean;
  worklet: boolean;
}

/**
 * Motivo de a voz não funcionar neste navegador ('' = funciona). A ordem é a do que a pessoa
 * consegue resolver: abrir pelo endereço seguro vem antes de trocar de navegador.
 */
export function voiceUnsupportedReason(env: VoiceEnvironment): string {
  if (!env.secure) return 'A voz precisa de conexão segura: abra a mesa pelo endereço https (ou localhost).';
  if (!env.microphone || !env.worklet) return 'Este navegador não oferece microfone para páginas.';
  if (!env.codecs) return 'Este navegador não tem o codificador de voz: use o Chrome, o Edge ou o Firefox atualizados.';
  return '';
}

/** Texto do erro ao ligar o microfone, pelo nome do erro do navegador. */
export function micErrorText(name: string): string {
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'O microfone foi bloqueado. Libere-o no cadeado da barra de endereço e tente de novo.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'Nenhum microfone encontrado. Confira se ele está conectado.';
    case 'NotReadableError':
      return 'O microfone está ocupado por outro programa.';
    default:
      return 'Não foi possível ligar o microfone.';
  }
}
