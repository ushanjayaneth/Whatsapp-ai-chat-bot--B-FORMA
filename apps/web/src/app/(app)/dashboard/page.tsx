'use client';

import type { DashboardDto } from '@forma/shared';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Info,
  MessageSquare,
  Package,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { interpolate, useI18n } from '@/i18n';
import { api, ApiClientError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function DashboardPage() {
  const { me, hasPermission } = useAuth();
  const { t } = useI18n();
  const canViewDashboard = hasPermission('dashboard:view');

  const query = useQuery<DashboardDto, ApiClientError>({
    queryKey: ['dashboard'],
    enabled: Boolean(me) && canViewDashboard,
    retry: false,
    queryFn: () => api.get<DashboardDto>('/dashboard'),
  });

  if (!me) return null;

  const isEndpointMissing = query.error instanceof ApiClientError && query.error.statusCode === 404;
  const data = query.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t.dashboard.title}</h1>
          <p className="text-sm text-muted-foreground">
            {interpolate(t.dashboard.subtitle, {
              name: me.user.name,
              role: t.common.roleNames[me.user.role],
            })}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">
            {me.tenant ? `${t.dashboard.tenantBadge}: ${me.tenant.name}` : t.dashboard.platformBadge}
          </Badge>
          {me.simulatorEnabled && <Badge variant="simulated">{t.common.simulated}</Badge>}
        </div>
      </div>

      {canViewDashboard && query.isLoading && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ))}
        </div>
      )}

      {canViewDashboard && data && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-primary" />
                {t.dashboard.kpiConversations}
              </CardDescription>
              <CardTitle className="text-3xl tabular-nums">{data.counts.openConversations}</CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              {t.dashboard.kpiAwaitingHuman}: {data.counts.humanActiveConversations}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-2">
                <Package className="h-4 w-4 text-primary" />
                {t.dashboard.kpiProducts}
              </CardDescription>
              <CardTitle className="text-3xl tabular-nums">{data.counts.activeProducts}</CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              {t.dashboard.kpiLowStock}: {data.counts.lowStockVariants}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                {t.dashboard.kpiCustomers}
              </CardDescription>
              <CardTitle className="text-3xl tabular-nums">{data.counts.customers}</CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              {t.dashboard.kpiMessages7d}: {data.counts.messages7d}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                {t.dashboard.kpiAiRequests7d}
              </CardDescription>
              <CardTitle className="text-3xl tabular-nums">{data.ai.requests7d}</CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground flex items-center gap-2">
              <span>{t.dashboard.kpiWaAccounts}: {data.whatsapp.enabledAccounts}/{data.whatsapp.accounts}</span>
              {data.ai.salesAgent?.simulated && <Badge variant="simulated">{t.common.simulated}</Badge>}
            </CardContent>
          </Card>
        </div>
      )}

      {isEndpointMissing && (
        <Alert>
          <Info className="h-4 w-4" />
          <AlertTitle>{t.dashboard.pendingBackendTitle}</AlertTitle>
          <AlertDescription>{t.dashboard.pendingBackendBody}</AlertDescription>
        </Alert>
      )}

      {canViewDashboard && query.error && !isEndpointMissing && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>{query.error.message}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Boxes className="h-4 w-4 text-primary" />
              {t.dashboard.foundationStatusTitle}
            </CardTitle>
            <CardDescription>{t.dashboard.currencyNote}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {[t.dashboard.statusAuth, t.dashboard.statusRls, t.dashboard.statusWeb].map((label) => (
              <div key={label} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{label}</span>
                </span>
                <Badge variant="success">{t.dashboard.statusActive}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 text-primary" />
              {t.dashboard.quickActionsTitle}
            </CardTitle>
            <CardDescription>
              {interpolate(t.dashboard.permissionsCount, { count: me.permissions.length })}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">{t.dashboard.manageSecurityDesc}</p>
            <Button asChild variant="outline" className="w-full sm:w-auto">
              <Link href="/security">
                {t.dashboard.manageSecurity}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
