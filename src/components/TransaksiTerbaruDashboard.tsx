import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  Compass,
  Eye,
  FileSpreadsheet,
  Filter,
  ImageDown,
  Landmark,
  Lock,
  RotateCcw,
  Search,
  ShieldAlert,
  Wallet,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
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

export function TransaksiTerbaruDashboard({
  report,
  onNotice,
}: TransaksiTerbaruDashboardProps) {
  // Filter states
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransaksiType>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'Transaksi' | 'Sheet1'>('all');
  const [searchText, setSearchText] = useState('');

  // Detail modal & export state (strictly Read-Only from spreadsheet)
  const [detailModal, setDetailModal] = useState<DetailModalState | null>(null);
  const [exportingFormat, setExportingFormat] = useState<'jpeg' | 'xlsx' | null>(null);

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
              <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                <Lock className="h-3 w-3" /> Read-Only Spreadsheet
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Data dibaca langsung dari file spreadsheet (perubahan hanya dari spreadsheet). Klik kartu, kategori, atau baris untuk detail &amp; unduh{' '}
              <strong>JPEG / XLSX</strong>. Filter aktif:{' '}
              <span className="font-semibold text-teal-700">{activeFilterLabel}</span> ({filteredRows.length}{' '}
              baris)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
              onChange={(e) => setSourceFilter(e.target.value as 'all' | 'Transaksi' | 'Sheet1')}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
            >
              <option value="all">Semua Sumber</option>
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
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-teal-200/70 pt-2 text-[11px]">
              <span className="inline-flex items-center gap-1 font-medium text-teal-800">
                <Lock className="h-3 w-3" />
                {summary.saldoTerkiniSource === 'live-bsi-col-j'
                  ? 'Live Read-Only Sheet BSI'
                  : 'Read-Only dari Spreadsheet'}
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
                Belum ada catatan pengeluaran pada filter aktif. Tambahkan catatan pengeluaran langsung di sheet{' '}
                <strong>Transaksi</strong> pada file spreadsheet lalu klik <strong>Refresh Sekarang</strong>.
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

        {/* Read-Only Table: Transaksi Terbaru */}
        <div className="mt-5 overflow-hidden rounded-xl border border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-3">
            <div>
              <h4 className="text-xs font-semibold text-slate-900">
                Daftar &ldquo;Transaksi Terbaru&rdquo; (Read-Only) — {filteredRows.length} baris
              </h4>
              <p className="text-[11px] text-slate-500">
                Klik baris untuk melihat detail &amp; mengunduh JPEG/XLSX. Perubahan data hanya dilakukan langsung di file spreadsheet.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600">
              <Lock className="h-3 w-3" /> Read-Only
            </span>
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
                            row.source === 'Transaksi'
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
                        <button
                          type="button"
                          onClick={() => setDetailModal({ kind: 'row', row })}
                          title="Lihat Detail"
                          className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:border-teal-500 hover:text-teal-700"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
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
                        <div className="rounded-lg border border-teal-200 bg-teal-50/60 p-3 text-teal-900">
                          <div className="flex items-center gap-2 font-semibold">
                            <Wallet className="h-4 w-4" />
                            <span>Sumber Saldo Terkini (Kolom J Sheet &ldquo;BSI&rdquo;)</span>
                          </div>
                          <p className="mt-1 text-slate-700">
                            {ctx.summary.saldoTerkiniSource === 'live-bsi-col-j'
                              ? `Nilai dibaca secara Read-Only langsung dari sel ${ctx.summary.saldoTerkiniCellRef} (${report.bsiSync.saldoTerkiniColJRaw}) pada Google Sheets tab "BSI".`
                              : 'Tab "BSI" belum terhubung ke Google Sheets sehingga saldo Kolom J belum terbaca. Pastikan file spreadsheet terhubung dan perbarui saldo langsung di spreadsheet.'}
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
    </div>
  );
}
