import { getTranslations, type AppLocale } from '../i18n';
import type { ConversionItem } from '../types/converter';
import { isTauriRuntime, pickAndSaveFolderTauri } from './nativeFs';

export interface WritableStreamLike {
  write(data: string | Uint8Array): Promise<void>;
  close(): Promise<void>;
}

export interface FileHandleLike {
  createWritable(): Promise<WritableStreamLike>;
}

export interface DirectoryHandleLike {
  name?: string;
  getDirectoryHandle(
    name: string,
    options?: { create?: boolean }
  ): Promise<DirectoryHandleLike>;
  getFileHandle(
    name: string,
    options?: { create?: boolean }
  ): Promise<FileHandleLike>;
}

export interface SaveFolderSummary {
  ok: true;
  folderName: string;
  savedCount: number;
  skippedCount: number;
  writtenPaths: string[];
}

export interface SaveFolderFailure {
  ok: false;
  reason: 'unsupported' | 'iframe-blocked' | 'cancelled' | 'error';
  message: string;
}

export type SaveFolderResult = SaveFolderSummary | SaveFolderFailure;

interface WindowWithDirectoryPicker extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?: 'desktop' | 'documents' | 'downloads';
  }) => Promise<DirectoryHandleLike>;
}

export function sanitizePathSegment(segment: string): string {
  const cleaned = segment
    .normalize('NFC')
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
    .replace(/[. ]+$/g, '')
    .trim();

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return 'documento';
  }
  return cleaned;
}

export function buildTargetMarkdownSegments(
  item: Pick<ConversionItem, 'name' | 'relativePath'>,
  usedPaths: Set<string>,
  filenamePrefix = ''
): string[] {
  const rawPath = (item.relativePath || item.name || 'documento').normalize('NFC');
  const rawSegments = rawPath
    .split(/[/\\]+/)
    .map((seg) => seg.trim())
    .filter((seg) => seg.length > 0 && seg !== '.' && seg !== '..');

  const dirSegments = rawSegments.slice(0, -1).map(sanitizePathSegment);
  const rawFile = rawSegments[rawSegments.length - 1] || item.name || 'documento';
  const cleanPrefix = filenamePrefix.trim() ? sanitizePathSegment(filenamePrefix.trim()) : '';
  const baseFile = sanitizePathSegment(rawFile.replace(/\.[^.]+$/, '') || rawFile);
  let fileName = `${cleanPrefix}${baseFile}.md`;

  const makeKey = (dirs: string[], name: string) =>
    [...dirs, name].join('/').toLowerCase();

  let counter = 2;
  while (usedPaths.has(makeKey(dirSegments, fileName))) {
    fileName = `${cleanPrefix}${baseFile}-${counter}.md`;
    counter++;
  }
  usedPaths.add(makeKey(dirSegments, fileName));

  return [...dirSegments, fileName];
}

export async function saveItemsToDirectory(
  rootDir: DirectoryHandleLike,
  items: Pick<
    ConversionItem,
    'name' | 'relativePath' | 'status' | 'markdown' | 'editedMarkdown' | 'assets'
  >[],
  includeUtf8Bom = true,
  filenamePrefix = ''
): Promise<{
  savedCount: number;
  skippedCount: number;
  writtenPaths: string[];
}> {
  const usedPaths = new Set<string>();
  const writtenPaths: string[] = [];
  let savedCount = 0;
  let skippedCount = 0;

  for (const item of items) {
    if (item.status !== 'done') {
      skippedCount++;
      continue;
    }

    const segments = buildTargetMarkdownSegments(item, usedPaths, filenamePrefix);
    const dirs = segments.slice(0, -1);
    const fileName = segments[segments.length - 1];

    let targetDir = rootDir;
    for (const dirName of dirs) {
      targetDir = await targetDir.getDirectoryHandle(dirName, { create: true });
    }

    const fileHandle = await targetDir.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    try {
      const content = (item.editedMarkdown || item.markdown).normalize('NFC');
      const payload = includeUtf8Bom ? `\uFEFF${content}` : content;
      await writable.write(payload);
    } finally {
      await writable.close();
    }

    writtenPaths.push(segments.join('/'));
    savedCount++;

    if (item.assets && item.assets.length > 0) {
      for (const asset of item.assets) {
        const assetSegments = asset.path.split('/').filter(Boolean).map(sanitizePathSegment);
        if (assetSegments.length === 0) continue;
        const assetKey = [...dirs, ...assetSegments].join('/').toLowerCase();
        if (usedPaths.has(assetKey)) continue;
        usedPaths.add(assetKey);

        let assetDir = targetDir;
        for (const sub of assetSegments.slice(0, -1)) {
          assetDir = await assetDir.getDirectoryHandle(sub, { create: true });
        }
        const assetFile = await assetDir.getFileHandle(
          assetSegments[assetSegments.length - 1],
          { create: true }
        );
        const assetWritable = await assetFile.createWritable();
        try {
          await assetWritable.write(asset.data);
        } finally {
          await assetWritable.close();
        }
        writtenPaths.push([...dirs, ...assetSegments].join('/'));
      }
    }
  }

  return { savedCount, skippedCount, writtenPaths };
}

export function isDirectoryPickerSupported(): boolean {
  if (isTauriRuntime()) return true;
  if (typeof window === 'undefined') return false;
  return typeof (window as WindowWithDirectoryPicker).showDirectoryPicker === 'function';
}

export async function pickAndSaveFolder(
  items: ConversionItem[],
  includeUtf8Bom = true,
  filenamePrefix = '',
  locale: AppLocale = 'es'
): Promise<SaveFolderResult> {
  if (isTauriRuntime()) {
    return pickAndSaveFolderTauri(items, includeUtf8Bom, filenamePrefix, locale);
  }

  const t = getTranslations(locale);

  if (!isDirectoryPickerSupported()) {
    return {
      ok: false,
      reason: 'unsupported',
      message: t.feedback.folderUnsupported,
    };
  }

  const picker = (window as WindowWithDirectoryPicker).showDirectoryPicker!;

  try {
    const dirHandle = await picker({
      id: 'crisolmd-export',
      mode: 'readwrite',
      startIn: 'documents',
    });

    const summary = await saveItemsToDirectory(dirHandle, items, includeUtf8Bom, filenamePrefix);
    return {
      ok: true,
      folderName: dirHandle.name || t.feedback.selectedFolderFallback,
      savedCount: summary.savedCount,
      skippedCount: summary.skippedCount,
      writtenPaths: summary.writtenPaths,
    };
  } catch (err) {
    if (err instanceof DOMException) {
      if (err.name === 'AbortError') {
        return {
          ok: false,
          reason: 'cancelled',
          message: t.feedback.folderCancelled,
        };
      }
      if (err.name === 'SecurityError') {
        return {
          ok: false,
          reason: 'iframe-blocked',
          message: t.feedback.folderIframeBlocked,
        };
      }
    }

    const message = err instanceof Error ? err.message : t.feedback.folderSaveError;
    return {
      ok: false,
      reason: 'error',
      message,
    };
  }
}
