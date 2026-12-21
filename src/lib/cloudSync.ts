import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase.ts';
import {
  SPP_TARGET_MONTHS,
  type AgendaCountdownConfig,
  type AppConfig,
  type ButtonLayoutMode,
  type HerBoardingPassSettings,
  type MonthlyPayments,
  type PortalMenuKey,
  type PortalMenuVisibility,
  type QuickActionItem,
  type SantriRecord,
  type WalsanSantriResult,
} from '../types/adm.ts';
import { DEFAULT_BOARDING_PASS_SETTINGS } from './herBoardingPass.ts';

export const LEGACY_DEFAULT_PLACEHOLDER = 'Masukkan Nomor BSI (contoh: 00220111120)';
export const DEFAULT_SEARCH_PLACEHOLDER = 'BSI-VA (contoh: 00220111120)';

export const DEFAULT_AGENDA_COUNTDOWN: AgendaCountdownConfig = {
  enabled: false,
  title: '',
  startDate: '',
  endDate: '',
  circularUrl: '',
};

export const DEFAULT_PORTAL_MENU_VISIBILITY: PortalMenuVisibility = {
  pembelajaran: true,
  tahfidz: true,
  tahsin: true,
  keuangan: true,
  boarding: true,
  prestasi: true,
  agenda: true,
  perizinan: true,
  tanya: true,
  akun: true,
};

const PORTAL_MENU_KEYS: PortalMenuKey[] = [
  'pembelajaran',
  'tahfidz',
  'tahsin',
  'keuangan',
  'boarding',
  'prestasi',
  'agenda',
  'perizinan',
  'tanya',
  'akun',
];

function parseMenuVisibility(raw: unknown): PortalMenuVisibility {
  const next: PortalMenuVisibility = { ...DEFAULT_PORTAL_MENU_VISIBILITY };
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    for (const key of PORTAL_MENU_KEYS) {
      if (typeof obj[key] === 'boolean') {
        next[key] = obj[key] as boolean;
      }
    }
  }
  return next;
}

export interface CloudStudentOverride {
  bsi: string;
  payments: MonthlyPayments;
  herKelas: string;
  sudahHer: string;
  herNaikKelas: string;
  updatedAt: string;
}

export interface CloudSyncMeta {
  lastEvent: string;
  totalStudents: number;
  updatedAt: string;
}

const VALID_LAYOUTS = new Set<ButtonLayoutMode>(['centered-row', 'grid-cards', 'minimal']);

function isTransientFirestoreError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: string }).code;
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return code === 'unavailable' || message.includes('the client is offline');
}

function handleListenerError(error: unknown, path: string): void {
  if (isTransientFirestoreError(error)) {
    return;
  }
  handleFirestoreError(error, OperationType.GET, path);
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) {
    return val;
  }
  return new Date().toISOString();
}

function sanitizeActionUrlClient(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '#';
  if (trimmed.startsWith('#') || trimmed.startsWith('/')) {
    return trimmed.slice(0, 300);
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 300);
    }
    return '#';
  } catch {
    return '#';
  }
}

function sanitizeLogoUrlClient(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '/icon.svg';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed.slice(0, 500);
  }
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 900_000 ? trimmed : '/icon.svg';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 1000);
    }
    return '/icon.svg';
  } catch {
    return '/icon.svg';
  }
}

function sanitizeAppConfigForFirestore(config: AppConfig, uid: string) {
  const cleanWhatsapp =
    config.contactWhatsapp.replace(/[^0-9]/g, '').replace(/^0/, '62').slice(0, 20) ||
    '6281532920683';

  const cleanQuickActions: QuickActionItem[] = (config.quickActions ?? [])
    .filter((qa) => qa && qa.label.trim().length > 0)
    .slice(0, 6)
    .map((qa, idx) => ({
      id: (qa.id.trim() || `qa-${idx + 1}`).slice(0, 40),
      label: qa.label.trim().slice(0, 60),
      description: (qa.description ?? '').trim().slice(0, 140),
      url: sanitizeActionUrlClient(qa.url ?? '#'),
    }));

  return {
    appName: (config.appName.trim() || 'Validator SPP').slice(0, 60),
    subtitle: (config.subtitle.trim() || 'ADM Hub Webify').slice(0, 80),
    description: (config.description.trim() || 'Portal Validator SPP Santri').slice(0, 320),
    logoUrl: sanitizeLogoUrlClient(config.logoUrl),
    buttonLayout: VALID_LAYOUTS.has(config.buttonLayout) ? config.buttonLayout : 'centered-row',
    searchPlaceholder: (
      config.searchPlaceholder.trim() &&
      config.searchPlaceholder.trim() !== LEGACY_DEFAULT_PLACEHOLDER
        ? config.searchPlaceholder.trim()
        : DEFAULT_SEARCH_PLACEHOLDER
    ).slice(0, 100),
    contactWhatsapp: cleanWhatsapp.length >= 8 ? cleanWhatsapp : '6281532920683',
    quickActions: cleanQuickActions,
    showWalsanBoardingPass: config.showWalsanBoardingPass !== false,
    menuVisibility: parseMenuVisibility(config.menuVisibility),
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
}

function sanitizeHerSettingsForFirestore(settings: HerBoardingPassSettings, uid: string) {
  return {
    institutionTitle: (
      settings.institutionTitle.trim() || DEFAULT_BOARDING_PASS_SETTINGS.institutionTitle
    ).slice(0, 100),
    passTitle: (settings.passTitle.trim() || DEFAULT_BOARDING_PASS_SETTINGS.passTitle).slice(
      0,
      40
    ),
    backToSchoolLabel: (
      settings.backToSchoolLabel.trim() || DEFAULT_BOARDING_PASS_SETTINGS.backToSchoolLabel
    ).slice(0, 40),
    notedText: (settings.notedText ?? '').slice(0, 240),
    termsText: (settings.termsText.trim() || DEFAULT_BOARDING_PASS_SETTINGS.termsText).slice(
      0,
      160
    ),
    theme: settings.theme === 'garuda-navy' ? 'garuda-navy' : 'garuda-green',
    showKeteranganHer: Boolean(settings.showKeteranganHer),
    keteranganHerText: (settings.keteranganHerText ?? '').slice(0, 80),
    showStatusHer: Boolean(settings.showStatusHer),
    statusHerText: (settings.statusHerText ?? '').slice(0, 80),
    showNoted: Boolean(settings.showNoted),
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
}

function parseAppConfigDoc(raw: Record<string, unknown>): AppConfig {
  return {
    appName: typeof raw.appName === 'string' && raw.appName.trim() ? raw.appName : 'Validator SPP',
    subtitle:
      typeof raw.subtitle === 'string' && raw.subtitle.trim() ? raw.subtitle : 'ADM Hub Webify',
    description:
      typeof raw.description === 'string' && raw.description.trim()
        ? raw.description
        : 'Portal pencarian instan status pembayaran SPP santri berbasis nomor BSI.',
    logoUrl: typeof raw.logoUrl === 'string' && raw.logoUrl.trim() ? raw.logoUrl : '/icon.svg',
    buttonLayout:
      typeof raw.buttonLayout === 'string' &&
      VALID_LAYOUTS.has(raw.buttonLayout as ButtonLayoutMode)
        ? (raw.buttonLayout as ButtonLayoutMode)
        : 'centered-row',
    searchPlaceholder:
      typeof raw.searchPlaceholder === 'string' &&
      raw.searchPlaceholder.trim() &&
      raw.searchPlaceholder.trim() !== LEGACY_DEFAULT_PLACEHOLDER
        ? raw.searchPlaceholder
        : DEFAULT_SEARCH_PLACEHOLDER,
    contactWhatsapp:
      typeof raw.contactWhatsapp === 'string' && raw.contactWhatsapp.trim()
        ? raw.contactWhatsapp
        : '6281532920683',
    quickActions: Array.isArray(raw.quickActions)
      ? raw.quickActions.filter(
          (item): item is QuickActionItem =>
            Boolean(
              item &&
                typeof item === 'object' &&
                typeof (item as QuickActionItem).label === 'string' &&
                (item as QuickActionItem).id !== 'qa-panduan' &&
                (item as QuickActionItem).url !== '#panduan'
            )
        )
      : [],
    showWalsanBoardingPass:
      typeof raw.showWalsanBoardingPass === 'boolean' ? raw.showWalsanBoardingPass : true,
    menuVisibility: parseMenuVisibility(raw.menuVisibility),
    updatedAt: timestampToIso(raw.updatedAt),
  };
}

function parseHerPassDoc(raw: Record<string, unknown>): HerBoardingPassSettings {
  return {
    institutionTitle:
      typeof raw.institutionTitle === 'string' && raw.institutionTitle.trim()
        ? raw.institutionTitle
        : DEFAULT_BOARDING_PASS_SETTINGS.institutionTitle,
    passTitle:
      typeof raw.passTitle === 'string' && raw.passTitle.trim()
        ? raw.passTitle
        : DEFAULT_BOARDING_PASS_SETTINGS.passTitle,
    backToSchoolLabel:
      typeof raw.backToSchoolLabel === 'string' && raw.backToSchoolLabel.trim()
        ? raw.backToSchoolLabel
        : DEFAULT_BOARDING_PASS_SETTINGS.backToSchoolLabel,
    notedText: typeof raw.notedText === 'string' ? raw.notedText : DEFAULT_BOARDING_PASS_SETTINGS.notedText,
    termsText:
      typeof raw.termsText === 'string' && raw.termsText.trim()
        ? raw.termsText
        : DEFAULT_BOARDING_PASS_SETTINGS.termsText,
    theme: raw.theme === 'garuda-navy' ? 'garuda-navy' : 'garuda-green',
    showKeteranganHer: typeof raw.showKeteranganHer === 'boolean' ? raw.showKeteranganHer : true,
    keteranganHerText: typeof raw.keteranganHerText === 'string' ? raw.keteranganHerText : '',
    showStatusHer: typeof raw.showStatusHer === 'boolean' ? raw.showStatusHer : true,
    statusHerText: typeof raw.statusHerText === 'string' ? raw.statusHerText : '',
    showNoted: typeof raw.showNoted === 'boolean' ? raw.showNoted : true,
  };
}

function parseOverrideDoc(raw: Record<string, unknown>): CloudStudentOverride | null {
  if (typeof raw.bsi !== 'string' || !raw.bsi.trim()) return null;
  const rawPayments = (raw.payments ?? {}) as Record<string, unknown>;
  const payments: MonthlyPayments = {
    JAN: typeof rawPayments.JAN === 'string' ? rawPayments.JAN : '',
    FEB: typeof rawPayments.FEB === 'string' ? rawPayments.FEB : '',
    MAR: typeof rawPayments.MAR === 'string' ? rawPayments.MAR : '',
    APR: typeof rawPayments.APR === 'string' ? rawPayments.APR : '',
    MEI: typeof rawPayments.MEI === 'string' ? rawPayments.MEI : '',
    JUNI: typeof rawPayments.JUNI === 'string' ? rawPayments.JUNI : '',
  };

  return {
    bsi: raw.bsi.trim(),
    payments,
    herKelas: typeof raw.herKelas === 'string' ? raw.herKelas : '',
    sudahHer: typeof raw.sudahHer === 'string' ? raw.sudahHer : '',
    herNaikKelas: typeof raw.herNaikKelas === 'string' ? raw.herNaikKelas : '',
    updatedAt: timestampToIso(raw.updatedAt),
  };
}

export function subscribeAppConfig(onData: (config: AppConfig) => void): () => void {
  const path = 'settings/app_config';
  return onSnapshot(
    doc(db, 'settings', 'app_config'),
    (snap) => {
      if (snap.exists()) {
        onData(parseAppConfigDoc(snap.data() as Record<string, unknown>));
      }
    },
    (error) => {
      handleListenerError(error, path);
    }
  );
}

export function subscribeHerPassSettings(
  onData: (settings: HerBoardingPassSettings) => void
): () => void {
  const path = 'settings/her_boarding_pass';
  return onSnapshot(
    doc(db, 'settings', 'her_boarding_pass'),
    (snap) => {
      if (snap.exists()) {
        onData(parseHerPassDoc(snap.data() as Record<string, unknown>));
      }
    },
    (error) => {
      handleListenerError(error, path);
    }
  );
}

function sanitizeAgendaDate(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

function sanitizeAgendaCircularUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 500);
    }
    return '';
  } catch {
    return '';
  }
}

function parseAgendaCountdownDoc(raw: Record<string, unknown>): AgendaCountdownConfig {
  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : false,
    title: typeof raw.title === 'string' ? raw.title.trim().slice(0, 120) : '',
    startDate: sanitizeAgendaDate(raw.startDate),
    endDate: sanitizeAgendaDate(raw.endDate),
    circularUrl: sanitizeAgendaCircularUrl(raw.circularUrl),
  };
}

export function subscribeAgendaCountdown(
  onData: (countdown: AgendaCountdownConfig) => void
): () => void {
  const path = 'settings/agenda_countdown';
  return onSnapshot(
    doc(db, 'settings', 'agenda_countdown'),
    (snap) => {
      if (snap.exists()) {
        onData(parseAgendaCountdownDoc(snap.data() as Record<string, unknown>));
      }
    },
    (error) => {
      handleListenerError(error, path);
    }
  );
}

export interface CloudAppSettingsSnapshot {
  appConfig: AppConfig | null;
  agendaCountdown: AgendaCountdownConfig | null;
  herPassSettings: HerBoardingPassSettings | null;
}

export async function fetchCloudAppSettingsOnce(): Promise<CloudAppSettingsSnapshot> {
  const [configRes, countdownRes, herPassRes] = await Promise.allSettled([
    getDoc(doc(db, 'settings', 'app_config')),
    getDoc(doc(db, 'settings', 'agenda_countdown')),
    getDoc(doc(db, 'settings', 'her_boarding_pass')),
  ]);

  const checkPermissionError = (res: PromiseSettledResult<unknown>, path: string) => {
    if (res.status === 'rejected' && !isTransientFirestoreError(res.reason)) {
      handleFirestoreError(res.reason, OperationType.GET, path);
    }
  };

  checkPermissionError(configRes, 'settings/app_config');
  checkPermissionError(countdownRes, 'settings/agenda_countdown');
  checkPermissionError(herPassRes, 'settings/her_boarding_pass');

  return {
    appConfig:
      configRes.status === 'fulfilled' && configRes.value.exists()
        ? parseAppConfigDoc(configRes.value.data() as Record<string, unknown>)
        : null,
    agendaCountdown:
      countdownRes.status === 'fulfilled' && countdownRes.value.exists()
        ? parseAgendaCountdownDoc(countdownRes.value.data() as Record<string, unknown>)
        : null,
    herPassSettings:
      herPassRes.status === 'fulfilled' && herPassRes.value.exists()
        ? parseHerPassDoc(herPassRes.value.data() as Record<string, unknown>)
        : null,
  };
}

export function subscribeSyncMeta(onData: (meta: CloudSyncMeta) => void): () => void {
  const path = 'syncMeta/latest';
  return onSnapshot(
    doc(db, 'syncMeta', 'latest'),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as Record<string, unknown>;
        onData({
          lastEvent: typeof data.lastEvent === 'string' ? data.lastEvent : 'sync',
          totalStudents: typeof data.totalStudents === 'number' ? data.totalStudents : 0,
          updatedAt: timestampToIso(data.updatedAt),
        });
      }
    },
    (error) => {
      handleListenerError(error, path);
    }
  );
}

export function subscribeStudentOverride(
  bsi: string,
  onData: (override: CloudStudentOverride | null) => void
): () => void {
  const cleanBsi = bsi.trim().replace(/\s+/g, '');
  if (!/^[a-zA-Z0-9_-]{4,32}$/.test(cleanBsi)) {
    return () => {};
  }

  const path = `studentOverrides/${cleanBsi}`;
  return onSnapshot(
    doc(db, 'studentOverrides', cleanBsi),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(parseOverrideDoc(snap.data() as Record<string, unknown>));
    },
    (error) => {
      handleListenerError(error, path);
    }
  );
}

export async function getStudentOverrideOnce(bsi: string): Promise<CloudStudentOverride | null> {
  const cleanBsi = bsi.trim().replace(/\s+/g, '');
  if (!/^[a-zA-Z0-9_-]{4,32}$/.test(cleanBsi)) {
    return null;
  }

  const path = `studentOverrides/${cleanBsi}`;
  try {
    const snap = await getDoc(doc(db, 'studentOverrides', cleanBsi));
    if (!snap.exists()) return null;
    return parseOverrideDoc(snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchAllCloudStudentOverrides(): Promise<Map<string, CloudStudentOverride>> {
  const path = 'studentOverrides';
  try {
    const q = query(collection(db, 'studentOverrides'), limit(600));
    const snap = await getDocs(q);
    const map = new Map<string, CloudStudentOverride>();
    snap.docs.forEach((docSnap) => {
      const parsed = parseOverrideDoc(docSnap.data() as Record<string, unknown>);
      if (parsed) {
        map.set(parsed.bsi, parsed);
      }
    });
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudAppConfig(config: AppConfig): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;

  const path = 'settings/app_config';
  try {
    await setDoc(doc(db, 'settings', 'app_config'), sanitizeAppConfigForFirestore(config, uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCloudHerPassSettings(settings: HerBoardingPassSettings): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;

  const path = 'settings/her_boarding_pass';
  try {
    await setDoc(
      doc(db, 'settings', 'her_boarding_pass'),
      sanitizeHerSettingsForFirestore(settings, uid)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCloudAgendaCountdown(countdown: AgendaCountdownConfig): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;

  const path = 'settings/agenda_countdown';
  try {
    await setDoc(doc(db, 'settings', 'agenda_countdown'), {
      enabled: Boolean(countdown.enabled),
      title: (countdown.title ?? '').trim().slice(0, 120),
      startDate: sanitizeAgendaDate(countdown.startDate),
      endDate: sanitizeAgendaDate(countdown.endDate),
      circularUrl: sanitizeAgendaCircularUrl(countdown.circularUrl),
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCloudSyncHeartbeat(
  lastEvent: string,
  totalStudents = 0
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;

  const path = 'syncMeta/latest';
  try {
    await setDoc(doc(db, 'syncMeta', 'latest'), {
      lastEvent: (lastEvent.trim() || 'sync').slice(0, 60),
      totalStudents: Math.max(0, Math.min(100000, Math.trunc(totalStudents))),
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCloudStudentOverride(
  student: SantriRecord,
  totalStudents = 0
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;

  const cleanBsi = student.bsi.trim().replace(/\s+/g, '');
  if (!/^[a-zA-Z0-9_-]{4,32}$/.test(cleanBsi)) return;

  const path = `studentOverrides/${cleanBsi}`;
  try {
    await setDoc(doc(db, 'studentOverrides', cleanBsi), {
      bsi: cleanBsi,
      payments: {
        JAN: (student.payments.JAN ?? '').trim().slice(0, 60),
        FEB: (student.payments.FEB ?? '').trim().slice(0, 60),
        MAR: (student.payments.MAR ?? '').trim().slice(0, 60),
        APR: (student.payments.APR ?? '').trim().slice(0, 60),
        MEI: (student.payments.MEI ?? '').trim().slice(0, 60),
        JUNI: (student.payments.JUNI ?? '').trim().slice(0, 60),
      },
      herKelas: (student.herKelas ?? '').trim().slice(0, 80),
      sudahHer: (student.sudahHer ?? '').trim().slice(0, 80),
      herNaikKelas: (student.herNaikKelas ?? '').trim().slice(0, 80),
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });

    await saveCloudSyncHeartbeat(`student:${cleanBsi}`, totalStudents);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function mergeStudentWithCloudOverride(
  student: SantriRecord,
  override: CloudStudentOverride | undefined | null
): SantriRecord {
  if (!override) return student;
  return {
    ...student,
    payments: { ...override.payments },
    herKelas: override.herKelas,
    sudahHer: override.sudahHer,
    herNaikKelas: override.herNaikKelas,
  };
}

export function mergeWalsanWithCloudOverride(
  student: WalsanSantriResult,
  override: CloudStudentOverride | null
): WalsanSantriResult {
  if (!override) return student;
  const paidTargetMonths = SPP_TARGET_MONTHS.reduce((acc, month) => {
    const val = (override.payments[month] ?? '').trim();
    return val.length > 0 && val !== '-' ? acc + 1 : acc;
  }, 0);

  return {
    ...student,
    payments: { ...override.payments },
    sudahHer: override.sudahHer,
    herKelas: override.herKelas,
    herNaikKelas: override.herNaikKelas,
    paidTargetMonths,
  };
}
