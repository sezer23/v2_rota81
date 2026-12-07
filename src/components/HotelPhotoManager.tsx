import { useEffect, useRef, useState } from 'react';
import { ImagePlus, UploadCloud, Trash2, X, RefreshCw, Star, ArrowUp, ArrowDown } from 'lucide-react';
import { supabase } from '../utils/supabase';
import { uploadHotelPhotoWithRetry } from '../utils/hotelPhotoUpload';
import {
    compressHotelImage,
    type CompressedHotelImage
} from '../utils/hotelImageCompression';

interface Props {
    hotelId: string;
    userId: string;
}

interface HotelPhoto {
    id: string;
    storage_path: string;
    file_size: number;
    status: 'pending' | 'approved' | 'rejected';
    upload_status: 'reserved' | 'uploaded' | 'deleting';
    is_cover: boolean;
    review_note: string;
    sort_order: number;
    url?: string;
}

interface SelectedPhoto extends CompressedHotelImage {
    id: string;
    preview: string;
}

const MAX_PHOTOS = 20;
const BUCKET = 'hotel-photos';

const statusLabels = {
    pending: 'Onay bekliyor',
    approved: 'Onaylandı',
    rejected: 'Reddedildi'
};

const buttonClass =
    'rounded-lg border px-3 py-2 text-sm font-medium disabled:cursor-not-allowed';

export function HotelPhotoManager({
    hotelId,
    userId
}: Props) {

    const [photos, setPhotos] = useState<HotelPhoto[]>([]);
    const photosRef = useRef<HotelPhoto[]>([]);

    useEffect(() => {
        photosRef.current = photos;
    }, [photos]);
    const [selected, setSelected] = useState<SelectedPhoto[]>([]);
    const [rights, setRights] = useState(false);
    const [allowed, setAllowed] = useState(false);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);

    const [processingPhoto, setProcessingPhoto] = useState<{
        id: string;
        action: 'delete' | 'cover' | 'up' | 'down';
    } | null>(null);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [progress, setProgress] = useState('');

    const [uploadProgress, setUploadProgress] = useState<{
        completed: number;
        total: number;
        detail: string;
    } | null>(null);
    const [dragging, setDragging] = useState(false);

    const [draggedPhotoId, setDraggedPhotoId] =
        useState<string | null>(null);

    const [dropTargetId, setDropTargetId] =
        useState<string | null>(null);

    const draggedPhotoRef = useRef<string | null>(null);

    const [photoFilter, setPhotoFilter] = useState<
        'all' | 'approved' | 'pending' | 'rejected'
    >('all');

    const sortablePhotos = photos.filter(
        photo =>
            photo.upload_status === 'uploaded' &&
            photo.status !== 'rejected'
    );

    const visiblePhotos = photos.filter(
        photo =>
            photoFilter === 'all' ||
            (
                photo.upload_status === 'uploaded' &&
                photo.status === photoFilter
            )
    );

    const inputRef = useRef<HTMLInputElement>(null);
    const operationRef = useRef(false);
    const mountedRef = useRef(false);
    const previewUrls = useRef(new Set<string>());

    const remaining = Math.max(
        0,
        MAX_PHOTOS - photos.length - selected.length
    );

    async function getToken() {

        if (!supabase) {
            throw new Error('Supabase bağlantısı bulunamadı.');
        }

        const { data, error } =
            await supabase.auth.getSession();

        if (
            error ||
            !data.session ||
            data.session.user.id !== userId
        ) {
            throw new Error('Oturum geçersiz.');
        }

        return data.session.access_token;
    }

    async function loadPhotos(preserveGallery = false) {

        if (!preserveGallery) {
            setLoading(true);
            setAllowed(false);
        }

        try {

            await getToken();

            const client = supabase!;

            const permission = await client.rpc(
                'rota81_can_manage_hotel_photos',
                { p_hotel_id: hotelId }
            );

            if (permission.error) {
                throw new Error(
                    'Fotoğraf yönetimi doğrulanamadı.'
                );
            }

            if (permission.data !== true) {
                if (mountedRef.current) {
                    setAllowed(false);
                    setPhotos([]);
                    photosRef.current = [];
                }

                throw new Error(
                    'Fotoğraf yönetimi için yetkiniz bulunmuyor.'
                );
            }

            const result = await client
                .from('rota81_hotel_photos')
                .select(
                    'id, storage_path, file_size, status, upload_status, is_cover, review_note, sort_order'
                )
                .eq('hotel_id', hotelId)
                .order('sort_order')
                .order('id');

            if (result.error) {
                throw new Error(result.error.message);
            }

            const rows = (result.data ?? []) as HotelPhoto[];

            const urls = new Map<string, string>();

            if (preserveGallery) {
                for (const photo of photosRef.current) {
                    if (photo.url && photo.upload_status === 'uploaded') {
                        urls.set(photo.storage_path, photo.url);
                    }
                }
            }

            const uploaded = rows.filter(
                photo =>
                    photo.upload_status === 'uploaded' &&
                    !urls.has(photo.storage_path)
            );

            if (uploaded.length > 0) {

                const signed = await client.storage
                    .from(BUCKET)
                    .createSignedUrls(
                        uploaded.map(photo => photo.storage_path),
                        300
                    );

                if (signed.error) {
                    throw new Error(signed.error.message);
                }

                for (const item of signed.data ?? []) {
                    if (item.path && item.signedUrl) {
                        urls.set(item.path, item.signedUrl);
                    }
                }
            }

            if (!mountedRef.current) return;

            setPhotos(
                rows.map(photo => ({
                    ...photo,
                    url: urls.get(photo.storage_path)
                }))
            );

            setAllowed(true);

        } catch (err) {

            if (mountedRef.current) {
                if (!preserveGallery) {
                    setAllowed(false);
                    setPhotos([]);
                    photosRef.current = [];
                }

                setError(
                    err instanceof Error
                        ? err.message
                        : 'Fotoğraflar yüklenemedi.'
                );
            }

        } finally {

            if (mountedRef.current) {
                setLoading(false);
            }
        }
    }

    useEffect(() => {

        mountedRef.current = true;
        void loadPhotos();

        return () => {

            mountedRef.current = false;

            for (const url of previewUrls.current) {
                URL.revokeObjectURL(url);
            }

            previewUrls.current.clear();
        };

    }, [hotelId, userId]);

    useEffect(() => {

        if (!allowed || busy || loading) return;

        let cancelled = false;
        let refreshing = false;

        async function refreshPhotoUrls() {

            if (
                cancelled ||
                refreshing ||
                operationRef.current
            ) return;

            refreshing = true;

            try {

                await getToken();

                const paths = photos
                    .filter(
                        photo => photo.upload_status === 'uploaded'
                    )
                    .map(photo => photo.storage_path);

                if (paths.length === 0) return;

                const signed = await supabase!.storage
                    .from(BUCKET)
                    .createSignedUrls(paths, 300);

                if (signed.error) {
                    throw new Error(signed.error.message);
                }

                if (cancelled || operationRef.current) return;

                const urls = new Map<string, string>();

                for (const item of signed.data ?? []) {
                    if (item.path && item.signedUrl) {
                        urls.set(item.path, item.signedUrl);
                    }
                }

                setPhotos(previous =>
                    previous.map(photo => ({
                        ...photo,
                        url: urls.get(photo.storage_path) ?? photo.url
                    }))
                );

            } catch {

                if (!cancelled) {
                    console.warn(
                        'Hotel photo preview refresh failed.'
                    );
                }

            } finally {

                refreshing = false;
            }
        }

        const refreshTimer = window.setInterval(
            () => void refreshPhotoUrls(),
            240000
        );

        function handleVisibility() {
            if (
                document.visibilityState === 'visible' &&
                !operationRef.current
            ) {
                void refreshPhotoUrls();
            }
        }

        document.addEventListener(
            'visibilitychange',
            handleVisibility
        );

        return () => {

            cancelled = true;

            window.clearInterval(refreshTimer);

            document.removeEventListener(
                'visibilitychange',
                handleVisibility
            );
        };

    }, [hotelId, userId, allowed, busy, loading, photos]);

    function releasePreview(url: string) {
        URL.revokeObjectURL(url);
        previewUrls.current.delete(url);
    }

    async function addFiles(files: File[]) {

        if (
            operationRef.current ||
            loading ||
            !allowed ||
            files.length === 0
        ) return;

        if (files.length > remaining) {
            setError(
                `En fazla ${remaining} fotoğraf daha ekleyebilirsiniz.`
            );
            return;
        }

        operationRef.current = true;
        setBusy(true);
        setError('');
        setMessage('');
        setRights(false);

        setUploadProgress(null);

        const failures: string[] = [];

        try {

            for (let index = 0; index < files.length; index++) {

                if (!mountedRef.current) break;

                const file = files[index];

                setProgress(
                    `Fotoğraf hazırlanıyor: ${index + 1}/${files.length}`
                );

                try {

                    const compressed =
                        await compressHotelImage(file);

                    if (!mountedRef.current) break;

                    const preview = URL.createObjectURL(
                        compressed.blob
                    );

                    previewUrls.current.add(preview);

                    setSelected(previous => [
                        ...previous,
                        {
                            ...compressed,
                            id: crypto.randomUUID(),
                            preview
                        }
                    ]);

                } catch (err) {

                    failures.push(
                        `${file.name}: ${
                            err instanceof Error
                                ? err.message
                                : 'İşlenemedi.'
                        }`
                    );
                }
            }

            if (failures.length > 0) {
                setError(failures.join('\n'));
            }

        } finally {

            operationRef.current = false;
            setBusy(false);
            setProgress('');

            if (inputRef.current) {
                inputRef.current.value = '';
            }
        }
    }

    function removeSelected(id: string) {

        if (operationRef.current) return;

        const item = selected.find(
            photo => photo.id === id
        );

        if (item) {
            releasePreview(item.preview);
        }

        setSelected(previous =>
            previous.filter(photo => photo.id !== id)
        );

        setRights(false);
    }

    async function appendUploadedPhoto(
        photoId: string
    ): Promise<boolean> {

        try {

            await getToken();

            const client = supabase!;

            const result = await client
                .from('rota81_hotel_photos')
                .select(
                    'id, storage_path, file_size, status, upload_status, is_cover, review_note, sort_order'
                )
                .eq('hotel_id', hotelId)
                .eq('id', photoId)
                .eq('upload_status', 'uploaded')
                .single();

            if (result.error || !result.data) {
                return false;
            }

            const row = result.data as HotelPhoto;

            const existing = photosRef.current.find(
                item => item.id === row.id
            );

            let url = existing?.url;

            if (!url) {

                const signed = await client.storage
                    .from(BUCKET)
                    .createSignedUrl(row.storage_path, 300);

                if (!signed.error) {
                    url = signed.data?.signedUrl;
                }
            }

            if (!mountedRef.current) return false;

            const updatedPhoto = {
                ...row,
                url
            };

            const next = [
                ...photosRef.current.filter(
                    item => item.id !== row.id
                ),
                updatedPhoto
            ].sort((a, b) =>
                a.sort_order - b.sort_order ||
                a.id.localeCompare(b.id)
            );

            photosRef.current = next;
            setPhotos(next);

            return Boolean(url);

        } catch {
            return false;
        }
    }

    async function uploadSelected() {

        if (
            operationRef.current ||
            loading ||
            !allowed ||
            !rights ||
            selected.length === 0
        ) return;

        operationRef.current = true;
        setBusy(true);
        setError('');
        setMessage('');

        const batch = [...selected];
        const total = batch.length;
        let completed = 0;
        let needsReconciliation = false;

        setUploadProgress({
            completed: 0,
            total,
            detail: 'Yükleme başlatılıyor...'
        });

        try {

            for (const photo of batch) {

                if (!mountedRef.current) break;

                const result = await uploadHotelPhotoWithRetry({
                    hotelId,
                    requestId: photo.id,
                    blob: photo.blob,
                    getToken,
                    isActive: () => mountedRef.current,

                    onAttempt: () => {
                        setUploadProgress({
                            completed,
                            total,
                            detail: `${completed + 1}. fotoğraf yükleniyor...`
                        });
                    },

                    onWait: (seconds, attempt) => {
                        setUploadProgress({
                            completed,
                            total,
                            detail: `Otomatik yeniden deneme ${attempt}/3 — ${seconds} saniye bekleniyor.`
                        });
                    }
                });

                if (!mountedRef.current) break;

                if (!result.photoId) {
                    throw new Error(
                        'Fotoğraf kaydı doğrulanamadı.'
                    );
                }

                completed++;

                const galleryUpdated =
                    await appendUploadedPhoto(result.photoId);

                if (!galleryUpdated) {
                    needsReconciliation = true;
                }

                if (!mountedRef.current) break;

                releasePreview(photo.preview);

                setSelected(previous =>
                    previous.filter(
                        item => item.id !== photo.id
                    )
                );

                setUploadProgress({
                    completed,
                    total,
                    detail: completed === total
                        ? 'Yükleme tamamlandı.'
                        : 'Sıradaki fotoğraf hazırlanıyor...'
                });
            }

        } catch (err) {

            needsReconciliation = true;

            if (mountedRef.current) {
                setError(
                    `${completed}/${total} fotoğraf yüklendi. ` +
                    (
                        err instanceof Error
                            ? err.message
                            : 'Yükleme tamamlanamadı.'
                    )
                );
            }

        } finally {

            if (mountedRef.current) {

                setRights(false);

                if (needsReconciliation) {
                    await loadPhotos(true);
                }

                if (mountedRef.current) {
                    setBusy(false);
                    setProgress('');

                    setUploadProgress(previous =>
                        previous
                            ? {
                                ...previous,
                                detail: completed === total
                                    ? 'Yükleme tamamlandı.'
                                    : 'Yükleme durduruldu. Kalan fotoğraflar korundu.'
                            }
                            : null
                    );
                }
            }

            operationRef.current = false;
        }
    }
    async function deletePhoto(photo: HotelPhoto) {

        if (
            operationRef.current ||
            loading ||
            !allowed
        ) return;

        if (!window.confirm(
            'Bu fotoğraf kalıcı olarak silinsin mi?'
        )) return;

        operationRef.current = true;
        setBusy(true);
        setProcessingPhoto({ id: photo.id, action: 'delete' });
        setError('');
        setMessage('');

        try {

            const token = await getToken();

            const response = await fetch(
                `/api/hotel-photos/${photo.id}`,
                {
                    method: 'DELETE',
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            if (!response.ok) {
                throw new Error(
                    `Fotoğraf silinemedi (${response.status}).`
                );
            }

            const result = await response.json();

            if (result.ok !== true) {
                throw new Error('Silme işlemi doğrulanamadı.');
            }

            if (!mountedRef.current) return;

            setPhotos(previous =>
                previous.filter(item => item.id !== photo.id)
            );



        } catch (err) {

            setError(
                err instanceof Error
                    ? err.message
                    : 'Silme işlemi başarısız.'
            );

            if (mountedRef.current) {
                await loadPhotos(true);
            }

        } finally {

            operationRef.current = false;

            if (mountedRef.current) {
                setBusy(false);
                setProcessingPhoto(null);
            }
        }
    }

    async function setCoverPhoto(photo: HotelPhoto) {

        if (
            operationRef.current ||
            loading ||
            !allowed ||
            photo.status !== 'approved' ||
            photo.upload_status !== 'uploaded' ||
            photo.is_cover
        ) return;

        operationRef.current = true;
        setBusy(true);
        setProcessingPhoto({ id: photo.id, action: 'cover' });
        setError('');
        setMessage('');

        try {

            await getToken();

            const result = await supabase!.rpc(
                'rota81_set_hotel_cover_photo',
                { p_photo_id: photo.id }
            );

            if (result.error) {
                throw new Error(result.error.message);
            }

            if (!mountedRef.current) return;

            setPhotos(previous =>
                previous.map(item => ({
                    ...item,
                    is_cover: item.id === photo.id
                }))
            );



        } catch (err) {

            setError(
                err instanceof Error
                    ? err.message
                    : 'Kapak fotoğrafı güncellenemedi.'
            );

            if (mountedRef.current) {
                await loadPhotos(true);
            }

        } finally {

            operationRef.current = false;

            if (mountedRef.current) {
                setBusy(false);
                setProcessingPhoto(null);
            }
        }
    }

    function canReorder(photo: HotelPhoto) {
        return (
            allowed &&
            !busy &&
            !loading &&
            photoFilter === 'all' &&
            photo.upload_status === 'uploaded' &&
            photo.status !== 'rejected'
        );
    }

    function clearPhotoDrag() {
        draggedPhotoRef.current = null;
        setDraggedPhotoId(null);
        setDropTargetId(null);
    }

    async function savePhotoOrder(ids: string[]) {

        if (
            operationRef.current ||
            loading ||
            !allowed ||
            photoFilter !== 'all'
        ) return;

        const currentIds = sortablePhotos.map(item => item.id);

        if (
            ids.length !== currentIds.length ||
            new Set(ids).size !== ids.length ||
            ids.some(id => !currentIds.includes(id))
        ) return;

        if (
            ids.every((id, index) => id === currentIds[index])
        ) return;

        operationRef.current = true;
        setBusy(true);
        setError('');
        setMessage('');

        const previousOrder = new Map(
            photos.map(item => [item.id, item.sort_order])
        );

        const nextOrder = new Map(
            ids.map((id, index) => [id, index])
        );

        // Update immediately without changing image URLs.

        setPhotos(previous =>
            previous.map(item => ({
                ...item,
                sort_order:
                    nextOrder.get(item.id) ?? item.sort_order
            })).sort((a, b) =>
                a.sort_order - b.sort_order ||
                a.id.localeCompare(b.id)
            )
        );

        try {

            await getToken();

            const result = await supabase!.rpc(
                'rota81_reorder_hotel_photos',
                {
                    p_hotel_id: hotelId,
                    p_photo_ids: ids
                }
            );

            if (result.error) {
                throw new Error(result.error.message);
            }

        } catch (err) {

            if (mountedRef.current) {

                setPhotos(previous =>
                    previous.map(item => ({
                        ...item,
                        sort_order:
                            previousOrder.get(item.id) ??
                            item.sort_order
                    })).sort((a, b) =>
                        a.sort_order - b.sort_order ||
                        a.id.localeCompare(b.id)
                    )
                );

                setError(
                    err instanceof Error
                        ? err.message
                        : 'Fotoğraf sırası kaydedilemedi.'
                );

                await loadPhotos(true);
            }

        } finally {

            operationRef.current = false;

            if (mountedRef.current) {
                setBusy(false);
            }
        }
    }

    async function movePhoto(
        photo: HotelPhoto,
        direction: -1 | 1
    ) {

        if (!canReorder(photo)) return;

        const ids = sortablePhotos.map(item => item.id);
        const index = ids.indexOf(photo.id);
        const target = index + direction;

        if (
            index < 0 ||
            target < 0 ||
            target >= ids.length
        ) return;

        [ids[index], ids[target]] =
            [ids[target], ids[index]];

        await savePhotoOrder(ids);
    }

    async function dropPhoto(
        sourceId: string,
        targetId: string
    ) {

        if (sourceId === targetId) return;

        const ids = sortablePhotos.map(item => item.id);

        const sourceIndex = ids.indexOf(sourceId);
        const targetIndex = ids.indexOf(targetId);

        if (sourceIndex < 0 || targetIndex < 0) return;

        ids.splice(sourceIndex, 1);
        ids.splice(targetIndex, 0, sourceId);

        await savePhotoOrder(ids);
    }

    return (

        <section className="mt-5 space-y-4 rounded-2xl border border-slate-200 bg-white p-5">

            <header className="flex flex-wrap items-center justify-between gap-3">

                <div>
                    <h2 className="flex items-center gap-2 text-lg font-bold">
                        <ImagePlus className="h-5 w-5" />
                        Tesis Fotoğrafları
                    </h2>

                    <p className="mt-1 text-sm text-slate-500">
                        Otelinizin fotoğraflarını yönetin.
                    </p>
                </div>

                <button
                    type="button"
                    className={buttonClass}
                    disabled={busy || loading}
                    onClick={() => {
                        setError('');
                        void loadPhotos(true);
                    }}
                >
                    <RefreshCw className="mr-1 inline h-4 w-4" />
                    Yenile
                </button>

            </header>

            {error && (
                <div className="whitespace-pre-wrap rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
                    {error}
                </div>
            )}

            {message && (
                <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">
                    {message}
                </div>
            )}

            {loading && (
                <p className="text-sm text-slate-500">
                    Fotoğraflar yükleniyor...
                </p>
            )}

            {allowed && (

                <>

                    <div className="flex justify-between text-sm text-slate-600">
                        <span>
                            {photos.length} / {MAX_PHOTOS} fotoğraf
                        </span>

                    </div>

                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                            className="h-full rounded-full bg-slate-700"
                            style={{
                                width: `${Math.min(
                                    100,
                                    (photos.length / MAX_PHOTOS) * 100
                                )}%`
                            }}
                        />
                    </div>

                    <input
                        ref={inputRef}
                        type="file"
                        multiple
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        disabled={busy || remaining === 0}
                        onChange={event =>
                            void addFiles(
                                Array.from(event.target.files ?? [])
                            )
                        }
                    />

                    <button
                        type="button"
                        disabled={busy || remaining === 0}
                        onClick={() => inputRef.current?.click()}
                        onDragOver={event => {
                            event.preventDefault();
                            if (
                                !busy &&
                                event.dataTransfer.types.includes('Files')
                            ) setDragging(true);
                        }}
                        onDragLeave={() => setDragging(false)}
                        onDrop={event => {
                            event.preventDefault();
                            setDragging(false);
                            void addFiles(
                                Array.from(event.dataTransfer.files)
                            );
                        }}
                        className={`flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed p-8 text-sm disabled:cursor-not-allowed ${
                            dragging
                                ? 'border-blue-500 bg-blue-50'
                                : 'border-slate-300 bg-slate-50'
                        }`}
                    >

                        <UploadCloud className="h-9 w-9 text-slate-400" />

                        <strong>
                            Fotoğraf seç veya buraya sürükle
                        </strong>

                        <span className="text-slate-500">
                            JPG, PNG, WebP - En fazla 20 MB
                        </span>

                        <span className="text-slate-500">
                            Kalan kapasite: {remaining} fotoğraf
                        </span>

                    </button>

                    {progress && (
                        <p role="status" className="text-sm font-medium text-blue-700">
                            {progress}
                        </p>
                    )}

                    {uploadProgress && (
                        <div
                            role="status"
                            className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
                        >
                            <div className="flex items-center justify-between gap-3">
                                <strong className="text-sm">
                                    Fotoğraf yükleme
                                </strong>

                                <strong className="text-xl tabular-nums">
                                    %{Math.floor(
                                        uploadProgress.completed /
                                        uploadProgress.total * 100
                                    )}
                                </strong>
                            </div>

                            <div
                                role="progressbar"
                                aria-label="Fotoğraf yükleme ilerlemesi"
                                aria-valuemin={0}
                                aria-valuemax={uploadProgress.total}
                                aria-valuenow={uploadProgress.completed}
                                className="h-2 overflow-hidden rounded-full bg-slate-200"
                            >
                                <div
                                    className="h-full rounded-full bg-blue-600 transition-all duration-300"
                                    style={{
                                        width: `${
                                            uploadProgress.completed /
                                            uploadProgress.total * 100
                                        }%`
                                    }}
                                />
                            </div>

                            <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-600">
                                <span>
                                    {uploadProgress.completed} / {uploadProgress.total} fotoğraf yüklendi
                                </span>

                                <span>
                                    {uploadProgress.total - uploadProgress.completed} fotoğraf kaldı
                                </span>
                            </div>

                            <p className="text-xs text-slate-600">
                                {uploadProgress.detail}
                            </p>

                            {!busy && (
                                <button
                                    type="button"
                                    onClick={() => setUploadProgress(null)}
                                    className="text-xs font-medium text-slate-600"
                                >
                                    Kapat
                                </button>
                            )}
                        </div>
                    )}

                    {selected.length > 0 && (

                        <div className="space-y-3">

                            <h3 className="font-semibold">
                                Yüklemeye hazır ({selected.length})
                            </h3>

                            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">

                                {selected.map(photo => (

                                    <article
                                        key={photo.id}
                                        className="overflow-hidden rounded-xl border"
                                    >

                                        <img
                                            src={photo.preview}
                                            alt={photo.originalName}
                                            className="aspect-[4/3] w-full object-cover"
                                        />

                                        <div className="space-y-1 p-3 text-xs">

                                            <p className="truncate font-medium">
                                                {photo.originalName}
                                            </p>





                                            <button
                                                type="button"
                                                disabled={busy}
                                                onClick={() => removeSelected(photo.id)}
                                                className="flex items-center gap-1 text-rose-600"
                                            >
                                                <X className="h-3 w-3" />
                                                Kaldır
                                            </button>

                                        </div>

                                    </article>
                                ))}

                            </div>

                            <label className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-sm">

                                <input
                                    type="checkbox"
                                    checked={rights}
                                    disabled={busy}
                                    onChange={event =>
                                        setRights(event.target.checked)
                                    }
                                />

                                <span>
                                    Bu fotoğrafları kullanma ve Rota81
                                    platformunda yayınlama hakkına
                                    sahip olduğumu onaylıyorum.
                                </span>

                            </label>

                            <button
                                type="button"
                                disabled={!rights || busy || loading}
                                onClick={() => void uploadSelected()}
                                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed"
                            >
                                {selected.length} fotoğrafı yükle
                            </button>

                        </div>
                    )}

                    <h3 className="font-semibold">
                        Mevcut fotoğraflar ({photos.length})
                    </h3>

                    <div className="flex flex-wrap gap-2">

                        {([
                            ['all', 'Tümü'],
                            ['approved', 'Onaylanan'],
                            ['pending', 'Onay bekleyen'],
                            ['rejected', 'Reddedilen']
                        ] as const).map(([value, label]) => (

                            <button
                                key={value}
                                type="button"
                                disabled={loading && !allowed}
                                onClick={() => setPhotoFilter(value)}
                                className={`rounded-lg border px-3 py-2 text-xs font-medium disabled:cursor-not-allowed ${
                                    photoFilter === value
                                        ? 'border-slate-900 bg-slate-900 text-white'
                                        : 'border-slate-200 bg-white text-slate-600'
                                }`}
                            >
                                {label} ({
                                    value === 'all'
                                        ? photos.length
                                        : photos.filter(
                                            photo =>
                                                photo.status === value &&
                                                photo.upload_status === 'uploaded'
                                        ).length
                                })
                            </button>

                        ))}

                    </div>

                    {photoFilter === 'all' &&
                        sortablePhotos.length > 1 && (
                            <p className="text-xs text-slate-500">
                                Fotoğrafları sürükleyerek sıralayabilirsiniz.
                            </p>
                        )}

                    {photoFilter !== 'all' && (
                        <p className="text-xs text-slate-500">
                            Sıralama yapmak için Tümü filtresini seçin.
                        </p>
                    )}

                    {visiblePhotos.length === 0 && (
                        <p className="text-sm text-slate-500">
                            Bu filtrede gösterilecek fotoğraf bulunmuyor.
                        </p>
                    )}

                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">

                        {visiblePhotos.map(photo => (

                            <article
                                key={photo.id}
                                aria-busy={processingPhoto?.id === photo.id}

                                draggable={canReorder(photo)}

                                onDragStart={event => {

                                    if (!canReorder(photo)) {
                                        event.preventDefault();
                                        return;
                                    }

                                    draggedPhotoRef.current = photo.id;
                                    setDraggedPhotoId(photo.id);

                                    event.dataTransfer.effectAllowed = 'move';

                                    event.dataTransfer.setData(
                                        'text/plain',
                                        photo.id
                                    );
                                }}

                                onDragOver={event => {

                                    if (
                                        !canReorder(photo) ||
                                        !draggedPhotoRef.current ||
                                        draggedPhotoRef.current === photo.id
                                    ) return;

                                    event.preventDefault();
                                    event.dataTransfer.dropEffect = 'move';

                                    setDropTargetId(photo.id);
                                }}

                                onDragLeave={event => {

                                    if (
                                        event.relatedTarget instanceof Node &&
                                        event.currentTarget.contains(
                                            event.relatedTarget
                                        )
                                    ) return;

                                    setDropTargetId(previous =>
                                        previous === photo.id
                                            ? null
                                            : previous
                                    );
                                }}

                                onDrop={event => {

                                    event.preventDefault();
                                    event.stopPropagation();

                                    const sourceId =
                                        draggedPhotoRef.current;

                                    const validTarget =
                                        canReorder(photo);

                                    clearPhotoDrag();

                                    if (sourceId && validTarget) {
                                        void dropPhoto(
                                            sourceId,
                                            photo.id
                                        );
                                    }
                                }}

                                onDragEnd={clearPhotoDrag}

                                className={`overflow-hidden rounded-xl border ${
                                    canReorder(photo)
                                        ? 'cursor-grab active:cursor-grabbing'
                                        : ''
                                } ${
                                    draggedPhotoId === photo.id
                                        ? 'opacity-60'
                                        : ''
                                } ${
                                    dropTargetId === photo.id
                                        ? 'ring-2 ring-blue-500 ring-offset-2'
                                        : ''
                                }`}
                            >

                                {photo.url ? (

                                    <img
                                        src={photo.url}
                                        alt="Tesis fotoğrafı"
                                        draggable={false}
                                        loading="lazy"
                                        className="aspect-[4/3] w-full object-cover"
                                    />

                                ) : (

                                    <div className="flex aspect-[4/3] items-center justify-center bg-slate-100 text-xs text-slate-500">
                                        Ön izleme mevcut değil
                                    </div>

                                )}

                                <div className="space-y-2 p-3 text-xs">

                                    <p className={`inline-block rounded-md px-2 py-1 font-semibold ${
                                        photo.upload_status !== 'uploaded'
                                            ? 'bg-slate-100 text-slate-600'
                                            : photo.status === 'approved'
                                            ? 'bg-emerald-50 text-emerald-700'
                                            : photo.status === 'rejected'
                                            ? 'bg-rose-50 text-rose-700'
                                            : 'bg-amber-50 text-amber-700'
                                    }`}>
                                        {photo.upload_status === 'reserved'
                                            ? 'Yükleme tamamlanmadı'
                                            : photo.upload_status === 'deleting'
                                            ? 'Silme bekliyor'
                                            : statusLabels[photo.status]}
                                    </p>



                                    {photo.is_cover && (
                                        <p className="text-amber-700">
                                            Kapak fotoğrafı
                                        </p>
                                    )}



                                    {photo.upload_status === 'uploaded' &&
                                        photo.status !== 'rejected' && (

                                        <div className="flex flex-wrap items-center gap-2 border-t pt-2">
    {photoFilter === 'all' && (
        <>
            <button
                                                type="button"
                                                title="Yukarı taşı"
                                                aria-label="Yukarı taşı"
                                                disabled={
                                                    busy ||
                                                    loading ||
                                                    photoFilter !== 'all' ||
                                                    sortablePhotos.findIndex(
                                                        item => item.id === photo.id
                                                    ) <= 0
                                                }
                                                onClick={() => void movePhoto(photo, -1)}
                                                className="rounded-md border p-2 disabled:cursor-not-allowed disabled:opacity-30"
                                            >
                                                <ArrowUp className="h-4 w-4" />
                                            </button>

                                            <button
                                                type="button"
                                                title="Aşağı taşı"
                                                aria-label="Aşağı taşı"
                                                disabled={
                                                    busy ||
                                                    loading ||
                                                    photoFilter !== 'all' ||
                                                    sortablePhotos.findIndex(
                                                        item => item.id === photo.id
                                                    ) >= sortablePhotos.length - 1
                                                }
                                                onClick={() => void movePhoto(photo, 1)}
                                                className="rounded-md border p-2 disabled:cursor-not-allowed disabled:opacity-30"
                                            >
                                                <ArrowDown className="h-4 w-4" />
                                            </button>
        </>
    )}

                                            {photo.status === 'approved' && (

                                                <button
                                                    type="button"
                                                    disabled={
                                                        busy ||
                                                        loading ||
                                                        photo.is_cover
                                                    }
                                                    onClick={() => void setCoverPhoto(photo)}
                                                    className={`flex items-center gap-1 rounded-md border px-2 py-2 disabled:cursor-not-allowed ${
                                                        photo.is_cover
                                                            ? 'border-amber-300 bg-amber-50 text-amber-700'
                                                            : 'border-slate-200 text-slate-600'
                                                    }`}
                                                >
                                                    <Star className={`h-4 w-4 ${
                                                        photo.is_cover
                                                            ? 'fill-amber-400'
                                                            : ''
                                                    }`} />

                                                    {photo.is_cover
                                                        ? 'Kapak'
                                                        : 'Kapak yap'}
                                                </button>

                                            )}

                                        </div>

                                    )}

                                    {photo.review_note && (
                                        <p className="break-words text-rose-700">
                                            {photo.review_note}
                                        </p>
                                    )}

                                    <button
                                        type="button"
                                        disabled={
                                            busy ||
                                            photo.upload_status === 'reserved'
                                        }
                                        onClick={() => void deletePhoto(photo)}
                                        className="flex items-center gap-1 text-rose-600 disabled:cursor-not-allowed"
                                    >
                                        <Trash2 className="h-4 w-4" />
                                        Sil
                                    </button>

                                </div>

                            </article>
                        ))}

                    </div>

                    <p className="border-t pt-3 text-xs text-slate-500">
                        Fotoğraflar yönetici onayından sonra yayınlanır.
                    </p>

                </>
            )}

        </section>
    );
}
