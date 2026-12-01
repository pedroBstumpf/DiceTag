/**
 * Voz na mesa online: formato dos quadros binários que passam pela sala (WebSocket).
 *
 * A voz vai pelo servidor do dono (não há ligação direta entre os navegadores): cada navegador
 * envia pacotes Opus de 20 ms e a sala repassa aos outros. O formato é fixo e pequeno, conferido
 * byte a byte dos dois lados (o servidor usa estas mesmas funções, por `server/src/domain`):
 *
 * - cliente → servidor: `[tipo = 1][seq u16][opus]`
 * - servidor → cliente: `[tipo = 1][voiceId u16][seq u16][opus]`
 *
 * O `voiceId` é dado pelo servidor a cada conexão: quem recebe nunca escolhe o remetente.
 * Números em big-endian. Puro, sem Angular: roda no navegador e no Node.
 */

/** Tipo do quadro de voz (primeiro byte). Outros tipos binários são recusados. */
export const VOICE_FRAME = 1;
/** Maior pacote Opus aceito: 20 ms a 24 kbps ficam em ~60 bytes; a folga cobre picos. */
export const VOICE_MAX_OPUS_BYTES = 1024;
/** Cabeçalho do quadro do cliente (tipo + seq) e do repassado (tipo + voiceId + seq). */
export const CLIENT_HEADER_BYTES = 3;
export const RELAY_HEADER_BYTES = 5;
/** Maior `voiceId` (cabe em 16 bits; a sala usa os menores livres). */
export const MAX_VOICE_ID = 0xffff;

/** Quadro do cliente já conferido. `opus` aponta para dentro dos bytes recebidos (sem cópia). */
export interface ClientVoiceFrame {
  seq: number;
  opus: Uint8Array;
}

/** Quadro repassado pela sala, já conferido. */
export interface RelayVoiceFrame extends ClientVoiceFrame {
  voiceId: number;
}

// --- Cliente → servidor -----------------------------------------------------------

/** Monta o quadro que o navegador envia. `seq` dá a volta em 65536. */
export function encodeClientFrame(seq: number, opus: Uint8Array): Uint8Array<ArrayBuffer> {
  const frame = new Uint8Array(CLIENT_HEADER_BYTES + opus.byteLength);
  frame[0] = VOICE_FRAME;
  writeU16(frame, 1, seq & 0xffff);
  frame.set(opus, CLIENT_HEADER_BYTES);
  return frame;
}

/** Confere o quadro recebido pela sala. Tipo errado, sem áudio ou grande demais = null. */
export function parseClientFrame(data: Uint8Array): ClientVoiceFrame | null {
  const size = data.byteLength - CLIENT_HEADER_BYTES;
  if (size < 1 || size > VOICE_MAX_OPUS_BYTES || data[0] !== VOICE_FRAME) return null;
  return { seq: readU16(data, 1), opus: data.subarray(CLIENT_HEADER_BYTES) };
}

// --- Servidor → cliente -----------------------------------------------------------

/** Quadro repassado: o mesmo áudio, com o `voiceId` de quem falou (dado pela sala). */
export function encodeRelayFrame(voiceId: number, frame: ClientVoiceFrame): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(RELAY_HEADER_BYTES + frame.opus.byteLength);
  out[0] = VOICE_FRAME;
  writeU16(out, 1, voiceId);
  writeU16(out, 3, frame.seq);
  out.set(frame.opus, RELAY_HEADER_BYTES);
  return out;
}

/** Confere o quadro que chegou da sala. Formato inesperado = null (o navegador ignora). */
export function parseRelayFrame(data: Uint8Array): RelayVoiceFrame | null {
  const size = data.byteLength - RELAY_HEADER_BYTES;
  if (size < 1 || size > VOICE_MAX_OPUS_BYTES || data[0] !== VOICE_FRAME) return null;
  return { voiceId: readU16(data, 1), seq: readU16(data, 3), opus: data.subarray(RELAY_HEADER_BYTES) };
}

// --- Auxiliares ---------------------------------------------------------------------

function writeU16(bytes: Uint8Array, at: number, value: number): void {
  bytes[at] = (value >> 8) & 0xff;
  bytes[at + 1] = value & 0xff;
}

function readU16(bytes: Uint8Array, at: number): number {
  return (bytes[at] << 8) | bytes[at + 1];
}
