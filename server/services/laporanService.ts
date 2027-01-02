import {
  SPP_ALL_MONTHS,
  type LaporanBsiSync,
  type LaporanClassBreakdown,
  type LaporanDailyPoint,
  type LaporanKelebihanItem,
  type LaporanSheetStatus,
  type LaporanTerkiniResponse,
  type LaporanTopTunggakanItem,
  type LaporanTransaksiRow,
  type SantriRecord,
  type SppAllMonth,
} from '../../src/types/adm.ts';
import {
  countPaidTargetMonths,
  isBeasiswaStudent,
  isHerSettled,
  isMonthSettled,
} from './csvParser.ts';
import {
  clearSheetsCache,
  fetchOptionalSheetValues,
  getActiveSeedName,
  getAllStudents,
  getLastSyncedAt,
  isGoogleSheetsConfigured,
} from './sheetsService.ts';
import {
  getManualSaldoBsiFallback,
  listManualTransaksi,
} from './transaksiTerbaruService.ts';

/**
 * Defensively parses Indonesian currency strings (e.g., "Rp 7,000,000", "-1,000,000", "280500").
 * Returns 0 for empty values, dashes, or spreadsheet error tokens (#VALUE!, #REF!, #N/A).
 */
export function parseRupiahValue(raw: string | undefined | null): number {
  if (!raw) return 0;
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === '-' || /#(VALUE|REF|N\/A|DIV\/0|NAME|NUM)!?/i.test(trimmed)) {
    return 0;
  }
  const lower = trimmed.toLowerCase();
  if (lower === 'yatim' || lower === 'lillah' || lower === 'free' || lower === 'gratis') {
    return 0;
  }
  const isNegative = trimmed.startsWith('-') || (trimmed.startsWith('(') && trimmed.endsWith(')'));
  // Strip currency prefix (Rp/IDR) and formatting characters; reject strings with descriptive text
  // (e.g. "TA.2026/2027 (12) - Juli 2026") so embedded years aren't concatenated into fake trillions.
  const withoutCurrencyPrefix = trimmed
    .replace(/^\(\s*/, '')
    .replace(/\s*\)$/, '')
    .replace(/^[-+]\s*/, '')
    .replace(/^(rp|idr)\.?\s*/i, '')
    .trim();
  if (/[a-zA-Z/]/.test(withoutCurrencyPrefix)) {
    return 0;
  }
  const digitsOnly = withoutCurrencyPrefix.replace(/[^0-9]/g, '');
  if (!digitsOnly) return 0;
  const num = Number(digitsOnly);
  if (!Number.isFinite(num)) return 0;
  return isNegative ? -num : num;
}

/**
 * Normalizes mixed spreadsheet date strings into YYYY-MM-DD when possible.
 * Handles formats like "2026.08.03", "2026/12/29", "2027/1/1", "2026.11..02",
 * "2026.10.014", "Bu Haji 2026/11/29", and "12/11" (MM/DD assumed in 2026).
 */
export function normalizeSheetDate(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s || s === '-') return null;

  // Match full YYYY.MM.DD / YYYY/MM/DD / YYYY-MM-DD (tolerate accidental double dots or trailing digit typos)
  const fullMatch = s.match(/(20\d{2})[./-]+(\d{1,2})[./-]+(\d{1,3})/);
  if (fullMatch) {
    const year = Number(fullMatch[1]);
    const month = Number(fullMatch[2]);
    let day = Number(fullMatch[3]);
    if (day > 31 && fullMatch[3].length === 3) {
      day = Number(fullMatch[3].slice(0, 2));
    }
    if (year >= 2024 && year <= 2030 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // Match short MM/DD or DD/MM formatted like "12/11" (Dec 11 in Sheet1)
  const shortMatch = s.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (shortMatch) {
    const a = Number(shortMatch[1]);
    const b = Number(shortMatch[2]);
    if (a >= 1 && a <= 12 && b >= 1 && b <= 31) {
      return `2026-${String(a).padStart(2, '0')}-${String(b).padStart(2, '0')}`;
    }
  }

  return null;
}

function getMonthCellValue(student: SantriRecord, month: SppAllMonth): string {
  if (
    month === 'JULI 2026' ||
    month === 'AGUST' ||
    month === 'SEPT' ||
    month === 'OKT' ||
    month === 'NOV' ||
    month === 'DES'
  ) {
    return student.semesterGanjil[month] ?? '';
  }
  return student.payments[month] ?? '';
}

function inferExpenseCategory(text: string): string {
  const lower = text.toLowerCase();
  if (/gaji|honor|tunjangan|insentif|bisyarah|upah/.test(lower)) return 'Gaji & Honor';
  if (/makan|dapur|beras|lauk|konsumsi|snack|katering|galon/.test(lower)) return 'Konsumsi & Dapur';
  if (/listrik|pln|air|pdam|internet|wifi|indihome|token/.test(lower)) {
    return 'Listrik, Air & Internet';
  }
  if (/bangun|perbaik|cat|servis|renovas|sapras|sarpras|tukang|ac|lampu|pipa/.test(lower)) {
    return 'Pemeliharaan & Sarpras';
  }
  if (/atk|kertas|buku|pulpen|spidol|tinta|print|modul|ujian|rapor|kurikulum/.test(lower)) {
    return 'ATK & Pendidikan';
  }
  if (/kegiatan|lomba|rihlah|study|pramuka|event|acara|panitia/.test(lower)) {
    return 'Kegiatan Santri';
  }
  if (/beasiswa|yatim|lillah|bantuan|santunan|infaq keluar/.test(lower)) {
    return 'Beasiswa & Bantuan';
  }
  if (/operasional|bensin|transport|kas|admin|fee|materai|bank/.test(lower)) {
    return 'Operasional';
  }
  return 'Lain-lain';
}

function inferIncomeCategory(text: string): string {
  const lower = text.toLowerCase();
  if (/her|psb|daftar ulang/.test(lower)) return 'HER Semester / Kelas';
  if (/infaq|donasi|wakaf|sedekah|zakat/.test(lower)) return 'Infaq & Donasi';
  if (/cashless|top ?up|tabungan|tabsan/.test(lower)) return 'Cashless / Top Up';
  if (/buku|seragam|kitab|kalender/.test(lower)) return 'Uang Buku / Seragam';
  if (/spp/.test(lower)) return 'SPP Santri';
  return 'Pemasukan Lainnya';
}

/**
 * Extracts Saldo Terkini directly from Column J, Row 2 (BSI!J2, 0-based [1][9]) of the BSI sheet.
 */
export function extractBsiColJSaldo(matrix: string[][] | null | undefined): {
  saldoTerkiniColJ: number | null;
  saldoTerkiniColJRaw: string;
  saldoTerkiniColJCell: string;
  saldoTerkiniColJHeader: string;
} {
  if (!matrix || matrix.length < 2) {
    return {
      saldoTerkiniColJ: null,
      saldoTerkiniColJRaw: '',
      saldoTerkiniColJCell: '',
      saldoTerkiniColJHeader: '',
    };
  }
  const headerRow = matrix[0] || [];
  let colIndex = headerRow.findIndex((h) => /saldo terkini|kolom j/i.test(String(h)));
  if (colIndex < 0) colIndex = 9;
  const ROW_2_INDEX = 1;
  const headerRaw = String(headerRow[colIndex] ?? '').trim();
  const raw = String(matrix[ROW_2_INDEX]?.[colIndex] ?? '').trim();

  if (
    raw &&
    raw !== '-' &&
    !/#(VALUE|REF|N\/A|DIV\/0|NAME|NUM)!?/i.test(raw) &&
    /[0-9]/.test(raw)
  ) {
    const cleanedLetters = raw.replace(/\b(rp|idr)\b/gi, '');
    if (!/[a-zA-Z/]/.test(cleanedLetters)) {
      const value = parseRupiahValue(raw);
      return {
        saldoTerkiniColJ: value,
        saldoTerkiniColJRaw: raw,
        saldoTerkiniColJCell: 'BSI!J2',
        saldoTerkiniColJHeader: headerRaw || 'Kolom J',
      };
    }
  }

  return {
    saldoTerkiniColJ: null,
    saldoTerkiniColJRaw: '',
    saldoTerkiniColJCell: '',
    saldoTerkiniColJHeader: headerRaw || 'Kolom J',
  };
}

function hasTransactionColumns(matrix: string[][] | null | undefined): boolean {
  if (!matrix || matrix.length <= 1) return false;
  const headers = matrix[0].map((h) => String(h ?? '').trim().toUpperCase());
  const keys = ['DEBET', 'DEBIT', 'KELUAR', 'PENGELUARAN', 'KREDIT', 'CREDIT', 'MASUK', 'PEMASUKAN', 'NOMINAL', 'JUMLAH', 'AMOUNT'];
  return headers.some((h) => keys.some((k) => h.includes(k)));
}

function parseLiveTransaksiRows(matrix: string[][]): LaporanTransaksiRow[] {
  if (matrix.length <= 1) return [];
  const headers = matrix[0].map((h) => h.trim().toUpperCase());
  const findIdx = (patterns: string[]) =>
    headers.findIndex((h) => patterns.some((p) => h.includes(p)));

  const idxDate = findIdx(['TANGGAL', 'TGL', 'DATE', 'WAKTU']);
  const idxNama = findIdx(['NAMA', 'SANTRI', 'SISWA', 'PENGIRIM', 'PENERIMA']);
  const idxBsi = findIdx(['BSI', 'VA', 'REK']);
  const idxKelas = findIdx(['KELAS']);
  const idxLabel = findIdx(['KETERANGAN', 'KET', 'DESKRIPSI', 'URAIAN', 'TRANSAKSI', 'BULAN']);
  const idxCategory = findIdx(['KATEGORI', 'POS', 'AKUN']);
  const idxType = findIdx(['JENIS', 'TIPE', 'ARUS', 'MUTASI', 'DK']);
  const idxDebit = findIdx(['DEBET', 'DEBIT', 'KELUAR', 'PENGELUARAN']);
  const idxCredit = findIdx(['KREDIT', 'CREDIT', 'MASUK', 'PEMASUKAN']);
  const idxNominal = findIdx(['NOMINAL', 'JUMLAH', 'RP', 'TOTAL', 'AMOUNT']);
  const idxStatus = findIdx(['STATUS', 'KODE']);

  const rows: LaporanTransaksiRow[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (!row || row.every((c) => !String(c ?? '').trim())) continue;

    const rawDate = idxDate >= 0 ? String(row[idxDate] ?? '').trim() : '';
    const normDate = normalizeSheetDate(rawDate) ?? rawDate;
    const nama =
      idxNama >= 0
        ? String(row[idxNama] ?? '').trim()
        : String(row.find((c) => c && c.trim().length > 2) ?? 'Transaksi').trim();
    const bsi = idxBsi >= 0 ? String(row[idxBsi] ?? '').trim() : '';
    const kelas = idxKelas >= 0 ? String(row[idxKelas] ?? '').trim() : '';
    const label = idxLabel >= 0 ? String(row[idxLabel] ?? '').trim() : 'Transaksi Spreadsheet';
    const rawCat = idxCategory >= 0 ? String(row[idxCategory] ?? '').trim() : '';
    const rawType = idxType >= 0 ? String(row[idxType] ?? '').trim().toLowerCase() : '';

    const debitVal = idxDebit >= 0 ? Math.abs(parseRupiahValue(String(row[idxDebit] ?? ''))) : 0;
    const creditVal = idxCredit >= 0 ? Math.abs(parseRupiahValue(String(row[idxCredit] ?? ''))) : 0;
    const genericVal = idxNominal >= 0 ? parseRupiahValue(String(row[idxNominal] ?? '')) : 0;

    let type: 'pemasukan' | 'pengeluaran' = 'pemasukan';
    let nominalRp = Math.abs(genericVal);

    if (debitVal > 0 && creditVal === 0) {
      type = 'pengeluaran';
      nominalRp = debitVal;
    } else if (creditVal > 0 && debitVal === 0) {
      type = 'pemasukan';
      nominalRp = creditVal;
    } else if (/keluar|debit|debet|expense|beban|\bd\b/.test(rawType)) {
      type = 'pengeluaran';
    } else if (genericVal < 0) {
      type = 'pengeluaran';
    } else if (/bayar|beli|gaji|listrik|dapur|servis|operasional|honor/.test(`${label} ${rawCat}`.toLowerCase())) {
      type = 'pengeluaran';
    }

    const combinedText = `${rawCat} ${label} ${nama}`;
    const category =
      rawCat || (type === 'pengeluaran' ? inferExpenseCategory(combinedText) : inferIncomeCategory(combinedText));

    const status = idxStatus >= 0 ? String(row[idxStatus] ?? '').trim() || 'Tercatat' : 'Tercatat';

    rows.push({
      id: `tx-sheet-${i}`,
      date: normDate || 'Tanpa Tanggal',
      rawDate,
      bsi,
      nama: nama || '-',
      kelas,
      label,
      nominalRp,
      source: 'BSI',
      status,
      type,
      category,
      editable: false,
    });
  }

  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

function parseLiveBsiSummary(matrix: string[][]): {
  rowCount: number;
  totalNominalRp: number;
  headers: string[];
  rows: string[][];
  colJ: ReturnType<typeof extractBsiColJSaldo>;
} {
  if (matrix.length <= 1) {
    return {
      rowCount: 0,
      totalNominalRp: 0,
      headers: [],
      rows: [],
      colJ: extractBsiColJSaldo(matrix),
    };
  }
  const headers = matrix[0].map((h) => h.trim());
  const upperHeaders = headers.map((h) => h.toUpperCase());
  const idxNominal = upperHeaders.findIndex((h) =>
    ['NOMINAL', 'KREDIT', 'JUMLAH', 'SALDO', 'AMOUNT', 'MASUK'].some((k) => h.includes(k))
  );

  const nonEmptyRows = matrix
    .slice(1)
    .filter((row) => row && row.some((c) => String(c ?? '').trim() !== ''));

  let totalNominalRp = 0;
  if (idxNominal >= 0) {
    for (const row of nonEmptyRows) {
      totalNominalRp += Math.abs(parseRupiahValue(row[idxNominal]));
    }
  }

  return {
    rowCount: nonEmptyRows.length,
    totalNominalRp,
    headers: headers.slice(0, 10),
    rows: nonEmptyRows
      .slice(-15)
      .reverse()
      .map((r) => r.slice(0, 10).map((c) => String(c ?? '').trim())),
    colJ: extractBsiColJSaldo(matrix),
  };
}

export async function buildLaporanTerkini(forceRefresh = false): Promise<LaporanTerkiniResponse> {
  if (forceRefresh) {
    clearSheetsCache();
  }

  const sheetsConfigured = isGoogleSheetsConfigured();
  const [students, lastSyncedAt, liveTransaksiMatrix, liveBsiMatrix] = await Promise.all([
    getAllStudents(forceRefresh),
    getLastSyncedAt(),
    sheetsConfigured ? fetchOptionalSheetValues('Transaksi') : Promise.resolve(null),
    sheetsConfigured ? fetchOptionalSheetValues('BSI') : Promise.resolve(null),
  ]);

  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const maxSaneDate = new Date(now.getTime() + 45 * 86_400_000);
  const maxSaneIso = `${maxSaneDate.getFullYear()}-${String(maxSaneDate.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(maxSaneDate.getDate()).padStart(2, '0')}`;

  let totalAkumulasiSppRp = 0;
  let totalTunggakanRp = 0;
  let totalKelebihanBayarRp = 0;
  let totalHerKelasRp = 0;
  let totalSaldoCashlessRp = 0;

  let santriNunggakCount = 0;
  let santriLebihBayarCount = 0;
  let santriSaldoNolCount = 0;
  let beasiswaCount = 0;
  let lunasJanPlusCount = 0;
  let lunasFullGenapCount = 0;
  let herSettledCount = 0;

  let totalWithBsi = 0;
  let totalWithBsiva = 0;
  let totalWithSiCashless = 0;

  const monthlyStats = new Map<
    SppAllMonth,
    { settledCount: number; estimatedNominalRp: number }
  >();
  for (const m of SPP_ALL_MONTHS) {
    monthlyStats.set(m, { settledCount: 0, estimatedNominalRp: 0 });
  }

  const classMap = new Map<string, LaporanClassBreakdown>();
  const derivedTransactions: LaporanTransaksiRow[] = [];
  const topTunggakanCandidates: LaporanTopTunggakanItem[] = [];
  const allKelebihanCandidates: LaporanKelebihanItem[] = [];

  for (const student of students) {
    const isBea = isBeasiswaStudent(student);
    const sppUnitRp = isBea ? 0 : Math.max(0, parseRupiahValue(student.sppNominal));
    const jumlahNunggakRp = parseRupiahValue(student.jumlahNunggak);
    const akumulasiRp = Math.max(0, parseRupiahValue(student.sppSudahDibayarkan));
    const herKelasRp = Math.max(0, parseRupiahValue(student.herKelas));
    const saldoCashlessRp = Math.max(0, parseRupiahValue(student.saldoCashless));
    const paidJanPlus = isMonthSettled(student.payments.JAN) || isBea;
    const paidGenapCount = countPaidTargetMonths(student);
    const herOk = isHerSettled(student);

    totalAkumulasiSppRp += akumulasiRp;
    totalHerKelasRp += herKelasRp;
    totalSaldoCashlessRp += saldoCashlessRp;

    if (student.bsi.trim()) totalWithBsi++;
    if (student.rekBsiva.trim()) totalWithBsiva++;
    if (student.siCashless.trim()) totalWithSiCashless++;

    if (isBea) beasiswaCount++;
    if (paidJanPlus) lunasJanPlusCount++;
    if (isBea || paidGenapCount === 6) lunasFullGenapCount++;
    if (herOk) herSettledCount++;

    if (jumlahNunggakRp > 0) {
      totalTunggakanRp += jumlahNunggakRp;
      santriNunggakCount++;
      topTunggakanCandidates.push({
        bsi: student.bsi,
        rekBsiva: student.rekBsiva,
        nama: student.nama,
        kelas: student.kelas || 'Tanpa Kelas',
        sppNominal: student.sppNominal,
        nunggakBulanCount: student.nunggakBulanCount,
        jumlahNunggakRp,
        sppSudahDibayarkanKet: student.sppSudahDibayarkanKet,
        wa: student.wa || '',
      });
    } else if (jumlahNunggakRp < 0) {
      const kelebihanAbs = Math.abs(jumlahNunggakRp);
      totalKelebihanBayarRp += kelebihanAbs;
      santriLebihBayarCount++;
      allKelebihanCandidates.push({
        bsi: student.bsi,
        rekBsiva: student.rekBsiva,
        nama: student.nama,
        kelas: student.kelas || 'Tanpa Kelas',
        sppNominal: student.sppNominal,
        nunggakBulanCount: student.nunggakBulanCount,
        kelebihanBayarRp: kelebihanAbs,
        sppSudahDibayarkanKet: student.sppSudahDibayarkanKet,
        wa: student.wa || '',
      });
    } else {
      santriSaldoNolCount++;
    }

    // Class aggregation
    const className = student.kelas.trim() || 'Tanpa Kelas';
    let cls = classMap.get(className);
    if (!cls) {
      cls = {
        kelas: className,
        totalSantri: 0,
        lunasJanPlus: 0,
        nunggakCount: 0,
        lebihBayarCount: 0,
        beasiswaCount: 0,
        totalNunggakRp: 0,
        totalKelebihanRp: 0,
        totalAkumulasiRp: 0,
        totalSaldoCashlessRp: 0,
        herSettledCount: 0,
      };
      classMap.set(className, cls);
    }
    cls.totalSantri++;
    if (paidJanPlus) cls.lunasJanPlus++;
    if (isBea) cls.beasiswaCount++;
    if (herOk) cls.herSettledCount++;
    if (jumlahNunggakRp > 0) {
      cls.nunggakCount++;
      cls.totalNunggakRp += jumlahNunggakRp;
    } else if (jumlahNunggakRp < 0) {
      cls.lebihBayarCount++;
      cls.totalKelebihanRp += Math.abs(jumlahNunggakRp);
    }
    cls.totalAkumulasiRp += akumulasiRp;
    cls.totalSaldoCashlessRp += saldoCashlessRp;

    // Monthly breakdown & real dated transactions extracted from Sheet1
    for (const month of SPP_ALL_MONTHS) {
      const cellVal = getMonthCellValue(student, month);
      if (!isMonthSettled(cellVal)) continue;

      const mStat = monthlyStats.get(month)!;
      mStat.settledCount++;
      mStat.estimatedNominalRp += sppUnitRp;

      const normDate = normalizeSheetDate(cellVal);
      if (normDate && normDate <= maxSaneIso) {
        derivedTransactions.push({
          id: `s1-${student.bsi}-${month}`,
          date: normDate,
          rawDate: cellVal,
          bsi: student.bsi,
          nama: student.nama,
          kelas: className,
          label: `SPP ${month}`,
          nominalRp: sppUnitRp,
          source: 'Sheet1',
          status: isBea ? 'Beasiswa' : 'Tercatat',
          type: 'pemasukan',
          category: isBea ? 'Beasiswa / Gratis' : 'SPP Santri',
          editable: false,
        });
      }
    }
  }

  derivedTransactions.sort((a, b) => b.date.localeCompare(a.date) || a.nama.localeCompare(b.nama));

  const liveBsiTxMatrix = hasTransactionColumns(liveBsiMatrix) ? liveBsiMatrix : null;
  const liveTxSourceMatrix = liveBsiTxMatrix ?? liveTransaksiMatrix;
  const liveTransaksiRows = liveTxSourceMatrix ? parseLiveTransaksiRows(liveTxSourceMatrix) : [];
  const usingLiveTransaksi = liveTransaksiRows.length > 0;
  const manualTransactions = listManualTransaksi();
  const manualRows: LaporanTransaksiRow[] = manualTransactions.map((item) => ({
    id: item.id,
    date: item.date,
    rawDate: item.date,
    bsi: item.bsi,
    nama: item.nama,
    kelas: item.kelas,
    label: item.label,
    nominalRp: item.nominalRp,
    source: 'Manual',
    status: item.status,
    type: item.type,
    category: item.category,
    note: item.note,
    editable: true,
  }));
  const manualSaldoColJFallback = getManualSaldoBsiFallback();
  const baseTransactions = usingLiveTransaksi ? liveTransaksiRows : derivedTransactions;
  const activeTransactions = [...manualRows, ...baseTransactions].sort(
    (a, b) => b.date.localeCompare(a.date) || a.nama.localeCompare(b.nama)
  );

  // Daily sync summary & trend (last 10 active dates)
  const dateBuckets = new Map<string, { count: number; totalNominalRp: number }>();
  for (const tx of activeTransactions) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tx.date)) continue;
    const prev = dateBuckets.get(tx.date) ?? { count: 0, totalNominalRp: 0 };
    prev.count++;
    prev.totalNominalRp += tx.nominalRp;
    dateBuckets.set(tx.date, prev);
  }

  const sortedDates = Array.from(dateBuckets.keys()).sort();
  const latestRecordedDate = sortedDates.length > 0 ? sortedDates[sortedDates.length - 1] : null;
  const todayBucket = dateBuckets.get(todayIso) ?? { count: 0, totalNominalRp: 0 };
  const latestBucket = latestRecordedDate
    ? (dateBuckets.get(latestRecordedDate) ?? { count: 0, totalNominalRp: 0 })
    : { count: 0, totalNominalRp: 0 };

  const dailyTrend: LaporanDailyPoint[] = sortedDates.slice(-10).map((date) => {
    const b = dateBuckets.get(date)!;
    return {
      date,
      count: b.count,
      totalNominalRp: b.totalNominalRp,
    };
  });

  // Live BSI sheet summary (if connected) including Column J Saldo Terkini
  const liveBsiSummary = liveBsiMatrix ? parseLiveBsiSummary(liveBsiMatrix) : null;
  const bsiSync: LaporanBsiSync = {
    totalWithBsi,
    totalWithBsiva,
    totalWithSiCashless,
    totalSaldoCashlessRp,
    missingBsivaCount: Math.max(0, students.length - totalWithBsiva),
    liveSheetConnected: Boolean(liveBsiSummary && liveBsiSummary.rowCount > 0),
    liveSheetRowCount: liveBsiSummary?.rowCount ?? 0,
    liveSheetTotalNominalRp: liveBsiSummary?.totalNominalRp ?? 0,
    liveSheetHeaders: liveBsiSummary?.headers ?? [],
    liveSheetRows: liveBsiSummary?.rows ?? [],
    saldoTerkiniColJ: liveBsiSummary?.colJ.saldoTerkiniColJ ?? null,
    saldoTerkiniColJRaw: liveBsiSummary?.colJ.saldoTerkiniColJRaw ?? '',
    saldoTerkiniColJCell: liveBsiSummary?.colJ.saldoTerkiniColJCell ?? '',
    saldoTerkiniColJHeader: liveBsiSummary?.colJ.saldoTerkiniColJHeader ?? '',
  };

  const activeSeedName = getActiveSeedName();
  const sheets: LaporanSheetStatus[] = [
    {
      name: 'Sheet1',
      mode: sheetsConfigured ? 'google-sheets' : 'csv-seed',
      connected: true,
      rowCount: students.length,
      note: sheetsConfigured
        ? 'Terhubung langsung ke Google Sheets API v4 (sinkron otomatis).'
        : `Membaca file spreadsheet lokal aktif (${activeSeedName}).`,
    },
    {
      name: 'Transaksi',
      mode: usingLiveTransaksi ? 'google-sheets' : 'derived',
      connected: usingLiveTransaksi,
      rowCount: activeTransactions.length,
      note: usingLiveTransaksi
        ? 'Arus transaksi terhubung ke Google Sheets dan diberi label sumber "BSI".'
        : `File "${activeSeedName}" hanya berisi 1 sheet (Sheet1). Aktivitas pembayaran diekstrak dari tanggal bayar pada ${activeSeedName}; transaksi mutasi berlabel sumber "BSI" otomatis aktif saat tab "BSI" Google Sheets terhubung.`,
    },
    {
      name: 'BSI',
      mode: bsiSync.liveSheetConnected ? 'google-sheets' : 'derived',
      connected: bsiSync.liveSheetConnected,
      rowCount: bsiSync.liveSheetConnected ? bsiSync.liveSheetRowCount : totalWithBsi,
      note: bsiSync.liveSheetConnected
        ? 'Terhubung langsung ke tab "BSI" di Google Sheets (Saldo Terkini membaca sel BSI!J2).'
        : `Data rekening BSI, BSIVA, SiCashless, dan Saldo Cashless diambil dari "${activeSeedName}". File CSV ini hanya berisi 1 sheet (Sheet1) sehingga sel J2 adalah "01100984" (kolom "AKSES MSS", bukan saldo bank). Untuk mutasi debet/kredit & saldo BSI!J2 asli, unggah ekspor CSV khusus tab "BSI" atau hubungkan Google Sheets.`,
    },
  ];

  const totalStudents = students.length;
  const monthlyBreakdown = SPP_ALL_MONTHS.map((month) => {
    const stat = monthlyStats.get(month)!;
    const percentage =
      totalStudents > 0 ? Math.round((stat.settledCount / totalStudents) * 1000) / 10 : 0;
    return {
      month,
      settledCount: stat.settledCount,
      unsettledCount: Math.max(0, totalStudents - stat.settledCount),
      percentage,
      estimatedNominalRp: stat.estimatedNominalRp,
    };
  });

  const classBreakdown = Array.from(classMap.values()).sort((a, b) =>
    a.kelas.localeCompare(b.kelas, 'id')
  );

  topTunggakanCandidates.sort(
    (a, b) => b.jumlahNunggakRp - a.jumlahNunggakRp || b.nunggakBulanCount - a.nunggakBulanCount
  );

  allKelebihanCandidates.sort(
    (a, b) => b.kelebihanBayarRp - a.kelebihanBayarRp || a.nama.localeCompare(b.nama, 'id')
  );

  return {
    generatedAt: new Date().toISOString(),
    lastSyncedAt,
    activeSeedName,
    dataSource: sheetsConfigured ? 'google-sheets' : 'csv-cache',
    sheets,
    summary: {
      totalStudents,
      totalAkumulasiSppRp,
      totalTunggakanRp,
      totalKelebihanBayarRp,
      netTunggakanRp: totalTunggakanRp - totalKelebihanBayarRp,
      totalHerKelasRp,
      totalSaldoCashlessRp,
      santriNunggakCount,
      santriLebihBayarCount,
      santriSaldoNolCount,
      beasiswaCount,
      lunasJanPlusCount,
      lunasFullGenapCount,
      herSettledCount,
      syncRateJanPlusPercent:
        totalStudents > 0 ? Math.round((lunasJanPlusCount / totalStudents) * 1000) / 10 : 0,
    },
    dailySync: {
      todayIso,
      todayCount: todayBucket.count,
      todayNominalRp: todayBucket.totalNominalRp,
      latestRecordedDate,
      latestDateCount: latestBucket.count,
      latestDateNominalRp: latestBucket.totalNominalRp,
      dailyTrend,
    },
    monthlyBreakdown,
    classBreakdown,
    recentTransactions: activeTransactions.slice(0, 60),
    transaksiTerbaru: activeTransactions.slice(0, 5000),
    manualTransactions,
    manualSaldoColJFallback,
    totalDerivedTransactions: activeTransactions.length,
    bsiSync,
    topTunggakan: topTunggakanCandidates.slice(0, 25),
    allTunggakan: topTunggakanCandidates,
    allKelebihan: allKelebihanCandidates,
  };
}
