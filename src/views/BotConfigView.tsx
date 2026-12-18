import { useEffect, useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { DEFAULT_BOT_CONFIG, saveBotConfig } from '../services/firestoreService';
import type { BotConfig, BotFeature } from '../types/bot';

interface BotConfigViewProps {
  uid: string;
  botConfig: BotConfig | null;
  features: BotFeature[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function BotConfigView({
  uid,
  botConfig,
  features,
  onRefresh,
  onNotify,
}: BotConfigViewProps) {
  const [botName, setBotName] = useState(DEFAULT_BOT_CONFIG.botName);
  const [prefix, setPrefix] = useState(DEFAULT_BOT_CONFIG.prefix);
  const [ownerName, setOwnerName] = useState(DEFAULT_BOT_CONFIG.ownerName);
  const [ownerPhone, setOwnerPhone] = useState(DEFAULT_BOT_CONFIG.ownerPhone);
  const [autoReplyEnabled, setAutoReplyEnabled] = useState(DEFAULT_BOT_CONFIG.autoReplyEnabled);
  const [welcomeMessage, setWelcomeMessage] = useState(DEFAULT_BOT_CONFIG.welcomeMessage);
  const [offHoursMessage, setOffHoursMessage] = useState(DEFAULT_BOT_CONFIG.offHoursMessage);
  const [unknownCommandMessage, setUnknownCommandMessage] = useState(
    DEFAULT_BOT_CONFIG.unknownCommandMessage,
  );
  const [replyDelayMs, setReplyDelayMs] = useState(DEFAULT_BOT_CONFIG.replyDelayMs);
  const [maintenanceMode, setMaintenanceMode] = useState(DEFAULT_BOT_CONFIG.maintenanceMode);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (botConfig) {
      setBotName(botConfig.botName);
      setPrefix(botConfig.prefix);
      setOwnerName(botConfig.ownerName);
      setOwnerPhone(botConfig.ownerPhone);
      setAutoReplyEnabled(botConfig.autoReplyEnabled);
      setWelcomeMessage(botConfig.welcomeMessage);
      setOffHoursMessage(botConfig.offHoursMessage);
      setUnknownCommandMessage(botConfig.unknownCommandMessage);
      setReplyDelayMs(botConfig.replyDelayMs);
      setMaintenanceMode(botConfig.maintenanceMode);
    }
  }, [botConfig]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        botName,
        prefix,
        ownerName,
        ownerPhone,
        autoReplyEnabled,
        welcomeMessage,
        offHoursMessage,
        unknownCommandMessage,
        replyDelayMs,
        maintenanceMode,
      };
      await saveBotConfig(uid, payload);

      await authFetch('/api/bot/sync-runtime', {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          features: features.map((f) => ({
            command: f.command,
            enabled: f.enabled,
            accessScope: f.accessScope,
            responseTemplate: f.responseTemplate,
          })),
        }),
      });

      await onRefresh();
      onNotify('Konfigurasi bot berhasil disimpan ke database dan disinkronkan ke server.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-4xl space-y-6">
      <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-zinc-950">Identitas Bot & Pemilik</h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Atur nama bot, simbol awalan perintah (prefix), dan kontak owner utama.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="cfg-bot-name" className="block text-xs font-medium text-zinc-700">
              Nama Bot
            </label>
            <input
              id="cfg-bot-name"
              type="text"
              required
              maxLength={80}
              value={botName}
              onChange={(e) => setBotName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cfg-prefix" className="block text-xs font-medium text-zinc-700">
              Prefix Perintah (Contoh: . atau ! atau /)
            </label>
            <input
              id="cfg-prefix"
              type="text"
              required
              maxLength={5}
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm font-mono text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cfg-owner-name" className="block text-xs font-medium text-zinc-700">
              Nama Owner
            </label>
            <input
              id="cfg-owner-name"
              type="text"
              required
              maxLength={80}
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cfg-owner-phone" className="block text-xs font-medium text-zinc-700">
              Nomor WhatsApp Owner (Awali 62)
            </label>
            <input
              id="cfg-owner-phone"
              type="text"
              required
              maxLength={24}
              value={ownerPhone}
              onChange={(e) => setOwnerPhone(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm font-mono text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>
        </div>
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-950">Pengaturan Pesan Otomatis</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Atur respon otomatis saat pesan masuk diterima oleh webhook WhatsApp.
            </p>
          </div>

          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoReplyEnabled}
              onChange={(e) => setAutoReplyEnabled(e.target.checked)}
              className="w-4 h-4 accent-violet-600 rounded"
            />
            <span className="text-sm font-medium text-zinc-800">Aktifkan Balasan Otomatis</span>
          </label>
        </div>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="cfg-welcome" className="block text-xs font-medium text-zinc-700">
              Pesan Sapaan Otomatis
            </label>
            <textarea
              id="cfg-welcome"
              rows={2}
              maxLength={1000}
              value={welcomeMessage}
              onChange={(e) => setWelcomeMessage(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cfg-unknown" className="block text-xs font-medium text-zinc-700">
              Pesan Jika Perintah Tidak Dikenali
            </label>
            <textarea
              id="cfg-unknown"
              rows={2}
              maxLength={1000}
              value={unknownCommandMessage}
              onChange={(e) => setUnknownCommandMessage(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cfg-offhours" className="block text-xs font-medium text-zinc-700">
              Pesan Di Luar Jam Operasional
            </label>
            <textarea
              id="cfg-offhours"
              rows={2}
              maxLength={1000}
              value={offHoursMessage}
              onChange={(e) => setOffHoursMessage(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-zinc-100">
            <div className="space-y-1.5">
              <label htmlFor="cfg-delay" className="block text-xs font-medium text-zinc-700">
                Jeda Balasan (milidetik, 0 - 30000)
              </label>
              <input
                id="cfg-delay"
                type="number"
                min={0}
                max={30000}
                step={100}
                value={replyDelayMs}
                onChange={(e) => setReplyDelayMs(Number(e.target.value))}
                className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm font-mono tabular-nums text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
            </div>

            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={maintenanceMode}
                  onChange={(e) => setMaintenanceMode(e.target.checked)}
                  className="w-4 h-4 accent-violet-600 rounded"
                />
                <span className="text-sm font-medium text-zinc-800">
                  Mode Maintenance (Hentikan respon bot sementara)
                </span>
              </label>
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-sm font-medium transition-colors"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? 'Menyimpan...' : 'Simpan Konfigurasi Bot'}</span>
        </button>
      </div>
    </form>
  );
}
