import type { AppLocale, DocumentMetadata } from '../types/converter';

type TesseractWorkerInstance = {
  recognize: (image: unknown) => Promise<{ data: { text: string; confidence?: number } }>;
  terminate: () => Promise<unknown>;
};

const OCR_JOB_TIMEOUT_MS = 90_000;

let cachedOcrWorkerPromise: Promise<TesseractWorkerInstance> | null = null;

async function getOfflineOcrWorker(): Promise<TesseractWorkerInstance> {
  if (!cachedOcrWorkerPromise) {
    cachedOcrWorkerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('spa+eng', 1, {
        workerPath: '/tesseract/worker.min.js',
        workerBlobURL: false,
        corePath: '/tesseract/',
        langPath: '/tesseract/lang/',
        gzip: true,
      });
      return worker as unknown as TesseractWorkerInstance;
    })().catch((err) => {
      cachedOcrWorkerPromise = null;
      throw err;
    });
  }
  return cachedOcrWorkerPromise;
}

export async function terminateLocalOcrWorker(): Promise<void> {
  const pending = cachedOcrWorkerPromise;
  cachedOcrWorkerPromise = null;
  if (!pending) return;
  try {
    const worker = await pending;
    await worker.terminate();
  } catch {
    // Ignore termination errors
  }
}

export async function recognizeImageWithLocalOcr(
  input: Blob | HTMLCanvasElement | Uint8Array,
  timeoutMs = OCR_JOB_TIMEOUT_MS,
  uiLocale: AppLocale = 'es'
): Promise<{ text: string; confidence: number }> {
  const worker = await getOfflineOcrWorker();
  const payload = input instanceof Uint8Array ? new Blob([input.slice()]) : input;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      void terminateLocalOcrWorker();
      reject(
        new Error(
          uiLocale === 'en'
            ? 'Timed out while running local optical character recognition (OCR).'
            : 'Tiempo de espera agotado durante el reconocimiento óptico (OCR).'
        )
      );
    }, timeoutMs);
  });

  try {
    const result = await Promise.race([worker.recognize(payload), timeoutPromise]);
    return {
      text: (result.data.text || '').normalize('NFC').trim(),
      confidence: typeof result.data.confidence === 'number' ? result.data.confidence : 0,
    };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function convertImageBufferWithOcr(
  buffer: ArrayBuffer,
  filename: string,
  ext: string,
  enabled: boolean,
  uiLocale: AppLocale = 'es'
): Promise<{
  markdown: string;
  meta: Partial<DocumentMetadata>;
  warnings: string[];
}> {
  const en = uiLocale === 'en';
  const baseTitle = filename.replace(/\.[^.]+$/, '').normalize('NFC');
  const mime =
    ext === 'png'
      ? 'image/png'
      : ext === 'webp'
      ? 'image/webp'
      : ext === 'bmp'
      ? 'image/bmp'
      : 'image/jpeg';

  if (!enabled) {
    return {
      markdown: `# ${baseTitle}\n\n${
        en
          ? '*Local OCR is disabled in Settings. Enable "Local OCR" to extract text from this image.*'
          : '*OCR local desactivado en Ajustes. Activa «OCR local sin conexión» para extraer texto de esta imagen.*'
      }\n`,
      meta: { title: baseTitle },
      warnings: [
        en
          ? 'OCR disabled: no text was extracted from this image.'
          : 'OCR desactivado: no se extrajo texto de la imagen.',
      ],
    };
  }

  const blob = new Blob([buffer], { type: mime });
  const { text, confidence } = await recognizeImageWithLocalOcr(blob, OCR_JOB_TIMEOUT_MS, uiLocale);
  const warnings: string[] = [];

  if (!text) {
    warnings.push(
      en
        ? 'No readable text detected in the image using local OCR.'
        : 'No se detectó texto legible en la imagen mediante OCR local.'
    );
    return {
      markdown: `# ${baseTitle}\n\n${
        en
          ? '*No readable text was recognized in this image.*'
          : '*No se reconoció texto legible en la imagen.*'
      }\n`,
      meta: { title: baseTitle },
      warnings,
    };
  }

  warnings.push(
    en
      ? `Text extracted via local offline OCR in Spanish/English (average confidence: ${Math.round(confidence)}%).`
      : `Texto extraído mediante OCR local en español/inglés (confianza media: ${Math.round(confidence)}%).`
  );

  return {
    markdown: `# ${baseTitle}\n\n${text}\n`,
    meta: { title: baseTitle },
    warnings,
  };
}
