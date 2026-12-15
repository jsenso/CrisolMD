import React from 'react';
import { Keyboard, Languages, Mail, Scale, ShieldCheck, X } from 'lucide-react';
import { getTranslations, type AppLocale } from '../i18n';
import { APP_INFO } from '../utils/appInfo';

interface AboutModalProps {
  isOpen: boolean;
  locale: AppLocale;
  onClose: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ isOpen, locale, onClose }) => {
  if (!isOpen) return null;
  const t = getTranslations(locale);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-950">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <div className="flex items-baseline gap-2">
              <h2
                id="about-modal-title"
                className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50"
              >
                {APP_INFO.name}
              </h2>
              <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                {APP_INFO.shortVersion} ({APP_INFO.version})
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {t.about.tagline}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.about.closeAria}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-xs text-slate-700 dark:text-slate-300">
          {/* Author & License */}
          <section className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
              <Scale className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              {t.about.authorshipTitle}
            </div>
            <dl className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.about.authorLabel}
                </dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">
                  {APP_INFO.author}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.about.contactLabel}
                </dt>
                <dd>
                  <a
                    href={`mailto:${APP_INFO.email}`}
                    className="inline-flex items-center gap-1 font-mono text-blue-600 hover:underline dark:text-blue-400"
                  >
                    <Mail className="h-3 w-3" aria-hidden="true" />
                    {APP_INFO.email}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.about.versionLabel}
                </dt>
                <dd className="font-mono font-medium text-slate-900 dark:text-slate-100">
                  {APP_INFO.version}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.about.licenseLabel}
                </dt>
                <dd className="font-medium text-slate-900 dark:text-slate-100">
                  {APP_INFO.license} ({APP_INFO.year})
                </dd>
              </div>
            </dl>
            <p className="mt-3 border-t border-slate-200 pt-2.5 text-[11px] leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
              {t.about.copyrightNotice(APP_INFO.year, APP_INFO.author, APP_INFO.email)}
            </p>
          </section>

          {/* Language & Machine Translation Note */}
          <section className="rounded-lg border border-blue-200 bg-blue-50/60 p-4 dark:border-blue-900/50 dark:bg-blue-950/30">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
              <Languages className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              {t.about.translationSectionTitle}
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-700 dark:text-slate-300">
              {t.about.translationSectionBody}
            </p>
          </section>

          {/* Privacy & Security */}
          <section className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              {t.about.privacyTitle}
            </div>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
              {t.about.privacyBullets.map((bullet) => (
                <li key={bullet}>{bullet}</li>
              ))}
            </ul>
          </section>

          {/* Keyboard shortcuts */}
          <section className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
              <Keyboard className="h-4 w-4 text-slate-600 dark:text-slate-400" aria-hidden="true" />
              {t.about.shortcutsTitle}
            </div>
            <dl className="mt-2 space-y-1.5">
              {t.about.shortcuts.map((sc) => (
                <div key={sc.keys} className="flex items-center justify-between gap-4 text-[11px]">
                  <dt className="text-slate-600 dark:text-slate-400">{sc.action}</dt>
                  <dd className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-800 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                    {sc.keys}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            {t.about.confirmButton}
          </button>
        </div>
      </div>
    </div>
  );
};
