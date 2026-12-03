// 写真の縮小・圧縮。
// 一度画面上のキャンバスに描いてから JPEG に書き出し直すので、
// 位置情報（GPS）を含む Exif などの付加情報はすべて取り除かれます。

export const PHOTO_MAX_SIDE = 1600;
export const THUMB_MAX_SIDE = 320;
const PHOTO_QUALITY = 0.82;
const THUMB_QUALITY = 0.7;

/** 縦横比を保ったまま、長辺が maxSide 以下になるサイズを求める（拡大はしない） */
export function fitSize(width: number, height: number, maxSide: number): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= maxSide) return { width, height };
  const scale = maxSide / long;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('画像を読み込めませんでした'));
    };
    img.src = url;
  });
}

function drawToJpeg(src: CanvasImageSource, w: number, h: number, maxSide: number, quality: number) {
  const size = fitSize(w, h, maxSide);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; // 透明部分（PNGなど）は白に
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, size.width, size.height);
  return new Promise<{ blob: Blob; width: number; height: number }>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        // iPhoneでメモリを早く解放するため、キャンバスを小さくしておく
        canvas.width = canvas.height = 1;
        if (blob) resolve({ blob, ...size });
        else reject(new Error('画像の変換に失敗しました'));
      },
      'image/jpeg',
      quality,
    );
  });
}

/**
 * 撮影・選択された写真を保存用に変換する。
 * 写真の向き（縦横）は、ブラウザが Exif の向き情報に従って自動で直して描画する。
 */
export async function processPhoto(file: Blob) {
  const img = await loadImage(file);
  const main = await drawToJpeg(img, img.naturalWidth, img.naturalHeight, PHOTO_MAX_SIDE, PHOTO_QUALITY);
  const thumb = await drawToJpeg(img, img.naturalWidth, img.naturalHeight, THUMB_MAX_SIDE, THUMB_QUALITY);
  return { blob: main.blob, width: main.width, height: main.height, thumb: thumb.blob };
}

/** Blob を画面に表示するための URL を作る（不要になったら revoke する） */
export function blobUrl(blob: Blob): string {
  return URL.createObjectURL(blob);
}
