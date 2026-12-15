import React from 'react';
import { Info, Languages, Upload } from 'lucide-react';
import { getTranslations, type AppLocale } from '../i18n';
import type { AppSection } from '../types/converter';
import { APP_INFO } from '../utils/appInfo';

interface TopBarProps {
  activeSection: AppSection;
  locale: AppLocale;
  onChangeLocale: (locale: AppLocale) => void;
  onSelectSection: (section: AppSection) => void;
  onTriggerUpload: () => void;
  onOpenAbout: () => void;
  queueCount: number;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeSection,
  locale,
  onChangeLocale,
  onSelectSection,
  onTriggerUpload,
  onOpenAbout,
  queueCount,
}) => {
  const t = getTranslations(locale);

  const navItems: Array<{ id: AppSection; label: string }> = [
    {
      id: 'workspace',
      label: queueCount > 0 ? t.topbar.workspaceWithCount(queueCount) : t.topbar.workspace,
    },
    { id: 'settings', label: t.topbar.settings },
    { id: 'formats', label: t.topbar.formats },
  ];

  return (
    <div className="shrink-0 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
      <header className="flex h-13 items-center justify-between gap-4 px-4 sm:h-14 sm:gap-8 sm:px-5">
        <button
          type="button"
          onClick={() => onSelectSection('workspace')}
          className="inline-flex items-baseline gap-1.5 text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-slate-50"
        >
          <span>{APP_INFO.name}</span>
          <span className="font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {APP_INFO.shortVersion}
          </span>
        </button>

        <nav
          aria-label={t.topbar.mainNavLabel}
          className="hidden items-center gap-6 md:flex"
        >
          {navItems.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  isActive
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 dark:bg-blue-400"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label={t.topbar.languageGroupLabel}
            className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-900"
          >
            <Languages className="ml-1.5 mr-1 h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <button
              type="button"
              onClick={() => onChangeLocale('es')}
              aria-pressed={locale === 'es'}
              title={t.topbar.switchToEsTitle}
              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                locale === 'es'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              ES
            </button>
            <button
              type="button"
              onClick={() => onChangeLocale('en')}
              aria-pressed={locale === 'en'}
              title={t.topbar.switchToEnTitle}
              className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                locale === 'en'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-50'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenAbout}
            title={t.topbar.aboutTitle}
            aria-label={t.topbar.aboutTitle}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-100"
          >
            <Info className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onTriggerUpload}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:px-4"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            {t.topbar.addFiles}
          </button>
        </div>
      </header>

      {/* Secondary compact nav on mobile viewports (< md), stays well under 15% viewport height */}
      <nav
        aria-label={t.topbar.mobileNavLabel}
        className="flex items-center gap-4 overflow-x-auto border-t border-slate-100 px-4 md:hidden dark:border-slate-900"
      >
        {navItems.map((item) => {
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative py-2.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                isActive
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 dark:bg-blue-400"
                />
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
};
