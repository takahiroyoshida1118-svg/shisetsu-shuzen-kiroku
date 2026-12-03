// 管理番号の自動採番
import type { AppDB } from '../db';
import { fiscalYearOf, formatRecordNo } from './fiscal';

/**
 * 発生日時の年度で次の管理番号を確保する。
 * 必ず db.counters を含むトランザクションの中で呼ぶこと（番号の重複を防ぐため）。
 * 一度使った番号は、記録を削除しても再利用しない。
 */
export async function takeNextNumber(
  db: AppDB,
  occurredAt: string,
): Promise<{ fy: number; seq: number; no: string }> {
  const fy = fiscalYearOf(occurredAt);
  const counter = await db.counters.get(fy);
  const seq = (counter?.last ?? 0) + 1;
  await db.counters.put({ fy, last: seq });
  return { fy, seq, no: formatRecordNo(fy, seq) };
}
