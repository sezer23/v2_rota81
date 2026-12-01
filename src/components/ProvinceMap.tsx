import { useEffect, useState } from 'react';
import { PROVINCES_81 } from '../data/turkeyCatalog';
import { createProvinceLakeLayer } from '../utils/provinceLakes';

const source = 'https://github.com/ali-han/Turkey-SVG-Map';
const svgUrls = [
  'https://cdn.jsdelivr.net/gh/ali-han/Turkey-SVG-Map@main/src/turkey.svg',
  'https://raw.githubusercontent.com/ali-han/Turkey-SVG-Map/main/src/turkey.svg',
];

type ProvincePath = { d: string; transform?: string };
type MapGeometry = { viewBox: string; pathsByPlate: Map<string, ProvincePath[]> };

export function parseProvinceMap(svg: string): MapGeometry {
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  const bounds = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number) ?? [
    0, 0, parseFloat(root.getAttribute('width') || ''), parseFloat(root.getAttribute('height') || ''),
  ];
  if (root.localName !== 'svg' || bounds.length !== 4 || !bounds.every(Number.isFinite) || bounds[2] <= 0 || bounds[3] <= 0) {
    throw new Error('Invalid map bounds');
  }

  // Only SVG path data and coordinate transforms are used from the downloaded document.
  const pathsByPlate = new Map<string, ProvincePath[]>();
  for (const path of root.querySelectorAll('g[data-city-code] path[d]')) {
    const plate = path.closest('g[data-city-code]')?.getAttribute('data-city-code')?.padStart(2, '0');
    const d = path.getAttribute('d')?.trim();
    if (!plate || !d) continue;
    const transforms: string[] = [];
    for (let element: Element | null = path; element && element !== root; element = element.parentElement) {
      const transform = element.getAttribute('transform');
      if (transform) transforms.unshift(transform);
    }
    const paths = pathsByPlate.get(plate) ?? [];
    paths.push({ d, transform: transforms.length ? transforms.join(' ') : undefined });
    pathsByPlate.set(plate, paths);
  }
  if (PROVINCES_81.some(({ plate }) => !pathsByPlate.has(plate))) throw new Error('Incomplete province map');
  return { viewBox: bounds.join(' '), pathsByPlate };
}

async function loadMap(signal: AbortSignal): Promise<MapGeometry> {
  for (const url of svgUrls) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
        credentials: 'omit',
      });
      if (response.ok) return parseProvinceMap(await response.text());
    } catch {
      if (signal.aborted) break;
    }
  }
  throw new Error('Province map unavailable');
}

let cachedGeometry: MapGeometry | null = null;
let cachedLakes: Promise<string | null> | undefined;

export function ProvinceMap({ selected, onToggle }: { selected: string[]; onToggle: (city: string) => void }) {
  const [geometry, setGeometry] = useState(cachedGeometry);
  const [lakeLayer, setLakeLayer] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [hovered, setHovered] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const activeCity = hovered || focused;
  const [mapX, mapY, mapWidth, mapHeight] = geometry?.viewBox.split(' ') ?? [];

  useEffect(() => {
    if (cachedGeometry) {
      setGeometry(cachedGeometry);
      return;
    }
    const controller = new AbortController();
    loadMap(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      cachedGeometry = result;
      setGeometry(result);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (!geometry) return;
    let cancelled = false;
    cachedLakes ??= createProvinceLakeLayer(geometry).catch(() => null);
    cachedLakes.then((layer) => {
      if (!cancelled) setLakeLayer(layer);
    });
    return () => { cancelled = true; };
  }, [geometry]);

  return (
    <figure className="rounded-lg border border-slate-200 bg-stone-50/70">
      <div className="relative flex min-h-32 items-center justify-center p-3 sm:p-5">
        {geometry ? (
          <>
            {activeCity && (
              <div className="pointer-events-none absolute left-3 top-2 z-10 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 shadow-sm sm:left-5" aria-hidden="true">
                {activeCity}
              </div>
            )}
            <svg viewBox={geometry.viewBox} aria-label="Türkiye il haritası" className="w-full select-none">
              {lakeLayer && (
                <image href={lakeLayer} x={mapX} y={mapY} width={mapWidth} height={mapHeight} preserveAspectRatio="none" aria-hidden="true" className="pointer-events-none" />
              )}
              {PROVINCES_81.map(({ name, plate }) => {
                const isSelected = selected.includes(name);
                const isActive = activeCity === name;
                const fill = isSelected ? (isActive ? 'fill-amber-300' : 'fill-amber-200') : (isActive ? 'fill-amber-50' : 'fill-white');
                return (
                  <g
                    key={plate}
                    role="button"
                    tabIndex={0}
                    aria-label={name}
                    aria-pressed={isSelected}
                    onClick={() => onToggle(name)}
                    onPointerEnter={(event) => {
                      if (event.pointerType !== 'touch') setHovered(name);
                    }}
                    onPointerLeave={() => setHovered(null)}
                    onFocus={(event) => {
                      if (event.currentTarget.matches(':focus-visible')) setFocused(name);
                    }}
                    onBlur={() => setFocused(null)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter' && event.key !== ' ') return;
                      event.preventDefault();
                      if (!event.repeat) onToggle(name);
                    }}
                    className={fill + ' cursor-pointer outline-none transition-colors ' + (isSelected || isActive ? 'stroke-amber-700' : 'stroke-slate-400')}
                  >
                    {geometry.pathsByPlate.get(plate)?.map(({ d, transform }, index) => (
                      <path key={index} d={d} transform={transform} fillRule="evenodd" strokeWidth={isActive ? 1.25 : 0.75} vectorEffect="non-scaling-stroke" />
                    ))}
                  </g>
                );
              })}
            </svg>
          </>
        ) : (
          <div role="status" className="flex flex-wrap items-center justify-center gap-2 text-sm text-slate-600">
            {failed ? 'Harita yüklenemedi. Şehirleri aşağıdaki listeden seçebilirsin.' : 'Türkiye haritası yükleniyor…'}
            {failed && (
              <button type="button" onClick={() => { setFailed(false); setAttempt((value) => value + 1); }} className="font-semibold text-amber-800 underline">
                Tekrar Dene
              </button>
            )}
          </div>
        )}
      </div>
      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-3 py-2 text-xs text-slate-600 sm:px-5">
        <span>Seçmek veya seçimi kaldırmak için ilin üzerine tıkla.</span>
        <a href={source} target="_blank" rel="noreferrer" className="underline">Harita: Ali Han (MIT)</a>
      </figcaption>
    </figure>
  );
}
