// 入力途中の内容の一時保存（アプリを閉じても消えないように）
import type { AppDB } from '../db';
import type { FormPhoto, RecordForm } from './records';

export interface Draft {
  form: RecordForm;
  photos: FormPhoto[];
  savedAt: number;
}

/** 新規登録は 'new'、編集は記録の id ごとに保存する */
export function draftKey(recordId?: number): string {
  return recordId == null ? 'draft:new' : `draft:edit:${recordId}`;
}

export async function saveDraft(db: AppDB, key: string, form: RecordForm, photos: FormPhoto[]) {
  const value: Draft = { form, photos, savedAt: Date.now() };
  await db.settings.put({ key, value });
}

export async function loadDraft(db: AppDB, key: string): Promise<Draft | null> {
  const row = await db.settings.get(key);
  return (row?.value as Draft | undefined) ?? null;
}

export async function clearDraft(db: AppDB, key: string) {
  await db.settings.delete(key);
}
