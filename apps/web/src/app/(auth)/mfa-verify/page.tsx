'use client';

import { mfaCodeSchema, type LoginResultDto, type MfaCodeInput } from '@forma/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useI18n } from '@/i18n';
import { api, ApiClientError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function MfaVerifyPage() {
  const { t } = useI18n();
  const { applyMe, logout } = useAuth();
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<MfaCodeInput>({
    resolver: zodResolver(mfaCodeSchema),
    defaultValues: { code: '' },
  });

  const onSubmit = async (values: MfaCodeInput) => {
    setServerError(null);
    try {
      const res = await api.post<LoginResultDto>('/auth/mfa/verify', values, { skipCsrf: true });
      if (res.status === 'ok') {
        applyMe(res.me);
        router.replace(res.me.mfaSetupRequired ? '/mfa-setup' : '/dashboard');
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError(err.message);
      } else {
        setServerError(t.common.errorGeneric);
      }
    }
  };

  const handleBackToLogin = async () => {
    await logout();
    router.replace('/login');
  };

  return (
    <Card>
      <CardHeader>
        <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <CardTitle>{t.auth.mfaVerifyTitle}</CardTitle>
        <CardDescription>{t.auth.mfaVerifySubtitle}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {serverError && (
            <Alert variant="destructive" data-testid="mfa-verify-error">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-2">
            <Label htmlFor="code">{t.auth.mfaCodeLabel}</Label>
            <Input
              id="code"
              type="text"
              inputMode="text"
              autoComplete="one-time-code"
              placeholder={t.auth.mfaCodePlaceholder}
              className="font-mono tracking-widest text-center text-base"
              {...form.register('code')}
            />
            {form.formState.errors.code && (
              <p className="text-xs text-destructive">{t.auth.validationCode}</p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting} data-testid="mfa-verify-submit">
            {form.formState.isSubmitting ? t.auth.verifying : t.auth.verifyButton}
          </Button>

          <Button type="button" variant="ghost" className="w-full" onClick={handleBackToLogin}>
            {t.auth.backToLogin}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
