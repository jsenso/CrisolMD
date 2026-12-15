import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { getTranslations, type AppLocale } from '../i18n';

interface PasteModalProps {
  isOpen: boolean;
  locale: AppLocale;
  onClose: () => void;
  onSubmit: (filename: string, content: string) => void;
}

type PasteFormat = 'html' | 'csv' | 'json' | 'rtf' | 'eml' | 'ipynb' | 'txt';

export const PasteModal: React.FC<PasteModalProps> = ({ isOpen, locale, onClose, onSubmit }) => {
  const t = getTranslations(locale);
  const [formatExt, setFormatExt] = useState<PasteFormat>('html');
  const [filename, setFilename] = useState(`${t.paste.defaultBaseName}.html`);
  const [content, setContent] = useState('');

  useEffect(() => {
    if (
      filename.startsWith('documento-pegado.') ||
      filename.startsWith('pasted-document.')
    ) {
      setFilename(`${t.paste.defaultBaseName}.${formatExt}`);
    }
  }, [locale, formatExt, filename, t.paste.defaultBaseName]);

  if (!isOpen) return null;

  const handleFormatChange = (nextExt: PasteFormat) => {
    setFormatExt(nextExt);
    const base = filename.replace(/\.[^.]+$/, '') || t.paste.defaultBaseName;
    setFilename(`${base}.${nextExt}`);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;
    const finalName = filename.trim() || `${t.paste.defaultBaseName}.${formatExt}`;
    onSubmit(finalName, content);
    setContent('');
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="paste-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
    >
      <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-950">
        <div className="flex items-center justify-between">
          <h2 id="paste-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.paste.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.paste.closeAria}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="paste-filename"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {t.paste.filenameLabel}
              </label>
              <input
                id="paste-filename"
                type="text"
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="paste-format"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {t.paste.sourceFormatLabel}
              </label>
              <select
                id="paste-format"
                value={formatExt}
                onChange={(e) => handleFormatChange(e.target.value as PasteFormat)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {t.paste.formatOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="paste-content"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {t.paste.contentLabel}
            </label>
            <textarea
              id="paste-content"
              rows={8}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={t.paste.contentPlaceholder}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              required
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
            >
              {t.paste.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              {t.paste.submit}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
