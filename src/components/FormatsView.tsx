import React, { useMemo, useState } from 'react';
import { getLocalizedFormats, getTranslations, type AppLocale, type LocalizedFormatEntry } from '../i18n';
import { SUPPORTED_FORMATS } from '../types/converter';

type CategoryKeyFilter = 'all' | LocalizedFormatEntry['categoryKey'];

interface FormatsViewProps {
  locale: AppLocale;
}

export const FormatsView: React.FC<FormatsViewProps> = ({ locale }) => {
  const t = getTranslations(locale);
  const [filter, setFilter] = useState<CategoryKeyFilter>('all');

  const localizedFormats = useMemo(
    () => getLocalizedFormats(SUPPORTED_FORMATS, locale),
    [locale]
  );

  const categoryTabs: Array<{ id: CategoryKeyFilter; label: string }> = [
    { id: 'all', label: t.formats.allCategory },
    { id: 'documents', label: t.formats.categories.documents },
    { id: 'webData', label: t.formats.categories.webData },
    { id: 'codeText', label: t.formats.categories.codeText },
    { id: 'archives', label: t.formats.categories.archives },
  ];

  const filtered =
    filter === 'all'
      ? localizedFormats
      : localizedFormats.filter((f) => f.categoryKey === filter);

  return (
    <main className="flex-1 overflow-y-auto bg-white p-6 lg:p-10 dark:bg-slate-950">
      <div className="mx-auto max-w-5xl">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6 dark:border-slate-800">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              {t.formats.title}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              {t.formats.subtitle}
            </p>
          </div>

          <div
            role="tablist"
            aria-label={t.formats.filterAria}
            className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
          >
            {categoryTabs.map((cat) => {
              const active = filter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(cat.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-6 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
                <th className="px-4 py-3">{t.formats.columns.extension}</th>
                <th className="px-4 py-3">{t.formats.columns.type}</th>
                <th className="px-4 py-3">{t.formats.columns.capabilities}</th>
                <th className="px-4 py-3 text-right">{t.formats.columns.fidelity}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.map((row) => (
                <tr
                  key={row.extension}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40"
                >
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-blue-600 whitespace-nowrap dark:text-blue-400">
                    {row.extension}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap dark:text-slate-100">
                    {row.name}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                    {row.capabilities}
                  </td>
                  <td className="px-4 py-3 text-right text-xs font-medium text-slate-700 whitespace-nowrap dark:text-slate-300">
                    {row.fidelity}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
};
