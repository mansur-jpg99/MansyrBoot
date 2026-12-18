import { useMemo, useState, type FormEvent } from 'react';
import { Blocks, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  deleteBotFeature,
  saveBotFeature,
  seedStarterFeatures,
  toggleBotFeature,
} from '../services/firestoreService';
import type { BotConfig, BotFeature, FeatureAccessScope } from '../types/bot';

interface FeaturesViewProps {
  uid: string;
  botConfig: BotConfig | null;
  features: BotFeature[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const ACCESS_LABELS: Record<FeatureAccessScope, string> = {
  all: 'Private & Grup',
  private: 'Private Saja',
  group: 'Grup Saja',
  owner: 'Khusus Owner',
};

export function FeaturesView({
  uid,
  botConfig,
  features,
  onRefresh,
  onNotify,
}: FeaturesViewProps) {
  const [filterScope, setFilterScope] = useState<'all_filter' | FeatureAccessScope>('all_filter');
  const [filterState, setFilterState] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);

  const [command, setCommand] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Umum');
  const [accessScope, setAccessScope] = useState<FeatureAccessScope>('all');
  const [responseTemplate, setResponseTemplate] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  const prefix = botConfig?.prefix || '.';

  const filteredFeatures = useMemo(() => {
    return features.filter((f) => {
      if (filterScope !== 'all_filter' && f.accessScope !== filterScope) return false;
      if (filterState === 'enabled' && !f.enabled) return false;
      if (filterState === 'disabled' && f.enabled) return false;
      return true;
    });
  }, [features, filterScope, filterState]);

  const syncRuntime = async (updatedList: BotFeature[]) => {
    try {
      await authFetch('/api/bot/sync-runtime', {
        method: 'POST',
        body: JSON.stringify({
          botName: botConfig?.botName || 'MANSYR BOT',
          prefix,
          ownerPhone: botConfig?.ownerPhone || '',
          autoReplyEnabled: botConfig?.autoReplyEnabled ?? false,
          welcomeMessage: botConfig?.welcomeMessage || '',
          unknownCommandMessage: botConfig?.unknownCommandMessage || '',
          maintenanceMode: botConfig?.maintenanceMode ?? false,
          features: updatedList.map((f) => ({
            command: f.command,
            enabled: f.enabled,
            accessScope: f.accessScope,
            responseTemplate: f.responseTemplate,
          })),
        }),
      });
    } catch {
      // Sync bersifat best-effort agar tidak mengganggu penyimpanan database
    }
  };

  const openCreateForm = () => {
    setEditingId(undefined);
    setCommand('');
    setName('');
    setDescription('');
    setCategory('Umum');
    setAccessScope('all');
    setResponseTemplate('');
    setEnabled(true);
    setShowForm(true);
  };

  const openEditForm = (feat: BotFeature) => {
    setEditingId(feat.id);
    setCommand(feat.command);
    setName(feat.name);
    setDescription(feat.description);
    setCategory(feat.category);
    setAccessScope(feat.accessScope);
    setResponseTemplate(feat.responseTemplate);
    setEnabled(feat.enabled);
    setShowForm(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveBotFeature(uid, {
        id: editingId,
        command,
        name,
        description,
        category,
        enabled,
        accessScope,
        responseTemplate,
      });
      setShowForm(false);
      await onRefresh();
      onNotify(editingId ? 'Fitur bot berhasil diperbarui.' : 'Perintah baru berhasil ditambahkan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan fitur.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (feat: BotFeature) => {
    try {
      await toggleBotFeature(feat.id, !feat.enabled);
      const next = features.map((item) =>
        item.id === feat.id ? { ...item, enabled: !feat.enabled } : item,
      );
      await syncRuntime(next);
      await onRefresh();
      onNotify(`Fitur ${prefix}${feat.command} ${!feat.enabled ? 'diaktifkan' : 'dinonaktifkan'}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah status fitur.', 'error');
    }
  };

  const handleScopeChange = async (feat: BotFeature, nextScope: FeatureAccessScope) => {
    try {
      await toggleBotFeature(feat.id, feat.enabled, nextScope);
      const next = features.map((item) =>
        item.id === feat.id ? { ...item, accessScope: nextScope } : item,
      );
      await syncRuntime(next);
      await onRefresh();
      onNotify(`Akses ${prefix}${feat.command} diatur ke "${ACCESS_LABELS[nextScope]}".`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah akses fitur.', 'error');
    }
  };

  const handleDelete = async (feat: BotFeature) => {
    try {
      await deleteBotFeature(feat.id);
      await onRefresh();
      onNotify(`Perintah ${prefix}${feat.command} dihapus.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus fitur.', 'error');
    }
  };

  const handleSeedStarters = async () => {
    setSaving(true);
    try {
      await seedStarterFeatures(uid);
      await onRefresh();
      onNotify('5 perintah bawaan bot berhasil dimuat ke database.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat perintah bawaan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-zinc-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'enabled', label: 'Aktif' },
                { id: 'disabled', label: 'Nonaktif' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterState(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filterState === tab.id
                    ? 'bg-white text-zinc-950 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter akses fitur"
            value={filterScope}
            onChange={(e) => setFilterScope(e.target.value as 'all_filter' | FeatureAccessScope)}
            className="px-3 py-2 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-800 focus:outline-none focus:ring-2 focus:ring-violet-600"
          >
            <option value="all_filter">Semua Ruang Obrolan</option>
            <option value="all">Private & Grup</option>
            <option value="private">Private Chat Saja</option>
            <option value="group">Grup Chat Saja</option>
            <option value="owner">Khusus Owner</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {features.length === 0 && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSeedStarters}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-900 text-xs font-medium transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-violet-600" />
              <span>Muat 5 Perintah Bawaan</span>
            </button>
          )}
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Fitur</span>
          </button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="bg-white border border-zinc-200 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-zinc-950">
            {editingId ? 'Edit Fitur Bot' : 'Tambah Perintah Bot Baru'}
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="feat-cmd" className="block text-xs font-medium text-zinc-700">
                Perintah (tanpa prefix {prefix})
              </label>
              <input
                id="feat-cmd"
                type="text"
                required
                maxLength={40}
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                placeholder="menu"
                className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm font-mono text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="feat-name" className="block text-xs font-medium text-zinc-700">
                Nama Fitur
              </label>
              <input
                id="feat-name"
                type="text"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Menu Utama"
                className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="feat-cat" className="block text-xs font-medium text-zinc-700">
                Kategori
              </label>
              <input
                id="feat-cat"
                type="text"
                required
                maxLength={40}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Umum"
                className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="feat-scope" className="block text-xs font-medium text-zinc-700">
                Akses Obrolan
              </label>
              <select
                id="feat-scope"
                value={accessScope}
                onChange={(e) => setAccessScope(e.target.value as FeatureAccessScope)}
                className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 bg-white text-sm text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
              >
                <option value="all">Private & Grup</option>
                <option value="private">Private Saja</option>
                <option value="group">Grup Saja</option>
                <option value="owner">Khusus Owner</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="feat-desc" className="block text-xs font-medium text-zinc-700">
              Deskripsi Singkat
            </label>
            <input
              id="feat-desc"
              type="text"
              maxLength={300}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Jelaskan kegunaan perintah ini"
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="feat-resp" className="block text-xs font-medium text-zinc-700">
              Template Balasan Bot (Variabel tersedia: {'{botName}'}, {'{sender}'})
            </label>
            <textarea
              id="feat-resp"
              rows={3}
              maxLength={1500}
              value={responseTemplate}
              onChange={(e) => setResponseTemplate(e.target.value)}
              placeholder="Halo {sender}, selamat datang di {botName}."
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <label className="inline-flex items-center gap-2 text-sm text-zinc-800 cursor-pointer">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="w-4 h-4 accent-violet-600 rounded"
              />
              <span>Aktifkan perintah ini segera</span>
            </label>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 rounded-lg border border-zinc-300 text-zinc-700 text-sm font-medium hover:bg-zinc-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium disabled:opacity-60"
              >
                {saving ? 'Menyimpan...' : 'Simpan Fitur'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
        {filteredFeatures.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Blocks className="w-7 h-7 text-zinc-400 mx-auto" />
            <p className="text-sm font-medium text-zinc-900">Belum ada perintah yang sesuai filter</p>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              Tambahkan perintah baru atau klik tombol <strong>Muat 5 Perintah Bawaan</strong> untuk memulai.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/70 text-xs font-medium text-zinc-500">
                  <th className="py-3 px-6">Perintah & Fitur</th>
                  <th className="py-3 px-4">Kategori</th>
                  <th className="py-3 px-4">Pengaturan Akses</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-6 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-sm">
                {filteredFeatures.map((feat) => (
                  <tr key={feat.id} className="hover:bg-zinc-50/70 transition-colors">
                    <td className="py-3.5 px-6">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-violet-700">
                          {prefix}
                          {feat.command}
                        </span>
                        <span className="text-zinc-300" aria-hidden="true">·</span>
                        <span className="font-medium text-zinc-950">{feat.name}</span>
                      </div>
                      {feat.description && (
                        <p className="text-xs text-zinc-500 mt-1 max-w-md">{feat.description}</p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-zinc-600 whitespace-nowrap">
                      {feat.category}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <select
                        aria-label={`Akses untuk ${feat.command}`}
                        value={feat.accessScope}
                        onChange={(e) =>
                          handleScopeChange(feat, e.target.value as FeatureAccessScope)
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white text-xs text-zinc-800 focus:outline-none focus:ring-2 focus:ring-violet-600"
                      >
                        <option value="all">Private & Grup</option>
                        <option value="private">Private Saja</option>
                        <option value="group">Grup Saja</option>
                        <option value="owner">Khusus Owner</option>
                      </select>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggle(feat)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                          feat.enabled
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100'
                        }`}
                      >
                        {feat.enabled ? 'Aktif' : 'Nonaktif'}
                      </button>
                    </td>
                    <td className="py-3.5 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditForm(feat)}
                          aria-label={`Edit ${feat.command}`}
                          className="p-1.5 rounded-lg border border-zinc-200 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-50 transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(feat)}
                          aria-label={`Hapus ${feat.command}`}
                          className="p-1.5 rounded-lg border border-zinc-200 text-zinc-500 hover:text-red-600 hover:border-red-200 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
