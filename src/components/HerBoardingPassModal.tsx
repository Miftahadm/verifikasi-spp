import { Download, Loader2, Lock, Plane, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  downloadHerBoardingPassJpeg,
  renderHerBoardingPassToCanvas,
} from '../lib/herBoardingPass.ts';
import { canDownloadBoardingPass } from '../lib/sppDisplay.ts';
import type {
  HerBoardingPassSettings,
  HerBoardingPassTheme,
  SantriRecord,
} from '../types/adm.ts';

interface HerBoardingPassModalProps {
  student: SantriRecord | null;
  settings: HerBoardingPassSettings;
  onChangeTheme: (theme: HerBoardingPassTheme) => void;
  onUpdateSettings: (next: HerBoardingPassSettings) => void;
  onClose: () => void;
  onDownloaded?: (student: SantriRecord) => void;
}

export function HerBoardingPassModal({
  student,
  settings,
  onChangeTheme,
  onUpdateSettings,
  onClose,
  onDownloaded,
}: HerBoardingPassModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!student || !canvasRef.current) return;
    let cancelled = false;
    setRendering(true);

    void renderHerBoardingPassToCanvas(canvasRef.current, student, settings).finally(() => {
      if (!cancelled) {
        setRendering(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [student, settings]);

  if (!student) return null;

  const canDownload = canDownloadBoardingPass(student);

  async function handleDownload() {
    if (!student || !canDownload) return;
    setDownloading(true);
    try {
      await downloadHerBoardingPassJpeg(student, settings);
      onDownloaded?.(student);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Pratinjau Boarding Pass HER ${student.nama}`}
    >
      <div className="animate-fade-up max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Plane className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 sm:text-lg">
                Pratinjau Boarding Pass HER Kelas
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {student.nama} · {student.kelas} · BSIVA {student.bsi}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau boarding pass"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Theme Switcher */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium text-slate-600">Tema Boarding Pass:</span>
            <button
              type="button"
              onClick={() => onChangeTheme('garuda-green')}
              className={`rounded-lg border px-3 py-1.5 font-medium transition ${
                settings.theme === 'garuda-green'
                  ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
              }`}
            >
              Garuda Hijau
            </button>
            <button
              type="button"
              onClick={() => onChangeTheme('garuda-navy')}
              className={`rounded-lg border px-3 py-1.5 font-medium transition ${
                settings.theme === 'garuda-navy'
                  ? 'border-sky-800 bg-sky-50 text-sky-900'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
              }`}
            >
              Garuda Navy Teal
            </button>
          </div>

          <span className="font-mono text-[11px] text-slate-500">1600 × 740 px · Format JPEG</span>
        </div>

        {/* Quick Visibility & Edit Strip */}
        <div className="mt-3 grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={settings.showKeteranganHer}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, showKeteranganHer: e.target.checked })
                }
                className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
              />
              <span>Tampilkan Keterangan HER</span>
            </label>
            <input
              type="text"
              value={settings.keteranganHerText}
              disabled={!settings.showKeteranganHer}
              onChange={(e) =>
                onUpdateSettings({ ...settings, keteranganHerText: e.target.value })
              }
              placeholder="Kosong = otomatis"
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-teal-700 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
            />
          </div>

          <div className="space-y-1.5">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={settings.showStatusHer}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, showStatusHer: e.target.checked })
                }
                className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
              />
              <span>Tampilkan Status HER</span>
            </label>
            <input
              type="text"
              value={settings.statusHerText}
              disabled={!settings.showStatusHer}
              onChange={(e) => onUpdateSettings({ ...settings, statusHerText: e.target.value })}
              placeholder="Kosong = otomatis"
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-teal-700 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
            />
          </div>

          <div className="space-y-1.5">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={settings.showNoted}
                onChange={(e) => onUpdateSettings({ ...settings, showNoted: e.target.checked })}
                className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700 focus:ring-teal-700"
              />
              <span>Tampilkan NOTED (s/k)</span>
            </label>
            <input
              type="text"
              value={settings.notedText}
              disabled={!settings.showNoted}
              onChange={(e) => onUpdateSettings({ ...settings, notedText: e.target.value })}
              placeholder="Catatan NOTED (s/k)"
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-teal-700 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
            />
          </div>
        </div>

        {/* Live Canvas Preview */}
        <div className="relative mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-2">
          {rendering && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/70">
              <Loader2 className="h-6 w-6 animate-spin text-teal-700" />
            </div>
          )}
          <canvas
            ref={canvasRef}
            className="block h-auto w-full rounded-lg bg-white shadow-xs"
          />
        </div>

        {/* Footer Actions */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-4">
          {!canDownload ? (
            <p className="text-[11px] font-medium text-amber-800">
              Terkunci: unduh JPG otomatis terbuka setelah pembayaran SPP Januari atau lebih.
            </p>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={() => void handleDownload()}
              disabled={downloading || !canDownload}
              title={
                canDownload
                  ? 'Unduh Boarding Pass dalam format JPEG'
                  : 'Otomatis terbuka setelah pembayaran SPP Januari atau lebih tercatat'
              }
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                canDownload
                  ? 'bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-60'
                  : 'cursor-not-allowed border border-slate-300 bg-slate-100 text-slate-500'
              }`}
            >
              {canDownload ? <Download className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
              <span>
                {!canDownload
                  ? 'Unduh Boarding Pass (.jpg) — Terkunci'
                  : downloading
                  ? 'Membuat JPEG...'
                  : 'Unduh Boarding Pass (.jpg)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
