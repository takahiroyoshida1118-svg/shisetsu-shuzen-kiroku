// 一覧の絞り込み・キーワード検索・強調表示の判定
import type { RecordItem, Status, Urgency } from '../db';

/** 対応状況の絞り込み。「未完了」は 完了 以外すべて */
export type StatusFilter = '' | Status | '未完了';

export interface ListFilter {
  /** 発生日の期間 "YYYY-MM-DD"（空欄は指定なし） */
  from: string;
  to: string;
  schoolId: number;
  buildingId: number;
  staffId: number;
  categoryId: number;
  urgency: '' | Urgency;
  status: StatusFilter;
  vendor: '' | '未' | '済';
  keyword: string;
}

export const EMPTY_FILTER: ListFilter = {
  from: '',
  to: '',
  schoolId: 0,
  buildingId: 0,
  staffId: 0,
  categoryId: 0,
  urgency: '',
  status: '',
  vendor: '',
  keyword: '',
};

/** キーワード以外で指定されている条件の数 */
export function countConditions(f: ListFilter): number {
  return [f.from, f.to, f.schoolId, f.buildingId, f.staffId, f.categoryId, f.urgency, f.status, f.vendor].filter(Boolean)
    .length;
}

/** 全角・半角、大文字・小文字の違いを無視して比べるための変換 */
export function normalize(s: string): string {
  return s.normalize('NFKC').toLowerCase();
}

/** マスタの id から名前を引く関数（学校名などでも検索できるように） */
export interface NameLookup {
  schoolName: (id: number) => string;
  buildingName: (id: number) => string;
  staffName: (id: number) => string;
  categoryName: (id: number) => string;
}

function searchableText(r: RecordItem, names?: NameLookup): string {
  const parts = [
    r.no, r.title, r.location, r.reporter, r.situation, r.detail,
    r.vendorName, r.vendorContact, r.result, r.note,
  ];
  if (names) {
    parts.push(
      names.schoolName(r.schoolId), names.buildingName(r.buildingId),
      names.staffName(r.staffId), names.categoryName(r.categoryId),
    );
  }
  return normalize(parts.join('\n'));
}

export function matchesFilter(r: RecordItem, f: ListFilter, names?: NameLookup): boolean {
  const day = r.occurredAt.slice(0, 10);
  if (f.from && day < f.from) return false;
  if (f.to && day > f.to) return false;
  if (f.schoolId && r.schoolId !== f.schoolId) return false;
  if (f.buildingId && r.buildingId !== f.buildingId) return false;
  if (f.staffId && r.staffId !== f.staffId) return false;
  if (f.categoryId && r.categoryId !== f.categoryId) return false;
  if (f.urgency && r.urgency !== f.urgency) return false;
  if (f.status === '未完了') {
    if (r.status === '完了') return false;
  } else if (f.status && r.status !== f.status) return false;
  if (f.vendor === '済' && !r.vendorContacted) return false;
  if (f.vendor === '未' && r.vendorContacted) return false;

  // キーワード：スペースで区切った言葉が「すべて」含まれるもの
  const words = normalize(f.keyword).split(/\s+/).filter(Boolean);
  if (words.length) {
    const text = searchableText(r, names);
    if (!words.every((w) => text.includes(w))) return false;
  }
  return true;
}

/** 絞り込んで、発生日の新しい順（同じ日なら登録の新しい順）に並べる */
export function applyFilter(records: RecordItem[], f: ListFilter, names?: NameLookup): RecordItem[] {
  return records
    .filter((r) => matchesFilter(r, f, names))
    .sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : a.occurredAt > b.occurredAt ? -1 : b.id! - a.id!));
}

/** 発生日から今日までの経過日数（日付で数える。発生当日は 0） */
export function daysSince(occurredAt: string, today: Date = new Date()): number {
  const [y, m, d] = occurredAt.slice(0, 10).split('-').map(Number);
  const start = Date.UTC(y, m - 1, d);
  const end = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((end - start) / 86400000);
}

/** 緊急度「高」で未完了 → 赤で強調 */
export function isUrgentOpen(r: RecordItem): boolean {
  return r.urgency === '高' && r.status !== '完了';
}

/** 発生から overdueDays 日以上たっても未完了 → 黄色で強調 */
export function isOverdue(r: RecordItem, overdueDays: number, today: Date = new Date()): boolean {
  return r.status !== '完了' && overdueDays > 0 && daysSince(r.occurredAt, today) >= overdueDays;
}

// ---- 絞り込み条件を覚えておく（アプリを開き直しても、Excel出力でも同じ条件を使う） ----
const STORAGE_KEY = 'listFilter';

export function loadSavedFilter(): ListFilter {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...EMPTY_FILTER, ...JSON.parse(raw) } : { ...EMPTY_FILTER };
  } catch {
    return { ...EMPTY_FILTER };
  }
}

export function saveFilter(f: ListFilter) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(f));
  } catch {
    /* 保存できなくても動作には影響しない */
  }
}
