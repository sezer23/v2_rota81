import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '../utils/supabase';
import { HotelPlaceSearch } from './HotelPlaceSearch';

type Props = {
  userId: string;
  onClose: () => void;
};

type Field = {
  key: string;
  label: string;
  type?: string;
};

type ChangeRequest = {
  id: string;
  status: string;
  submitted_at: string;
  review_note: string;
  old_data: Record<string, unknown>;
  requested_data: Record<string, unknown>;
};

const groups: { title: string; fields: Field[] }[] = [
  {
    title: 'Tesis Bilgileri',
    fields: [
      { key: 'hotel_name', label: 'Otel Adı' },
      { key: 'city', label: 'İl' },
      { key: 'district', label: 'İlçe' },
      { key: 'address', label: 'Tesis Adresi' },
      { key: 'latitude', label: 'Enlem', type: 'number' },
      { key: 'longitude', label: 'Boylam', type: 'number' },
      { key: 'category', label: 'Tesis Kategorisi' },
      { key: 'star_rating', label: 'Yıldız Sayısı' }
    ]
  },
  {
    title: 'Kurumsal İletişim',
    fields: [
      { key: 'business_phone', label: 'Kurumsal Telefon', type: 'tel' },
      { key: 'business_email', label: 'Kurumsal E-posta', type: 'email' },
      { key: 'website', label: 'Web Sitesi' }
    ]
  },
  {
    title: 'Fatura Bilgileri',
    fields: [
      { key: 'legal_name', label: 'Ticari Unvan' },
      { key: 'tax_office', label: 'Vergi Dairesi' },
      { key: 'tax_number', label: 'Vergi Numarası' },
      { key: 'billing_address', label: 'Fatura Adresi' }
    ]
  },
  {
    title: 'Sorumlu Kişi',
    fields: [
      { key: 'contact_name', label: 'Ad Soyad' },
      { key: 'contact_position', label: 'Görevi' },
      { key: 'contact_phone', label: 'Telefon', type: 'tel' },
      { key: 'contact_email', label: 'E-posta', type: 'email' }
    ]
  }
];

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

const inputClass =
  'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100';

const buttonClass =
  'rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50';

const criticalKeys = [
  ...groups[0].fields.map(field => field.key),
  'google_place_id'
];

const directKeys = groups.slice(1)
  .flatMap(group => group.fields.map(field => field.key));

function errorText(error: unknown) {
  if (error && typeof error === 'object' && 'message' in error) {
    return String(error.message);
  }
  return 'İşlem tamamlanamadı.';
}

export function HotelProfileEditor({ userId, onClose }: Props) {
  const [tab, setTab] = useState(0);
  const [form, setForm] = useState<Record<string, string>>({});
  const [original, setOriginal] = useState<Record<string, string>>({});
  const [requests, setRequests] = useState<ChangeRequest[]>([]);
  const [status, setStatus] = useState('');
  const [active, setActive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    const client = supabase;
    if (!client) {
      setLoading(false);
      setMessage('Supabase bağlantısı bulunamadı.');
      return;
    }

    let cancelled = false;

    async function load() {
      try {
        const [partner, business, changes, profile] = await Promise.all([
          client!.from('rota81_hotel_partners')
            .select('*').eq('user_id', userId).single(),

          client!.from('rota81_business_private')
            .select('*').eq('user_id', userId)
            .eq('business_type', 'hotel').single(),

          client!.from('rota81_hotel_change_requests')
            .select('id,status,submitted_at,review_note,old_data,requested_data')
            .eq('user_id', userId)
            .order('submitted_at', { ascending: false })
            .limit(50),

          client!.from('rota81_user_profiles')
            .select('account_type,status')
            .eq('user_id', userId).single()
        ]);

        if (cancelled) return;

        for (const result of [partner, business, changes, profile]) {
          if (result.error) throw result.error;
        }

        const values: Record<string, string> = {};

        for (const key of criticalKeys) {
          values[key] = String(partner.data?.[key] ?? '');
        }

        for (const key of directKeys) {
          const source = groups[1].fields.some(f => f.key === key)
            ? partner.data
            : business.data;

          values[key] = String(source?.[key] ?? '');
        }

        setForm(values);
        setOriginal(values);
        setStatus(partner.data.status);
        setRequests((changes.data || []) as ChangeRequest[]);
        setActive(
          profile.data?.account_type === 'hotel' &&
          profile.data?.status === 'active'
        );
        setReady(true);
      } catch (error) {
        if (!cancelled) setMessage(errorText(error));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();

    return () => { cancelled = true; };
  }, [userId]);

  const pending = requests.some(r => r.status === 'pending');

  const canDirect = ready && active &&
    ['pending', 'approved'].includes(status);

  const canCritical = ready && active &&
    status === 'approved' && !pending;

  function update(key: string, value: string) {
    setForm(previous => ({ ...previous, [key]: value }));
    setMessage('');
  }

  function changed(keys: string[]) {
    return keys.some(key => form[key] !== original[key]);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!supabase || saving || !ready || tab === 4) return;

    const critical = tab === 0;

    if (critical ? !canCritical : !canDirect) return;

    const keys = critical ? criticalKeys : directKeys;

    if (!changed(keys)) {
      setSuccess(false);
      setMessage('Herhangi bir değişiklik yapılmadı.');
      return;
    }

    const payload = Object.fromEntries(
      keys
        .filter(key => !critical || form[key] !== original[key])
        .map(key => [key, (form[key] || '').trim()])
    );

    if (critical && !window.confirm(
      'Tesis değişiklikleri yönetici onayına gönderilsin mi?'
    )) return;

    setSaving(true);
    setMessage('');
    setSuccess(false);

    try {
      const result = await supabase.rpc(
        critical
          ? 'rota81_request_hotel_change'
          : 'rota81_update_own_hotel_profile',
        { p_data: payload }
      );

      if (result.error) throw result.error;

      if (critical) {
        setRequests(previous => [{
          id: String(result.data),
          status: 'pending',
          submitted_at: new Date().toISOString(),
          review_note: '',
          old_data: Object.fromEntries(
            criticalKeys.map(key => [key, original[key]])
          ),
          requested_data: Object.fromEntries(
            criticalKeys.map(key => [key, form[key]])
          )
        }, ...previous]);

        setForm(previous => ({
          ...previous,
          ...Object.fromEntries(
            criticalKeys.map(key => [key, original[key]])
          )
        }));

        setTab(4);
        setMessage('Değişiklik talebiniz yöneticiye gönderildi.');
      } else {
        setOriginal(previous => ({
          ...previous,
          ...payload
        }));
        setMessage('Profil bilgileriniz kaydedildi.');
      }

      setSuccess(true);
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setSaving(false);
    }
  }

  function renderField(field: Field) {
    const disabled = saving ||
      (tab === 0 ? !canCritical : !canDirect);

    return (
      <label key={field.key} className="text-sm font-medium text-slate-700">
        {field.label}

        {field.key === 'category' ? (
          <select
            className={inputClass}
            disabled={disabled}
            value={form[field.key] || ''}
            onChange={e => update(field.key, e.target.value)}
          >
            <option value="">Belirtilmemiş</option>
            {Object.entries(categories).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        ) : field.key === 'star_rating' ? (
          <select
            className={inputClass}
            disabled={disabled}
            value={form[field.key] || ''}
            onChange={e => update(field.key, e.target.value)}
          >
            <option value="">Belirtilmemiş</option>
            {[1, 2, 3, 4, 5].map(star => (
              <option key={star} value={star}>{star} Yıldız</option>
            ))}
          </select>
        ) : (
          <input
            className={inputClass}
            type={field.type || 'text'}
            step={field.type === 'number' ? 'any' : undefined}
            disabled={disabled}
            required={field.key !== 'website'}
            maxLength={1000}
            value={form[field.key] || ''}
            onChange={e => update(field.key, e.target.value)}
          />
        )}
      </label>
    );
  }

  return (
    <div className="space-y-5 rounded-xl border bg-slate-50 p-5">

      <header className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold">Otel Profilini Düzenle</h3>
          <p className="text-sm text-slate-500">
            {original.hotel_name}
          </p>
        </div>

        <button
          type="button"
          disabled={saving}
          className={buttonClass + ' border bg-white'}
          onClick={() => {
            if (
              !changed([...criticalKeys, ...directKeys]) ||
              window.confirm('Kaydedilmemiş değişiklikler silinsin mi?')
            ) onClose();
          }}
        >
          Kapat
        </button>
      </header>

      {message && (
        <p role={success ? 'status' : 'alert'}
          className={'rounded-lg p-3 text-sm ' +
            (success
              ? 'bg-emerald-50 text-emerald-800'
              : 'bg-rose-50 text-rose-800')}>
          {message}
        </p>
      )}

      {loading && <p>Profil bilgileri yükleniyor...</p>}

      {!loading && ready && (
        <>
          <nav className="flex flex-wrap gap-2 border-b pb-3">
            {[...groups.map(g => g.title), 'Değişiklik Taleplerim']
              .map((title, index) => (
                <button
                  key={title}
                  type="button"
                  disabled={saving}
                  onClick={() => setTab(index)}
                  className={buttonClass + (
                    tab === index
                      ? ' bg-slate-900 text-white'
                      : ' border bg-white text-slate-700'
                  )}
                >
                  {title}
                </button>
              ))}
          </nav>

          {!active && (
            <p className="rounded-lg bg-amber-50 p-3 text-sm">
              Hesabınız düzenleme işlemlerine açık değil.
            </p>
          )}

          {tab === 4 ? (
            <div className="space-y-3">
              {!requests.length && (
                <p className="text-sm text-slate-500">
                  Henüz değişiklik talebiniz bulunmuyor.
                </p>
              )}

              {requests.map(request => (
                <article key={request.id}
                  className="space-y-2 rounded-lg border bg-white p-4">
                  <div className="flex justify-between gap-3">
                    <strong>{statuses[request.status] || request.status}</strong>
                    <span className="text-xs text-slate-500">
                      {new Date(request.submitted_at).toLocaleString('tr-TR')}
                    </span>
                  </div>

                  {criticalKeys.filter(key =>
                    String(request.old_data[key] ?? '') !==
                    String(request.requested_data[key] ?? '')
                  ).map(key => (
                    <div key={key} className="border-t pt-2 text-sm">
                      <strong>
                        {groups[0].fields.find(f => f.key === key)?.label ||
                          'Google Place ID'}
                      </strong>
                      <p className="break-all text-slate-500">
                        Eski: {String(request.old_data[key] ?? '-')}
                      </p>
                      <p className="break-all">
                        Yeni: {String(request.requested_data[key] ?? '-')}
                      </p>
                    </div>
                  ))}

                  {request.review_note && (
                    <p className="text-sm">
                      Yönetici notu: {request.review_note}
                    </p>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <form onSubmit={save} className="space-y-4">

              {tab === 0 && (
                <>
                  <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                    {pending
                      ? 'Bekleyen bir değişiklik talebiniz bulunuyor.'
                      : status !== 'approved'
                        ? 'Tesis bilgileri üyelik onayından sonra düzenlenebilir.'
                        : 'Tesis değişiklikleri yönetici onayı gerektirir.'}
                  </p>

                  {canCritical && (
                    <HotelPlaceSearch
                      disabled={saving}
                      onMatch={placeId => update('google_place_id', placeId)}
                    />
                  )}

                  <div className="rounded-lg border bg-white p-3">
                    <strong className="text-sm">Google Eşleştirmesi</strong>
                    <p className="mt-2 break-all text-sm">
                      {form.google_place_id || 'Eşleştirme bulunmuyor.'}
                    </p>

                    {canCritical && form.google_place_id && (
                      <button
                        type="button"
                        disabled={saving}
                        className="mt-2 text-sm font-semibold text-rose-700"
                        onClick={() => update('google_place_id', '')}
                      >
                        Eşleştirmeyi Kaldır
                      </button>
                    )}
                  </div>
                </>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                {groups[tab].fields.map(renderField)}
              </div>

              {tab !== 0 && (
                <p className="text-xs text-slate-500">
                  Kaydet butonu kurumsal iletişim, fatura ve
                  sorumlu kişi bilgilerini birlikte kaydeder.
                </p>
              )}

              <button
                type="submit"
                disabled={saving ||
                  (tab === 0 ? !canCritical : !canDirect)}
                className={buttonClass + ' bg-slate-900 text-white'}
              >
                {saving
                  ? 'Kaydediliyor...'
                  : tab === 0
                    ? 'Onaya Gönder'
                    : 'Değişiklikleri Kaydet'}
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}