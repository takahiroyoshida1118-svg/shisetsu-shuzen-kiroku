import { afterEach, describe, expect, it } from 'vitest';
import { AppDB } from '../src/db';
import { seedIfEmpty } from '../src/seed';
import { addMaster, deleteMaster, MasterError, moveMaster, renameMaster, setMasterActive } from '../src/data/masterEdit';
import { createRecord, emptyForm } from '../src/data/records';

let n = 0;
const dbs: AppDB[] = [];
async function freshDB() {
  const db = new AppDB(`master-${Date.now()}-${n++}`);
  dbs.push(db);
  await seedIfEmpty(db);
  return db;
}
afterEach(async () => {
  for (const db of dbs.splice(0)) await db.delete();
});

const names = async (db: AppDB, kind: 'staff' | 'categories' | 'schools') =>
  (await db[kind].orderBy('order').toArray()).map((x) => x.name);
const buildingNames = async (db: AppDB, schoolId: number) =>
  (await db.buildings.where('schoolId').equals(schoolId).sortBy('order')).map((x) => x.name);

async function addRecord(db: AppDB, over: Partial<ReturnType<typeof emptyForm>> = {}) {
  return createRecord(db, {
    ...emptyForm(1),
    schoolId: 2,
    buildingId: 16,
    categoryId: 1,
    urgency: '中',
    title: 'テスト',
    ...over,
  });
}

describe('追加', () => {
  it('末尾に追加される', async () => {
    const db = await freshDB();
    await addMaster(db, 'staff', '  佐藤 ');
    expect(await names(db, 'staff')).toEqual(['吉田', '佐藤']);
  });
  it('校舎は指定した学校に追加される', async () => {
    const db = await freshDB();
    await addMaster(db, 'buildings', '体育館', 2);
    expect(await buildingNames(db, 2)).toEqual(['本館', '部室等', 'グラウンド', '変電所', '体育館']);
  });
  it('空欄や重複（全角半角の違いも含む）は追加できない', async () => {
    const db = await freshDB();
    await expect(addMaster(db, 'staff', '  ')).rejects.toBeInstanceOf(MasterError);
    await expect(addMaster(db, 'staff', '吉田')).rejects.toThrow('すでに登録されています');
    await expect(addMaster(db, 'buildings', '１号館', 1)).rejects.toThrow('すでに登録されています');
  });
  it('別の学校なら同じ校舎名も追加できる', async () => {
    const db = await freshDB();
    await addMaster(db, 'buildings', '1号館', 2);
    expect(await buildingNames(db, 2)).toContain('1号館');
  });
});

describe('名前の変更', () => {
  it('変更でき、過去の記録も新しい名前を参照する', async () => {
    const db = await freshDB();
    const r = await addRecord(db, { categoryId: 1 });
    await renameMaster(db, 'categories', 1, '電気設備');
    const rec = await db.records.get(r.id);
    expect((await db.categories.get(rec!.categoryId))?.name).toBe('電気設備');
  });
  it('ほかと同じ名前にはできない（自分自身と同じ名前は可）', async () => {
    const db = await freshDB();
    await expect(renameMaster(db, 'categories', 1, '空調')).rejects.toThrow('すでに登録されています');
    await renameMaster(db, 'categories', 1, '電気');
  });
});

describe('並べ替え', () => {
  it('上へ・下へ移動できる', async () => {
    const db = await freshDB();
    await addMaster(db, 'staff', '佐藤');
    await addMaster(db, 'staff', '鈴木');
    const suzuki = (await db.staff.toArray()).find((s) => s.name === '鈴木')!;
    await moveMaster(db, 'staff', suzuki.id!, -1);
    expect(await names(db, 'staff')).toEqual(['吉田', '鈴木', '佐藤']);
    await moveMaster(db, 'staff', suzuki.id!, -1);
    expect(await names(db, 'staff')).toEqual(['鈴木', '吉田', '佐藤']);
    // 先頭からさらに上へは動かない
    await moveMaster(db, 'staff', suzuki.id!, -1);
    expect(await names(db, 'staff')).toEqual(['鈴木', '吉田', '佐藤']);
  });
  it('校舎の並べ替えはその学校の中だけ', async () => {
    const db = await freshDB();
    await moveMaster(db, 'buildings', 19, -1); // 秀英 変電所 を上へ
    expect(await buildingNames(db, 2)).toEqual(['本館', '部室等', '変電所', 'グラウンド']);
    expect((await buildingNames(db, 1))[0]).toBe('本館');
  });
});

describe('非表示・削除', () => {
  it('非表示・再表示を切り替えられる', async () => {
    const db = await freshDB();
    await setMasterActive(db, 'categories', 3, false);
    expect((await db.categories.get(3))?.active).toBe(false);
    await setMasterActive(db, 'categories', 3, true);
    expect((await db.categories.get(3))?.active).toBe(true);
  });
  it('使われていなければ削除できる', async () => {
    const db = await freshDB();
    const id = await addMaster(db, 'staff', '佐藤');
    await deleteMaster(db, 'staff', id);
    expect(await names(db, 'staff')).toEqual(['吉田']);
  });
  it('記録で使われているものは削除できない', async () => {
    const db = await freshDB();
    await addRecord(db);
    await expect(deleteMaster(db, 'categories', 1)).rejects.toThrow('記録1件で使われているため');
    await expect(deleteMaster(db, 'buildings', 16)).rejects.toThrow('使われているため');
    await expect(deleteMaster(db, 'schools', 2)).rejects.toThrow('使われているため');
    expect(await db.categories.get(1)).toBeTruthy();
  });
  it('学校を削除すると校舎も消える', async () => {
    const db = await freshDB();
    await deleteMaster(db, 'schools', 6);
    expect(await db.schools.get(6)).toBeUndefined();
    expect(await db.buildings.where('schoolId').equals(6).count()).toBe(0);
    expect(await db.buildings.where('schoolId').equals(5).count()).toBe(1);
  });
});
