// 新規登録・編集の画面
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { db, STATUSES, URGENCIES, URGENCY_LABELS, type Status } from '../db';
import { clearDraft, draftKey, loadDraft, saveDraft } from '../data/draft';
import { selectable, useMasters } from '../data/masters';
import {
  createRecord,
  deleteRecord,
  emptyForm,
  FIELD_LABELS,
  formFromRecord,
  loadPhotos,
  updateRecord,
  validateForm,
  vendorSuggestions,
  type FieldError,
  type FieldName,
  type FormPhoto,
  type RecordForm,
} from '../data/records';
import { todayLocalDate } from '../lib/fiscal';
import { useLive } from '../lib/hooks';
import { PhotoEditor } from './PhotoEditor';
import { showToast } from './Toast';

const OTHER = '__other__';

export function RecordFormScreen({ id }: { id?: number }) {
  const isEdit = id != null;
  const key = draftKey(id);
  const masters = useMasters();
  const vendors = useLive(() => vendorSuggestions(db)) ?? [];

  const [form, setForm] = useState<RecordForm | null>(null);
  const [photos, setPhotos] = useState<FormPhoto[]>([]);
  const [recordNo, setRecordNo] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [restored, setRestored] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [triedSubmit, setTriedSubmit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [completedHint, setCompletedHint] = useState(false);
  /** 業者名で「その他（自由入力）」を選んだか */
  const [vendorOther, setVendorOther] = useState(false);
  const summaryRef = useRef<HTMLDivElement>(null);

  // ---- 最初の読み込み：一時保存があればそれを、なければ記録（または空のフォーム）を表示 ----
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const draft = await loadDraft(db, key);
      let rec = null;
      if (isEdit) {
        rec = await db.records.get(id);
        if (!rec) {
          if (!cancelled) setNotFound(true);
          return;
        }
      }
      if (cancelled) return;
      if (rec) setRecordNo(rec.no);
      if (draft) {
        setForm({ ...draft.form, occurredAt: draft.form.occurredAt.slice(0, 10) });
        setPhotos(draft.photos);
        setRestored(true);
        setDirty(true);
      } else if (rec) {
        setForm(formFromRecord(rec));
        setPhotos(await loadPhotos(db, id!));
      } else {
        const staff = await db.staff.orderBy('order').filter((s) => s.active).toArray();
        // 担当者が1人だけなら最初から選んでおく
        setForm(emptyForm(staff.length === 1 ? staff[0].id! : 0));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key]);

  // ---- 入力途中の一時保存（入力が止まって0.4秒後と、アプリが裏に回ったとき） ----
  const latest = useRef({ form, photos, dirty });
  latest.current = { form, photos, dirty };
  useEffect(() => {
    if (!dirty || !form) return;
    const t = setTimeout(() => void saveDraft(db, key, form, photos), 400);
    return () => clearTimeout(t);
  }, [form, photos, dirty]);
  useEffect(() => {
    const flush = () => {
      const s = latest.current;
      if (document.visibilityState === 'hidden' && s.dirty && s.form) void saveDraft(db, key, s.form, s.photos);
    };
    document.addEventListener('visibilitychange', flush);
    return () => document.removeEventListener('visibilitychange', flush);
  }, [key]);

  if (notFound) return <div class="card empty"><p>この記録は見つかりませんでした。</p></div>;
  if (!form || !masters) return <div class="card empty"><p>読み込み中…</p></div>;

  const errors: FieldError[] = triedSubmit ? validateForm(form, photos) : [];
  const errorOf = (f: FieldName) => errors.find((e) => e.field === f)?.message;

  function set<K extends keyof RecordForm>(k: K, v: RecordForm[K]) {
    setForm((f) => (f ? { ...f, [k]: v } : f));
    setDirty(true);
  }
  function changePhotos(p: FormPhoto[]) {
    setPhotos(p);
    setDirty(true);
  }
  function changeStatus(s: Status) {
    set('status', s);
    // 「完了」にしたとき、完了日が空なら今日を入れて確認を促す
    if (s === '完了' && !form!.completedDate) {
      set('completedDate', todayLocalDate());
      setCompletedHint(true);
    }
  }

  async function submit(e: Event) {
    e.preventDefault();
    setTriedSubmit(true);
    const errs = validateForm(form!, photos);
    if (errs.length) {
      setTimeout(() => summaryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
      return;
    }
    setSaving(true);
    try {
      if (isEdit) {
        await updateRecord(db, id!, form!, photos);
        await clearDraft(db, key);
        showToast('保存しました');
        history.back();
      } else {
        const r = await createRecord(db, form!, photos);
        await clearDraft(db, key);
        showToast(`登録しました（${r.no}）`);
        location.replace(`#/r/${r.id}`);
      }
    } catch (err) {
      alert(`保存できませんでした。\n${(err as Error).message}`);
    } finally {
      setSaving(false);
    }
  }

  async function discard() {
    if (!confirm(isEdit ? '編集中の内容を破棄して、保存済みの状態に戻しますか？' : '入力中の内容をすべて消しますか？')) return;
    await clearDraft(db, key);
    if (isEdit) history.back();
    else {
      const staff = masters!.staff.filter((s) => s.active);
      setForm(emptyForm(staff.length === 1 ? staff[0].id! : 0));
      setPhotos([]);
      setDirty(false);
      setRestored(false);
      setTriedSubmit(false);
      setCompletedHint(false);
      setVendorOther(false);
      window.scrollTo(0, 0);
    }
  }

  async function remove() {
    if (!confirm(`「${recordNo} ${form!.title}」を削除します。\n写真も含めて元に戻せません。よろしいですか？`)) return;
    await deleteRecord(db, id!);
    await clearDraft(db, key);
    showToast('削除しました');
    location.replace('#/');
  }

  const buildings = masters.buildings.filter((b) => b.schoolId === form.schoolId);

  // 業者名：設定の「業者」の一覧から選ぶ。一覧にない名前は「その他（自由入力）」
  const vendorNames = masters.vendors.filter((v) => v.active).map((v) => v.name);
  const showVendorOther = vendorOther || (form.vendorName !== '' && !vendorNames.includes(form.vendorName));
  const otherVendors = vendors.filter((v) => !vendorNames.includes(v));

  return (
    <form onSubmit={submit} noValidate>
      {isEdit && <p class="record-no">管理番号 {recordNo}</p>}

      {restored && (
        <div class="banner banner-info">
          <span>前回の入力途中の内容を復元しました。</span>
          <button type="button" class="btn btn-small btn-outline" onClick={discard}>
            破棄
          </button>
        </div>
      )}

      {errors.length > 0 && (
        <div class="error-summary" ref={summaryRef} role="alert">
          <b>入力が足りない項目があります（{errors.length}件）</b>
          <ul>
            {errors.map((e) => (
              <li key={e.field}>
                <a
                  href={`#field-${e.field}`}
                  onClick={(ev) => {
                    ev.preventDefault();
                    document.getElementById(`field-${e.field}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }}
                >
                  {e.message}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <section class="card">
        <h2>発生</h2>
        <Field name="occurredAt" required error={errorOf('occurredAt')}>
          <div class="row">
            <input type="date" value={form.occurredAt} onInput={(e) => set('occurredAt', e.currentTarget.value)} />
            <button type="button" class="btn btn-small btn-outline" onClick={() => set('occurredAt', todayLocalDate())}>今日</button>
          </div>
        </Field>
        <Field name="schoolId" required error={errorOf('schoolId')}>
          <select
            value={form.schoolId}
            onChange={(e) => {
              const v = Number(e.currentTarget.value);
              setForm((f) => (f ? { ...f, schoolId: v, buildingId: 0 } : f));
              setDirty(true);
            }}
          >
            <option value={0}>選んでください</option>
            {selectable(masters.schools, form.schoolId).map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </Field>
        <Field name="buildingId" required error={errorOf('buildingId')}>
          <select
            value={form.buildingId}
            disabled={!form.schoolId}
            onChange={(e) => set('buildingId', Number(e.currentTarget.value))}
          >
            <option value={0}>{form.schoolId ? '選んでください' : '先に学校名を選んでください'}</option>
            {selectable(buildings, form.buildingId).map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        </Field>
        <Field name="location" error={errorOf('location')}>
          <input type="text" value={form.location} placeholder="例：SB階 機械室" onInput={(e) => set('location', e.currentTarget.value)} />
        </Field>
        <Field name="categoryId" required error={errorOf('categoryId')}>
          <select value={form.categoryId} onChange={(e) => set('categoryId', Number(e.currentTarget.value))}>
            <option value={0}>選んでください</option>
            {selectable(masters.categories, form.categoryId).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </Field>
        <Field name="urgency" required error={errorOf('urgency')}>
          <select value={form.urgency} onChange={(e) => set('urgency', e.currentTarget.value as RecordForm['urgency'])}>
            <option value="">選んでください</option>
            {URGENCIES.map((u) => (
              <option key={u} value={u}>{URGENCY_LABELS[u]}</option>
            ))}
          </select>
        </Field>
        <Field name="staffId" required error={errorOf('staffId')}>
          <select value={form.staffId} onChange={(e) => set('staffId', Number(e.currentTarget.value))}>
            <option value={0}>選んでください</option>
            {selectable(masters.staff, form.staffId).map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </Field>
        <Field name="reporter" error={errorOf('reporter')}>
          <input type="text" value={form.reporter} onInput={(e) => set('reporter', e.currentTarget.value)} />
        </Field>
      </section>

      <section class="card">
        <h2>内容</h2>
        <Field name="title" required error={errorOf('title')} hint="件名にあたる部分です">
          <input type="text" value={form.title} placeholder="例：冷温水発生機の異音" onInput={(e) => set('title', e.currentTarget.value)} />
        </Field>
        <Field name="situation" error={errorOf('situation')}>
          <textarea rows={3} value={form.situation} onInput={(e) => set('situation', e.currentTarget.value)} />
        </Field>
        <Field name="detail" error={errorOf('detail')}>
          <textarea rows={3} value={form.detail} onInput={(e) => set('detail', e.currentTarget.value)} />
        </Field>
      </section>

      <section class="card">
        <h2>業者</h2>
        <Field name="vendorContacted" required group error={errorOf('vendorContacted')}>
          <div class="seg" role="group">
            {[false, true].map((v) => (
              <button type="button" key={String(v)} class={form.vendorContacted === v ? 'on' : ''} aria-pressed={form.vendorContacted === v} onClick={() => set('vendorContacted', v)}>
                {v ? '済' : '未'}
              </button>
            ))}
          </div>
        </Field>
        {form.vendorContacted && (
          <>
            <Field name="vendorName" required group error={errorOf('vendorName')}>
              <select
                aria-label="業者名"
                value={showVendorOther ? OTHER : form.vendorName}
                onChange={(e) => {
                  const v = e.currentTarget.value;
                  if (v === OTHER) {
                    setVendorOther(true);
                    set('vendorName', '');
                  } else {
                    setVendorOther(false);
                    set('vendorName', v);
                  }
                }}
              >
                <option value="">選んでください</option>
                {vendorNames.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
                <option value={OTHER}>その他（自由入力）</option>
              </select>
              {showVendorOther && (
                <>
                  <input
                    type="text"
                    class="sub-input"
                    list="vendor-list"
                    aria-label="業者名（自由入力）"
                    placeholder="業者名を入力"
                    value={form.vendorName}
                    onInput={(e) => set('vendorName', e.currentTarget.value)}
                  />
                  <datalist id="vendor-list">
                    {otherVendors.map((v) => <option key={v} value={v} />)}
                  </datalist>
                </>
              )}
            </Field>
            <Field name="vendorContactDate" error={errorOf('vendorContactDate')}>
              <div class="row">
                <input type="date" value={form.vendorContactDate} onInput={(e) => set('vendorContactDate', e.currentTarget.value)} />
                <button type="button" class="btn btn-small btn-outline" onClick={() => set('vendorContactDate', todayLocalDate())}>今日</button>
              </div>
            </Field>
            <Field name="vendorContact" error={errorOf('vendorContact')}>
              <input type="text" value={form.vendorContact} placeholder="例：山田様 045-000-0000" onInput={(e) => set('vendorContact', e.currentTarget.value)} />
            </Field>
          </>
        )}
        <Field name="amount" error={errorOf('amount')}>
          <div class="row">
            <input type="text" inputMode="numeric" value={form.amount} placeholder="例：12000" onInput={(e) => set('amount', e.currentTarget.value)} />
            <span>円</span>
          </div>
        </Field>
      </section>

      <section class="card">
        <h2>対応</h2>
        <Field name="status" required error={errorOf('status')}>
          <select value={form.status} onChange={(e) => changeStatus(e.currentTarget.value as Status)}>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </Field>
        <Field
          name="completedDate"
          error={errorOf('completedDate')}
          hint={form.status === '完了' && !form.completedDate ? '「完了」のときは完了日を入力してください' : undefined}
        >
          <div class="row">
            <input
              type="date"
              class={form.status === '完了' && !form.completedDate ? 'attention' : ''}
              value={form.completedDate}
              onInput={(e) => {
                set('completedDate', e.currentTarget.value);
                setCompletedHint(false);
              }}
            />
            <button type="button" class="btn btn-small btn-outline" onClick={() => set('completedDate', todayLocalDate())}>今日</button>
          </div>
          {completedHint && <p class="field-hint attention-text">今日の日付を入れました。違う場合は変更してください。</p>}
        </Field>
        <Field name="result" error={errorOf('result')}>
          <textarea rows={3} value={form.result} onInput={(e) => set('result', e.currentTarget.value)} />
        </Field>
      </section>

      <section class="card" id="field-photos">
        <h2>写真</h2>
        <PhotoEditor photos={photos} onChange={changePhotos} defaultKind={form.status === '完了' ? '対応後' : '対応前'} />
      </section>

      <section class="card">
        <Field name="note" error={errorOf('note')}>
          <textarea rows={2} value={form.note} onInput={(e) => set('note', e.currentTarget.value)} />
        </Field>
      </section>

      <div class="form-actions">
        <button type="submit" class="btn btn-block" disabled={saving}>
          {saving ? '保存中…' : isEdit ? '変更を保存' : '登録する'}
        </button>
        {dirty && (
          <button type="button" class="btn btn-block btn-outline" onClick={discard}>
            {isEdit ? '編集をやめる' : '入力内容をクリア'}
          </button>
        )}
        {isEdit && (
          <button type="button" class="btn btn-block btn-danger" onClick={remove}>
            この記録を削除
          </button>
        )}
      </div>
    </form>
  );
}

function Field(props: {
  name: FieldName;
  required?: boolean;
  error?: string;
  hint?: string;
  /** ボタンの集まりのときは true（label で囲むと誤ってボタンが押されるため） */
  group?: boolean;
  children: ComponentChildren;
}) {
  const { name, required, error, hint, group, children } = props;
  const Wrap = group ? 'div' : 'label';
  return (
    <div class={`field ${error ? 'has-error' : ''}`} id={`field-${name}`}>
      <Wrap>
        <span class="field-label">
          {FIELD_LABELS[name]}
          {required && <span class="req">必須</span>}
        </span>
        {children}
      </Wrap>
      {hint && !error && <p class="field-hint">{hint}</p>}
      {error && <p class="field-error">⚠ {error}</p>}
    </div>
  );
}
