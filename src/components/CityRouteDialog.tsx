import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Wand2, X } from 'lucide-react';
import type { Place, TourDay } from '../types';
import { estimateCityRoute, getCityRouteData, suggestCityRoute } from '../utils/cityRoute';

type Route = { id: number; order: string[] };

const formatKm = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
const maxRoutes = 4;
const secondaryButton = 'rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-stone-100 disabled:opacity-40';
const iconButton = 'rounded p-1.5 text-slate-600 hover:bg-stone-100 disabled:opacity-30';

interface CityRouteDialogProps {
  open: boolean;
  days: TourDay[];
  selectedCities: string[];
  catalogPlaces: Place[];
  onClose: () => void;
}

export function CityRouteDialog({ open, days, selectedCities, catalogPlaces, onClose }: CityRouteDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const comparison = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const nextRouteId = useRef(2);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [keepEndpoints, setKeepEndpoints] = useState(true);
  const [compared, setCompared] = useState(false);
  const { cities, current } = useMemo(() => getCityRouteData(days, catalogPlaces, selectedCities), [days, catalogPlaces, selectedCities]);
  const availableCities = useMemo(() => {
    const scope = selectedCities.length ? new Set(current) : null;
    return [...cities]
      .filter(([key]) => !scope || scope.has(key))
      .sort(([, a], [, b]) => a.name.localeCompare(b.name, 'tr'));
  }, [cities, current, selectedCities.length]);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open) {
      setRoutes((previous) => previous.length ? previous : [{ id: 1, order: current }]);
      if (!element.open) element.showModal();
    } else if (element.open) {
      element.close();
    }
  }, [open, current]);

  useEffect(() => {
    if (open && compared) comparison.current?.scrollIntoView({ block: 'nearest' });
  }, [open, compared]);

  const estimates = routes.map((route) => estimateCityRoute(route.order, cities));
  const validEstimates = estimates.flatMap((estimate) => 'error' in estimate ? [] : [estimate]);
  const shortest = Math.min(...validEstimates.map((estimate) => estimate.km));
  const fastest = Math.min(...validEstimates.map((estimate) => estimate.driveMins));
  const cityName = (key: string) => cities.get(key)?.name ?? key;

  function updateRoute(id: number, order: string[]) {
    setRoutes((previous) => previous.map((route) => route.id === id ? { ...route, order } : route));
    setCompared(false);
  }

  function moveCity(route: Route, index: number, offset: number) {
    const order = [...route.order];
    const destination = index + offset;
    [order[index], order[destination]] = [order[destination], order[index]];
    updateRoute(route.id, order);
  }

  function addRoute() {
    if (routes.length >= maxRoutes) return;
    const id = nextRouteId.current++;
    setRoutes((previous) => [...previous, { id, order: [...previous[0].order] }]);
    setCompared(false);
  }

  function removeRoute(id: number) {
    setRoutes((previous) => previous.filter((route) => route.id !== id));
    setCompared(false);
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto w-[calc(100%_-_2rem)] max-w-4xl rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/45"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <h2 id={titleId} className="font-display text-lg font-bold">Şehir Sıralama</h2>
          <button type="button" onClick={onClose} aria-label="Kapat" className={iconButton}>
            <X className="size-5" />
          </button>
        </header>
        <div className="min-h-0 space-y-4 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={keepEndpoints} onChange={(event) => setKeepEndpoints(event.target.checked)} className="accent-amber-700" />
              Sıra önerisinde ilk ve son şehri koru
            </label>
            <button type="button" disabled={routes.length === 0 || routes.length >= maxRoutes} onClick={addRoute} className={secondaryButton}>
              <Plus className="mr-1 inline size-4" /> Rota Ekle
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {routes.map((route, index) => {
              const estimate = estimates[index];
              return (
                <article key={route.id} className="min-w-0 space-y-3 rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">Rota {index + 1}</h3>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={'error' in estimate}
                        onClick={() => updateRoute(route.id, suggestCityRoute(route.order, cities, keepEndpoints))}
                        className={secondaryButton}
                      >
                        <Wand2 className="mr-1 inline size-3.5 text-amber-700" /> Sırayı Öner
                      </button>
                      {routes.length > 1 && (
                        <button type="button" onClick={() => removeRoute(route.id)} aria-label={index + 1 + '. rotayı kaldır'} className={iconButton}>
                          <X className="size-4" />
                        </button>
                      )}
                    </div>
                  </div>
                  <select
                    value=""
                    onChange={(event) => updateRoute(route.id, [...route.order, event.target.value])}
                    aria-label={index + 1 + '. rotaya şehir ekle'}
                    className="w-full rounded-md border border-slate-200 bg-stone-50 px-2 py-1.5 text-sm"
                  >
                    <option value="" disabled>Şehir ekle</option>
                    {availableCities.map(([key, city]) => (
                      <option key={key} value={key} disabled={key === route.order.at(-1) || !city.center}>{city.name}</option>
                    ))}
                  </select>
                  <ol className="max-h-40 space-y-1 overflow-y-auto">
                    {route.order.map((city, stopIndex) => (
                      <li key={stopIndex} className="flex items-center justify-between gap-2 rounded bg-stone-50 px-2 text-sm">
                        <span>{stopIndex + 1}. {cityName(city)}</span>
                        <span className="flex shrink-0">
                          <button type="button" disabled={stopIndex === 0} onClick={() => moveCity(route, stopIndex, -1)} aria-label={cityName(city) + ' yukarı'} className={iconButton}><ArrowUp className="size-4" /></button>
                          <button type="button" disabled={stopIndex === route.order.length - 1} onClick={() => moveCity(route, stopIndex, 1)} aria-label={cityName(city) + ' aşağı'} className={iconButton}><ArrowDown className="size-4" /></button>
                          <button type="button" onClick={() => updateRoute(route.id, route.order.filter((_, position) => position !== stopIndex))} aria-label={cityName(city) + ' kaldır'} className={iconButton}><X className="size-4" /></button>
                        </span>
                      </li>
                    ))}
                  </ol>
                  {compared && 'error' in estimate && <p role="alert" className="text-sm text-rose-700">{estimate.error}</p>}
                </article>
              );
            })}
          </div>
          {compared && validEstimates.length > 0 && (
            <div ref={comparison} aria-live="polite" className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Rota karşılaştırması</caption>
                <thead className="bg-stone-50 text-slate-700">
                  <tr>
                    <th scope="col" className="px-3 py-2">Rota</th>
                    <th scope="col" className="px-3 py-2">Şehir sırası</th>
                    <th scope="col" className="px-3 py-2">Mesafe</th>
                    <th scope="col" className="px-3 py-2">Sürüş</th>
                  </tr>
                </thead>
                <tbody>
                  {routes.map((route, index) => {
                    const estimate = estimates[index];
                    if ('error' in estimate) return null;
                    return (
                      <tr key={route.id} className="border-t border-slate-200">
                        <th scope="row" className="whitespace-nowrap px-3 py-2 font-medium">Rota {index + 1}</th>
                        <td className="px-3 py-2">{route.order.map(cityName).join(' → ')}</td>
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                          {formatKm.format(estimate.km)} km
                          {validEstimates.length > 1 && estimate.km === shortest && <span className="block text-xs font-medium text-emerald-800">En kısa</span>}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                          {estimate.driveMins} dk
                          {validEstimates.length > 1 && estimate.driveMins === fastest && <span className="block text-xs font-medium text-emerald-800">En hızlı</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-5 py-3">
          <p className="text-xs text-slate-600">Mesafe ve süre, şehir merkezleri üzerinden tahmin edilir.</p>
          <button
            type="button"
            onClick={() => setCompared(true)}
            className="rounded-md bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            {routes.length > 1 ? 'Hesapla ve Karşılaştır' : 'Hesapla'}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
