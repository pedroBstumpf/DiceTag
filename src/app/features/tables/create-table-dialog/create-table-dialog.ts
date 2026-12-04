import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { GAME_SYSTEMS, TABLE_ACCENTS } from '../../../core/models/game-table.model';
import { OnlineTable, OnlineTablesService } from '../../../core/services/online-tables.service';
import { ServerWorldsService } from '../../../core/services/server-worlds.service';

/**
 * Diálogo de criação de mesa (no servidor; só o dono do app cria).
 * Fecha retornando a mesa criada (ou undefined se cancelado).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-create-table-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatAutocompleteModule,
    MatButtonModule,
    MatIconModule,
  ],
  templateUrl: './create-table-dialog.html',
})
export class CreateTableDialog {
  private readonly tables = inject(OnlineTablesService);
  readonly worlds = inject(ServerWorldsService);
  private readonly dialogRef = inject(MatDialogRef<CreateTableDialog, OnlineTable>);

  readonly systems = GAME_SYSTEMS;
  readonly accents = TABLE_ACCENTS;
  readonly saving = signal(false);
  /** Motivo de a mesa não ter sido criada (servidor fora do ar, limite…). */
  readonly error = signal('');

  // --- Formulário ----------------------------------------------------------
  readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(60)]],
    system: ['D&D 5e', Validators.required],
    description: ['', Validators.maxLength(400)],
    maxPlayers: [5, [Validators.required, Validators.min(1), Validators.max(20)]],
    accent: [TABLE_ACCENTS[0] as string],
    // Mundo onde a mesa se passa (começa no último aberto no Worldbuild; vazio = o primeiro, regra do servidor)
    worldId: [this.worlds.preferred() ?? ''],
  });

  constructor() {
    // A lista de mundos pode ainda não ter chegado: escolhe o preferido quando chegar
    void this.worlds.ensure().then(() => {
      if (!this.form.controls.worldId.value) this.form.controls.worldId.setValue(this.worlds.preferred() ?? '');
    });
  }

  /** Abre o diálogo de criação. */
  static open(dialog: MatDialog) {
    return dialog.open<CreateTableDialog, void, OnlineTable>(CreateTableDialog, {
      width: '520px',
      maxWidth: '94vw',
    });
  }

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set('');
    const { worldId, ...data } = this.form.getRawValue();
    try {
      const table = await this.tables.create({ ...data, ...(worldId && { worldId }) });
      this.dialogRef.close(table);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Não foi possível criar a mesa.');
      this.saving.set(false);
    }
  }
}
