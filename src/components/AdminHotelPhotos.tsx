import { useEffect, useRef, useState } from 'react';
import { RefreshCw, Image, CheckCircle, XCircle, Star } from 'lucide-react';
import { supabase } from '../utils/supabase';

type PhotoStatus = 'pending' | 'approved' | 'rejected';

type Photo = {
    id: string;
    hotel_id: string;
    storage_path: string;
    file_size: number;
    width: number;
    height: number;
    status: PhotoStatus;
    is_cover: boolean;
    rights_confirmed: boolean;
    review_note: string;
    created_at: string;
    reviewed_at: string | null;
    hotel: {
        name: string;
        city: string;
        published: boolean;
    } | null;
    url?: string;
};

const PAGE_SIZE = 24;

const statusLabels = {
    pending: 'Onay bekliyor',
    approved: 'Onaylandı',
    rejected: 'Reddedildi'
};

const statusColors = {
    pending: 'bg-amber-50 text-amber-700',
    approved: 'bg-emerald-50 text-emerald-700',
    rejected: 'bg-rose-50 text-rose-700'
};

const buttonClass =
    'rounded-lg border px-3 py-2 text-sm disabled:cursor-not-allowed';

function errorText(error: unknown) {
    return error && typeof error === 'object' && 'message' in error
        ? String(error.message)
        : 'İşlem tamamlanamadı.';
}

async function requireStaff() {
    if (!supabase) {
        throw new Error('Supabase bağlantısı bulunamadı.');
    }

    const result = await supabase.rpc('rota81_is_staff');

    if (result.error || result.data !== true) {
        throw new Error('Yönetici yetkisi gerekli.');
    }

    return supabase;
}

export function AdminHotelPhotos() {

    const [photos, setPhotos] = useState<Photo[]>([]);
    const [filter, setFilter] = useState<PhotoStatus | 'all'>('pending');
    const [search, setSearch] = useState('');
    const [query, setQuery] = useState('');
    const [page, setPage] = useState(0);
    const [total, setTotal] = useState(0);

    const [counts, setCounts] = useState({
        pending: 0,
        approved: 0,
        rejected: 0
    });

    const [loading, setLoading] = useState(true);
    const [ready, setReady] = useState(false);
    const [saving, setSaving] = useState(false);

    const [processingPhoto, setProcessingPhoto] = useState<{
        id: string;
        decision: 'approve' | 'reject';
    } | null>(null);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [notes, setNotes] = useState<Record<string, string>>({});
    const [expanded, setExpanded] = useState<string | null>(null);
    const [revision, setRevision] = useState(0);

    const operationRef = useRef(false);
    const mountedRef = useRef(false);

    useEffect(() => {
        mountedRef.current = true;

        return () => {
            mountedRef.current = false;
        };
    }, []);

    useEffect(() => {
        let cancelled = false;

        async function load() {

            setLoading(true);
            setReady(false);
            setError('');
            setPhotos([]);

            try {

                const client = await requireStaff();

                const statuses = [
                    'pending',
                    'approved',
                    'rejected'
                ] as const;

                const countResults = await Promise.all(
                    statuses.map(status =>
                        client.from('rota81_hotel_photos')
                            .select('id', {
                                count: 'exact',
                                head: true
                            })
                            .eq('upload_status', 'uploaded')
                            .eq('status', status)
                    )
                );

                for (const result of countResults) {
                    if (result.error) throw result.error;
                }

                let request = client
                    .from('rota81_hotel_photos')
                    .select(
                        'id,hotel_id,storage_path,file_size,width,height,status,is_cover,rights_confirmed,review_note,created_at,reviewed_at,hotel:rota81_hotels!inner(name,city,published)',
                        { count: 'exact' }
                    )
                    .eq('upload_status', 'uploaded')
                    .eq('storage_provider', 'supabase')
                    .eq('storage_bucket', 'hotel-photos');

                if (filter !== 'all') {
                    request = request.eq('status', filter);
                }

                if (query) {

                    const safeQuery = query.replace(
                        /[^a-zA-Z0-9\u00C0-\u024F\s-]/g,
                        ' '
                    ).trim();

                    if (safeQuery) {
                        request = request.or(
                            `name.ilike.%${safeQuery}%,city.ilike.%${safeQuery}%`,
                            { referencedTable: 'hotel' }
                        );
                    }
                }

                const result = await request
                    .order('created_at', {
                        ascending: filter === 'pending'
                    })
                    .order('id')
                    .range(
                        page * PAGE_SIZE,
                        (page + 1) * PAGE_SIZE - 1
                    );

                if (result.error) throw result.error;

                const rows = (result.data ?? []) as unknown as Photo[];

                const urls = new Map<string, string>();

                if (rows.length) {

                    const signed = await client.storage
                        .from('hotel-photos')
                        .createSignedUrls(
                            rows.map(photo => photo.storage_path),
                            300
                        );

                    if (signed.error) throw signed.error;

                    for (const item of signed.data ?? []) {
                        if (item.path && item.signedUrl) {
                            urls.set(item.path, item.signedUrl);
                        }
                    }
                }

                if (cancelled) return;

                setCounts({
                    pending: countResults[0].count ?? 0,
                    approved: countResults[1].count ?? 0,
                    rejected: countResults[2].count ?? 0
                });

                setTotal(result.count ?? 0);

                if (
                    page > 0 &&
                    rows.length === 0
                ) {
                    setPage(page - 1);
                    return;
                }

                setPhotos(rows.map(photo => ({
                    ...photo,
                    url: urls.get(photo.storage_path)
                })));

                setReady(true);

            } catch (err) {

                if (!cancelled) {
                    setError(errorText(err));
                    setTotal(0);
                }

            } finally {

                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void load();

        return () => {
            cancelled = true;
        };

    }, [filter, query, page, revision]);

    useEffect(() => {

        if (!ready || loading || saving || !photos.length) return;

        let cancelled = false;
        let refreshing = false;

        async function refreshUrls() {

            if (
                cancelled ||
                refreshing ||
                operationRef.current
            ) return;

            refreshing = true;

            try {

                const client = await requireStaff();

                const result = await client.storage
                    .from('hotel-photos')
                    .createSignedUrls(
                        photos.map(photo => photo.storage_path),
                        300
                    );

                if (result.error) throw result.error;

                if (cancelled || operationRef.current) return;

                const urls = new Map<string, string>();

                for (const item of result.data ?? []) {
                    if (item.path && item.signedUrl) {
                        urls.set(item.path, item.signedUrl);
                    }
                }

                setPhotos(previous => previous.map(photo => ({
                    ...photo,
                    url: urls.get(photo.storage_path)
                })));

            } catch {

                if (!cancelled) {
                    setPhotos(previous => previous.map(photo => ({
                        ...photo,
                        url: undefined
                    })));

                    setReady(false);
                    setError('Fotoğraf bağlantıları yenilenemedi. Listeyi yenileyin.');
                }

            } finally {
                refreshing = false;
            }
        }

        const timer = window.setInterval(
            () => void refreshUrls(),
            240000
        );

        function onVisibility() {
            if (document.visibilityState === 'visible') {
                void refreshUrls();
            }
        }

        document.addEventListener(
            'visibilitychange',
            onVisibility
        );

        return () => {
            cancelled = true;
            window.clearInterval(timer);
            document.removeEventListener(
                'visibilitychange',
                onVisibility
            );
        };

    }, [photos, ready, loading, saving]);

    async function review(
        photo: Photo,
        decision: 'approve' | 'reject'
    ) {

        if (
            !ready ||
            loading ||
            operationRef.current ||
            photo.status !== 'pending'
        ) return;

        const note = (notes[photo.id] ?? '').trim();

        setError('');
        setMessage('');

        if (decision === 'reject' && !note) {
            setError('Reddetmek için gerekçe yazmalısınız.');
            return;
        }

        if (note.length > 1000) {
            setError('Yönetici notu en fazla 1000 karakter olabilir.');
            return;
        }

        if (decision === 'approve' && !photo.url) {
            setError('Fotoğraf ön izlemesi yüklenmeden onay verilemez.');
            return;
        }

        if (!window.confirm(
            (photo.hotel?.name ?? 'Otel') +
            ' fotoğrafı ' +
            (decision === 'approve'
                ? 'onaylansın mı?'
                : 'reddedilsin mi?')
        )) return;

        operationRef.current = true;
        setSaving(true);
        setProcessingPhoto({
            id: photo.id,
            decision
        });

        try {

            const client = await requireStaff();

            const result = await client.rpc(
                'rota81_review_hotel_photo',
                {
                    p_photo_id: photo.id,
                    p_decision: decision,
                    p_note: note
                }
            );

            if (result.error) throw result.error;

            if (!mountedRef.current) return;

            setNotes(previous => {
                const next = { ...previous };
                delete next[photo.id];
                return next;
            });

            const nextStatus: PhotoStatus =
                decision === 'approve'
                    ? 'approved'
                    : 'rejected';

            setCounts(previous => ({
                ...previous,
                pending: Math.max(0, previous.pending - 1),
                [nextStatus]: previous[nextStatus] + 1
            }));

            if (filter === 'pending') {

                setPhotos(previous =>
                    previous.filter(item => item.id !== photo.id)
                );

                setTotal(previous =>
                    Math.max(0, previous - 1)
                );

                setExpanded(previous =>
                    previous === photo.id ? null : previous
                );

            } else {

                setPhotos(previous =>
                    previous.map(item =>
                        item.id === photo.id
                            ? {
                                ...item,
                                status: nextStatus,
                                review_note: note,
                                reviewed_at: new Date().toISOString(),
                                is_cover: false
                            }
                            : item
                    )
                );
            }

            setMessage(
                decision === 'approve'
                    ? 'Fotoğraf onaylandı.'
                    : 'Fotoğraf reddedildi.'
            );

            if (
                filter === 'pending' &&
                photos.length === 1 &&
                page > 0
            ) {
                setPage(value => Math.max(0, value - 1));
            }

        } catch (err) {

            if (mountedRef.current) {
                setError(errorText(err));
            }

        } finally {

            operationRef.current = false;

            if (mountedRef.current) {
                setSaving(false);
                setProcessingPhoto(null);
            }
        }
    }

    function changeFilter(value: PhotoStatus | 'all') {
        setFilter(value);
        setPage(0);
        setExpanded(null);
        setMessage('');
    }

    return (

        <section className="space-y-5">

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">

                {(['pending', 'approved', 'rejected'] as const).map(status => (

                    <button
                        key={status}
                        type="button"
                        disabled={loading || saving}
                        onClick={() => changeFilter(status)}
                        className={`rounded-xl border bg-white p-4 text-left disabled:opacity-50 ${
                            filter === status
                                ? 'ring-2 ring-slate-700'
                                : ''
                        }`}
                    >
                        <p className="text-sm text-slate-500">
                            {statusLabels[status]}
                        </p>

                        <p className="mt-2 text-3xl font-bold">
                            {ready ? counts[status] : '-'}
                        </p>
                    </button>

                ))}

            </div>

            <div className="space-y-4 rounded-xl border bg-white p-4">

                <div className="flex flex-wrap items-center gap-3">

                    <Image size={22} />

                    <h3 className="mr-auto font-bold">
                        Fotoğraf Onayları
                    </h3>

                    <button
                        type="button"
                        disabled={loading || saving}
                        onClick={() => setRevision(value => value + 1)}
                        className={buttonClass}
                        aria-label="Fotoğraf listesini yenile"
                    >
                        <RefreshCw size={18} />
                    </button>

                </div>

                <form
                    className="flex flex-wrap gap-2"
                    onSubmit={event => {
                        event.preventDefault();
                        if (saving || loading) return;
                        setQuery(search.trim());
                        setPage(0);
                        setExpanded(null);
                    }}
                >

                    <input
                        value={search}
                        maxLength={100}
                        disabled={saving || loading}
                        onChange={event => setSearch(event.target.value)}
                        placeholder="Otel adı veya şehir ara..."
                        aria-label="Otel veya şehir ara"
                        className="min-w-40 flex-1 rounded-lg border p-2 text-sm"
                    />

                    <button
                        type="submit"
                        disabled={loading || saving}
                        className={buttonClass}
                    >
                        Ara
                    </button>

                    <button
                        type="button"
                        disabled={loading || saving}
                        onClick={() => {
                            setSearch('');
                            setQuery('');
                            setPage(0);
                        }}
                        className={buttonClass}
                    >
                        Temizle
                    </button>

                    <select
                        value={filter}
                        disabled={loading || saving}
                        onChange={event =>
                            changeFilter(
                                event.target.value as PhotoStatus | 'all'
                            )
                        }
                        aria-label="Fotoğraf durum filtresi"
                        className="rounded-lg border p-2 text-sm"
                    >
                        <option value="all">Tümü</option>
                        <option value="pending">Onay bekleyen</option>
                        <option value="approved">Onaylanan</option>
                        <option value="rejected">Reddedilen</option>
                    </select>

                </form>

                {error && (
                    <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
                        {error}
                    </p>
                )}

                {message && (
                    <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">
                        {message}
                    </p>
                )}

                {loading && (
                    <p className="py-6 text-center text-sm text-slate-500">
                        Fotoğraflar yükleniyor...
                    </p>
                )}

                {!loading && ready && !photos.length && (
                    <p className="py-8 text-center text-sm text-slate-500">
                        Bu filtreye uygun fotoğraf bulunamadı.
                    </p>
                )}

                <div className="grid gap-4 xl:grid-cols-2">

                    {photos.map(photo => (

                        <article
                            key={photo.id}
                            className={`overflow-hidden rounded-xl border ${
                                expanded === photo.id
                                    ? 'xl:col-span-2'
                                    : ''
                            }`}
                        >

                            {photo.url ? (

                                <button
                                    type="button"
                                    className="block w-full bg-slate-100"
                                    aria-label="Fotoğrafı büyüt veya küçült"
                                    onClick={() =>
                                        setExpanded(
                                            expanded === photo.id
                                                ? null
                                                : photo.id
                                        )
                                    }
                                >
                                    <img
                                        src={photo.url}
                                        alt={`${photo.hotel?.name ?? 'Otel'} fotoğrafı`}
                                        loading="lazy"
                                        referrerPolicy="no-referrer"
                                        onError={() => {
                                            setPhotos(previous =>
                                                previous.map(item =>
                                                    item.id === photo.id
                                                        ? { ...item, url: undefined }
                                                        : item
                                                )
                                            );
                                        }}
                                        className={`w-full ${
                                            expanded === photo.id
                                                ? 'max-h-[75vh] object-contain'
                                                : 'aspect-video object-cover'
                                        }`}
                                    />
                                </button>

                            ) : (

                                <div className="flex aspect-video items-center justify-center bg-slate-100 text-sm text-slate-500">
                                    Ön izleme kullanılamıyor.
                                </div>

                            )}

                            <div className="space-y-3 p-4">

                                <div className="flex flex-wrap items-start justify-between gap-2">

                                    <div>
                                        <h4 className="font-bold">
                                            {photo.hotel?.name ?? 'Otel'}
                                        </h4>

                                        <p className="text-sm text-slate-500">
                                            {photo.hotel?.city ?? '-'}
                                        </p>
                                    </div>

                                    <span className={`rounded-md px-2 py-1 text-xs font-semibold ${statusColors[photo.status]}`}>
                                        {statusLabels[photo.status]}
                                    </span>

                                </div>

                                <p className="text-xs text-slate-500">
                                    {photo.width} × {photo.height} px
                                    {' · '}
                                    {(photo.file_size / 1024).toFixed(1)} KiB
                                    {' · WebP'}
                                </p>

                                <p className="text-xs text-slate-500">
                                    Yükleme: {new Date(photo.created_at).toLocaleString('tr-TR')}
                                </p>

                                <p className="text-xs text-slate-500">
                                    Otel: {photo.hotel?.published ? 'Yayında' : 'Taslak'}
                                </p>

                                <p className="text-xs text-emerald-700">
                                    {photo.rights_confirmed
                                        ? 'Kullanım hakkı beyan edildi.'
                                        : 'Kullanım hakkı beyanı yok.'}
                                </p>

                                {photo.is_cover && (
                                    <p className="flex items-center gap-1 text-sm text-amber-700">
                                        <Star size={15} />
                                        Kapak fotoğrafı
                                    </p>
                                )}

                                {photo.status === 'pending' ? (

                                    <>

                                        <textarea
                                            value={notes[photo.id] ?? ''}
                                            disabled={
                                                processingPhoto?.id === photo.id ||
                                                loading ||
                                                !ready
                                            }
                                            maxLength={1000}
                                            rows={3}
                                            placeholder="Yönetici notu (ret durumunda zorunlu)"
                                            aria-label="Yönetici değerlendirme notu"
                                            onChange={event =>
                                                setNotes(previous => ({
                                                    ...previous,
                                                    [photo.id]: event.target.value
                                                }))
                                            }
                                            className="w-full rounded-lg border p-3 text-sm"
                                        />

                                        <div className="grid grid-cols-2 gap-2">

                                            <button
                                                type="button"
                                                disabled={saving || loading || !ready}
                                                aria-busy={
                                                    processingPhoto?.id === photo.id &&
                                                    processingPhoto.decision === 'reject'
                                                }
                                                style={{
                                                    opacity: processingPhoto?.id === photo.id ? 0.65 : 1
                                                }}
                                                onClick={() => void review(photo, 'reject')}
                                                className="flex items-center justify-center gap-2 rounded-lg border border-rose-200 px-3 py-2 text-sm text-rose-700 disabled:cursor-not-allowed"
                                            >
                                                {processingPhoto?.id === photo.id &&
                                                processingPhoto.decision === 'reject'
                                                    ? (
                                                        <>
                                                            <RefreshCw size={16} className="animate-spin" />
                                                            Reddediliyor...
                                                        </>
                                                    )
                                                    : (
                                                        <>
                                                            <XCircle size={16} />
                                                            Reddet
                                                        </>
                                                    )
                                                }
                                            </button>

                                            <button
                                                type="button"
                                                disabled={
                                                    saving ||
                                                    loading ||
                                                    !ready ||
                                                    !photo.url ||
                                                    !photo.rights_confirmed
                                                }
                                                aria-busy={
                                                    processingPhoto?.id === photo.id &&
                                                    processingPhoto.decision === 'approve'
                                                }
                                                style={{
                                                    opacity: processingPhoto?.id === photo.id ? 0.65 : 1
                                                }}
                                                onClick={() => void review(photo, 'approve')}
                                                className="flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm text-white disabled:cursor-not-allowed"
                                            >
                                                {processingPhoto?.id === photo.id &&
                                                processingPhoto.decision === 'approve'
                                                    ? (
                                                        <>
                                                            <RefreshCw size={16} className="animate-spin" />
                                                            Onaylanıyor...
                                                        </>
                                                    )
                                                    : (
                                                        <>
                                                            <CheckCircle size={16} />
                                                            Onayla
                                                        </>
                                                    )
                                                }
                                            </button>

                                        </div>

                                    </>

                                ) : (

                                    <div className="rounded-lg bg-slate-50 p-3 text-sm">

                                        <p>
                                            Değerlendirme: {photo.reviewed_at
                                                ? new Date(photo.reviewed_at).toLocaleString('tr-TR')
                                                : '-'}
                                        </p>

                                        {photo.review_note && (
                                            <p className="mt-2 whitespace-pre-wrap break-words">
                                                Yönetici notu: {photo.review_note}
                                            </p>
                                        )}

                                    </div>

                                )}

                            </div>

                        </article>

                    ))}

                </div>

                {ready && total > 0 && (

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">

                        <p className="text-sm text-slate-500">
                            {total} fotoğraf
                            {' · Sayfa '}
                            {page + 1} / {Math.ceil(total / PAGE_SIZE)}
                        </p>

                        <div className="flex gap-2">

                            <button
                                type="button"
                                disabled={page === 0 || loading || saving}
                                onClick={() => {
                                    setExpanded(null);
                                    setPage(value => value - 1);
                                }}
                                className={buttonClass}
                            >
                                Önceki
                            </button>

                            <button
                                type="button"
                                disabled={
                                    (page + 1) * PAGE_SIZE >= total ||
                                    loading ||
                                    saving
                                }
                                onClick={() => {
                                    setExpanded(null);
                                    setPage(value => value + 1);
                                }}
                                className={buttonClass}
                            >
                                Sonraki
                            </button>

                        </div>

                    </div>

                )}

            </div>

        </section>
    );
}