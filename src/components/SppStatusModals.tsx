import {
  Check,
  Copy,
  FileSpreadsheet,
  ImageDown,
  MessageCircle,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  applyWaTemplate,
  buildOfficialReportWaMessage,
  buildWaSendUrl,
  DEFAULT_KELEBIHAN_WA_TEMPLATE,
  DEFAULT_TUNGGAKAN_WA_TEMPLATE,
  exportSppListJpeg,
  exportSppListXlsx,
  normalizeWaNumber,
  type SppStatusListItem,
} from '../lib/sppListExports.ts';
import { formatRupiahClient } from '../lib/transaksiSummary.ts';
import type { LaporanSummaryMetrics } from '../types/adm.ts';

interface SppStatusModalProps {
  mode: 'tunggakan' | 'kelebihan';
  items: SppStatusListItem[];
  summary: LaporanSummaryMetrics;
  onClose: () => void;
  onNotice?: (notice: { type: 'success' | 'error'; text: string }) => void;
}

export function SppStatusModal({
  mode,
  items,
  summary,
  onClose,
  onNotice,
}: SppStatusModalProps) {
  const isTunggakan = mode === 'tunggakan';
  const defaultTemplate = isTunggakan ? DEFAULT_TUNGGAKAN_WA_TEMPLATE : DEFAULT_KELEBIHAN_WA_TEMPLATE;

  const [selectedClass, setSelectedClass] = useState('all');
  const [bulanFilter, setBulanFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBsiSet, setSelectedBsiSet] = useState<Set<string>>(() => new Set());
  const [waTemplate, setWaTemplate] = useState(defaultTemplate);
  const [showTemplateEditor, setShowTemplateEditor] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'jpeg' | 'xlsx' | null>(null);

  useEffect(() => {
    setWaTemplate(defaultTemplate);
    setSelectedBsiSet(new Set());
    setSelectedClass('all');
    setBulanFilter('all');
    setSearchQuery('');
  }, [mode, defaultTemplate]);

  const classOptions = useMemo(
    () => Array.from(new Set(items.map((i) => i.kelas).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'id')),
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedClass !== 'all' && item.kelas !== selectedClass) return false;
      const absMonths = Math.abs(item.bulanCount);
      if (bulanFilter === '1' && absMonths !== 1) return false;
      if (bulanFilter === '2' && absMonths !== 2) return false;
      if (bulanFilter === '3' && absMonths !== 3) return false;
      if (bulanFilter === '4+' && absMonths < 4) return false;
      if (q) {
        const hay = `${item.nama} ${item.kelas} ${item.bsi} ${item.rekBsiva} ${item.sppSudahDibayarkanKet}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, selectedClass, bulanFilter, searchQuery]);

  const allFilteredSelected =
    filteredItems.length > 0 && filteredItems.every((item) => selectedBsiSet.has(item.bsi));

  const targetItems = useMemo(() => {
    const checked = filteredItems.filter((item) => selectedBsiSet.has(item.bsi));
    return checked.length > 0 ? checked : filteredItems;
  }, [filteredItems, selectedBsiSet]);

  const selectedCount = useMemo(
    () => filteredItems.filter((item) => selectedBsiSet.has(item.bsi)).length,
    [filteredItems, selectedBsiSet]
  );

  const targetTotalRp = useMemo(
    () => targetItems.reduce((acc, item) => acc + item.amountRp, 0),
    [targetItems]
  );

  const filterLabel = useMemo(() => {
    const parts: string[] = [];
    if (selectedClass !== 'all') parts.push(`Kelas ${selectedClass}`);
    if (bulanFilter !== 'all') {
      parts.push(isTunggakan ? `Nunggak ${bulanFilter} bln` : `Muka ${bulanFilter} bln`);
    }
    if (searchQuery.trim()) parts.push(`Cari: "${searchQuery.trim()}"`);
    if (selectedCount > 0) parts.push(`${selectedCount} dipilih`);
    return parts.length > 0 ? parts.join(' · ') : 'Semua Data';
  }, [selectedClass, bulanFilter, searchQuery, selectedCount, isTunggakan]);

  const officialWaReportText = useMemo(
    () => buildOfficialReportWaMessage(targetItems, mode, filterLabel),
    [targetItems, mode, filterLabel]
  );

  const officialWaUrl = useMemo(
    () => buildWaSendUrl(undefined, officialWaReportText),
    [officialWaReportText]
  );

  const totalStudents = Math.max(1, summary.totalStudents);
  const pctMenunggak = ((summary.santriNunggakCount / totalStudents) * 100).toFixed(1);
  const pctLunas = ((summary.santriSaldoNolCount / totalStudents) * 100).toFixed(1);
  const pctDeposit = ((summary.santriLebihBayarCount / totalStudents) * 100).toFixed(1);

  function toggleSelectAll() {
    if (allFilteredSelected) {
      const next = new Set(selectedBsiSet);
      for (const item of filteredItems) next.delete(item.bsi);
      setSelectedBsiSet(next);
    } else {
      const next = new Set(selectedBsiSet);
      for (const item of filteredItems) next.add(item.bsi);
      setSelectedBsiSet(next);
    }
  }

  function toggleRow(bsi: string) {
    const next = new Set(selectedBsiSet);
    if (next.has(bsi)) next.delete(bsi);
    else next.add(bsi);
    setSelectedBsiSet(next);
  }

  async function handleCopyText(id: string, text: string, successMessage: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
      onNotice?.({ type: 'success', text: successMessage });
    } catch {
      onNotice?.({ type: 'error', text: 'Gagal menyalin pesan ke clipboard.' });
    }
  }

  async function handleExport(format: 'jpeg' | 'xlsx') {
    if (targetItems.length === 0) {
      onNotice?.({ type: 'error', text: 'Tidak ada data santri yang dipilih untuk diunduh.' });
      return;
    }
    setExporting(format);
    try {
      if (format === 'jpeg') {
        await exportSppListJpeg(targetItems, mode, filterLabel);
        onNotice?.({
          type: 'success',
          text: `Laporan ${isTunggakan ? 'Tunggakan' : 'Deposit'} (${targetItems.length} santri) berhasil diunduh (.jpg).`,
        });
      } else {
        await exportSppListXlsx(targetItems, mode, filterLabel);
        onNotice?.({
          type: 'success',
          text: `Laporan ${isTunggakan ? 'Tunggakan' : 'Deposit'} (${targetItems.length} santri) berhasil diunduh (.xlsx).`,
        });
      }
    } catch {
      onNotice?.({ type: 'error', text: `Gagal mengekspor laporan ke format ${format.toUpperCase()}.` });
    } finally {
      setExporting(null);
    }
  }

  const previewSample = targetItems[0] ?? null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-xs sm:p-5"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4 ${
            isTunggakan ? 'border-rose-200 bg-rose-50' : 'border-teal-200 bg-teal-50'
          }`}
        >
          <div>
            <h3 className={`text-base font-bold ${isTunggakan ? 'text-rose-900' : 'text-teal-900'}`}>
              {isTunggakan
                ? 'Daftar Lengkap & Pengingat WA — Total Tunggakan Berjalan'
                : 'Daftar Lengkap & Laporan WA — Kelebihan Bayar (Deposit)'}
            </h3>
            <div className="mt-1.5 flex flex-wrap gap-2 text-[11px]">
              <span className="rounded-md border border-rose-200 bg-white px-2 py-0.5 font-semibold text-rose-700">
                Menunggak: {summary.santriNunggakCount} ({pctMenunggak}%)
              </span>
              <span className="rounded-md border border-emerald-200 bg-white px-2 py-0.5 font-semibold text-emerald-700">
                Rasio Lunas SPP: {pctLunas}% ({summary.santriSaldoNolCount})
              </span>
              <span className="rounded-md border border-teal-200 bg-white px-2 py-0.5 font-semibold text-teal-700">
                Deposit Selanjutnya: {summary.santriLebihBayarCount} ({pctDeposit}%)
              </span>
              <span className="rounded-md border border-indigo-200 bg-white px-2 py-0.5 font-semibold text-indigo-700">
                Rasio Sinkron SPP (Jan+): {summary.syncRateJanPlusPercent.toFixed(1)}%
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup daftar"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-white/80 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* Filters */}
          <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-12">
            <div className="sm:col-span-4">
              <label className="mb-1 block text-[10px] font-semibold text-slate-500 uppercase">
                Filter Kelas
              </label>
              <select
                value={selectedClass}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
              >
                <option value="all">Semua Kelas ({items.length})</option>
                {classOptions.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1 block text-[10px] font-semibold text-slate-500 uppercase">
                {isTunggakan ? 'Jumlah Nunggak' : 'Jumlah Bulan Muka'}
              </label>
              <select
                value={bulanFilter}
                onChange={(e) => setBulanFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-teal-700 focus:outline-none"
              >
                <option value="all">Semua Jumlah</option>
                <option value="1">1 bulan</option>
                <option value="2">2 bulan</option>
                <option value="3">3 bulan</option>
                <option value="4+">4 bulan atau lebih</option>
              </select>
            </div>

            <div className="sm:col-span-5">
              <label className="mb-1 block text-[10px] font-semibold text-slate-500 uppercase">
                Cari Nama / Nomor BSI
              </label>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Ketik nama, kelas, atau BSI..."
                    className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-2.5 pl-8 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
                {(selectedClass !== 'all' || bulanFilter !== 'all' || searchQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedClass('all');
                      setBulanFilter('all');
                      setSearchQuery('');
                    }}
                    title="Reset filter"
                    className="inline-flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-rose-300 hover:text-rose-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Bulk Action Bar (Export JPEG / XLSX + Official WA Report) */}
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:flex-row sm:items-center">
            <div className="space-y-0.5">
              <p className="font-semibold text-slate-900">
                {selectedCount > 0
                  ? `${selectedCount} santri diceklis`
                  : `Semua hasil filter (${filteredItems.length} santri)`}{' '}
                <span className="font-normal text-slate-500">· Total:</span>{' '}
                <span
                  className={`font-mono font-bold ${
                    isTunggakan ? 'text-rose-700' : 'text-teal-700'
                  }`}
                >
                  {formatRupiahClient(targetTotalRp)}
                </span>
              </p>
              <p className="text-[11px] text-slate-500">
                Ceklis satu, beberapa, atau semua santri untuk unduh &amp; kirim laporan resmi WA.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={exporting !== null || targetItems.length === 0}
                onClick={() => void handleExport('jpeg')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700 disabled:opacity-50"
              >
                <ImageDown className="h-3.5 w-3.5" />
                <span>{exporting === 'jpeg' ? 'Membuat...' : 'Unduh JPEG'}</span>
              </button>

              <button
                type="button"
                disabled={exporting !== null || targetItems.length === 0}
                onClick={() => void handleExport('xlsx')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>{exporting === 'xlsx' ? 'Membuat...' : 'Unduh XLSX'}</span>
              </button>

              <button
                type="button"
                disabled={targetItems.length === 0}
                onClick={() =>
                  void handleCopyText(
                    'bulk-report',
                    officialWaReportText,
                    `Laporan resmi WA (${targetItems.length} santri) berhasil disalin.`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-600 hover:text-teal-700 disabled:opacity-50"
              >
                {copiedId === 'bulk-report' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>Salin Laporan WA</span>
              </button>

              <a
                href={officialWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>Kirim WA Laporan Resmi</span>
              </a>
            </div>
          </div>

          {/* Editable WA Reminder Template */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowTemplateEditor((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900"
              >
                <MessageCircle className="h-4 w-4 text-emerald-700" />
                <span>
                  Redaksi Pesan WA Pengingat / Informasi (Dapat Diedit){' '}
                  <span className="font-normal text-emerald-700">
                    {showTemplateEditor ? '— Sembunyikan' : '— Tampilkan'}
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => setWaTemplate(defaultTemplate)}
                className="text-[11px] font-medium text-emerald-800 hover:underline"
              >
                Reset Redaksi Default
              </button>
            </div>

            {showTemplateEditor && (
              <div className="mt-2.5 grid grid-cols-1 gap-3 lg:grid-cols-2">
                <div>
                  <textarea
                    rows={5}
                    value={waTemplate}
                    onChange={(e) => setWaTemplate(e.target.value)}
                    className="w-full rounded-lg border border-emerald-200 bg-white p-2.5 text-[11px] leading-relaxed text-slate-800 focus:border-emerald-600 focus:outline-none"
                  />
                  <p className="mt-1 text-[10px] text-emerald-900/80">
                    Variabel otomatis: <code>{'{nama}'}</code>, <code>{'{kelas}'}</code>,{' '}
                    <code>{'{bsi}'}</code>, <code>{'{bsiva}'}</code>, <code>{'{bulan}'}</code>,{' '}
                    <code>{'{nominal}'}</code>, <code>{'{terbayar}'}</code>
                  </p>
                </div>

                <div className="rounded-lg border border-emerald-200 bg-white p-2.5">
                  <p className="text-[10px] font-semibold text-emerald-800 uppercase">
                    Pratinjau Pesan {previewSample ? `(${previewSample.nama})` : ''}
                  </p>
                  <pre className="mt-1 max-h-[120px] overflow-y-auto font-sans text-[11px] leading-relaxed whitespace-pre-wrap text-slate-700">
                    {previewSample
                      ? applyWaTemplate(waTemplate, previewSample)
                      : 'Pilih atau filter santri untuk melihat pratinjau pesan.'}
                  </pre>
                </div>
              </div>
            )}
          </div>

          {/* Student List Table with Checkboxes & Per-row WA */}
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <div className="max-h-[380px] overflow-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="w-10 px-3 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAll}
                        aria-label="Pilih semua santri"
                        className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                      />
                    </th>
                    <th className="px-3 py-2.5 font-semibold">Nama Santri &amp; Nomor BSI</th>
                    <th className="px-3 py-2.5 font-semibold">Kelas</th>
                    <th className="px-3 py-2.5 text-center font-semibold">
                      {isTunggakan ? 'Jml Nunggak' : 'Bln Muka'}
                    </th>
                    <th className="px-3 py-2.5 text-right font-semibold">
                      {isTunggakan ? 'Nominal Nunggak' : 'Nominal Deposit'}
                    </th>
                    <th className="px-3 py-2.5 text-right font-semibold">Reminder WA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        Tidak ada santri yang sesuai dengan filter.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item) => {
                      const checked = selectedBsiSet.has(item.bsi);
                      const msg = applyWaTemplate(waTemplate, item);
                      const waUrl = buildWaSendUrl(item.wa, msg);
                      const hasWa = Boolean(normalizeWaNumber(item.wa));
                      return (
                        <tr
                          key={item.bsi}
                          className={`transition ${checked ? 'bg-teal-50/60' : 'hover:bg-slate-50/70'}`}
                        >
                          <td className="px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleRow(item.bsi)}
                              aria-label={`Pilih ${item.nama}`}
                              className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-900">{item.nama}</div>
                            <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                              BSI: {item.bsi}
                              {item.rekBsiva ? ` · VA: ${item.rekBsiva}` : ''}
                              {item.sppSudahDibayarkanKet ? ` · ${item.sppSudahDibayarkanKet}` : ''}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">{item.kelas}</td>
                          <td className="px-3 py-2.5 text-center font-mono font-semibold tabular-nums text-amber-700">
                            {Math.abs(item.bulanCount)} bln
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono font-bold tabular-nums ${
                              isTunggakan ? 'text-rose-700' : 'text-teal-700'
                            }`}
                          >
                            {formatRupiahClient(item.amountRp)}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyText(
                                    item.bsi,
                                    msg,
                                    `Pesan WA untuk ${item.nama} disalin.`
                                  )
                                }
                                title="Salin pesan WA"
                                className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-teal-600 hover:text-teal-700"
                              >
                                {copiedId === item.bsi ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={
                                  hasWa
                                    ? `Kirim WA ke ${item.wa}`
                                    : 'Nomor WA belum ada di sheet — pilih kontak saat membuka WhatsApp'
                                }
                                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-[11px] font-semibold text-white transition ${
                                  hasWa
                                    ? 'bg-emerald-600 hover:bg-emerald-700'
                                    : 'bg-slate-500 hover:bg-slate-600'
                                }`}
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                <span>{hasWa ? 'Kirim WA' : 'WA'}</span>
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
