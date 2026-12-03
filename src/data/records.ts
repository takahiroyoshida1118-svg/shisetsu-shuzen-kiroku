// 記録の登録・更新・削除と、入力チェック
import type { AppDB, Photo, PhotoKind, RecordItem, Status, Urgency } from '../db';
import { STATUSES, URGENCIES } from '../db';
import { nowLocalDateTime } from '../lib/fiscal';
import { takeNextNumber } from '../lib/numbering';

/** 入力フォームの中身（未選択は 0 や ''、金額は入力された文字のまま） */
export interface RecordForm {
  occurredAt: string;
  schoolId: number;
  buildingId: number;
  location: string;
  categoryId: number;
  urgency: Urgency | '';
  staffId: number;
  reporter: string;
  title: string;
  situation: string;
  detail: string;
  vendorContacted: boolean;
  vendorName: string;
  vendorContactDate: string;
  vendorContact: string;
  amount: string;
  status: Status | '';
  completedDate: string;
  result: string;
  note: string;
}

/** フォーム上の写真（保存済みのものは id を持つ） */
export interface FormPhoto {
  id?: number;
  kind: PhotoKind;
  blob: Blob;
  thumb: Blob;
  width: number;
  height: number;
}

export const MAX_PHOTOS = 5;

export type FieldName = keyof RecordForm | 'photos';

/** 画面に表示する項目名 */
export const FIELD_LABELS: Record<FieldName, string> = {
  occurredAt: '発生日時',
  schoolId: '学校名',
  buildingId: '校舎名',
  location: '場所詳細',
  categoryId: '分類',
  urgency: '緊急度',
  staffId: '担当者',
  reporter: '発見者・報告者',
  title: '内容',
  situation: '状況',
  detail: '詳細',
  vendorContacted: '業者連絡',
  vendorName: '業者名',
  vendorContactDate: '業者連絡日',
  vendorContact: '業者担当者・連絡先',
  amount: '見積金額／実費',
  status: '対応状況',
  completedDate: '完了日',
  result: '対応内容・結果',
  note: '備考',
  photos: '写真',
};

export function emptyForm(staffId = 0): RecordForm {
  return {
    occurredAt: nowLocalDateTime(),
    schoolId: 0,
    buildingId: 0,
    location: '',
    categoryId: 0,
    urgency: '',
    staffId,
    reporter: '',
    title: '',
    situation: '',
    detail: '',
    vendorContacted: false,
    vendorName: '',
    vendorContactDate: '',
    vendorContact: '',
    amount: '',
    status: '未対応',
    completedDate: '',
    result: '',
    note: '',
  };
}

export function formFromRecord(r: RecordItem): RecordForm {
  return {
    occurredAt: r.occurredAt,
    schoolId: r.schoolId,
    buildingId: r.buildingId,
    location: r.location,
    categoryId: r.categoryId,
    urgency: r.urgency,
    staffId: r.staffId,
    reporter: r.reporter,
    title: r.title,
    situation: r.situation,
    detail: r.detail,
    vendorContacted: r.vendorContacted,
    vendorName: r.vendorName,
    vendorContactDate: r.vendorContactDate,
    vendorContact: r.vendorContact,
    amount: r.amount == null ? '' : String(r.amount),
    status: r.status,
    completedDate: r.completedDate,
    result: r.result,
    note: r.note,
  };
}

/** "12,000" "１２０００円" などを数値にする。空欄は null、読めなければ NaN */
export function parseAmount(text: string): number | null {
  const s = text
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[,，円¥￥\s]/g, '');
  if (s === '') return null;
  if (!/^\d+$/.test(s)) return NaN;
  return Number(s);
}

export interface FieldError {
  field: FieldName;
  message: string;
}

/** 入力チェック。問題があった項目を、画面の上から順に返す */
export function validateForm(f: RecordForm, photos: FormPhoto[] = []): FieldError[] {
  const errors: FieldError[] = [];
  const need = (field: FieldName, ok: boolean) => {
    if (!ok) errors.push({ field, message: `${FIELD_LABELS[field]}を入力してください` });
  };
  const choose = (field: FieldName, ok: boolean) => {
    if (!ok) errors.push({ field, message: `${FIELD_LABELS[field]}を選んでください` });
  };

  if (!f.occurredAt) need('occurredAt', false);
  else if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(f.occurredAt))
    errors.push({ field: 'occurredAt', message: '発生日時の形式が正しくありません' });
  choose('schoolId', f.schoolId > 0);
  choose('buildingId', f.buildingId > 0);
  choose('categoryId', f.categoryId > 0);
  choose('urgency', (URGENCIES as readonly string[]).includes(f.urgency));
  choose('staffId', f.staffId > 0);
  need('title', f.title.trim() !== '');
  if (f.vendorContacted) need('vendorName', f.vendorName.trim() !== '');
  const amount = parseAmount(f.amount);
  if (amount !== null && Number.isNaN(amount))
    errors.push({ field: 'amount', message: '見積金額／実費は数字で入力してください（例：12000）' });
  choose('status', (STATUSES as readonly string[]).includes(f.status));
  if (photos.length > MAX_PHOTOS)
    errors.push({ field: 'photos', message: `写真は${MAX_PHOTOS}枚までです` });
  return errors;
}

type RecordFields = Omit<RecordItem, 'id' | 'no' | 'fy' | 'seq' | 'createdAt' | 'updatedAt'>;

/** フォームの値を保存用の形に変換（「未」のときは業者の欄を空にする） */
export function toRecordFields(f: RecordForm): RecordFields {
  const t = (s: string) => s.trim();
  return {
    occurredAt: f.occurredAt.slice(0, 16),
    schoolId: f.schoolId,
    buildingId: f.buildingId,
    location: t(f.location),
    categoryId: f.categoryId,
    urgency: f.urgency as Urgency,
    staffId: f.staffId,
    reporter: t(f.reporter),
    title: t(f.title),
    situation: f.situation.trim(),
    detail: f.detail.trim(),
    vendorContacted: f.vendorContacted,
    vendorName: f.vendorContacted ? t(f.vendorName) : '',
    vendorContactDate: f.vendorContacted ? f.vendorContactDate : '',
    vendorContact: f.vendorContacted ? t(f.vendorContact) : '',
    amount: parseAmount(f.amount),
    status: f.status as Status,
    completedDate: f.completedDate,
    result: f.result.trim(),
    note: f.note.trim(),
  };
}

export class ValidationError extends Error {
  constructor(public errors: FieldError[]) {
    super(errors.map((e) => e.message).join('\n'));
  }
}

async function savePhotos(db: AppDB, recordId: number, photos: FormPhoto[]) {
  const keepIds = new Set(photos.filter((p) => p.id != null).map((p) => p.id!));
  const existing = await db.photos.where('recordId').equals(recordId).primaryKeys();
  await db.photos.bulkDelete(existing.filter((id) => !keepIds.has(id)));
  for (const [order, p] of photos.entries()) {
    const row: Photo = {
      recordId,
      order,
      kind: p.kind,
      blob: p.blob,
      thumb: p.thumb,
      width: p.width,
      height: p.height,
    };
    if (p.id != null && keepIds.has(p.id)) await db.photos.update(p.id, { order, kind: p.kind });
    else await db.photos.add(row);
  }
}

/** 新規登録。管理番号を自動で振り、登録した記録の id と番号を返す */
export async function createRecord(
  db: AppDB,
  form: RecordForm,
  photos: FormPhoto[] = [],
  now = Date.now(),
): Promise<{ id: number; no: string }> {
  const errors = validateForm(form, photos);
  if (errors.length) throw new ValidationError(errors);
  const fields = toRecordFields(form);
  return db.transaction('rw', [db.records, db.counters, db.photos], async () => {
    const { fy, seq, no } = await takeNextNumber(db, fields.occurredAt);
    const id = await db.records.add({ ...fields, no, fy, seq, createdAt: now, updatedAt: now });
    await savePhotos(db, id, photos);
    return { id, no };
  });
}

/** 更新。管理番号は変わらない（発生日時の年度を変えても番号はそのまま） */
export async function updateRecord(
  db: AppDB,
  id: number,
  form: RecordForm,
  photos: FormPhoto[] = [],
  now = Date.now(),
): Promise<void> {
  const errors = validateForm(form, photos);
  if (errors.length) throw new ValidationError(errors);
  const fields = toRecordFields(form);
  await db.transaction('rw', [db.records, db.photos], async () => {
    const current = await db.records.get(id);
    if (!current) throw new Error('記録が見つかりません（削除された可能性があります）');
    await db.records.update(id, { ...fields, updatedAt: now });
    await savePhotos(db, id, photos);
  });
}

/** 削除（写真も一緒に消える）。管理番号は再利用しない */
export async function deleteRecord(db: AppDB, id: number): Promise<void> {
  await db.transaction('rw', [db.records, db.photos], async () => {
    await db.photos.where('recordId').equals(id).delete();
    await db.records.delete(id);
  });
}

/** 過去に入力した業者名（最近使った順・重複なし） */
export async function vendorSuggestions(db: AppDB): Promise<string[]> {
  const rows = await db.records.orderBy('updatedAt').reverse().toArray();
  const seen = new Set<string>();
  for (const r of rows) if (r.vendorName) seen.add(r.vendorName);
  return [...seen];
}

export async function loadPhotos(db: AppDB, recordId: number): Promise<Photo[]> {
  return db.photos.where('recordId').equals(recordId).sortBy('order');
}
