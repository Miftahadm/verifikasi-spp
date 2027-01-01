import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  Compass,
  Edit3,
  Eye,
  FileSpreadsheet,
  Filter,
  ImageDown,
  Landmark,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import {
  exportTransaksiSummaryJpeg,
  exportTransaksiSummaryXlsx,
  computeTransaksiSummary,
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
  token: string;
  report: LaporanTerkiniResponse;
  onReportUpdated: (nextReport: LaporanTerkiniResponse) => void;
  onAuthExpired: () => void;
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

interface TransaksiFormState {
  id: string | null;
  date: string;
  type: TransaksiType;
  category: string;
  nama: string;
  bsi: string;
  kelas: string;
  label: string;
  nominalRp: string;
  status: string;
  note: string;
}

function todayIsoDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function createEmptyForm(type: TransaksiType = 'pengeluaran'): TransaksiFormState {
  return {
    id: null,
    date: todayIsoDate(),
    type,
    category: type === 'pengeluaran' ? TRANSAKSI_EXPENSE_CATEGORIES[0] : TRANSAKSI_INCOME_CATEGORIES[0],
    nama: '',
    bsi: '',
    kelas: '',
    label: '',
    nominalRp: '',
    status: 'Tercatat',
    note: '',
  };
}

export function TransaksiTerbaruDashboard({
  token,
  report,
  onReportUpdated,
  onAuthExpired,
  onNotice,
}: TransaksiTerbaruDashboardProps) {
  // Filter states
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransaksiType>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'Manual' | 'Transaksi' | 'Sheet1'>('all');
  const [searchText, setSearchText] = useState('');

  // Interactive modal / CRUD states
  const [detailModal, setDetailModal] = useState<DetailModalState | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formState, setFormState] = useState<TransaksiFormState>(() => createEmptyForm('pengeluaran'));
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [exportingFormat, setExportingFormat] = useState<'jpeg' | 'xlsx' | null>(null);

  // Optional manual BSI Col J balance reference editor (when live Sheet BSI isn't connected)
  const [saldoModalOpen, setSaldoModalOpen] = useState(false);
  const [saldoDraftAmount, setSaldoDraftAmount] = useState('');
  const [saldoDraftNote, setSaldoDraftNote] = useState('');
  const [savingSaldo, setSavingSaldo] = useState(false);

  const allRows = report.transaksiTerbaru ?? report.recentTransactions;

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
      if (typeFilter !== 'all' && row.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && row.category !== categoryFilter) return false;
      if (sourceFilter !== 'all' && row.source !== sourceFilter) return false;
      if (q) {
        const hay = `${row.date} ${row.nama} ${row.bsi} ${row.kelas} ${row.label} ${row.category} ${row.status} ${row.note ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allRows, dateFrom, dateTo, typeFilter, categoryFilter, sourceFilter, searchText]);

  const activeFilterLabel = useMemo(() => {
    const parts: string[] = [];
    if (dateFrom && dateTo) parts.push(`${dateFrom} s.d. ${dateTo}`);
    else if (dateFrom) parts.push(`Mulai ${dateFrom}`);
    else if (dateTo) parts.push(`s.d. ${dateTo}`);
    if (typeFilter !== 'all') parts.push(typeFilter === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran');
    if (categoryFilter !== 'all') parts.push(`Kategori: ${categoryFilter}`);
    if (sourceFilter !== 'all') parts.push(`Sumber: ${sourceFilter}`);
    if (searchText.trim()) parts.push(`Cari: "${searchText.trim()}"`);
    return parts.length > 0 ? parts.join(' · ') : 'Keseluruhan Data';
  }, [dateFrom, dateTo, typeFilter, categoryFilter, sourceFilter, searchText]);

  const summary = useMemo(
    () => computeTransaksiSummary(filteredRows, report, activeFilterLabel),
    [filteredRows, report, activeFilterLabel]
  );

  const hasActiveFilter =
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    typeFilter !== 'all' ||
    categoryFilter !== 'all' ||
    sourceFilter !== 'all' ||
    Boolean(searchText.trim());

  function resetFilters() {
    setDateFrom('');
    setDateTo('');
    setTypeFilter('all');
    setCategoryFilter('all');
    setSourceFilter('all');
    setSearchText('');
  }

  function openCreateForm(presetType: TransaksiType = 'pengeluaran') {
    setFormError(null);
    setFormState(createEmptyForm(presetType));
    setFormOpen(true);
  }

  function openEditForm(row: LaporanTransaksiRow) {
    if (!row.editable) return;
    setFormError(null);
    setFormState({
      id: row.id,
      date: /^\d{4}-\d{2}-\d{2}$/.test(row.date) ? row.date : todayIsoDate(),
      type: row.type,
      category: row.category || TRANSAKSI_EXPENSE_CATEGORIES[0],
      nama: row.nama === '-' ? '' : row.nama,
      bsi: row.bsi,
      kelas: row.kelas,
      label: row.label,
      nominalRp: String(row.nominalRp),
      status: row.status || 'Tercatat',
      note: row.note ?? '',
    });
    setDetailModal(null);
    setFormOpen(true);
  }

  async function handleSaveForm(e: FormEvent) {
    e.preventDefault();
    setSavingForm(true);
    setFormError(null);
    try {
      const payload = {
        date: formState.date,
        type: formState.type,
        category: formState.category,
        nama: formState.nama,
        bsi: formState.bsi,
        kelas: formState.kelas,
        label: formState.label,
        nominalRp: Number(formState.nominalRp.replace(/[^0-9]/g, '')),
        status: formState.status,
        note: formState.note,
      };
      const isEdit = Boolean(formState.id);
      const url = isEdit
        ? `/api/admin/laporan-terkini/transaksi/${encodeURIComponent(formState.id!)}`
        : '/api/admin/laporan-terkini/transaksi';

      const res = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (res.status === 401) {
        onAuthExpired();
        return;
      }

      const data = (await res.json()) as { report?: LaporanTerkiniResponse; error?: string };
      if (!res.ok || !data.report) {
        setFormError(data.error || 'Gagal menyimpan data transaksi.');
        return;
      }

      onReportUpdated(data.report);
      setFormOpen(false);
      onNotice?.({
        type: 'success',
        text: isEdit
          ? 'Data transaksi terbaru berhasil diperbarui.'
          : 'Data transaksi terbaru berhasil ditambahkan.',
      });
    } catch {
      setFormError('Kesalahan jaringan saat menyimpan transaksi.');
    } finally {
      setSavingForm(false);
    }
  }

  async function handleDeleteRow(id: string) {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/admin/laporan-terkini/transaksi/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as { report?: LaporanTerkiniResponse; error?: string };
      if (!res.ok || !data.report) {
        onNotice?.({ type: 'error', text: data.error || 'Gagal menghapus transaksi.' });
        return;
      }
      onReportUpdated(data.report);
      setConfirmDeleteId(null);
      if (detailModal?.kind === 'row' && detailModal.row.id === id) {
        setDetailModal(null);
      }
      onNotice?.({ type: 'success', text: 'Data transaksi berhasil dihapus.' });
    } catch {
      onNotice?.({ type: 'error', text: 'Kesalahan jaringan saat menghapus transaksi.' });
    } finally {
      setDeletingId(null);
    }
  }

  function openSaldoFallbackEditor() {
    setSaldoDraftAmount(
      report.manualSaldoColJFallback ? String(report.manualSaldoColJFallback.amountRp) : ''
    );
    setSaldoDraftNote(report.manualSaldoColJFallback?.note ?? '');
    setSaldoModalOpen(true);
  }

  async function handleSaveSaldoFallback(e: FormEvent) {
    e.preventDefault();
    setSavingSaldo(true);
    try {
      const res = await fetch('/api/admin/laporan-terkini/saldo-bsi', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amountRp: saldoDraftAmount.trim() === '' ? null : saldoDraftAmount.trim(),
          note: saldoDraftNote.trim(),
        }),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as { report?: LaporanTerkiniResponse; error?: string };
      if (!res.ok || !data.report) {
        onNotice?.({ type: 'error', text: data.error || 'Gagal menyimpan referensi saldo.' });
        return;
      }
      onReportUpdated(data.report);
      setSaldoModalOpen(false);
      onNotice?.({ type: 'success', text: 'Referensi Saldo Terkini BSI (Kolom J) diperbarui.' });
    } catch {
      onNotice?.({ type: 'error', text: 'Kesalahan jaringan saat menyimpan referensi saldo.' });
    } finally {
      setSavingSaldo(false);
    }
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
          badge: 'bg-rose-100 text-rose-800 border-rose-200',
        }
      : summary.statusCode === 'surplus-waspada'
        ? {
            card: 'border-amber-200 bg-amber-50/70 hover:border-amber-400',
            text: 'text-amber-700',
            badge: 'bg-amber-100 text-amber-800 border-amber-200',
          }
        : summary.statusCode === 'surplus-sehat'
          ? {
              card: 'border-emerald-200 bg-emerald-50/70 hover:border-emerald-400',
              text: 'text-emerald-700',
              badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
            }
          : {
              card: 'border-slate-200 bg-slate-50/70 hover:border-slate-400',
              text: 'text-slate-800',
              badge: 'bg-slate-100 text-slate-700 border-slate-200',
            };

  const categoryChoices =
    formState.type === 'pengeluaran' ? TRANSAKSI_EXPENSE_CATEGORIES : TRANSAKSI_INCOME_CATEGORIES;

  return (
    <div className="space-y-4">
      {/* Main Dashboard Wrapper */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 lg:flex-row lg:items-center">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Dashboard &amp; CRUD Rangkuman &ldquo;Transaksi Terbaru&rdquo;
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Klik kartu ringkasan, kategori pengeluaran, atau baris transaksi untuk melihat info detail dan mengunduh{' '}
              <strong>JPEG / XLSX</strong>. Filter aktif:{' '}
              <span className="font-semibold text-teal-700">{activeFilterLabel}</span> ({filteredRows.length}{' '}
              baris)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openCreateForm('pengeluaran')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Transaksi</span>
            </button>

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
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-semibold text-slate-500 uppercase">Jenis</label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | TransaksiType)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
            >
              <option value="all">Semua (Masuk &amp; Keluar)</option>
              <option value="pemasukan">Pemasukan Saja</option>
              <option value="pengeluaran">Pengeluaran Saja</option>
            </select>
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
                setSourceFilter(e.target.value as 'all' | 'Manual' | 'Transaksi' | 'Sheet1')
              }
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
            >
              <option value="all">Semua Sumber</option>
              <option value="Manual">Manual CRUD</option>
              <option value="Transaksi">Sheet Transaksi</option>
              <option value="Sheet1">Sheet1 (SPP)</option>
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
          {/* Card 1: Pemasukan */}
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
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-emerald-800/80">
              <span>{summary.pemasukanCount} transaksi masuk</span>
              <span className="inline-flex items-center gap-1 font-semibold underline-offset-2 group-hover:underline">
                <Eye className="h-3 w-3" /> Detail
              </span>
            </div>
          </button>

          {/* Card 2: Pengeluaran */}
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
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-rose-800/80">
              <span>
                {summary.pengeluaranCount} keluar · {summary.pengeluaranByCategory.length} kategori
              </span>
              <span className="inline-flex items-center gap-1 font-semibold underline-offset-2 group-hover:underline">
                <Eye className="h-3 w-3" /> Detail
              </span>
            </div>
          </button>

          {/* Card 3: Status Keuangan */}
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
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-600">
              <span className="font-mono tabular-nums">
                Kas bersih: {formatRupiahClient(summary.netCashflowRp)}
              </span>
              <span className="inline-flex items-center gap-1 font-semibold underline-offset-2 group-hover:underline">
                <Eye className="h-3 w-3" /> Detail
              </span>
            </div>
          </button>

          {/* Card 4: Tunggakan SPP */}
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

          {/* Card 5: Saldo Terkini Kolom J Sheet BSI */}
          <div className="group flex flex-col justify-between rounded-xl border border-teal-200 bg-teal-50/50 p-4 transition hover:border-teal-400 hover:bg-teal-50">
            <button
              type="button"
              onClick={() => setDetailModal({ kind: 'saldo' })}
              className="text-left"
            >
              <div className="flex items-center justify-between text-xs font-medium text-teal-900">
                <span>Saldo Terkini (BSI Kolom J)</span>
                <Landmark className="h-4 w-4 text-teal-700" />
              </div>
              <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-teal-800">
                {summary.saldoTerkiniRp !== null
                  ? formatRupiahClient(summary.saldoTerkiniRp)
                  : 'Menunggu Sheet BSI'}
              </p>
              <p className="mt-1 text-[11px] text-teal-900/80">
                {summary.saldoTerkiniCellRef
                  ? `${summary.saldoTerkiniCellRef} · ${summary.saldoTerkiniLabel}`
                  : summary.saldoTerkiniLabel}
              </p>
            </button>
            <div className="mt-2 flex items-center justify-between border-t border-teal-200/70 pt-2 text-[11px]">
              {summary.saldoTerkiniSource !== 'live-bsi-col-j' ? (
                <button
                  type="button"
                  onClick={openSaldoFallbackEditor}
                  className="font-semibold text-teal-800 hover:underline"
                >
                  {summary.saldoTerkiniSource === 'manual-fallback'
                    ? 'Ubah Referensi Manual'
                    : '+ Set Referensi Saldo'}
                </button>
              ) : (
                <span className="font-medium text-emerald-700">Live dari Sheet BSI</span>
              )}
              <button
                type="button"
                onClick={() => setDetailModal({ kind: 'saldo' })}
                className="inline-flex items-center gap-1 font-semibold text-teal-800 hover:underline"
              >
                <Eye className="h-3 w-3" /> Detail
              </button>
            </div>
          </div>

          {/* Card 6: Rekomendasi Langkah */}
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
              {summary.rekomendasiLangkah[0] ?? 'Tambahkan transaksi untuk rekomendasi otomatis.'}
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
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Filter className="h-4 w-4 text-rose-700" />
                <h4 className="text-xs font-semibold text-slate-900">
                  Kategorisasi Pengeluaran (Tertinggi ke Terendah)
                </h4>
              </div>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-rose-700">
                {formatRupiahClient(summary.pengeluaranTotalRp)}
              </span>
            </div>

            {summary.pengeluaranByCategory.length === 0 ? (
              <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-white p-5 text-center text-xs text-slate-500">
                Belum ada catatan pengeluaran pada filter aktif. Klik{' '}
                <button
                  type="button"
                  onClick={() => openCreateForm('pengeluaran')}
                  className="font-semibold text-teal-700 hover:underline"
                >
                  + Tambah Transaksi
                </button>{' '}
                untuk memasukkan pos biaya operasional.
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

        {/* CRUD Table: Transaksi Terbaru */}
        <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-3">
            <div>
              <h4 className="text-xs font-semibold text-slate-900">
                Daftar &ldquo;Transaksi Terbaru&rdquo; (CRUD) — {filteredRows.length} baris
              </h4>
              <p className="text-[11px] text-slate-500">
                Klik baris untuk detail &amp; unduh JPEG/XLSX. Data <strong>Manual</strong> dapat diubah atau dihapus langsung.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openCreateForm('pemasukan')}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <Plus className="h-3 w-3" /> Pemasukan
              </button>
              <button
                type="button"
                onClick={() => openCreateForm('pengeluaran')}
                className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-100"
              >
                <Plus className="h-3 w-3" /> Pengeluaran
              </button>
            </div>
          </div>

          <div className="max-h-[420px] overflow-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Tanggal</th>
                  <th className="px-3 py-2.5 font-semibold">Jenis &amp; Kategori</th>
                  <th className="px-4 py-2.5 font-semibold">Nama &amp; Uraian</th>
                  <th className="px-3 py-2.5 font-semibold">Sumber</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Nominal</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Aksi</th>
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
                            row.source === 'Manual'
                              ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                              : row.source === 'Transaksi'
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
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailModal({ kind: 'row', row })}
                            title="Lihat Detail"
                            className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:border-teal-500 hover:text-teal-700"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {row.editable && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditForm(row)}
                                title="Edit Transaksi"
                                className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:border-indigo-500 hover:text-indigo-700"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              {confirmDeleteId === row.id ? (
                                <button
                                  type="button"
                                  disabled={deletingId === row.id}
                                  onClick={() => void handleDeleteRow(row.id)}
                                  className="rounded bg-rose-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                                >
                                  {deletingId === row.id ? '...' : 'Yakin'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(row.id)}
                                  title="Hapus Transaksi"
                                  className="rounded border border-slate-200 bg-white p-1 text-rose-600 hover:border-rose-400 hover:bg-rose-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </>
                          )}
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
        </div>
      </div>

      {/* Detail Info Modal (Downloadable JPEG / XLSX) */}
      {detailModal && (() => {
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
                    Filter: {ctx.summary.filterLabel} · {ctx.detailRows.length} transaksi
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
                        {detailModal.row.nama} {detailModal.row.kelas ? `(${detailModal.row.kelas})` : ''}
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
                      <p className="text-[11px] text-slate-500">Uraian &amp; Catatan</p>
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
                    {detailModal.row.editable && (
                      <div className="flex items-center gap-2 sm:col-span-2">
                        <button
                          type="button"
                          onClick={() => openEditForm(detailModal.row)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                        >
                          <Edit3 className="h-3.5 w-3.5" /> Edit Transaksi
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === detailModal.row.id}
                          onClick={() => void handleDeleteRow(detailModal.row.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Hapus
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Mini summary strip inside modal */}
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
                      <div className="rounded-lg border border-teal-200 bg-teal-50/60 p-3 text-teal-900">
                        <div className="flex items-center gap-2 font-semibold">
                          <Wallet className="h-4 w-4" />
                          <span>Sumber Saldo Terkini (Kolom J Sheet &ldquo;BSI&rdquo;)</span>
                        </div>
                        <p className="mt-1 text-slate-700">
                          {ctx.summary.saldoTerkiniSource === 'live-bsi-col-j'
                            ? `Nilai diambil langsung dari sel ${ctx.summary.saldoTerkiniCellRef} (${report.bsiSync.saldoTerkiniColJRaw}) pada Google Sheets tab "BSI".`
                            : ctx.summary.saldoTerkiniSource === 'manual-fallback'
                              ? `Menggunakan referensi manual: ${formatRupiahClient(ctx.summary.saldoTerkiniRp ?? 0)} — ${ctx.summary.saldoTerkiniLabel}. Saat tab "BSI" Google Sheets terhubung, nilai Kolom J akan otomatis menggantikannya.`
                              : 'Tab "BSI" belum terhubung ke Google Sheets sehingga saldo Kolom J belum terbaca otomatis. Anda dapat mengisi referensi manual sementara lewat tombol "+ Set Referensi Saldo".'}
                        </p>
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

      {/* Create / Edit Manual Transaksi Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-semibold text-slate-900">
                {formState.id ? 'Edit Transaksi Terbaru' : 'Tambah Transaksi Terbaru'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="mt-4 space-y-3 text-xs">
              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700">Tanggal</label>
                  <input
                    type="date"
                    required
                    value={formState.date}
                    onChange={(e) => setFormState((prev) => ({ ...prev, date: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Jenis Arus Kas</label>
                  <select
                    value={formState.type}
                    onChange={(e) => {
                      const nextType = e.target.value as TransaksiType;
                      setFormState((prev) => ({
                        ...prev,
                        type: nextType,
                        category:
                          nextType === 'pengeluaran'
                            ? TRANSAKSI_EXPENSE_CATEGORIES[0]
                            : TRANSAKSI_INCOME_CATEGORIES[0],
                      }));
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 focus:border-teal-700 focus:outline-none"
                  >
                    <option value="pengeluaran">Pengeluaran (Operasional)</option>
                    <option value="pemasukan">Pemasukan</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700">Kategori</label>
                  <select
                    value={formState.category}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, category: e.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 focus:border-teal-700 focus:outline-none"
                  >
                    {categoryChoices.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Nominal (Rp)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    placeholder="Contoh: 1500000"
                    value={formState.nominalRp}
                    onChange={(e) =>
                      setFormState((prev) => ({
                        ...prev,
                        nominalRp: e.target.value.replace(/[^0-9]/g, ''),
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700">Uraian / Keterangan</label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Pembayaran listrik gedung utama Desember"
                  value={formState.label}
                  onChange={(e) => setFormState((prev) => ({ ...prev, label: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700">Nama / Pihak</label>
                  <input
                    type="text"
                    placeholder="Opsional (santri / vendor)"
                    value={formState.nama}
                    onChange={(e) => setFormState((prev) => ({ ...prev, nama: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 focus:border-teal-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">BSI / Referensi</label>
                  <input
                    type="text"
                    placeholder="Opsional"
                    value={formState.bsi}
                    onChange={(e) => setFormState((prev) => ({ ...prev, bsi: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700">Catatan Tambahan</label>
                <textarea
                  rows={2}
                  placeholder="Detail bukti transfer, nomor kwitansi, dll."
                  value={formState.note}
                  onChange={(e) => setFormState((prev) => ({ ...prev, note: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-1.5 font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{savingForm ? 'Menyimpan...' : 'Simpan'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Optional Manual Saldo Kolom J BSI Modal */}
      {saldoModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Referensi Saldo Terkini (Kolom J BSI)
              </h3>
              <button
                type="button"
                onClick={() => setSaldoModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSaldoFallback} className="mt-4 space-y-3 text-xs">
              <p className="text-[11px] leading-relaxed text-slate-500">
                Sementara tab &ldquo;BSI&rdquo; Google Sheets belum terhubung ke server, Anda dapat memasukkan angka saldo terbaru dari kolom J untuk analisis likuiditas. Kosongkan untuk menghapus referensi manual.
              </p>
              <div>
                <label className="block font-medium text-slate-700">Nominal Saldo (Rp)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Contoh: 125000000"
                  value={saldoDraftAmount}
                  onChange={(e) => setSaldoDraftAmount(e.target.value.replace(/[^0-9-]/g, ''))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono focus:border-teal-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700">Catatan Sumber</label>
                <input
                  type="text"
                  placeholder="Contoh: Rekonsiliasi rekening BSI Kolom J tgl 31 Des"
                  value={saldoDraftNote}
                  onChange={(e) => setSaldoDraftNote(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 focus:border-teal-700 focus:outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setSaldoModalOpen(false)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-1.5 font-medium text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingSaldo}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-1.5 font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{savingSaldo ? 'Menyimpan...' : 'Simpan Saldo'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
