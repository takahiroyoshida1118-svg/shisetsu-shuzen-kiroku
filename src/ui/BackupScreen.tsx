// バックアップと復元の画面
import { useRef, useState } from 'preact/hooks';
import { db } from '../db';
import {
  backupFileName,
  createBackup,
  getLastBackupAt,
  markBackedUp,
  readBackup,
  restoreBackup,
  type ParsedBackup,
} from '../lib/backup';
import { useLive } from '../lib/hooks';
import { formatBytes, shareFile } from '../lib/share';
import { showToast } from './Toast';

const fmt = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function BackupScreen() {
  const info = useLive(async () => ({
    records: await db.records.count(),
    photos: await db.photos.count(),
    lastBackupAt: await getLastBackupAt(db),
  }));

  // ---- バックアップ ----
  const [made, setMade] = useState<{ blob: Blob; fileName: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function make() {
    setBusy(true);
    setError('');
    try {
      const now = new Date();
      const bytes = await createBackup(db, __APP_VERSION__, now.getTime());
      setMade({ blob: new Blob([bytes as BlobPart], { type: 'application/zip' }), fileName: backupFileName(now) });
    } catch (e) {
      setError(`バックアップを作成できませんでした：${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    if (!made) return;
    const res = await shareFile(made.blob, made.fileName, 'application/zip');
    if (res === 'cancelled') return;
    await markBackedUp(db);
    showToast(res === 'downloaded' ? 'バックアップをダウンロードしました' : 'バックアップを保存しました');
    setMade(null);
  }

  // ---- 復元 ----
  const fileRef = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParsedBackup | null>(null);
  const [restoreError, setRestoreError] = useState('');
  const [restoring, setRestoring] = useState(false);

  async function pick(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    setRestoreError('');
    setParsed(null);
    try {
      setParsed(readBackup(new Uint8Array(await f.arrayBuffer())));
    } catch (e) {
      setRestoreError((e as Error).message);
    }
  }

  async function restore() {
    if (!parsed || !info) return;
    const ok = confirm(
      `今のデータ（記録${info.records}件・写真${info.photos}枚）をすべて消して、` +
        `バックアップ（${fmt(parsed.data.exportedAt)}）の内容に置き換えます。\n\nこの操作は元に戻せません。よろしいですか？`,
    );
    if (!ok) return;
    setRestoring(true);
    try {
      await restoreBackup(db, parsed);
      setParsed(null);
      showToast('復元しました');
      location.replace('#/');
    } catch (e) {
      setRestoreError(`復元できませんでした（今のデータは変更されていません）：${(e as Error).message}`);
    } finally {
      setRestoring(false);
    }
  }

  if (!info) return <div class="card empty"><p>読み込み中…</p></div>;

  return (
    <>
      <section class="card">
        <h2>バックアップ</h2>
        <p class="muted">
          全データ（記録・写真・マスタ・設定）を1つのzipファイルにまとめます。
          「ファイル」アプリの iCloud Drive などに保存しておくと、機種変更やスマホの故障のときに復元できます。
        </p>
        <dl class="kv">
          <dt>データ</dt>
          <dd>記録{info.records}件・写真{info.photos}枚</dd>
          <dt>前回のバックアップ</dt>
          <dd>{info.lastBackupAt ? fmt(info.lastBackupAt) : <b class="attention-text">まだありません</b>}</dd>
        </dl>
        {error && <p class="field-error">⚠ {error}</p>}
        {!made ? (
          <button type="button" class="btn btn-block" disabled={busy} onClick={make}>
            {busy ? '作成中…' : '① バックアップを作成'}
          </button>
        ) : (
          <div class="form-actions" style="margin:0">
            <div class="banner banner-info">
              <span>✓ 作成しました：{made.fileName}（{formatBytes(made.blob.size)}）</span>
            </div>
            <button type="button" class="btn btn-block btn-share" onClick={share}>
              ② 共有・保存する
            </button>
            <p class="muted center">おすすめ：「"ファイル"に保存」→「iCloud Drive」</p>
          </div>
        )}
      </section>

      <section class="card">
        <h2>復元</h2>
        <p class="muted">バックアップのzipファイルを選ぶと、その時点のデータに戻します。</p>
        <p class="warn-text">⚠ 今このアプリに入っているデータは、すべて置き換わります。</p>
        <button type="button" class="btn btn-block btn-outline" disabled={restoring} onClick={() => fileRef.current?.click()}>
          バックアップファイルを選ぶ
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".zip,application/zip"
          hidden
          onChange={(e) => {
            void pick(e.currentTarget.files);
            e.currentTarget.value = '';
          }}
        />
        {restoreError && <p class="field-error" role="alert">⚠ {restoreError}</p>}
        {parsed && (
          <div class="restore-preview">
            <dl class="kv">
              <dt>作成日時</dt>
              <dd>{fmt(parsed.data.exportedAt)}</dd>
              <dt>内容</dt>
              <dd>
                記録{parsed.data.records.length}件・写真{parsed.data.photos.length}枚・学校{parsed.data.schools.length}校
              </dd>
            </dl>
            <button type="button" class="btn btn-block btn-danger" disabled={restoring} onClick={restore}>
              {restoring ? '復元中…' : 'この内容で復元する'}
            </button>
          </div>
        )}
      </section>
    </>
  );
}
