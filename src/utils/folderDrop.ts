import type { AppLocale } from '../i18n';

export interface RawQueuedFile {
  name: string;
  relativePath: string;
  size: number;
  buffer?: ArrayBuffer;
  readBuffer?: () => Promise<ArrayBuffer>;
  preValidationError?: string;
}

export const MAX_SINGLE_FILE_BYTES = 100 * 1024 * 1024; // 100 MB
export const MAX_BATCH_FILE_COUNT = 1000;
export const MAX_FOLDER_DEPTH = 32;

const IGNORED_SYSTEM_FILES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini']);

const UNSUPPORTED_BINARY_EXTENSIONS = new Set([
  'exe', 'dll', 'so', 'dylib', 'sys', 'msi', 'iso', 'img', 'dmg',
  'mp4', 'mov', 'avi', 'mkv', 'webm', 'wmv', 'mp3', 'wav', 'flac', 'ogg', 'm4a',
  '7z', 'rar', 'tar', 'gz', 'bz2', 'xz',
  'wasm', 'node', 'pdb', 'obj', 'o', 'a', 'lib', 'class', 'jar', 'pyc',
  'sqlite', 'sqlite3', 'db',
]);

export function shouldSkipSystemFile(filename: string): boolean {
  const lower = filename.trim().toLowerCase();
  if (!lower) return true;
  if (IGNORED_SYSTEM_FILES.has(lower)) return true;
  if (lower.startsWith('._')) return true;
  return false;
}

export function shouldSkipUnsupportedBinary(filename: string): boolean {
  const lower = filename.trim().toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot <= 0) return false;
  const ext = lower.slice(dot + 1);
  return UNSUPPORTED_BINARY_EXTENSIONS.has(ext);
}

export function normalizeDroppedRelativePath(fullPathOrName: string): string {
  const cleanedSegments = fullPathOrName
    .normalize('NFC')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..');

  return cleanedSegments.join('/') || 'documento';
}

export function getDisplayFolderPath(name: string, relativePath?: string): string | null {
  if (!relativePath) return null;
  const normalizedRel = normalizeDroppedRelativePath(relativePath);
  const parts = normalizedRel.split('/');
  if (parts.length <= 1) return null;
  const last = parts[parts.length - 1];
  if (last === name.normalize('NFC') || parts.length > 1) {
    return parts.slice(0, -1).join('/');
  }
  return null;
}

interface FileSystemEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath: string;
}

interface FileSystemFileEntryLike extends FileSystemEntryLike {
  file(success: (file: File) => void, error?: (err: unknown) => void): void;
}

interface FileSystemDirectoryReaderLike {
  readEntries(
    success: (entries: FileSystemEntryLike[]) => void,
    error?: (err: unknown) => void
  ): void;
}

interface FileSystemDirectoryEntryLike extends FileSystemEntryLike {
  createReader(): FileSystemDirectoryReaderLike;
}

function readAllDirectoryEntries(
  reader: FileSystemDirectoryReaderLike
): Promise<FileSystemEntryLike[]> {
  return new Promise((resolve, reject) => {
    const collected: FileSystemEntryLike[] = [];
    const readNextBatch = () => {
      reader.readEntries(
        (batch) => {
          if (batch.length === 0) {
            resolve(collected);
          } else {
            collected.push(...batch);
            readNextBatch();
          }
        },
        (err) => reject(err)
      );
    };
    readNextBatch();
  });
}

function readFileEntry(entry: FileSystemFileEntryLike): Promise<File> {
  return new Promise((resolve, reject) => {
    entry.file(resolve, reject);
  });
}

function buildLazyQueuedFile(
  file: File,
  relativePath: string,
  locale: AppLocale = 'es'
): RawQueuedFile {
  if (file.size > MAX_SINGLE_FILE_BYTES) {
    return {
      name: file.name.normalize('NFC'),
      relativePath,
      size: file.size,
      preValidationError:
        locale === 'en'
          ? 'File rejected for security: exceeds the 100 MB maximum limit.'
          : 'Archivo rechazado por seguridad: supera el límite máximo permitido de 100 MB.',
    };
  }

  return {
    name: file.name.normalize('NFC'),
    relativePath,
    size: file.size,
    readBuffer: () => file.arrayBuffer(),
  };
}

async function collectEntryFiles(
  entry: FileSystemEntryLike,
  out: RawQueuedFile[],
  depth = 0,
  locale: AppLocale = 'es'
): Promise<void> {
  if (out.length >= MAX_BATCH_FILE_COUNT || depth > MAX_FOLDER_DEPTH) return;

  if (entry.isFile) {
    if (shouldSkipSystemFile(entry.name) || shouldSkipUnsupportedBinary(entry.name)) return;
    const file = await readFileEntry(entry as FileSystemFileEntryLike);
    const rel = normalizeDroppedRelativePath(entry.fullPath || file.name);
    out.push(buildLazyQueuedFile(file, rel, locale));
    return;
  }

  if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntryLike).createReader();
    const children = await readAllDirectoryEntries(reader);
    children.sort((a, b) => a.name.localeCompare(b.name, locale));
    for (const child of children) {
      if (out.length >= MAX_BATCH_FILE_COUNT) break;
      await collectEntryFiles(child, out, depth + 1, locale);
    }
  }
}

export async function extractDroppedFilesRecursively(
  dataTransfer: DataTransfer,
  locale: AppLocale = 'es'
): Promise<RawQueuedFile[]> {
  // Capture FileSystemEntry handles synchronously before any await clears DataTransferItemList
  const entries: FileSystemEntryLike[] = [];
  if (dataTransfer.items && dataTransfer.items.length > 0) {
    for (let i = 0; i < dataTransfer.items.length; i++) {
      const item = dataTransfer.items[i] as DataTransferItem & {
        webkitGetAsEntry?: () => FileSystemEntryLike | null;
      };
      if (typeof item.webkitGetAsEntry === 'function') {
        const entry = item.webkitGetAsEntry();
        if (entry) entries.push(entry);
      }
    }
  }

  if (entries.length > 0) {
    const collected: RawQueuedFile[] = [];
    for (const entry of entries) {
      if (collected.length >= MAX_BATCH_FILE_COUNT) break;
      await collectEntryFiles(entry, collected, 0, locale);
    }
    if (collected.length > 0) {
      return collected;
    }
  }

  const files = Array.from(dataTransfer.files || []);
  const fallback: RawQueuedFile[] = [];
  for (const file of files) {
    if (fallback.length >= MAX_BATCH_FILE_COUNT) break;
    if (shouldSkipSystemFile(file.name) || shouldSkipUnsupportedBinary(file.name)) continue;
    const relRaw =
      (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    fallback.push(buildLazyQueuedFile(file, normalizeDroppedRelativePath(relRaw), locale));
  }
  return fallback;
}
