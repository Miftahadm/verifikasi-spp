import { SPP_TARGET_MONTHS, type MonthlyPayments, type SantriRecord } from '../../src/types/adm.ts';

export interface ParsedSheetData {
  headers: string[];
  colIndices: Record<string, number>;
  students: SantriRecord[];
}

/**
 * RFC 4180 compliant CSV parser handling quoted commas, escaped quotes, and multiline quoted values.
 */
export function parseCsvMatrix(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const char = csvText[i];
    const nextChar = csvText[i + 1];

    if (inQuotes) {
      if (char === '"' && nextChar === '"') {
        currentField += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        currentField += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (char === '\r' && nextChar === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      i++;
    } else if (char === '\n' || char === '\r') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += char;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  return rows;
}

export function normalizeBsi(bsi: string): string {
  return bsi.trim().replace(/\s+/g, '');
}

function getCell(row: string[], idx: number | undefined): string {
  if (idx === undefined || idx < 0 || idx >= row.length) {
    return '';
  }
  return (row[idx] ?? '').trim();
}

function sanitizePhotoUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed.slice(0, 500);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 500);
    }
    return '';
  } catch {
    return '';
  }
}

export function parseMatrixToRecords(matrix: string[][]): ParsedSheetData {
  if (matrix.length === 0) {
    return { headers: [], colIndices: {}, students: [] };
  }

  const rawHeaders = matrix[0] ?? [];
  const headers = rawHeaders.map((h) => h.trim());
  const colIndices: Record<string, number> = {};

  headers.forEach((header, idx) => {
    const normalized = header.toUpperCase();
    if (normalized && colIndices[normalized] === undefined) {
      colIndices[normalized] = idx;
    }
  });

  const idxKelas = colIndices['KELAS'] ?? 0;
  const idxBsi = colIndices['BSI'] ?? 1;
  const idxHerKelas = colIndices['HER KELAS'] ?? 2;
  const idxRekBsiva = colIndices['REK. BSIVA'] ?? 3;
  const idxNama = colIndices['NAMA'] ?? 4;
  const idxLinkFoto = colIndices['LINK FOTO'] ?? colIndices['FOTO'] ?? 8;
  const idxJumlahNunggak = colIndices['JUMLAH NUNGGAK'] ?? 10;
  const idxSpp = colIndices['SPP'] ?? 11;
  const idxTunggakan = colIndices['TUNGGAKAN SPP SAMPAI JUNI'] ?? 12;
  const idxWa = colIndices['WA'] ?? 13;
  const idxTagihan = colIndices['TAGIHAN SPP'] ?? 14;
  const idxKode = colIndices['KODE'] ?? 15;
  const idxSudahBayar = colIndices['SPP SUDAH DIBAYARKAN'] ?? 16;
  const idxAkumulasiSpp = colIndices['AKUMULASI SPP'] ?? 44;
  const idxNunggakBulan = colIndices['NUNGGAK SPP /BULAN'] ?? 17;
  const idxJuli26 = colIndices['JULI 2026'] ?? 19;
  const idxAgust = colIndices['AGUST'] ?? 20;
  const idxSept = colIndices['SEPT'] ?? 21;
  const idxOkt = colIndices['OKT'] ?? 22;
  const idxNov = colIndices['NOV'] ?? 23;
  const idxDes = colIndices['DES'] ?? 24;
  const idxJan = colIndices['JAN'] ?? 25;
  const idxFeb = colIndices['FEB'] ?? 26;
  const idxMar = colIndices['MAR'] ?? 27;
  const idxApr = colIndices['APR'] ?? 28;
  const idxMei = colIndices['MEI'] ?? 29;
  const idxJuni = colIndices['JUNI'] ?? 30;
  const idxNisn = colIndices['NISN'] ?? 33;
  const idxNis = colIndices['NIS'] ?? 35;
  const idxSudahHer = colIndices['SUDAH HER'] ?? colIndices['HER SEMESTER'] ?? 37;
  const idxHerNaikKelas = colIndices['HER NAIK KELAS'] ?? 38;
  const idxSiCashless = colIndices['SICASHLESS'] ?? 41;
  const idxSaldoCashless = colIndices['SALDO CASHLESS'] ?? 42;

  const students: SantriRecord[] = [];

  for (let r = 1; r < matrix.length; r++) {
    const row = matrix[r];
    if (!row) continue;

    const bsi = normalizeBsi(getCell(row, idxBsi));
    const nama = getCell(row, idxNama);
    if (!bsi && !nama) {
      continue;
    }
    if (!bsi) {
      continue;
    }

    const payments: MonthlyPayments = {
      JAN: getCell(row, idxJan),
      FEB: getCell(row, idxFeb),
      MAR: getCell(row, idxMar),
      APR: getCell(row, idxApr),
      MEI: getCell(row, idxMei),
      JUNI: getCell(row, idxJuni),
    };

    const nunggakRaw = Number.parseInt(getCell(row, idxNunggakBulan), 10);
    const akumulasiVal = getCell(row, idxAkumulasiSpp);
    const sudahBayarVal = getCell(row, idxSudahBayar);

    students.push({
      rowIndex: r + 1, // 1-based Google Sheets row index
      kelas: getCell(row, idxKelas),
      bsi,
      rekBsiva: getCell(row, idxRekBsiva),
      nama,
      sppNominal: getCell(row, idxSpp),
      jumlahNunggak: getCell(row, idxJumlahNunggak),
      tunggakanSampaiJuni: getCell(row, idxTunggakan),
      tagihanSpp: getCell(row, idxTagihan),
      sppSudahDibayarkan: akumulasiVal || sudahBayarVal,
      sppSudahDibayarkanKet: sudahBayarVal,
      nunggakBulanCount: Number.isNaN(nunggakRaw) ? 0 : nunggakRaw,
      kodeStatus: getCell(row, idxKode),
      sudahHer: getCell(row, idxSudahHer),
      herKelas: getCell(row, idxHerKelas),
      herNaikKelas: getCell(row, idxHerNaikKelas),
      linkFoto: sanitizePhotoUrl(getCell(row, idxLinkFoto)),
      siCashless: getCell(row, idxSiCashless),
      saldoCashless: getCell(row, idxSaldoCashless),
      nis: getCell(row, idxNis),
      nisn: getCell(row, idxNisn),
      wa: getCell(row, idxWa),
      payments,
      semesterGanjil: {
        'JULI 2026': getCell(row, idxJuli26),
        AGUST: getCell(row, idxAgust),
        SEPT: getCell(row, idxSept),
        OKT: getCell(row, idxOkt),
        NOV: getCell(row, idxNov),
        DES: getCell(row, idxDes),
      },
    });
  }

  return { headers, colIndices, students };
}

export function isMonthSettled(val: string): boolean {
  const cleaned = val.trim();
  return cleaned.length > 0 && cleaned !== '-';
}

export function isHerSettled(student: SantriRecord): boolean {
  const primary = student.sudahHer.trim().toLowerCase();
  const secondary = student.herNaikKelas.trim().toLowerCase();
  const isSettledText = (val: string) =>
    val.length > 0 && val !== '-' && !val.includes('belum');
  return isSettledText(primary) || isSettledText(secondary);
}

export function isBeasiswaStudent(student: SantriRecord): boolean {
  const spp = student.sppNominal.trim().toLowerCase();
  const kode = student.kodeStatus.trim().toLowerCase();
  return spp === 'yatim' || spp === 'lillah' || kode === 'yatim' || kode === 'lillah';
}

export function countPaidTargetMonths(student: SantriRecord): number {
  return SPP_TARGET_MONTHS.reduce((acc, m) => (isMonthSettled(student.payments[m]) ? acc + 1 : acc), 0);
}

/**
 * Converts a 0-based column index into an A1 notation column letter (0 -> A, 25 -> Z, 26 -> AA).
 */
export function columnIndexToLetter(index: number): string {
  let temp = index;
  let letter = '';
  while (temp >= 0) {
    letter = String.fromCharCode((temp % 26) + 65) + letter;
    temp = Math.floor(temp / 26) - 1;
  }
  return letter;
}
