// v1.1 の変更（発生日・業者マスタ）のテスト
import Dexie from 'dexie';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDB } from '../src/db';
import { ensureVendors, INITIAL_VENDORS, seedIfEmpty } from '../src/seed';
import { createRecord, emptyForm, validateForm } from '../src/data/records';
import { addMaster, deleteMaster, renameMaster, usageCount } from '../src/data/masterEdit';
import { createBackup, readBackup, restoreBackup } from '../src/lib/backup';
import { todayLocalDate } from '../src/lib/fiscal';

let n = 0;
const names: string[] = [];
const dbs: AppDB[] = [];
function dbName() {
  const name = `v11-${Date.now()}-${n++}`;
  names.push(name);
  return name;
}
async function freshDB() {
  const db = new AppDB(dbName());
  dbs.push(db);
  await seedIfEmpty(db);
  await ensureVendors(db);
  return db;
}
afterEach(async () => {
  for (const db of dbs.splice(0)) db.close();
  for (const name of names.splice(0)) await Dexie.delete(name);
});

const form = (over = {}) => ({
  ...emptyForm(1), schoolId: 2, buildingId: 16, categoryId: 1, urgency: '中' as const, title: 'テスト', ...over,
});

describe('発生日（日付だけ）', () => {
  it('初期値は今日の日付', () => {
    expect(emptyForm().occurredAt).toBe(todayLocalDate());
  });
  it('日付だけで保存される（時刻付きで渡されても日付だけになる）', async () => {
    const db = await freshDB();
    const a = await createRecord(db, form({ occurredAt: '2027-02-10' }));
    const b = await createRecord(db, form({ occurredAt: '2026-12-03T10:30' }));
    expect((await db.records.get(a.id))?.occurredAt).toBe('2027-02-10');
    expect((await db.records.get(b.id))?.occurredAt).toBe('2026-12-03');
    expect(a.no).toBe('2026-0001'); // 2027年2月は2026年度
  });
  it('日付の形式チェック', () => {
    expect(validateForm(form({ occurredAt: '2026-12-03' }))).toEqual([]);
    expect(validateForm(form({ occurredAt: '12/3' })).map((e) => e.field)).toEqual(['occurredAt']);
  });

  it('v1.0 のデータ（日時）は、更新時に日付だけに移行される', async () => {
    const name = dbName();
    // v1.0 と同じ形のデータベースを作る
    const old = new Dexie(name);
    old.version(1).stores({
      records: '++id, &no, occurredAt, schoolId, buildingId, categoryId, staffId, urgency, status, vendorContacted, updatedAt',
      photos: '++id, recordId', schools: '++id, order', buildings: '++id, schoolId, order',
      staff: '++id, order', categories: '++id, order', settings: 'key', counters: 'fy',
    });
    await old.table('records').add({ no: '2026-0001', occurredAt: '2026-12-01T09:30', title: '古い記録', vendorName: '' });
    await old.table('settings').put({ key: 'draft:new', value: { form: { occurredAt: '2026-12-04T08:00' }, photos: [] } });
    old.close();

    const db = new AppDB(name);
    dbs.push(db);
    const recs = await db.records.toArray();
    expect(recs[0].occurredAt).toBe('2026-12-01');
    const draft = (await db.settings.get('draft:new'))?.value as { form: { occurredAt: string } };
    expect(draft.form.occurredAt).toBe('2026-12-04');
    // 更新したアプリでも業者の一覧が入る
    expect(await ensureVendors(db)).toBe(true);
    expect(await db.vendors.count()).toBe(INITIAL_VENDORS.length);
  });
});

describe('業者の一覧', () => {
  it('初期の業者が順番どおりに入る（2回目は入らない）', async () => {
    const db = await freshDB();
    expect((await db.vendors.orderBy('order').toArray()).map((v) => v.name)).toEqual(INITIAL_VENDORS);
    expect(await ensureVendors(db)).toBe(false);
    expect(await db.vendors.count()).toBe(INITIAL_VENDORS.length);
  });
  it('全部消しても、次の起動で勝手に戻らない', async () => {
    const db = await freshDB();
    await db.vendors.clear();
    await ensureVendors(db);
    expect(await db.vendors.count()).toBe(0);
  });
  it('追加・名前変更・削除ができ、記録で使っていても削除できる（記録の業者名はそのまま）', async () => {
    const db = await freshDB();
    const id = await addMaster(db, 'vendors', '株式会社テスト設備');
    const r = await createRecord(db, form({ vendorContacted: true, vendorName: '株式会社テスト設備' }));
    expect(await usageCount(db, 'vendors', id)).toBe(1);
    await expect(addMaster(db, 'vendors', 'セコム株式会社')).rejects.toThrow('すでに登録されています');
    await renameMaster(db, 'vendors', id, '株式会社テスト設備工業');
    await deleteMaster(db, 'vendors', id);
    expect(await db.vendors.get(id)).toBeUndefined();
    expect((await db.records.get(r.id))?.vendorName).toBe('株式会社テスト設備');
  });
  it('一覧にない業者名（その他）も保存できる', async () => {
    const db = await freshDB();
    const r = await createRecord(db, form({ vendorContacted: true, vendorName: '個人の大工さん' }));
    expect((await db.records.get(r.id))?.vendorName).toBe('個人の大工さん');
  });
});

describe('バックアップ（v1.1）', () => {
  it('業者の一覧もバックアップ・復元される', async () => {
    const src = await freshDB();
    await addMaster(src, 'vendors', '株式会社テスト設備');
    const dst = await freshDB();
    await restoreBackup(dst, readBackup(await createBackup(src, '1.1.0')));
    expect((await dst.vendors.orderBy('order').toArray()).map((v) => v.name)).toEqual([...INITIAL_VENDORS, '株式会社テスト設備']);
  });
  it('v1.0 のバックアップ（業者なし・日時）も復元でき、初期の業者一覧が入る', async () => {
    const src = await freshDB();
    await createRecord(src, form());
    // v1.0 の形に作り変える
    const entries = unzipSync(await createBackup(src, '1.0.0'));
    const data = JSON.parse(new TextDecoder().decode(entries['data.json']));
    delete data.vendors;
    data.settings = data.settings.filter((s: { key: string }) => s.key !== 'vendorsSeeded');
    data.records[0].occurredAt = '2026-11-20T14:05';
    entries['data.json'] = strToU8(JSON.stringify(data));

    const dst = await freshDB();
    await restoreBackup(dst, readBackup(zipSync(entries)));
    expect((await dst.records.toArray())[0].occurredAt).toBe('2026-11-20');
    expect(await dst.vendors.count()).toBe(INITIAL_VENDORS.length);
  });
});
