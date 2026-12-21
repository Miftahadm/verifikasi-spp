import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileCheck2,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { useState } from 'react';
import type {
  PortalContent,
  PortalMenuVisibility,
  SantriPortalProfile,
  TahfidzSetoranItem,
} from '../types/adm.ts';
import { GlassyNavTabs } from './GlassyNavTabs.tsx';

export type ReportSubTab =
  | 'pembelajaran'
  | 'tahfidz'
  | 'prestasi'
  | 'agenda'
  | 'perizinan';

interface SantriReportsTabProps {
  activeSubTab: ReportSubTab;
  onSubTabChange: (tab: ReportSubTab) => void;
  portalProfile: SantriPortalProfile;
  portalContent: PortalContent;
  menuVisibility?: PortalMenuVisibility;
}

const WEEK_DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'] as const;
const SETORAN_FILTERS: Array<'Semua' | TahfidzSetoranItem['type']> = [
  'Semua',
  'Hafalan Baru',
  'Murajaah Wajib',
  'Murajaah',
  "Tasmi'",
];

function getJuzCellClass(status: 'tasmi' | 'full' | 'partial' | 'empty'): string {
  switch (status) {
    case 'tasmi':
      return 'border-emerald-600 bg-emerald-600 text-white';
    case 'full':
      return 'border-teal-600 bg-teal-50 text-teal-900 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-200';
    case 'partial':
      return 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-200';
    default:
      return 'border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-500';
  }
}

export function SantriReportsTab({
  activeSubTab,
  onSubTabChange,
  portalProfile,
  portalContent,
  menuVisibility,
}: SantriReportsTabProps) {
  const [selectedDay, setSelectedDay] = useState<(typeof WEEK_DAYS)[number]>('Kam');
  const [setoranFilter, setSetoranFilter] =
    useState<'Semua' | TahfidzSetoranItem['type']>('Semua');

  const schoolPct = Math.round(
    (portalProfile.schoolAttendanceDone / Math.max(1, portalProfile.schoolAttendanceTotal)) * 100
  );
  const pesantrenPct = Math.round(
    (portalProfile.pesantrenAttendanceDone / Math.max(1, portalProfile.pesantrenAttendanceTotal)) *
      100
  );

  const filteredSetoran =
    setoranFilter === 'Semua'
      ? portalProfile.setoranHistory
      : portalProfile.setoranHistory.filter((item) => item.type === setoranFilter);

  const allSubTabs: Array<{ id: ReportSubTab; label: string; visible: boolean }> = [
    {
      id: 'pembelajaran',
      label: 'Pembelajaran',
      visible: !menuVisibility || menuVisibility.pembelajaran !== false,
    },
    {
      id: 'tahfidz',
      label: 'Tahfidz & Tahsin',
      visible:
        !menuVisibility ||
        menuVisibility.tahfidz !== false ||
        menuVisibility.tahsin !== false,
    },
    {
      id: 'prestasi',
      label: 'Buku Konseling, Adab & Prestasi',
      visible: !menuVisibility || menuVisibility.prestasi !== false,
    },
    {
      id: 'agenda',
      label: 'Agenda',
      visible: !menuVisibility || menuVisibility.agenda !== false,
    },
    {
      id: 'perizinan',
      label: 'Perizinan & Kesehatan',
      visible: !menuVisibility || menuVisibility.perizinan !== false,
    },
  ];

  const subTabs = allSubTabs.filter((tab) => tab.visible);
  const resolvedSubTab = subTabs.some((tab) => tab.id === activeSubTab)
    ? activeSubTab
    : (subTabs[0]?.id ?? activeSubTab);

  const tahsinPct = Math.min(
    100,
    Math.round(
      (portalProfile.tahsinCompletedModules / Math.max(1, portalProfile.tahsinTotalModules)) * 100
    )
  );

  return (
    <div className="space-y-5">
      {/* Horizontal Sub-Tab Bar — Glassy Navigation Tabs V5 */}
      <div className="overflow-x-auto pb-1">
        <GlassyNavTabs<ReportSubTab>
          size="sm"
          ariaLabel="Sub-Menu Laporan Santri"
          activeId={resolvedSubTab}
          onChange={onSubTabChange}
          items={subTabs.map((tab) => ({ id: tab.id, label: tab.label }))}
        />
      </div>

      {/* 1. PEMBELAJARAN & KEHADIRAN */}
      {resolvedSubTab === 'pembelajaran' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Pembelajaran Sekolah
                  </p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {portalProfile.schoolAttendanceDone}/{portalProfile.schoolAttendanceTotal} Sesi
                  </p>
                </div>
                <div
                  className="flex h-14 w-14 items-center justify-center rounded-full text-xs font-bold tabular-nums text-teal-800 dark:text-teal-200"
                  style={{
                    background: `conic-gradient(#0f766e ${schoolPct * 3.6}deg, rgba(148,163,184,0.22) 0deg)`,
                  }}
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white dark:bg-slate-900">
                    {schoolPct}%
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Kegiatan Kepesantrenan
                  </p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {portalProfile.pesantrenAttendanceDone}/{portalProfile.pesantrenAttendanceTotal} Sesi
                  </p>
                </div>
                <div
                  className="flex h-14 w-14 items-center justify-center rounded-full text-xs font-bold tabular-nums text-emerald-800 dark:text-emerald-200"
                  style={{
                    background: `conic-gradient(#059669 ${pesantrenPct * 3.6}deg, rgba(148,163,184,0.22) 0deg)`,
                  }}
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white dark:bg-slate-900">
                    {pesantrenPct}%
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="dash-v35-card rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Jadwal & Catatan Pembelajaran Harian
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Hari aktif: {selectedDay} · Sesi kelas & halaqah terpadu
                </p>
              </div>
              <div className="flex gap-1">
                {WEEK_DAYS.map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition ${
                      selectedDay === day
                        ? 'bg-teal-700 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    {day}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {portalProfile.dailySchedule.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Belum ada jadwal pembelajaran harian yang ditambahkan.
                </p>
              ) : (
                portalProfile.dailySchedule.map((item, idx) => (
                  <div
                    key={`${item.time}-${idx}`}
                    className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono tabular-nums text-teal-700 dark:text-teal-400">
                          {item.time}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{item.teacher}</span>
                      </div>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {item.subject}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{item.note}</p>
                    </div>

                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {item.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. TAHFIDZ & TAHSIN TERPADU */}
      {resolvedSubTab === 'tahfidz' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="dash-v35-tile rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">Capaian Tahfidz</p>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-teal-700 dark:text-teal-400">
                {portalProfile.tahfidzPercent}%
              </p>
            </div>
            <div className="dash-v35-tile rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">Juz Selesai</p>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {portalProfile.tahfidzJuzCompleted} Juz
              </p>
            </div>
            <div className="dash-v35-tile rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">Total Ayat Terhafal</p>
              <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {portalProfile.tahfidzTotalAyat}
              </p>
            </div>
            <div className="dash-v35-tile rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">Setoran Terakhir</p>
              <p className="mt-1 truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                {portalProfile.tahfidzLastSurah}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                Target: {portalProfile.tahfidzNextTarget}
              </p>
            </div>
          </div>

          {/* Program Tahsin Al-Qur'an (Terintegrasi) */}
          <div className="dash-v35-card rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <BookOpen className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      Program Tahsin &amp; Evaluasi Tajwid
                    </p>
                    <h3 className="mt-0.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                      {portalProfile.tahsinLevel && portalProfile.tahsinLevel !== '-'
                        ? portalProfile.tahsinLevel
                        : 'Belum ada data level tahsin'}
                    </h3>
                  </div>
                  <span className="font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {tahsinPct}%
                  </span>
                </div>

                {portalProfile.tahsinNote.trim() && (
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {portalProfile.tahsinNote}
                  </p>
                )}

                <div className="mt-3.5">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
                    <span>Progres Modul Tahsin</span>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {portalProfile.tahsinCompletedModules}/{portalProfile.tahsinTotalModules} Modul
                    </span>
                  </div>
                  <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all"
                      style={{ width: `${tahsinPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Peta 30 Juz */}
          <div className="dash-v35-card rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Peta Capaian 30 Juz Al-Qur&apos;an
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ringkasan status hafalan per juz dari Juz 1 hingga Juz 30
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
                  Tasmi&apos;
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs border border-teal-600 bg-teal-50 dark:bg-teal-950" />
                  Selesai
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs border border-amber-400 bg-amber-50 dark:bg-amber-950" />
                  Berjalan
                </span>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-5 gap-2 sm:grid-cols-10">
              {portalProfile.juzStatuses.map((cell) => (
                <div
                  key={cell.juz}
                  className={`dash-v35-tile flex flex-col items-center justify-center rounded-lg border py-2 text-center font-mono text-xs font-semibold tabular-nums ${getJuzCellClass(
                    cell.status
                  )}`}
                  title={`Juz ${cell.juz}: ${cell.status}`}
                >
                  <span>{cell.juz}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Riwayat Setoran */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Riwayat Setoran Tahfidz
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {SETORAN_FILTERS.map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    onClick={() => setSetoranFilter(filter)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition ${
                      setoranFilter === filter
                        ? 'bg-teal-700 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    {filter}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {filteredSetoran.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Belum ada catatan setoran pada kategori ini.
                </p>
              ) : (
                filteredSetoran.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-teal-700 dark:text-teal-400">
                          {item.type}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{item.date}</span>
                      </div>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {item.surahRange}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{item.note}</p>
                    </div>
                    <div className="text-left sm:text-right">
                      <p className="font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                        Nilai {item.score}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        {item.ayatCount} ayat
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. BUKU KONSELING, ADAB & PRESTASI */}
      {resolvedSubTab === 'prestasi' && (
        <div className="space-y-5">
          {(Boolean(portalProfile.adabNote?.trim()) ||
            (portalProfile.konselingAdab && portalProfile.konselingAdab.length > 0)) && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Buku Konseling, Adab &amp; Disiplin Santri
              </h3>
              {portalProfile.adabNote?.trim() && (
                <p className="mt-2 rounded-lg border border-teal-100 bg-teal-50/70 px-3.5 py-2.5 text-xs text-teal-900 dark:border-teal-900/60 dark:bg-teal-950/40 dark:text-teal-200">
                  {portalProfile.adabNote}
                </p>
              )}
              {portalProfile.konselingAdab && portalProfile.konselingAdab.length > 0 && (
                <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                  {portalProfile.konselingAdab.map((item) => (
                    <div key={item.id} className="py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2 text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-teal-700 dark:text-teal-400">
                            {item.category}
                          </span>
                          {item.date && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{item.date}</span>
                            </>
                          )}
                          {item.counselor && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{item.counselor}</span>
                            </>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {typeof item.points === 'number' && item.points !== 0 && (
                            <span
                              className={`font-mono text-xs font-bold tabular-nums ${
                                item.points < 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {item.points > 0 ? `+${item.points}` : item.points} poin
                            </span>
                          )}
                          {item.status && (
                            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                              {item.status}
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </p>
                      {item.note && (
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                          {item.note}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Catatan Prestasi &amp; Apresiasi Santri
            </h3>
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {portalProfile.prestasi.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Belum ada catatan prestasi yang ditambahkan.
                </p>
            ) : (
              portalProfile.prestasi.map((item) => (
                <div key={item.id} className="flex items-start gap-3 py-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                    <Award className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-amber-700 dark:text-amber-400">
                        {item.level}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.date}</span>
                    </div>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Penyelenggara: {item.organizer}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
        </div>
      )}

      {/* 5. AGENDA */}
      {resolvedSubTab === 'agenda' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Agenda Resmi Pesantren & Akademik
          </h3>
          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {portalContent.agenda.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Belum ada agenda pesantren yang dijadwalkan.
              </p>
            ) : (
              portalContent.agenda.map((ag) => (
                <div key={ag.id} className="flex items-start gap-3 py-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300">
                    <Calendar className="h-4 w-4" />
                  </div>
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-teal-700 dark:text-teal-400">
                        {ag.category}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{ag.date}</span>
                    </div>
                    <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {ag.title}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" />
                        {ag.time}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {ag.location}
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 6. PERIZINAN & KESEHATAN */}
      {resolvedSubTab === 'perizinan' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Riwayat Perizinan & Kesehatan Santri
          </h3>
          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {portalProfile.perizinan.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Belum ada catatan perizinan atau kesehatan.
              </p>
            ) : (
              portalProfile.perizinan.map((item) => (
                <div key={item.id} className="flex items-start gap-3 py-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {item.type === 'Kesehatan' ? (
                      <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    ) : item.type === 'Izin Pulang' ? (
                      <FileCheck2 className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                    ) : (
                      <ClipboardCheck className="h-4 w-4 text-slate-600 dark:text-slate-300" />
                    )}
                  </div>
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {item.type}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{item.date}</span>
                      </div>
                      <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {item.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{item.note}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
