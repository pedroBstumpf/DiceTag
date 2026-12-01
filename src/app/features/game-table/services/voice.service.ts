import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { encodeClientFrame, parseRelayFrame } from '../utils/voice-frame';
import {
  QUIET,
  VOICE_BITRATE,
  VOICE_FRAME_SAMPLES,
  VOICE_SAMPLE_RATE,
  clampVoiceVolume,
  micErrorText,
  micUsers,
  nextSpeaking,
  voiceOwners,
  voiceUnsupportedReason,
  type SpeakingState,
} from '../utils/voice';
import { TableSessionService } from './table-session.service';

/** Volume das vozes nesta máquina (preferência de quem ouve). */
const VOLUME_KEY = 'dicetag.voiceVolume';
/** Microfone escolhido nesta máquina (id do dispositivo; ausente = o padrão do sistema). */
const DEVICE_KEY = 'dicetag.voiceDevice';
/** Duração de um quadro em microssegundos (carimbo dos pedaços de áudio do WebCodecs). */
const FRAME_US = (VOICE_FRAME_SAMPLES / VOICE_SAMPLE_RATE) * 1_000_000;

/** Áudio da página: o contexto e o nó que toca as vozes recebidas. */
interface AudioGraph {
  context: AudioContext;
  playback: AudioWorkletNode;
  master: GainNode;
}

/** Microfone ligado: o que precisa ser desligado ao parar. */
interface Capture {
  stream: MediaStream;
  source: MediaStreamAudioSourceNode;
  node: AudioWorkletNode;
  encoder: AudioEncoder;
}

/** Decodificador de uma voz recebida (um por conexão que fala). */
interface Listener {
  decoder: AudioDecoder;
  timestamp: number;
}

/**
 * Voz da mesa online, pelo servidor (sem ligação direta entre os navegadores, sem serviço externo).
 *
 * - **Falar:** `toggleMic` pede o microfone (eco, ruído e ganho automáticos), junta quadros de
 *   20 ms no worklet `voice-capture`, codifica em Opus (WebCodecs, ~24 kbps, silêncio quase não
 *   envia) e manda cada pacote à sala como quadro binário (`utils/voice-frame.ts`). Começa desligado.
 * - **Ouvir:** cada quadro recebido vai ao decodificador da voz dele e o som decodificado ao worklet
 *   `voice-playback`, que mistura as vozes com uma pequena reserva contra a variação da rede.
 * - **Na tela:** quem está falando (`speaking`, por conta, com histerese), silenciar alguém só para
 *   mim (`mutedForMe`), volume das vozes e escolha do microfone (guardados neste navegador).
 *
 * Fornecido na página da mesa: ao sair, o microfone desliga (o indicador do navegador apaga) e o
 * áudio é fechado. Só existe na mesa online (`available`). O navegador pode bloquear o som antes do
 * primeiro clique: `blocked` avisa e o clique seguinte libera (como no mixer de sons).
 */
@Injectable()
export class VoiceService {
  private readonly session = inject(TableSessionService);

  // --- Estado para a tela ------------------------------------------------------------
  /** Voz disponível: só na mesa online, conectada. */
  readonly available = computed(() => !!this.session.online() && !this.session.spectator());
  /** Por que a voz não funciona neste navegador ('' = funciona). */
  readonly unsupported = voiceUnsupportedReason({
    secure: window.isSecureContext,
    microphone: 'mediaDevices' in navigator,
    codecs: 'AudioEncoder' in window && 'AudioDecoder' in window,
    worklet: 'AudioWorkletNode' in window,
  });
  /** Microfone desta tela ligado. */
  readonly mic = signal(false);
  /** Ligando o microfone (esperando a permissão do navegador). */
  readonly starting = signal(false);
  /** Último problema ao ligar o microfone ('' = nenhum). */
  readonly error = signal('');
  /** O navegador bloqueou o som até a pessoa clicar na página. */
  readonly blocked = signal(false);
  /** Contas falando agora (com você, se estiver falando). */
  readonly speaking = signal<ReadonlySet<string>>(new Set(), { equal: sameSet });
  /** Contas com o microfone ligado (em qualquer aba). */
  readonly micUsers = computed(() => micUsers(this.session.voices()), { equal: sameSet });
  /** Contas silenciadas só nesta tela (vale até sair da mesa). */
  readonly mutedForMe = signal<ReadonlySet<string>>(new Set());
  /** Volume das vozes nesta máquina (0–1). */
  readonly volume = signal(clampVoiceVolume(readStored(VOLUME_KEY) ?? 1));
  /** Microfones disponíveis (os nomes só aparecem depois da primeira permissão). */
  readonly devices = signal<readonly MediaDeviceInfo[]>([]);
  /** Microfone escolhido ('' = o padrão do sistema). */
  readonly deviceId = signal(readStored(DEVICE_KEY) ?? '');

  // --- Áudio --------------------------------------------------------------------------
  private graph: Promise<AudioGraph | null> | null = null;
  private capture: Capture | null = null;
  private readonly listeners = new Map<number, Listener>();
  private readonly speakingStates = new Map<number, SpeakingState>();
  private ownSpeaking: SpeakingState = QUIET;
  private sendSeq = 0;
  private sendTimestamp = 0;
  /** Libera o som no primeiro clique depois de um bloqueio. */
  private readonly unblock = () => {
    window.removeEventListener('pointerdown', this.unblock);
    void this.graph?.then((g) => g?.context.resume()).then(() => this.blocked.set(false));
  };

  constructor() {
    this.session.onVoiceFrame((frame) => this.receive(frame));

    // Quem parou de falar (ou saiu): o decodificador e a fila dele são descartados
    effect(() => {
      const owners = voiceOwners(this.session.voices());
      untracked(() => {
        for (const id of [...this.listeners.keys()]) if (!owners.has(id)) this.dropListener(id);
        // A visão do streamer não toca vozes (nem prepara o áudio)
        if (owners.size && this.available()) void this.ensureGraph();
      });
    });

    // Saiu da sala (ou caiu de vez): o microfone desliga
    effect(() => {
      if (!this.session.online()) untracked(() => this.stopMic(false));
    });

    // Ganho de cada voz: silenciada para mim = 0
    effect(() => {
      const owners = voiceOwners(this.session.voices());
      const muted = this.mutedForMe();
      const gain: Record<number, number> = {};
      for (const [id, userId] of owners) gain[id] = muted.has(userId) ? 0 : 1;
      void this.graph?.then((g) => g?.playback.port.postMessage({ gain }));
    });

    effect(() => {
      const volume = this.volume();
      void this.graph?.then((g) => g?.master.gain.setValueAtTime(volume, g.context.currentTime));
    });

    inject(DestroyRef).onDestroy(() => {
      this.session.onVoiceFrame(null);
      window.removeEventListener('pointerdown', this.unblock);
      this.stopMic(false);
      for (const id of [...this.listeners.keys()]) this.dropListener(id);
      void this.graph?.then((g) => g?.context.close());
      this.graph = null;
    });
  }

  // --- Controles -------------------------------------------------------------------------

  /** Liga ou desliga o microfone desta tela. */
  async toggleMic(): Promise<void> {
    if (this.mic()) {
      this.stopMic(true);
      return;
    }
    if (!this.available() || this.unsupported || this.starting()) return;
    this.starting.set(true);
    this.error.set('');
    try {
      await this.startMic();
    } catch (err) {
      this.stopMic(false);
      this.error.set(micErrorText(err instanceof DOMException ? err.name : ''));
      console.warn('Voz: não foi possível ligar o microfone.', err);
    } finally {
      this.starting.set(false);
    }
  }

  /** Silencia ou volta a ouvir uma conta, só nesta tela. */
  toggleMuted(userId: string): void {
    this.mutedForMe.update((set) => {
      const next = new Set(set);
      if (!next.delete(userId)) next.add(userId);
      return next;
    });
  }

  /** Volume das vozes nesta máquina (guardado neste navegador). */
  setVolume(value: number): void {
    const volume = clampVoiceVolume(value);
    this.volume.set(volume);
    writeStored(VOLUME_KEY, String(volume));
  }

  /** Lista os microfones (chamado ao abrir o menu). */
  async loadDevices(): Promise<void> {
    if (this.unsupported) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      this.devices.set(all.filter((d) => d.kind === 'audioinput' && d.deviceId));
    } catch {
      this.devices.set([]);
    }
  }

  /** Troca o microfone; com ele ligado, religa no novo. */
  async chooseDevice(deviceId: string): Promise<void> {
    this.deviceId.set(deviceId);
    writeStored(DEVICE_KEY, deviceId);
    if (!this.mic()) return;
    this.stopMic(false);
    await this.toggleMic();
  }

  // --- Falar ------------------------------------------------------------------------------

  private async startMic(): Promise<void> {
    // O contexto de áudio nasce ainda dentro do clique (o navegador só libera o som assim);
    // a permissão do microfone pode demorar o quanto a pessoa quiser
    const ready = this.ensureGraph();
    const device = this.deviceId();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(device && { deviceId: { ideal: device } }),
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    const graph = await ready;
    if (!graph) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error('Áudio indisponível');
    }
    const encoder = new AudioEncoder({
      output: (chunk) => this.send(chunk),
      error: (err) => {
        console.warn('Voz: erro no codificador.', err);
        this.stopMic(true);
      },
    });
    encoder.configure({
      codec: 'opus',
      sampleRate: VOICE_SAMPLE_RATE,
      numberOfChannels: 1,
      bitrate: VOICE_BITRATE,
      opus: { frameDuration: FRAME_US, usedtx: true },
    });
    const source = graph.context.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(graph.context, 'voice-capture', { numberOfOutputs: 1, outputChannelCount: [1] });
    node.port.onmessage = (event: MessageEvent<{ pcm: Float32Array<ArrayBuffer>; level: number }>) => this.encode(event.data.pcm, event.data.level);
    source.connect(node);
    // O nó não produz som, mas precisa estar ligado à saída para o navegador o processar
    node.connect(graph.context.destination);
    this.capture = { stream, source, node, encoder };
    this.sendSeq = 0;
    this.sendTimestamp = 0;
    this.mic.set(true);
    this.session.setMic(true);
    // Com a permissão dada, os nomes dos microfones aparecem no menu
    void this.loadDevices();
  }

  /** Quadro de 20 ms do microfone → Opus (e o nível, para o seu próprio anel de "falando"). */
  private encode(pcm: Float32Array<ArrayBuffer>, level: number): void {
    const capture = this.capture;
    if (!capture || capture.encoder.state !== 'configured') return;
    const data = new AudioData({
      format: 'f32-planar',
      sampleRate: VOICE_SAMPLE_RATE,
      numberOfFrames: pcm.length,
      numberOfChannels: 1,
      timestamp: this.sendTimestamp,
      data: pcm,
    });
    this.sendTimestamp += FRAME_US;
    capture.encoder.encode(data);
    data.close();
    this.ownSpeaking = nextSpeaking(this.ownSpeaking, level, performance.now());
    this.updateSpeaking();
  }

  private send(chunk: EncodedAudioChunk): void {
    const opus = new Uint8Array(chunk.byteLength);
    chunk.copyTo(opus);
    this.session.sendVoice(encodeClientFrame(this.sendSeq++, opus));
  }

  /** Desliga o microfone (a trilha para: o indicador do navegador apaga). `notify` = avisar a sala. */
  private stopMic(notify: boolean): void {
    const capture = this.capture;
    this.capture = null;
    if (capture) {
      capture.node.port.onmessage = null;
      capture.source.disconnect();
      capture.node.disconnect();
      capture.stream.getTracks().forEach((t) => t.stop());
      if (capture.encoder.state !== 'closed') capture.encoder.close();
    }
    if (this.mic() && notify) this.session.setMic(false);
    this.mic.set(false);
    this.ownSpeaking = QUIET;
    this.updateSpeaking();
  }

  // --- Ouvir -------------------------------------------------------------------------------

  /** Quadro de voz de outra pessoa: vai ao decodificador da voz dele. */
  private receive(bytes: Uint8Array): void {
    const frame = parseRelayFrame(bytes);
    if (!frame || !this.available() || !voiceOwners(this.session.voices()).has(frame.voiceId)) return;
    const listener = this.listenerOf(frame.voiceId);
    if (!listener) return;
    listener.decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: listener.timestamp, data: frame.opus }));
    listener.timestamp += FRAME_US;
  }

  private listenerOf(voiceId: number): Listener | null {
    const existing = this.listeners.get(voiceId);
    if (existing) return existing;
    if (this.unsupported) return null;
    const decoder = new AudioDecoder({
      output: (data) => this.play(voiceId, data),
      error: (err) => {
        console.warn('Voz: erro ao decodificar.', err);
        this.dropListener(voiceId);
      },
    });
    decoder.configure({ codec: 'opus', sampleRate: VOICE_SAMPLE_RATE, numberOfChannels: 1 });
    const listener = { decoder, timestamp: 0 };
    this.listeners.set(voiceId, listener);
    void this.ensureGraph();
    return listener;
  }

  /** Som decodificado → worklet de reprodução (com o áudio pronto; antes disso, é descartado). */
  private play(voiceId: number, data: AudioData): void {
    const pcm = new Float32Array(data.numberOfFrames);
    data.copyTo(pcm, { planeIndex: 0, format: 'f32-planar' });
    data.close();
    void this.graph?.then((g) => g?.playback.port.postMessage({ voiceId, pcm }, [pcm.buffer]));
  }

  private dropListener(voiceId: number): void {
    const listener = this.listeners.get(voiceId);
    this.listeners.delete(voiceId);
    if (listener && listener.decoder.state !== 'closed') listener.decoder.close();
    this.speakingStates.delete(voiceId);
    void this.graph?.then((g) => g?.playback.port.postMessage({ remove: voiceId }));
    this.updateSpeaking();
  }

  /** Níveis das vozes tocando (do worklet, ~12 por segundo) → quem está falando. */
  private onLevels(levels: Record<string, number>): void {
    const now = performance.now();
    for (const [id, level] of Object.entries(levels)) {
      const voiceId = Number(id);
      this.speakingStates.set(voiceId, nextSpeaking(this.speakingStates.get(voiceId) ?? QUIET, level, now));
    }
    this.updateSpeaking();
  }

  private updateSpeaking(): void {
    const owners = voiceOwners(untracked(() => this.session.voices()));
    const users = new Set<string>();
    for (const [voiceId, state] of this.speakingStates) {
      const userId = owners.get(voiceId);
      if (state.speaking && userId) users.add(userId);
    }
    const me = untracked(() => this.session.accountId());
    if (this.ownSpeaking.speaking && me) users.add(me);
    this.speaking.set(users);
  }

  // --- Áudio da página ------------------------------------------------------------------------

  /** Cria (uma vez) o contexto de áudio, carrega o worklet e liga a reprodução à saída. */
  private ensureGraph(): Promise<AudioGraph | null> {
    if (this.unsupported) return Promise.resolve(null);
    this.graph ??= this.createGraph().catch((err: unknown) => {
      console.warn('Voz: não foi possível preparar o áudio.', err);
      this.graph = null;
      return null;
    });
    return this.graph;
  }

  private async createGraph(): Promise<AudioGraph> {
    const context = new AudioContext({ sampleRate: VOICE_SAMPLE_RATE, latencyHint: 'interactive' });
    await context.audioWorklet.addModule(new URL('voice-worklet.js', document.baseURI).href);
    const playback = new AudioWorkletNode(context, 'voice-playback', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    const master = context.createGain();
    master.gain.value = untracked(() => this.volume());
    playback.connect(master).connect(context.destination);
    playback.port.onmessage = (event: MessageEvent<{ levels?: Record<string, number> }>) => {
      if (event.data.levels) this.onLevels(event.data.levels);
    };
    // Ganhos de quem já estava silenciado
    const muted = untracked(() => this.mutedForMe());
    const gain: Record<number, number> = {};
    for (const [id, userId] of voiceOwners(untracked(() => this.session.voices()))) gain[id] = muted.has(userId) ? 0 : 1;
    playback.port.postMessage({ gain });
    if (context.state === 'suspended') {
      await context.resume().catch(() => undefined);
      if ((context.state as AudioContextState) === 'suspended') {
        this.blocked.set(true);
        window.addEventListener('pointerdown', this.unblock);
      }
    }
    return { context, playback, master };
  }
}

// --- Auxiliares -------------------------------------------------------------------------------

function sameSet<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean {
  return a.size === b.size && [...a].every((v) => b.has(v));
}

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Sem armazenamento: vale só até sair da mesa
  }
}
