import { HotelPhotoPerformance } from './hotelPhotoPerformance.js';
import express from 'express';
import { HotelPhotoLease } from './hotelPhotoLease.js';

import {
    calculatePhotoHash,
    storeHotelPhotoSafely,
    verifyStoredHotelPhoto
} from './hotelPhotoStorage.js';

import type {
    Request,
    Response,
    NextFunction,
    Express
} from 'express';

import { getSupabaseAdmin } from './supabaseAdmin.js';

import {
    authenticateHotelPhotoUser,
    authorizeHotelPhotoAccess,
    HotelPhotoError,
    isValidUuid
} from './hotelPhotoAuth.js';

import type {
    HotelPhotoActor
} from './hotelPhotoAuth.js';

import {
    processHotelImage
} from './imageProcessing.js';

const BUCKET = 'hotel-photos';

const MAX_CONCURRENT_PROCESSING = 2;

let activeProcessing = 0;

type PhotoRateLimitScope =
    | 'hotel_photo_upload'
    | 'hotel_photo_delete';

async function enforceRateLimit(
    userId: string,
    scope: PhotoRateLimitScope,
    res: Response
): Promise<void> {

    const admin = getSupabaseAdmin();

    const { data, error } = await admin.rpc(
        'rota81_server_check_rate_limit',
        {
            p_actor_id: userId,
            p_scope: scope
        }
    );

    if (
        error ||
        !data ||
        typeof data.allowed !== 'boolean'
    ) {
        res.setHeader('Retry-After', '5');

        throw new HotelPhotoError(
            503,
            'Rate limit service is unavailable.'
        );
    }

    if (!data.allowed) {

        const retryAfter = Math.max(
            1,
            Math.min(
                60,
                Math.ceil(Number(data.retryAfter) || 60)
            )
        );

        res.setHeader(
            'Retry-After',
            String(retryAfter)
        );

        throw new HotelPhotoError(
            429,
            'Too many requests. Try again later.'
        );
    }
}

function sendError(
    res: Response,
    error: unknown
): void {

    if (res.headersSent) {
        return;
    }

    if (error instanceof HotelPhotoError) {

        res.status(error.status).json({
            ok: false,
            error: error.message
        });

        return;
    }

    console.error(
        '[hotel-photos] Unexpected server error'
    );

    res.status(500).json({
        ok: false,
        error: 'Photo operation failed.'
    });
}

function checkDatabaseError(
    error: {
        code?: string;
        message?: string;
    } | null
): void {

    if (!error) return;

    if (error.code === '42501') {
        throw new HotelPhotoError(
            403,
            'Access denied.'
        );
    }

    if (error.code === 'P0001') {
        throw new HotelPhotoError(
            409,
            error.message || 'Photo operation rejected.'
        );
    }

    throw new HotelPhotoError(
        503,
        'Photo database operation failed.'
    );
}

async function prepareUpload(
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> {

    res.setHeader('Cache-Control', 'no-store');

    try {

        const actor =
            await authenticateHotelPhotoUser(req);

        const hotelId = req.params.hotelId;

        if (!isValidUuid(hotelId)) {
            throw new HotelPhotoError(
                400,
                'Invalid hotel ID.'
            );
        }

        await enforceRateLimit(
            actor.userId,
            'hotel_photo_upload',
            res
        );

        await authorizeHotelPhotoAccess(
            actor,
            hotelId
        );

        if (
            req.headers['x-photo-rights-confirmed']
            !== 'true'
        ) {
            throw new HotelPhotoError(
                400,
                'Photo rights must be confirmed.'
            );
        }

        if (!req.is([
            'image/jpeg',
            'image/png',
            'image/webp',
            'application/octet-stream'
        ])) {
            throw new HotelPhotoError(
                415,
                'Unsupported content type.'
            );
        }

        if (
            req.headers['content-encoding'] &&
            req.headers['content-encoding'] !== 'identity'
        ) {
            throw new HotelPhotoError(
                415,
                'Compressed HTTP bodies are not supported.'
            );
        }

        const requestId = req.headers['x-photo-request-id'];

        if (!isValidUuid(requestId)) {
            throw new HotelPhotoError(
                400,
                'Invalid photo request ID.'
            );
        }

        res.locals.photoActor = actor;
        res.locals.photoHotelId = hotelId.toLowerCase();
        res.locals.photoRequestId = requestId.toLowerCase();

        next();

    } catch (error) {
        sendError(res, error);
    }
}

const rawImageParser = express.raw({
    type: () => true,
    limit: '3mb',
    inflate: false
});

function parseUpload(
    req: Request,
    res: Response,
    next: NextFunction
): void {

    rawImageParser(req, res, (error?: any) => {

        if (!error) {
            next();
            return;
        }

        res.status(
            error.type === 'entity.too.large'
                ? 413
                : 400
        ).json({
            ok: false,
            error: error.type === 'entity.too.large'
                ? 'Maximum upload size is 3 MB.'
                : 'Invalid image request.'
        });
    });
}

export async function uploadHotelPhoto(
    req: Request,
    res: Response
): Promise<void> {

    const perf = new HotelPhotoPerformance();
    let processingSlot = false;
    let photoId: string | null = null;
    let lease: HotelPhotoLease | null = null;

    let storageStarted = false;
    let storageSettled = false;
    let completed = false;

    try {

        const actor =
            res.locals.photoActor as HotelPhotoActor;

        const hotelId =
            res.locals.photoHotelId as string;

        const requestId =
            res.locals.photoRequestId as string;

        if (
            !Buffer.isBuffer(req.body) ||
            req.body.length === 0
        ) {
            throw new HotelPhotoError(
                400,
                'Image file is required.'
            );
        }

        if (
            activeProcessing >=
            MAX_CONCURRENT_PROCESSING
        ) {
            res.setHeader('Retry-After', '5');

            throw new HotelPhotoError(
                503,
                'Image processing is busy.'
            );
        }

        const contentHash = calculatePhotoHash(req.body);

        perf.mark('Input validation and hash');
        activeProcessing++;
        processingSlot = true;

        let image;

        try {

            image = await processHotelImage(req.body);

        } catch {

            throw new HotelPhotoError(
                422,
                'Invalid or unsupported image.'
            );
        }

        activeProcessing--;
        processingSlot = false;
        perf.mark('Image processing');

        const admin = getSupabaseAdmin();

        const reservation = await admin.rpc(
            'rota81_server_reserve_hotel_photo_v3',
            {
                p_actor_id: actor.userId,
                p_hotel_id: hotelId,
                p_request_id: requestId,
                p_content_hash: contentHash,
                p_file_size: image.fileSize,
                p_width: image.width,
                p_height: image.height,
                p_rights_confirmed: true
            }
        );

        perf.mark('Database reservation');
        checkDatabaseError(reservation.error);

        const reserved = reservation.data;

        if (
            !reserved ||
            !isValidUuid(reserved.photoId)
        ) {
            throw new HotelPhotoError(
                500,
                'Photo reservation failed.'
            );
        }

        if (reserved.result === 'completed') {

            res.status(200).json({
                ok: true,
                photoId: reserved.photoId,
                width: reserved.width,
                height: reserved.height,
                fileSize: reserved.fileSize,
                mimeType: reserved.mimeType,
                status: reserved.status,
                reused: true
            });

            return;
        }

        if (reserved.result === 'in_progress') {

            res.setHeader('Retry-After', '5');

            throw new HotelPhotoError(
                409,
                'Photo upload is already in progress.'
            );
        }

        if (reserved.result === 'unavailable') {

            throw new HotelPhotoError(
                410,
                'Previous upload is no longer available.'
            );
        }

        if (
            reserved.result !== 'acquired' ||
            !isValidUuid(reserved.leaseToken)
        ) {
            throw new HotelPhotoError(
                500,
                'Unexpected reservation result.'
            );
        }

        photoId = reserved.photoId;

        lease = new HotelPhotoLease(
            actor.userId,
            reserved.photoId,
            reserved.leaseToken
        );

        lease.start();

        const storagePath =
            `${hotelId}/${photoId}.webp`.toLowerCase();

        if (reserved.storagePath !== storagePath) {
            throw new HotelPhotoError(
                500,
                'Invalid photo storage path.'
            );
        }

        await lease.ensureActive();
        perf.mark('Lease renewal');

        const requestLookup = await admin
            .from('rota81_hotel_photo_upload_requests')
            .select('processed_content_hash')
            .eq('actor_id', actor.userId)
            .eq('hotel_id', hotelId)
            .eq('request_id', requestId)
            .eq('photo_id', photoId)
            .eq('lease_token', reserved.leaseToken)
            .single();

        perf.mark('Existing hash lookup');
        checkDatabaseError(requestLookup.error);

        if (!requestLookup.data) {
            throw new HotelPhotoError(
                503,
                'Photo upload ownership was lost.'
            );
        }

        const existingHash =
            requestLookup.data.processed_content_hash;

        const processedHash =
            calculatePhotoHash(image.buffer);

        const expectedHash =
            existingHash ?? processedHash;

        const expectedSize = Number(reserved.fileSize);

        if (
            !Number.isInteger(expectedSize) ||
            expectedSize < 1 ||
            expectedSize > 307200
        ) {
            throw new HotelPhotoError(
                500,
                'Invalid reserved photo size.'
            );
        }

        const matchesProcessedImage =
            expectedHash === processedHash &&
            expectedSize === image.fileSize &&
            Number(reserved.width) === image.width &&
            Number(reserved.height) === image.height;

        if (!existingHash && !matchesProcessedImage) {

            throw new HotelPhotoError(
                409,
                'Processed photo metadata conflict.'
            );
        }

        await lease.ensureActive();
        perf.mark('Lease renewal');

        const binding = await admin.rpc(
            'rota81_server_bind_photo_hash',
            {
                p_actor_id: actor.userId,
                p_photo_id: photoId,
                p_lease_token: reserved.leaseToken,
                p_processed_hash: expectedHash
            }
        );

        perf.mark('Hash binding');
        checkDatabaseError(binding.error);

        if (binding.data?.result === 'hash_conflict') {
            throw new HotelPhotoError(
                409,
                'Processed photo hash conflict.'
            );
        }

        if (
            !['bound', 'matched'].includes(
                binding.data?.result
            )
        ) {
            throw new HotelPhotoError(
                503,
                'Photo upload ownership was lost.'
            );
        }

        await lease.ensureActive();
        perf.mark('Lease renewal');

        storageStarted = true;

        let verified;

        if (matchesProcessedImage) {

            verified = await storeHotelPhotoSafely(
                storagePath,
                image.buffer,
                expectedHash,
                expectedSize
            );

        } else {

            verified = await verifyStoredHotelPhoto(
                storagePath,
                expectedHash,
                expectedSize
            );
        }

        storageSettled = true;
        perf.mark('Storage upload and verification');

        await lease.ensureActive();
        perf.mark('Lease renewal');

        const completion = await admin.rpc(
            'rota81_server_complete_hotel_photo_v3',
            {
                p_actor_id: actor.userId,
                p_photo_id: photoId,
                p_lease_token: reserved.leaseToken,
                p_verified_hash: verified.verifiedHash
            }
        );

        perf.mark('Database completion');
        checkDatabaseError(completion.error);

        const result = completion.data;

        if (
            result?.result === 'hash_conflict' ||
            result?.result === 'hash_missing'
        ) {
            throw new HotelPhotoError(
                409,
                'Photo verification conflict.'
            );
        }

        if (
            result?.result !== 'completed' ||
            result.photoId !== photoId
        ) {
            throw new HotelPhotoError(
                503,
                'Photo completion could not be confirmed.'
            );
        }

        completed = true;

        res.status(
            reserved.newReservation && !result.reused
                ? 201
                : 200
        ).json({
            ok: true,
            photoId: result.photoId,
            width: result.width,
            height: result.height,
            fileSize: result.fileSize,
            mimeType: result.mimeType,
            status: result.status,
            reused:
                !reserved.newReservation ||
                Boolean(result.reused)
        });

    } catch (error) {

        if (photoId) {

            console.warn(
                '[hotel-photos] Upload requires reconciliation:',
                photoId
            );
        }

        if (
            lease &&
            !completed &&
            (!storageStarted || storageSettled)
        ) {

            await lease.release('UPLOAD_FAILED');
        }

        if (
            error instanceof HotelPhotoError &&
            error.status === 503
        ) {
            res.setHeader('Retry-After', '5');
        }

        sendError(res, error);

    } finally {

        if (lease) {
            await lease.stop();
            perf.mark('Lease shutdown');
        }

        if (processingSlot) {
            activeProcessing--;
        }
    }
    perf.finish();
}

export async function deleteHotelPhoto(
    req: Request,
    res: Response
): Promise<void> {

    const perf = new HotelPhotoPerformance();
    res.setHeader('Cache-Control', 'no-store');

    try {

        const actor =
            await authenticateHotelPhotoUser(req);
        perf.mark('Authentication');

        await enforceRateLimit(
            actor.userId,
            'hotel_photo_delete',
            res
        );

        perf.mark('Rate limit');
        const photoId = req.params.photoId;

        if (!isValidUuid(photoId)) {
            throw new HotelPhotoError(
                400,
                'Invalid photo ID.'
            );
        }

        const lookup = await actor.client
            .from('rota81_hotel_photos')
            .select('id, hotel_id')
            .eq('id', photoId)
            .maybeSingle();

        perf.mark('Photo lookup');
        if (lookup.error) {
            throw new HotelPhotoError(
                503,
                'Photo lookup failed.'
            );
        }

        if (!lookup.data) {
            throw new HotelPhotoError(
                404,
                'Photo not found.'
            );
        }

        await authorizeHotelPhotoAccess(
            actor,
            lookup.data.hotel_id
        );

        perf.mark('Authorization');
        const admin = getSupabaseAdmin();

        const deletion = await admin.rpc(
            'rota81_server_begin_delete_hotel_photo',
            {
                p_actor_id: actor.userId,
                p_photo_id: photoId
            }
        );

        perf.mark('Begin deletion');
        checkDatabaseError(deletion.error);

        const expectedPath =
            `${lookup.data.hotel_id}/${photoId}.webp`
                .toLowerCase();

        if (deletion.data !== expectedPath) {
            throw new HotelPhotoError(
                500,
                'Invalid photo storage path.'
            );
        }

        const removal = await admin.storage
            .from(BUCKET)
            .remove([expectedPath]);

        perf.mark('Storage deletion');
        if (removal.error) {
            throw new HotelPhotoError(
                502,
                'Photo storage deletion failed.'
            );
        }

        const completion = await admin.rpc(
            'rota81_server_complete_delete_hotel_photo',
            {
                p_actor_id: actor.userId,
                p_photo_id: photoId
            }
        );

        perf.mark('Complete deletion');
        checkDatabaseError(completion.error);

        res.json({
            ok: true,
            photoId
        });

    } catch (error) {
        sendError(res, error);
    } finally {
        if (process.env.NODE_ENV !== 'production') {
            console.log('[DELETE PERFORMANCE]');
            perf.finish();
        }
    }
}

export function registerHotelPhotoRoutes(
    app: Express
): void {

    app.post(
        '/api/hotels/:hotelId/photos',
        prepareUpload,
        parseUpload,
        uploadHotelPhoto
    );

    app.delete(
        '/api/hotel-photos/:photoId',
        deleteHotelPhoto
    );
}
