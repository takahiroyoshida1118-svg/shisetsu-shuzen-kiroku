// データが勝手に消されないよう、ブラウザに「永続ストレージ」を要求する

export interface StorageStatus {
  persisted: boolean | null; // null = この端末では確認できない
  usageMB: number | null;
  quotaMB: number | null;
}

export async function requestPersistentStorage(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null;
  try {
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

export async function getStorageStatus(): Promise<StorageStatus> {
  const persisted = navigator.storage?.persisted ? await navigator.storage.persisted().catch(() => null) : null;
  let usageMB: number | null = null;
  let quotaMB: number | null = null;
  if (navigator.storage?.estimate) {
    const est = await navigator.storage.estimate().catch(() => null);
    if (est?.usage != null) usageMB = Math.round((est.usage / 1024 / 1024) * 10) / 10;
    if (est?.quota != null) quotaMB = Math.round(est.quota / 1024 / 1024);
  }
  return { persisted, usageMB, quotaMB };
}

/** ホーム画面から起動しているか（iPhoneではこれが重要） */
export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}
