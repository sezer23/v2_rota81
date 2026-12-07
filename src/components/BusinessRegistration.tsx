import { useState, type FormEvent } from 'react';
import { Building2, MapPin, LoaderCircle } from 'lucide-react';
import { supabase } from '../utils/supabase';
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


type Props = {
  accountType: 'hotel' | 'agency';
  email: string;
  onComplete: () => void;
};

type Field = {
  key: string;
  label: string;
  type?: string;
  required?: boolean;
};

export function BusinessRegistration({
  accountType,
  email,
  onComplete
}: Props) {
  const isHotel = accountType === 'hotel';

  const [data, setData] = useState<Record<string, string>>({});
  const [useAccountEmail, setUseAccountEmail] = useState(true);
  const [sameAddress, setSameAddress] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  function update(key: string, value: string) {
    setData(prev => ({ ...prev, [key]: value }));
  }

  function renderField(field: Field) {
    return (
      <label key={field.key} className="block text-sm font-medium">
        {field.label}{field.required !== false && ' *'}
        <input
          name={field.key}
          type={field.type || 'text'}
          required={field.required !== false}
          value={data[field.key] || ''}
          onChange={e => update(field.key, e.target.value)}
          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal outline-none focus:border-amber-500"
        />
      </label>
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();

    if (!supabase || busy) return;

    setBusy(true);
    setMessage('');

    try {
      const payload = {
        ...data,
        business_email: useAccountEmail
          ? email
          : data.business_email,
        billing_address: sameAddress
          ? data.address
          : data.billing_address
      };

      const { error } = await supabase.rpc(
        'rota81_register_business',
        {
          p_business_type: accountType,
          p_data: payload
        }
      );

      if (error) throw error;

      onComplete();

    } catch (error) {
      setMessage(
        typeof error === 'object' &&
        error !== null &&
        'message' in error
          ? String(error.message)
          : 'Kayit tamamlanamadi.'
      );
    } finally {
      setBusy(false);
    }
  }

  const sectionClass =
    'rounded-xl border border-slate-200 bg-white p-5 space-y-4';

  return (
    <main className="min-h-screen bg-stone-50 px-4 py-10 text-slate-900">
      <div className="mx-auto max-w-3xl">

        <header className="mb-6">
          <Building2 className="mb-3 h-8 w-8 text-amber-700" />

          <h1 className="text-2xl font-bold">
            {isHotel ? 'Otel kaydi' : 'Acente kaydi'}
          </h1>

          <p className="mt-2 text-sm text-slate-600">
            Kurumsal uyeliginizi tamamlamak icin
            firma bilgilerinizi girin.
          </p>
        </header>

        <form onSubmit={submit} className="space-y-5">

          <section className={sectionClass}>
            <h2 className="font-semibold">
              {isHotel ? 'Tesis bilgileri' : 'Acente bilgileri'}
            </h2>

            {isHotel && (
              <div className="space-y-3">

                <HotelPlaceSearch
                  disabled={busy}
                  onMatch={placeId => {
                    update('google_place_id', placeId);
                  }}
                />

                {data.google_place_id ? (
                  <div className="space-y-2 rounded-lg border border-green-200 bg-green-50 p-4">

                    <p className="text-sm font-semibold text-green-800">
                      {'Google tesisiyle e\u015Fle\u015Ftirildi.'}
                    </p>

                    <p className="break-all text-xs text-slate-600">
                      {data.google_place_id}
                    </p>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => update('google_place_id', '')}
                      className="rounded-lg border bg-white px-3 py-2 text-sm text-red-700"
                    >
                      {'E\u015Fle\u015Ftirmeyi Kald\u0131r'}
                    </button>

                  </div>
                ) : (
                  <p className="text-sm text-slate-500">
                    {'Google kayd\u0131n\u0131z yoksa manuel olarak devam edebilirsiniz.'}
                  </p>
                )}

                <p className="text-xs text-slate-500">
                  {'Google e\u015Fle\u015Ftirmesi tesis sahipli\u011Fini do\u011Frulamaz. Ba\u015Fvurunuz y\u00F6netici onay\u0131na tabidir.'}
                </p>

              </div>
            )}

            {renderField({
              key: 'business_name',
              label: isHotel ? 'Tesis adi' : 'Acente adi'
            })}

            {isHotel && (
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-medium">
                  Tesis kategorisi
                  <select
                    value={data.category || ''}
                    onChange={e => update('category', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 p-2.5"
                  >
                    {hotelCategories.map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </label>

                <label className="text-sm font-medium">
                  {'Y\u0131ld\u0131z say\u0131s\u0131'}
                  <select
                    value={data.star_rating || ''}
                    onChange={e => update('star_rating', e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 p-2.5"
                  >
                    {starOptions.map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            {!isHotel && renderField({
              key: 'tursab_number',
              label: 'TURSAB belge numarasi',
              required: false
            })}

            <div className="grid gap-4 sm:grid-cols-2">
              {renderField({ key: 'city', label: 'Sehir' })}
              {renderField({ key: 'district', label: 'Ilce' })}
            </div>

            {renderField({
              key: 'address',
              label: 'Acik adres'
            })}

            {isHotel && (
              <div className="space-y-3 rounded-lg bg-slate-50 p-4">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <MapPin className="h-4 w-4" />
                  Otel koordinatlari
                </h3>

                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="text-sm">
                    Enlem *
                    <input
                      type="number"
                      step="any"
                      min="-90"
                      max="90"
                      required
                      value={data.latitude || ''}
                      onChange={e => update('latitude', e.target.value)}
                      className="mt-1 w-full rounded-lg border p-2.5"
                    />
                  </label>

                  <label className="text-sm">
                    Boylam *
                    <input
                      type="number"
                      step="any"
                      min="-180"
                      max="180"
                      required
                      value={data.longitude || ''}
                      onChange={e => update('longitude', e.target.value)}
                      className="mt-1 w-full rounded-lg border p-2.5"
                    />
                  </label>
                </div>
              </div>
            )}
          </section>

          <section className={sectionClass}>
            <h2 className="font-semibold">
              Firma ve fatura bilgileri
            </h2>

            {renderField({
              key: 'legal_name',
              label: 'Ticari unvan'
            })}

            <div className="grid gap-4 sm:grid-cols-2">
              {renderField({
                key: 'tax_office',
                label: 'Vergi dairesi'
              })}
              {renderField({
                key: 'tax_number',
                label: 'Vergi numarasi'
              })}
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={sameAddress}
                onChange={e => setSameAddress(e.target.checked)}
              />
              Fatura adresi firma adresiyle ayni
            </label>

            {!sameAddress && renderField({
              key: 'billing_address',
              label: 'Fatura adresi'
            })}
          </section>

          <section className={sectionClass}>
            <h2 className="font-semibold">
              Kurumsal iletisim bilgileri
            </h2>

            {renderField({
              key: 'business_phone',
              label: 'Firma telefonu',
              type: 'tel'
            })}

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={useAccountEmail}
                onChange={e => setUseAccountEmail(e.target.checked)}
              />
              Hesap e-postami kullan
            </label>

            {useAccountEmail ? (
              <p className="text-sm text-slate-500">{email}</p>
            ) : renderField({
              key: 'business_email',
              label: 'Kurumsal e-posta',
              type: 'email'
            })}

            {renderField({
              key: 'website',
              label: 'Web sitesi',
              type: 'url',
              required: false
            })}
          </section>

          <section className={sectionClass}>
            <h2 className="font-semibold">
              Sorumlu kisi bilgileri
            </h2>

            {renderField({
              key: 'contact_name',
              label: 'Ad soyad'
            })}

            {renderField({
              key: 'contact_position',
              label: 'Gorevi / unvani'
            })}

            {renderField({
              key: 'contact_phone',
              label: 'Dogrudan telefon',
              type: 'tel'
            })}

            {renderField({
              key: 'contact_email',
              label: 'E-posta',
              type: 'email'
            })}
          </section>

          <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
            Vergi, fatura ve sorumlu kisi bilgileri
            herkese acik profilinizde yayinlanmaz.
          </p>

          {message && (
            <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">
              {message}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 p-4 font-semibold text-white disabled:opacity-50"
          >
            {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
            {busy ? 'Kaydediliyor...' : 'Uyeligimi tamamla'}
          </button>

        </form>
      </div>
    </main>
  );
}
