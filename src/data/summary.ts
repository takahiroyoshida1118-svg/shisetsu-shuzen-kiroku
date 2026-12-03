// 集計（学校別×対応状況、分類別、金額合計）と、絞り込み条件の文章化
import { STATUSES, type MasterItem, type RecordItem, type Status } from '../db';
import type { ListFilter, NameLookup } from './filter';

export interface SchoolRow {
  name: string;
  byStatus: Record<Status, number>;
  total: number;
  amount: number;
}

export interface CategoryRow {
  name: string;
  count: number;
  amount: number;
}

export interface Summary {
  schools: SchoolRow[];
  schoolTotal: SchoolRow;
  categories: CategoryRow[];
  categoryTotal: CategoryRow;
}

const zeroStatus = () => Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<Status, number>;

/**
 * 集計する。行はマスタの表示順。
 * 件数が0のものも、有効（非表示でない）なら行を出す。
 */
export function computeSummary(records: RecordItem[], schools: MasterItem[], categories: MasterItem[]): Summary {
  const schoolRows = new Map<number, SchoolRow>();
  for (const s of schools) schoolRows.set(s.id!, { name: s.name, byStatus: zeroStatus(), total: 0, amount: 0 });
  const catRows = new Map<number, CategoryRow>();
  for (const c of categories) catRows.set(c.id!, { name: c.name, count: 0, amount: 0 });

  const schoolTotal: SchoolRow = { name: '合計', byStatus: zeroStatus(), total: 0, amount: 0 };
  const categoryTotal: CategoryRow = { name: '合計', count: 0, amount: 0 };

  for (const r of records) {
    const amount = r.amount ?? 0;
    const s = schoolRows.get(r.schoolId);
    if (s) {
      s.byStatus[r.status]++;
      s.total++;
      s.amount += amount;
    }
    schoolTotal.byStatus[r.status]++;
    schoolTotal.total++;
    schoolTotal.amount += amount;

    const c = catRows.get(r.categoryId);
    if (c) {
      c.count++;
      c.amount += amount;
    }
    categoryTotal.count++;
    categoryTotal.amount += amount;
  }

  const activeOrUsed = <T extends { total?: number; count?: number }>(items: MasterItem[], rows: Map<number, T>) =>
    items.filter((i) => i.active || (rows.get(i.id!)?.total ?? rows.get(i.id!)?.count ?? 0) > 0).map((i) => rows.get(i.id!)!);

  return {
    schools: activeOrUsed(schools, schoolRows),
    schoolTotal,
    categories: activeOrUsed(categories, catRows),
    categoryTotal,
  };
}

const slash = (s: string) => s.replaceAll('-', '/');

/** 絞り込み条件を「期間：…、学校：…」のような文章にする */
export function describeFilter(f: ListFilter, names: NameLookup): string {
  const parts: string[] = [];
  if (f.from || f.to) parts.push(`期間：${f.from ? slash(f.from) : ''}〜${f.to ? slash(f.to) : ''}`);
  if (f.schoolId) parts.push(`学校：${names.schoolName(f.schoolId)}`);
  if (f.buildingId) parts.push(`校舎：${names.buildingName(f.buildingId)}`);
  if (f.staffId) parts.push(`担当者：${names.staffName(f.staffId)}`);
  if (f.categoryId) parts.push(`分類：${names.categoryName(f.categoryId)}`);
  if (f.urgency) parts.push(`緊急度：${f.urgency}`);
  if (f.status) parts.push(`対応状況：${f.status}`);
  if (f.vendor) parts.push(`業者連絡：${f.vendor}`);
  if (f.keyword.trim()) parts.push(`キーワード：「${f.keyword.trim()}」`);
  return parts.length ? parts.join('、') : 'なし（全件）';
}
