import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ServerAccountService } from '../../core/services/server-account.service';
import { HostPanel } from './host-panel/host-panel';
import { OnlineTables } from './online-tables/online-tables';

/** Página "Minhas mesas": abrir a mesa para os jogadores (dono) e as mesas da conta, no servidor. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-tables',
  imports: [OnlineTables, HostPanel],
  templateUrl: './tables.html',
})
export class Tables {
  readonly account = inject(ServerAccountService);
}
