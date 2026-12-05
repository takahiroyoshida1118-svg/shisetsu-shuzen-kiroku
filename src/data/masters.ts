// マスタ（学校・校舎・担当者・分類・業者）をまとめて読み込む
import { db, type Building, type MasterItem } from '../db';
import { useLive } from '../lib/hooks';

export interface Masters {
  schools: MasterItem[];
  buildings: Building[];
  staff: MasterItem[];
  categories: MasterItem[];
  vendors: MasterItem[];
  /** id → 名前（使われなくなったものも含む） */
  schoolName: (id: number) => string;
  buildingName: (id: number) => string;
  staffName: (id: number) => string;
  categoryName: (id: number) => string;
}

function namer(items: MasterItem[]) {
  const m = new Map(items.map((i) => [i.id!, i.name]));
  return (id: number) => m.get(id) ?? '（不明）';
}

export function useMasters(): Masters | undefined {
  return useLive(async () => {
    const [schools, buildings, staff, categories, vendors] = await Promise.all([
      db.schools.orderBy('order').toArray(),
      db.buildings.orderBy('order').toArray(),
      db.staff.orderBy('order').toArray(),
      db.categories.orderBy('order').toArray(),
      db.vendors.orderBy('order').toArray(),
    ]);
    return {
      schools,
      buildings,
      staff,
      categories,
      vendors,
      schoolName: namer(schools),
      buildingName: namer(buildings),
      staffName: namer(staff),
      categoryName: namer(categories),
    };
  });
}

/** 選択肢に出すもの：有効なもの＋今選ばれているもの（無効になった過去の値も表示するため） */
export function selectable<T extends MasterItem>(items: T[], currentId: number): T[] {
  return items.filter((i) => i.active || i.id === currentId);
}
