// 写真の追加（カメラ撮影・アルバム選択）、区分の切り替え、削除
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { PHOTO_KINDS, type PhotoKind } from '../db';
import { MAX_PHOTOS, type FormPhoto } from '../data/records';
import { processPhoto } from '../lib/image';

interface Props {
  photos: FormPhoto[];
  onChange: (photos: FormPhoto[]) => void;
  defaultKind: PhotoKind;
}

export function PhotoEditor({ photos, onChange, defaultKind }: Props) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // サムネイル表示用の URL（写真が変わったら作り直し、古いものは解放）
  const urls = useMemo(() => photos.map((p) => URL.createObjectURL(p.thumb)), [photos]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  const remaining = MAX_PHOTOS - photos.length;

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setError('');
    const list = Array.from(files);
    const take = list.slice(0, remaining);
    setBusy(true);
    const added: FormPhoto[] = [];
    try {
      for (const f of take) {
        const p = await processPhoto(f);
        added.push({ kind: defaultKind, ...p });
      }
    } catch (e) {
      setError(`写真を取り込めませんでした：${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
    if (list.length > take.length) setError(`写真は${MAX_PHOTOS}枚までです。${list.length - take.length}枚は追加しませんでした。`);
    if (added.length) onChange([...photos, ...added]);
  }

  const setKind = (i: number, kind: PhotoKind) =>
    onChange(photos.map((p, j) => (j === i ? { ...p, kind } : p)));
  const remove = (i: number) => {
    if (confirm('この写真を外しますか？')) onChange(photos.filter((_, j) => j !== i));
  };

  return (
    <div>
      {photos.length > 0 && (
        <ul class="photo-grid">
          {photos.map((p, i) => (
            <li key={urls[i]} class="photo-item">
              <img src={urls[i]} alt={`写真${i + 1}`} />
              <button type="button" class="photo-remove" aria-label={`写真${i + 1}を外す`} onClick={() => remove(i)}>
                ×
              </button>
              <div class="seg seg-small">
                {PHOTO_KINDS.map((k) => (
                  <button
                    type="button"
                    key={k}
                    class={p.kind === k ? 'on' : ''}
                    aria-pressed={p.kind === k}
                    onClick={() => setKind(i, k)}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}

      {busy && <p class="muted">写真を縮小しています…</p>}
      {error && <p class="field-error">{error}</p>}

      {remaining > 0 ? (
        <div class="photo-buttons">
          <button type="button" class="btn btn-outline" disabled={busy} onClick={() => cameraRef.current?.click()}>
            📷 撮影
          </button>
          <button type="button" class="btn btn-outline" disabled={busy} onClick={() => albumRef.current?.click()}>
            🖼 アルバム
          </button>
        </div>
      ) : (
        <p class="muted">写真は{MAX_PHOTOS}枚までです。</p>
      )}
      <p class="muted">あと{remaining}枚追加できます。位置情報は削除して保存します。</p>

      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          void addFiles(e.currentTarget.files);
          e.currentTarget.value = '';
        }}
      />
      <input
        ref={albumRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          void addFiles(e.currentTarget.files);
          e.currentTarget.value = '';
        }}
      />
    </div>
  );
}
