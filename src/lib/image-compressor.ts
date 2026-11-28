/**
 * Client-side image conversion (including HEIC/HEIF from iPhone) and compression utility.
 * Keeps payloads lightweight and guarantees browser-renderable JPEG data URLs.
 */

function readBlobAsDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === "string" && reader.result.length > 0) {
                resolve(reader.result);
            } else {
                reject(new Error("Falha ao ler arquivo de imagem."));
            }
        };
        reader.onerror = () => reject(new Error("Falha ao ler arquivo de imagem."));
        reader.readAsDataURL(blob);
    });
}

function hasHeicExtensionOrMime(source: Blob): boolean {
    const type = (source.type || "").toLowerCase();
    if (type.includes("heic") || type.includes("heif")) {
        return true;
    }
    if (source instanceof File) {
        const name = source.name.toLowerCase();
        return name.endsWith(".heic") || name.endsWith(".heif");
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

function compressDataUrlToJpeg(
    dataUrl: string,
    maxDimension: number,
    quality: number
): Promise<string> {
    return new Promise((resolve, reject) => {
        if (!dataUrl || !dataUrl.startsWith("data:image/")) {
            reject(
                new Error(
                    "Não foi possível processar esta imagem. Formato não suportado ou arquivo corrompido."
                )
            );
            return;
        }

        const img = new window.Image();
        img.onload = () => {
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
        };
        img.onerror = () => {
            reject(
                new Error(
                    "Não foi possível processar esta imagem. Formato não suportado ou arquivo corrompido."
                )
            );
        };
        img.src = dataUrl;
    });
}

export async function compressImage(
    source: File | Blob | string,
    maxDimension: number = 1000,
    quality: number = 0.78
): Promise<string> {
    if (typeof source === "string") {
        return compressDataUrlToJpeg(source, maxDimension, quality);
    }

    const normalizedBlob = await convertHeicIfNeeded(source);
    const dataUrl = await readBlobAsDataUrl(normalizedBlob);
    return compressDataUrlToJpeg(dataUrl, maxDimension, quality);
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
