'use client';

import { loginSchema, type LoginInput, type LoginResultDto } from '@forma/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Lock } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useI18n } from '@/i18n';
import { api, ApiClientError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function LoginPage() {
  const { t } = useI18n();
  const { me, isLoading, mfaPending, applyMe } = useAuth();
  const router = useRouter();
  const [serverError, setServerError] = useState<{ title?: string; message: string } | null>(null);

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  useEffect(() => {
    if (isLoading) return;
    if (mfaPending) {
      router.replace('/mfa-verify');
    } else if (me) {
      router.replace(me.mfaSetupRequired ? '/mfa-setup' : '/dashboard');
    }
  }, [isLoading, me, mfaPending, router]);

  const onSubmit = async (values: LoginInput) => {
    setServerError(null);
    try {
      const res = await api.post<LoginResultDto>('/auth/login', values, { skipCsrf: true });
      if (res.status === 'mfa_required') {
        router.push('/mfa-verify');
        return;
      }
      applyMe(res.me);
      if (res.me.mfaSetupRequired) {
        router.replace('/mfa-setup');
      } else {
        router.replace('/dashboard');
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.statusCode === 423 || err.statusCode === 429) {
          setServerError({ title: t.auth.lockoutTitle, message: err.message });
        } else if (err.statusCode === 401) {
          setServerError({ message: err.message || t.auth.invalidCredentials });
        } else {
          setServerError({ message: err.message || t.common.errorGeneric });
        }
      } else {
        setServerError({ message: t.common.errorGeneric });
      }
    }
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t.auth.loginTitle}</CardTitle>
          <CardDescription>{t.auth.loginSubtitle}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
            {serverError && (
              <Alert variant="destructive" data-testid="login-error">
                {serverError.title ? <Lock className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
                {serverError.title && <AlertTitle>{serverError.title}</AlertTitle>}
                <AlertDescription>{serverError.message}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-2">
              <Label htmlFor="email">{t.auth.emailLabel}</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder={t.auth.emailPlaceholder}
                {...form.register('email')}
              />
              {form.formState.errors.email && (
                <p className="text-xs text-destructive">{t.auth.validationEmail}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="password">{t.auth.passwordLabel}</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder={t.auth.passwordPlaceholder}
                {...form.register('password')}
              />
              {form.formState.errors.password && (
                <p className="text-xs text-destructive">{t.auth.validationPassword}</p>
              )}
            </div>

            <Button type="submit" className="w-full" disabled={form.formState.isSubmitting} data-testid="login-submit">
              {form.formState.isSubmitting ? t.auth.signingIn : t.auth.signIn}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="rounded-lg border border-border bg-card/60 px-4 py-3 text-xs text-muted-foreground">
        <div className="font-medium text-foreground mb-0.5">{t.auth.demoHintTitle}</div>
        <div>{t.auth.demoHintBody}</div>
      </div>
    </>
  );
}
