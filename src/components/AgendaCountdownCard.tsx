import { CalendarClock, ExternalLink, FileText } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { AgendaCountdownConfig } from '../types/adm.ts';

interface AgendaCountdownCardProps {
  countdown: AgendaCountdownConfig;
  compact?: boolean;
}

type CountdownPhase = 'upcoming' | 'ongoing' | 'ended';

function parseLocalStart(dateStr: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 0, 0, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function parseLocalEnd(dateStr: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 23, 59, 59, 999);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

function formatDateId(dateStr: string): string {
  const dt = parseLocalStart(dateStr);
  if (!dt) return '';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

function getSafeCircularUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function splitDuration(ms: number): { days: number; hours: number; minutes: number; seconds: number } {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { days, hours, minutes, seconds };
}

function pad2(val: number): string {
  return String(val).padStart(2, '0');
}

export function AgendaCountdownCard({ countdown, compact = false }: AgendaCountdownCardProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  const schedule = useMemo(() => {
    const rawStart = countdown.startDate?.trim() ?? '';
    const rawEnd = countdown.endDate?.trim() ?? '';
    if (!rawStart && !rawEnd) return null;

    let effectiveStartStr = rawStart || rawEnd;
    let effectiveEndStr = rawEnd || rawStart;
    if (effectiveEndStr < effectiveStartStr) {
      [effectiveStartStr, effectiveEndStr] = [effectiveEndStr, effectiveStartStr];
    }

    const startDt = parseLocalStart(effectiveStartStr);
    const endDt = parseLocalEnd(effectiveEndStr);
    if (!startDt || !endDt) return null;

    const dateLabel =
      effectiveStartStr === effectiveEndStr
        ? formatDateId(effectiveStartStr)
        : `${formatDateId(effectiveStartStr)} – ${formatDateId(effectiveEndStr)}`;

    return {
      startMs: startDt.getTime(),
      endMs: endDt.getTime(),
      dateLabel,
    };
  }, [countdown.startDate, countdown.endDate]);

  useEffect(() => {
    if (!schedule) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [schedule]);

  const title = countdown.title.trim();
  if (!countdown.enabled || !title || !schedule) {
    return null;
  }

  let phase: CountdownPhase = 'upcoming';
  let remainingMs = 0;

  if (nowMs < schedule.startMs) {
    phase = 'upcoming';
    remainingMs = schedule.startMs - nowMs;
  } else if (nowMs <= schedule.endMs) {
    phase = 'ongoing';
    remainingMs = schedule.endMs - nowMs;
  } else {
    phase = 'ended';
    remainingMs = 0;
  }

  const { days, hours, minutes, seconds } = splitDuration(remainingMs);
  const safeCircularUrl = getSafeCircularUrl(countdown.circularUrl ?? '');

  const phaseMeta =
    phase === 'ongoing'
      ? {
          statusText: 'Sedang Berlangsung',
          subText: 'Berakhir dalam',
          borderClass: 'border-emerald-200 dark:border-emerald-900/70',
          accentClass: 'text-emerald-700 dark:text-emerald-400',
          iconWrapClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
          digitClass: 'border-emerald-200/80 bg-emerald-50/60 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200',
        }
      : phase === 'ended'
      ? {
          statusText: 'Telah Berakhir',
          subText: 'Agenda telah selesai dilaksanakan',
          borderClass: 'border-slate-200 dark:border-slate-800',
          accentClass: 'text-slate-600 dark:text-slate-400',
          iconWrapClass: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
          digitClass: 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300',
        }
      : {
          statusText: 'Menuju Pelaksanaan',
          subText: 'Hitung mundur dimulai',
          borderClass: 'border-teal-200 dark:border-teal-900/70',
          accentClass: 'text-teal-700 dark:text-teal-400',
          iconWrapClass: 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300',
          digitClass: 'border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100',
        };

  return (
    <div
      className={`w-full rounded-xl border bg-white text-left shadow-xs transition dark:bg-slate-900 ${phaseMeta.borderClass} ${
        compact ? 'p-3.5' : 'p-4 sm:p-5'
      }`}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${phaseMeta.iconWrapClass}`}
          >
            <CalendarClock className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold uppercase tracking-wide">
              <span className={phaseMeta.accentClass}>{phaseMeta.statusText}</span>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                ·
              </span>
              <span className="font-medium normal-case tracking-normal text-slate-500 dark:text-slate-400">
                {schedule.dateLabel}
              </span>
            </div>
            <h2
              className={`mt-0.5 font-semibold tracking-tight text-slate-900 dark:text-slate-100 ${
                compact ? 'text-sm' : 'text-base'
              }`}
            >
              {title}
            </h2>
          </div>
        </div>

        {safeCircularUrl && (
          <a
            href={safeCircularUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-1.5 text-xs font-semibold text-teal-800 whitespace-nowrap transition hover:border-teal-600 hover:bg-teal-100/80 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-300 dark:hover:border-teal-500"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Surat Edaran</span>
            <ExternalLink className="h-3 w-3 opacity-80" />
          </a>
        )}
      </div>

      {phase !== 'ended' ? (
        <div className="mt-3.5 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {phaseMeta.subText}
          </span>
          <div
            aria-label={`Hitung mundur ${days} hari ${hours} jam ${minutes} menit ${seconds} detik`}
            className="grid grid-cols-4 gap-2 sm:flex sm:items-center"
          >
            {[
              { value: String(days), label: 'Hari' },
              { value: pad2(hours), label: 'Jam' },
              { value: pad2(minutes), label: 'Menit' },
              { value: pad2(seconds), label: 'Detik' },
            ].map((unit) => (
              <div
                key={unit.label}
                className={`flex flex-col items-center rounded-lg border px-2.5 py-1.5 sm:min-w-[58px] ${phaseMeta.digitClass}`}
              >
                <span className="font-mono text-base font-bold leading-none tabular-nums sm:text-lg">
                  {unit.value}
                </span>
                <span className="mt-1 text-[10px] font-medium uppercase tracking-wider opacity-75">
                  {unit.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="mt-2.5 border-t border-slate-100 pt-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          {phaseMeta.subText}
        </p>
      )}
    </div>
  );
}
