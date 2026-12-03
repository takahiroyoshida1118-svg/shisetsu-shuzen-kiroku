// 新しいバージョンを公開したときに出す「更新」のお知らせ
import { useEffect, useState } from 'preact/hooks';

type Updater = (() => void) | null;
const listeners = new Set<(u: Updater) => void>();
let current: Updater = null;

export const updateAvailable = {
  get value() {
    return current;
  },
  set value(u: Updater) {
    current = u;
    listeners.forEach((l) => l(u));
  },
};

export function UpdateBanner() {
  const [updater, setUpdater] = useState<Updater>(current);
  useEffect(() => {
    listeners.add(setUpdater);
    return () => void listeners.delete(setUpdater);
  }, []);
  if (!updater) return null;
  return (
    <div class="banner banner-info" role="status">
      <span>新しいバージョンがあります。</span>
      <button class="btn btn-small" onClick={() => updater()}>
        更新する
      </button>
    </div>
  );
}
