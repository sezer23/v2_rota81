import { useMemo, useState } from 'react';
import { ChevronDown, Compass, MapPin, Search, X } from 'lucide-react';
import type { Place, TourDay } from '../types';
import { cityKey } from '../utils/cityRoute';
import { CityRouteDialog } from './CityRouteDialog';

interface PlannerCitiesProps {
  cities: string[];
  selected: string[];
  onChange: (cities: string[]) => void;
  days: TourDay[];
  catalogPlaces: Place[];
}

export function PlannerCities({ cities, selected, onChange, days, catalogPlaces }: PlannerCitiesProps) {
  const [query, setQuery] = useState('');
  const [routeOpen, setRouteOpen] = useState(false);
  const visibleCities = useMemo(() => {
    const search = cityKey(query.trim());
    return cities.filter((city) => cityKey(city).includes(search)).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [cities, query]);

  return (
    <aside aria-label="Tur şehirleri">
      <details className="group rounded-xl border border-slate-200 bg-white">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-stone-50 [&::-webkit-details-marker]:hidden">
          <MapPin className="size-4 text-amber-700" />
          Şehir Seç
          {selected.length > 0 && <span className="rounded-md bg-amber-50 px-1.5 text-xs text-amber-900">{selected.length}</span>}
          <ChevronDown className="ml-auto size-4 text-slate-500 group-open:rotate-180" />
        </summary>
        <div className="space-y-3 border-t border-slate-200 px-4 py-3">
          {selected.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {selected.map((city) => (
                <button
                  key={city}
                  type="button"
                  onClick={() => onChange(selected.filter((name) => name !== city))}
                  aria-label={city + ' seçimini kaldır'}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-900 hover:bg-amber-100"
                >
                  {city}<X className="size-3" />
                </button>
              ))}
              <button type="button" onClick={() => onChange([])} className="px-1 py-1 text-xs text-slate-600 hover:underline">
                Seçimi Temizle
              </button>
            </div>
          )}
          <label className="relative block">
            <Search className="absolute left-2.5 top-2.5 size-4 text-slate-400" />
            <input
              type="search"
              aria-label="Şehir ara"
              placeholder="Şehir ara"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="w-full rounded-md border border-slate-200 bg-stone-50 py-2 pl-8 pr-2 text-xs"
            />
          </label>
          <div className="grid max-h-40 grid-cols-1 gap-0.5 overflow-y-auto sm:grid-cols-3 2xl:grid-cols-1">
            {visibleCities.map((city) => (
              <label key={city} className="flex items-center gap-2 rounded px-2 py-1.5 text-xs text-slate-700 hover:bg-stone-50">
                <input
                  type="checkbox"
                  checked={selected.includes(city)}
                  onChange={(event) => onChange(event.target.checked
                    ? [...selected, city]
                    : selected.filter((name) => name !== city))}
                  className="accent-amber-700"
                />
                {city}
              </label>
            ))}
            {!visibleCities.length && <p className="text-xs text-slate-500">Şehir bulunamadı.</p>}
          </div>
          <button
            type="button"
            onClick={() => setRouteOpen(true)}
            aria-haspopup="dialog"
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
          >
            <Compass className="size-4" /> Şehir Sıralama
          </button>
        </div>
      </details>
      <CityRouteDialog
        key={JSON.stringify(selected)}
        open={routeOpen}
        days={days}
        selectedCities={selected}
        catalogPlaces={catalogPlaces}
        onClose={() => setRouteOpen(false)}
      />
    </aside>
  );
}
