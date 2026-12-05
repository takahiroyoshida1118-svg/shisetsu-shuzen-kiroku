// マスタ編集画面（学校・校舎・担当者・分類で共通）
import { useState } from 'preact/hooks';
import { db, type MasterItem } from '../db';
import {
  addMaster,
  deleteMaster,
  isLinkedMaster,
  MASTER_LABELS,
  moveMaster,
  renameMaster,
  setMasterActive,
  type MasterKind,
} from '../data/masterEdit';
import { navigate, useLive } from '../lib/hooks';
import { showToast } from './Toast';

const FIELD = { schools: 'schoolId', buildings: 'buildingId', staff: 'staffId', categories: 'categoryId', vendors: null } as const;

export function MasterEditScreen({ kind, schoolId }: { kind: MasterKind; schoolId?: number }) {
  const label = MASTER_LABELS[kind];
  const linked = isLinkedMaster(kind);
  const data = useLive(async () => {
    const items: MasterItem[] =
      kind === 'buildings'
        ? await db.buildings.where('schoolId').equals(schoolId!).sortBy('order')
        : await db[kind].orderBy('order').toArray();
    const school = schoolId ? await db.schools.get(schoolId) : undefined;
    // 各項目が何件の記録で使われているか
    const usage = new Map<number, number>();
    const buildingCount = new Map<number, number>();
    const field = FIELD[kind];
    // 業者は名前でつながっているので、名前 → id に置き換えて数える
    const vendorIdByName = new Map(items.map((i) => [i.name, i.id!]));
    await db.records.each((r) => {
      const id = field ? r[field] : vendorIdByName.get(r.vendorName);
      if (id != null) usage.set(id, (usage.get(id) ?? 0) + 1);
    });
    if (kind === 'schools') await db.buildings.each((b) => buildingCount.set(b.schoolId, (buildingCount.get(b.schoolId) ?? 0) + 1));
    return { items, school, usage, buildingCount };
  }, [kind, schoolId]);

  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [error, setError] = useState('');

  if (!data) return <div class="card empty"><p>読み込み中…</p></div>;
  if (kind === 'buildings' && !data.school) return <div class="card empty"><p>学校が見つかりません。</p></div>;

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setError('');
    try {
      await fn();
      if (done) showToast(done);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };

  async function add(e: Event) {
    e.preventDefault();
    if (await run(() => addMaster(db, kind, newName, schoolId), `「${newName.trim()}」を追加しました`)) setNewName('');
  }

  async function saveEdit(id: number) {
    if (await run(() => renameMaster(db, kind, id, editName), '名前を変更しました')) setEditingId(null);
  }

  async function remove(item: MasterItem) {
    const extra = kind === 'schools' ? '\nこの学校の校舎もすべて削除されます。' : '';
    if (!confirm(`「${item.name}」を削除しますか？${extra}`)) return;
    if (await run(() => deleteMaster(db, kind, item.id!), '削除しました')) setEditingId(null);
  }

  return (
    <>
      <section class="card">
        <h2>{kind === 'buildings' ? `${data.school!.name} の校舎` : `${label}の一覧`}</h2>
        <p class="muted">
          ▲▼で並べ替え、「編集」で名前の変更・非表示・削除ができます。
          {linked
            ? '名前を変えると、過去の記録も新しい名前で表示されます。'
            : 'ここで名前を変えたり削除したりしても、過去の記録の業者名は変わりません。'}
        </p>
        {error && <p class="field-error" role="alert">⚠ {error}</p>}

        {data.items.length === 0 && <p class="muted">まだ登録されていません。</p>}
        <ul class="master-list">
          {data.items.map((item, i) => {
            const used = data.usage.get(item.id!) ?? 0;
            const editing = editingId === item.id;
            return (
              <li key={item.id} class={`master-row ${item.active ? '' : 'is-hidden'}`}>
                {editing ? (
                  <div class="master-edit">
                    <input
                      type="text"
                      value={editName}
                      aria-label={`${label}名`}
                      onInput={(e) => setEditName(e.currentTarget.value)}
                      onKeyDown={(e) => e.key === 'Enter' && void saveEdit(item.id!)}
                    />
                    <div class="row">
                      <button type="button" class="btn btn-small" style="flex:1" onClick={() => saveEdit(item.id!)}>
                        保存
                      </button>
                      <button type="button" class="btn btn-small btn-outline" style="flex:1" onClick={() => { setEditingId(null); setError(''); }}>
                        キャンセル
                      </button>
                    </div>
                    <div class="row">
                      <button
                        type="button"
                        class="btn btn-small btn-outline"
                        style="flex:1"
                        onClick={() => run(() => setMasterActive(db, kind, item.id!, !item.active), item.active ? '非表示にしました' : '再表示しました')}
                      >
                        {item.active ? '非表示にする' : '再表示する'}
                      </button>
                      <button type="button" class="btn btn-small btn-danger" style="flex:1" disabled={linked && used > 0} onClick={() => remove(item)}>
                        削除
                      </button>
                    </div>
                    <p class="field-hint">
                      {linked && used > 0
                        ? `記録${used}件で使われているため削除できません。使わなくなった場合は「非表示」にすると、入力時の選択肢に出なくなります。`
                        : '「非表示」にすると入力時の選択肢に出なくなります（あとで再表示できます）。'}
                    </p>
                  </div>
                ) : (
                  <>
                    <div class="master-move">
                      <button type="button" aria-label={`${item.name}を上へ`} disabled={i === 0} onClick={() => run(() => moveMaster(db, kind, item.id!, -1))}>
                        ▲
                      </button>
                      <button type="button" aria-label={`${item.name}を下へ`} disabled={i === data.items.length - 1} onClick={() => run(() => moveMaster(db, kind, item.id!, 1))}>
                        ▼
                      </button>
                    </div>
                    <div class="master-name">
                      <span>{item.name}</span>
                      <span class="muted">
                        {!item.active && '（非表示）'}
                        {used > 0 && `記録${used}件`}
                        {kind === 'schools' && ` 校舎${data.buildingCount.get(item.id!) ?? 0}`}
                      </span>
                    </div>
                    <div class="master-actions">
                      {kind === 'schools' && (
                        <button type="button" class="btn btn-small" onClick={() => navigate(`/settings/schools/${item.id}`)}>
                          校舎
                        </button>
                      )}
                      <button
                        type="button"
                        class="btn btn-small btn-outline"
                        onClick={() => {
                          setEditingId(item.id!);
                          setEditName(item.name);
                          setError('');
                        }}
                      >
                        編集
                      </button>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <form class="card" onSubmit={add}>
        <h2>{label}を追加</h2>
        <div class="row">
          <input type="text" value={newName} placeholder={`新しい${label}名`} aria-label={`新しい${label}名`} onInput={(e) => setNewName(e.currentTarget.value)} />
          <button type="submit" class="btn" disabled={!newName.trim()}>
            追加
          </button>
        </div>
      </form>
    </>
  );
}
