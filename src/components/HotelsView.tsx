import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Building2, CalendarCheck, Camera, Check, CircleHelp, ImagePlus, Loader2, MapPin, Plus, Search, Send, X } from 'lucide-react';
import type { HotelAvailabilityRequest, HotelListing, HotelRequestStatus, HotelRoomRate, TourDay } from '../types';
import { supabase } from '../utils/supabase';
import { HotelPartnerPanel } from './HotelPartnerPanel';
import { HotelGallery } from './HotelGallery';
import { PROVINCE_BY_NAME } from '../data/turkeyCatalog';
import { sanitizeCityName } from '../utils/geoAndTime';

const HOTEL_CACHE = 'rota81_public_hotels_v1';
const REQUEST_CACHE = 'rota81_hotel_requests_v1';
const money = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });
const statusLabels: Record<HotelRequestStatus, string> = {
  pending: 'Teyit bekliyor',
  available: 'Müsait',
  alternative: 'Alternatif önerildi',
  unavailable: 'Müsait değil',
};

type ClassifiedHotel = HotelListing & {
  category?: string | null;
  starRating?: number | null;
};

const hotelCategories = [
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

function categoryLabel(category?: string | null) {
  return hotelCategories.find(item => item[0] === category)?.[1]
    || 'Belirtilmemi\u015F';
}

type HotelRow = {
  category: string | null;
  star_rating: number | null;
  id: string; name: string; city: string; latitude: number | null; longitude: number | null; address: string; phone: string; website: string;
  description: string; image_path: string; published: boolean; updated_at: string;
};
type RateRow = Omit<HotelRoomRate, 'roomType' | 'validFrom' | 'validTo' | 'releaseDate' | 'pricingUnit'> & {
  hotel_id: string; room_type: string; pricing_unit: HotelRoomRate['pricingUnit']; valid_from: string; valid_to: string; release_date: string | null;
};
type RequestRow = Omit<HotelAvailabilityRequest, 'userId' | 'customerName' | 'customerEmail' | 'customerPhone' | 'hotelId' | 'hotelName' | 'checkIn' | 'checkOut' | 'roomSummary' | 'tourTitle' | 'routeSummary' | 'customerNote' | 'staffNote' | 'createdAt' | 'updatedAt'> & {
  user_id: string; customer_name: string; customer_email: string; customer_phone: string; hotel_id: string; hotel_name?: string; check_in: string; check_out: string;
  room_plan: string[]; tour_title: string; route_summary: string[]; customer_note: string;
  staff_response: string; created_at: string; updated_at: string;
};

type NominatimHotelResult = {
  display_name: string;
  lat: string;
  lon: string;
  category?: string;
  class?: string;
  type?: string;
  address?: {
    province?: string; state?: string; city?: string; town?: string; county?: string;
    city_district?: string; suburb?: string; neighbourhood?: string; road?: string; house_number?: string;
  };
};

const HOTEL_PLACE_TYPES = new Set(['hotel', 'motel', 'guest_house', 'hostel', 'resort', 'apartment']);
const isHotelPlace = (item: NominatimHotelResult) =>
  ['tourism', 'accommodation'].includes(item.category || item.class || '') && HOTEL_PLACE_TYPES.has(item.type || '');

function hotelCityFromResult(item: NominatimHotelResult) {
  const address = item.address || {};
  const candidate = address.province || address.state || address.city || address.town || address.county || '';
  const knownProvince = Object.keys(PROVINCE_BY_NAME).find((name) => name.toLocaleLowerCase('tr-TR') === candidate.toLocaleLowerCase('tr-TR'));
  return sanitizeCityName(knownProvince || candidate || item.display_name.split(',').at(-2)?.trim() || '');
}

interface HotelsViewProps {
  userId: string;
  userEmail: string;
  userName: string;
  userPhone: string;
  isStaff: boolean;
  tourTitle: string;
  days: TourDay[];
}

const emptyRate = (): HotelRoomRate => ({
  id: crypto.randomUUID(), roomType: 'TWN', board: 'BB', price: 0, currency: 'TRY', pricingUnit: 'room-night',
  validFrom: '', validTo: '', allotment: undefined, releaseDate: '',
});

function readLocal<T>(key: string): T[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value as T[] : [];
  } catch { return []; }
}

export function HotelsView({ userId, userEmail, userName, userPhone, isStaff, tourTitle, days }: HotelsViewProps) {
  const [hotels, setHotels] = useState<ClassifiedHotel[]>([]);
  const [requests, setRequests] = useState<HotelAvailabilityRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [starFilter, setStarFilter] = useState('all');
  const [placeSearchQuery, setPlaceSearchQuery] = useState('');
  const [placeSuggestions, setPlaceSuggestions] = useState<NominatimHotelResult[]>([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const [editing, setEditing] = useState<HotelListing | null>(null);
  const [requestHotel, setRequestHotel] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'hotels' | 'requests' | 'partners'>('hotels');
  const [catalogRevision, setCatalogRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<HotelListing>(() => ({
    id: '', name: '', city: '', lat: null, lng: null, address: '', phone: '', website: '', description: '',
    imagePath: '', published: false, rates: [emptyRate()], updatedAt: new Date().toISOString(),
  }));
  const [requestForm, setRequestForm] = useState({ checkIn: '', checkOut: '', adults: 2, children: 0, roomSummary: '1 TWN', customerNote: '' });

  useEffect(() => {
    const search = placeSearchQuery.trim();
    if (search.length < 2) {
      setPlaceSuggestions([]);
      setSearchingPlaces(false);
      return;
    }
    let cancelled = false;
    setSearchingPlaces(true);
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(search)}&countrycodes=tr&limit=12&addressdetails=1&accept-language=tr`);
        const data = await response.json() as NominatimHotelResult[];
        if (!cancelled) setPlaceSuggestions(Array.isArray(data) ? data.filter(isHotelPlace).slice(0, 8) : []);
      } catch {
        if (!cancelled) setPlaceSuggestions([]);
      } finally {
        if (!cancelled) setSearchingPlaces(false);
      }
    }, 300);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [placeSearchQuery]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        if (!supabase) {
          if (!cancelled) {
            setHotels(readLocal<HotelListing>(HOTEL_CACHE));
            setRequests(readLocal<HotelAvailabilityRequest>(REQUEST_CACHE));
          }
          return;
        }
        const { data: hotelData, error: hotelError } = await supabase.from('rota81_hotels').select('*').order('city').order('name');
        if (hotelError) throw hotelError;
        const rows = (hotelData || []) as unknown as HotelRow[];
        const { data: rateData, error: rateError } = isStaff
          ? await supabase.from('rota81_hotel_contract_rates').select('*')
          : { data: [], error: null };
        if (rateError) throw rateError;
        const rates = (rateData || []) as unknown as RateRow[];
        const { data: requestData, error: requestError } = await supabase.from('rota81_hotel_requests').select('*').order('created_at', { ascending: false });
        if (requestError) throw requestError;
        const requestRows = (requestData || []) as unknown as RequestRow[];
        if (cancelled) return;
        setHotels(rows.map((row) => ({
          id: row.id, category: row.category, starRating: row.star_rating, name: row.name, city: row.city, lat: row.latitude, lng: row.longitude, address: row.address, phone: row.phone,
          website: row.website, description: row.description, imagePath: row.image_path,
          published: row.published,
          updatedAt: row.updated_at,
          rates: rates.filter((rate) => rate.hotel_id === row.id).map((rate) => ({
            id: rate.id, roomType: rate.room_type, board: rate.board, price: Number(rate.price),
            currency: rate.currency, pricingUnit: rate.pricing_unit, validFrom: rate.valid_from, validTo: rate.valid_to,
            allotment: rate.allotment, releaseDate: rate.release_date || '',
          })),
        })));
        setRequests(requestRows.map((row) => ({
          id: row.id, userId: row.user_id, customerName: row.customer_name, customerEmail: row.customer_email, customerPhone: row.customer_phone,
          hotelId: row.hotel_id, hotelName: row.hotel_name || rows.find((hotel) => hotel.id === row.hotel_id)?.name || 'Otel',
          checkIn: row.check_in, checkOut: row.check_out, adults: row.adults, children: row.children,
          roomSummary: row.room_plan.join(', '), tourTitle: row.tour_title, routeSummary: row.route_summary,
          status: row.status, customerNote: row.customer_note, staffNote: row.staff_response,
          createdAt: row.created_at, updatedAt: row.updated_at,
        })));
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Otel bilgileri yüklenemedi.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [isStaff, catalogRevision]);

  const filteredHotels = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('tr-TR');
    return hotels.filter(hotel =>
      (isStaff || hotel.published) &&
      (categoryFilter === 'all' ||
        (hotel.category ?? '') === categoryFilter) &&
      (starFilter === 'all' ||
        String(hotel.starRating ?? '') === starFilter) &&
      (!normalized ||
        `${hotel.name} ${hotel.city}`
          .toLocaleLowerCase('tr-TR')
          .includes(normalized))
    );
  }, [hotels, query, isStaff, categoryFilter, starFilter]);

  function openEditor(hotel?: HotelListing) {
    setEditing(hotel ?? null);
    setPlaceSearchQuery('');
    setPlaceSuggestions([]);
    setForm(hotel ? { ...hotel, rates: hotel.rates.length ? hotel.rates.map((rate) => ({ ...rate })) : [emptyRate()] } : {
      id: '', name: '', city: '', lat: null, lng: null, address: '', phone: '', website: '', description: '', imagePath: '',
      published: false, rates: [emptyRate()], updatedAt: new Date().toISOString(),
    });
    setShowEditor(true);
  }

  function selectPlaceSuggestion(item: NominatimHotelResult) {
    const address = item.address || {};
    const roadAddress = [address.neighbourhood || address.suburb, address.road, address.house_number].filter(Boolean).join(' ');
    setForm((current) => ({
      ...current,
      name: item.display_name.split(',')[0].trim(),
      city: hotelCityFromResult(item),
      lat: Number.parseFloat(item.lat),
      lng: Number.parseFloat(item.lon),
      address: roadAddress || item.display_name,
    }));
    setPlaceSearchQuery('');
    setPlaceSuggestions([]);
    setError('');
  }

  async function saveHotel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isStaff || !form.name.trim() || !form.city.trim()) return;
    if ((form.lat == null) !== (form.lng == null)
      || (form.lat != null && (form.lat < -90 || form.lat > 90))
      || (form.lng != null && (form.lng < -180 || form.lng > 180))) {
      setError('Koordinatları kontrol edin. Enlem -90 ile 90, boylam -180 ile 180 arasında olmalı; ikisini birlikte girin.');
      return;
    }
    setSaving(true);
    setError('');
    const hotel: HotelListing = { ...form, name: form.name.trim(), city: form.city.trim(), updatedAt: new Date().toISOString() };
    try {
      if (supabase) {
        const hotelId = hotel.id || crypto.randomUUID();
        const { error: hotelError } = await supabase.from('rota81_hotels').upsert({
          id: hotelId, name: hotel.name, city: hotel.city, latitude: hotel.lat, longitude: hotel.lng, address: hotel.address, phone: hotel.phone,
          website: hotel.website, description: hotel.description, image_path: hotel.imagePath,
          published: hotel.published, updated_at: hotel.updatedAt,
        });
        if (hotelError) throw hotelError;
        const { error: deleteError } = await supabase.from('rota81_hotel_contract_rates').delete().eq('hotel_id', hotelId);
        if (deleteError) throw deleteError;
        const rateRows = hotel.rates.filter((rate) => rate.validFrom && rate.validTo).map((rate) => ({
          id: rate.id, hotel_id: hotelId, room_type: rate.roomType, board: rate.board, price: rate.price,
          currency: rate.currency, pricing_unit: rate.pricingUnit, valid_from: rate.validFrom, valid_to: rate.validTo,
          allotment: rate.allotment ?? null, release_date: rate.releaseDate || null,
        }));
        if (rateRows.length) {
          const { error: rateError } = await supabase.from('rota81_hotel_contract_rates').insert(rateRows);
          if (rateError) throw rateError;
        }
        hotel.id = hotelId;
      }
      const next = editing ? hotels.map((item) => item.id === editing.id ? hotel : item) : [...hotels, { ...hotel, id: hotel.id || crypto.randomUUID() }];
      setHotels(next);
      if (!supabase) localStorage.setItem(HOTEL_CACHE, JSON.stringify(next));
      setShowEditor(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Otel kaydedilemedi.');
    } finally { setSaving(false); }
  }

  async function removeHotel(hotel: HotelListing) {
    if (!isStaff || !window.confirm(`${hotel.name} otelini katalogdan kaldırmak istiyor musunuz?`)) return;
    try {
      if (supabase) {
        const { error: deleteError } = await supabase.from('rota81_hotels').delete().eq('id', hotel.id);
        if (deleteError) throw deleteError;
      }
      const next = hotels.filter((item) => item.id !== hotel.id);
      setHotels(next);
      if (!supabase) localStorage.setItem(HOTEL_CACHE, JSON.stringify(next));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Otel kaldırılamadı.'); }
  }

  async function submitRequest(event: FormEvent<HTMLFormElement>, hotel: HotelListing) {
    event.preventDefault();
    if (!requestForm.checkIn || !requestForm.checkOut || requestForm.checkOut <= requestForm.checkIn) return;
    setSaving(true);
    const route = days.map((day) => `${day.title}: ${day.places.map((place) => `${place.city} – ${place.name}`).join(', ')}`);
    const request: HotelAvailabilityRequest = {
      id: crypto.randomUUID(), userId, customerName: userName, customerEmail: userEmail, customerPhone: userPhone, hotelId: hotel.id, hotelName: hotel.name,
      checkIn: requestForm.checkIn, checkOut: requestForm.checkOut, adults: requestForm.adults,
      children: requestForm.children, roomSummary: requestForm.roomSummary, tourTitle,
      routeSummary: route, status: 'pending', customerNote: requestForm.customerNote, staffNote: '',
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
    try {
      if (supabase) {
        const { error: insertError } = await supabase.from('rota81_hotel_requests').insert({
          id: request.id,
          user_id: userId, hotel_id: hotel.id, check_in: request.checkIn, check_out: request.checkOut,
          customer_name: userName, customer_email: userEmail, customer_phone: userPhone,
          adults: request.adults, children: request.children, room_plan: request.roomSummary.split(',').map((item) => item.trim()).filter(Boolean),
          tour_title: request.tourTitle, route_summary: request.routeSummary, customer_note: request.customerNote,
        });
        if (insertError) throw insertError;
      }
      const nextRequests = [request, ...requests];
      setRequests(nextRequests);
      if (!supabase) localStorage.setItem(REQUEST_CACHE, JSON.stringify(nextRequests));
      setRequestHotel(null);
      setActiveTab('requests');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Müsaitlik talebi gönderilemedi.'); }
    finally { setSaving(false); }
  }

  async function updateRequest(request: HotelAvailabilityRequest, status: HotelRequestStatus, staffNote: string) {
    if (!isStaff) return;
    try {
      if (supabase) {
        const { error: updateError } = await supabase.from('rota81_hotel_requests').update({ status, staff_response: staffNote, updated_at: new Date().toISOString() }).eq('id', request.id);
        if (updateError) throw updateError;
      }
      const next = requests.map((item) => item.id === request.id ? { ...item, status, staffNote, updatedAt: new Date().toISOString() } : item);
      setRequests(next);
      if (!supabase) localStorage.setItem(REQUEST_CACHE, JSON.stringify(next));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Talep güncellenemedi.'); }
  }

  return (
    <section className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h1 className="font-display text-xl font-bold">Oteller</h1>
          <p className="mt-1 text-sm text-slate-600">Otel fotoğraflarını incele, tur tarihlerin için müsaitlik teyidi iste.</p>
        </div>
        {isStaff && <button type="button" onClick={() => openEditor()} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white hover:bg-slate-800"><Plus className="size-4" /> Otel Ekle</button>}
      </header>

      <nav className="flex gap-2 border-b border-slate-200" aria-label="Otel bölümleri">
        <button type="button" onClick={() => setActiveTab('hotels')} className={`border-b-2 px-3 py-2 text-sm font-medium ${activeTab === 'hotels' ? 'border-amber-600 text-slate-900' : 'border-transparent text-slate-600'}`}><Building2 className="mr-1 inline size-4" /> Otel Kataloğu</button>
        <button type="button" onClick={() => setActiveTab('requests')} className={`border-b-2 px-3 py-2 text-sm font-medium ${activeTab === 'requests' ? 'border-amber-600 text-slate-900' : 'border-transparent text-slate-600'}`}><CalendarCheck className="mr-1 inline size-4" /> {isStaff ? 'Müsaitlik Talepleri' : 'Taleplerim'} <span className="ml-1 rounded-full bg-stone-100 px-1.5 py-0.5 text-xs">{requests.length}</span></button>
        {supabase && <button type="button" onClick={() => setActiveTab('partners')} className={`border-b-2 px-3 py-2 text-sm font-medium ${activeTab === 'partners' ? 'border-amber-600 text-slate-900' : 'border-transparent text-slate-600'}`}>{isStaff ? 'Otel Başvuruları' : 'Otel Hesabım'}</button>}
      </nav>

      {supabase && activeTab === 'partners' && (
        <HotelPartnerPanel key={`${userId}-${isStaff}`} userId={userId} userEmail={userEmail} isStaff={isStaff}
          hotels={hotels} onReview={() => setCatalogRevision((value) => value + 1)} />
      )}

      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {activeTab === 'partners' ? null : loading ? <p role="status" className="py-8 text-center text-sm text-slate-500">Otel bilgileri yükleniyor…</p> : activeTab === 'hotels' ? (
        <>
          <label className="relative block max-w-md"><Search className="absolute left-3 top-2.5 size-4 text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Otel veya şehir ara" className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm" /></label>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm font-medium">
              Tesis kategorisi
              <select
                value={categoryFilter}
                onChange={e => setCategoryFilter(e.target.value)}
                className="mt-1 block rounded-lg border border-slate-200 bg-white p-2.5"
              >
                <option value="all">{'T\u00FCm kategoriler'}</option>
                <option value="">{'Belirtilmemi\u015F'}</option>
                {hotelCategories.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>

            <label className="text-sm font-medium">
              {'Y\u0131ld\u0131z say\u0131s\u0131'}
              <select
                value={starFilter}
                onChange={e => setStarFilter(e.target.value)}
                className="mt-1 block rounded-lg border border-slate-200 bg-white p-2.5"
              >
                <option value="all">{'T\u00FCm y\u0131ld\u0131zlar'}</option>
                <option value="">{'Belirtilmemi\u015F'}</option>
                {[1, 2, 3, 4, 5].map(n => (
                  <option key={n} value={String(n)}>
                    {n + ' y\u0131ld\u0131z'}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => {
                setQuery('');
                setCategoryFilter('all');
                setStarFilter('all');
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"
            >
              Filtreleri temizle
            </button>

            <p className="ml-auto py-2 text-sm text-slate-500">
              {filteredHotels.length} otel
            </p>
          </div>

          {filteredHotels.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{filteredHotels.map((hotel) => (
            <article key={hotel.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <HotelGallery
                key={hotel.id}
                hotelId={hotel.id}
                hotelName={hotel.name}
                published={hotel.published}
                legacyImage={hotel.imagePath}
              />
              <div className="space-y-3 p-4">
                <div><p className="text-xs font-medium text-amber-800">{hotel.city}</p><h2 className="mt-1 font-display text-lg font-bold">{hotel.name}</h2></div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-700">
                    {categoryLabel(hotel.category)}
                  </span>

                  {hotel.starRating != null && (
                    <span
                      className="text-sm text-amber-600"
                      aria-label={hotel.starRating + ' y\u0131ld\u0131z'}
                    >
                      {'\u2605'.repeat(hotel.starRating)}
                    </span>
                  )}
                </div>

                {hotel.description && <p className="text-sm leading-5 text-slate-600">{hotel.description}</p>}
                {hotel.address && <p className="text-xs text-slate-500"><MapPin className="mr-1 inline size-3.5" />{hotel.address}</p>}
                {hotel.lat != null && hotel.lng != null && <a className="block text-xs font-medium text-amber-800 hover:underline" href={`https://www.google.com/maps/search/?api=1&query=${hotel.lat},${hotel.lng}`} target="_blank" rel="noreferrer">Haritada görüntüle</a>}
                {isStaff && hotel.rates.length > 0 && <div className="rounded-lg bg-stone-50 p-2.5 text-xs text-slate-700"><p className="mb-1 font-semibold">Sözleşme fiyatları · personel görünümü</p>{hotel.rates.map((rate) => <p key={rate.id}>{rate.roomType} · {rate.board}: {money.format(rate.price)} {rate.currency} / {rate.pricingUnit === 'room-night' ? 'oda/gece' : 'kişi/gece'} · {rate.validFrom} – {rate.validTo}{rate.allotment !== undefined ? ` · Kontenjan ${rate.allotment}` : ''}</p>)}</div>}
                {hotel.phone && <a href={`tel:${hotel.phone}`} className="block text-xs text-slate-600">{hotel.phone}</a>}
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => { setRequestHotel(requestHotel === hotel.id ? null : hotel.id); setActiveTab('hotels'); }} className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-800"><CalendarCheck className="size-3.5" /> Müsaitlik Teyidi İste</button>
                  {isStaff && <><button type="button" onClick={() => openEditor(hotel)} className="rounded-md border border-slate-200 px-3 py-2 text-xs text-slate-700">Düzenle</button><button type="button" onClick={() => void removeHotel(hotel)} aria-label={`${hotel.name} otelini kaldır`} className="rounded-md border border-slate-200 px-2 py-2 text-rose-700"><X className="size-3.5" /></button></>}
                </div>
                {requestHotel === hotel.id && <form onSubmit={(event) => void submitRequest(event, hotel)} className="space-y-2 border-t border-slate-200 pt-3">
                  <div className="grid grid-cols-2 gap-2"><label className="text-xs text-slate-600">Giriş<input required type="date" min={new Date().toISOString().slice(0, 10)} value={requestForm.checkIn} onChange={(event) => setRequestForm((prev) => ({ ...prev, checkIn: event.target.value }))} className="mt-1 w-full rounded border border-slate-200 p-1.5 text-sm" /></label><label className="text-xs text-slate-600">Çıkış<input required type="date" min={requestForm.checkIn || new Date().toISOString().slice(0, 10)} value={requestForm.checkOut} onChange={(event) => setRequestForm((prev) => ({ ...prev, checkOut: event.target.value }))} className="mt-1 w-full rounded border border-slate-200 p-1.5 text-sm" /></label></div>
                  <div className="grid grid-cols-3 gap-2"><label className="text-xs text-slate-600">Yetişkin<input type="number" min={1} value={requestForm.adults} onChange={(event) => setRequestForm((prev) => ({ ...prev, adults: Math.max(1, Number(event.target.value) || 1) }))} className="mt-1 w-full rounded border border-slate-200 p-1.5 text-sm" /></label><label className="text-xs text-slate-600">Çocuk<input type="number" min={0} value={requestForm.children} onChange={(event) => setRequestForm((prev) => ({ ...prev, children: Math.max(0, Number(event.target.value) || 0) }))} className="mt-1 w-full rounded border border-slate-200 p-1.5 text-sm" /></label><label className="text-xs text-slate-600">Oda dağılımı<input value={requestForm.roomSummary} onChange={(event) => setRequestForm((prev) => ({ ...prev, roomSummary: event.target.value }))} className="mt-1 w-full rounded border border-slate-200 p-1.5 text-sm" /></label></div>
                  <label className="block text-xs text-slate-600">Not<textarea value={requestForm.customerNote} onChange={(event) => setRequestForm((prev) => ({ ...prev, customerNote: event.target.value }))} rows={2} className="mt-1 w-full rounded border border-slate-200 p-2 text-sm" placeholder="Oda tercihi veya özel istek" /></label>
                  <p className="text-xs text-slate-500"><CircleHelp className="mr-1 inline size-3.5" />Talep gönderilir; personel otelle teyit ettikten sonra yanıt verir.</p>
                  <button disabled={saving} className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"><Send className="size-3.5" /> {saving ? 'Gönderiliyor…' : 'Müsaitlik Talebi Gönder'}</button>
                </form>}
              </div>
            </article>
          ))}</div> : <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center"><Building2 className="mx-auto size-8 text-slate-400" /><h2 className="mt-3 font-semibold">Aramanıza uygun otel bulunamadı</h2><p className="mt-1 text-sm text-slate-500">Arama kriterlerinizi veya filtrelerinizi değiştirebilirsiniz.</p></div>}
        </>
      ) : (
        <div className="space-y-3">{requests.length ? requests.map((request) => <RequestCard key={request.id} request={request} isStaff={isStaff} onSave={(status, note) => void updateRequest(request, status, note)} />) : <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">Henüz müsaitlik talebi yok.</div>}</div>
      )}

      {showEditor && isStaff && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowEditor(false); }}><form onSubmit={(event) => void saveHotel(event)} className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <header className="flex items-center justify-between"><h2 className="font-display text-lg font-bold">{editing ? 'Otel Bilgilerini Düzenle' : 'Otel Ekle'}</h2><button type="button" onClick={() => setShowEditor(false)} aria-label="Kapat"><X className="size-5" /></button></header>
        <div className="relative z-10 space-y-1.5">
          <label className="block text-xs font-medium text-slate-600">Haritadan otel ara <span className="font-normal">(otel önerileri ve otomatik koordinat)</span></label>
          <div className="relative"><Search className="absolute left-3 top-2.5 size-4 text-slate-400" /><input value={placeSearchQuery} onChange={(event) => setPlaceSearchQuery(event.target.value)} placeholder="Örn: Novotel İstanbul Zeytinburnu" className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-9 text-sm focus:border-amber-600 focus:outline-none" />{searchingPlaces && <Loader2 className="absolute right-3 top-2.5 size-4 animate-spin text-amber-700" />}</div>
          {placeSearchQuery.trim().length >= 2 && !searchingPlaces && placeSuggestions.length === 0 && <p className="text-xs text-slate-500">Otel sonucu bulunamadı. Adı ve koordinatları elle girebilirsiniz.</p>}
          {placeSuggestions.length > 0 && <div className="absolute left-0 right-0 top-full mt-1 max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">{placeSuggestions.map((item, index) => <button key={`${item.lat}-${item.lon}-${index}`} type="button" onClick={() => selectPlaceSuggestion(item)} className="flex w-full items-start gap-2 border-b border-slate-100 px-3 py-2.5 text-left last:border-0 hover:bg-amber-50"><MapPin className="mt-0.5 size-4 shrink-0 text-amber-700" /><span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-900">{item.display_name.split(',')[0]}</span><span className="block truncate text-xs text-slate-500">{item.display_name}</span></span><span className="ml-auto shrink-0 text-xs font-medium text-amber-800">{hotelCityFromResult(item)}</span></button>)}</div>}
          <p className="text-[11px] text-slate-500">Listede yalnızca harita verisinde otel/konaklama olarak işaretlenmiş yerler gösterilir.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2"><Field label="Otel adı" value={form.name} required onChange={(name) => setForm((prev) => ({ ...prev, name }))} /><Field label="Şehir" value={form.city} required onChange={(city) => setForm((prev) => ({ ...prev, city }))} /><Field label="Adres" value={form.address} onChange={(address) => setForm((prev) => ({ ...prev, address }))} /><Field label="Telefon" value={form.phone} onChange={(phone) => setForm((prev) => ({ ...prev, phone }))} /><Field label="Web sitesi" value={form.website} onChange={(website) => setForm((prev) => ({ ...prev, website }))} /><Field label="Fotoğraf yolu" value={form.imagePath} placeholder="/hotels/otel-adi.webp" onChange={(imagePath) => setForm((prev) => ({ ...prev, imagePath }))} /></div>
        <div className="grid gap-3 rounded-lg border border-amber-200 bg-amber-50/50 p-3 sm:grid-cols-2">
          <label className="block text-xs text-slate-600">Enlem (Lat)<input type="number" step="any" value={form.lat ?? ''} onChange={(event) => setForm((prev) => ({ ...prev, lat: event.target.value === '' ? null : Number(event.target.value) }))} placeholder="Haritadan seçin veya elle girin" className="mt-1 w-full rounded-md border border-slate-200 bg-white p-2 text-sm" /></label>
          <label className="block text-xs text-slate-600">Boylam (Lng)<input type="number" step="any" value={form.lng ?? ''} onChange={(event) => setForm((prev) => ({ ...prev, lng: event.target.value === '' ? null : Number(event.target.value) }))} placeholder="Haritadan seçin veya elle girin" className="mt-1 w-full rounded-md border border-slate-200 bg-white p-2 text-sm" /></label>
          <p className="text-[11px] text-slate-500 sm:col-span-2">Arama sonucunu seçince koordinatlar otomatik dolar. İstersen iki değeri de elle düzenleyebilirsin.</p>
        </div>
        <p className="text-xs text-slate-500"><Camera className="mr-1 inline size-3.5" />Fotoğrafı `public/hotels` klasörüne ekleyin ve yolunu yazın. Görsel Supabase’e yüklenmez.</p>
        <label className="block text-sm font-medium">Kısa açıklama<textarea rows={2} value={form.description} onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))} className="mt-1 w-full rounded-md border border-slate-200 p-2 text-sm" /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.published} onChange={(event) => setForm((prev) => ({ ...prev, published: event.target.checked }))} className="accent-amber-700" />Üyelerin otel kataloğunda yayımla</label>
        <section className="space-y-2 rounded-lg border border-slate-200 p-3"><div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Sözleşme fiyatı</h3><button type="button" onClick={() => setForm((prev) => ({ ...prev, rates: [...prev.rates, emptyRate()] }))} className="text-xs font-medium text-amber-800">+ Fiyat satırı</button></div>
          {form.rates.map((rate, index) => <div key={rate.id} className="grid gap-2 sm:grid-cols-4"><Field label="Oda" value={rate.roomType} onChange={(value) => setForm((prev) => ({ ...prev, rates: prev.rates.map((item, i) => i === index ? { ...item, roomType: value } : item) }))} /><Field label="Pansiyon" value={rate.board} onChange={(value) => setForm((prev) => ({ ...prev, rates: prev.rates.map((item, i) => i === index ? { ...item, board: value } : item) }))} /><label className="text-xs text-slate-600">Net fiyat<input type="number" min="0" step="0.01" value={rate.price} onChange={(event) => setForm((prev) => ({ ...prev, rates: prev.rates.map((item, i) => i === index ? { ...item, price: Number(event.target.value) || 0 } : item) }))} className="mt-1 w-full rounded border border-slate-200 p-2 text-sm" /></label><label className="text-xs text-slate-600">Para birimi<select value={rate.currency} onChange={(event) => setForm((prev) => ({ ...prev, rates: prev.rates.map((item, i) => i === index ? { ...item, currency: event.target.value as HotelRoomRate['currency'] } : item) }))} className="mt-1 w-full rounded border border-slate-200 p-2 text-sm"><option>TRY</option><option>EUR</option><option>USD</option></select></label><label className="text-xs text-slate-600">Fiyat birimi<select value={rate.pricingUnit} onChange={(event) => setForm((prev) => ({ ...prev, rates: prev.rates.map((item, i) => i === index ? { ...item, pricingUnit: event.target.value as HotelRoomRate["pricingUnit"] } : item) }))} className="mt-1 w-full rounded border border-slate-200 p-2 text-sm"><option value="room-night">Oda/gece</option><option value="person-night">Kişi/gece</option></select></label><label className="text-xs text-slate-600">Geçerlilik başlangıcı<input required type="date" value={rate.validFrom} onChange={(event) => setForm((prev) => ({ ...prev, rates: prev.rates.map((item, i) => i === index ? { ...item, validFrom: event.target.value } : item) }))} className="mt-1 w-full rounded border border-slate-200 p-2 text-sm" /></label><label className="text-xs text-slate-600">Geçerlilik bitişi<input required type="date" value={rate.validTo} onChange={(event) => setForm((prev) => ({ ...prev, rates: prev.rates.map((item, i) => i === index ? { ...item, validTo: event.target.value } : item) }))} className="mt-1 w-full rounded border border-slate-200 p-2 text-sm" /></label><label className="text-xs text-slate-600">Kontenjan<input type="number" min="0" value={rate.allotment ?? ''} onChange={(event) => setForm((prev) => ({ ...prev, rates: prev.rates.map((item, i) => i === index ? { ...item, allotment: event.target.value ? Number(event.target.value) : undefined } : item) }))} className="mt-1 w-full rounded border border-slate-200 p-2 text-sm" /></label><label className="text-xs text-slate-600">Release tarihi<input type="date" value={rate.releaseDate || ''} onChange={(event) => setForm((prev) => ({ ...prev, rates: prev.rates.map((item, i) => i === index ? { ...item, releaseDate: event.target.value } : item) }))} className="mt-1 w-full rounded border border-slate-200 p-2 text-sm" /></label>{form.rates.length > 1 && <button type="button" onClick={() => setForm((prev) => ({ ...prev, rates: prev.rates.filter((_, i) => i !== index) }))} className="self-end text-left text-xs text-rose-700">Bu fiyatı kaldır</button>}</div>)}
        </section>
        <footer className="flex justify-end gap-2"><button type="button" onClick={() => setShowEditor(false)} className="rounded-md border border-slate-200 px-3 py-2 text-sm">Vazgeç</button><button disabled={saving} className="inline-flex items-center gap-1 rounded-md bg-amber-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"><Check className="size-4" /> Kaydet</button></footer>
      </form></div>}
      {userEmail && <p className="text-xs text-slate-500">Üye hesabı: {userEmail}</p>}
    </section>
  );
}

function Field({ label, value, onChange, required, placeholder }: { label: string; value: string; onChange: (value: string) => void; required?: boolean; placeholder?: string }) {
  return <label className="block text-xs text-slate-600">{label}<input required={required} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} className="mt-1 w-full rounded-md border border-slate-200 p-2 text-sm text-slate-900" /></label>;
}

function RequestCard({ request, isStaff, onSave }: { request: HotelAvailabilityRequest; isStaff: boolean; onSave: (status: HotelRequestStatus, note: string) => void }) {
  const [status, setStatus] = useState(request.status);
  const [note, setNote] = useState(request.staffNote);
  return <article className="rounded-xl border border-slate-200 bg-white p-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs text-amber-800">{request.tourTitle || 'Kişisel tur taslağı'}</p><h2 className="mt-1 font-semibold">{request.hotelName}</h2>{isStaff && <p className="mt-1 text-xs text-slate-600">{request.customerName} · {request.customerEmail} · {request.customerPhone}</p>}<p className="mt-1 text-sm text-slate-600">{request.checkIn} – {request.checkOut} · {request.adults} yetişkin, {request.children} çocuk · {request.roomSummary}</p><p className="mt-1 text-xs text-slate-500">Rota: {request.routeSummary.join(' / ') || 'Rota bilgisi yok'}</p>{request.customerNote && <p className="mt-2 text-sm text-slate-700">Not: {request.customerNote}</p>}</div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${request.status === 'available' ? 'bg-emerald-50 text-emerald-800' : request.status === 'unavailable' ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-900'}`}>{statusLabels[request.status]}</span></div>
    {request.staffNote && <p className="mt-3 rounded-lg bg-stone-50 p-3 text-sm text-slate-700">{request.staffNote}</p>}
    {isStaff && <div className="mt-3 grid gap-2 sm:grid-cols-[200px_1fr_auto]"><select value={status} onChange={(event) => setStatus(event.target.value as HotelRequestStatus)} className="rounded-md border border-slate-200 px-2 py-2 text-sm"><option value="pending">Teyit bekliyor</option><option value="available">Müsait</option><option value="alternative">Alternatif önerildi</option><option value="unavailable">Müsait değil</option></select><input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Müşteriye iletilecek yanıt / fiyat" className="rounded-md border border-slate-200 px-3 py-2 text-sm" /><button type="button" onClick={() => onSave(status, note)} className="rounded-md bg-slate-900 px-3 py-2 text-sm font-semibold text-white">Yanıtı Kaydet</button></div>}
  </article>;
}
