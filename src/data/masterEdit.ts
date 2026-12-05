// マスタ（学校・校舎・担当者・分類・業者）の追加・名前変更・並べ替え・非表示・削除
import type { AppDB, Building, MasterItem } from '../db';
import { normalize } from './filter';

export type MasterKind = 'schools' | 'buildings' | 'staff' | 'categories' | 'vendors';

export const MASTER_LABELS: Record<MasterKind, string> = {
  schools: '学校',
  buildings: '校舎',
  staff: '担当者',
  categories: '分類',
  vendors: '業者',
};

/**
 * 記録のどの欄がこのマスタを id で使っているか。
 * 業者は記録に「名前の文字」を保存するので、ここには入らない（削除しても過去の記録は変わらない）。
 */
const RECORD_FIELD: Partial<Record<MasterKind, 'schoolId' | 'buildingId' | 'staffId' | 'categoryId'>> = {
  schools: 'schoolId',
  buildings: 'buildingId',
  staff: 'staffId',
  categories: 'categoryId',
};

/** 記録とid でつながっていて、使用中は削除できないマスタか */
export function isLinkedMaster(kind: MasterKind): boolean {
  return RECORD_FIELD[kind] != null;
}

export class MasterError extends Error {}

function table(db: AppDB, kind: MasterKind) {
  return db[kind] as AppDB['schools'];
}

/** 同じ並びの仲間（校舎なら同じ学校の校舎）を表示順で取得 */
async function siblings(db: AppDB, kind: MasterKind, schoolId?: number): Promise<MasterItem[]> {
  if (kind === 'buildings') {
    if (!schoolId) throw new MasterError('学校が指定されていません');
    return db.buildings.where('schoolId').equals(schoolId).sortBy('order');
  }
  return table(db, kind).orderBy('order').toArray();
}

function checkName(name: string, others: MasterItem[], label: string): string {
  const n = name.trim();
  if (!n) throw new MasterError(`${label}名を入力してください`);
  if (others.some((o) => normalize(o.name.trim()) === normalize(n)))
    throw new MasterError(`「${n}」はすでに登録されています`);
  return n;
}

export async function addMaster(db: AppDB, kind: MasterKind, name: string, schoolId?: number): Promise<number> {
  return db.transaction('rw', table(db, kind), async () => {
    const list = await siblings(db, kind, schoolId);
    const n = checkName(name, list, MASTER_LABELS[kind]);
    const order = list.length ? Math.max(...list.map((i) => i.order)) + 1 : 0;
    const item: MasterItem | Building =
      kind === 'buildings' ? { name: n, order, active: true, schoolId: schoolId! } : { name: n, order, active: true };
    return table(db, kind).add(item);
  });
}

/** 名前の変更。過去の記録も新しい名前で表示される */
export async function renameMaster(db: AppDB, kind: MasterKind, id: number, name: string): Promise<void> {
  await db.transaction('rw', table(db, kind), async () => {
    const item = await table(db, kind).get(id);
    if (!item) throw new MasterError('見つかりません');
    const list = await siblings(db, kind, (item as Building).schoolId);
    const n = checkName(name, list.filter((i) => i.id !== id), MASTER_LABELS[kind]);
    await table(db, kind).update(id, { name: n });
  });
}

/** 1つ上（-1）または1つ下（+1）へ移動 */
export async function moveMaster(db: AppDB, kind: MasterKind, id: number, delta: -1 | 1): Promise<void> {
  await db.transaction('rw', table(db, kind), async () => {
    const item = await table(db, kind).get(id);
    if (!item) return;
    const list = await siblings(db, kind, (item as Building).schoolId);
    const i = list.findIndex((x) => x.id === id);
    const j = i + delta;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    // 0,1,2… と振り直して保存
    await Promise.all(list.map((x, k) => (x.order === k ? null : table(db, kind).update(x.id!, { order: k }))));
  });
}

/** 非表示にすると、入力時の選択肢に出なくなる（過去の記録はそのまま） */
export async function setMasterActive(db: AppDB, kind: MasterKind, id: number, active: boolean): Promise<void> {
  await table(db, kind).update(id, { active });
}

/** 記録で使われている件数（学校の場合は、その学校の記録の件数） */
export async function usageCount(db: AppDB, kind: MasterKind, id: number): Promise<number> {
  const field = RECORD_FIELD[kind];
  if (field) return db.records.where(field).equals(id).count();
  // 業者：同じ名前の記録を数える（表示用）
  const item = await table(db, kind).get(id);
  return item ? db.records.filter((r) => r.vendorName === item.name).count() : 0;
}

/**
 * 削除。記録で使われているものは削除できない（代わりに「非表示」を使う）。
 * 学校を削除すると、その学校の校舎も一緒に削除される。
 */
export async function deleteMaster(db: AppDB, kind: MasterKind, id: number): Promise<void> {
  await db.transaction('rw', [db.records, db.schools, db.buildings, db.staff, db.categories, db.vendors], async () => {
    const used = isLinkedMaster(kind) ? await usageCount(db, kind, id) : 0;
    if (used > 0)
      throw new MasterError(`記録${used}件で使われているため削除できません。「非表示」にしてください。`);
    if (kind === 'schools') await db.buildings.where('schoolId').equals(id).delete();
    await table(db, kind).delete(id);
  });
}
