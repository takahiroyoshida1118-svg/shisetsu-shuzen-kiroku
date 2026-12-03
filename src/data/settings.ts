// アプリの設定値の読み書き
import { db } from '../db';
import { DEFAULT_SETTINGS } from '../seed';
import { useLive } from '../lib/hooks';

export type AppSettings = typeof DEFAULT_SETTINGS;

export async function getSettings(): Promise<AppSettings> {
  const rows = await db.settings.bulkGet(Object.keys(DEFAULT_SETTINGS));
  const out = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  for (const r of rows) if (r) out[r.key] = r.value;
  return out as AppSettings;
}

export async function setSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
  await db.settings.put({ key, value });
}

export function useSettings(): AppSettings | undefined {
  return useLive(getSettings);
}
