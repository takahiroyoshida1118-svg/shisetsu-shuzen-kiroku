/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

// base: './' にしておくと、GitHub Pages の「https://ユーザー名.github.io/リポジトリ名/」
// のようなサブフォルダでも、そのまま動きます。
export default defineConfig({
  base: './',
  build: {
    // Excel出力用の部品（約0.9MB）は出力時だけ読み込むので、警告の基準を上げておく
    chunkSizeWarningLimit: 1200,
  },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    preact(),
    VitePWA({
      // 新しいバージョンを公開したとき、画面に「更新」ボタンを出す方式
      registerType: 'prompt',
      includeAssets: ['icons/*.png', 'splash/*.png'],
      manifest: {
        name: '施設修繕記録',
        short_name: '施設修繕記録',
        description: '施設設備の不具合・修繕対応を記録・管理するアプリ',
        lang: 'ja',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f3f4f9',
        theme_color: '#312e81',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // アプリ本体をすべてスマホに保存し、通信がなくても動くようにする
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
        // Excel出力用の部品（ExcelJS）は大きいので上限を広げる
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: 'index.html',
      },
    }),
  ],
  test: {
    environment: 'node',
    setupFiles: ['fake-indexeddb/auto'],
    include: ['tests/**/*.test.ts'],
  },
});
