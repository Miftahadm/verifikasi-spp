import { AlertCircle, Check, Droplets, ExternalLink, Moon, PenTool, Search, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ThemeMode } from '../App.tsx';
import {
  getStudentOverrideOnce,
  mergeWalsanWithCloudOverride,
  subscribeStudentOverride,
} from '../lib/cloudSync.ts';
import type {
  AppConfig,
  HerBoardingPassSettings,
  PortalContent,
  SantriPortalProfile,
  WalsanSantriResult,
} from '../types/adm.ts';
import { AgendaCountdownCard } from './AgendaCountdownCard.tsx';
import { BrandMark } from './BrandMark.tsx';
import { SantriDashboardSection } from './SantriDashboardSection.tsx';
import { WordRevealTitle } from './WordRevealTitle.tsx';

interface WalsanSearchViewProps {
  config: AppConfig;
  herPassSettings: HerBoardingPassSettings;
  cloudSyncVersion?: number;
  themeMode: ThemeMode;
  onThemeModeChange: (mode: ThemeMode) => void;
  onLogoClick?: () => void;
}

function createClientFallbackPortalContent(): PortalContent {
  return {
    welcomeHeadline: 'Ahlan Wa Sahlan Santri & Wali Santri',
    welcomeSubtext:
      'Portal informasi terpadu pembayaran SPP, HER kelas, pembelajaran, dan kepesantrenan.',
    leadershipQuote:
      'Setiap usaha baik yang istiqamah akan melahirkan generasi yang cerdas, berakhlak karimah, dan berbakti kepada agama serta masyarakat.',
    leadershipAuthor: 'Pimpinan Pondok Pesantren',
    leadershipRole: 'TRUBUS IMAN Boarding School',
    announcements: [
      {
        id: 'ann-1',
        title: 'Ketentuan Boarding Pass & Daftar Ulang HER Kelas',
        date: 'Desember 2026',
        category: 'Administrasi',
        body: 'Wali santri dapat memantau status pelunasan SPP Jan–Jun dan mengunduh Boarding Pass HER Kelas langsung melalui hasil pencarian nomor BSI.',
      },
    ],
    news: [
      {
        id: 'news-1',
        title: 'Layanan Transparansi SPP & HER Terintegrasi Online',
        date: 'Desember 2026',
        tag: 'Informasi',
        summary:
          'Wali santri kini dapat mengakses rincian pembayaran bulanan, saldo cashless, laporan pembelajaran, serta Boarding Pass HER Kelas dalam satu portal.',
      },
    ],
    agenda: [
      {
        id: 'ag-1',
        title: 'Penyerahan Rapor & Penyelesaian HER Kelas',
        date: '20 Des 2026',
        time: '08:00 – 14:00 WIB',
        location: 'Aula Utama Pondok',
        category: 'Akademik',
      },
    ],
    updatedAt: '',
  };
}

function createClientFallbackPortalProfile(student: WalsanSantriResult): SantriPortalProfile {
  return {
    bsi: student.bsi,
    schoolAttendanceDone: 36,
    schoolAttendanceTotal: 38,
    pesantrenAttendanceDone: 28,
    pesantrenAttendanceTotal: 30,
    monthlyAttendanceTrend: [
      { month: 'Jul', percent: 94 },
      { month: 'Agu', percent: 96 },
      { month: 'Sep', percent: 95 },
      { month: 'Okt', percent: 97 },
      { month: 'Nov', percent: 96 },
      { month: 'Des', percent: 95 },
    ],
    tahfidzPercent: 15,
    tahfidzJuzCompleted: 4,
    tahfidzTotalAyat: 860,
    tahfidzLastSurah: 'Al-Baqarah · Ayat 142–163',
    tahfidzNextTarget: 'Juz 3 · Ayat 164–200',
    juzStatuses: Array.from({ length: 30 }, (_, idx) => {
      const juz = idx + 1;
      if (juz === 30 || juz === 29) return { juz, status: 'tasmi' as const };
      if (juz === 1 || juz === 2) return { juz, status: 'full' as const };
      if (juz === 3) return { juz, status: 'partial' as const };
      return { juz, status: 'empty' as const };
    }),
    setoranHistory: [
      {
        id: 'set-1',
        date: '10 Des 2026',
        type: 'Hafalan Baru',
        surahRange: 'Al-Baqarah 154–163 (10 ayat)',
        ayatCount: 10,
        note: 'Lancar & tajwid baik',
        score: '92',
      },
    ],
    tahsinLevel: 'Level 2 (Mad & Makharijul Huruf)',
    tahsinCompletedModules: 6,
    tahsinTotalModules: 8,
    tahsinNote: 'Bacaan tartil baik, lanjutkan latihan ghunnah dan idgham.',
    prestasi: [],
    perizinan: [],
    dailySchedule: [
      {
        time: '05:30 – 06:45',
        subject: 'Tahfidz & Murajaah Pagi',
        teacher: 'Ustadz Pembimbing Halaqah',
        status: 'Hadir',
        note: 'Setoran harian & murajaah berpasangan',
      },
      {
        time: '07:30 – 11:30',
        subject: 'Pembelajaran Akademik Sekolah',
        teacher: 'Wali Kelas & Guru Mapel',
        status: 'Hadir',
        note: 'Evaluasi materi semester berjalan',
      },
    ],
    updatedAt: '',
  };
}

export function WalsanSearchView({
  config,
  herPassSettings,
  cloudSyncVersion = 0,
  themeMode,
  onThemeModeChange,
  onLogoClick,
}: WalsanSearchViewProps) {
  const [bsiQuery, setBsiQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<WalsanSantriResult | null>(null);
  const [portalContent, setPortalContent] = useState<PortalContent>(() =>
    createClientFallbackPortalContent()
  );
  const [portalProfile, setPortalProfile] = useState<SantriPortalProfile | null>(null);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);

  const themeMenuRef = useRef<HTMLDivElement | null>(null);
  const baseStudentRef = useRef<WalsanSantriResult | null>(null);
  const lastSyncVersionRef = useRef<number>(cloudSyncVersion);
  const activeBsi = result?.bsi ?? null;

  useEffect(() => {
    if (!themeMenuOpen) return;
    function handleOutsideClick(event: MouseEvent) {
      if (themeMenuRef.current && !themeMenuRef.current.contains(event.target as Node)) {
        setThemeMenuOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setThemeMenuOpen(false);
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [themeMenuOpen]);

  useEffect(() => {
    if (!activeBsi) return;

    const unsubscribe = subscribeStudentOverride(activeBsi, (override) => {
      if (baseStudentRef.current && baseStudentRef.current.bsi === activeBsi) {
        setResult(mergeWalsanWithCloudOverride(baseStudentRef.current, override));
      }
    });

    return () => {
      unsubscribe();
    };
  }, [activeBsi]);

  useEffect(() => {
    if (cloudSyncVersion === lastSyncVersionRef.current) return;
    lastSyncVersionRef.current = cloudSyncVersion;
    if (!activeBsi) return;

    let cancelled = false;
    (async () => {
      try {
        const [searchRes, portalRes] = await Promise.all([
          fetch(`/api/walsan/search?bsi=${encodeURIComponent(activeBsi)}`),
          fetch(`/api/walsan/portal?bsi=${encodeURIComponent(activeBsi)}`),
        ]);
        if (!searchRes.ok || cancelled) return;
        const data = (await searchRes.json()) as { student?: WalsanSantriResult };
        if (!data.student || cancelled) return;

        if (portalRes.ok) {
          const portalData = (await portalRes.json()) as {
            content?: PortalContent;
            profile?: SantriPortalProfile;
          };
          if (!cancelled) {
            if (portalData.content) setPortalContent(portalData.content);
            if (portalData.profile) setPortalProfile(portalData.profile);
          }
        }

        let override = null;
        try {
          override = await getStudentOverrideOnce(data.student.bsi);
        } catch {
          // Keep API data if cloud check is offline
        }
        if (cancelled) return;
        baseStudentRef.current = data.student;
        setResult(mergeWalsanWithCloudOverride(data.student, override));
      } catch {
        // Silent background refresh; preserve visible result on transient failure
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [cloudSyncVersion, activeBsi]);

  async function handleSearch(e: FormEvent) {
    e.preventDefault();
    const cleaned = bsiQuery.trim();
    if (!cleaned) {
      setErrorMsg('Silakan masukkan Nomor BSI santri terlebih dahulu.');
      baseStudentRef.current = null;
      setResult(null);
      setPortalProfile(null);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const [res, portalRes] = await Promise.all([
        fetch(`/api/walsan/search?bsi=${encodeURIComponent(cleaned)}`),
        fetch(`/api/walsan/portal?bsi=${encodeURIComponent(cleaned)}`).catch(() => null),
      ]);

      const data = (await res.json()) as { student?: WalsanSantriResult; error?: string };
      if (!res.ok || !data.student) {
        baseStudentRef.current = null;
        setResult(null);
        setPortalProfile(null);
        setErrorMsg(data.error || 'Data santri tidak ditemukan.');
        return;
      }

      if (portalRes && portalRes.ok) {
        try {
          const portalData = (await portalRes.json()) as {
            content?: PortalContent;
            profile?: SantriPortalProfile;
          };
          if (portalData.content) setPortalContent(portalData.content);
          setPortalProfile(
            portalData.profile ?? createClientFallbackPortalProfile(data.student)
          );
        } catch {
          setPortalProfile(createClientFallbackPortalProfile(data.student));
        }
      } else {
        setPortalProfile(createClientFallbackPortalProfile(data.student));
      }

      let override = null;
      try {
        override = await getStudentOverrideOnce(data.student.bsi);
      } catch {
        // Fallback smoothly to API/cached student result when offline
      }

      baseStudentRef.current = data.student;
      setResult(mergeWalsanWithCloudOverride(data.student, override));
    } catch {
      baseStudentRef.current = null;
      setResult(null);
      setPortalProfile(null);
      setErrorMsg('Gagal menghubungi server. Periksa koneksi internet atau coba lagi.');
    } finally {
      setLoading(false);
    }
  }

  const hasResult = result !== null;
  const quickActions = config.quickActions.filter(
    (item) => item.id !== 'qa-panduan' && item.url !== '#panduan'
  );

  return (
    <main
      className={`mx-auto w-full px-4 pb-16 transition-all duration-200 sm:px-6 ${
        hasResult ? 'max-w-6xl' : 'max-w-4xl'
      }`}
    >
      {/* Google-style centered hero header when idle; compacts smoothly when result is displayed */}
      <section
        className={`flex flex-col items-center text-center transition-all duration-200 ${
          hasResult ? 'pt-6 pb-5' : 'pt-14 pb-8 sm:pt-24 sm:pb-10'
        }`}
      >
        <button
          type="button"
          onClick={onLogoClick}
          aria-label="Masuk Portal Admin"
          title="Masuk Portal Admin"
          className="cursor-pointer rounded-2xl transition hover:scale-[1.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/40"
        >
          <BrandMark logoUrl={config.logoUrl} appName={config.appName} size={hasResult ? 'sm' : 'lg'} />
        </button>

        <WordRevealTitle
          as="h1"
          text={config.appName}
          className={`mt-4 font-semibold tracking-tight text-slate-900 dark:text-slate-100 ${
            hasResult ? 'text-xl sm:text-2xl' : 'text-3xl sm:text-4xl'
          }`}
        />
        <p className="mt-1 text-xs font-medium tracking-wide text-teal-700 uppercase dark:text-teal-400">
          {config.subtitle}
        </p>

        {!hasResult && (
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {config.description}
          </p>
        )}

        {/* Google-like search bar */}
        <form onSubmit={handleSearch} className="mt-6 w-full max-w-2xl">
          <div className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white p-1.5 shadow-sm transition focus-within:border-teal-700 focus-within:ring-2 focus-within:ring-teal-700/15 dark:border-slate-700 dark:bg-slate-900 dark:focus-within:border-teal-500">
            <Search className="ml-3 h-5 w-5 shrink-0 text-slate-400" />
            <input
              type="text"
              value={bsiQuery}
              onChange={(e) => setBsiQuery(e.target.value)}
              placeholder={config.searchPlaceholder}
              aria-label="BSI-VA Santri"
              inputMode="numeric"
              autoComplete="off"
              className="w-full bg-transparent py-2.5 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none sm:text-base dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            {bsiQuery && (
              <button
                type="button"
                onClick={() => {
                  setBsiQuery('');
                  baseStudentRef.current = null;
                  setResult(null);
                  setPortalProfile(null);
                  setErrorMsg(null);
                }}
                aria-label="Hapus pencarian"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <button
              type="submit"
              disabled={loading}
              className="shrink-0 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white whitespace-nowrap transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60 sm:px-5"
            >
              {loading ? 'Mencari...' : 'Cek SPP'}
            </button>
          </div>
        </form>

        {/* Customizable Quick Actions + UI Style Selector */}
        {(() => {
          const ActiveThemeIcon =
            themeMode === 'dark' ? Moon : themeMode === 'liquid-glass' ? Droplets : PenTool;
          const themeLabel =
            themeMode === 'dark'
              ? 'Dark Mode'
              : themeMode === 'liquid-glass'
              ? 'Liquid Glass'
              : 'Manga';
          const themeOptions: Array<{ value: ThemeMode; label: string; Icon: typeof PenTool }> = [
            { value: 'manga', label: 'Manga', Icon: PenTool },
            { value: 'dark', label: 'Dark Mode', Icon: Moon },
            { value: 'liquid-glass', label: 'Liquid Glass', Icon: Droplets },
          ];

          const themePicker = (
            <div ref={themeMenuRef} className="relative inline-block">
              <button
                type="button"
                onClick={() => setThemeMenuOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={themeMenuOpen}
                aria-label={`Pilih gaya UI aplikasi (aktif: ${themeLabel})`}
                title={`Gaya UI: ${themeLabel}`}
                className="inline-flex h-[34px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:border-teal-600 hover:text-teal-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/30 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-teal-500 dark:hover:text-teal-300"
              >
                <ActiveThemeIcon className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
              </button>

              {themeMenuOpen && (
                <div
                  role="menu"
                  aria-label="Pilihan gaya UI aplikasi"
                  className="absolute right-0 z-40 mt-2 w-40 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 text-left shadow-lg dark:border-slate-700 dark:bg-slate-900"
                >
                  <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Gaya UI
                  </p>
                  {themeOptions.map(({ value, label, Icon }) => {
                    const selected = themeMode === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        onClick={() => {
                          onThemeModeChange(value);
                          setThemeMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                          selected
                            ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300'
                            : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <Icon className="h-3.5 w-3.5" />
                          <span>{label}</span>
                        </span>
                        {selected && <Check className="h-3.5 w-3.5" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );

          const safeActionHref = (rawUrl: string): string => {
            const trimmed = (rawUrl || '').trim();
            if (!trimmed) return '#';
            if (trimmed.startsWith('#') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
              return trimmed;
            }
            try {
              const parsed = new URL(trimmed);
              return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : '#';
            } catch {
              return '#';
            }
          };

          return (
            <div className="mt-5 w-full max-w-2xl">
              {config.buttonLayout === 'centered-row' && (
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  {quickActions.map((item) => (
                    <a
                      key={item.id}
                      href={safeActionHref(item.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:border-teal-600 hover:text-teal-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-teal-500 dark:hover:text-teal-300"
                    >
                      <span>{item.label}</span>
                      <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                    </a>
                  ))}
                  {themePicker}
                </div>
              )}

              {config.buttonLayout === 'grid-cards' && (
                <div className="flex flex-col items-center gap-3">
                  {quickActions.length > 0 && (
                    <div className="grid w-full grid-cols-1 gap-3 text-left sm:grid-cols-2">
                      {quickActions.map((item) => (
                        <a
                          key={item.id}
                          href={safeActionHref(item.url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-teal-600 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-teal-500"
                        >
                          <span className="inline-flex items-center justify-between text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {item.label}
                            <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                          </span>
                          {item.description && (
                            <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                              {item.description}
                            </span>
                          )}
                        </a>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center gap-2">{themePicker}</div>
                </div>
              )}

              {config.buttonLayout === 'minimal' && (
                <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
                  {quickActions.map((item, idx) => (
                    <span key={item.id} className="inline-flex items-center gap-3">
                      {idx > 0 && <span aria-hidden="true">·</span>}
                      <a
                        href={safeActionHref(item.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-teal-700 hover:underline dark:text-teal-400"
                      >
                        {item.label}
                      </a>
                    </span>
                  ))}
                  {themePicker}
                </div>
              )}
            </div>
          );
        })()}

        {config.agendaCountdown?.enabled && (
          <div className="mt-6 w-full max-w-2xl">
            <AgendaCountdownCard countdown={config.agendaCountdown} compact={hasResult} />
          </div>
        )}
      </section>

      {/* Search error state */}
      {errorMsg && (
        <div
          role="alert"
          className="animate-fade-up mx-auto max-w-2xl rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <div>
              <p className="font-medium">{errorMsg}</p>
              <p className="mt-1 text-xs text-rose-700 dark:text-rose-300">
                Pastikan nomor BSI atau BSIVA diketik sesuai kartu santri tanpa karakter tambahan.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Dashboard Santri (Directly opens upon BSI search — no login/signup required) */}
      {result && portalProfile && (
        <SantriDashboardSection
          key={result.bsi}
          student={result}
          config={config}
          herPassSettings={herPassSettings}
          portalContent={portalContent}
          portalProfile={portalProfile}
          themeMode={themeMode}
          onThemeModeChange={onThemeModeChange}
        />
      )}
    </main>
  );
}
