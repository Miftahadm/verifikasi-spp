import writeXlsxFile, { type Row } from 'write-excel-file/browser';
import type { LaporanTerkiniResponse, LaporanTransaksiRow } from '../types/adm.ts';

export interface CategorySummaryItem {
  category: string;
  amountRp: number;
  count: number;
  percentage: number;
}

export type FinancialStatusCode = 'surplus-sehat' | 'surplus-waspada' | 'seimbang' | 'defisit';

export interface TransaksiSummaryResult {
  filterLabel: string;
  totalRows: number;
  pemasukanTotalRp: number;
  pemasukanCount: number;
  pengeluaranTotalRp: number;
  pengeluaranCount: number;
  netCashflowRp: number;
  expenseRatioPercent: number;
  bsiPengeluaranTotalRp: number;
  bsiPengeluaranCount: number;
  pengeluaranByCategory: CategorySummaryItem[];
  pemasukanByCategory: CategorySummaryItem[];
  statusCode: FinancialStatusCode;
  statusLabel: string;
  statusDescription: string;
  rekomendasiLangkah: string[];
  tunggakanSppRp: number;
  santriNunggakCount: number;
  netTunggakanRp: number;
  saldoTerkiniRp: number | null;
  saldoTerkiniSource: 'live-bsi-col-j' | 'manual-fallback' | 'sheet1-cashless-fallback' | 'not-connected';
  saldoTerkiniLabel: string;
  saldoTerkiniCellRef: string;
  rows: LaporanTransaksiRow[];
}

export function formatRupiahClient(amount: number): string {
  const prefix = amount < 0 ? '-Rp ' : 'Rp ';
  return `${prefix}${Math.round(Math.abs(amount)).toLocaleString('id-ID')}`;
}

export function computeTransaksiSummary(
  rows: LaporanTransaksiRow[],
  report: Pick<LaporanTerkiniResponse, 'summary' | 'bsiSync' | 'manualSaldoColJFallback'> &
    Partial<Pick<LaporanTerkiniResponse, 'activeSeedName' | 'dataSource'>>,
  filterLabel: string
): TransaksiSummaryResult {
  let pemasukanTotalRp = 0;
  let pemasukanCount = 0;
  let pengeluaranTotalRp = 0;
  let pengeluaranCount = 0;
  let bsiPengeluaranTotalRp = 0;
  let bsiPengeluaranCount = 0;

  const expenseMap = new Map<string, { amountRp: number; count: number }>();
  const incomeMap = new Map<string, { amountRp: number; count: number }>();

  for (const row of rows) {
    const amount = Math.max(0, Math.round(row.nominalRp || 0));
    const cat = row.category?.trim() || (row.type === 'pengeluaran' ? 'Lain-lain' : 'Pemasukan Lainnya');

    if (row.type === 'pengeluaran') {
      pengeluaranTotalRp += amount;
      pengeluaranCount++;
      // Kategorisasi Pengeluaran (Tertinggi ke Terendah) otomatis hanya mengambil dari sumber sheet "BSI"
      if (row.source === 'BSI') {
        bsiPengeluaranTotalRp += amount;
        bsiPengeluaranCount++;
        const prev = expenseMap.get(cat) ?? { amountRp: 0, count: 0 };
        prev.amountRp += amount;
        prev.count++;
        expenseMap.set(cat, prev);
      }
    } else {
      pemasukanTotalRp += amount;
      pemasukanCount++;
      const prev = incomeMap.get(cat) ?? { amountRp: 0, count: 0 };
      prev.amountRp += amount;
      prev.count++;
      incomeMap.set(cat, prev);
    }
  }

  const pengeluaranByCategory: CategorySummaryItem[] = Array.from(expenseMap.entries())
    .map(([category, v]) => ({
      category,
      amountRp: v.amountRp,
      count: v.count,
      percentage:
        bsiPengeluaranTotalRp > 0 ? Math.round((v.amountRp / bsiPengeluaranTotalRp) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.amountRp - a.amountRp || b.count - a.count);

  const pemasukanByCategory: CategorySummaryItem[] = Array.from(incomeMap.entries())
    .map(([category, v]) => ({
      category,
      amountRp: v.amountRp,
      count: v.count,
      percentage:
        pemasukanTotalRp > 0 ? Math.round((v.amountRp / pemasukanTotalRp) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.amountRp - a.amountRp || b.count - a.count);

  const netCashflowRp = pemasukanTotalRp - pengeluaranTotalRp;
  const expenseRatioPercent =
    pemasukanTotalRp > 0
      ? Math.round((pengeluaranTotalRp / pemasukanTotalRp) * 1000) / 10
      : pengeluaranTotalRp > 0
        ? 100
        : 0;

  const tunggakanSppRp = report.summary.totalTunggakanRp;
  const santriNunggakCount = report.summary.santriNunggakCount;
  const netTunggakanRp = report.summary.netTunggakanRp;

  // Saldo Terkini prioritizes live Column J from sheet "BSI", then manual override,
  // then real Saldo Cashless nominal from Sheet1 so single-sheet CSV always displays spreadsheet data
  let saldoTerkiniRp: number | null = null;
  let saldoTerkiniSource: TransaksiSummaryResult['saldoTerkiniSource'] = 'not-connected';
  let saldoTerkiniLabel = 'Sheet1 belum memuat nominal saldo';
  let saldoTerkiniCellRef = '';

  const activeSpreadsheetLabel =
    report.dataSource === 'google-sheets'
      ? 'Google Sheets (Live)'
      : report.activeSeedName || 'BAYAR_SPP_c5a22202';

  if (report.bsiSync.saldoTerkiniColJ !== null) {
    saldoTerkiniRp = report.bsiSync.saldoTerkiniColJ;
    saldoTerkiniSource = 'live-bsi-col-j';
    saldoTerkiniLabel = `Live Sheet "BSI" baris ke-2 (${report.bsiSync.saldoTerkiniColJHeader || 'Kolom J'})`;
    saldoTerkiniCellRef = report.bsiSync.saldoTerkiniColJCell;
  } else if (report.manualSaldoColJFallback) {
    saldoTerkiniRp = report.manualSaldoColJFallback.amountRp;
    saldoTerkiniSource = 'manual-fallback';
    saldoTerkiniLabel = report.manualSaldoColJFallback.note || 'Referensi manual BSI!J2';
    saldoTerkiniCellRef = 'Manual';
  } else if (report.summary.totalSaldoCashlessRp > 0 || report.bsiSync.totalSaldoCashlessRp > 0) {
    saldoTerkiniRp = report.bsiSync.totalSaldoCashlessRp || report.summary.totalSaldoCashlessRp;
    saldoTerkiniSource = 'sheet1-cashless-fallback';
    saldoTerkiniLabel = `Total Saldo Cashless ${activeSpreadsheetLabel} (J2 Sheet1 = AKSES MSS)`;
    saldoTerkiniCellRef = 'Sheet1!AQ';
  }

  // Status Keuangan classification
  let statusCode: FinancialStatusCode = 'seimbang';
  let statusLabel = 'Seimbang';
  let statusDescription = 'Arus kas pemasukan dan pengeluaran berada pada posisi berimbang.';

  if (rows.length === 0) {
    statusCode = 'seimbang';
    statusLabel = 'Belum Ada Data Filter';
    statusDescription = 'Tidak ada transaksi pada filter aktif saat ini.';
  } else if (netCashflowRp < 0) {
    statusCode = 'defisit';
    statusLabel = 'Defisit — Perlu Evaluasi';
    statusDescription = `Pengeluaran melebihi pemasukan sebesar ${formatRupiahClient(
      Math.abs(netCashflowRp)
    )} pada filter ini. Prioritaskan pengendalian pos operasional terbesar dan penagihan tunggakan SPP.`;
  } else if (
    netCashflowRp > 0 &&
    (expenseRatioPercent >= 75 || (pemasukanTotalRp > 0 && tunggakanSppRp > pemasukanTotalRp * 0.6))
  ) {
    statusCode = 'surplus-waspada';
    statusLabel = 'Surplus Waspada';
    statusDescription = `Arus kas surplus ${formatRupiahClient(
      netCashflowRp
    )}, namun rasio pengeluaran (${expenseRatioPercent.toFixed(1)}%) atau tunggakan SPP (${formatRupiahClient(
      tunggakanSppRp
    )}) masih perlu dipantau ketat.`;
  } else if (netCashflowRp > 0) {
    statusCode = 'surplus-sehat';
    statusLabel = 'Surplus Sehat';
    statusDescription =
      pengeluaranCount === 0
        ? `Pemasukan tercatat ${formatRupiahClient(
            pemasukanTotalRp
          )} dari ${activeSpreadsheetLabel} tanpa baris pengeluaran tercatat pada filter ini (Sheet1 CSV hanya memuat data pembayaran SPP).`
        : `Arus kas positif ${formatRupiahClient(
            netCashflowRp
          )} dengan rasio pengeluaran ${expenseRatioPercent.toFixed(1)}% dari total pemasukan (${activeSpreadsheetLabel}).`;
  }

  // Actionable, data-driven recommendations in Indonesian
  const rekomendasiLangkah: string[] = [];

  if (netCashflowRp < 0) {
    rekomendasiLangkah.push(
      `Tutup selisih defisit ${formatRupiahClient(
        Math.abs(netCashflowRp)
      )} dengan menunda pengeluaran non-mendesak dan mengoptimalkan penagihan SPP tertunggak.`
    );
  }

  if (pengeluaranByCategory.length > 0) {
    const topExp = pengeluaranByCategory[0];
    rekomendasiLangkah.push(
      `Pos pengeluaran tertinggi (sumber sheet "BSI") adalah "${topExp.category}" sebesar ${formatRupiahClient(
        topExp.amountRp
      )} (${topExp.percentage.toFixed(1)}% dari total pengeluaran BSI). Lakukan tinjauan efisiensi/anggaran pada pos ini terlebih dahulu.`
    );
    if (pengeluaranByCategory.length >= 2) {
      const secondExp = pengeluaranByCategory[1];
      rekomendasiLangkah.push(
        `Pos terbesar kedua (sheet "BSI") adalah "${secondExp.category}" (${formatRupiahClient(
          secondExp.amountRp
        )} · ${secondExp.percentage.toFixed(1)}%). Bandingkan realisasi kedua pos teratas dengan rencana anggaran bulanan.`
      );
    }
  } else {
    rekomendasiLangkah.push(
      `Belum ada baris pengeluaran bersumber dari sheet "BSI" pada filter aktif (Rp 0). Hubungkan tab "BSI" di Google Sheets agar kategorisasi beban tertinggi ke terendah terisi otomatis.`
    );
  }

  if (tunggakanSppRp > 0) {
    const recovery30 = Math.round(tunggakanSppRp * 0.3);
    rekomendasiLangkah.push(
      `Tunggakan SPP aktif mencapai ${formatRupiahClient(
        tunggakanSppRp
      )} (${santriNunggakCount} santri). Fokus penagihan bertahap minimal 30% dapat menambah arus kas masuk sekitar ${formatRupiahClient(
        recovery30
      )}.`
    );
  }

  if (saldoTerkiniSource === 'live-bsi-col-j' && saldoTerkiniRp !== null) {
    if (pengeluaranTotalRp > 0 && saldoTerkiniRp < pengeluaranTotalRp) {
      rekomendasiLangkah.push(
        `Saldo terkini BSI Kolom J (${formatRupiahClient(
          saldoTerkiniRp
        )}) lebih rendah dari total pengeluaran periode ini (${formatRupiahClient(
          pengeluaranTotalRp
        )}). Jaga likuiditas kas sebelum melakukan belanja besar.`
      );
    } else {
      rekomendasiLangkah.push(
        `Saldo terkini BSI (${saldoTerkiniCellRef}: ${formatRupiahClient(
          saldoTerkiniRp
        )}) mencukupi arus kas berjalan; lakukan rekonsiliasi rutin terhadap mutasi masuk/keluar.`
      );
    }
  } else if (saldoTerkiniSource === 'sheet1-cashless-fallback' && saldoTerkiniRp !== null) {
    rekomendasiLangkah.push(
      `Nominal ${formatRupiahClient(
        saldoTerkiniRp
      )} bersumber dari Total Saldo Cashless (${activeSpreadsheetLabel}, Sheet1 Kolom AQ) karena file CSV hanya mengekspor 1 sheet dan sel J2 di Sheet1 berisi "01100984" (kolom "AKSES MSS"). Hubungkan Google Sheets (sel BSI!J2) atau isi referensi manual agar saldo rekening BSI tampil persis.`
    );
  } else if (saldoTerkiniSource === 'not-connected') {
    rekomendasiLangkah.push(
      'Tab "BSI" (sel BSI!J2) belum terhubung langsung ke Google Sheets. Hubungkan kredensial server atau masukkan referensi Saldo Terkini sementara agar proyeksi likuiditas lebih akurat.'
    );
  }

  return {
    filterLabel,
    totalRows: rows.length,
    pemasukanTotalRp,
    pemasukanCount,
    pengeluaranTotalRp,
    pengeluaranCount,
    netCashflowRp,
    expenseRatioPercent,
    bsiPengeluaranTotalRp,
    bsiPengeluaranCount,
    pengeluaranByCategory,
    pemasukanByCategory,
    statusCode,
    statusLabel,
    statusDescription,
    rekomendasiLangkah,
    tunggakanSppRp,
    santriNunggakCount,
    netTunggakanRp,
    saldoTerkiniRp,
    saldoTerkiniSource,
    saldoTerkiniLabel,
    saldoTerkiniCellRef,
    rows,
  };
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

export async function exportTransaksiSummaryXlsx(
  summary: TransaksiSummaryResult,
  options?: { title?: string; fileSlug?: string }
): Promise<void> {
  const title = options?.title || 'RANGKUMAN TRANSAKSI TERBARU & KONDISI KEUANGAN';
  const generatedLabel = new Date().toLocaleString('id-ID');

  const sheetData: Row[] = [
    [
      {
        value: title,
        type: String,
        fontWeight: 'bold',
        fontSize: 13,
        textColor: '#0F172A',
        columnSpan: 7,
        height: 24,
        alignVertical: 'center',
      },
    ],
    [
      {
        value: `Dicetak: ${generatedLabel} | Filter: ${summary.filterLabel} | Total Data: ${summary.totalRows} transaksi`,
        type: String,
        fontSize: 10,
        textColor: '#475569',
        columnSpan: 7,
        height: 20,
        alignVertical: 'center',
      },
    ],
    [null],
    [
      {
        value: 'RINGKASAN KEUANGAN',
        type: String,
        fontWeight: 'bold',
        textColor: '#FFFFFF',
        backgroundColor: '#0F766E',
        columnSpan: 2,
        height: 22,
      },
      null,
      {
        value: 'KETERANGAN / STATUS',
        type: String,
        fontWeight: 'bold',
        textColor: '#FFFFFF',
        backgroundColor: '#0F766E',
        columnSpan: 5,
        height: 22,
      },
    ],
    [
      { value: 'Total Pemasukan', type: String, fontWeight: 'bold', borderStyle: 'thin', borderColor: '#CBD5E1' },
      { value: summary.pemasukanTotalRp, type: Number, format: '#,##0', borderStyle: 'thin', borderColor: '#CBD5E1' },
      { value: `${summary.pemasukanCount} transaksi masuk`, type: String, columnSpan: 5, borderStyle: 'thin', borderColor: '#CBD5E1' },
    ],
    [
      { value: 'Total Pengeluaran', type: String, fontWeight: 'bold', borderStyle: 'thin', borderColor: '#CBD5E1' },
      { value: summary.pengeluaranTotalRp, type: Number, format: '#,##0', borderStyle: 'thin', borderColor: '#CBD5E1' },
      { value: `${summary.pengeluaranCount} transaksi keluar (${summary.expenseRatioPercent.toFixed(1)}% dari pemasukan)`, type: String, columnSpan: 5, borderStyle: 'thin', borderColor: '#CBD5E1' },
    ],
    [
      { value: 'Arus Kas Bersih', type: String, fontWeight: 'bold', borderStyle: 'thin', borderColor: '#CBD5E1' },
      { value: summary.netCashflowRp, type: Number, format: '#,##0', borderStyle: 'thin', borderColor: '#CBD5E1' },
      { value: summary.statusLabel, type: String, fontWeight: 'bold', columnSpan: 5, borderStyle: 'thin', borderColor: '#CBD5E1' },
    ],
    [
      { value: 'Tunggakan SPP', type: String, fontWeight: 'bold', borderStyle: 'thin', borderColor: '#CBD5E1' },
      { value: summary.tunggakanSppRp, type: Number, format: '#,##0', borderStyle: 'thin', borderColor: '#CBD5E1' },
      { value: `${summary.santriNunggakCount} santri menunggak (Net: ${formatRupiahClient(summary.netTunggakanRp)})`, type: String, columnSpan: 5, borderStyle: 'thin', borderColor: '#CBD5E1' },
    ],
    [
      { value: 'Saldo Terkini (BSI Kolom J)', type: String, fontWeight: 'bold', borderStyle: 'thin', borderColor: '#CBD5E1' },
      summary.saldoTerkiniRp !== null
        ? {
            value: summary.saldoTerkiniRp,
            type: Number,
            format: '#,##0',
            borderStyle: 'thin',
            borderColor: '#CBD5E1',
          }
        : {
            value: '-',
            type: String,
            borderStyle: 'thin',
            borderColor: '#CBD5E1',
          },
      {
        value:
          summary.saldoTerkiniRp !== null
            ? `${summary.saldoTerkiniLabel}${summary.saldoTerkiniCellRef ? ` [${summary.saldoTerkiniCellRef}]` : ''}`
            : 'Belum tersedia (menunggu koneksi Google Sheets tab BSI Kolom J)',
        type: String,
        columnSpan: 5,
        borderStyle: 'thin',
        borderColor: '#CBD5E1',
      },
    ],
    [null],
    [
      {
        value: 'KATEGORISASI PENGELUARAN BSI (TERTINGGI KE TERENDAH)',
        type: String,
        fontWeight: 'bold',
        textColor: '#FFFFFF',
        backgroundColor: '#9F1239',
        columnSpan: 4,
        height: 22,
      },
    ],
    [
      { value: 'Kategori', type: String, fontWeight: 'bold', backgroundColor: '#F1F5F9', borderStyle: 'thin', borderColor: '#CBD5E1' },
      { value: 'Jumlah (Rp)', type: String, fontWeight: 'bold', backgroundColor: '#F1F5F9', borderStyle: 'thin', borderColor: '#CBD5E1' },
      { value: 'Transaksi', type: String, fontWeight: 'bold', backgroundColor: '#F1F5F9', borderStyle: 'thin', borderColor: '#CBD5E1' },
      { value: 'Porsi (%)', type: String, fontWeight: 'bold', backgroundColor: '#F1F5F9', borderStyle: 'thin', borderColor: '#CBD5E1' },
    ],
    ...(summary.pengeluaranByCategory.length > 0
      ? summary.pengeluaranByCategory.map((cat) => [
          { value: cat.category, type: String, borderStyle: 'thin' as const, borderColor: '#CBD5E1' },
          { value: cat.amountRp, type: Number, format: '#,##0', borderStyle: 'thin' as const, borderColor: '#CBD5E1' },
          { value: cat.count, type: Number, borderStyle: 'thin' as const, borderColor: '#CBD5E1' },
          { value: `${cat.percentage.toFixed(1)}%`, type: String, borderStyle: 'thin' as const, borderColor: '#CBD5E1' },
        ])
      : [[{ value: 'Tidak ada data pengeluaran bersumber dari sheet BSI pada filter aktif', type: String, columnSpan: 4 }]]),
    [null],
    [
      {
        value: 'DESKRIPSI LANGKAH YANG SEBAIKNYA DIPERTIMBANGKAN',
        type: String,
        fontWeight: 'bold',
        textColor: '#FFFFFF',
        backgroundColor: '#1E3A8A',
        columnSpan: 7,
        height: 22,
      },
    ],
    ...summary.rekomendasiLangkah.map((step, idx) => [
      { value: `${idx + 1}. ${step}`, type: String, columnSpan: 7, wrap: true, borderStyle: 'thin' as const, borderColor: '#CBD5E1' },
    ]),
    [null],
    [
      {
        value: 'DETAIL TRANSAKSI TERBARU',
        type: String,
        fontWeight: 'bold',
        textColor: '#FFFFFF',
        backgroundColor: '#0F172A',
        columnSpan: 7,
        height: 22,
      },
    ],
    ['Tanggal', 'Jenis', 'Kategori', 'Nama / Pihak', 'Uraian', 'Nominal (Rp)', 'Sumber / Status'].map(
      (label) => ({
        value: label,
        type: String,
        fontWeight: 'bold' as const,
        backgroundColor: '#E2E8F0',
        borderStyle: 'thin' as const,
        borderColor: '#CBD5E1',
      })
    ),
    ...summary.rows.map((tx) => [
      { value: tx.date, type: String, borderStyle: 'thin' as const, borderColor: '#E2E8F0' },
      { value: tx.type === 'pengeluaran' ? 'Pengeluaran' : 'Pemasukan', type: String, borderStyle: 'thin' as const, borderColor: '#E2E8F0' },
      { value: tx.category || '-', type: String, borderStyle: 'thin' as const, borderColor: '#E2E8F0' },
      { value: tx.nama || '-', type: String, borderStyle: 'thin' as const, borderColor: '#E2E8F0' },
      { value: tx.label || '-', type: String, borderStyle: 'thin' as const, borderColor: '#E2E8F0' },
      { value: tx.nominalRp, type: Number, format: '#,##0', borderStyle: 'thin' as const, borderColor: '#E2E8F0' },
      { value: `${tx.source} · ${tx.status}`, type: String, borderStyle: 'thin' as const, borderColor: '#E2E8F0' },
    ]),
  ];

  const columns = [
    { width: 22 },
    { width: 18 },
    { width: 22 },
    { width: 24 },
    { width: 30 },
    { width: 18 },
    { width: 20 },
  ];

  const slug = (options?.fileSlug || 'rangkuman-transaksi-terbaru')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-');
  await writeXlsxFile(
    sheetData,
    {
      sheet: 'Rangkuman Transaksi',
      orientation: 'landscape',
      columns,
    },
    { worker: false }
  ).toFile(`${slug}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export async function exportTransaksiSummaryJpeg(
  summary: TransaksiSummaryResult,
  options?: { title?: string; fileSlug?: string }
): Promise<void> {
  const title = options?.title || 'Rangkuman Keuangan & Transaksi Terbaru';
  const width = 1200;
  const pad = 48;
  const innerW = width - pad * 2;

  // Measure dynamic height
  const probe = document.createElement('canvas');
  const pctx = probe.getContext('2d');
  if (!pctx) throw new Error('Canvas tidak didukung oleh browser.');

  pctx.font = '15px system-ui, -apple-system, sans-serif';
  const recLines: string[][] = summary.rekomendasiLangkah.map((step, i) =>
    wrapCanvasText(pctx, `${i + 1}. ${step}`, innerW - 44)
  );
  const recHeight = recLines.reduce((acc, lines) => acc + lines.length * 22 + 10, 56);

  const topCategories = summary.pengeluaranByCategory.slice(0, 6);
  const catHeight = Math.max(120, 58 + Math.max(1, topCategories.length) * 38);

  const previewRows = summary.rows.slice(0, 10);
  const tableHeight = 62 + Math.max(1, previewRows.length) * 34;

  const height = 140 + 205 + catHeight + 24 + recHeight + 24 + tableHeight + 64;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context tidak tersedia.');

  // Background
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, width, height);

  // Header Banner
  const headerGrad = ctx.createLinearGradient(0, 0, width, 128);
  headerGrad.addColorStop(0, '#0F766E');
  headerGrad.addColorStop(1, '#115E59');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(0, 0, width, 128);

  ctx.fillStyle = '#CCFBF1';
  ctx.font = '600 13px system-ui, -apple-system, sans-serif';
  ctx.fillText('LAPORAN TERKINI · DASHBOARD KEUANGAN ADMIN', pad, 38);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(title, pad, 76);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '14px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `Filter: ${summary.filterLabel}  |  Total: ${summary.totalRows} transaksi  |  Dicetak: ${new Date().toLocaleString('id-ID')}`,
    pad,
    106
  );

  // KPI Grid (3 cols x 2 rows)
  let y = 152;
  const gap = 16;
  const cardW = (innerW - gap * 2) / 3;
  const cardH = 88;

  const statusColor =
    summary.statusCode === 'defisit'
      ? '#BE123C'
      : summary.statusCode === 'surplus-waspada'
        ? '#B45309'
        : summary.statusCode === 'surplus-sehat'
          ? '#047857'
          : '#334155';

  const kpis = [
    {
      label: 'TOTAL PEMASUKAN',
      value: formatRupiahClient(summary.pemasukanTotalRp),
      sub: `${summary.pemasukanCount} transaksi masuk`,
      color: '#047857',
    },
    {
      label: 'TOTAL PENGELUARAN',
      value: formatRupiahClient(summary.pengeluaranTotalRp),
      sub: `${summary.pengeluaranCount} transaksi keluar (${summary.expenseRatioPercent.toFixed(1)}%)`,
      color: '#BE123C',
    },
    {
      label: 'STATUS KEUANGAN',
      value: summary.statusLabel,
      sub: `Arus kas bersih: ${formatRupiahClient(summary.netCashflowRp)}`,
      color: statusColor,
    },
    {
      label: 'TUNGGAKAN SPP',
      value: formatRupiahClient(summary.tunggakanSppRp),
      sub: `${summary.santriNunggakCount} santri menunggak`,
      color: '#B91C1C',
    },
    {
      label: 'SALDO TERKINI (BSI KOLOM J)',
      value:
        summary.saldoTerkiniRp !== null
          ? formatRupiahClient(summary.saldoTerkiniRp)
          : 'Belum Terhubung',
      sub: summary.saldoTerkiniCellRef
        ? `${summary.saldoTerkiniCellRef} · ${summary.saldoTerkiniLabel}`
        : 'Belum tersedia',
      color: '#0F766E',
    },
    {
      label: 'POS PENGELUARAN TERTINGGI',
      value:
        summary.pengeluaranByCategory.length > 0
          ? summary.pengeluaranByCategory[0].category
          : 'Belum Ada',
      sub:
        summary.pengeluaranByCategory.length > 0
          ? `${formatRupiahClient(summary.pengeluaranByCategory[0].amountRp)} (${summary.pengeluaranByCategory[0].percentage.toFixed(1)}%)`
          : 'Belum ada transaksi keluar',
      color: '#1E293B',
    },
  ];

  kpis.forEach((kpi, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const cx = pad + col * (cardW + gap);
    const cy = y + row * (cardH + gap);

    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cx, cy, cardW, cardH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = '700 11px system-ui, -apple-system, sans-serif';
    ctx.fillText(kpi.label, cx + 16, cy + 25);

    ctx.fillStyle = kpi.color;
    ctx.font = '700 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(kpi.value.slice(0, 26), cx + 16, cy + 54);

    ctx.fillStyle = '#475569';
    ctx.font = '12px system-ui, -apple-system, sans-serif';
    ctx.fillText(kpi.sub.slice(0, 44), cx + 16, cy + 74);
  });

  // Expense Categories Ranked Highest -> Lowest
  y += cardH * 2 + gap + 22;
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.roundRect(pad, y, innerW, catHeight, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 15px system-ui, -apple-system, sans-serif';
  ctx.fillText('Kategorisasi Pengeluaran Sheet BSI (Tertinggi ke Terendah)', pad + 20, y + 32);

  if (topCategories.length === 0) {
    ctx.fillStyle = '#64748B';
    ctx.font = '14px system-ui, -apple-system, sans-serif';
    ctx.fillText('Belum ada data pengeluaran bersumber dari sheet BSI pada filter aktif.', pad + 20, y + 72);
  } else {
    const maxAmt = Math.max(1, topCategories[0].amountRp);
    topCategories.forEach((cat, idx) => {
      const rowY = y + 58 + idx * 38;
      ctx.fillStyle = '#1E293B';
      ctx.font = '600 13px system-ui, -apple-system, sans-serif';
      ctx.fillText(`${idx + 1}. ${cat.category}`, pad + 20, rowY + 14);

      const barX = pad + 280;
      const barW = innerW - 530;
      ctx.fillStyle = '#F1F5F9';
      ctx.beginPath();
      ctx.roundRect(barX, rowY + 2, barW, 18, 6);
      ctx.fill();

      const fillW = Math.max(8, Math.round((cat.amountRp / maxAmt) * barW));
      ctx.fillStyle = idx === 0 ? '#BE123C' : idx === 1 ? '#E11D48' : '#FB7185';
      ctx.beginPath();
      ctx.roundRect(barX, rowY + 2, fillW, 18, 6);
      ctx.fill();

      ctx.fillStyle = '#0F172A';
      ctx.font = '600 13px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(
        `${formatRupiahClient(cat.amountRp)} (${cat.percentage.toFixed(1)}%)`,
        width - pad - 20,
        rowY + 15
      );
      ctx.textAlign = 'left';
    });
  }

  // Recommendations Box
  y += catHeight + 24;
  ctx.fillStyle = '#EFF6FF';
  ctx.strokeStyle = '#BFDBFE';
  ctx.beginPath();
  ctx.roundRect(pad, y, innerW, recHeight, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#1E3A8A';
  ctx.font = '700 15px system-ui, -apple-system, sans-serif';
  ctx.fillText('Deskripsi Langkah yang Sebaiknya Dipertimbangkan', pad + 20, y + 32);

  let ry = y + 58;
  ctx.fillStyle = '#1E293B';
  ctx.font = '15px system-ui, -apple-system, sans-serif';
  for (const lines of recLines) {
    for (const line of lines) {
      ctx.fillText(line, pad + 22, ry);
      ry += 22;
    }
    ry += 10;
  }

  // Sample Latest Transactions Table
  y += recHeight + 24;
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#E2E8F0';
  ctx.beginPath();
  ctx.roundRect(pad, y, innerW, tableHeight, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 15px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `Ringkasan Daftar Transaksi (${previewRows.length} terbaru dari ${summary.rows.length} baris)`,
    pad + 20,
    y + 30
  );

  let ty = y + 54;
  ctx.fillStyle = '#F1F5F9';
  ctx.fillRect(pad + 12, ty - 16, innerW - 24, 24);
  ctx.fillStyle = '#475569';
  ctx.font = '700 11px system-ui, -apple-system, sans-serif';
  ctx.fillText('TANGGAL', pad + 20, ty);
  ctx.fillText('JENIS', pad + 135, ty);
  ctx.fillText('KATEGORI', pad + 255, ty);
  ctx.fillText('URAIAN / NAMA', pad + 445, ty);
  ctx.textAlign = 'right';
  ctx.fillText('NOMINAL', width - pad - 20, ty);
  ctx.textAlign = 'left';
  ty += 26;

  if (previewRows.length === 0) {
    ctx.fillStyle = '#64748B';
    ctx.font = '13px system-ui, -apple-system, sans-serif';
    ctx.fillText('Tidak ada transaksi untuk ditampilkan.', pad + 20, ty);
  } else {
    previewRows.forEach((row) => {
      ctx.fillStyle = '#334155';
      ctx.font = '12px monospace';
      ctx.fillText(row.date, pad + 20, ty);
      ctx.fillStyle = row.type === 'pengeluaran' ? '#BE123C' : '#047857';
      ctx.font = '700 12px system-ui, -apple-system, sans-serif';
      ctx.fillText(row.type === 'pengeluaran' ? 'Keluar' : 'Masuk', pad + 135, ty);
      ctx.fillStyle = '#334155';
      ctx.font = '12px system-ui, -apple-system, sans-serif';
      ctx.fillText((row.category || '-').slice(0, 24), pad + 255, ty);
      ctx.fillText(`${row.nama} — ${row.label}`.slice(0, 52), pad + 445, ty);
      ctx.textAlign = 'right';
      ctx.fillStyle = row.type === 'pengeluaran' ? '#BE123C' : '#047857';
      ctx.font = '700 12px monospace';
      ctx.fillText(formatRupiahClient(row.nominalRp), width - pad - 20, ty);
      ctx.textAlign = 'left';

      ctx.strokeStyle = '#F1F5F9';
      ctx.beginPath();
      ctx.moveTo(pad + 16, ty + 10);
      ctx.lineTo(width - pad - 16, ty + 10);
      ctx.stroke();
      ty += 34;
    });
  }

  // Footer
  ctx.fillStyle = '#94A3B8';
  ctx.font = '12px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    'Dokumen ini dibuat otomatis dari data Panel Manajemen Admin — Laporan Terkini.',
    pad,
    height - 24
  );

  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const anchor = document.createElement('a');
  const slug = (options?.fileSlug || 'rangkuman-transaksi-terbaru')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-');
  anchor.href = dataUrl;
  anchor.download = `${slug}-${new Date().toISOString().slice(0, 10)}.jpg`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
