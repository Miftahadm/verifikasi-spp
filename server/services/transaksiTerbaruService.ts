import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type {
  ManualSaldoBsiFallback,
  TransaksiTerbaruRecord,
  TransaksiType,
} from '../../src/types/adm.ts';

interface TransaksiStoreData {
  items: TransaksiTerbaruRecord[];
  saldoBsiFallback: ManualSaldoBsiFallback | null;
  updatedAt: string;
}

export interface TransaksiInputPayload {
  date?: unknown;
  type?: unknown;
  category?: unknown;
  nama?: unknown;
  bsi?: unknown;
  kelas?: unknown;
  label?: unknown;
  nominalRp?: unknown;
  status?: unknown;
  note?: unknown;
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

function getStorePath(): string {
  return path.join(getDataDir(), 'transaksi-terbaru.json');
}

function writeAtomicJson(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpFile = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpFile, filePath);
}

function readStore(): TransaksiStoreData {
  const storePath = getStorePath();
  if (!fs.existsSync(storePath)) {
    return { items: [], saldoBsiFallback: null, updatedAt: new Date().toISOString() };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(storePath, 'utf-8')) as Partial<TransaksiStoreData>;
    return {
      items: Array.isArray(parsed.items) ? parsed.items : [],
      saldoBsiFallback:
        parsed.saldoBsiFallback &&
        typeof parsed.saldoBsiFallback.amountRp === 'number' &&
        Number.isFinite(parsed.saldoBsiFallback.amountRp)
          ? parsed.saldoBsiFallback
          : null,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return { items: [], saldoBsiFallback: null, updatedAt: new Date().toISOString() };
  }
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeDateIso(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  return '';
}

function sanitizeNominal(val: unknown): number {
  if (typeof val === 'number') {
    if (!Number.isFinite(val) || val < 0) return -1;
    return Math.round(val);
  }
  if (typeof val === 'string') {
    const digits = val.replace(/[^0-9]/g, '');
    if (!digits) return -1;
    const num = Number(digits);
    return Number.isFinite(num) && num >= 0 ? Math.round(num) : -1;
  }
  return -1;
}

function sanitizeType(val: unknown): TransaksiType | null {
  if (val === 'pemasukan' || val === 'pengeluaran') return val;
  return null;
}

export function validateTransaksiInput(
  payload: TransaksiInputPayload
): { ok: true; data: Omit<TransaksiTerbaruRecord, 'id' | 'createdAt' | 'updatedAt'> } | { ok: false; error: string } {
  const date = sanitizeDateIso(payload.date);
  if (!date) {
    return { ok: false, error: 'Tanggal transaksi wajib diisi dengan format YYYY-MM-DD.' };
  }

  const type = sanitizeType(payload.type);
  if (!type) {
    return { ok: false, error: 'Jenis transaksi harus berupa "pemasukan" atau "pengeluaran".' };
  }

  const category = sanitizeText(payload.category, 60);
  if (!category) {
    return { ok: false, error: 'Kategori transaksi wajib diisi.' };
  }

  const label = sanitizeText(payload.label, 160);
  if (!label) {
    return { ok: false, error: 'Uraian / keterangan transaksi wajib diisi.' };
  }

  const nominalRp = sanitizeNominal(payload.nominalRp);
  if (nominalRp <= 0 || nominalRp > 1_000_000_000_000) {
    return { ok: false, error: 'Nominal transaksi harus berupa angka lebih dari 0.' };
  }

  const nama = sanitizeText(payload.nama, 120) || (type === 'pengeluaran' ? 'Operasional' : '-');
  const bsi = sanitizeText(payload.bsi, 40).replace(/\s+/g, '');
  const kelas = sanitizeText(payload.kelas, 60);
  const status = sanitizeText(payload.status, 40) || 'Tercatat';
  const note = sanitizeText(payload.note, 500);

  return {
    ok: true,
    data: {
      date,
      type,
      category,
      nama,
      bsi,
      kelas,
      label,
      nominalRp,
      status,
      note,
    },
  };
}

export function listManualTransaksi(): TransaksiTerbaruRecord[] {
  const store = readStore();
  return [...store.items].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
  );
}

export function createManualTransaksi(
  payload: TransaksiInputPayload
): { ok: true; item: TransaksiTerbaruRecord } | { ok: false; error: string } {
  const validated = validateTransaksiInput(payload);
  if (!validated.ok) return validated;

  const store = readStore();
  const now = new Date().toISOString();
  const item: TransaksiTerbaruRecord = {
    id: `txm-${crypto.randomUUID().slice(0, 12)}`,
    ...validated.data,
    createdAt: now,
    updatedAt: now,
  };

  store.items.push(item);
  store.updatedAt = now;
  writeAtomicJson(getStorePath(), store);
  return { ok: true, item };
}

export function updateManualTransaksi(
  id: string,
  payload: TransaksiInputPayload
): { ok: true; item: TransaksiTerbaruRecord } | { ok: false; statusCode: number; error: string } {
  const safeId = id.trim();
  if (!safeId || safeId.length > 64) {
    return { ok: false, statusCode: 400, error: 'ID transaksi tidak valid.' };
  }

  const store = readStore();
  const idx = store.items.findIndex((item) => item.id === safeId);
  if (idx === -1) {
    return { ok: false, statusCode: 404, error: 'Data transaksi manual tidak ditemukan.' };
  }

  const existing = store.items[idx];
  const mergedInput: TransaksiInputPayload = {
    date: payload.date !== undefined ? payload.date : existing.date,
    type: payload.type !== undefined ? payload.type : existing.type,
    category: payload.category !== undefined ? payload.category : existing.category,
    nama: payload.nama !== undefined ? payload.nama : existing.nama,
    bsi: payload.bsi !== undefined ? payload.bsi : existing.bsi,
    kelas: payload.kelas !== undefined ? payload.kelas : existing.kelas,
    label: payload.label !== undefined ? payload.label : existing.label,
    nominalRp: payload.nominalRp !== undefined ? payload.nominalRp : existing.nominalRp,
    status: payload.status !== undefined ? payload.status : existing.status,
    note: payload.note !== undefined ? payload.note : existing.note,
  };

  const validated = validateTransaksiInput(mergedInput);
  if (!validated.ok) {
    return { ok: false, statusCode: 400, error: validated.error };
  }

  const now = new Date().toISOString();
  const updated: TransaksiTerbaruRecord = {
    ...existing,
    ...validated.data,
    updatedAt: now,
  };

  store.items[idx] = updated;
  store.updatedAt = now;
  writeAtomicJson(getStorePath(), store);
  return { ok: true, item: updated };
}

export function deleteManualTransaksi(
  id: string
): { ok: true } | { ok: false; statusCode: number; error: string } {
  const safeId = id.trim();
  if (!safeId || safeId.length > 64) {
    return { ok: false, statusCode: 400, error: 'ID transaksi tidak valid.' };
  }

  const store = readStore();
  const nextItems = store.items.filter((item) => item.id !== safeId);
  if (nextItems.length === store.items.length) {
    return { ok: false, statusCode: 404, error: 'Data transaksi manual tidak ditemukan.' };
  }

  store.items = nextItems;
  store.updatedAt = new Date().toISOString();
  writeAtomicJson(getStorePath(), store);
  return { ok: true };
}

export function getManualSaldoBsiFallback(): ManualSaldoBsiFallback | null {
  return readStore().saldoBsiFallback;
}

export function setManualSaldoBsiFallback(
  amountRaw: unknown,
  noteRaw: unknown
): { ok: true; saldoBsiFallback: ManualSaldoBsiFallback | null } | { ok: false; error: string } {
  const store = readStore();
  if (amountRaw === null || amountRaw === '') {
    store.saldoBsiFallback = null;
    store.updatedAt = new Date().toISOString();
    writeAtomicJson(getStorePath(), store);
    return { ok: true, saldoBsiFallback: null };
  }

  let parsed = NaN;
  if (typeof amountRaw === 'number') {
    parsed = amountRaw;
  } else if (typeof amountRaw === 'string') {
    const trimmed = amountRaw.trim();
    const isNeg = trimmed.startsWith('-');
    const digits = trimmed.replace(/[^0-9]/g, '');
    if (digits) parsed = isNeg ? -Number(digits) : Number(digits);
  }

  if (!Number.isFinite(parsed) || Math.abs(parsed) > 10_000_000_000_000) {
    return { ok: false, error: 'Nominal Saldo Terkini tidak valid.' };
  }

  const record: ManualSaldoBsiFallback = {
    amountRp: Math.round(parsed),
    note: sanitizeText(noteRaw, 200) || 'Referensi manual Saldo Terkini (Kolom J BSI)',
    updatedAt: new Date().toISOString(),
  };

  store.saldoBsiFallback = record;
  store.updatedAt = record.updatedAt;
  writeAtomicJson(getStorePath(), store);
  return { ok: true, saldoBsiFallback: record };
}
