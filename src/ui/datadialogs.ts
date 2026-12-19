import { backupReminderDue } from '../analysis/summary';
import type { ImportedGame } from '../core/pgn';
import { PgnError, importPgn } from '../core/pgn';
import type { Color } from '../core/types';
import { applySettings, currentLanguage, currentSettings, t } from '../i18n';
import { BackupError, createBackup, parseBackup, restoreBackup } from '../storage/backup';
import type { Repository } from '../storage/types';
import { downloadFile, el, openModal, readFileText } from './modal';

export interface ImportDialogOptions {
  defaultColor: Color;
  onImport(imported: ImportedGame, playerColor: Color): void;
}

function field(label: string, control: HTMLElement): HTMLLabelElement {
  const wrap = el('label', 'field');
  wrap.append(el('span', undefined, label), control);
  return wrap;
}

/** Import a game from a .pgn file or pasted text. */
export function openImportDialog(options: ImportDialogOptions): void {
  const modal = openModal(t('import.title'));
  const file = el('input');
  file.type = 'file';
  file.accept = '.pgn,.txt,text/plain,application/x-chess-pgn';
  file.id = 'import-file';
  const text = el('textarea');
  text.id = 'import-text';
  text.rows = 8;
  text.spellcheck = false;
  const color = el('select');
  color.id = 'import-color';
  for (const c of ['white', 'black'] as const) {
    const option = el('option', undefined, t(`setup.${c}`));
    option.value = c;
    color.append(option);
  }
  color.value = options.defaultColor;
  const error = el('p', 'error');
  error.setAttribute('role', 'alert');
  const load = el('button', undefined, t('import.load'));
  load.type = 'button';
  load.id = 'import-load';

  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    if (chosen) void readFileText(chosen).then((content) => (text.value = content));
  });
  load.addEventListener('click', () => {
    try {
      const imported = importPgn(text.value);
      modal.close();
      options.onImport(imported, color.value === 'black' ? 'black' : 'white');
    } catch (e) {
      if (!(e instanceof PgnError)) throw e;
      error.textContent = t(`import.error.${e.code}`, { detail: e.message });
    }
  });

  modal.body.append(
    el('p', undefined, t('import.help')),
    field(t('import.file'), file),
    field(t('import.text'), text),
    field(t('import.color'), color),
    error,
    load,
  );
}

export interface BackupDialogOptions {
  repo: Repository;
  /** False when IndexedDB was unavailable and games only live in memory. */
  persistent: boolean;
  /** Called after a successful export or restore so the app can refresh its reminder. */
  onChange(): void;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString(currentLanguage());
}

export function openBackupDialog(options: BackupDialogOptions): void {
  const { repo } = options;
  const modal = openModal(t('backup.title'));
  const info = el('p', 'backup-info');
  const message = el('p', 'backup-message');
  message.setAttribute('role', 'status');

  const renderInfo = async (): Promise<void> => {
    const [profile, games] = await Promise.all([repo.getProfile(), repo.listGames()]);
    info.textContent = [
      t('backup.stored', { count: games.length }),
      profile.lastBackup
        ? t('backup.last', { date: formatDate(profile.lastBackup) })
        : t('backup.never'),
    ].join(' ');
  };

  const exportButton = el('button', undefined, t('backup.export'));
  exportButton.type = 'button';
  exportButton.id = 'backup-export';
  exportButton.addEventListener('click', () => {
    void (async () => {
      const backup = await createBackup(repo, currentSettings());
      const day = backup.exportedAt.slice(0, 10);
      downloadFile(`chess-vui-backup-${day}.json`, JSON.stringify(backup), 'application/json');
      await repo.saveProfile({ ...(await repo.getProfile()), lastBackup: backup.exportedAt });
      message.textContent = '';
      await renderInfo();
      options.onChange();
    })();
  });

  const restoreInput = el('input');
  restoreInput.type = 'file';
  restoreInput.accept = '.json,application/json';
  restoreInput.id = 'backup-restore';
  restoreInput.addEventListener('change', () => {
    const chosen = restoreInput.files?.[0];
    if (!chosen) return;
    void (async () => {
      try {
        const backup = parseBackup(await readFileText(chosen));
        const count = await restoreBackup(repo, backup);
        applySettings(backup.settings);
        message.className = 'backup-message';
        message.textContent = t('backup.restored', { count });
        await renderInfo();
        options.onChange();
      } catch (e) {
        if (!(e instanceof BackupError)) throw e;
        message.className = 'backup-message error';
        message.textContent = t(`backup.error.${e.code}`);
      }
    })();
  });

  modal.body.append(
    el('p', undefined, t('backup.warning')),
    ...(options.persistent ? [] : [el('p', 'error', t('backup.notPersistent'))]),
    info,
    exportButton,
    field(t('backup.restore'), restoreInput),
    message,
  );
  void renderInfo();
}

/** True when the toolbar should show the "back up your data" reminder. */
export async function reminderDue(repo: Repository, now = new Date()): Promise<boolean> {
  const [profile, games] = await Promise.all([repo.getProfile(), repo.listGames()]);
  return backupReminderDue(profile.lastBackup, games.length, now);
}
