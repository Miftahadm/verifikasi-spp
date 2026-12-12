import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Loader2,
  MessageCircle,
  Plane,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  getStudentOverrideOnce,
  mergeWalsanWithCloudOverride,
  subscribeStudentOverride,
} from '../lib/cloudSync.ts';
import {
  downloadHerBoardingPassJpeg,
  renderHerBoardingPassToCanvas,
} from '../lib/herBoardingPass.ts';
import { formatJumlahNunggakDisplay } from '../lib/sppDisplay.ts';
import {
  SPP_TARGET_MONTHS,
  type AppConfig,
  type HerBoardingPassSettings,
  type WalsanSantriResult,
} from '../types/adm.ts';
import { BrandMark } from './BrandMark.tsx';

interface WalsanSearchViewProps {
  config: AppConfig;
  herPassSettings: HerBoardingPassSettings;
  cloudSyncVersion?: number;
  onLogoClick?: () => void;
}

const SEMESTER_GANJIL_MONTHS = ['JULI 2026', 'AGUST', 'SEPT', 'OKT', 'NOV', 'DES'] as const;

function isSettledValue(value: string): boolean {
  const cleaned = value.trim();
  return cleaned.length > 0 && cleaned !== '-';
}

export function WalsanSearchView({
  config,
  herPassSettings,
  cloudSyncVersion = 0,
  onLogoClick,
}: WalsanSearchViewProps) {
  const [bsiQuery, setBsiQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<WalsanSantriResult | null>(null);
  const [showGanjil, setShowGanjil] = useState(false);
  const [renderingPass, setRenderingPass] = useState(false);
  const [downloadingPass, setDownloadingPass] = useState(false);

  const boardingPassCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseStudentRef = useRef<WalsanSantriResult | null>(null);
  const lastSyncVersionRef = useRef<number>(cloudSyncVersion);
  const activeBsi = result?.bsi ?? null;
  const showBoardingPassPreview = config.showWalsanBoardingPass !== false;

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
        const res = await fetch(`/api/walsan/search?bsi=${encodeURIComponent(activeBsi)}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { student?: WalsanSantriResult };
        if (!data.student || cancelled) return;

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

  useEffect(() => {
    if (!result || !showBoardingPassPreview || !boardingPassCanvasRef.current) return;
    let cancelled = false;
    setRenderingPass(true);

    void renderHerBoardingPassToCanvas(
      boardingPassCanvasRef.current,
      result,
      herPassSettings
    ).finally(() => {
      if (!cancelled) {
        setRenderingPass(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [result, herPassSettings, showBoardingPassPreview]);

  async function handleSearch(e: FormEvent) {
    e.preventDefault();
    const cleaned = bsiQuery.trim();
    if (!cleaned) {
      setErrorMsg('Silakan masukkan Nomor BSI santri terlebih dahulu.');
      baseStudentRef.current = null;
      setResult(null);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/walsan/search?bsi=${encodeURIComponent(cleaned)}`);
      const data = (await res.json()) as { student?: WalsanSantriResult; error?: string };
      if (!res.ok || !data.student) {
        baseStudentRef.current = null;
        setResult(null);
        setErrorMsg(data.error || 'Data santri tidak ditemukan.');
        return;
      }

      let override = null;
      try {
        override = await getStudentOverrideOnce(data.student.bsi);
      } catch {
        // Fallback smoothly to API/cached student result when offline
      }

      baseStudentRef.current = data.student;
      setResult(mergeWalsanWithCloudOverride(data.student, override));
      setShowGanjil(false);
    } catch {
      baseStudentRef.current = null;
      setResult(null);
      setErrorMsg('Gagal menghubungi server. Periksa koneksi internet atau coba lagi.');
    } finally {
      setLoading(false);
    }
  }

  async function handleDownloadBoardingPass() {
    if (!result) return;
    setDownloadingPass(true);
    try {
      await downloadHerBoardingPassJpeg(result, herPassSettings);
    } finally {
      setDownloadingPass(false);
    }
  }

  const hasResult = result !== null;
  const nunggakDisplay = result ? formatJumlahNunggakDisplay(result.jumlahNunggak) : null;
  const quickActions = config.quickActions.filter(
    (item) => item.id !== 'qa-panduan' && item.url !== '#panduan'
  );

  return (
    <main className="mx-auto w-full max-w-4xl px-4 pb-16 sm:px-6">
      {/* Google-style centered hero header when idle; compacts smoothly when result is displayed */}
      <section
        className={`flex flex-col items-center text-center transition-all duration-200 ${
          hasResult ? 'pt-8 pb-6' : 'pt-14 pb-8 sm:pt-24 sm:pb-10'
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

        <h1
          className={`mt-4 font-semibold tracking-tight text-slate-900 ${
            hasResult ? 'text-xl sm:text-2xl' : 'text-3xl sm:text-4xl'
          }`}
        >
          {config.appName}
        </h1>
        <p className="mt-1 text-xs font-medium tracking-wide text-teal-700 uppercase">
          {config.subtitle}
        </p>

        {!hasResult && (
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-600">
            {config.description}
          </p>
        )}

        {/* Google-like search bar */}
        <form onSubmit={handleSearch} className="mt-7 w-full max-w-2xl">
          <div className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white p-1.5 shadow-sm transition focus-within:border-teal-700 focus-within:ring-2 focus-within:ring-teal-700/15">
            <Search className="ml-3 h-5 w-5 shrink-0 text-slate-400" />
            <input
              type="text"
              value={bsiQuery}
              onChange={(e) => setBsiQuery(e.target.value)}
              placeholder={config.searchPlaceholder}
              aria-label="Nomor BSI Santri"
              inputMode="numeric"
              autoComplete="off"
              className="w-full bg-transparent py-2.5 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none sm:text-base"
            />
            {bsiQuery && (
              <button
                type="button"
                onClick={() => {
                  setBsiQuery('');
                  baseStudentRef.current = null;
                  setResult(null);
                  setErrorMsg(null);
                }}
                aria-label="Hapus pencarian"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            )}
            <button
              type="submit"
              disabled={loading}
              className="shrink-0 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60 sm:px-5"
            >
              {loading ? 'Mencari...' : 'Cek SPP'}
            </button>
          </div>
        </form>

        {/* Customizable Quick Actions according to config.buttonLayout */}
        {quickActions.length > 0 && (
          <div className="mt-5 w-full max-w-2xl">
            {config.buttonLayout === 'centered-row' && (
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {quickActions.map((item) => (
                  <a
                    key={item.id}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:border-teal-600 hover:text-teal-700"
                  >
                    <span>{item.label}</span>
                    <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                  </a>
                ))}
              </div>
            )}

            {config.buttonLayout === 'grid-cards' && (
              <div className="grid grid-cols-1 gap-3 text-left sm:grid-cols-2">
                {quickActions.map((item) => (
                  <a
                    key={item.id}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-teal-600"
                  >
                    <span className="inline-flex items-center justify-between text-sm font-semibold text-slate-900">
                      {item.label}
                      <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                    </span>
                    {item.description && (
                      <span className="mt-1 text-xs text-slate-500">{item.description}</span>
                    )}
                  </a>
                ))}
              </div>
            )}

            {config.buttonLayout === 'minimal' && (
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-500">
                {quickActions.map((item, idx) => (
                  <span key={item.id} className="inline-flex items-center gap-4">
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-teal-700 hover:underline"
                    >
                      {item.label}
                    </a>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Search error state */}
      {errorMsg && (
        <div
          role="alert"
          className="animate-fade-up mx-auto max-w-2xl rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <p className="font-medium">{errorMsg}</p>
              <p className="mt-1 text-xs text-rose-700">
                Pastikan nomor BSI atau BSIVA diketik sesuai kartu santri tanpa karakter tambahan.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Student Result Card (Strictly Read-Only) */}
      {result && (
        <article className="animate-fade-up rounded-2xl border border-slate-200 bg-white shadow-sm">
          {/* Header Identity */}
          <div className="flex flex-col justify-between gap-4 border-b border-slate-200 p-6 sm:flex-row sm:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-slate-500">
                <span className="text-slate-900">{result.kelas || 'Kelas -'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">BSI {result.bsi}</span>
              </div>
              <h2 className="mt-1.5 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
                {result.nama}
              </h2>
            </div>

            <div className="flex items-center gap-2 text-sm font-medium">
              {result.isBeasiswa ? (
                <span className="inline-flex items-center gap-1.5 text-teal-700">
                  <ShieldCheck className="h-4 w-4" />
                  Program Khusus ({result.kodeStatus || result.sppNominal})
                </span>
              ) : result.paidTargetMonths === SPP_TARGET_MONTHS.length ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  Lunas Jan–Jun (6/6)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-amber-700">
                  <Clock className="h-4 w-4" />
                  Terbayar {result.paidTargetMonths}/6 Bulan (Jan–Jun)
                </span>
              )}
            </div>
          </div>

          {/* Flat 4-metric financial strip */}
          <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 border-b border-slate-200 sm:grid-cols-4 sm:divide-y-0">
            <div className="p-4 sm:px-6">
              <p className="text-xs text-slate-500">SPP Bulanan / Kategori</p>
              <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                {result.sppNominal || '-'}
              </p>
            </div>
            <div className="p-4 sm:px-6">
              <p className="text-xs text-slate-500">Sudah Dibayarkan</p>
              <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-emerald-700">
                {result.sppSudahDibayarkan || 'Rp 0'}
              </p>
            </div>
            <div className="p-4 sm:px-6">
              <p className="text-xs text-slate-500">
                {nunggakDisplay?.label ?? 'Jumlah Nunggak'}
              </p>
              <p
                className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                  nunggakDisplay?.isAdvanceCredit
                    ? 'text-emerald-700'
                    : nunggakDisplay?.value === '0'
                      ? 'text-slate-900'
                      : 'text-rose-700'
                }`}
              >
                {nunggakDisplay?.value ?? '0'}
              </p>
            </div>
            <div className="p-4 sm:px-6">
              <p className="text-xs text-slate-500">SPP SUDAH DIBAYARKAN</p>
              <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                {result.sppSudahDibayarkanKet || '-'}
              </p>
            </div>
          </div>

          {/* JAN - JUNI Monthly Payment Grid */}
          <div className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Rincian Pembayaran SPP (Januari – Juni)
              </h3>
              <span className="text-xs text-slate-500">
                Tampilan Read-Only Wali Santri
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
              {SPP_TARGET_MONTHS.map((month) => {
                const rawVal = result.payments[month];
                const settled = isSettledValue(rawVal);

                return (
                  <div
                    key={month}
                    className={`rounded-xl border p-3.5 ${
                      settled
                        ? 'border-emerald-200 bg-emerald-50/50'
                        : 'border-slate-200 bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold tracking-wide text-slate-700">
                        {month}
                      </span>
                      {settled ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <Clock className="h-4 w-4 text-slate-400" />
                      )}
                    </div>
                    <p
                      className={`mt-2.5 truncate font-mono text-xs font-medium tabular-nums ${
                        settled ? 'text-emerald-800' : 'text-slate-500'
                      }`}
                      title={settled ? rawVal : 'Belum terdata'}
                    >
                      {settled ? rawVal : 'Belum Lunas'}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Collapsible Semester Ganjil history */}
            <div className="mt-5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setShowGanjil((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 transition hover:text-teal-700"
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
                    const rawVal = result.semesterGanjil[month];
                    const settled = isSettledValue(rawVal);
                    return (
                      <div
                        key={month}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                      >
                        <div className="text-[11px] font-medium text-slate-500">{month}</div>
                        <div className="mt-1 truncate font-mono text-xs tabular-nums text-slate-800">
                          {settled ? rawVal : '-'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Pratinjau Boarding Pass HER Kelas (Controlled by Admin "Look" toggle) */}
            {showBoardingPassPreview && (
              <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50/35 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                      <Plane className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Pratinjau Boarding Pass HER Kelas
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        {result.nama} · {result.kelas || '-'} · BSIVA {result.bsi}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleDownloadBoardingPass()}
                    disabled={downloadingPass}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>
                      {downloadingPass ? 'Membuat JPEG...' : 'Unduh Boarding Pass (.jpg)'}
                    </span>
                  </button>
                </div>

                <div className="relative mt-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-2">
                  {renderingPass && (
                    <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/70">
                      <Loader2 className="h-6 w-6 animate-spin text-teal-700" />
                    </div>
                  )}
                  <canvas
                    ref={boardingPassCanvasRef}
                    className="block h-auto w-full rounded-lg bg-white shadow-xs"
                  />
                </div>
              </div>
            )}

            {/* WhatsApp confirmation footer */}
            {config.contactWhatsapp && (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-500">
                <span>Ada ketidaksesuaian catatan pembayaran?</span>
                <a
                  href={`https://wa.me/${config.contactWhatsapp.replace(/[^0-9]/g, '').replace(/^0/, '62')}?text=${encodeURIComponent(
                    `Assalamu'alaikum Admin, saya wali santri dari ${result.nama} (BSI: ${result.bsi}) ingin konfirmasi data SPP.`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-medium text-teal-700 hover:underline"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>Konfirmasi Staf Adm</span>
                </a>
              </div>
            )}
          </div>
        </article>
      )}
    </main>
  );
}
