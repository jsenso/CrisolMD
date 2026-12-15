import type JSZip from 'jszip';
import { decodeZipFilename } from './encoding';
import { splitByCodeFences } from './postProcess';

export const ZIP_SECURITY_LIMITS = {
  maxEntries: 500,
  maxSingleFileBytes: 100 * 1024 * 1024, // 100 MB
  maxTotalUncompressedBytes: 300 * 1024 * 1024, // 300 MB
  maxCompressionRatio: 200,
} as const;

export const INPUT_SECURITY_LIMITS = {
  maxSingleInputBytes: 100 * 1024 * 1024, // 100 MB
  maxBatchFiles: 1000,
  maxTotalBatchBytes: 500 * 1024 * 1024, // 500 MB
  maxEmailMimeDepth: 10,
  maxEmailMimeParts: 200,
} as const;

export interface ZipEntryInspection {
  path: string;
  compressedSize: number;
  uncompressedSize: number;
}

export function safeDecodeUriComponent(input: string): string {
  try {
    return decodeURIComponent(input);
  } catch {
    return input;
  }
}

export function isSafeArchivePath(entryPath: string): boolean {
  if (!entryPath || entryPath.includes('\0')) return false;
  if (entryPath.startsWith('/') || entryPath.startsWith('\\') || /^[a-zA-Z]:/.test(entryPath)) {
    return false;
  }
  const segments = entryPath.split(/[/\\]+/);
  return !segments.some((seg) => seg === '..');
}

/**
 * Resolves a relative reference inside a ZIP archive (e.g. EPUB OPF/XHTML or OOXML .rels).
 * Returns null if the reference attempts to escape the archive root via `..` or contains invalid chars.
 */
export function resolveSafeZipPath(baseFile: string, href: string): string | null {
  if (!href || href.includes('\0')) return null;
  const cleanHref = href.split('#')[0].split('?')[0].replace(/\\/g, '/').trim();
  if (!cleanHref) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(cleanHref)) return null;

  const isRootRelative = cleanHref.startsWith('/');
  const dirParts = isRootRelative
    ? []
    : baseFile
        .replace(/\\/g, '/')
        .split('/')
        .slice(0, -1)
        .filter((p) => p.length > 0 && p !== '.');

  for (const rawPart of cleanHref.split('/')) {
    const part = safeDecodeUriComponent(rawPart).trim();
    if (!part || part === '.') continue;
    if (part === '..') {
      if (dirParts.length === 0) {
        return null;
      }
      dirParts.pop();
    } else {
      dirParts.push(part);
    }
  }

  const resolved = dirParts.join('/');
  return isSafeArchivePath(resolved) ? resolved : null;
}

export function validateZipEntriesSecurity(entries: ZipEntryInspection[]): void {
  if (entries.length > ZIP_SECURITY_LIMITS.maxEntries) {
    throw new Error(
      `Archivo ZIP rechazado por seguridad: contiene ${entries.length} elementos (máximo ${ZIP_SECURITY_LIMITS.maxEntries}).`
    );
  }

  let totalBytes = 0;

  for (const entry of entries) {
    if (!isSafeArchivePath(entry.path)) {
      throw new Error(
        `Archivo ZIP rechazado por seguridad: ruta no permitida («${entry.path}»).`
      );
    }

    if (entry.uncompressedSize > ZIP_SECURITY_LIMITS.maxSingleFileBytes) {
      throw new Error(
        `Archivo ZIP rechazado por seguridad: «${entry.path}» supera el límite de 100 MB descomprimido.`
      );
    }

    if (entry.uncompressedSize > 2 * 1024 * 1024) {
      const comp = Math.max(1, entry.compressedSize);
      const ratio = entry.uncompressedSize / comp;
      if (ratio > ZIP_SECURITY_LIMITS.maxCompressionRatio) {
        throw new Error(
          `Archivo ZIP rechazado por seguridad: posible Zip Bomb detectado en «${entry.path}» (ratio ${Math.round(ratio)}:1).`
        );
      }
    }

    totalBytes += entry.uncompressedSize;
    if (totalBytes > ZIP_SECURITY_LIMITS.maxTotalUncompressedBytes) {
      throw new Error(
        'Archivo ZIP rechazado por seguridad: el tamaño total descomprimido supera el límite de 300 MB.'
      );
    }
  }
}

export interface SafeZipArchive {
  zip: JSZip;
  readBytes: (entryPath: string) => Promise<Uint8Array | null>;
  readBytesFromFile: (file: JSZip.JSZipObject, entryPath?: string) => Promise<Uint8Array>;
}

/**
 * Loads a ZIP-based container (.zip, .docx, .odt, .pptx, .epub, .xlsx, .ods),
 * validates directory metadata against Zip Bombs and path traversal, and enforces
 * actual decompressed byte budgets when extracting entries.
 */
export async function loadSafeZipArchive(
  buffer: ArrayBuffer,
  label = 'ZIP'
): Promise<SafeZipArchive> {
  if (buffer.byteLength > INPUT_SECURITY_LIMITS.maxSingleInputBytes) {
    throw new Error(
      `Archivo ${label} rechazado: supera el límite máximo permitido de 100 MB.`
    );
  }

  const JSZipMod = await import('jszip');
  const JSZipCtor = JSZipMod.default ?? JSZipMod;
  const zip = await JSZipCtor.loadAsync(buffer.slice(0), {
    decodeFileName: decodeZipFilename,
  });

  const inspections: ZipEntryInspection[] = [];
  for (const [entryPath, file] of Object.entries(zip.files)) {
    if (file.dir) continue;
    if (entryPath.startsWith('__MACOSX/') || entryPath.split('/').pop()?.startsWith('._')) {
      continue;
    }
    const internal = file as unknown as {
      unsafeOriginalName?: string;
      _data?: { compressedSize?: number; uncompressedSize?: number };
    };
    const pathToInspect = (internal.unsafeOriginalName || entryPath).normalize('NFC');
    inspections.push({
      path: pathToInspect,
      compressedSize: internal._data?.compressedSize ?? 0,
      uncompressedSize: internal._data?.uncompressedSize ?? 0,
    });
  }

  validateZipEntriesSecurity(inspections);

  let extractedTotal = 0;

  const readBytesFromFile = async (
    file: JSZip.JSZipObject,
    entryPath = file.name
  ): Promise<Uint8Array> => {
    const data = await file.async('uint8array');
    if (data.byteLength > ZIP_SECURITY_LIMITS.maxSingleFileBytes) {
      throw new Error(
        `Archivo ${label} rechazado por seguridad: «${entryPath}» supera el límite real de 100 MB descomprimido.`
      );
    }
    extractedTotal += data.byteLength;
    if (extractedTotal > ZIP_SECURITY_LIMITS.maxTotalUncompressedBytes) {
      throw new Error(
        `Archivo ${label} rechazado por seguridad: los datos extraídos superan el límite total de 300 MB.`
      );
    }
    return data;
  };

  const readBytes = async (entryPath: string): Promise<Uint8Array | null> => {
    if (!isSafeArchivePath(entryPath)) return null;
    const file = zip.file(entryPath);
    if (!file || file.dir) return null;
    return readBytesFromFile(file, entryPath);
  };

  return { zip, readBytes, readBytesFromFile };
}

const SAFE_EXTERNAL_SCHEMES = new Set(['http:', 'https:', 'mailto:', 'tel:']);
const SAFE_DATA_IMAGE_PATTERN = /^data:image\/(?:png|jpeg|jpg|gif|webp|bmp);base64,[a-z0-9+/=\s]+$/i;
const DANGEROUS_URI_PATTERN = /^(?:javascript|vbscript|file|filesystem):/i;

function decodeHtmlEntitiesAndPercents(raw: string): string {
  let current = raw;
  for (let pass = 0; pass < 3; pass++) {
    const decodedEntities = current
      .replace(/&#x([0-9a-f]+);?/gi, (_m, hex: string) => {
        const cp = parseInt(hex, 16);
        return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
      })
      .replace(/&#([0-9]+);?/g, (_m, dec: string) => {
        const cp = parseInt(dec, 10);
        return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
      })
      .replace(/&colon;/gi, ':');

    const decodedPct = safeDecodeUriComponent(decodedEntities);
    if (decodedPct === current) break;
    current = decodedPct;
  }
  return current;
}

export function isSafeMarkdownUri(rawUri: string): boolean {
  const expanded = decodeHtmlEntitiesAndPercents(rawUri);
  const cleaned = expanded.replace(/[\u0000-\u001F\u007F\s]+/g, '').trim();
  if (!cleaned) return true;

  if (DANGEROUS_URI_PATTERN.test(cleaned)) {
    return false;
  }

  if (/^data:/i.test(cleaned)) {
    return SAFE_DATA_IMAGE_PATTERN.test(cleaned);
  }

  // Check if URI carries an explicit scheme before any /, ?, or #
  const schemeMatch = cleaned.match(/^([a-zA-Z][a-zA-Z0-9+.-]*:)/);
  if (schemeMatch) {
    return SAFE_EXTERNAL_SCHEMES.has(schemeMatch[1].toLowerCase());
  }

  return true;
}

export function sanitizeMarkdownUrls(markdown: string): string {
  const segments = splitByCodeFences(markdown);
  return segments
    .map((seg) => {
      if (seg.isCode) return seg.content;
      let out = seg.content;

      // 1. Inline links and images: [label](url "title") or [label](<url>)
      out = out.replace(
        /(!?\[[^\]]*\])\((<[^>\r\n]+>|(?:[^()\s]|\([^()\s]*\))+)(\s+"[^"]*")?\)/g,
        (full, label: string, rawUrl: string, title = '') => {
          const url =
            rawUrl.startsWith('<') && rawUrl.endsWith('>') ? rawUrl.slice(1, -1) : rawUrl;
          if (!isSafeMarkdownUri(url)) {
            return `${label}(#enlace-bloqueado${title})`;
          }
          return full;
        }
      );

      // 2. Reference-style link definitions: [id]: javascript:...
      out = out.replace(
        /^(\s*\[[^\]]+\]:\s*)(<?\S+>?)(.*)$/gm,
        (full, prefix: string, rawUrl: string, rest: string) => {
          const url =
            rawUrl.startsWith('<') && rawUrl.endsWith('>') ? rawUrl.slice(1, -1) : rawUrl;
          if (!isSafeMarkdownUri(url)) {
            return `${prefix}#enlace-bloqueado${rest}`;
          }
          return full;
        }
      );

      // 3. Markdown autolinks: <javascript:...> or <data:text/html,...>
      out = out.replace(/<([a-zA-Z][a-zA-Z0-9+.-]*:[^>\s]+)>/g, (full, url: string) => {
        if (!isSafeMarkdownUri(url)) {
          return '[enlace-bloqueado](#enlace-bloqueado)';
        }
        return full;
      });

      return out;
    })
    .join('');
}

const ALLOWED_IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp']);

export function sanitizeRasterImageExtension(rawExtOrMime: string): string | null {
  const lower = rawExtOrMime.toLowerCase().trim();
  if (lower.includes('jpeg') || lower === 'jpg') return 'jpg';
  if (lower.includes('png')) return 'png';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('gif')) return 'gif';
  if (lower.includes('bmp')) return 'bmp';
  return ALLOWED_IMAGE_EXTENSIONS.has(lower) ? lower : null;
}

export function sanitizeRasterImageMime(ext: string): string {
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'bmp') return 'image/bmp';
  return 'image/png';
}
