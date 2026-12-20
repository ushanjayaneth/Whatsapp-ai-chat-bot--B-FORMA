'use client';

import { BrandMark, LanguageToggle, ThemeToggle } from '@/components/brand-controls';
import { useI18n } from '@/i18n';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();

  return (
    <div className="min-h-dvh flex flex-col bg-background">
      <header className="flex items-center justify-between px-4 sm:px-6 h-14 border-b border-border bg-card">
        <div className="flex items-center gap-2.5">
          <BrandMark size="sm" />
          <span className="font-bold tracking-wide text-sm">{t.common.productName}</span>
        </div>
        <div className="flex items-center gap-1">
          <LanguageToggle />
          <ThemeToggle />
        </div>
      </header>
      <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md space-y-4">{children}</div>
      </main>
      <footer className="py-4 text-center text-xs text-muted-foreground px-4">
        {t.common.tagline}
      </footer>
    </div>
  );
}
