import { afterEach, describe, expect, it } from 'vitest';
import { AppDB } from '../src/db';
import { seedIfEmpty, INITIAL_SCHOOLS } from '../src/seed';
import { takeNextNumber } from '../src/lib/numbering';

let n = 0;
const dbs: AppDB[] = [];
function freshDB() {
  const db = new AppDB(`test-${Date.now()}-${n++}`);
  dbs.push(db);
  return db;
}
afterEach(async () => {
  for (const db of dbs.splice(0)) await db.delete();
});

describe('初期データ', () => {
  it('学校7件・校舎・担当者・分類・設定が入る', async () => {
    const db = freshDB();
    expect(await seedIfEmpty(db)).toBe(true);
    expect(await db.schools.count()).toBe(7);
    const total = INITIAL_SCHOOLS.reduce((a, s) => a + s.buildings.length, 0);
    expect(await db.buildings.count()).toBe(total);
    expect((await db.staff.toArray()).map((s) => s.name)).toEqual(['吉田']);
    expect(await db.categories.count()).toBe(10);
    expect((await db.settings.get('overdueDays'))?.value).toBe(30);
    expect((await db.settings.get('backupReminderDays'))?.value).toBe(7);
  });

  it('校舎は正しい学校にひも付く', async () => {
    const db = freshDB();
    await seedIfEmpty(db);
    const school = await db.schools.where('order').equals(1).first();
    expect(school?.name).toBe('秀英高等学校');
    const names = (await db.buildings.where('schoolId').equals(school!.id!).sortBy('order')).map((b) => b.name);
    expect(names).toEqual(['本館', '部室等', 'グラウンド', '変電所']);
  });

  it('2回目の起動では重複して入らない', async () => {
    const db = freshDB();
    await seedIfEmpty(db);
    expect(await seedIfEmpty(db)).toBe(false);
    expect(await db.schools.count()).toBe(7);
  });
});

describe('管理番号の採番', () => {
  const take = (db: AppDB, at: string) => db.transaction('rw', db.counters, () => takeNextNumber(db, at));

  it('年度ごとに 0001 から連番', async () => {
    const db = freshDB();
    expect((await take(db, '2026-04-01T10:00')).no).toBe('2026-0001');
    expect((await take(db, '2026-12-03T10:00')).no).toBe('2026-0002');
    expect((await take(db, '2027-03-31T10:00')).no).toBe('2026-0003');
    expect((await take(db, '2027-04-01T10:00')).no).toBe('2027-0001');
    // 過去の年度の案件を後から登録しても、その年度の続きの番号になる
    expect((await take(db, '2026-01-20T10:00')).no).toBe('2025-0001');
    expect((await take(db, '2026-05-20T10:00')).no).toBe('2026-0004');
  });

  it('同時に採番しても番号が重複しない', async () => {
    const db = freshDB();
    const results = await Promise.all(Array.from({ length: 10 }, () => take(db, '2026-06-01T10:00')));
    const nos = results.map((r) => r.no).sort();
    expect(new Set(nos).size).toBe(10);
    expect(nos[9]).toBe('2026-0010');
  });
});
