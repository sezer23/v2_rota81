import { performance } from 'node:perf_hooks';
import sharp from 'sharp';

const MAX_INPUT_SIZE = 10 * 1024 * 1024;
const MAX_OUTPUT_SIZE = 300 * 1024;
const TARGET_OUTPUT_SIZE = 250 * 1024;
const MAX_DIMENSION = 1600;
const MAX_INPUT_PIXELS = 40_000_000;

const ALLOWED_FORMATS = new Set([
    'jpeg',
    'png',
    'webp'
]);

export interface ProcessedHotelImage {
    buffer: Buffer;
    width: number;
    height: number;
    fileSize: number;
    mimeType: 'image/webp';
}

export async function processHotelImage(
    input: Buffer
): Promise<ProcessedHotelImage> {

    if (
        !Buffer.isBuffer(input) ||
        input.length === 0 ||
        input.length > MAX_INPUT_SIZE
    ) {
        throw new Error(
            'Invalid image size. Maximum input is 10 MB.'
        );
    }

    const options = {
        limitInputPixels: MAX_INPUT_PIXELS,
        failOn: 'warning' as const
    };

    const metadataStarted = performance.now();
    let attempts = 0;
    const metadata = await sharp(
        input,
        options
    ).metadata();

    if (
        !metadata.format ||
        !ALLOWED_FORMATS.has(metadata.format)
    ) {
        throw new Error(
            'Only JPEG, PNG and WebP are supported.'
        );
    }

    if (!metadata.width || !metadata.height) {
        throw new Error('Invalid image dimensions.');
    }

    if ((metadata.pages ?? 1) > 1) {
        throw new Error(
            'Animated images are not supported.'
        );
    }

    if (process.env.NODE_ENV !== 'production') {
        console.log('[IMAGE PERF] Input', {
            bytes: input.length,
            width: metadata.width,
            height: metadata.height,
            format: metadata.format,
            metadataMs: Math.round(performance.now() - metadataStarted)
        });
    }

    const dimensions = [
        MAX_DIMENSION,
        1400,
        1200,
        1000,
        800
    ];

    const qualities = [
        85, 78, 70, 62, 54
    ];

    for (const dimension of dimensions) {

        let acceptable:
            ProcessedHotelImage | null = null;

        for (const quality of qualities) {

            attempts++;
            const attemptStarted = performance.now();
            const { data, info } = await sharp(
                input,
                options
            )
                .rotate()
                .resize({
                    width: dimension,
                    height: dimension,
                    fit: 'inside',
                    withoutEnlargement: true
                })
                .toColourspace('srgb')
                .webp({
                    quality,
                    effort: 4
                })
                .toBuffer({
                    resolveWithObject: true
                });

            if (process.env.NODE_ENV !== 'production') {
                console.log('[IMAGE PERF] Attempt', {
                    attempt: attempts,
                    dimension,
                    quality,
                    outputBytes: data.length,
                    width: info.width,
                    height: info.height,
                    durationMs: Math.round(performance.now() - attemptStarted)
                });
            }

            if (data.length <= MAX_OUTPUT_SIZE) {

                const result: ProcessedHotelImage = {
                    buffer: data,
                    width: info.width,
                    height: info.height,
                    fileSize: data.length,
                    mimeType: 'image/webp'
                };

                acceptable ??= result;

                if (
                    data.length <= TARGET_OUTPUT_SIZE
                ) {
                    return result;
                }
            }
        }

        if (acceptable) {
            return acceptable;
        }
    }

    throw new Error(
        'Image could not be compressed below 300 KB.'
    );
}
