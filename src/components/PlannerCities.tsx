import { useMemo, useRef, useState } from 'react';
import { Compass, Search, X } from 'lucide-react';
import type { Place, TourDay } from '../types';
import { cityKey } from '../utils/cityRoute';
import { CityRouteDialog } from './CityRouteDialog';
import { ProvinceMap } from './ProvinceMap';

interface PlannerCitiesProps {
  cities: string[];
  selected: string[];
  onChange: (cities: string[]) => void;
  onContinue: () => void;
  days: TourDay[];
  catalogPlaces: Place[];
}

export function PlannerCities({ cities, selected, onChange, onContinue, days, catalogPlaces }: PlannerCitiesProps) {
  const searchInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [routeOpen, setRouteOpen] = useState(false);
  const visibleCities = useMemo(() => {
    const search = cityKey(query.trim());
    if (!search) return null;
    return cities.filter((city) => cityKey(city).startsWith(search)).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [cities, query]);

  function toggleCity(city: string) {
    onChange(selected.includes(city) ? selected.filter((name) => name !== city) : [...selected, city]);
  }

  function chooseSearchResult(city: string) {
    toggleCity(city);
    setQuery('');
    searchInput.current?.focus();
  }

  return (
    <section aria-label="Tur şehirleri" className="mx-auto max-w-5xl rounded-xl border border-slate-200 bg-white">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 sm:p-5">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">Şehir Seç</h1>
          <p className="mt-1 text-sm text-slate-600">Turda ziyaret edeceğin şehirleri seç.</p>
        </div>
        <button
          type="button"
          onClick={onContinue}
          className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white hover:bg-slate-800"
        >
          Planlayıcıya Geç
        </button>
      </header>
      <div className="space-y-4 p-4 sm:p-5">
        {selected.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {selected.map((city) => (
              <button
                key={city}
                type="button"
                onClick={() => toggleCity(city)}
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
        <ProvinceMap selected={selected} onToggle={toggleCity} />
        <div className="space-y-1 sm:max-w-xs">
          <label className="relative block">
            <Search aria-hidden="true" className="absolute left-2.5 top-2.5 size-4 text-slate-400" />
            <input
              ref={searchInput}
              type="search"
              aria-label="Şehir ara"
              placeholder="Şehir ara"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setQuery('');
                if (event.key === 'Enter' && visibleCities?.length) {
                  event.preventDefault();
                  chooseSearchResult(visibleCities[0]);
                }
              }}
              className="w-full rounded-md border border-slate-200 bg-stone-50 py-2 pl-8 pr-2 text-sm"
            />
          </label>
          {visibleCities && (
            <div role="group" aria-label="Şehir önerileri" className="max-h-48 overflow-y-auto rounded-md border border-slate-200 bg-white p-1">
              {visibleCities.map((city) => (
                <button
                  key={city}
                  type="button"
                  aria-pressed={selected.includes(city)}
                  onClick={() => chooseSearchResult(city)}
                  className="block w-full rounded px-2 py-1.5 text-left text-sm text-slate-700 hover:bg-amber-50 aria-pressed:bg-amber-50 aria-pressed:text-amber-900"
                >
                  {city}
                </button>
              ))}
              {!visibleCities.length && <p role="status" className="px-2 py-1.5 text-sm text-slate-500">Şehir bulunamadı.</p>}
            </div>
          )}
        </div>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 p-4 sm:p-5">
        <p className="text-sm text-slate-600">{selected.length} şehir seçildi</p>
        <button
          type="button"
          onClick={() => setRouteOpen(true)}
          aria-haspopup="dialog"
          className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900 hover:bg-amber-100"
        >
          <Compass className="size-4" /> Şehir Sıralama
        </button>
      </footer>
      <CityRouteDialog
        key={JSON.stringify(selected)}
        open={routeOpen}
        days={days}
        selectedCities={selected}
        catalogPlaces={catalogPlaces}
        onClose={() => setRouteOpen(false)}
      />
    </section>
  );
}
