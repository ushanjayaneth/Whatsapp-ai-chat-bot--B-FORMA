'use client';

import type { Locale } from '@forma/shared';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authDict } from './auth';
import { commonDict } from './common';
import { dashboardDict } from './dashboard';
import { navDict } from './nav';
import { securityDict } from './security';

export const dictionaries = {
  en: {
    common: commonDict.en,
    auth: authDict.en,
    nav: navDict.en,
    dashboard: dashboardDict.en,
    security: securityDict.en,
  },
  si: {
    common: commonDict.si,
    auth: authDict.si,
    nav: navDict.si,
    dashboard: dashboardDict.si,
    security: securityDict.si,
  },
} as const;

export type Dict = (typeof dictionaries)['en'];

export function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) =>
    key in vars ? String(vars[key]) : `{{${key}}}`,
  );
}

const STORAGE_KEY = 'forma_locale';

interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Dict;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>('en');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'si') {
        setLocaleState(saved);
        document.documentElement.lang = saved;
      }
    } catch {
      // Ignore storage failures in restricted contexts.
    }
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    document.documentElement.lang = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage failures.
    }
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t: dictionaries[locale] as Dict,
    }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within I18nProvider');
  return ctx;
}
