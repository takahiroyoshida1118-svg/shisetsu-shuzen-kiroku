import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import type { MasterItem, Photo, RecordItem } from '../src/db';
import { EMPTY_FILTER, type NameLookup } from '../src/data/filter';
import { computeSummary, describeFilter } from '../src/data/summary';
import { buildWorkbook, excelFileName, toExcelDate } from '../src/lib/excel';

const schools: MasterItem[] = [
  { id: 1, name: '横浜隼人中学・高等学校', order: 0, active: true },
  { id: 2, name: '秀英高等学校', order: 1, active: true },
  { id: 3, name: '閉校した学校', order: 2, active: false },
];
const categories: MasterItem[] = [
  { id: 1, name: '電気', order: 0, active: true },
  { id: 2, name: '空調', order: 1, active: true },
];
const names: NameLookup = {
  schoolName: (id) => schools.find((s) => s.id === id)?.name ?? '',
  buildingName: (id) => ({ 1: '本館', 2: '1号館' })[id] ?? '',
  staffName: () => '吉田',
  categoryName: (id) => categories.find((c) => c.id === id)?.name ?? '',
};

function rec(id: number, over: Partial<RecordItem> = {}): RecordItem {
  return {
    id, no: `2026-${String(id).padStart(4, '0')}`, fy: 2026, seq: id,
    occurredAt: '2026-12-01T09:30', schoolId: 1, buildingId: 1, location: '3階 理科室', categoryId: 1,
    urgency: '中', staffId: 1, reporter: '', title: `件名${id}`, situation: '', detail: '',
    vendorContacted: false, vendorName: '', vendorContactDate: '', vendorContact: '', amount: null,
    status: '未対応', completedDate: '', result: '', note: '',
    createdAt: new Date(2026, 11, 1, 10, 0).getTime(), updatedAt: new Date(2026, 11, 2, 11, 0).getTime(),
    ...over,
  };
}

const records = [
  rec(1, { urgency: '高', amount: 12000 }),
  rec(2, { schoolId: 2, categoryId: 2, status: '完了', completedDate: '2026-12-03', amount: 85000, vendorContacted: true, vendorName: 'ABC空調', vendorContactDate: '2026-12-02' }),
  rec(3, { schoolId: 2, categoryId: 1, status: '対応中' }),
];

const photo = (recordId: number, order: number, kind: Photo['kind']): Photo => ({
  id: recordId * 10 + order, recordId, order, kind,
  blob: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' }),
  thumb: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' }),
  width: 320, height: 240,
});

async function build(withPhotos: boolean) {
  const photos = new Map<number, Photo[]>();
  if (withPhotos) {
    photos.set(1, [photo(1, 0, '対応前'), photo(1, 1, '対応後')]);
    photos.set(2, [photo(2, 0, '対応後')]);
  }
  const buf = await buildWorkbook({
    records, photos, names, schools, categories,
    filterText: 'なし（全件）', now: new Date(2026, 11, 1, 15, 30),
  });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  return wb;
}

const headers = (ws: ExcelJS.Worksheet) => (ws.getRow(1).values as unknown[]).slice(1);
const colOf = (ws: ExcelJS.Worksheet, name: string) => headers(ws).indexOf(name) + 1;

describe('Excel：ファイル名・日付', () => {
  it('ファイル名は 施設修繕記録_YYYYMMDD.xlsx', () => {
    expect(excelFileName(new Date(2026, 11, 1))).toBe('施設修繕記録_20261201.xlsx');
  });
  it('日付は見たままの日時になる', () => {
    expect(toExcelDate('2026-12-01T09:30')?.toISOString()).toBe('2026-12-01T09:30:00.000Z');
    expect(toExcelDate('')).toBeNull();
  });
});

describe('Excel：記録一覧シート', () => {
  it('シート名と、全項目の見出し・1件1行', async () => {
    const wb = await build(true);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['記録一覧', '集計']);
    const ws = wb.getWorksheet('記録一覧')!;
    const h = headers(ws);
    for (const name of ['管理番号', '発生日時', '学校名', '校舎名', '場所詳細', '分類', '緊急度', '担当者',
      '発見者・報告者', '内容', '状況', '詳細', '業者連絡', '業者名', '業者連絡日', '業者担当者・連絡先',
      '見積金額／実費（円）', '対応状況', '完了日', '対応内容・結果', '備考', '写真1', '写真5', '登録日時', '更新日時']) {
      expect(h).toContain(name);
    }
    expect(ws.actualRowCount).toBe(4);
    expect(ws.getRow(2).getCell(1).value).toBe('2026-0001');
    expect(ws.getRow(3).getCell(colOf(ws, '学校名')).value).toBe('秀英高等学校');
    expect(ws.getRow(3).getCell(colOf(ws, '業者連絡')).value).toBe('済');
  });

  it('見出し行の固定とオートフィルタ', async () => {
    const ws = (await build(true)).getWorksheet('記録一覧')!;
    expect(ws.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    expect(ws.autoFilter).toBeTruthy();
  });

  it('日付と金額の書式', async () => {
    const ws = (await build(true)).getWorksheet('記録一覧')!;
    const occurred = ws.getRow(2).getCell(colOf(ws, '発生日時'));
    expect(occurred.value).toBeInstanceOf(Date);
    expect(occurred.numFmt).toBe('yyyy/mm/dd hh:mm');
    expect((occurred.value as Date).toISOString()).toBe('2026-12-01T09:30:00.000Z');
    const done = ws.getRow(3).getCell(colOf(ws, '完了日'));
    expect(done.numFmt).toBe('yyyy/mm/dd');
    const amount = ws.getRow(3).getCell(colOf(ws, '見積金額／実費（円）'));
    expect(amount.value).toBe(85000);
    expect(amount.numFmt).toBe('#,##0');
    // 未入力の日付・金額は空欄
    expect(ws.getRow(4).getCell(colOf(ws, '完了日')).value).toBeNull();
    expect(ws.getRow(4).getCell(colOf(ws, '見積金額／実費（円）')).value).toBeNull();
  });

  it('写真がサムネイルとして各行に埋め込まれ、行の高さが調整される', async () => {
    const ws = (await build(true)).getWorksheet('記録一覧')!;
    const images = ws.getImages();
    expect(images).toHaveLength(3);
    const c1 = colOf(ws, '写真1');
    // 1件目（2行目）に2枚、2件目（3行目）に1枚
    const rowsOf = images.map((im) => Math.floor(im.range.tl.nativeRow) + 1).sort();
    expect(rowsOf).toEqual([2, 2, 3]);
    expect(ws.getRow(2).getCell(c1).value).toBe('対応前');
    expect(ws.getRow(2).getCell(c1 + 1).value).toBe('対応後');
    expect(ws.getRow(2).height).toBeGreaterThan(60);
    expect(ws.getRow(2).getCell(colOf(ws, '写真枚数')).value).toBe(2);
  });

  it('写真を埋め込まない場合は写真の列を作らない', async () => {
    const ws = (await build(false)).getWorksheet('記録一覧')!;
    expect(ws.getImages()).toHaveLength(0);
    expect(headers(ws)).not.toContain('写真1');
  });
});

describe('Excel：集計シート', () => {
  it('学校別×対応状況、分類別、金額の合計', async () => {
    const ws = (await build(false)).getWorksheet('集計')!;
    const rows: unknown[][] = [];
    ws.eachRow((row) => rows.push((row.values as unknown[]).slice(1)));
    const find = (first: string, after = 0) => rows.slice(after).find((r) => r[0] === first)!;

    expect(find('対象件数')[1]).toBe(3);
    expect(find('金額の合計')[1]).toBe(97000);
    expect(find('学校名')).toEqual(['学校名', '未対応', '対応中', '業者手配済', '完了', '保留', '合計', '金額合計（円）']);
    expect(find('横浜隼人中学・高等学校')).toEqual(['横浜隼人中学・高等学校', 1, 0, 0, 0, 0, 1, 12000]);
    expect(find('秀英高等学校')).toEqual(['秀英高等学校', 0, 1, 0, 1, 0, 2, 85000]);
    // 非表示で記録もない学校は出さない
    expect(rows.find((r) => r[0] === '閉校した学校')).toBeUndefined();
    const catStart = rows.findIndex((r) => r[0] === '分類');
    expect(find('電気', catStart)).toEqual(['電気', 2, 12000]);
    expect(find('空調', catStart)).toEqual(['空調', 1, 85000]);
    expect(find('合計', catStart)).toEqual(['合計', 3, 97000]);
  });

  it('集計の計算', () => {
    const s = computeSummary(records, schools, categories);
    expect(s.schoolTotal.total).toBe(3);
    expect(s.schoolTotal.byStatus).toMatchObject({ 未対応: 1, 対応中: 1, 完了: 1 });
    expect(s.schools.map((x) => x.name)).toEqual(['横浜隼人中学・高等学校', '秀英高等学校']);
  });

  it('絞り込み条件の説明文', () => {
    expect(describeFilter(EMPTY_FILTER, names)).toBe('なし（全件）');
    expect(describeFilter({ ...EMPTY_FILTER, from: '2026-04-01', to: '2027-03-31', schoolId: 2, status: '未完了', keyword: ' 照明 ' }, names))
      .toBe('期間：2026/04/01〜2027/03/31、学校：秀英高等学校、対応状況：未完了、キーワード：「照明」');
  });
});
