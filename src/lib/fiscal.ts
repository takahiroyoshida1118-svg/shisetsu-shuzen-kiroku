// 年度と管理番号のルール

/**
 * 発生日時から年度を求める（4月始まり）。
 * 例: "2027-02-10T09:00" → 2026, "2026-04-01T00:00" → 2026
 */
export function fiscalYearOf(dateTime: string): number {
  const year = Number(dateTime.slice(0, 4));
  const month = Number(dateTime.slice(5, 7));
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error(`日付の形式が正しくありません: ${dateTime}`);
  }
  return month < 4 ? year - 1 : year;
}

/** 管理番号の文字列を作る 例: (2026, 1) → "2026-0001" */
export function formatRecordNo(fy: number, seq: number): string {
  return `${fy}-${String(seq).padStart(4, '0')}`;
}

/** 現在の日時を "YYYY-MM-DDTHH:mm" で返す（入力欄の初期値用） */
export function nowLocalDateTime(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 今日の日付を "YYYY-MM-DD" で返す */
export function todayLocalDate(d: Date = new Date()): string {
  return nowLocalDateTime(d).slice(0, 10);
}
