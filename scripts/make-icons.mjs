// アイコンと iPhone 起動画面の画像を作るスクリプト（npm run icons で実行）
// 外部ツールを使わず、図形を計算で描いて PNG に書き出します。
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// ---------- PNG 書き出し ----------
const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePNG(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- 図形 ----------
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
// 背景：インディゴ → シアンのグラデーション（アプリの画面と同じ配色）
const GRADIENT = [
  [0, hex('#312e81')],
  [0.45, hex('#4f46e5')],
  [0.75, hex('#3b82f6')],
  [1, hex('#06b6d4')],
];
const WHITE = [255, 255, 255];
const WRENCH = hex('#4338ca');
const BG = hex('#f3f4f9');

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp01 = (t) => Math.max(0, Math.min(1, t));

function gradientAt(u, v) {
  const t = clamp01(u * 0.5 + v * 0.5);
  for (let i = 1; i < GRADIENT.length; i++) {
    const [t1, c1] = GRADIENT[i];
    const [t0, c0] = GRADIENT[i - 1];
    if (t <= t1) {
      let c = mix(c0, c1, (t - t0) / (t1 - t0));
      // 左上にやわらかい光
      const g = clamp01(1 - Math.hypot(u - 0.15, v - 0.1) / 0.8);
      return mix(c, hex('#a5b4fc'), 0.22 * g * g);
    }
  }
  return GRADIENT[GRADIENT.length - 1][1];
}

// 形の「距離」（0 未満なら形の内側）
function sdRoundRect(x, y, x0, y0, x1, y1, r) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const qx = Math.abs(x - cx) - ((x1 - x0) / 2 - r);
  const qy = Math.abs(y - cy) - ((y1 - y0) / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = clamp01(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** アイコン（0〜1 の座標）上の色。scale < 1 で絵柄を中央に縮める（maskable 用） */
function iconColor(u, v, scale = 1) {
  const bg = gradientAt(u, v);
  const x = (u - 0.5) / scale + 0.5;
  const y = (v - 0.5) / scale + 0.5;
  let c = bg;

  // ---- 建物（高い棟＋低い棟）----
  const building = Math.min(
    sdRoundRect(x, y, 0.2, 0.18, 0.5, 0.8, 0.045),
    sdRoundRect(x, y, 0.44, 0.4, 0.76, 0.8, 0.045),
  );
  if (building < 0) {
    c = WHITE;
    // 窓（くり抜き）
    const windows = [];
    for (const wx of [0.26, 0.38]) for (const wy of [0.25, 0.355, 0.46, 0.565]) windows.push([wx, wy, 0.075, 0.06]);
    for (const wx of [0.555, 0.655]) for (const wy of [0.47, 0.575]) windows.push([wx, wy, 0.06, 0.06]);
    for (const [wx, wy, ww, wh] of windows) {
      if (sdRoundRect(x, y, wx, wy, wx + ww, wy + wh, 0.014) < 0) c = bg;
    }
    // 入口
    if (sdRoundRect(x, y, 0.3, 0.68, 0.4, 0.86, 0.02) < 0 && y < 0.8) c = bg;
  }

  // ---- 右下の丸いバッジ（スパナ）----
  const bx = 0.715, by = 0.715, br = 0.175;
  const db = Math.hypot(x - bx, y - by) - br;
  if (db < 0.032) c = bg; // 建物との間のすき間
  if (db < 0) {
    c = WHITE;
    // スパナ：柄（カプセル）＋頭（円から口の部分をくり抜く）
    const hx = bx + 0.05, hy = by - 0.05; // 頭の中心
    const handle = distToSegment(x, y, bx - 0.09, by + 0.09, hx, hy) - 0.024;
    const head = Math.hypot(x - hx, y - hy) - 0.06;
    const jaw = distToSegment(x, y, hx, hy, hx + 0.08, hy - 0.08) - 0.024;
    const wrench = Math.min(handle, Math.max(head, -jaw));
    if (wrench < 0) c = WRENCH;
  }
  return c;
}

/** 4x4 のサンプリングで縁をなめらかにして描く */
function render(w, h, colorAt, needsAA = () => true) {
  const out = Buffer.alloc(w * h * 3);
  const S = 4;
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      let c;
      if (needsAA(px, py)) {
        const acc = [0, 0, 0];
        for (let sy = 0; sy < S; sy++)
          for (let sx = 0; sx < S; sx++) {
            const s = colorAt(px + (sx + 0.5) / S, py + (sy + 0.5) / S);
            acc[0] += s[0]; acc[1] += s[1]; acc[2] += s[2];
          }
        c = acc.map((a) => a / (S * S));
      } else c = colorAt(px + 0.5, py + 0.5);
      const o = (py * w + px) * 3;
      out[o] = Math.round(c[0]); out[o + 1] = Math.round(c[1]); out[o + 2] = Math.round(c[2]);
    }
  }
  return encodePNG(w, h, out);
}

function save(rel, buf) {
  const p = join(root, 'public', rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, buf);
  console.log(`  ${rel} (${Math.round(buf.length / 1024)} KB)`);
}

console.log('アイコンを作成中…');
for (const size of [192, 512]) save(`icons/icon-${size}.png`, render(size, size, (x, y) => iconColor(x / size, y / size)));
save('icons/maskable-512.png', render(512, 512, (x, y) => iconColor(x / 512, y / 512, 0.78)));
save('icons/apple-touch-icon.png', render(180, 180, (x, y) => iconColor(x / 180, y / 180)));

// ---------- iPhone 起動画面 ----------
// [画面幅(pt), 画面高(pt), 倍率]
const DEVICES = [
  [440, 956, 3], // 16 Pro Max / 17 Pro Max
  [402, 874, 3], // 16 Pro / 17 / 17 Pro
  [430, 932, 3], // 14 Pro Max / 15 Plus / 15 Pro Max / 16 Plus
  [393, 852, 3], // 14 Pro / 15 / 15 Pro / 16
  [428, 926, 3], // 12・13 Pro Max / 14 Plus
  [390, 844, 3], // 12 / 13 / 14
  [375, 812, 3], // X / XS / 11 Pro
  [360, 780, 3], // 12 mini / 13 mini
  [414, 896, 3], // XS Max / 11 Pro Max
  [414, 896, 2], // XR / 11
  [375, 667, 2], // SE（第2・3世代）/ 8
];

console.log('起動画面を作成中…');
const links = [];
for (const [pw, ph, ratio] of DEVICES) {
  const w = pw * ratio, h = ph * ratio;
  const size = Math.round(120 * ratio); // アプリ内の起動画面と同じ 120pt
  const x0 = Math.round((w - size) / 2), y0 = Math.round((h - size) / 2) - 20 * ratio;
  const radius = size * 0.225;
  const colorAt = (x, y) => {
    const u = (x - x0) / size, v = (y - y0) / size;
    if (u < 0 || u > 1 || v < 0 || v > 1) return BG;
    // 角丸
    const cx = Math.min(Math.max(x, x0 + radius), x0 + size - radius);
    const cy = Math.min(Math.max(y, y0 + radius), y0 + size - radius);
    if (Math.hypot(x - cx, y - cy) > radius) return BG;
    return iconColor(u, v);
  };
  const needsAA = (x, y) => x >= x0 - 1 && x <= x0 + size + 1 && y >= y0 - 1 && y <= y0 + size + 1;
  const name = `splash/splash-${w}x${h}.png`;
  save(name, render(w, h, colorAt, needsAA));
  links.push(
    `<link rel="apple-touch-startup-image" media="screen and (device-width: ${pw}px) and (device-height: ${ph}px) and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: portrait)" href="${name}" />`,
  );
}

// index.html の目印の間に <link> を書き込む
const htmlPath = join(root, 'index.html');
const html = readFileSync(htmlPath, 'utf8');
const block = `<!--SPLASH_LINKS-->\n    ${links.join('\n    ')}\n    <!--/SPLASH_LINKS-->`;
const updated = html.includes('<!--/SPLASH_LINKS-->')
  ? html.replace(/<!--SPLASH_LINKS-->[\s\S]*?<!--\/SPLASH_LINKS-->/, block)
  : html.replace('<!--SPLASH_LINKS-->', block);
writeFileSync(htmlPath, updated);
console.log('index.html に起動画面の設定を書き込みました。');
