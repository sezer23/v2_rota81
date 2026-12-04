import sharp from 'sharp';
import { randomBytes } from 'node:crypto';
import { processHotelImage } from '../server/imageProcessing';

const results: {
    test_no: number;
    test_name: string;
    passed: boolean;
    detail: string;
}[] = [];

async function test(
    no: number,
    name: string,
    action: () => Promise<boolean | string>
) {
    try {
        const result = await action();

        results.push({
            test_no: no,
            test_name: name,
            passed: result !== false,
            detail: typeof result === 'string'
                ? result
                : result ? 'OK' : 'FAILED'
        });

    } catch (error) {

        results.push({
            test_no: no,
            test_name: name,
            passed: false,
            detail: error instanceof Error
                ? error.message
                : String(error)
        });
    }
}

async function rejects(
    input: Buffer,
    expected?: string
): Promise<boolean> {
    try {
        await processHotelImage(input);
        return false;
    } catch (error) {
        return !expected ||
            (error instanceof Error &&
             error.message.includes(expected));
    }
}

async function main() {

    const largeJpeg = await sharp({
        create: {
            width: 4000,
            height: 3000,
            channels: 3,
            background: '#547b9e'
        }
    }).jpeg().toBuffer();

    const smallPng = await sharp({
        create: {
            width: 640,
            height: 480,
            channels: 3,
            background: '#d7b589'
        }
    }).png().toBuffer();

    const webpInput = await sharp(
        smallPng
    ).webp().toBuffer();

    // TEST 1

    await test(1, 'JPEG to WebP', async () => {
        const result =
            await processHotelImage(largeJpeg);

        const metadata =
            await sharp(result.buffer).metadata();

        return metadata.format === 'webp' &&
            result.mimeType === 'image/webp';
    });

    // TEST 2

    await test(2, 'PNG to WebP', async () => {
        const result =
            await processHotelImage(smallPng);

        const metadata =
            await sharp(result.buffer).metadata();

        return metadata.format === 'webp';
    });

    // TEST 3

    await test(3, 'WebP input', async () => {
        const result =
            await processHotelImage(webpInput);

        return result.fileSize > 0 &&
            result.mimeType === 'image/webp';
    });

    // TEST 4

    await test(4, 'Maximum dimensions', async () => {
        const result =
            await processHotelImage(largeJpeg);

        if (
            result.width !== 1600 ||
            result.height !== 1200
        ) return false;

        return `${result.width} x ${result.height}`;
    });

    // TEST 5

    await test(5, 'Aspect ratio preserved', async () => {
        const result =
            await processHotelImage(largeJpeg);

        return Math.abs(
            result.width / result.height - 4 / 3
        ) < 0.001;
    });

    // TEST 6

    await test(6, 'No enlargement', async () => {
        const result =
            await processHotelImage(smallPng);

        if (
            result.width !== 640 ||
            result.height !== 480
        ) return false;

        return `${result.width} x ${result.height}`;
    });

    // TEST 7

    await test(7, 'Maximum 300 KB', async () => {

        const pixels =
            randomBytes(2400 * 1800 * 3);

        const detailedImage = await sharp(
            pixels,
            {
                raw: {
                    width: 2400,
                    height: 1800,
                    channels: 3
                }
            }
        ).jpeg({
            quality: 95
        }).toBuffer();

        const result =
            await processHotelImage(detailedImage);

        if (
            result.fileSize > 307200 ||
            result.fileSize !== result.buffer.length
        ) return false;

        return (
            (detailedImage.length / 1024).toFixed(1) +
            ' KB -> ' +
            (result.fileSize / 1024).toFixed(1) +
            ' KB'
        );
    });

    // TEST 8

    await test(8, 'Reject empty file', async () => {
        return rejects(
            Buffer.alloc(0),
            'Invalid image size'
        );
    });

    // TEST 9

    await test(9, 'Reject files over 10 MB', async () => {
        return rejects(
            Buffer.alloc(10 * 1024 * 1024 + 1),
            'Invalid image size'
        );
    });

    // TEST 10

    await test(10, 'Reject fake image', async () => {
        return rejects(
            Buffer.from('This is not an image')
        );
    });

    // TEST 11

    await test(11, 'Reject unsupported format', async () => {

        const tiff = await sharp(
            smallPng
        ).tiff().toBuffer();

        return rejects(
            tiff,
            'Only JPEG, PNG and WebP'
        );
    });

    // TEST 12

    await test(12, 'Reject excessive pixel count', async () => {

        const hugeImage = await sharp({
            create: {
                width: 7000,
                height: 6000,
                channels: 3,
                background: '#ffffff'
            }
        }).jpeg().toBuffer();

        return rejects(
            hugeImage,
            'pixel limit'
        );
    });

    // TEST 13

    await test(13, 'Remove EXIF metadata', async () => {

        const source = await sharp(smallPng)
            .withMetadata({
                orientation: 1
            })
            .jpeg()
            .toBuffer();

        const before =
            await sharp(source).metadata();

        const result =
            await processHotelImage(source);

        const after =
            await sharp(result.buffer).metadata();

        return Boolean(before.exif) &&
            !after.exif;
    });

    // TEST 14

    await test(14, 'Automatic orientation', async () => {

        const source = await sharp(smallPng)
            .withMetadata({
                orientation: 6
            })
            .jpeg()
            .toBuffer();

        const result =
            await processHotelImage(source);

        if (
            result.width !== 480 ||
            result.height !== 640
        ) return false;

        return `${result.width} x ${result.height}`;
    });

    console.table(results);

    const passed = results.filter(
        result => result.passed
    ).length;

    console.log(
        `TOTAL: ${passed}/${results.length} PASSED`
    );

    if (passed !== results.length) {
        process.exitCode = 1;
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});