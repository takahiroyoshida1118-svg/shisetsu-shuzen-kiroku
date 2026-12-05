// バックアップ（全データと写真を1つの zip にまとめる）と復元
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { toDateOnly, type AppDB, type Building, type Counter, type MasterItem, type PhotoKind, type RecordItem, type Setting } from '../db';
import { ensureVendors } from '../seed';

export const BACKUP_APP = 'shisetsu-shuzen';
export const BACKUP_FORMAT = 1;
export const LAST_BACKUP_KEY = 'lastBackupAt';

interface PhotoEntry {
  id: number;
  recordId: number;
  order: number;
  kind: PhotoKind;
  width: number;
  height: number;
  file: string;
  thumb: string;
}

/** zip の中の data.json の形 */
export interface BackupData {
  app: typeof BACKUP_APP;
  format: number;
  appVersion: string;
  exportedAt: number;
  records: RecordItem[];
  schools: MasterItem[];
  buildings: Building[];
  staff: MasterItem[];
  categories: MasterItem[];
  /** v1.1 で追加。古いバックアップには無い */
  vendors?: MasterItem[];
  counters: Counter[];
  settings: Setting[];
  photos: PhotoEntry[];
}

/** 復元前に読み込んだ内容 */
export interface ParsedBackup {
  data: BackupData;
  photoBlobs: Map<number, { blob: Blob; thumb: Blob }>;
}

export class BackupError extends Error {}

/** バックアップに含めない設定（入力途中の一時保存・最終バックアップ日時） */
const isTransientSetting = (key: string) => key.startsWith('draft:') || key === LAST_BACKUP_KEY;

export function backupFileName(now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `施設修繕記録_バックアップ_${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}_${p(now.getHours())}${p(now.getMinutes())}.zip`;
}

/** 全データと写真を zip にする */
export async function createBackup(db: AppDB, appVersion: string, now = Date.now()): Promise<Uint8Array> {
  const data = await db.transaction(
    'r',
    [db.records, db.photos, db.schools, db.buildings, db.staff, db.categories, db.vendors, db.counters, db.settings],
    async () => ({
      records: await db.records.toArray(),
      photos: await db.photos.toArray(),
      schools: await db.schools.toArray(),
      buildings: await db.buildings.toArray(),
      staff: await db.staff.toArray(),
      categories: await db.categories.toArray(),
      vendors: await db.vendors.toArray(),
      counters: await db.counters.toArray(),
      settings: (await db.settings.toArray()).filter((s) => !isTransientSetting(s.key)),
    }),
  );

  const files: Zippable = {};
  const photoEntries: PhotoEntry[] = [];
  for (const p of data.photos) {
    const file = `photos/${p.id}.jpg`;
    const thumb = `photos/${p.id}_thumb.jpg`;
    // 写真はもともと圧縮済みなので、zip では圧縮しない（速くするため）
    files[file] = [new Uint8Array(await p.blob.arrayBuffer()), { level: 0 }];
    files[thumb] = [new Uint8Array(await p.thumb.arrayBuffer()), { level: 0 }];
    photoEntries.push({ id: p.id!, recordId: p.recordId, order: p.order, kind: p.kind, width: p.width, height: p.height, file, thumb });
  }

  const json: BackupData = {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    appVersion,
    exportedAt: now,
    records: data.records,
    schools: data.schools,
    buildings: data.buildings,
    staff: data.staff,
    categories: data.categories,
    vendors: data.vendors,
    counters: data.counters,
    settings: data.settings,
    photos: photoEntries,
  };
  files['data.json'] = [strToU8(JSON.stringify(json)), { level: 6 }];
  return zipSync(files);
}

/** zip を読み込んで中身を確認する（まだデータベースは変更しない） */
export function readBackup(bytes: Uint8Array): ParsedBackup {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch {
    throw new BackupError('zipファイルとして読み込めませんでした。バックアップファイルを選んでください。');
  }
  const raw = entries['data.json'];
  if (!raw) throw new BackupError('このアプリのバックアップファイルではありません（data.json がありません）。');
  let data: BackupData;
  try {
    data = JSON.parse(strFromU8(raw));
  } catch {
    throw new BackupError('バックアップファイルが壊れています（data.json を読めません）。');
  }
  if (data.app !== BACKUP_APP) throw new BackupError('このアプリのバックアップファイルではありません。');
  if (typeof data.format !== 'number' || data.format > BACKUP_FORMAT)
    throw new BackupError('新しいバージョンのアプリで作られたバックアップです。先にアプリを更新してください。');
  for (const k of ['records', 'schools', 'buildings', 'staff', 'categories', 'counters', 'settings', 'photos'] as const) {
    if (!Array.isArray(data[k])) throw new BackupError(`バックアップファイルが壊れています（${k} がありません）。`);
  }

  const photoBlobs = new Map<number, { blob: Blob; thumb: Blob }>();
  for (const p of data.photos) {
    const main = entries[p.file];
    const thumb = entries[p.thumb];
    if (!main || !thumb) throw new BackupError(`バックアップファイルが壊れています（写真 ${p.file} がありません）。`);
    photoBlobs.set(p.id, {
      blob: new Blob([main as BlobPart], { type: 'image/jpeg' }),
      thumb: new Blob([thumb as BlobPart], { type: 'image/jpeg' }),
    });
  }
  return { data, photoBlobs };
}

/** 今のデータをすべて消して、バックアップの内容に置き換える */
export async function restoreBackup(db: AppDB, parsed: ParsedBackup): Promise<void> {
  const { data, photoBlobs } = parsed;
  await db.transaction(
    'rw',
    [db.records, db.photos, db.schools, db.buildings, db.staff, db.categories, db.vendors, db.counters, db.settings],
    async () => {
      await Promise.all([
        db.records.clear(), db.photos.clear(), db.schools.clear(), db.buildings.clear(),
        db.staff.clear(), db.categories.clear(), db.vendors.clear(), db.counters.clear(), db.settings.clear(),
      ]);
      await db.schools.bulkAdd(data.schools);
      await db.buildings.bulkAdd(data.buildings);
      await db.staff.bulkAdd(data.staff);
      await db.categories.bulkAdd(data.categories);
      await db.counters.bulkAdd(data.counters);
      await db.settings.bulkPut(data.settings.filter((s) => !isTransientSetting(s.key)));
      if (Array.isArray(data.vendors)) await db.vendors.bulkAdd(data.vendors);
      // v1.0 のバックアップの発生日時（日時）は、発生日（日付だけ）に直して入れる
      await db.records.bulkAdd(data.records.map((r) => ({ ...r, occurredAt: toDateOnly(r.occurredAt) })));
      await db.photos.bulkAdd(
        data.photos.map((p) => ({
          id: p.id,
          recordId: p.recordId,
          order: p.order,
          kind: p.kind,
          width: p.width,
          height: p.height,
          ...photoBlobs.get(p.id)!,
        })),
      );
      // 復元した内容は、そのバックアップの時点で保存済みのもの
      await db.settings.put({ key: LAST_BACKUP_KEY, value: data.exportedAt });
    },
  );
  // 業者の一覧が入っていない古いバックアップなら、初期の業者一覧を入れる
  await ensureVendors(db);
}

/** バックアップを保存できたら日時を記録する */
export async function markBackedUp(db: AppDB, at = Date.now()) {
  await db.settings.put({ key: LAST_BACKUP_KEY, value: at });
}

export async function getLastBackupAt(db: AppDB): Promise<number | null> {
  const v = (await db.settings.get(LAST_BACKUP_KEY))?.value;
  return typeof v === 'number' ? v : null;
}

/**
 * お知らせを出すか判定する。
 * 記録が1件以上あり、「一度もバックアップしていない」か「最後のバックアップから指定日数以上」のとき。
 */
export function backupReminder(
  lastBackupAt: number | null,
  recordCount: number,
  reminderDays: number,
  now = Date.now(),
): { show: boolean; days: number | null } {
  if (recordCount === 0) return { show: false, days: null };
  if (lastBackupAt == null) return { show: true, days: null };
  const days = Math.floor((now - lastBackupAt) / 86400000);
  return { show: days >= reminderDays, days };
}
