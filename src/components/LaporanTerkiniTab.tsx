import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  Database,
  Download,
  Eye,
  FileBarChart2,
  Landmark,
  Printer,
  RefreshCw,
  Search,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LaporanSheetStatus, LaporanTerkiniResponse } from '../types/adm.ts';
import { SppStatusModal } from './SppStatusModals.tsx';
import { TransaksiTerbaruDashboard } from './TransaksiTerbaruDashboard.tsx';

interface LaporanTerkiniTabProps {
  token: string;
  refreshSignal: number;
  onAuthExpired: () => void;
  onNotice?: (notice: { type: 'success' | 'error'; text: string }) => void;
}

type DetailSection = 'kelas' | 'transaksi' | 'bsi' | 'tunggakan';

function formatRupiah(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '-';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  // Mitigate spreadsheet formula injection when exporting CSV
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function sheetStatusBadge(sheet: LaporanSheetStatus): {
  label: string;
  className: string;
} {
  if (sheet.mode === 'google-sheets') {
    return {
      label: 'Live Google Sheets',
      className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    };
  }
  if (sheet.mode === 'csv-seed') {
    return {
      label: 'CSV Lokal Aktif',
      className: 'border-teal-200 bg-teal-50 text-teal-800',
    };
  }
  return {
    label: 'Turunan Sheet1',
    className: 'border-amber-200 bg-amber-50 text-amber-800',
  };
}

export function LaporanTerkiniTab({
  token,
  refreshSignal,
  onAuthExpired,
  onNotice,
}: LaporanTerkiniTabProps) {
  const [report, setReport] = useState<LaporanTerkiniResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [detailSection, setDetailSection] = useState<DetailSection>('kelas');
  const [filterQuery, setFilterQuery] = useState('');
  const [activeSppModal, setActiveSppModal] = useState<'tunggakan' | 'kelebihan' | null>(null);

  const fetchReport = useCallback(
    async (forceRefresh = false, silent = false) => {
      if (forceRefresh) {
        setRefreshing(true);
      } else if (!silent) {
        setLoading(true);
      }
      setErrorText(null);

      try {
        const url = forceRefresh
          ? '/api/admin/laporan-terkini?refresh=1'
          : '/api/admin/laporan-terkini';
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          onAuthExpired();
          return;
        }
        const data = (await res.json()) as LaporanTerkiniResponse & { error?: string };
        if (!res.ok) {
          const msg = data.error || 'Gagal memuat Laporan Terkini.';
          setErrorText(msg);
          if (forceRefresh && onNotice) {
            onNotice({ type: 'error', text: msg });
          }
          return;
        }
        setReport(data);
        if (forceRefresh && onNotice) {
          onNotice({
            type: 'success',
            text: `Laporan Terkini diperbarui (${data.summary.totalStudents} data santri).`,
          });
        }
      } catch {
        const msg = 'Gagal menghubungi server untuk memperbarui Laporan Terkini.';
        setErrorText(msg);
        if (forceRefresh && onNotice) {
          onNotice({ type: 'error', text: msg });
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token, onAuthExpired, onNotice]
  );

  // Initial load & refresh when parent signals data change (payment/HER edit or Sync Data)
  useEffect(() => {
    void fetchReport(false, report !== null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSignal, token]);

  // Automatic real-time polling every 30 seconds when enabled
  useEffect(() => {
    if (!autoRefresh) return;
    const interval = window.setInterval(() => {
      void fetchReport(false, true);
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [autoRefresh, fetchReport]);

  const normalizedQuery = filterQuery.trim().toLowerCase();

  const filteredClasses = useMemo(() => {
    if (!report) return [];
    if (!normalizedQuery) return report.classBreakdown;
    return report.classBreakdown.filter((cls) =>
      cls.kelas.toLowerCase().includes(normalizedQuery)
    );
  }, [report, normalizedQuery]);

  const filteredTransactions = useMemo(() => {
    if (!report) return [];
    if (!normalizedQuery) return report.recentTransactions;
    return report.recentTransactions.filter((tx) =>
      `${tx.nama} ${tx.bsi} ${tx.kelas} ${tx.label} ${tx.date} ${tx.status}`
        .toLowerCase()
        .includes(normalizedQuery)
    );
  }, [report, normalizedQuery]);

  const filteredTunggakan = useMemo(() => {
    if (!report) return [];
    if (!normalizedQuery) return report.topTunggakan;
    return report.topTunggakan.filter((item) =>
      `${item.nama} ${item.bsi} ${item.rekBsiva} ${item.kelas}`
        .toLowerCase()
        .includes(normalizedQuery)
    );
  }, [report, normalizedQuery]);

  const maxTrendCount = useMemo(() => {
    if (!report || report.dailySync.dailyTrend.length === 0) return 1;
    return Math.max(1, ...report.dailySync.dailyTrend.map((d) => d.count));
  }, [report]);

  function handleExportCsv() {
    if (!report) return;
    const lines: Array<Array<string | number>> = [
      ['Laporan Terkini Keuangan & Sinkronisasi SPP'],
      ['Diperbarui', formatDateTime(report.generatedAt)],
      ['Sumber Data Aktif', report.activeSeedName],
      [],
      ['Ringkasan Utama', 'Nilai'],
      ['Total Santri', report.summary.totalStudents],
      ['Total Akumulasi SPP (Rp)', report.summary.totalAkumulasiSppRp],
      ['Total Tunggakan Berjalan (Rp)', report.summary.totalTunggakanRp],
      ['Total Kelebihan Bayar (Rp)', report.summary.totalKelebihanBayarRp],
      ['Saldo Tunggakan Bersih (Rp)', report.summary.netTunggakanRp],
      ['Total HER Kelas (Rp)', report.summary.totalHerKelasRp],
      ['Total Saldo Cashless (Rp)', report.summary.totalSaldoCashlessRp],
      ['Santri Lunas s.d. Januari+', report.summary.lunasJanPlusCount],
      ['Santri Menunggak', report.summary.santriNunggakCount],
      ['Santri Beasiswa (Yatim/Lillah)', report.summary.beasiswaCount],
      [],
      [
        'Kelas',
        'Total Santri',
        'Lunas Jan+',
        'Menunggak',
        'Lebih Bayar',
        'Beasiswa',
        'Total Tunggakan (Rp)',
        'Total Kelebihan (Rp)',
        'Akumulasi SPP (Rp)',
        'Saldo Cashless (Rp)',
      ],
      ...report.classBreakdown.map((cls) => [
        cls.kelas,
        String(cls.totalSantri),
        String(cls.lunasJanPlus),
        String(cls.nunggakCount),
        String(cls.lebihBayarCount),
        String(cls.beasiswaCount),
        String(cls.totalNunggakRp),
        String(cls.totalKelebihanRp),
        String(cls.totalAkumulasiRp),
        String(cls.totalSaldoCashlessRp),
      ]),
      [],
      ['Transaksi / Aktivitas Terkini'],
      ['Tanggal', 'Sumber', 'BSI', 'Nama Santri', 'Kelas', 'Keterangan', 'Nominal (Rp)', 'Status'],
      ...report.recentTransactions.map((tx) => [
        tx.date,
        tx.source,
        tx.bsi,
        tx.nama,
        tx.kelas,
        tx.label,
        String(tx.nominalRp),
        tx.status,
      ]),
    ];

    const csv = lines.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `laporan-terkini-spp-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotice?.({ type: 'success', text: 'Laporan Terkini berhasil diunduh dalam format CSV.' });
  }

  if (loading && !report) {
    return (
      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
        <RefreshCw className="mx-auto mb-2 h-5 w-5 animate-spin text-teal-700" />
        Memuat rangkuman keuangan & sinkronisasi SPP terkini...
      </section>
    );
  }

  if (errorText && !report) {
    return (
      <section className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-6 text-xs text-rose-800">
        <p className="font-semibold">{errorText}</p>
        <button
          type="button"
          onClick={() => void fetchReport(true)}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 font-semibold text-white hover:bg-rose-800"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Coba Lagi</span>
        </button>
      </section>
    );
  }

  if (!report) return null;

  const { summary, dailySync, bsiSync } = report;

  return (
    <section className="mt-6 space-y-5">
      {/* Header & Realtime Controls */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <FileBarChart2 className="h-5 w-5 text-teal-700" />
            <h2 className="text-base font-semibold text-slate-900">
              Laporan Keuangan &amp; Sinkronisasi SPP Terkini
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {autoRefresh ? 'Read-Write Admin · Auto 30 dtk' : 'Read-Write Admin · Manual'}
            </span>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3" />
              Diperbarui: <strong className="font-mono text-slate-700">{formatDateTime(report.generatedAt)}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Sumber aktif: <strong className="font-mono text-slate-700">{report.activeSeedName}</strong>
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRefresh((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              autoRefresh
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
            }`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${autoRefresh ? 'text-emerald-700' : 'text-slate-400'}`} />
            <span>Auto: {autoRefresh ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={() => void fetchReport(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Menyegarkan...' : 'Refresh Sekarang'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-teal-600 hover:text-teal-700"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Unduh CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-teal-600 hover:text-teal-700"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Cetak</span>
          </button>
        </div>
      </div>

      {/* Multi-Sheet Sync Status (Sheet1, Transaksi, BSI) */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {report.sheets.map((sheet) => {
          const badge = sheetStatusBadge(sheet);
          return (
            <div
              key={sheet.name}
              className="rounded-xl border border-slate-200 bg-white p-4 transition hover:border-teal-300"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Database className="h-4 w-4 text-teal-700" />
                  <h3 className="text-xs font-semibold text-slate-900">Sheet &ldquo;{sheet.name}&rdquo;</h3>
                </div>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                >
                  {badge.label}
                </span>
              </div>
              <p className="mt-2 font-mono text-lg font-semibold tabular-nums text-slate-900">
                {sheet.rowCount.toLocaleString('id-ID')}{' '}
                <span className="font-sans text-[11px] font-normal text-slate-500">baris data</span>
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{sheet.note}</p>
            </div>
          );
        })}
      </div>

      {/* Dashboard Rangkuman "Transaksi Terbaru" (Read-Write Khusus Admin) */}
      <TransaksiTerbaruDashboard
        report={report}
        token={token}
        onAuthExpired={onAuthExpired}
        onReportUpdated={() => void fetchReport(false)}
        onNotice={onNotice}
      />

      {/* Financial KPI Strip */}
      {(() => {
        const totalDiv = Math.max(1, summary.totalStudents);
        const pctMenunggak = (summary.santriNunggakCount / totalDiv) * 100;
        const pctLunas = (summary.santriSaldoNolCount / totalDiv) * 100;
        const pctSelanjutnya = (summary.santriLebihBayarCount / totalDiv) * 100;
        const totalTunggakanItems =
          report.allTunggakan && report.allTunggakan.length > 0
            ? report.allTunggakan
            : report.topTunggakan;
        const totalKelebihanItems = report.allKelebihan ?? [];

        return (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Total Akumulasi SPP</span>
                  <Banknote className="h-4 w-4 text-emerald-700" />
                </div>
                <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-emerald-700">
                  {formatRupiah(summary.totalAkumulasiSppRp)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Dari {summary.totalStudents} santri terdaftar ({summary.beasiswaCount} Yatim/Lillah)
                </p>
              </div>

              {/* Clickable CRUD: Total Tunggakan Berjalan */}
              <button
                type="button"
                onClick={() => setActiveSppModal('tunggakan')}
                className="group rounded-xl border border-rose-200 bg-rose-50/40 p-4 text-left transition hover:border-rose-400 hover:bg-rose-50"
              >
                <div className="flex items-center justify-between text-xs font-medium text-rose-800">
                  <span>Total Tunggakan Berjalan</span>
                  <AlertTriangle className="h-4 w-4 text-rose-600" />
                </div>
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <p className="font-mono text-xl font-bold tabular-nums text-rose-700">
                    {formatRupiah(summary.totalTunggakanRp)}
                  </p>
                  <span className="rounded-md border border-rose-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-rose-700">
                    {pctMenunggak.toFixed(1)}%
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-600">
                  <span>{summary.santriNunggakCount} santri</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-emerald-700">
                    Rasio Lunas SPP: {pctLunas.toFixed(1)}%
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-teal-700">
                    Sinkron Jan+: {summary.syncRateJanPlusPercent.toFixed(1)}%
                  </span>
                </div>
                <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 group-hover:underline">
                  <Eye className="h-3.5 w-3.5" /> Lihat daftar, reminder WA &amp; unduh JPEG/XLSX
                </p>
              </button>

              {/* Clickable CRUD: Kelebihan Bayar (Deposit) */}
              <button
                type="button"
                onClick={() => setActiveSppModal('kelebihan')}
                className="group rounded-xl border border-teal-200 bg-teal-50/40 p-4 text-left transition hover:border-teal-400 hover:bg-teal-50"
              >
                <div className="flex items-center justify-between text-xs font-medium text-teal-900">
                  <span>Kelebihan Bayar (Deposit)</span>
                  <ArrowUpRight className="h-4 w-4 text-teal-700" />
                </div>
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <p className="font-mono text-xl font-bold tabular-nums text-teal-700">
                    {formatRupiah(summary.totalKelebihanBayarRp)}
                  </p>
                  <span className="rounded-md border border-teal-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-teal-700">
                    {pctSelanjutnya.toFixed(1)}%
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-600">
                  {summary.santriLebihBayarCount} santri sudah bayar SPP bulan berikutnya
                </p>
                <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-teal-800 group-hover:underline">
                  <Eye className="h-3.5 w-3.5" /> Lihat daftar, laporan WA &amp; unduh JPEG/XLSX
                </p>
              </button>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Total Saldo Cashless</span>
                  <Wallet className="h-4 w-4 text-indigo-600" />
                </div>
                <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-indigo-700">
                  {formatRupiah(summary.totalSaldoCashlessRp)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Akun SiCashless aktif: {bsiSync.totalWithSiCashless}/{summary.totalStudents}
                </p>
              </div>

              {/* Replaced Total HER Kelas -> Persentase SPP & Jumlah */}
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-semibold text-slate-800">Persentase SPP &amp; Jumlah</span>
                  <Landmark className="h-4 w-4 text-amber-600" />
                </div>

                {/* Mini stacked distribution bar */}
                <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="bg-rose-500"
                    style={{ width: `${Math.min(100, pctMenunggak)}%` }}
                    title={`Menunggak ${pctMenunggak.toFixed(1)}%`}
                  />
                  <div
                    className="bg-emerald-500"
                    style={{ width: `${Math.min(100, pctLunas)}%` }}
                    title={`Lunas ${pctLunas.toFixed(1)}%`}
                  />
                  <div
                    className="bg-teal-600"
                    style={{ width: `${Math.min(100, pctSelanjutnya)}%` }}
                    title={`Terbayar Selanjutnya ${pctSelanjutnya.toFixed(1)}%`}
                  />
                </div>

                <ul className="mt-3 space-y-1.5 text-[11px]">
                  <li className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveSppModal('tunggakan')}
                      className="inline-flex items-center gap-1.5 font-medium text-rose-700 hover:underline"
                    >
                      <span className="h-2 w-2 rounded-full bg-rose-500" />
                      Menunggak:
                    </button>
                    <span className="font-mono font-semibold tabular-nums text-rose-700">
                      {pctMenunggak.toFixed(1)}% ({summary.santriNunggakCount} santri)
                    </span>
                  </li>
                  <li className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      Lunas:
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-emerald-700">
                      {pctLunas.toFixed(1)}% ({summary.santriSaldoNolCount} santri)
                    </span>
                  </li>
                  <li className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveSppModal('kelebihan')}
                      className="inline-flex items-center gap-1.5 font-medium text-teal-700 hover:underline"
                    >
                      <span className="h-2 w-2 rounded-full bg-teal-600" />
                      Terbayar Selanjutnya:
                    </button>
                    <span className="font-mono font-semibold tabular-nums text-teal-700">
                      {pctSelanjutnya.toFixed(1)}% ({summary.santriLebihBayarCount} santri)
                    </span>
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Rasio Sinkron SPP (Jan+)</span>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                </div>
                <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-emerald-700">
                  {summary.syncRateJanPlusPercent.toFixed(1)}%
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {summary.lunasJanPlusCount}/{summary.totalStudents} lunas s.d. Jan (saldo 0:{' '}
                  {summary.santriSaldoNolCount})
                </p>
              </div>
            </div>

            {activeSppModal === 'tunggakan' && (
              <SppStatusModal
                mode="tunggakan"
                items={totalTunggakanItems.map((i) => ({
                  bsi: i.bsi,
                  rekBsiva: i.rekBsiva,
                  nama: i.nama,
                  kelas: i.kelas,
                  sppNominal: i.sppNominal,
                  bulanCount: i.nunggakBulanCount,
                  amountRp: i.jumlahNunggakRp,
                  sppSudahDibayarkanKet: i.sppSudahDibayarkanKet,
                  wa: i.wa,
                }))}
                summary={summary}
                onClose={() => setActiveSppModal(null)}
                onNotice={onNotice}
              />
            )}

            {activeSppModal === 'kelebihan' && (
              <SppStatusModal
                mode="kelebihan"
                items={totalKelebihanItems.map((i) => ({
                  bsi: i.bsi,
                  rekBsiva: i.rekBsiva,
                  nama: i.nama,
                  kelas: i.kelas,
                  sppNominal: i.sppNominal,
                  bulanCount: i.nunggakBulanCount,
                  amountRp: i.kelebihanBayarRp,
                  sppSudahDibayarkanKet: i.sppSudahDibayarkanKet,
                  wa: i.wa,
                }))}
                summary={summary}
                onClose={() => setActiveSppModal(null)}
                onNotice={onNotice}
              />
            )}
          </>
        );
      })()}

      {/* Daily Sync Realtime & Trend */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-teal-700" />
            <h3 className="text-xs font-semibold text-slate-900">
              Sinkronisasi Harian Realtime
            </h3>
          </div>

          <div className="mt-4 space-y-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <p className="text-[11px] text-slate-500">
                Hari Ini ({dailySync.todayIso})
              </p>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="font-mono text-lg font-bold tabular-nums text-slate-900">
                  {dailySync.todayCount} transaksi
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums text-emerald-700">
                  {formatRupiah(dailySync.todayNominalRp)}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-teal-200 bg-teal-50/60 p-3">
              <p className="text-[11px] text-teal-800">
                Tanggal Transaksi Terbaru Tercatat (
                <span className="font-mono font-semibold">
                  {dailySync.latestRecordedDate ?? '-'}
                </span>
                )
              </p>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="font-mono text-lg font-bold tabular-nums text-teal-900">
                  {dailySync.latestDateCount} transaksi
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums text-teal-800">
                  {formatRupiah(dailySync.latestDateNominalRp)}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-3 text-[11px] text-slate-600">
              <div className="flex items-center justify-between">
                <span>Saldo Tunggakan Bersih (Net)</span>
                <span
                  className={`inline-flex items-center gap-0.5 font-mono font-semibold tabular-nums ${
                    summary.netTunggakanRp > 0 ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {summary.netTunggakanRp > 0 ? (
                    <ArrowDownRight className="h-3 w-3" />
                  ) : (
                    <ArrowUpRight className="h-3 w-3" />
                  )}
                  {formatRupiah(Math.abs(summary.netTunggakanRp))}
                </span>
              </div>
              <p className="mt-1 text-[10px] text-slate-400">
                Total Tunggakan dikurangi Total Kelebihan Bayar seluruh santri.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-teal-700" />
              <h3 className="text-xs font-semibold text-slate-900">
                Tren 10 Tanggal Pembayaran Aktif Terakhir
              </h3>
            </div>
            <span className="text-[11px] text-slate-400">
              Total {report.totalDerivedTransactions.toLocaleString('id-ID')} entri bertanggal
            </span>
          </div>

          {dailySync.dailyTrend.length === 0 ? (
            <p className="mt-8 text-center text-xs text-slate-400">
              Belum ada tanggal transaksi tercatat pada spreadsheet.
            </p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {dailySync.dailyTrend.map((point) => {
                const widthPercent = Math.max(4, Math.round((point.count / maxTrendCount) * 100));
                return (
                  <div key={point.date} className="grid grid-cols-12 items-center gap-2 text-xs">
                    <span className="col-span-3 font-mono text-[11px] text-slate-600 tabular-nums sm:col-span-2">
                      {point.date}
                    </span>
                    <div className="col-span-5 h-5 overflow-hidden rounded-md bg-slate-100 sm:col-span-6">
                      <div
                        className="flex h-full items-center rounded-md bg-teal-600 px-2 text-[10px] font-semibold text-white transition-all"
                        style={{ width: `${widthPercent}%` }}
                      >
                        {widthPercent > 22 ? `${point.count}` : ''}
                      </div>
                    </div>
                    <span className="col-span-4 text-right font-mono text-[11px] tabular-nums text-slate-700">
                      {point.count} trx · {formatRupiah(point.totalNominalRp)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Monthly Breakdown (JULI 2026 – JUNI) */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-slate-900">
              Rangkuman Pembayaran SPP per Bulan (Juli 2026 – Juni)
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Nominal dihitung dari tarif SPP tiap santri non-beasiswa yang status bulannya sudah terisi.
            </p>
          </div>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
            Lunas penuh Jan–Jun: {summary.lunasFullGenapCount}/{summary.totalStudents}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {report.monthlyBreakdown.map((item) => (
            <div
              key={item.month}
              className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 transition hover:border-teal-300"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-800">
                <span>{item.month}</span>
                <span className="font-mono tabular-nums text-teal-700">{item.percentage}%</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full rounded-full transition-all ${
                    item.percentage >= 80
                      ? 'bg-emerald-600'
                      : item.percentage >= 40
                        ? 'bg-teal-600'
                        : 'bg-amber-500'
                  }`}
                  style={{ width: `${Math.min(100, item.percentage)}%` }}
                />
              </div>
              <p className="mt-2 font-mono text-[11px] font-semibold tabular-nums text-slate-900">
                {item.settledCount}{' '}
                <span className="font-sans font-normal text-slate-500">
                  / {summary.totalStudents}
                </span>
              </p>
              <p className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-500">
                {formatRupiah(item.estimatedNominalRp)}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Detail Tables Switcher */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'kelas', label: 'Rekap per Kelas', icon: Users },
                { id: 'transaksi', label: 'Aktivitas / Transaksi', icon: Banknote },
                { id: 'bsi', label: 'Sinkronisasi BSI', icon: CreditCard },
                { id: 'tunggakan', label: 'Nunggak Terbesar', icon: AlertTriangle },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = detailSection === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setDetailSection(tab.id);
                    setFilterQuery('');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-teal-700 bg-teal-700 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-teal-500 hover:text-teal-700'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {detailSection !== 'bsi' && (
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={filterQuery}
                onChange={(e) => setFilterQuery(e.target.value)}
                placeholder="Saring cepat..."
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
          )}
        </div>

        {/* Section 1: Per Kelas */}
        {detailSection === 'kelas' && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-3 font-semibold">Kelas</th>
                  <th className="px-3 py-3 text-center font-semibold">Santri</th>
                  <th className="px-3 py-3 text-center font-semibold">Lunas Jan+</th>
                  <th className="px-3 py-3 text-center font-semibold">Nunggak</th>
                  <th className="px-3 py-3 text-center font-semibold">Beasiswa</th>
                  <th className="px-4 py-3 text-right font-semibold">Total Tunggakan</th>
                  <th className="px-4 py-3 text-right font-semibold">Akumulasi SPP</th>
                  <th className="px-4 py-3 text-right font-semibold">Saldo Cashless</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredClasses.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                      Tidak ada kelas yang cocok.
                    </td>
                  </tr>
                ) : (
                  filteredClasses.map((cls) => (
                    <tr key={cls.kelas} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{cls.kelas}</td>
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums">
                        {cls.totalSantri}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums text-emerald-700">
                        {cls.lunasJanPlus}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums text-rose-700">
                        {cls.nunggakCount}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums text-teal-700">
                        {cls.beasiswaCount}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-rose-700">
                        {formatRupiah(cls.totalNunggakRp)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-800">
                        {formatRupiah(cls.totalAkumulasiRp)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-indigo-700">
                        {formatRupiah(cls.totalSaldoCashlessRp)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Section 2: Recent Transactions / Sheet1 Activity */}
        {detailSection === 'transaksi' && (
          <div>
            <div className="border-b border-slate-100 bg-amber-50/60 px-4 py-2.5 text-[11px] text-amber-900">
              {report.sheets.find((s) => s.name === 'Transaksi')?.note}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-4 py-3 font-semibold">Tanggal</th>
                    <th className="px-3 py-3 font-semibold">Sumber</th>
                    <th className="px-4 py-3 font-semibold">Santri &amp; BSI</th>
                    <th className="px-3 py-3 font-semibold">Keterangan</th>
                    <th className="px-4 py-3 text-right font-semibold">Nominal</th>
                    <th className="px-3 py-3 text-center font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        Tidak ada transaksi yang cocok.
                      </td>
                    </tr>
                  ) : (
                    filteredTransactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-slate-700">
                          {tx.date}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${
                              tx.source === 'BSI'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : 'border-slate-200 bg-slate-50 text-slate-600'
                            }`}
                          >
                            {tx.source}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900">{tx.nama}</div>
                          <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                            {tx.kelas} {tx.bsi ? `· ${tx.bsi}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">{tx.label}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700">
                          {formatRupiah(tx.nominalRp)}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
                            {tx.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Section 3: BSI Sync */}
        {detailSection === 'bsi' && (
          <div className="space-y-4 p-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
                <p className="text-[11px] text-slate-500">Nomor BSI Terdata</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
                  {bsiSync.totalWithBsi}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    / {summary.totalStudents}
                  </span>
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
                <p className="text-[11px] text-slate-500">REK. BSIVA Terpasang</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-teal-700">
                  {bsiSync.totalWithBsiva}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    (belum: {bsiSync.missingBsivaCount})
                  </span>
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
                <p className="text-[11px] text-slate-500">ID SiCashless Aktif</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-indigo-700">
                  {bsiSync.totalWithSiCashless}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
                <p className="text-[11px] text-slate-500">Total Saldo Cashless</p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-700">
                  {formatRupiah(bsiSync.totalSaldoCashlessRp)}
                </p>
              </div>
            </div>

            {bsiSync.liveSheetConnected ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-emerald-800">
                    Data Live Sheet &ldquo;BSI&rdquo; ({bsiSync.liveSheetRowCount} baris)
                  </span>
                  <span className="font-mono font-semibold text-emerald-700">
                    Total terdeteksi: {formatRupiah(bsiSync.liveSheetTotalNominalRp)}
                  </span>
                </div>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        {bsiSync.liveSheetHeaders.map((header, idx) => (
                          <th key={`${header}-${idx}`} className="px-3 py-2 font-semibold">
                            {header || `Kolom ${idx + 1}`}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bsiSync.liveSheetRows.map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-slate-50/70">
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="px-3 py-2 font-mono text-[11px] text-slate-700">
                              {cell || '-'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900">
                <p className="font-semibold">Sheet &ldquo;BSI&rdquo; Belum Terhubung Langsung</p>
                <p className="mt-1 leading-relaxed text-amber-800">
                  File CSV yang diunggah ({report.activeSeedName}) hanya berisi satu lembar kerja (Sheet1).
                  Angka cakupan rekening BSI, BSIVA, SiCashless, dan saldo di atas dihitung langsung secara realtime dari Sheet1.
                  Begitu kredensial Google Sheets (GOOGLE_SHEETS_ID) dan tab &ldquo;BSI&rdquo; serta &ldquo;Transaksi&rdquo; terhubung di server,
                  mutasi tab tersebut otomatis tampil di sini.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Section 4: Top Arrears */}
        {detailSection === 'tunggakan' && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-3 font-semibold">Santri &amp; BSI</th>
                  <th className="px-3 py-3 font-semibold">Kelas</th>
                  <th className="px-3 py-3 font-semibold">Terbayar</th>
                  <th className="px-3 py-3 text-center font-semibold">Bulan Nunggak</th>
                  <th className="px-4 py-3 text-right font-semibold">Jumlah Nunggak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTunggakan.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      Tidak ada data tunggakan yang cocok.
                    </td>
                  </tr>
                ) : (
                  filteredTunggakan.map((item) => (
                    <tr key={item.bsi} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">{item.nama}</div>
                        <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                          BSI: {item.bsi} {item.rekBsiva ? `· VA: ${item.rekBsiva}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{item.kelas}</td>
                      <td className="px-3 py-2.5 text-slate-600">
                        {item.sppSudahDibayarkanKet || '-'}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono tabular-nums text-amber-700">
                        {item.nunggakBulanCount} bln
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-rose-700">
                        {formatRupiah(item.jumlahNunggakRp)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
