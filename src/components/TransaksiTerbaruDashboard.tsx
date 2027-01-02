import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  FileSpreadsheet,
  Filter,
  ImageDown,
  Landmark,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  computeTransaksiSummary,
  exportTransaksiSummaryJpeg,
  exportTransaksiSummaryXlsx,
  formatRupiahClient,
  type TransaksiSummaryResult,
} from '../lib/transaksiSummary.ts';
import {
  TRANSAKSI_EXPENSE_CATEGORIES,
  TRANSAKSI_INCOME_CATEGORIES,
  type LaporanTerkiniResponse,
  type LaporanTransaksiRow,
  type TransaksiType,
} from '../types/adm.ts';

interface TransaksiTerbaruDashboardProps {
  report: LaporanTerkiniResponse;
  token?: string;
  onAuthExpired?: () => void;
  onReportUpdated?: () => void;
  onNotice?: (notice: { type: 'success' | 'error'; text: string }) => void;
}

type DetailModalState =
  | { kind: 'pemasukan' }
  | { kind: 'pengeluaran' }
  | { kind: 'status' }
  | { kind: 'langkah' }
  | { kind: 'tunggakan' }
  | { kind: 'saldo' }
  | { kind: 'category'; category: string; type: TransaksiType }
  | { kind: 'row'; row: LaporanTransaksiRow };

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function formatYearMonthLabel(ym: string): string {
  const match = ym.match(/^(\d{4})-(\d{2})$/);
  if (!match) return ym;
  const monthIdx = Number(match[2]) - 1;
  const name = MONTH_NAMES_ID[monthIdx] ?? match[2];
  return `${name} ${match[1]}`;
}

export function TransaksiTerbaruDashboard({
  report,
  token,
  onAuthExpired,
  onReportUpdated,
  onNotice,
}: TransaksiTerbaruDashboardProps) {
  const canWrite = Boolean(token);

  // Filter states
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedMonths, setSelectedMonths] = useState<string[]>([]);
  const [monthDropdownOpen, setMonthDropdownOpen] = useState(false);
  const monthDropdownRef = useRef<HTMLDivElement | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'BSI' | 'Sheet1' | 'Manual'>('all');
  const [searchText, setSearchText] = useState('');
  const [txListExpanded, setTxListExpanded] = useState(false);

  useEffect(() => {
    if (!monthDropdownOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (monthDropdownRef.current && !monthDropdownRef.current.contains(e.target as Node)) {
        setMonthDropdownOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') setMonthDropdownOpen(false);
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [monthDropdownOpen]);

  // Detail modal & export state
  const [detailModal, setDetailModal] = useState<DetailModalState | null>(null);
  const [exportingFormat, setExportingFormat] = useState<'jpeg' | 'xlsx' | null>(null);

  // CRUD Transaksi Terbaru modal state (Read-Write khusus Admin)
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [txDate, setTxDate] = useState(getTodayIso());
  const [txType, setTxType] = useState<TransaksiType>('pengeluaran');
  const [txCategory, setTxCategory] = useState<string>(TRANSAKSI_EXPENSE_CATEGORIES[0]);
  const [txNama, setTxNama] = useState('');
  const [txBsi, setTxBsi] = useState('');
  const [txKelas, setTxKelas] = useState('');
  const [txLabel, setTxLabel] = useState('');
  const [txNominal, setTxNominal] = useState('');
  const [txStatus, setTxStatus] = useState('Tercatat');
  const [txNote, setTxNote] = useState('');
  const [savingTx, setSavingTx] = useState(false);
  const [deletingTxId, setDeletingTxId] = useState<string | null>(null);

  // Saldo Kolom J manual fallback state
  const [saldoInput, setSaldoInput] = useState(
    report.manualSaldoColJFallback ? String(report.manualSaldoColJFallback.amountRp) : ''
  );
  const [saldoNote, setSaldoNote] = useState(report.manualSaldoColJFallback?.note ?? '');
  const [savingSaldo, setSavingSaldo] = useState(false);

  function openCreateTx() {
    setEditingTxId(null);
    setTxDate(getTodayIso());
    setTxType('pengeluaran');
    setTxCategory(TRANSAKSI_EXPENSE_CATEGORIES[0]);
    setTxNama('');
    setTxBsi('');
    setTxKelas('');
    setTxLabel('');
    setTxNominal('');
    setTxStatus('Tercatat');
    setTxNote('');
    setTxModalOpen(true);
  }

  function openEditTx(row: LaporanTransaksiRow) {
    setEditingTxId(row.id);
    setTxDate(/^\d{4}-\d{2}-\d{2}$/.test(row.date) ? row.date : getTodayIso());
    setTxType(row.type);
    setTxCategory(row.category);
    setTxNama(row.nama === '-' ? '' : row.nama);
    setTxBsi(row.bsi ?? '');
    setTxKelas(row.kelas ?? '');
    setTxLabel(row.label ?? '');
    setTxNominal(String(row.nominalRp));
    setTxStatus(row.status || 'Tercatat');
    setTxNote(row.note ?? '');
    setTxModalOpen(true);
  }

  async function handleSaveTx(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setSavingTx(true);
    try {
      const payload = {
        date: txDate,
        type: txType,
        category: txCategory,
        nama: txNama,
        bsi: txBsi,
        kelas: txKelas,
        label: txLabel,
        nominalRp: txNominal,
        status: txStatus,
        note: txNote,
      };
      const url = editingTxId
        ? `/api/admin/laporan-terkini/transaksi/${encodeURIComponent(editingTxId)}`
        : '/api/admin/laporan-terkini/transaksi';
      const res = await fetch(url, {
        method: editingTxId ? 'PUT' : 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        onAuthExpired?.();
        return;
      }
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onNotice?.({ type: 'error', text: data.error || 'Gagal menyimpan transaksi.' });
        return;
      }
      setTxModalOpen(false);
      onNotice?.({
        type: 'success',
        text: editingTxId
          ? 'Transaksi berhasil diperbarui.'
          : 'Transaksi baru berhasil ditambahkan.',
      });
      onReportUpdated?.();
    } catch {
      onNotice?.({ type: 'error', text: 'Gagal menghubungi server saat menyimpan transaksi.' });
    } finally {
      setSavingTx(false);
    }
  }

  async function handleDeleteTx(id: string) {
    if (!token) return;
    setDeletingTxId(id);
    try {
      const res = await fetch(`/api/admin/laporan-terkini/transaksi/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onAuthExpired?.();
        return;
      }
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onNotice?.({ type: 'error', text: data.error || 'Gagal menghapus transaksi.' });
        return;
      }
      onNotice?.({ type: 'success', text: 'Transaksi berhasil dihapus.' });
      if (detailModal?.kind === 'row' && detailModal.row.id === id) {
        setDetailModal(null);
      }
      onReportUpdated?.();
    } catch {
      onNotice?.({ type: 'error', text: 'Gagal menghubungi server saat menghapus transaksi.' });
    } finally {
      setDeletingTxId(null);
    }
  }

  async function handleSaveSaldoFallback(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setSavingSaldo(true);
    try {
      const res = await fetch('/api/admin/laporan-terkini/saldo-bsi', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amountRp: saldoInput.trim() === '' ? null : saldoInput.trim(),
          note: saldoNote.trim(),
        }),
      });
      if (res.status === 401) {
        onAuthExpired?.();
        return;
      }
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onNotice?.({ type: 'error', text: data.error || 'Gagal menyimpan Saldo Kolom J.' });
        return;
      }
      onNotice?.({
        type: 'success',
        text: 'Saldo Terkini BSI (Kolom J fallback) berhasil disimpan.',
      });
      onReportUpdated?.();
    } catch {
      onNotice?.({ type: 'error', text: 'Gagal menghubungi server saat menyimpan Saldo BSI.' });
    } finally {
      setSavingSaldo(false);
    }
  }

  const allRows = report.transaksiTerbaru ?? report.recentTransactions;
  const activeSourceName =
    report.dataSource === 'google-sheets'
      ? 'Google Sheets'
      : report.activeSeedName || 'BAYAR_SPP_d513c781';
  const liveTransaksiConnected = Boolean(
    report.sheets.find((s) => s.name === 'BSI')?.connected ||
      report.sheets.find((s) => s.name === 'Transaksi')?.connected
  );

  const availableMonths = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of allRows) {
      const m = row.date?.match(/^(\d{4}-\d{2})/);
      if (m) {
        const key = m[1];
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([value, count]) => ({ value, label: formatYearMonthLabel(value), count }));
  }, [allRows]);

  function toggleMonth(ym: string) {
    setSelectedMonths((prev) =>
      prev.includes(ym) ? prev.filter((item) => item !== ym) : [...prev, ym].sort()
    );
  }

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    for (const c of TRANSAKSI_EXPENSE_CATEGORIES) set.add(c);
    for (const c of TRANSAKSI_INCOME_CATEGORIES) set.add(c);
    for (const row of allRows) {
      if (row.category?.trim()) set.add(row.category.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [allRows]);

  const filteredRows = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return allRows.filter((row) => {
      if (dateFrom && row.date < dateFrom) return false;
      if (dateTo && row.date > dateTo) return false;
      if (selectedMonths.length > 0) {
        const ym = row.date?.slice(0, 7) ?? '';
        if (!selectedMonths.includes(ym)) return false;
      }
      if (categoryFilter !== 'all' && row.category !== categoryFilter) return false;
      if (sourceFilter !== 'all' && row.source !== sourceFilter) return false;
      if (q) {
        const hay = `${row.date} ${row.nama} ${row.bsi} ${row.kelas} ${row.label} ${row.category} ${row.status} ${row.note ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allRows, dateFrom, dateTo, selectedMonths, categoryFilter, sourceFilter, searchText]);

  const activeFilterLabel = useMemo(() => {
    const parts: string[] = [];
    if (dateFrom && dateTo) parts.push(`${dateFrom} s.d. ${dateTo}`);
    else if (dateFrom) parts.push(`Mulai ${dateFrom}`);
    else if (dateTo) parts.push(`s.d. ${dateTo}`);
    if (selectedMonths.length > 0) {
      const monthNames = selectedMonths.map(formatYearMonthLabel).join(', ');
      parts.push(`Bulan: ${monthNames}`);
    }
    if (categoryFilter !== 'all') parts.push(`Kategori: ${categoryFilter}`);
    if (sourceFilter !== 'all') parts.push(`Sumber: ${sourceFilter}`);
    if (searchText.trim()) parts.push(`Cari: "${searchText.trim()}"`);
    return parts.length > 0 ? parts.join(' · ') : 'Keseluruhan Data';
  }, [dateFrom, dateTo, selectedMonths, categoryFilter, sourceFilter, searchText]);

  const summary = useMemo(
    () => computeTransaksiSummary(filteredRows, report, activeFilterLabel),
    [filteredRows, report, activeFilterLabel]
  );

  const hasActiveFilter =
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    selectedMonths.length > 0 ||
    categoryFilter !== 'all' ||
    sourceFilter !== 'all' ||
    Boolean(searchText.trim());

  function resetFilters() {
    setDateFrom('');
    setDateTo('');
    setSelectedMonths([]);
    setMonthDropdownOpen(false);
    setCategoryFilter('all');
    setSourceFilter('all');
    setSearchText('');
  }

  async function handleExport(
    format: 'jpeg' | 'xlsx',
    targetSummary: TransaksiSummaryResult,
    title: string,
    fileSlug: string
  ) {
    setExportingFormat(format);
    try {
      if (format === 'xlsx') {
        await exportTransaksiSummaryXlsx(targetSummary, { title, fileSlug });
        onNotice?.({ type: 'success', text: `${title} berhasil diunduh (.xlsx).` });
      } else {
        await exportTransaksiSummaryJpeg(targetSummary, { title, fileSlug });
        onNotice?.({ type: 'success', text: `${title} berhasil diunduh (.jpg).` });
      }
    } catch {
      onNotice?.({
        type: 'error',
        text: `Gagal mengekspor ${title} ke format ${format.toUpperCase()}.`,
      });
    } finally {
      setExportingFormat(null);
    }
  }

  function buildDetailExportContext(modal: DetailModalState): {
    title: string;
    fileSlug: string;
    summary: TransaksiSummaryResult;
    detailRows: LaporanTransaksiRow[];
  } {
    if (modal.kind === 'pemasukan') {
      const rows = filteredRows.filter((r) => r.type === 'pemasukan');
      return {
        title: 'Detail Pemasukan — Transaksi Terbaru',
        fileSlug: 'detail-pemasukan',
        summary: computeTransaksiSummary(rows, report, `${activeFilterLabel} · Pemasukan`),
        detailRows: rows,
      };
    }
    if (modal.kind === 'pengeluaran') {
      const rows = filteredRows.filter((r) => r.type === 'pengeluaran');
      return {
        title: 'Detail Pengeluaran & Kategorisasi — Transaksi Terbaru',
        fileSlug: 'detail-pengeluaran',
        summary: computeTransaksiSummary(rows, report, `${activeFilterLabel} · Pengeluaran`),
        detailRows: rows,
      };
    }
    if (modal.kind === 'category') {
      const rows = filteredRows.filter(
        (r) => r.type === modal.type && r.category === modal.category
      );
      return {
        title: `Detail Kategori: ${modal.category}`,
        fileSlug: `detail-kategori-${modal.category}`,
        summary: computeTransaksiSummary(rows, report, `${activeFilterLabel} · ${modal.category}`),
        detailRows: rows,
      };
    }
    if (modal.kind === 'row') {
      return {
        title: `Detail Transaksi: ${modal.row.label}`,
        fileSlug: `detail-transaksi-${modal.row.date}`,
        summary: computeTransaksiSummary([modal.row], report, `Transaksi #${modal.row.id}`),
        detailRows: [modal.row],
      };
    }
    if (modal.kind === 'tunggakan') {
      return {
        title: 'Detail Tunggakan SPP & Langkah Penagihan',
        fileSlug: 'detail-tunggakan-spp',
        summary,
        detailRows: filteredRows,
      };
    }
    if (modal.kind === 'saldo') {
      return {
        title: 'Detail Saldo Terkini (BSI Kolom J)',
        fileSlug: 'detail-saldo-bsi-kolom-j',
        summary,
        detailRows: filteredRows,
      };
    }
    return {
      title: modal.kind === 'langkah' ? 'Analisis Langkah yang Dipertimbangkan' : 'Detail Status Keuangan',
      fileSlug: modal.kind === 'langkah' ? 'langkah-keuangan' : 'status-keuangan',
      summary,
      detailRows: filteredRows,
    };
  }

  const statusTone =
    summary.statusCode === 'defisit'
      ? {
          card: 'border-rose-200 bg-rose-50/70 hover:border-rose-400',
          text: 'text-rose-700',
        }
      : summary.statusCode === 'surplus-waspada'
        ? {
            card: 'border-amber-200 bg-amber-50/70 hover:border-amber-400',
            text: 'text-amber-700',
          }
        : summary.statusCode === 'surplus-sehat'
          ? {
              card: 'border-emerald-200 bg-emerald-50/70 hover:border-emerald-400',
              text: 'text-emerald-700',
            }
          : {
              card: 'border-slate-200 bg-slate-50/70 hover:border-slate-400',
              text: 'text-slate-800',
            };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 lg:flex-row lg:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Dashboard Rangkuman &ldquo;Transaksi Terbaru&rdquo;
              </h3>
              <span className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-teal-800">
                Read-Write Admin
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Admin dapat menambah, mengubah, atau menghapus transaksi manual serta memantau data spreadsheet. Klik kartu, kategori, atau baris untuk detail &amp; unduh{' '}
              <strong>JPEG / XLSX</strong>. Filter aktif:{' '}
              <span className="font-semibold text-teal-700">{activeFilterLabel}</span> ({filteredRows.length}{' '}
              baris)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <button
                type="button"
                onClick={openCreateTx}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-800"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Transaksi</span>
              </button>
            )}
            <button
              type="button"
              disabled={exportingFormat !== null}
              onClick={() =>
                void handleExport(
                  'jpeg',
                  summary,
                  'Rangkuman Transaksi Terbaru',
                  'rangkuman-transaksi-terbaru'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-teal-600 hover:text-teal-700 disabled:opacity-50"
            >
              <ImageDown className="h-3.5 w-3.5" />
              <span>{exportingFormat === 'jpeg' ? 'Membuat...' : 'Unduh JPEG'}</span>
            </button>

            <button
              type="button"
              disabled={exportingFormat !== null}
              onClick={() =>
                void handleExport(
                  'xlsx',
                  summary,
                  'Rangkuman Transaksi Terbaru',
                  'rangkuman-transaksi-terbaru'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>{exportingFormat === 'xlsx' ? 'Membuat...' : 'Unduh XLSX'}</span>
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-semibold text-slate-500 uppercase">Dari Tanggal</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-semibold text-slate-500 uppercase">Sampai Tanggal</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
            />
          </div>
          <div ref={monthDropdownRef} className="relative flex flex-col gap-1">
            <label className="text-[10px] font-semibold text-slate-500 uppercase">
              Bulan Transaksi
            </label>
            <button
              type="button"
              onClick={() => setMonthDropdownOpen((prev) => !prev)}
              aria-expanded={monthDropdownOpen}
              className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition focus:border-teal-700 focus:outline-none ${
                selectedMonths.length > 0
                  ? 'border-teal-400 bg-teal-50/70 font-semibold text-teal-900'
                  : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300'
              }`}
            >
              <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                <Calendar className="h-3.5 w-3.5 shrink-0 text-teal-700" />
                <span className="truncate">
                  {selectedMonths.length === 0
                    ? 'Semua Bulan'
                    : selectedMonths.length === 1
                      ? formatYearMonthLabel(selectedMonths[0])
                      : `${selectedMonths.length} Bulan Dipilih`}
                </span>
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${
                  monthDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {monthDropdownOpen && (
              <div className="absolute top-full left-0 z-30 mt-1.5 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                <div className="flex items-center justify-between border-b border-slate-100 px-2 pb-1.5 text-[10px] font-semibold text-slate-500">
                  <span>Pilih 1 atau lebih bulan</span>
                  <div className="flex items-center gap-2">
                    {availableMonths.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedMonths(availableMonths.map((m) => m.value))}
                        className="text-teal-700 hover:underline"
                      >
                        Semua
                      </button>
                    )}
                    {selectedMonths.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedMonths([])}
                        className="text-rose-600 hover:underline"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-1 max-h-56 space-y-0.5 overflow-y-auto">
                  {availableMonths.length === 0 ? (
                    <p className="px-2 py-3 text-center text-[11px] text-slate-500">
                      Belum ada bulan transaksi bertanggal.
                    </p>
                  ) : (
                    availableMonths.map((month) => {
                      const checked = selectedMonths.includes(month.value);
                      return (
                        <button
                          key={month.value}
                          type="button"
                          onClick={() => toggleMonth(month.value)}
                          className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs transition ${
                            checked
                              ? 'bg-teal-50 font-semibold text-teal-900'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2">
                            <span
                              className={`flex h-4 w-4 items-center justify-center rounded border ${
                                checked
                                  ? 'border-teal-600 bg-teal-600 text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {checked && <Check className="h-3 w-3" />}
                            </span>
                            <span>{month.label}</span>
                          </span>
                          <span className="font-mono text-[10px] tabular-nums text-slate-500">
                            {month.count}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-semibold text-slate-500 uppercase">Kategori</label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
            >
              <option value="all">Semua Kategori</option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-semibold text-slate-500 uppercase">Sumber</label>
            <select
              value={sourceFilter}
              onChange={(e) =>
                setSourceFilter(e.target.value as 'all' | 'BSI' | 'Sheet1' | 'Manual')
              }
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
            >
              <option value="all">Semua Sumber</option>
              <option value="BSI">Sheet BSI</option>
              <option value="Sheet1">Sheet1 (SPP)</option>
              <option value="Manual">Input Admin</option>
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-semibold text-slate-500 uppercase">Cari Cepat</label>
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Nama / uraian..."
                  className="w-full rounded-md border border-slate-200 bg-white py-1.5 pr-2 pl-7 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
                />
              </div>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetFilters}
                  title="Reset Filter"
                  className="inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:border-rose-300 hover:text-rose-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 6 Interactive Clickable Summary Cards */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <button
            type="button"
            onClick={() => setDetailModal({ kind: 'pemasukan' })}
            className="group rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-left transition hover:border-emerald-400 hover:bg-emerald-50"
          >
            <div className="flex items-center justify-between text-xs font-medium text-emerald-800">
              <span>Pemasukan</span>
              <ArrowUpCircle className="h-4 w-4 text-emerald-700" />
            </div>
            <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-emerald-700">
              {formatRupiahClient(summary.pemasukanTotalRp)}
            </p>
            <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-emerald-800/80">
              <span className="truncate">
                {summary.pemasukanCount} transaksi · {activeSourceName}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 font-semibold underline-offset-2 group-hover:underline">
                <Eye className="h-3 w-3" /> Detail
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDetailModal({ kind: 'pengeluaran' })}
            className="group rounded-xl border border-rose-200 bg-rose-50/50 p-4 text-left transition hover:border-rose-400 hover:bg-rose-50"
          >
            <div className="flex items-center justify-between text-xs font-medium text-rose-800">
              <span>Pengeluaran</span>
              <ArrowDownCircle className="h-4 w-4 text-rose-700" />
            </div>
            <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-rose-700">
              {formatRupiahClient(summary.pengeluaranTotalRp)}
            </p>
            <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-rose-800/80">
              <span className="truncate">
                {summary.pengeluaranCount === 0 && !liveTransaksiConnected
                  ? '0 keluar · Sheet1 tanpa baris biaya'
                  : `${summary.pengeluaranCount} keluar · ${summary.pengeluaranByCategory.length} kategori BSI`}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 font-semibold underline-offset-2 group-hover:underline">
                <Eye className="h-3 w-3" /> Detail
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDetailModal({ kind: 'status' })}
            className={`group rounded-xl border p-4 text-left transition ${statusTone.card}`}
          >
            <div className="flex items-center justify-between text-xs font-medium text-slate-700">
              <span>Status Keuangan</span>
              {summary.statusCode === 'defisit' ? (
                <ShieldAlert className="h-4 w-4 text-rose-700" />
              ) : (
                <CheckCircle2 className={`h-4 w-4 ${statusTone.text}`} />
              )}
            </div>
            <p className={`mt-1.5 text-lg font-bold ${statusTone.text}`}>{summary.statusLabel}</p>
            <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-600">
              <span className="truncate font-mono tabular-nums">
                Kas: {formatRupiahClient(summary.netCashflowRp)} · {activeSourceName}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 font-semibold underline-offset-2 group-hover:underline">
                <Eye className="h-3 w-3" /> Detail
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDetailModal({ kind: 'tunggakan' })}
            className="group rounded-xl border border-amber-200 bg-amber-50/50 p-4 text-left transition hover:border-amber-400 hover:bg-amber-50"
          >
            <div className="flex items-center justify-between text-xs font-medium text-amber-900">
              <span>Tunggakan SPP</span>
              <AlertTriangle className="h-4 w-4 text-amber-700" />
            </div>
            <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-amber-800">
              {formatRupiahClient(summary.tunggakanSppRp)}
            </p>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-amber-900/80">
              <span>{summary.santriNunggakCount} santri menunggak</span>
              <span className="inline-flex items-center gap-1 font-semibold underline-offset-2 group-hover:underline">
                <Eye className="h-3 w-3" /> Detail
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDetailModal({ kind: 'saldo' })}
            className="group flex flex-col justify-between rounded-xl border border-teal-200 bg-teal-50/50 p-4 text-left transition hover:border-teal-400 hover:bg-teal-50"
          >
            <div>
              <div className="flex items-center justify-between text-xs font-medium text-teal-900">
                <span>Saldo Terkini (BSI!J2)</span>
                <Landmark className="h-4 w-4 text-teal-700" />
              </div>
              <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-teal-800">
                {summary.saldoTerkiniRp !== null
                  ? formatRupiahClient(summary.saldoTerkiniRp)
                  : 'Belum Tersedia'}
              </p>
              <p className="mt-1 text-[11px] text-teal-900/80">
                {summary.saldoTerkiniCellRef
                  ? `${summary.saldoTerkiniCellRef} · ${summary.saldoTerkiniLabel}`
                  : summary.saldoTerkiniLabel}
              </p>
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-teal-200/70 pt-2 text-[11px]">
              <span className="inline-flex items-center gap-1 font-medium text-teal-800">
                <Landmark className="h-3 w-3" />
                {summary.saldoTerkiniSource === 'live-bsi-col-j'
                  ? 'Live Sel BSI!J2'
                  : summary.saldoTerkiniSource === 'manual-fallback'
                    ? 'Referensi Admin (BSI!J2)'
                    : summary.saldoTerkiniSource === 'sheet1-cashless-fallback'
                      ? `Saldo Cashless (${activeSourceName})`
                      : 'Klik untuk Atur Saldo'}
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-teal-800 group-hover:underline">
                <Eye className="h-3 w-3" /> Detail
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDetailModal({ kind: 'langkah' })}
            className="group rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 text-left transition hover:border-indigo-400 hover:bg-indigo-50"
          >
            <div className="flex items-center justify-between text-xs font-medium text-indigo-900">
              <span>Langkah yang Dipertimbangkan</span>
              <Compass className="h-4 w-4 text-indigo-700" />
            </div>
            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed font-medium text-indigo-950">
              {summary.rekomendasiLangkah[0] ?? 'Menunggu data transaksi dari spreadsheet.'}
            </p>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-indigo-800">
              <span>{summary.rekomendasiLangkah.length} rekomendasi aktif</span>
              <span className="inline-flex items-center gap-1 font-semibold underline-offset-2 group-hover:underline">
                <Eye className="h-3 w-3" /> Lihat Semua
              </span>
            </div>
          </button>
        </div>

        {/* Categorized Expense Ranking (Highest -> Lowest) + Recommendations */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-5">
          <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 lg:col-span-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Filter className="h-4 w-4 text-rose-700" />
                <h4 className="text-xs font-semibold text-slate-900">
                  Kategorisasi Pengeluaran (Tertinggi ke Terendah)
                </h4>
                <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                  Sumber: Sheet BSI
                </span>
              </div>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-rose-700">
                {formatRupiahClient(summary.bsiPengeluaranTotalRp)}
              </span>
            </div>

            {summary.pengeluaranByCategory.length === 0 ? (
              <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-white p-5 text-center text-xs text-slate-500">
                Kategorisasi pengeluaran ini otomatis hanya mengambil data bersumber dari sheet <strong>BSI</strong>. Saat ini belum ada baris pengeluaran pada sumber <strong>BSI</strong> untuk filter aktif (file <strong>{activeSourceName}</strong> hanya berisi <strong>Sheet1</strong>). Hubungkan tab <strong>BSI</strong> di Google Sheets lalu klik <strong>Refresh Sekarang</strong>.
              </div>
            ) : (
              <div className="mt-3 space-y-2.5">
                {summary.pengeluaranByCategory.map((cat, idx) => {
                  const maxVal = summary.pengeluaranByCategory[0]?.amountRp || 1;
                  const pctBar = Math.max(4, Math.round((cat.amountRp / maxVal) * 100));
                  return (
                    <button
                      key={cat.category}
                      type="button"
                      onClick={() =>
                        setDetailModal({
                          kind: 'category',
                          category: cat.category,
                          type: 'pengeluaran',
                        })
                      }
                      className="w-full rounded-lg border border-transparent bg-white p-2.5 text-left shadow-xs transition hover:border-rose-300"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-800">
                          {idx + 1}. {cat.category}{' '}
                          <span className="font-normal text-slate-400">({cat.count} trx)</span>
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-rose-700">
                          {formatRupiahClient(cat.amountRp)}{' '}
                          <span className="text-[10px] font-normal text-slate-500">
                            ({cat.percentage.toFixed(1)}%)
                          </span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-rose-100">
                        <div
                          className={`h-full rounded-full transition-all ${
                            idx === 0 ? 'bg-rose-700' : idx === 1 ? 'bg-rose-500' : 'bg-rose-400'
                          }`}
                          style={{ width: `${pctBar}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 lg:col-span-2">
            <div className="flex items-center gap-2">
              <Compass className="h-4 w-4 text-indigo-700" />
              <h4 className="text-xs font-semibold text-indigo-950">
                Deskripsi Langkah yang Dipertimbangkan
              </h4>
            </div>
            <ul className="mt-3 space-y-2 text-[11px] leading-relaxed text-slate-700">
              {summary.rekomendasiLangkah.map((step, i) => (
                <li
                  key={i}
                  className="flex gap-2 rounded-lg border border-indigo-100 bg-white/90 p-2.5"
                >
                  <span className="font-mono font-bold text-indigo-700">{i + 1}.</span>
                  <span>{step}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Table: Transaksi Terbaru (Default Minimized) */}
        <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
          <div
            role="button"
            tabIndex={0}
            aria-expanded={txListExpanded}
            onClick={() => setTxListExpanded((prev) => !prev)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setTxListExpanded((prev) => !prev);
              }
            }}
            className="flex cursor-pointer flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-3 transition hover:bg-slate-100/80"
          >
            <div>
              <h4 className="text-xs font-semibold text-slate-900">
                Daftar &ldquo;Transaksi Terbaru&rdquo; — {filteredRows.length} baris
              </h4>
              <p className="text-[11px] text-slate-500">
                {txListExpanded
                  ? 'Klik baris untuk melihat detail & mengunduh JPEG/XLSX. Transaksi input Admin dapat diubah atau dihapus langsung.'
                  : 'Tampilan diringkas (minimize). Klik untuk menampilkan daftar lengkap transaksi.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {canWrite && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openCreateTx();
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                >
                  <Plus className="h-3 w-3" /> Tambah
                </button>
              )}
              <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                {txListExpanded ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" /> Sembunyikan
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" /> Tampilkan Daftar
                  </>
                )}
              </span>
            </div>
          </div>

          {txListExpanded && (
          <>
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Tanggal</th>
                  <th className="px-3 py-2.5 font-semibold">Jenis &amp; Kategori</th>
                  <th className="px-4 py-2.5 font-semibold">Nama &amp; Uraian</th>
                  <th className="px-3 py-2.5 font-semibold">Sumber</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Nominal</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      Tidak ada transaksi yang sesuai dengan filter.
                    </td>
                  </tr>
                ) : (
                  filteredRows.slice(0, 120).map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => setDetailModal({ kind: 'row', row })}
                      className="cursor-pointer transition hover:bg-teal-50/40"
                    >
                      <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-slate-700">
                        {row.date}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                            row.type === 'pengeluaran'
                              ? 'border-rose-200 bg-rose-50 text-rose-800'
                              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          }`}
                        >
                          {row.type === 'pengeluaran' ? 'Pengeluaran' : 'Pemasukan'}
                        </span>
                        <div className="mt-0.5 text-[10px] text-slate-500">{row.category}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">{row.nama}</div>
                        <div className="text-[11px] text-slate-500">
                          {row.label} {row.kelas ? `· ${row.kelas}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${
                            row.source === 'BSI'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 bg-slate-50 text-slate-600'
                          }`}
                        >
                          {row.source}
                        </span>
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono font-semibold tabular-nums ${
                          row.type === 'pengeluaran' ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {row.type === 'pengeluaran' ? '-' : '+'}
                        {formatRupiahClient(row.nominalRp)}
                      </td>
                      <td
                        className="px-3 py-2.5 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-1">
                          {canWrite && row.editable && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditTx(row)}
                                title="Edit Transaksi"
                                className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:border-teal-500 hover:text-teal-700"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={deletingTxId === row.id}
                                onClick={() => void handleDeleteTx(row.id)}
                                title="Hapus Transaksi"
                                className="rounded border border-rose-200 bg-rose-50 p-1 text-rose-600 hover:bg-rose-100 disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setDetailModal({ kind: 'row', row })}
                            title="Lihat Detail"
                            className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:border-teal-500 hover:text-teal-700"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {filteredRows.length > 120 && (
            <div className="border-t border-slate-100 bg-slate-50 px-4 py-2 text-[11px] text-slate-500">
              Menampilkan 120 dari {filteredRows.length} transaksi. Unduh XLSX untuk seluruh baris filter.
            </div>
          )}
          </>
          )}
        </div>
      </div>

      {/* Detail Info Modal (Downloadable JPEG / XLSX) */}
      {detailModal &&
        (() => {
          const ctx = buildDetailExportContext(detailModal);
          return (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
              role="dialog"
              aria-modal="true"
              onClick={() => setDetailModal(null)}
            >
              <div
                className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">{ctx.title}</h3>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Filter: {ctx.summary.filterLabel} · {ctx.detailRows.length} transaksi · Read-Only Spreadsheet
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={exportingFormat !== null}
                      onClick={() =>
                        void handleExport('jpeg', ctx.summary, ctx.title, ctx.fileSlug)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700 disabled:opacity-50"
                    >
                      <ImageDown className="h-3.5 w-3.5" /> JPEG
                    </button>
                    <button
                      type="button"
                      disabled={exportingFormat !== null}
                      onClick={() =>
                        void handleExport('xlsx', ctx.summary, ctx.title, ctx.fileSlug)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" /> XLSX
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailModal(null)}
                      aria-label="Tutup detail"
                      className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-4 overflow-y-auto p-5 text-xs">
                  {detailModal.kind === 'row' ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                        <p className="text-[11px] text-slate-500">Tanggal</p>
                        <p className="mt-0.5 font-mono font-semibold text-slate-900">
                          {detailModal.row.date}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                        <p className="text-[11px] text-slate-500">Jenis / Kategori</p>
                        <p className="mt-0.5 font-semibold text-slate-900">
                          {detailModal.row.type === 'pengeluaran' ? 'Pengeluaran' : 'Pemasukan'} ·{' '}
                          {detailModal.row.category}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                        <p className="text-[11px] text-slate-500">Nama / Pihak</p>
                        <p className="mt-0.5 font-semibold text-slate-900">
                          {detailModal.row.nama}{' '}
                          {detailModal.row.kelas ? `(${detailModal.row.kelas})` : ''}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                        <p className="text-[11px] text-slate-500">Nominal</p>
                        <p
                          className={`mt-0.5 font-mono text-base font-bold ${
                            detailModal.row.type === 'pengeluaran'
                              ? 'text-rose-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {formatRupiahClient(detailModal.row.nominalRp)}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:col-span-2">
                        <p className="text-[11px] text-slate-500">Uraian &amp; Sumber Data</p>
                        <p className="mt-0.5 font-medium text-slate-900">{detailModal.row.label}</p>
                        {detailModal.row.note && (
                          <p className="mt-1 text-slate-600">{detailModal.row.note}</p>
                        )}
                        <p className="mt-2 text-[11px] text-slate-500">
                          Sumber: <strong>{detailModal.row.source}</strong> · Status:{' '}
                          <strong>{detailModal.row.status}</strong>
                          {detailModal.row.bsi ? ` · BSI: ${detailModal.row.bsi}` : ''}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                          <p className="text-[10px] text-emerald-800">Pemasukan</p>
                          <p className="mt-0.5 font-mono text-sm font-bold text-emerald-700">
                            {formatRupiahClient(ctx.summary.pemasukanTotalRp)}
                          </p>
                        </div>
                        <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-3">
                          <p className="text-[10px] text-rose-800">Pengeluaran</p>
                          <p className="mt-0.5 font-mono text-sm font-bold text-rose-700">
                            {formatRupiahClient(ctx.summary.pengeluaranTotalRp)}
                          </p>
                        </div>
                        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                          <p className="text-[10px] text-amber-800">Tunggakan SPP</p>
                          <p className="mt-0.5 font-mono text-sm font-bold text-amber-800">
                            {formatRupiahClient(ctx.summary.tunggakanSppRp)}
                          </p>
                        </div>
                        <div className="rounded-lg border border-teal-200 bg-teal-50/70 p-3">
                          <p className="text-[10px] text-teal-800">Saldo BSI (Kol. J)</p>
                          <p className="mt-0.5 font-mono text-sm font-bold text-teal-800">
                            {ctx.summary.saldoTerkiniRp !== null
                              ? formatRupiahClient(ctx.summary.saldoTerkiniRp)
                              : 'Belum Ada'}
                          </p>
                        </div>
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                        <p className="font-semibold text-slate-900">
                          Status: {ctx.summary.statusLabel}
                        </p>
                        <p className="mt-1 text-slate-600">{ctx.summary.statusDescription}</p>
                      </div>

                      {ctx.summary.rekomendasiLangkah.length > 0 && (
                        <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3">
                          <p className="font-semibold text-indigo-950">
                            Langkah yang Sebaiknya Dipertimbangkan:
                          </p>
                          <ul className="mt-1.5 list-decimal space-y-1 pl-4 text-slate-700">
                            {ctx.summary.rekomendasiLangkah.map((s, idx) => (
                              <li key={idx}>{s}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {detailModal.kind === 'saldo' && (
                        <div className="space-y-3 rounded-lg border border-teal-200 bg-teal-50/60 p-3 text-teal-900">
                          <div className="flex items-center gap-2 font-semibold">
                            <Wallet className="h-4 w-4" />
                            <span>Sumber Saldo Terkini (Sel BSI!J2 — Kolom J Baris ke-2)</span>
                          </div>
                          <p className="text-slate-700">
                            {ctx.summary.saldoTerkiniSource === 'live-bsi-col-j'
                              ? `Nilai dibaca langsung dari sel ${ctx.summary.saldoTerkiniCellRef} (${report.bsiSync.saldoTerkiniColJRaw}) pada Google Sheets tab "BSI" baris ke-2.`
                              : ctx.summary.saldoTerkiniSource === 'manual-fallback'
                                ? `Menampilkan nilai referensi Admin (${formatRupiahClient(ctx.summary.saldoTerkiniRp ?? 0)}) karena tab "BSI" belum terhubung ke Google Sheets.`
                                : `File CSV ${activeSourceName} hanya berisi 1 sheet ("Sheet1"), dan sel J2 pada Sheet1 berisi "01100984" (kolom "AKSES MSS", bukan saldo rekening bank). Nominal yang ditampilkan diambil dari Total Saldo Cashless di Sheet1 Kolom AQ (${formatRupiahClient(report.bsiSync.totalSaldoCashlessRp)}). Hubungkan tab "BSI" Google Sheets (sel BSI!J2) atau isi saldo manual di bawah ini.`}
                          </p>
                          {canWrite && ctx.summary.saldoTerkiniSource !== 'live-bsi-col-j' && (
                            <form onSubmit={handleSaveSaldoFallback} className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-3">
                              <input
                                type="text"
                                value={saldoInput}
                                onChange={(e) => setSaldoInput(e.target.value)}
                                placeholder="Nominal saldo (Rp)"
                                className="rounded-md border border-teal-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                              />
                              <input
                                type="text"
                                value={saldoNote}
                                onChange={(e) => setSaldoNote(e.target.value)}
                                placeholder="Catatan referensi"
                                className="rounded-md border border-teal-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                              />
                              <button
                                type="submit"
                                disabled={savingSaldo}
                                className="inline-flex items-center justify-center gap-1 rounded-md bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                              >
                                <Save className="h-3.5 w-3.5" />
                                <span>{savingSaldo ? 'Menyimpan...' : 'Simpan Saldo'}</span>
                              </button>
                            </form>
                          )}
                        </div>
                      )}

                      <div className="overflow-x-auto rounded-lg border border-slate-200">
                        <table className="w-full border-collapse text-left text-[11px]">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                              <th className="px-3 py-2 font-semibold">Tanggal</th>
                              <th className="px-3 py-2 font-semibold">Kategori</th>
                              <th className="px-3 py-2 font-semibold">Nama &amp; Uraian</th>
                              <th className="px-3 py-2 text-right font-semibold">Nominal</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {ctx.detailRows.slice(0, 60).map((r) => (
                              <tr key={r.id}>
                                <td className="px-3 py-2 font-mono tabular-nums text-slate-600">
                                  {r.date}
                                </td>
                                <td className="px-3 py-2 text-slate-700">{r.category}</td>
                                <td className="px-3 py-2">
                                  <span className="font-medium text-slate-900">{r.nama}</span> —{' '}
                                  {r.label}
                                </td>
                                <td
                                  className={`px-3 py-2 text-right font-mono font-semibold tabular-nums ${
                                    r.type === 'pengeluaran' ? 'text-rose-700' : 'text-emerald-700'
                                  }`}
                                >
                                  {formatRupiahClient(r.nominalRp)}
                                </td>
                              </tr>
                            ))}
                            {ctx.detailRows.length === 0 && (
                              <tr>
                                <td colSpan={4} className="px-3 py-6 text-center text-slate-500">
                                  Belum ada baris transaksi untuk rincian ini.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

      {/* Tambah / Edit Transaksi Terbaru Modal (Read-Write Khusus Admin) */}
      {txModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => !savingTx && setTxModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {editingTxId ? 'Edit Transaksi Terbaru' : 'Tambah Transaksi Terbaru'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Mode Read-Write khusus Panel Admin.
                </p>
              </div>
              <button
                type="button"
                disabled={savingTx}
                onClick={() => setTxModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTx} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-medium text-slate-700">Tanggal</label>
                  <input
                    type="date"
                    required
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Jenis</label>
                  <select
                    value={txType}
                    onChange={(e) => {
                      const next = e.target.value as TransaksiType;
                      setTxType(next);
                      setTxCategory(
                        next === 'pengeluaran'
                          ? TRANSAKSI_EXPENSE_CATEGORIES[0]
                          : TRANSAKSI_INCOME_CATEGORIES[0]
                      );
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900 focus:border-teal-700 focus:outline-none"
                  >
                    <option value="pengeluaran">Pengeluaran</option>
                    <option value="pemasukan">Pemasukan</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-medium text-slate-700">Kategori</label>
                  <select
                    value={txCategory}
                    onChange={(e) => setTxCategory(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900 focus:border-teal-700 focus:outline-none"
                  >
                    {(txType === 'pengeluaran'
                      ? TRANSAKSI_EXPENSE_CATEGORIES
                      : TRANSAKSI_INCOME_CATEGORIES
                    ).map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Nominal (Rp)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={txNominal}
                    onChange={(e) => setTxNominal(e.target.value)}
                    placeholder="Contoh: 1500000"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-medium text-slate-700">Nama / Pihak</label>
                  <input
                    type="text"
                    maxLength={120}
                    value={txNama}
                    onChange={(e) => setTxNama(e.target.value)}
                    placeholder="Contoh: PLN Asrama / Nama Santri"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Kelas / BSI (Opsional)</label>
                  <div className="mt-1 flex gap-2">
                    <input
                      type="text"
                      maxLength={60}
                      value={txKelas}
                      onChange={(e) => setTxKelas(e.target.value)}
                      placeholder="Kelas"
                      className="w-1/2 rounded-lg border border-slate-300 px-2.5 py-1.5 text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                    <input
                      type="text"
                      maxLength={40}
                      value={txBsi}
                      onChange={(e) => setTxBsi(e.target.value)}
                      placeholder="No. BSI"
                      className="w-1/2 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700">Uraian Transaksi</label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={txLabel}
                  onChange={(e) => setTxLabel(e.target.value)}
                  placeholder="Contoh: Pembayaran listrik gedung utama"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-medium text-slate-700">Status</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={txStatus}
                    onChange={(e) => setTxStatus(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Catatan (Opsional)</label>
                  <input
                    type="text"
                    maxLength={500}
                    value={txNote}
                    onChange={(e) => setTxNote(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={savingTx}
                  onClick={() => setTxModalOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingTx}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{savingTx ? 'Menyimpan...' : editingTxId ? 'Simpan Perubahan' : 'Tambahkan'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
