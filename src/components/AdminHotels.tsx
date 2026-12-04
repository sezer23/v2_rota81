import { useEffect, useState, type FormEvent } from 'react';
import { Hotel, Search, Plus, RefreshCw, Pencil } from 'lucide-react';
import { supabase } from '../utils/supabase';
import { HotelPartnerPanel } from './HotelPartnerPanel';
import { HotelPlaceSearch } from './HotelPlaceSearch';

const hotelCategories = [
  ['', 'Belirtilmemi\u015F'],
  ['hotel', 'Otel'],
  ['boutique', 'Butik otel'],
  ['resort', 'Resort otel'],
  ['apart', 'Apart otel'],
  ['thermal', 'Termal otel'],
  ['cave', 'Ma\u011Fara otel'],
  ['pension', 'Pansiyon'],
  ['holiday_village', 'Tatil k\u00F6y\u00FC'],
  ['bungalow', 'Bungalov'],
  ['other', 'Di\u011Fer']
] as const;

const starOptions = [
  ['', 'Belirtilmemi\u015F'],
  ...[1, 2, 3, 4, 5].map(n => [
    String(n), n + ' y\u0131ld\u0131z'
  ])
];

function classificationLabel(key: string, value: string) {
  const options = key === 'category'
    ? hotelCategories
    : starOptions;

  return options.find(option => option[0] === value)?.[1]
    || value || '-';
}

type HotelRow = {
  google_place_id: string | null;
  category: string | null;
  star_rating: number | null;
  id: string;
  name: string;
  city: string;
  district: string | null;
  address: string;
  latitude: number | null;
  longitude: number | null;
  phone: string;
  email: string | null;
  website: string;
  description: string;
  image_path: string;
  published: boolean;
  updated_at: string;
};

type PartnerForm = {
  google_place_id: string;
  category: string;
  star_rating: string;
  hotel_name: string;
  city: string;
  district: string;
  address: string;
  latitude: string;
  longitude: string;
  business_phone: string;
  business_email: string;
  website: string;
  legal_name: string;
  tax_office: string;
  tax_number: string;
  billing_address: string;
  contact_name: string;
  contact_position: string;
  contact_phone: string;
  contact_email: string;
};

const partnerGroups: {
  title: string;
  fields: [keyof PartnerForm, string][];
}[] = [
  {
    title: 'Tesis Bilgileri',
    fields: [
      ['hotel_name', 'Otel ad\u0131'],
      ['category', 'Tesis kategorisi'],
      ['star_rating', 'Y\u0131ld\u0131z say\u0131s\u0131'],
      ['city', '\u0130l'],
      ['district', '\u0130l\u00E7e'],
      ['address', 'A\u00E7\u0131k adres'],
      ['latitude', 'Enlem'],
      ['longitude', 'Boylam']
    ]
  },
  {
    title: 'Kurumsal \u0130leti\u015Fim',
    fields: [
      ['business_phone', 'Firma telefonu'],
      ['business_email', 'Kurumsal e-posta'],
      ['website', 'Web sitesi']
    ]
  },
  {
    title: 'Fatura Bilgileri',
    fields: [
      ['legal_name', 'Ticari unvan'],
      ['tax_office', 'Vergi dairesi'],
      ['tax_number', 'Vergi numaras\u0131'],
      ['billing_address', 'Fatura adresi']
    ]
  },
  {
    title: 'Sorumlu Ki\u015Fi',
    fields: [
      ['contact_name', 'Ad soyad'],
      ['contact_position', 'G\u00F6revi / unvan\u0131'],
      ['contact_phone', 'Telefon'],
      ['contact_email', 'E-posta']
    ]
  }
];

type Partner = {
  google_place_id: string | null;
  category: string | null;
  star_rating: number | null;
  user_id: string;
  hotel_id: string | null;
  hotel_name: string;
  city: string;
  district: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  business_phone: string | null;
  business_email: string | null;
  website: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  status: string;
};

type PrivateInfo = {
  user_id: string;
  legal_name: string;
  tax_office: string;
  tax_number: string;
  billing_address: string;
  contact_name: string;
  contact_position: string;
  contact_phone: string;
  contact_email: string;
};

type Section = 'catalog' | 'partners' | 'applications';

const emptyHotel = (): HotelRow => ({
  google_place_id: null,
  category: null,
  star_rating: null,
  id: '',
  name: '',
  city: '',
  district: '',
  address: '',
  latitude: null,
  longitude: null,
  phone: '',
  email: '',
  website: '',
  description: '',
  image_path: '',
  published: false,
  updated_at: ''
});

const fieldClass =
  'mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm';

const buttonClass =
  'rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:opacity-50';

const fields = [
  ['name', 'Otel ad\u0131'],
  ['city', '\u0130l'],
  ['district', '\u0130l\u00E7e'],
  ['address', 'Adres'],
  ['phone', 'Telefon'],
  ['email', 'E-posta'],
  ['website', 'Web sitesi'],
  ['image_path', 'Foto\u011Fraf yolu']
] as const;



const statusLabels: Record<string, string> = {
  pending: 'Onay bekliyor',
  approved: 'Onayland\u0131',
  rejected: 'Reddedildi'
};

function errorText(error: unknown) {
  return typeof error === 'object' &&
    error !== null && 'message' in error
    ? String(error.message)
    : 'İşlem tamamlanamadi.';
}

export function AdminHotels() {
  const [section, setSection] = useState<Section>('catalog');
  const [hotels, setHotels] = useState<HotelRow[]>([]);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [privateInfo, setPrivateInfo] = useState<PrivateInfo[]>([]);
  const [partnerEditing, setPartnerEditing] = useState<{
    userId: string;
    form: PartnerForm;
  } | null>(null);

  const [partnerTab, setPartnerTab] = useState(0);
  const [detailTab, setDetailTab] = useState(0);

  const [selectedPartner, setSelectedPartner] = useState('');
  const [editing, setEditing] = useState<HotelRow | null>(null);
  const [query, setQuery] = useState('');
  const [publication, setPublication] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [starFilter, setStarFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);
  const [userId, setUserId] = useState('');
  const [userEmail, setUserEmail] = useState('');

  async function load() {
    setLoading(true);
    setMessage('');
    setSuccess(false);

    try {
      if (!supabase) throw new Error('Supabase unavailable');

      const staff = await supabase.rpc('rota81_is_staff');

      if (staff.error || staff.data !== true) {
        throw new Error('Access denied');
      }

      const [auth, hotelResult, partnerResult, privateResult] =
        await Promise.all([
          supabase.auth.getUser(),
          supabase.from('rota81_hotels')
            .select('*').order('city').order('name'),
          supabase.from('rota81_hotel_partners')
            .select('google_place_id,user_id,hotel_id,hotel_name,city,district,address,latitude,longitude,business_phone,business_email,website,contact_name,contact_phone,contact_email,status,category,star_rating')
            .order('hotel_name'),
          supabase.from('rota81_business_private')
            .select('user_id,legal_name,tax_office,tax_number,billing_address,contact_name,contact_position,contact_phone,contact_email')
            .eq('business_type', 'hotel')
        ]);

      if (auth.error) throw auth.error;
      if (hotelResult.error) throw hotelResult.error;
      if (partnerResult.error) throw partnerResult.error;
      if (privateResult.error) throw privateResult.error;

      setUserId(auth.data.user?.id || '');
      setUserEmail(auth.data.user?.email || '');

      setHotels((hotelResult.data || []) as HotelRow[]);
      setPartners((partnerResult.data || []) as Partner[]);
      setPrivateInfo((privateResult.data || []) as PrivateInfo[]);

      return true;

    } catch (error) {
      setHotels([]);
      setPartners([]);
      setPrivateInfo([]);
      setUserId('');
      setUserEmail('');
      setEditing(null);
      setMessage(errorText(error));
      return false;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function togglePublication(hotel: HotelRow) {
    if (!supabase || saving || loading || editing || partnerEditing) return;

    const next = !hotel.published;

    if (!window.confirm(
      hotel.name + (next
        ? ' katalogda yay\u0131nlans\u0131n m\u0131?'
        : ' yay\u0131ndan kald\u0131r\u0131ls\u0131n m\u0131?')
    )) return;

    setSaving(true);
    setMessage('');
    setSuccess(false);

    try {
      const staff = await supabase.rpc('rota81_is_staff');

      if (staff.error || staff.data !== true) {
        throw new Error('Access denied');
      }

      const { error } = await supabase
        .from('rota81_hotels')
        .update({
          published: next,
          updated_at: new Date().toISOString()
        })
        .eq('id', hotel.id)
        .eq('updated_at', hotel.updated_at)
        .select('id')
        .single();

      if (error) throw error;

      const loaded = await load();

      setSuccess(loaded);
      setMessage(loaded
        ? (next
          ? 'Otel yay\u0131na al\u0131nd\u0131.'
          : 'Otel yay\u0131ndan kald\u0131r\u0131ld\u0131.')
        : 'Kay\u0131t tamamland\u0131 ancak liste yenilenemedi.');

    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setSaving(false);
    }
  }

  async function saveHotel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!supabase || !editing || saving) return;

    const { id, updated_at, ...values } = editing;

    const duplicate = hotels.find(hotel =>
      hotel.id !== id &&
      Boolean(values.google_place_id) &&
      hotel.google_place_id === values.google_place_id
    );

    if (duplicate) {
      setSuccess(false);
      setMessage(
        'Bu Google tesisi zaten kay\u0131tl\u0131: ' + duplicate.name
      );
      return;
    }

    if (!values.name.trim() || !values.city.trim()) {
      setSuccess(false);
      setMessage('Otel adı ve şehir zorunludur.');
      return;
    }

    const lat = values.latitude;
    const lng = values.longitude;

    if (
      (lat === null) !== (lng === null) ||
      (lat !== null && (!Number.isFinite(lat) || lat < -90 || lat > 90)) ||
      (lng !== null && (!Number.isFinite(lng) || lng < -180 || lng > 180))
    ) {
      setSuccess(false);
      setMessage('Koordinatları kontrol edin.');
      return;
    }

    setSaving(true);
    setMessage('');
    setSuccess(false);

    try {
      const payload = {
        ...values,
        name: values.name.trim(),
        city: values.city.trim(),
        updated_at: new Date().toISOString()
      };

      const result = id
        ? await supabase.from('rota81_hotels')
            .update(payload)
            .eq('id', id)
            .eq('updated_at', updated_at)
            .select('id,google_place_id').single()
        : await supabase.from('rota81_hotels')
            .insert(payload)
            .select('id,google_place_id').single();

      if (result.error) {
        if (result.error.code === '23505') {
          throw new Error(
            'Benzersiz kay\u0131t ihlali. Google Place ID ba\u015Fka bir otele ait olabilir.'
          );
        }

        throw result.error;
      }

      if (
        (result.data?.google_place_id ?? null) !==
        (payload.google_place_id ?? null)
      ) {
        throw new Error(
          'Google Place ID kaydi dogrulanamadi.'
        );
      }

      setEditing(null);

      const loaded = await load();

      setSuccess(loaded);
      setMessage(loaded
        ? 'Otel bilgileri kaydedildi.'
        : 'Kayıt tamamlandı ancak liste yenilenemedi.');

    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setSaving(false);
    }
  }

  async function openPartnerEditor(partnerId: string) {
    if (!supabase || saving || loading) return;

    setSaving(true);
    setMessage('');
    setSuccess(false);

    try {
      const staff = await supabase.rpc('rota81_is_staff');

      if (staff.error || staff.data !== true) {
        throw new Error('Access denied');
      }

      const [partnerResult, businessResult] = await Promise.all([
        supabase.from('rota81_hotel_partners')
          .select('*')
          .eq('user_id', partnerId)
          .single(),

        supabase.from('rota81_business_private')
          .select('*')
          .eq('user_id', partnerId)
          .eq('business_type', 'hotel')
          .maybeSingle()
      ]);

      if (partnerResult.error) throw partnerResult.error;
      if (businessResult.error) throw businessResult.error;

      const p = partnerResult.data;
      const b = businessResult.data;

      setPartnerEditing({
        userId: partnerId,
        form: {
          google_place_id: p.google_place_id || '',
          hotel_name: p.hotel_name || '',
          category: p.category || '',
          star_rating: String(p.star_rating ?? ''),
          city: p.city || '',
          district: p.district || '',
          address: p.address || '',
          latitude: String(p.latitude ?? ''),
          longitude: String(p.longitude ?? ''),
          business_phone: p.business_phone || '',
          business_email: p.business_email || '',
          website: p.website || '',
          legal_name: b?.legal_name || '',
          tax_office: b?.tax_office || '',
          tax_number: b?.tax_number || '',
          billing_address: b?.billing_address || '',
          contact_name: b?.contact_name || p.contact_name || '',
          contact_position: b?.contact_position || '',
          contact_phone: b?.contact_phone || p.contact_phone || '',
          contact_email: b?.contact_email || p.contact_email || ''
        }
      });

      setPartnerTab(0);

    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setSaving(false);
    }
  }

  async function savePartner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!supabase || !partnerEditing || saving) return;

    const form = partnerEditing.form;

    for (let i = 0; i < partnerGroups.length; i++) {
      for (const [key, label] of partnerGroups[i].fields) {
        if (key !== 'website' && key !== 'category' && key !== 'star_rating' && !form[key].trim()) {
          setPartnerTab(i);
          setSuccess(false);
          setMessage(label + ' zorunludur.');
          return;
        }
      }
    }

    const lat = Number(form.latitude);
    const lng = Number(form.longitude);

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 || lat > 90 ||
      lng < -180 || lng > 180
    ) {
      setPartnerTab(0);
      setSuccess(false);
      setMessage('Koordinatlar\u0131 kontrol edin.');
      return;
    }

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (
      !emailPattern.test(form.business_email.trim()) ||
      !emailPattern.test(form.contact_email.trim())
    ) {
      setPartnerTab(
        !emailPattern.test(form.business_email.trim()) ? 1 : 3
      );
      setSuccess(false);
      setMessage('E-posta adreslerini kontrol edin.');
      return;
    }

    setSaving(true);
    setMessage('');
    setSuccess(false);

    try {
      const { error } = await supabase.rpc(
        'rota81_admin_update_hotel_partner',
        {
          p_user_id: partnerEditing.userId,
          p_data: form
        }
      );

      if (error) throw error;

      setPartnerEditing(null);
      const loaded = await load();

      setSuccess(loaded);
      setMessage(loaded
        ? 'Firma bilgileri g\u00FCncellendi.'
        : 'Kay\u0131t tamamland\u0131 ancak liste yenilenemedi.');

    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setSaving(false);
    }
  }

  const filtered = hotels.filter(hotel =>
    (categoryFilter === 'all' ||
      (hotel.category ?? '') === categoryFilter) &&
    (starFilter === 'all' ||
      String(hotel.star_rating ?? '') === starFilter) &&
    (publication === 'all' ||
      hotel.published === (publication === 'published')) &&
    `${hotel.name} ${hotel.city} ${hotel.district || ''}`
      .toLocaleLowerCase('tr-TR')
      .includes(query.trim().toLocaleLowerCase('tr-TR'))
  );

  const stats = [
    ['Katalogdaki oteller', hotels.length],
    ['Otel üyelikleri', partners.length],
    ['Onay bekleyenler', partners.filter(p => p.status === 'pending').length],
    ['Yayındaki oteller', hotels.filter(h => h.published).length]
  ];

  const selectedInfo = privateInfo.find(
    p => p.user_id === selectedPartner
  );

  return (
    <div className="space-y-5">

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {stats.map(([label, count]) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-2 text-3xl font-bold">
              {loading || !userId ? '-' : count}
            </p>
          </div>
        ))}
      </div>

      <nav className="flex flex-wrap gap-2">
        {([
          ['catalog', 'Otel Kataloğu'],
          ['partners', 'Otel Üyelikleri'],
          ['applications', 'Otel Başvuruları']
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            disabled={saving || Boolean(editing) || Boolean(partnerEditing)}
            onClick={() => {
              setSection(id);
              setMessage('');
            }}
            className={buttonClass + (
              section === id
                ? ' bg-slate-900 text-white'
                : ' bg-white text-slate-700'
            )}
          >
            {label}
          </button>
        ))}
      </nav>

      {message && (
        <p role="status" className={
          'rounded-lg p-3 text-sm ' +
          (success
            ? 'bg-green-50 text-green-800'
            : 'bg-red-50 text-red-800')
        }>
          {message}
        </p>
      )}

      {section === 'catalog' && (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">

          <div className="flex flex-wrap items-center gap-3">
            <Hotel size={22} />
            <h3 className="mr-auto font-bold">Otel Kataloğu</h3>

            <button
              type="button"
              disabled={loading || saving || Boolean(editing) || !userId}
              onClick={() => setEditing(emptyHotel())}
              className="flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold disabled:opacity-50"
            >
              <Plus size={16} /> Yeni Otel
            </button>

            <button
              type="button"
              aria-label="Yenile"
              disabled={loading || saving || Boolean(editing)}
              onClick={() => void load()}
              className={buttonClass}
            >
              <RefreshCw size={16} />
            </button>
          </div>

          {editing && (
            <form onSubmit={saveHotel} className="space-y-4 rounded-xl border border-amber-200 bg-amber-50/30 p-4">

              <h3 className="font-bold">
                {editing.id ? 'Otel Düzenle' : 'Yeni Otel'}
              </h3>

              <HotelPlaceSearch
                key={editing.id || 'new-hotel'}
                disabled={saving}
                onMatch={placeId => {
                  const duplicate = hotels.find(hotel =>
                    hotel.id !== editing.id &&
                    hotel.google_place_id === placeId
                  );

                  if (duplicate) {
                    setSuccess(false);
                    setMessage(
                      'Bu Google tesisi zaten kay\u0131tl\u0131: ' + duplicate.name
                    );
                    window.alert(
                      'Bu Google tesisi zaten kay\u0131tl\u0131: ' + duplicate.name
                    );
                    return;
                  }

                  setEditing(current => current ? {
                    ...current,
                    google_place_id: placeId
                  } : null);

                  setMessage('');
                }}
              />

              <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                <h4 className="font-semibold">
                  {'Google E\u015Fle\u015Ftirmesi'}
                </h4>

                {editing.google_place_id ? (
                  <>
                    <p className="text-sm font-medium text-green-700">
                      {'Google tesisi se\u00E7ildi'}
                    </p>

                    <p className="break-all rounded-lg bg-slate-100 p-3 text-xs">
                      {editing.google_place_id}
                    </p>

                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        if (!window.confirm(
                          'Google e\u015Fle\u015Ftirmesi kald\u0131r\u0131ls\u0131n m\u0131?'
                        )) return;

                        setEditing(current => current ? {
                          ...current,
                          google_place_id: null
                        } : null);

                        setMessage('');
                      }}
                      className={buttonClass + ' text-red-700'}
                    >
                      {'E\u015Fle\u015Ftirmeyi Kald\u0131r'}
                    </button>
                  </>
                ) : (
                  <p className="text-sm text-slate-500">
                    {'Google tesisiyle e\u015Fle\u015Ftirilmemi\u015F.'}
                  </p>
                )}

                <p className="text-xs text-slate-500">
                  {'E\u015Fle\u015Ftirme Kaydet butonuna bas\u0131ld\u0131\u011F\u0131nda veritaban\u0131na i\u015Flenir.'}
                </p>
              </div>

              {message && (
                <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
                  {message}
                </p>
              )}

              <fieldset disabled={saving} className="grid gap-4 md:grid-cols-2">

                {fields.map(([key, label]) => (
                  <label key={key} className="text-sm font-medium">
                    {label}
                    <input
                      required={key === 'name' || key === 'city'}
                      value={editing[key] || ''}
                      onChange={e => setEditing({
                        ...editing,
                        [key]: e.target.value
                      })}
                      className={fieldClass}
                    />
                  </label>
                ))}

                <label className="text-sm font-medium">
                  Tesis kategorisi
                  <select
                    value={editing.category ?? ''}
                    onChange={e => setEditing({
                      ...editing,
                      category: e.target.value || null
                    })}
                    className={fieldClass}
                  >
                    {hotelCategories.map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </label>

                <label className="text-sm font-medium">
                  {'Y\u0131ld\u0131z say\u0131s\u0131'}
                  <select
                    value={editing.star_rating ?? ''}
                    onChange={e => setEditing({
                      ...editing,
                      star_rating: e.target.value
                        ? Number(e.target.value)
                        : null
                    })}
                    className={fieldClass}
                  >
                    {starOptions.map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </label>

                {(['latitude', 'longitude'] as const).map(key => (
                  <label key={key} className="text-sm font-medium">
                    {key === 'latitude' ? 'Enlem' : 'Boylam'}
                    <input
                      type="number"
                      step="any"
                      min={key === 'latitude' ? -90 : -180}
                      max={key === 'latitude' ? 90 : 180}
                      value={editing[key] ?? ''}
                      onChange={e => setEditing({
                        ...editing,
                        [key]: e.target.value === ''
                          ? null
                          : Number(e.target.value)
                      })}
                      className={fieldClass}
                    />
                  </label>
                ))}

                <label className="text-sm font-medium md:col-span-2">
                  {'A\u00E7\u0131klama'}
                  <textarea
                    rows={4}
                    value={editing.description}
                    onChange={e => setEditing({
                      ...editing,
                      description: e.target.value
                    })}
                    className={fieldClass}
                  />
                </label>

                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={editing.published}
                    onChange={e => setEditing({
                      ...editing,
                      published: e.target.checked
                    })}
                  />
                  Oteli katalogda yayınla
                </label>
              </fieldset>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setEditing(null)}
                  className={buttonClass}
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
                >
                  {saving ? 'Kaydediliyor...' : 'Kaydet'}
                </button>
              </div>
            </form>
          )}

          <div className="flex flex-wrap gap-3">
            <div className="flex flex-1 items-center gap-2 rounded-lg border border-slate-200 px-3">
              <Search size={16} />
              <input
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Otel veya şehir ara..."
                className="w-full py-2 text-sm outline-none"
              />
            </div>

            <select
              aria-label="Tesis kategorisi"
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value)}
              className={buttonClass}
            >
              <option value="all">{'T\u00FCm kategoriler'}</option>
              {hotelCategories.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>

            <select
              aria-label={'Y\u0131ld\u0131z say\u0131s\u0131'}
              value={starFilter}
              onChange={e => setStarFilter(e.target.value)}
              className={buttonClass}
            >
              <option value="all">{'T\u00FCm y\u0131ld\u0131zlar'}</option>
              {starOptions.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>

            <select
              value={publication}
              onChange={e => setPublication(e.target.value)}
              className={buttonClass}
            >
              <option value="all">Tüm oteller</option>
              <option value="published">Yayında</option>
              <option value="draft">Taslak</option>
            </select>
          </div>

          {loading ? (
            <p className="py-6 text-center text-sm text-slate-500">
              Yükleniyor...
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50">
                  <tr>
                    {['Otel', 'Şehir', 'Telefon', 'Üyelik', 'Yayın', 'İşlem'].map(label => (
                      <th key={label} className="p-3">{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(hotel => (
                    <tr key={hotel.id} className="border-t border-slate-200">
                      <td className="p-3">
                        <p className="font-semibold">{hotel.name}</p>

                        {hotel.google_place_id ? (
                          <p className="mt-1 text-xs font-medium text-green-700">
                            {'Google ile e\u015Fle\u015Ftirilmi\u015F'}
                          </p>
                        ) : (
                          <p className="mt-1 text-xs text-slate-400">
                            {'Google e\u015Fle\u015Ftirmesi yok'}
                          </p>
                        )}
                        <p className="text-xs text-slate-500">
                          {classificationLabel('category', hotel.category || '')}
                        </p>
                        {hotel.star_rating != null && (
                          <p className="text-sm text-amber-600">
                            {'\u2605'.repeat(hotel.star_rating)}
                          </p>
                        )}
                      </td>
                      <td className="p-3">{hotel.city}</td>
                      <td className="p-3">{hotel.phone || '-'}</td>
                      <td className="p-3">
                        {partners.some(p => p.hotel_id === hotel.id)
                          ? 'Bağlı hesap'
                          : 'Bağımsız kayıt'}
                      </td>
                      <td className="p-3">
                        {hotel.published ? 'Yayında' : 'Taslak'}
                      </td>
                      <td className="p-3">
                        <button
                          type="button"
                          disabled={saving || Boolean(editing) || Boolean(partnerEditing)}
                          onClick={() => setEditing({ ...hotel })}
                          className={buttonClass}
                        >
                          <Pencil size={14} className="mr-1 inline" />
                          Düzenle
                        </button>

                        <button
                          type="button"
                          disabled={loading || saving || Boolean(editing) || Boolean(partnerEditing)}
                          onClick={() => void togglePublication(hotel)}
                          className={buttonClass + (
                            hotel.published
                              ? ' ml-2 bg-amber-50 text-amber-800'
                              : ' ml-2 bg-green-50 text-green-800'
                          )}
                        >
                          {hotel.published
                            ? 'Yay\u0131ndan Kald\u0131r'
                            : 'Yay\u0131na Al'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {!filtered.length && (
                <p className="py-6 text-center text-sm text-slate-500">
                  Otel bulunamadı.
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {section === 'partners' && (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="font-bold">Otel Üyelikleri</h3>

          {partnerEditing && (
            <form
              noValidate
              onSubmit={savePartner}
              className="space-y-5 rounded-xl border border-amber-200 bg-amber-50/30 p-5"
            >
              <div>
                <h3 className="text-lg font-bold">
                  {'Otel \u00DCyeli\u011Fini D\u00FCzenle'}
                </h3>
                <p className="text-sm text-slate-500">
                  {partnerEditing.form.hotel_name}
                </p>
              </div>

              <nav className="flex flex-wrap gap-2">
                {partnerGroups.map((group, index) => (
                  <button
                    key={group.title}
                    type="button"
                    disabled={saving}
                    onClick={() => setPartnerTab(index)}
                    className={buttonClass + (
                      partnerTab === index
                        ? ' bg-slate-900 text-white'
                        : ' bg-white'
                    )}
                  >
                    {group.title}
                  </button>
                ))}
              </nav>

              {partnerTab === 0 && (
                <div className="space-y-3">

                  <HotelPlaceSearch
                    key={partnerEditing.userId}
                    disabled={saving}
                    onMatch={placeId => {
                      setPartnerEditing(current => current ? {
                        ...current,
                        form: {
                          ...current.form,
                          google_place_id: placeId
                        }
                      } : null);
                    }}
                  />

                  <div className="space-y-2 rounded-xl border bg-white p-4">
                    <h4 className="font-semibold">
                      {'Google E\u015Fle\u015Ftirmesi'}
                    </h4>

                    <p className="break-all text-sm">
                      {partnerEditing.form.google_place_id ||
                        'Google kaydi bulunmuyor.'}
                    </p>

                    {partnerEditing.form.google_place_id && (
                      <button
                        type="button"
                        disabled={saving}
                        className={buttonClass + ' text-red-700'}
                        onClick={() => {
                          setPartnerEditing(current => current ? {
                            ...current,
                            form: {
                              ...current.form,
                              google_place_id: ''
                            }
                          } : null);
                        }}
                      >
                        {'E\u015Fle\u015Ftirmeyi Kald\u0131r'}
                      </button>
                    )}

                    <p className="text-xs text-slate-500">
                      {'Onaylanm\u0131\u015F otellerde katalog kayd\u0131 ile ayn\u0131 Google tesisi se\u00E7ilmelidir.'}
                    </p>

                    <p className="text-xs text-slate-500">
                      {'De\u011Fi\u015Fiklikleri Kaydet butonuna basmay\u0131 unutmay\u0131n.'}
                    </p>
                  </div>

                </div>
              )}

              <fieldset
                disabled={saving}
                className="grid gap-4 md:grid-cols-2"
              >
                {partnerGroups[partnerTab].fields.map(([key, label]) => (
                  <label key={key} className="text-sm font-medium">
                    {label}
                    {key !== 'website' && key !== 'category' && key !== 'star_rating' && (
                      <span className="ml-1 text-red-500">*</span>
                    )}

                    {key === 'category' || key === 'star_rating' ? (
                      <select
                        value={partnerEditing.form[key]}
                        onChange={e => {
                          const value = e.target.value;
                          setPartnerEditing(current => current ? {
                            ...current,
                            form: { ...current.form, [key]: value }
                          } : null);
                        }}
                        className={fieldClass}
                      >
                        {(key === 'category' ? hotelCategories : starOptions)
                          .map(([value, text]) => (
                            <option key={value} value={value}>{text}</option>
                          ))}
                      </select>
                    ) : (
                    <input
                      type={
                        key === 'latitude' || key === 'longitude'
                          ? 'number'
                          : key.endsWith('email')
                            ? 'email'
                            : key.endsWith('phone')
                              ? 'tel'
                              : 'text'
                      }
                      step={
                        key === 'latitude' || key === 'longitude'
                          ? 'any'
                          : undefined
                      }
                      value={partnerEditing.form[key]}
                      onChange={e => {
                        const value = e.target.value;

                        setPartnerEditing(current => current ? {
                          ...current,
                          form: {
                            ...current.form,
                            [key]: value
                          }
                        } : null);
                      }}
                      className={fieldClass}
                    />
                    )}
                  </label>
                ))}
              </fieldset>

              <p className="rounded-lg bg-slate-100 p-3 text-sm text-slate-600">
                {'De\u011Fi\u015Fiklikler y\u00F6netici i\u015Flem ge\u00E7mi\u015Fine kaydedilecektir.'}
              </p>

              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setPartnerEditing(null);
                    setMessage('');
                  }}
                  className={buttonClass}
                >
                  {'Vazge\u00E7'}
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {saving
                    ? 'Kaydediliyor...'
                    : 'De\u011Fi\u015Fiklikleri Kaydet'}
                </button>
              </div>
            </form>
          )}

          {partners.map(partner => (
            <div key={partner.user_id} className="rounded-lg border border-slate-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold">{partner.hotel_name}</p>
                  <p className="text-sm text-slate-500">
                    {partner.city} - {statusLabels[partner.status] || partner.status}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={saving || loading || Boolean(partnerEditing)}
                  onClick={() => void openPartnerEditor(partner.user_id)}
                  className="flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50"
                >
                  <Pencil size={14} />
                  {'D\u00FCzenle'}
                </button>

                <button
                  type="button"
                  disabled={loading || saving || Boolean(partnerEditing)}
                  aria-expanded={selectedPartner === partner.user_id}
                  onClick={() => {
                    setSelectedPartner(
                      selectedPartner === partner.user_id
                        ? ''
                        : partner.user_id
                    );
                    setDetailTab(0);
                  }}
                  className={buttonClass}
                >
                  {selectedPartner === partner.user_id
                    ? 'Detaylar\u0131 Gizle'
                    : '\u00DCyelik Detaylar\u0131'}
                </button>
              </div>

              {selectedPartner === partner.user_id && (
                <div className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-5">

                  <div>
                    <h4 className="font-semibold">
                      {'\u00DCyelik Detaylar\u0131'}
                    </h4>
                    <p className="mt-1 text-xs text-slate-500">
                      {'Kay\u0131tl\u0131 firma ve tesis bilgileri'}
                    </p>
                  </div>

                  <nav className="flex flex-wrap gap-2">
                    {partnerGroups.map((group, index) => (
                      <button
                        key={group.title}
                        type="button"
                        aria-pressed={detailTab === index}
                        onClick={() => setDetailTab(index)}
                        className={buttonClass + (
                          detailTab === index
                            ? ' bg-slate-900 text-white'
                            : ' bg-white text-slate-700'
                        )}
                      >
                        {group.title}
                      </button>
                    ))}
                  </nav>

                  {loading ? (
                    <p className="text-sm text-slate-500">
                      {'Y\u00FCkleniyor...'}
                    </p>
                  ) : (
                    <div className="grid gap-3 md:grid-cols-2">
                      {partnerGroups[detailTab].fields.map(([key, label]) => {

                        const values: PartnerForm = {
                          google_place_id: partner.google_place_id || '',
                          hotel_name: partner.hotel_name || '',
                          category: partner.category || '',
                          star_rating: String(partner.star_rating ?? ''),
                          city: partner.city || '',
                          district: partner.district || '',
                          address: partner.address || '',
                          latitude: String(partner.latitude ?? ''),
                          longitude: String(partner.longitude ?? ''),
                          business_phone: partner.business_phone || '',
                          business_email: partner.business_email || '',
                          website: partner.website || '',
                          legal_name: selectedInfo?.legal_name || '',
                          tax_office: selectedInfo?.tax_office || '',
                          tax_number: selectedInfo?.tax_number || '',
                          billing_address: selectedInfo?.billing_address || '',
                          contact_name: selectedInfo?.contact_name || partner.contact_name || '',
                          contact_position: selectedInfo?.contact_position || '',
                          contact_phone: selectedInfo?.contact_phone || partner.contact_phone || '',
                          contact_email: selectedInfo?.contact_email || partner.contact_email || ''
                        };

                        return (
                          <div
                            key={key}
                            className="rounded-lg border border-slate-200 bg-white p-3"
                          >
                            <p className="text-xs text-slate-500">
                              {key === 'address'
                                ? 'Tesis adresi'
                                : label}
                            </p>
                            <p className="mt-1 whitespace-pre-wrap break-words text-sm font-medium">
                              {key === 'category' || key === 'star_rating'
                                  ? classificationLabel(key, values[key])
                                  : values[key] || '-'}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {!loading && !selectedInfo && detailTab >= 2 && (
                    <p className="text-sm text-amber-700">
                      {'Firma kayd\u0131 eksik veya bulunamad\u0131.'}
                    </p>
                  )}

                  <div className="flex justify-end border-t border-slate-200 pt-3">
                    <button
                      type="button"
                      disabled={loading || saving || Boolean(partnerEditing)}
                      onClick={() => void openPartnerEditor(partner.user_id)}
                      className={buttonClass + ' bg-white'}
                    >
                      <Pencil size={14} className="mr-1 inline" />
                      {'Bilgileri D\u00FCzenle'}
                    </button>
                  </div>

                </div>
              )}
            </div>
          ))}

          {!partners.length && (
            <p className="text-sm text-slate-500">Otel üyeliği bulunamadı.</p>
          )}
        </section>
      )}

      {section === 'applications' && userId && (
        <HotelPartnerPanel
          userId={userId}
          userEmail={userEmail}
          isStaff={true}
          hotels={hotels}
          privateInfo={privateInfo}
          onReview={() => void load()}
        />
      )}

    </div>
  );
}