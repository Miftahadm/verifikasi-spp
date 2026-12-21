export const SPP_TARGET_MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUNI'] as const;
export type SppTargetMonth = (typeof SPP_TARGET_MONTHS)[number];

export const SPP_ALL_MONTHS = [
  'JULI 2026',
  'AGUST',
  'SEPT',
  'OKT',
  'NOV',
  'DES',
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MEI',
  'JUNI',
] as const;
export type SppAllMonth = (typeof SPP_ALL_MONTHS)[number];

export type MonthlyPayments = Record<SppTargetMonth, string>;
export type FullYearPayments = Record<SppAllMonth, string>;

export interface SantriRecord {
  rowIndex: number; // 1-based sheet row index (2+ for data rows)
  kelas: string;
  bsi: string;
  rekBsiva: string;
  nama: string;
  sppNominal: string;
  jumlahNunggak: string;
  tunggakanSampaiJuni: string;
  tagihanSpp: string;
  sppSudahDibayarkan: string;
  sppSudahDibayarkanKet: string;
  nunggakBulanCount: number;
  kodeStatus: string;
  sudahHer: string;
  herKelas: string;
  herNaikKelas: string;
  linkFoto: string;
  siCashless: string;
  saldoCashless: string;
  nis: string;
  nisn: string;
  wa: string;
  payments: MonthlyPayments;
  semesterGanjil: Record<'JULI 2026' | 'AGUST' | 'SEPT' | 'OKT' | 'NOV' | 'DES', string>;
}

export type ButtonLayoutMode = 'centered-row' | 'grid-cards' | 'minimal';

export interface QuickActionItem {
  id: string;
  label: string;
  description: string;
  url: string;
}

export type PortalMenuKey =
  | 'pembelajaran'
  | 'tahfidz'
  | 'tahsin'
  | 'keuangan'
  | 'boarding'
  | 'prestasi'
  | 'agenda'
  | 'perizinan'
  | 'tanya'
  | 'akun';

export type PortalMenuVisibility = Record<PortalMenuKey, boolean>;

export interface AgendaCountdownConfig {
  enabled: boolean;
  title: string;
  startDate: string;
  endDate: string;
  circularUrl: string;
}

export interface AppConfig {
  appName: string;
  subtitle: string;
  description: string;
  logoUrl: string;
  buttonLayout: ButtonLayoutMode;
  searchPlaceholder: string;
  contactWhatsapp: string;
  quickActions: QuickActionItem[];
  showWalsanBoardingPass: boolean;
  menuVisibility?: PortalMenuVisibility;
  agendaCountdown?: AgendaCountdownConfig;
  updatedAt: string;
}

export interface AuthStatusResponse {
  needsSetup: boolean;
  envPasscodeActive: boolean;
}

export interface MonitoringStatusResponse {
  dataSource: 'google-sheets' | 'csv-cache';
  sheetsConfigured: boolean;
  cacheTtlSeconds: number;
  lastSyncedAt: string | null;
  totalStudents: number;
  sentryConfigured: boolean;
  telegramConfigured: boolean;
}

export interface AdminStatsSummary {
  totalStudents: number;
  lunasCount: number;
  beasiswaCount: number;
  nunggakCount: number;
  monthCompletion: Record<SppTargetMonth, number>;
}

export interface WalsanSantriResult {
  kelas: string;
  bsi: string;
  rekBsiva: string;
  nama: string;
  sppNominal: string;
  jumlahNunggak: string;
  tunggakanSampaiJuni: string;
  tagihanSpp: string;
  sppSudahDibayarkan: string;
  sppSudahDibayarkanKet: string;
  nunggakBulanCount: number;
  kodeStatus: string;
  sudahHer: string;
  herKelas: string;
  herNaikKelas: string;
  linkFoto: string;
  siCashless: string;
  saldoCashless: string;
  payments: MonthlyPayments;
  semesterGanjil: SantriRecord['semesterGanjil'];
  isBeasiswa: boolean;
  paidTargetMonths: number;
}

export type BoardingPassStudentData = Pick<
  SantriRecord,
  | 'bsi'
  | 'nama'
  | 'kelas'
  | 'sppSudahDibayarkan'
  | 'sppSudahDibayarkanKet'
  | 'sudahHer'
  | 'herKelas'
  | 'herNaikKelas'
  | 'linkFoto'
>;

export interface AdminStudentsResponse {
  students: SantriRecord[];
  totalMatching: number;
  classes: string[];
  stats: AdminStatsSummary;
}

export interface HerUpdatePayload {
  herKelas?: string;
  sudahHer?: string;
  herNaikKelas?: string;
}

export type HerBoardingPassTheme = 'garuda-green' | 'garuda-navy';

export interface HerBoardingPassSettings {
  institutionTitle: string;
  passTitle: string;
  backToSchoolLabel: string;
  notedText: string;
  termsText: string;
  theme: HerBoardingPassTheme;
  showKeteranganHer: boolean;
  keteranganHerText: string;
  showStatusHer: boolean;
  statusHerText: string;
  showNoted: boolean;
}

export interface PortalAnnouncement {
  id: string;
  title: string;
  date: string;
  category: string;
  body: string;
}

export interface PortalNewsItem {
  id: string;
  title: string;
  date: string;
  summary: string;
  tag: string;
}

export interface PortalAgendaItem {
  id: string;
  title: string;
  date: string;
  time: string;
  location: string;
  category: string;
}

export interface PortalContent {
  welcomeHeadline: string;
  welcomeSubtext: string;
  leadershipQuote: string;
  leadershipAuthor: string;
  leadershipRole: string;
  announcements: PortalAnnouncement[];
  news: PortalNewsItem[];
  agenda: PortalAgendaItem[];
  updatedAt: string;
}

export interface TahfidzSetoranItem {
  id: string;
  date: string;
  type: 'Hafalan Baru' | 'Murajaah Wajib' | 'Murajaah' | "Tasmi'";
  surahRange: string;
  ayatCount: number;
  note: string;
  score: string;
}

export interface PrestasiItem {
  id: string;
  title: string;
  level: string;
  date: string;
  organizer: string;
}

export interface KonselingAdabItem {
  id: string;
  date: string;
  category: 'Konseling' | 'Adab' | 'Disiplin' | 'Apresiasi';
  title: string;
  points?: number;
  status?: string;
  note: string;
  counselor?: string;
}

export interface DisiplinImportSummary {
  importedCount: number;
  matchedCount: number;
  unmatchedBsi: string[];
  sourceApp: string;
  importedAt: string;
}

export interface PerizinanItem {
  id: string;
  type: 'Izin Pulang' | 'Kesehatan' | 'Kegiatan Luar';
  date: string;
  status: 'Disetujui' | 'Selesai' | 'Dalam Pemantauan';
  note: string;
}

export interface DailyScheduleSession {
  time: string;
  subject: string;
  teacher: string;
  status: 'Hadir' | 'Izin' | 'Sakit' | 'Terjadwal';
  note: string;
}

export interface SantriPortalProfile {
  bsi: string;
  schoolAttendanceDone: number;
  schoolAttendanceTotal: number;
  pesantrenAttendanceDone: number;
  pesantrenAttendanceTotal: number;
  monthlyAttendanceTrend: Array<{ month: string; percent: number }>;
  tahfidzPercent: number;
  tahfidzJuzCompleted: number;
  tahfidzTotalAyat: number;
  tahfidzLastSurah: string;
  tahfidzNextTarget: string;
  juzStatuses: Array<{ juz: number; status: 'tasmi' | 'full' | 'partial' | 'empty' }>;
  setoranHistory: TahfidzSetoranItem[];
  tahsinLevel: string;
  tahsinCompletedModules: number;
  tahsinTotalModules: number;
  tahsinNote: string;
  adabNote?: string;
  konselingAdab?: KonselingAdabItem[];
  prestasi: PrestasiItem[];
  perizinan: PerizinanItem[];
  dailySchedule: DailyScheduleSession[];
  updatedAt: string;
}
