import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { METERS_PER_SQUARE, SoundZone, TableEntry } from '../../../../core/models/table-session.model';
import { TableSessionService } from '../../services/table-session.service';

/** Grupo de sons no seletor: a pasta (caminho completo) e os sons dela. */
interface SoundGroup {
  label: string;
  sounds: TableEntry[];
}

/**
 * Submenu da ferramenta Som ambiente (ao lado da barra de ferramentas, só o mestre):
 * escolhe o som das próximas áreas e, com uma área selecionada no mapa, troca o som dela
 * ou a exclui. Os sons aparecem agrupados pelas pastas da aba Sons.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sound-zone-menu',
  imports: [MatIconModule],
  host: { class: 'glass block w-64 rounded-xl p-2 shadow-xl shadow-black/40' },
  template: `
    <h4 class="px-2 pb-2 pt-1 font-display text-sm tracking-wide text-star-300">Som ambiente</h4>

    @if (groups().length) {
      <!-- Som das próximas áreas -->
      <label class="mb-2 block px-2">
        <span class="mb-1 block text-[11px] font-semibold uppercase tracking-widest text-slate-500">Som da nova área</span>
        <select
          class="w-full rounded-md bg-ink-950 px-2 py-1.5 text-sm text-slate-100 outline-none ring-1 ring-white/10 focus:ring-astral-400/60"
          [value]="session.soundZoneEntryId()"
          (change)="session.soundZoneChoice.set(choice.value)"
          #choice
        >
          @for (group of groups(); track group.label) {
            <optgroup [label]="group.label">
              @for (sound of group.sounds; track sound.id) {
                <option [value]="sound.id" [selected]="sound.id === session.soundZoneEntryId()">{{ sound.name }}</option>
              }
            </optgroup>
          }
        </select>
      </label>

      <!-- Área selecionada no mapa -->
      @if (selected(); as zone) {
        <div class="mt-1 rounded-lg bg-ink-950/60 p-2 ring-1 ring-astral-400/30">
          <div class="mb-1.5 flex items-center justify-between">
            <span class="text-[11px] font-semibold uppercase tracking-widest text-astral-300">Área selecionada</span>
            <span class="font-mono text-[11px] text-slate-400">raio {{ radiusText(zone) }}</span>
          </div>
          <select
            class="mb-2 w-full rounded-md bg-ink-950 px-2 py-1.5 text-sm text-slate-100 outline-none ring-1 ring-white/10 focus:ring-astral-400/60"
            aria-label="Som da área selecionada"
            (change)="setZoneSound(zone, zoneChoice.value)"
            #zoneChoice
          >
            @for (group of groups(); track group.label) {
              <optgroup [label]="group.label">
                @for (sound of group.sounds; track sound.id) {
                  <option [value]="sound.id" [selected]="sound.id === zone.entryId">{{ sound.name }}</option>
                }
              </optgroup>
            }
          </select>
          <button
            type="button"
            class="flex w-full items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold text-red-300 transition-colors hover:bg-red-500/15"
            (click)="session.removeSoundZone(zone.id)"
          >
            <mat-icon class="!size-4 !text-[16px]">delete</mat-icon>
            Excluir área (Delete)
          </button>
        </div>
      }

      <p class="px-2 pt-2 text-xs leading-relaxed text-slate-400">
        Arraste do centro para desenhar a área. Quem tiver o token dentro dela ouve o som, mais alto perto do centro. Clique numa
        área para mover; a alça da borda muda o raio. Você ouve pelo token selecionado.
      </p>
    } @else {
      <p class="px-2 pb-1 text-xs leading-relaxed text-slate-400">Envie um som na aba Sons para desenhar áreas de som ambiente.</p>
    }
  `,
})
export class SoundZoneMenu {
  readonly session = inject(TableSessionService);

  /** Área selecionada, se ainda existir na camada em foco. */
  readonly selected = computed(() => this.session.soundZones().find((z) => z.id === this.session.selectedSoundZoneId()) ?? null);

  /** Sons agrupados pela pasta da aba Sons ("Combate › Chuva"); os sem pasta primeiro. */
  readonly groups = computed<SoundGroup[]>(() => {
    const folders = new Map(this.session.soundFolders().map((f) => [f.id, f]));
    const pathOf = (id: string | undefined): string => {
      const names: string[] = [];
      const seen = new Set<string>();
      for (let f = id ? folders.get(id) : undefined; f && !seen.has(f.id); f = f.parentId ? folders.get(f.parentId) : undefined) {
        seen.add(f.id);
        names.unshift(f.name);
      }
      return names.join(' › ');
    };
    const groups = new Map<string, TableEntry[]>();
    for (const sound of this.session.entries().filter((e) => e.kind === 'sound')) {
      const label = pathOf(sound.folderId) || 'Sem pasta';
      groups.set(label, [...(groups.get(label) ?? []), sound]);
    }
    const byName = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { numeric: true });
    return [...groups.entries()]
      .sort(([a], [b]) => (a === 'Sem pasta' ? -1 : b === 'Sem pasta' ? 1 : byName(a, b)))
      .map(([label, sounds]) => ({ label, sounds: sounds.sort((x, y) => byName(x.name, y.name)) }));
  });

  setZoneSound(zone: SoundZone, entryId: string): void {
    if (entryId !== zone.entryId) this.session.updateSoundZone({ ...zone, entryId });
  }

  /** Raio em metros (pela grade da cena). */
  radiusText(zone: SoundZone): string {
    const grid = this.session.activeScene()?.gridSize ?? 70;
    return `${((zone.r / grid) * METERS_PER_SQUARE).toFixed(1)} m`;
  }
}
