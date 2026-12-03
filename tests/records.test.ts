import { afterEach, describe, expect, it } from 'vitest';
import { AppDB } from '../src/db';
import { seedIfEmpty } from '../src/seed';
import {
  createRecord,
  deleteRecord,
  emptyForm,
  loadPhotos,
  parseAmount,
  updateRecord,
  validateForm,
  ValidationError,
  vendorSuggestions,
  type FormPhoto,
  type RecordForm,
} from '../src/data/records';
import { clearDraft, draftKey, loadDraft, saveDraft } from '../src/data/draft';
import { fitSize } from '../src/lib/image';

let n = 0;
const dbs: AppDB[] = [];
async function freshDB() {
  const db = new AppDB(`rec-${Date.now()}-${n++}`);
  dbs.push(db);
  await seedIfEmpty(db);
  return db;
}
afterEach(async () => {
  for (const db of dbs.splice(0)) await db.delete();
});

function validForm(over: Partial<RecordForm> = {}): RecordForm {
  return {
    ...emptyForm(1),
    occurredAt: '2026-12-03T10:30',
    schoolId: 1,
    buildingId: 1,
    categoryId: 1,
    urgency: '高',
    title: '理科室の照明が点かない',
    ...over,
  };
}

const photo = (kind: FormPhoto['kind'] = '対応前'): FormPhoto => ({
  kind,
  blob: new Blob(['main'], { type: 'image/jpeg' }),
  thumb: new Blob(['thumb'], { type: 'image/jpeg' }),
  width: 1600,
  height: 1200,
});

describe('入力チェック', () => {
  it('空のフォームは必須項目がすべてエラー（上から順）', () => {
    const errors = validateForm({ ...emptyForm(), occurredAt: '' });
    expect(errors.map((e) => e.field)).toEqual([
      'occurredAt', 'schoolId', 'buildingId', 'categoryId', 'urgency', 'staffId', 'title',
    ]);
    expect(errors.find((e) => e.field === 'schoolId')?.message).toBe('学校名を選んでください');
    expect(errors.find((e) => e.field === 'title')?.message).toBe('内容を入力してください');
  });

  it('正しく入力すればエラーなし', () => {
    expect(validateForm(validForm())).toEqual([]);
  });

  it('業者連絡「済」なら業者名が必須、「未」なら不要', () => {
    expect(validateForm(validForm({ vendorContacted: true })).map((e) => e.field)).toEqual(['vendorName']);
    expect(validateForm(validForm({ vendorContacted: true, vendorName: '〇〇電気' }))).toEqual([]);
    expect(validateForm(validForm({ vendorContacted: false, vendorName: '' }))).toEqual([]);
  });

  it('内容が空白だけならエラー', () => {
    expect(validateForm(validForm({ title: '   ' })).map((e) => e.field)).toEqual(['title']);
  });

  it('金額は数字のみ（カンマ・全角・円は許容）', () => {
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('12,000')).toBe(12000);
    expect(parseAmount('１２０００円')).toBe(12000);
    expect(parseAmount('¥3,500')).toBe(3500);
    expect(parseAmount('abc')).toBeNaN();
    expect(validateForm(validForm({ amount: '1万' })).map((e) => e.field)).toEqual(['amount']);
  });

  it('写真は5枚まで', () => {
    const six = Array.from({ length: 6 }, () => photo());
    expect(validateForm(validForm(), six).map((e) => e.field)).toEqual(['photos']);
    expect(validateForm(validForm(), six.slice(0, 5))).toEqual([]);
  });
});

describe('登録・更新・削除', () => {
  it('登録すると管理番号と登録日時が付く', async () => {
    const db = await freshDB();
    const r = await createRecord(db, validForm({ amount: '12,000' }), [], 1000);
    expect(r.no).toBe('2026-0001');
    const saved = await db.records.get(r.id);
    expect(saved).toMatchObject({
      no: '2026-0001', fy: 2026, seq: 1, title: '理科室の照明が点かない',
      amount: 12000, status: '未対応', createdAt: 1000, updatedAt: 1000,
    });
  });

  it('必須項目が足りないと保存されない', async () => {
    const db = await freshDB();
    await expect(createRecord(db, validForm({ title: '' }))).rejects.toBeInstanceOf(ValidationError);
    expect(await db.records.count()).toBe(0);
    // 番号も消費されない
    expect((await createRecord(db, validForm())).no).toBe('2026-0001');
  });

  it('「未」で保存すると業者の欄は空になる', async () => {
    const db = await freshDB();
    const r = await createRecord(db, validForm({ vendorContacted: false, vendorName: '消し忘れ', vendorContact: 'x' }));
    const saved = await db.records.get(r.id);
    expect(saved?.vendorName).toBe('');
    expect(saved?.vendorContact).toBe('');
  });

  it('更新しても管理番号と登録日時は変わらず、更新日時が変わる', async () => {
    const db = await freshDB();
    const r = await createRecord(db, validForm(), [], 1000);
    await updateRecord(db, r.id, validForm({ title: '変更後', occurredAt: '2027-05-01T09:00', status: '完了', completedDate: '2027-05-02' }), [], 2000);
    const saved = await db.records.get(r.id);
    expect(saved).toMatchObject({ no: '2026-0001', title: '変更後', status: '完了', completedDate: '2027-05-02', createdAt: 1000, updatedAt: 2000 });
  });

  it('写真の追加・区分変更・削除', async () => {
    const db = await freshDB();
    const r = await createRecord(db, validForm(), [photo('対応前'), photo('対応前')]);
    let photos = await loadPhotos(db, r.id);
    expect(photos.map((p) => p.kind)).toEqual(['対応前', '対応前']);

    // 1枚目を外し、2枚目を「対応後」にし、新しい写真を1枚追加
    const kept: FormPhoto = { ...photos[1], kind: '対応後' };
    await updateRecord(db, r.id, validForm(), [kept, photo('対応後')]);
    photos = await loadPhotos(db, r.id);
    expect(photos).toHaveLength(2);
    expect(photos[0].id).toBe(kept.id);
    expect(photos.map((p) => [p.order, p.kind])).toEqual([[0, '対応後'], [1, '対応後']]);
    expect(await db.photos.count()).toBe(2);
  });

  it('削除すると写真も消え、番号は再利用しない', async () => {
    const db = await freshDB();
    const r1 = await createRecord(db, validForm(), [photo()]);
    await deleteRecord(db, r1.id);
    expect(await db.records.count()).toBe(0);
    expect(await db.photos.count()).toBe(0);
    expect((await createRecord(db, validForm())).no).toBe('2026-0002');
  });

  it('業者名の入力候補は重複なし・最近使った順', async () => {
    const db = await freshDB();
    await createRecord(db, validForm({ vendorContacted: true, vendorName: 'A電気' }), [], 1);
    await createRecord(db, validForm({ vendorContacted: true, vendorName: 'B設備' }), [], 2);
    await createRecord(db, validForm({ vendorContacted: true, vendorName: 'A電気' }), [], 3);
    await createRecord(db, validForm(), [], 4);
    expect(await vendorSuggestions(db)).toEqual(['A電気', 'B設備']);
  });
});

describe('入力途中の一時保存', () => {
  it('保存・読み込み・削除ができ、新規と編集は別々に保存される', async () => {
    const db = await freshDB();
    await saveDraft(db, draftKey(), validForm({ title: '書きかけ' }), [photo()]);
    await saveDraft(db, draftKey(5), validForm({ title: '編集中' }), []);
    const d = await loadDraft(db, draftKey());
    expect(d?.form.title).toBe('書きかけ');
    expect(d?.photos).toHaveLength(1);
    expect((await loadDraft(db, draftKey(5)))?.form.title).toBe('編集中');
    await clearDraft(db, draftKey());
    expect(await loadDraft(db, draftKey())).toBeNull();
    expect(await loadDraft(db, draftKey(5))).not.toBeNull();
  });
});

describe('写真の縮小サイズ', () => {
  it('長辺1600pxに縮める（縦横比はそのまま）', () => {
    expect(fitSize(4032, 3024, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitSize(3024, 4032, 1600)).toEqual({ width: 1200, height: 1600 });
  });
  it('小さい写真は拡大しない', () => {
    expect(fitSize(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });
});
