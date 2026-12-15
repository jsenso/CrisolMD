import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileUp,
  FolderOpen,
  Moon,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { getBuiltinSamples, type SampleFileSpec } from '../converters/samples';
import { getTranslations, type AppLocale } from '../i18n';
import type { ConversionItem, ConversionOptions, ViewMode } from '../types/converter';
import { getDisplayFolderPath } from '../utils/folderDrop';
import { renderMarkdownPreview } from '../utils/markdownPreview';

type BooleanToolbarKey = 'includeFrontmatter' | 'normalizeLatex' | 'cleanTypography';

interface SplitWorkspaceProps {
  activeItem: ConversionItem | null;
  viewMode: ViewMode;
  options: ConversionOptions;
  locale: AppLocale;
  isDark: boolean;
  copied: boolean;
  scrollSync: boolean;
  isLoadingSample: string | null;
  onChangeViewMode: (mode: ViewMode) => void;
  onToggleScrollSync: () => void;
  onUpdateMarkdown: (id: string, nextValue: string) => void;
  onToggleOption: (key: BooleanToolbarKey) => void;
  onReconvertActive: () => void;
  onCopyMarkdown: () => void;
  onDownloadMarkdown: () => void;
  onToggleDark: () => void;
  onOpenFileDialog: () => void;
  onOpenFolderDialog: () => void;
  onLoadSample: (sample: SampleFileSpec) => void;
  onLoadAllSamples: () => void;
}

export const SplitWorkspace: React.FC<SplitWorkspaceProps> = ({
  activeItem,
  viewMode,
  options,
  locale,
  isDark,
  copied,
  scrollSync,
  isLoadingSample,
  onChangeViewMode,
  onToggleScrollSync,
  onUpdateMarkdown,
  onToggleOption,
  onReconvertActive,
  onCopyMarkdown,
  onDownloadMarkdown,
  onToggleDark,
  onOpenFileDialog,
  onOpenFolderDialog,
  onLoadSample,
  onLoadAllSamples,
}) => {
  const t = getTranslations(locale);
  const localizedSamples = useMemo(() => getBuiltinSamples(locale), [locale]);
  const [yamlExpanded, setYamlExpanded] = useState(true);
  const [copiedYaml, setCopiedYaml] = useState(false);

  const editorRef = useRef<HTMLTextAreaElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const syncLockRef = useRef<'editor' | 'preview' | null>(null);

  const activeText = activeItem ? activeItem.editedMarkdown || activeItem.markdown : '';

  const assetUrlMap = useMemo(() => {
    const map = new Map<string, string>();
    if (!activeItem?.assets || activeItem.assets.length === 0) return map;
    for (const asset of activeItem.assets) {
      const blob = new Blob([asset.data.slice()], { type: asset.mimeType });
      map.set(asset.path, URL.createObjectURL(blob));
    }
    return map;
  }, [activeItem?.id, activeItem?.assets]);

  useEffect(() => {
    return () => {
      for (const url of assetUrlMap.values()) {
        URL.revokeObjectURL(url);
      }
    };
  }, [assetUrlMap]);

  const preview = useMemo(() => {
    if (!activeItem || activeItem.status !== 'done') {
      return { frontmatterRaw: '', frontmatterEntries: [], sanitizedHtml: '' };
    }
    return renderMarkdownPreview(activeText, assetUrlMap);
  }, [activeItem, activeText, assetUrlMap]);

  const handleCopyYaml = async () => {
    if (!preview.frontmatterRaw) return;
    try {
      await navigator.clipboard.writeText(preview.frontmatterRaw);
      setCopiedYaml(true);
      setTimeout(() => setCopiedYaml(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleEditorScroll = () => {
    if (!scrollSync || viewMode !== 'split') return;
    if (syncLockRef.current === 'preview') return;
    const ed = editorRef.current;
    const pv = previewRef.current;
    if (!ed || !pv) return;
    const maxEd = ed.scrollHeight - ed.clientHeight;
    const maxPv = pv.scrollHeight - pv.clientHeight;
    if (maxEd <= 0 || maxPv <= 0) return;

    syncLockRef.current = 'editor';
    pv.scrollTop = (ed.scrollTop / maxEd) * maxPv;
    requestAnimationFrame(() => {
      if (syncLockRef.current === 'editor') syncLockRef.current = null;
    });
  };

  const handlePreviewScroll = () => {
    if (!scrollSync || viewMode !== 'split') return;
    if (syncLockRef.current === 'editor') return;
    const ed = editorRef.current;
    const pv = previewRef.current;
    if (!ed || !pv) return;
    const maxEd = ed.scrollHeight - ed.clientHeight;
    const maxPv = pv.scrollHeight - pv.clientHeight;
    if (maxEd <= 0 || maxPv <= 0) return;

    syncLockRef.current = 'preview';
    ed.scrollTop = (pv.scrollTop / maxPv) * maxEd;
    requestAnimationFrame(() => {
      if (syncLockRef.current === 'preview') syncLockRef.current = null;
    });
  };

  if (!activeItem) {
    return (
      <section
        aria-label={t.workspace.homeSectionAria}
        className="flex flex-1 flex-col justify-between overflow-y-auto bg-white p-6 lg:p-10 dark:bg-slate-950"
      >
        <div className="mx-auto w-full max-w-4xl">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-50">
                {t.workspace.heroTitle}
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {t.workspace.heroSubtitle}
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleDark}
              aria-label={isDark ? t.workspace.switchToLight : t.workspace.switchToDark}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-100"
            >
              {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>

          <div className="mt-8 rounded-xl border border-slate-200 bg-slate-50/60 p-8 text-center dark:border-slate-800 dark:bg-slate-900/40">
            <FileUp className="mx-auto h-8 w-8 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.workspace.dropCardTitle}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {t.workspace.dropCardSubtitle}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onOpenFileDialog}
                className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap"
              >
                {t.workspace.selectFiles}
              </button>
              <button
                type="button"
                onClick={onOpenFolderDialog}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <FolderOpen className="h-4 w-4" aria-hidden="true" />
                {t.workspace.selectFolder}
              </button>
              <button
                type="button"
                onClick={onLoadAllSamples}
                disabled={isLoadingSample !== null}
                className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {t.workspace.loadAllSamples}
              </button>
            </div>
          </div>

          <div className="mt-8">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.workspace.quickSamplesTitle}
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t.workspace.quickSamplesHint}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {localizedSamples.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => onLoadSample(sample)}
                  disabled={isLoadingSample !== null}
                  className="flex flex-col items-start rounded-lg border border-slate-200 bg-white p-4 text-left transition-colors hover:border-blue-300 hover:bg-slate-50/70 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-blue-800 dark:hover:bg-slate-900"
                >
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {sample.label}
                  </span>
                  <span className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {sample.description}
                  </span>
                  <span className="mt-2 font-mono text-[11px] text-blue-600 dark:text-blue-400">
                    {isLoadingSample === sample.id ? t.workspace.generatingSample : sample.filename}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label={t.workspace.editorAria}
      className="flex min-w-0 flex-1 flex-col bg-white dark:bg-slate-950"
    >
      {/* Workspace Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
        <div className="min-w-0">
          <h1
            title={activeItem.relativePath || activeItem.name}
            className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100"
          >
            {activeItem.name}
          </h1>
          <p className="mt-0.5 truncate text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {getDisplayFolderPath(activeItem.name, activeItem.relativePath) && (
              <span className="mr-2 font-mono text-[11px] text-blue-600 dark:text-blue-400">
                {getDisplayFolderPath(activeItem.name, activeItem.relativePath)}/
              </span>
            )}
            {t.workspace.statsLine(activeItem.stats)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Quick quality switches */}
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => onToggleOption('includeFrontmatter')}
              aria-pressed={options.includeFrontmatter}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                options.includeFrontmatter
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {t.workspace.yamlSwitch}
            </button>
            <button
              type="button"
              onClick={() => onToggleOption('normalizeLatex')}
              aria-pressed={options.normalizeLatex}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                options.normalizeLatex
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {t.workspace.latexSwitch}
            </button>
            <button
              type="button"
              onClick={() => onToggleOption('cleanTypography')}
              aria-pressed={options.cleanTypography}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                options.cleanTypography
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {t.workspace.cleanupSwitch}
            </button>
          </div>

          {/* View Mode Switcher */}
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
            {(['split', 'editor', 'preview'] as ViewMode[]).map((mode) => {
              const label =
                mode === 'split'
                  ? t.workspace.viewSplit
                  : mode === 'editor'
                  ? t.workspace.viewEditor
                  : t.workspace.viewPreview;
              const active = viewMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onChangeViewMode(mode)}
                  aria-pressed={active}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {viewMode === 'split' && (
            <button
              type="button"
              onClick={onToggleScrollSync}
              aria-pressed={scrollSync}
              title={t.workspace.syncTitle}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                scrollSync
                  ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
              {t.workspace.syncLabel}
            </button>
          )}

          <button
            type="button"
            onClick={onReconvertActive}
            title={t.workspace.reconvertActiveTitle}
            aria-label={t.workspace.reconvertActiveTitle}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-100"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onCopyMarkdown}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {copied ? t.workspace.copied : t.workspace.copyMd}
          </button>

          <button
            type="button"
            onClick={onDownloadMarkdown}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {t.workspace.downloadMd}
          </button>

          <button
            type="button"
            onClick={onToggleDark}
            aria-label={isDark ? t.workspace.switchToLight : t.workspace.switchToDark}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-100"
          >
            {isDark ? <Sun className="h-3.5 w-3.5" aria-hidden="true" /> : <Moon className="h-3.5 w-3.5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Document conversion diagnostics / notes banner */}
      {activeItem.status === 'done' && activeItem.warnings && activeItem.warnings.length > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50/70 px-4 py-1.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{activeItem.warnings.join(' · ')}</span>
        </div>
      )}

      {/* Main Content Area */}
      {activeItem.status === 'converting' && (
        <div className="flex flex-1 items-center justify-center p-8 text-sm text-slate-500 dark:text-slate-400">
          {t.workspace.analyzingDoc}
        </div>
      )}

      {activeItem.status === 'error' && (
        <div className="m-6 rounded-lg border border-red-200 bg-red-50 p-5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          <p className="font-semibold">{t.workspace.convertErrorTitle}</p>
          <p className="mt-1 text-xs">{activeItem.error || t.workspace.convertErrorFallback}</p>
        </div>
      )}

      {activeItem.status === 'done' && (
        <div
          className={`grid min-h-0 flex-1 ${
            viewMode === 'split'
              ? 'grid-cols-1 divide-y divide-slate-200 lg:grid-cols-2 lg:divide-x lg:divide-y-0 dark:divide-slate-800'
              : 'grid-cols-1'
          }`}
        >
          {(viewMode === 'split' || viewMode === 'editor') && (
            <div className="flex min-h-[320px] flex-col">
              <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-1.5 text-[11px] font-medium text-slate-500 dark:border-slate-800/80 dark:bg-slate-900/50 dark:text-slate-400">
                {t.workspace.editorPaneTitle}
              </div>
              <label htmlFor="markdown-source-editor" className="sr-only">
                {t.workspace.editorTextareaLabel}
              </label>
              <textarea
                ref={editorRef}
                id="markdown-source-editor"
                value={activeText}
                onChange={(e) => onUpdateMarkdown(activeItem.id, e.target.value)}
                onScroll={handleEditorScroll}
                spellCheck={false}
                className="min-h-0 flex-1 resize-none bg-white p-5 font-mono text-[13px] leading-relaxed text-slate-800 focus:outline-none dark:bg-slate-950 dark:text-slate-200"
              />
            </div>
          )}

          {(viewMode === 'split' || viewMode === 'preview') && (
            <div className="flex min-h-[320px] flex-col overflow-hidden">
              <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-1.5 text-[11px] font-medium text-slate-500 dark:border-slate-800/80 dark:bg-slate-900/50 dark:text-slate-400">
                {t.workspace.previewPaneTitle}
              </div>
              <div
                ref={previewRef}
                onScroll={handlePreviewScroll}
                className="min-h-0 flex-1 overflow-y-auto p-6 lg:p-8"
              >
                {preview.frontmatterEntries.length > 0 && (
                  <div className="mb-6 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setYamlExpanded((v) => !v)}
                        aria-expanded={yamlExpanded}
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                      >
                        {yamlExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {t.workspace.yamlPanelTitle(preview.frontmatterEntries.length)}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopyYaml()}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 transition-colors hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-slate-100"
                      >
                        {copiedYaml ? (
                          <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                        {copiedYaml ? t.workspace.yamlCopied : t.workspace.copyYaml}
                      </button>
                    </div>

                    {yamlExpanded && (
                      <dl className="mt-2.5 grid grid-cols-1 gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
                        {preview.frontmatterEntries.map((entry) => {
                          const isWide =
                            entry.key === 'summary' ||
                            entry.key === 'subject' ||
                            entry.key === 'key_points' ||
                            entry.key === 'tables_summary' ||
                            entry.key === 'outline' ||
                            entry.key === 'keywords' ||
                            entry.key === 'tags' ||
                            entry.key === 'aliases' ||
                            entry.key === 'entities' ||
                            entry.key === 'references' ||
                            entry.key === 'title' ||
                            entry.key === 'subtitle' ||
                            entry.key === 'code_languages' ||
                            entry.value.length > 48 ||
                            entry.value.includes('\n');
                          return (
                            <div
                              key={entry.key}
                              className={`flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-x-2 ${isWide ? 'sm:col-span-2' : ''}`}
                            >
                              <dt className="shrink-0 font-mono text-slate-500 dark:text-slate-400">
                                {entry.key}:
                              </dt>
                              <dd className="whitespace-pre-line break-words font-medium leading-relaxed text-slate-800 dark:text-slate-200">
                                {entry.value}
                              </dd>
                            </div>
                          );
                        })}
                      </dl>
                    )}
                  </div>
                )}

                <article
                  className="markdown-preview max-w-none text-[15px] text-slate-800 dark:text-slate-200"
                  dangerouslySetInnerHTML={{ __html: preview.sanitizedHtml }}
                />
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
