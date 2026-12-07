import { useEffect, useRef, useState } from 'react';
import {
    Camera,
    ChevronLeft,
    ChevronRight,
    ImagePlus,
    X
} from 'lucide-react';
import { supabase } from '../utils/supabase';

interface GalleryPhoto {
    id: string;
    storage_path: string;
    is_cover: boolean;
    sort_order: number;
}

interface HotelGalleryProps {
    hotelId: string;
    hotelName: string;
    published: boolean;
    legacyImage?: string;
}

const BUCKET = 'hotel-photos';
const URL_DURATION = 300;

export function HotelGallery({
    hotelId,
    hotelName,
    published,
    legacyImage
}: HotelGalleryProps) {

    const containerRef = useRef<HTMLDivElement>(null);
    const dialogRef = useRef<HTMLDialogElement>(null);

    const [visible, setVisible] = useState(false);
    const [photos, setPhotos] = useState<GalleryPhoto[]>([]);
    const [urls, setUrls] = useState<Record<string, string>>({});
    const signedUrlCache = useRef<Record<string, {
        url: string;
        expiresAt: number;
    }>>({});
    const [open, setOpen] = useState(false);
    const [index, setIndex] = useState(0);
    const [error, setError] = useState('');
    const [revision, setRevision] = useState(0);

    // Load metadata only when the hotel card approaches the viewport.

    useEffect(() => {
        const element = containerRef.current;

        if (!element) return;

        if (!('IntersectionObserver' in window)) {
            setVisible(true);
            return;
        }

        const observer = new IntersectionObserver(
            entries => {
                if (entries.some(entry => entry.isIntersecting)) {
                    setVisible(true);
                    observer.disconnect();
                }
            },
            { rootMargin: '200px' }
        );

        observer.observe(element);

        return () => observer.disconnect();

    }, []);

    // Read only approved and completed photos.

    useEffect(() => {

        if (!visible || !supabase || !published) return;

        const client = supabase;
        let cancelled = false;

        async function load() {

            try {

                const result = await client
                    .from('rota81_hotel_photos')
                    .select('id,storage_path,is_cover,sort_order')
                    .eq('hotel_id', hotelId)
                    .eq('storage_provider', 'supabase')
                    .eq('storage_bucket', BUCKET)
                    .eq('status', 'approved')
                    .eq('upload_status', 'uploaded')
                    .order('sort_order')
                    .order('id')
                    .limit(20);

                if (result.error) {
                    throw new Error(result.error.message);
                }

                if (cancelled) return;

                const rows = (result.data ?? []) as GalleryPhoto[];

                setPhotos(rows);
                setError('');

            } catch {

                if (!cancelled) {
                    setPhotos([]);
                    setUrls({});
                    setError('Fotoğraflar yüklenemedi.');
                }
            }
        }

        void load();

        return () => {
            cancelled = true;
        };

    }, [visible, hotelId, published, revision]);

    const cover = photos.find(photo => photo.is_cover)
        ?? photos[0];

    const coverPath = cover?.storage_path;

    // Only sign the cover until the full gallery is opened.

    useEffect(() => {

        if (!supabase || !published || !coverPath) return;

        const client = supabase;
        let cancelled = false;
        let refreshing = false;

        const paths = open
            ? photos.map(photo => photo.storage_path)
            : [coverPath];

        async function refreshUrls() {

            if (refreshing || cancelled) return;

            refreshing = true;

            try {

                const now = Date.now();

                const missingPaths = paths.filter(path => {
                    const cached = signedUrlCache.current[path];

                    return !cached ||
                        cached.expiresAt <= now + 30000;
                });

                if (missingPaths.length === 0) return;

                const result = await client.storage
                    .from(BUCKET)
                    .createSignedUrls(missingPaths, URL_DURATION);

                if (result.error) {
                    throw new Error(result.error.message);
                }

                if (cancelled) return;

                const next: Record<string, string> = {};

                for (const item of result.data ?? []) {
                    if (item.path && item.signedUrl) {
                        next[item.path] = item.signedUrl;

                        signedUrlCache.current[item.path] = {
                            url: item.signedUrl,
                            expiresAt: Date.now() + 270000
                        };
                    }
                }

                setUrls(previous => ({
                    ...previous,
                    ...next
                }));

            } catch {

                if (!cancelled) {
                    setError('Fotoğraflara erişilemedi.');
                }

            } finally {
                refreshing = false;
            }
        }

        void refreshUrls();

        const timer = window.setInterval(
            () => {
                if (document.visibilityState === 'visible') {
                    void refreshUrls();
                }
            },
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

    }, [photos, coverPath, open, published, revision]);

    const galleryPhotos = published ? photos : [];

    const coverUrl = published && coverPath
        ? urls[coverPath]
        : undefined;

    const fallback = !supabase
        ? legacyImage
        : undefined;

    const count = galleryPhotos.length;

    const activePhoto = galleryPhotos[index];

    const activeUrl = activePhoto
        ? urls[activePhoto.storage_path]
        : undefined;

    function openGallery() {

        if (!published || !count) return;

        const coverIndex = galleryPhotos.findIndex(
            photo => photo.id === cover?.id
        );

        setIndex(Math.max(0, coverIndex));
        setOpen(true);
    }

    function closeGallery() {
        setOpen(false);
    }

    function move(direction: number) {
        if (!count) return;

        setIndex(previous =>
            (previous + direction + count) % count
        );
    }

    // Native dialog provides focus trapping and Escape support.

    useEffect(() => {

        const dialog = dialogRef.current;

        if (!dialog) return;

        if (open && !dialog.open) {
            dialog.showModal();
        }

        if (!open && dialog.open) {
            dialog.close();
        }

    }, [open]);

    useEffect(() => {

        if (open && (!published || count === 0)) {
            setOpen(false);
        }

        if (index >= count) {
            setIndex(0);
        }

    }, [count, published, index, open]);

    return (

        <div ref={containerRef}>

            <button
                type="button"
                disabled={!count}
                onClick={openGallery}
                aria-label={`${hotelName} fotoğraf galerisi`}
                className="relative block aspect-[16/9] w-full overflow-hidden bg-stone-100 text-left"
            >

                <div className="absolute inset-0 flex items-center justify-center text-slate-400">
                    <ImagePlus className="size-8" />
                </div>

                {(coverUrl || fallback) && (
                    <img
                        key={hotelId}
                        src={coverUrl || fallback}
                        alt={`${hotelName} kapak fotoğrafı`}
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 h-full w-full object-cover"
                        onError={event => {
                            event.currentTarget.style.visibility = 'hidden';
                        }}
                    />
                )}

                {count > 0 && (
                    <span className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-md bg-black/70 px-2.5 py-1.5 text-xs font-medium text-white">
                        <Camera className="size-3.5" />
                        {count} fotoğraf
                    </span>
                )}

            </button>

            {error && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-slate-500">
                    <span>{error}</span>
                    <button
                        type="button"
                        onClick={() => setRevision(value => value + 1)}
                        className="font-medium underline"
                    >
                        Tekrar dene
                    </button>
                </div>
            )}

            <dialog
                ref={dialogRef}
                onClose={closeGallery}
                onCancel={closeGallery}
                onClick={event => {
                    if (event.target === event.currentTarget) {
                        closeGallery();
                    }
                }}
                onKeyDown={event => {
                    if (event.key === 'ArrowLeft') {
                        event.preventDefault();
                        move(-1);
                    }

                    if (event.key === 'ArrowRight') {
                        event.preventDefault();
                        move(1);
                    }
                }}
                aria-label={`${hotelName} fotoğrafları`}
                className="fixed inset-0 m-auto max-h-[95dvh] w-[95vw] max-w-5xl overflow-y-auto rounded-xl border-0 bg-slate-950 p-0 text-white shadow-2xl backdrop:bg-black/80"
            >

                {open && (

                    <section className="space-y-4 p-3 sm:p-5">

                        <header className="flex items-center justify-between gap-3">

                            <div>
                                <h2 className="font-semibold">
                                    {hotelName}
                                </h2>
                                <p className="text-xs text-slate-400">
                                    {index + 1} / {count} fotoğraf
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={closeGallery}
                                aria-label="Galeriyi kapat"
                                className="rounded-lg p-2 hover:bg-white/10"
                            >
                                <X className="size-6" />
                            </button>

                        </header>

                        <div className="relative flex h-[48dvh] items-center justify-center overflow-hidden rounded-lg bg-black sm:h-[60dvh]">

                            {activeUrl ? (
                                <img
                                    key={activePhoto?.id}
                                    src={activeUrl}
                                    alt={`${hotelName} - Fotoğraf ${index + 1}`}
                                    className="h-full w-full object-contain"
                                    onError={event => {
                                        event.currentTarget.style.visibility = 'hidden';
                                        setError('Fotoğraf görüntülenemedi.');
                                    }}
                                />
                            ) : (
                                <p className="text-sm text-slate-400">
                                    {error || 'Fotoğraf yükleniyor...'}
                                </p>
                            )}

                            {count > 1 && (
                                <>
                                    <button
                                        type="button"
                                        onClick={() => move(-1)}
                                        aria-label="Önceki fotoğraf"
                                        className="absolute left-2 rounded-full bg-black/60 p-2 hover:bg-black/90"
                                    >
                                        <ChevronLeft className="size-6" />
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => move(1)}
                                        aria-label="Sonraki fotoğraf"
                                        className="absolute right-2 rounded-full bg-black/60 p-2 hover:bg-black/90"
                                    >
                                        <ChevronRight className="size-6" />
                                    </button>
                                </>
                            )}

                        </div>

                        {error && (
                            <button
                                type="button"
                                onClick={() => {
                                    setError('');
                                    setRevision(value => value + 1);
                                }}
                                className="text-xs text-slate-300 underline"
                            >
                                Fotoğrafları tekrar yükle
                            </button>
                        )}

                        <div className="flex gap-2 overflow-x-auto pb-2">

                            {galleryPhotos.map((photo, position) => (

                                <button
                                    key={photo.id}
                                    type="button"
                                    onClick={() => setIndex(position)}
                                    aria-label={`Fotoğraf ${position + 1}`}
                                    aria-pressed={index === position}
                                    className={`h-16 w-24 shrink-0 overflow-hidden rounded-md border-2 bg-slate-800 ${
                                        index === position
                                            ? 'border-white'
                                            : 'border-transparent'
                                    }`}
                                >

                                    {urls[photo.storage_path] && (
                                        <img
                                            src={urls[photo.storage_path]}
                                            alt={`Fotoğraf ${position + 1}`}
                                            loading="lazy"
                                            className="h-full w-full object-cover"
                                        />
                                    )}

                                </button>

                            ))}

                        </div>

                    </section>

                )}

            </dialog>

        </div>
    );
}