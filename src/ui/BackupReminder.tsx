// 「バックアップしてください」のお知らせ（一覧画面の上に出す）
import { db } from '../db';
import { useSettings } from '../data/settings';
import { backupReminder, getLastBackupAt } from '../lib/backup';
import { navigate, useLive } from '../lib/hooks';

export function BackupReminder() {
  const settings = useSettings();
  const info = useLive(async () => ({ last: await getLastBackupAt(db), count: await db.records.count() }));
  if (!settings || !info) return null;
  const r = backupReminder(info.last, info.count, settings.backupReminderDays);
  if (!r.show) return null;
  return (
    <div class="banner banner-backup" role="status">
      <span>
        💾 {r.days == null ? 'まだバックアップしていません。' : `最後のバックアップから${r.days}日たちました。`}
        <br />
        スマホの故障や機種変更に備えて、保存しておきましょう。
      </span>
      <button type="button" class="btn btn-small" onClick={() => navigate('/settings/backup')}>
        今すぐ
      </button>
    </div>
  );
}
