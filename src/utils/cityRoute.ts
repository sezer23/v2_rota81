import { PROVINCES_81 } from '../data/turkeyCatalog';
import type { Place, TourDay } from '../types';
import { calculatePairDistance, hasCoords, sanitizeCityName } from './geoAndTime';

type Coordinates = Pick<Place, 'lat' | 'lng'>;
type RouteCities = ReadonlyMap<string, { name: string; center?: Coordinates }>;
type RouteEstimate = { km: number; driveMins: number } | { error: string };

export function cityKey(name: string) {
  return name.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/gu, 'i');
}

const provincesByKey = new Map(PROVINCES_81.map((province) => [
  cityKey(province.name),
  { name: province.name, center: province },
]));

export function getCityRouteData(days: TourDay[], catalogPlaces: Place[] = [], selectedCities: string[] = []) {
  const cities = new Map<string, { name: string; center?: Coordinates }>(provincesByKey);
  const customCities = new Map<string, { name: string; stops: Coordinates[] }>();
  const current: string[] = [];
  function registerCity(rawName: string | undefined, stop?: Place) {
    if (!rawName?.trim()) return;
    const name = sanitizeCityName(rawName);
    const key = cityKey(name);
    if (key === 'genel') return;
    if (!provincesByKey.has(key)) {
      const city = customCities.get(key) ?? { name, stops: [] };
      if (stop && hasCoords(stop) && Math.abs(stop.lat) <= 90 && Math.abs(stop.lng) <= 180) {
        city.stops.push({ lat: Number(stop.lat), lng: Number(stop.lng) });
      }
      customCities.set(key, city);
    }
    return key;
  }

  for (const day of days) {
    for (const stop of day.places) {
      const key = registerCity(stop.city, stop);
      if (key && current.at(-1) !== key) current.push(key);
    }
  }
  for (const stop of catalogPlaces) registerCity(stop.city, stop);
  const selected = [...new Set(selectedCities.flatMap((name) => {
    const key = registerCity(name);
    return key ? [key] : [];
  }))];

  for (const [key, { name, stops }] of customCities) {
    cities.set(key, {
      name,
      center: stops.length ? {
        lat: stops.reduce((sum, stop) => sum + stop.lat, 0) / stops.length,
        lng: stops.reduce((sum, stop) => sum + stop.lng, 0) / stops.length,
      } : undefined,
    });
  }
  return { cities, current: selected.length ? selected : current };
}

export function estimateCityRoute(order: string[], cities: RouteCities): RouteEstimate {
  const unique = [...new Set(order)];
  if (unique.length < 2) return { error: 'En az iki farklı şehir seç.' };
  const missing = unique.filter((key) => !cities.get(key)?.center);
  if (missing.length) {
    return { error: 'Konum bilgisi eksik: ' + missing.map((key) => cities.get(key)?.name ?? key).join(', ') };
  }
  let km = 0;
  let driveMins = 0;
  for (let index = 1; index < order.length; index++) {
    if (order[index - 1] === order[index]) continue;
    const from = cities.get(order[index - 1])!.center!;
    const to = cities.get(order[index])!.center!;
    const leg = calculatePairDistance(from, to);
    km += leg.roadKm;
    driveMins += leg.driveMins;
  }
  return { km: Math.round(km * 10) / 10, driveMins };
}

export function suggestCityRoute(current: string[], cities: RouteCities, keepEndpoints: boolean) {
  const unique = [...new Set(current)];
  if (unique.length < 2 || unique.some((key) => !cities.get(key)?.center)) return current;

  const legs = new Map(unique.map((from) => [
    from,
    new Map(unique.map((to) => [to, calculatePairDistance(cities.get(from)!.center!, cities.get(to)!.center!)])),
  ]));
  const leg = (from: string, to: string) => legs.get(from)!.get(to)!;
  const distance = (from: string, to: string) => Math.round(leg(from, to).roadKm * 10);
  const routeDistance = (order: string[]) => order.slice(1)
    .reduce((total, city, index) => total + distance(order[index], city), 0);

  const finish = keepEndpoints ? current.at(-1) : undefined;
  let best = finish ? [...unique.filter((key, index) => index === 0 || key !== finish), finish] : unique;
  let bestDistance = routeDistance(best);
  const starts = keepEndpoints ? unique.slice(0, 1) : unique;

  function consider(order: string[], km = routeDistance(order)) {
    if (km < bestDistance) {
      best = order.slice();
      bestDistance = km;
    }
  }

  // Small routes can be checked exhaustively; larger routes use nearest neighbors and 2-opt.
  for (const start of starts) {
    const remaining = unique.filter((key) => key !== start && key !== finish);
    if (remaining.length <= 8) {
      function visit(order: string[], pool: string[], km: number) {
        if (km >= bestDistance) return;
        const last = order[order.length - 1];
        if (!pool.length) {
          consider(finish ? [...order, finish] : order, km + (finish ? distance(last, finish) : 0));
          return;
        }
        for (const next of pool) {
          visit([...order, next], pool.filter((key) => key !== next), km + distance(last, next));
        }
      }
      visit([start], remaining, 0);
    } else {
      const order = [start];
      while (remaining.length) {
        const last = order[order.length - 1];
        const nearest = remaining.reduce((bestIndex, key, index) =>
          distance(last, key) < distance(last, remaining[bestIndex]) ? index : bestIndex, 0);
        order.push(remaining.splice(nearest, 1)[0]);
      }
      if (finish) order.push(finish);
      consider(order);
    }
  }

  if (unique.length > 9) {
    for (let pass = 0; pass < 20; pass++) {
      const previous = bestDistance;
      const end = finish ? best.length - 1 : best.length;
      for (let left = keepEndpoints ? 1 : 0; left < end - 1; left++) {
        for (let right = left + 1; right < end; right++) {
          const before = left > 0 ? best[left - 1] : undefined;
          const after = best[right + 1];
          const delta =
            (before ? distance(before, best[right]) - distance(before, best[left]) : 0) +
            (after ? distance(best[left], after) - distance(best[right], after) : 0);
          if (delta < 0) {
            const reversed = best.slice(left, right + 1).reverse();
            best = [...best.slice(0, left), ...reversed, ...best.slice(right + 1)];
            bestDistance += delta;
          }
        }
      }
      if (previous === bestDistance) break;
    }
  }

  return best;
}
