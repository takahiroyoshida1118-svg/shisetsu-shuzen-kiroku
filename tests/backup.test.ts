import { strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDB } from '../src/db';
import { seedIfEmpty } from '../src/seed';
import { createRecord, emptyForm, loadPhotos, type FormPhoto } from '../src/data/records';
import { addMaster } from '../src/data/masterEdit';
import { saveDraft, draftKey, loadDraft } from '../src/data/draft';
import {
  backupFileName,
  backupReminder,
  BackupError,
  createBackup,
  getLastBackupAt,
  markBackedUp,
  readBackup,
  restoreBackup,
} from '../src/lib/backup';

let n = 0;
const dbs: AppDB[] = [];
async function freshDB(seed = true) {
  const db = new AppDB(`backup-${Date.now()}-${n++}`);
  dbs.push(db);
  if (seed) await seedIfEmpty(db);
  return db;
}
afterEach(async () => {
  for (const db of dbs.splice(0)) await db.delete();
});

const bytes = (s: string) => new Blob([strToU8(s)], { type: 'image/jpeg' });
const photo = (label: string, kind: FormPhoto['kind'] = '対応前'): FormPhoto => ({
  kind, blob: bytes(`main-${label}`), thumb: bytes(`thumb-${label}`), width: 1600, height: 1200,
});
const form = (title: string, over = {}) => ({
  ...emptyForm(1), occurredAt: '2026-12-01T10:00', schoolId: 2, buildingId: 16, categoryId: 1,
  urgency: '高' as const, title, ...over,
});
const text = async (b: Blob) => new TextDecoder().decode(await b.arrayBuffer());

async function sampleDB() {
  const db = await freshDB();
  await createRecord(db, form('照明', { amount: '12000' }), [photo('a'), photo('b', '対応後')], 100);
  await createRecord(db, form('雨漏り'), [], 200);
  const r3 = await createRecord(db, form('扉'), [photo('c')], 300);
  await db.records.delete(r3.id); // 削除済み（番号 0003 は使用済み）
  await db.photos.where('recordId').equals(r3.id).delete();
  await addMaster(db, 'staff', '佐藤');
  await db.settings.put({ key: 'overdueDays', value: 45 });
  await saveDraft(db, draftKey(), form('書きかけ'), []);
  return db;
}

describe('バックアップの作成', () => {
  it('ファイル名に日時が入る', () => {
    expect(backupFileName(new Date(2026, 11, 1, 9, 5))).toBe('施設修繕記録_バックアップ_20261201_0905.zip');
  });

  it('zip に data.json と写真が入る（一時保存は入らない）', async () => {
    const db = await sampleDB();
    const zip = await createBackup(db, '0.1.0', 1234);
    const entries = unzipSync(zip);
    const data = JSON.parse(new TextDecoder().decode(entries['data.json']));
    expect(data).toMatchObject({ app: 'shisetsu-shuzen', format: 1, appVersion: '0.1.0', exportedAt: 1234 });
    expect(data.records).toHaveLength(2);
    expect(data.photos).toHaveLength(2);
    expect(Object.keys(entries).filter((k) => k.startsWith('photos/'))).toHaveLength(4);
    expect(data.settings.map((s: { key: string }) => s.key)).not.toContain('draft:new');
  });
});

describe('復元', () => {
  it('バックアップ → 別の端末（空のアプリ）に復元 → 同じ内容になる', async () => {
    const src = await sampleDB();
    const zip = await createBackup(src, '0.1.0', 5000);

    const dst = await freshDB(false);
    await seedIfEmpty(dst); // 新しいスマホで初めて開いた状態
    await restoreBackup(dst, readBackup(zip));

    const recs = await dst.records.orderBy('id').toArray();
    expect(recs.map((r) => [r.no, r.title, r.amount])).toEqual([
      ['2026-0001', '照明', 12000],
      ['2026-0002', '雨漏り', null],
    ]);
    const photos = await loadPhotos(dst, recs[0].id!);
    expect(photos.map((p) => p.kind)).toEqual(['対応前', '対応後']);
    expect(await text(photos[0].blob)).toBe('main-a');
    expect(await text(photos[1].thumb)).toBe('thumb-b');
    expect((await dst.staff.toArray()).map((s) => s.name)).toEqual(['吉田', '佐藤']);
    expect((await dst.settings.get('overdueDays'))?.value).toBe(45);
    // 最終バックアップ日時は、そのバックアップの作成日時になる
    expect(await getLastBackupAt(dst)).toBe(5000);
    // 次の番号は削除済みの 0003 を飛ばして 0004
    expect((await createRecord(dst, form('新規'))).no).toBe('2026-0004');
  });

  it('復元すると、今のデータはすべて置き換わる（一時保存も消える）', async () => {
    const src = await sampleDB();
    const zip = await createBackup(src, '0.1.0');
    const dst = await freshDB();
    await createRecord(dst, form('消えるデータ'), [photo('x')]);
    await saveDraft(dst, draftKey(), form('消える下書き'), []);

    await restoreBackup(dst, readBackup(zip));
    expect((await dst.records.toArray()).map((r) => r.title).sort()).toEqual(['照明', '雨漏り']);
    expect(await dst.photos.count()).toBe(2);
    expect(await loadDraft(dst, draftKey())).toBeNull();
  });

  it('このアプリのバックアップでないファイルは読み込まない', () => {
    expect(() => readBackup(strToU8('not a zip'))).toThrow(BackupError);
    expect(() => readBackup(zipSync({ 'hello.txt': strToU8('hi') }))).toThrow('data.json がありません');
    expect(() => readBackup(zipSync({ 'data.json': strToU8('{"app":"other"}') }))).toThrow('このアプリのバックアップファイルではありません');
    expect(() => readBackup(zipSync({ 'data.json': strToU8('{"app":"shisetsu-shuzen","format":99}') }))).toThrow('アプリを更新');
  });

  it('写真が欠けたファイルは読み込まない（今のデータは変更されない）', async () => {
    const src = await sampleDB();
    const entries = unzipSync(await createBackup(src, '0.1.0'));
    delete entries['photos/1.jpg'];
    expect(() => readBackup(zipSync(entries))).toThrow('写真');
  });
});

describe('バックアップのお知らせ', () => {
  const day = 86400000;
  it('記録がなければ出さない', () => {
    expect(backupReminder(null, 0, 7).show).toBe(false);
  });
  it('一度もバックアップしていなければ出す', () => {
    expect(backupReminder(null, 1, 7)).toEqual({ show: true, days: null });
  });
  it('設定した日数以上たったら出す', () => {
    const now = 100 * day;
    expect(backupReminder(now - 6 * day, 5, 7, now)).toEqual({ show: false, days: 6 });
    expect(backupReminder(now - 7 * day, 5, 7, now)).toEqual({ show: true, days: 7 });
  });
  it('保存した日時が記録される', async () => {
    const db = await freshDB();
    expect(await getLastBackupAt(db)).toBeNull();
    await markBackedUp(db, 999);
    expect(await getLastBackupAt(db)).toBe(999);
  });
});
