import JSZip from 'jszip';
import type {
  ConversionItem,
  ConversionOptions,
  DocumentMetadata,
  ExtractedAsset,
} from '../types/converter';
import { enrichDocumentMetadata } from './contentAnalyzer';
import { decodeTextBuffer } from './encoding';
import { emlToMarkdown, ipynbToMarkdown } from './extraParsers';
import { htmlStringToMarkdown } from './htmlToMarkdown';
import { convertImageBufferWithOcr } from './ocrEngine';
import {
  convertDocxBuffer,
  convertEpubBuffer,
  convertOdtBuffer,
  convertPdfBuffer,
  convertPptxBuffer,
  convertSpreadsheetBuffer,
} from './officeParsers';
import { computeMarkdownStats, finalizeMarkdownOutput } from './postProcess';
import { loadSafeZipArchive } from './security';
import {
  csvToMarkdown,
  jsonToMarkdown,
  plainTextToMarkdown,
  rtfToMarkdown,
} from './textParsers';

export { decodeTextBuffer } from './encoding';

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'tif', 'tiff']);

export function getExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() || 'txt' : 'txt';
}

function mergeBatchTagsAndProfile(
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
    options.exportProfile === 'obsidian' && meta.title
      ? [meta.title]
      : meta.aliases;

  return {
    ...meta,
    tags: tags.length > 0 ? tags : undefined,
    aliases,
  };
}

export async function convertFileBuffer(
  filename: string,
  buffer: ArrayBuffer,
  options: ConversionOptions,
  onProgress?: (detail: string) => void
): Promise<{
  markdown: string;
  metadata: DocumentMetadata;
  durationMs: number;
  assets?: ExtractedAsset[];
  warnings?: string[];
}> {
  const started = performance.now();
  const normalizedFilename = filename.normalize('NFC');
  const ext = getExtension(normalizedFilename);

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
  } else if (ext === 'xlsx' || ext === 'xls' || ext === 'ods') {
    const res = await convertSpreadsheetBuffer(buffer, normalizedFilename, ext, options);
    rawBody = res.markdown;
    meta = { ...meta, ...res.meta };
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
  } else if (ext === 'ipynb') {
    const res = ipynbToMarkdown(decodeTextBuffer(buffer), normalizedFilename, uiLocale);
    rawBody = res.markdown;
    meta = { ...meta, ...res.meta, sourceFormat: 'IPYNB' };
  } else if (IMAGE_EXTENSIONS.has(ext)) {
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
  } else if (ext === 'rtf') {
    const res = rtfToMarkdown(decodeTextBuffer(buffer), normalizedFilename);
    rawBody = res.markdown;
    meta = { ...meta, ...res.meta, sourceFormat: 'RTF' };
  } else if (ext === 'html' || ext === 'htm' || ext === 'xhtml') {
    const res = htmlStringToMarkdown(decodeTextBuffer(buffer), normalizedFilename, options);
    rawBody = res.markdown;
    meta = { ...meta, ...res.meta, sourceFormat: 'HTML' };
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

  return {
    markdown: finalMarkdown,
    metadata: enrichedMeta,
    durationMs,
    assets,
    warnings,
  };
}

export interface ExtractedZipEntry {
  name: string;
  relativePath: string;
  size: number;
  buffer: ArrayBuffer;
}

export async function extractZipEntries(buffer: ArrayBuffer): Promise<ExtractedZipEntry[]> {
  const archive = await loadSafeZipArchive(buffer, 'ZIP');

  const entries: ExtractedZipEntry[] = [];
  for (const [path, file] of Object.entries(archive.zip.files)) {
    if (file.dir) continue;
    if (path.startsWith('__MACOSX/') || path.split('/').pop()?.startsWith('._')) continue;
    const ext = getExtension(path);
    if (ext === 'zip') continue;
    const bytes = await archive.readBytesFromFile(file, path);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const name = (path.split('/').pop() || path).normalize('NFC');
    entries.push({
      name,
      relativePath: path.normalize('NFC'),
      size: copy.byteLength,
      buffer: copy.buffer,
    });
  }

  return entries;
}

export async function createBatchMarkdownZip(
  items: ConversionItem[],
  includeUtf8Bom = true,
  filenamePrefix = ''
): Promise<Blob> {
  const zip = new JSZip();
  const usedPaths = new Set<string>();
  const cleanPrefix = filenamePrefix.trim().replace(/[<>:"/\\|?*]/g, '_');

  for (const item of items) {
    if (item.status !== 'done') continue;
    const rawRel = (item.relativePath || item.name).replace(/\.[^.]+$/, '') + '.md';
    const parts = rawRel.split(/[/\\]+/);
    if (cleanPrefix) {
      parts[parts.length - 1] = `${cleanPrefix}${parts[parts.length - 1]}`;
    }
    const base = parts.join('/');

    let targetPath = base;
    let counter = 2;
    while (usedPaths.has(targetPath.toLowerCase())) {
      targetPath = base.replace(/\.md$/, `-${counter}.md`);
      counter++;
    }
    usedPaths.add(targetPath.toLowerCase());

    const content = (item.editedMarkdown || item.markdown).normalize('NFC');
    const payload = includeUtf8Bom ? `\uFEFF${content}` : content;
    zip.file(targetPath, payload);

    if (item.assets && item.assets.length > 0) {
      const parentDir = parts.slice(0, -1).join('/');
      for (const asset of item.assets) {
        const assetZipPath = parentDir ? `${parentDir}/${asset.path}` : asset.path;
        if (!usedPaths.has(assetZipPath.toLowerCase())) {
          usedPaths.add(assetZipPath.toLowerCase());
          zip.file(assetZipPath, asset.data);
        }
      }
    }
  }

  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

export function buildEmptyStats() {
  return computeMarkdownStats('', 0);
}
