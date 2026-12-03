// 写真の拡大表示（左右にスワイプ、または ‹ › ボタンで切り替え）
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Photo } from '../db';

interface Props {
  photos: Photo[];
  start: number;
  onClose: () => void;
}

export function Lightbox({ photos, start, onClose }: Props) {
  const [index, setIndex] = useState(start);
  const urls = useMemo(() => photos.map((p) => URL.createObjectURL(p.blob)), [photos]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  const count = photos.length;
  const go = (d: number) => setIndex((i) => (i + d + count) % count);

  // 「戻る」操作（iPhoneの左端スワイプ等）で拡大表示だけを閉じられるよう、履歴を1つ積む
  useEffect(() => {
    history.pushState({ lightbox: true }, '');
    const onPop = () => onClose();
    window.addEventListener('popstate', onPop);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') history.back();
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, []);

  // スワイプ（指を1本で左右に動かしたとき）
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    if (!touch.current || count < 2) return;
    const dx = e.changedTouches[0].clientX - touch.current.x;
    const dy = e.changedTouches[0].clientY - touch.current.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
    touch.current = null;
  };

  const p = photos[index];
  return (
    <div class="lightbox" role="dialog" aria-modal="true" aria-label="写真の拡大表示" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div class="lightbox-top">
        <span>
          {index + 1} / {count}　{p.kind}
        </span>
        <button type="button" class="lightbox-close" aria-label="閉じる" onClick={() => history.back()}>
          ×
        </button>
      </div>
      <div class="lightbox-stage" onClick={(e) => e.target === e.currentTarget && history.back()}>
        <img src={urls[index]} alt={`写真${index + 1}（${p.kind}）`} />
      </div>
      {count > 1 && (
        <>
          <button type="button" class="lightbox-nav prev" aria-label="前の写真" onClick={() => go(-1)}>
            ‹
          </button>
          <button type="button" class="lightbox-nav next" aria-label="次の写真" onClick={() => go(1)}>
            ›
          </button>
        </>
      )}
    </div>
  );
}
