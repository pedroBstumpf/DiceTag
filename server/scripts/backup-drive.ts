import { home } from './lib/app-env';
import { backupNow, backupTarget, describeBackup } from './lib/drive-backup';

/**
 * `npm run backup-drive`: faz agora o backup da pasta do app (o mesmo que o `npm run mesa` faz ao
 * abrir, a cada hora e ao fechar). Destino: `ZEHENIA_BACKUP_DIR` ou `<pasta do app>\backups`
 * (o nome do comando ficou da época do Google Drive). Pode rodar com a mesa aberta.
 */
const target = backupTarget();
console.log(`Pasta do app: ${home}\nBackup em:    ${target}\n`);
const report = await backupNow(target);
console.log(describeBackup(report));
if (!report.check.ok) process.exitCode = 1;
