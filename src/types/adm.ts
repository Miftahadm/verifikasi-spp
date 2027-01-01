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

export type SecurityEventType =
  | 'login_failed'
  | 'login_locked'
  | 'login_success'
  | 'pw_change_failed'
  | 'csrf_blocked';

export interface SecurityEventRecord {
  id: string;
  type: SecurityEventType;
  source: string;
  detail: string;
  timestamp: string;
}

export interface MonitoringStatusResponse {
  dataSource: 'google-sheets' | 'csv-cache';
  sheetsConfigured: boolean;
  cacheTtlSeconds: number;
  lastSyncedAt: string | null;
  totalStudents: number;
  sentryConfigured: boolean;
  telegramConfigured: boolean;
  failedLoginCount24h?: number;
  lockedIpsCount?: number;
  csrfBlockedCount24h?: number;
  recentSecurityEvents?: SecurityEventRecord[];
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

export type LaporanSheetSourceMode = 'google-sheets' | 'csv-seed' | 'derived';

export interface LaporanSheetStatus {
  name: 'Sheet1' | 'Transaksi' | 'BSI';
  mode: LaporanSheetSourceMode;
  connected: boolean;
  rowCount: number;
  note: string;
}

export interface LaporanSummaryMetrics {
  totalStudents: number;
  totalAkumulasiSppRp: number;
  totalTunggakanRp: number;
  totalKelebihanBayarRp: number;
  netTunggakanRp: number;
  totalHerKelasRp: number;
  totalSaldoCashlessRp: number;
  santriNunggakCount: number;
  santriLebihBayarCount: number;
  santriSaldoNolCount: number;
  beasiswaCount: number;
  lunasJanPlusCount: number;
  lunasFullGenapCount: number;
  herSettledCount: number;
  syncRateJanPlusPercent: number;
}

export interface LaporanDailyPoint {
  date: string;
  count: number;
  totalNominalRp: number;
}

export interface LaporanDailySync {
  todayIso: string;
  todayCount: number;
  todayNominalRp: number;
  latestRecordedDate: string | null;
  latestDateCount: number;
  latestDateNominalRp: number;
  dailyTrend: LaporanDailyPoint[];
}

export interface LaporanMonthlyBreakdown {
  month: SppAllMonth;
  settledCount: number;
  unsettledCount: number;
  percentage: number;
  estimatedNominalRp: number;
}

export interface LaporanClassBreakdown {
  kelas: string;
  totalSantri: number;
  lunasJanPlus: number;
  nunggakCount: number;
  lebihBayarCount: number;
  beasiswaCount: number;
  totalNunggakRp: number;
  totalKelebihanRp: number;
  totalAkumulasiRp: number;
  totalSaldoCashlessRp: number;
  herSettledCount: number;
}

export type TransaksiType = 'pemasukan' | 'pengeluaran';

export const TRANSAKSI_EXPENSE_CATEGORIES = [
  'Operasional',
  'Gaji & Honor',
  'Konsumsi & Dapur',
  'Listrik, Air & Internet',
  'Pemeliharaan & Sarpras',
  'ATK & Pendidikan',
  'Kegiatan Santri',
  'Beasiswa & Bantuan',
  'Lain-lain',
] as const;

export const TRANSAKSI_INCOME_CATEGORIES = [
  'SPP Santri',
  'HER Semester / Kelas',
  'Infaq & Donasi',
  'Cashless / Top Up',
  'Uang Buku / Seragam',
  'Pemasukan Lainnya',
] as const;

export interface TransaksiTerbaruRecord {
  id: string;
  date: string; // YYYY-MM-DD
  type: TransaksiType;
  category: string;
  nama: string;
  bsi: string;
  kelas: string;
  label: string;
  nominalRp: number;
  status: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface ManualSaldoBsiFallback {
  amountRp: number;
  note: string;
  updatedAt: string;
}

export interface LaporanTransaksiRow {
  id: string;
  date: string;
  rawDate: string;
  bsi: string;
  nama: string;
  kelas: string;
  label: string;
  nominalRp: number;
  source: 'Transaksi' | 'Sheet1' | 'Manual';
  status: string;
  type: TransaksiType;
  category: string;
  note?: string;
  editable?: boolean;
}

export interface LaporanBsiSync {
  totalWithBsi: number;
  totalWithBsiva: number;
  totalWithSiCashless: number;
  totalSaldoCashlessRp: number;
  missingBsivaCount: number;
  liveSheetConnected: boolean;
  liveSheetRowCount: number;
  liveSheetTotalNominalRp: number;
  liveSheetHeaders: string[];
  liveSheetRows: string[][];
  saldoTerkiniColJ: number | null;
  saldoTerkiniColJRaw: string;
  saldoTerkiniColJCell: string;
  saldoTerkiniColJHeader: string;
}

export interface LaporanTopTunggakanItem {
  bsi: string;
  rekBsiva: string;
  nama: string;
  kelas: string;
  sppNominal: string;
  nunggakBulanCount: number;
  jumlahNunggakRp: number;
  sppSudahDibayarkanKet: string;
  wa?: string;
}

export interface LaporanKelebihanItem {
  bsi: string;
  rekBsiva: string;
  nama: string;
  kelas: string;
  sppNominal: string;
  nunggakBulanCount: number;
  kelebihanBayarRp: number;
  sppSudahDibayarkanKet: string;
  wa?: string;
}

export interface LaporanTerkiniResponse {
  generatedAt: string;
  lastSyncedAt: string | null;
  activeSeedName: string;
  dataSource: 'google-sheets' | 'csv-cache';
  sheets: LaporanSheetStatus[];
  summary: LaporanSummaryMetrics;
  dailySync: LaporanDailySync;
  monthlyBreakdown: LaporanMonthlyBreakdown[];
  classBreakdown: LaporanClassBreakdown[];
  recentTransactions: LaporanTransaksiRow[];
  transaksiTerbaru: LaporanTransaksiRow[];
  manualTransactions: TransaksiTerbaruRecord[];
  manualSaldoColJFallback: ManualSaldoBsiFallback | null;
  totalDerivedTransactions: number;
  bsiSync: LaporanBsiSync;
  topTunggakan: LaporanTopTunggakanItem[];
  allTunggakan: LaporanTopTunggakanItem[];
  allKelebihan: LaporanKelebihanItem[];
}
