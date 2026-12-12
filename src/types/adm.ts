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


