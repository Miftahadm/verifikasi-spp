import {
  ArrowUpRight,
  Award,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Clock,
  CreditCard,
  Droplets,
  FileSearch,
  Home,
  IdCard,
  Menu,
  MessageCircle,
  Moon,
  Newspaper,
  PenTool,
  Plane,
  Quote,
  Send,
  ShieldCheck,
  Sparkles,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import type { ThemeMode } from '../App.tsx';
import { formatJumlahNunggakDisplay } from '../lib/sppDisplay.ts';
import {
  SPP_TARGET_MONTHS,
  type AppConfig,
  type HerBoardingPassSettings,
  type PortalAnnouncement,
  type PortalContent,
  type PortalMenuKey,
  type PortalMenuVisibility,
  type PortalNewsItem,
  type SantriPortalProfile,
  type WalsanSantriResult,
} from '../types/adm.ts';
import { DEFAULT_PORTAL_MENU_VISIBILITY } from '../lib/cloudSync.ts';
import { BoardingPassPreviewBox } from './BoardingPassPreviewBox.tsx';
import { GlassyNavTabs } from './GlassyNavTabs.tsx';
import { SantriReportsTab, type ReportSubTab } from './SantriReportsTab.tsx';
import { WordRevealTitle } from './WordRevealTitle.tsx';

export type DashboardMainView = 'beranda' | 'keuangan' | 'tanya' | 'laporan' | 'akun';

interface SantriDashboardSectionProps {
  student: WalsanSantriResult;
  config: AppConfig;
  herPassSettings: HerBoardingPassSettings;
  portalContent: PortalContent;
  portalProfile: SantriPortalProfile;
  themeMode: ThemeMode;
  onThemeModeChange: (mode: ThemeMode) => void;
}

interface LookupMessage {
  id: string;
  question: string;
  answer: string;
}

const SEMESTER_GANJIL_MONTHS = ['JULI 2026', 'AGUST', 'SEPT', 'OKT', 'NOV', 'DES'] as const;

function isSettledValue(value: string): boolean {
  const cleaned = value.trim();
  return cleaned.length > 0 && cleaned !== '-';
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function buildDeterministicAnswer(
  rawQuery: string,
  student: WalsanSantriResult,
  profile: SantriPortalProfile,
  content: PortalContent,
  showBoardingPass: boolean
): string {
  const q = rawQuery.toLowerCase();
  const nunggak = formatJumlahNunggakDisplay(student.jumlahNunggak);

  if (q.includes('spp') || q.includes('bayar') || q.includes('lunas') || q.includes('bulanan')) {
    const paidMonths = SPP_TARGET_MONTHS.filter((m) => isSettledValue(student.payments[m]));
    const unpaidMonths = SPP_TARGET_MONTHS.filter((m) => !isSettledValue(student.payments[m]));
    const statusText = student.isBeasiswa
      ? `Program Khusus (${student.kodeStatus || student.sppNominal})`
      : `${student.paidTargetMonths}/6 bulan terbayar (Jan–Jun)`;
    return [
      `Status SPP ${student.nama} (BSI ${student.bsi}): ${statusText}.`,
      `Nominal/Kategori: ${student.sppNominal || '-'}. Sudah dibayarkan: ${student.sppSudahDibayarkan || 'Rp 0'}.`,
      paidMonths.length > 0
        ? `Bulan lunas (Jan–Jun): ${paidMonths.join(', ')}.`
        : 'Belum ada bulan Jan–Jun yang tercatat lunas.',
      unpaidMonths.length > 0 && !student.isBeasiswa
        ? `Belum lunas: ${unpaidMonths.join(', ')}.`
        : '',
    ]
      .filter(Boolean)
      .join(' ');
  }

  if (q.includes('tunggak') || q.includes('nunggak') || q.includes('tagihan')) {
    return `${nunggak.label}: ${nunggak.value}. Keterangan SPP sudah dibayarkan: ${
      student.sppSudahDibayarkanKet || '-'
    }. Total tagihan SPP tercatat: ${student.tagihanSpp || '-'}.`;
  }

  if (q.includes('her') || q.includes('boarding') || q.includes('naik kelas')) {
    const passInfo = showBoardingPass
      ? 'Pratinjau Boarding Pass HER Kelas saat ini tersedia untuk diunduh sebagai JPEG di halaman Beranda atau Keuangan.'
      : 'Pratinjau Boarding Pass HER Kelas saat ini sedang disembunyikan oleh Admin.';
    return `HER NAIK KELAS ${student.nama}: ${student.herNaikKelas || '-'}. Status HER: ${
      student.sudahHer || 'Belum tercatat'
    }. Nominal HER Kelas: ${student.herKelas || '-'}. ${passInfo}`;
  }

  if (q.includes('saldo') || q.includes('cashless') || q.includes('sicashless') || q.includes('uang')) {
    const noSiCashless = student.siCashless && student.siCashless.trim() !== '-' ? student.siCashless : '-';
    const saldoVal =
      student.saldoCashless && student.saldoCashless.trim() !== '-'
        ? student.saldoCashless
        : 'Belum tersedia pada sinkronisasi terakhir.';
    return `No. SiCashless ${student.nama}: ${noSiCashless}. Nominal Saldo Cashless: ${saldoVal}`;
  }

  if (q.includes('tahfidz') || q.includes('hafalan') || q.includes('juz') || q.includes('quran') || q.includes('tahsin')) {
    return `Capaian Tahfidz: ${profile.tahfidzPercent}% (${profile.tahfidzJuzCompleted} Juz · ${profile.tahfidzTotalAyat} ayat). Setoran terakhir: ${profile.tahfidzLastSurah}. Target berikutnya: ${profile.tahfidzNextTarget}. Program Tahsin: ${profile.tahsinLevel} (${profile.tahsinCompletedModules}/${profile.tahsinTotalModules} modul selesai).`;
  }

  if (q.includes('hadir') || q.includes('kehadiran') || q.includes('absen') || q.includes('belajar')) {
    const schoolPct = Math.round(
      (profile.schoolAttendanceDone / Math.max(1, profile.schoolAttendanceTotal)) * 100
    );
    const pesantrenPct = Math.round(
      (profile.pesantrenAttendanceDone / Math.max(1, profile.pesantrenAttendanceTotal)) * 100
    );
    return `Rekap kehadiran ${student.nama}: Pembelajaran Sekolah ${profile.schoolAttendanceDone}/${profile.schoolAttendanceTotal} sesi (${schoolPct}%), Kegiatan Kepesantrenan ${profile.pesantrenAttendanceDone}/${profile.pesantrenAttendanceTotal} sesi (${pesantrenPct}%).`;
  }

  if (q.includes('prestasi') || q.includes('izin') || q.includes('sehat') || q.includes('kesehatan')) {
    const presText =
      profile.prestasi.length > 0
        ? `Prestasi terbaru: ${profile.prestasi[0].title} (${profile.prestasi[0].level}).`
        : 'Belum ada data prestasi tercatat.';
    const izinText =
      profile.perizinan.length > 0
        ? `Catatan perizinan/kesehatan terbaru: ${profile.perizinan[0].type} (${profile.perizinan[0].status}) — ${profile.perizinan[0].note}`
        : 'Tidak ada catatan perizinan aktif.';
    return `${presText} ${izinText}`;
  }

  if (q.includes('agenda') || q.includes('pengumuman') || q.includes('jadwal')) {
    const nextAgenda = content.agenda[0];
    return nextAgenda
      ? `Agenda terdekat: ${nextAgenda.title} pada ${nextAgenda.date} (${nextAgenda.time}) di ${nextAgenda.location}. Total ${content.announcements.length} pengumuman aktif tersedia di Beranda.`
      : 'Belum ada agenda terjadwal saat ini.';
  }

  return `Ringkasan data ${student.nama} (${student.kelas || '-'} · BSI ${student.bsi}): SPP terbayar ${
    student.paidTargetMonths
  }/6 bulan (Jan–Jun), ${nunggak.label} ${nunggak.value}, HER NAIK KELAS ${
    student.herNaikKelas || '-'
  }, Tahfidz ${profile.tahfidzJuzCompleted} Juz (${profile.tahfidzPercent}%), Kehadiran Sekolah ${
    profile.schoolAttendanceDone
  }/${profile.schoolAttendanceTotal} sesi. Ketik kata kunci seperti "SPP", "tunggakan", "HER", "SiCashless", "tahfidz", "kehadiran", atau "agenda".`;
}

export function SantriDashboardSection({
  student,
  config,
  herPassSettings,
  portalContent,
  portalProfile,
  themeMode,
  onThemeModeChange,
}: SantriDashboardSectionProps) {
  const [mainView, setMainView] = useState<DashboardMainView>('beranda');
  const [reportSubTab, setReportSubTab] = useState<ReportSubTab>('pembelajaran');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cardMode, setCardMode] = useState<'identitas' | 'saldo'>('identitas');
  const [periodMode, setPeriodMode] = useState<'genap' | 'ganjil'>('genap');
  const [showGanjil, setShowGanjil] = useState(false);
  const [photoError, setPhotoError] = useState(false);

  // Modals for Pengumuman & Berita
  const [activeAnnouncement, setActiveAnnouncement] = useState<PortalAnnouncement | null>(null);
  const [activeNews, setActiveNews] = useState<PortalNewsItem | null>(null);

  // Tanya Data deterministic lookup state
  const [lookupInput, setLookupInput] = useState('');
  const [lookupMessages, setLookupMessages] = useState<LookupMessage[]>([
    {
      id: 'init-msg',
      question: `Ringkasan data ${student.nama}`,
      answer: buildDeterministicAnswer(
        'ringkasan',
        student,
        portalProfile,
        portalContent,
        config.showWalsanBoardingPass !== false
      ),
    },
  ]);

  const firstName = useMemo(() => {
    const parts = student.nama.trim().split(/\s+/);
    return parts[0] || student.nama;
  }, [student.nama]);

  const nunggakDisplay = formatJumlahNunggakDisplay(student.jumlahNunggak);
  const showBoardingPassPreview = config.showWalsanBoardingPass !== false;
  const schoolPct = Math.round(
    (portalProfile.schoolAttendanceDone / Math.max(1, portalProfile.schoolAttendanceTotal)) * 100
  );
  const pesantrenPct = Math.round(
    (portalProfile.pesantrenAttendanceDone / Math.max(1, portalProfile.pesantrenAttendanceTotal)) *
      100
  );
  const sppProgressPct = student.isBeasiswa
    ? 100
    : Math.min(100, Math.round((student.paidTargetMonths / Math.max(1, SPP_TARGET_MONTHS.length)) * 100));
  const tahsinPct = Math.min(
    100,
    Math.round(
      (portalProfile.tahsinCompletedModules / Math.max(1, portalProfile.tahsinTotalModules)) * 100
    )
  );

  function jumpToReport(subTab: ReportSubTab) {
    setReportSubTab(subTab);
    setMainView('laporan');
    setDrawerOpen(false);
  }

  function jumpToMain(view: DashboardMainView) {
    setMainView(view);
    setDrawerOpen(false);
  }

  function handleAskQuestion(questionText: string) {
    const clean = questionText.trim();
    if (!clean) return;
    const answer = buildDeterministicAnswer(
      clean,
      student,
      portalProfile,
      portalContent,
      showBoardingPassPreview
    );
    setLookupMessages((prev) => [
      { id: `qa-${Date.now()}`, question: clean, answer },
      ...prev,
    ]);
    setLookupInput('');
  }

  function handleLookupSubmit(e: FormEvent) {
    e.preventDefault();
    handleAskQuestion(lookupInput);
  }

  const menuVisibility: PortalMenuVisibility = {
    ...DEFAULT_PORTAL_MENU_VISIBILITY,
    ...(config.menuVisibility ?? {}),
  };

  const allQuickMenus: Array<{
    key: PortalMenuKey;
    id: string;
    label: string;
    icon: typeof ClipboardCheck;
    onClick: () => void;
  }> = [
    {
      key: 'pembelajaran',
      id: 'qm-pembelajaran',
      label: 'Pembelajaran',
      icon: ClipboardCheck,
      onClick: () => jumpToReport('pembelajaran'),
    },
    {
      key: 'tahfidz',
      id: 'qm-tahfidz-tahsin',
      label: 'Tahfidz & Tahsin',
      icon: Sparkles,
      onClick: () => jumpToReport('tahfidz'),
    },
    {
      key: 'keuangan',
      id: 'qm-keuangan',
      label: 'Keuangan & SPP',
      icon: CreditCard,
      onClick: () => jumpToMain('keuangan'),
    },
    {
      key: 'boarding',
      id: 'qm-boarding',
      label: 'HER & Pass',
      icon: Plane,
      onClick: () => jumpToMain('keuangan'),
    },
    {
      key: 'prestasi',
      id: 'qm-prestasi',
      label: 'Prestasi',
      icon: Award,
      onClick: () => jumpToReport('prestasi'),
    },
    {
      key: 'agenda',
      id: 'qm-agenda',
      label: 'Agenda',
      icon: Calendar,
      onClick: () => jumpToReport('agenda'),
    },
    {
      key: 'perizinan',
      id: 'qm-perizinan',
      label: 'Perizinan',
      icon: ShieldCheck,
      onClick: () => jumpToReport('perizinan'),
    },
    {
      key: 'tanya',
      id: 'qm-tanya',
      label: 'Tanya Data',
      icon: FileSearch,
      onClick: () => jumpToMain('tanya'),
    },
    {
      key: 'akun',
      id: 'qm-akun',
      label: 'Tampilan',
      icon: User,
      onClick: () => jumpToMain('akun'),
    },
  ];

  const quickMenus = allQuickMenus.filter((menu) =>
    menu.key === 'tahfidz'
      ? menuVisibility.tahfidz !== false || menuVisibility.tahsin !== false
      : menuVisibility[menu.key] !== false
  );

  const hasAnyReportMenu =
    menuVisibility.pembelajaran ||
    menuVisibility.tahfidz ||
    menuVisibility.tahsin ||
    menuVisibility.prestasi ||
    menuVisibility.agenda ||
    menuVisibility.perizinan;

  const mainNavItems: Array<{ id: DashboardMainView; label: string; icon: typeof Home }> = [
    { id: 'beranda', label: 'Beranda', icon: Home },
    ...(menuVisibility.keuangan || menuVisibility.boarding
      ? [{ id: 'keuangan' as const, label: 'Keuangan', icon: CreditCard }]
      : []),
    ...(menuVisibility.tanya
      ? [{ id: 'tanya' as const, label: 'Tanya Data', icon: FileSearch }]
      : []),
    ...(hasAnyReportMenu
      ? [{ id: 'laporan' as const, label: 'Laporan', icon: BarChart3 }]
      : []),
    ...(menuVisibility.akun ? [{ id: 'akun' as const, label: 'Akun', icon: User }] : []),
  ];

  const resolvedMainView: DashboardMainView = mainNavItems.some((item) => item.id === mainView)
    ? mainView
    : 'beranda';

  return (
    <section className="animate-fade-up space-y-5 pb-24 md:pb-6">
      {/* Top Greeting Bar + Hamburger + Card Mode + Period Switcher */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Buka Menu Portal Santri"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 transition hover:border-teal-600 hover:text-teal-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-teal-500"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="min-w-0">
              <p className="text-[11px] font-medium text-teal-700 dark:text-teal-400">
                Dashboard Santri · {student.kelas || 'Kelas -'}
              </p>
              <h2 className="truncate text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-slate-100">
                Assalamu&apos;alaikum, {firstName}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Identitas | Saldo Toggle */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setCardMode('identitas')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                  cardMode === 'identitas'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <IdCard className="h-3.5 w-3.5" />
                <span>Identitas</span>
              </button>
              <button
                type="button"
                onClick={() => setCardMode('saldo')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                  cardMode === 'saldo'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Wallet className="h-3.5 w-3.5" />
                <span>Saldo</span>
              </button>
            </div>

            {/* Period Toggle */}
            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <button
                type="button"
                onClick={() => setPeriodMode((p) => (p === 'genap' ? 'ganjil' : 'genap'))}
                aria-label="Periode sebelumnya"
                className="rounded p-0.5 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-1 font-mono text-[11px] whitespace-nowrap">
                {periodMode === 'genap' ? 'Jan–Jun 2027' : 'Jul–Des 2026'}
              </span>
              <button
                type="button"
                onClick={() => setPeriodMode((p) => (p === 'genap' ? 'ganjil' : 'genap'))}
                aria-label="Periode berikutnya"
                className="rounded p-0.5 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Desktop Sub-Navigation — Glassy Navigation Tabs V5 */}
        <nav
          aria-label="Navigasi Dashboard Santri"
          className="mt-4 hidden border-t border-slate-100 pt-3 md:flex dark:border-slate-800"
        >
          <GlassyNavTabs<DashboardMainView>
            ariaLabel="Tab Navigasi Dashboard Santri"
            activeId={resolvedMainView}
            onChange={setMainView}
            items={mainNavItems}
          />
        </nav>
      </div>

      {/* VIEW 1: BERANDA */}
      {resolvedMainView === 'beranda' && (
        <div className="space-y-5">
          {/* Dashboard V35 Bento Hero Row: Primary Card + Companion KPI Stack */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
            {/* Hero Identitas / Saldo Card */}
            <div className="dash-v35-card relative flex flex-col justify-between overflow-hidden rounded-2xl border border-teal-800/30 bg-gradient-to-br from-teal-900 via-teal-700 to-emerald-700 p-5 text-white shadow-sm sm:p-6 lg:col-span-8">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-20 -right-16 h-56 w-56 rounded-full bg-emerald-300/15 blur-2xl"
              />
              {cardMode === 'identitas' ? (
                <div className="relative z-10 flex h-full flex-col justify-between gap-5">
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div className="flex items-center gap-4">
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/30 bg-white/15 font-display text-lg font-bold shadow-xs transition-transform duration-300 hover:scale-105 sm:h-18 sm:w-18">
                        {student.linkFoto && !photoError ? (
                          <img
                            src={student.linkFoto}
                            alt={student.nama}
                            referrerPolicy="no-referrer"
                            onError={() => setPhotoError(true)}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span>{getInitials(student.nama)}</span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-teal-100">
                          {student.kelas || 'Kelas -'} · BSI {student.bsi}
                        </p>
                        <h3 className="mt-0.5 text-lg font-bold tracking-tight sm:text-2xl">
                          {student.nama}
                        </h3>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-teal-50/90">
                          <span>Program: {student.kodeStatus || student.sppNominal || 'Reguler'}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            HER:{' '}
                            {student.herNaikKelas && student.herNaikKelas.trim() !== ''
                              ? student.herNaikKelas
                              : '-'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl border border-white/20 bg-black/20 px-4 py-3 text-left backdrop-blur-xs sm:text-right">
                      <p className="text-[11px] text-teal-100">Status SPP (Jan–Jun)</p>
                      <p className="mt-0.5 font-mono text-sm font-bold tabular-nums">
                        {student.isBeasiswa
                          ? `Program Khusus (${student.kodeStatus || student.sppNominal})`
                          : student.paidTargetMonths === SPP_TARGET_MONTHS.length
                            ? 'Lunas Jan–Jun (6/6)'
                            : `Terbayar ${student.paidTargetMonths}/6 Bulan`}
                      </p>
                      <p className="mt-0.5 text-[11px] text-emerald-200">
                        {nunggakDisplay.label}: {nunggakDisplay.value}
                      </p>
                    </div>
                  </div>

                  {/* Animated SPP Completion Progress Strip */}
                  <div className="space-y-1.5 border-t border-white/15 pt-3.5">
                    <div className="flex items-center justify-between text-[11px] font-medium text-teal-50">
                      <span>Progres Pelunasan Semester Genap (Jan–Jun)</span>
                      <span className="font-mono font-bold tabular-nums">{sppProgressPct}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-white/20">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-200 to-white transition-all duration-500 ease-out"
                        style={{ width: `${sppProgressPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="relative z-10 flex h-full flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div>
                    <p className="text-xs font-medium text-teal-100">
                      SiCashless ·{' '}
                      <span className="font-mono">
                        {student.siCashless && student.siCashless.trim() !== '-'
                          ? student.siCashless
                          : '-'}
                      </span>
                    </p>
                    <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums sm:text-3xl">
                      {student.saldoCashless && student.saldoCashless.trim() !== '-'
                        ? student.saldoCashless
                        : 'Belum tersedia'}
                    </p>
                    <p className="mt-1 text-xs text-teal-100/90">
                      Saldo Cashless · {student.nama}
                    </p>
                  </div>
                  {(menuVisibility.keuangan || menuVisibility.boarding) && (
                    <button
                      type="button"
                      onClick={() => setMainView('keuangan')}
                      className="dash-v35-tile inline-flex items-center gap-1.5 self-start rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-teal-800 whitespace-nowrap shrink-0 hover:bg-teal-50 sm:self-center"
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      <span>Lihat Keuangan & SPP</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Companion KPI Bento Stack */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-4 lg:grid-cols-1">
              <button
                type="button"
                onClick={() => jumpToReport('pembelajaran')}
                className="dash-v35-card group flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <span>Kehadiran Sekolah</span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-teal-600 opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100 dark:text-teal-400" />
                  </div>
                  <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {schoolPct}%
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {portalProfile.schoolAttendanceDone}/{portalProfile.schoolAttendanceTotal} sesi · Pesantren {pesantrenPct}%
                  </p>
                </div>
                <div
                  className="flex h-13 w-13 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums text-teal-800 dark:text-teal-200"
                  style={{
                    background: `conic-gradient(#0f766e ${schoolPct * 3.6}deg, rgba(148,163,184,0.22) 0deg)`,
                  }}
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[11px] dark:bg-slate-900">
                    {schoolPct}%
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => jumpToReport('tahfidz')}
                className="dash-v35-card group flex flex-col justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white p-4 text-left dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex w-full items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <span>Tahfidz &amp; Tahsin</span>
                      <ArrowUpRight className="h-3.5 w-3.5 text-emerald-600 opacity-0 transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100 dark:text-emerald-400" />
                    </div>
                    <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {portalProfile.tahfidzJuzCompleted} Juz · {portalProfile.tahfidzPercent}%
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                    Tahsin {tahsinPct}%
                  </span>
                </div>
                <div className="grid w-full grid-cols-2 gap-2">
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-teal-600 transition-all duration-500"
                      style={{ width: `${Math.min(100, Math.max(0, portalProfile.tahfidzPercent))}%` }}
                    />
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                      style={{ width: `${tahsinPct}%` }}
                    />
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* Semua Menu Quick Tiles */}
          {quickMenus.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <WordRevealTitle
                  as="h3"
                  text="Semua Menu"
                  className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                />
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Akses Cepat Portal Santri
                </span>
              </div>
              <div className="mt-3.5 grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-5">
                {quickMenus.map((menu) => {
                  const Icon = menu.icon;
                  return (
                    <button
                      key={menu.id}
                      type="button"
                      onClick={menu.onClick}
                      className="dash-v35-tile flex min-h-[82px] flex-col items-center justify-center gap-2 rounded-xl border border-slate-100 bg-slate-50/75 px-2.5 py-3 text-center hover:border-teal-600/45 hover:bg-teal-50/60 dark:border-slate-800 dark:bg-slate-800/50 dark:hover:border-teal-500/50 dark:hover:bg-teal-950/35"
                    >
                      <span className="dash-v35-icon flex h-9 w-9 items-center justify-center rounded-xl bg-white text-teal-700 shadow-xs dark:bg-slate-900 dark:text-teal-400">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="text-[11px] font-medium leading-tight text-slate-700 dark:text-slate-200">
                        {menu.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Pesan / Sambutan Pimpinan */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-400">
                <Quote className="h-4 w-4" />
              </div>
              <div>
                <WordRevealTitle
                  as="h3"
                  text={portalContent.welcomeHeadline}
                  className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                />
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {portalContent.welcomeSubtext}
                </p>
                {portalContent.leadershipQuote.trim() && (
                  <blockquote className="mt-2.5 text-xs leading-relaxed text-slate-700 italic dark:text-slate-300">
                    &ldquo;{portalContent.leadershipQuote}&rdquo;
                  </blockquote>
                )}
                <p className="mt-1.5 text-[11px] font-semibold text-teal-700 dark:text-teal-400">
                  {portalContent.leadershipAuthor} · {portalContent.leadershipRole}
                </p>
              </div>
            </div>
          </div>

          {/* Preserved Full SPP & HER Boarding Pass Module directly on Beranda */}
          <article className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            {/* Flat 4-metric financial strip */}
            <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 border-b border-slate-200 sm:grid-cols-4 sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800">
              <div className="p-4 sm:px-5">
                <p className="text-xs text-slate-500 dark:text-slate-400">SPP Bulanan / Kategori</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {student.sppNominal || '-'}
                </p>
              </div>
              <div className="p-4 sm:px-5">
                <p className="text-xs text-slate-500 dark:text-slate-400">Sudah Dibayarkan</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {student.sppSudahDibayarkan || 'Rp 0'}
                </p>
              </div>
              <div className="p-4 sm:px-5">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {nunggakDisplay.label}
                </p>
                <p
                  className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                    nunggakDisplay.isAdvanceCredit
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : nunggakDisplay.value === '0'
                        ? 'text-slate-900 dark:text-slate-100'
                        : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {nunggakDisplay.value}
                </p>
              </div>
              <div className="p-4 sm:px-5">
                <p className="text-xs text-slate-500 dark:text-slate-400">SPP SUDAH DIBAYARKAN</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {student.sppSudahDibayarkanKet || '-'}
                </p>
              </div>
            </div>

            <div className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {periodMode === 'genap'
                    ? 'Rincian Pembayaran SPP (Januari – Juni)'
                    : 'Rincian Pembayaran SPP Semester Ganjil (Juli – Desember)'}
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Tampilan Read-Only Wali Santri
                </span>
              </div>

              {periodMode === 'genap' ? (
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
                  {SPP_TARGET_MONTHS.map((month) => {
                    const rawVal = student.payments[month];
                    const settled = isSettledValue(rawVal);

                    return (
                      <div
                        key={month}
                        className={`dash-v35-tile rounded-xl border p-3.5 ${
                          settled
                            ? 'border-emerald-200 bg-emerald-50/50 hover:border-emerald-400 dark:border-emerald-900/70 dark:bg-emerald-950/30'
                            : 'border-slate-200 bg-slate-50/70 hover:border-slate-400 dark:border-slate-800 dark:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold tracking-wide text-slate-700 dark:text-slate-200">
                            {month}
                          </span>
                          {settled ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Clock className="h-4 w-4 text-slate-400" />
                          )}
                        </div>
                        <p
                          className={`mt-2.5 truncate font-mono text-xs font-medium tabular-nums ${
                            settled
                              ? 'text-emerald-800 dark:text-emerald-300'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                          title={settled ? rawVal : 'Belum terdata'}
                        >
                          {settled ? rawVal : 'Belum Lunas'}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
                  {SEMESTER_GANJIL_MONTHS.map((month) => {
                    const rawVal = student.semesterGanjil[month];
                    const settled = isSettledValue(rawVal);
                    return (
                      <div
                        key={month}
                        className={`dash-v35-tile rounded-xl border p-3.5 ${
                          settled
                            ? 'border-emerald-200 bg-emerald-50/50 hover:border-emerald-400 dark:border-emerald-900/70 dark:bg-emerald-950/30'
                            : 'border-slate-200 bg-slate-50/70 hover:border-slate-400 dark:border-slate-800 dark:bg-slate-800/50'
                        }`}
                      >
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                          {month}
                        </div>
                        <p className="mt-2.5 truncate font-mono text-xs font-medium tabular-nums text-slate-700 dark:text-slate-300">
                          {settled ? rawVal : '-'}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Collapsible Semester Ganjil history when in Jan-Jun */}
              {periodMode === 'genap' && (
                <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowGanjil((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 transition hover:text-teal-700 dark:text-slate-300 dark:hover:text-teal-400"
                  >
                    {showGanjil ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                    <span>Riwayat Pembayaran Semester Ganjil (Juli – Desember)</span>
                  </button>

                  {showGanjil && (
                    <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-6">
                      {SEMESTER_GANJIL_MONTHS.map((month) => {
                        const rawVal = student.semesterGanjil[month];
                        const settled = isSettledValue(rawVal);
                        return (
                          <div
                            key={month}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/60"
                          >
                            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {month}
                            </div>
                            <div className="mt-1 truncate font-mono text-xs tabular-nums text-slate-800 dark:text-slate-200">
                              {settled ? rawVal : '-'}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Pratinjau Boarding Pass HER Kelas (Controlled by Admin "Look" toggle) */}
              {showBoardingPassPreview && (
                <div className="mt-6">
                  <BoardingPassPreviewBox student={student} herPassSettings={herPassSettings} />
                </div>
              )}

              {/* WhatsApp confirmation footer */}
              {config.contactWhatsapp && (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <span>Ada ketidaksesuaian catatan pembayaran?</span>
                  <a
                    href={`https://wa.me/${config.contactWhatsapp.replace(/[^0-9]/g, '').replace(/^0/, '62')}?text=${encodeURIComponent(
                      `Assalamu'alaikum Admin, saya wali santri dari ${student.nama} (BSI: ${student.bsi}) ingin konfirmasi data SPP.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-medium text-teal-700 hover:underline dark:text-teal-400"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Konfirmasi Staf Adm</span>
                  </a>
                </div>
              )}
            </div>
          </article>

          {/* Kehadiran Ring + 6-Month Trend & Capaian Qur'an Summary */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="dash-v35-card rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Rekap Kehadiran & Tren 6 Bulan
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Sekolah {schoolPct}% · Kepesantrenan {pesantrenPct}%
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => jumpToReport('pembelajaran')}
                  className="inline-flex items-center gap-0.5 text-xs font-semibold text-teal-700 transition hover:translate-x-0.5 hover:underline dark:text-teal-400"
                >
                  <span>Detail</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="mt-4 flex items-center gap-4">
                <div
                  className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums text-teal-800 dark:text-teal-200"
                  style={{
                    background: `conic-gradient(#0f766e ${schoolPct * 3.6}deg, rgba(148,163,184,0.22) 0deg)`,
                  }}
                >
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white dark:bg-slate-900">
                    {schoolPct}%
                  </span>
                </div>

                <div className="flex flex-1 items-end justify-between gap-2 pt-2">
                  {portalProfile.monthlyAttendanceTrend.map((bar) => (
                    <div
                      key={bar.month}
                      className="dash-v35-bar-col flex flex-1 flex-col items-center gap-1"
                    >
                      <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                        {bar.percent}%
                      </span>
                      <div className="flex h-16 w-full items-end overflow-hidden rounded-md bg-slate-100 dark:bg-slate-800">
                        <div
                          className="dash-v35-bar w-full rounded-md bg-gradient-to-t from-teal-700 to-emerald-500"
                          style={{
                            height: `${bar.percent > 0 ? Math.min(100, Math.max(8, bar.percent)) : 0}%`,
                          }}
                        />
                      </div>
                      <span className="text-[10px] font-medium text-slate-600 dark:text-slate-400">
                        {bar.month}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="dash-v35-card rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Capaian Al-Qur&apos;an (Tahfidz & Tahsin)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {portalProfile.tahfidzJuzCompleted} Juz ({portalProfile.tahfidzPercent}%) ·{' '}
                    {portalProfile.tahfidzTotalAyat} Ayat
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => jumpToReport('tahfidz')}
                  className="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
                >
                  Lihat Tahfidz &amp; Tahsin
                </button>
              </div>

              <div className="mt-4 space-y-3">
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Setoran Tahfidz Terakhir
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {portalProfile.tahfidzLastSurah}
                  </p>
                  <p className="mt-0.5 text-[11px] text-teal-700 dark:text-teal-400">
                    Target berikutnya: {portalProfile.tahfidzNextTarget}
                  </p>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-300">
                    {portalProfile.tahsinLevel}
                  </span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {portalProfile.tahsinCompletedModules}/{portalProfile.tahsinTotalModules} Modul
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Pengumuman & Berita Pesantren */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="dash-v35-card rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Pengumuman Pesantren
              </h3>
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {portalContent.announcements.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Belum ada pengumuman pesantren.
                  </p>
                ) : (
                  portalContent.announcements.map((ann) => (
                    <button
                      key={ann.id}
                      type="button"
                      onClick={() => setActiveAnnouncement(ann)}
                      className="dash-v35-row group flex w-full items-center justify-between gap-3 rounded-lg px-2 py-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-teal-700 dark:text-teal-400">
                            {ann.category}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{ann.date}</span>
                        </div>
                        <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {ann.title}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                          {ann.body}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-teal-600 dark:text-slate-600 dark:group-hover:text-teal-400" />
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="dash-v35-card rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Berita & Kabar Pesantren
              </h3>
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {portalContent.news.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Belum ada berita atau kabar terbaru.
                  </p>
                ) : (
                  portalContent.news.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveNews(item)}
                      className="dash-v35-row group flex w-full items-start justify-between gap-3 rounded-lg px-2 py-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-teal-700 transition-transform duration-200 group-hover:scale-105 dark:bg-slate-800 dark:text-teal-400">
                          <Newspaper className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-semibold text-teal-700 dark:text-teal-400">
                              {item.tag}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{item.date}</span>
                          </div>
                          <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {item.title}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                            {item.summary}
                          </p>
                        </div>
                      </div>
                      <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-slate-300 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-teal-600 dark:text-slate-600 dark:group-hover:text-teal-400" />
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: KEUANGAN */}
      {resolvedMainView === 'keuangan' && (
        <div className="space-y-5">
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center dark:border-slate-800 dark:bg-slate-900">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                SiCashless ·{' '}
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                  {student.siCashless && student.siCashless.trim() !== '-'
                    ? student.siCashless
                    : '-'}
                </span>
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {student.saldoCashless && student.saldoCashless.trim() !== '-'
                  ? student.saldoCashless
                  : 'Belum tersedia'}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs text-slate-500 dark:text-slate-400">HER NAIK KELAS</p>
              <p className="mt-1 text-sm font-semibold text-teal-700 dark:text-teal-400">
                {student.herNaikKelas && student.herNaikKelas.trim() !== ''
                  ? student.herNaikKelas
                  : '-'}
              </p>
            </div>
          </div>

          <article className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 border-b border-slate-200 sm:grid-cols-4 sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800">
              <div className="p-4 sm:px-5">
                <p className="text-xs text-slate-500 dark:text-slate-400">SPP Bulanan / Kategori</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {student.sppNominal || '-'}
                </p>
              </div>
              <div className="p-4 sm:px-5">
                <p className="text-xs text-slate-500 dark:text-slate-400">Sudah Dibayarkan</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {student.sppSudahDibayarkan || 'Rp 0'}
                </p>
              </div>
              <div className="p-4 sm:px-5">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {nunggakDisplay.label}
                </p>
                <p
                  className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                    nunggakDisplay.isAdvanceCredit
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : nunggakDisplay.value === '0'
                        ? 'text-slate-900 dark:text-slate-100'
                        : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {nunggakDisplay.value}
                </p>
              </div>
              <div className="p-4 sm:px-5">
                <p className="text-xs text-slate-500 dark:text-slate-400">SPP SUDAH DIBAYARKAN</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {student.sppSudahDibayarkanKet || '-'}
                </p>
              </div>
            </div>

            <div className="p-5 sm:p-6">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Pembayaran SPP Semester Genap (Januari – Juni)
              </h3>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
                {SPP_TARGET_MONTHS.map((month) => {
                  const rawVal = student.payments[month];
                  const settled = isSettledValue(rawVal);
                  return (
                    <div
                      key={month}
                      className={`dash-v35-tile rounded-xl border p-3.5 ${
                        settled
                          ? 'border-emerald-200 bg-emerald-50/50 hover:border-emerald-400 dark:border-emerald-900/70 dark:bg-emerald-950/30'
                          : 'border-slate-200 bg-slate-50/70 hover:border-slate-400 dark:border-slate-800 dark:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                          {month}
                        </span>
                        {settled ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Clock className="h-4 w-4 text-slate-400" />
                        )}
                      </div>
                      <p
                        className={`mt-2.5 truncate font-mono text-xs font-medium tabular-nums ${
                          settled
                            ? 'text-emerald-800 dark:text-emerald-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {settled ? rawVal : 'Belum Lunas'}
                      </p>
                    </div>
                  );
                })}
              </div>

              <h4 className="mt-6 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Riwayat Semester Ganjil (Juli – Desember)
              </h4>
              <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-6">
                {SEMESTER_GANJIL_MONTHS.map((month) => {
                  const rawVal = student.semesterGanjil[month];
                  const settled = isSettledValue(rawVal);
                  return (
                    <div
                      key={month}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/60"
                    >
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {month}
                      </div>
                      <div className="mt-1 truncate font-mono text-xs tabular-nums text-slate-800 dark:text-slate-200">
                        {settled ? rawVal : '-'}
                      </div>
                    </div>
                  );
                })}
              </div>

              {showBoardingPassPreview && (
                <div className="mt-6">
                  <BoardingPassPreviewBox student={student} herPassSettings={herPassSettings} />
                </div>
              )}

              {config.contactWhatsapp && (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <span>Ada ketidaksesuaian catatan pembayaran atau HER?</span>
                  <a
                    href={`https://wa.me/${config.contactWhatsapp.replace(/[^0-9]/g, '').replace(/^0/, '62')}?text=${encodeURIComponent(
                      `Assalamu'alaikum Admin, saya wali santri dari ${student.nama} (BSI: ${student.bsi}) ingin konfirmasi data SPP/HER.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-medium text-teal-700 hover:underline dark:text-teal-400"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Konfirmasi Staf Adm</span>
                  </a>
                </div>
              )}
            </div>
          </article>
        </div>
      )}

      {/* VIEW 3: TANYA DATA (Deterministic Record Lookup) */}
      {resolvedMainView === 'tanya' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Tanya Data Santri
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Pencarian cepat langsung dari catatan resmi {student.nama} (BSI {student.bsi}).
          </p>

          <div className="mt-4 flex flex-wrap gap-1.5">
            {[
              'Status SPP Jan–Jun?',
              'Apakah ada tunggakan?',
              'HER NAIK KELAS & Boarding Pass?',
              'No. SiCashless & Saldo?',
              'Capaian Tahfidz saat ini?',
              'Rekap Kehadiran?',
              'Prestasi & Perizinan?',
            ].map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => handleAskQuestion(prompt)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition hover:border-teal-600 hover:text-teal-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-teal-500"
              >
                {prompt}
              </button>
            ))}
          </div>

          <form onSubmit={handleLookupSubmit} className="mt-4 flex gap-2">
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="Ketik topik: SPP, tunggakan, HER, SiCashless, tahfidz, kehadiran, agenda..."
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-teal-700 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition hover:bg-teal-800"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Cek</span>
            </button>
          </form>

          <div className="mt-5 space-y-3">
            {lookupMessages.map((msg) => (
              <div
                key={msg.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/50"
              >
                <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                  {msg.question}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                  {msg.answer}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VIEW 4: LAPORAN */}
      {resolvedMainView === 'laporan' && (
        <SantriReportsTab
          activeSubTab={reportSubTab}
          onSubTabChange={setReportSubTab}
          portalProfile={portalProfile}
          portalContent={portalContent}
          menuVisibility={menuVisibility}
        />
      )}

      {/* VIEW 5: AKUN & TAMPILAN */}
      {resolvedMainView === 'akun' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Identitas Resmi Santri
            </h3>
            <dl className="mt-4 divide-y divide-slate-100 text-xs dark:divide-slate-800">
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Nama Lengkap</dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100">{student.nama}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Nomor BSI</dt>
                <dd className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {student.bsi}
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Rekening BSIVA</dt>
                <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {student.rekBsiva || student.bsi}
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">SiCashless</dt>
                <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {student.siCashless && student.siCashless.trim() !== '-'
                    ? student.siCashless
                    : '-'}
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Kelas</dt>
                <dd className="font-semibold text-slate-900 dark:text-slate-100">
                  {student.kelas || '-'}
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Kategori / Nominal SPP</dt>
                <dd className="font-mono text-slate-900 dark:text-slate-100">
                  {student.sppNominal || '-'}
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">SPP SUDAH DIBAYARKAN</dt>
                <dd className="font-semibold text-teal-700 dark:text-teal-400">
                  {student.sppSudahDibayarkanKet || student.sppSudahDibayarkan || '-'}
                </dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">HER NAIK KELAS</dt>
                <dd className="text-slate-900 dark:text-slate-100">
                  {student.herNaikKelas && student.herNaikKelas.trim() !== ''
                    ? student.herNaikKelas
                    : '-'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Gaya UI & Tema Aplikasi
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Pilih gaya tampilan Manga (default), Dark Mode, atau Liquid Glass.
            </p>

            <div className="mt-4 grid grid-cols-3 gap-2.5">
              {(
                [
                  { id: 'manga', label: 'Manga', icon: PenTool },
                  { id: 'dark', label: 'Dark Mode', icon: Moon },
                  { id: 'liquid-glass', label: 'Liquid Glass', icon: Droplets },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = themeMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onThemeModeChange(opt.id)}
                    className={`dash-v35-tile flex flex-col items-center gap-2 rounded-xl border px-3 py-4 text-xs font-semibold ${
                      active
                        ? 'border-teal-700 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-300'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SLIDE-OUT HAMBURGER DRAWER */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <aside
            aria-label="Menu Dashboard Santri"
            className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                  Portal Wali Santri
                </p>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {student.nama}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Tutup Menu"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex-1 space-y-1 overflow-y-auto text-xs font-medium">
              <button
                type="button"
                onClick={() => jumpToMain('beranda')}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Home className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                <span>Beranda Utama</span>
              </button>
              {menuVisibility.pembelajaran && (
                <button
                  type="button"
                  onClick={() => jumpToReport('pembelajaran')}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ClipboardCheck className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>Pembelajaran Sekolah & Pesantren</span>
                </button>
              )}
              {(menuVisibility.tahfidz || menuVisibility.tahsin) && (
                <button
                  type="button"
                  onClick={() => jumpToReport('tahfidz')}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Sparkles className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>Tahfidz &amp; Tahsin (30 Juz)</span>
                </button>
              )}
              {menuVisibility.prestasi && (
                <button
                  type="button"
                  onClick={() => jumpToReport('prestasi')}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Award className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>Prestasi Santri</span>
                </button>
              )}
              {(menuVisibility.keuangan || menuVisibility.boarding) && (
                <button
                  type="button"
                  onClick={() => jumpToMain('keuangan')}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <CreditCard className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>Keuangan, SPP & Boarding Pass</span>
                </button>
              )}
              {menuVisibility.agenda && (
                <button
                  type="button"
                  onClick={() => jumpToReport('agenda')}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Calendar className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>Agenda Santri</span>
                </button>
              )}
              {menuVisibility.perizinan && (
                <button
                  type="button"
                  onClick={() => jumpToReport('perizinan')}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ShieldCheck className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>Perizinan & Kesehatan</span>
                </button>
              )}
              {menuVisibility.tanya && (
                <button
                  type="button"
                  onClick={() => jumpToMain('tanya')}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <FileSearch className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>Tanya Data Santri</span>
                </button>
              )}
              {menuVisibility.akun && (
                <button
                  type="button"
                  onClick={() => jumpToMain('akun')}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <User className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                  <span>Akun & Tampilan</span>
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* PENGUMUMAN MODAL */}
      {activeAnnouncement && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="animate-fade-up w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                  {activeAnnouncement.category} · {activeAnnouncement.date}
                </p>
                <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100">
                  {activeAnnouncement.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveAnnouncement(null)}
                aria-label="Tutup pengumuman"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {activeAnnouncement.body}
            </p>
          </div>
        </div>
      )}

      {/* BERITA MODAL */}
      {activeNews && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="animate-fade-up w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                  {activeNews.tag} · {activeNews.date}
                </p>
                <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100">
                  {activeNews.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveNews(null)}
                aria-label="Tutup berita"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {activeNews.summary}
            </p>
          </div>
        </div>
      )}

      {/* MOBILE BOTTOM NAVIGATION DOCK — Glassy Navigation Tabs V5 */}
      <nav
        aria-label="Navigasi Bawah Mobile"
        className="glassy-dock-v5 fixed right-3 bottom-3 left-3 z-40 mx-auto max-w-md rounded-2xl p-1.5 md:hidden"
      >
        <div
          className="grid gap-1"
          style={{ gridTemplateColumns: `repeat(${mainNavItems.length}, minmax(0, 1fr))` }}
        >
          {mainNavItems.map((item) => {
            const Icon = item.icon;
            const active = resolvedMainView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMainView(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-[10px] font-semibold transition-all duration-200 ${
                  active
                    ? 'bg-teal-500/15 text-teal-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:bg-teal-400/20 dark:text-teal-200'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </section>
  );
}
