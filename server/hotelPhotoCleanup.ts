import { getSupabaseAdmin } from './supabaseAdmin';

const BUCKET = 'hotel-photos';

let cleanupRunning = false;

interface CleanupCandidate {
    photo_id: string;
    hotel_id: string;
    storage_path: string;
    upload_status: 'reserved' | 'deleting';
    updated_at: string;
}

interface CleanupFailure {
    photoId: string;
    stage: string;
}

export interface HotelPhotoCleanupResult {
    dryRun: boolean;
    skipped: boolean;
    candidates: number;
    claimed: number;
    cleaned: number;
    ignored: number;
    failed: number;
    failures: CleanupFailure[];
    durationMs: number;
}

export async function cleanupStaleHotelPhotos(
    dryRun = true
): Promise<HotelPhotoCleanupResult> {

    const startedAt = Date.now();

    const result: HotelPhotoCleanupResult = {
        dryRun,
        skipped: false,
        candidates: 0,
        claimed: 0,
        cleaned: 0,
        ignored: 0,
        failed: 0,
        failures: [],
        durationMs: 0
    };

    if (cleanupRunning) {
        result.skipped = true;
        return result;
    }

    cleanupRunning = true;

    try {

        const admin = getSupabaseAdmin();

        const listing = await admin.rpc(
            'rota81_server_list_stale_hotel_photos'
        );

        if (listing.error) {
            throw new Error(
                'Could not list cleanup candidates.'
            );
        }

        const candidates =
            (listing.data ?? []) as CleanupCandidate[];

        result.candidates = candidates.length;

        if (dryRun) {
            return result;
        }

        for (const candidate of candidates) {

            let stage = 'validation';

            try {

                const expectedPath =
                    `${candidate.hotel_id}/${candidate.photo_id}.webp`;

                if (
                    candidate.storage_path !== expectedPath
                ) {
                    throw new Error(
                        'Invalid storage path.'
                    );
                }

                stage = 'claim';

                const claim = await admin.rpc(
                    'rota81_server_claim_stale_hotel_photo',
                    {
                        p_photo_id: candidate.photo_id
                    }
                );

                if (claim.error) {
                    throw new Error(
                        'Could not claim photo.'
                    );
                }

                if (!claim.data) {
                    result.ignored++;
                    continue;
                }

                if (claim.data !== expectedPath) {
                    throw new Error(
                        'Unexpected claimed path.'
                    );
                }

                result.claimed++;

                stage = 'storage-delete';

                const removal = await admin.storage
                    .from(BUCKET)
                    .remove([expectedPath]);

                if (removal.error) {
                    throw new Error(
                        'Storage deletion failed.'
                    );
                }

                stage = 'finalize';

                const finalized = await admin.rpc(
                    'rota81_server_finalize_stale_hotel_photo',
                    {
                        p_photo_id: candidate.photo_id
                    }
                );

                if (
                    finalized.error ||
                    finalized.data !== true
                ) {
                    throw new Error(
                        'Cleanup could not be finalized.'
                    );
                }

                result.cleaned++;

            } catch {

                result.failed++;

                result.failures.push({
                    photoId: candidate.photo_id,
                    stage
                });

                console.warn(
                    '[hotel-photo-cleanup] Failed:',
                    candidate.photo_id,
                    stage
                );
            }
        }

        return result;

    } finally {

        cleanupRunning = false;

        result.durationMs =
            Date.now() - startedAt;
    }
}