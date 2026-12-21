import fs from 'fs';
import os from 'os';
import path from 'path';
import type {
  AgendaCountdownConfig,
  AppConfig,
  ButtonLayoutMode,
  PortalMenuKey,
  PortalMenuVisibility,
  QuickActionItem,
} from '../../src/types/adm.ts';

function getConfigFile(): string {
  let dir: string;
  if (process.env.ADM_DATA_DIR?.trim()) {
    dir = path.resolve(process.env.ADM_DATA_DIR.trim());
  } else if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    dir = path.join(os.tmpdir(), 'validator-spp-data');
  } else {
    dir = path.resolve(process.cwd(), 'data');
  }
  return path.join(dir, 'app-config.json');
}

export const LEGACY_DEFAULT_PLACEHOLDER = 'Masukkan Nomor BSI (contoh: 00220111120)';
export const DEFAULT_SEARCH_PLACEHOLDER = 'BSI-VA (contoh: 00220111120)';

export const DEFAULT_AGENDA_COUNTDOWN: AgendaCountdownConfig = {
  enabled: false,
  title: '',
  startDate: '',
  endDate: '',
  circularUrl: '',
};

export const DEFAULT_APP_CONFIG: AppConfig = {
  appName: 'Validator SPP',
  subtitle: 'ADM Hub Webify',
  description:
    'Portal pencarian instan status pembayaran SPP santri berbasis nomor BSI untuk Wali Santri dan manajemen administrasi terpadu.',
  logoUrl: '/icon.svg',
  buttonLayout: 'centered-row',
  searchPlaceholder: DEFAULT_SEARCH_PLACEHOLDER,
  contactWhatsapp: '6281532920683',
  quickActions: [
    {
      id: 'qa-kontak',
      label: 'Konfirmasi Staf Adm',
      description: 'Konfirmasi bukti pembayaran dan kendala administrasi santri',
      url: 'https://wa.me/6281532920683',
    },
  ],
  showWalsanBoardingPass: true,
  menuVisibility: {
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
  },
  agendaCountdown: { ...DEFAULT_AGENDA_COUNTDOWN },
  updatedAt: new Date().toISOString(),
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

function sanitizeMenuVisibility(
  raw: unknown,
  fallback: PortalMenuVisibility = DEFAULT_APP_CONFIG.menuVisibility!
): PortalMenuVisibility {
  const next: PortalMenuVisibility = { ...fallback };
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

const VALID_LAYOUTS: ReadonlySet<ButtonLayoutMode> = new Set([
  'centered-row',
  'grid-cards',
  'minimal',
]);

function sanitizeDateString(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

export function sanitizeOptionalHttpUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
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

export function sanitizeAgendaCountdown(
  raw: unknown,
  fallback: AgendaCountdownConfig = DEFAULT_AGENDA_COUNTDOWN
): AgendaCountdownConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...fallback };
  }
  const obj = raw as Record<string, unknown>;
  const enabled = typeof obj.enabled === 'boolean' ? obj.enabled : fallback.enabled;
  const title =
    typeof obj.title === 'string' ? obj.title.trim().slice(0, 120) : fallback.title;
  const startDate =
    Object.prototype.hasOwnProperty.call(obj, 'startDate')
      ? sanitizeDateString(obj.startDate)
      : fallback.startDate;
  const endDate =
    Object.prototype.hasOwnProperty.call(obj, 'endDate')
      ? sanitizeDateString(obj.endDate)
      : fallback.endDate;
  const circularUrl =
    Object.prototype.hasOwnProperty.call(obj, 'circularUrl')
      ? sanitizeOptionalHttpUrl(obj.circularUrl)
      : fallback.circularUrl;
  return { enabled, title, startDate, endDate, circularUrl };
}

export function sanitizeActionUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '#';
  if (trimmed.startsWith('#') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '#';
  } catch {
    return '#';
  }
}

export function sanitizeLogoUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '/icon.svg';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    if (trimmed.length <= 900_000) {
      return trimmed;
    }
    return '/icon.svg';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '/icon.svg';
  } catch {
    return '/icon.svg';
  }
}

export function getAppConfig(): AppConfig {
  const file = getConfigFile();
  try {
    if (!fs.existsSync(file)) {
      return { ...DEFAULT_APP_CONFIG };
    }
    const raw = fs.readFileSync(file, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<AppConfig>;
    return {
      appName: typeof parsed.appName === 'string' && parsed.appName.trim() ? parsed.appName.trim() : DEFAULT_APP_CONFIG.appName,
      subtitle: typeof parsed.subtitle === 'string' && parsed.subtitle.trim() ? parsed.subtitle.trim() : DEFAULT_APP_CONFIG.subtitle,
      description:
        typeof parsed.description === 'string' && parsed.description.trim()
          ? parsed.description.trim()
          : DEFAULT_APP_CONFIG.description,
      logoUrl: typeof parsed.logoUrl === 'string' ? sanitizeLogoUrl(parsed.logoUrl) : DEFAULT_APP_CONFIG.logoUrl,
      buttonLayout:
        parsed.buttonLayout && VALID_LAYOUTS.has(parsed.buttonLayout)
          ? parsed.buttonLayout
          : DEFAULT_APP_CONFIG.buttonLayout,
      searchPlaceholder:
        typeof parsed.searchPlaceholder === 'string' &&
        parsed.searchPlaceholder.trim() &&
        parsed.searchPlaceholder.trim() !== LEGACY_DEFAULT_PLACEHOLDER
          ? parsed.searchPlaceholder.trim()
          : DEFAULT_APP_CONFIG.searchPlaceholder,
      contactWhatsapp:
        typeof parsed.contactWhatsapp === 'string'
          ? parsed.contactWhatsapp.replace(/[^0-9]/g, '').replace(/^0/, '62').slice(0, 20)
          : DEFAULT_APP_CONFIG.contactWhatsapp,
      quickActions: Array.isArray(parsed.quickActions)
        ? parsed.quickActions
            .filter(
              (item): item is QuickActionItem =>
                Boolean(
                  item &&
                    typeof item.label === 'string' &&
                    item.id !== 'qa-panduan' &&
                    item.url !== '#panduan'
                )
            )
            .slice(0, 6)
            .map((item, idx) => ({
              id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `qa-${idx + 1}`,
              label: item.label.trim().slice(0, 60),
              description: typeof item.description === 'string' ? item.description.trim().slice(0, 140) : '',
              url: sanitizeActionUrl(typeof item.url === 'string' ? item.url : '#'),
            }))
        : DEFAULT_APP_CONFIG.quickActions,
      showWalsanBoardingPass:
        typeof parsed.showWalsanBoardingPass === 'boolean'
          ? parsed.showWalsanBoardingPass
          : DEFAULT_APP_CONFIG.showWalsanBoardingPass,
      menuVisibility: sanitizeMenuVisibility(parsed.menuVisibility, DEFAULT_APP_CONFIG.menuVisibility!),
      agendaCountdown: sanitizeAgendaCountdown(parsed.agendaCountdown, DEFAULT_AGENDA_COUNTDOWN),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : DEFAULT_APP_CONFIG.updatedAt,
    };
  } catch {
    return { ...DEFAULT_APP_CONFIG };
  }
}

export function updateAppConfig(patch: Partial<AppConfig>): AppConfig {
  const current = getAppConfig();
  const next: AppConfig = {
    appName:
      typeof patch.appName === 'string' && patch.appName.trim()
        ? patch.appName.trim().slice(0, 60)
        : current.appName,
    subtitle:
      typeof patch.subtitle === 'string' && patch.subtitle.trim()
        ? patch.subtitle.trim().slice(0, 80)
        : current.subtitle,
    description:
      typeof patch.description === 'string' && patch.description.trim()
        ? patch.description.trim().slice(0, 320)
        : current.description,
    logoUrl: typeof patch.logoUrl === 'string' ? sanitizeLogoUrl(patch.logoUrl) : current.logoUrl,
    buttonLayout:
      patch.buttonLayout && VALID_LAYOUTS.has(patch.buttonLayout)
        ? patch.buttonLayout
        : current.buttonLayout,
    searchPlaceholder:
      typeof patch.searchPlaceholder === 'string' && patch.searchPlaceholder.trim()
        ? patch.searchPlaceholder.trim().slice(0, 100)
        : current.searchPlaceholder,
    contactWhatsapp:
      typeof patch.contactWhatsapp === 'string'
        ? patch.contactWhatsapp.replace(/[^0-9]/g, '').replace(/^0/, '62').slice(0, 20)
        : current.contactWhatsapp,
    quickActions: Array.isArray(patch.quickActions)
      ? patch.quickActions
          .filter((item): item is QuickActionItem => Boolean(item && typeof item.label === 'string' && item.label.trim()))
          .slice(0, 6)
          .map((item, idx) => ({
            id: typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 40) : `qa-${idx + 1}`,
            label: item.label.trim().slice(0, 60),
            description: typeof item.description === 'string' ? item.description.trim().slice(0, 140) : '',
            url: sanitizeActionUrl(typeof item.url === 'string' ? item.url : '#'),
          }))
      : current.quickActions,
    showWalsanBoardingPass:
      typeof patch.showWalsanBoardingPass === 'boolean'
        ? patch.showWalsanBoardingPass
        : current.showWalsanBoardingPass,
    menuVisibility: patch.menuVisibility
      ? sanitizeMenuVisibility(patch.menuVisibility, current.menuVisibility ?? DEFAULT_APP_CONFIG.menuVisibility!)
      : sanitizeMenuVisibility(current.menuVisibility, DEFAULT_APP_CONFIG.menuVisibility!),
    agendaCountdown: patch.agendaCountdown
      ? sanitizeAgendaCountdown(patch.agendaCountdown, current.agendaCountdown ?? DEFAULT_AGENDA_COUNTDOWN)
      : sanitizeAgendaCountdown(current.agendaCountdown, DEFAULT_AGENDA_COUNTDOWN),
    updatedAt: new Date().toISOString(),
  };

  const file = getConfigFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmpFile = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(next, null, 2), 'utf-8');
  fs.renameSync(tmpFile, file);
  return next;
}
