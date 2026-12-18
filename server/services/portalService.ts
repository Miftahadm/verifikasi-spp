import fs from 'fs';
import os from 'os';
import path from 'path';
import type {
  PortalAgendaItem,
  PortalAnnouncement,
  PortalContent,
  PortalNewsItem,
  SantriPortalProfile,
  SantriRecord,
} from '../../src/types/adm.ts';

function getPortalDataDir(): string {
  if (process.env.ADM_DATA_DIR?.trim()) {
    return path.resolve(process.env.ADM_DATA_DIR.trim());
  }
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), 'validator-spp-data');
  }
  return path.resolve(process.cwd(), 'data');
}

function getPortalFile(): string {
  return path.join(getPortalDataDir(), 'portal-content.json');
}

export const DEFAULT_PORTAL_CONTENT: PortalContent = {
  welcomeHeadline: 'Ahlan Wa Sahlan Santri & Wali Santri',
  welcomeSubtext: 'Portal informasi terpadu pembayaran SPP, HER kelas, pembelajaran, dan kepesantrenan.',
  leadershipQuote:
    'Setiap usaha baik yang istiqamah akan melahirkan generasi yang cerdas, berakhlak karimah, dan berbakti kepada agama serta masyarakat.',
  leadershipAuthor: 'Pimpinan Pondok Pesantren',
  leadershipRole: 'TRUBUS IMAN Boarding School',
  announcements: [
    {
      id: 'ann-1',
      title: 'Pembinaan & Persiapan Penilaian Akhir Semester',
      date: 'Desember 2026',
      category: 'Akademik',
      body: 'Diharapkan seluruh santri mempersiapkan jadwal murajaah harian dan kelengkapan administrasi HER sebelum kepulangan semester.',
    },
    {
      id: 'ann-2',
      title: 'Ketentuan Boarding Pass & Daftar Ulang HER Kelas',
      date: 'Desember 2026',
      category: 'Administrasi',
      body: 'Wali santri dapat memantau status pelunasan SPP Jan–Jun dan mengunduh Boarding Pass HER Kelas langsung melalui hasil pencarian nomor BSI.',
    },
  ],
  news: [
    {
      id: 'news-1',
      title: 'Semangat Santri Mengikuti Program Tahfidz & Pembelajaran Terpadu',
      date: '10 Des 2026',
      tag: 'Kepesantrenan',
      summary:
        'Kegiatan halaqah Al-Qur’an dan pembinaan bahasa berlangsung tertib setiap ba’da Subuh dan Maghrib dengan capaian setoran yang terus meningkat.',
    },
    {
      id: 'news-2',
      title: 'Layanan Transparansi SPP & HER Terintegrasi Online',
      date: '05 Des 2026',
      tag: 'Informasi',
      summary:
        'Wali santri kini dapat mengakses rincian pembayaran bulanan, saldo cashless, laporan pembelajaran, serta Boarding Pass HER Kelas dalam satu portal.',
    },
  ],
  agenda: [
    {
      id: 'ag-1',
      title: 'Ujian & Evaluasi Tahfidz Semester',
      date: '14–18 Des 2026',
      time: '07:30 – 11:30 WIB',
      location: 'Masjid & Ruang Halaqah',
      category: 'Tahfidz',
    },
    {
      id: 'ag-2',
      title: 'Penyerahan Rapor & Penyelesaian HER Kelas',
      date: '20 Des 2026',
      time: '08:00 – 14:00 WIB',
      location: 'Aula Utama Pondok',
      category: 'Akademik',
    },
    {
      id: 'ag-3',
      title: 'Kembali ke Pondok (Back to School)',
      date: '11 Jul 2026',
      time: '08:00 – 16:00 WIB',
      location: 'Kampus Putra & Putri',
      category: 'Kepesantrenan',
    },
  ],
  updatedAt: new Date().toISOString(),
};

interface PersistedPortalStore {
  emptyMode?: boolean;
  content: PortalContent;
  studentProfiles: Record<string, SantriPortalProfile>;
}

function readPortalStore(): PersistedPortalStore {
  const file = getPortalFile();
  try {
    if (!fs.existsSync(file)) {
      return {
        emptyMode: false,
        content: { ...DEFAULT_PORTAL_CONTENT },
        studentProfiles: {},
      };
    }
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<PersistedPortalStore>;
    const c = raw.content;
    const emptyMode = raw.emptyMode === true;
    return {
      emptyMode,
      content: c
        ? {
            welcomeHeadline:
              typeof c.welcomeHeadline === 'string' && c.welcomeHeadline.trim()
                ? c.welcomeHeadline
                : DEFAULT_PORTAL_CONTENT.welcomeHeadline,
            welcomeSubtext:
              typeof c.welcomeSubtext === 'string' && c.welcomeSubtext.trim()
                ? c.welcomeSubtext
                : DEFAULT_PORTAL_CONTENT.welcomeSubtext,
            leadershipQuote:
              typeof c.leadershipQuote === 'string'
                ? c.leadershipQuote
                : DEFAULT_PORTAL_CONTENT.leadershipQuote,
            leadershipAuthor:
              typeof c.leadershipAuthor === 'string' && c.leadershipAuthor.trim()
                ? c.leadershipAuthor
                : DEFAULT_PORTAL_CONTENT.leadershipAuthor,
            leadershipRole:
              typeof c.leadershipRole === 'string' && c.leadershipRole.trim()
                ? c.leadershipRole
                : DEFAULT_PORTAL_CONTENT.leadershipRole,
            announcements: Array.isArray(c.announcements)
              ? c.announcements
              : DEFAULT_PORTAL_CONTENT.announcements,
            news: Array.isArray(c.news) ? c.news : DEFAULT_PORTAL_CONTENT.news,
            agenda: Array.isArray(c.agenda) ? c.agenda : DEFAULT_PORTAL_CONTENT.agenda,
            updatedAt: typeof c.updatedAt === 'string' ? c.updatedAt : DEFAULT_PORTAL_CONTENT.updatedAt,
          }
        : { ...DEFAULT_PORTAL_CONTENT },
      studentProfiles:
        raw.studentProfiles && typeof raw.studentProfiles === 'object' ? raw.studentProfiles : {},
    };
  } catch {
    return {
      emptyMode: false,
      content: { ...DEFAULT_PORTAL_CONTENT },
      studentProfiles: {},
    };
  }
}

function writePortalStore(store: PersistedPortalStore): void {
  const file = getPortalFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(store, null, 2), 'utf-8');
}

export function getPortalContent(): PortalContent {
  return readPortalStore().content;
}

export function updatePortalContent(patch: Partial<PortalContent>): PortalContent {
  const store = readPortalStore();
  const cur = store.content;

  const cleanAnnouncements: PortalAnnouncement[] = Array.isArray(patch.announcements)
    ? patch.announcements
        .filter((item) => item && typeof item.title === 'string' && item.title.trim())
        .slice(0, 12)
        .map((item, idx) => ({
          id: (item.id || `ann-${idx + 1}`).trim().slice(0, 40),
          title: item.title.trim().slice(0, 120),
          date: (item.date || 'Desember 2026').trim().slice(0, 40),
          category: (item.category || 'Umum').trim().slice(0, 40),
          body: (item.body || '').trim().slice(0, 500),
        }))
    : cur.announcements;

  const cleanNews: PortalNewsItem[] = Array.isArray(patch.news)
    ? patch.news
        .filter((item) => item && typeof item.title === 'string' && item.title.trim())
        .slice(0, 12)
        .map((item, idx) => ({
          id: (item.id || `news-${idx + 1}`).trim().slice(0, 40),
          title: item.title.trim().slice(0, 120),
          date: (item.date || 'Des 2026').trim().slice(0, 40),
          tag: (item.tag || 'Berita').trim().slice(0, 40),
          summary: (item.summary || '').trim().slice(0, 500),
        }))
    : cur.news;

  const cleanAgenda: PortalAgendaItem[] = Array.isArray(patch.agenda)
    ? patch.agenda
        .filter((item) => item && typeof item.title === 'string' && item.title.trim())
        .slice(0, 12)
        .map((item, idx) => ({
          id: (item.id || `ag-${idx + 1}`).trim().slice(0, 40),
          title: item.title.trim().slice(0, 120),
          date: (item.date || '-').trim().slice(0, 40),
          time: (item.time || '-').trim().slice(0, 40),
          location: (item.location || 'Pondok').trim().slice(0, 80),
          category: (item.category || 'Agenda').trim().slice(0, 40),
        }))
    : cur.agenda;

  const nextContent: PortalContent = {
    welcomeHeadline:
      typeof patch.welcomeHeadline === 'string' && patch.welcomeHeadline.trim()
        ? patch.welcomeHeadline.trim().slice(0, 100)
        : cur.welcomeHeadline,
    welcomeSubtext:
      typeof patch.welcomeSubtext === 'string' && patch.welcomeSubtext.trim()
        ? patch.welcomeSubtext.trim().slice(0, 240)
        : cur.welcomeSubtext,
    leadershipQuote:
      typeof patch.leadershipQuote === 'string'
        ? patch.leadershipQuote.trim().slice(0, 400)
        : cur.leadershipQuote,
    leadershipAuthor:
      typeof patch.leadershipAuthor === 'string' && patch.leadershipAuthor.trim()
        ? patch.leadershipAuthor.trim().slice(0, 80)
        : cur.leadershipAuthor,
    leadershipRole:
      typeof patch.leadershipRole === 'string' && patch.leadershipRole.trim()
        ? patch.leadershipRole.trim().slice(0, 80)
        : cur.leadershipRole,
    announcements: cleanAnnouncements,
    news: cleanNews,
    agenda: cleanAgenda,
    updatedAt: new Date().toISOString(),
  };

  writePortalStore({
    ...store,
    content: nextContent,
  });

  return nextContent;
}

export function buildDefaultStudentPortalProfile(
  bsi: string,
  student?: Pick<SantriRecord, 'kelas' | 'sudahHer'>
): SantriPortalProfile {
  const isSettledHer = Boolean(
    student?.sudahHer &&
      student.sudahHer.trim() !== '-' &&
      !student.sudahHer.toLowerCase().includes('belum')
  );

  const juzStatuses: SantriPortalProfile['juzStatuses'] = Array.from({ length: 30 }, (_, idx) => {
    const juz = idx + 1;
    if (juz === 30 || juz === 29) return { juz, status: 'tasmi' };
    if (juz === 1 || juz === 2) return { juz, status: 'full' };
    if (juz === 3) return { juz, status: 'partial' };
    return { juz, status: 'empty' };
  });

  return {
    bsi,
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
    tahfidzPercent: 15.0,
    tahfidzJuzCompleted: 4,
    tahfidzTotalAyat: 860,
    tahfidzLastSurah: 'Al-Baqarah · Ayat 142–163',
    tahfidzNextTarget: 'Juz 3 · Ayat 164–200',
    juzStatuses,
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
      {
        id: 'set-2',
        date: '07 Des 2026',
        type: 'Murajaah Wajib',
        surahRange: 'Juz 30 · An-Naba s/d An-Nas',
        ayatCount: 40,
        note: 'Mutqin',
        score: '95',
      },
      {
        id: 'set-3',
        date: '03 Des 2026',
        type: "Tasmi'",
        surahRange: 'Juz 29 · Al-Mulk s/d Al-Mursalat',
        ayatCount: 120,
        note: 'Lulus tasmi pekanan',
        score: '90',
      },
    ],
    tahsinLevel: 'Level 2 (Mad & Makharijul Huruf)',
    tahsinCompletedModules: 6,
    tahsinTotalModules: 8,
    tahsinNote: 'Bacaan tartil baik, lanjutkan latihan ghunnah dan idgham.',
    prestasi: [
      {
        id: 'pres-1',
        title: `Peserta Aktif Pembinaan Bahasa & Tahfidz (${student?.kelas || 'Kelas Santri'})`,
        level: 'Pesantren',
        date: 'Desember 2026',
        organizer: 'Bagian Kesantrian & Pengasuhan',
      },
    ],
    perizinan: [
      {
        id: 'izin-1',
        type: 'Kegiatan Luar',
        date: 'November 2026',
        status: 'Selesai',
        note: 'Mengikuti kegiatan ekstrakurikuler sekolah sesuai jadwal.',
      },
      {
        id: 'izin-2',
        type: 'Kesehatan',
        date: 'Desember 2026',
        status: isSettledHer ? 'Selesai' : 'Dalam Pemantauan',
        note: 'Pemeriksaan kesehatan rutin asrama (kondisi sehat & aktif).',
      },
    ],
    dailySchedule: [
      {
        time: '05:30 – 06:45',
        subject: 'Tahfidz & Murajaah Pagi',
        teacher: 'Ustadz Pembimbing Halaqah',
        status: 'Hadir',
        note: 'Setoran harian & murajaah berpasangan',
      },
      {
        time: '07:30 – 09:00',
        subject: 'Bahasa Arab / Sharaf & Nahwu',
        teacher: 'Guru Pengampu Kelas',
        status: 'Hadir',
        note: 'Pembelajaran reguler & latihan kitab',
      },
      {
        time: '09:15 – 11:30',
        subject: 'Pembelajaran Akademik Sekolah',
        teacher: 'Wali Kelas & Guru Mapel',
        status: 'Hadir',
        note: 'Evaluasi materi semester berjalan',
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

export function buildEmptyStudentPortalProfile(bsi: string): SantriPortalProfile {
  return {
    bsi,
    schoolAttendanceDone: 0,
    schoolAttendanceTotal: 0,
    pesantrenAttendanceDone: 0,
    pesantrenAttendanceTotal: 0,
    monthlyAttendanceTrend: [
      { month: 'Jul', percent: 0 },
      { month: 'Agu', percent: 0 },
      { month: 'Sep', percent: 0 },
      { month: 'Okt', percent: 0 },
      { month: 'Nov', percent: 0 },
      { month: 'Des', percent: 0 },
    ],
    tahfidzPercent: 0,
    tahfidzJuzCompleted: 0,
    tahfidzTotalAyat: 0,
    tahfidzLastSurah: '-',
    tahfidzNextTarget: '-',
    juzStatuses: Array.from({ length: 30 }, (_, idx) => ({
      juz: idx + 1,
      status: 'empty' as const,
    })),
    setoranHistory: [],
    tahsinLevel: '-',
    tahsinCompletedModules: 0,
    tahsinTotalModules: 0,
    tahsinNote: '',
    prestasi: [],
    perizinan: [],
    dailySchedule: [],
    updatedAt: new Date().toISOString(),
  };
}

export function resetPortalDataToEmptyDefault(): { content: PortalContent } {
  const emptyContent: PortalContent = {
    welcomeHeadline: DEFAULT_PORTAL_CONTENT.welcomeHeadline,
    welcomeSubtext: DEFAULT_PORTAL_CONTENT.welcomeSubtext,
    leadershipQuote: '',
    leadershipAuthor: DEFAULT_PORTAL_CONTENT.leadershipAuthor,
    leadershipRole: DEFAULT_PORTAL_CONTENT.leadershipRole,
    announcements: [],
    news: [],
    agenda: [],
    updatedAt: new Date().toISOString(),
  };

  writePortalStore({
    emptyMode: true,
    content: emptyContent,
    studentProfiles: {},
  });

  return { content: emptyContent };
}

export function getStudentPortalProfile(
  bsi: string,
  student?: Pick<SantriRecord, 'kelas' | 'sudahHer'>
): SantriPortalProfile {
  const cleanBsi = bsi.trim().replace(/\s+/g, '');
  const store = readPortalStore();
  const saved = store.studentProfiles[cleanBsi];
  if (saved) {
    return saved;
  }
  if (store.emptyMode) {
    return buildEmptyStudentPortalProfile(cleanBsi);
  }
  return buildDefaultStudentPortalProfile(cleanBsi, student);
}

export function updateStudentPortalProfile(
  bsi: string,
  patch: Partial<SantriPortalProfile>,
  student?: Pick<SantriRecord, 'kelas' | 'sudahHer'>
): SantriPortalProfile {
  const cleanBsi = bsi.trim().replace(/\s+/g, '');
  const store = readPortalStore();
  const existing =
    store.studentProfiles[cleanBsi] ??
    (store.emptyMode
      ? buildEmptyStudentPortalProfile(cleanBsi)
      : buildDefaultStudentPortalProfile(cleanBsi, student));

  const next: SantriPortalProfile = {
    ...existing,
    schoolAttendanceDone:
      typeof patch.schoolAttendanceDone === 'number'
        ? Math.max(0, Math.trunc(patch.schoolAttendanceDone))
        : existing.schoolAttendanceDone,
    schoolAttendanceTotal:
      typeof patch.schoolAttendanceTotal === 'number'
        ? Math.max(0, Math.trunc(patch.schoolAttendanceTotal))
        : existing.schoolAttendanceTotal,
    pesantrenAttendanceDone:
      typeof patch.pesantrenAttendanceDone === 'number'
        ? Math.max(0, Math.trunc(patch.pesantrenAttendanceDone))
        : existing.pesantrenAttendanceDone,
    pesantrenAttendanceTotal:
      typeof patch.pesantrenAttendanceTotal === 'number'
        ? Math.max(0, Math.trunc(patch.pesantrenAttendanceTotal))
        : existing.pesantrenAttendanceTotal,
    tahfidzPercent:
      typeof patch.tahfidzPercent === 'number'
        ? Math.min(100, Math.max(0, Number(patch.tahfidzPercent)))
        : existing.tahfidzPercent,
    tahfidzJuzCompleted:
      typeof patch.tahfidzJuzCompleted === 'number'
        ? Math.min(30, Math.max(0, Number(patch.tahfidzJuzCompleted)))
        : existing.tahfidzJuzCompleted,
    tahfidzTotalAyat:
      typeof patch.tahfidzTotalAyat === 'number'
        ? Math.max(0, Math.trunc(patch.tahfidzTotalAyat))
        : existing.tahfidzTotalAyat,
    tahfidzLastSurah:
      typeof patch.tahfidzLastSurah === 'string' && patch.tahfidzLastSurah.trim()
        ? patch.tahfidzLastSurah.trim().slice(0, 120)
        : existing.tahfidzLastSurah,
    tahfidzNextTarget:
      typeof patch.tahfidzNextTarget === 'string' && patch.tahfidzNextTarget.trim()
        ? patch.tahfidzNextTarget.trim().slice(0, 120)
        : existing.tahfidzNextTarget,
    tahsinLevel:
      typeof patch.tahsinLevel === 'string' && patch.tahsinLevel.trim()
        ? patch.tahsinLevel.trim().slice(0, 100)
        : existing.tahsinLevel,
    tahsinCompletedModules:
      typeof patch.tahsinCompletedModules === 'number'
        ? Math.max(0, Math.trunc(patch.tahsinCompletedModules))
        : existing.tahsinCompletedModules,
    tahsinTotalModules:
      typeof patch.tahsinTotalModules === 'number'
        ? Math.max(0, Math.trunc(patch.tahsinTotalModules))
        : existing.tahsinTotalModules,
    tahsinNote:
      typeof patch.tahsinNote === 'string'
        ? patch.tahsinNote.trim().slice(0, 240)
        : existing.tahsinNote,
    prestasi: Array.isArray(patch.prestasi)
      ? patch.prestasi.slice(0, 20).map((item, idx) => ({
          id: typeof item?.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 40) : `pr-${Date.now()}-${idx}`,
          title: typeof item?.title === 'string' ? item.title.trim().slice(0, 120) : '',
          level: typeof item?.level === 'string' ? item.level.trim().slice(0, 80) : '',
          date: typeof item?.date === 'string' ? item.date.trim().slice(0, 40) : '',
          organizer: typeof item?.organizer === 'string' ? item.organizer.trim().slice(0, 120) : '',
        }))
      : existing.prestasi,
    perizinan: Array.isArray(patch.perizinan)
      ? patch.perizinan.slice(0, 20).map((item, idx) => ({
          id: typeof item?.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 40) : `iz-${Date.now()}-${idx}`,
          type:
            item?.type === 'Kesehatan' || item?.type === 'Kegiatan Luar'
              ? item.type
              : 'Izin Pulang',
          date: typeof item?.date === 'string' ? item.date.trim().slice(0, 40) : '',
          status:
            item?.status === 'Selesai' || item?.status === 'Dalam Pemantauan'
              ? item.status
              : 'Disetujui',
          note: typeof item?.note === 'string' ? item.note.trim().slice(0, 200) : '',
        }))
      : existing.perizinan,
    setoranHistory: Array.isArray(patch.setoranHistory)
      ? patch.setoranHistory.slice(0, 30).map((item, idx) => ({
          id: typeof item?.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 40) : `st-${Date.now()}-${idx}`,
          date: typeof item?.date === 'string' ? item.date.trim().slice(0, 40) : '',
          type:
            item?.type === 'Murajaah Wajib' ||
            item?.type === 'Murajaah' ||
            item?.type === "Tasmi'"
              ? item.type
              : 'Hafalan Baru',
          surahRange: typeof item?.surahRange === 'string' ? item.surahRange.trim().slice(0, 120) : '',
          ayatCount:
            typeof item?.ayatCount === 'number' && Number.isFinite(item.ayatCount)
              ? Math.max(0, Math.trunc(item.ayatCount))
              : 0,
          score: typeof item?.score === 'string' ? item.score.trim().slice(0, 40) : '',
          note: typeof item?.note === 'string' ? item.note.trim().slice(0, 200) : '',
        }))
      : existing.setoranHistory,
    juzStatuses: Array.isArray(patch.juzStatuses)
      ? Array.from({ length: 30 }, (_, idx) => {
          const found = patch.juzStatuses!.find((item) => item?.juz === idx + 1) ?? patch.juzStatuses![idx];
          const status =
            found?.status === 'tasmi' || found?.status === 'full' || found?.status === 'partial'
              ? found.status
              : 'empty';
          return { juz: idx + 1, status };
        })
      : existing.juzStatuses,
    monthlyAttendanceTrend: Array.isArray(patch.monthlyAttendanceTrend)
      ? patch.monthlyAttendanceTrend.slice(0, 12).map((item) => ({
          month: typeof item?.month === 'string' ? item.month.trim().slice(0, 16) : '',
          percent:
            typeof item?.percent === 'number' && Number.isFinite(item.percent)
              ? Math.min(100, Math.max(0, Math.round(item.percent)))
              : 0,
        }))
      : existing.monthlyAttendanceTrend,
    dailySchedule: Array.isArray(patch.dailySchedule)
      ? patch.dailySchedule.slice(0, 20).map((item) => ({
          time: typeof item?.time === 'string' ? item.time.trim().slice(0, 40) : '',
          subject: typeof item?.subject === 'string' ? item.subject.trim().slice(0, 120) : '',
          teacher: typeof item?.teacher === 'string' ? item.teacher.trim().slice(0, 100) : '',
          status:
            item?.status === 'Izin' || item?.status === 'Sakit' || item?.status === 'Terjadwal'
              ? item.status
              : 'Hadir',
          note: typeof item?.note === 'string' ? item.note.trim().slice(0, 200) : '',
        }))
      : existing.dailySchedule,
    updatedAt: new Date().toISOString(),
  };

  store.studentProfiles[cleanBsi] = next;
  writePortalStore(store);
  return next;
}
