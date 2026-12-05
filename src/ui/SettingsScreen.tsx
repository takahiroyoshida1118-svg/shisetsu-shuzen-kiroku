// 設定画面：日数の設定・マスタ設定への入口・データの保存状態
import { useEffect, useState } from 'preact/hooks';
import { db } from '../db';
import { MASTER_LABELS, type MasterKind } from '../data/masterEdit';
import { setSetting, useSettings, type AppSettings } from '../data/settings';
import { navigate, useLive } from '../lib/hooks';
import { getStorageStatus, isStandalone, requestPersistentStorage, type StorageStatus } from '../lib/storage';
import { getLastBackupAt } from '../lib/backup';
import { showToast } from './Toast';

const fmtDate = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function SettingsScreen() {
  const settings = useSettings();
  const [status, setStatus] = useState<StorageStatus | null>(null);
  const refresh = () => getStorageStatus().then(setStatus);
  useEffect(() => void refresh(), []);

  const counts = useLive(async () => ({
    schools: await db.schools.count(),
    staff: await db.staff.count(),
    categories: await db.categories.count(),
    vendors: await db.vendors.count(),
    records: await db.records.count(),
    lastBackupAt: await getLastBackupAt(db),
  }));

  return (
    <>
      <section class="card">
        <h2>バックアップと復元</h2>
        <p class="muted">
          前回のバックアップ：{counts?.lastBackupAt ? fmtDate(counts.lastBackupAt) : 'まだありません'}
        </p>
        <button type="button" class="btn btn-block" onClick={() => navigate('/settings/backup')}>
          💾 バックアップと復元
        </button>
      </section>

      <section class="card">
        <h2>表示の設定</h2>
        {settings && (
          <>
            <DaysSetting
              label="未完了を強調するまでの日数"
              hint="発生からこの日数以上たっても「完了」になっていない案件を、一覧で黄色く表示します。"
              settingKey="overdueDays"
              value={settings.overdueDays}
            />
            <DaysSetting
              label="バックアップのお知らせまでの日数"
              hint="最後にバックアップしてからこの日数がたつと、一覧画面にお知らせを出します。"
              settingKey="backupReminderDays"
              value={settings.backupReminderDays}
            />
          </>
        )}
      </section>

      <section class="card">
        <h2>マスタ設定</h2>
        <p class="muted">入力時の選択肢を追加・編集・並べ替えできます。</p>
        <div class="menu-list">
          {(['schools', 'staff', 'categories', 'vendors'] as MasterKind[]).map((k) => (
            <button type="button" key={k} class="menu-item" onClick={() => navigate(`/settings/${k}`)}>
              <span>
                {k === 'schools' ? '学校・校舎' : MASTER_LABELS[k]}
                {counts && <span class="muted">　{counts[k as 'schools']}件</span>}
              </span>
              <span aria-hidden="true">›</span>
            </button>
          ))}
        </div>
      </section>

      <section class="card">
        <h2>データの保存状態</h2>
        <dl class="kv">
          <dt>記録の件数</dt>
          <dd>{counts ? `${counts.records}件` : '—'}</dd>
          <dt>起動方法</dt>
          <dd>{isStandalone() ? 'ホーム画面のアプリ ✓' : 'ブラウザ（ホーム画面への追加をおすすめします）'}</dd>
          <dt>永続ストレージ</dt>
          <dd>
            {status?.persisted === true
              ? '有効 ✓（自動で消されにくい状態）'
              : status?.persisted === false
                ? '未許可'
                : '確認できません'}
          </dd>
          <dt>使用容量</dt>
          <dd>{status?.usageMB != null ? `${status.usageMB} MB` : '—'}</dd>
        </dl>
        {status?.persisted === false && (
          <button class="btn" onClick={async () => { await requestPersistentStorage(); await refresh(); }}>
            永続ストレージを要求する
          </button>
        )}
      </section>

      <p class="muted center">施設修繕記録 v{__APP_VERSION__}</p>
    </>
  );
}

/** 日数の入力欄（入力し終えたときに保存） */
function DaysSetting(props: { label: string; hint: string; settingKey: keyof AppSettings; value: number }) {
  const [text, setText] = useState(String(props.value));
  const [error, setError] = useState('');
  useEffect(() => setText(String(props.value)), [props.value]);

  async function save() {
    const s = text.normalize('NFKC').trim();
    const n = Number(s);
    if (!/^\d+$/.test(s) || n < 1 || n > 365) {
      setError('1〜365 の数字で入力してください');
      return;
    }
    setError('');
    if (n !== props.value) {
      await setSetting(props.settingKey, n);
      showToast(`${props.label}を${n}日にしました`);
    }
  }

  return (
    <div class={`field ${error ? 'has-error' : ''}`}>
      <label>
        <span class="field-label">{props.label}</span>
        <div class="row">
          <input
            type="text"
            inputMode="numeric"
            value={text}
            style="max-width:120px"
            onInput={(e) => setText(e.currentTarget.value)}
            onBlur={save}
            onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
          />
          <span>日</span>
        </div>
      </label>
      {error ? <p class="field-error">⚠ {error}</p> : <p class="field-hint">{props.hint}</p>}
    </div>
  );
}
