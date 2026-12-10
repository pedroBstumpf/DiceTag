import { DestroyRef, Injectable, effect, inject, untracked } from '@angular/core';
import { DEFAULT_SOUND_VOLUME, TableEntry } from '../../../core/models/table-session.model';
import { SoundMixerService } from './sound-mixer.service';
import { TableSessionService } from './table-session.service';

/** Som de área carregado: o áudio, a URL temporária e o volume atual/alvo (para deslizar). */
interface AmbientTrack {
  audio: HTMLAudioElement;
  url: string;
  current: number;
  target: number;
}

/** Tempo para o volume ir de 0 ao máximo (ms): o som entra e sai suave quando o token anda. */
const RAMP_MS = 300;

/**
 * Som ambiente: toca, nesta máquina, os sons das áreas desenhadas no mapa, cada um no volume que
 * vem de `session.ambientVolumes` (posição dos tokens de quem ouve × volume da faixa × volume
 * mestre × volume local).
 *
 * - Um `HTMLAudioElement` por som usado em áreas, separado da faixa do mixer: o mesmo som pode
 *   tocar na aba Sons e numa área sem um interferir no outro. Sempre em repetição.
 * - Não passa pelo servidor nem pela lista `playing`: cada máquina ouve pelos próprios tokens.
 * - O volume desliza até o valor novo (`RAMP_MS`); chegando a zero, a faixa pausa.
 * - A visão do streamer é muda (o áudio da transmissão sai da aba do mestre), como no mixer.
 * - Aba escondida: as faixas ficam mudas (`mixer.audible`, a mesma regra da música).
 *
 * Fornecido na página da mesa: ao sair dela, tudo para e a memória dos arquivos é liberada.
 */
@Injectable()
export class AmbientSoundService {
  private readonly session = inject(TableSessionService);
  private readonly mixer = inject(SoundMixerService);

  // --- Estado --------------------------------------------------------------
  private readonly tracks = new Map<string, AmbientTrack>();
  /** Arquivos sendo carregados (um só por som, mesmo com o token andando). */
  private readonly loading = new Set<string>();
  private frame = 0;
  private lastFrame = 0;
  private destroyed = false;
  /** O navegador bloqueou o som até o primeiro clique: o clique seguinte retoma. */
  private readonly unblock = () => {
    window.removeEventListener('pointerdown', this.unblock);
    for (const track of this.tracks.values()) if (track.target > 0) void this.play(track);
  };

  constructor() {
    // Volumes novos (token andou, som mudou, volume mexido): ajusta os alvos e carrega o que faltar
    effect(() => {
      const volumes = this.session.spectator() ? new Map<string, number>() : this.session.ambientVolumes();
      const master = this.session.soundMaster() * this.mixer.localVolume();
      const entries = this.session.entryById();
      untracked(() => this.follow(volumes, master, entries));
    });

    // Aba escondida: emudece; de volta, tira o mudo e a rampa retoma as faixas que o navegador pausou
    effect(() => {
      const muted = !this.mixer.audible();
      untracked(() => {
        for (const track of this.tracks.values()) track.audio.muted = muted;
        if (!muted) this.startRamp();
      });
    });

    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      cancelAnimationFrame(this.frame);
      window.removeEventListener('pointerdown', this.unblock);
      [...this.tracks.keys()].forEach((id) => this.release(id));
    });
  }

  // --- Volumes -------------------------------------------------------------

  /** Define o alvo de cada faixa e começa a carregar os sons que passaram a ser ouvidos. */
  private follow(volumes: ReadonlyMap<string, number>, master: number, entries: ReadonlyMap<string, TableEntry>): void {
    for (const [id, track] of this.tracks) {
      const entry = entries.get(id);
      if (!entry) this.release(id);
      else track.target = targetOf(volumes.get(id) ?? 0, entry, master);
    }
    for (const id of volumes.keys()) {
      const entry = entries.get(id);
      if (entry?.blobId && !this.tracks.has(id) && !this.loading.has(id)) void this.load(entry);
    }
    this.startRamp();
  }

  /** Alvo atual de um som, lido dos signals (usado quando o arquivo termina de carregar). */
  private currentTarget(id: string): number {
    if (this.session.spectator()) return 0;
    const entry = this.session.entryById().get(id);
    const master = this.session.soundMaster() * this.mixer.localVolume();
    return entry ? targetOf(this.session.ambientVolumes().get(id) ?? 0, entry, master) : 0;
  }

  /** Desliza os volumes até os alvos, um passo por quadro; para quando todos chegam. */
  private startRamp(): void {
    if (this.frame) return;
    this.lastFrame = performance.now();
    this.frame = requestAnimationFrame((t) => this.ramp(t));
  }

  private ramp(now: number): void {
    const step = Math.max(0, now - this.lastFrame) / RAMP_MS;
    this.lastFrame = now;
    let moving = false;
    for (const track of this.tracks.values()) {
      if (track.target > 0 && track.audio.paused) void this.play(track);
      const diff = track.target - track.current;
      track.current = Math.abs(diff) <= step ? track.target : track.current + Math.sign(diff) * step;
      track.audio.volume = Math.min(1, Math.max(0, track.current));
      if (track.current !== track.target) moving = true;
      else if (track.current === 0 && !track.audio.paused) track.audio.pause();
    }
    this.frame = moving ? requestAnimationFrame((t) => this.ramp(t)) : 0;
  }

  // --- Faixas --------------------------------------------------------------

  /** Carrega o arquivo do som e cria o áudio (começa mudo; a rampa sobe o volume). */
  private async load(entry: TableEntry): Promise<void> {
    if (!entry.blobId) return;
    this.loading.add(entry.id);
    try {
      const blob = await this.session.getBlob(entry.blobId);
      // A página pode ter fechado ou o som ter sido excluído enquanto o arquivo carregava
      if (!blob || this.destroyed || this.tracks.has(entry.id) || !this.session.entryById().has(entry.id)) return;
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.loop = true;
      audio.volume = 0;
      audio.muted = !this.mixer.audible();
      this.tracks.set(entry.id, { audio, url, current: 0, target: this.currentTarget(entry.id) });
      this.startRamp();
    } finally {
      this.loading.delete(entry.id);
    }
  }

  private async play(track: AmbientTrack): Promise<void> {
    await track.audio.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'NotAllowedError') window.addEventListener('pointerdown', this.unblock);
    });
  }

  /** Para a faixa e libera a memória do arquivo. */
  private release(id: string): void {
    const track = this.tracks.get(id);
    if (!track) return;
    track.audio.pause();
    track.audio.removeAttribute('src');
    URL.revokeObjectURL(track.url);
    this.tracks.delete(id);
  }
}

/** Volume final de um som de área: ganho pela posição × volume da faixa × mestre × local. */
function targetOf(gain: number, entry: TableEntry, master: number): number {
  return gain * (entry.volume ?? DEFAULT_SOUND_VOLUME) * master;
}
