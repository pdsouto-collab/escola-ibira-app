/**
 * Client-side image conversion (including HEIC/HEIF from iPhone) and compression utility.
 * Keeps payloads lightweight and guarantees browser-renderable JPEG data URLs.
 */

export const ACCEPTED_IMAGE_TYPES =
    "image/*,.jpg,.jpeg,.jpe,.jfif,.png,.webp,.gif,.avif,.bmp,.svg,.heic,.heif,.hif";

const IMAGE_EXTENSION_RE =
    /\.(jpg|jpeg|jpe|jfif|png|webp|gif|avif|bmp|ico|svg|heic|heif|hif)$/i;

export function isImageFile(file: File): boolean {
    const type = (file.type || "").toLowerCase();
    if (type.startsWith("image/")) {
        return true;
    }
    return IMAGE_EXTENSION_RE.test(file.name || "");
}

function hasHeicExtensionOrMime(source: Blob): boolean {
    const type = (source.type || "").toLowerCase();
    if (type.includes("heic") || type.includes("heif")) {
        return true;
    }
    if (source instanceof File) {
        const name = source.name.toLowerCase();
        return name.endsWith(".heic") || name.endsWith(".heif") || name.endsWith(".hif");
    }
    return false;
}

function isSvgSource(source: Blob): boolean {
    const type = (source.type || "").toLowerCase();
    if (type === "image/svg+xml") {
        return true;
    }
    if (source instanceof File) {
        return source.name.toLowerCase().endsWith(".svg");
    }
    return false;
}

async function convertHeicIfNeeded(source: File | Blob): Promise<Blob> {
    const fileObj =
        source instanceof File
            ? source
            : new File([source], "image.heic", { type: source.type });

    const { isHeic, heicTo } = await import("heic-to/next");
    const detected = hasHeicExtensionOrMime(source) || (await isHeic(fileObj).catch(() => false));

    if (!detected) {
        return source;
    }

    return await heicTo({
        blob: source,
        type: "image/jpeg",
        quality: 0.85,
    });
}

function compressImageSourceToJpeg(
    src: string,
    maxDimension: number,
    quality: number,
    onCleanup?: () => void
): Promise<string> {
    return new Promise((resolve, reject) => {
        if (!src) {
            onCleanup?.();
            reject(
                new Error(
                    "Não foi possível processar esta imagem. Formato não suportado ou arquivo corrompido."
                )
            );
            return;
        }

        const img = new window.Image();
        img.onload = () => {
            try {
                let { width, height } = img;
                if (!width || !height) {
                    reject(new Error("Imagem com dimensões inválidas."));
                    return;
                }

                if (width > maxDimension || height > maxDimension) {
                    if (width > height) {
                        height = Math.round((height * maxDimension) / width);
                        width = maxDimension;
                    } else {
                        width = Math.round((width * maxDimension) / height);
                        height = maxDimension;
                    }
                }

                const canvas = document.createElement("canvas");
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext("2d");
                if (!ctx) {
                    reject(new Error("Não foi possível inicializar o canvas para processar a imagem."));
                    return;
                }

                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, width, height);
                ctx.imageSmoothingEnabled = true;
                ctx.imageSmoothingQuality = "high";
                ctx.drawImage(img, 0, 0, width, height);

                const output = canvas.toDataURL("image/jpeg", quality);
                if (!output || !output.startsWith("data:image/jpeg")) {
                    reject(new Error("Não foi possível converter a imagem para JPEG."));
                    return;
                }
                resolve(output);
            } finally {
                onCleanup?.();
            }
        };
        img.onerror = () => {
            onCleanup?.();
            reject(
                new Error(
                    "Não foi possível processar esta imagem. Formato não suportado ou arquivo corrompido."
                )
            );
        };
        img.src = src;
    });
}

export async function compressImage(
    source: File | Blob | string,
    maxDimension: number = 1000,
    quality: number = 0.78
): Promise<string> {
    if (typeof source === "string") {
        if (!source.startsWith("data:image/")) {
            throw new Error(
                "Não foi possível processar esta imagem. Formato não suportado ou arquivo corrompido."
            );
        }
        return compressImageSourceToJpeg(source, maxDimension, quality);
    }

    const normalizedBlob = await convertHeicIfNeeded(source);
    const blobToDecode =
        isSvgSource(normalizedBlob) && (normalizedBlob.type || "").toLowerCase() !== "image/svg+xml"
            ? new Blob([normalizedBlob], { type: "image/svg+xml" })
            : normalizedBlob;

    const objectUrl = URL.createObjectURL(blobToDecode);
    return compressImageSourceToJpeg(objectUrl, maxDimension, quality, () =>
        URL.revokeObjectURL(objectUrl)
    );
}

/**
 * Processes multiple image files sequentially to avoid WASM memory spikes
 * when converting multiple large HEIC/iPhone photos in the browser.
 */
export async function processImageFiles(
    files: File[],
    maxDimension: number = 1000,
    quality: number = 0.78
): Promise<{ valid: string[]; failedFiles: string[] }> {
    const valid: string[] = [];
    const failedFiles: string[] = [];

    for (const file of files) {
        try {
            const compressed = await compressImage(file, maxDimension, quality);
            if (compressed && compressed.startsWith("data:image/")) {
                valid.push(compressed);
            } else {
                failedFiles.push(file.name);
            }
        } catch (err) {
            console.error(`Erro ao processar imagem ${file.name}:`, err);
            failedFiles.push(file.name);
        }
    }

    return { valid, failedFiles };
}
