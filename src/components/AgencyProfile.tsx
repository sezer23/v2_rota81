import { useEffect, useState, type FormEvent } from 'react';
import { PROVINCE_BY_NAME } from '../data/turkeyCatalog';
import { supabase } from '../utils/supabase';

type Profile = { agency_name: string; city: string; contact_name: string; phone: string };
const provinces = Object.keys(PROVINCE_BY_NAME).sort((a, b) => a.localeCompare(b, 'tr'));
const fieldClass = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';

export function AgencyProfile({ userId, onOpenPlanner }: { userId: string; onOpenPlanner: () => void }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    async function load() {
      const { data, error } = await client!.from('rota81_agency_profiles')
        .select('agency_name, city, contact_name, phone').eq('user_id', userId).maybeSingle();
      if (cancelled) return;
      if (error) {
        setLoadError(['42P01', 'PGRST205'].includes(error.code)
          ? 'Acente profili henüz kurulmamış. Rota81 personeliyle iletişime geçin.'
          : error.message);
      } else {
        setProfile(data);
      }
      setLoading(false);
    }
    void load();
    return () => { cancelled = true; };
  }, [userId, retry]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || saving) return;
    const form = new FormData(event.currentTarget);
    const nextProfile = {
      agency_name: String(form.get('agency_name') || '').trim(),
      city: String(form.get('city') || ''),
      contact_name: String(form.get('contact_name') || '').trim(),
      phone: String(form.get('phone') || '').trim(),
    };
    setSaveError('');
    setSaved(false);
    if (!Object.values(nextProfile).every(Boolean)) {
      setSaveError('Tüm alanları doldurun.');
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.from('rota81_agency_profiles')
        .upsert({ ...nextProfile, user_id: userId, updated_at: new Date().toISOString() });
      if (error) {
        setSaveError(error.message);
        return;
      }
      setProfile(nextProfile);
      setSaved(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mx-auto max-w-3xl space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <header>
        <h1 className="font-display text-xl font-bold">Acente Profili</h1>
        <p className="mt-1 text-sm text-slate-600">Acente bilgilerinizi kaydedin ve kendi hesabınızda tur programı hazırlayın.</p>
      </header>
      {loading ? <p role="status" className="text-sm text-slate-600">Profil yükleniyor…</p> : loadError ? (
        <>
          <p role="alert" className="text-sm text-rose-800">{loadError}</p>
          <button type="button" onClick={() => setRetry((value) => value + 1)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold">Tekrar Dene</button>
        </>
      ) : (
        <form onSubmit={(event) => void save(event)} onChange={() => setSaved(false)} className="space-y-4">
          <fieldset disabled={saving} className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm text-slate-700">Acente adı<input required name="agency_name" autoComplete="organization" maxLength={150} defaultValue={profile?.agency_name} className={fieldClass} /></label>
            <label className="text-sm text-slate-700">Şehir
              <select required name="city" defaultValue={profile?.city || ''} className={fieldClass}>
                <option value="" disabled>Şehir seçin</option>
                {provinces.map((city) => <option key={city}>{city}</option>)}
              </select>
            </label>
            <label className="text-sm text-slate-700">Yetkili adı<input required name="contact_name" autoComplete="name" maxLength={120} defaultValue={profile?.contact_name} className={fieldClass} /></label>
            <label className="text-sm text-slate-700">Telefon<input required name="phone" type="tel" autoComplete="tel" maxLength={40} defaultValue={profile?.phone} className={fieldClass} /></label>
          </fieldset>
          {saveError && <p role="alert" className="text-sm text-rose-800">{saveError}</p>}
          {saved && <p role="status" className="text-sm text-emerald-800">Acente profili kaydedildi.</p>}
          <div className="flex flex-wrap gap-2">
            <button disabled={saving} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Kaydediliyor…' : 'Profili Kaydet'}</button>
            {profile && <button type="button" disabled={saving} onClick={onOpenPlanner} className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900 disabled:opacity-50">Tur Programı Hazırla</button>}
          </div>
        </form>
      )}
    </section>
  );
}
