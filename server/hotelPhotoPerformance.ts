import { performance } from 'node:perf_hooks';

export class HotelPhotoPerformance {

    private readonly startedAt = performance.now();

    private lastMark = this.startedAt;

    private readonly stages: {
        stage: string;
        durationMs: number;
    }[] = [];

    mark(stage: string): void {

        const now = performance.now();

        this.stages.push({
            stage,
            durationMs: Math.round(now - this.lastMark)
        });

        this.lastMark = now;
    }

    finish(): void {

        if (process.env.NODE_ENV === 'production') {
            return;
        }

        console.log('\n[HOTEL PHOTO PERFORMANCE]');

        console.table(this.stages);

        console.log(
            'TOTAL:',
            Math.round(performance.now() - this.startedAt),
            'ms'
        );

        console.log('------------------------------');
    }
}
