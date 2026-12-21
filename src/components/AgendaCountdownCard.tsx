import { BellRing, CalendarClock, ExternalLink, FileText, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import type { AgendaCountdownConfig } from '../types/adm.ts';
import { WordRevealTitle } from './WordRevealTitle.tsx';

interface AgendaCountdownCardProps {
  countdown: AgendaCountdownConfig;
  compact?: boolean;
}

type CountdownPhase = 'upcoming' | 'ongoing' | 'ended';

interface MiniPlayer {
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  vx: number;
  vy: number;
  team: 'A' | 'B';
  driftX: number;
  driftY: number;
  driftTimer: number;
}

interface MiniBall {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

function MiniSoccerPitch() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Logical pitch coordinate system
    const W = 560;
    const H = 64;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const padX = 12;
    const padY = 6;
    const goalH = 26;
    const goalTop = (H - goalH) / 2;
    const goalBottom = goalTop + goalH;

    const players: MiniPlayer[] = [
      // Team A (left side - teal/white)
      { x: 46, y: 32, homeX: 52, homeY: 32, vx: 0, vy: 0, team: 'A', driftX: 0, driftY: 0, driftTimer: 0.4 },
      { x: 165, y: 18, homeX: 160, homeY: 20, vx: 0, vy: 0, team: 'A', driftX: 0, driftY: 0, driftTimer: 0.9 },
      { x: 225, y: 44, homeX: 215, homeY: 42, vx: 0, vy: 0, team: 'A', driftX: 0, driftY: 0, driftTimer: 0.6 },
      // Team B (right side - amber/slate)
      { x: W - 46, y: 32, homeX: W - 52, homeY: 32, vx: 0, vy: 0, team: 'B', driftX: 0, driftY: 0, driftTimer: 0.5 },
      { x: W - 165, y: 44, homeX: W - 160, homeY: 44, vx: 0, vy: 0, team: 'B', driftX: 0, driftY: 0, driftTimer: 1.0 },
      { x: W - 225, y: 20, homeX: W - 215, homeY: 22, vx: 0, vy: 0, team: 'B', driftX: 0, driftY: 0, driftTimer: 0.7 },
    ];

    const ball: MiniBall = {
      x: W / 2,
      y: H / 2,
      vx: (Math.random() > 0.5 ? 1 : -1) * (58 + Math.random() * 28),
      vy: (Math.random() - 0.5) * 48,
    };

    let goalFlash = 0;
    let goalTeam: 'A' | 'B' | null = null;
    let lastTime = performance.now();
    let kickCooldown = 0;
    let rafId = 0;

    function resetKickoff(scoringTeam: 'A' | 'B') {
      ball.x = W / 2;
      ball.y = H / 2;
      ball.vx = (scoringTeam === 'A' ? 1 : -1) * (55 + Math.random() * 35);
      ball.vy = (Math.random() - 0.5) * 46;
      goalFlash = 1.0;
      goalTeam = scoringTeam;
    }

    function draw() {
      if (!ctx) return;

      // Mowed turf stripes
      const stripeCount = 14;
      const stripeW = W / stripeCount;
      for (let i = 0; i < stripeCount; i += 1) {
        ctx.fillStyle = i % 2 === 0 ? '#065f46' : '#047857';
        ctx.fillRect(i * stripeW, 0, stripeW + 0.5, H);
      }

      // Soft goal celebration tint
      if (goalFlash > 0.02) {
        ctx.fillStyle =
          goalTeam === 'A'
            ? `rgba(45, 212, 191, ${goalFlash * 0.28})`
            : `rgba(251, 191, 36, ${goalFlash * 0.28})`;
        ctx.fillRect(0, 0, W, H);
      }

      // Pitch lines
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
      ctx.lineWidth = 1.25;
      ctx.strokeRect(padX, padY, W - padX * 2, H - padY * 2);

      // Halfway line & center circle
      ctx.beginPath();
      ctx.moveTo(W / 2, padY);
      ctx.lineTo(W / 2, H - padY);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(W / 2, H / 2, 14, 0, Math.PI * 2);
      ctx.stroke();

      // Penalty boxes
      ctx.strokeRect(padX, H / 2 - 19, 34, 38);
      ctx.strokeRect(W - padX - 34, H / 2 - 19, 34, 38);

      // Goals
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(4, goalTop, padX - 4, goalH);
      ctx.strokeRect(W - padX, goalTop, padX - 4, goalH);

      // Players
      for (const p of players) {
        // Ground shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + 4.5, 5.2, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();

        // Jersey circle
        ctx.fillStyle = p.team === 'A' ? '#f8fafc' : '#f59e0b';
        ctx.strokeStyle = p.team === 'A' ? '#0f766e' : '#78350f';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Tiny highlight dot
        ctx.fillStyle = p.team === 'A' ? '#0f766e' : '#fffbeb';
        ctx.beginPath();
        ctx.arc(p.x - 1.2, p.y - 1.2, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Ball shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.beginPath();
      ctx.ellipse(ball.x, ball.y + 3.2, 3.6, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Ball
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Mini pentagon dot on ball
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(ball.x + 0.5, ball.y - 0.5, 1.0, 0, Math.PI * 2);
      ctx.fill();
    }

    function step(now: number) {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (goalFlash > 0) {
        goalFlash = Math.max(0, goalFlash - dt * 1.4);
      }
      if (kickCooldown > 0) {
        kickCooldown = Math.max(0, kickCooldown - dt);
      }

      // Move ball with gentle grass friction
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      const friction = Math.pow(0.86, dt * 1.8);
      ball.vx *= friction;
      ball.vy *= friction;

      // Top / bottom wall bounce
      if (ball.y < padY + 4) {
        ball.y = padY + 4;
        ball.vy = Math.abs(ball.vy) * 0.9 + 10;
      } else if (ball.y > H - padY - 4) {
        ball.y = H - padY - 4;
        ball.vy = -Math.abs(ball.vy) * 0.9 - 10;
      }

      // Left / right walls & goals
      const inGoalMouth = ball.y >= goalTop + 2 && ball.y <= goalBottom - 2;
      if (ball.x < padX + 3) {
        if (inGoalMouth) {
          resetKickoff('B');
        } else {
          ball.x = padX + 3;
          ball.vx = Math.abs(ball.vx) * 0.92 + 18;
        }
      } else if (ball.x > W - padX - 3) {
        if (inGoalMouth) {
          resetKickoff('A');
        } else {
          ball.x = W - padX - 3;
          ball.vx = -Math.abs(ball.vx) * 0.92 - 18;
        }
      }

      // Ensure ball stays lively even if nobody touches it
      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed < 18) {
        const angle = Math.random() * Math.PI * 2;
        ball.vx += Math.cos(angle) * 28;
        ball.vy += Math.sin(angle) * 18;
      }

      // Find nearest player on each team to chase ball
      const nearestByTeam: Record<'A' | 'B', number> = { A: 0, B: 3 };
      let bestDistA = Infinity;
      let bestDistB = Infinity;
      players.forEach((p, idx) => {
        const d = Math.hypot(ball.x - p.x, ball.y - p.y);
        if (p.team === 'A' && d < bestDistA) {
          bestDistA = d;
          nearestByTeam.A = idx;
        }
        if (p.team === 'B' && d < bestDistB) {
          bestDistB = d;
          nearestByTeam.B = idx;
        }
      });

      players.forEach((p, idx) => {
        p.driftTimer -= dt;
        if (p.driftTimer <= 0) {
          p.driftTimer = 0.6 + Math.random() * 1.1;
          const rangeX = idx === 0 || idx === 3 ? 22 : 95;
          p.driftX = (Math.random() - 0.5) * rangeX * 2;
          p.driftY = (Math.random() - 0.5) * 32;
        }

        const isChaser = idx === nearestByTeam[p.team];
        const targetX = isChaser
          ? ball.x + (Math.random() - 0.5) * 8
          : p.homeX + p.driftX * 0.55 + (ball.x - W / 2) * 0.25;
        const targetY = isChaser
          ? ball.y + (Math.random() - 0.5) * 8
          : p.homeY + p.driftY;

        const dx = targetX - p.x;
        const dy = targetY - p.y;
        const dist = Math.hypot(dx, dy) || 1;
        const maxSpeed = isChaser ? 88 : 54;

        p.vx += ((dx / dist) * maxSpeed - p.vx) * Math.min(1, dt * 6);
        p.vy += ((dy / dist) * maxSpeed - p.vy) * Math.min(1, dt * 6);

        p.x = Math.max(padX + 6, Math.min(W - padX - 6, p.x + p.vx * dt));
        p.y = Math.max(padY + 6, Math.min(H - padY - 6, p.y + p.vy * dt));

        // Kick the ball with lively randomized trajectory toward opponent side
        const ballDist = Math.hypot(ball.x - p.x, ball.y - p.y);
        if (ballDist < 9.5 && kickCooldown <= 0) {
          const goalX = p.team === 'A' ? W - padX : padX;
          const aimY = H / 2 + (Math.random() - 0.5) * 44;
          const aimAngle = Math.atan2(aimY - ball.y, goalX - ball.x) + (Math.random() - 0.5) * 0.65;
          const power = 92 + Math.random() * 68;
          ball.vx = Math.cos(aimAngle) * power;
          ball.vy = Math.sin(aimAngle) * power;
          kickCooldown = 0.28;
        }
      });

      draw();
      rafId = window.requestAnimationFrame(step);
    }

    draw();
    if (!prefersReducedMotion) {
      rafId = window.requestAnimationFrame(step);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="mt-3 overflow-hidden rounded-lg border border-emerald-700/30 bg-emerald-800 shadow-inner"
    >
      <canvas ref={canvasRef} className="block h-14 w-full sm:h-16" />
    </div>
  );
}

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
  const [showReminder, setShowReminder] = useState(false);
  const reminderTimerRef = useRef<number | null>(null);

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

  useEffect(() => {
    return () => {
      if (reminderTimerRef.current !== null) {
        window.clearTimeout(reminderTimerRef.current);
      }
    };
  }, []);

  function triggerReminder() {
    setShowReminder(true);
    if (reminderTimerRef.current !== null) {
      window.clearTimeout(reminderTimerRef.current);
    }
    reminderTimerRef.current = window.setTimeout(() => {
      setShowReminder(false);
      reminderTimerRef.current = null;
    }, 4500);
  }

  function handleCardClick() {
    triggerReminder();
  }

  function handleCardKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      triggerReminder();
    }
  }

  function handleDismissReminder(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    setShowReminder(false);
    if (reminderTimerRef.current !== null) {
      window.clearTimeout(reminderTimerRef.current);
      reminderTimerRef.current = null;
    }
  }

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

  const isActive = phase !== 'ended';
  const { days, hours, minutes, seconds } = splitDuration(remainingMs);
  const safeCircularUrl = getSafeCircularUrl(countdown.circularUrl ?? '');

  const phaseMeta =
    phase === 'ongoing'
      ? {
          statusText: 'Sedang Berlangsung',
          subText: 'Berakhir dalam',
          borderClass: 'border-emerald-200 hover:border-emerald-400 dark:border-emerald-900/70 dark:hover:border-emerald-700',
          accentClass: 'text-emerald-700 dark:text-emerald-400',
          iconWrapClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
          digitClass: 'border-emerald-200/80 bg-emerald-50/60 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200',
        }
      : phase === 'ended'
      ? {
          statusText: 'Telah Berakhir',
          subText: 'Agenda telah selesai dilaksanakan',
          borderClass: 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700',
          accentClass: 'text-slate-600 dark:text-slate-400',
          iconWrapClass: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
          digitClass: 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300',
        }
      : {
          statusText: 'Menuju Pelaksanaan',
          subText: 'Hitung mundur dimulai',
          borderClass: 'border-teal-200 hover:border-teal-400 dark:border-teal-900/70 dark:hover:border-teal-700',
          accentClass: 'text-teal-700 dark:text-teal-400',
          iconWrapClass: 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300',
          digitClass: 'border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100',
        };

  return (
    <div className="relative w-full">
      <div
        role="button"
        tabIndex={0}
        onClick={handleCardClick}
        onKeyDown={handleCardKeyDown}
        className={`w-full cursor-pointer rounded-xl border bg-white text-left shadow-xs transition focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600/40 dark:bg-slate-900 ${phaseMeta.borderClass} ${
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
              <WordRevealTitle
                as="h2"
                text={title}
                className={`mt-0.5 font-semibold tracking-tight text-slate-900 dark:text-slate-100 ${
                  compact ? 'text-sm' : 'text-base'
                }`}
              />
            </div>
          </div>

          {safeCircularUrl && (
            <a
              href={safeCircularUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => event.stopPropagation()}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-1.5 text-xs font-semibold text-teal-800 whitespace-nowrap transition hover:border-teal-600 hover:bg-teal-100/80 dark:border-teal-800 dark:bg-teal-950/50 dark:text-teal-300 dark:hover:border-teal-500"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Surat Edaran</span>
              <ExternalLink className="h-3 w-3 opacity-80" />
            </a>
          )}
        </div>

        {isActive && <MiniSoccerPitch />}

        {isActive ? (
          <div className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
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

      {showReminder && (
        <div
          role="status"
          aria-live="polite"
          className="animate-fade-up mt-2.5 flex items-center justify-between gap-3 rounded-xl border border-teal-600/30 bg-teal-700 px-4 py-2.5 text-left text-xs font-medium text-white shadow-md dark:border-teal-400/30 dark:bg-teal-600"
        >
          <span className="inline-flex items-center gap-2">
            <BellRing className="h-4 w-4 shrink-0 text-amber-200" />
            <span>Sudah kah Lunas SPP? Silahkan Cek SPP. Terima kasih</span>
          </span>
          <button
            type="button"
            onClick={handleDismissReminder}
            aria-label="Tutup notifikasi"
            className="rounded-md p-1 text-white/80 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
