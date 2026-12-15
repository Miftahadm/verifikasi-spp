import { Download, Loader2, Plane } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  downloadHerBoardingPassJpeg,
  renderHerBoardingPassToCanvas,
} from '../lib/herBoardingPass.ts';
import type { HerBoardingPassSettings, WalsanSantriResult } from '../types/adm.ts';

interface BoardingPassPreviewBoxProps {
  student: WalsanSantriResult;
  herPassSettings: HerBoardingPassSettings;
}

export function BoardingPassPreviewBox({
  student,
  herPassSettings,
}: BoardingPassPreviewBoxProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [renderingPass, setRenderingPass] = useState(false);
  const [downloadingPass, setDownloadingPass] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    setRenderingPass(true);

    void renderHerBoardingPassToCanvas(canvas, student, herPassSettings).finally(() => {
      if (!cancelled) {
        setRenderingPass(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [student, herPassSettings]);

  async function handleDownload() {
    setDownloadingPass(true);
    try {
      await downloadHerBoardingPassJpeg(student, herPassSettings);
    } finally {
      setDownloadingPass(false);
    }
  }

  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 sm:p-5 dark:border-emerald-900/60 dark:bg-emerald-950/25">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
            <Plane className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Pratinjau Boarding Pass HER Kelas
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {student.nama} · {student.kelas || '-'} · BSIVA {student.bsi}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleDownload()}
          disabled={downloadingPass}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition hover:bg-emerald-800 disabled:opacity-60"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{downloadingPass ? 'Membuat JPEG...' : 'Unduh Boarding Pass (.jpg)'}</span>
        </button>
      </div>

      <div className="relative mt-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 p-2 dark:border-slate-700 dark:bg-slate-800">
        {renderingPass && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/70 dark:bg-slate-900/70">
            <Loader2 className="h-6 w-6 animate-spin text-teal-700 dark:text-teal-400" />
          </div>
        )}
        <canvas
          ref={canvasRef}
          className="block h-auto w-full rounded-lg bg-white shadow-xs"
        />
      </div>
    </div>
  );
}
