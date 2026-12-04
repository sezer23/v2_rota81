import { useEffect, useState } from 'react';
import { RefreshCw, ClipboardList } from 'lucide-react';
import { supabase } from '../utils/supabase';

type ChangeRequest = {
  id: string;
  user_id: string;
  hotel_id: string | null;
  status: string;
  old_data: Record<string, unknown>;
  requested_data: Record<string, unknown>;
  review_note: string;
  submitted_at: string;
  reviewed_at: string | null;
};

const fields: Record<string, string> = {
  hotel_name: 'Otel Adı',
  city: 'İl',
  district: 'İlçe',
  address: 'Tesis Adresi',
  latitude: 'Enlem',
  longitude: 'Boylam',
  category: 'Tesis Kategorisi',
  star_rating: 'Yıldız Sayısı',
  google_place_id: 'Google Place ID'
};

const categories: Record<string, string> = {
  hotel: 'Otel',
  boutique: 'Butik Otel',
  resort: 'Resort Otel',
  apart: 'Apart Otel',
  thermal: 'Termal Otel',
  cave: 'Mağara Otel',
  pension: 'Pansiyon',
  holiday_village: 'Tatil Köyü',
  bungalow: 'Bungalov',
  other: 'Diğer'
};

const statuses: Record<string, string> = {
  pending: 'Onay Bekliyor',
  approved: 'Onaylandı',
  rejected: 'Reddedildi',
  cancelled: 'İptal Edildi'
};

function displayValue(key: string, value: unknown) {
  if (value === null || value === undefined || value === '') {
    return '-';
  }

  if (key === 'category') {
    return categories[String(value)] || String(value);
  }

  if (key === 'star_rating') {
    return String(value) + ' Yıldız';
  }

  return String(value);
}

function errorText(error: unknown) {
  if (error && typeof error === 'object' && 'message' in error) {
    return String(error.message);
  }

  return 'İşlem tamamlanamadı.';
}

function getChanges(request: ChangeRequest) {
  return Object.keys(fields)
    .filter(key =>
      JSON.stringify(request.old_data[key] ?? null) !==
      JSON.stringify(request.requested_data[key] ?? null)
    );
}

export function AdminHotelChanges() {
  const [requests, setRequests] = useState<ChangeRequest[]>([]);
  const [filter, setFilter] = useState('pending');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});

  async function load() {
    setLoading(true);
    setReady(false);

    try {
      if (!supabase) throw new Error('Supabase bağlantısı yok.');

      const staff = await supabase.rpc('rota81_is_staff');

      if (staff.error || staff.data !== true) {
        throw new Error('Yönetici yetkisi gerekli.');
      }

      const result = await supabase
        .from('rota81_hotel_change_requests')
        .select(
          'id,user_id,hotel_id,status,old_data,requested_data,review_note,submitted_at,reviewed_at'

        )
        .order('submitted_at', { ascending: false });

      if (result.error) throw result.error;

      setRequests((result.data || []) as ChangeRequest[]);
      setReady(true);

      return true;
    } catch (error) {
      setRequests([]);
      setSuccess(false);
      setMessage(errorText(error));

      return false;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function review(
    request: ChangeRequest,
    decision: 'approve' | 'reject'
  ) {
    if (!supabase || saving || loading || !ready) return;
    if (request.status !== 'pending') return;

    const note = (notes[request.id] || '').trim();

    setMessage('');
    setSuccess(false);

    if (decision === 'reject' && !note) {
      setMessage('Ret gerekçesi yazmanız gerekiyor.');
      return;
    }

    if (note.length > 1000) {
      setMessage('Açıklama en fazla 1000 karakter olabilir.');
      return;
    }

    const confirmation = decision === 'approve'
      ? 'Talep edilen değişiklikler onaylansın mı?'
      : 'Bu değişiklik talebi reddedilsin mi?';

    if (!window.confirm(confirmation)) return;

    setSaving(true);

    try {
      const staff = await supabase.rpc('rota81_is_staff');

      if (staff.error || staff.data !== true) {
        throw new Error('Yönetici yetkisi gerekli.');
      }

      const result = await supabase.rpc(
        'rota81_review_hotel_change',
        {
          p_request_id: request.id,
          p_decision: decision,
          p_note: note
        }
      );

      if (result.error) throw result.error;

      const loaded = await load();

      setSuccess(loaded);

      setMessage(
        loaded
          ? decision === 'approve'
            ? 'Değişiklik talebi onaylandı.'
            : 'Değişiklik talebi reddedildi.'
          : 'Karar kaydedildi ancak liste yenilenemedi.'
      );

      setNotes(previous => ({
        ...previous,
        [request.id]: ''
      }));
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setSaving(false);
    }
  }

  const filtered = requests.filter(request => {
    const query = search.trim().toLocaleLowerCase('tr-TR');

    const searchable = [
      request.old_data.hotel_name,
      request.requested_data.hotel_name,
      request.old_data.city,
      request.requested_data.city
    ].join(' ').toLocaleLowerCase('tr-TR');

    return (
      (filter === 'all' || request.status === filter) &&
      (!query || searchable.includes(query))
    );
  });

  return (
    <div className="space-y-5">

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Object.entries(statuses).map(([key, label]) => (
          <button
            key={key}
            type="button"
            disabled={loading || saving}
            onClick={() => setFilter(key)}
            className={
              'rounded-xl border bg-white p-4 text-left ' +
              (filter === key
                ? 'border-amber-500 ring-1 ring-amber-500'
                : 'border-slate-200')
            }
          >
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-2 text-3xl font-bold">
              {loading || !ready
                ? '-'
                : requests.filter(r => r.status === key).length}
            </p>
          </button>
        ))}
      </div>

      <section className="rounded-xl border bg-white p-5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h3 className="font-bold">Otel Değişiklik Talepleri</h3>
            <p className="text-sm text-slate-500">
              Tesis bilgilerindeki değişiklikleri inceleyin.
            </p>
          </div>

          <input
            aria-label="Otel ara"
            placeholder="Otel veya şehir ara..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="rounded-lg border px-3 py-2 text-sm"
          />

          <select
            aria-label="Talep durumu"
            value={filter}
            onChange={e => setFilter(e.target.value)}
            className="rounded-lg border px-3 py-2 text-sm"
          >
            <option value="all">Tüm Talepler</option>
            {Object.entries(statuses).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>

          <button
            type="button"
            aria-label="Talepleri yenile"
            disabled={loading || saving}
            onClick={() => {
              setMessage('');
              void load();
            }}
            className="rounded-lg border p-2"
          >
            <RefreshCw size={18} />
          </button>
        </div>

        {message && (
          <p
            role={success ? 'status' : 'alert'}
            className={'mt-4 rounded-lg p-3 text-sm ' +
              (success
                ? 'bg-emerald-50 text-emerald-800'
                : 'bg-rose-50 text-rose-800')}
          >
            {message}
          </p>
        )}

        {loading && (
          <p className="py-8 text-center text-sm">
            Talepler yükleniyor...
          </p>
        )}

        {!loading && ready && !filtered.length && (
          <div className="py-12 text-center text-slate-500">
            <ClipboardList size={32} className="mx-auto mb-3" />
            <p>Bu filtreye uygun talep bulunmuyor.</p>
          </div>
        )}

        {!loading && ready && (
          <div className="mt-5 space-y-4">
            {filtered.map(request => (
              <article
                key={request.id}
                className="overflow-hidden rounded-xl border"
              >
                <header className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-4">
                  <div>
                    <h4 className="font-bold">
                      {String(request.old_data.hotel_name || 'Otel')}
                    </h4>
                    <p className="text-sm text-slate-500">
                      {String(request.old_data.city || '')}
                      {' · '}
                      {new Date(request.submitted_at)
                        .toLocaleString('tr-TR')}
                    </p>
                  </div>

                  <span className={
                    'rounded-full px-3 py-1 text-xs font-semibold ' +
                    (request.status === 'pending'
                      ? 'bg-amber-100 text-amber-800'
                      : request.status === 'approved'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-700')
                  }>
                    {statuses[request.status] || request.status}
                  </span>
                </header>

                <div className="space-y-4 p-4">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b text-slate-500">
                        <tr>
                          <th className="p-3">Değişiklik</th>
                          <th className="p-3">Mevcut Bilgi</th>
                          <th className="p-3">Talep Edilen</th>
                        </tr>
                      </thead>
                      <tbody>
                        {getChanges(request).map(key => (
                          <tr key={key} className="border-b">
                            <td className="p-3 font-medium">
                              {fields[key]}
                            </td>
                            <td className="break-all p-3 text-rose-700">
                              {displayValue(key, request.old_data[key])}
                            </td>
                            <td className="break-all p-3 text-emerald-700">
                              {displayValue(key, request.requested_data[key])}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {request.status === 'pending' ? (
                    <>
                      <label className="block text-sm font-medium">
                        Yönetici Açıklaması
                        <textarea
                          rows={3}
                          maxLength={1000}
                          disabled={saving}
                          value={notes[request.id] || ''}
                          onChange={e => setNotes(previous => ({
                            ...previous,
                            [request.id]: e.target.value
                          }))}
                          placeholder="Ret işlemi için gerekçe zorunludur."
                          className="mt-2 w-full rounded-lg border p-3"
                        />
                      </label>

                      <div className="flex justify-end gap-3">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void review(request, 'reject')}
                          className="rounded-lg border border-rose-300 px-4 py-2 text-sm font-semibold text-rose-700 disabled:opacity-50"
                        >
                          Reddet
                        </button>

                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void review(request, 'approve')}
                          className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          Onayla
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="rounded-lg bg-slate-50 p-3 text-sm">
                      <p>
                        <strong>Karar tarihi: </strong>
                        {request.reviewed_at
                          ? new Date(request.reviewed_at)
                            .toLocaleString('tr-TR')
                          : '-'}
                      </p>
                      <p className="mt-2">
                        <strong>Yönetici açıklaması: </strong>
                        {request.review_note || '-'}
                      </p>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
