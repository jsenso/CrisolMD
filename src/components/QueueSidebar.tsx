import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  ClipboardPaste,
  FileText,
  FolderOpen,
  FolderOutput,
  RefreshCw,
  Search,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatBytes } from '../converters/postProcess';
import { getTranslations, type AppLocale } from '../i18n';
import type { ConversionItem } from '../types/converter';
import { getDisplayFolderPath } from '../utils/folderDrop';

export interface FolderSaveFeedback {
  type: 'success' | 'info' | 'error';
  text: string;
  suggestZip?: boolean;
}

export interface BatchProgressState {
  current: number;
  total: number;
  detail?: string;
}

interface QueueSidebarProps {
  items: ConversionItem[];
  activeId: string | null;
  locale: AppLocale;
  isDragging: boolean;
  isSavingFolder: boolean;
  folderFeedback: FolderSaveFeedback | null;
  batchProgress: BatchProgressState | null;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
  onReconvertAll: () => void;
  onCancelBatch: () => void;
  onSaveToFolder: () => void;
  onDownloadBatchZip: () => void;
  onDismissFolderFeedback: () => void;
  onOpenFileDialog: () => void;
  onOpenFolderDialog: () => void;
  onOpenPasteModal: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent) => void;
}

const VIRTUAL_THRESHOLD = 60;
const VIRTUAL_ROW_HEIGHT = 64;
const VIRTUAL_OVERSCAN = 6;

export const QueueSidebar: React.FC<QueueSidebarProps> = ({
  items,
  activeId,
  locale,
  isDragging,
  isSavingFolder,
  folderFeedback,
  batchProgress,
  onSelect,
  onRemove,
  onClearAll,
  onReconvertAll,
  onCancelBatch,
  onSaveToFolder,
  onDownloadBatchZip,
  onDismissFolderFeedback,
  onOpenFileDialog,
  onOpenFolderDialog,
  onOpenPasteModal,
  onDragOver,
  onDragLeave,
  onDrop,
}) => {
  const t = getTranslations(locale);
  const [searchQuery, setSearchQuery] = useState('');
  const [scrollTop, setScrollTop] = useState(0);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const completedCount = items.filter((item) => item.status === 'done').length;

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.extension.toLowerCase().includes(q) ||
        (item.relativePath && item.relativePath.toLowerCase().includes(q))
    );
  }, [items, searchQuery]);

  const useVirtual = filteredItems.length > VIRTUAL_THRESHOLD;
  const visibleSlice = useMemo(() => {
    if (!useVirtual) {
      return { startIdx: 0, endIdx: filteredItems.length, topPad: 0, bottomPad: 0 };
    }
    const containerH = scrollContainerRef.current?.clientHeight || 480;
    const startIdx = Math.max(0, Math.floor(scrollTop / VIRTUAL_ROW_HEIGHT) - VIRTUAL_OVERSCAN);
    const visibleCount = Math.ceil(containerH / VIRTUAL_ROW_HEIGHT) + VIRTUAL_OVERSCAN * 2;
    const endIdx = Math.min(filteredItems.length, startIdx + visibleCount);
    const topPad = startIdx * VIRTUAL_ROW_HEIGHT;
    const bottomPad = Math.max(0, (filteredItems.length - endIdx) * VIRTUAL_ROW_HEIGHT);
    return { startIdx, endIdx, topPad, bottomPad };
  }, [filteredItems.length, scrollTop, useVirtual]);

  const renderedItems = filteredItems.slice(visibleSlice.startIdx, visibleSlice.endIdx);

  return (
    <aside
      aria-label={t.sidebar.asideLabel}
      className="flex w-full shrink-0 flex-col border-b border-slate-200 bg-slate-50/70 lg:w-72 lg:border-r lg:border-b-0 dark:border-slate-800 dark:bg-slate-900/60"
    >
      <div className="border-b border-slate-200 p-4 dark:border-slate-800">
        <div
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          className={`rounded-lg border border-dashed p-4 text-center transition-colors ${
            isDragging
              ? 'border-blue-600 bg-blue-50/70 dark:border-blue-400 dark:bg-blue-950/30'
              : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-950'
          }`}
        >
          <Upload
            className="mx-auto h-5 w-5 text-slate-400 dark:text-slate-500"
            aria-hidden="true"
          />
          <p className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-200">
            {t.sidebar.dropHeadline}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {t.sidebar.dropSubline}
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onOpenFileDialog}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {t.sidebar.filesBtn}
            </button>
            <button
              type="button"
              onClick={onOpenFolderDialog}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
              {t.sidebar.folderBtn}
            </button>
            <button
              type="button"
              onClick={onOpenPasteModal}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
              {t.sidebar.pasteBtn}
            </button>
          </div>
        </div>
      </div>

      {/* Batch conversion progress bar + Cancel button */}
      {batchProgress && (
        <div
          role="status"
          className="border-b border-slate-200 bg-blue-50/70 px-4 py-2.5 dark:border-slate-800 dark:bg-blue-950/30"
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-blue-900 dark:text-blue-200">
            <span className="truncate tabular-nums">
              {t.sidebar.processingBatch(batchProgress.current, batchProgress.total)}
            </span>
            <button
              type="button"
              onClick={onCancelBatch}
              className="inline-flex items-center gap-1 rounded border border-blue-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-200 dark:hover:bg-slate-800"
            >
              <Square className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
              {t.sidebar.cancel}
            </button>
          </div>
          {batchProgress.detail && (
            <p className="mt-0.5 truncate text-[10px] text-blue-700 dark:text-blue-300">
              {batchProgress.detail}
            </p>
          )}
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-blue-200 dark:bg-blue-900">
            <div
              className="h-full bg-blue-600 transition-all duration-200 dark:bg-blue-400"
              style={{
                width: `${Math.min(100, Math.round((batchProgress.current / Math.max(1, batchProgress.total)) * 100))}%`,
              }}
            />
          </div>
        </div>
      )}

      <div className="border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700 tabular-nums dark:text-slate-300">
            {t.sidebar.queueCount(items.length)}
          </span>
          {items.length > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onReconvertAll}
                title={t.sidebar.reconvertAllTitle}
                aria-label={t.sidebar.reconvertAllAria}
                className="rounded p-1 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onClearAll}
                title={t.sidebar.clearQueueTitle}
                aria-label={t.sidebar.clearQueueAria}
                className="rounded p-1 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-red-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="relative mt-2">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <label htmlFor="queue-search-input" className="sr-only">
              {t.sidebar.searchLabel}
            </label>
            <input
              id="queue-search-input"
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setScrollTop(0);
              }}
              placeholder={t.sidebar.searchPlaceholder}
              className="w-full rounded-md border border-slate-200 bg-white py-1.5 pr-2.5 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        )}
      </div>

      <div
        ref={scrollContainerRef}
        onScroll={(e) => {
          if (useVirtual) setScrollTop(e.currentTarget.scrollTop);
        }}
        className="flex-1 overflow-y-auto p-2"
      >
        {items.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {t.sidebar.emptyQueue}
          </p>
        ) : filteredItems.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {t.sidebar.noSearchMatches(searchQuery)}
          </p>
        ) : (
          <ul className="space-y-1">
            {visibleSlice.topPad > 0 && (
              <li aria-hidden="true" style={{ height: `${visibleSlice.topPad}px` }} />
            )}
            {renderedItems.map((item) => {
              const isSelected = item.id === activeId;
              const statusLabel =
                item.status === 'done'
                  ? t.sidebar.statusDone
                  : item.status === 'converting'
                  ? t.sidebar.statusConverting
                  : item.status === 'error'
                  ? t.sidebar.statusError
                  : t.sidebar.statusPending;
              const statusTone =
                item.status === 'error'
                  ? 'text-red-600 dark:text-red-400'
                  : item.status === 'converting'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-500 dark:text-slate-400';

              const imgNote =
                item.assets && item.assets.length > 0 ? ` · ${item.assets.length} img` : '';
              const folderSubpath = getDisplayFolderPath(item.name, item.relativePath);

              return (
                <li
                  key={item.id}
                  className={`group flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 transition-colors ${
                    isSelected
                      ? 'border-blue-200 bg-white dark:border-blue-900/70 dark:bg-slate-950'
                      : 'border-transparent hover:bg-white/80 dark:hover:bg-slate-950/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelect(item.id)}
                    className="flex min-w-0 flex-1 items-start gap-2 text-left focus-visible:outline-2 focus-visible:outline-blue-600"
                  >
                    <FileText
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        isSelected
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                        {item.name}
                      </span>
                      {folderSubpath && (
                        <span
                          title={`${folderSubpath}/${item.name}`}
                          className="mt-0.5 block truncate font-mono text-[10px] text-slate-500 dark:text-slate-400"
                        >
                          {folderSubpath}/
                        </span>
                      )}
                      <span className={`mt-0.5 block truncate text-[11px] tabular-nums ${statusTone}`}>
                        {item.extension.toUpperCase()} · {formatBytes(item.size, locale)} · {statusLabel}
                        {imgNote}
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onRemove(item.id)}
                    aria-label={t.sidebar.removeItemAria(item.name)}
                    className="rounded p-1 text-slate-400 opacity-70 transition-opacity hover:text-red-600 group-hover:opacity-100 dark:text-slate-500 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
            {visibleSlice.bottomPad > 0 && (
              <li aria-hidden="true" style={{ height: `${visibleSlice.bottomPad}px` }} />
            )}
          </ul>
        )}
      </div>

      {completedCount > 0 && (
        <div className="space-y-2 border-t border-slate-200 p-3 dark:border-slate-800">
          {folderFeedback && (
            <div
              role="status"
              className={`rounded-md border px-2.5 py-2 text-[11px] leading-relaxed ${
                folderFeedback.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : folderFeedback.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200'
                  : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span>{folderFeedback.text}</span>
                <button
                  type="button"
                  onClick={onDismissFolderFeedback}
                  aria-label={t.sidebar.closeNoticeAria}
                  className="shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={onSaveToFolder}
            disabled={isSavingFolder}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
          >
            <FolderOutput className="h-3.5 w-3.5" aria-hidden="true" />
            {isSavingFolder ? t.sidebar.savingFiles : t.sidebar.saveToFolder(completedCount)}
          </button>

          <button
            type="button"
            onClick={onDownloadBatchZip}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-900"
          >
            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
            {t.sidebar.downloadZip(completedCount)}
          </button>
        </div>
      )}
    </aside>
  );
};
