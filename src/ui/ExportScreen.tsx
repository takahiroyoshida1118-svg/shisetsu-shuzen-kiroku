// Excel出力画面：一覧の絞り込み結果を Excel にして共有メニューに渡す
import { useMemo, useState } from 'preact/hooks';
import { db, type Photo } from '../db';
import { applyFilter, loadSavedFilter } from '../data/filter';
import { useMasters } from '../data/masters';
import { describeFilter } from '../data/summary';
import { navigate, useLive } from '../lib/hooks';
import { formatBytes, shareFile } from '../lib/share';
import { showToast } from './Toast';

interface Made {
  blob: Blob;
  fileName: string;
  count: number;
}

export function ExportScreen() {
  const masters = useMasters();
  const records = useLive(() => db.records.toArray());
  const filter = useMemo(loadSavedFilter, []);
  const [withPhotos, setWithPhotos] = useState(true);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<Made | null>(null);
  const [error, setError] = useState('');

  if (!masters || !records) return <div class="card empty"><p>読み込み中…</p></div>;
  const targets = applyFilter(records, filter, masters);
  const filterText = describeFilter(filter, masters);

  async function make() {
    setBusy(true);
    setError('');
    setMade(null);
    try {
      const photos = new Map<number, Photo[]>();
      if (withPhotos) {
        const ids = targets.map((r) => r.id!);
        const all = await db.photos.where('recordId').anyOf(ids).toArray();
        for (const p of all.sort((a, b) => a.order - b.order)) {
          const list = photos.get(p.recordId) ?? [];
          list.push(p);
          photos.set(p.recordId, list);
        }
      }
      // Excel 作成の部品は大きいので、ここで初めて読み込む
      const { buildWorkbook, excelFileName, XLSX_MIME } = await import('../lib/excel');
      const now = new Date();
      const buf = await buildWorkbook({
        records: targets,
        photos,
        names: masters!,
        schools: masters!.schools,
        categories: masters!.categories,
        filterText,
        now,
      });
      setMade({ blob: new Blob([buf], { type: XLSX_MIME }), fileName: excelFileName(now), count: targets.length });
    } catch (e) {
      console.error(e);
      setError(`作成できませんでした：${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    if (!made) return;
    const res = await shareFile(made.blob, made.fileName, made.blob.type);
    if (res === 'downloaded') showToast('ファイルをダウンロードしました');
  }

  return (
    <>
      <section class="card">
        <h2>出力する記録</h2>
        <p class="export-count">
          <b>{targets.length}</b>件
          {targets.length !== records.length && <span class="muted">（全{records.length}件中）</span>}
        </p>
        <dl class="kv">
          <dt>絞り込み条件</dt>
          <dd>{filterText}</dd>
        </dl>
        <button type="button" class="btn btn-small btn-outline" onClick={() => navigate('/')}>
          一覧で条件を変える
        </button>
      </section>

      <section class="card">
        <h2>出力の内容</h2>
        <ul class="muted export-desc">
          <li>シート1「記録一覧」：1件1行で全項目（見出し固定・フィルタ付き）</li>
          <li>シート2「集計」：学校別×対応状況、分類別の件数と金額の合計</li>
        </ul>
        <label class="check">
          <input type="checkbox" checked={withPhotos} onChange={(e) => { setWithPhotos(e.currentTarget.checked); setMade(null); }} />
          <span>写真のサムネイルを埋め込む</span>
        </label>
      </section>

      {error && <p class="field-error" role="alert">⚠ {error}</p>}

      <div class="form-actions">
        {!made ? (
          <button type="button" class="btn btn-block" disabled={busy || targets.length === 0} onClick={make}>
            {busy ? 'Excelファイルを作成中…' : targets.length === 0 ? '出力する記録がありません' : '① Excelファイルを作成'}
          </button>
        ) : (
          <>
            <div class="banner banner-info">
              <span>
                ✓ 作成しました：{made.fileName}（{made.count}件・{formatBytes(made.blob.size)}）
              </span>
            </div>
            <button type="button" class="btn btn-block btn-share" onClick={share}>
              ② 共有・保存する
            </button>
            <p class="muted center">メール・「ファイル」に保存・AirDrop などを選べます。</p>
            <button type="button" class="btn btn-block btn-outline" onClick={() => setMade(null)}>
              作り直す
            </button>
          </>
        )}
      </div>
    </>
  );
}
