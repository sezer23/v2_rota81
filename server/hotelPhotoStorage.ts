import { performance } from 'node:perf_hooks';

function storageTiming(
    stage: string,
    started: number,
    bytes: number
): void {
    if (process.env.NODE_ENV !== 'production') {
        console.log('[STORAGE PERF]', {
            stage,
            durationMs: Math.round(performance.now() - started),
            bytes
        });
    }
}

import { createHash } from 'node:crypto';
import { getSupabaseAdmin } from './supabaseAdmin.js';
import { HotelPhotoError } from './hotelPhotoAuth.js';

const BUCKET = 'hotel-photos';
const MAX_FILE_SIZE = 300 * 1024;

const PHOTO_PATH_PATTERN =
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.webp$/;

const HASH_PATTERN = /^[a-f0-9]{64}$/;

export interface VerifiedHotelPhoto {
    storagePath: string;
    verifiedHash: string;
    fileSize: number;
}

export function calculatePhotoHash(
    buffer: Buffer
): string {

    return createHash('sha256')
        .update(buffer)
        .digest('hex');
}

function validateStoragePath(
    storagePath: string
): void {

    if (!PHOTO_PATH_PATTERN.test(storagePath)) {
        throw new HotelPhotoError(
            500,
            'Invalid photo storage path.'
        );
    }
}

function validateExpectedFile(
    expectedHash: string,
    expectedSize: number
): void {

    if (
        !HASH_PATTERN.test(expectedHash) ||
        !Number.isInteger(expectedSize) ||
        expectedSize < 1 ||
        expectedSize > MAX_FILE_SIZE
    ) {
        throw new HotelPhotoError(
            500,
            'Invalid photo verification parameters.'
        );
    }
}

export async function verifyStoredHotelPhoto(
    storagePath: string,
    expectedHash: string,
    expectedSize: number
): Promise<VerifiedHotelPhoto> {

    validateStoragePath(storagePath);

    validateExpectedFile(
        expectedHash,
        expectedSize
    );

    const admin = getSupabaseAdmin();

    const downloadStarted = performance.now();
    const download = await admin.storage
        .from(BUCKET)
        .download(storagePath);

    storageTiming('Download', downloadStarted, expectedSize);

    if (download.error || !download.data) {
        throw new HotelPhotoError(
            503,
            'Stored photo could not be verified.'
        );
    }

    if (
        download.data.size !== expectedSize ||
        download.data.size > MAX_FILE_SIZE
    ) {
        throw new HotelPhotoError(
            409,
            'Stored photo size conflict.'
        );
    }

    const hashStarted = performance.now();
    const buffer = Buffer.from(
        await download.data.arrayBuffer()
    );

    const actualHash = calculatePhotoHash(buffer);

    storageTiming('Hash verification', hashStarted, buffer.length);

    if (actualHash !== expectedHash) {
        throw new HotelPhotoError(
            409,
            'Stored photo hash conflict.'
        );
    }

    return {
        storagePath,
        verifiedHash: actualHash,
        fileSize: buffer.length
    };
}

export async function storeHotelPhotoSafely(
    storagePath: string,
    buffer: Buffer,
    expectedHash: string,
    expectedSize: number
): Promise<VerifiedHotelPhoto> {

    validateStoragePath(storagePath);

    validateExpectedFile(
        expectedHash,
        expectedSize
    );

    if (
        !Buffer.isBuffer(buffer) ||
        buffer.length !== expectedSize ||
        calculatePhotoHash(buffer) !== expectedHash
    ) {
        throw new HotelPhotoError(
            409,
            'Processed photo hash conflict.'
        );
    }

    const admin = getSupabaseAdmin();

    let uploadReportedFailure = false;
    const uploadStarted = performance.now();

    try {

        const upload = await admin.storage
            .from(BUCKET)
            .upload(
                storagePath,
                buffer,
                {
                    contentType: 'image/webp',
                    upsert: false,
                    cacheControl: '300'
                }
            );

        uploadReportedFailure = Boolean(upload.error);

    } catch {

        uploadReportedFailure = true;

    }

    try {

        storageTiming('Upload', uploadStarted, expectedSize);

        return await verifyStoredHotelPhoto(
            storagePath,
            expectedHash,
            expectedSize
        );

    } catch (error) {

        if (uploadReportedFailure) {
            console.warn(
                '[hotel-photo-storage] Upload requires verification:',
                storagePath
            );
        }

        throw error;
    }
}
