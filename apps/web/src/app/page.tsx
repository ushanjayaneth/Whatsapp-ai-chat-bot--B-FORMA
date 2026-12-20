'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/lib/auth';

export default function HomePage() {
  const { me, isLoading, mfaPending } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    if (mfaPending) {
      router.replace('/mfa-verify');
    } else if (!me) {
      router.replace('/login');
    } else if (me.mfaSetupRequired) {
      router.replace('/mfa-setup');
    } else {
      router.replace('/dashboard');
    }
  }, [isLoading, me, mfaPending, router]);

  return (
    <div className="min-h-dvh flex items-center justify-center bg-background p-6">
      <div className="w-full max-w-sm space-y-3">
        <Skeleton className="h-10 w-40 mx-auto" />
        <Skeleton className="h-4 w-64 mx-auto" />
      </div>
    </div>
  );
}
