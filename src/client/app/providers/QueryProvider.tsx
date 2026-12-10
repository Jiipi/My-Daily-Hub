import React, { useEffect, useRef, useState } from 'react';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuth } from './AuthProvider';

function isUnauthorizedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401;
}

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const { markUnauthenticated, authenticated } = useAuth();
  const onUnauthRef = useRef(markUnauthenticated);
  onUnauthRef.current = markUnauthenticated;

  const [queryClient] = useState(
    () =>
      new QueryClient({
        queryCache: new QueryCache({
          onError: (err) => {
            if (isUnauthorizedError(err)) {
              onUnauthRef.current();
            }
          }
        }),
        mutationCache: new MutationCache({
          onError: (err) => {
            if (isUnauthorizedError(err)) {
              onUnauthRef.current();
            }
          }
        }),
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            refetchOnWindowFocus: true,
            refetchOnReconnect: true,
            retry: (failureCount, error) => {
              if (isUnauthorizedError(error)) return false;
              return failureCount < 1;
            }
          }
        }
      })
  );

  useEffect(() => {
    if (!authenticated) {
      queryClient.clear();
    }
  }, [authenticated, queryClient]);

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
