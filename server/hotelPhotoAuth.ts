import type { Request } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseUserClient } from './supabaseAdmin.js';

export class HotelPhotoError extends Error {
    constructor(
        public readonly status: number,
        message: string
    ) {
        super(message);
        this.name = 'HotelPhotoError';
    }
}

export interface HotelPhotoActor {
    userId: string;
    client: SupabaseClient;
}

export function isValidUuid(value: unknown): value is string {
    return typeof value === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export async function authenticateHotelPhotoUser(
    req: Request
): Promise<HotelPhotoActor> {

    const authorization = req.headers.authorization;

    if (
        typeof authorization !== 'string' ||
        !authorization.startsWith('Bearer ')
    ) {
        throw new HotelPhotoError(
            401,
            'Authentication required.'
        );
    }

    const token = authorization.slice(7).trim();

    if (!token || token.length > 8192) {
        throw new HotelPhotoError(
            401,
            'Invalid access token.'
        );
    }

    const client = createSupabaseUserClient(token);

    const { data, error } =
        await client.auth.getUser(token);

    if (error || !data.user) {
        throw new HotelPhotoError(
            401,
            'Invalid or expired session.'
        );
    }

    return {
        userId: data.user.id,
        client
    };
}

export async function authorizeHotelPhotoAccess(
    actor: HotelPhotoActor,
    hotelId: string
): Promise<void> {

    if (!isValidUuid(hotelId)) {
        throw new HotelPhotoError(
            400,
            'Invalid hotel ID.'
        );
    }

    const { data, error } = await actor.client.rpc(
        'rota81_can_manage_hotel_photos',
        {
            p_hotel_id: hotelId
        }
    );

    if (error) {
        throw new HotelPhotoError(
            503,
            'Authorization service unavailable.'
        );
    }

    if (data !== true) {
        throw new HotelPhotoError(
            403,
            'Hotel photo management access denied.'
        );
    }
}