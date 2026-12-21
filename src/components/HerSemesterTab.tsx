import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  ImageDown,
  Lock,
  Plane,
  Save,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useFirebase } from '../context/FirebaseContext.tsx';
import {
  fetchAllCloudStudentOverrides,
  mergeStudentWithCloudOverride,
  saveCloudHerPassSettings,
  saveCloudStudentOverride,
  saveCloudSyncHeartbeat,
} from '../lib/cloudSync.ts';
import {
  DEFAULT_BOARDING_PASS_SETTINGS,
  downloadHerBoardingPassJpeg,
  exportCombinedHerBoardingPassPdf,
} from '../lib/herBoardingPass.ts';
import {
  exportHerExcelReport,
  exportHerPdfReport,
  formatHerNominal,
  isHerSettledClient,
} from '../lib/herReports.ts';
import { canDownloadBoardingPass } from '../lib/sppDisplay.ts';
import type {
  AdminStatsSummary,
  AdminStudentsResponse,
  HerBoardingPassSettings,
  HerBoardingPassTheme,
  HerUpdatePayload,
  SantriRecord,
} from '../types/adm.ts';
import { HerBoardingPassModal } from './HerBoardingPassModal.tsx';

interface HerSemesterTabProps {
  token: string;
  refreshSignal: number;
  cloudSyncVersion: number;
  passSettings: HerBoardingPassSettings;
  onPassSettingsChange: (settings: HerBoardingPassSettings) => void;
  onStudentUpdated: (student: SantriRecord, stats?: AdminStatsSummary) => void;
  onNotice: (notice: { type: 'success' | 'error'; text: string }) => void;
  onAuthExpired: () => void;
}

const PAGE_SIZE = 25;

export function HerSemesterTab({
  token,
  refreshSignal,
  cloudSyncVersion,
  passSettings,
  onPassSettingsChange,
  onStudentUpdated,
  onNotice,
  onAuthExpired,
}: HerSemesterTabProps) {
  const { isCloudAdmin } = useFirebase();
  const [students, setStudents] = useState<SantriRecord[]>([]);
  const [classes, setClasses] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClass, setSelectedClass] = useState('all');
  const [herFilter, setHerFilter] = useState<'all' | 'sudah' | 'belum'>('all');
  const [page, setPage] = useState(1);

  // Boarding Pass Customization Settings
  const [showPassSettings, setShowPassSettings] = useState(false);
  const [cloudPassSyncState, setCloudPassSyncState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const savePassTimerRef = useRef<number | null>(null);
  const lastCloudVersionRef = useRef<number>(cloudSyncVersion);
  const studentCountRef = useRef<number>(0);

  // Edit HER Modal
  const [editingStudent, setEditingStudent] = useState<SantriRecord | null>(null);
  const [herDraft, setHerDraft] = useState<Required<HerUpdatePayload>>({
    sudahHer: '',
    herKelas: '',
    herNaikKelas: '',
  });
  const [savingHer, setSavingHer] = useState(false);

  // Preview Boarding Pass Modal & Export busy states
  const [previewStudent, setPreviewStudent] = useState<SantriRecord | null>(null);
  const [downloadingBsi, setDownloadingBsi] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [herPdfProgress, setHerPdfProgress] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => {
    studentCountRef.current = students.length;
  }, [students.length]);

  useEffect(() => {
    return () => {
      if (savePassTimerRef.current !== null) {
        window.clearTimeout(savePassTimerRef.current);
      }
    };
  }, []);

  const loadAllStudents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/students', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as AdminStudentsResponse & { error?: string };
      if (!res.ok) {
        onNotice({ type: 'error', text: data.error || 'Gagal memuat data HER santri.' });
        return;
      }

      let nextStudents = data.students;
      if (isCloudAdmin) {
        try {
          const overrides = await fetchAllCloudStudentOverrides();
          if (overrides.size > 0) {
            nextStudents = nextStudents.map((item) =>
              mergeStudentWithCloudOverride(item, overrides.get(item.bsi))
            );
          }
        } catch {
          // Retain server list if Firestore list fails transiently
        }
      }

      setStudents(nextStudents);
      setClasses(data.classes);
    } catch {
      onNotice({ type: 'error', text: 'Gagal menghubungi server untuk memuat data HER.' });
    } finally {
      setLoading(false);
    }
  }, [token, isCloudAdmin, onAuthExpired, onNotice]);

  useEffect(() => {
    void loadAllStudents();
  }, [loadAllStudents, refreshSignal]);

  useEffect(() => {
    if (cloudSyncVersion !== lastCloudVersionRef.current) {
      lastCloudVersionRef.current = cloudSyncVersion;
      void loadAllStudents();
    }
  }, [cloudSyncVersion, loadAllStudents]);

  function updatePassSettings(next: HerBoardingPassSettings) {
    onPassSettingsChange(next);
    if (!isCloudAdmin) return;

    if (savePassTimerRef.current !== null) {
      window.clearTimeout(savePassTimerRef.current);
    }
    setCloudPassSyncState('saving');
    savePassTimerRef.current = window.setTimeout(() => {
      void (async () => {
        try {
          await saveCloudHerPassSettings(next);
          await saveCloudSyncHeartbeat('her-pass-settings', studentCountRef.current);
          setCloudPassSyncState('saved');
        } catch {
          setCloudPassSyncState('idle');
          onNotice({
            type: 'error',
            text: 'Gagal menyinkronkan pengaturan Boarding Pass ke Cloud.',
          });
        }
      })();
    }, 1000);
  }

  function handleThemeChange(theme: HerBoardingPassTheme) {
    updatePassSettings({ ...passSettings, theme });
  }

  const summary = useMemo(() => {
    let sudahCount = 0;
    let naikKelasCount = 0;

    for (const s of students) {
      if (isHerSettledClient(s)) sudahCount++;
      if (s.herNaikKelas.trim() && s.herNaikKelas.trim() !== '-') naikKelasCount++;
    }

    return {
      total: students.length,
      sudahCount,
      belumCount: students.length - sudahCount,
      naikKelasCount,
    };
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (selectedClass !== 'all' && s.kelas !== selectedClass) return false;
      const settled = isHerSettledClient(s);
      if (herFilter === 'sudah' && !settled) return false;
      if (herFilter === 'belum' && settled) return false;
      if (q) {
        const match =
          s.nama.toLowerCase().includes(q) ||
          s.bsi.toLowerCase().includes(q) ||
          s.kelas.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [students, searchQuery, selectedClass, herFilter]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, selectedClass, herFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const paginatedStudents = filteredStudents.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const activeFilterLabel = useMemo(() => {
    const parts: string[] = [];
    if (selectedClass !== 'all') parts.push(`Kelas ${selectedClass}`);
    if (herFilter === 'sudah') parts.push('Sudah HER');
    if (herFilter === 'belum') parts.push('Belum HER');
    if (searchQuery.trim()) parts.push(`Kata kunci "${searchQuery.trim()}"`);
    return parts.length > 0 ? parts.join(', ') : 'Semua Santri';
  }, [selectedClass, herFilter, searchQuery]);

  function openHerEditor(student: SantriRecord) {
    setEditingStudent(student);
    setHerDraft({
      sudahHer: student.sudahHer,
      herKelas: student.herKelas,
      herNaikKelas: student.herNaikKelas,
    });
  }

  async function handleSaveHer(e: FormEvent) {
    e.preventDefault();
    if (!editingStudent) return;
    setSavingHer(true);

    try {
      const res = await fetch(
        `/api/admin/students/${encodeURIComponent(editingStudent.bsi)}/her`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(herDraft),
        }
      );

      if (res.status === 401) {
        onAuthExpired();
        return;
      }

      const data = (await res.json()) as {
        student?: SantriRecord;
        stats?: AdminStatsSummary;
        error?: string;
      };

      if (!res.ok || !data.student) {
        onNotice({ type: 'error', text: data.error || 'Gagal menyimpan pembaruan HER Semester.' });
        return;
      }

      if (isCloudAdmin) {
        await saveCloudStudentOverride(data.student, students.length);
      }

      setStudents((prev) =>
        prev.map((item) => (item.bsi === data.student?.bsi ? data.student : item))
      );
      onStudentUpdated(data.student, data.stats);
      setEditingStudent(null);
      onNotice({
        type: 'success',
        text: isCloudAdmin
          ? `Data HER Semester ${data.student.nama} (${data.student.bsi}) berhasil diperbarui dan disinkronkan online.`
          : `Data HER Semester ${data.student.nama} (${data.student.bsi}) berhasil diperbarui.`,
      });
    } catch {
      onNotice({ type: 'error', text: 'Kesalahan jaringan saat menyimpan status HER.' });
    } finally {
      setSavingHer(false);
    }
  }

  async function handleExportExcel() {
    if (filteredStudents.length === 0) {
      onNotice({ type: 'error', text: 'Tidak ada data santri yang dapat diekspor ke Excel.' });
      return;
    }
    setExportingExcel(true);
    try {
      await exportHerExcelReport(
        filteredStudents,
        activeFilterLabel,
        passSettings.institutionTitle
      );
      onNotice({
        type: 'success',
        text: `Laporan Excel HER Semester (${filteredStudents.length} santri) berhasil diunduh.`,
      });
    } catch {
      onNotice({ type: 'error', text: 'Gagal membuat file laporan Excel.' });
    } finally {
      setExportingExcel(false);
    }
  }

  function handleExportPdf() {
    if (filteredStudents.length === 0) {
      onNotice({ type: 'error', text: 'Tidak ada data santri yang dapat diekspor ke PDF.' });
      return;
    }
    try {
      exportHerPdfReport(filteredStudents, activeFilterLabel, passSettings.institutionTitle);
      onNotice({
        type: 'success',
        text: `Laporan Resmi PDF HER Semester (${filteredStudents.length} santri) berhasil diunduh.`,
      });
    } catch {
      onNotice({ type: 'error', text: 'Gagal membuat file laporan PDF.' });
    }
  }

  async function handleExportCombinedBoardingPassPdf() {
    if (filteredStudents.length === 0) {
      onNotice({
        type: 'error',
        text: 'Tidak ada data santri yang ditampilkan untuk dibuatkan HER pdf.',
      });
      return;
    }
    setHerPdfProgress({ done: 0, total: filteredStudents.length });
    try {
      await exportCombinedHerBoardingPassPdf(filteredStudents, passSettings, {
        filterLabel: activeFilterLabel,
        onProgress: (done, total) => setHerPdfProgress({ done, total }),
      });
      onNotice({
        type: 'success',
        text: `File HER pdf gabungan (${filteredStudents.length} boarding pass) berhasil diunduh.`,
      });
    } catch {
      onNotice({ type: 'error', text: 'Gagal membuat file gabungan HER pdf.' });
    } finally {
      setHerPdfProgress(null);
    }
  }

  async function handleQuickDownloadJpeg(student: SantriRecord) {
    if (!canDownloadBoardingPass(student)) {
      onNotice({
        type: 'error',
        text: `Boarding Pass (.jpg) untuk ${student.nama} terkunci karena pembayaran SPP belum mencapai Januari.`,
      });
      return;
    }
    setDownloadingBsi(student.bsi);
    try {
      await downloadHerBoardingPassJpeg(student, passSettings);
      onNotice({
        type: 'success',
        text: `Boarding pass JPEG untuk ${student.nama} berhasil diunduh.`,
      });
    } catch {
      onNotice({ type: 'error', text: 'Gagal membuat gambar JPEG boarding pass.' });
    } finally {
      setDownloadingBsi(null);
    }
  }

  return (
    <section className="mt-6 space-y-5">
      {/* Flat KPI Strip */}
      <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-y-0">
        <div className="p-4">
          <p className="text-xs text-slate-500">Total Data Santri</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {summary.total}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Sudah HER Semester</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-700">
            {summary.sudahCount}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Belum HER</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-amber-700">
            {summary.belumCount}
          </p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">HER Naik Kelas Tercatat</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-teal-700">
            {summary.naikKelasCount}
          </p>
        </div>
      </div>

      {/* Filters & Official Export Toolbar */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama santri, BSIVA, atau kelas..."
              className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              aria-label="Filter Kelas HER"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-teal-700 focus:outline-none"
            >
              <option value="all">Semua Kelas</option>
              {classes.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>

            <select
              value={herFilter}
              onChange={(e) => setHerFilter(e.target.value as 'all' | 'sudah' | 'belum')}
              aria-label="Filter Status HER"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-teal-700 focus:outline-none"
            >
              <option value="all">Semua Status HER</option>
              <option value="sudah">Sudah HER</option>
              <option value="belum">Belum HER</option>
            </select>
          </div>
        </div>

        {/* Report Export & Boarding Pass Config Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExportExcel()}
              disabled={exportingExcel || loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>{exportingExcel ? 'Menyiapkan Excel...' : 'Unduh Laporan Excel (.xlsx)'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportPdf}
              disabled={loading || Boolean(herPdfProgress)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 transition hover:bg-rose-100 disabled:opacity-50"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Unduh Laporan Resmi (.pdf)</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExportCombinedBoardingPassPdf()}
              disabled={loading || Boolean(herPdfProgress)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
            >
              <Plane className="h-3.5 w-3.5" />
              <span>
                {herPdfProgress
                  ? `Membuat HER pdf (${herPdfProgress.done}/${herPdfProgress.total})...`
                  : 'HER pdf'}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPassSettings((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                showPassSettings
                  ? 'border-teal-700 bg-teal-50 text-teal-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-teal-600 hover:text-teal-700'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Pengaturan Boarding Pass</span>
            </button>
          </div>
        </div>

        {/* Collapsible Boarding Pass Customization Panel */}
        {showPassSettings && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
              <div className="flex items-center gap-2">
                <Plane className="h-4 w-4 text-emerald-700" />
                <h3 className="text-xs font-semibold text-slate-900">
                  Kustomisasi Template Boarding Pass HER (Format JPEG)
                </h3>
                {isCloudAdmin && cloudPassSyncState !== 'idle' && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                    <Cloud className="h-3 w-3" />
                    {cloudPassSyncState === 'saving' ? 'Menyimpan ke Cloud...' : 'Tersinkron Online'}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => updatePassSettings(DEFAULT_BOARDING_PASS_SETTINGS)}
                className="text-[11px] font-medium text-slate-500 hover:text-slate-800"
              >
                Reset Default
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-700">
                  Nama Lembaga / Header
                </label>
                <input
                  type="text"
                  value={passSettings.institutionTitle}
                  onChange={(e) =>
                    updatePassSettings({ ...passSettings, institutionTitle: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-700">
                  Label Kanan Atas (Pass Title)
                </label>
                <input
                  type="text"
                  value={passSettings.passTitle}
                  onChange={(e) =>
                    updatePassSettings({ ...passSettings, passTitle: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-700">
                  Tanggal Back to School
                </label>
                <input
                  type="text"
                  value={passSettings.backToSchoolLabel}
                  onChange={(e) =>
                    updatePassSettings({ ...passSettings, backToSchoolLabel: e.target.value })
                  }
                  placeholder="11 July 2026"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-700">
                  Teks Kotak S/K Bawah
                </label>
                <input
                  type="text"
                  value={passSettings.termsText}
                  onChange={(e) =>
                    updatePassSettings({ ...passSettings, termsText: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-700">
                  Tema Warna Boarding Pass
                </label>
                <select
                  value={passSettings.theme}
                  onChange={(e) => handleThemeChange(e.target.value as HerBoardingPassTheme)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                >
                  <option value="garuda-green">Garuda Hijau (Sesuai Contoh)</option>
                  <option value="garuda-navy">Garuda Navy Teal</option>
                </select>
              </div>
            </div>

            {/* Editable & Show/Hide Controls for Keterangan HER, Status HER, NOTED (s/k) */}
            <div className="mt-4 border-t border-slate-200 pt-3">
              <p className="mb-2.5 text-[11px] font-semibold text-slate-700">
                Tampilan & Edit Field Unduhan JPEG / HER pdf
              </p>

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                {/* Keterangan HER */}
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">Keterangan HER</span>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600">
                      <input
                        type="checkbox"
                        checked={passSettings.showKeteranganHer}
                        onChange={(e) =>
                          updatePassSettings({
                            ...passSettings,
                            showKeteranganHer: e.target.checked,
                          })
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                      />
                      <span>{passSettings.showKeteranganHer ? 'Ditampilkan' : 'Disembunyikan'}</span>
                    </label>
                  </div>
                  <input
                    type="text"
                    value={passSettings.keteranganHerText}
                    disabled={!passSettings.showKeteranganHer}
                    onChange={(e) =>
                      updatePassSettings({ ...passSettings, keteranganHerText: e.target.value })
                    }
                    placeholder="Kosong = otomatis dari data santri"
                    className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>

                {/* Status HER */}
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">Status HER</span>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600">
                      <input
                        type="checkbox"
                        checked={passSettings.showStatusHer}
                        onChange={(e) =>
                          updatePassSettings({
                            ...passSettings,
                            showStatusHer: e.target.checked,
                          })
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                      />
                      <span>{passSettings.showStatusHer ? 'Ditampilkan' : 'Disembunyikan'}</span>
                    </label>
                  </div>
                  <input
                    type="text"
                    value={passSettings.statusHerText}
                    disabled={!passSettings.showStatusHer}
                    onChange={(e) =>
                      updatePassSettings({ ...passSettings, statusHerText: e.target.value })
                    }
                    placeholder="Kosong = otomatis dari status santri"
                    className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>

                {/* NOTED (s/k) */}
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">NOTED (s/k)</span>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600">
                      <input
                        type="checkbox"
                        checked={passSettings.showNoted}
                        onChange={(e) =>
                          updatePassSettings({
                            ...passSettings,
                            showNoted: e.target.checked,
                          })
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                      />
                      <span>{passSettings.showNoted ? 'Ditampilkan' : 'Disembunyikan'}</span>
                    </label>
                  </div>
                  <input
                    type="text"
                    value={passSettings.notedText}
                    disabled={!passSettings.showNoted}
                    onChange={(e) =>
                      updatePassSettings({ ...passSettings, notedText: e.target.value })
                    }
                    placeholder="Isi catatan NOTED (s/k)..."
                    className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* HER Student Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-3 font-semibold">Santri & BSIVA</th>
                <th className="px-3 py-3 font-semibold">SPP Terbayar</th>
                <th className="px-3 py-3 text-right font-semibold">HER Kelas</th>
                <th className="px-3 py-3 font-semibold">Status HER</th>
                <th className="px-3 py-3 font-semibold">HER Naik Kelas</th>
                <th className="px-4 py-3 text-right font-semibold">Aksi & Unduh</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    Memuat data HER Semester santri...
                  </td>
                </tr>
              ) : paginatedStudents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    Tidak ada santri yang sesuai dengan filter HER Semester.
                  </td>
                </tr>
              ) : (
                paginatedStudents.map((student) => {
                  const settled = isHerSettledClient(student);
                  const statusText = settled
                    ? student.sudahHer.trim() || 'Sudah HER'
                    : student.sudahHer.trim() || 'Belum HER';

                  return (
                    <tr key={student.bsi} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{student.nama}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          <span>{student.kelas}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{student.bsi}</span>
                        </div>
                      </td>

                      <td className="px-3 py-3 text-slate-700">
                        {student.sppSudahDibayarkanKet.trim() || '-'}
                      </td>

                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-800">
                        {formatHerNominal(student.herKelas)}
                      </td>

                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 font-semibold ${
                            settled ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {settled ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span>{statusText}</span>
                        </span>
                      </td>

                      <td className="px-3 py-3 text-slate-700">
                        {student.herNaikKelas.trim() || '-'}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openHerEditor(student)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-teal-600 hover:text-teal-700"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Edit HER</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setPreviewStudent(student)}
                            title="Pratinjau Boarding Pass HER"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-emerald-600 hover:text-emerald-700"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Preview</span>
                          </button>

                          {(() => {
                            const eligible = canDownloadBoardingPass(student);
                            return (
                              <button
                                type="button"
                                onClick={() => void handleQuickDownloadJpeg(student)}
                                disabled={downloadingBsi === student.bsi || !eligible}
                                title={
                                  eligible
                                    ? 'Unduh Boarding Pass (.jpg)'
                                    : 'Terkunci: Pembayaran SPP belum mencapai Januari'
                                }
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                                  eligible
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 disabled:opacity-50'
                                    : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                                }`}
                              >
                                {eligible ? (
                                  <ImageDown className="h-3.5 w-3.5" />
                                ) : (
                                  <Lock className="h-3.5 w-3.5" />
                                )}
                                <span>
                                  {downloadingBsi === student.bsi
                                    ? '...'
                                    : eligible
                                      ? 'JPEG'
                                      : 'Terkunci'}
                                </span>
                              </button>
                            );
                          })()}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {filteredStudents.length > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <span>
              Menampilkan {(page - 1) * PAGE_SIZE + 1}–
              {Math.min(page * PAGE_SIZE, filteredStudents.length)} dari {filteredStudents.length}{' '}
              santri
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium disabled:opacity-40"
              >
                Sebelumnya
              </button>
              <span className="font-mono tabular-nums">
                {page}/{totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium disabled:opacity-40"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Edit HER Semester Modal */}
      {editingStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="animate-fade-up w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <p className="font-mono text-xs text-teal-700 tabular-nums">
                  {editingStudent.kelas} · BSIVA {editingStudent.bsi}
                </p>
                <h2 className="mt-1 text-lg font-semibold text-slate-900">
                  Kelola HER Semester — {editingStudent.nama}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                aria-label="Tutup editor HER"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveHer} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-800">
                  Status HER (Kolom SUDAH HER)
                </label>
                <input
                  type="text"
                  value={herDraft.sudahHer}
                  onChange={(e) => setHerDraft((prev) => ({ ...prev, sudahHer: e.target.value }))}
                  placeholder="Contoh: Sudah HER, Lunas Juli, atau Belum HER"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {['Sudah HER', 'Lunas Juli', 'Lunas', 'Belum HER'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setHerDraft((prev) => ({ ...prev, sudahHer: preset }))}
                      className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-teal-600 hover:text-teal-700"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800">
                  Keterangan / Nominal HER Kelas
                </label>
                <input
                  type="text"
                  value={herDraft.herKelas}
                  onChange={(e) => setHerDraft((prev) => ({ ...prev, herKelas: e.target.value }))}
                  placeholder="Contoh: 4,020,000 atau 0"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800">
                  HER Naik Kelas
                </label>
                <input
                  type="text"
                  value={herDraft.herNaikKelas}
                  onChange={(e) =>
                    setHerDraft((prev) => ({ ...prev, herNaikKelas: e.target.value }))
                  }
                  placeholder="Contoh: Sudah"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setHerDraft((prev) => ({ ...prev, herNaikKelas: 'Sudah' }))}
                    className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-teal-600 hover:text-teal-700"
                  >
                    Sudah
                  </button>
                  <button
                    type="button"
                    onClick={() => setHerDraft((prev) => ({ ...prev, herNaikKelas: '' }))}
                    className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-500 hover:border-rose-300 hover:text-rose-700"
                  >
                    Kosongkan
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingHer}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{savingHer ? 'Menyimpan...' : 'Simpan Data HER'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Boarding Pass Preview & JPEG Download Modal */}
      <HerBoardingPassModal
        student={previewStudent}
        settings={passSettings}
        onChangeTheme={handleThemeChange}
        onUpdateSettings={updatePassSettings}
        onClose={() => setPreviewStudent(null)}
        onDownloaded={(downloadedStudent) =>
          onNotice({
            type: 'success',
            text: `Boarding pass JPEG untuk ${downloadedStudent.nama} berhasil diunduh.`,
          })
        }
      />
    </section>
  );
}
