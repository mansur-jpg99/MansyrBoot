import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import type { BotFeature, MessageLog } from '../types/bot';

interface StatsViewProps {
  messages: MessageLog[];
  features: BotFeature[];
}

export function StatsView({ messages, features }: StatsViewProps) {
  const [rangeDays, setRangeDays] = useState<7 | 14>(7);

  const dailySeries = useMemo(() => {
    return Array.from({ length: rangeDays }, (_, idx) => {
      const date = new Date();
      date.setDate(date.getDate() - (rangeDays - 1 - idx));
      const key = date.toISOString().slice(0, 10);
      const label = date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
      const dayMessages = messages.filter((m) => {
        const ts = m.createdAt?.toDate ? m.createdAt.toDate() : null;
        return ts ? ts.toISOString().slice(0, 10) === key : false;
      });
      const incoming = dayMessages.filter((m) => m.direction === 'incoming').length;
      const outgoing = dayMessages.filter((m) => m.direction === 'outgoing').length;
      return { key, label, incoming, outgoing, total: dayMessages.length };
    });
  }, [messages, rangeDays]);

  const maxTotal = Math.max(1, ...dailySeries.map((d) => Math.max(d.incoming, d.outgoing, 1)));

  const topUsers = useMemo(() => {
    const map = new Map<string, { phone: string; name: string; count: number }>();
    for (const msg of messages) {
      if (msg.direction !== 'incoming') continue;
      const current = map.get(msg.senderPhone) || {
        phone: msg.senderPhone,
        name: msg.senderName,
        count: 0,
      };
      current.count += 1;
      map.set(msg.senderPhone, current);
    }
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [messages]);

  const privateCount = messages.filter((m) => m.chatType === 'private').length;
  const groupCount = messages.filter((m) => m.chatType === 'group').length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-zinc-200 rounded-xl p-5">
          <p className="text-xs font-medium text-zinc-500">Total Interaksi Tercatat</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-950 mt-2">
            {messages.length}
          </p>
          <p className="text-xs text-zinc-500 mt-1 font-mono tabular-nums">
            {privateCount} private · {groupCount} grup
          </p>
        </div>

        <div className="bg-white border border-zinc-200 rounded-xl p-5">
          <p className="text-xs font-medium text-zinc-500">Pengguna Unik Aktif</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-950 mt-2">
            {topUsers.length}
          </p>
          <p className="text-xs text-zinc-500 mt-1">Berdasarkan pengirim pesan masuk</p>
        </div>

        <div className="bg-white border border-zinc-200 rounded-xl p-5">
          <p className="text-xs font-medium text-zinc-500">Total Modul Fitur</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-950 mt-2">
            {features.length}
          </p>
          <p className="text-xs text-zinc-500 mt-1 font-mono tabular-nums">
            {features.filter((f) => f.enabled).length} aktif ·{' '}
            {features.filter((f) => !f.enabled).length} nonaktif
          </p>
        </div>
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-zinc-950">Grafik Jumlah Pesan Harian</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Perbandingan pesan masuk dan balasan bot per hari.
            </p>
          </div>

          <div className="inline-flex items-center p-1 bg-zinc-100 rounded-lg">
            {([7, 14] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setRangeDays(days)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  rangeDays === days
                    ? 'bg-white text-zinc-950 shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {days} Hari
              </button>
            ))}
          </div>
        </div>

        {messages.length === 0 ? (
          <div className="py-12 border border-dashed border-zinc-200 rounded-lg text-center space-y-2">
            <BarChart3 className="w-7 h-7 text-zinc-400 mx-auto" />
            <p className="text-sm font-medium text-zinc-900">Belum ada data statistik pesan</p>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              Grafik penggunaan harian akan otomatis terbentuk setelah bot mulai menerima atau mengirim pesan.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-5 text-xs text-zinc-600">
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-zinc-900 inline-block" />
                Pesan Masuk
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="w-3 h-3 rounded-xs bg-violet-600 inline-block" />
                Balasan Bot
              </span>
            </div>

            <div className="overflow-x-auto pb-2">
              <div
                className="grid gap-3 items-end h-52 min-w-[540px]"
                style={{ gridTemplateColumns: `repeat(${rangeDays}, minmax(0, 1fr))` }}
              >
                {dailySeries.map((day) => {
                  const inHeight = Math.max(4, Math.round((day.incoming / maxTotal) * 100));
                  const outHeight = Math.max(4, Math.round((day.outgoing / maxTotal) * 100));
                  return (
                    <div key={day.key} className="flex flex-col items-center gap-2 h-full justify-end">
                      <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                        {day.total}
                      </span>
                      <div className="w-full h-36 flex items-end justify-center gap-1">
                        <div
                          title={`Masuk: ${day.incoming}`}
                          className="w-2.5 bg-zinc-900 rounded-t-sm transition-all"
                          style={{ height: `${day.incoming === 0 ? 3 : inHeight}%` }}
                        />
                        <div
                          title={`Balasan: ${day.outgoing}`}
                          className="w-2.5 bg-violet-600 rounded-t-sm transition-all"
                          style={{ height: `${day.outgoing === 0 ? 3 : outHeight}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-mono text-zinc-500 whitespace-nowrap">
                        {day.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-200">
          <h3 className="text-sm font-semibold text-zinc-950">Aktivitas Pengguna Teratas</h3>
        </div>
        {topUsers.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500">
            Belum ada aktivitas pengguna tercatat.
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50/70 text-xs font-medium text-zinc-500">
                <th className="py-3 px-6">Nama Kontak</th>
                <th className="py-3 px-4">Nomor WhatsApp</th>
                <th className="py-3 px-6 text-right">Jumlah Pesan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {topUsers.map((u) => (
                <tr key={u.phone} className="hover:bg-zinc-50/70">
                  <td className="py-3 px-6 font-medium text-zinc-950">{u.name}</td>
                  <td className="py-3 px-4 font-mono tabular-nums text-zinc-600">{u.phone}</td>
                  <td className="py-3 px-6 text-right font-mono tabular-nums font-semibold text-zinc-950">
                    {u.count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
