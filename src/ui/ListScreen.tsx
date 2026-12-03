// 一覧画面：キーワード検索・絞り込み・緊急度や経過日数による強調表示
import { useEffect, useMemo, useState } from 'preact/hooks';
import { db, STATUSES, URGENCIES } from '../db';
import {
  applyFilter,
  countConditions,
  daysSince,
  EMPTY_FILTER,
  isOverdue,
  isUrgentOpen,
  loadSavedFilter,
  saveFilter,
  type ListFilter,
} from '../data/filter';
import { useMasters } from '../data/masters';
import { useSettings } from '../data/settings';
import { fiscalYearOf, nowLocalDateTime, todayLocalDate } from '../lib/fiscal';
import { navigate, useLive } from '../lib/hooks';
import { isStandalone } from '../lib/storage';
import { BackupReminder } from './BackupReminder';

export function ListScreen() {
  const records = useLive(() => db.records.toArray());
  // 各記録の1枚目の写真（サムネイル表示用）
  const firstThumbs = useLive(async () => {
    const m = new Map<number, Blob>();
    await db.photos.each((p) => {
      if (p.order === 0) m.set(p.recordId, p.thumb);
    });
    return m;
  });
  const masters = useMasters();
  const settings = useSettings();

  const [filter, setFilterState] = useState<ListFilter>(loadSavedFilter);
  const [panelOpen, setPanelOpen] = useState(false);
  const setFilter = (f: ListFilter) => {
    setFilterState(f);
    saveFilter(f);
  };
  const update = <K extends keyof ListFilter>(k: K, v: ListFilter[K]) => setFilter({ ...filter, [k]: v });

  const filtered = useMemo(
    () => (records && masters ? applyFilter(records, filter, masters) : []),
    [records, masters, filter],
  );

  const thumbUrls = useMemo(() => {
    const m = new Map<number, string>();
    firstThumbs?.forEach((blob, id) => m.set(id, URL.createObjectURL(blob)));
    return m;
  }, [firstThumbs]);
  useEffect(() => () => thumbUrls.forEach((u) => URL.revokeObjectURL(u)), [thumbUrls]);

  if (records === undefined || !masters || !settings) return <div class="card empty"><p>読み込み中…</p></div>;

  const conditions = countConditions(filter);
  const today = new Date();
  const fy = fiscalYearOf(nowLocalDateTime(today));
  const thisMonth = todayLocalDate(today).slice(0, 7);
  const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const buildings = masters.buildings.filter((b) => b.schoolId === filter.schoolId);

  return (
    <>
      {!isStandalone() && (
        <div class="banner banner-warn">
          iPhoneでは、Safariの共有ボタン →「ホーム画面に追加」から起動して使ってください。
          Safariのままだと、データが消えることがあります。
        </div>
      )}

      <BackupReminder />

      {/* キーワード検索と絞り込みボタン */}
      <div class="search-bar">
        <input
          type="search"
          value={filter.keyword}
          placeholder="🔍 キーワード検索"
          aria-label="キーワード検索（内容・場所・業者名・学校名など）"
          onInput={(e) => update('keyword', e.currentTarget.value)}
          enterKeyHint="search"
        />
        <button
          type="button"
          class={`btn btn-outline filter-btn ${conditions ? 'has-cond' : ''}`}
          aria-expanded={panelOpen}
          onClick={() => setPanelOpen(!panelOpen)}
        >
          絞り込み{conditions ? `（${conditions}）` : ''}
        </button>
      </div>

      {panelOpen && (
        <section class="card filter-panel">
          <div class="field">
            <span class="field-label">発生日の期間</span>
            <div class="row">
              <input type="date" aria-label="開始日" value={filter.from} onInput={(e) => update('from', e.currentTarget.value)} />
              <span>〜</span>
              <input type="date" aria-label="終了日" value={filter.to} onInput={(e) => update('to', e.currentTarget.value)} />
            </div>
            <div class="quick-range">
              <button type="button" class="btn btn-small btn-outline" onClick={() => setFilter({ ...filter, from: `${fy}-04-01`, to: `${fy + 1}-03-31` })}>
                今年度
              </button>
              <button type="button" class="btn btn-small btn-outline" onClick={() => setFilter({ ...filter, from: `${thisMonth}-01`, to: `${thisMonth}-${String(lastDay).padStart(2, '0')}` })}>
                今月
              </button>
              <button type="button" class="btn btn-small btn-outline" onClick={() => setFilter({ ...filter, from: '', to: '' })}>
                全期間
              </button>
            </div>
          </div>

          <FilterSelect label="学校" value={filter.schoolId} onChange={(v) => setFilter({ ...filter, schoolId: Number(v), buildingId: 0 })}
            options={masters.schools.map((s) => [s.id!, s.name])} />
          <FilterSelect label="校舎" value={filter.buildingId} disabled={!filter.schoolId} onChange={(v) => update('buildingId', Number(v))}
            options={buildings.map((b) => [b.id!, b.name])} allLabel={filter.schoolId ? 'すべて' : '先に学校を選んでください'} />
          <FilterSelect label="担当者" value={filter.staffId} onChange={(v) => update('staffId', Number(v))}
            options={masters.staff.map((s) => [s.id!, s.name])} />
          <FilterSelect label="分類" value={filter.categoryId} onChange={(v) => update('categoryId', Number(v))}
            options={masters.categories.map((c) => [c.id!, c.name])} />
          <FilterSelect label="緊急度" value={filter.urgency} onChange={(v) => update('urgency', v as ListFilter['urgency'])}
            options={URGENCIES.map((u) => [u, u])} />
          <FilterSelect label="対応状況" value={filter.status} onChange={(v) => update('status', v as ListFilter['status'])}
            options={[['未完了', '未完了（完了以外すべて）'], ...STATUSES.map((s) => [s, s] as [string, string])]} />
          <FilterSelect label="業者連絡" value={filter.vendor} onChange={(v) => update('vendor', v as ListFilter['vendor'])}
            options={[['未', '未'], ['済', '済']]} />

          <div class="row">
            <button type="button" class="btn btn-outline" style="flex:1" onClick={() => setFilter({ ...EMPTY_FILTER, keyword: filter.keyword })}>
              条件をクリア
            </button>
            <button type="button" class="btn" style="flex:1" onClick={() => setPanelOpen(false)}>
              閉じる
            </button>
          </div>
        </section>
      )}

      <div class="list-summary">
        <span>
          <b>{filtered.length}</b>件
          {filtered.length !== records.length && <span class="muted">（全{records.length}件）</span>}
        </span>
        <span class="row">
          {(conditions > 0 || filter.keyword) && (
            <button type="button" class="link-btn" onClick={() => setFilter({ ...EMPTY_FILTER })}>
              すべて解除
            </button>
          )}
          <button type="button" class="btn btn-small" disabled={filtered.length === 0} onClick={() => navigate('/export')}>
            📊 Excel出力
          </button>
        </span>
      </div>

      {records.length === 0 ? (
        <div class="card empty">
          <p>まだ記録はありません。</p>
          <p class="muted">画面下の「＋ 新規登録」から登録してください。</p>
        </div>
      ) : filtered.length === 0 ? (
        <div class="card empty">
          <p>条件に合う記録はありません。</p>
        </div>
      ) : (
        <ul class="record-list">
          {filtered.map((r) => {
            const urgent = isUrgentOpen(r);
            const overdue = isOverdue(r, settings.overdueDays, today);
            const thumb = thumbUrls.get(r.id!);
            return (
              <li key={r.id}>
                <a class={`record-row ${urgent ? 'is-urgent' : ''} ${overdue ? 'is-overdue' : ''}`} href={`#/r/${r.id}`}>
                  <div class="record-row-body">
                    <div class="record-row-top">
                      <span class="record-no-small">{r.no}</span>
                      <span class={`badge urgency-${r.urgency}`}>緊急度 {r.urgency}</span>
                      <span class={`badge status-${r.status}`}>{r.status}</span>
                      {overdue && <span class="badge badge-overdue">{daysSince(r.occurredAt, today)}日経過</span>}
                    </div>
                    <div class="record-title">{r.title}</div>
                    <div class="muted">
                      {r.occurredAt.slice(0, 10).replaceAll('-', '/')}　{masters.schoolName(r.schoolId)}
                    </div>
                    <div class="muted">
                      {masters.buildingName(r.buildingId)}
                      {r.location && ` ${r.location}`}　{masters.categoryName(r.categoryId)}
                    </div>
                  </div>
                  {thumb && <img class="record-thumb" src={thumb} alt="" />}
                </a>
              </li>
            );
          })}
        </ul>
      )}

      {records.length > 0 && (
        <p class="muted legend">
          <span class="legend-urgent">■</span> 緊急度「高」で未完了
          <span class="legend-overdue">■</span> 発生から{settings.overdueDays}日以上未完了
        </p>
      )}
    </>
  );
}

function FilterSelect(props: {
  label: string;
  value: string | number;
  options: [string | number, string][];
  onChange: (v: string) => void;
  disabled?: boolean;
  allLabel?: string;
}) {
  const active = props.value !== '' && props.value !== 0;
  return (
    <label class={`field filter-field ${active ? 'is-active' : ''}`}>
      <span class="field-label">{props.label}</span>
      <select value={props.value} disabled={props.disabled} onChange={(e) => props.onChange(e.currentTarget.value)}>
        <option value={typeof props.value === 'number' ? 0 : ''}>{props.allLabel ?? 'すべて'}</option>
        {props.options.map(([v, l]) => (
          <option key={v} value={v}>{l}</option>
        ))}
      </select>
    </label>
  );
}
