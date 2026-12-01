import { useMemo, useState } from 'react';
import type { TourDay } from '../types';
import { suggestCityRoute } from '../utils/cityRoute';
import { formatHoursMins } from '../utils/geoAndTime';

const formatKm = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });

export function CityRoutePanel({ id, days }: { id: string; days: TourDay[] }) {
  const [keepEndpoints, setKeepEndpoints] = useState(true);
  const result = useMemo(() => suggestCityRoute(days, keepEndpoints), [days, keepEndpoints]);

  return (
    <section id={id} aria-label="Şehir sırası önerisi" className="space-y-3 border-b border-slate-200 bg-stone-50 px-4 py-3 text-sm">
      {result.status === 'too-few' && (
        <p className="text-slate-600">Öneri için programa en az iki farklı şehirden durak ekle.</p>
      )}
      {result.status === 'missing' && (
        <p className="text-slate-600">
          {result.cities.join(', ')} için konum bilgisi eksik. Öneri almak için bu şehirlerdeki duraklara koordinat ekle.
        </p>
      )}
      {result.status === 'ready' && (
        <>
          <label className="inline-flex items-center gap-2 text-slate-700">
            <input
              type="checkbox"
              checked={keepEndpoints}
              onChange={(event) => setKeepEndpoints(event.target.checked)}
              className="accent-amber-700"
            />
            Başlangıç ve bitiş şehirlerini koru
          </label>
          <dl className="grid gap-2 sm:grid-cols-2" aria-live="polite">
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <dt className="text-xs font-semibold text-slate-600">Mevcut sıra</dt>
              <dd className="mt-1 font-medium text-slate-900">{result.current.cities.join(' → ')}</dd>
              <dd className="mt-1 text-xs tabular-nums text-slate-600">
                {formatKm.format(result.current.km)} km · {formatHoursMins(result.current.driveMins)}
              </dd>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
              <dt className="text-xs font-semibold text-amber-900">Önerilen sıra</dt>
              <dd className="mt-1 font-medium text-slate-900">{result.suggested.cities.join(' → ')}</dd>
              <dd className="mt-1 text-xs tabular-nums text-slate-700">
                {formatKm.format(result.suggested.km)} km · {formatHoursMins(result.suggested.driveMins)}
                {result.suggested.km < result.current.km && (
                  <span className="ml-2 font-semibold text-emerald-800">
                    ≈ {formatKm.format(result.current.km - result.suggested.km)} km daha kısa
                  </span>
                )}
              </dd>
            </div>
          </dl>
          <p className="text-xs text-slate-600">
            Mesafe ve sürüş süresi, şehir merkezleri üzerinden tahmin edilir.
          </p>
        </>
      )}
    </section>
  );
}
