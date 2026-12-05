// データベース（スマホ内の IndexedDB）の定義
import Dexie, { type Table } from 'dexie';

export const URGENCIES = ['高', '中', '低'] as const;
export type Urgency = (typeof URGENCIES)[number];
export const URGENCY_LABELS: Record<Urgency, string> = {
  高: '高（安全に関わる・授業に支障）',
  中: '中',
  低: '低',
};

export const STATUSES = ['未対応', '対応中', '業者手配済', '完了', '保留'] as const;
export type Status = (typeof STATUSES)[number];

export const PHOTO_KINDS = ['対応前', '対応後'] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

/** マスタ（学校・担当者・分類）の共通形 */
export interface MasterItem {
  id?: number;
  name: string;
  order: number;
  /** false のものは選択肢に出さない（過去の記録の表示には使う） */
  active: boolean;
}

export interface Building extends MasterItem {
  schoolId: number;
}

/** 不具合・修繕記録 1件 */
export interface RecordItem {
  id?: number;
  /** 管理番号 例: 2026-0001 */
  no: string;
  /** 年度（4月始まり） */
  fy: number;
  /** 年度内の連番 */
  seq: number;
  /** 発生日 "YYYY-MM-DD"（v1.0 では "YYYY-MM-DDTHH:mm" だったものを v2 で日付だけに移行） */
  occurredAt: string;
  schoolId: number;
  buildingId: number;
  location: string;
  categoryId: number;
  urgency: Urgency;
  staffId: number;
  reporter: string;
  /** 内容（件名） */
  title: string;
  situation: string;
  detail: string;
  vendorContacted: boolean;
  vendorName: string;
  /** "YYYY-MM-DD" または "" */
  vendorContactDate: string;
  vendorContact: string;
  /** 見積金額／実費（円）。未入力は null */
  amount: number | null;
  status: Status;
  /** "YYYY-MM-DD" または "" */
  completedDate: string;
  result: string;
  note: string;
  /** 登録日時・更新日時（ミリ秒） */
  createdAt: number;
  updatedAt: number;
}

export interface Photo {
  id?: number;
  recordId: number;
  order: number;
  kind: PhotoKind;
  /** 長辺1600pxに縮小したJPEG（位置情報なし） */
  blob: Blob;
  /** 一覧・Excel用の小さいサムネイル */
  thumb: Blob;
  width: number;
  height: number;
}

export interface Setting {
  key: string;
  value: unknown;
}

export interface Counter {
  fy: number;
  last: number;
}

export const DB_NAME = 'shisetsu-shuzen';

/** "2026-12-01T09:30" → "2026-12-01"（すでに日付だけならそのまま） */
export function toDateOnly(s: string): string {
  return (s ?? '').slice(0, 10);
}

export class AppDB extends Dexie {
  records!: Table<RecordItem, number>;
  photos!: Table<Photo, number>;
  schools!: Table<MasterItem, number>;
  buildings!: Table<Building, number>;
  staff!: Table<MasterItem, number>;
  categories!: Table<MasterItem, number>;
  /** 業者名の選択肢（記録には名前の文字そのものを保存する） */
  vendors!: Table<MasterItem, number>;
  settings!: Table<Setting, string>;
  counters!: Table<Counter, number>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(1).stores({
      records:
        '++id, &no, occurredAt, schoolId, buildingId, categoryId, staffId, urgency, status, vendorContacted, updatedAt',
      photos: '++id, recordId',
      schools: '++id, order',
      buildings: '++id, schoolId, order',
      staff: '++id, order',
      categories: '++id, order',
      settings: 'key',
      counters: 'fy',
    });
    // v2：業者マスタを追加。発生日時を発生日（日付だけ）に変更
    this.version(2)
      .stores({ vendors: '++id, order' })
      .upgrade(async (tx) => {
        await tx.table('records').toCollection().modify((r: RecordItem) => {
          r.occurredAt = toDateOnly(r.occurredAt);
        });
        // 入力途中の一時保存も同じように直す
        await tx.table('settings').toCollection().modify((s: Setting) => {
          const v = s.value as { form?: { occurredAt?: string } } | undefined;
          if (s.key.startsWith('draft:') && v?.form?.occurredAt) v.form.occurredAt = toDateOnly(v.form.occurredAt);
        });
      });
  }
}

export const db = new AppDB();
