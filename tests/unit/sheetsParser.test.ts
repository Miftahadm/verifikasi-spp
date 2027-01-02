import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { MemoryCache } from '../../server/services/cache.ts';
import {
  columnIndexToLetter,
  countPaidTargetMonths,
  isBeasiswaStudent,
  isHerSettled,
  isMonthSettled,
  normalizeBsi,
  parseCsvMatrix,
  parseMatrixToRecords,
} from '../../server/services/csvParser.ts';

import {
  extractBsiColJSaldo,
  normalizeSheetDate,
  parseRupiahValue,
} from '../../server/services/laporanService.ts';
import { formatJumlahNunggakDisplay } from '../../src/lib/sppDisplay.ts';
import {
  applyWaTemplate,
  buildOfficialReportWaMessage,
  DEFAULT_TUNGGAKAN_WA_TEMPLATE,
  normalizeWaNumber,
} from '../../src/lib/sppListExports.ts';
import { computeTransaksiSummary } from '../../src/lib/transaksiSummary.ts';

describe('Google Sheets & CSV Parser Unit Tests', () => {
  it('parses quoted commas, escaped quotes, and multiline cells accurately', () => {
    const sampleCsv = [
      'Kelas,BSI,REK. BSIVA,NAMA ,WA,JAN,FEB',
      'VII A,00220111120,00224511120,"Farel, Jr.","6282155514344\n",2027.01.05,',
      'VII B,00220111093,00224511093,Kelvin,,LILLAH,-',
    ].join('\n');

    const matrix = parseCsvMatrix(sampleCsv);
    expect(matrix).toHaveLength(3);
    expect(matrix[1][3]).toBe('Farel, Jr.');
    expect(matrix[1][4]).toBe('6282155514344\n');

    const parsed = parseMatrixToRecords(matrix);
    expect(parsed.students).toHaveLength(2);
    expect(parsed.students[0].bsi).toBe('00220111120');
    expect(parsed.students[0].payments.JAN).toBe('2027.01.05');
    expect(parsed.students[0].payments.FEB).toBe('');
    expect(parsed.students[1].payments.JAN).toBe('LILLAH');
    expect(isMonthSettled(parsed.students[1].payments.JAN)).toBe(true);
    expect(isMonthSettled(parsed.students[1].payments.FEB)).toBe(false);
  });

  it('parses the full production SPP CSV dataset without trailing empty rows', () => {
    const csvPath = path.resolve(process.cwd(), 'public', 'assets', 'aistudio', 'BAYAR_SPP_d513c781');
    const content = fs.readFileSync(csvPath, 'utf-8');
    const matrix = parseCsvMatrix(content);
    const parsed = parseMatrixToRecords(matrix);

    expect(parsed.students.length).toBeGreaterThan(400);
    expect(parsed.colIndices['HER SEMESTER']).toBe(37);
    const farel = parsed.students.find((s) => s.bsi === '00220111120');
    expect(farel).toBeDefined();
    expect(farel?.nama).toBe('Farel Athalizz Calief');
    expect(farel?.kelas).toBe('VII A Ikhwan');
    expect(farel?.jumlahNunggak).toBe('0');
    expect(farel?.nunggakBulanCount).toBe(0);
    expect(farel?.payments.JAN).toBe('2026/12/29');
    expect(farel?.saldoCashless).toBe('280500');
    expect(farel?.siCashless).toBe('01100984');
    expect(farel?.rowIndex).toBe(2);

    const wisnu = parsed.students.find((s) => s.bsi === '00220111045');
    expect(wisnu).toBeDefined();
    expect(wisnu?.nama).toBe('Wisnu Subroto');
    expect(wisnu?.herKelas).toBe('4,020,000');
    expect(wisnu?.sudahHer).toBe('Lunas Juli');
    expect(isHerSettled(wisnu!)).toBe(true);

    const kelvin = parsed.students.find((s) => s.bsi === '00220111093');
    expect(kelvin?.payments.JAN).toBe('2026/12/10');
    expect(countPaidTargetMonths(kelvin!)).toBe(1);
  });

  it('normalizes BSI numbers, converts A1 column letters, and detects beasiswa and HER status', () => {
    expect(normalizeBsi(' 0022 0111 120 ')).toBe('00220111120');
    expect(columnIndexToLetter(0)).toBe('A');
    expect(columnIndexToLetter(25)).toBe('Z');
    expect(columnIndexToLetter(26)).toBe('AA');
    expect(columnIndexToLetter(30)).toBe('AE');

    const fakeStudent = {
      rowIndex: 10,
      kelas: 'VIII A',
      bsi: '00220111001',
      rekBsiva: '',
      nama: 'Test Santri',
      sppNominal: 'yatim',
      jumlahNunggak: '0',
      tunggakanSampaiJuni: '0',
      tagihanSpp: '0',
      sppSudahDibayarkan: '',
      sppSudahDibayarkanKet: 'TA.2026/2027 (12) - Juli 2026',
      nunggakBulanCount: 0,
      kodeStatus: 'YATIM',
      sudahHer: 'Sudah',
      herKelas: '0',
      herNaikKelas: 'Sudah',
      linkFoto: '',
      siCashless: '01100984',
      saldoCashless: '0',
      nis: '',
      nisn: '',
      wa: '',
      payments: { JAN: '', FEB: '', MAR: '', APR: '', MEI: '', JUNI: '' },
      semesterGanjil: { 'JULI 2026': '', AGUST: '', SEPT: '', OKT: '', NOV: '', DES: '' },
    };
    expect(isBeasiswaStudent(fakeStudent)).toBe(true);
    expect(isHerSettled(fakeStudent)).toBe(true);
    expect(
      isHerSettled({ ...fakeStudent, sudahHer: 'Belum HER', herNaikKelas: '' })
    ).toBe(false);
    expect(
      isHerSettled({ ...fakeStudent, sudahHer: '-', herNaikKelas: '' })
    ).toBe(false);
  });

  it('handles MemoryCache TTL expiration and invalidation', async () => {
    const cache = new MemoryCache(50);
    cache.set('k1', { count: 42 });
    expect(cache.get<{ count: number }>('k1')).toEqual({ count: 42 });

    await new Promise((r) => setTimeout(r, 70));
    expect(cache.get('k1')).toBeNull();

    cache.set('k2', 'hello', 5000);
    cache.invalidate('k2');
    expect(cache.get('k2')).toBeNull();
  });

  it('converts negative Jumlah Nunggak into positive SPP bulan berikutnya sudah display', () => {
    expect(formatJumlahNunggakDisplay('-1,000,000')).toEqual({
      label: 'SPP bulan berikutnya sudah',
      value: '1,000,000',
      isAdvanceCredit: true,
    });
    expect(formatJumlahNunggakDisplay('1,000,000')).toEqual({
      label: 'Jumlah Nunggak',
      value: '1,000,000',
      isAdvanceCredit: false,
    });
    expect(formatJumlahNunggakDisplay('0')).toEqual({
      label: 'Jumlah Nunggak',
      value: '0',
      isAdvanceCredit: false,
    });
  });

  it('parses Rupiah values and mixed spreadsheet dates defensively for Laporan Terkini', () => {
    expect(parseRupiahValue('Rp 7,000,000')).toBe(7000000);
    expect(parseRupiahValue('-1,000,000')).toBe(-1000000);
    expect(parseRupiahValue('#VALUE!')).toBe(0);
    expect(parseRupiahValue('LILLAH')).toBe(0);
    expect(parseRupiahValue('280500')).toBe(280500);
    expect(parseRupiahValue('TA.2026/2027 (12) - Juli 2026')).toBe(0);
    expect(parseRupiahValue('2026/12/29')).toBe(0);

    expect(normalizeSheetDate('2026.08.03')).toBe('2026-08-03');
    expect(normalizeSheetDate('2026/12/29')).toBe('2026-12-29');
    expect(normalizeSheetDate('2027/1/1')).toBe('2027-01-01');
    expect(normalizeSheetDate('2026.11..02')).toBe('2026-11-02');
    expect(normalizeSheetDate('Bu Haji 2026/11/29')).toBe('2026-11-29');
    expect(normalizeSheetDate('12/11')).toBe('2026-12-11');
    expect(normalizeSheetDate('yatim')).toBeNull();
    expect(normalizeSheetDate('9,000,000')).toBeNull();
  });

  it('extracts Saldo Terkini directly from Column J Row 2 (BSI!J2) of BSI sheet', () => {
    const matrix = [
      ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'Saldo Akhir'],
      ['1', '', '', '', '', '', '', '', '', 'Rp 50,000,000'],
      ['2', '', '', '', '', '', '', '', '', 'Rp 72,500,000'],
      ['3', '', '', '', '', '', '', '', '', ''],
    ];
    expect(extractBsiColJSaldo(matrix)).toEqual({
      saldoTerkiniColJ: 50000000,
      saldoTerkiniColJRaw: 'Rp 50,000,000',
      saldoTerkiniColJCell: 'BSI!J2',
      saldoTerkiniColJHeader: 'Saldo Akhir',
    });
    const emptyJ2 = [
      ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'Saldo Akhir'],
      ['1', '', '', '', '', '', '', '', '', ''],
      ['2', '', '', '', '', '', '', '', '', 'Rp 72,500,000'],
    ];
    expect(extractBsiColJSaldo(emptyJ2).saldoTerkiniColJ).toBeNull();
    expect(extractBsiColJSaldo(null).saldoTerkiniColJ).toBeNull();
  });

  it('ranks expense categories highest-to-lowest strictly from source BSI and derives financial status accurately', () => {
    const rows = [
      {
        id: 't1',
        date: '2026-12-20',
        rawDate: '2026-12-20',
        bsi: '',
        nama: 'PLN',
        kelas: '',
        label: 'Tagihan listrik',
        nominalRp: 3000000,
        source: 'BSI' as const,
        status: 'Tercatat',
        type: 'pengeluaran' as const,
        category: 'Listrik, Air & Internet',
      },
      {
        id: 't2',
        date: '2026-12-21',
        rawDate: '2026-12-21',
        bsi: '',
        nama: 'Guru',
        kelas: '',
        label: 'Honor pengajar',
        nominalRp: 12000000,
        source: 'BSI' as const,
        status: 'Tercatat',
        type: 'pengeluaran' as const,
        category: 'Gaji & Honor',
      },
      {
        id: 't2-manual',
        date: '2026-12-21',
        rawDate: '2026-12-21',
        bsi: '',
        nama: 'Kas Manual',
        kelas: '',
        label: 'Belanja ATK manual',
        nominalRp: 500000,
        source: 'Manual' as const,
        status: 'Tercatat',
        type: 'pengeluaran' as const,
        category: 'ATK & Pendidikan',
      },
      {
        id: 't3',
        date: '2026-12-22',
        rawDate: '2026-12-22',
        bsi: '00220111120',
        nama: 'Farel',
        kelas: 'VII A',
        label: 'SPP JAN',
        nominalRp: 10000000,
        source: 'Sheet1' as const,
        status: 'Tercatat',
        type: 'pemasukan' as const,
        category: 'SPP Santri',
      },
    ];

    const result = computeTransaksiSummary(
      rows,
      {
        summary: {
          totalStudents: 502,
          totalAkumulasiSppRp: 3000000000,
          totalTunggakanRp: 293300000,
          totalKelebihanBayarRp: 24600000,
          netTunggakanRp: 268700000,
          totalHerKelasRp: 2600000000,
          totalSaldoCashlessRp: 34000000,
          santriNunggakCount: 299,
          santriLebihBayarCount: 9,
          santriSaldoNolCount: 194,
          beasiswaCount: 12,
          lunasJanPlusCount: 200,
          lunasFullGenapCount: 10,
          herSettledCount: 502,
          syncRateJanPlusPercent: 39.8,
        },
        bsiSync: {
          totalWithBsi: 502,
          totalWithBsiva: 500,
          totalWithSiCashless: 502,
          totalSaldoCashlessRp: 34000000,
          missingBsivaCount: 2,
          liveSheetConnected: true,
          liveSheetRowCount: 10,
          liveSheetTotalNominalRp: 100000000,
          liveSheetHeaders: [],
          liveSheetRows: [],
          saldoTerkiniColJ: 88000000,
          saldoTerkiniColJRaw: '88,000,000',
          saldoTerkiniColJCell: 'BSI!J2',
          saldoTerkiniColJHeader: 'Saldo Akhir',
        },
        manualSaldoColJFallback: { amountRp: 5000000, note: 'old', updatedAt: '' },
      },
      'Desember 2026'
    );

    expect(result.pengeluaranByCategory.map((c) => c.category)).toEqual([
      'Gaji & Honor',
      'Listrik, Air & Internet',
    ]);
    expect(result.bsiPengeluaranTotalRp).toBe(15000000);
    expect(result.bsiPengeluaranCount).toBe(2);
    expect(result.pengeluaranByCategory[0].percentage).toBe(80);
    expect(result.pengeluaranByCategory[1].percentage).toBe(20);
    expect(result.statusCode).toBe('defisit');
    expect(result.netCashflowRp).toBe(-5500000);
    expect(result.saldoTerkiniSource).toBe('live-bsi-col-j');
    expect(result.saldoTerkiniRp).toBe(88000000);
    expect(result.rekomendasiLangkah.length).toBeGreaterThanOrEqual(3);
  });

  it('normalizes WA phone numbers and renders editable reminder templates and official reports', () => {
    expect(normalizeWaNumber('0821-5044-4467')).toBe('6282150444467');
    expect(normalizeWaNumber('82150444467')).toBe('6282150444467');
    expect(normalizeWaNumber('6282150444467')).toBe('6282150444467');
    expect(normalizeWaNumber('')).toBe('');

    const item = {
      bsi: '00220111120',
      rekBsiva: '00224511120',
      nama: 'Farel Athalizz',
      kelas: 'VII A Ikhwan',
      sppNominal: '1,000,000',
      bulanCount: 2,
      amountRp: 2000000,
      sppSudahDibayarkanKet: 'Juli - Nov',
      wa: '082150444467',
    };

    const reminder = applyWaTemplate(DEFAULT_TUNGGAKAN_WA_TEMPLATE, item);
    expect(reminder).toContain('Farel Athalizz');
    expect(reminder).toContain('2 bulan');
    expect(reminder).toContain('Rp 2.000.000');

    const official = buildOfficialReportWaMessage([item], 'tunggakan', 'Kelas VII A Ikhwan');
    expect(official).toContain('LAPORAN RESMI TUNGGAKAN SPP');
    expect(official).toContain('BSI: 00220111120');
    expect(official).toContain('Rp 2.000.000');
  });
});
