import React from 'react';
import { RotateCcw } from 'lucide-react';
import { getTranslations, type AppLocale } from '../i18n';
import {
  DEFAULT_CONVERSION_OPTIONS,
  type ConversionOptions,
  type ExportProfile,
} from '../types/converter';

type BooleanOptionKey =
  | 'includeFrontmatter'
  | 'deepMetadataAnalysis'
  | 'normalizeLatex'
  | 'gfmTables'
  | 'cleanTypography'
  | 'detectHeadings'
  | 'includeNotesAndMeta'
  | 'utf8Bom'
  | 'enableOcr'
  | 'extractImages';

interface QualitySettingsViewProps {
  options: ConversionOptions;
  locale: AppLocale;
  onToggleOption: (key: BooleanOptionKey) => void;
  onUpdateOption: <K extends keyof ConversionOptions>(key: K, value: ConversionOptions[K]) => void;
  onResetDefaults: () => void;
  onApplyToQueue: () => void;
  hasQueueItems: boolean;
}

const PROFILE_ORDER: ExportProfile[] = ['standard', 'obsidian', 'rag', 'github', 'minimal'];

const SETTING_KEYS: BooleanOptionKey[] = [
  'includeFrontmatter',
  'deepMetadataAnalysis',
  'enableOcr',
  'extractImages',
  'normalizeLatex',
  'gfmTables',
  'cleanTypography',
  'detectHeadings',
  'includeNotesAndMeta',
  'utf8Bom',
];

export const QualitySettingsView: React.FC<QualitySettingsViewProps> = ({
  options,
  locale,
  onToggleOption,
  onUpdateOption,
  onResetDefaults,
  onApplyToQueue,
  hasQueueItems,
}) => {
  const t = getTranslations(locale);
  const isDefault = (
    Object.keys(DEFAULT_CONVERSION_OPTIONS) as Array<keyof ConversionOptions>
  )
    .filter((k) => k !== 'uiLocale')
    .every((k) => options[k] === DEFAULT_CONVERSION_OPTIONS[k]);

  const activeProfile = t.settings.profiles[options.exportProfile] ?? t.settings.profiles.standard;

  return (
    <main className="flex-1 overflow-y-auto bg-white p-6 lg:p-10 dark:bg-slate-950">
      <div className="mx-auto max-w-3xl">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6 dark:border-slate-800">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              {t.settings.title}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              {t.settings.subtitle}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!isDefault && (
              <button
                type="button"
                onClick={onResetDefaults}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-900"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {t.settings.reset}
              </button>
            )}
            {hasQueueItems && (
              <button
                type="button"
                onClick={onApplyToQueue}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                {t.settings.applyToQueue}
              </button>
            )}
          </div>
        </div>

        {/* Export Profile & Batch Overrides */}
        <section
          aria-label={t.settings.profileSectionAria}
          className="mt-6 grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-5 dark:border-slate-800 dark:bg-slate-900/40"
        >
          <div>
            <label
              htmlFor="export-profile-select"
              className="block text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              {t.settings.profileLabel}
            </label>
            <select
              id="export-profile-select"
              value={options.exportProfile}
              onChange={(e) => onUpdateOption('exportProfile', e.target.value as ExportProfile)}
              className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {PROFILE_ORDER.map((id) => (
                <option key={id} value={id}>
                  {t.settings.profiles[id].label}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              {activeProfile.description}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
            <div>
              <label
                htmlFor="batch-tags-input"
                className="block text-xs font-semibold text-slate-900 dark:text-slate-100"
              >
                {t.settings.batchTagsLabel}
              </label>
              <input
                id="batch-tags-input"
                type="text"
                value={options.batchTags}
                onChange={(e) => onUpdateOption('batchTags', e.target.value)}
                placeholder={t.settings.batchTagsPlaceholder}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {t.settings.batchTagsHelp}
              </p>
            </div>

            <div>
              <label
                htmlFor="batch-prefix-input"
                className="block text-xs font-semibold text-slate-900 dark:text-slate-100"
              >
                {t.settings.batchPrefixLabel}
              </label>
              <input
                id="batch-prefix-input"
                type="text"
                value={options.batchPrefix}
                onChange={(e) => onUpdateOption('batchPrefix', e.target.value)}
                placeholder={t.settings.batchPrefixPlaceholder}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {t.settings.batchPrefixHelp}
              </p>
            </div>
          </div>
        </section>

        <ul className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
          {SETTING_KEYS.map((key) => {
            const enabled = options[key];
            const copy = t.settings.toggles[key];
            return (
              <li
                key={key}
                className="flex items-center justify-between gap-6 py-5"
              >
                <div className="min-w-0">
                  <label
                    htmlFor={`setting-${key}`}
                    className="block cursor-pointer text-sm font-semibold text-slate-900 dark:text-slate-100"
                  >
                    {copy.title}
                  </label>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {copy.description}
                  </p>
                </div>

                <button
                  id={`setting-${key}`}
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  onClick={() => onToggleOption(key)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                    enabled
                      ? 'bg-blue-600'
                      : 'bg-slate-200 dark:bg-slate-700'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                      enabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </main>
  );
};
