interface UploadOptions {
    hotelId: string;
    requestId: string;
    blob: Blob;
    getToken: () => Promise<string>;
    isActive: () => boolean;
    onWait: (seconds: number, attempt: number) => void;
    onAttempt: () => void;
}

interface UploadResult {
    ok: true;
    photoId: string;
    width: number;
    height: number;
    fileSize: number;
    status: 'pending' | 'approved' | 'rejected';
    reused?: boolean;
}

const MAX_RETRIES = 3;
const MAX_WAIT_SECONDS = 120;

function wait(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function retryDelay(
    response: Response | undefined,
    attempt: number
): number {

    const header = response?.headers.get('Retry-After');

    let seconds = 0;

    if (header) {
        const numeric = Number(header);

        seconds = Number.isFinite(numeric)
            ? numeric
            : (Date.parse(header) - Date.now()) / 1000;
    }

    const backoff = Math.pow(2, attempt);
    const jitter = Math.random();

    return Math.ceil(
        Math.max(
            1,
            Number.isFinite(seconds) ? seconds : 0,
            backoff + jitter
        )
    );
}

async function waitForRetry(
    options: UploadOptions,
    seconds: number,
    attempt: number
): Promise<void> {

    if (seconds > MAX_WAIT_SECONDS) {
        throw new Error(
            'Sunucu uzun süreli bekleme istiyor. Daha sonra tekrar deneyin.'
        );
    }

    const deadline = Date.now() + seconds * 1000;

    while (Date.now() < deadline) {

        if (!options.isActive()) {
            throw new Error('Yükleme durduruldu.');
        }

        options.onWait(
            Math.ceil((deadline - Date.now()) / 1000),
            attempt
        );

        await wait(
            Math.min(1000, Math.max(0, deadline - Date.now()))
        );
    }
}

export async function uploadHotelPhotoWithRetry(
    options: UploadOptions
): Promise<UploadResult> {

    for (
        let attempt = 0;
        attempt <= MAX_RETRIES;
        attempt++
    ) {

        if (!options.isActive()) {
            throw new Error('Yükleme durduruldu.');
        }

        options.onAttempt();

        const token = await options.getToken();

        if (!options.isActive()) {
            throw new Error('Yükleme durduruldu.');
        }

        let response: Response | undefined;

        try {

            response = await fetch(
                `/api/hotels/${options.hotelId}/photos`,
                {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${token}`,
                        'Content-Type': 'image/webp',
                        'X-Photo-Rights-Confirmed': 'true',
                        'X-Photo-Request-Id': options.requestId
                    },
                    body: options.blob,
                    signal: AbortSignal.timeout(60000)
                }
            );

        } catch {

            if (attempt === MAX_RETRIES) {
                throw new Error(
                    'Bağlantı sorunu nedeniyle yükleme tamamlanamadı.'
                );
            }

            await waitForRetry(
                options,
                retryDelay(undefined, attempt),
                attempt + 1
            );

            continue;
        }

        if (response.ok) {

            const result = await response.json()
                .catch(() => null);

            if (result?.ok === true && result.photoId) {
                return result as UploadResult;
            }

            if (attempt === MAX_RETRIES) {
                throw new Error(
                    'Sunucu yüklemeyi doğrulayamadı.'
                );
            }

            await waitForRetry(
                options,
                retryDelay(response, attempt),
                attempt + 1
            );

            continue;
        }

        const body = await response.json()
            .catch(() => null);

        const retryable =
            [408, 429, 500, 502, 503, 504].includes(
                response.status
            ) ||
            (
                response.status === 409 &&
                body?.error ===
                    'Photo upload is already in progress.'
            );

        if (retryable && attempt < MAX_RETRIES) {

            await waitForRetry(
                options,
                retryDelay(response, attempt),
                attempt + 1
            );

            continue;
        }

        if (response.status === 410) {
            throw new Error(
                'Önceki yükleme artık kullanılamıyor. Fotoğrafı seçimden kaldırıp yeniden ekleyin.'
            );
        }

        if (
            response.status === 401 ||
            response.status === 403
        ) {
            throw new Error(
                'Oturum veya fotoğraf yükleme yetkisi geçersiz.'
            );
        }

        if (response.status === 422) {
            throw new Error(
                'Fotoğraf geçersiz veya desteklenmiyor.'
            );
        }

        if (response.status === 409 && !retryable) {
            throw new Error(
                'Fotoğraf kapasitesi veya kayıt çakışması nedeniyle yükleme durduruldu.'
            );
        }

        if (retryable) {
            throw new Error(
                'Geçici sorun devam ediyor. Kalan fotoğrafları daha sonra tekrar yükleyebilirsiniz.'
            );
        }

        throw new Error(
            `Yükleme tamamlanamadı (${response.status}).`
        );
    }

    throw new Error('Yükleme tamamlanamadı.');
}