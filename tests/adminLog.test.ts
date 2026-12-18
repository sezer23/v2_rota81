import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectLogIds, filterLogEntries, presentLog, type AdminLog, type LogDirectory } from '../src/utils/adminLog';

const admin = '10000000-0000-4000-8000-000000000001';
const reviewer = '10000000-0000-4000-8000-000000000002';
const user = '10000000-0000-4000-8000-000000000003';
const hotel = '10000000-0000-4000-8000-000000000004';
const unrelated = '10000000-0000-4000-8000-000000000005';

const directory: LogDirectory = {
  hotels: new Map([[hotel, 'Işık Otel']]),
  people: new Map([[admin, 'Yasemin Aydın'], [reviewer, 'İpek Gül'], [user, 'Çağrı Şahin']])
};

function record(overrides: Partial<AdminLog> = {}): AdminLog {
  return {
    id: 'example-audit-id',
    action: 'approve_hotel_photo',
    admin_id: admin,
    target_hotel_id: hotel,
    target_user_id: null,
    old_data: { status: 'pending', hotel_id: hotel, uploaded_by: user, reviewed_by: null },
    new_data: { status: 'approved', hotel_id: hotel, uploaded_by: user, reviewed_by: reviewer },
    created_at: '2026-12-07T12:00:00',
    ...overrides
  };
}

test('photo approval resolves separate administrator, reviewer and uploader without altering raw data', () => {
  const audit = record({ new_data: { photo: { hotel_id: hotel, reviewed_by: reviewer, uploaded_by: user, id: unrelated } } });
  const raw = structuredClone(audit);
  const entry = presentLog(audit, directory);

  assert.equal(entry.hotelLabel, 'Işık Otel');
  assert.equal(entry.adminLabel, 'Yasemin Aydın');
  assert.equal(entry.changes.find(change => change.key === 'photo.reviewed_by')?.after, 'İpek Gül');
  assert.equal(entry.changes.find(change => change.key === 'photo.uploaded_by')?.after, 'Çağrı Şahin');
  assert.equal(entry.changes.find(change => change.key === 'photo.hotel_id')?.after, 'Işık Otel');
  assert.deepEqual(entry.log, raw);
  assert.deepEqual(collectLogIds([audit, audit]), { hotels: [hotel], people: [admin, user, reviewer] });
});

test('all observed audit actions use the shared identity display and name search', () => {
  for (const action of [
    'approve_hotel_photo', 'reject_hotel_photo', 'create_hotel', 'update_hotel',
    'publish_hotel', 'unpublish_hotel', 'approve_hotel_change', 'reject_hotel_change',
    'approve_hotel_partner', 'update_hotel_partner', 'update_user_profile'
  ]) {
    const audit = record({ action, target_user_id: user });
    const entry = presentLog(audit, directory);
    assert.equal(entry.hotelLabel, 'Işık Otel', action);
    assert.equal(entry.userLabel, 'Çağrı Şahin', action);
    for (const query of ['IŞIK OTEL', 'YASEMİN AYDIN', 'İPEK GÜL', 'ÇAĞRI ŞAHİN']) {
      assert.deepEqual(filterLogEntries([entry], query, action, '2026-12-07', '2026-12-07'), [entry]);
    }
    assert.deepEqual(filterLogEntries([entry], '', 'different_action', '', ''), []);
    assert.deepEqual(filterLogEntries([entry], '', 'all', '', '2026-12-06'), []);
  }
});

test('embedded historic names are scoped by ID, and snapshots survive later renames', () => {
  const renamed = record({
    action: 'update_hotel', old_data: { id: hotel, name: 'Eski Ad' },
    new_data: { id: hotel, name: 'Yeni Ad' }, identity_snapshot: { hotels: { [hotel]: 'Yeni Ad' } }
  });
  const entry = presentLog(renamed, directory);
  assert.equal(entry.hotelLabel, 'Yeni Ad');
  assert.equal(entry.changes.find(change => change.key === 'name')?.before, 'Eski Ad');

  const partner = presentLog(record({
    action: 'update_hotel_partner', target_hotel_id: null, old_data: null,
    new_data: { partner: { hotel_name: 'Başvurudaki Otel' } }
  }), directory);
  assert.equal(partner.hotelLabel, 'Başvurudaki Otel');

  const differentHotel = presentLog(record({
    new_data: { partner: { hotel_id: unrelated, hotel_name: 'Başka Otel' } }
  }), directory);
  assert.equal(differentHotel.hotelLabel, 'Işık Otel');
  assert.equal(differentHotel.changes.find(change => change.key === 'partner.hotel_id')?.after, 'Başka Otel');

  const photo = presentLog(record({
    identity_snapshot: { hotels: { [hotel]: 'Tarihi Otel Adı' }, people: { [reviewer]: 'Eski Yönetici Adı' } }
  }), directory);
  assert.equal(photo.hotelLabel, 'Tarihi Otel Adı');
  assert.equal(photo.changes.find(change => change.key === 'reviewed_by')?.after, 'Eski Yönetici Adı');
  assert.equal(filterLogEntries([photo], 'ESKİ YÖNETİCİ ADI', 'all', '', '').length, 1);
});

test('missing records, known deletions, empty names and failed lookups have distinct display', () => {
  const empty: LogDirectory = { hotels: new Map(), people: new Map([[admin, null]]) };
  const entry = presentLog(record({ target_user_id: user }), empty);
  assert.equal(entry.adminLabel, 'Ad soyad kayıtlı değil');
  assert.equal(entry.hotelLabel, 'Otel kaydı bulunamadı');
  assert.equal(entry.userLabel, 'Kullanıcı kaydı bulunamadı');
  assert.equal(entry.changes.find(change => change.key === 'reviewed_by')?.after, 'Yönetici kaydı bulunamadı');

  const deleted = presentLog(record({ action: 'delete_hotel', old_data: { name: 'Eski Otel' }, new_data: null }), empty);
  assert.equal(deleted.hotelLabel, 'Eski Otel (silinmiş otel)');
  const failed = presentLog(record(), { ...empty, unavailable: { hotels: true, people: false } });
  assert.equal(failed.hotelLabel, 'Ad yüklenemedi');
});
