import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { configResponseSchema, type ConfigResponse } from '@oct/shared';
import { ApiError, apiWithin, SLOW_TIMEOUT_MS } from '../api/client';
import { BootState } from './BootState';

const ConfigContext = createContext<ConfigResponse | null>(null);

/** Loads GET /api/config; children render only when it is available. */
export function ConfigProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<ConfigResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  // A new try cancels the previous one.
  const attempt = useRef<AbortController>(undefined);
  const load = useCallback(() => {
    attempt.current?.abort();
    attempt.current = new AbortController();
    const { signal } = attempt.current;
    apiWithin(
      SLOW_TIMEOUT_MS,
      '/api/config',
      configResponseSchema,
      signal,
    ).then(
      (loaded) => {
        if (!signal.aborted) setConfig(loaded);
      },
      (err) => {
        if (signal.aborted) return;
        setError(err instanceof ApiError ? err : new ApiError(0, 'internal'));
      },
    );
  }, []);

  useEffect(() => {
    load();
    return () => attempt.current?.abort();
  }, [load]);

  const retry = useCallback(() => {
    setError(null);
    load();
  }, [load]);

  if (!config)
    return <BootState error={error} onRetry={retry} onAutoRetry={load} />;
  return <ConfigContext value={config}>{children}</ConfigContext>;
}

export function useConfig() {
  const config = useContext(ConfigContext);
  if (!config) throw new Error('useConfig outside ConfigProvider');
  return config;
}
