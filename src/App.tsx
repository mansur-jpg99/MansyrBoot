import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Menu, RefreshCw } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { Sidebar } from './components/Sidebar';
import { auth, authFetch, initFirebaseClient, logOut } from './lib/firebase';
import {
  getBotConfig,
  getOrInitAdminProfile,
  listBotFeatures,
  listMessages,
  listWhatsAppConnections,
} from './services/firestoreService';
import type {
  AdminProfile,
  BotConfig,
  BotFeature,
  MessageLog,
  NavSection,
  WhatsAppConnection,
  WhatsAppGatewayStatus,
} from './types/bot';
import { BotConfigView } from './views/BotConfigView';
import { ConnectionsView } from './views/ConnectionsView';
import { DashboardView } from './views/DashboardView';
import { FeaturesView } from './views/FeaturesView';
import { MessagesView } from './views/MessagesView';
import { SettingsView } from './views/SettingsView';
import { StatsView } from './views/StatsView';

const SECTION_META: Record<NavSection, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard Gateway',
    subtitle: 'Ringkasan status bot, koneksi WhatsApp Cloud API, dan statistik pesan.',
  },
  connections: {
    title: 'Koneksi WhatsApp',
    subtitle: 'Kelola nomor WhatsApp Business resmi melalui Meta Cloud API.',
  },
  config: {
    title: 'Config Bot',
    subtitle: 'Atur identitas bot, prefix perintah, kontak owner, dan pesan otomatis.',
  },
  features: {
    title: 'Kelola Fitur',
    subtitle: 'Aktifkan atau nonaktifkan perintah bot serta izin akses private dan grup.',
  },
  messages: {
    title: 'Riwayat Pesan',
    subtitle: 'Pantau pesan masuk dari webhook Meta dan balasan otomatis bot.',
  },
  statistics: {
    title: 'Statistik Bot',
    subtitle: 'Analisis grafik penggunaan harian dan aktivitas pengguna.',
  },
  settings: {
    title: 'Pengaturan',
    subtitle: 'Profil administrator, keamanan akun, dan konfigurasi webhook sistem.',
  },
  auth: {
    title: 'Login Admin',
    subtitle: 'Status autentikasi dan perlindungan akses halaman panel admin.',
  },
};

function AdminShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);

  const [loadingData, setLoadingData] = useState(true);
  const [botConfig, setBotConfig] = useState<BotConfig | null>(null);
  const [connections, setConnections] = useState<WhatsAppConnection[]>([]);
  const [features, setFeatures] = useState<BotFeature[]>([]);
  const [messages, setMessages] = useState<MessageLog[]>([]);
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [gatewayStatus, setGatewayStatus] = useState<WhatsAppGatewayStatus | null>(null);

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const notify = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  useEffect(() => {
    let active = true;
    let unsub: (() => void) | undefined;

    void initFirebaseClient().then(() => {
      if (!active) return;
      if (!auth) {
        setAuthReady(true);
        return;
      }
      unsub = onAuthStateChanged(auth, (nextUser) => {
        setUser(nextUser);
        if (nextUser) {
          setActiveSection('dashboard');
        }
        setAuthReady(true);
      });
    });

    return () => {
      active = false;
      unsub?.();
    };
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    if (!user) return;
    setLoadingData(true);
    try {
      const statusRes = await authFetch('/api/whatsapp/status');
      if (statusRes.ok) {
        const statusJson = (await statusRes.json()) as WhatsAppGatewayStatus;
        setGatewayStatus(statusJson);
      }

      const [cfg, conns, feats, msgs, prof] = await Promise.all([
        getBotConfig(),
        listWhatsAppConnections(),
        listBotFeatures(),
        listMessages(120),
        getOrInitAdminProfile(user.uid, user.email || '', user.displayName || 'Administrator'),
      ]);

      setBotConfig(cfg);
      setConnections(conns);
      setFeatures(feats);
      setMessages(msgs);
      setProfile(prof);

      // Sinkronkan konfigurasi terbaru ke runtime webhook server
      if (cfg) {
        await authFetch('/api/bot/sync-runtime', {
          method: 'POST',
          body: JSON.stringify({
            botName: cfg.botName,
            prefix: cfg.prefix,
            ownerPhone: cfg.ownerPhone,
            autoReplyEnabled: cfg.autoReplyEnabled,
            welcomeMessage: cfg.welcomeMessage,
            unknownCommandMessage: cfg.unknownCommandMessage,
            maintenanceMode: cfg.maintenanceMode,
            features: feats.map((f) => ({
              command: f.command,
              enabled: f.enabled,
              accessScope: f.accessScope,
              responseTemplate: f.responseTemplate,
            })),
          }),
        }).catch(() => undefined);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memuat data panel.', 'error');
    } finally {
      setLoadingData(false);
    }
  }, [user, notify]);

  useEffect(() => {
    if (authReady && user) {
      void loadWorkspaceData();
    }
  }, [authReady, user, loadWorkspaceData]);

  const handleLogout = async () => {
    await logOut();
    setBotConfig(null);
    setConnections([]);
    setFeatures([]);
    setMessages([]);
    setProfile(null);
    setGatewayStatus(null);
    setActiveSection('dashboard');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#09090B] flex items-center justify-center p-6">
        <div className="text-sm text-zinc-400">Memeriksa sesi administrator...</div>
      </div>
    );
  }

  if (!user) {
    return <LoginView onLoginSuccess={() => setActiveSection('dashboard')} />;
  }

  const meta = SECTION_META[activeSection];

  return (
    <div className="min-h-screen bg-[#FAFAFB] text-zinc-950 flex">
      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        adminEmail={user.email || 'Admin'}
        onLogout={handleLogout}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-8 bg-white border-b border-zinc-200 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 rounded-lg border border-zinc-200 text-zinc-700 hover:bg-zinc-50"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950 truncate">
                <span className="text-zinc-400 font-normal hidden sm:inline">MANSYR BOT</span>
                <span className="text-zinc-300 hidden sm:inline" aria-hidden="true">/</span>
                <span className="truncate">{meta.title}</span>
              </div>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs text-zinc-600 whitespace-nowrap shrink-0">
            <span>Gateway Meta:</span>
            <span
              className={`font-medium ${
                gatewayStatus?.connectionState === 'connected'
                  ? 'text-emerald-700'
                  : gatewayStatus?.connectionState === 'disconnected'
                    ? 'text-red-700'
                    : 'text-amber-700'
              }`}
            >
              {gatewayStatus?.connectionState === 'connected'
                ? gatewayStatus.displayPhoneNumber
                  ? `Terhubung (${gatewayStatus.displayPhoneNumber})`
                  : 'Terhubung'
                : gatewayStatus?.connectionState === 'disconnected'
                  ? 'Tidak Terhubung'
                  : 'Konfigurasi Belum Lengkap'}
            </span>
          </div>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => void loadWorkspaceData()}
              disabled={loadingData}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-zinc-950 hover:bg-zinc-800 disabled:opacity-60 text-white text-xs font-medium transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
              <span>Segarkan Data</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1280px] w-full mx-auto space-y-6">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">{meta.title}</h1>
            <p className="text-sm text-zinc-600">{meta.subtitle}</p>
          </div>

          {toast && (
            <div
              role="status"
              className={`p-3.5 rounded-xl border text-sm ${
                toast.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-violet-50 border-violet-200 text-violet-900'
              }`}
            >
              {toast.message}
            </div>
          )}

          {activeSection === 'dashboard' && (
            <DashboardView
              botConfig={botConfig}
              connections={connections}
              features={features}
              messages={messages}
              gatewayStatus={gatewayStatus}
              loadingData={loadingData}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === 'connections' && (
            <ConnectionsView
              uid={user.uid}
              connections={connections}
              gatewayStatus={gatewayStatus}
              onRefresh={loadWorkspaceData}
              onNotify={notify}
            />
          )}

          {activeSection === 'config' && (
            <BotConfigView
              uid={user.uid}
              botConfig={botConfig}
              features={features}
              onRefresh={loadWorkspaceData}
              onNotify={notify}
            />
          )}

          {activeSection === 'features' && (
            <FeaturesView
              uid={user.uid}
              botConfig={botConfig}
              features={features}
              onRefresh={loadWorkspaceData}
              onNotify={notify}
            />
          )}

          {activeSection === 'messages' && (
            <MessagesView
              uid={user.uid}
              messages={messages}
              connections={connections}
              gatewayStatus={gatewayStatus}
              onRefresh={loadWorkspaceData}
              onNotify={notify}
            />
          )}

          {activeSection === 'statistics' && (
            <StatsView messages={messages} features={features} />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              uid={user.uid}
              profile={profile}
              gatewayStatus={gatewayStatus}
              onRefresh={loadWorkspaceData}
              onNotify={notify}
            />
          )}

          {activeSection === 'auth' && (
            <LoginView
              isAuthenticated
              currentEmail={user.email}
              emailVerified={user.emailVerified}
              onLogout={handleLogout}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AdminShell />
    </ErrorBoundary>
  );
}
