import {
  Activity,
  ArrowUpRight,
  Blocks,
  CheckCircle2,
  Link2,
  MessageSquare,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import type {
  BotConfig,
  BotFeature,
  MessageLog,
  NavSection,
  WhatsAppConnection,
  WhatsAppGatewayStatus,
} from '../types/bot';

interface DashboardViewProps {
  botConfig: BotConfig | null;
  connections: WhatsAppConnection[];
  features: BotFeature[];
  messages: MessageLog[];
  gatewayStatus: WhatsAppGatewayStatus | null;
  loadingData: boolean;
  onNavigate: (section: NavSection) => void;
}

export function DashboardView({
  botConfig,
  connections,
  features,
  messages,
  gatewayStatus,
  loadingData,
  onNavigate,
}: DashboardViewProps) {
  const connectedCount = connections.filter((c) => c.status === 'connected').length;
  const activeFeaturesCount = features.filter((f) => f.enabled).length;

  const botOnlineState = (() => {
    if (botConfig?.maintenanceMode) {
      return {
        label: 'Mode Maintenance',
        tone: 'amber' as const,
        detail: 'Balasan otomatis dijeda sementara',
      };
    }
    if (gatewayStatus?.connectionState === 'connected') {
      const phoneLabel = gatewayStatus.displayPhoneNumber
        ? `${gatewayStatus.displayPhoneNumber}${gatewayStatus.verifiedName ? ` · ${gatewayStatus.verifiedName}` : ''}`
        : 'Terhubung ke Meta Cloud API';
      return {
        label: 'Terhubung',
        tone: 'green' as const,
        detail: phoneLabel,
      };
    }
    if (gatewayStatus?.connectionState === 'disconnected') {
      return {
        label: 'Tidak Terhubung',
        tone: 'neutral' as const,
        detail: 'Konfigurasi tersimpan — jalankan Tes Koneksi di menu Koneksi WhatsApp',
      };
    }
    return {
      label: 'Konfigurasi Belum Lengkap',
      tone: 'amber' as const,
      detail: 'Lengkapi token & ID Meta di menu Koneksi WhatsApp',
    };
  })();

  // Hitung distribusi aktivitas 7 hari terakhir dari riwayat pesan nyata
  const last7Days = Array.from({ length: 7 }, (_, idx) => {
    const date = new Date();
    date.setDate(date.getDate() - (6 - idx));
    const key = date.toISOString().slice(0, 10);
    const label = date.toLocaleDateString('id-ID', { weekday: 'short' });
    const count = messages.filter((m) => {
      const ts = m.createdAt?.toDate ? m.createdAt.toDate() : null;
      return ts ? ts.toISOString().slice(0, 10) === key : false;
    }).length;
    return { key, label, count };
  });

  const maxDaily = Math.max(1, ...last7Days.map((d) => d.count));

  if (loadingData) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-zinc-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-72 bg-white border border-zinc-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500">Status Bot</span>
            {botOnlineState.tone === 'green' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            ) : botOnlineState.tone === 'amber' ? (
              <ShieldAlert className="w-4 h-4 text-amber-600" />
            ) : (
              <WifiOff className="w-4 h-4 text-zinc-400" />
            )}
          </div>
          <div>
            <p className="text-xl font-semibold text-zinc-950">{botOnlineState.label}</p>
            <p className="text-xs text-zinc-500 mt-1">{botOnlineState.detail}</p>
          </div>
        </div>

        <div className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500">Total Koneksi WhatsApp</span>
            <Link2 className="w-4 h-4 text-violet-600" />
          </div>
          <div>
            <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-950">
              {connections.length > 0
                ? connections.length
                : gatewayStatus?.connectionState === 'connected'
                  ? 1
                  : 0}
            </p>
            <p className="text-xs text-zinc-500 mt-1 font-mono tabular-nums">
              {gatewayStatus?.connectionState === 'connected'
                ? `${Math.max(1, connectedCount)} aktif · Gateway Meta Terhubung`
                : `${connectedCount} aktif · ${Math.max(0, connections.length - connectedCount)} belum terhubung`}
            </p>
          </div>
        </div>

        <div className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500">Total Pesan</span>
            <MessageSquare className="w-4 h-4 text-violet-600" />
          </div>
          <div>
            <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-950">
              {messages.length}
            </p>
            <p className="text-xs text-zinc-500 mt-1 font-mono tabular-nums">
              {messages.filter((m) => m.direction === 'incoming').length} masuk ·{' '}
              {messages.filter((m) => m.replyStatus === 'replied' || m.direction === 'outgoing').length} balasan
            </p>
          </div>
        </div>

        <div className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500">Fitur Perintah Aktif</span>
            <Blocks className="w-4 h-4 text-violet-600" />
          </div>
          <div>
            <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-950">
              {activeFeaturesCount}
              <span className="text-sm font-normal text-zinc-400"> / {features.length}</span>
            </p>
            <p className="text-xs text-zinc-500 mt-1">
              Prefix aktif: <span className="font-mono text-zinc-900">{botConfig?.prefix || '.'}</span>
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        <div className="lg:col-span-2 bg-white border border-zinc-200 rounded-xl p-6 flex flex-col justify-between gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-zinc-950">Statistik Aktivitas 7 Hari Terakhir</h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Jumlah pesan masuk dan balasan bot yang tercatat pada database.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('statistics')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-700 hover:text-violet-800 whitespace-nowrap"
            >
              <span>Lihat Detail Statistik</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {messages.length === 0 ? (
            <div className="py-12 border border-dashed border-zinc-200 rounded-lg flex flex-col items-center justify-center text-center px-4">
              <Activity className="w-6 h-6 text-zinc-400 mb-2" />
              <p className="text-sm font-medium text-zinc-900">Belum ada lalu lintas pesan WhatsApp</p>
              <p className="text-xs text-zinc-500 mt-1 max-w-md">
                Grafik akan terisi otomatis setelah webhook Meta menerima pesan masuk atau Anda mengirim pesan uji.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('connections')}
                className="mt-4 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium transition-colors"
              >
                Hubungkan WhatsApp Cloud API
              </button>
            </div>
          ) : (
            <div className="pt-2">
              <div className="grid grid-cols-7 gap-3 items-end h-44">
                {last7Days.map((day) => {
                  const pct = Math.max(8, Math.round((day.count / maxDaily) * 100));
                  return (
                    <div key={day.key} className="flex flex-col items-center gap-2 h-full justify-end">
                      <span className="text-xs font-mono tabular-nums text-zinc-600">{day.count}</span>
                      <div className="w-full max-w-[40px] bg-zinc-100 rounded-t-md h-32 flex items-end overflow-hidden">
                        <div
                          className="w-full bg-violet-600 rounded-t-md transition-all"
                          style={{ height: `${day.count === 0 ? 4 : pct}%` }}
                        />
                      </div>
                      <span className="text-xs text-zinc-500">{day.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="bg-white border border-zinc-200 rounded-xl p-6 flex flex-col justify-between gap-5">
          <div>
            <h2 className="text-base font-semibold text-zinc-950">Kesiapan Sistem & API Meta</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Status nyata konfigurasi server backend sebelum bot menerima pesan langsung.
            </p>
          </div>

          <ul className="divide-y divide-zinc-100 text-sm">
            <li className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-zinc-700">Database Panel</span>
              <span className="text-xs font-medium text-emerald-700">Siap</span>
            </li>
            <li className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-zinc-700">Access Token Meta</span>
              <span
                className={`text-xs font-medium ${
                  gatewayStatus?.checks.hasAccessToken ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {gatewayStatus?.checks.hasAccessToken ? 'Tersedia' : 'Belum Diatur'}
              </span>
            </li>
            <li className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-zinc-700">Phone Number ID</span>
              <span
                className={`text-xs font-medium ${
                  gatewayStatus?.checks.hasPhoneNumberId ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {gatewayStatus?.checks.hasPhoneNumberId ? 'Tersedia' : 'Belum Diatur'}
              </span>
            </li>
            <li className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-zinc-700">Webhook Verify Token</span>
              <span
                className={`text-xs font-medium ${
                  gatewayStatus?.checks.hasVerifyToken ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {gatewayStatus?.checks.hasVerifyToken ? 'Tersedia' : 'Belum Diatur'}
              </span>
            </li>
            <li className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-zinc-700">Mirror Supabase (Opsional)</span>
              <span
                className={`text-xs font-medium ${
                  gatewayStatus?.checks.hasSupabase ? 'text-emerald-700' : 'text-zinc-500'
                }`}
              >
                {gatewayStatus?.checks.hasSupabase ? 'Aktif' : 'Belum Diatur'}
              </span>
            </li>
          </ul>

          <button
            type="button"
            onClick={() => onNavigate('connections')}
            className="w-full py-2.5 px-4 rounded-lg border border-zinc-300 hover:bg-zinc-50 text-zinc-900 text-xs font-medium transition-colors"
          >
            Kelola Koneksi WhatsApp Cloud API
          </button>
        </div>
      </div>
    </div>
  );
}
