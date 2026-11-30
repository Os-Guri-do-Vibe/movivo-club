'use client';

/**
 * Contagem de casos abertos da Fila do Profissional e dos Alertas (sino do cabeçalho e selos do menu). Um só
 * `fetch` periódico alimenta os dois; falha de rede mantém o último número (nunca zera).
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { ExceptionsSummary } from '@movivo/shared';

import { getExceptionsSummary } from '@/lib/control-center-api';

const POLL_MS = 60_000;
const EMPTY: ExceptionsSummary = {
  open: 0,
  urgent: 0,
  queue: { open: 0, urgent: 0 },
  alerts: { open: 0, urgent: 0 },
  unread: 0,
  readAt: null,
};

interface SummaryContext {
  summary: ExceptionsSummary;
  /** Relê agora (ao abrir o sino), sem esperar a próxima rodada. */
  refresh: () => Promise<void>;
  /** Troca o resumo pelo que o servidor devolveu (ex.: depois de "marcar todas como lidas"). */
  replace: (summary: ExceptionsSummary) => void;
}

const Context = createContext<SummaryContext>({
  summary: EMPTY,
  refresh: () => Promise.resolve(),
  replace: () => undefined,
});

export function ExceptionsSummaryProvider({ children }: { children: ReactNode }) {
  const [summary, setSummary] = useState<ExceptionsSummary>(EMPTY);

  const refresh = useCallback(
    (signal?: AbortSignal) =>
      getExceptionsSummary(signal)
        .then(setSummary)
        .catch(() => undefined),
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    const timer = setInterval(() => void refresh(controller.signal), POLL_MS);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [refresh]);

  // Função estável: quem relê ao abrir o sino não dispara de novo a cada resumo novo.
  const refreshNow = useCallback(() => refresh(), [refresh]);
  const value = useMemo(
    () => ({ summary, refresh: refreshNow, replace: setSummary }),
    [summary, refreshNow],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useExceptionsSummary(): ExceptionsSummary {
  return useContext(Context).summary;
}

export function useExceptionsSummaryActions(): Pick<SummaryContext, 'refresh' | 'replace'> {
  const { refresh, replace } = useContext(Context);
  return { refresh, replace };
}
