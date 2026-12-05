// Excel ファイル（.xlsx）の作成。スマホの中だけで作り、外部には送信しない。
// ExcelJS は大きいので、Excel出力を使うときだけ読み込む。
import type { MasterItem, Photo, RecordItem } from '../db';
import { STATUSES } from '../db';
import type { NameLookup } from '../data/filter';
import { isUrgentOpen } from '../data/filter';
import { computeSummary } from '../data/summary';
import { MAX_PHOTOS } from '../data/records';

export interface ExportInput {
  records: RecordItem[];
  /** 記録 id → 写真（表示順）。写真を埋め込まない場合は空の Map */
  photos: Map<number, Photo[]>;
  names: NameLookup;
  schools: MasterItem[];
  categories: MasterItem[];
  /** 絞り込み条件の説明（集計シートに書く） */
  filterText: string;
  now: Date;
}

/** ファイル名 例: 施設修繕記録_20261201.xlsx */
export function excelFileName(now: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `施設修繕記録_${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}.xlsx`;
}

/**
 * "YYYY-MM-DD" や "YYYY-MM-DDTHH:mm" を Excel の日付にする。
 * Excel には時差の概念がないため、見たままの日時になるよう UTC として作る。
 */
export function toExcelDate(s: string): Date | null {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0)));
}

function stampToExcelDate(ms: number): Date {
  const d = new Date(ms);
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()));
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}

// 写真のサムネイルの大きさ（ピクセル）
const IMG_BOX_W = 120;
const IMG_BOX_H = 84;
const PHOTO_ROW_HEIGHT_PT = 84; // 約112px

const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E5AA8' } } as const;
const URGENT_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDE8E6' } } as const;
const TOTAL_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2F8' } } as const;
const THIN = { style: 'thin', color: { argb: 'FFC9D1DE' } } as const;
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

export async function buildWorkbook(input: ExportInput): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = '施設修繕記録';
  wb.created = input.now;

  const { names } = input;
  const hasPhotos = [...input.photos.values()].some((p) => p.length > 0);

  // ================= シート1：記録一覧 =================
  const ws = wb.addWorksheet('記録一覧', {
    views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });

  type Col = { header: string; width: number; get: (r: RecordItem) => unknown; fmt?: string; wrap?: boolean; center?: boolean };
  const cols: Col[] = [
    { header: '管理番号', width: 11, get: (r) => r.no, center: true },
    { header: '発生日', width: 12, get: (r) => toExcelDate(r.occurredAt.slice(0, 10)), fmt: 'yyyy/mm/dd' },
    { header: '学校名', width: 22, get: (r) => names.schoolName(r.schoolId), wrap: true },
    { header: '校舎名', width: 12, get: (r) => names.buildingName(r.buildingId), wrap: true },
    { header: '場所詳細', width: 16, get: (r) => r.location, wrap: true },
    { header: '分類', width: 12, get: (r) => names.categoryName(r.categoryId) },
    { header: '緊急度', width: 7, get: (r) => r.urgency, center: true },
    { header: '担当者', width: 9, get: (r) => names.staffName(r.staffId) },
    { header: '発見者・報告者', width: 12, get: (r) => r.reporter, wrap: true },
    { header: '内容', width: 28, get: (r) => r.title, wrap: true },
    { header: '状況', width: 30, get: (r) => r.situation, wrap: true },
    { header: '詳細', width: 30, get: (r) => r.detail, wrap: true },
    { header: '業者連絡', width: 8, get: (r) => (r.vendorContacted ? '済' : '未'), center: true },
    { header: '業者名', width: 18, get: (r) => r.vendorName, wrap: true },
    { header: '業者連絡日', width: 12, get: (r) => toExcelDate(r.vendorContactDate), fmt: 'yyyy/mm/dd' },
    { header: '業者担当者・連絡先', width: 20, get: (r) => r.vendorContact, wrap: true },
    { header: '見積金額／実費（円）', width: 14, get: (r) => r.amount, fmt: '#,##0' },
    { header: '対応状況', width: 11, get: (r) => r.status, center: true },
    { header: '完了日', width: 12, get: (r) => toExcelDate(r.completedDate), fmt: 'yyyy/mm/dd' },
    { header: '対応内容・結果', width: 30, get: (r) => r.result, wrap: true },
    { header: '備考', width: 20, get: (r) => r.note, wrap: true },
    { header: '写真枚数', width: 8, get: (r) => input.photos.get(r.id!)?.length ?? 0, center: true },
  ];
  const photoStartCol = cols.length + 1; // 写真1 の列番号（1始まり）
  if (hasPhotos) {
    for (let i = 1; i <= MAX_PHOTOS; i++) cols.push({ header: `写真${i}`, width: 18, get: () => null, center: true });
  }
  cols.push(
    { header: '登録日時', width: 17, get: (r) => stampToExcelDate(r.createdAt), fmt: 'yyyy/mm/dd hh:mm' },
    { header: '更新日時', width: 17, get: (r) => stampToExcelDate(r.updatedAt), fmt: 'yyyy/mm/dd hh:mm' },
  );

  ws.columns = cols.map((c) => ({ header: c.header, width: c.width }));
  const header = ws.getRow(1);
  header.height = 30;
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = HEADER_FILL;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = BORDER;
  });

  for (const [i, r] of input.records.entries()) {
    const row = ws.getRow(i + 2);
    cols.forEach((c, j) => {
      const cell = row.getCell(j + 1);
      const v = c.get(r);
      cell.value = v === '' || v === undefined ? null : (v as never);
      if (c.fmt) cell.numFmt = c.fmt;
      cell.alignment = {
        vertical: 'top',
        wrapText: !!c.wrap,
        horizontal: c.center ? 'center' : undefined,
      };
      cell.border = BORDER;
    });
    if (isUrgentOpen(r)) {
      row.getCell(cols.findIndex((c) => c.header === '緊急度') + 1).fill = URGENT_FILL;
      row.getCell(cols.findIndex((c) => c.header === '緊急度') + 1).font = { bold: true, color: { argb: 'FFC0392B' } };
    }

    // 写真のサムネイルを埋め込む（各写真のセルには「対応前／対応後」も書く）
    const photos = input.photos.get(r.id!) ?? [];
    if (hasPhotos && photos.length) {
      row.height = PHOTO_ROW_HEIGHT_PT;
      for (const [k, p] of photos.slice(0, MAX_PHOTOS).entries()) {
        const col = photoStartCol + k;
        const cell = row.getCell(col);
        cell.value = p.kind;
        cell.alignment = { vertical: 'bottom', horizontal: 'center' };
        cell.font = { size: 9, color: { argb: 'FF667085' } };
        const scale = Math.min(IMG_BOX_W / p.width, IMG_BOX_H / p.height);
        const imageId = wb.addImage({ base64: await blobToBase64(p.thumb), extension: 'jpeg' });
        ws.addImage(imageId, {
          tl: { col: col - 1 + 0.04, row: i + 1 + 0.04 },
          ext: { width: Math.round(p.width * scale), height: Math.round(p.height * scale) },
          editAs: 'oneCell',
        });
      }
    }
  }

  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, input.records.length + 1), column: cols.length } };
  ws.pageSetup.printTitlesRow = '1:1';

  // ================= シート2：集計 =================
  const sum = computeSummary(input.records, input.schools, input.categories);
  const ss = wb.addWorksheet('集計', { pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  ss.columns = [{ width: 26 }, ...STATUSES.map(() => ({ width: 11 })), { width: 9 }, { width: 15 }];

  ss.getCell('A1').value = '施設修繕記録 集計';
  ss.getCell('A1').font = { bold: true, size: 16 };
  ss.getCell('A2').value = '出力日時';
  ss.getCell('B2').value = stampToExcelDate(input.now.getTime());
  ss.getCell('B2').numFmt = 'yyyy/mm/dd hh:mm';
  ss.getCell('B2').alignment = { horizontal: 'left' };
  ss.getCell('A3').value = '絞り込み条件';
  ss.getCell('B3').value = input.filterText;
  ss.getCell('A4').value = '対象件数';
  ss.getCell('B4').value = input.records.length;
  ss.getCell('B4').numFmt = '#,##0"件"';
  ss.getCell('B4').alignment = { horizontal: 'left' };
  ss.getCell('A5').value = '金額の合計';
  ss.getCell('B5').value = sum.schoolTotal.amount;
  ss.getCell('B5').numFmt = '#,##0"円"';
  ss.getCell('B5').alignment = { horizontal: 'left' };
  for (const a of ['A2', 'A3', 'A4', 'A5']) ss.getCell(a).font = { bold: true };

  const styleHeader = (rowNo: number, n: number) => {
    for (let c = 1; c <= n; c++) {
      const cell = ss.getRow(rowNo).getCell(c);
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = HEADER_FILL;
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = BORDER;
    }
  };
  const styleBody = (rowNo: number, n: number, total = false) => {
    for (let c = 1; c <= n; c++) {
      const cell = ss.getRow(rowNo).getCell(c);
      cell.border = BORDER;
      if (c > 1) cell.numFmt = '#,##0';
      if (total) {
        cell.font = { bold: true };
        cell.fill = TOTAL_FILL;
      }
    }
  };

  // 学校別 × 対応状況
  let r = 7;
  ss.getCell(`A${r}`).value = '学校別 × 対応状況（件数）';
  ss.getCell(`A${r}`).font = { bold: true, size: 13 };
  r++;
  const schoolHeader = ['学校名', ...STATUSES, '合計', '金額合計（円）'];
  ss.getRow(r).values = schoolHeader;
  styleHeader(r, schoolHeader.length);
  for (const s of [...sum.schools, sum.schoolTotal]) {
    r++;
    ss.getRow(r).values = [s.name, ...STATUSES.map((st) => s.byStatus[st]), s.total, s.amount];
    styleBody(r, schoolHeader.length, s === sum.schoolTotal);
  }

  // 分類別
  r += 2;
  ss.getCell(`A${r}`).value = '分類別（件数・金額）';
  ss.getCell(`A${r}`).font = { bold: true, size: 13 };
  r++;
  const catHeader = ['分類', '件数', '金額合計（円）'];
  ss.getRow(r).values = catHeader;
  styleHeader(r, catHeader.length);
  for (const c of [...sum.categories, sum.categoryTotal]) {
    r++;
    ss.getRow(r).values = [c.name, c.count, c.amount];
    styleBody(r, catHeader.length, c === sum.categoryTotal);
  }

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
