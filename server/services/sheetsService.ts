import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { google } from 'googleapis';
import {
  SPP_TARGET_MONTHS,
  type AdminStatsSummary,
  type HerUpdatePayload,
  type MonthlyPayments,
  type SantriRecord,
  type SppTargetMonth,
} from '../../src/types/adm.ts';
import { MemoryCache } from './cache.ts';
import {
  columnIndexToLetter,
  countPaidTargetMonths,
  isBeasiswaStudent,
  isMonthSettled,
  normalizeBsi,
  parseCsvMatrix,
  parseMatrixToRecords,
} from './csvParser.ts';
import { reportCriticalError } from './monitoring.ts';

const CACHE_TTL_MS = 60_000;
const CACHE_KEY_DATA = 'sheets:parsed';

const dataCache = new MemoryCache(CACHE_TTL_MS);

interface PersistedSheetState {
  headers: string[];
  colIndices: Record<string, number>;
  students: SantriRecord[];
  lastSyncedAt: string;
}

export interface WalsanSantriResult {
  kelas: string;
  bsi: string;
  rekBsiva: string;
  nama: string;
  sppNominal: string;
  jumlahNunggak: string;
  tunggakanSampaiJuni: string;
  tagihanSpp: string;
  sppSudahDibayarkan: string;
  sppSudahDibayarkanKet: string;
  nunggakBulanCount: number;
  kodeStatus: string;
  sudahHer: string;
  saldoCashless: string;
  payments: MonthlyPayments;
  semesterGanjil: SantriRecord['semesterGanjil'];
  isBeasiswa: boolean;
  paidTargetMonths: number;
}

function getDataDir(): string {
  if (process.env.ADM_DATA_DIR?.trim()) {
    return path.resolve(process.env.ADM_DATA_DIR.trim());
  }
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), 'validator-spp-data');
  }
  return path.resolve(process.cwd(), 'data');
}

function getStoreFile(): string {
  return path.join(getDataDir(), 'spp-store.json');
}

function getCsvSeedPath(): string {
  return path.resolve(process.cwd(), 'public', 'assets', 'aistudio', 'BAYAR_SPP_99d9153f');
}

export function normalizePrivateKey(rawKey: string | undefined): string | null {
  let key = rawKey?.trim() || '';
  if (!key) return null;

  // Support pasting an entire Service Account JSON string
  if (key.startsWith('{')) {
    try {
      const parsed = JSON.parse(key) as { private_key?: unknown };
      if (typeof parsed.private_key === 'string') {
        key = parsed.private_key.trim();
      } else {
        return null;
      }
    } catch {
      return null;
    }
  }

  // Strip surrounding quotes if present
  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'"))
  ) {
    key = key.slice(1, -1).trim();
  }

  // Convert escaped \n and CRLF to LF
  key = key.replace(/\\n/g, '\n').replace(/\r\n/g, '\n').trim();

  // Fix flattened single-line PEM headers where newlines became spaces
  if (key.includes('-----BEGIN') && !key.includes('\n')) {
    key = key
      .replace(/(-----BEGIN [^-]+-----)\s*/g, '$1\n')
      .replace(/\s*(-----END [^-]+-----)/g, '\n$1')
      .replace(/([^\n-])\s+([^\n-])/g, '$1\n$2');
  }

  if (!key.includes('-----BEGIN')) {
    return null;
  }

  try {
    crypto.createPrivateKey(key);
    return key;
  } catch {
    return null;
  }
}

export function isGoogleSheetsConfigured(): boolean {
  const id = process.env.GOOGLE_SHEETS_ID?.trim();
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  if (!id || !email || !email.includes('@')) {
    return false;
  }
  return normalizePrivateKey(process.env.GOOGLE_PRIVATE_KEY) !== null;
}

function createSheetsClient() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() || '';
  const privateKey = normalizePrivateKey(process.env.GOOGLE_PRIVATE_KEY);
  if (!privateKey) {
    throw new Error('GOOGLE_PRIVATE_KEY tidak valid atau bukan format PEM.');
  }

  const auth = new google.auth.JWT({
    email,
    key: privateKey,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });

  return google.sheets({ version: 'v4', auth });
}

function getSheetRange(): string {
  return process.env.GOOGLE_SHEETS_RANGE?.trim() || 'Sheet1!A:AQ';
}

function getSheetTabPrefix(): string {
  const range = getSheetRange();
  const bangIdx = range.indexOf('!');
  if (bangIdx > 0) {
    return `${range.slice(0, bangIdx)}!`;
  }
  return '';
}

function loadLocalStoreOrCsv(): PersistedSheetState {
  const storeFile = getStoreFile();
  if (fs.existsSync(storeFile)) {
    try {
      const raw = fs.readFileSync(storeFile, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedSheetState;
      if (
        Array.isArray(parsed.students) &&
        (parsed.students.length === 0 ||
          (typeof parsed.students[0].jumlahNunggak === 'string' &&
            typeof parsed.students[0].sppSudahDibayarkanKet === 'string' &&
            typeof parsed.students[0].herKelas === 'string'))
      ) {
        return parsed;
      }
    } catch {
      // Fallback to CSV seed if local store is corrupted
    }
  }

  const csvPath = getCsvSeedPath();
  if (!fs.existsSync(csvPath)) {
    throw new Error('Dataset SPP CSV awal tidak ditemukan.');
  }
  const csvContent = fs.readFileSync(csvPath, 'utf-8');
  const matrix = parseCsvMatrix(csvContent);
  const parsed = parseMatrixToRecords(matrix);
  const state: PersistedSheetState = {
    headers: parsed.headers,
    colIndices: parsed.colIndices,
    students: parsed.students,
    lastSyncedAt: new Date().toISOString(),
  };

  saveLocalStore(state);
  return state;
}

function saveLocalStore(state: PersistedSheetState): void {
  try {
    const storeFile = getStoreFile();
    fs.mkdirSync(path.dirname(storeFile), { recursive: true });
    fs.writeFileSync(storeFile, JSON.stringify(state, null, 2), 'utf-8');
  } catch {
    // Ignore disk cache write errors on strictly read-only environments; MemoryCache remains active
  }
}

async function fetchFromGoogleSheets(): Promise<PersistedSheetState> {
  const spreadsheetId = process.env.GOOGLE_SHEETS_ID?.trim();
  if (!spreadsheetId) {
    throw new Error('GOOGLE_SHEETS_ID belum dikonfigurasi.');
  }

  const sheets = createSheetsClient();
  const range = getSheetRange();
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range,
  });

  const values = (response.data.values ?? []) as string[][];
  const parsed = parseMatrixToRecords(values);
  const state: PersistedSheetState = {
    headers: parsed.headers,
    colIndices: parsed.colIndices,
    students: parsed.students,
    lastSyncedAt: new Date().toISOString(),
  };
  saveLocalStore(state);
  return state;
}

async function getSheetState(forceRefresh = false): Promise<PersistedSheetState> {
  if (!forceRefresh) {
    const cached = dataCache.get<PersistedSheetState>(CACHE_KEY_DATA);
    if (cached) {
      return cached;
    }
  }

  let state: PersistedSheetState;
  if (isGoogleSheetsConfigured()) {
    try {
      state = await fetchFromGoogleSheets();
    } catch (err) {
      void reportCriticalError(err, 'google-sheets-fetch-fallback');
      state = loadLocalStoreOrCsv();
    }
  } else {
    state = loadLocalStoreOrCsv();
  }

  dataCache.set(CACHE_KEY_DATA, state, CACHE_TTL_MS);
  return state;
}

export function clearSheetsCache(): void {
  dataCache.clear();
}

export async function getAllStudents(forceRefresh = false): Promise<SantriRecord[]> {
  const state = await getSheetState(forceRefresh);
  return state.students;
}

export async function getLastSyncedAt(): Promise<string | null> {
  const state = await getSheetState(false);
  return state.lastSyncedAt;
}

export async function findStudentByBsi(rawQuery: string): Promise<WalsanSantriResult | null> {
  const normalized = normalizeBsi(rawQuery);
  if (normalized.length < 4) {
    return null;
  }

  const state = await getSheetState(false);

  // 1. Exact BSI or REK. BSIVA match
  let match = state.students.find(
    (s) => normalizeBsi(s.bsi) === normalized || (s.rekBsiva && normalizeBsi(s.rekBsiva) === normalized)
  );

  // 2. Fallback match ignoring leading zeros when query has at least 6 significant digits
  if (!match) {
    const stripped = normalized.replace(/^0+/, '');
    if (stripped.length >= 6) {
      match = state.students.find((s) => normalizeBsi(s.bsi).replace(/^0+/, '') === stripped);
    }
  }

  if (!match) {
    return null;
  }

  return {
    kelas: match.kelas,
    bsi: match.bsi,
    rekBsiva: match.rekBsiva,
    nama: match.nama,
    sppNominal: match.sppNominal,
    jumlahNunggak: match.jumlahNunggak,
    tunggakanSampaiJuni: match.tunggakanSampaiJuni,
    tagihanSpp: match.tagihanSpp,
    sppSudahDibayarkan: match.sppSudahDibayarkan,
    sppSudahDibayarkanKet: match.sppSudahDibayarkanKet,
    nunggakBulanCount: match.nunggakBulanCount,
    kodeStatus: match.kodeStatus,
    sudahHer: match.sudahHer,
    saldoCashless: match.saldoCashless,
    payments: { ...match.payments },
    semesterGanjil: { ...match.semesterGanjil },
    isBeasiswa: isBeasiswaStudent(match),
    paidTargetMonths: countPaidTargetMonths(match),
  };
}

export async function updateStudentPayments(
  bsiInput: string,
  updates: Partial<Record<SppTargetMonth, string>>
): Promise<SantriRecord> {
  const normalizedBsi = normalizeBsi(bsiInput);
  const state = await getSheetState(false);
  const targetIndex = state.students.findIndex((s) => normalizeBsi(s.bsi) === normalizedBsi);

  if (targetIndex === -1) {
    throw Object.assign(new Error(`Santri dengan nomor BSI ${bsiInput} tidak ditemukan.`), {
      statusCode: 404,
    });
  }

  const target = state.students[targetIndex];
  const nextPayments: MonthlyPayments = { ...target.payments };
  const sheetUpdates: Array<{ range: string; values: string[][] }> = [];
  const prefix = getSheetTabPrefix();

  const defaultColByMonth: Record<SppTargetMonth, number> = {
    JAN: 25,
    FEB: 26,
    MAR: 27,
    APR: 28,
    MEI: 29,
    JUNI: 30,
  };

  for (const month of SPP_TARGET_MONTHS) {
    if (Object.prototype.hasOwnProperty.call(updates, month) && updates[month] !== undefined) {
      const cleanedVal = String(updates[month]).trim().slice(0, 60);
      nextPayments[month] = cleanedVal;
      const colIdx = state.colIndices[month] ?? defaultColByMonth[month];
      const colLetter = columnIndexToLetter(colIdx);
      sheetUpdates.push({
        range: `${prefix}${colLetter}${target.rowIndex}`,
        values: [[cleanedVal]],
      });
    }
  }

  if (isGoogleSheetsConfigured() && sheetUpdates.length > 0) {
    const spreadsheetId = process.env.GOOGLE_SHEETS_ID?.trim() || '';
    const sheets = createSheetsClient();
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: {
        valueInputOption: 'USER_ENTERED',
        data: sheetUpdates,
      },
    });
  }

  const updatedStudent: SantriRecord = {
    ...target,
    payments: nextPayments,
  };

  const nextStudents = [...state.students];
  nextStudents[targetIndex] = updatedStudent;

  const nextState: PersistedSheetState = {
    ...state,
    students: nextStudents,
    lastSyncedAt: new Date().toISOString(),
  };

  saveLocalStore(nextState);
  dataCache.set(CACHE_KEY_DATA, nextState, CACHE_TTL_MS);

  return updatedStudent;
}

export async function updateStudentHer(
  bsiInput: string,
  updates: HerUpdatePayload
): Promise<SantriRecord> {
  const normalizedBsi = normalizeBsi(bsiInput);
  const state = await getSheetState(false);
  const targetIndex = state.students.findIndex((s) => normalizeBsi(s.bsi) === normalizedBsi);

  if (targetIndex === -1) {
    throw Object.assign(new Error(`Santri dengan nomor BSI ${bsiInput} tidak ditemukan.`), {
      statusCode: 404,
    });
  }

  const target = state.students[targetIndex];
  const sheetUpdates: Array<{ range: string; values: string[][] }> = [];
  const prefix = getSheetTabPrefix();

  let nextHerKelas = target.herKelas;
  let nextSudahHer = target.sudahHer;
  let nextHerNaikKelas = target.herNaikKelas;

  if (typeof updates.herKelas === 'string') {
    nextHerKelas = updates.herKelas.trim().slice(0, 80);
    const colIdx = state.colIndices['HER KELAS'] ?? 2;
    sheetUpdates.push({
      range: `${prefix}${columnIndexToLetter(colIdx)}${target.rowIndex}`,
      values: [[nextHerKelas]],
    });
  }

  if (typeof updates.sudahHer === 'string') {
    nextSudahHer = updates.sudahHer.trim().slice(0, 80);
    const colIdx = state.colIndices['SUDAH HER'] ?? 37;
    sheetUpdates.push({
      range: `${prefix}${columnIndexToLetter(colIdx)}${target.rowIndex}`,
      values: [[nextSudahHer]],
    });
  }

  if (typeof updates.herNaikKelas === 'string') {
    nextHerNaikKelas = updates.herNaikKelas.trim().slice(0, 80);
    const colIdx = state.colIndices['HER NAIK KELAS'] ?? 38;
    sheetUpdates.push({
      range: `${prefix}${columnIndexToLetter(colIdx)}${target.rowIndex}`,
      values: [[nextHerNaikKelas]],
    });
  }

  if (isGoogleSheetsConfigured() && sheetUpdates.length > 0) {
    const spreadsheetId = process.env.GOOGLE_SHEETS_ID?.trim() || '';
    const sheets = createSheetsClient();
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: {
        valueInputOption: 'USER_ENTERED',
        data: sheetUpdates,
      },
    });
  }

  const updatedStudent: SantriRecord = {
    ...target,
    herKelas: nextHerKelas,
    sudahHer: nextSudahHer,
    herNaikKelas: nextHerNaikKelas,
  };

  const nextStudents = [...state.students];
  nextStudents[targetIndex] = updatedStudent;

  const nextState: PersistedSheetState = {
    ...state,
    students: nextStudents,
    lastSyncedAt: new Date().toISOString(),
  };

  saveLocalStore(nextState);
  dataCache.set(CACHE_KEY_DATA, nextState, CACHE_TTL_MS);

  return updatedStudent;
}

export async function getAdminStats(): Promise<AdminStatsSummary> {
  const students = await getAllStudents(false);
  const monthCompletion: Record<SppTargetMonth, number> = {
    JAN: 0,
    FEB: 0,
    MAR: 0,
    APR: 0,
    MEI: 0,
    JUNI: 0,
  };

  let beasiswaCount = 0;
  let lunasCount = 0;
  let nunggakCount = 0;

  for (const student of students) {
    for (const month of SPP_TARGET_MONTHS) {
      if (isMonthSettled(student.payments[month])) {
        monthCompletion[month]++;
      }
    }

    if (isBeasiswaStudent(student)) {
      beasiswaCount++;
    } else if (countPaidTargetMonths(student) === SPP_TARGET_MONTHS.length) {
      lunasCount++;
    } else {
      nunggakCount++;
    }
  }

  return {
    totalStudents: students.length,
    lunasCount,
    beasiswaCount,
    nunggakCount,
    monthCompletion,
  };
}
