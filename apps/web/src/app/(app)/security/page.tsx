'use client';

import {
  changePasswordSchema,
  MFA_REQUIRED_ROLES,
  mfaDisableSchema,
  updateProfileSchema,
  type MeDto,
  type MfaDisableInput,
  type SessionDto,
  type UpdateProfileInput,
} from '@forma/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, MonitorSmartphone, ShieldCheck, Trash2, User } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { interpolate, useI18n } from '@/i18n';
import { api, ApiClientError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDateTime } from '@/lib/utils';

export default function SecurityPage() {
  const { me, applyMe, refetchMe } = useAuth();
  const { t, locale, setLocale } = useI18n();
  const queryClient = useQueryClient();
  const [disableOpen, setDisableOpen] = useState(false);

  const sessionsQuery = useQuery<SessionDto[]>({
    queryKey: ['auth', 'sessions'],
    enabled: Boolean(me),
    queryFn: () => api.get<SessionDto[]>('/auth/sessions'),
  });

  const profileForm = useForm<UpdateProfileInput>({
    resolver: zodResolver(updateProfileSchema),
    values: { name: me?.user.name ?? '', locale: me?.user.locale ?? 'en' },
  });

  const passwordFormSchema = changePasswordSchema
    .extend({ confirmPassword: z.string().min(1) })
    .refine((v) => v.newPassword === v.confirmPassword, {
      message: t.security.passwordMismatch,
      path: ['confirmPassword'],
    });
  type PasswordFormValues = z.infer<typeof passwordFormSchema>;

  const passwordForm = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordFormSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const disableForm = useForm<MfaDisableInput>({
    resolver: zodResolver(mfaDisableSchema),
    defaultValues: { password: '', code: '' },
  });

  if (!me) return null;

  const mfaRequired = MFA_REQUIRED_ROLES.includes(me.user.role);

  const onSaveProfile = async (values: UpdateProfileInput) => {
    try {
      const updated = await api.patch<MeDto>('/auth/profile', values);
      applyMe(updated);
      if (values.locale) setLocale(values.locale);
      toast.success(t.security.profileSaved);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : t.common.errorGeneric);
    }
  };

  const onChangePassword = async (values: PasswordFormValues) => {
    try {
      const res = await api.post<{ otherSessionsEnded: number }>('/auth/password', {
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      passwordForm.reset();
      toast.success(interpolate(t.security.passwordChanged, { count: res.otherSessionsEnded }));
      void queryClient.invalidateQueries({ queryKey: ['auth', 'sessions'] });
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : t.common.errorGeneric);
    }
  };

  const onDisableMfa = async (values: MfaDisableInput) => {
    try {
      await api.post('/auth/mfa/disable', values);
      disableForm.reset();
      setDisableOpen(false);
      await refetchMe();
      toast.success(t.security.mfaDisabledToast);
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : t.common.errorGeneric);
    }
  };

  const revokeSession = async (id: string) => {
    try {
      await api.delete(`/auth/sessions/${id}`);
      toast.success(t.security.sessionRevoked);
      void queryClient.invalidateQueries({ queryKey: ['auth', 'sessions'] });
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : t.common.errorGeneric);
    }
  };

  const revokeOthers = async () => {
    try {
      await api.post('/auth/sessions/revoke-others');
      toast.success(t.security.othersRevoked);
      void queryClient.invalidateQueries({ queryKey: ['auth', 'sessions'] });
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : t.common.errorGeneric);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t.security.title}</h1>
        <p className="text-sm text-muted-foreground">{t.security.subtitle}</p>
      </div>

      {/* Profile */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <User className="h-4 w-4 text-primary" />
            {t.security.profileTitle}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={profileForm.handleSubmit(onSaveProfile)} className="grid gap-4 sm:grid-cols-2" noValidate>
            <div className="space-y-2">
              <Label htmlFor="profile-name">{t.security.nameLabel}</Label>
              <Input id="profile-name" {...profileForm.register('name')} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="profile-email">{t.security.emailLabel}</Label>
              <Input id="profile-email" value={me.user.email} disabled />
            </div>
            <div className="space-y-2 sm:col-span-2 max-w-xs">
              <Label htmlFor="profile-locale">{t.security.localeLabel}</Label>
              <select
                id="profile-locale"
                className="flex h-9 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground"
                {...profileForm.register('locale')}
              >
                <option value="en">English</option>
                <option value="si">සිංහල</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={profileForm.formState.isSubmitting}>
                {profileForm.formState.isSubmitting ? t.common.saving : t.common.save}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* MFA */}
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 text-primary" />
              {t.security.mfaTitle}
            </CardTitle>
            {mfaRequired && (
              <CardDescription>
                {interpolate(t.security.mfaRequiredNote, { role: t.common.roleNames[me.user.role] })}
              </CardDescription>
            )}
          </div>
          <Badge variant={me.user.mfaEnabled ? 'success' : 'warning'}>
            {me.user.mfaEnabled ? t.security.mfaEnabled : t.security.mfaDisabled}
          </Badge>
        </CardHeader>
        <CardContent>
          {!me.user.mfaEnabled ? (
            <Button asChild>
              <Link href="/mfa-setup">{t.security.mfaSetupButton}</Link>
            </Button>
          ) : !mfaRequired ? (
            <Dialog open={disableOpen} onOpenChange={setDisableOpen}>
              <DialogTrigger asChild>
                <Button variant="outline">{t.security.mfaDisableButton}</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{t.security.mfaDisableTitle}</DialogTitle>
                  <DialogDescription>{t.security.mfaDisableDesc}</DialogDescription>
                </DialogHeader>
                <form onSubmit={disableForm.handleSubmit(onDisableMfa)} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="disable-password">{t.security.currentPasswordLabel}</Label>
                    <Input id="disable-password" type="password" {...disableForm.register('password')} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="disable-code">{t.security.mfaDisableCode}</Label>
                    <Input id="disable-code" className="font-mono" {...disableForm.register('code')} />
                  </div>
                  <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => setDisableOpen(false)}>
                      {t.common.cancel}
                    </Button>
                    <Button type="submit" variant="destructive" disabled={disableForm.formState.isSubmitting}>
                      {t.security.mfaDisableButton}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          ) : null}
        </CardContent>
      </Card>

      {/* Change Password */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4 text-primary" />
            {t.security.passwordTitle}
          </CardTitle>
          <CardDescription>{t.security.passwordSubtitle}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={passwordForm.handleSubmit(onChangePassword)} className="space-y-4 max-w-md" noValidate>
            <div className="space-y-2">
              <Label htmlFor="current-password">{t.security.currentPasswordLabel}</Label>
              <Input
                id="current-password"
                type="password"
                autoComplete="current-password"
                {...passwordForm.register('currentPassword')}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-password">{t.security.newPasswordLabel}</Label>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                {...passwordForm.register('newPassword')}
              />
              {passwordForm.formState.errors.newPassword && (
                <p className="text-xs text-destructive">{passwordForm.formState.errors.newPassword.message}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-password">{t.security.confirmPasswordLabel}</Label>
              <Input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                {...passwordForm.register('confirmPassword')}
              />
              {passwordForm.formState.errors.confirmPassword && (
                <p className="text-xs text-destructive">{passwordForm.formState.errors.confirmPassword.message}</p>
              )}
            </div>
            <Button type="submit" disabled={passwordForm.formState.isSubmitting}>
              {t.security.updatePassword}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Active Sessions */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <MonitorSmartphone className="h-4 w-4 text-primary" />
              {t.security.sessionsTitle}
            </CardTitle>
            <CardDescription>{t.security.sessionsSubtitle}</CardDescription>
          </div>
          {sessionsQuery.data && sessionsQuery.data.length > 1 && (
            <Button variant="outline" size="sm" onClick={revokeOthers}>
              {t.security.revokeOthers}
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-3">
          {sessionsQuery.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : (
            sessionsQuery.data?.map((session, idx) => (
              <div key={session.id}>
                {idx > 0 && <Separator className="mb-3" />}
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium truncate max-w-[360px]">
                        {session.userAgent || t.security.unknownDevice}
                      </span>
                      {session.current && <Badge variant="success">{t.security.currentBadge}</Badge>}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {session.ip || t.security.ipUnknown} · {t.security.lastSeen}:{' '}
                      {formatDateTime(session.lastSeenAt, locale, me.tenant?.timezone ?? 'Asia/Colombo')} ·{' '}
                      {t.security.expires}:{' '}
                      {formatDateTime(session.expiresAt, locale, me.tenant?.timezone ?? 'Asia/Colombo')}
                    </div>
                  </div>
                  {!session.current && (
                    <Button variant="ghost" size="sm" onClick={() => revokeSession(session.id)} className="self-start sm:self-center">
                      <Trash2 className="h-4 w-4 text-destructive" />
                      <span>{t.security.revoke}</span>
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
