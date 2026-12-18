export interface AdminLog {
  id: string;
  admin_id: string;
  target_user_id: string | null;
  target_hotel_id: string | null;
  action: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
  identity_snapshot?: Partial<Record<'hotels' | 'people', Record<string, string>>> | null;
}

export const actionLabels: Record<string, string> = {
  approve_hotel_change: 'Otel değişikliği onaylandı',
  reject_hotel_change: 'Otel değişikliği reddedildi',
  approve_hotel_photo: 'Otel fotoğrafı onaylandı',
  reject_hotel_photo: 'Otel fotoğrafı reddedildi',
  update_user_profile: 'Kullan\u0131c\u0131 bilgileri g\u00FCncellendi',
  create_hotel: 'Yeni otel olu\u015Fturuldu',
  update_hotel: 'Otel bilgileri g\u00FCncellendi',
  publish_hotel: 'Otel yay\u0131na al\u0131nd\u0131',
  unpublish_hotel: 'Otel yay\u0131ndan kald\u0131r\u0131ld\u0131',
  delete_hotel: 'Otel silindi',
  approve_hotel_partner: 'Otel ba\u015Fvurusu onayland\u0131',
  reject_hotel_partner: 'Otel ba\u015Fvurusu reddedildi',
  update_hotel_partner: 'Otel \u00FCyeli\u011Fi g\u00FCncellendi'
};

const logFieldLabels: Record<string, string> = {
  storage_path: 'Fotoğraf dosyası',
  file_size: 'Dosya boyutu (bayt)',
  width: 'Genişlik',
  height: 'Yükseklik',
  is_cover: 'Kapak fotoğrafı',
  rights_confirmed: 'Kullanım hakkı beyanı',
  reviewed_by: 'Değerlendiren yönetici',
  upload_status: 'Yükleme durumu',
  sort_order: 'Gösterim sırası',
  name: 'Otel ad\u0131',
  hotel_name: 'Otel ad\u0131',
  full_name: 'Ad soyad',
  city: '\u0130l',
  district: '\u0130l\u00E7e',
  address: 'Tesis adresi',
  phone: 'Telefon',
  email: 'E-posta',
  website: 'Web sitesi',
  published: 'Yay\u0131n durumu',
  status: 'Durum',
  category: 'Tesis kategorisi',
  star_rating: 'Y\u0131ld\u0131z say\u0131s\u0131',
  latitude: 'Enlem',
  longitude: 'Boylam',
  description: 'A\u00E7\u0131klama',
  image_path: 'Foto\u011Fraf yolu',
  legal_name: 'Ticari unvan',
  tax_office: 'Vergi dairesi',
  tax_number: 'Vergi numaras\u0131',
  billing_address: 'Fatura adresi',
  contact_name: 'Sorumlu ki\u015Fi',
  contact_position: 'G\u00F6revi',
  contact_phone: 'Sorumlu telefonu',
  contact_email: 'Sorumlu e-posta',
  business_phone: 'Firma telefonu',
  business_email: 'Firma e-posta',
  review_note: 'Ret gerek\u00E7esi',
  hotel_id: 'Bağlı otel',
  target_hotel_id: 'Hedef otel',
  user_id: 'Kullanıcı',
  target_user_id: 'Hedef kullanıcı',
  uploaded_by: 'Fotoğrafı yükleyen kullanıcı',
  admin_id: 'Yönetici',
  account_type: 'Hesap t\u00FCr\u00FC'
};

const logValueLabels: Record<string, string> = {
  pending: 'Onay bekliyor',
  approved: 'Onayland\u0131',
  rejected: 'Reddedildi',
  active: 'Aktif',
  suspended: 'Ask\u0131da',
  traveler: 'Gezgin',
  hotel: 'Otel',
  agency: 'Acente',
  transport: 'Ara\u00E7 firmas\u0131',
  boutique: 'Butik otel',
  resort: 'Resort otel',
  apart: 'Apart otel',
  thermal: 'Termal otel',
  cave: 'Ma\u011Fara otel',
  pension: 'Pansiyon',
  holiday_village: 'Tatil k\u00F6y\u00FC',
  bungalow: 'Bungalov',
  other: 'Di\u011Fer'
};

function flattenLog(
  data: Record<string, unknown> | null,
  prefix = ''
): Record<string, unknown> {
  const result: Record<string, unknown> = Object.create(null);

  for (const [key, value] of Object.entries(data || {})) {
    const path = prefix ? prefix + '.' + key : key;

    if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(
        result,
        flattenLog(value as Record<string, unknown>, path)
      );
    } else {
      result[path] = value;
    }
  }

  return result;
}

function logFieldName(path: string) {
  const parts = path.split('.');
  const key = parts[parts.length - 1];
  const label = Object.hasOwn(logFieldLabels, key) ? logFieldLabels[key] : key;

  if (parts[0] === 'partner') return 'Tesis: ' + label;
  if (parts[0] === 'business') return 'Firma: ' + label;

  return label;
}

function logValue(path: string, value: unknown, resolve: (id: Identity) => string) {
  if (value === null || value === undefined || value === '') return '-';

  const key = path.split('.').pop();

  const identity = fieldIdentity(path, value);
  if (identity) return resolve(identity);

  if (key === 'published') {
    return value === true ? 'Yay\u0131nda' : 'Taslak';
  }

  if (typeof value === 'boolean') return value ? 'Evet' : 'Hay\u0131r';

  if (typeof value === 'object') return JSON.stringify(value);

  if (key === 'status' || key === 'category' || key === 'account_type') {
    const text = String(value);
    return Object.hasOwn(logValueLabels, text) ? logValueLabels[text] : text;
  }

  return String(value);
}

function logChanges(log: AdminLog, resolveBefore: (id: Identity) => string, resolveAfter: (id: Identity) => string) {
  const before = flattenLog(log.old_data);
  const after = flattenLog(log.new_data);

  const keys = Array.from(
    new Set([...Object.keys(before), ...Object.keys(after)])
  );

  return keys
    .filter(key => {
      const field = key.split('.').pop() || '';

      if (['id', 'created_at', 'updated_at',
           'submitted_at', 'reviewed_at'].includes(field)) return false;

      return JSON.stringify(before[key]) !== JSON.stringify(after[key]);
    })
    .map(key => ({
      key,
      label: logFieldName(key),
      before: logValue(key, before[key], resolveBefore),
      after: logValue(key, after[key], resolveAfter)
    }));
}


type Identity = { kind: 'hotel' | 'admin' | 'user'; id: string };
type Directory = Map<string, string | null>;

export type LogDirectory = { hotels: Directory; people: Directory; unavailable?: Record<'hotels' | 'people', boolean> };
const kinds = {
  hotel_id: 'hotel', target_hotel_id: 'hotel',
  admin_id: 'admin', reviewed_by: 'admin',
  user_id: 'user', target_user_id: 'user', uploaded_by: 'user'
} as const;
const roles = { hotel: 'Otel', admin: 'Yönetici', user: 'Kullanıcı' };
const hotelRowActions = new Set(['create_hotel', 'update_hotel', 'publish_hotel', 'unpublish_hotel', 'delete_hotel']);

function identity(kind: Identity['kind'], value: unknown): Identity | null {
  return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
    ? { kind, id: value.toLowerCase() }
    : null;
}

function fieldIdentity(path: string, value: unknown) {
  const field = path.split('.').pop() || '';
  return Object.hasOwn(kinds, field)
    ? identity(kinds[field as keyof typeof kinds], value)
    : null;
}

function logIdentities(log: AdminLog) {
  return [
    identity('admin', log.admin_id),
    identity('hotel', log.target_hotel_id),
    identity('user', log.target_user_id),
    ...[log.old_data, log.new_data].flatMap(payload =>
      Object.entries(flattenLog(payload)).map(([path, value]) => fieldIdentity(path, value)))
  ].filter(ref => ref !== null);
}

export function collectLogIds(logs: AdminLog[]) {
  const hotels = new Set<string>();
  const people = new Set<string>();
  for (const log of logs) {
    for (const ref of logIdentities(log)) {
      (ref.kind === 'hotel' ? hotels : people).add(ref.id);
    }
  }
  return { hotels: [...hotels], people: [...people] };
}

function cleanName(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function payloadNames(log: AdminLog, payload: AdminLog['old_data']): LogDirectory {
  const directory: LogDirectory = { hotels: new Map(), people: new Map() };
  if (!payload) return directory;

  const flattened = flattenLog(payload);
  for (const [path, value] of Object.entries(flattened)) {
    const parent = path.slice(0, path.lastIndexOf('.') + 1);
    const field = path.slice(parent.length);
    const name = cleanName(value);
    if (!name) continue;

    if (field === 'hotel_name' || (path === 'name' && hotelRowActions.has(log.action))) {
      const ref = identity('hotel', flattened[parent + 'hotel_id'] ??
        (!parent && hotelRowActions.has(log.action) ? flattened.id : undefined) ??
        ((!parent || parent === 'partner.') ? log.target_hotel_id : null));
      if (ref) directory.hotels.set(ref.id, name);
    }
    if (field === 'full_name') {
      const ref = identity('user', flattened[parent + 'user_id'] ??
        (!parent && log.action === 'update_user_profile' ? log.target_user_id : null));
      if (ref) directory.people.set(ref.id, name);
    }
  }
  return directory;
}

export const logText = (value: string) => value.trim().normalize('NFC').toLocaleLowerCase('tr-TR');

export function presentLog(log: AdminLog, directory: LogDirectory) {
  const oldNames = payloadNames(log, log.old_data);
  const newNames = payloadNames(log, log.new_data);

  function nameFor(ref: Identity, preferred: LogDirectory, alternate: LogDirectory) {
    const group = ref.kind === 'hotel' ? 'hotels' : 'people';
    return preferred[group].get(ref.id) || log.identity_snapshot?.[group]?.[ref.id] ||
      alternate[group].get(ref.id) || cleanName(directory[group].get(ref.id));
  }

  function display(ref: Identity, preferred = newNames, alternate = oldNames) {
    const name = nameFor(ref, preferred, alternate);
    if (ref.kind === 'hotel' && ref.id === log.target_hotel_id && log.action === 'delete_hotel') {
      return name ? name + ' (silinmiş otel)' : 'Silinmiş otel';
    }
    if (name) return name;
    const group = ref.kind === 'hotel' ? 'hotels' : 'people';
    if (directory.unavailable?.[group] && !directory[group].has(ref.id)) return 'Ad yüklenemedi';
    return directory[group].has(ref.id)
      ? (ref.kind === 'hotel' ? 'Otel adı kayıtlı değil' : 'Ad soyad kayıtlı değil')
      : roles[ref.kind] + ' kaydı bulunamadı';
  }

  const refs = logIdentities(log);
  const hotel = identity('hotel', log.target_hotel_id) ?? refs.find(ref => ref.kind === 'hotel');
  const user = identity('user', log.target_user_id);
  const admin = identity('admin', log.admin_id);
  const changes = logChanges(log, ref => display(ref, oldNames, newNames), ref => display(ref));
  const label = Object.hasOwn(actionLabels, log.action) ? actionLabels[log.action] : log.action;
  const hotelLabel = hotel ? display(hotel) : [log.new_data, log.old_data]
    .flatMap(payload => {
      const fields = flattenLog(payload);
      return [fields.hotel_name, fields['partner.hotel_name'], hotelRowActions.has(log.action) ? fields.name : null];
    })
    .map(cleanName).find(Boolean) || '';
  const userLabel = user ? display(user) : '';
  const adminLabel = admin ? display(admin) : '—';

  return {
    log, changes, label, hotelLabel, userLabel, adminLabel,
    searchable: logText([
      label, hotelLabel, userLabel, adminLabel,
      ...refs.flatMap(ref => [ref.id, nameFor(ref, newNames, oldNames), nameFor(ref, oldNames, newNames)])
    ].join(' '))
  };
}

export function filterLogEntries(
  entries: ReturnType<typeof presentLog>[],
  search: string,
  action: string,
  fromDate: string,
  toDate: string
) {
  const query = logText(search);
  const from = fromDate ? new Date(fromDate + 'T00:00:00') : null;
  const to = toDate ? new Date(toDate + 'T00:00:00') : null;
  if (to) to.setDate(to.getDate() + 1);

  return entries.filter(({ log, searchable }) => {
    const date = new Date(log.created_at);
    return (action === 'all' || log.action === action) &&
      (!query || searchable.includes(query)) &&
      (!from || date >= from) &&
      (!to || date < to);
  });
}
