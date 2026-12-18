import { useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Phone,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Unplug,
  WifiOff,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  createWhatsAppConnection,
  deleteWhatsAppConnection,
  updateWhatsAppConnectionStatus,
} from '../services/firestoreService';
import type {
  GatewayConnectionState,
  WhatsAppConnection,
  WhatsAppGatewayStatus,
} from '../types/bot';

interface ConnectionsViewProps {
  uid: string;
  connections: WhatsAppConnection[];
  gatewayStatus: WhatsAppGatewayStatus | null;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

function getGatewayStateMeta(state: GatewayConnectionState | undefined) {
  switch (state) {
    case 'connected':
      return {
        label: 'Terhubung',
        description: 'Koneksi ke Meta WhatsApp Cloud API terverifikasi aktif dan siap menerima serta membalas pesan.',
        toneClass: 'text-emerald-700',
        surfaceClass: 'bg-emerald-50 border-emerald-200',
      };
    case 'disconnected':
      return {
        label: 'Tidak Terhubung',
        description: 'Konfigurasi tersimpan di server, namun koneksi belum diuji atau gagal terverifikasi ke Meta.',
        toneClass: 'text-red-700',
        surfaceClass: 'bg-red-50 border-red-200',
      };
    default:
      return {
        label: 'Konfigurasi Belum Lengkap',
        description: 'Lengkapi WhatsApp Access Token, Phone Number ID, dan Verify Token lalu simpan konfigurasi.',
        toneClass: 'text-amber-700',
        surfaceClass: 'bg-amber-50 border-amber-200',
      };
  }
}

export function ConnectionsView({
  uid,
  connections,
  gatewayStatus,
  onRefresh,
  onNotify,
}: ConnectionsViewProps) {
  // Form Konfigurasi Meta WhatsApp Cloud API (tersimpan aman di backend)
  const [accessToken, setAccessToken] = useState('');
  const [metaPhoneNumberId, setMetaPhoneNumberId] = useState('');
  const [metaWabaId, setMetaWabaId] = useState('');
  const [verifyToken, setVerifyToken] = useState('');
  const [appSecret, setAppSecret] = useState('');

  const [showAccessToken, setShowAccessToken] = useState(false);
  const [showVerifyToken, setShowVerifyToken] = useState(false);
  const [showAppSecret, setShowAppSecret] = useState(false);

  const [savingConfig, setSavingConfig] = useState(false);
  const [testingGateway, setTestingGateway] = useState(false);
  const [disconnectingGateway, setDisconnectingGateway] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  // Form daftar nomor tambahan (Firestore)
  const [showAddForm, setShowAddForm] = useState(false);
  const [label, setLabel] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [wabaId, setWabaId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);

  useEffect(() => {
    if (gatewayStatus) {
      setMetaPhoneNumberId(gatewayStatus.phoneNumberId || '');
      setMetaWabaId(gatewayStatus.wabaId || '');
    }
  }, [gatewayStatus]);

  const handleSaveMetaConfig = async (e: FormEvent) => {
    e.preventDefault();

    const trimmedPhoneId = metaPhoneNumberId.trim();
    const trimmedWabaId = metaWabaId.trim();

    if (!gatewayStatus?.checks.hasAccessToken && !accessToken.trim()) {
      onNotify('WhatsApp Access Token wajib diisi untuk pertama kali.', 'error');
      return;
    }

    if (!trimmedPhoneId) {
      onNotify('Phone Number ID wajib diisi.', 'error');
      return;
    }

    setSavingConfig(true);
    try {
      const res = await authFetch('/api/whatsapp/config', {
        method: 'POST',
        body: JSON.stringify({
          accessToken: accessToken.trim(),
          phoneNumberId: trimmedPhoneId,
          wabaId: trimmedWabaId,
          verifyToken: verifyToken.trim(),
          appSecret: appSecret.trim(),
        }),
      });
      const data = (await res.json()) as WhatsAppGatewayStatus & { error?: string };
      if (!res.ok) {
        onNotify(data.error || 'Gagal menyimpan konfigurasi WhatsApp.', 'error');
        return;
      }

      // Kosongkan input rahasia setelah disimpan aman di backend
      setAccessToken('');
      setVerifyToken('');
      setAppSecret('');

      await onRefresh();
      if (data.connectionState === 'incomplete') {
        onNotify(
          'Konfigurasi disimpan di backend. Lengkapi Verify Token agar konfigurasi siap diuji.',
        );
      } else {
        onNotify(
          'Konfigurasi berhasil disimpan aman di server backend. Klik "Tes Koneksi" untuk verifikasi ke Meta.',
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTestGatewayConnection = async () => {
    setTestingGateway(true);
    try {
      const res = await authFetch('/api/whatsapp/test-connection', {
        method: 'POST',
        body: JSON.stringify({
          phoneNumberId: metaPhoneNumberId.trim() || undefined,
        }),
      });
      const data = (await res.json()) as WhatsAppGatewayStatus & {
        error?: string;
        warning?: string | null;
      };

      await onRefresh();

      if (!res.ok) {
        onNotify(data.error || 'Tes koneksi ke Meta Cloud API gagal.', 'error');
        return;
      }

      if (data.warning) {
        onNotify(data.warning);
        return;
      }

      const numberInfo = data.displayPhoneNumber
        ? ` (${data.displayPhoneNumber}${data.verifiedName ? ` · ${data.verifiedName}` : ''})`
        : '';
      onNotify(`Koneksi WhatsApp Cloud API berhasil terhubung${numberInfo}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menguji koneksi Meta API.', 'error');
    } finally {
      setTestingGateway(false);
    }
  };

  const handleDisconnectGateway = async () => {
    setDisconnectingGateway(true);
    try {
      const res = await authFetch('/api/whatsapp/disconnect', { method: 'POST' });
      if (!res.ok) {
        onNotify('Gagal memutuskan status koneksi.', 'error');
        return;
      }
      await onRefresh();
      onNotify('Status koneksi WhatsApp diubah menjadi Tidak Terhubung.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memutuskan koneksi.', 'error');
    } finally {
      setDisconnectingGateway(false);
    }
  };

  const handleCopyWebhook = async () => {
    if (!gatewayStatus?.webhookUrl) return;
    try {
      await navigator.clipboard.writeText(gatewayStatus.webhookUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      onNotify('Gagal menyalin URL webhook.', 'error');
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !phoneNumber.trim() || !phoneNumberId.trim()) {
      onNotify('Nama koneksi, nomor WhatsApp, dan Phone Number ID wajib diisi.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const initialStatus = gatewayStatus?.checks.canCallMetaApi ? 'disconnected' : 'not_configured';
      const initialNote = gatewayStatus?.checks.canCallMetaApi
        ? 'Siap diuji ke Meta WhatsApp Cloud API.'
        : 'Konfigurasi API Meta belum lengkap di backend.';

      await createWhatsAppConnection(uid, {
        label,
        phoneNumber,
        phoneNumberId,
        wabaId,
        status: initialStatus,
        statusNote: initialNote,
      });

      setLabel('');
      setPhoneNumber('');
      setPhoneNumberId('');
      setWabaId('');
      setShowAddForm(false);
      await onRefresh();
      onNotify('Nomor WhatsApp berhasil ditambahkan ke daftar.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menambah koneksi.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTestOrReconnect = async (conn: WhatsAppConnection) => {
    setTestingId(conn.id);
    try {
      const res = await authFetch('/api/whatsapp/test-connection', {
        method: 'POST',
        body: JSON.stringify({ phoneNumberId: conn.phoneNumberId }),
      });
      const data = (await res.json()) as {
        configured?: boolean;
        connectionState?: GatewayConnectionState;
        verifiedName?: string | null;
        displayPhoneNumber?: string | null;
        error?: string;
      };

      if (!res.ok) {
        const nextStatus = data.connectionState === 'incomplete' ? 'not_configured' : 'error';
        const note = data.error || 'Koneksi ke Meta Cloud API belum berhasil.';
        await updateWhatsAppConnectionStatus(conn.id, nextStatus, note);
        await onRefresh();
        onNotify(note, 'error');
        return;
      }

      const note = data.verifiedName
        ? `Terhubung sebagai ${data.verifiedName} (${data.displayPhoneNumber || conn.phoneNumber})`
        : 'Terhubung ke Meta WhatsApp Cloud API.';
      await updateWhatsAppConnectionStatus(conn.id, 'connected', note);
      await onRefresh();
      onNotify('Koneksi nomor WhatsApp terverifikasi aktif.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menguji koneksi.', 'error');
    } finally {
      setTestingId(null);
    }
  };

  const handleDisconnectRow = async (conn: WhatsAppConnection) => {
    setTestingId(conn.id);
    try {
      await updateWhatsAppConnectionStatus(
        conn.id,
        'disconnected',
        'Diputuskan secara manual oleh admin.',
      );
      await onRefresh();
      onNotify(`Koneksi "${conn.label}" berhasil diputuskan.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memutuskan koneksi.', 'error');
    } finally {
      setTestingId(null);
    }
  };

  const handleDelete = async (conn: WhatsAppConnection) => {
    setTestingId(conn.id);
    try {
      await deleteWhatsAppConnection(conn.id);
      await onRefresh();
      onNotify(`Koneksi "${conn.label}" telah dihapus.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus koneksi.', 'error');
    } finally {
      setTestingId(null);
    }
  };

  const renderStatusLabel = (status: WhatsAppConnection['status']) => {
    switch (status) {
      case 'connected':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Terhubung
          </span>
        );
      case 'disconnected':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700">
            <Unplug className="w-3.5 h-3.5" />
            Tidak Terhubung
          </span>
        );
      case 'error':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
            <AlertCircle className="w-3.5 h-3.5" />
            Tidak Terhubung
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
            <WifiOff className="w-3.5 h-3.5" />
            Konfigurasi Belum Lengkap
          </span>
        );
    }
  };

  const gatewayState = gatewayStatus?.connectionState ?? 'incomplete';
  const stateMeta = getGatewayStateMeta(gatewayState);
  const canTestConnection = Boolean(
    gatewayStatus?.checks.hasAccessToken && (metaPhoneNumberId.trim() || gatewayStatus?.phoneNumberId),
  );

  return (
    <div className="space-y-6">
      {/* Kartu Status Koneksi Nyata Meta WhatsApp Cloud API */}
      <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-medium text-zinc-500">Status Koneksi Gateway</span>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold ${stateMeta.surfaceClass} ${stateMeta.toneClass}`}
              >
                {gatewayState === 'connected' ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : gatewayState === 'disconnected' ? (
                  <Unplug className="w-3.5 h-3.5" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5" />
                )}
                <span>{stateMeta.label}</span>
              </span>
            </div>
            <h2 className="text-lg font-semibold text-zinc-950">
              WhatsApp Cloud API Resmi Meta ({gatewayStatus?.apiVersion || 'v21.0'})
            </h2>
            <p className="text-sm text-zinc-600">{stateMeta.description}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {gatewayState === 'connected' && (
              <button
                type="button"
                disabled={disconnectingGateway || testingGateway}
                onClick={() => void handleDisconnectGateway()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 disabled:opacity-50 text-zinc-800 text-xs font-medium transition-colors whitespace-nowrap"
              >
                <Unplug className="w-3.5 h-3.5" />
                <span>{disconnectingGateway ? 'Memutuskan...' : 'Putuskan Koneksi'}</span>
              </button>
            )}
            <button
              type="button"
              disabled={testingGateway || !canTestConnection}
              onClick={() => void handleTestGatewayConnection()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:bg-zinc-300 disabled:text-zinc-600 text-white text-xs font-medium transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testingGateway ? 'animate-spin' : ''}`} />
              <span>{testingGateway ? 'Menguji Koneksi...' : 'Tes Koneksi'}</span>
            </button>
          </div>
        </div>

        {/* Informasi Nomor Bisnis Terhubung (Hanya tampil jika benar-benar Terhubung) */}
        {gatewayState === 'connected' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-zinc-100">
            <div className="p-3.5 rounded-lg bg-zinc-50 border border-zinc-200 space-y-1">
              <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                <Phone className="w-3.5 h-3.5 text-violet-600" />
                <span>Nomor WhatsApp Bisnis</span>
              </div>
              <p className="text-sm font-semibold font-mono tabular-nums text-zinc-950">
                {gatewayStatus?.displayPhoneNumber || 'Terhubung ke Meta'}
              </p>
            </div>

            <div className="p-3.5 rounded-lg bg-zinc-50 border border-zinc-200 space-y-1">
              <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                <ShieldCheck className="w-3.5 h-3.5 text-violet-600" />
                <span>Nama Bisnis Terverifikasi</span>
              </div>
              <p className="text-sm font-semibold text-zinc-950">
                {gatewayStatus?.verifiedName || 'Akun WhatsApp Business'}
              </p>
            </div>

            <div className="p-3.5 rounded-lg bg-zinc-50 border border-zinc-200 space-y-1">
              <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                <Activity className="w-3.5 h-3.5 text-violet-600" />
                <span>Kualitas Nomor & Cek Terakhir</span>
              </div>
              <p className="text-sm font-semibold text-zinc-950">
                {gatewayStatus?.qualityRating || 'NORMAL'}
                {gatewayStatus?.lastCheckedAt && (
                  <span className="block text-xs font-normal text-zinc-500 mt-0.5 font-mono tabular-nums">
                    {new Date(gatewayStatus.lastCheckedAt).toLocaleString('id-ID')}
                  </span>
                )}
              </p>
            </div>
          </div>
        )}

        {/* Pesan Error Terakhir jika Tes Koneksi Gagal */}
        {gatewayState !== 'connected' && gatewayStatus?.lastError && (
          <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 flex items-start gap-2.5 text-xs text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <div>
              <p className="font-semibold">Hasil Tes Koneksi Terakhir Gagal</p>
              <p className="mt-0.5 leading-relaxed">{gatewayStatus.lastError}</p>
            </div>
          </div>
        )}

        {/* Callback URL Webhook Meta */}
        <div className="pt-4 border-t border-zinc-100 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="webhook-callback-url" className="text-xs font-medium text-zinc-700">
              Callback URL Webhook untuk Dashboard Meta
            </label>
            <span className="text-xs text-zinc-500">
              Gunakan URL ini bersama <strong>Verify Token</strong> di Meta Developers
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              id="webhook-callback-url"
              type="text"
              readOnly
              value={gatewayStatus?.webhookUrl || '/api/webhook/whatsapp'}
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 bg-zinc-50 text-xs font-mono text-zinc-800"
            />
            <button
              type="button"
              onClick={() => void handleCopyWebhook()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 text-xs font-medium text-zinc-800 whitespace-nowrap shrink-0"
            >
              {copiedWebhook ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedWebhook ? 'Disalin' : 'Salin URL'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Form Konfigurasi Kredensial Meta WhatsApp Cloud API */}
      <form
        onSubmit={(e) => void handleSaveMetaConfig(e)}
        className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-violet-600" />
              <h3 className="text-base font-semibold text-zinc-950">
                Konfigurasi Kredensial WhatsApp Cloud API
              </h3>
            </div>
            <p className="text-xs text-zinc-500">
              Token dan rahasia dienkripsi serta disimpan aman di server backend, tidak pernah disimpan di browser.
            </p>
          </div>

          <div className="flex items-center gap-4 text-xs text-zinc-600 shrink-0">
            <span>
              Token:{' '}
              <strong
                className={
                  gatewayStatus?.checks.hasAccessToken ? 'text-emerald-700' : 'text-amber-700'
                }
              >
                {gatewayStatus?.checks.hasAccessToken ? 'Tersimpan' : 'Kosong'}
              </strong>
            </span>
            <span>
              Verify Token:{' '}
              <strong
                className={
                  gatewayStatus?.checks.hasVerifyToken ? 'text-emerald-700' : 'text-amber-700'
                }
              >
                {gatewayStatus?.checks.hasVerifyToken ? 'Tersimpan' : 'Kosong'}
              </strong>
            </span>
            <span>
              App Secret:{' '}
              <strong
                className={
                  gatewayStatus?.checks.hasAppSecret ? 'text-emerald-700' : 'text-zinc-500'
                }
              >
                {gatewayStatus?.checks.hasAppSecret ? 'Tersimpan' : 'Opsional'}
              </strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="wa-access-token" className="block text-xs font-medium text-zinc-700">
                WhatsApp Access Token *
              </label>
              {gatewayStatus?.checks.hasAccessToken && (
                <span className="text-xs font-mono text-emerald-700">
                  Tersimpan di server ({gatewayStatus.maskedAccessToken}) — kosongkan jika tidak diubah
                </span>
              )}
            </div>
            <div className="relative">
              <input
                id="wa-access-token"
                type={showAccessToken ? 'text' : 'password'}
                autoComplete="off"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                placeholder={
                  gatewayStatus?.checks.hasAccessToken
                    ? 'Masukkan token baru jika ingin mengganti Access Token'
                    : 'EAAG... (salin dari Meta Developers > WhatsApp > API Setup)'
                }
                className="w-full pl-3.5 pr-10 py-2.5 rounded-lg border border-zinc-300 text-sm font-mono text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
              <button
                type="button"
                onClick={() => setShowAccessToken((v) => !v)}
                aria-label={showAccessToken ? 'Sembunyikan Access Token' : 'Tampilkan Access Token'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-900"
              >
                {showAccessToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="wa-phone-id" className="block text-xs font-medium text-zinc-700">
              Phone Number ID *
            </label>
            <input
              id="wa-phone-id"
              type="text"
              inputMode="numeric"
              value={metaPhoneNumberId}
              onChange={(e) => setMetaPhoneNumberId(e.target.value)}
              placeholder="Contoh: 482910384719201"
              className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-300 text-sm font-mono tabular-nums text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="wa-waba-id" className="block text-xs font-medium text-zinc-700">
              WhatsApp Business Account ID (WABA ID)
            </label>
            <input
              id="wa-waba-id"
              type="text"
              inputMode="numeric"
              value={metaWabaId}
              onChange={(e) => setMetaWabaId(e.target.value)}
              placeholder="Contoh: 109283746519283"
              className="w-full px-3.5 py-2.5 rounded-lg border border-zinc-300 text-sm font-mono tabular-nums text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="wa-verify-token" className="block text-xs font-medium text-zinc-700">
                Verify Token Webhook *
              </label>
              {gatewayStatus?.checks.hasVerifyToken && (
                <span className="text-xs text-emerald-700">Sudah tersimpan</span>
              )}
            </div>
            <div className="relative">
              <input
                id="wa-verify-token"
                type={showVerifyToken ? 'text' : 'password'}
                autoComplete="off"
                value={verifyToken}
                onChange={(e) => setVerifyToken(e.target.value)}
                placeholder={
                  gatewayStatus?.checks.hasVerifyToken
                    ? 'Kosongkan jika tidak ingin mengubah Verify Token'
                    : 'Buat kode rahasia bebas (contoh: mansyr_webhook_2026)'
                }
                className="w-full pl-3.5 pr-10 py-2.5 rounded-lg border border-zinc-300 text-sm font-mono text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
              <button
                type="button"
                onClick={() => setShowVerifyToken((v) => !v)}
                aria-label={showVerifyToken ? 'Sembunyikan Verify Token' : 'Tampilkan Verify Token'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-900"
              >
                {showVerifyToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="wa-app-secret" className="block text-xs font-medium text-zinc-700">
                App Secret (Meta App Settings)
              </label>
              {gatewayStatus?.checks.hasAppSecret && (
                <span className="text-xs text-emerald-700">Sudah tersimpan</span>
              )}
            </div>
            <div className="relative">
              <input
                id="wa-app-secret"
                type={showAppSecret ? 'text' : 'password'}
                autoComplete="off"
                value={appSecret}
                onChange={(e) => setAppSecret(e.target.value)}
                placeholder={
                  gatewayStatus?.checks.hasAppSecret
                    ? 'Kosongkan jika tidak ingin mengubah App Secret'
                    : 'Opsional: salin dari App Settings > Basic > App Secret'
                }
                className="w-full pl-3.5 pr-10 py-2.5 rounded-lg border border-zinc-300 text-sm font-mono text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
              <button
                type="button"
                onClick={() => setShowAppSecret((v) => !v)}
                aria-label={showAppSecret ? 'Sembunyikan App Secret' : 'Tampilkan App Secret'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-900"
              >
                {showAppSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-100">
          <p className="text-xs text-zinc-500">
            Setelah menyimpan konfigurasi, klik <strong>Tes Koneksi</strong> untuk memeriksa keaktifan nomor langsung ke server Meta.
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={testingGateway || savingConfig || !canTestConnection}
              onClick={() => void handleTestGatewayConnection()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 disabled:opacity-50 text-zinc-900 text-sm font-medium transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${testingGateway ? 'animate-spin' : ''}`} />
              <span>{testingGateway ? 'Menguji...' : 'Tes Koneksi'}</span>
            </button>

            <button
              type="submit"
              disabled={savingConfig}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              <span>{savingConfig ? 'Menyimpan...' : 'Simpan Konfigurasi'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Daftar Nomor Tambahan / Manajemen Multi-Nomor */}
      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-950">Daftar Nomor WhatsApp Terdaftar</h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Catat nomor bisnis WhatsApp tambahan untuk pengelompokan dan pengujian per Phone Number ID.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono tabular-nums text-zinc-500">
              {connections.length} nomor
            </span>
            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Nomor</span>
            </button>
          </div>
        </div>

        {showAddForm && (
          <form onSubmit={(e) => void handleCreate(e)} className="p-6 border-b border-zinc-200 bg-zinc-50/70 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="conn-label" className="block text-xs font-medium text-zinc-700">
                  Label Koneksi
                </label>
                <input
                  id="conn-label"
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Contoh: Nomor Layanan Utama"
                  className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="conn-phone" className="block text-xs font-medium text-zinc-700">
                  Nomor WhatsApp (Format Internasional)
                </label>
                <input
                  id="conn-phone"
                  type="text"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="6281234567890"
                  className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 bg-white text-sm font-mono text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="conn-phone-id" className="block text-xs font-medium text-zinc-700">
                  Phone Number ID (Meta)
                </label>
                <input
                  id="conn-phone-id"
                  type="text"
                  value={phoneNumberId}
                  onChange={(e) => setPhoneNumberId(e.target.value)}
                  placeholder="Contoh: 482910384719201"
                  className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 bg-white text-sm font-mono text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="conn-waba-id" className="block text-xs font-medium text-zinc-700">
                  WABA ID (Opsional)
                </label>
                <input
                  id="conn-waba-id"
                  type="text"
                  value={wabaId}
                  onChange={(e) => setWabaId(e.target.value)}
                  placeholder="Contoh: 109283746519283"
                  className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 bg-white text-sm font-mono text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 rounded-lg border border-zinc-300 bg-white text-zinc-700 text-xs font-medium hover:bg-zinc-50 transition-colors"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-lg bg-zinc-950 hover:bg-zinc-800 disabled:opacity-60 text-white text-xs font-medium transition-colors"
              >
                {submitting ? 'Menyimpan...' : 'Simpan Nomor'}
              </button>
            </div>
          </form>
        )}

        {connections.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Link2 className="w-7 h-7 text-zinc-400 mx-auto" />
            <p className="text-sm font-medium text-zinc-900">Belum ada nomor tambahan terdaftar</p>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              Anda tetap dapat langsung menghubungkan bot menggunakan form konfigurasi Meta WhatsApp Cloud API di atas, atau klik <strong>Tambah Nomor</strong> untuk mencatat beberapa Phone Number ID.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/70 text-xs font-medium text-zinc-500">
                  <th className="py-3 px-6">Label & Keterangan</th>
                  <th className="py-3 px-4">Nomor</th>
                  <th className="py-3 px-4">Phone Number ID</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Tindakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-sm">
                {connections.map((conn) => {
                  const busy = testingId === conn.id;
                  return (
                    <tr key={conn.id} className="hover:bg-zinc-50/70 transition-colors">
                      <td className="py-3.5 px-6">
                        <p className="font-medium text-zinc-950">{conn.label}</p>
                        <p className="text-xs text-zinc-500 mt-0.5">{conn.statusNote}</p>
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-zinc-800 whitespace-nowrap">
                        {conn.phoneNumber}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-zinc-600 whitespace-nowrap">
                        {conn.phoneNumberId}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">{renderStatusLabel(conn.status)}</td>
                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {conn.status === 'connected' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDisconnectRow(conn)}
                              className="px-3 py-1.5 rounded-lg border border-zinc-300 hover:bg-zinc-100 text-xs font-medium text-zinc-700 transition-colors disabled:opacity-50"
                            >
                              Putuskan
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleTestOrReconnect(conn)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium transition-colors disabled:opacity-50"
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                              <span>{conn.status === 'disconnected' ? 'Sambungkan Kembali' : 'Tes Koneksi'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDelete(conn)}
                            aria-label={`Hapus ${conn.label}`}
                            className="p-1.5 rounded-lg border border-zinc-200 text-zinc-500 hover:text-red-600 hover:border-red-200 transition-colors disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Panduan Pemasangan untuk Pemula */}
      <div className="bg-zinc-950 text-white rounded-xl p-6 space-y-3">
        <h3 className="text-sm font-semibold">Panduan Menghubungkan WhatsApp Cloud API Resmi Meta</h3>
        <ol className="text-xs text-zinc-300 space-y-2 list-decimal pl-4 leading-relaxed">
          <li>
            Buka <span className="font-mono text-violet-300">developers.facebook.com</span>, buat aplikasi tipe <strong>Business</strong>, lalu tambahkan produk <strong>WhatsApp</strong>.
          </li>
          <li>
            Masuk ke menu <em>WhatsApp &gt; API Setup</em>, lalu salin <strong>Temporary / Permanent Access Token</strong>, <strong>Phone Number ID</strong>, dan <strong>WhatsApp Business Account ID</strong> ke form di atas.
          </li>
          <li>
            Buat kode bebas untuk <strong>Verify Token</strong> (misalnya <span className="font-mono text-violet-300">mansyr_verify_2026</span>), lalu ambil <strong>App Secret</strong> dari menu <em>App Settings &gt; Basic</em>.
          </li>
          <li>
            Klik <strong>Simpan Konfigurasi</strong>, lalu klik <strong>Tes Koneksi</strong> sampai status berubah menjadi <strong className="text-emerald-400">Terhubung</strong> dan nomor WhatsApp bisnis muncul.
          </li>
          <li>
            Di Meta Developers menu <em>WhatsApp &gt; Configuration</em>, pasang <strong>Callback URL Webhook</strong> yang ada di atas dan masukkan <strong>Verify Token</strong> yang sama, lalu aktifkan langganan field <strong>messages</strong>.
          </li>
        </ol>
      </div>
    </div>
  );
}
