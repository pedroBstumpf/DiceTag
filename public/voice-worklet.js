/**
 * Voz da mesa online: processadores de áudio que rodam fora da página (AudioWorklet).
 *
 * Carregado por `VoiceService` (`audioWorklet.addModule('voice-worklet.js')`). Fica em `public/`
 * porque é um módulo à parte, servido como arquivo pelo próprio app (a CSP só aceita scripts dele).
 * JavaScript puro, sem dependências: o worklet não enxerga o resto do app.
 *
 * - `voice-capture`: junta o som do microfone em quadros de 20 ms (960 amostras a 48 kHz) e
 *   manda cada um à página, que os codifica em Opus e envia à sala, com o nível do som.
 * - `voice-playback`: toca as vozes recebidas. Cada voz tem a própria fila, com uma reserva de
 *   ~100 ms contra a variação de chegada; fila longa demais perde o começo (atraso não cresce).
 *   Mistura todas, aplica o ganho de cada uma (silenciar só para mim) e informa o nível de cada voz.
 */

/** Amostras por quadro enviado (20 ms a 48 kHz). */
const FRAME_SAMPLES = 960;
/** Reserva antes de começar a tocar uma voz (ou depois de ela esvaziar): 100 ms. */
const PREBUFFER_SAMPLES = 4800;
/** Fila máxima de uma voz: acima de 400 ms, o que sobra no começo é descartado. */
const MAX_QUEUED_SAMPLES = 19200;
/** De quantos em quantos blocos (128 amostras cada) os níveis vão à página: ~85 ms. */
const LEVEL_EVERY_BLOCKS = 32;

// --- Captura do microfone -------------------------------------------------------------

class VoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Float32Array(FRAME_SAMPLES);
    this.filled = 0;
  }

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;
    let read = 0;
    while (read < channel.length) {
      const take = Math.min(channel.length - read, FRAME_SAMPLES - this.filled);
      this.frame.set(channel.subarray(read, read + take), this.filled);
      this.filled += take;
      read += take;
      if (this.filled === FRAME_SAMPLES) {
        const pcm = this.frame;
        this.port.postMessage({ pcm, level: rms(pcm) }, [pcm.buffer]);
        this.frame = new Float32Array(FRAME_SAMPLES);
        this.filled = 0;
      }
    }
    return true;
  }
}

// --- Reprodução das vozes ---------------------------------------------------------------

class VoicePlayback extends AudioWorkletProcessor {
  constructor() {
    super();
    /** voiceId → { chunks: Float32Array[], offset, queued, playing, gain, sum, count } */
    this.voices = new Map();
    this.blocks = 0;
    this.port.onmessage = (event) => this.receive(event.data);
  }

  receive(data) {
    if (data.pcm) {
      const voice = this.voiceOf(data.voiceId);
      voice.chunks.push(data.pcm);
      voice.queued += data.pcm.length;
      // Fila longa (a aba ficou parada, a rede soltou tudo de uma vez): descarta o mais antigo
      while (voice.queued > MAX_QUEUED_SAMPLES && voice.chunks.length > 1) {
        const old = voice.chunks.shift();
        voice.queued -= old.length - voice.offset;
        voice.offset = 0;
      }
    } else if (data.gain) {
      for (const [id, gain] of Object.entries(data.gain)) this.voiceOf(Number(id)).gain = gain;
    } else if (data.remove !== undefined) {
      this.voices.delete(data.remove);
    }
  }

  voiceOf(id) {
    let voice = this.voices.get(id);
    if (!voice) {
      voice = { chunks: [], offset: 0, queued: 0, playing: false, gain: 1, sum: 0, count: 0 };
      this.voices.set(id, voice);
    }
    return voice;
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    const left = out[0];
    if (!left) return true;
    left.fill(0);
    for (const voice of this.voices.values()) {
      if (!voice.playing) {
        if (voice.queued < PREBUFFER_SAMPLES) continue;
        voice.playing = true;
      }
      for (let i = 0; i < left.length; i++) {
        const chunk = voice.chunks[0];
        if (!chunk) {
          // Esvaziou: espera juntar a reserva de novo (evita picotar)
          voice.playing = false;
          break;
        }
        const sample = chunk[voice.offset++];
        voice.queued--;
        if (voice.offset >= chunk.length) {
          voice.chunks.shift();
          voice.offset = 0;
        }
        left[i] += sample * voice.gain;
        voice.sum += sample * sample;
        voice.count++;
      }
    }
    for (let c = 1; c < out.length; c++) out[c].set(left);
    if (++this.blocks >= LEVEL_EVERY_BLOCKS) this.reportLevels();
    return true;
  }

  /** Nível de cada voz desde o último aviso (antes do ganho: quem silenciei continua "falando"). */
  reportLevels() {
    this.blocks = 0;
    const levels = {};
    for (const [id, voice] of this.voices) {
      levels[id] = voice.count ? Math.sqrt(voice.sum / voice.count) : 0;
      voice.sum = 0;
      voice.count = 0;
    }
    this.port.postMessage({ levels });
  }
}

function rms(samples) {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / samples.length);
}

registerProcessor('voice-capture', VoiceCapture);
registerProcessor('voice-playback', VoicePlayback);
