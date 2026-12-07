import type { Place, TourDay } from '../types';
import { calculatePairDistance } from './geoAndTime';
import { isAccommodationPlace } from '../data/categories';

export function isFixedStop(place: Place): boolean {
  return (
    !Number.isFinite(place.lat) ||
    !Number.isFinite(place.lng) ||
    place.lat === 0 ||
    place.lng === 0 ||
    Math.abs(place.lat) > 90 ||
    Math.abs(place.lng) > 180 ||
    isAccommodationPlace(place.category, place.name) ||
    /ulaşım|flight|transfer/i.test(place.category)
  );
}

export function optimizeDayOrder(day: TourDay): string[] {
  const places = day.places;
  const n = places.length;
  const original = places.map(p => p.id);

  if (n < 3 || new Set(original).size !== n) {
    return original;
  }

  const fixed = places.map((place, index) =>
    isFixedStop(place) ||
    Boolean(day.customTimes?.[index])
  );

  // Preserve manual or otherwise modified transfers.
  for (let i = 0; i < n - 1; i++) {
    const transit = day.transits?.[i];
    if (!transit) continue;

    const expected = calculatePairDistance(
      places[i], places[i + 1]
    );

    const walking = expected.roadKm <= 1.5;
    const walkMin = walking
      ? Math.max(3, Math.round(expected.roadKm * 1000 / 75))
      : 0;

    if (
      fixed[i] && fixed[i + 1] ||
      Math.abs(transit.km - expected.roadKm) > 0.11 ||
      transit.isWalkingOnly !== walking ||
      transit.min !== (walking ? 0 : expected.driveMins) ||
      transit.walkMin !== walkMin
    ) {
      fixed[i] = true;
      fixed[i + 1] = true;
    }
  }

  const matrix = places.map((from, i) =>
    places.map((to, j) =>
      i === j ? 0 : calculatePairDistance(from, to).roadKm
    )
  );

  const order = places.map((_, index) => index);

  function score(route: number[]): number {
    return route.slice(1).reduce(
      (sum, next, index) =>
        sum + matrix[route[index]][next],
      0
    );
  }

  let start = 0;

  while (start < n) {
    if (fixed[start]) {
      start++;
      continue;
    }

    let end = start;
    while (end + 1 < n && !fixed[end + 1]) {
      end++;
    }

    let best = order.slice();
    let bestScore = score(best);

    for (let pass = 0; pass < 20; pass++) {
      let improved = false;

      for (let left = start; left < end; left++) {
        for (let right = left + 1; right <= end; right++) {
          const candidate = best.slice();

          candidate.splice(
            left,
            right - left + 1,
            ...candidate.slice(left, right + 1).reverse()
          );

          const cost = score(candidate);

          if (cost < bestScore - 0.01) {
            best = candidate;
            bestScore = cost;
            improved = true;
          }
        }
      }

      if (!improved) break;
    }

    order.splice(0, n, ...best);
    start = end + 1;
  }

  return order.map(index => places[index].id);
}
