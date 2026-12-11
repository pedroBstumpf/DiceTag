import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TableSessionService } from '../../services/table-session.service';
import { SYSTEM_COMPONENTS_ICON, SystemComponentDef, SystemComponentId, systemComponentsFor } from '../../utils/system-components';

/**
 * Submenu "Componentes de Sistema", ao lado da barra de ferramentas: as ferramentas próprias de cada
 * sistema de regras (hoje, as do Sistema Próprio: Habilidades da mesa, Rótulos de Cena e Nova Barra
 * de Desafio), agrupadas pelo nome do sistema. Escolher um componente avisa a barra (`picked`), que
 * faz a ação dele e fecha o submenu.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-system-components-menu',
  imports: [MatIconModule],
  host: { class: 'glass block w-64 rounded-xl p-3 shadow-xl shadow-black/40' },
  template: `
    <header class="mb-2 flex items-center gap-2">
      <mat-icon class="!size-5 !text-[20px] text-astral-300">{{ icon }}</mat-icon>
      <h4 class="flex-1 font-display text-sm tracking-wide text-star-300">Componentes de Sistema</h4>
      <button type="button" class="grid size-7 place-items-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Fechar" (click)="closed.emit()">
        <mat-icon class="!text-[18px]">close</mat-icon>
      </button>
    </header>

    @for (system of systems(); track system.id) {
      <section class="mt-1 first-of-type:mt-0">
        <p class="inscription mb-1 px-1 text-[10px] text-slate-500">{{ system.name }}</p>
        <div class="flex flex-col gap-0.5">
          @for (component of system.components; track component.id) {
            <button
              type="button"
              class="flex h-9 items-center gap-2.5 rounded-lg px-2 text-left text-sm text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:text-slate-600 disabled:hover:bg-transparent"
              [disabled]="isDisabled(component)"
              (click)="picked.emit(component.id)"
            >
              <mat-icon class="!text-[20px]">{{ component.icon }}</mat-icon>
              <span class="min-w-0 flex-1 truncate">{{ component.label }}</span>
              @if (component.id === 'scene-tags' && session.sceneTags().length) {
                <span class="grid size-5 place-items-center rounded-full bg-ink-950 text-[10px] font-bold text-astral-300 ring-1 ring-astral-500">
                  {{ session.sceneTags().length }}
                </span>
              }
            </button>
          }
        </div>
      </section>
    }
  `,
})
export class SystemComponentsMenu {
  readonly session = inject(TableSessionService);

  /** Componente escolhido (a barra faz a ação dele). */
  readonly picked = output<SystemComponentId>();
  readonly closed = output();

  protected readonly icon = SYSTEM_COMPONENTS_ICON;
  /** Os sistemas com os componentes do papel atual. */
  readonly systems = computed(() => systemComponentsFor(this.session.role()));

  /** Componente que precisa de cena aberta fica desativado sem ela. */
  isDisabled(component: SystemComponentDef): boolean {
    return !!component.needsScene && !this.session.activeScene();
  }
}
