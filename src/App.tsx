import { MASTER_LABELS } from './data/masterEdit';
import { navigate, useRoute } from './lib/hooks';
import { MasterEditScreen } from './ui/MasterEditScreen';
import { ExportScreen } from './ui/ExportScreen';
import { BackupScreen } from './ui/BackupScreen';
import { DetailScreen } from './ui/DetailScreen';
import { ListScreen } from './ui/ListScreen';
import { RecordFormScreen } from './ui/RecordFormScreen';
import { SettingsScreen } from './ui/SettingsScreen';
import { Toast } from './ui/Toast';
import { UpdateBanner } from './ui/UpdateBanner';

export function App() {
  const route = useRoute();

  let title = '施設修繕記録';
  let body;
  switch (route.name) {
    case 'list':
      body = <ListScreen />;
      break;
    case 'new':
      title = '新規登録';
      body = <RecordFormScreen key="new" />;
      break;
    case 'detail':
      title = '詳細';
      body = <DetailScreen key={`d${route.id}`} id={route.id} />;
      break;
    case 'edit':
      title = '編集';
      body = <RecordFormScreen key={`e${route.id}`} id={route.id} />;
      break;
    case 'settings':
      title = '設定';
      body = <SettingsScreen />;
      break;
    case 'export':
      title = 'Excel出力';
      body = <ExportScreen />;
      break;
    case 'backup':
      title = 'バックアップと復元';
      body = <BackupScreen />;
      break;
    case 'master':
      title = route.kind === 'schools' ? '学校・校舎' : MASTER_LABELS[route.kind];
      body = <MasterEditScreen key={route.kind} kind={route.kind} />;
      break;
    case 'buildings':
      title = '校舎';
      body = <MasterEditScreen key={`b${route.schoolId}`} kind="buildings" schoolId={route.schoolId} />;
      break;
  }

  const showBack = !['list', 'new', 'settings'].includes(route.name);
  const inSettings = ['settings', 'master', 'buildings', 'backup'].includes(route.name);

  return (
    <>
      <header class="appbar">
        {showBack ? (
          <button class="appbar-btn" aria-label="戻る" onClick={() => history.back()}>
            ‹ 戻る
          </button>
        ) : (
          <span class="appbar-spacer" />
        )}
        <h1>{title}</h1>
        <span class="appbar-spacer" />
      </header>
      <UpdateBanner />
      <main class="content">{body}</main>
      <Toast />

      {/* 画面下に常に表示するナビゲーション */}
      <nav class="tabbar">
        <button class={`tab ${route.name === 'list' ? 'active' : ''}`} onClick={() => navigate('/')}>
          <span class="tab-icon" aria-hidden="true">☰</span>一覧
        </button>
        <button class="tab-new" onClick={() => navigate('/new')}>
          ＋ 新規登録
        </button>
        <button class={`tab ${inSettings ? 'active' : ''}`} onClick={() => navigate('/settings')}>
          <span class="tab-icon" aria-hidden="true">⚙</span>設定
        </button>
      </nav>
    </>
  );
}
