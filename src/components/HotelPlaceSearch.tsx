import { useEffect, useRef, useState } from 'react';
import { Search, MapPin, Loader2, X } from 'lucide-react';
import { supabase } from '../utils/supabase';

type Suggestion = {
  placeId: string;
  text: string;
};

type PlaceDetails = {
  placeId: string;
  name: string;
  city: string;
  district: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  phone: string;
  website: string;
  googleMapsUri: string;
  attributions: {
    provider?: string;
    providerUri?: string;
  }[];
};

async function requestPlaces(
  endpoint: string,
  body: Record<string, string>,
  signal: AbortSignal
) {
  if (!supabase) {
    throw new Error('Supabase unavailable.');
  }

  const { data, error } = await supabase.auth.getSession();

  if (error || !data.session) {
    throw new Error('Oturum bulunamad\u0131.');
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${data.session.access_token}`
    },
    body: JSON.stringify(body),
    signal
  });

  if (!response.ok) {
    if (response.status === 429) {
      throw new Error('Arama s\u0131n\u0131r\u0131na ula\u015F\u0131ld\u0131. Bir dakika bekleyin.');
    }

    if (response.status === 401 || response.status === 403) {
      throw new Error('Bu i\u015Flem i\u00E7in yetkiniz bulunmuyor.');
    }

    throw new Error(
      'Google Places iste\u011Fi ba\u015Far\u0131s\u0131z. HTTP ' + response.status
    );
  }

  return response.json();
}

export function HotelPlaceSearch({
  disabled = false,
  onMatch
}: {
  disabled?: boolean;
  onMatch?: (placeId: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [details, setDetails] = useState<PlaceDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState(false);
  const [selected, setSelected] = useState(false);

  const token = useRef('');
  const detailRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => detailRequest.current?.abort();
  }, []);

  useEffect(() => {
    if (disabled || selected || query.trim().length < 3) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();

    if (!token.current) {
      token.current = crypto.randomUUID();
    }

    setLoading(true);

    const timer = window.setTimeout(async () => {
      try {
        const result = await requestPlaces(
          '/api/places/autocomplete',
          {
            input: query.trim(),
            sessionToken: token.current
          },
          controller.signal
        );

        if (controller.signal.aborted) return;

        setSuggestions(result.suggestions || []);
        setSearched(true);

      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : 'Arama ba\u015Far\u0131s\u0131z.'
          );
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 500);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, selected, disabled]);

  function reset() {
    detailRequest.current?.abort();
    token.current = '';
    setQuery('');
    setSuggestions([]);
    setDetails(null);
    setError('');
    setSearched(false);
    setSelected(false);
    setSelecting(false);
    setLoading(false);
  }

  async function selectPlace(item: Suggestion) {
    if (disabled || selecting) return;

    detailRequest.current?.abort();

    const controller = new AbortController();
    detailRequest.current = controller;

    const sessionToken = token.current;
    token.current = '';

    setSelected(true);
    setSelecting(true);
    setSuggestions([]);
    setError('');
    setDetails(null);
    setQuery(item.text);

    try {
      const result = await requestPlaces(
        '/api/places/details',
        {
          placeId: item.placeId,
          sessionToken
        },
        controller.signal
      );

      if (!controller.signal.aborted) {
        setDetails(result as PlaceDetails);
      }

    } catch (err) {
      if (!controller.signal.aborted) {
        setError(
          err instanceof Error ? err.message : 'Detaylar al\u0131namad\u0131.'
        );
      }
    } finally {
      if (!controller.signal.aborted) setSelecting(false);
    }
  }

  const detailFields = details ? [
    ['Otel ad\u0131', details.name],
    ['\u0130l', details.city],
    ['\u0130l\u00E7e', details.district],
    ['Adres', details.address],
    ['Enlem', details.latitude],
    ['Boylam', details.longitude],
    ['Telefon', details.phone],
    ['Web sitesi', details.website],
    ['Google Place ID', details.placeId]
  ] : [];

  return (
    <section className="space-y-3 rounded-xl border bg-white p-4">

      <div className="flex items-center gap-2">
        <MapPin size={20} className="text-blue-600" />
        <h4 className="font-semibold">
          Google Places ile Otel Bul
        </h4>
      </div>

      <p className="text-xs text-slate-500">
        {'Otel ad\u0131n\u0131 ve isterseniz \u015Fehir ad\u0131n\u0131 yaz\u0131n.'}
      </p>

      <div className="flex items-center gap-2 rounded-lg border px-3">
        <Search size={18} className="text-slate-400" />

        <input
          type="text"
          aria-label="Google Places otel ara"
          maxLength={150}
          disabled={disabled || selecting}
          value={query}
          onKeyDown={e => {
            if (e.key === 'Enter') e.preventDefault();
          }}
          onChange={e => {
            detailRequest.current?.abort();
            setSelected(false);
            setDetails(null);
            setSuggestions([]);
            setSearched(false);
            setError('');
            setQuery(e.target.value);
          }}
          placeholder={'\u00D6rnek: Hilton Konya'}
          className="min-w-0 flex-1 py-3 text-sm outline-none"
        />

        {(loading || selecting) && (
          <Loader2 size={18} className="animate-spin" />
        )}

        {query && (
          <button
            type="button"
            aria-label={'Aramay\u0131 temizle'}
            disabled={disabled}
            onClick={reset}
            className="p-1"
          >
            <X size={18} />
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      {suggestions.length > 0 && (
        <div className="divide-y rounded-lg border">
          {suggestions.map(item => (
            <button
              key={item.placeId}
              type="button"
              disabled={disabled || selecting}
              onClick={() => void selectPlace(item)}
              className="flex w-full items-center gap-3 p-3 text-left text-sm hover:bg-slate-50"
            >
              <MapPin size={16} className="shrink-0 text-slate-400" />
              {item.text}
            </button>
          ))}
        </div>
      )}

      {!loading && !selected && searched &&
       !suggestions.length && !error && (
        <p className="text-sm text-slate-500">
          {'Otel bulunamad\u0131. Farkl\u0131 bir arama deneyin.'}
        </p>
      )}

      {details && (
        <div className="space-y-3 rounded-lg border bg-slate-50 p-4">
          <h5 className="font-semibold">
            {'Google tesis bilgileri - \u00D6n izleme'}
          </h5>

          <div className="grid gap-3 md:grid-cols-2">
            {detailFields.map(([label, value]) => (
              <div key={label} className="rounded-lg border bg-white p-3">
                <p className="text-xs text-slate-500">{label}</p>
                <p className="mt-1 break-words text-sm">
                  {value ?? '-'}
                </p>
              </div>
            ))}
          </div>

          {onMatch && (
            <button
              type="button"
              disabled={disabled || !details.placeId}
              onClick={() => onMatch(details.placeId)}
              className="w-full rounded-lg bg-blue-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
            >
              {'Bu Tesisle E\u015Fle\u015Ftir'}
            </button>
          )}

          {details.googleMapsUri && (
            <a
              href={details.googleMapsUri}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-medium text-blue-700 underline"
            >
              {'Google Maps \u00FCzerinde g\u00F6r'}
            </a>
          )}

          {details.attributions?.map((item, index) => (
            <p key={index} className="text-xs text-slate-500">
              {item.provider}
            </p>
          ))}

          <p className="text-xs text-slate-500">
            {'Bu bilgiler yaln\u0131zca \u00F6n izleme ama\u00E7l\u0131d\u0131r. Veritaban\u0131na otomatik kaydedilmez.'}
          </p>
        </div>
      )}

      <p className="text-xs font-medium text-slate-600">
        Google Maps
      </p>

    </section>
  );
}