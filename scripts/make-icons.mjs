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
const BLUE_TOP = hex('#2a6cc4');
const BLUE_BOTTOM = hex('#164a8c');
const WHITE = [255, 255, 255];
const ORANGE = hex('#f39c12');
const WINDOW = hex('#1e5aa8');
const BG = hex('#f4f6fa');

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const inRect = (x, y, x0, y0, x1, y1) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
function inTriangle(px, py, [ax, ay], [bx, by], [cx, cy]) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}
function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = clamp01(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** アイコン（0〜1 の座標）上の色。scale < 1 で絵柄を中央に縮める（maskable 用） */
function iconColor(u, v, scale = 1) {
  let c = mix(BLUE_TOP, BLUE_BOTTOM, v);
  const x = (u - 0.5) / scale + 0.5;
  const y = (v - 0.5) / scale + 0.5;

  // ---- 校舎：左右の棟＋中央の時計台 ----
  if (inRect(x, y, 0.12, 0.47, 0.88, 0.8)) c = WHITE; // 左右の棟
  if (inRect(x, y, 0.1, 0.44, 0.9, 0.48)) c = WHITE; // 棟の屋上のふち
  if (inRect(x, y, 0.37, 0.31, 0.63, 0.8)) c = WHITE; // 時計台
  if (inTriangle(x, y, [0.33, 0.32], [0.5, 0.19], [0.67, 0.32])) c = WHITE; // 時計台の屋根
  if (inRect(x, y, 0.07, 0.8, 0.93, 0.835)) c = WHITE; // 地面

  // 旗（ポール＋オレンジの旗）
  if (distToSegment(x, y, 0.5, 0.2, 0.5, 0.09) < 0.007) c = WHITE;
  if (inTriangle(x, y, [0.507, 0.09], [0.6, 0.115], [0.507, 0.14])) c = ORANGE;

  // 窓（左右の棟に2段）
  for (const wx of [0.16, 0.255, 0.685, 0.78]) {
    for (const wy of [0.53, 0.65]) if (inRect(x, y, wx, wy, wx + 0.06, wy + 0.07)) c = WINDOW;
  }
  // 時計台の窓と玄関（上が丸い扉）
  if (inRect(x, y, 0.455, 0.5, 0.545, 0.575)) c = WINDOW;
  if (inRect(x, y, 0.44, 0.66, 0.56, 0.8) || Math.hypot(x - 0.5, y - 0.66) < 0.06) {
    if (y > 0.6) c = WINDOW;
  }

  // 時計（オレンジの文字盤に白い針）
  const d = Math.hypot(x - 0.5, y - 0.385);
  if (d < 0.07) c = WINDOW;
  if (d < 0.058) {
    c = ORANGE;
    if (distToSegment(x, y, 0.5, 0.385, 0.5, 0.345) < 0.008 || distToSegment(x, y, 0.5, 0.385, 0.53, 0.385) < 0.008) c = WHITE;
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
