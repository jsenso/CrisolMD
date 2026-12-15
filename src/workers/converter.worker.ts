import type {
  ConversionOptions,
  ConversionStats,
  DocumentMetadata,
} from '../types/converter';
import { enrichDocumentMetadata } from '../converters/contentAnalyzer';
import { decodeTextBuffer } from '../converters/encoding';
import { ipynbToMarkdown } from '../converters/extraParsers';
import {
  computeMarkdownStats,
  finalizeMarkdownOutput,
} from '../converters/postProcess';
import {
  csvToMarkdown,
  jsonToMarkdown,
  plainTextToMarkdown,
  rtfToMarkdown,
} from '../converters/textParsers';

export type WorkerRequest =
  | {
      id: number;
      type: 'convert-pure';
      filename: string;
      ext: string;
      buffer: ArrayBuffer;
      options: ConversionOptions;
    }
  | {
      id: number;
      type: 'enrich-finalize';
      rawBody: string;
      meta: DocumentMetadata;
      byteLength: number;
      options: ConversionOptions;
      startedAtMs: number;
    };

export type WorkerResponse =
  | {
      id: number;
      ok: true;
      markdown: string;
      metadata: DocumentMetadata;
      stats: ConversionStats;
      durationMs: number;
    }
  | {
      id: number;
      ok: false;
      error: string;
    };

export function mergeBatchTagsAndProfile(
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

async function convertPureInWorker(
  filename: string,
  ext: string,
  buffer: ArrayBuffer,
  options: ConversionOptions
): Promise<{
  markdown: string;
  metadata: DocumentMetadata;
  stats: ConversionStats;
  durationMs: number;
}> {
  const started = performance.now();
  const normalizedFilename = filename.normalize('NFC');
  let rawBody = '';
  let meta: DocumentMetadata = {
    title: normalizedFilename.replace(/\.[^.]+$/, ''),
    sourceFile: normalizedFilename,
    sourceFormat: ext.toUpperCase(),
  };

  const uiLocale = options.uiLocale ?? 'es';
  const en = uiLocale === 'en';

  if (ext === 'xlsx' || ext === 'xls' || ext === 'ods') {
    const { parseSpreadsheetBuffer } = await import('../converters/spreadsheetParser');
    const { formatMarkdownTable } = await import('../converters/postProcess');
    const baseTitle = normalizedFilename.replace(/\.[^.]+$/, '').normalize('NFC');
    const parsed = await parseSpreadsheetBuffer(buffer, ext);
    const sections: string[] = [`# ${baseTitle}`];
    for (const sheet of parsed.sheets) {
      if (sheet.rows.length === 0) continue;
      if (parsed.sheets.length > 1 || options.includeNotesAndMeta) {
        sections.push(`## ${en ? 'Sheet' : 'Hoja'}: ${sheet.name}`);
      }
      sections.push(formatMarkdownTable(sheet.rows, true, uiLocale));
    }
    if (sections.length === 1) {
      sections.push(
        en ? '*Spreadsheet without populated cells.*' : '*Libro de cálculo sin celdas con contenido.*'
      );
    }
    rawBody = sections.join('\n\n') + '\n';
    meta = {
      ...meta,
      title: baseTitle,
      sourceFormat: ext.toUpperCase(),
      sheets: parsed.sheets.length,
    };
  } else if (ext === 'ipynb') {
    const res = ipynbToMarkdown(decodeTextBuffer(buffer), normalizedFilename, uiLocale);
    rawBody = res.markdown;
    meta = { ...meta, ...res.meta, sourceFormat: 'IPYNB' };
  } else if (ext === 'rtf') {
    const res = rtfToMarkdown(decodeTextBuffer(buffer), normalizedFilename);
    rawBody = res.markdown;
    meta = { ...meta, ...res.meta, sourceFormat: 'RTF' };
  } else if (ext === 'csv' || ext === 'tsv') {
    const res = csvToMarkdown(decodeTextBuffer(buffer), ext, normalizedFilename, uiLocale);
    rawBody = res.markdown;
    meta = { ...meta, ...res.meta, sourceFormat: ext.toUpperCase() };
  } else if (ext === 'json') {
    const res = jsonToMarkdown(decodeTextBuffer(buffer), normalizedFilename, uiLocale);
    rawBody = res.markdown;
    meta = { ...meta, ...res.meta, sourceFormat: 'JSON' };
  } else {
    const res = plainTextToMarkdown(decodeTextBuffer(buffer), ext, normalizedFilename, options);
    rawBody = res.markdown;
    meta = { ...meta, ...res.meta };
  }

  const enrichedMeta = mergeBatchTagsAndProfile(
    enrichDocumentMetadata(rawBody, meta, buffer.byteLength, options.deepMetadataAnalysis, uiLocale),
    options
  );
  const finalMarkdown = finalizeMarkdownOutput(rawBody, enrichedMeta, options).normalize('NFC');
  const durationMs = Math.max(1, Math.round(performance.now() - started));
  const stats = computeMarkdownStats(finalMarkdown, durationMs);

  return { markdown: finalMarkdown, metadata: enrichedMeta, stats, durationMs };
}

if (typeof self !== 'undefined' && typeof (self as { postMessage?: unknown }).postMessage === 'function') {
  self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
    const req = event.data;
    try {
      if (req.type === 'convert-pure') {
        const result = await convertPureInWorker(req.filename, req.ext, req.buffer, req.options);
        const res: WorkerResponse = { id: req.id, ok: true, ...result };
        self.postMessage(res);
      } else if (req.type === 'enrich-finalize') {
        const enrichedMeta = mergeBatchTagsAndProfile(
          enrichDocumentMetadata(
            req.rawBody,
            req.meta,
            req.byteLength,
            req.options.deepMetadataAnalysis,
            req.options.uiLocale ?? 'es'
          ),
          req.options
        );
        const markdown = finalizeMarkdownOutput(req.rawBody, enrichedMeta, req.options).normalize('NFC');
        const durationMs = Math.max(1, Math.round(performance.now() - req.startedAtMs));
        const stats = computeMarkdownStats(markdown, durationMs);
        const res: WorkerResponse = {
          id: req.id,
          ok: true,
          markdown,
          metadata: enrichedMeta,
          stats,
          durationMs,
        };
        self.postMessage(res);
      }
    } catch (err) {
      const res: WorkerResponse = {
        id: req.id,
        ok: false,
        error: err instanceof Error ? err.message : 'Error interno en el worker de conversión.',
      };
      self.postMessage(res);
    }
  };
}
