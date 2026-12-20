'use client';

import { mfaEnableSchema, type MfaEnabledDto, type MfaEnableInput, type MfaSetupDto } from '@forma/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, CheckCircle2, Copy, Download, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useI18n } from '@/i18n';
import { api, ApiClientError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function MfaSetupPage() {
  const { t } = useI18n();
  const { me, isLoading, refetchMe } = useAuth();
  const router = useRouter();

  const [setup, setSetup] = useState<MfaSetupDto | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [confirmedSaved, setConfirmedSaved] = useState(false);

  const form = useForm<MfaEnableInput>({
    resolver: zodResolver(mfaEnableSchema),
    defaultValues: { code: '' },
  });

  useEffect(() => {
    if (isLoading) return;
    if (!me) {
      router.replace('/login');
      return;
    }
    if (me.user.mfaEnabled && !recoveryCodes) {
      return;
    }
    let active = true;
    api
      .post<MfaSetupDto>('/auth/mfa/setup')
      .then((res) => {
        if (active) setSetup(res);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setSetupError(err instanceof ApiClientError ? err.message : t.common.errorGeneric);
      });
    return () => {
      active = false;
    };
  }, [isLoading, me, recoveryCodes, router, t.common.errorGeneric]);

  const onEnable = async (values: MfaEnableInput) => {
    setSetupError(null);
    try {
      const res = await api.post<MfaEnabledDto>('/auth/mfa/enable', values);
      setRecoveryCodes(res.recoveryCodes);
      await refetchMe();
    } catch (err) {
      setSetupError(err instanceof ApiClientError ? err.message : t.common.errorGeneric);
    }
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t.common.copied);
    } catch {
      toast.error(t.common.errorGeneric);
    }
  };

  const downloadCodes = () => {
    if (!recoveryCodes) return;
    const blob = new Blob([recoveryCodes.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = t.auth.mfaDownloadName;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (recoveryCodes) {
    return (
      <Card>
        <CardHeader>
          <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <CardTitle>{t.auth.mfaRecoveryTitle}</CardTitle>
          <CardDescription>{t.auth.mfaRecoverySubtitle}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert variant="warning">
            <ShieldAlert className="h-4 w-4" />
            <AlertDescription>{t.auth.mfaRecoveryWarning}</AlertDescription>
          </Alert>

          <div
            className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-muted/50 p-4 font-mono text-sm"
            data-testid="recovery-codes"
          >
            {recoveryCodes.map((code) => (
              <div key={code} className="text-center tracking-wider">
                {code}
              </div>
            ))}
          </div>

          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1" onClick={() => copyText(recoveryCodes.join('\n'))}>
              <Copy className="h-4 w-4" />
              {t.common.copy}
            </Button>
            <Button type="button" variant="outline" className="flex-1" onClick={downloadCodes}>
              <Download className="h-4 w-4" />
              {t.common.download}
            </Button>
          </div>

          <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
            <input
              type="checkbox"
              checked={confirmedSaved}
              onChange={(e) => setConfirmedSaved(e.target.checked)}
              className="h-4 w-4 accent-emerald-600"
            />
            <span>{t.auth.mfaRecoveryConfirm}</span>
          </label>

          <Button
            type="button"
            className="w-full"
            disabled={!confirmedSaved}
            onClick={() => router.replace('/dashboard')}
            data-testid="mfa-recovery-continue"
          >
            {t.common.continue}
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (me?.user.mfaEnabled) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t.auth.mfaSetupTitle}</CardTitle>
          <CardDescription>{t.auth.mfaAlreadyEnabled}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button className="w-full" onClick={() => router.replace('/dashboard')}>
            {t.common.continue}
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <CardTitle>{t.auth.mfaSetupTitle}</CardTitle>
        <CardDescription>{t.auth.mfaSetupSubtitle}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {setupError && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>{t.common.errorGeneric}</AlertTitle>
            <AlertDescription>{setupError}</AlertDescription>
          </Alert>
        )}

        <div className="space-y-3">
          <p className="text-sm font-medium">{t.auth.mfaSetupStep1}</p>
          {setup ? (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-white p-4">
              {/* Data URL from our own API */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={setup.qrDataUrl} alt="MFA QR code" className="h-44 w-44" data-testid="mfa-qr" />
            </div>
          ) : (
            <Skeleton className="h-48 w-48 mx-auto" />
          )}

          {setup && (
            <div className="space-y-1.5">
              <p className="text-xs text-muted-foreground">{t.auth.mfaSetupStep1Alt}</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 rounded-md border border-border bg-muted px-3 py-2 text-xs font-mono break-all">
                  {setup.secret}
                </code>
                <Button type="button" variant="outline" size="icon" onClick={() => copyText(setup.secret)} aria-label={t.common.copy}>
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </div>

        <form onSubmit={form.handleSubmit(onEnable)} className="space-y-3" noValidate>
          <div className="space-y-2">
            <Label htmlFor="mfa-code">{t.auth.mfaSetupStep2}</Label>
            <Input
              id="mfa-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="123456"
              className="font-mono tracking-widest text-center text-base"
              {...form.register('code')}
            />
            {form.formState.errors.code && (
              <p className="text-xs text-destructive">{t.auth.validationCode6}</p>
            )}
          </div>

          <Button type="submit" className="w-full" disabled={!setup || form.formState.isSubmitting} data-testid="mfa-enable-submit">
            {form.formState.isSubmitting ? t.auth.mfaEnabling : t.auth.mfaEnableButton}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
