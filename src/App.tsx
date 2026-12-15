import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AboutModal } from './components/AboutModal';
import { FormatsView } from './components/FormatsView';
import { PasteModal } from './components/PasteModal';
import { QualitySettingsView } from './components/QualitySettingsView';
import {
  QueueSidebar,
  type BatchProgressState,
  type FolderSaveFeedback,
} from './components/QueueSidebar';
import { SplitWorkspace } from './components/SplitWorkspace';
import { TopBar } from './components/TopBar';
import {
  buildEmptyStats,
  createBatchMarkdownZip,
  extractZipEntries,
  getExtension,
} from './converters';
import { computeMarkdownStats } from './converters/postProcess';
import type { SampleFileSpec } from './converters/samples';
import { getBuiltinSamples } from './converters/samples';
import { useOnlineStatus } from './hooks/usePWAInstall';
import {
  getTranslations,
  loadSavedLocale,
  LOCALE_STORAGE_KEY,
  type AppLocale,
} from './i18n';
import {
  DEFAULT_CONVERSION_OPTIONS,
  type AppSection,
  type ConversionItem,
  type ConversionOptions,
  type ViewMode,
} from './types/converter';
import { APP_INFO } from './utils/appInfo';
import { triggerBlobDownload } from './utils/download';
import { terminateLocalOcrWorker } from './converters/ocrEngine';
import {
  extractDroppedFilesRecursively,
  MAX_BATCH_FILE_COUNT,
  MAX_SINGLE_FILE_BYTES,
  normalizeDroppedRelativePath,
  shouldSkipSystemFile,
  shouldSkipUnsupportedBinary,
  type RawQueuedFile,
} from './utils/folderDrop';
import { pickAndSaveFolder } from './utils/folderSaver';
import {
  isTauriRuntime,
  pickAndReadFolderTauri,
  saveBytesWithTauriDialog,
} from './utils/nativeFs';
import {
  clearAllSessionStorage,
  deleteSourceBuffer,
  loadSessionItems,
  loadSourceBuffer,
  persistSessionItems,
  saveSourceBuffer,
} from './utils/sessionStore';
import {
  cancelActiveWorkerJobs,
  convertDocumentWithWorker,
  WorkerJobError,
} from './workers/workerClient';

const OPTIONS_STORAGE_KEY = 'crisolmd:options:v2';
const LEGACY_OPTIONS_KEY = 'foliomd:options:v1';
const THEME_STORAGE_KEY = 'crisolmd:theme:v2';
const SCROLL_SYNC_KEY = 'crisolmd:scrollsync:v2';

function loadSavedOptions(initialLocale: AppLocale): ConversionOptions {
  try {
    const raw =
      localStorage.getItem(OPTIONS_STORAGE_KEY) || localStorage.getItem(LEGACY_OPTIONS_KEY);
    if (!raw) return { ...DEFAULT_CONVERSION_OPTIONS, uiLocale: initialLocale };
    return { ...DEFAULT_CONVERSION_OPTIONS, ...JSON.parse(raw), uiLocale: initialLocale };
  } catch {
    return { ...DEFAULT_CONVERSION_OPTIONS, uiLocale: initialLocale };
  }
}

export default function App() {
  const [locale, setLocale] = useState<AppLocale>(loadSavedLocale);
  const [section, setSection] = useState<AppSection>('workspace');
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [scrollSync, setScrollSync] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SCROLL_SYNC_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [options, setOptions] = useState<ConversionOptions>(() => loadSavedOptions(locale));
  const [items, setItems] = useState<ConversionItem[]>([]);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isPasteOpen, setIsPasteOpen] = useState(false);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [isLoadingSample, setIsLoadingSample] = useState<string | null>(null);
  const [isSavingFolder, setIsSavingFolder] = useState(false);
  const [folderFeedback, setFolderFeedback] = useState<FolderSaveFeedback | null>(null);
  const [batchProgress, setBatchProgress] = useState<BatchProgressState | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const isOnline = useOnlineStatus();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const batchCancelledRef = useRef(false);
  const batchAbortRef = useRef<AbortController | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const t = getTranslations(locale);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage failures
    }
  }, [isDark]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = getTranslations(locale).pageTitle;
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Ignore storage failures
    }
  }, [locale]);

  useEffect(() => {
    try {
      localStorage.setItem(SCROLL_SYNC_KEY, String(scrollSync));
    } catch {
      // Ignore storage failures
    }
  }, [scrollSync]);

  useEffect(() => {
    try {
      localStorage.setItem(OPTIONS_STORAGE_KEY, JSON.stringify(options));
    } catch {
      // Ignore storage failures
    }
  }, [options]);

  // Restore saved queue from IndexedDB on initial load
  useEffect(() => {
    let active = true;
    void loadSessionItems().then((saved) => {
      if (!active) return;
      if (saved.length > 0) {
        setItems(saved);
        setActiveId((prev) => prev ?? saved[0].id);
      }
      setSessionLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Persist queue snapshot whenever items change (after initial restore)
  useEffect(() => {
    if (!sessionLoaded) return;
    void persistSessionItems(items);
  }, [items, sessionLoaded]);

  const activeItem = items.find((item) => item.id === activeId) ?? null;

  const resolveBufferForItem = useCallback(async (item: ConversionItem): Promise<ArrayBuffer | null> => {
    if (item.buffer) return item.buffer;
    return loadSourceBuffer(item.id);
  }, []);

  const convertItemById = useCallback(
    async (
      id: string,
      name: string,
      buffer: ArrayBuffer,
      opts: ConversionOptions,
      onProgress?: (detail: string) => void,
      hasStoredBuffer = false,
      signal?: AbortSignal
    ) => {
      try {
        const res = await convertDocumentWithWorker(name, buffer, opts, onProgress, signal);
        setItems((prev) =>
          prev.map((it) =>
            it.id === id
              ? {
                  ...it,
                  status: 'done',
                  markdown: res.markdown,
                  editedMarkdown: res.markdown,
                  metadata: res.metadata,
                  stats: res.stats,
                  assets: res.assets,
                  warnings: res.warnings,
                  buffer: undefined,
                  hasStoredBuffer,
                  error: undefined,
                }
              : it
          )
        );
      } catch (err) {
        if (err instanceof WorkerJobError && err.kind === 'cancelled') {
          setItems((prev) =>
            prev.map((it) =>
              it.id === id
                ? {
                    ...it,
                    status: 'pending',
                    buffer: undefined,
                    hasStoredBuffer,
                  }
                : it
            )
          );
          return;
        }
        const tr = getTranslations(opts.uiLocale ?? localeRef.current);
        const message = err instanceof Error ? err.message : tr.feedback.processFailed;
        setItems((prev) =>
          prev.map((it) =>
            it.id === id
              ? {
                  ...it,
                  status: 'error',
                  error: message,
                  buffer: undefined,
                  hasStoredBuffer,
                }
              : it
          )
        );
      }
    },
    []
  );

  const enqueueRawFiles = useCallback(
    async (
      entries: Array<
        Pick<RawQueuedFile, 'name' | 'size' | 'buffer' | 'readBuffer' | 'preValidationError'> & {
          relativePath?: string;
          sampleId?: string;
        }
      >
    ) => {
      const tr = getTranslations(optionsRef.current.uiLocale ?? localeRef.current);
      const expanded: Array<{
        name: string;
        relativePath?: string;
        sampleId?: string;
        size: number;
        buffer?: ArrayBuffer;
        readBuffer?: () => Promise<ArrayBuffer>;
        preError?: string;
      }> = [];

      for (const entry of entries) {
        if (expanded.length >= MAX_BATCH_FILE_COUNT) break;

        if (entry.preValidationError) {
          expanded.push({
            name: entry.name,
            relativePath: entry.relativePath,
            sampleId: entry.sampleId,
            size: entry.size,
            preError: entry.preValidationError,
          });
          continue;
        }

        if (entry.size > MAX_SINGLE_FILE_BYTES) {
          expanded.push({
            name: entry.name,
            relativePath: entry.relativePath,
            sampleId: entry.sampleId,
            size: entry.size,
            preError: tr.feedback.fileTooLarge,
          });
          continue;
        }

        if (getExtension(entry.name) === 'zip') {
          try {
            const zipBuf =
              entry.buffer ?? (entry.readBuffer ? await entry.readBuffer() : undefined);
            if (!zipBuf) {
              throw new Error(tr.feedback.zipReadFailed);
            }
            const inner = await extractZipEntries(zipBuf);
            for (const innerEntry of inner) {
              if (expanded.length >= MAX_BATCH_FILE_COUNT) break;
              expanded.push(innerEntry);
            }
          } catch (err) {
            expanded.push({
              name: entry.name,
              relativePath: entry.relativePath,
              sampleId: entry.sampleId,
              size: entry.size,
              preError: err instanceof Error ? err.message : tr.feedback.zipUnpackFailed,
            });
          }
        } else {
          expanded.push(entry);
        }
      }

      if (expanded.length === 0) return;

      const newItems: ConversionItem[] = [];
      const workPairs: Array<{
        id: string;
        name: string;
        buffer?: ArrayBuffer;
        readBuffer?: () => Promise<ArrayBuffer>;
        preError?: string;
      }> = [];

      for (const entry of expanded) {
        const id = crypto.randomUUID();
        newItems.push({
          id,
          name: entry.name,
          relativePath: entry.relativePath,
          sampleId: entry.sampleId,
          size: entry.size,
          extension: getExtension(entry.name),
          hasStoredBuffer: false,
          status: entry.preError ? 'error' : 'pending',
          markdown: '',
          editedMarkdown: '',
          metadata: {
            sourceFile: entry.name,
            sourceFormat: getExtension(entry.name).toUpperCase(),
          },
          stats: buildEmptyStats(),
          error: entry.preError,
        });
        workPairs.push({
          id,
          name: entry.name,
          buffer: entry.buffer,
          readBuffer: entry.readBuffer,
          preError: entry.preError,
        });
      }

      setItems((prev) => [...prev, ...newItems]);
      setActiveId((prev) => prev ?? newItems[0].id);
      setSection('workspace');

      const toProcess = workPairs.filter((w) => !w.preError && (w.buffer || w.readBuffer));
      if (toProcess.length === 0) return;

      batchCancelledRef.current = false;
      batchAbortRef.current?.abort();
      const controller = new AbortController();
      batchAbortRef.current = controller;
      const opts = optionsRef.current;

      for (let i = 0; i < toProcess.length; i++) {
        const work = toProcess[i];
        if (batchCancelledRef.current || controller.signal.aborted) {
          setItems((prev) =>
            prev.map((it) =>
              toProcess.slice(i).some((rem) => rem.id === it.id) && it.status === 'converting'
                ? { ...it, status: 'pending' }
                : it
            )
          );
          break;
        }

        setItems((prev) =>
          prev.map((it) => (it.id === work.id ? { ...it, status: 'converting' } : it))
        );
        setBatchProgress({
          current: i + 1,
          total: toProcess.length,
          detail: work.name,
        });

        try {
          const buf = work.buffer ?? (work.readBuffer ? await work.readBuffer() : null);
          if (!buf) {
            throw new Error(tr.feedback.fileReadFailed);
          }
          if (batchCancelledRef.current || controller.signal.aborted) {
            setItems((prev) =>
              prev.map((it) => (it.id === work.id ? { ...it, status: 'pending' } : it))
            );
            break;
          }

          const stored = await saveSourceBuffer(work.id, buf);
          await convertItemById(
            work.id,
            work.name,
            buf,
            opts,
            (detail) => {
              setBatchProgress({
                current: i + 1,
                total: toProcess.length,
                detail: `${work.name} — ${detail}`,
              });
            },
            stored,
            controller.signal
          );
        } catch (err) {
          const message = err instanceof Error ? err.message : tr.feedback.fileReadFailed;
          setItems((prev) =>
            prev.map((it) =>
              it.id === work.id ? { ...it, status: 'error', error: message } : it
            )
          );
        }
      }
      if (batchAbortRef.current === controller) {
        batchAbortRef.current = null;
      }
      setBatchProgress(null);
    },
    [convertItemById]
  );

  const handleFileList = useCallback(
    async (fileList: FileList | File[] | null) => {
      if (!fileList || fileList.length === 0) return;
      const tr = getTranslations(optionsRef.current.uiLocale ?? localeRef.current);
      const queued: Array<{
        name: string;
        relativePath: string;
        size: number;
        readBuffer?: () => Promise<ArrayBuffer>;
        preValidationError?: string;
      }> = [];

      for (const f of Array.from(fileList)) {
        if (queued.length >= MAX_BATCH_FILE_COUNT) break;
        if (shouldSkipSystemFile(f.name)) continue;
        const rawRel =
          (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
        const isFolderSelection = rawRel.includes('/') || rawRel.includes('\\');
        if (isFolderSelection && shouldSkipUnsupportedBinary(f.name)) continue;

        const normalizedName = f.name.normalize('NFC');
        const normalizedRel = normalizeDroppedRelativePath(rawRel);

        if (f.size > MAX_SINGLE_FILE_BYTES) {
          queued.push({
            name: normalizedName,
            relativePath: normalizedRel,
            size: f.size,
            preValidationError: tr.feedback.fileTooLarge,
          });
        } else {
          queued.push({
            name: normalizedName,
            relativePath: normalizedRel,
            size: f.size,
            readBuffer: () => f.arrayBuffer(),
          });
        }
      }

      if (queued.length === 0) return;
      await enqueueRawFiles(queued);
    },
    [enqueueRawFiles]
  );

  const handleOpenFolderDialog = useCallback(async () => {
    if (isTauriRuntime()) {
      const folderEntries = await pickAndReadFolderTauri(localeRef.current);
      if (folderEntries && folderEntries.length > 0) {
        await enqueueRawFiles(folderEntries);
      }
      return;
    }
    folderInputRef.current?.click();
  }, [enqueueRawFiles]);

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const extracted = await extractDroppedFilesRecursively(e.dataTransfer, localeRef.current);
    if (extracted.length > 0) {
      await enqueueRawFiles(extracted);
    }
  };

  const handleLoadSample = async (sample: SampleFileSpec) => {
    setIsLoadingSample(sample.id);
    try {
      const buffer = await sample.createBuffer();
      await enqueueRawFiles([
        {
          name: sample.filename,
          sampleId: sample.id,
          size: buffer.byteLength,
          buffer,
        },
      ]);
    } finally {
      setIsLoadingSample(null);
    }
  };

  const handleLoadAllSamples = async () => {
    setIsLoadingSample('all');
    try {
      const activeSamples = getBuiltinSamples(localeRef.current);
      const loaded = await Promise.all(
        activeSamples.map(async (s) => {
          const buffer = await s.createBuffer();
          return {
            name: s.filename,
            sampleId: s.id,
            size: buffer.byteLength,
            buffer,
          };
        })
      );
      await enqueueRawFiles(loaded);
    } finally {
      setIsLoadingSample(null);
    }
  };

  const handlePasteSubmit = async (filename: string, content: string) => {
    const buffer = new TextEncoder().encode(content).buffer;
    await enqueueRawFiles([{ name: filename, size: buffer.byteLength, buffer }]);
  };

  const reconvertSingleItem = useCallback(
    async (item: ConversionItem, opts: ConversionOptions, signal?: AbortSignal) => {
      const tr = getTranslations(opts.uiLocale ?? localeRef.current);
      const buf = await resolveBufferForItem(item);
      if (!buf) {
        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? {
                  ...it,
                  status: 'error',
                  hasStoredBuffer: false,
                  error: tr.feedback.missingCacheReconvert,
                }
              : it
          )
        );
        return;
      }
      setItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, status: 'converting' } : it))
      );
      await convertItemById(item.id, item.name, buf, opts, undefined, true, signal);
    },
    [convertItemById, resolveBufferForItem]
  );

  const handleToggleOption = (key: keyof ConversionOptions) => {
    const nextOptions: ConversionOptions = {
      ...options,
      [key]: !options[key],
    };
    setOptions(nextOptions);
    if (activeItem) {
      void reconvertSingleItem(activeItem, nextOptions);
    }
  };

  const handleUpdateOption = <K extends keyof ConversionOptions>(
    key: K,
    value: ConversionOptions[K]
  ) => {
    const nextOptions: ConversionOptions = {
      ...options,
      [key]: value,
    };
    setOptions(nextOptions);
  };

  const handleReconvertAll = async () => {
    const list = itemsRef.current;
    if (list.length === 0) return;
    batchCancelledRef.current = false;
    batchAbortRef.current?.abort();
    const controller = new AbortController();
    batchAbortRef.current = controller;

    for (let i = 0; i < list.length; i++) {
      if (batchCancelledRef.current || controller.signal.aborted) break;
      const item = list[i];
      setBatchProgress({ current: i + 1, total: list.length, detail: item.name });
      await reconvertSingleItem(item, optionsRef.current, controller.signal);
    }
    if (batchAbortRef.current === controller) {
      batchAbortRef.current = null;
    }
    setBatchProgress(null);
  };

  const handleChangeLocale = async (nextLocale: AppLocale) => {
    if (nextLocale === localeRef.current) return;
    setLocale(nextLocale);
    setFolderFeedback(null);

    const nextOptions: ConversionOptions = {
      ...optionsRef.current,
      uiLocale: nextLocale,
    };
    optionsRef.current = nextOptions;
    setOptions(nextOptions);

    const list = itemsRef.current;
    if (list.length === 0) return;

    batchCancelledRef.current = false;
    batchAbortRef.current?.abort();
    cancelActiveWorkerJobs();
    const controller = new AbortController();
    batchAbortRef.current = controller;

    const localizedSamples = getBuiltinSamples(nextLocale);

    try {
      for (let i = 0; i < list.length; i++) {
        if (batchCancelledRef.current || controller.signal.aborted) break;
        const item = list[i];
        const sampleSpec = item.sampleId
          ? localizedSamples.find((s) => s.id === item.sampleId)
          : undefined;

        if (sampleSpec) {
          setBatchProgress({
            current: i + 1,
            total: list.length,
            detail: sampleSpec.filename,
          });
          const sampleBuf = await sampleSpec.createBuffer();
          if (batchCancelledRef.current || controller.signal.aborted) break;
          const stored = await saveSourceBuffer(item.id, sampleBuf);
          setItems((prev) =>
            prev.map((it) =>
              it.id === item.id
                ? {
                    ...it,
                    name: sampleSpec.filename,
                    size: sampleBuf.byteLength,
                    status: 'converting',
                    metadata: {
                      ...it.metadata,
                      sourceFile: sampleSpec.filename,
                      sourceFormat: getExtension(sampleSpec.filename).toUpperCase(),
                    },
                  }
                : it
            )
          );
          await convertItemById(
            item.id,
            sampleSpec.filename,
            sampleBuf,
            nextOptions,
            undefined,
            stored,
            controller.signal
          );
        } else {
          setBatchProgress({ current: i + 1, total: list.length, detail: item.name });
          await reconvertSingleItem(item, nextOptions, controller.signal);
        }
      }
    } finally {
      if (batchAbortRef.current === controller) {
        batchAbortRef.current = null;
      }
      setBatchProgress(null);
    }
  };

  const handleCancelBatch = () => {
    batchCancelledRef.current = true;
    batchAbortRef.current?.abort();
    batchAbortRef.current = null;
    cancelActiveWorkerJobs();
    void terminateLocalOcrWorker();
    setItems((prev) =>
      prev.map((it) => (it.status === 'converting' ? { ...it, status: 'pending' } : it))
    );
    setBatchProgress(null);
  };

  const handleUpdateMarkdown = (id: string, nextValue: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        return {
          ...it,
          editedMarkdown: nextValue,
          stats: computeMarkdownStats(nextValue, it.stats.durationMs),
        };
      })
    );
  };

  const handleRemoveItem = (id: string) => {
    void deleteSourceBuffer(id);
    setItems((prev) => {
      const next = prev.filter((it) => it.id !== id);
      if (activeId === id) {
        setActiveId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const handleClearAll = () => {
    batchCancelledRef.current = true;
    batchAbortRef.current?.abort();
    batchAbortRef.current = null;
    cancelActiveWorkerJobs();
    void terminateLocalOcrWorker();
    setBatchProgress(null);
    void clearAllSessionStorage();
    setItems([]);
    setActiveId(null);
    setFolderFeedback(null);
  };

  const handleCopyMarkdown = async () => {
    if (!activeItem) return;
    const text = activeItem.editedMarkdown || activeItem.markdown;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API fallback ignored if restricted
    }
  };

  const handleDownloadMarkdown = useCallback(async () => {
    if (!activeItem) return;
    const text = (activeItem.editedMarkdown || activeItem.markdown).normalize('NFC');
    const payload = options.utf8Bom ? `\uFEFF${text}` : text;
    const cleanPrefix = options.batchPrefix.trim().replace(/[<>:"/\\|?*]/g, '_');
    const mdName = cleanPrefix + activeItem.name.replace(/\.[^.]+$/, '') + '.md';

    if (isTauriRuntime()) {
      const bytes = new TextEncoder().encode(payload);
      const tr = getTranslations(localeRef.current);
      await saveBytesWithTauriDialog(mdName, bytes, tr.feedback.markdownDialogFilter, ['md']);
      return;
    }

    triggerBlobDownload(new Blob([payload], { type: 'text/markdown;charset=utf-8' }), mdName);
  }, [activeItem, options.batchPrefix, options.utf8Bom]);

  const handleDownloadBatchZip = useCallback(async () => {
    const tr = getTranslations(localeRef.current);
    const blob = await createBatchMarkdownZip(items, options.utf8Bom, options.batchPrefix);
    if (isTauriRuntime()) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      await saveBytesWithTauriDialog(tr.feedback.zipFilename, bytes, tr.feedback.zipDialogFilter, [
        'zip',
      ]);
      return;
    }
    triggerBlobDownload(blob, tr.feedback.zipFilename);
  }, [items, options.batchPrefix, options.utf8Bom]);

  const handleSaveToFolder = async () => {
    setIsSavingFolder(true);
    setFolderFeedback(null);
    const tr = getTranslations(localeRef.current);
    try {
      const result = await pickAndSaveFolder(
        items,
        options.utf8Bom,
        options.batchPrefix,
        localeRef.current
      );
      if (result.ok) {
        setFolderFeedback({
          type: 'success',
          text: tr.feedback.savedFilesSuccess(result.savedCount, result.folderName),
        });
      } else if (result.reason === 'cancelled') {
        setFolderFeedback(null);
      } else if (result.reason === 'iframe-blocked' || result.reason === 'unsupported') {
        setFolderFeedback({
          type: 'info',
          text: result.message,
          suggestZip: true,
        });
      } else {
        setFolderFeedback({
          type: 'error',
          text: result.message,
        });
      }
    } finally {
      setIsSavingFolder(false);
    }
  };

  // Global clipboard paste (Ctrl+V) outside editable controls
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isPasteOpen || isAboutOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const dt = e.clipboardData;
      if (!dt) return;

      if (dt.files && dt.files.length > 0) {
        e.preventDefault();
        void handleFileList(Array.from(dt.files));
        return;
      }

      const prefix = getTranslations(localeRef.current).feedback.clipboardPrefix;
      const html = dt.getData('text/html');
      const plain = dt.getData('text/plain');
      if (html && html.trim().length > 0) {
        e.preventDefault();
        const ts = new Date().toISOString().slice(11, 19).replace(/:/g, '');
        void handlePasteSubmit(`${prefix}-${ts}.html`, html);
      } else if (plain && plain.trim().length > 0) {
        e.preventDefault();
        const ts = new Date().toISOString().slice(11, 19).replace(/:/g, '');
        const trimmed = plain.trim();
        const looksLikeJson = trimmed.startsWith('{') || trimmed.startsWith('[');
        const looksLikeNotebook = looksLikeJson && trimmed.includes('"cells"');
        const ext = looksLikeNotebook ? 'ipynb' : looksLikeJson ? 'json' : 'txt';
        void handlePasteSubmit(`${prefix}-${ts}.${ext}`, plain);
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFileList, isAboutOpen, isPasteOpen]);

  // Global keyboard shortcuts (Ctrl+O, Ctrl+S, Ctrl+Shift+S, Ctrl+1/2/3, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isAboutOpen) setIsAboutOpen(false);
        if (isPasteOpen) setIsPasteOpen(false);
        return;
      }

      if (!(e.ctrlKey || e.metaKey)) return;
      const lower = e.key.toLowerCase();

      if (lower === 'o') {
        e.preventDefault();
        fileInputRef.current?.click();
      } else if (lower === 's' && e.shiftKey) {
        if (items.some((it) => it.status === 'done')) {
          e.preventDefault();
          void handleDownloadBatchZip();
        }
      } else if (lower === 's' && !e.shiftKey) {
        if (activeItem?.status === 'done') {
          e.preventDefault();
          void handleDownloadMarkdown();
        }
      } else if (e.key === '1') {
        e.preventDefault();
        setSection('workspace');
        setViewMode('split');
      } else if (e.key === '2') {
        e.preventDefault();
        setSection('workspace');
        setViewMode('editor');
      } else if (e.key === '3') {
        e.preventDefault();
        setSection('workspace');
        setViewMode('preview');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeItem, handleDownloadBatchZip, handleDownloadMarkdown, isAboutOpen, isPasteOpen, items]);

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900 lg:h-screen lg:overflow-hidden dark:bg-slate-950 dark:text-slate-100">
      <TopBar
        locale={locale}
        onChangeLocale={(next) => void handleChangeLocale(next)}
        activeSection={section}
        onSelectSection={setSection}
        onTriggerUpload={() => fileInputRef.current?.click()}
        onOpenAbout={() => setIsAboutOpen(true)}
        queueCount={items.length}
      />

      {/* Hidden inputs for files and folders */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        onChange={(e) => {
          void handleFileList(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
        aria-hidden="true"
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(e) => {
          void handleFileList(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
        aria-hidden="true"
      />

      {section === 'workspace' && (
        <main className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <QueueSidebar
            locale={locale}
            items={items}
            activeId={activeId}
            isDragging={isDragging}
            isSavingFolder={isSavingFolder}
            folderFeedback={folderFeedback}
            batchProgress={batchProgress}
            onSelect={setActiveId}
            onRemove={handleRemoveItem}
            onClearAll={handleClearAll}
            onReconvertAll={() => void handleReconvertAll()}
            onCancelBatch={handleCancelBatch}
            onSaveToFolder={() => void handleSaveToFolder()}
            onDownloadBatchZip={() => void handleDownloadBatchZip()}
            onDismissFolderFeedback={() => setFolderFeedback(null)}
            onOpenFileDialog={() => fileInputRef.current?.click()}
            onOpenFolderDialog={() => void handleOpenFolderDialog()}
            onOpenPasteModal={() => setIsPasteOpen(true)}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => void handleDrop(e)}
          />

          <SplitWorkspace
            locale={locale}
            activeItem={activeItem}
            viewMode={viewMode}
            options={options}
            isDark={isDark}
            copied={copied}
            scrollSync={scrollSync}
            isLoadingSample={isLoadingSample}
            onChangeViewMode={setViewMode}
            onToggleScrollSync={() => setScrollSync((s) => !s)}
            onUpdateMarkdown={handleUpdateMarkdown}
            onToggleOption={handleToggleOption}
            onReconvertActive={() => {
              if (activeItem) {
                void reconvertSingleItem(activeItem, options);
              }
            }}
            onCopyMarkdown={() => void handleCopyMarkdown()}
            onDownloadMarkdown={() => void handleDownloadMarkdown()}
            onToggleDark={() => setIsDark((d) => !d)}
            onOpenFileDialog={() => fileInputRef.current?.click()}
            onOpenFolderDialog={() => void handleOpenFolderDialog()}
            onLoadSample={(sample) => void handleLoadSample(sample)}
            onLoadAllSamples={() => void handleLoadAllSamples()}
          />
        </main>
      )}

      {section === 'settings' && (
        <QualitySettingsView
          locale={locale}
          options={options}
          onToggleOption={handleToggleOption}
          onUpdateOption={handleUpdateOption}
          onResetDefaults={() => setOptions({ ...DEFAULT_CONVERSION_OPTIONS, uiLocale: locale })}
          onApplyToQueue={() => {
            void handleReconvertAll();
            setSection('workspace');
          }}
          hasQueueItems={items.length > 0}
        />
      )}

      {section === 'formats' && <FormatsView locale={locale} />}

      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-4 py-1.5 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-400">
        <span>
          {APP_INFO.name} {APP_INFO.shortVersion} · {t.footer.licenseWord} {APP_INFO.license} ·{' '}
          {t.footer.createdBy} {APP_INFO.author} (
          <a
            href={`mailto:${APP_INFO.email}`}
            className="text-slate-600 underline decoration-slate-300 hover:text-blue-600 dark:text-slate-300 dark:decoration-slate-700 dark:hover:text-blue-400"
          >
            {APP_INFO.email}
          </a>
          )
        </span>
        <div className="flex flex-wrap items-center gap-3">
          {locale === 'en' && (
            <button
              type="button"
              onClick={() => setIsAboutOpen(true)}
              title={t.machineTranslationDetail}
              className="text-amber-700 underline decoration-amber-300 hover:text-amber-800 dark:text-amber-300 dark:decoration-amber-700 dark:hover:text-amber-200"
            >
              {t.machineTranslationShortNotice}
            </button>
          )}
          {!isOnline && (
            <span className="font-medium text-amber-700 dark:text-amber-300">
              {t.footer.offlineActive}
            </span>
          )}
          <button
            type="button"
            onClick={() => setIsAboutOpen(true)}
            className="font-medium text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
          >
            {t.footer.aboutAndShortcuts}
          </button>
        </div>
      </footer>

      <PasteModal
        locale={locale}
        isOpen={isPasteOpen}
        onClose={() => setIsPasteOpen(false)}
        onSubmit={(name, content) => void handlePasteSubmit(name, content)}
      />

      <AboutModal locale={locale} isOpen={isAboutOpen} onClose={() => setIsAboutOpen(false)} />
    </div>
  );
}
