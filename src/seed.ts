// 初期データ（最初に起動したときだけ登録される）
import type { AppDB } from './db';

export const INITIAL_SCHOOLS: { name: string; buildings: string[] }[] = [
  {
    name: '横浜隼人中学・高等学校',
    buildings: [
      '本館', '1号館', '3号館', '4号館', '5号館', '6号館', 'プール管理棟', '部室等',
      '第一グラウンド', '第二グラウンド', '野球場', '第1変電所', '第2変電所', '第3変電所', 'その他',
    ],
  },
  { name: '秀英高等学校', buildings: ['本館', '部室等', 'グラウンド', '変電所'] },
  { name: '清心女子高等学校', buildings: ['2号館', '3号館', '4号館', '5号館', '変電所'] },
  { name: '横浜高等教育専門学校', buildings: ['2号館', '3号館', '4号館', '5号館'] },
  { name: '大谷学園幼稚園', buildings: ['園舎'] },
  { name: '横浜隼人幼稚園', buildings: ['園舎'] },
  { name: '法人本部', buildings: ['秘書室', '総務部', '経理部', '第二駐車場'] },
];

export const INITIAL_STAFF = ['吉田'];

export const INITIAL_CATEGORIES = [
  '電気', '給排水・衛生', '空調', '建具・内装', '外装・屋根',
  '外構・植栽', '消防・防災', 'ICT・通信', '什器・備品', 'その他',
];

/** 業者名の選択肢（「設定」→「業者」で追加・名前変更・並べ替えできる） */
export const INITIAL_VENDORS = [
  '和光産業株式会社',
  '丸調空調設備株式会社',
  '関東電気保安協会',
  'ALSOK株式会社',
  'セコム株式会社',
  '株式会社金港スポーツ',
  '株式会社東海建物',
  '有限会社ワイズ電気',
];

const VENDORS_SEEDED_KEY = 'vendorsSeeded';

/**
 * 業者の選択肢を、最初の1回だけ登録する。
 * （v1.0 から更新した場合も、ここで登録される。ユーザーが全部消しても再登録はしない）
 */
export async function ensureVendors(db: AppDB): Promise<boolean> {
  return db.transaction('rw', [db.vendors, db.settings], async () => {
    if (await db.settings.get(VENDORS_SEEDED_KEY)) return false;
    if ((await db.vendors.count()) === 0) {
      await db.vendors.bulkAdd(INITIAL_VENDORS.map((name, i) => ({ name, order: i, active: true })));
    }
    await db.settings.put({ key: VENDORS_SEEDED_KEY, value: true });
    return true;
  });
}

export const DEFAULT_SETTINGS = {
  /** 発生からこの日数以上「未完了」なら強調 */
  overdueDays: 30,
  /** 最後のバックアップからこの日数でお知らせ */
  backupReminderDays: 7,
};

/** マスタが空のときだけ初期データを入れる（2回目以降の起動では何もしない） */
export async function seedIfEmpty(db: AppDB): Promise<boolean> {
  return db.transaction('rw', [db.schools, db.buildings, db.staff, db.categories, db.settings], async () => {
    if ((await db.schools.count()) > 0) return false;

    for (const [i, s] of INITIAL_SCHOOLS.entries()) {
      const schoolId = await db.schools.add({ name: s.name, order: i, active: true });
      await db.buildings.bulkAdd(
        s.buildings.map((name, j) => ({ schoolId, name, order: j, active: true })),
      );
    }
    await db.staff.bulkAdd(INITIAL_STAFF.map((name, i) => ({ name, order: i, active: true })));
    await db.categories.bulkAdd(INITIAL_CATEGORIES.map((name, i) => ({ name, order: i, active: true })));
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      if (!(await db.settings.get(key))) await db.settings.put({ key, value });
    }
    return true;
  });
}
