import { describe, expect, it } from 'vitest';
import type { RecordItem } from '../src/db';
import {
  applyFilter,
  countConditions,
  daysSince,
  EMPTY_FILTER,
  isOverdue,
  isUrgentOpen,
  type ListFilter,
  type NameLookup,
} from '../src/data/filter';

let nextId = 1;
function rec(over: Partial<RecordItem> = {}): RecordItem {
  const id = nextId++;
  return {
    id,
    no: `2026-${String(id).padStart(4, '0')}`,
    fy: 2026,
    seq: id,
    occurredAt: '2026-10-01T09:00',
    schoolId: 1,
    buildingId: 1,
    location: '',
    categoryId: 1,
    urgency: '中',
    staffId: 1,
    reporter: '',
    title: '件名',
    situation: '',
    detail: '',
    vendorContacted: false,
    vendorName: '',
    vendorContactDate: '',
    vendorContact: '',
    amount: null,
    status: '未対応',
    completedDate: '',
    result: '',
    note: '',
    createdAt: 0,
    updatedAt: 0,
    ...over,
  };
}

const names: NameLookup = {
  schoolName: (id) => ({ 1: '横浜隼人中学・高等学校', 2: '秀英高等学校' })[id] ?? '',
  buildingName: (id) => ({ 1: '本館', 2: '1号館' })[id] ?? '',
  staffName: () => '吉田',
  categoryName: (id) => ({ 1: '電気', 2: '空調' })[id] ?? '',
};

const f = (over: Partial<ListFilter>): ListFilter => ({ ...EMPTY_FILTER, ...over });
const titles = (rs: RecordItem[]) => rs.map((r) => r.title);

describe('絞り込み', () => {
  const data = [
    rec({ title: 'A', occurredAt: '2026-04-01T08:00', schoolId: 1, buildingId: 1, categoryId: 1, urgency: '高', status: '未対応' }),
    rec({ title: 'B', occurredAt: '2026-06-15T10:00', schoolId: 2, buildingId: 2, categoryId: 2, urgency: '低', status: '完了', vendorContacted: true, vendorName: 'ＡＢＣ空調' }),
    rec({ title: 'C', occurredAt: '2026-11-30T23:59', schoolId: 1, buildingId: 2, categoryId: 2, urgency: '中', status: '保留', staffId: 2 }),
    rec({ title: 'D', occurredAt: '2027-03-31T12:00', schoolId: 2, buildingId: 1, categoryId: 1, urgency: '高', status: '業者手配済', vendorContacted: true }),
  ];

  it('条件なしなら全件（発生日時の新しい順）', () => {
    expect(titles(applyFilter(data, EMPTY_FILTER))).toEqual(['D', 'C', 'B', 'A']);
  });
  it('期間（開始日・終了日を含む）', () => {
    expect(titles(applyFilter(data, f({ from: '2026-06-15', to: '2026-11-30' })))).toEqual(['C', 'B']);
    expect(titles(applyFilter(data, f({ from: '2027-01-01' })))).toEqual(['D']);
    expect(titles(applyFilter(data, f({ to: '2026-04-01' })))).toEqual(['A']);
  });
  it('学校・校舎・担当者・分類', () => {
    expect(titles(applyFilter(data, f({ schoolId: 1 })))).toEqual(['C', 'A']);
    expect(titles(applyFilter(data, f({ schoolId: 1, buildingId: 2 })))).toEqual(['C']);
    expect(titles(applyFilter(data, f({ staffId: 2 })))).toEqual(['C']);
    expect(titles(applyFilter(data, f({ categoryId: 2 })))).toEqual(['C', 'B']);
  });
  it('緊急度・対応状況・業者連絡', () => {
    expect(titles(applyFilter(data, f({ urgency: '高' })))).toEqual(['D', 'A']);
    expect(titles(applyFilter(data, f({ status: '完了' })))).toEqual(['B']);
    expect(titles(applyFilter(data, f({ status: '未完了' })))).toEqual(['D', 'C', 'A']);
    expect(titles(applyFilter(data, f({ vendor: '済' })))).toEqual(['D', 'B']);
    expect(titles(applyFilter(data, f({ vendor: '未' })))).toEqual(['C', 'A']);
  });
  it('複数条件はすべて満たすもの', () => {
    expect(titles(applyFilter(data, f({ urgency: '高', schoolId: 2 })))).toEqual(['D']);
  });
  it('条件の数を数える（キーワードは除く）', () => {
    expect(countConditions(f({ schoolId: 1, urgency: '高', keyword: 'x' }))).toBe(2);
  });
});

describe('キーワード検索', () => {
  const data = [
    rec({ title: '理科室の照明が点かない', location: '3階 理科室' }),
    rec({ title: '雨漏り', vendorName: 'ＡＢＣ防水', schoolId: 2 }),
    rec({ title: 'エアコン故障', note: '室外機から異音', categoryId: 2 }),
    rec({ title: '扉の不具合', no: '2026-0099' }),
  ];
  it('件名・場所・業者名・備考などから探す', () => {
    expect(titles(applyFilter(data, f({ keyword: '理科室' })))).toEqual(['理科室の照明が点かない']);
    expect(titles(applyFilter(data, f({ keyword: '異音' })))).toEqual(['エアコン故障']);
  });
  it('全角・半角、大文字・小文字を区別しない', () => {
    expect(titles(applyFilter(data, f({ keyword: 'abc' })))).toEqual(['雨漏り']);
    expect(titles(applyFilter(data, f({ keyword: '３階' })))).toEqual(['理科室の照明が点かない']);
  });
  it('学校名・分類名・管理番号でも探せる', () => {
    expect(titles(applyFilter(data, f({ keyword: '秀英' }), names))).toEqual(['雨漏り']);
    expect(titles(applyFilter(data, f({ keyword: '空調' }), names))).toEqual(['エアコン故障']);
    expect(titles(applyFilter(data, f({ keyword: '0099' }), names))).toEqual(['扉の不具合']);
  });
  it('スペース区切りは「すべて含む」', () => {
    expect(titles(applyFilter(data, f({ keyword: '理科室　照明' })))).toHaveLength(1);
    expect(titles(applyFilter(data, f({ keyword: '理科室 雨漏り' })))).toHaveLength(0);
  });
});

describe('強調表示', () => {
  const today = new Date(2026, 11, 3, 15, 0); // 2026/12/03

  it('経過日数は日付で数える', () => {
    expect(daysSince('2026-12-03T23:00', today)).toBe(0);
    expect(daysSince('2026-12-02T23:59', today)).toBe(1);
    expect(daysSince('2026-11-03T08:00', today)).toBe(30);
  });
  it('緊急度「高」で未完了は強調、完了したら強調しない', () => {
    expect(isUrgentOpen(rec({ urgency: '高', status: '対応中' }))).toBe(true);
    expect(isUrgentOpen(rec({ urgency: '高', status: '保留' }))).toBe(true);
    expect(isUrgentOpen(rec({ urgency: '高', status: '完了' }))).toBe(false);
    expect(isUrgentOpen(rec({ urgency: '中', status: '未対応' }))).toBe(false);
  });
  it('設定した日数以上「未完了」なら強調', () => {
    expect(isOverdue(rec({ occurredAt: '2026-11-03T08:00' }), 30, today)).toBe(true);
    expect(isOverdue(rec({ occurredAt: '2026-11-04T08:00' }), 30, today)).toBe(false);
    expect(isOverdue(rec({ occurredAt: '2026-01-01T08:00', status: '完了' }), 30, today)).toBe(false);
    expect(isOverdue(rec({ occurredAt: '2026-11-26T08:00' }), 7, today)).toBe(true);
  });
});
