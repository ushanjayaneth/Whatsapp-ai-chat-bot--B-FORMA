'use client';

import {
  Banknote,
  Bell,
  BookOpen,
  Box,
  Boxes,
  Building2,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  PhoneCall,
  RotateCcw,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
  UserCog,
  Users,
  BarChart3,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BrandMark, LanguageToggle, ThemeToggle } from '@/components/brand-controls';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { NAV_ITEMS, NAV_SECTIONS, type NavIconName, type NavItemConfig } from '@/config/navigation';
import { interpolate, useI18n } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';

const ICONS: Record<NavIconName, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  MessageSquare,
  Users,
  Package,
  Boxes,
  ShoppingBag,
  Box,
  Truck,
  RotateCcw,
  Banknote,
  Sparkles,
  PhoneCall,
  GraduationCap,
  BookOpen,
  BarChart3,
  UserCog,
  Settings,
  ShieldCheck,
  ScrollText,
  Building2,
};

function canSeeNavItem(
  item: NavItemConfig,
  role: string,
  hasPermission: (p: NonNullable<NavItemConfig['permission']>) => boolean,
): boolean {
  if (item.platformOnly && role !== 'SUPER_ADMIN') return false;
  if (item.tenantOnly && role === 'SUPER_ADMIN') return false;
  if (item.permission && !hasPermission(item.permission)) return false;
  return true;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { me, isLoading, mfaPending, hasPermission, logout } = useAuth();
  const { t } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (isLoading) return;
    if (mfaPending) {
      router.replace('/mfa-verify');
      return;
    }
    if (!me) {
      router.replace('/login');
      return;
    }
    if (me.mfaSetupRequired && pathname !== '/mfa-setup') {
      router.replace('/mfa-setup');
    }
  }, [isLoading, mfaPending, me, pathname, router]);

  if (isLoading || !me || me.mfaSetupRequired) {
    return (
      <div className="min-h-dvh flex bg-background">
        <div className="hidden lg:flex w-64 flex-col bg-sidebar p-4 gap-3 border-r border-sidebar-border">
          <Skeleton className="h-8 w-36 bg-white/10" />
          <Skeleton className="h-8 w-full bg-white/10 mt-4" />
          <Skeleton className="h-8 w-full bg-white/10" />
          <Skeleton className="h-8 w-full bg-white/10" />
        </div>
        <div className="flex-1 flex flex-col">
          <div className="h-14 border-b border-border bg-card px-4 flex items-center justify-between">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-8 w-24" />
          </div>
          <div className="p-6 space-y-4">
            <Skeleton className="h-8 w-56" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-14 items-center justify-between border-b border-sidebar-border px-4">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <BrandMark size="sm" />
          <div className="leading-tight">
            <div className="text-sm font-bold tracking-wide">{t.common.brand}</div>
            <div className="text-[11px] text-sidebar-muted">AI Sales</div>
          </div>
        </Link>
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden text-sidebar-foreground hover:bg-white/10"
          onClick={() => setMobileOpen(false)}
          aria-label={t.nav.closeMenu}
        >
          <X className="h-5 w-5" />
        </Button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
        {NAV_SECTIONS.map((sectionKey) => {
          const items = NAV_ITEMS.filter(
            (item) => item.section === sectionKey && canSeeNavItem(item, me.user.role, hasPermission),
          );
          if (!items.length) return null;
          return (
            <div key={sectionKey} className="space-y-1">
              <div className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-sidebar-muted">
                {t.nav.sections[sectionKey]}
              </div>
              {items.map((item) => {
                const Icon = ICONS[item.icon];
                const label = t.nav.items[item.id];
                const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
                if (item.status === 'planned') {
                  return (
                    <div
                      key={item.id}
                      aria-disabled="true"
                      className="flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-sm text-sidebar-muted/70 cursor-not-allowed select-none"
                      title={t.common.comingLater}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon className="h-4 w-4 shrink-0 opacity-60" />
                        <span className="truncate">{label}</span>
                      </span>
                      {item.plannedPhase && (
                        <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-sidebar-muted">
                          {interpolate(t.common.phaseTag, { phase: item.plannedPhase })}
                        </span>
                      )}
                    </div>
                  );
                }
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    className={cn(
                      'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-sidebar-accent text-emerald-400 ring-1 ring-inset ring-emerald-500/30'
                        : 'text-sidebar-foreground/85 hover:bg-white/5 hover:text-sidebar-foreground',
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{label}</span>
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="border-t border-sidebar-border p-3">
        <div className="rounded-lg bg-white/5 px-3 py-2 text-xs">
          <div className="truncate font-semibold text-sidebar-foreground">
            {me.tenant ? me.tenant.name : t.dashboard.platformBadge}
          </div>
          <div className="truncate text-sidebar-muted">{t.common.roleNames[me.user.role]}</div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh flex bg-background text-foreground">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-sidebar-border sticky top-0 h-dvh">
        {renderSidebarContent()}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60" onClick={() => setMobileOpen(false)} aria-hidden="true" />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full shadow-xl">{renderSidebarContent()}</aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-border bg-card/95 backdrop-blur px-3 sm:px-6">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label={t.nav.openMenu}
              data-testid="mobile-menu-button"
            >
              <Menu className="h-5 w-5" />
            </Button>
            {me.simulatorEnabled && (
              <Badge variant="simulated" className="hidden sm:inline-flex" data-testid="simulated-badge">
                {t.common.simulated}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-1 sm:gap-2">
            <LanguageToggle />
            <ThemeToggle />

            <Popover>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={t.common.notifications}>
                  <Bell className="h-4 w-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent>
                <div className="space-y-2">
                  <div className="text-sm font-semibold">{t.common.notifications}</div>
                  <p className="text-xs text-muted-foreground">{t.common.noNotifications}</p>
                </div>
              </PopoverContent>
            </Popover>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-2 px-2 max-w-[160px] sm:max-w-[220px]">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                    {me.user.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="hidden sm:inline truncate text-sm font-medium">{me.user.name}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="font-normal">
                  <div className="flex flex-col space-y-1">
                    <p className="text-sm font-medium leading-none">{me.user.name}</p>
                    <p className="text-xs leading-none text-muted-foreground truncate">{me.user.email}</p>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/security" className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4" />
                    <span>{t.nav.items.security}</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleLogout} data-testid="sign-out-button">
                  <LogOut className="h-4 w-4" />
                  <span>{t.common.signOut}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
