'use client';

import type { MeDto, Permission } from '@forma/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo } from 'react';
import { api, ApiClientError, setCsrfToken } from './api';
import { useI18n } from '@/i18n';

interface AuthContextValue {
  me: MeDto | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  mfaPending: boolean;
  hasPermission: (permission: Permission) => boolean;
  refetchMe: () => Promise<MeDto | null>;
  applyMe: (me: MeDto | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AUTH_QUERY_KEY = ['auth', 'me'] as const;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { setLocale } = useI18n();

  const query = useQuery<MeDto | null, ApiClientError>({
    queryKey: AUTH_QUERY_KEY,
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      try {
        const me = await api.get<MeDto>('/auth/me');
        setCsrfToken(me.csrfToken);
        return me;
      } catch (err) {
        if (err instanceof ApiClientError && (err.statusCode === 401 || err.statusCode === 403)) {
          setCsrfToken(null);
          // 403 with mfa_required means session exists waiting for MFA verification
          if (err.statusCode === 403 && err.error === 'mfa_required') {
            throw err;
          }
          return null;
        }
        throw err;
      }
    },
  });

  const mfaPending =
    query.error instanceof ApiClientError &&
    query.error.statusCode === 403 &&
    query.error.error === 'mfa_required';

  const me = query.data ?? null;

  useEffect(() => {
    if (me?.user.locale) {
      setLocale(me.user.locale);
    }
  }, [me?.user.locale, setLocale]);

  const applyMe = useCallback(
    (next: MeDto | null) => {
      setCsrfToken(next?.csrfToken ?? null);
      queryClient.setQueryData(AUTH_QUERY_KEY, next);
      if (next?.user.locale) {
        setLocale(next.user.locale);
      }
    },
    [queryClient, setLocale],
  );

  const refetchMe = useCallback(async () => {
    const result = await query.refetch();
    return result.data ?? null;
  }, [query]);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', undefined, { skipCsrf: true });
    } catch {
      // Clear local session state even if server already expired it.
    }
    setCsrfToken(null);
    queryClient.setQueryData(AUTH_QUERY_KEY, null);
    queryClient.clear();
  }, [queryClient]);

  const hasPermission = useCallback(
    (permission: Permission) => Boolean(me?.permissions.includes(permission)),
    [me],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      me,
      isLoading: query.isLoading,
      isAuthenticated: Boolean(me),
      mfaPending,
      hasPermission,
      refetchMe,
      applyMe,
      logout,
    }),
    [me, query.isLoading, mfaPending, hasPermission, refetchMe, applyMe, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
