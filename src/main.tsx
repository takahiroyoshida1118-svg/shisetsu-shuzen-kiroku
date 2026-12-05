import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { db } from './db';
import { ensureVendors, seedIfEmpty } from './seed';
import { requestPersistentStorage } from './lib/storage';
import { updateAvailable } from './ui/UpdateBanner';
import './styles.css';

async function start() {
  await seedIfEmpty(db);
  await ensureVendors(db);
  render(<App />, document.getElementById('app')!);

  // 起動画面（HTMLに書いたもの）をフェードアウト
  const splash = document.getElementById('splash');
  if (splash) {
    splash.classList.add('hide');
    setTimeout(() => splash.remove(), 400);
  }

  void requestPersistentStorage();

  // オフライン対応（Service Worker）の登録。新しい版があれば画面にお知らせを出す
  const updateSW = registerSW({
    onNeedRefresh() {
      updateAvailable.value = () => updateSW(true);
    },
  });
}

start().catch((e) => {
  console.error(e);
  document.body.innerHTML = `<p style="padding:24px;font-size:18px">起動に失敗しました。<br>${String(e)}</p>`;
});
