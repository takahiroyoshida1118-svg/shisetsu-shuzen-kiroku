// 詳細画面（写真をタップすると拡大表示）
import { useEffect, useMemo, useState } from 'preact/hooks';
import { db } from '../db';
import { daysSince, isOverdue, isUrgentOpen } from '../data/filter';
import { useMasters } from '../data/masters';
import { useSettings } from '../data/settings';
import { Lightbox } from './Lightbox';
import { deleteRecord, loadPhotos } from '../data/records';
import { navigate, useLive } from '../lib/hooks';
import { showToast } from './Toast';

const fmtDateTime = (s: string) => (s ? s.replace('T', ' ').replaceAll('-', '/') : '');
const fmtDate = (s: string) => (s ? s.replaceAll('-', '/') : '');
const fmtStamp = (ms: number) => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function DetailScreen({ id }: { id: number }) {
  const data = useLive(async () => {
    const record = await db.records.get(id);
    return { record, photos: record ? await loadPhotos(db, id) : [] };
  }, [id]);
  const masters = useMasters();
  const settings = useSettings();
  const [openAt, setOpenAt] = useState<number | null>(null);

  const urls = useMemo(() => (data?.photos ?? []).map((p) => URL.createObjectURL(p.thumb)), [data]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  if (!data || !masters) return <div class="card empty"><p>読み込み中…</p></div>;
  const r = data.record;
  if (!r) return <div class="card empty"><p>この記録は見つかりませんでした。</p></div>;

  async function remove() {
    if (!confirm(`「${r!.no} ${r!.title}」を削除します。\n写真も含めて元に戻せません。よろしいですか？`)) return;
    await deleteRecord(db, id);
    showToast('削除しました');
    location.replace('#/');
  }

  const rows: [string, string][] = [
    ['発生日時', fmtDateTime(r.occurredAt)],
    ['学校名', masters.schoolName(r.schoolId)],
    ['校舎名', masters.buildingName(r.buildingId)],
    ['場所詳細', r.location],
    ['分類', masters.categoryName(r.categoryId)],
    ['緊急度', r.urgency],
    ['担当者', masters.staffName(r.staffId)],
    ['発見者・報告者', r.reporter],
    ['状況', r.situation],
    ['詳細', r.detail],
    ['業者連絡', r.vendorContacted ? '済' : '未'],
    ...(r.vendorContacted
      ? ([
          ['業者名', r.vendorName],
          ['業者連絡日', fmtDate(r.vendorContactDate)],
          ['業者担当者・連絡先', r.vendorContact],
        ] as [string, string][])
      : []),
    ['見積金額／実費', r.amount == null ? '' : `${r.amount.toLocaleString('ja-JP')} 円`],
    ['対応状況', r.status],
    ['完了日', fmtDate(r.completedDate)],
    ['対応内容・結果', r.result],
    ['備考', r.note],
  ];

  return (
    <>
      {isUrgentOpen(r) && <div class="banner banner-urgent">緊急度「高」・未完了の案件です</div>}
      {settings && isOverdue(r, settings.overdueDays) && (
        <div class="banner banner-warn">発生から{daysSince(r.occurredAt)}日たっていますが、まだ完了していません</div>
      )}
      <section class="card">
        <p class="record-no">{r.no}</p>
        <h2 class="detail-title">{r.title}</h2>
        <dl class="detail">
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v || <span class="muted">—</span>}</dd>
            </div>
          ))}
        </dl>
      </section>

      {data.photos.length > 0 && (
        <section class="card">
          <h2>写真</h2>
          <ul class="photo-grid">
            {data.photos.map((p, i) => (
              <li key={p.id} class="photo-item">
                <button type="button" class="photo-open" aria-label={`写真${i + 1}を拡大`} onClick={() => setOpenAt(i)}>
                  <img src={urls[i]} alt={`写真${i + 1}（${p.kind}）`} />
                </button>
                <span class="photo-kind">{p.kind}</span>
              </li>
            ))}
          </ul>
          <p class="muted">写真をタップすると拡大します。</p>
        </section>
      )}
      {openAt != null && <Lightbox photos={data.photos} start={openAt} onClose={() => setOpenAt(null)} />}

      <p class="muted center">
        登録 {fmtStamp(r.createdAt)} ／ 更新 {fmtStamp(r.updatedAt)}
      </p>

      <div class="form-actions">
        <button class="btn btn-block" onClick={() => navigate(`/r/${id}/edit`)}>
          編集する
        </button>
        <button class="btn btn-block btn-danger" onClick={remove}>
          この記録を削除
        </button>
      </div>
    </>
  );
}
