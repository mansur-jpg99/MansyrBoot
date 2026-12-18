import { useMemo, useState, type FormEvent } from 'react';
import { CornerDownRight, MessageSquare, RefreshCw, Search, Send, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { createMessageLog } from '../services/firestoreService';
import type { MessageLog, WhatsAppConnection, WhatsAppGatewayStatus } from '../types/bot';

interface MessagesViewProps {
  uid: string;
  messages: MessageLog[];
  connections: WhatsAppConnection[];
  gatewayStatus: WhatsAppGatewayStatus | null;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const STATUS_LABELS: Record<MessageLog['replyStatus'], string> = {
  received: 'Diterima',
  replied: 'Dibalas Bot',
  ignored: 'Diabaikan',
  failed: 'Gagal Kirim',
};

export function MessagesView({
  uid,
  messages,
  connections,
  gatewayStatus,
  onRefresh,
  onNotify,
}: MessagesViewProps) {
  const [directionFilter, setDirectionFilter] = useState<'all' | 'incoming' | 'outgoing'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [syncing, setSyncing] = useState(false);

  const [recipientPhone, setRecipientPhone] = useState('');
  const [outgoingBody, setOutgoingBody] = useState('');
  const [replyToMessageId, setReplyToMessageId] = useState('');
  const [replyTargetLabel, setReplyTargetLabel] = useState('');
  const [sending, setSending] = useState(false);

  const canSendMessage = Boolean(
    gatewayStatus?.checks.canCallMetaApi || gatewayStatus?.connectionState === 'connected',
  );

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((msg) => {
      if (directionFilter !== 'all' && msg.direction !== directionFilter) return false;
      if (!q) return true;
      return (
        msg.senderPhone.toLowerCase().includes(q) ||
        msg.senderName.toLowerCase().includes(q) ||
        msg.body.toLowerCase().includes(q) ||
        msg.commandUsed.toLowerCase().includes(q)
      );
    });
  }, [messages, directionFilter, searchQuery]);

  const handleSyncWebhook = async () => {
    setSyncing(true);
    try {
      const res = await authFetch('/api/whatsapp/webhook-events?clear=true');
      const data = (await res.json()) as {
        events?: Array<{
          externalMessageId: string;
          senderPhone: string;
          senderName: string;
          body: string;
          chatType: 'private' | 'group';
          commandUsed: string;
          replyStatus: 'received' | 'replied' | 'ignored' | 'failed';
          replyBody: string | null;
        }>;
      };

      const events = data.events || [];
      if (events.length === 0) {
        onNotify('Belum ada pesan webhook baru yang masuk di antrean server.');
        return;
      }

      const defaultConnId = connections[0]?.id || 'primary';
      for (const ev of events) {
        await createMessageLog(uid, {
          connectionId: defaultConnId,
          direction: 'incoming',
          chatType: ev.chatType,
          senderPhone: ev.senderPhone,
          senderName: ev.senderName,
          body: ev.body,
          commandUsed: ev.commandUsed,
          replyStatus: ev.replyStatus,
          externalMessageId: ev.externalMessageId,
        });

        if (ev.replyBody) {
          await createMessageLog(uid, {
            connectionId: defaultConnId,
            direction: 'outgoing',
            chatType: ev.chatType,
            senderPhone: ev.senderPhone,
            senderName: 'MANSYR BOT',
            body: ev.replyBody,
            commandUsed: ev.commandUsed,
            replyStatus: ev.replyStatus === 'failed' ? 'failed' : 'replied',
            externalMessageId: `${ev.externalMessageId}_reply`,
          });
        }
      }

      await onRefresh();
      onNotify(`${events.length} event pesan webhook berhasil disinkronkan ke riwayat.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyinkronkan webhook.', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleSendTestMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSendMessage) {
      onNotify(
        'Konfigurasi WhatsApp Cloud API (Access Token & Phone Number ID) belum lengkap di menu Koneksi WhatsApp.',
        'error',
      );
      return;
    }

    setSending(true);
    try {
      const res = await authFetch('/api/whatsapp/reply', {
        method: 'POST',
        body: JSON.stringify({
          to: recipientPhone,
          message: outgoingBody,
          replyToMessageId: replyToMessageId || undefined,
          phoneNumberId: connections.find((c) => c.status === 'connected')?.phoneNumberId,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; externalMessageId?: string; error?: string };
      if (!res.ok) {
        onNotify(data.error || 'Gagal mengirim pesan WhatsApp.', 'error');
        return;
      }

      await createMessageLog(uid, {
        connectionId: connections[0]?.id || 'primary',
        direction: 'outgoing',
        chatType: 'private',
        senderPhone: recipientPhone.replace(/[^0-9]/g, ''),
        senderName: 'MANSYR BOT',
        body: outgoingBody,
        commandUsed: replyToMessageId ? 'manual_reply' : 'manual_send',
        replyStatus: 'replied',
        externalMessageId: data.externalMessageId || '',
      });

      setOutgoingBody('');
      setReplyToMessageId('');
      setReplyTargetLabel('');
      await onRefresh();
      onNotify('Pesan WhatsApp berhasil dikirim melalui Meta Cloud API.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengirim pesan.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-zinc-950">Kirim & Balas Pesan WhatsApp Cloud API</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              {gatewayStatus?.connectionState === 'connected'
                ? `Terhubung${gatewayStatus.displayPhoneNumber ? ` (${gatewayStatus.displayPhoneNumber})` : ''}. Anda dapat mengirim dan membalas pesan keluar langsung ke WhatsApp.`
                : canSendMessage
                  ? 'Konfigurasi tersimpan. Lakukan Tes Koneksi pada menu Koneksi WhatsApp sebelum mengirim pesan produksi.'
                  : 'Status saat ini: Konfigurasi Belum Lengkap. Lengkapi kredensial di menu Koneksi WhatsApp.'}
            </p>
          </div>
          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncWebhook}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-900 text-xs font-medium transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>Sinkronkan Antrean Webhook</span>
          </button>
        </div>

        {replyToMessageId && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-violet-50 border border-violet-200 text-xs text-violet-900">
            <span className="truncate">
              Membalas pesan dari <strong>{replyTargetLabel}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                setReplyToMessageId('');
                setReplyTargetLabel('');
              }}
              aria-label="Batalkan konteks balasan"
              className="p-0.5 text-violet-700 hover:text-violet-950"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <form onSubmit={(e) => void handleSendTestMessage(e)} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-3">
            <input
              type="text"
              value={recipientPhone}
              onChange={(e) => setRecipientPhone(e.target.value)}
              placeholder="Nomor tujuan (628...)"
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm font-mono text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>
          <div className="md:col-span-7">
            <input
              type="text"
              value={outgoingBody}
              onChange={(e) => setOutgoingBody(e.target.value)}
              placeholder="Tulis pesan balasan atau uji kirim..."
              className="w-full px-3.5 py-2 rounded-lg border border-zinc-300 text-sm text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={sending || !canSendMessage}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:bg-zinc-300 disabled:text-zinc-600 text-white text-sm font-medium transition-colors whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sending ? 'Mengirim...' : 'Kirim'}</span>
            </button>
          </div>
        </form>
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center p-1 bg-zinc-100 rounded-lg self-start">
            {(
              [
                { id: 'all', label: 'Semua Pesan' },
                { id: 'incoming', label: 'Pesan Masuk' },
                { id: 'outgoing', label: 'Balasan Bot' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDirectionFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  directionFilter === tab.id
                    ? 'bg-white text-zinc-950 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nomor atau isi pesan..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-zinc-300 text-xs text-zinc-950 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>
        </div>

        {filteredMessages.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <MessageSquare className="w-7 h-7 text-zinc-400 mx-auto" />
            <p className="text-sm font-medium text-zinc-900">Belum ada riwayat pesan</p>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              Pesan masuk dari webhook resmi Meta dan balasan otomatis bot akan muncul di tabel ini.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/70 text-xs font-medium text-zinc-500">
                  <th className="py-3 px-6">Waktu</th>
                  <th className="py-3 px-4">Arah & Tipe</th>
                  <th className="py-3 px-4">Pengirim / Tujuan</th>
                  <th className="py-3 px-4">Isi Pesan</th>
                  <th className="py-3 px-6 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-sm">
                {filteredMessages.map((msg) => {
                  const dateObj = msg.createdAt?.toDate ? msg.createdAt.toDate() : null;
                  const timeLabel = dateObj
                    ? dateObj.toLocaleString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : 'Baru saja';
                  return (
                    <tr key={msg.id} className="hover:bg-zinc-50/70 transition-colors align-top">
                      <td className="py-3.5 px-6 text-xs font-mono tabular-nums text-zinc-500 whitespace-nowrap">
                        {timeLabel}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-zinc-700 whitespace-nowrap">
                        {msg.direction === 'incoming' ? 'Masuk' : 'Balasan'} ·{' '}
                        {msg.chatType === 'group' ? 'Grup' : 'Private'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <p className="font-medium text-zinc-950 text-xs">{msg.senderName}</p>
                        <p className="text-xs font-mono tabular-nums text-zinc-500">
                          {msg.senderPhone}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 max-w-md">
                        <p className="text-sm text-zinc-900 break-words">{msg.body}</p>
                        {msg.commandUsed && (
                          <p className="text-xs font-mono text-violet-700 mt-1">
                            Perintah: {msg.commandUsed}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-6 text-right text-xs font-medium whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          <span
                            className={
                              msg.replyStatus === 'failed'
                                ? 'text-red-700'
                                : msg.replyStatus === 'replied'
                                  ? 'text-emerald-700'
                                  : 'text-zinc-600'
                            }
                          >
                            {STATUS_LABELS[msg.replyStatus]}
                          </span>
                          {msg.direction === 'incoming' && msg.senderPhone && (
                            <button
                              type="button"
                              onClick={() => {
                                setRecipientPhone(msg.senderPhone);
                                setReplyToMessageId(msg.externalMessageId || '');
                                setReplyTargetLabel(`${msg.senderName} (${msg.senderPhone})`);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-200 hover:border-violet-300 hover:text-violet-700 text-zinc-700 transition-colors"
                            >
                              <CornerDownRight className="w-3 h-3" />
                              <span>Balas</span>
                            </button>
                          )}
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
    </div>
  );
}
