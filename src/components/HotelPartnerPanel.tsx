import { useEffect, useState, type FormEvent } from 'react';
import { PROVINCE_BY_NAME } from '../data/turkeyCatalog';
import type { HotelListing } from '../types';
import { supabase } from '../utils/supabase';

type Application = {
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
type Props = {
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

export function HotelPartnerPanel({ userId, userEmail, isStaff, hotels, onReview }: Props) {
  const [applications, setApplications] = useState<Application[]>([]);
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
        .select('user_id, hotel_id, hotel_name, city, contact_name, contact_email, contact_phone, status, review_note, submitted_at')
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
    if (!supabase || saving) return;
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
      if (decision === 'approve') onReview();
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
