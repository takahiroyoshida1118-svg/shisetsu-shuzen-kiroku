// 作ったファイルをスマホの共有メニュー（メール・ファイルに保存・AirDrop など）に渡す

export type ShareResult = 'shared' | 'cancelled' | 'downloaded';

/**
 * 共有メニューを開く。共有メニューが使えない環境（PCのブラウザなど）ではダウンロードする。
 * iPhone では、ボタンを押した直後に呼ぶ必要がある（時間のかかる処理の後だと開けない）。
 */
export async function shareFile(data: Blob, fileName: string, mime: string): Promise<ShareResult> {
  const file = new File([data], fileName, { type: mime });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: fileName });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
      // 共有に失敗した場合はダウンロードに切り替える
    }
  }
  downloadFile(file, fileName);
  return 'downloaded';
}

export function downloadFile(data: Blob, fileName: string) {
  const url = URL.createObjectURL(data);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
