import { Search, ShieldCheck } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AdminAuthModal } from './components/AdminAuthModal.tsx';
import { BrandMark } from './components/BrandMark.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { WalsanSearchView } from './components/WalsanSearchView.tsx';
import { FirebaseProvider } from './context/FirebaseContext.tsx';
import {
  DEFAULT_AGENDA_COUNTDOWN,
  DEFAULT_SEARCH_PLACEHOLDER,
  fetchCloudAppSettingsOnce,
  subscribeSyncMeta,
} from './lib/cloudSync.ts';
import {
  loadStoredBoardingPassSettings,
  saveStoredBoardingPassSettings,
} from './lib/herBoardingPass.ts';
import { SentryErrorBoundary } from './lib/monitoring.ts';
import type { AppConfig, HerBoardingPassSettings } from './types/adm.ts';

const AdminDashboard = lazy(async () => {
  try {
    const mod = await import('./components/AdminDashboard.tsx');
    return { default: mod.AdminDashboard };
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const mod = await import('./components/AdminDashboard.tsx');
    return { default: mod.AdminDashboard };
  }
});

const INITIAL_CONFIG: AppConfig = {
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
  agendaCountdown: { ...DEFAULT_AGENDA_COUNTDOWN },
  updatedAt: '',
};

export type ThemeMode = 'manga' | 'dark' | 'liquid-glass';

type ActiveRoleView = 'walsan' | 'admin';

const THEME_STORAGE_KEY = 'validator-spp-theme';

function loadStoredThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'manga' || raw === 'dark' || raw === 'liquid-glass') return raw;
  } catch {
    // Ignore storage unavailability
  }
  return 'manga';
}

function AppContent() {
  const [config, setConfig] = useState<AppConfig>(INITIAL_CONFIG);
  const [herPassSettings, setHerPassSettings] = useState<HerBoardingPassSettings>(() =>
    loadStoredBoardingPassSettings()
  );
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadStoredThemeMode());
  const [cloudSyncVersion, setCloudSyncVersion] = useState(0);
  const [activeView, setActiveView] = useState<ActiveRoleView>('walsan');
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const lastSyncMetaRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AppConfig | null) => {
        if (active && data && data.appName) {
          setConfig(data);
        }
      })
      .catch(() => {
        // Retain initial config fallback when offline without cache
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    const hydrateCloudSettings = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }
      try {
        const snapshot = await fetchCloudAppSettingsOnce();
        if (!active) return;
        if (snapshot.appConfig || snapshot.agendaCountdown) {
          setConfig((prev) => ({
            ...(snapshot.appConfig ?? prev),
            agendaCountdown:
              snapshot.agendaCountdown ??
              prev.agendaCountdown ??
              { ...DEFAULT_AGENDA_COUNTDOWN },
          }));
        }
        if (snapshot.herPassSettings) {
          setHerPassSettings(snapshot.herPassSettings);
          saveStoredBoardingPassSettings(snapshot.herPassSettings);
        }
      } catch {
        // Keep server/local fallback settings when cloud is transiently unavailable
      }
    };

    void hydrateCloudSettings();

    let unsubSyncMeta: (() => void) | null = null;
    const attachMetaListener = () => {
      if (unsubSyncMeta) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      unsubSyncMeta = subscribeSyncMeta((meta) => {
        if (lastSyncMetaRef.current !== null && lastSyncMetaRef.current !== meta.updatedAt) {
          lastSyncMetaRef.current = meta.updatedAt;
          setCloudSyncVersion((v) => v + 1);
          void hydrateCloudSettings();
        } else if (lastSyncMetaRef.current === null) {
          lastSyncMetaRef.current = meta.updatedAt;
        }
      });
    };

    const handleOnline = () => {
      attachMetaListener();
      void hydrateCloudSettings();
    };

    const handleOffline = () => {
      if (unsubSyncMeta) {
        unsubSyncMeta();
        unsubSyncMeta = null;
      }
    };

    // Delay the single live heartbeat listener slightly so initial HTTP requests complete first
    const attachTimer = window.setTimeout(attachMetaListener, 400);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      active = false;
      window.clearTimeout(attachTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (unsubSyncMeta) {
        unsubSyncMeta();
      }
    };
  }, []);

  useEffect(() => {
    if (config.appName) {
      document.title = config.subtitle
        ? `${config.appName} — ${config.subtitle}`
        : config.appName;
    }
  }, [config.appName, config.subtitle]);

  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themeMode);
    } catch {
      // Ignore storage unavailability
    }

    const root = document.documentElement;
    root.classList.toggle('dark', themeMode === 'dark');
    root.classList.toggle('theme-manga', themeMode === 'manga');
    root.classList.toggle('theme-glass', themeMode === 'liquid-glass');
    root.dataset.uiStyle = themeMode;
  }, [themeMode]);

  const handleHerPassSettingsChange = useCallback((next: HerBoardingPassSettings) => {
    setHerPassSettings(next);
    saveStoredBoardingPassSettings(next);
  }, []);

  function handleOpenAdmin() {
    if (adminToken) {
      setActiveView('admin');
    } else {
      setAuthModalOpen(true);
    }
  }

  function handleAuthenticated(token: string) {
    setAdminToken(token);
    setActiveView('admin');
  }

  function handleLogout() {
    setAdminToken(null);
    setActiveView('walsan');
  }

  return (
    <div className="app-shell flex min-h-screen flex-col bg-slate-50 text-slate-900 transition-colors duration-200 dark:bg-slate-950 dark:text-slate-100">
      <OfflineIndicator />

      {/* 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          {/* Zone 1: Brand Wordmark (logo opens Admin portal, text returns to Walsan) */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleOpenAdmin}
              aria-label="Masuk Portal Admin"
              title="Masuk Portal Admin"
              className="cursor-pointer rounded-lg transition hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/40"
            >
              <BrandMark logoUrl={config.logoUrl} appName={config.appName} size="sm" />
            </button>
            <button
              type="button"
              onClick={() => setActiveView('walsan')}
              className="text-left leading-tight"
            >
              <span className="block text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                {config.appName}
              </span>
              <span className="hidden text-[11px] text-slate-500 dark:text-slate-400 sm:block">
                {config.subtitle}
              </span>
            </button>
          </div>

          {/* Zone 2: Navigation Links */}
          <nav aria-label="Peran Pengguna" className="flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => setActiveView('walsan')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition ${
                activeView === 'walsan'
                  ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
              }`}
            >
              <Search className="h-3.5 w-3.5" />
              <span>Cek Walsan</span>
            </button>

            {adminToken && (
              <button
                type="button"
                onClick={() => setActiveView('admin')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition ${
                  activeView === 'admin'
                    ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Panel Admin</span>
              </button>
            )}
          </nav>

          {/* Zone 3: Primary Action + PWA Install */}
          <div className="flex items-center gap-2">
            <PWAInstallButton />
            {adminToken && (
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0 transition hover:border-rose-300 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-rose-700 dark:hover:text-rose-400"
              >
                Keluar
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="flex-1">
        {activeView === 'admin' && adminToken ? (
          <Suspense
            fallback={
              <div className="mx-auto flex max-w-6xl items-center justify-center px-4 py-20 text-sm text-slate-500 dark:text-slate-400">
                Memuat Panel Manajemen Admin...
              </div>
            }
          >
            <AdminDashboard
              token={adminToken}
              config={config}
              herPassSettings={herPassSettings}
              cloudSyncVersion={cloudSyncVersion}
              onConfigUpdated={setConfig}
              onHerPassSettingsChange={handleHerPassSettingsChange}
              onLogout={handleLogout}
            />
          </Suspense>
        ) : (
          <WalsanSearchView
            config={config}
            herPassSettings={herPassSettings}
            cloudSyncVersion={cloudSyncVersion}
            themeMode={themeMode}
            onThemeModeChange={setThemeMode}
            onLogoClick={handleOpenAdmin}
          />
        )}
      </div>

      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        {config.appName} · {config.subtitle} — Pencarian Wali Santri Read-Only
      </footer>

      <AdminAuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}

export default function App() {
  return (
    <SentryErrorBoundary
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-center">
          <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6">
            <h1 className="text-lg font-semibold text-slate-900">Terjadi Gangguan Tampilan</h1>
            <p className="mt-2 text-xs text-slate-600">
              Muat ulang halaman untuk memulihkan aplikasi Validator SPP.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white"
            >
              Muat Ulang
            </button>
          </div>
        </div>
      }
    >
      <FirebaseProvider>
        <AppContent />
      </FirebaseProvider>
    </SentryErrorBoundary>
  );
}
