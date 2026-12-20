'use client';

import type { Locale } from '@forma/shared';
import { Globe, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useI18n } from '@/i18n';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export function LanguageToggle({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale } = useI18n();
  const { isAuthenticated, applyMe, me } = useAuth();

  const changeLocale = async (next: Locale) => {
    setLocale(next);
    if (isAuthenticated && me && me.user.locale !== next) {
      try {
        const updated = await api.patch('/auth/profile', { locale: next });
        applyMe(updated as typeof me);
      } catch {
        // Keep local preference even if profile sync fails.
      }
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={compact ? 'icon' : 'sm'}
          aria-label="Switch language"
          data-testid="language-toggle"
        >
          <Globe className="h-4 w-4" />
          {!compact && <span className="uppercase text-xs font-semibold">{locale === 'si' ? 'සිං' : 'EN'}</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[9rem]">
        <DropdownMenuItem onClick={() => changeLocale('en')} data-testid="lang-en">
          <span className={locale === 'en' ? 'font-semibold text-primary' : ''}>English</span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => changeLocale('si')} data-testid="lang-si">
          <span lang="si" className={locale === 'si' ? 'font-semibold text-primary' : ''}>
            සිංහල
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted && resolvedTheme === 'dark';

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      data-testid="theme-toggle"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}

export function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const dim = size === 'sm' ? 'h-7 w-7 text-sm' : size === 'lg' ? 'h-11 w-11 text-xl' : 'h-8 w-8 text-base';
  return (
    <span
      className={`inline-flex ${dim} shrink-0 items-center justify-center rounded-lg bg-emerald-600/15 text-emerald-500 ring-1 ring-inset ring-emerald-500/40 font-extrabold`}
      aria-hidden="true"
    >
      F
    </span>
  );
}
