import { performance } from 'node:perf_hooks';
import { getSupabaseAdmin } from './supabaseAdmin.js';
import { HotelPhotoError } from './hotelPhotoAuth.js';

const RENEW_INTERVAL_MS = 30_000;

export class HotelPhotoLease {

    private timer: ReturnType<typeof setInterval> | null = null;

    private pendingRenewal: Promise<void> | null = null;

    private lastConfirmedAt = Number.NEGATIVE_INFINITY;

    private lost = false;
    private stopped = false;

    constructor(
        private readonly actorId: string,
        private readonly photoId: string,
        private readonly leaseToken: string
    ) {}

    private async performRenewal(): Promise<void> {

        const renewalStartedAt = performance.now();

        try {

            const admin = getSupabaseAdmin();

            const { data, error } = await admin.rpc(
                'rota81_server_renew_photo_lease',
                {
                    p_actor_id: this.actorId,
                    p_photo_id: this.photoId,
                    p_lease_token: this.leaseToken
                }
            );

            if (
                error ||
                data?.result !== 'renewed'
            ) {
                this.lost = true;
            } else {
                this.lastConfirmedAt = renewalStartedAt;
            }

        } catch {

            this.lost = true;

        }
    }

    private renew(): Promise<void> {

        if (this.pendingRenewal) {
            return this.pendingRenewal;
        }

        this.pendingRenewal =
            this.performRenewal().finally(() => {
                this.pendingRenewal = null;
            });

        return this.pendingRenewal;
    }

    start(): void {

        if (
            this.timer ||
            this.stopped ||
            this.lost
        ) {
            return;
        }

        this.timer = setInterval(() => {

            if (
                !this.stopped &&
                !this.lost
            ) {
                void this.renew();
            }

        }, RENEW_INTERVAL_MS);

        this.timer.unref?.();
    }

    assertActive(): void {

        if (this.lost || this.stopped) {

            throw new HotelPhotoError(
                503,
                'Photo upload ownership was lost.'
            );
        }
    }

    async ensureActive(): Promise<void> {

        this.assertActive();

        if (this.pendingRenewal) {
            await this.pendingRenewal;
        } else if (
            performance.now() - this.lastConfirmedAt >= RENEW_INTERVAL_MS
        ) {
            await this.renew();
        }

        this.assertActive();
    }

    async stop(): Promise<void> {

        this.stopped = true;

        if (this.timer) {

            clearInterval(this.timer);
            this.timer = null;

        }

        if (this.pendingRenewal) {
            await this.pendingRenewal;
        }
    }

    async release(
        errorCode: string
    ): Promise<boolean> {

        await this.stop();

        if (this.lost) {
            return false;
        }

        try {

            const admin = getSupabaseAdmin();

            const { data, error } = await admin.rpc(
                'rota81_server_release_photo_lease',
                {
                    p_actor_id: this.actorId,
                    p_photo_id: this.photoId,
                    p_lease_token: this.leaseToken,
                    p_error_code: errorCode
                }
            );

            return (
                !error &&
                data?.result === 'released'
            );

        } catch {

            return false;

        }
    }
}
