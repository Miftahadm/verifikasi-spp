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
  type WalsanSantriResult,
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
const CACHE_KEY_STATS = 'sheets:stats';

const dataCache = new MemoryCache(CACHE_TTL_MS);
let inflightStatePromise: Promise<PersistedSheetState> | null = null;

interface StudentLookupIndexes {
  byBsi: Map<string, number>;
  byVa: Map<string, number>;
  byStrippedBsi: Map<string, number>;
}

interface PersistedSheetState {
  headers: string[];
  colIndices: Record<string, number>;
  students: SantriRecord[];
  lastSyncedAt: string;
  seedFile?: string;
  seedMtimeMs?: number;
}

const INDEX_CACHE_KEY = 'sheets:indexes';

function buildStudentIndexes(students: SantriRecord[]): StudentLookupIndexes {
  const byBsi = new Map<string, number>();
  const byVa = new Map<string, number>();
  const byStrippedBsi = new Map<string, number>();

  for (let i = 0; i < students.length; i++) {
    const s = students[i];
    const bsiNorm = normalizeBsi(s.bsi);
    if (bsiNorm && !byBsi.has(bsiNorm)) {
      byBsi.set(bsiNorm, i);
      const stripped = bsiNorm.replace(/^0+/, '');
      if (stripped.length >= 6 && !byStrippedBsi.has(stripped)) {
        byStrippedBsi.set(stripped, i);
      }
    }
    if (s.rekBsiva) {
      const vaNorm = normalizeBsi(s.rekBsiva);
      if (vaNorm && !byVa.has(vaNorm)) {
        byVa.set(vaNorm, i);
      }
    }
  }

  return { byBsi, byVa, byStrippedBsi };
}

function writeAtomicJsonFile(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpFile = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpFile, filePath);
}

export type { WalsanSantriResult };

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

export const CSV_SEED_FILE = 'BAYAR_SPP_c5a22202';

function getCsvSeedPath(): string {
  return path.resolve(process.cwd(), 'public', 'assets', 'aistudio', CSV_SEED_FILE);
}

function getCsvMtimeMs(): number | undefined {
  try {
    return fs.statSync(getCsvSeedPath()).mtimeMs;
  } catch {
    return undefined;
  }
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
  const currentCsvMtime = !isGoogleSheetsConfigured() ? getCsvMtimeMs() : undefined;

  if (fs.existsSync(storeFile)) {
    try {
      const raw = fs.readFileSync(storeFile, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedSheetState;
      const hasValidSeed = isGoogleSheetsConfigured()
        ? parsed.seedFile === 'google-sheets' || !parsed.seedFile
        : parsed.seedFile === CSV_SEED_FILE &&
          (parsed.seedMtimeMs === undefined ||
            currentCsvMtime === undefined ||
            parsed.seedMtimeMs === currentCsvMtime);
      if (
        hasValidSeed &&
        Array.isArray(parsed.students) &&
        (parsed.students.length === 0 ||
          (typeof parsed.students[0].jumlahNunggak === 'string' &&
            typeof parsed.students[0].sppSudahDibayarkanKet === 'string' &&
            typeof parsed.students[0].herKelas === 'string' &&
            typeof parsed.students[0].siCashless === 'string'))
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
    seedFile: CSV_SEED_FILE,
    seedMtimeMs: currentCsvMtime,
  };

  saveLocalStore(state);
  return state;
}

function saveLocalStore(state: PersistedSheetState): void {
  try {
    writeAtomicJsonFile(getStoreFile(), state);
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
    seedFile: 'google-sheets',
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
    if (inflightStatePromise) {
      return inflightStatePromise;
    }
  }

  const loadPromise = (async (): Promise<PersistedSheetState> => {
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
    dataCache.set(INDEX_CACHE_KEY, buildStudentIndexes(state.students), CACHE_TTL_MS);
    dataCache.invalidate(CACHE_KEY_STATS);
    return state;
  })();

  if (!forceRefresh) {
    inflightStatePromise = loadPromise;
  }

  try {
    return await loadPromise;
  } finally {
    if (inflightStatePromise === loadPromise) {
      inflightStatePromise = null;
    }
  }
}

export function clearSheetsCache(): void {
  dataCache.clear();
  inflightStatePromise = null;
}

export async function getAllStudents(forceRefresh = false): Promise<SantriRecord[]> {
  const state = await getSheetState(forceRefresh);
  return state.students;
}

export async function getLastSyncedAt(): Promise<string | null> {
  const state = await getSheetState(false);
  return state.lastSyncedAt;
}

export function getActiveSeedName(): string {
  return isGoogleSheetsConfigured() ? 'Google Sheets (Live)' : CSV_SEED_FILE;
}

export async function fetchOptionalSheetValues(tabName: string): Promise<string[][] | null> {
  if (!isGoogleSheetsConfigured()) {
    return null;
  }
  const spreadsheetId = process.env.GOOGLE_SHEETS_ID?.trim();
  if (!spreadsheetId) {
    return null;
  }

  try {
    const sheets = createSheetsClient();
    const safeTab = tabName.replace(/'/g, "''");
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId,
      range: `'${safeTab}'!A1:Z2000`,
    });
    const values = (response.data.values ?? []) as string[][];
    return values.length > 0 ? values : null;
  } catch {
    return null;
  }
}

export async function findStudentByBsi(rawQuery: string): Promise<WalsanSantriResult | null> {
  const normalized = normalizeBsi(rawQuery);
  if (normalized.length < 4) {
    return null;
  }

  const state = await getSheetState(false);
  let indexes = dataCache.get<StudentLookupIndexes>(INDEX_CACHE_KEY);
  if (!indexes) {
    indexes = buildStudentIndexes(state.students);
    dataCache.set(INDEX_CACHE_KEY, indexes, CACHE_TTL_MS);
  }

  // 1. O(1) Exact BSI or REK. BSIVA match
  let matchIdx = indexes.byBsi.get(normalized) ?? indexes.byVa.get(normalized);

  // 2. O(1) Fallback match ignoring leading zeros when query has at least 6 significant digits
  if (matchIdx === undefined) {
    const stripped = normalized.replace(/^0+/, '');
    if (stripped.length >= 6) {
      matchIdx = indexes.byStrippedBsi.get(stripped);
    }
  }

  const match = matchIdx !== undefined ? state.students[matchIdx] : undefined;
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
    herKelas: match.herKelas,
    herNaikKelas: match.herNaikKelas,
    linkFoto: match.linkFoto,
    siCashless: match.siCashless,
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
  dataCache.set(INDEX_CACHE_KEY, buildStudentIndexes(nextState.students), CACHE_TTL_MS);
  dataCache.invalidate(CACHE_KEY_STATS);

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
    const colIdx = state.colIndices['SUDAH HER'] ?? state.colIndices['HER SEMESTER'] ?? 37;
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
  dataCache.set(INDEX_CACHE_KEY, buildStudentIndexes(nextState.students), CACHE_TTL_MS);
  dataCache.invalidate(CACHE_KEY_STATS);

  return updatedStudent;
}

export async function getAdminStats(): Promise<AdminStatsSummary> {
  const cachedStats = dataCache.get<AdminStatsSummary>(CACHE_KEY_STATS);
  if (cachedStats) {
    return cachedStats;
  }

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

  const summary: AdminStatsSummary = {
    totalStudents: students.length,
    lunasCount,
    beasiswaCount,
    nunggakCount,
    monthCompletion,
  };
  dataCache.set(CACHE_KEY_STATS, summary, CACHE_TTL_MS);
  return summary;
}
