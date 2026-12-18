import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, KeyRound, Save, Server, Shield, User } from 'lucide-react';
import { auth, updateAdminPassword } from '../lib/firebase';
import { updateAdminProfile } from '../services/firestoreService';
import type { AdminProfile, WhatsAppGatewayStatus } from '../types/bot';

interface SettingsViewProps {
  uid: string;
  profile: AdminProfile | null;
  gatewayStatus: WhatsAppGatewayStatus | null;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function SettingsView({
  uid,
  profile,
  gatewayStatus,
  onRefresh,
  onNotify,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(profile?.displayName || 'Administrator');
  const [roleLabel, setRoleLabel] = useState(profile?.roleLabel || 'Administrator Utama');
  const [timezone, setTimezone] = useState(profile?.timezone || 'Asia/Jakarta (WIB)');
  const [notificationsEnabled, setNotificationsEnabled] = useState(
    profile?.notificationsEnabled ?? true,
  );
  const [savingProfile, setSavingProfile] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName);
      setRoleLabel(profile.roleLabel);
      setTimezone(profile.timezone);
      setNotificationsEnabled(profile.notificationsEnabled);
    }
  }, [profile]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateAdminProfile(uid, {
        displayName,
        roleLabel,
        timezone,
        notificationsEnabled,
      });
      await onRefresh();
      onNotify('Profil admin berhasil diperbarui.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan profil admin.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      onNotify('Kata sandi baru minimal harus 8 karakter.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      onNotify('Konfirmasi kata sandi tidak cocok.', 'error');
      return;
    }

    setSavingPassword(true);
    try {
      await updateAdminPassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      onNotify('Kata sandi akun admin berhasil diperbarui.');
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/requires-recent-login') {
        onNotify(
          'Demi keamanan, silakan keluar lalu login kembali sebelum mengubah kata sandi.',
          'error',
        );
      } else {
        onNotify(
          err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.',
          'error',
        );
      }
    } finally {
      setSavingPassword(false);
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

  const providerIds = auth?.currentUser?.providerData.map((p) => p.providerId) || [];
  const usesPasswordProvider = providerIds.includes('password');

  return (
    <div className="max-w-4xl space-y-6">
      <form onSubmit={handleSaveProfile} className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <User className="w-4 h-4 text-violet-600" />
          <h2 className="text-base font-semibold text-zinc-950">Profil Admin</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="prof-name" className="block text-xs font-medium text-zinc-700">
              Nama Tampilan
            </label>
            <input
              id="prof-name"
              type="text"
              required
              maxLength={100}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="prof-email" className="block text-xs font-medium text-zinc-700">
              Email Terdaftar
            </label>
            <input
              id="prof-email"
              type="email"
              disabled
              value={profile?.email || auth?.currentUser?.email || ''}
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-200 bg-zinc-50 text-sm text-zinc-500"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="prof-role" className="block text-xs font-medium text-zinc-700">
              Peran Admin
            </label>
            <input
              id="prof-role"
              type="text"
              maxLength={60}
              value={roleLabel}
              onChange={(e) => setRoleLabel(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="prof-tz" className="block text-xs font-medium text-zinc-700">
              Zona Waktu
            </label>
            <select
              id="prof-tz"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
            >
              <option value="Asia/Jakarta (WIB)">Asia/Jakarta (WIB)</option>
              <option value="Asia/Makassar (WITA)">Asia/Makassar (WITA)</option>
              <option value="Asia/Jayapura (WIT)">Asia/Jayapura (WIT)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <label className="inline-flex items-center gap-2 text-sm text-zinc-800 cursor-pointer">
            <input
              type="checkbox"
              checked={notificationsEnabled}
              onChange={(e) => setNotificationsEnabled(e.target.checked)}
              className="w-4 h-4 accent-violet-600 rounded"
            />
            <span>Aktifkan ringkasan notifikasi sistem</span>
          </label>

          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-zinc-950 hover:bg-zinc-800 disabled:opacity-60 text-white text-sm font-medium transition-colors"
          >
            <Save className="w-4 h-4" />
            <span>{savingProfile ? 'Menyimpan...' : 'Simpan Profil'}</span>
          </button>
        </div>
      </form>

      <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Shield className="w-4 h-4 text-violet-600" />
          <h2 className="text-base font-semibold text-zinc-950">Keamanan Akun</h2>
        </div>

        {usesPasswordProvider ? (
          <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div className="space-y-1.5">
              <label htmlFor="sec-pw" className="block text-xs font-medium text-zinc-700">
                Kata Sandi Baru
              </label>
              <input
                id="sec-pw"
                type="password"
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="sec-pw-confirm" className="block text-xs font-medium text-zinc-700">
                Ulangi Kata Sandi Baru
              </label>
              <input
                id="sec-pw-confirm"
                type="password"
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ketik ulang kata sandi"
                className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-sm font-medium transition-colors"
            >
              <KeyRound className="w-4 h-4" />
              <span>{savingPassword ? 'Memproses...' : 'Perbarui Sandi'}</span>
            </button>
          </form>
        ) : (
          <p className="text-sm text-zinc-600 leading-relaxed">
            Anda masuk menggunakan autentikasi terverifikasi <strong>Google Sign-In</strong>. Keamanan kata sandi dan autentikasi dua langkah dikelola langsung oleh akun Google Anda, sementara setiap permintaan API dilindungi oleh verifikasi token di server.
          </p>
        )}
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <Server className="w-4 h-4 text-violet-600" />
          <h2 className="text-base font-semibold text-zinc-950">Pengaturan Sistem & Webhook WhatsApp</h2>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-zinc-700">
            Callback URL Webhook Resmi Meta
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={gatewayStatus?.webhookUrl || '/api/webhook/whatsapp'}
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 bg-zinc-50 text-xs font-mono text-zinc-800"
            />
            <button
              type="button"
              onClick={handleCopyWebhook}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 text-xs font-medium text-zinc-800 whitespace-nowrap shrink-0"
            >
              {copiedWebhook ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedWebhook ? 'Disalin' : 'Salin URL'}</span>
            </button>
          </div>
          <p className="text-xs text-zinc-500">
            Masukkan URL ini ke menu <em>WhatsApp &gt; Configuration &gt; Webhook</em> pada portal Meta for Developers.
          </p>
        </div>

        <div className="border-t border-zinc-100 pt-4 space-y-3">
          <h3 className="text-xs font-semibold text-zinc-900">
            Daftar Variabel Secrets Server yang Dibutuhkan
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500">
                  <th className="py-2 pr-4">Nama Variabel</th>
                  <th className="py-2 px-4">Kegunaan</th>
                  <th className="py-2 pl-4 text-right">Status Server</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                <tr>
                  <td className="py-2.5 pr-4 font-mono text-zinc-900">WHATSAPP_ACCESS_TOKEN</td>
                  <td className="py-2.5 px-4 text-zinc-600">Token akses Meta WhatsApp Cloud API untuk kirim pesan</td>
                  <td className="py-2.5 pl-4 text-right font-medium">
                    {gatewayStatus?.checks.hasAccessToken ? (
                      <span className="text-emerald-700">Terpasang</span>
                    ) : (
                      <span className="text-amber-700">Belum Diisi</span>
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-mono text-zinc-900">WHATSAPP_PHONE_NUMBER_ID</td>
                  <td className="py-2.5 px-4 text-zinc-600">ID nomor WhatsApp Business resmi dari Meta</td>
                  <td className="py-2.5 pl-4 text-right font-medium">
                    {gatewayStatus?.checks.hasPhoneNumberId ? (
                      <span className="text-emerald-700">Terpasang</span>
                    ) : (
                      <span className="text-amber-700">Belum Diisi</span>
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-mono text-zinc-900">WHATSAPP_VERIFY_TOKEN</td>
                  <td className="py-2.5 px-4 text-zinc-600">Token verifikasi rahasia saat memasang Webhook di Meta</td>
                  <td className="py-2.5 pl-4 text-right font-medium">
                    {gatewayStatus?.checks.hasVerifyToken ? (
                      <span className="text-emerald-700">Terpasang</span>
                    ) : (
                      <span className="text-amber-700">Belum Diisi</span>
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-mono text-zinc-900">WHATSAPP_APP_SECRET</td>
                  <td className="py-2.5 px-4 text-zinc-600">Validasi keamanan tanda tangan X-Hub-Signature-256</td>
                  <td className="py-2.5 pl-4 text-right font-medium">
                    {gatewayStatus?.checks.hasAppSecret ? (
                      <span className="text-emerald-700">Terpasang</span>
                    ) : (
                      <span className="text-zinc-500">Opsional</span>
                    )}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-mono text-zinc-900">SUPABASE_URL & KEY</td>
                  <td className="py-2.5 px-4 text-zinc-600">Opsional: sinkronisasi log pesan masuk ke tabel Supabase</td>
                  <td className="py-2.5 pl-4 text-right font-medium">
                    {gatewayStatus?.checks.hasSupabase ? (
                      <span className="text-emerald-700">Terpasang</span>
                    ) : (
                      <span className="text-zinc-500">Opsional</span>
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
