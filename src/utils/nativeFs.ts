import { basename, join } from '@tauri-apps/api/path';
import { open, save } from '@tauri-apps/plugin-dialog';
import { mkdir, readDir, readFile, stat, writeFile } from '@tauri-apps/plugin-fs';
import { getTranslations, type AppLocale } from '../i18n';
import type { ConversionItem } from '../types/converter';
import {
  MAX_BATCH_FILE_COUNT,
  MAX_FOLDER_DEPTH,
  MAX_SINGLE_FILE_BYTES,
  normalizeDroppedRelativePath,
  shouldSkipSystemFile,
  shouldSkipUnsupportedBinary,
  type RawQueuedFile,
} from './folderDrop';
import {
  buildTargetMarkdownSegments,
  sanitizePathSegment,
  type SaveFolderResult,
} from './folderSaver';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function toExactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function getFolderName(folderPath: string): Promise<string> {
  try {
    const name = await basename(folderPath);
    if (name && name.trim().length > 0) return name.normalize('NFC');
  } catch {
    // Fallback string parsing if path API is unavailable
  }
  const parts = folderPath.replace(/[\\/]+$/, '').split(/[\\/]+/).filter(Boolean);
  return (parts[parts.length - 1] || 'Carpeta').normalize('NFC');
}

async function walkTauriDirectory(
  dirPath: string,
  relPrefix: string,
  out: RawQueuedFile[],
  locale: AppLocale = 'es',
  depth = 0
): Promise<void> {
  if (out.length >= MAX_BATCH_FILE_COUNT || depth > MAX_FOLDER_DEPTH) return;
  const t = getTranslations(locale);

  const entries = await readDir(dirPath);
  entries.sort((a, b) => a.name.localeCompare(b.name, locale));

  for (const entry of entries) {
    if (out.length >= MAX_BATCH_FILE_COUNT) break;
    if (!entry.name || entry.isSymlink) continue;
    const childPath = await join(dirPath, entry.name);
    const childRel = `${relPrefix}/${entry.name.normalize('NFC')}`;

    if (entry.isDirectory) {
      await walkTauriDirectory(childPath, childRel, out, locale, depth + 1);
    } else if (entry.isFile) {
      if (shouldSkipSystemFile(entry.name) || shouldSkipUnsupportedBinary(entry.name)) continue;
      let fileSize = 0;
      try {
        const info = await stat(childPath);
        fileSize = info.size ?? 0;
      } catch {
        fileSize = 0;
      }

      if (fileSize > MAX_SINGLE_FILE_BYTES) {
        out.push({
          name: entry.name.normalize('NFC'),
          relativePath: normalizeDroppedRelativePath(childRel),
          size: fileSize,
          preValidationError: t.feedback.fileTooLarge,
        });
        continue;
      }

      out.push({
        name: entry.name.normalize('NFC'),
        relativePath: normalizeDroppedRelativePath(childRel),
        size: fileSize,
        readBuffer: async () => toExactArrayBuffer(await readFile(childPath)),
      });
    }
  }
}

export async function pickAndReadFolderTauri(
  locale: AppLocale = 'es'
): Promise<RawQueuedFile[] | null> {
  const t = getTranslations(locale);
  const selected = await open({
    title: t.feedback.tauriSelectFoldersTitle,
    directory: true,
    multiple: true,
    recursive: true,
  });

  if (!selected) return null;
  const folderPaths = Array.isArray(selected) ? selected : [selected];
  if (folderPaths.length === 0) return null;

  const collected: RawQueuedFile[] = [];
  for (const folderPath of folderPaths) {
    if (collected.length >= MAX_BATCH_FILE_COUNT) break;
    const rootName = await getFolderName(folderPath);
    await walkTauriDirectory(folderPath, rootName, collected, locale, 0);
  }
  return collected;
}

export async function pickAndSaveFolderTauri(
  items: ConversionItem[],
  includeUtf8Bom = true,
  filenamePrefix = '',
  locale: AppLocale = 'es'
): Promise<SaveFolderResult> {
  const t = getTranslations(locale);
  try {
    const selectedDest = await open({
      title: t.feedback.tauriSelectDestTitle,
      directory: true,
      multiple: false,
      recursive: true,
    });

    if (!selectedDest) {
      return {
        ok: false,
        reason: 'cancelled',
        message: t.feedback.folderCancelled,
      };
    }

    const destRoot = Array.isArray(selectedDest) ? selectedDest[0] : selectedDest;
    if (!destRoot) {
      return {
        ok: false,
        reason: 'cancelled',
        message: t.feedback.folderCancelled,
      };
    }

    const encoder = new TextEncoder();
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

      const targetDirPath = dirs.length > 0 ? await join(destRoot, ...dirs) : destRoot;
      if (dirs.length > 0) {
        await mkdir(targetDirPath, { recursive: true });
      }

      const targetFilePath = await join(targetDirPath, fileName);
      const content = (item.editedMarkdown || item.markdown).normalize('NFC');
      const payload = includeUtf8Bom ? `\uFEFF${content}` : content;
      await writeFile(targetFilePath, encoder.encode(payload));

      writtenPaths.push(segments.join('/'));
      savedCount++;

      if (item.assets && item.assets.length > 0) {
        for (const asset of item.assets) {
          const assetSegments = asset.path
            .split('/')
            .filter(Boolean)
            .map(sanitizePathSegment);
          if (assetSegments.length === 0) continue;

          const assetKey = [...dirs, ...assetSegments].join('/').toLowerCase();
          if (usedPaths.has(assetKey)) continue;
          usedPaths.add(assetKey);

          const assetSubDirs = assetSegments.slice(0, -1);
          const assetFileName = assetSegments[assetSegments.length - 1];
          const assetParentDir =
            assetSubDirs.length > 0
              ? await join(targetDirPath, ...assetSubDirs)
              : targetDirPath;
          if (assetSubDirs.length > 0) {
            await mkdir(assetParentDir, { recursive: true });
          }
          const assetFilePath = await join(assetParentDir, assetFileName);
          await writeFile(assetFilePath, asset.data);
          writtenPaths.push([...dirs, ...assetSegments].join('/'));
        }
      }
    }

    return {
      ok: true,
      folderName: await getFolderName(destRoot),
      savedCount,
      skippedCount,
      writtenPaths,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : t.feedback.folderSaveError;
    return {
      ok: false,
      reason: 'error',
      message,
    };
  }
}

export async function saveBytesWithTauriDialog(
  defaultFilename: string,
  bytes: Uint8Array,
  filterName: string,
  extensions: string[]
): Promise<boolean> {
  const targetPath = await save({
    defaultPath: defaultFilename,
    filters: [{ name: filterName, extensions }],
  });
  if (!targetPath) return false;
  await writeFile(targetPath, bytes);
  return true;
}
