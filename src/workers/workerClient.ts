import type {
  ConversionOptions,
  ConversionStats,
  DocumentMetadata,
  ExtractedAsset,
} from '../types/converter';
import { convertFileBuffer, getExtension } from '../converters';
import { enrichDocumentMetadata } from '../converters/contentAnalyzer';
import { decodeTextBuffer } from '../converters/encoding';
import { emlToMarkdown } from '../converters/extraParsers';
import { htmlStringToMarkdown } from '../converters/htmlToMarkdown';
import { convertImageBufferWithOcr } from '../converters/ocrEngine';
import {
  convertDocxBuffer,
  convertEpubBuffer,
  convertOdtBuffer,
  convertPdfBuffer,
  convertPptxBuffer,
} from '../converters/officeParsers';
import { computeMarkdownStats, finalizeMarkdownOutput } from '../converters/postProcess';
import type { WorkerRequest, WorkerResponse } from './converter.worker';

const DOM_OR_CANVAS_FORMATS = new Set([
  'pdf',
  'docx',
  'odt',
  'pptx',
  'epub',
  'eml',
  'html',
  'htm',
  'xhtml',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'bmp',
  'tif',
  'tiff',
]);

const WORKER_TIMEOUT_MS = 60_000;

export class WorkerJobError extends Error {
  readonly kind: 'timeout' | 'cancelled' | 'unavailable' | 'failed';
  constructor(message: string, kind: 'timeout' | 'cancelled' | 'unavailable' | 'failed') {
    super(message);
    this.kind = kind;
  }
}

let workerInstance: Worker | null = null;
let workerUnavailable = false;
let nextRequestId = 1;

const pendingRequests = new Map<
  number,
  {
    resolve: (val: {
      markdown: string;
      metadata: DocumentMetadata;
      stats: ConversionStats;
      durationMs: number;
    }) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }
>();

function rejectAllPending(err: Error) {
  for (const pending of pendingRequests.values()) {
    clearTimeout(pending.timer);
    pending.reject(err);
  }
  pendingRequests.clear();
}

export function cancelActiveWorkerJobs(): void {
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
  }
  rejectAllPending(new WorkerJobError('Conversión cancelada por el usuario.', 'cancelled'));
}

function getWorker(): Worker | null {
  if (workerUnavailable || typeof Worker === 'undefined') return null;
  if (!workerInstance) {
    try {
      workerInstance = new Worker(new URL('./converter.worker.ts', import.meta.url), {
        type: 'module',
      });
      workerInstance.onmessage = (e: MessageEvent<WorkerResponse>) => {
        const msg = e.data;
        const pending = pendingRequests.get(msg.id);
        if (!pending) return;
        clearTimeout(pending.timer);
        pendingRequests.delete(msg.id);
        if (msg.ok) {
          pending.resolve({
            markdown: msg.markdown,
            metadata: msg.metadata,
            stats: msg.stats,
            durationMs: msg.durationMs,
          });
        } else {
          pending.reject(new WorkerJobError(msg.error, 'failed'));
        }
      };
      workerInstance.onerror = () => {
        workerUnavailable = true;
        workerInstance?.terminate();
        workerInstance = null;
        rejectAllPending(
          new WorkerJobError('Fallo en Web Worker; aplicando respaldo en hilo principal.', 'unavailable')
        );
      };
    } catch {
      workerUnavailable = true;
      return null;
    }
  }
  return workerInstance;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type WorkerRequestPayload = DistributiveOmit<WorkerRequest, 'id'>;

function sendWorkerRequest(
  reqPayload: WorkerRequestPayload,
  transfer?: Transferable[],
  timeoutMs = WORKER_TIMEOUT_MS,
  signal?: AbortSignal
): Promise<{
  markdown: string;
  metadata: DocumentMetadata;
  stats: ConversionStats;
  durationMs: number;
}> {
  if (signal?.aborted) {
    return Promise.reject(new WorkerJobError('Conversión cancelada por el usuario.', 'cancelled'));
  }

  const worker = getWorker();
  if (!worker) {
    return Promise.reject(new WorkerJobError('Web Worker no disponible', 'unavailable'));
  }

  return new Promise((resolve, reject) => {
    const id = nextRequestId++;

    const onAbort = () => {
      const pending = pendingRequests.get(id);
      if (!pending) return;
      clearTimeout(pending.timer);
      pendingRequests.delete(id);
      if (workerInstance) {
        workerInstance.terminate();
        workerInstance = null;
      }
      reject(new WorkerJobError('Conversión cancelada por el usuario.', 'cancelled'));
    };

    const timer = setTimeout(() => {
      const pending = pendingRequests.get(id);
      if (!pending) return;
      pendingRequests.delete(id);
      signal?.removeEventListener('abort', onAbort);
      if (workerInstance) {
        workerInstance.terminate();
        workerInstance = null;
      }
      const uiLocale =
        'options' in reqPayload ? (reqPayload.options.uiLocale ?? 'es') : 'es';
      reject(
        new WorkerJobError(
          uiLocale === 'en'
            ? 'Timed out while processing document (the file may be too complex or corrupted).'
            : 'Tiempo de espera agotado al procesar el documento (posible archivo demasiado complejo o dañado).',
          'timeout'
        )
      );
    }, timeoutMs);

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    pendingRequests.set(id, {
      resolve: (val) => {
        signal?.removeEventListener('abort', onAbort);
        resolve(val);
      },
      reject: (err) => {
        signal?.removeEventListener('abort', onAbort);
        reject(err);
      },
      timer,
    });

    const fullReq = { ...reqPayload, id } as WorkerRequest;
    if (transfer && transfer.length > 0) {
      worker.postMessage(fullReq, transfer);
    } else {
      worker.postMessage(fullReq);
    }
  });
}

function mergeTagsAndProfileLocal(
  meta: DocumentMetadata,
  options: ConversionOptions
): DocumentMetadata {
  const customTags = options.batchTags
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  let tags = meta.tags ? [...meta.tags] : [];
  for (const tag of customTags) {
    if (!tags.includes(tag)) tags.push(tag);
  }
  if (options.exportProfile === 'obsidian' && tags.length === 0 && meta.keywords) {
    tags = meta.keywords.slice(0, 6).map((kw) => kw.replace(/\s+/g, '-'));
  }
  const aliases =
    options.exportProfile === 'obsidian' && meta.title ? [meta.title] : meta.aliases;

  return {
    ...meta,
    tags: tags.length > 0 ? tags : undefined,
    aliases,
  };
}

export async function convertDocumentWithWorker(
  filename: string,
  buffer: ArrayBuffer,
  options: ConversionOptions,
  onProgress?: (detail: string) => void,
  signal?: AbortSignal
): Promise<{
  markdown: string;
  metadata: DocumentMetadata;
  stats: ConversionStats;
  durationMs: number;
  assets?: ExtractedAsset[];
  warnings?: string[];
}> {
  if (signal?.aborted) {
    throw new WorkerJobError('Conversión cancelada por el usuario.', 'cancelled');
  }

  const normalizedFilename = filename.normalize('NFC');
  const ext = getExtension(normalizedFilename);

  if (!DOM_OR_CANVAS_FORMATS.has(ext)) {
    try {
      const cloned = buffer.slice(0);
      return await sendWorkerRequest(
        {
          type: 'convert-pure',
          filename: normalizedFilename,
          ext,
          buffer: cloned,
          options,
        },
        [cloned],
        WORKER_TIMEOUT_MS,
        signal
      );
    } catch (err) {
      if (err instanceof WorkerJobError && (err.kind === 'timeout' || err.kind === 'cancelled' || err.kind === 'failed')) {
        throw err;
      }
      const fallback = await convertFileBuffer(normalizedFilename, buffer, options, onProgress);
      return {
        ...fallback,
        stats: computeMarkdownStats(fallback.markdown, fallback.durationMs),
      };
    }
  }

  const startedAtMs = performance.now();
  let rawBody = '';
  let assets: ExtractedAsset[] | undefined;
  let warnings: string[] | undefined;
  let meta: DocumentMetadata = {
    title: normalizedFilename.replace(/\.[^.]+$/, ''),
    sourceFile: normalizedFilename,
    sourceFormat: ext.toUpperCase(),
  };

  const uiLocale = options.uiLocale ?? 'es';
  const en = uiLocale === 'en';

  if (ext === 'pdf') {
    const res = await convertPdfBuffer(buffer, normalizedFilename, options, onProgress);
    rawBody = res.markdown;
    meta = { ...meta, ...res.meta };
    warnings = res.warnings;
  } else if (ext === 'docx') {
    const res = await convertDocxBuffer(buffer, normalizedFilename, options);
    rawBody = res.markdown;
    meta = { ...meta, ...res.meta };
    assets = res.assets;
    warnings = res.warnings;
  } else if (ext === 'odt') {
    const res = await convertOdtBuffer(buffer, normalizedFilename, options);
    rawBody = res.markdown;
    meta = { ...meta, ...res.meta };
    assets = res.assets;
    warnings = res.warnings;
  } else if (ext === 'pptx') {
    const res = await convertPptxBuffer(buffer, normalizedFilename, options);
    rawBody = res.markdown;
    meta = { ...meta, ...res.meta };
  } else if (ext === 'epub') {
    const res = await convertEpubBuffer(buffer, normalizedFilename, options);
    rawBody = res.markdown;
    meta = { ...meta, ...res.meta };
    assets = res.assets;
    warnings = res.warnings;
  } else if (ext === 'eml') {
    const res = emlToMarkdown(
      buffer,
      normalizedFilename,
      (html) => htmlStringToMarkdown(html, normalizedFilename, options).markdown,
      uiLocale
    );
    rawBody = res.markdown;
    meta = { ...meta, ...res.meta, sourceFormat: 'EML' };
  } else if (ext === 'html' || ext === 'htm' || ext === 'xhtml') {
    const res = htmlStringToMarkdown(decodeTextBuffer(buffer), normalizedFilename, options);
    rawBody = res.markdown;
    meta = { ...meta, ...res.meta, sourceFormat: 'HTML' };
  } else {
    onProgress?.(en ? 'Running local OCR on image...' : 'Ejecutando OCR local en la imagen...');
    const res = await convertImageBufferWithOcr(
      buffer,
      normalizedFilename,
      ext,
      options.enableOcr,
      uiLocale
    );
    rawBody = res.markdown;
    meta = { ...meta, ...res.meta, sourceFormat: ext.toUpperCase() };
    warnings = res.warnings;
  }

  if (signal?.aborted) {
    throw new WorkerJobError(
      en ? 'Conversion cancelled by user.' : 'Conversión cancelada por el usuario.',
      'cancelled'
    );
  }

  try {
    const finalized = await sendWorkerRequest(
      {
        type: 'enrich-finalize',
        rawBody,
        meta,
        byteLength: buffer.byteLength,
        options,
        startedAtMs,
      },
      undefined,
      WORKER_TIMEOUT_MS,
      signal
    );
    return {
      ...finalized,
      assets,
      warnings,
    };
  } catch (err) {
    if (err instanceof WorkerJobError && (err.kind === 'timeout' || err.kind === 'cancelled')) {
      throw err;
    }
    const enrichedMeta = mergeTagsAndProfileLocal(
      enrichDocumentMetadata(
        rawBody,
        meta,
        buffer.byteLength,
        options.deepMetadataAnalysis,
        uiLocale
      ),
      options
    );
    const markdown = finalizeMarkdownOutput(rawBody, enrichedMeta, options).normalize('NFC');
    const durationMs = Math.max(1, Math.round(performance.now() - startedAtMs));
    return {
      markdown,
      metadata: enrichedMeta,
      stats: computeMarkdownStats(markdown, durationMs),
      durationMs,
      assets,
      warnings,
    };
  }
}
