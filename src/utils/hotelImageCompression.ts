const MAX_INPUT_SIZE = 20 * 1024 * 1024;
const MAX_INPUT_PIXELS = 40_000_000;
const MAX_OUTPUT_SIZE = 300 * 1024;
const TARGET_OUTPUT_SIZE = 250 * 1024;
const MAX_DIMENSION = 1600;

const ALLOWED_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp'
]);

export interface CompressedHotelImage {
    blob: Blob;
    originalName: string;
    originalSize: number;
    compressedSize: number;
    width: number;
    height: number;
    mimeType: 'image/webp';
    reductionPercent: number;
}

function canvasToWebP(
    canvas: HTMLCanvasElement,
    quality: number
): Promise<Blob> {

    return new Promise((resolve, reject) => {

        canvas.toBlob(
            blob => {

                if (!blob || blob.type !== 'image/webp') {
                    reject(
                        new Error(
                            'WebP conversion is not supported.'
                        )
                    );
                    return;
                }

                resolve(blob);

            },
            'image/webp',
            quality
        );
    });
}

export async function compressHotelImage(
    file: File
): Promise<CompressedHotelImage> {

    if (!ALLOWED_TYPES.has(file.type)) {
        throw new Error(
            'Only JPG, PNG and WebP files are supported.'
        );
    }

    if (
        file.size === 0 ||
        file.size > MAX_INPUT_SIZE
    ) {
        throw new Error(
            'Image must be between 1 byte and 20 MB.'
        );
    }

    let bitmap: ImageBitmap;

    try {

        bitmap = await createImageBitmap(file, {
            imageOrientation: 'from-image'
        });

    } catch {

        throw new Error(
            'Image could not be decoded.'
        );
    }

    const canvas = document.createElement('canvas');

    try {

        const originalWidth = bitmap.width;
        const originalHeight = bitmap.height;

        if (
            originalWidth < 1 ||
            originalHeight < 1 ||
            originalWidth * originalHeight >
                MAX_INPUT_PIXELS
        ) {
            throw new Error(
                'Image resolution is too large.'
            );
        }

        const dimensions = [
            MAX_DIMENSION,
            1400,
            1200,
            1000,
            800
        ];

        const qualities = [
            0.88,
            0.82,
            0.76,
            0.70,
            0.64,
            0.56
        ];

        let best: {
            blob: Blob;
            width: number;
            height: number;
        } | null = null;

        for (const dimension of dimensions) {

            const scale = Math.min(
                1,
                dimension /
                    Math.max(
                        originalWidth,
                        originalHeight
                    )
            );

            const width = Math.max(
                1,
                Math.round(originalWidth * scale)
            );

            const height = Math.max(
                1,
                Math.round(originalHeight * scale)
            );

            canvas.width = width;
            canvas.height = height;

            const context = canvas.getContext('2d');

            if (!context) {
                throw new Error(
                    'Canvas could not be initialized.'
                );
            }

            context.imageSmoothingEnabled = true;
            context.imageSmoothingQuality = 'high';

            context.drawImage(
                bitmap,
                0,
                0,
                width,
                height
            );

            for (const quality of qualities) {

                const blob = await canvasToWebP(
                    canvas,
                    quality
                );

                if (blob.size <= MAX_OUTPUT_SIZE) {

                    const candidate = {
                        blob,
                        width,
                        height
                    };

                    if (!best) {
                        best = candidate;
                    }

                    if (
                        blob.size <= TARGET_OUTPUT_SIZE
                    ) {
                        const selected = best;

                        return {
                            blob: selected.blob,
                            originalName: file.name,
                            originalSize: file.size,
                            compressedSize:
                                selected.blob.size,
                            width: selected.width,
                            height: selected.height,
                            mimeType: 'image/webp',
                            reductionPercent:
                                Math.round(
                                    (
                                        1 -
                                        selected.blob.size /
                                            file.size
                                    ) * 100
                                )
                        };
                    }
                }
            }
        }

        if (!best) {
            throw new Error(
                'Image could not be compressed below 300 KB.'
            );
        }

        return {
            blob: best.blob,
            originalName: file.name,
            originalSize: file.size,
            compressedSize: best.blob.size,
            width: best.width,
            height: best.height,
            mimeType: 'image/webp',
            reductionPercent: Math.round(
                (
                    1 -
                    best.blob.size / file.size
                ) * 100
            )
        };

    } finally {

        bitmap.close();

        canvas.width = 0;
        canvas.height = 0;
    }
}