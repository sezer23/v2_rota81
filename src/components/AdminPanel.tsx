import { AdminHotels } from './AdminHotels';
import { AdminHotelChanges } from './AdminHotelChanges';
import { AdminHotelPhotos } from './AdminHotelPhotos';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ShieldCheck, X, Search, RefreshCw, Users, Pencil, LayoutDashboard, Hotel, Briefcase, Bus, Map as MapIcon, MapPin, ClipboardList, History, Settings } from 'lucide-react';
import { supabase } from '../utils/supabase';
import { actionLabels, collectLogIds, filterLogEntries, presentLog, type AdminLog, type LogDirectory } from '../utils/adminLog';

type AdminSection =
  | 'dashboard'
  | 'users'
  | 'hotels'
  | 'agencies'
  | 'transport'
  | 'tours'
  | 'catalog'
  | 'applications'
  | 'logs'
  | 'settings';

const adminMenu = [
  { id: 'dashboard', label: 'Genel Bak\u0131\u015F', icon: LayoutDashboard },
  { id: 'users', label: 'Kullan\u0131c\u0131lar', icon: Users },
  { id: 'hotels', label: 'Oteller', icon: Hotel },
  { id: 'agencies', label: 'Acenteler', icon: Briefcase },
  { id: 'transport', label: 'Ara\u00E7 Firmalar\u0131', icon: Bus },
  { id: 'tours', label: 'Tur Programlar\u0131', icon: MapIcon },
  { id: 'catalog', label: '81 \u0130l Katalo\u011Fu', icon: MapPin },
  { id: 'applications', label: 'Ba\u015Fvurular', icon: ClipboardList },
  { id: 'logs', label: '\u0130\u015Flem Ge\u00E7mi\u015Fi', icon: History },
  { id: 'settings', label: 'Sistem Ayarlar\u0131', icon: Settings }
] as const;

interface AdminUser {
  user_id: string;
  email: string | null;
  full_name: string | null;
  phone: string | null;
  account_type: string | null;
  status: string | null;
  is_admin: boolean;
  email_verified: boolean;
  created_at: string;
  last_sign_in_at: string | null;
}

const labels: Record<string, string> = {
  traveler: 'Gezgin',
  hotel: 'Otel',
  agency: 'Acente',
  transport: 'Ara\u00E7 Firmas\u0131'
};

const statuses: Record<string, string> = {
  active: 'Aktif',
  pending: 'Beklemede',
  suspended: 'Ask\u0131da',
  rejected: 'Reddedildi'
};

function formatDate(value: string | null) {
  return value
    ? new Date(value).toLocaleString('tr-TR')
    : '-';
}

export function AdminPanel({ onClose }: { onClose: () => void }) {
  const [adminSection, setAdminSection] =
    useState<AdminSection>('dashboard');

  const [applicationTab, setApplicationTab] =
    useState<'changes' | 'photos'>('changes');

  const [logs, setLogs] = useState<AdminLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(true);
  const [logsError, setLogsError] = useState('');
  const [logSearch, setLogSearch] = useState('');
  const [logAction, setLogAction] = useState('all');
  const [logFrom, setLogFrom] = useState('');
  const [logTo, setLogTo] = useState('');

  const [directory, setDirectory] = useState<LogDirectory>(() => ({ hotels: new Map(), people: new Map() }));
  const activeLogRequest = useRef<AbortController | null>(null);
  const openLogDetails = useRef(new Set<string>());
  const logScroll = useRef(0);
  const logsNeedRefresh = useRef(true);

  async function loadLogs() {
    if (activeLogRequest.current) return;

    const request = new AbortController();
    activeLogRequest.current = request;
    setLogsLoading(true);
    setLogsError('');

    try {
      const client = supabase;
      if (!client) throw new Error('Supabase unavailable');

      // Read the entire audit record, including the optional snapshot when deployed.
      const { data, error } = await client.from('rota81_admin_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(100)
        .abortSignal(request.signal);

      if (error) throw error;
      const records = (data || []) as AdminLog[];
      const ids = collectLogIds(records);

      // Keep URL lengths bounded for pages containing many distinct identities.
      async function lookup(ids: string[], fetchBatch: (batch: string[]) => PromiseLike<{
        data: { id: string; name: string | null }[] | null; error: unknown;
      }>) {
        const names = new Map<string, string | null>();
        for (let offset = 0; offset < ids.length; offset += 100) {
          const { data, error } = await fetchBatch(ids.slice(offset, offset + 100));
          if (error) throw error;
          for (const { id, name } of data ?? []) names.set(id, name);
        }
        return names;
      }

      const [hotels, people] = await Promise.allSettled([
        lookup(ids.hotels, batch => client.from('rota81_hotels')
          .select('id,name').in('id', batch).abortSignal(request.signal)),
        lookup(ids.people, batch => client.from('rota81_user_profiles')
          .select('id:user_id,name:full_name').in('user_id', batch).abortSignal(request.signal))
      ]);

      if (request.signal.aborted) return;
      if (hotels.status === 'rejected' || people.status === 'rejected') {
        setLogsError('Bazı adlar yüklenemedi. Yenile düğmesiyle tekrar deneyin.');
      }
      setDirectory(previous => ({
        hotels: hotels.status === 'fulfilled' ? hotels.value : previous.hotels,
        people: people.status === 'fulfilled' ? people.value : previous.people,
        unavailable: { hotels: hotels.status === 'rejected', people: people.status === 'rejected' }
      }));
      setLogs(records);
    } catch {
      if (!request.signal.aborted) setLogsError('İşlem geçmişi yüklenemedi.');
    } finally {
      if (activeLogRequest.current === request) {
        activeLogRequest.current = null;
        setLogsLoading(false);
      }
    }
  }

  useEffect(() => () => {
    activeLogRequest.current?.abort();
    activeLogRequest.current = null;
    logsNeedRefresh.current = true;
  }, []);

  useEffect(() => {
    if (adminSection !== 'dashboard' && adminSection !== 'logs') {
      logsNeedRefresh.current = true;
    } else if (logsNeedRefresh.current) {
      logsNeedRefresh.current = false;
      void loadLogs();
    }
  }, [adminSection]);

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  useLayoutEffect(() => {
    if (adminSection === 'logs' && dialogRef.current) {
      dialogRef.current.scrollTop = logScroll.current;
    }
  }, [adminSection]);

  async function loadUsers() {
    setLoading(true);
    setMessage('');
    setSuccess(false);

    try {
      if (!supabase) throw new Error('Supabase unavailable');

      const { data, error } = await supabase.rpc(
        'rota81_admin_list_users'
      );

      if (error) throw error;
      setUsers((data || []) as AdminUser[]);
      return true;
    } catch {
      setUsers([]);
      setEditing(null);
      setMessage('Kullan\u0131c\u0131lar y\u00FCklenemedi. Yetkinizi kontrol edin.');
      return false;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadUsers();
  }, []);

  async function saveUser() {
    if (!supabase || !editing || saving) return;

    const fullName = (editing.full_name || '').trim();
    const phone = (editing.phone || '').trim();

    if (!fullName || fullName.length > 120 || phone.length > 30) {
      setSuccess(false);
      setMessage('Ge\u00E7erli bir ad ve telefon bilgisi girin.');
      return;
    }

    setSaving(true);
    setMessage('');
    setSuccess(false);

    try {
      const { error } = await supabase.rpc(
        'rota81_admin_update_user',
        {
          p_user_id: editing.user_id,
          p_full_name: fullName,
          p_phone: phone
        }
      );

      if (error) throw error;

      setEditing(null);

      const loaded = await loadUsers();

      if (loaded) {
        setSuccess(true);
        setMessage('Kullan\u0131c\u0131 bilgileri g\u00FCncellendi.');
      } else {
        setMessage('Kay\u0131t tamamland\u0131 ancak liste yenilenemedi.');
      }
    } catch {
      setMessage('De\u011Fi\u015Fiklikler kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  }

  const presentedLogs = useMemo(() => logs.map(log => presentLog(log, directory)), [logs, directory]);
  const filteredLogs = filterLogEntries(presentedLogs, logSearch, logAction, logFrom, logTo);

  const visibleLogs = adminSection === 'dashboard'
    ? presentedLogs.slice(0, 5)
    : filteredLogs;

  const filtered = users.filter(u =>
    (filter === 'all' || u.account_type === filter) &&
    `${u.full_name || ''} ${u.email || ''} ${u.phone || ''}`
      .toLocaleLowerCase('tr-TR')
      .includes(search.trim().toLocaleLowerCase('tr-TR'))
  );

  const stats = [
    ['Toplam \u00DCye', users.length],
    ...Object.entries(labels).map(([key, label]) => [
      label,
      users.filter(u => u.account_type === key).length
    ]),
    ['Y\u00F6neticiler', users.filter(u => u.is_admin).length]
  ];

  return (
    <dialog
      ref={dialogRef}
      onCancel={e => {
        e.preventDefault();
        if (!saving) onClose();
      }}
      className="fixed inset-0 m-0 h-screen max-h-none w-screen max-w-none overflow-y-auto bg-slate-50 p-0 text-slate-900"
    >
      <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <ShieldCheck size={28} className="text-amber-600" />
          <div>
            <h1 className="text-xl font-bold">
              {'Y\u00F6netici Paneli'}
            </h1>
            <p className="text-xs text-slate-500">
              {'Rota81 Sistem Y\u00F6netimi'}
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Kapat"
          disabled={saving}
          onClick={onClose}
          className="rounded-lg border p-2 hover:bg-slate-100"
        >
          <X size={20} />
        </button>
      </header>

            <div className="flex min-h-[calc(100vh-80px)] flex-col lg:flex-row">

        <aside className="shrink-0 bg-slate-900 p-4 text-white lg:w-60">
          <p className="mb-5 px-3 text-xs font-semibold tracking-widest text-slate-400">
            {'Y\u00D6NET\u0130M MERKEZ\u0130'}
          </p>

          <nav className="flex gap-1 overflow-x-auto lg:flex-col">
            {adminMenu.map(item => {
              const Icon = item.icon;
              const active = adminSection === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={saving || Boolean(editing)}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    if (adminSection === 'logs' && item.id !== 'logs') {
                      logScroll.current = dialogRef.current?.scrollTop ?? 0;
                    }
                    setAdminSection(item.id);
                  }}
                  className={
                    'flex shrink-0 items-center gap-3 rounded-lg px-3 py-3 text-left text-sm transition-colors disabled:opacity-50 ' +
                    (active
                      ? 'bg-amber-500 font-semibold text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white')
                  }
                >
                  <Icon size={18} />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </aside>

        <main className="min-w-0 flex-1 space-y-6 p-4 lg:p-7">

          <div>
            <h2 className="text-2xl font-bold">
              {adminMenu.find(item => item.id === adminSection)?.label}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {'Rota81 Y\u00F6netim Merkezi'}
            </p>
          </div>


        {adminSection === 'dashboard' && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
          {stats.map(([label, count]) => (
            <div key={label} className="rounded-xl border bg-white p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-500">{label}</p>
                <Users size={16} className="text-slate-400" />
              </div>
              <p className="mt-3 text-3xl font-bold">
                {loading || (!users.length && message && !success) ? '-' : count}
              </p>
            </div>
          ))}
        </div>

        )}

        {adminSection === 'users' && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <h2 className="mr-auto text-lg font-bold">
              {'Kullan\u0131c\u0131 Y\u00F6netimi'}
            </h2>

            <div className="flex items-center gap-2 rounded-lg border px-3">
              <Search size={16} />
              <input
                aria-label="Kullanici ara"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder={'Kullan\u0131c\u0131 ara...'}
                className="py-2 text-sm outline-none"
              />
            </div>

            <select
              aria-label="Profil filtresi"
              value={filter}
              onChange={e => setFilter(e.target.value)}
              className="rounded-lg border px-3 py-2 text-sm"
            >
              <option value="all">{'T\u00FCm profiller'}</option>
              {Object.entries(labels).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>

            <button
              type="button"
              aria-label="Listeyi yenile"
              disabled={loading || saving || Boolean(editing)}
              onClick={() => void loadUsers()}
              className="rounded-lg border p-2"
            >
              <RefreshCw size={18} />
            </button>
          </div>

          {message && (
            <p role="status" className={
              'mb-4 rounded-lg p-3 text-sm ' +
              (success
                ? 'bg-green-50 text-green-700'
                : 'bg-red-50 text-red-700')
            }>
              {message}
            </p>
          )}

          {editing && (
            <section className="mb-6 rounded-xl border border-amber-200 bg-amber-50/30 p-5">
              <h2 className="font-bold">
                {'Kullan\u0131c\u0131 D\u00FCzenle'}
              </h2>
              <p className="mb-4 text-sm text-slate-500">
                {editing.email}
              </p>

              <form onSubmit={e => {
                e.preventDefault();
                void saveUser();
              }}>
                <div className="grid gap-4 md:grid-cols-2">
                  <label className="text-sm font-medium">
                    Ad Soyad
                    <input
                      required
                      disabled={saving}
                      maxLength={120}
                      value={editing.full_name || ''}
                      onChange={e => setEditing({
                        ...editing,
                        full_name: e.target.value
                      })}
                      className="mt-1 w-full rounded-lg border bg-white p-3"
                    />
                  </label>

                  <label className="text-sm font-medium">
                    Telefon
                    <input
                      type="tel"
                      disabled={saving}
                      maxLength={30}
                      value={editing.phone || ''}
                      onChange={e => setEditing({
                        ...editing,
                        phone: e.target.value
                      })}
                      className="mt-1 w-full rounded-lg border bg-white p-3"
                    />
                  </label>
                </div>

                <div className="mt-5 flex justify-end gap-3">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setEditing(null);
                      setMessage('');
                    }}
                    className="rounded-lg border bg-white px-4 py-2"
                  >
                    {'Vazge\u00E7'}
                  </button>

                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50"
                  >
                    {saving ? 'Kaydediliyor...' : 'Kaydet'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {loading ? (
            <p className="py-8 text-center text-slate-500">
              {'Kullan\u0131c\u0131lar y\u00FCkleniyor...'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    {[
                      'Ad Soyad',
                      'E-posta',
                      'Telefon',
                      'Profil',
                      'Durum',
                      'Yetki',
                      'Kay\u0131t Tarihi',
                      'Son Giri\u015F',
                      '\u0130\u015Flem'
                    ].map(label => (
                      <th key={label} className="whitespace-nowrap p-3">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(u => (
                    <tr key={u.user_id} className="border-t hover:bg-slate-50">
                      <td className="p-3 font-medium">{u.full_name || '-'}</td>
                      <td className="p-3">{u.email || '-'}</td>
                      <td className="p-3">{u.phone || '-'}</td>
                      <td className="p-3">
                        {labels[u.account_type || ''] || 'Bilinmiyor'}
                      </td>
                      <td className="p-3">
                        <span className={
                          'rounded-full px-2 py-1 text-xs ' +
                          (u.status === 'active'
                            ? 'bg-green-50 text-green-700'
                            : 'bg-slate-100 text-slate-600')
                        }>
                          {statuses[u.status || ''] || 'Bilinmiyor'}
                        </span>
                      </td>
                      <td className="p-3">
                        {u.is_admin
                          ? <span className="font-semibold text-amber-700">{'Y\u00F6netici'}</span>
                          : 'Standart'}
                      </td>
                      <td className="whitespace-nowrap p-3 text-xs">
                        {formatDate(u.created_at)}
                      </td>
                      <td className="whitespace-nowrap p-3 text-xs">
                        {formatDate(u.last_sign_in_at)}
                      </td>
                      <td className="p-3">
                        <button
                          type="button"
                          disabled={saving || Boolean(editing) || !u.account_type}
                          onClick={() => {
                            setEditing({ ...u });
                            setMessage('');
                            setSuccess(false);
                          }}
                          className="flex items-center gap-2 rounded-lg border px-3 py-2 hover:bg-white disabled:opacity-40"
                        >
                          <Pencil size={14} />
                          {'D\u00FCzenle'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {!filtered.length && !message && (
                <p className="p-6 text-center text-slate-500">
                  {'Kullan\u0131c\u0131 bulunamad\u0131.'}
                </p>
              )}
            </div>
          )}
        </section>
        )}

        {(adminSection === 'dashboard' || adminSection === 'logs') && (
          <section className="rounded-xl border border-slate-200 bg-white p-5">

            <div className="mb-5 flex items-center justify-between">
              <h2 className="font-bold">
                {adminSection === 'dashboard'
                  ? 'Son Y\u00F6netici \u0130\u015Flemleri'
                  : '\u0130\u015Flem Ge\u00E7mi\u015Fi'}
              </h2>

              <button
                type="button"
                aria-label="Yenile"
                disabled={logsLoading}
                onClick={() => void loadLogs()}
                className="rounded-lg border border-slate-200 p-2"
              >
                <RefreshCw size={16} />
              </button>
            </div>

            {adminSection === 'logs' && (
              <div className="mb-5 space-y-3">
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">

                  <input
                    value={logSearch}
                    onChange={e => setLogSearch(e.target.value)}
                    placeholder="Otel, yönetici, kullanıcı veya işlem ara..." aria-label="İşlem geçmişinde ara"
                    className="rounded-lg border p-2 text-sm"
                  />

                  <select
                    value={logAction}
                    onChange={e => setLogAction(e.target.value)}
                    className="rounded-lg border p-2 text-sm"
                  >
                    <option value="all">{'T\u00FCm i\u015Flemler'}</option>
                    {Array.from(new Set([
                      ...Object.keys(actionLabels),
                      ...logs.map(log => log.action)
                    ])).map(key => (
                      <option key={key} value={key}>
                        {actionLabels[key] || key}
                      </option>
                    ))}
                  </select>

                  <label className="text-xs text-slate-500">
                    {'Ba\u015Flang\u0131\u00E7 tarihi'}
                    <input type="date" value={logFrom}
                      onChange={e => setLogFrom(e.target.value)}
                      className="block w-full rounded-lg border p-2 text-sm"
                    />
                  </label>

                  <label className="text-xs text-slate-500">
                    {'Biti\u015F tarihi'}
                    <input type="date" value={logTo}
                      onChange={e => setLogTo(e.target.value)}
                      className="block w-full rounded-lg border p-2 text-sm"
                    />
                  </label>

                </div>

                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-slate-500">
                    {filteredLogs.length} / {logs.length} {'kay\u0131t'}
                    {' - Son 100 kay\u0131t i\u00E7inde'}
                  </p>

                  <button type="button"
                    onClick={() => {
                      setLogSearch('');
                      setLogAction('all');
                      setLogFrom('');
                      setLogTo('');
                    }}
                    className="rounded-lg border px-3 py-2 text-xs">
                    Filtreleri Temizle
                  </button>
                </div>
              </div>
            )}

            {logsError && <p role="alert" className="mb-3 text-sm text-red-600">{logsError}</p>}
            {logsLoading && logs.length === 0 ? (
              <p className="py-5 text-sm text-slate-500">
                {'Y\u00FCkleniyor...'}
              </p>
            ) : visibleLogs.length === 0 ? (
              <p className="py-5 text-sm text-slate-500">
                {logs.length ? 'Filtrelerle eşleşen işlem bulunamadı.' : 'Gösterilecek işlem kaydı yok.'}
              </p>
            ) : (
              <div className="space-y-3" aria-busy={logsLoading}>
                {visibleLogs.map(({ log, label, adminLabel, userLabel, hotelLabel, changes }) => (
                  <div
                    key={log.id}
                    className="rounded-lg border border-slate-200 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">
                        {label}
                      </p>
                      <span className="text-xs text-slate-500">
                        {formatDate(log.created_at)}
                      </span>
                    </div>

                    <p className="mt-2 text-sm text-slate-600">
                      {'Y\u00F6netici: '}
                      {adminLabel}
                    </p>

                    {hotelLabel && <p className="mt-1 text-sm text-slate-600">Otel: {hotelLabel}</p>}
                    {userLabel && <p className="mt-1 text-sm text-slate-600">Kullanıcı: {userLabel}</p>}

                    {adminSection === 'logs' && (
                      <details
                        className="mt-3 text-sm"
                        open={openLogDetails.current.has(log.id)}
                        onToggle={event => {
                          if (event.target !== event.currentTarget) return;
                          if (event.currentTarget.open) openLogDetails.current.add(log.id);
                          else openLogDetails.current.delete(log.id);
                        }}
                      >
                        <summary className="cursor-pointer font-medium">
                          {'De\u011Fi\u015Fiklik detaylar\u0131'}
                        </summary>
                        <div className="mt-3 overflow-x-auto">
                          {changes.length ? (
                            <table className="w-full text-left text-sm">
                              <thead className="bg-slate-100">
                                <tr>
                                  <th className="p-3">Alan</th>
                                  <th className="p-3">{'Eski De\u011Fer'}</th>
                                  <th className="p-3">{'Yeni De\u011Fer'}</th>
                                </tr>
                              </thead>
                              <tbody>
                                {changes.map(change => (
                                  <tr key={change.key} className="border-b">
                                    <td className="p-3 font-medium">
                                      {change.label}
                                    </td>
                                    <td className="break-words p-3 text-red-700">
                                      {change.before}
                                    </td>
                                    <td className="break-words p-3 text-green-700">
                                      {change.after}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          ) : (
                            <p className="text-sm text-slate-500">
                              {'G\u00F6sterilecek alan de\u011Fi\u015Fikli\u011Fi yok.'}
                            </p>
                          )}
                        </div>

                        <details
                          className="mt-4 rounded-lg bg-slate-50 p-3"
                          open={openLogDetails.current.has(log.id + ':technical')}
                          onToggle={event => {
                            if (event.target !== event.currentTarget) return;
                            const key = log.id + ':technical';
                            if (event.currentTarget.open) openLogDetails.current.add(key);
                            else openLogDetails.current.delete(key);
                          }}
                        >
                          <summary className="cursor-pointer text-xs text-slate-500">
                            Teknik Kayıt (JSON)
                          </summary>

                          <pre className="mt-3 whitespace-pre-wrap break-all text-xs">
                            {JSON.stringify(log, null, 2)}
                          </pre>
                        </details>

                      </details>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {adminSection === 'hotels' && <AdminHotels />}
        {adminSection === 'applications' && (

          <div className="space-y-5">

            <nav className="flex flex-wrap gap-2">

              {([
                ['changes', 'Otel Bilgi Değişiklikleri'],
                ['photos', 'Fotoğraf Onayları']
              ] as const).map(([id, label]) => (

                <button
                  key={id}
                  type="button"
                  onClick={() => setApplicationTab(id)}
                  className={`rounded-lg border px-4 py-3 text-sm font-medium ${
                    applicationTab === id
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-700'
                  }`}
                >
                  {label}
                </button>

              ))}

            </nav>

            {applicationTab === 'changes' && <AdminHotelChanges />}

            {applicationTab === 'photos' && <AdminHotelPhotos />}

          </div>

        )}

        {!['dashboard', 'users', 'logs', 'hotels', 'applications'].includes(adminSection) && (
          <section className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <Settings size={32} className="mx-auto mb-4 text-slate-400" />
            <h3 className="font-bold">
              {adminMenu.find(item => item.id === adminSection)?.label}
            </h3>
            <p className="mt-2 text-sm text-slate-500">
              {'Bu mod\u00FCl sonraki geli\u015Ftirme a\u015Famas\u0131nda etkinle\u015Ftirilecektir.'}
            </p>
          </section>
        )}

        </main>
      </div>
    </dialog>
  );
}