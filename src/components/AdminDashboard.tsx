import {
  Activity,
  Bell,
  BookOpen,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  Database,
  Download,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  LayoutGrid,
  LogOut,
  Plane,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useFirebase } from '../context/FirebaseContext.tsx';
import {
  DEFAULT_AGENDA_COUNTDOWN,
  fetchAllCloudStudentOverrides,
  mergeStudentWithCloudOverride,
  saveCloudAgendaCountdown,
  saveCloudAppConfig,
  saveCloudStudentOverride,
  saveCloudSyncHeartbeat,
  type CloudStudentOverride,
} from '../lib/cloudSync.ts';
import { exportCombinedHerBoardingPassPdf } from '../lib/herBoardingPass.ts';
import {
  SPP_TARGET_MONTHS,
  type AdminStatsSummary,
  type AdminStudentsResponse,
  type AgendaCountdownConfig,
  type AppConfig,
  type ButtonLayoutMode,
  type HerBoardingPassSettings,
  type MonitoringStatusResponse,
  type MonthlyPayments,
  type QuickActionItem,
  type SantriRecord,
} from '../types/adm.ts';
import { AdminPortalTab } from './AdminPortalTab.tsx';
import { AgendaCountdownCard } from './AgendaCountdownCard.tsx';
import { BrandMark } from './BrandMark.tsx';
import { HerSemesterTab } from './HerSemesterTab.tsx';

interface AdminDashboardProps {
  token: string;
  config: AppConfig;
  herPassSettings: HerBoardingPassSettings;
  cloudSyncVersion: number;
  onConfigUpdated: (nextConfig: AppConfig) => void;
  onHerPassSettingsChange: (nextSettings: HerBoardingPassSettings) => void;
  onLogout: () => void;
}

type AdminTab = 'students' | 'her' | 'portal' | 'appearance' | 'monitoring';

const PAGE_SIZE = 25;

function todaySheetFormat(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}.${m}.${d}`;
}

function isSettled(val: string): boolean {
  const cleaned = val.trim();
  return cleaned.length > 0 && cleaned !== '-';
}

export function AdminDashboard({
  token,
  config,
  herPassSettings,
  cloudSyncVersion,
  onConfigUpdated,
  onHerPassSettingsChange,
  onLogout,
}: AdminDashboardProps) {
  const { user, isCloudAdmin, checkingAdmin, connectCloudAdmin, disconnectCloudAdmin } =
    useFirebase();
  const [cloudBusy, setCloudBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('students');
  const [herRefreshSignal, setHerRefreshSignal] = useState(0);
  const lastSyncVersionRef = useRef<number>(cloudSyncVersion);

  // Students & stats state
  const [students, setStudents] = useState<SantriRecord[]>([]);
  const [classes, setClasses] = useState<string[]>([]);
  const [stats, setStats] = useState<AdminStatsSummary | null>(null);
  const [loadingStudents, setLoadingStudents] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [herPdfProgress, setHerPdfProgress] = useState<{ done: number; total: number } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [selectedClass, setSelectedClass] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [showStudentTable, setShowStudentTable] = useState(false);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const cloudOverridesCacheRef = useRef<{
    fetchedAt: number;
    map: Map<string, CloudStudentOverride>;
  } | null>(null);

  // Payment editor modal state
  const [editingStudent, setEditingStudent] = useState<SantriRecord | null>(null);
  const [togglingLook, setTogglingLook] = useState(false);
  const [paymentDraft, setPaymentDraft] = useState<MonthlyPayments>({
    JAN: '',
    FEB: '',
    MAR: '',
    APR: '',
    MEI: '',
    JUNI: '',
  });
  const [savingPayment, setSavingPayment] = useState(false);

  // Appearance customization state
  const [draftConfig, setDraftConfig] = useState<AppConfig>(config);
  const [savingConfig, setSavingConfig] = useState(false);

  // Agenda countdown state
  const [countdownDraft, setCountdownDraft] = useState<AgendaCountdownConfig>(
    () => config.agendaCountdown ?? { ...DEFAULT_AGENDA_COUNTDOWN }
  );
  const [savingCountdown, setSavingCountdown] = useState(false);

  // Monitoring & Password state
  const [monitoring, setMonitoring] = useState<MonitoringStatusResponse | null>(null);
  const [testingAlert, setTestingAlert] = useState(false);
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // Shared feedback banner
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setDraftConfig(config);
    if (config.agendaCountdown) {
      setCountdownDraft(config.agendaCountdown);
    }
  }, [config]);

  const authHeaders = useMemo(
    () => ({
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    }),
    [token]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const fetchStudents = useCallback(async (forceCloudRefresh = false) => {
    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    setLoadingStudents(true);
    try {
      const params = new URLSearchParams();
      if (debouncedSearchQuery.trim()) params.set('q', debouncedSearchQuery.trim());
      if (selectedClass !== 'all') params.set('kelas', selectedClass);
      if (selectedStatus !== 'all') params.set('status', selectedStatus);

      const res = await fetch(`/api/admin/students?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });

      if (res.status === 401) {
        onLogout();
        return;
      }

      const data = (await res.json()) as AdminStudentsResponse & { error?: string };
      if (!res.ok) {
        setNotice({ type: 'error', text: data.error || 'Gagal memuat data santri.' });
        return;
      }

      let nextStudents = data.students;
      if (isCloudAdmin) {
        try {
          const cache = cloudOverridesCacheRef.current;
          const cacheValid = !forceCloudRefresh && cache && Date.now() - cache.fetchedAt < 30_000;
          const overrides = cacheValid
            ? cache.map
            : await fetchAllCloudStudentOverrides();
          if (!cacheValid) {
            cloudOverridesCacheRef.current = { fetchedAt: Date.now(), map: overrides };
          }
          if (overrides.size > 0) {
            nextStudents = nextStudents.map((item) =>
              mergeStudentWithCloudOverride(item, overrides.get(item.bsi))
            );
          }
        } catch {
          // Keep server student list if Firestore list fails transiently
        }
      }

      if (controller.signal.aborted) return;
      setStudents(nextStudents);
      setClasses(data.classes);
      setStats(data.stats);
      setPage(1);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setNotice({ type: 'error', text: 'Gagal menghubungi server untuk memuat data.' });
    } finally {
      if (!controller.signal.aborted) {
        setLoadingStudents(false);
      }
    }
  }, [token, debouncedSearchQuery, selectedClass, selectedStatus, isCloudAdmin, onLogout]);

  const fetchMonitoring = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/monitoring', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as MonitoringStatusResponse;
        setMonitoring(data);
      }
    } catch {
      // Ignore transient monitoring fetch errors
    }
  }, [token, onLogout]);

  useEffect(() => {
    void fetchStudents();
    return () => {
      fetchAbortRef.current?.abort();
    };
  }, [fetchStudents]);

  useEffect(() => {
    if (cloudSyncVersion !== lastSyncVersionRef.current) {
      lastSyncVersionRef.current = cloudSyncVersion;
      cloudOverridesCacheRef.current = null;
      void fetchStudents(true);
      setHerRefreshSignal((n) => n + 1);
    }
  }, [cloudSyncVersion, fetchStudents]);

  useEffect(() => {
    if (activeTab === 'monitoring') {
      void fetchMonitoring();
    }
  }, [activeTab, fetchMonitoring]);

  async function handleConnectCloud() {
    setCloudBusy(true);
    setNotice(null);
    const res = await connectCloudAdmin();
    setCloudBusy(false);
    if (res.ok) {
      setNotice({
        type: 'success',
        text: 'Cloud Sync Online aktif. Semua perubahan Admin kini otomatis diperbarui ke seluruh perangkat.',
      });
    } else if (res.error) {
      setNotice({ type: 'error', text: res.error });
    }
  }

  async function handleDisconnectCloud() {
    setCloudBusy(true);
    await disconnectCloudAdmin();
    setCloudBusy(false);
    setNotice({
      type: 'success',
      text: 'Koneksi Google Cloud Sync diputuskan untuk sesi ini.',
    });
  }

  async function handleSyncCache() {
    setSyncing(true);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      const data = (await res.json()) as {
        synced?: boolean;
        totalStudents?: number;
        stats?: AdminStatsSummary;
        error?: string;
      };
      if (!res.ok) {
        setNotice({ type: 'error', text: data.error || 'Gagal sinkronisasi data.' });
        return;
      }
      if (isCloudAdmin) {
        try {
          await saveCloudSyncHeartbeat('manual-sync', data.totalStudents ?? 0);
        } catch {
          // Non-fatal if Firestore heartbeat write is blocked/offline
        }
      }
      if (data.stats) setStats(data.stats);
      cloudOverridesCacheRef.current = null;
      await fetchStudents(true);
      await fetchMonitoring();
      setHerRefreshSignal((n) => n + 1);
      setNotice({
        type: 'success',
        text: `Sinkronisasi selesai (${data.totalStudents ?? 0} data santri diperbarui).`,
      });
    } catch {
      setNotice({ type: 'error', text: 'Gagal melakukan sinkronisasi Google Sheets.' });
    } finally {
      setSyncing(false);
    }
  }

  async function handleDownloadDisplayedHerPdf() {
    if (students.length === 0) {
      setNotice({
        type: 'error',
        text: 'Tidak ada data santri yang ditampilkan untuk dibuatkan HER pdf.',
      });
      return;
    }

    const filterParts: string[] = [];
    if (selectedClass !== 'all') filterParts.push(`Kelas ${selectedClass}`);
    if (selectedStatus !== 'all') filterParts.push(`Status ${selectedStatus}`);
    if (searchQuery.trim()) filterParts.push(`Kata kunci "${searchQuery.trim()}"`);

    setHerPdfProgress({ done: 0, total: students.length });
    setNotice(null);

    try {
      await exportCombinedHerBoardingPassPdf(students, herPassSettings, {
        filterLabel: filterParts.length > 0 ? filterParts.join(', ') : 'Semua Santri',
        onProgress: (done, total) => setHerPdfProgress({ done, total }),
      });
      setNotice({
        type: 'success',
        text: `File HER pdf gabungan (${students.length} boarding pass) berhasil diunduh.`,
      });
    } catch {
      setNotice({ type: 'error', text: 'Gagal membuat file gabungan HER pdf.' });
    } finally {
      setHerPdfProgress(null);
    }
  }

  function handleExportStudentsJson() {
    if (students.length === 0) {
      setNotice({
        type: 'error',
        text: 'Tidak ada data santri yang ditampilkan untuk diekspor ke JSON.',
      });
      return;
    }

    const filterParts: string[] = [];
    if (selectedClass !== 'all') filterParts.push(`Kelas ${selectedClass}`);
    if (selectedStatus !== 'all') filterParts.push(`Status ${selectedStatus}`);
    if (searchQuery.trim()) filterParts.push(`Kata kunci "${searchQuery.trim()}"`);

    const payload = {
      exportedAt: new Date().toISOString(),
      total: students.length,
      filter: filterParts.length > 0 ? filterParts.join(', ') : 'Semua Santri',
      students: students.map((student) => ({
        nama: student.nama,
        kelas: student.kelas,
        bsi: student.bsi,
      })),
    };

    try {
      const jsonString = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const dateStamp = new Date().toISOString().slice(0, 10);
      const classSlug =
        selectedClass !== 'all'
          ? `-${selectedClass.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`
          : '';
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `data-siswa-kelas-bsi${classSlug}-${dateStamp}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      setNotice({
        type: 'success',
        text: `File JSON Data Siswa (${students.length} santri: nama, kelas, BSI) berhasil diekspor.`,
      });
    } catch {
      setNotice({ type: 'error', text: 'Gagal mengekspor data siswa ke format JSON.' });
    }
  }

  function openPaymentEditor(student: SantriRecord) {
    setEditingStudent(student);
    setPaymentDraft({ ...student.payments });
  }

  async function handleSavePayments(e: FormEvent) {
    e.preventDefault();
    if (!editingStudent) return;
    setSavingPayment(true);
    setNotice(null);

    try {
      const res = await fetch(
        `/api/admin/students/${encodeURIComponent(editingStudent.bsi)}/payments`,
        {
          method: 'PATCH',
          headers: authHeaders,
          body: JSON.stringify({ payments: paymentDraft }),
        }
      );

      if (res.status === 401) {
        onLogout();
        return;
      }

      const data = (await res.json()) as {
        student?: SantriRecord;
        stats?: AdminStatsSummary;
        error?: string;
      };

      if (!res.ok || !data.student) {
        setNotice({ type: 'error', text: data.error || 'Gagal menyimpan pembaruan SPP.' });
        return;
      }

      if (isCloudAdmin) {
        await saveCloudStudentOverride(data.student, stats?.totalStudents ?? students.length);
      }

      setStudents((prev) =>
        prev.map((item) => (item.bsi === data.student?.bsi ? data.student : item))
      );
      if (data.stats) {
        setStats(data.stats);
      }
      setEditingStudent(null);
      setNotice({
        type: 'success',
        text: isCloudAdmin
          ? `Status SPP ${data.student.nama} (${data.student.bsi}) berhasil diperbarui dan disinkronkan ke seluruh perangkat.`
          : `Status SPP ${data.student.nama} (${data.student.bsi}) berhasil diperbarui secara lokal.`,
      });
    } catch {
      setNotice({ type: 'error', text: 'Kesalahan jaringan saat menyimpan status SPP.' });
    } finally {
      setSavingPayment(false);
    }
  }

  function handleLogoFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setNotice({ type: 'error', text: 'Gunakan format PNG, JPG, atau WebP untuk logo.' });
      return;
    }
    if (file.size > 500_000) {
      setNotice({ type: 'error', text: 'Ukuran file logo maksimal 500 KB.' });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDraftConfig((prev) => ({ ...prev, logoUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  }

  function handleAddQuickAction() {
    if (draftConfig.quickActions.length >= 6) return;
    const item: QuickActionItem = {
      id: `qa-${Date.now()}`,
      label: 'Tautan Baru',
      description: 'Keterangan singkat tautan',
      url: 'https://',
    };
    setDraftConfig((prev) => ({
      ...prev,
      quickActions: [...prev.quickActions, item],
    }));
  }

  function handleUpdateQuickAction(id: string, field: keyof QuickActionItem, value: string) {
    setDraftConfig((prev) => ({
      ...prev,
      quickActions: prev.quickActions.map((qa) =>
        qa.id === id ? { ...qa, [field]: value } : qa
      ),
    }));
  }

  function handleRemoveQuickAction(id: string) {
    setDraftConfig((prev) => ({
      ...prev,
      quickActions: prev.quickActions.filter((qa) => qa.id !== id),
    }));
  }

  async function handleSaveConfig(e: FormEvent) {
    e.preventDefault();
    setSavingConfig(true);
    setNotice(null);

    try {
      const res = await fetch('/api/admin/config', {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify(draftConfig),
      });

      if (res.status === 401) {
        onLogout();
        return;
      }

      const data = (await res.json()) as { config?: AppConfig; error?: string };
      if (!res.ok || !data.config) {
        setNotice({ type: 'error', text: data.error || 'Gagal menyimpan pengaturan tampilan.' });
        return;
      }

      if (isCloudAdmin) {
        await saveCloudAppConfig(data.config);
        await saveCloudSyncHeartbeat('config', stats?.totalStudents ?? students.length);
      }

      onConfigUpdated(data.config);
      setNotice({
        type: 'success',
        text: isCloudAdmin
          ? 'Kustomisasi logo, deskripsi, dan tata letak tombol tersimpan dan otomatis diperbarui ke seluruh perangkat.'
          : 'Kustomisasi logo, deskripsi, dan tata letak tombol berhasil disimpan.',
      });
    } catch {
      setNotice({ type: 'error', text: 'Kesalahan jaringan saat menyimpan konfigurasi UI.' });
    } finally {
      setSavingConfig(false);
    }
  }

  async function persistAgendaCountdown(nextCountdown: AgendaCountdownConfig, successMessage: string) {
    setSavingCountdown(true);
    setNotice(null);
    const cleanedUrl = nextCountdown.circularUrl.trim();
    if (cleanedUrl) {
      try {
        const parsed = new URL(cleanedUrl);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          setNotice({ type: 'error', text: 'Tautan surat edaran harus diawali https:// atau http://.' });
          setSavingCountdown(false);
          return false;
        }
      } catch {
        setNotice({ type: 'error', text: 'Format tautan surat edaran tidak valid. Gunakan URL lengkap (https://...).' });
        setSavingCountdown(false);
        return false;
      }
    }

    const payload: AgendaCountdownConfig = {
      enabled: nextCountdown.enabled,
      title: nextCountdown.title.trim().slice(0, 120),
      startDate: nextCountdown.startDate.trim(),
      endDate: nextCountdown.endDate.trim(),
      circularUrl: cleanedUrl,
    };

    try {
      const res = await fetch('/api/admin/config', {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ agendaCountdown: payload }),
      });

      if (res.status === 401) {
        onLogout();
        return false;
      }

      const data = (await res.json()) as { config?: AppConfig; error?: string };
      if (!res.ok || !data.config) {
        setNotice({ type: 'error', text: data.error || 'Gagal menyimpan pengaturan countdown agenda.' });
        return false;
      }

      const savedCountdown = data.config.agendaCountdown ?? payload;
      if (isCloudAdmin) {
        await saveCloudAgendaCountdown(savedCountdown);
        await saveCloudSyncHeartbeat('agenda_countdown', stats?.totalStudents ?? students.length);
      }

      setCountdownDraft(savedCountdown);
      onConfigUpdated(data.config);
      setNotice({ type: 'success', text: successMessage });
      return true;
    } catch {
      setNotice({ type: 'error', text: 'Kesalahan jaringan saat menyimpan countdown agenda.' });
      return false;
    } finally {
      setSavingCountdown(false);
    }
  }

  async function handleSaveAgendaCountdown(e: FormEvent) {
    e.preventDefault();
    if (countdownDraft.enabled && !countdownDraft.title.trim()) {
      setNotice({ type: 'error', text: 'Isi Nama Agenda terlebih dahulu sebelum menampilkan countdown.' });
      return;
    }
    if (countdownDraft.enabled && !countdownDraft.startDate.trim() && !countdownDraft.endDate.trim()) {
      setNotice({ type: 'error', text: 'Pilih minimal Tanggal Awal atau Tanggal Akhir agenda.' });
      return;
    }
    await persistAgendaCountdown(
      countdownDraft,
      isCloudAdmin
        ? 'Countdown agenda tersimpan dan disinkronkan ke seluruh perangkat Walsan.'
        : 'Countdown agenda berhasil disimpan.'
    );
  }

  async function handleToggleCountdownVisibility() {
    const nextEnabled = !countdownDraft.enabled;
    if (nextEnabled) {
      if (!countdownDraft.title.trim()) {
        setNotice({ type: 'error', text: 'Isi Nama Agenda terlebih dahulu sebelum menampilkan countdown.' });
        return;
      }
      if (!countdownDraft.startDate.trim() && !countdownDraft.endDate.trim()) {
        setNotice({ type: 'error', text: 'Pilih minimal Tanggal Awal atau Tanggal Akhir agenda.' });
        return;
      }
    }
    const prevCountdown = countdownDraft;
    const nextDraft: AgendaCountdownConfig = { ...countdownDraft, enabled: nextEnabled };
    setCountdownDraft(nextDraft);

    const ok = await persistAgendaCountdown(
      nextDraft,
      nextEnabled
        ? 'Countdown agenda sekarang DITAMPILKAN di halaman Cek Walsan.'
        : 'Countdown agenda sekarang DISEMBUNYIKAN dari halaman Cek Walsan.'
    );
    if (!ok) {
      setCountdownDraft(prevCountdown);
    }
  }

  async function handleToggleLook() {
    if (togglingLook) return;
    const nextShow = !(config.showWalsanBoardingPass !== false);
    const optimisticConfig: AppConfig = {
      ...config,
      showWalsanBoardingPass: nextShow,
    };
    onConfigUpdated(optimisticConfig);
    setTogglingLook(true);
    setNotice(null);

    try {
      const res = await fetch('/api/admin/config', {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ showWalsanBoardingPass: nextShow }),
      });

      if (res.status === 401) {
        onLogout();
        return;
      }

      const data = (await res.json()) as { config?: AppConfig; error?: string };
      if (!res.ok || !data.config) {
        onConfigUpdated(config);
        setNotice({
          type: 'error',
          text: data.error || 'Gagal memperbarui pengaturan Look.',
        });
        return;
      }

      if (isCloudAdmin) {
        await saveCloudAppConfig(data.config);
        await saveCloudSyncHeartbeat('look_toggle', stats?.totalStudents ?? students.length);
      }

      onConfigUpdated(data.config);
      setNotice({
        type: 'success',
        text: nextShow
          ? 'Look Aktif: Pratinjau Boarding Pass HER Kelas kini ditampilkan pada hasil Cek SPP Wali Santri.'
          : 'Look Nonaktif: Pratinjau Boarding Pass HER Kelas disembunyikan dari hasil Cek SPP Wali Santri.',
      });
    } catch {
      onConfigUpdated(config);
      setNotice({
        type: 'error',
        text: 'Kesalahan jaringan saat memperbarui pengaturan Look.',
      });
    } finally {
      setTogglingLook(false);
    }
  }

  async function handleTestTelegram() {
    setTestingAlert(true);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/monitoring/test', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as {
        telegramSent?: boolean;
        telegramConfigured?: boolean;
      };
      if (data.telegramSent) {
        setNotice({ type: 'success', text: 'Notifikasi uji coba berhasil dikirim ke Telegram.' });
      } else if (!data.telegramConfigured) {
        setNotice({
          type: 'error',
          text: 'TELEGRAM_WEBHOOK_URL belum dikonfigurasi di environment server.',
        });
      } else {
        setNotice({ type: 'error', text: 'Pengiriman alert Telegram gagal. Periksa URL webhook.' });
      }
    } catch {
      setNotice({ type: 'error', text: 'Gagal menguji webhook Telegram.' });
    } finally {
      setTestingAlert(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setSavingPassword(true);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ currentPasscode, newPasscode }),
      });
      const data = (await res.json()) as { updated?: boolean; error?: string };
      if (!res.ok) {
        setNotice({ type: 'error', text: data.error || 'Gagal mengganti password.' });
        return;
      }
      setCurrentPasscode('');
      setNewPasscode('');
      setNotice({ type: 'success', text: 'Password admin berhasil diperbarui.' });
    } catch {
      setNotice({ type: 'error', text: 'Gagal memproses perubahan password.' });
    } finally {
      setSavingPassword(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(students.length / PAGE_SIZE));
  const paginatedStudents = students.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      {/* Header & Admin Sub-Navigation */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center dark:border-slate-800">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
            Panel Manajemen Admin
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Kelola pembayaran SPP bulanan (Jan–Jun), HER Semester & boarding pass, Portal Santri, antarmuka Walsan, dan pemantauan sistem.
          </p>
        </div>

        <div className="flex flex-wrap items-start gap-2">
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => void handleSyncCache()}
              disabled={syncing}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-teal-600 hover:text-teal-700 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Menyinkronkan...' : 'Sync Data'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleToggleLook()}
              disabled={togglingLook}
              title="Tampilkan / Sembunyikan Pratinjau Boarding Pass HER Kelas pada hasil Cek SPP Wali Santri"
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
                config.showWalsanBoardingPass !== false
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
            >
              <Plane className="h-3.5 w-3.5" />
              <span>
                Look: {config.showWalsanBoardingPass !== false ? 'Aktif (Tampil)' : 'Nonaktif (Sembunyikan)'}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-100"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Keluar Admin</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="mt-5 flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setActiveTab('students')}
          className={`inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
            activeTab === 'students'
              ? 'border-teal-700 text-teal-700 dark:border-teal-400 dark:text-teal-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <Database className="h-4 w-4" />
          <span>Data & Input SPP (Jan–Jun)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('her')}
          className={`inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
            activeTab === 'her'
              ? 'border-teal-700 text-teal-700 dark:border-teal-400 dark:text-teal-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <Plane className="h-4 w-4" />
          <span>HER Semester</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('portal')}
          className={`inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
            activeTab === 'portal'
              ? 'border-teal-700 text-teal-700 dark:border-teal-400 dark:text-teal-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <BookOpen className="h-4 w-4" />
          <span>Portal Santri</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('appearance')}
          className={`inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
            activeTab === 'appearance'
              ? 'border-teal-700 text-teal-700 dark:border-teal-400 dark:text-teal-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <LayoutGrid className="h-4 w-4" />
          <span>Kustomisasi Tampilan</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('monitoring')}
          className={`inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
            activeTab === 'monitoring'
              ? 'border-teal-700 text-teal-700 dark:border-teal-400 dark:text-teal-400'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          <Activity className="h-4 w-4" />
          <span>Monitoring & Keamanan</span>
        </button>
      </div>

      {/* Cloud Sync Online Status Bar */}
      <div
        className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
          isCloudAdmin
            ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
            : 'border-amber-200 bg-amber-50/70 text-amber-900'
        }`}
      >
        <div className="flex items-center gap-2.5">
          {isCloudAdmin ? (
            <Cloud className="h-4 w-4 shrink-0 text-emerald-700" />
          ) : (
            <CloudOff className="h-4 w-4 shrink-0 text-amber-700" />
          )}
          <div>
            {isCloudAdmin ? (
              <p className="font-medium">
                Cloud Sync Online Aktif ({user?.email}) — Perubahan Admin otomatis disinkronkan ke seluruh perangkat secara real-time.
              </p>
            ) : (
              <p className="font-medium">
                Hubungkan akun Google Admin untuk mengaktifkan sinkronisasi online otomatis ke semua perangkat.
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isCloudAdmin ? (
            <button
              type="button"
              onClick={() => void handleDisconnectCloud()}
              disabled={cloudBusy}
              className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60"
            >
              {cloudBusy ? 'Memproses...' : 'Putuskan Cloud Sync'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleConnectCloud()}
              disabled={cloudBusy || checkingAdmin}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
            >
              <Cloud className="h-3.5 w-3.5" />
              <span>
                {cloudBusy || checkingAdmin
                  ? 'Menghubungkan...'
                  : 'Aktifkan Cloud Sync (Google)'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Notification Banner */}
      {notice && (
        <div
          role="status"
          className={`mt-4 flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-medium ${
            notice.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Tutup notifikasi"
            className="rounded p-0.5 hover:bg-black/5"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* TAB 1: STUDENTS & SPP INPUT */}
      {activeTab === 'students' && (
        <section className="mt-6 space-y-5">
          {/* Flat KPI Strip */}
          {stats && (
            <div className="grid grid-cols-2 divide-x divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-4 sm:divide-y-0">
              <div className="p-4">
                <p className="text-xs text-slate-500">Total Data Santri</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                  {stats.totalStudents}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-slate-500">Lunas Jan–Jun</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-emerald-700">
                  {stats.lunasCount}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-slate-500">Program Yatim / Lillah</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-teal-700">
                  {stats.beasiswaCount}
                </p>
              </div>
              <div className="p-4">
                <p className="text-xs text-slate-500">Belum Lengkap (Jan–Jun)</p>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-amber-700">
                  {stats.nunggakCount}
                </p>
              </div>
            </div>
          )}

          {/* Filter Toolbar */}
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama santri, nomor BSI, atau kelas..."
                className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>

            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              aria-label="Filter Kelas"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-teal-700 focus:outline-none"
            >
              <option value="all">Semua Kelas</option>
              {classes.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>

            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              aria-label="Filter Status"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-teal-700 focus:outline-none"
            >
              <option value="all">Semua Status</option>
              <option value="lunas">Lunas (Jan–Jun)</option>
              <option value="nunggak">Belum Lengkap</option>
              <option value="beasiswa">Yatim / Lillah</option>
            </select>

            <button
              type="button"
              onClick={handleExportStudentsJson}
              disabled={loadingStudents || students.length === 0}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-teal-700 bg-white px-3.5 py-2 text-xs font-semibold text-teal-800 whitespace-nowrap transition hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Ekspor JSON Siswa</span>
            </button>

            <button
              type="button"
              onClick={() => void handleDownloadDisplayedHerPdf()}
              disabled={loadingStudents || Boolean(herPdfProgress)}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap transition hover:bg-emerald-800 disabled:opacity-60"
            >
              <Plane className="h-3.5 w-3.5" />
              <span>
                {herPdfProgress
                  ? `HER pdf (${herPdfProgress.done}/${herPdfProgress.total})`
                  : 'HER pdf'}
              </span>
            </button>
          </div>

          {/* Student Table (Minimized by Default) */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">
                  Tabel Santri &amp; BSI ({students.length} santri)
                </h3>
                <p className="text-[11px] text-slate-500">
                  {showStudentTable
                    ? 'Klik sel bulan atau Edit SPP untuk memperbarui status pembayaran Jan–Jun.'
                    : 'Tampilan tabel diminimalkan secara default. Klik Tampilkan Tabel untuk melihat daftar santri.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowStudentTable((prev) => !prev)}
                aria-expanded={showStudentTable}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 transition hover:border-teal-600 hover:text-teal-700"
              >
                {showStudentTable ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" />
                    <span>Minimize</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" />
                    <span>Tampilkan Tabel</span>
                  </>
                )}
              </button>
            </div>

            {showStudentTable && (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <th className="px-4 py-3 font-semibold">Santri & BSI</th>
                        {SPP_TARGET_MONTHS.map((m) => (
                          <th key={m} className="px-2.5 py-3 text-center font-semibold">
                            {m}
                          </th>
                        ))}
                        <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {loadingStudents ? (
                        <tr>
                          <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                            Memuat data santri...
                          </td>
                        </tr>
                      ) : paginatedStudents.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                            Tidak ada santri yang sesuai dengan filter pencarian.
                          </td>
                        </tr>
                      ) : (
                        paginatedStudents.map((student) => (
                          <tr key={student.bsi} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3">
                              <div className="font-semibold text-slate-900">{student.nama}</div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                                <span>{student.kelas}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">{student.bsi}</span>
                              </div>
                            </td>
                            {SPP_TARGET_MONTHS.map((m) => {
                              const val = student.payments[m];
                              const ok = isSettled(val);
                              return (
                                <td key={m} className="px-2 py-3 text-center">
                                  <button
                                    type="button"
                                    onClick={() => openPaymentEditor(student)}
                                    title={ok ? val : `Input ${m}`}
                                    className={`inline-flex items-center justify-center rounded-md border px-2 py-1 font-mono text-[11px] tabular-nums transition ${
                                      ok
                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-400'
                                        : 'border-slate-200 bg-white text-slate-400 hover:border-teal-600 hover:text-teal-700'
                                    }`}
                                  >
                                    {ok ? <Check className="h-3.5 w-3.5" /> : '-'}
                                  </button>
                                </td>
                              );
                            })}
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => openPaymentEditor(student)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-teal-600 hover:text-teal-700"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                <span>Edit SPP</span>
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Footer */}
                {students.length > PAGE_SIZE && (
                  <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
                    <span>
                      Menampilkan {(page - 1) * PAGE_SIZE + 1}–
                      {Math.min(page * PAGE_SIZE, students.length)} dari {students.length} santri
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium disabled:opacity-40"
                      >
                        Sebelumnya
                      </button>
                      <span className="font-mono tabular-nums">
                        {page}/{totalPages}
                      </span>
                      <button
                        type="button"
                        disabled={page >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium disabled:opacity-40"
                      >
                        Berikutnya
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      )}

      {/* TAB 2: HER SEMESTER MANAGEMENT & REPORTS */}
      {activeTab === 'her' && (
        <HerSemesterTab
          token={token}
          refreshSignal={herRefreshSignal}
          cloudSyncVersion={cloudSyncVersion}
          passSettings={herPassSettings}
          onPassSettingsChange={onHerPassSettingsChange}
          onStudentUpdated={(updatedStudent, updatedStats) => {
            setStudents((prev) =>
              prev.map((item) => (item.bsi === updatedStudent.bsi ? updatedStudent : item))
            );
            if (updatedStats) setStats(updatedStats);
          }}
          onNotice={(nextNotice) => setNotice(nextNotice)}
          onAuthExpired={onLogout}
        />
      )}

      {/* TAB 3: PORTAL SANTRI MANAGEMENT */}
      {activeTab === 'portal' && (
        <AdminPortalTab
          token={token}
          students={students}
          config={config}
          isCloudAdmin={isCloudAdmin}
          onConfigUpdated={onConfigUpdated}
          onNotice={(nextNotice) => setNotice(nextNotice)}
          onAuthExpired={onLogout}
        />
      )}

      {/* TAB 4: UI CUSTOMIZATION */}
      {activeTab === 'appearance' && (
        <section className="mt-6 space-y-6">
          {/* Countdown Hitung Mundur Agenda */}
          <form
            onSubmit={handleSaveAgendaCountdown}
            className="rounded-xl border border-slate-200 bg-white p-6"
          >
            <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                  <CalendarClock className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Countdown Hitung Mundur Agenda (Halaman Cek Walsan)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Kelola hitung mundur agenda penting beserta tautan surat edaran opsional yang tampil di halaman pencarian Wali Santri.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleToggleCountdownVisibility()}
                disabled={savingCountdown}
                className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap transition disabled:opacity-60 ${
                  countdownDraft.enabled
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {countdownDraft.enabled ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" />
                )}
                <span>
                  {countdownDraft.enabled ? 'Tampil di Cek Walsan' : 'Disembunyikan'}
                </span>
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  Nama Agenda
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={countdownDraft.title}
                  onChange={(e) =>
                    setCountdownDraft((prev) => ({ ...prev, title: e.target.value }))
                  }
                  placeholder="Contoh: Penilaian Akhir Semester Genap 2027"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Tanggal Awal
                </label>
                <input
                  type="date"
                  value={countdownDraft.startDate}
                  onChange={(e) =>
                    setCountdownDraft((prev) => ({ ...prev, startDate: e.target.value }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Tanggal Akhir
                </label>
                <input
                  type="date"
                  value={countdownDraft.endDate}
                  onChange={(e) =>
                    setCountdownDraft((prev) => ({ ...prev, endDate: e.target.value }))
                  }
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  Tautan / Link Surat Edaran <span className="font-normal text-slate-400">(opsional — tampil bila diisi)</span>
                </label>
                <input
                  type="url"
                  value={countdownDraft.circularUrl}
                  onChange={(e) =>
                    setCountdownDraft((prev) => ({ ...prev, circularUrl: e.target.value }))
                  }
                  placeholder="https://drive.google.com/..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
            </div>

            {countdownDraft.title.trim() && (countdownDraft.startDate || countdownDraft.endDate) && (
              <div className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Pratinjau Kartu Countdown
                </p>
                <AgendaCountdownCard countdown={{ ...countdownDraft, enabled: true }} />
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <p className="text-xs text-slate-500">
                Jika tanggal mulai belum tiba, countdown menghitung mundur ke tanggal awal; saat berlangsung menghitung mundur ke tanggal akhir.
              </p>
              <button
                type="submit"
                disabled={savingCountdown}
                className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{savingCountdown ? 'Menyimpan...' : 'Simpan Countdown Agenda'}</span>
              </button>
            </div>
          </form>

          <form onSubmit={handleSaveConfig} className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Brand Identity & Text */}
              <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="text-sm font-semibold text-slate-900">Identitas & Deskripsi</h2>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Nama Aplikasi (Judul Utama)
                  </label>
                  <input
                    type="text"
                    value={draftConfig.appName}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({ ...prev, appName: e.target.value }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Subjudul / Organisasi
                  </label>
                  <input
                    type="text"
                    value={draftConfig.subtitle}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({ ...prev, subtitle: e.target.value }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Deskripsi Halaman Pencarian Walsan
                  </label>
                  <textarea
                    rows={3}
                    value={draftConfig.description}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({ ...prev, description: e.target.value }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Placeholder Pencarian
                    </label>
                    <input
                      type="text"
                      value={draftConfig.searchPlaceholder}
                      onChange={(e) =>
                        setDraftConfig((prev) => ({ ...prev, searchPlaceholder: e.target.value }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Nomor WhatsApp Staf Adm (08... / 628...)
                    </label>
                    <input
                      type="text"
                      value={draftConfig.contactWhatsapp}
                      onChange={(e) =>
                        setDraftConfig((prev) => ({ ...prev, contactWhatsapp: e.target.value }))
                      }
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Logo & Button Layout */}
              <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
                <h2 className="text-sm font-semibold text-slate-900">Logo & Tata Letak Tombol</h2>

                <div className="flex items-center gap-4">
                  <BrandMark
                    logoUrl={draftConfig.logoUrl}
                    appName={draftConfig.appName}
                    size="lg"
                  />
                  <div className="flex-1 space-y-2">
                    <label className="block text-xs font-medium text-slate-700">
                      URL Logo atau Unggah Gambar (PNG/JPG/WebP)
                    </label>
                    <input
                      type="text"
                      value={draftConfig.logoUrl}
                      onChange={(e) =>
                        setDraftConfig((prev) => ({ ...prev, logoUrl: e.target.value }))
                      }
                      placeholder="/icon.svg atau https://..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
                        <Upload className="h-3.5 w-3.5" />
                        <span>Unggah File</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleLogoFileUpload}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftConfig((prev) => ({ ...prev, logoUrl: '/icon.svg' }))
                        }
                        className="text-xs text-slate-500 hover:text-slate-800"
                      >
                        Reset Default
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-slate-700">
                    Tata Letak Tombol Aksi di Halaman Walsan
                  </span>
                  <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {(
                      [
                        {
                          value: 'centered-row',
                          title: 'Baris Terpusat',
                          desc: 'Tombol sejajar rapi di bawah kolom cari',
                        },
                        {
                          value: 'grid-cards',
                          title: 'Kartu Grid',
                          desc: 'Kartu 2 kolom dengan deskripsi lengkap',
                        },
                        {
                          value: 'minimal',
                          title: 'Minimalis',
                          desc: 'Tautan teks ringkas gaya mesin pencari',
                        },
                      ] as const
                    ).map((opt) => (
                      <label
                        key={opt.value}
                        className={`cursor-pointer rounded-xl border p-3 transition ${
                          draftConfig.buttonLayout === opt.value
                            ? 'border-teal-700 bg-teal-50/50'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <input
                          type="radio"
                          name="buttonLayout"
                          value={opt.value}
                          checked={draftConfig.buttonLayout === opt.value}
                          onChange={() =>
                            setDraftConfig((prev) => ({
                              ...prev,
                              buttonLayout: opt.value as ButtonLayoutMode,
                            }))
                          }
                          className="sr-only"
                        />
                        <div className="text-xs font-semibold text-slate-900">{opt.title}</div>
                        <div className="mt-1 text-[11px] leading-snug text-slate-500">
                          {opt.desc}
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Actions Editor */}
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Tombol Aksi Cepat Halaman Utama
                  </h2>
                  <p className="text-xs text-slate-500">
                    Atur tombol bantuan/tautan di bawah kolom pencarian BSI (maksimal 6 tombol).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddQuickAction}
                  disabled={draftConfig.quickActions.length >= 6}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-teal-600 hover:text-teal-700 disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tambah Tombol</span>
                </button>
              </div>

              <div className="mt-4 space-y-3">
                {draftConfig.quickActions.map((qa) => (
                  <div
                    key={qa.id}
                    className="grid grid-cols-1 gap-2.5 rounded-lg border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-12 sm:items-center"
                  >
                    <input
                      type="text"
                      value={qa.label}
                      onChange={(e) => handleUpdateQuickAction(qa.id, 'label', e.target.value)}
                      placeholder="Label tombol"
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 sm:col-span-3"
                    />
                    <input
                      type="text"
                      value={qa.description}
                      onChange={(e) =>
                        handleUpdateQuickAction(qa.id, 'description', e.target.value)
                      }
                      placeholder="Deskripsi singkat"
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 sm:col-span-4"
                    />
                    <input
                      type="text"
                      value={qa.url}
                      onChange={(e) => handleUpdateQuickAction(qa.id, 'url', e.target.value)}
                      placeholder="https://..."
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 sm:col-span-4"
                    />
                    <div className="flex justify-end sm:col-span-1">
                      <button
                        type="button"
                        onClick={() => handleRemoveQuickAction(qa.id)}
                        aria-label="Hapus tombol"
                        className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 flex justify-end border-t border-slate-100 pt-4">
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>{savingConfig ? 'Menyimpan...' : 'Simpan Kustomisasi'}</span>
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* TAB 3: MONITORING & SECURITY */}
      {activeTab === 'monitoring' && (
        <section className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Monitoring Status */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-sm font-semibold text-slate-900">
              Lapisan Cache, Sheets & Alerting
            </h2>

            {monitoring ? (
              <dl className="divide-y divide-slate-100 text-xs">
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500">Sumber Data Aktif</dt>
                  <dd className="font-mono font-semibold text-slate-900">
                    {monitoring.sheetsConfigured
                      ? 'Google Sheets API v4 (Real-Time)'
                      : 'Dataset CSV Lokal + Cache JSON'}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500">TTL In-Memory Cache</dt>
                  <dd className="font-mono tabular-nums text-slate-900">
                    {monitoring.cacheTtlSeconds} detik
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500">Sinkronisasi Terakhir</dt>
                  <dd className="font-mono tabular-nums text-slate-900">
                    {monitoring.lastSyncedAt
                      ? new Date(monitoring.lastSyncedAt).toLocaleString('id-ID')
                      : '-'}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500">Sentry Error Tracking</dt>
                  <dd className="font-medium text-slate-900">
                    {monitoring.sentryConfigured ? 'Aktif (DSN Terpasang)' : 'Belum dikonfigurasi'}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-slate-500">Telegram Webhook Alert</dt>
                  <dd className="font-medium text-slate-900">
                    {monitoring.telegramConfigured ? 'Aktif (Siap Kirim)' : 'Belum dikonfigurasi'}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="text-xs text-slate-500">Memuat informasi sistem...</p>
            )}

            <div className="pt-2">
              <button
                type="button"
                onClick={() => void handleTestTelegram()}
                disabled={testingAlert}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:border-teal-600 hover:text-teal-700 disabled:opacity-60"
              >
                <Bell className="h-3.5 w-3.5" />
                <span>{testingAlert ? 'Mengirim...' : 'Uji Notifikasi Telegram'}</span>
              </button>
            </div>
          </div>

          {/* Change Admin Password */}
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-teal-700" />
              <h2 className="text-sm font-semibold text-slate-900">Ubah Password Admin</h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Password default awal adalah <span className="font-mono font-semibold text-slate-700">2011</span> dan dapat diubah kapan saja di sini (disimpan sebagai hash scrypt di server). Jika menggunakan environment variable ADMIN_PASSWORD_HASH, ubah melalui konfigurasi Secrets.
            </p>

            <form onSubmit={handleChangePassword} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Password Saat Ini
                </label>
                <input
                  type="password"
                  value={currentPasscode}
                  onChange={(e) => setCurrentPasscode(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Password Baru (minimal 4 karakter)
                </label>
                <input
                  type="password"
                  value={newPasscode}
                  onChange={(e) => setNewPasscode(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={savingPassword}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-60"
              >
                {savingPassword ? 'Memperbarui...' : 'Perbarui Password'}
              </button>
            </form>
          </div>
        </section>
      )}

      {/* Payment Editor Modal */}
      {editingStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="animate-fade-up w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <p className="font-mono text-xs text-teal-700 tabular-nums">
                  {editingStudent.kelas} · BSI {editingStudent.bsi}
                </p>
                <h2 className="mt-1 text-lg font-semibold text-slate-900">
                  {editingStudent.nama}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                aria-label="Tutup editor SPP"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSavePayments} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {SPP_TARGET_MONTHS.map((month) => {
                  const val = paymentDraft[month];
                  const settled = isSettled(val);

                  return (
                    <div
                      key={month}
                      className="rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                    >
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-slate-800">{month}</label>
                        {settled && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
                      </div>
                      <input
                        type="text"
                        value={val}
                        onChange={(e) =>
                          setPaymentDraft((prev) => ({ ...prev, [month]: e.target.value }))
                        }
                        placeholder="Kosong = belum lunas"
                        className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                      />
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setPaymentDraft((prev) => ({
                              ...prev,
                              [month]: todaySheetFormat(),
                            }))
                          }
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:border-teal-600 hover:text-teal-700"
                        >
                          Hari Ini
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPaymentDraft((prev) => ({ ...prev, [month]: 'LILLAH' }))
                          }
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:border-teal-600 hover:text-teal-700"
                        >
                          LILLAH
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentDraft((prev) => ({ ...prev, [month]: '' }))}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-500 hover:border-rose-300 hover:text-rose-700"
                        >
                          Reset
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingPayment}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{savingPayment ? 'Menyimpan...' : 'Simpan Pembayaran'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </main>
  );
}
