import { HotelPhotoManager } from './HotelPhotoManager';
import { useEffect, useState, type FormEvent } from 'react';
import { PROVINCE_BY_NAME } from '../data/turkeyCatalog';
import type { HotelListing } from '../types';
import { supabase } from '../utils/supabase';
import { HotelProfileEditor } from './HotelProfileEditor';

type Application = {
  category: string | null;
  star_rating: number | null;
  district: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  business_phone: string | null;
  business_email: string | null;
  website: string | null;
  user_id: string;
  hotel_id: string | null;
  hotel_name: string;
  city: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  status: 'pending' | 'approved' | 'rejected';
  review_note: string;
  submitted_at: string;
};

type HotelSummary = Pick<HotelListing, 'id' | 'name' | 'city' | 'address' | 'description' | 'published'>;
type BusinessDetails = {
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

const categoryLabels: Record<string, string> = {
  hotel: 'Otel',
  boutique: 'Butik otel',
  resort: 'Resort otel',
  apart: 'Apart otel',
  thermal: 'Termal otel',
  cave: 'Ma\u011Fara otel',
  pension: 'Pansiyon',
  holiday_village: 'Tatil k\u00F6y\u00FC',
  bungalow: 'Bungalov',
  other: 'Di\u011Fer'
};

type Props = {
  privateInfo?: BusinessDetails[];
  userId: string;
  userEmail: string;
  isStaff: boolean;
  hotels: HotelSummary[];
  onReview: () => void;
};

const provinces = Object.keys(PROVINCE_BY_NAME).sort((a, b) => a.localeCompare(b, 'tr'));
const statusLabels = { pending: 'İncelemede', approved: 'Onaylandı', rejected: 'Reddedildi' };
const fieldClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const actionClass = 'rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50';

export function HotelPartnerPanel({ userId, userEmail, isStaff, hotels, onReview, privateInfo = [] }: Props) {
  const [applications, setApplications] = useState<Application[]>([]);
  const [profileEditing, setProfileEditing] = useState(false);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let cancelled = false;
    setLoading(true);
    setLoadError('');

    async function load() {
      const query = client!.from('rota81_hotel_partners')
        .select('user_id, hotel_id, hotel_name, city, contact_name, contact_email, contact_phone, status, review_note, submitted_at, category, star_rating, district, address, latitude, longitude, business_phone, business_email, website')
        .order('submitted_at', { ascending: false });
      const { data, error } = await (isStaff ? query : query.eq('user_id', userId));
      if (cancelled) return;
      if (error) {
        const message = ['42P01', 'PGRST205'].includes(error.code)
          ? 'Otel başvuruları henüz kurulmamış. Rota81 personeliyle iletişime geçin.'
          : error.message;
        setLoadError(message);
      } else {
        setApplications(data as Application[]);
      }
      setLoading(false);
    }
    void load();
    return () => { cancelled = true; };
  }, [isStaff, userId, revision]);

  const application = applications[0];
  const linkedHotel = hotels.find((hotel) => hotel.id === application?.hotel_id);
  const linkedIds = new Set(applications.map((item) => item.hotel_id));

  useEffect(() => { setProfileEditing(false); }, [userId, isStaff]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || saving) return;
    const form = new FormData(event.currentTarget);
    setActionError('');
    setSaving(true);
    try {
      const { error } = await supabase.rpc('rota81_submit_hotel_partner', {
        p_hotel_name: String(form.get('hotel_name') || '').trim(),
        p_city: String(form.get('city') || ''),
        p_contact_name: String(form.get('contact_name') || '').trim(),
        p_contact_phone: String(form.get('contact_phone') || '').trim(),
      });
      if (error) {
        setActionError(error.message);
        return;
      }
      setLoading(true);
      setRevision((value) => value + 1);
    } finally {
      setSaving(false);
    }
  }

  async function review(event: FormEvent<HTMLFormElement>, item: Application) {
    event.preventDefault();
    if (!supabase || saving || !isStaff) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const decision = submitter instanceof HTMLButtonElement ? submitter.value : '';
    if (decision !== 'approve' && decision !== 'reject') return;
    const form = new FormData(event.currentTarget);
    const note = String(form.get('review_note') || '').trim();
    if (decision === 'reject' && !note) {
      setActionError('Başvuruyu reddetmek için gerekçe yazın.');
      return;
    }
    setActionError('');
    setSaving(true);
    try {
      const { error } = await supabase.rpc('rota81_review_hotel_partner', {
        p_user_id: item.user_id,
        p_submitted_at: item.submitted_at,
        p_decision: decision,
        p_hotel_id: form.get('hotel_id') || null,
        p_note: note,
      });
      if (error) {
        setActionError(error.message);
        return;
      }
      setLoading(true);
      setRevision((value) => value + 1);
      onReview();
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold">{isStaff ? 'Otel Başvuruları' : 'Otel Hesabım'}</h2>
        <button type="button" disabled={loading || saving} onClick={() => {
          setActionError('');
          setRevision((value) => value + 1);
          onReview();
        }} className={`${actionClass} border border-slate-200 text-slate-700`}>Yenile</button>
      </header>

      {!isStaff && !loading && !loadError &&
        application?.user_id === userId &&
        ['approved', 'pending'].includes(application.status) && (
          profileEditing ? (
            <HotelProfileEditor
              key={userId}
              userId={userId}
              onClose={() => {
                setProfileEditing(false);
                setRevision(value => value + 1);
                onReview();
              }}
            />
          ) : (
            <button
              type="button"
              className={`${actionClass} bg-slate-900 text-white`}
              onClick={() => setProfileEditing(true)}
            >
              {'D\u00FCzenle'}
            </button>
          )
        )}

      {!isStaff &&
        !loading &&
        !loadError &&
        application?.user_id === userId &&
        application.status === 'approved' &&
        application.hotel_id && (
          <HotelPhotoManager
            key={`${userId}:${application.hotel_id}`}
            hotelId={application.hotel_id}
            userId={userId}
          />
        )}

{(loadError || actionError) && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{loadError || actionError}</p>}
      {loading ? <p role="status" className="text-sm text-slate-600">Başvurular yükleniyor…</p> : !loadError && (
        isStaff ? (
          applications.length ? <div className="space-y-3">{applications.map((item) => (
            <article key={`${item.user_id}-${item.submitted_at}`} className="space-y-3 rounded-lg border border-slate-200 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{item.hotel_name} · {item.city}</h3>
                  <p className="mt-1 break-words text-sm text-slate-600">{item.contact_name} · {item.contact_email} · {item.contact_phone}</p>
                </div>
                <span className="text-sm font-medium text-amber-800">{statusLabels[item.status]}</span>
              </div>
              {item.review_note && <p className="whitespace-pre-wrap text-sm text-slate-700">{item.review_note}</p>}
              {item.status === 'approved' && <p className="text-sm text-slate-600">Bağlı katalog kaydı: {hotels.find((hotel) => hotel.id === item.hotel_id)?.name || item.hotel_name}</p>}
              <div className="text-sm text-slate-600">
  {categoryLabels[item.category || ''] || 'Kategori belirtilmemi\u015F'}
  {' \u00B7 '}
  {item.star_rating == null
    ? 'Y\u0131ld\u0131z belirtilmemi\u015F'
    : '\u2605'.repeat(item.star_rating)}
</div>

<details className="rounded-lg border border-slate-200 bg-slate-50 p-3">
  <summary className="cursor-pointer text-sm font-semibold">
    {'Ba\u015Fvuru Detaylar\u0131'}
  </summary>

  {(() => {
    const business = privateInfo.find(
      b => b.user_id === item.user_id
    );

    const groups = [
      {
        title: 'Tesis Bilgileri',
        fields: [
          ['Otel', item.hotel_name],
          ['Kategori', categoryLabels[item.category || '']],
          ['Y\u0131ld\u0131z', item.star_rating],
          ['\u0130l', item.city],
          ['\u0130l\u00E7e', item.district],
          ['Tesis adresi', item.address],
          ['Enlem', item.latitude],
          ['Boylam', item.longitude]
        ]
      },
      {
        title: 'Kurumsal \u0130leti\u015Fim',
        fields: [
          ['Telefon', item.business_phone],
          ['E-posta', item.business_email],
          ['Web sitesi', item.website]
        ]
      },
      {
        title: 'Fatura Bilgileri',
        fields: [
          ['Ticari unvan', business?.legal_name],
          ['Vergi dairesi', business?.tax_office],
          ['Vergi numaras\u0131', business?.tax_number],
          ['Fatura adresi', business?.billing_address]
        ]
      },
      {
        title: 'Sorumlu Ki\u015Fi',
        fields: [
          ['Ad soyad', business?.contact_name || item.contact_name],
          ['G\u00F6revi', business?.contact_position],
          ['Telefon', business?.contact_phone || item.contact_phone],
          ['E-posta', business?.contact_email || item.contact_email]
        ]
      }
    ];

    return (
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {groups.map(group => (
          <div key={group.title}
            className="rounded-lg border border-slate-200 bg-white p-4">
            <h4 className="mb-3 font-semibold">{group.title}</h4>

            {group.fields.map(([label, value]) => (
              <div key={label}
                className="border-b border-slate-100 py-2 last:border-0">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="break-words text-sm font-medium">
                  {value ?? '-'}
                </p>
              </div>
            ))}
          </div>
        ))}

        {!business && (
          <p className="text-sm text-amber-700 lg:col-span-2">
            {'Firma kayd\u0131 eksik veya bulunamad\u0131.'}
          </p>
        )}
      </div>
    );
  })()}
</details>

{item.status === 'pending' && (
                <form onSubmit={(event) => void review(event, item)} className="grid gap-3 sm:grid-cols-2">
                  <label className="text-sm text-slate-700">Bağlanacak katalog kaydı
                    <select name="hotel_id" className={fieldClass} defaultValue="">
                      <option value="">Yeni otel taslağı oluştur</option>
                      {hotels.filter((hotel) => !linkedIds.has(hotel.id)).map((hotel) => (
                        <option key={hotel.id} value={hotel.id}>{hotel.city} · {hotel.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm text-slate-700">Ret gerekçesi
                    <input name="review_note" maxLength={1000} className={fieldClass} />
                  </label>
                  <div className="flex flex-wrap gap-2 sm:col-span-2">
                    <button disabled={saving} value="approve" className={`${actionClass} bg-slate-900 text-white`}>Onayla</button>
                    <button disabled={saving} value="reject" className={`${actionClass} border border-rose-200 text-rose-800`}>Reddet</button>
                  </div>
                </form>
              )}
            </article>
          ))}</div> : <p className="text-sm text-slate-600">Henüz otel başvurusu yok.</p>
        ) : application?.status === 'approved' ? (
          <div className="space-y-2">
            <p className="text-sm font-medium text-emerald-800">Otel hesabınız onaylandı.</p>
            <h3 className="font-semibold">{linkedHotel?.name || application.hotel_name} · {linkedHotel?.city || application.city}</h3>
            {linkedHotel && <p className="text-sm text-slate-600">{linkedHotel.published ? 'Katalogda yayında' : 'Katalog taslağı'}</p>}
            {linkedHotel?.address && <p className="text-sm text-slate-600">{linkedHotel.address}</p>}
            {linkedHotel?.description && <p className="text-sm text-slate-600">{linkedHotel.description}</p>}
          </div>
        ) : application?.status === 'pending' ? (
          <p role="status" className="text-sm text-slate-700">{application.hotel_name} için başvurunuz personel incelemesinde.</p>
        ) : (
          <form onSubmit={(event) => void submit(event)} className="max-w-2xl space-y-3">
            {application?.status === 'rejected' && <p className="whitespace-pre-wrap rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Başvuru reddedildi. {application.review_note}</p>}
            <p className="text-sm text-slate-600">İşletmenizi hesabınıza bağlamak için başvurun. Personel size {userEmail} adresinden ulaşabilir.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm text-slate-700">Otel adı<input name="hotel_name" required maxLength={150} defaultValue={application?.hotel_name} className={fieldClass} /></label>
              <label className="text-sm text-slate-700">Şehir
                <select name="city" required defaultValue={application?.city || ''} className={fieldClass}>
                  <option value="" disabled>Şehir seçin</option>
                  {provinces.map((city) => <option key={city}>{city}</option>)}
                </select>
              </label>
              <label className="text-sm text-slate-700">Yetkili adı<input name="contact_name" required maxLength={120} defaultValue={application?.contact_name} className={fieldClass} /></label>
              <label className="text-sm text-slate-700">İşletme telefonu<input name="contact_phone" type="tel" required maxLength={40} defaultValue={application?.contact_phone} className={fieldClass} /></label>
            </div>
            <button disabled={saving} className={`${actionClass} bg-slate-900 text-white`}>{saving ? 'Gönderiliyor…' : 'Başvuruyu Gönder'}</button>
          </form>
        )
      )}
    </section>
  );
}
