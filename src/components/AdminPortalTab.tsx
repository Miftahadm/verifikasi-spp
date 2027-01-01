import {
  BookOpen,
  Calendar,
  ClipboardCheck,
  CreditCard,
  FileSearch,
  LayoutGrid,
  Plane,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  User,
  Users,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  DEFAULT_PORTAL_MENU_VISIBILITY,
  saveCloudAppConfig,
  saveCloudSyncHeartbeat,
} from '../lib/cloudSync.ts';
import type {
  AppConfig,
  DailyScheduleSession,
  DisiplinImportSummary,
  KonselingAdabItem,
  PerizinanItem,
  PortalAgendaItem,
  PortalAnnouncement,
  PortalContent,
  PortalMenuKey,
  PortalMenuVisibility,
  PortalNewsItem,
  PrestasiItem,
  SantriPortalProfile,
  SantriRecord,
  TahfidzSetoranItem,
} from '../types/adm.ts';

interface AdminPortalTabProps {
  token: string;
  students: SantriRecord[];
  config: AppConfig;
  isCloudAdmin: boolean;
  onConfigUpdated: (nextConfig: AppConfig) => void;
  onNotice: (notice: { type: 'success' | 'error'; text: string }) => void;
  onAuthExpired: () => void;
}

type StudentEditorSection = 'akademik' | 'buku-santri' | 'perizinan';

const MENU_CONTROL_ITEMS: Array<{
  id: string;
  keys: PortalMenuKey[];
  label: string;
  desc: string;
  icon: typeof ClipboardCheck;
}> = [
  {
    id: 'pembelajaran',
    keys: ['pembelajaran'],
    label: 'Pembelajaran',
    desc: 'Kehadiran sekolah/pesantren, grafik 6 bulan & jadwal harian',
    icon: ClipboardCheck,
  },
  {
    id: 'buku-santri',
    keys: ['tahfidz', 'tahsin', 'prestasi'],
    label: 'Buku Konseling, Adab, Prestasi & Tahfidz Santri',
    desc: 'Konseling, adab, disiplin, prestasi, serta Tahfidz & Tahsin terpadu',
    icon: Sparkles,
  },
  {
    id: 'keuangan',
    keys: ['keuangan'],
    label: 'Keuangan & SPP',
    desc: 'Tagihan SPP Jan–Jun, Semester Ganjil & info SiCashless',
    icon: CreditCard,
  },
  {
    id: 'boarding',
    keys: ['boarding'],
    label: 'HER & Boarding Pass',
    desc: 'Status HER NAIK KELAS & kartu Boarding Pass HER Kelas',
    icon: Plane,
  },
  {
    id: 'agenda',
    keys: ['agenda'],
    label: 'Agenda',
    desc: 'Jadwal kegiatan akademik & agenda pesantren',
    icon: Calendar,
  },
  {
    id: 'perizinan',
    keys: ['perizinan'],
    label: 'Perizinan & Kesehatan',
    desc: 'Log izin pulang, kegiatan luar & pemantauan UKS',
    icon: ShieldCheck,
  },
  {
    id: 'tanya',
    keys: ['tanya'],
    label: 'Tanya Data',
    desc: 'Pencarian cepat rincian SPP, HER & SiCashless santri',
    icon: FileSearch,
  },
  {
    id: 'akun',
    keys: ['akun'],
    label: 'Akun & Identitas',
    desc: 'Identitas resmi santri & pengaturan tema tampilan',
    icon: User,
  },
];

const JUZ_STATUS_CYCLE: Array<'empty' | 'partial' | 'full' | 'tasmi'> = [
  'empty',
  'partial',
  'full',
  'tasmi',
];

function getJuzEditorBtnClass(status: 'empty' | 'partial' | 'full' | 'tasmi'): string {
  switch (status) {
    case 'tasmi':
      return 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700';
    case 'full':
      return 'border-teal-600 bg-teal-50 text-teal-900 hover:bg-teal-100';
    case 'partial':
      return 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100';
    default:
      return 'border-slate-200 bg-white text-slate-500 hover:border-slate-400';
  }
}

function getJuzStatusLabel(status: 'empty' | 'partial' | 'full' | 'tasmi'): string {
  switch (status) {
    case 'tasmi':
      return "Tasmi'";
    case 'full':
      return 'Selesai';
    case 'partial':
      return 'Berjalan';
    default:
      return 'Belum';
  }
}

export function AdminPortalTab({
  token,
  students,
  config,
  isCloudAdmin,
  onConfigUpdated,
  onNotice,
  onAuthExpired,
}: AdminPortalTabProps) {
  // Menu visibility & reset controls
  const [menuVisibility, setMenuVisibility] = useState<PortalMenuVisibility>({
    ...DEFAULT_PORTAL_MENU_VISIBILITY,
    ...(config.menuVisibility ?? {}),
  });
  const [savingMenuVisibility, setSavingMenuVisibility] = useState(false);
  const [confirmResetPortal, setConfirmResetPortal] = useState(false);
  const [resettingPortal, setResettingPortal] = useState(false);

  // Global portal content
  const [content, setContent] = useState<PortalContent | null>(null);
  const [loadingContent, setLoadingContent] = useState(true);
  const [savingContent, setSavingContent] = useState(false);

  // Per-student detailed academic & tahfidz editor
  const [selectedBsi, setSelectedBsi] = useState<string>('');
  const [studentQuery, setStudentQuery] = useState('');
  const [profile, setProfile] = useState<SantriPortalProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [editorSection, setEditorSection] = useState<StudentEditorSection>('buku-santri');
  const [importingDisiplin, setImportingDisiplin] = useState(false);
  const [lastImportSummary, setLastImportSummary] = useState<DisiplinImportSummary | null>(null);
  const disiplinFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMenuVisibility({
      ...DEFAULT_PORTAL_MENU_VISIBILITY,
      ...(config.menuVisibility ?? {}),
    });
  }, [config.menuVisibility]);

  const filteredStudents = students
    .filter((s) => {
      const q = studentQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        s.nama.toLowerCase().includes(q) ||
        s.bsi.toLowerCase().includes(q) ||
        s.kelas.toLowerCase().includes(q)
      );
    })
    .slice(0, 40);

  const selectedStudent = students.find((s) => s.bsi === selectedBsi) ?? null;

  useEffect(() => {
    let active = true;
    fetch('/api/portal/content')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: PortalContent | null) => {
        if (active && data && typeof data.welcomeHeadline === 'string') {
          setContent(data);
        }
      })
      .finally(() => {
        if (active) setLoadingContent(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedBsi && students.length > 0) {
      setSelectedBsi(students[0].bsi);
    }
  }, [selectedBsi, students]);

  useEffect(() => {
    if (!selectedBsi) return;
    let active = true;
    setLoadingProfile(true);
    fetch(`/api/admin/portal/student/${encodeURIComponent(selectedBsi)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (res.status === 401) {
          onAuthExpired();
          return null;
        }
        return res.ok ? ((await res.json()) as { profile?: SantriPortalProfile }) : null;
      })
      .then((data) => {
        if (active && data?.profile) {
          setProfile(data.profile);
        }
      })
      .finally(() => {
        if (active) setLoadingProfile(false);
      });

    return () => {
      active = false;
    };
  }, [selectedBsi, token, onAuthExpired]);

  async function handleSaveMenuVisibility() {
    setSavingMenuVisibility(true);
    try {
      const res = await fetch('/api/admin/config', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ menuVisibility }),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as { config?: AppConfig; error?: string };
      if (!res.ok || !data.config) {
        onNotice({
          type: 'error',
          text: data.error || 'Gagal menyimpan pengaturan visibilitas menu.',
        });
        return;
      }

      onConfigUpdated(data.config);

      if (isCloudAdmin) {
        try {
          await saveCloudAppConfig(data.config);
          await saveCloudSyncHeartbeat('portal:menu-visibility', students.length);
        } catch {
          onNotice({
            type: 'error',
            text: 'Kontrol menu tersimpan lokal, namun sinkronisasi Cloud gagal.',
          });
          return;
        }
      }

      onNotice({
        type: 'success',
        text: 'Kontrol fitur "Semua Menu" Dashboard Santri berhasil diperbarui.',
      });
    } catch {
      onNotice({ type: 'error', text: 'Gagal menghubungi server saat menyimpan kontrol menu.' });
    } finally {
      setSavingMenuVisibility(false);
    }
  }

  async function handleResetPortalData() {
    setResettingPortal(true);
    try {
      const res = await fetch('/api/admin/portal/reset', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as {
        reset?: boolean;
        content?: PortalContent;
        config?: AppConfig;
        error?: string;
      };
      if (!res.ok || !data.reset) {
        onNotice({
          type: 'error',
          text: data.error || 'Gagal mereset dan mengosongkan data Portal Santri.',
        });
        return;
      }

      if (data.content) {
        setContent(data.content);
      }

      const defaultMenu = { ...DEFAULT_PORTAL_MENU_VISIBILITY };
      setMenuVisibility(defaultMenu);

      if (data.config) {
        onConfigUpdated(data.config);
        if (isCloudAdmin) {
          try {
            await saveCloudAppConfig(data.config);
            await saveCloudSyncHeartbeat('portal:reset-default', students.length);
          } catch {
            // Local reset already completed
          }
        }
      }

      if (selectedBsi) {
        try {
          const profRes = await fetch(
            `/api/admin/portal/student/${encodeURIComponent(selectedBsi)}`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (profRes.ok) {
            const profData = (await profRes.json()) as { profile?: SantriPortalProfile };
            if (profData.profile) {
              setProfile(profData.profile);
            }
          }
        } catch {
          // Ignore refresh error; profile will reload on selection change
        }
      }

      setConfirmResetPortal(false);
      onNotice({
        type: 'success',
        text: 'Semua data menu Dashboard Santri (kecuali Keuangan & Boarding Pass) berhasil direset dan dikosongkan ke default.',
      });
    } catch {
      onNotice({
        type: 'error',
        text: 'Gagal menghubungi server saat mereset data Portal Santri.',
      });
    } finally {
      setResettingPortal(false);
    }
  }

  async function handleSaveContent(e: FormEvent) {
    e.preventDefault();
    if (!content) return;
    setSavingContent(true);
    try {
      const res = await fetch('/api/admin/portal/content', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(content),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as { content?: PortalContent; error?: string };
      if (!res.ok || !data.content) {
        onNotice({ type: 'error', text: data.error || 'Gagal menyimpan konten Portal Santri.' });
        return;
      }
      setContent(data.content);
      onNotice({
        type: 'success',
        text: 'Konten global Portal Santri (Sambutan, Pengumuman, Berita, Agenda) berhasil disimpan.',
      });
    } catch {
      onNotice({ type: 'error', text: 'Gagal menghubungi server saat menyimpan konten portal.' });
    } finally {
      setSavingContent(false);
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (!profile || !selectedBsi) return;
    setSavingProfile(true);
    try {
      const res = await fetch(`/api/admin/portal/student/${encodeURIComponent(selectedBsi)}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(profile),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as { profile?: SantriPortalProfile; error?: string };
      if (!res.ok || !data.profile) {
        onNotice({ type: 'error', text: data.error || 'Gagal menyimpan data santri portal.' });
        return;
      }
      setProfile(data.profile);
      onNotice({
        type: 'success',
        text: `Data lengkap akademik, tahfidz & laporan santri BSI ${selectedBsi} berhasil disimpan.`,
      });
    } catch {
      onNotice({ type: 'error', text: 'Gagal menghubungi server saat menyimpan profil santri.' });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleImportJsonDisiplinFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const isAllowedType =
      lowerName.endsWith('.json') ||
      file.type === 'application/json' ||
      file.type === 'text/plain';
    if (!isAllowedType) {
      onNotice({
        type: 'error',
        text: 'Format file tidak diizinkan. Unggah file berekstensi .json dari ekspor Adm. Ngajar.',
      });
      return;
    }

    if (file.size > 1_500_000) {
      onNotice({
        type: 'error',
        text: 'Ukuran file JSON Disiplin terlalu besar (maksimal 1.5 MB).',
      });
      return;
    }

    setImportingDisiplin(true);
    try {
      const rawText = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        onNotice({
          type: 'error',
          text: 'Isi file bukan format JSON yang valid. Pastikan file berasal dari ekspor Adm. Ngajar.',
        });
        return;
      }

      const res = await fetch('/api/admin/portal/import-disiplin', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(parsed),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }

      const data = (await res.json()) as {
        summary?: DisiplinImportSummary;
        updatedBsis?: string[];
        error?: string;
      };
      if (!res.ok || !data.summary) {
        onNotice({
          type: 'error',
          text: data.error || 'Gagal mengimpor file JSON Disiplin.',
        });
        return;
      }

      setLastImportSummary(data.summary);

      // Refresh selected student profile if updated (or reload current)
      if (selectedBsi) {
        const profRes = await fetch(
          `/api/admin/portal/student/${encodeURIComponent(selectedBsi)}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (profRes.ok) {
          const profData = (await profRes.json()) as { profile?: SantriPortalProfile };
          if (profData.profile) {
            setProfile(profData.profile);
          }
        }
      }

      onNotice({
        type: 'success',
        text: `Impor JSON Disiplin selesai: ${data.summary.matchedCount} dari ${data.summary.importedCount} santri berhasil diperbarui.`,
      });
    } catch {
      onNotice({
        type: 'error',
        text: 'Gagal menghubungi server saat mengimpor JSON Disiplin.',
      });
    } finally {
      setImportingDisiplin(false);
    }
  }

  function addAnnouncement() {
    if (!content) return;
    const next: PortalAnnouncement = {
      id: `ann-${Date.now()}`,
      title: 'Pengumuman Baru',
      date: 'Desember 2026',
      category: 'Informasi',
      body: 'Isi pengumuman untuk wali santri.',
    };
    setContent({ ...content, announcements: [next, ...content.announcements] });
  }

  function addNews() {
    if (!content) return;
    const next: PortalNewsItem = {
      id: `news-${Date.now()}`,
      title: 'Kabar Terbaru Pesantren',
      date: 'Des 2026',
      tag: 'Kegiatan',
      summary: 'Ringkasan berita kegiatan santri.',
    };
    setContent({ ...content, news: [next, ...content.news] });
  }

  function addAgenda() {
    if (!content) return;
    const next: PortalAgendaItem = {
      id: `ag-${Date.now()}`,
      title: 'Agenda Baru',
      date: '25 Des 2026',
      time: '08:00 WIB',
      location: 'Aula Pondok',
      category: 'Akademik',
    };
    setContent({ ...content, agenda: [next, ...content.agenda] });
  }

  function cycleJuzStatus(juzNumber: number) {
    if (!profile) return;
    const updatedJuz = profile.juzStatuses.map((item) => {
      if (item.juz !== juzNumber) return item;
      const idx = JUZ_STATUS_CYCLE.indexOf(item.status);
      const nextStatus = JUZ_STATUS_CYCLE[(idx + 1) % JUZ_STATUS_CYCLE.length];
      return { ...item, status: nextStatus };
    });
    const completedCount = updatedJuz.filter(
      (j) => j.status === 'full' || j.status === 'tasmi'
    ).length;
    const partialCount = updatedJuz.filter((j) => j.status === 'partial').length;
    const autoPct = Number((((completedCount + partialCount * 0.5) / 30) * 100).toFixed(1));
    setProfile({
      ...profile,
      juzStatuses: updatedJuz,
      tahfidzJuzCompleted: completedCount,
      tahfidzPercent: autoPct,
    });
  }

  function applySequentialJuz(targetFullCount: number) {
    if (!profile) return;
    const updatedJuz = Array.from({ length: 30 }, (_, idx) => {
      const juz = idx + 1;
      if (juz <= targetFullCount) {
        return { juz, status: 'full' as const };
      }
      if (juz === targetFullCount + 1 && targetFullCount < 30) {
        return { juz, status: 'partial' as const };
      }
      return { juz, status: 'empty' as const };
    });
    const autoPct = Number(((targetFullCount / 30) * 100).toFixed(1));
    setProfile({
      ...profile,
      juzStatuses: updatedJuz,
      tahfidzJuzCompleted: targetFullCount,
      tahfidzPercent: autoPct,
    });
  }

  function addDailyScheduleRow() {
    if (!profile) return;
    const nextRow: DailyScheduleSession = {
      time: '13:30 – 15:00',
      subject: 'Mata Pelajaran / Halaqah Baru',
      teacher: 'Ustadz Pengampu',
      status: 'Hadir',
      note: 'Catatan kehadiran sesi',
    };
    setProfile({
      ...profile,
      dailySchedule: [...profile.dailySchedule, nextRow],
    });
  }

  function addSetoranRow() {
    if (!profile) return;
    const nextRow: TahfidzSetoranItem = {
      id: `st-${Date.now()}`,
      date: 'Hari ini',
      type: 'Hafalan Baru',
      surahRange: 'An-Naba 1–20',
      ayatCount: 20,
      score: 'Mumtaz (95)',
      note: 'Lancar dengan tajwid baik',
    };
    setProfile({
      ...profile,
      setoranHistory: [nextRow, ...profile.setoranHistory],
    });
  }

  function addPrestasiRow() {
    if (!profile) return;
    const nextRow: PrestasiItem = {
      id: `pr-${Date.now()}`,
      title: 'Juara / Penghargaan Baru',
      level: 'Tingkat Pesantren',
      date: 'Desember 2026',
      organizer: 'Pesantren / Panitia',
    };
    setProfile({
      ...profile,
      prestasi: [nextRow, ...profile.prestasi],
    });
  }

  function addPerizinanRow() {
    if (!profile) return;
    const nextRow: PerizinanItem = {
      id: `iz-${Date.now()}`,
      type: 'Izin Pulang',
      date: 'Desember 2026',
      status: 'Disetujui',
      note: 'Keterangan izin atau kesehatan santri',
    };
    setProfile({
      ...profile,
      perizinan: [nextRow, ...profile.perizinan],
    });
  }

  function addKonselingAdabRow() {
    if (!profile) return;
    const nextRow: KonselingAdabItem = {
      id: `ka-${Date.now()}`,
      date: 'Desember 2026',
      category: 'Adab',
      title: 'Catatan Konseling / Adab Baru',
      points: 0,
      status: 'Pembinaan',
      counselor: 'Pembina / Konselor',
      note: 'Deskripsi pembinaan adab atau disiplin santri.',
    };
    setProfile({
      ...profile,
      konselingAdab: [nextRow, ...(profile.konselingAdab ?? [])],
    });
  }

  const activeMenuCount = MENU_CONTROL_ITEMS.filter((item) =>
    item.keys.some((key) => menuVisibility[key] !== false)
  ).length;
  const schoolPct = profile
    ? Math.round((profile.schoolAttendanceDone / Math.max(1, profile.schoolAttendanceTotal)) * 100)
    : 0;
  const pesantrenPct = profile
    ? Math.round(
        (profile.pesantrenAttendanceDone / Math.max(1, profile.pesantrenAttendanceTotal)) * 100
      )
    : 0;

  return (
    <section className="mt-6 space-y-6">
      {/* 1. Kontrol Fitur "Semua Menu" Dashboard Santri */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <LayoutGrid className="h-4 w-4 shrink-0 text-teal-700" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Kontrol Fitur &ldquo;Semua Menu&rdquo; Dashboard Santri
              </h2>
              <p className="text-xs text-slate-500">
                Aktifkan atau sembunyikan modul yang tampil di Semua Menu, Sidebar, dan tab Laporan Wali Santri ({activeMenuCount}/{MENU_CONTROL_ITEMS.length} menu aktif).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmResetPortal((prev) => !prev)}
              disabled={resettingPortal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 whitespace-nowrap shrink-0 transition hover:bg-rose-100 disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={() => setMenuVisibility({ ...DEFAULT_PORTAL_MENU_VISIBILITY })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition hover:border-teal-600 hover:text-teal-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Aktifkan Semua</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSaveMenuVisibility()}
              disabled={savingMenuVisibility}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition hover:bg-teal-800 disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{savingMenuVisibility ? 'Menyimpan...' : 'Simpan Kontrol Menu'}</span>
            </button>
          </div>
        </div>

        {confirmResetPortal && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50/80 px-4 py-3 text-xs text-rose-900">
            <p className="font-medium">
              Reset &amp; kosongkan seluruh data Pembelajaran, Buku Konseling, Adab, Prestasi &amp; Tahfidz Santri, Perizinan, Pengumuman, Berita &amp; Agenda ke default? Data Keuangan (SPP/SiCashless) dan Boarding Pass tetap aman.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmResetPortal(false)}
                disabled={resettingPortal}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void handleResetPortalData()}
                disabled={resettingPortal}
                className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-60"
              >
                {resettingPortal ? 'Mereset...' : 'Ya, Reset & Kosongkan'}
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {MENU_CONTROL_ITEMS.map((item) => {
            const Icon = item.icon;
            const enabled = item.keys.some((key) => menuVisibility[key] !== false);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  setMenuVisibility((prev) => {
                    const nextVal = !item.keys.some((key) => prev[key] !== false);
                    const updated = { ...prev };
                    for (const key of item.keys) {
                      updated[key] = nextVal;
                    }
                    return updated;
                  })
                }
                aria-pressed={enabled}
                className={`flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                  enabled
                    ? 'border-teal-300 bg-teal-50/50 hover:border-teal-500'
                    : 'border-slate-200 bg-slate-50/70 opacity-75 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                      enabled ? 'bg-teal-700 text-white' : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                      enabled
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-slate-200 bg-white text-slate-500'
                    }`}
                  >
                    {enabled ? 'Tampil' : 'Sembunyi'}
                  </span>
                </div>
                <div className="mt-2.5">
                  <p className="text-xs font-semibold text-slate-900">{item.label}</p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-500">
                    {item.desc}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Per-Student Detailed Academic, Tahfidz, Tahsin, Prestasi & Perizinan Editor */}
      <form
        onSubmit={handleSaveProfile}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Users className="h-4 w-4 shrink-0 text-teal-700" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Buku Konseling, Adab, Prestasi &amp; Tahfidz Santri
              </h2>
              <p className="text-xs text-slate-500">
                Kelola konseling, adab, disiplin, prestasi, Tahfidz 30 Juz, Tahsin, akademik &amp; perizinan per santri — atau impor langsung dari JSON Disiplin aplikasi Adm. Ngajar.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={disiplinFileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleImportJsonDisiplinFile(e)}
              className="hidden"
              aria-label="Pilih file JSON Disiplin dari Adm. Ngajar"
            />
            <button
              type="button"
              onClick={() => disiplinFileInputRef.current?.click()}
              disabled={importingDisiplin}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-white px-3.5 py-2 text-xs font-semibold text-teal-800 whitespace-nowrap shrink-0 transition hover:bg-teal-50 disabled:opacity-60"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{importingDisiplin ? 'Mengimpor...' : 'JSON Disiplin'}</span>
            </button>
            <button
              type="submit"
              disabled={loadingProfile || savingProfile || !profile}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition hover:bg-teal-800 disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{savingProfile ? 'Menyimpan...' : 'Simpan Data Santri'}</span>
            </button>
          </div>
        </div>

        {lastImportSummary && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
            <p className="font-semibold">
              Impor JSON Disiplin ({lastImportSummary.sourceApp}): {lastImportSummary.matchedCount} dari{' '}
              {lastImportSummary.importedCount} santri diperbarui.
            </p>
            {lastImportSummary.unmatchedBsi.length > 0 && (
              <p className="mt-0.5 text-[11px] text-amber-800">
                Tidak cocok ({lastImportSummary.unmatchedBsi.length}):{' '}
                {lastImportSummary.unmatchedBsi.slice(0, 8).join(', ')}
                {lastImportSummary.unmatchedBsi.length > 8 ? '…' : ''}
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={studentQuery}
              onChange={(e) => setStudentQuery(e.target.value)}
              placeholder="Filter nama, kelas, atau BSI santri..."
              className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-xs text-slate-900"
            />
          </div>

          <select
            value={selectedBsi}
            onChange={(e) => setSelectedBsi(e.target.value)}
            aria-label="Pilih Santri"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
          >
            {filteredStudents.map((s) => (
              <option key={s.bsi} value={s.bsi}>
                {s.nama} — {s.kelas} ({s.bsi})
              </option>
            ))}
          </select>
        </div>

        {selectedStudent && (
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs sm:grid-cols-4">
            <div>
              <span className="text-[11px] text-slate-500">Santri Terpilih</span>
              <p className="font-semibold text-slate-900">{selectedStudent.nama}</p>
            </div>
            <div>
              <span className="text-[11px] text-slate-500">Kelas · BSI</span>
              <p className="font-mono font-medium text-slate-800">
                {selectedStudent.kelas} · {selectedStudent.bsi}
              </p>
            </div>
            <div>
              <span className="text-[11px] text-slate-500">HER NAIK KELAS</span>
              <p className="font-medium text-teal-800">
                {selectedStudent.herNaikKelas || '-'}
              </p>
            </div>
            <div>
              <span className="text-[11px] text-slate-500">SiCashless · Saldo</span>
              <p className="font-mono font-medium text-slate-800">
                {selectedStudent.siCashless || '-'} ({selectedStudent.saldoCashless || 'Rp 0'})
              </p>
            </div>
          </div>
        )}

        {/* Section Tabs inside Per-Student Editor */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
          {(
            [
              {
                id: 'buku-santri',
                label: 'Buku Konseling, Adab, Prestasi & Tahfidz Santri',
              },
              { id: 'akademik', label: 'Akademik & Kehadiran' },
              { id: 'perizinan', label: 'Perizinan & Kesehatan' },
            ] as const
          ).map((tab) => {
            const active = editorSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setEditorSection(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                  active
                    ? 'bg-teal-700 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-teal-600 hover:text-teal-700'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {loadingProfile || !profile ? (
          <p className="text-xs text-slate-500">Memuat profil santri...</p>
        ) : (
          <div className="space-y-5 pt-1">
            {/* SUB-SECTION A: AKADEMIK & KEHADIRAN */}
            {editorSection === 'akademik' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Hadir Sekolah (Sesi) ·{' '}
                      <span className="font-mono text-teal-700">{schoolPct}%</span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={profile.schoolAttendanceDone}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          schoolAttendanceDone: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Total Sesi Sekolah
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={profile.schoolAttendanceTotal}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          schoolAttendanceTotal: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Hadir Pesantren (Sesi) ·{' '}
                      <span className="font-mono text-teal-700">{pesantrenPct}%</span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={profile.pesantrenAttendanceDone}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          pesantrenAttendanceDone: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Total Sesi Pesantren
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={profile.pesantrenAttendanceTotal}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          pesantrenAttendanceTotal: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                </div>

                {/* Tren Kehadiran 6 Bulan */}
                <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4">
                  <h3 className="text-xs font-semibold text-slate-800">
                    Tren Kehadiran Bulanan (%)
                  </h3>
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-6">
                    {profile.monthlyAttendanceTrend.map((m, idx) => (
                      <div key={`${m.month}-${idx}`} className="rounded-lg border border-slate-200 bg-white p-2.5">
                        <label className="block text-[11px] font-semibold text-slate-600">
                          {m.month || `Bln ${idx + 1}`}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={m.percent}
                          onChange={(e) => {
                            const val = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                            setProfile({
                              ...profile,
                              monthlyAttendanceTrend: profile.monthlyAttendanceTrend.map((x, i) =>
                                i === idx ? { ...x, percent: val } : x
                              ),
                            });
                          }}
                          className="mt-1 w-full rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                        />
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded bg-slate-100">
                          <div
                            className="h-full bg-teal-600"
                            style={{ width: `${Math.min(100, Math.max(0, m.percent))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Jadwal & Kehadiran Harian */}
                <div className="space-y-3 border-t border-slate-100 pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-800">
                        Log Jadwal & Kehadiran Harian Santri
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Tampil pada kartu Pembelajaran & Kehadiran di Portal Santri.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addDailyScheduleRow}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 whitespace-nowrap shrink-0 hover:border-teal-600 hover:text-teal-700"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Tambah Sesi</span>
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {profile.dailySchedule.map((sesi, idx) => (
                      <div
                        key={`sched-${idx}`}
                        className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-12"
                      >
                        <input
                          type="text"
                          value={sesi.time}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              dailySchedule: profile.dailySchedule.map((x, i) =>
                                i === idx ? { ...x, time: e.target.value } : x
                              ),
                            })
                          }
                          placeholder="07:00 – 08:30"
                          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs sm:col-span-2"
                        />
                        <input
                          type="text"
                          value={sesi.subject}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              dailySchedule: profile.dailySchedule.map((x, i) =>
                                i === idx ? { ...x, subject: e.target.value } : x
                              ),
                            })
                          }
                          placeholder="Mata Pelajaran / Halaqah"
                          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-3"
                        />
                        <input
                          type="text"
                          value={sesi.teacher}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              dailySchedule: profile.dailySchedule.map((x, i) =>
                                i === idx ? { ...x, teacher: e.target.value } : x
                              ),
                            })
                          }
                          placeholder="Pengampu"
                          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-3"
                        />
                        <select
                          value={sesi.status}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              dailySchedule: profile.dailySchedule.map((x, i) =>
                                i === idx
                                  ? {
                                      ...x,
                                      status: e.target.value as DailyScheduleSession['status'],
                                    }
                                  : x
                              ),
                            })
                          }
                          className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs sm:col-span-2"
                        >
                          <option value="Hadir">Hadir</option>
                          <option value="Izin">Izin</option>
                          <option value="Sakit">Sakit</option>
                          <option value="Terjadwal">Terjadwal</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setProfile({
                              ...profile,
                              dailySchedule: profile.dailySchedule.filter((_, i) => i !== idx),
                            })
                          }
                          aria-label="Hapus sesi jadwal"
                          className="flex items-center justify-center rounded border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 sm:col-span-2"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        <input
                          type="text"
                          value={sesi.note}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              dailySchedule: profile.dailySchedule.map((x, i) =>
                                i === idx ? { ...x, note: e.target.value } : x
                              ),
                            })
                          }
                          placeholder="Catatan sesi pembelajaran"
                          className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-12"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* UNIFIED SECTION: BUKU KONSELING, ADAB, PRESTASI & TAHFIDZ SANTRI */}
            {editorSection === 'buku-santri' && (
              <div className="space-y-6">
                {/* 1. Buku Konseling & Adab */}
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-900">
                        Buku Konseling, Adab &amp; Disiplin Santri
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Catatan pembinaan adab, konseling, disiplin, dan apresiasi (dapat diimpor lewat tombol JSON Disiplin dari Adm. Ngajar).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addKonselingAdabRow}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 whitespace-nowrap shrink-0 hover:border-teal-600 hover:text-teal-700"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Tambah Catatan</span>
                    </button>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700">
                      Ringkasan Adab &amp; Akhlak Santri
                    </label>
                    <textarea
                      rows={2}
                      value={profile.adabNote ?? ''}
                      onChange={(e) => setProfile({ ...profile, adabNote: e.target.value })}
                      placeholder="Ringkasan perkembangan adab, akhlak, dan kedisiplinan santri..."
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                    />
                  </div>

                  {(!profile.konselingAdab || profile.konselingAdab.length === 0) ? (
                    <p className="text-xs text-slate-500">
                      Belum ada log konseling/adab/disiplin. Klik &ldquo;Tambah Catatan&rdquo; atau impor &ldquo;JSON Disiplin&rdquo;.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {profile.konselingAdab.map((item, idx) => (
                        <div
                          key={item.id}
                          className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-12"
                        >
                          <select
                            value={item.category}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                konselingAdab: (profile.konselingAdab ?? []).map((x, i) =>
                                  i === idx
                                    ? { ...x, category: e.target.value as KonselingAdabItem['category'] }
                                    : x
                                ),
                              })
                            }
                            className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs sm:col-span-2"
                          >
                            <option value="Konseling">Konseling</option>
                            <option value="Adab">Adab</option>
                            <option value="Disiplin">Disiplin</option>
                            <option value="Apresiasi">Apresiasi</option>
                          </select>
                          <input
                            type="text"
                            value={item.title}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                konselingAdab: (profile.konselingAdab ?? []).map((x, i) =>
                                  i === idx ? { ...x, title: e.target.value } : x
                                ),
                              })
                            }
                            placeholder="Judul / Jenis Catatan"
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-4"
                          />
                          <input
                            type="text"
                            value={item.date}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                konselingAdab: (profile.konselingAdab ?? []).map((x, i) =>
                                  i === idx ? { ...x, date: e.target.value } : x
                                ),
                              })
                            }
                            placeholder="Tanggal"
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                          />
                          <input
                            type="number"
                            value={item.points ?? 0}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                konselingAdab: (profile.konselingAdab ?? []).map((x, i) =>
                                  i === idx ? { ...x, points: Number(e.target.value) || 0 } : x
                                ),
                              })
                            }
                            placeholder="Poin"
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs sm:col-span-1"
                          />
                          <input
                            type="text"
                            value={item.status ?? ''}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                konselingAdab: (profile.konselingAdab ?? []).map((x, i) =>
                                  i === idx ? { ...x, status: e.target.value } : x
                                ),
                              })
                            }
                            placeholder="Status"
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setProfile({
                                ...profile,
                                konselingAdab: (profile.konselingAdab ?? []).filter((_, i) => i !== idx),
                              })
                            }
                            aria-label="Hapus catatan konseling"
                            className="flex items-center justify-center rounded border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 sm:col-span-1"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="text"
                            value={item.counselor ?? ''}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                konselingAdab: (profile.konselingAdab ?? []).map((x, i) =>
                                  i === idx ? { ...x, counselor: e.target.value } : x
                                ),
                              })
                            }
                            placeholder="Pembina / Konselor"
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-4"
                          />
                          <input
                            type="text"
                            value={item.note}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                konselingAdab: (profile.konselingAdab ?? []).map((x, i) =>
                                  i === idx ? { ...x, note: e.target.value } : x
                                ),
                              })
                            }
                            placeholder="Keterangan / tindak lanjut pembinaan"
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-8"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 2. Tahfidz & Tahsin Al-Qur'an (Terpadu) */}
                <div className="space-y-5 rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-900">
                        Tahfidz &amp; Tahsin Al-Qur&apos;an (Terpadu)
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Input capaian hafalan Tahfidz, level &amp; modul Tahsin, peta interaktif 30 juz, serta riwayat setoran dalam satu form terpadu.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                      <span className="rounded-md border border-teal-200 bg-teal-50 px-2.5 py-1 font-mono text-teal-800 tabular-nums">
                        Tahfidz: {profile.tahfidzJuzCompleted} Juz ({profile.tahfidzPercent}%)
                      </span>
                      <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-emerald-800 tabular-nums">
                        Tahsin: {Math.round(
                          (profile.tahsinCompletedModules / Math.max(1, profile.tahsinTotalModules)) *
                            100
                        )}% ({profile.tahsinCompletedModules}/{profile.tahsinTotalModules} Modul)
                      </span>
                    </div>
                  </div>

                  {/* Ringkasan Capaian Tahfidz */}
                  <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/40 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-800">
                      Capaian Tahfidz
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700">
                          Capaian Tahfidz (%)
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          min={0}
                          max={100}
                          value={profile.tahfidzPercent}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              tahfidzPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700">
                          Juz Selesai (0–30)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={30}
                          value={profile.tahfidzJuzCompleted}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              tahfidzJuzCompleted: Math.min(
                                30,
                                Math.max(0, Number(e.target.value) || 0)
                              ),
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700">
                          Total Ayat Terhafal
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={profile.tahfidzTotalAyat}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              tahfidzTotalAyat: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700">
                          Setoran Terakhir
                        </label>
                        <input
                          type="text"
                          value={profile.tahfidzLastSurah}
                          onChange={(e) =>
                            setProfile({ ...profile, tahfidzLastSurah: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700">
                          Target Berikutnya
                        </label>
                        <input
                          type="text"
                          value={profile.tahfidzNextTarget}
                          onChange={(e) =>
                            setProfile({ ...profile, tahfidzNextTarget: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Ringkasan Program Tahsin */}
                  <div className="space-y-3 rounded-lg border border-emerald-100 bg-emerald-50/35 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
                        Program Tahsin &amp; Evaluasi Tajwid
                      </p>
                      <span className="font-mono text-[11px] font-semibold text-emerald-800 tabular-nums">
                        {Math.min(
                          100,
                          Math.round(
                            (profile.tahsinCompletedModules /
                              Math.max(1, profile.tahsinTotalModules)) *
                              100
                          )
                        )}
                        % Selesai
                      </span>
                    </div>

                    <div className="h-1.5 overflow-hidden rounded-full bg-emerald-100">
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-all"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (profile.tahsinCompletedModules /
                                Math.max(1, profile.tahsinTotalModules)) *
                                100
                            )
                          )}%`,
                        }}
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700">
                          Level / Tingkatan Tahsin
                        </label>
                        <input
                          type="text"
                          value={profile.tahsinLevel}
                          onChange={(e) =>
                            setProfile({ ...profile, tahsinLevel: e.target.value })
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700">
                          Modul Selesai
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={profile.tahsinCompletedModules}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              tahsinCompletedModules: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700">
                          Total Modul
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={profile.tahsinTotalModules}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              tahsinTotalModules: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <label className="block text-xs font-medium text-slate-700">
                          Catatan Evaluasi Tajwid &amp; Makhraj
                        </label>
                        <textarea
                          rows={2}
                          value={profile.tahsinNote}
                          onChange={(e) =>
                            setProfile({ ...profile, tahsinNote: e.target.value })
                          }
                          placeholder="Catatan kelancaran bacaan, makharijul huruf, ghunnah, mad..."
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Peta Capaian 30 Juz Interaktif */}
                  <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-semibold text-slate-800">
                          Peta Capaian 30 Juz (Klik Juz untuk mengubah status)
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          Siklus klik: Belum → Berjalan → Selesai → Tasmi&apos;. Otomatis memperbarui jumlah Juz selesai &amp; persentase.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => applySequentialJuz(profile.tahfidzJuzCompleted)}
                          className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-teal-600 hover:text-teal-700"
                        >
                          Sinkronkan dari Angka Juz ({profile.tahfidzJuzCompleted})
                        </button>
                        <button
                          type="button"
                          onClick={() => applySequentialJuz(0)}
                          className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-rose-400 hover:text-rose-700"
                        >
                          Reset 30 Juz
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-10">
                      {profile.juzStatuses.map((item) => (
                        <button
                          key={item.juz}
                          type="button"
                          onClick={() => cycleJuzStatus(item.juz)}
                          title={`Juz ${item.juz}: ${getJuzStatusLabel(item.status)} (klik untuk ubah)`}
                          className={`flex flex-col items-center justify-center rounded-lg border px-1 py-2 transition ${getJuzEditorBtnClass(
                            item.status
                          )}`}
                        >
                          <span className="font-mono text-xs font-bold">{item.juz}</span>
                          <span className="text-[9px] font-medium">
                            {getJuzStatusLabel(item.status)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Riwayat Setoran Hafalan */}
                  <div className="space-y-3 border-t border-slate-100 pt-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-semibold text-slate-800">
                          Riwayat Setoran Hafalan &amp; Murajaah
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          Ditampilkan pada daftar setoran &amp; filter kategori laporan Tahfidz &amp; Tahsin Wali Santri.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={addSetoranRow}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 whitespace-nowrap shrink-0 hover:border-teal-600 hover:text-teal-700"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Tambah Setoran</span>
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {profile.setoranHistory.map((item, idx) => (
                        <div
                          key={item.id}
                          className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-12"
                        >
                          <input
                            type="text"
                            value={item.date}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                setoranHistory: profile.setoranHistory.map((x, i) =>
                                  i === idx ? { ...x, date: e.target.value } : x
                                ),
                              })
                            }
                            placeholder="Tanggal"
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                          />
                          <select
                            value={item.type}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                setoranHistory: profile.setoranHistory.map((x, i) =>
                                  i === idx
                                    ? { ...x, type: e.target.value as TahfidzSetoranItem['type'] }
                                    : x
                                ),
                              })
                            }
                            className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs sm:col-span-3"
                          >
                            <option value="Hafalan Baru">Hafalan Baru</option>
                            <option value="Murajaah Wajib">Murajaah Wajib</option>
                            <option value="Murajaah">Murajaah</option>
                            <option value="Tasmi'">Tasmi&apos;</option>
                          </select>
                          <input
                            type="text"
                            value={item.surahRange}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                setoranHistory: profile.setoranHistory.map((x, i) =>
                                  i === idx ? { ...x, surahRange: e.target.value } : x
                                ),
                              })
                            }
                            placeholder="Surah & Ayat"
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-3"
                          />
                          <input
                            type="number"
                            min={0}
                            value={item.ayatCount}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                setoranHistory: profile.setoranHistory.map((x, i) =>
                                  i === idx
                                    ? { ...x, ayatCount: Math.max(0, Number(e.target.value) || 0) }
                                    : x
                                ),
                              })
                            }
                            placeholder="Ayat"
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs sm:col-span-1"
                          />
                          <input
                            type="text"
                            value={item.score}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                setoranHistory: profile.setoranHistory.map((x, i) =>
                                  i === idx ? { ...x, score: e.target.value } : x
                                ),
                              })
                            }
                            placeholder="Nilai (Mumtaz)"
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setProfile({
                                ...profile,
                                setoranHistory: profile.setoranHistory.filter((_, i) => i !== idx),
                              })
                            }
                            aria-label="Hapus riwayat setoran"
                            className="flex items-center justify-center rounded border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 sm:col-span-1"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="text"
                            value={item.note}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                setoranHistory: profile.setoranHistory.map((x, i) =>
                                  i === idx ? { ...x, note: e.target.value } : x
                                ),
                              })
                            }
                            placeholder="Catatan Musyrif"
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-12"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* 4. Prestasi Santri */}
                <div className="space-y-2.5 rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Catatan Prestasi Santri
                    </h3>
                    <button
                      type="button"
                      onClick={addPrestasiRow}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:border-teal-600 hover:text-teal-700"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Tambah Prestasi</span>
                    </button>
                  </div>
                  {profile.prestasi.length === 0 ? (
                    <p className="text-xs text-slate-500">Belum ada catatan prestasi.</p>
                  ) : (
                    <div className="space-y-2">
                      {profile.prestasi.map((pr, idx) => (
                        <div
                          key={pr.id}
                          className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-12"
                        >
                          <input
                            type="text"
                            value={pr.title}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                prestasi: profile.prestasi.map((x, i) =>
                                  i === idx ? { ...x, title: e.target.value } : x
                                ),
                              })
                            }
                            placeholder="Judul Prestasi"
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-4"
                          />
                          <input
                            type="text"
                            value={pr.level}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                prestasi: profile.prestasi.map((x, i) =>
                                  i === idx ? { ...x, level: e.target.value } : x
                                ),
                              })
                            }
                            placeholder="Tingkat"
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-3"
                          />
                          <input
                            type="text"
                            value={pr.date}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                prestasi: profile.prestasi.map((x, i) =>
                                  i === idx ? { ...x, date: e.target.value } : x
                                ),
                              })
                            }
                            placeholder="Tanggal"
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                          />
                          <input
                            type="text"
                            value={pr.organizer}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                prestasi: profile.prestasi.map((x, i) =>
                                  i === idx ? { ...x, organizer: e.target.value } : x
                                ),
                              })
                            }
                            placeholder="Penyelenggara"
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setProfile({
                                ...profile,
                                prestasi: profile.prestasi.filter((_, i) => i !== idx),
                              })
                            }
                            aria-label="Hapus prestasi"
                            className="flex items-center justify-center rounded border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 sm:col-span-1"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* PERIZINAN & KESEHATAN */}
            {editorSection === 'perizinan' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-800">
                    Riwayat Perizinan &amp; Kesehatan
                  </h3>
                    <button
                      type="button"
                      onClick={addPerizinanRow}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:border-teal-600 hover:text-teal-700"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Tambah Catatan</span>
                    </button>
                  </div>
                  {profile.perizinan.length === 0 ? (
                    <p className="text-xs text-slate-500">Belum ada catatan perizinan.</p>
                  ) : (
                    <div className="space-y-2">
                      {profile.perizinan.map((iz, idx) => (
                        <div
                          key={iz.id}
                          className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-12"
                        >
                          <select
                            value={iz.type}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                perizinan: profile.perizinan.map((x, i) =>
                                  i === idx
                                    ? { ...x, type: e.target.value as PerizinanItem['type'] }
                                    : x
                                ),
                              })
                            }
                            className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs sm:col-span-3"
                          >
                            <option value="Izin Pulang">Izin Pulang</option>
                            <option value="Kesehatan">Kesehatan</option>
                            <option value="Kegiatan Luar">Kegiatan Luar</option>
                          </select>
                          <input
                            type="text"
                            value={iz.date}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                perizinan: profile.perizinan.map((x, i) =>
                                  i === idx ? { ...x, date: e.target.value } : x
                                ),
                              })
                            }
                            placeholder="Tanggal"
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
                          />
                          <select
                            value={iz.status}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                perizinan: profile.perizinan.map((x, i) =>
                                  i === idx
                                    ? { ...x, status: e.target.value as PerizinanItem['status'] }
                                    : x
                                ),
                              })
                            }
                            className="rounded border border-slate-300 bg-white px-2 py-1.5 text-xs sm:col-span-2"
                          >
                            <option value="Disetujui">Disetujui</option>
                            <option value="Selesai">Selesai</option>
                            <option value="Dalam Pemantauan">Dalam Pemantauan</option>
                          </select>
                          <input
                            type="text"
                            value={iz.note}
                            onChange={(e) =>
                              setProfile({
                                ...profile,
                                perizinan: profile.perizinan.map((x, i) =>
                                  i === idx ? { ...x, note: e.target.value } : x
                                ),
                              })
                            }
                            placeholder="Keterangan"
                            className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-4"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setProfile({
                                ...profile,
                                perizinan: profile.perizinan.filter((_, i) => i !== idx),
                              })
                            }
                            aria-label="Hapus catatan perizinan"
                            className="flex items-center justify-center rounded border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 sm:col-span-1"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
              </div>
            )}
          </div>
        )}
      </form>

      {/* 3. Global Portal Content Editor */}
      <form
        onSubmit={handleSaveContent}
        className="space-y-5 rounded-xl border border-slate-200 bg-white p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-teal-700" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Konten Global Portal Santri
              </h2>
              <p className="text-xs text-slate-500">
                Atur sambutan pimpinan, pengumuman, berita, dan agenda yang tampil di Dashboard Santri.
              </p>
            </div>
          </div>
          <button
            type="submit"
            disabled={loadingContent || savingContent || !content}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition hover:bg-teal-800 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{savingContent ? 'Menyimpan...' : 'Simpan Konten Portal'}</span>
          </button>
        </div>

        {loadingContent || !content ? (
          <p className="text-xs text-slate-500">Memuat konten portal...</p>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">Judul Sambutan</label>
                <input
                  type="text"
                  value={content.welcomeHeadline}
                  onChange={(e) => setContent({ ...content, welcomeHeadline: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Subjudul Sambutan</label>
                <input
                  type="text"
                  value={content.welcomeSubtext}
                  onChange={(e) => setContent({ ...content, welcomeSubtext: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Pesan Pimpinan</label>
                <textarea
                  rows={2}
                  value={content.leadershipQuote}
                  onChange={(e) => setContent({ ...content, leadershipQuote: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
                />
              </div>
            </div>

            {/* Pengumuman */}
            <div className="border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-800">Pengumuman</h3>
                <button
                  type="button"
                  onClick={addAnnouncement}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-teal-600"
                >
                  <Plus className="h-3 w-3" />
                  <span>Tambah</span>
                </button>
              </div>
              <div className="mt-2.5 space-y-2.5">
                {content.announcements.map((ann) => (
                  <div
                    key={ann.id}
                    className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-12"
                  >
                    <input
                      type="text"
                      value={ann.title}
                      onChange={(e) =>
                        setContent({
                          ...content,
                          announcements: content.announcements.map((x) =>
                            x.id === ann.id ? { ...x, title: e.target.value } : x
                          ),
                        })
                      }
                      placeholder="Judul pengumuman"
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-5"
                    />
                    <input
                      type="text"
                      value={ann.category}
                      onChange={(e) =>
                        setContent({
                          ...content,
                          announcements: content.announcements.map((x) =>
                            x.id === ann.id ? { ...x, category: e.target.value } : x
                          ),
                        })
                      }
                      placeholder="Kategori"
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-3"
                    />
                    <input
                      type="text"
                      value={ann.date}
                      onChange={(e) =>
                        setContent({
                          ...content,
                          announcements: content.announcements.map((x) =>
                            x.id === ann.id ? { ...x, date: e.target.value } : x
                          ),
                        })
                      }
                      placeholder="Tanggal"
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-3"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setContent({
                          ...content,
                          announcements: content.announcements.filter((x) => x.id !== ann.id),
                        })
                      }
                      aria-label="Hapus pengumuman"
                      className="flex items-center justify-center rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 sm:col-span-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    <textarea
                      rows={2}
                      value={ann.body}
                      onChange={(e) =>
                        setContent({
                          ...content,
                          announcements: content.announcements.map((x) =>
                            x.id === ann.id ? { ...x, body: e.target.value } : x
                          ),
                        })
                      }
                      placeholder="Isi pengumuman"
                      className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-12"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Berita & Agenda */}
            <div className="grid grid-cols-1 gap-5 border-t border-slate-100 pt-4 lg:grid-cols-2">
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-800">Berita Pesantren</h3>
                  <button
                    type="button"
                    onClick={addNews}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-teal-600"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Tambah</span>
                  </button>
                </div>
                <div className="mt-2.5 space-y-2">
                  {content.news.map((item) => (
                    <div
                      key={item.id}
                      className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/60 p-3"
                    >
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) =>
                            setContent({
                              ...content,
                              news: content.news.map((x) =>
                                x.id === item.id ? { ...x, title: e.target.value } : x
                              ),
                            })
                          }
                          className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setContent({
                              ...content,
                              news: content.news.filter((x) => x.id !== item.id),
                            })
                          }
                          aria-label="Hapus berita"
                          className="rounded p-1 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={item.summary}
                        onChange={(e) =>
                          setContent({
                            ...content,
                            news: content.news.map((x) =>
                              x.id === item.id ? { ...x, summary: e.target.value } : x
                            ),
                          })
                        }
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-800">Agenda Pesantren</h3>
                  <button
                    type="button"
                    onClick={addAgenda}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-teal-600"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Tambah</span>
                  </button>
                </div>
                <div className="mt-2.5 space-y-2">
                  {content.agenda.map((ag) => (
                    <div
                      key={ag.id}
                      className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/60 p-3"
                    >
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={ag.title}
                          onChange={(e) =>
                            setContent({
                              ...content,
                              agenda: content.agenda.map((x) =>
                                x.id === ag.id ? { ...x, title: e.target.value } : x
                              ),
                            })
                          }
                          className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setContent({
                              ...content,
                              agenda: content.agenda.filter((x) => x.id !== ag.id),
                            })
                          }
                          aria-label="Hapus agenda"
                          className="rounded p-1 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        <input
                          type="text"
                          value={ag.date}
                          onChange={(e) =>
                            setContent({
                              ...content,
                              agenda: content.agenda.map((x) =>
                                x.id === ag.id ? { ...x, date: e.target.value } : x
                              ),
                            })
                          }
                          placeholder="Tanggal"
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        />
                        <input
                          type="text"
                          value={ag.time}
                          onChange={(e) =>
                            setContent({
                              ...content,
                              agenda: content.agenda.map((x) =>
                                x.id === ag.id ? { ...x, time: e.target.value } : x
                              ),
                            })
                          }
                          placeholder="Jam"
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        />
                        <input
                          type="text"
                          value={ag.location}
                          onChange={(e) =>
                            setContent({
                              ...content,
                              agenda: content.agenda.map((x) =>
                                x.id === ag.id ? { ...x, location: e.target.value } : x
                              ),
                            })
                          }
                          placeholder="Lokasi"
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </form>
    </section>
  );
}
