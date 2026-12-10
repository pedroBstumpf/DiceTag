import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runDriveBackup, type DriveBackupReport } from '../../src/ops/drive-backup';
import { backupKey, databasePath, home, libraryDir, tableFilesDir } from './app-env';

/**
 * Backup automático para o `npm run mesa` (e `npm run backup-drive`).
 *
 * Destino: `ZEHENIA_BACKUP_DIR`, ou a pasta `backups` dentro da pasta do app (Documentos\Cronicas de
 * Zehenia), fora do repositório: nunca vai para o git. O Google Drive ficou de lado por decisão do
 * dono do projeto (2026-12-07); o formato continua o mesmo (`src/ops/drive-backup.ts`), então basta
 * apontar `ZEHENIA_BACKUP_DIR` para uma pasta sincronizada para voltar a mandar à nuvem.
 * Roda neste processo (o servidor isolado não grava fora da pasta do app nem conhece a chave).
 * Erros viram aviso no terminal: a mesa nunca cai por causa do backup.
 */

const FOLDER = 'backups';
/** Intervalo entre backups completos com a mesa aberta. */
export const BACKUP_EVERY_MS = 60 * 60 * 1000;

/** Pasta do backup: `ZEHENIA_BACKUP_DIR` ou `<pasta do app>\backups`. */
export function backupTarget(): string {
  const custom = process.env['ZEHENIA_BACKUP_DIR'];
  return custom ? resolve(custom) : join(home, FOLDER);
}

/** Faz um backup agora (completo, ou só o banco) e devolve o relatório. */
export async function backupNow(target: string, databaseOnly = false): Promise<DriveBackupReport> {
  const key = backupKey();
  const db = new DatabaseSync(databasePath, { readOnly: true });
  try {
    return await runDriveBackup({ db, filesDir: tableFilesDir, libraryDir, target, key, databaseOnly });
  } finally {
    db.close();
  }
}

/** Uma linha para o terminal. */
export function describeBackup(report: DriveBackupReport, databaseOnly = false): string {
  const database = report.check.ok ? 'banco ok' : `banco com problemas (${report.check.problems.join('; ')})`;
  if (databaseOnly) return `Backup: ${database}.`;
  const { copied, removed } = report.library;
  return `Backup: ${database} · ${report.filesAdded} arquivo(s) da mesa novo(s) · biblioteca +${copied} −${removed}.`;
}

/** Backups da sessão: ao iniciar, a cada hora e (só o banco) ao fechar. Um de cada vez. */
export class DriveBackups {
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;

  constructor(private readonly target: string) {}

  start(): void {
    console.log(`  Backup em: ${this.target}`);
    console.log('  Fica no mesmo disco: de vez em quando, copie a pasta do app inteira (com o segredos.env) para um pendrive.\n');
    this.run(false);
    this.timer = setInterval(() => this.run(false), BACKUP_EVERY_MS);
    this.timer.unref();
  }

  /** Ao fechar a mesa: só o banco, rápido, com prazo (o Windows encerra a janela em poucos segundos). */
  async finish(deadlineMs = 4000): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    const last = backupNow(this.target, true).then(
      (report) => console.log(`  ${describeBackup(report, true)}`),
      (err: unknown) => console.error(`  Backup falhou: ${err instanceof Error ? err.message : err}`),
    );
    await Promise.race([last, new Promise((done) => setTimeout(done, deadlineMs))]);
  }

  private run(databaseOnly: boolean): void {
    if (this.running) return;
    this.running = backupNow(this.target, databaseOnly)
      .then(
        (report) => console.log(`  ${describeBackup(report, databaseOnly)}`),
        (err: unknown) => console.error(`  Backup falhou: ${err instanceof Error ? err.message : err}`),
      )
      .finally(() => {
        this.running = null;
      });
  }
}
