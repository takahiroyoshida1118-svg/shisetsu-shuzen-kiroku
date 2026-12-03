import { describe, expect, it } from 'vitest';
import { fiscalYearOf, formatRecordNo, nowLocalDateTime } from '../src/lib/fiscal';

describe('年度の判定（4月始まり）', () => {
  it('4月1日はその年の年度', () => {
    expect(fiscalYearOf('2026-04-01T00:00')).toBe(2026);
  });
  it('3月31日は前の年の年度', () => {
    expect(fiscalYearOf('2027-03-31T23:59')).toBe(2026);
  });
  it('1〜3月は前年度、12月は当年度', () => {
    expect(fiscalYearOf('2027-02-10T09:00')).toBe(2026);
    expect(fiscalYearOf('2026-12-01T09:00')).toBe(2026);
    expect(fiscalYearOf('2026-01-15T09:00')).toBe(2025);
  });
  it('おかしな日付はエラー', () => {
    expect(() => fiscalYearOf('')).toThrow();
    expect(() => fiscalYearOf('2026-13-01T00:00')).toThrow();
  });
});

describe('管理番号の形式', () => {
  it('4桁ゼロ埋め', () => {
    expect(formatRecordNo(2026, 1)).toBe('2026-0001');
    expect(formatRecordNo(2026, 123)).toBe('2026-0123');
    expect(formatRecordNo(2026, 12345)).toBe('2026-12345');
  });
});

describe('現在日時の初期値', () => {
  it('"YYYY-MM-DDTHH:mm" 形式', () => {
    expect(nowLocalDateTime(new Date(2026, 11, 3, 9, 5))).toBe('2026-12-03T09:05');
  });
});
