'use client';

/**
 * Kit visual da categoria Sistema: selo de situação (ponto + rótulo), tempo de atividade e
 * datas relativas. A composição (Panel, KpiStrip, DataTable) é a mesma de Marketing e Financeiro.
 */
import { COMPONENT_STATE_LABELS, type ComponentState } from '@movivo/shared';

import { cn } from '@/lib/utils';

export const STATE_DOT: Record<ComponentState, string> = {
  OK: 'bg-[#0a7d52] dark:bg-verde-pulso',
  DEGRADED: 'bg-amber-500',
  DOWN: 'bg-coral',
  IDLE: 'bg-muted-foreground/60',
  NOT_CONFIGURED: 'bg-muted-foreground/40',
};

const STATE_TEXT: Record<ComponentState, string> = {
  OK: 'text-emerald-700 dark:text-emerald-300',
  DEGRADED: 'text-amber-700 dark:text-amber-300',
  DOWN: 'text-[#b4441f] dark:text-coral',
  IDLE: 'text-muted-foreground',
  NOT_CONFIGURED: 'text-muted-foreground',
};

export function StateDot({ state, pulse = false }: { state: ComponentState; pulse?: boolean }) {
  return (
    <span aria-hidden="true" className="relative inline-flex size-2 shrink-0">
      {pulse && state === 'OK' ? (
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#0a7d52]/50 motion-reduce:hidden dark:bg-verde-pulso/50" />
      ) : null}
      <span className={cn('relative inline-flex size-2 rounded-full', STATE_DOT[state])} />
    </span>
  );
}

export function StateLabel({ state, className }: { state: ComponentState; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs font-medium',
        STATE_TEXT[state],
        className,
      )}
    >
      <StateDot state={state} />
      {COMPONENT_STATE_LABELS[state]}
    </span>
  );
}

/** 93784 s → "1 d 2 h". */
export function uptime(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days) return `${days} d ${hours} h`;
  if (hours) return `${hours} h ${minutes} min`;
  return `${minutes} min`;
}

export function relativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return 'nunca';
  const seconds = Math.round((now - new Date(iso).getTime()) / 1000);
  if (seconds < -59) {
    const ahead = Math.round(-seconds / 60);
    if (ahead < 60) return `em ${ahead} min`;
    const hours = Math.round(ahead / 60);
    return hours < 48 ? `em ${hours} h` : `em ${Math.round(hours / 24)} dias`;
  }
  if (seconds < 60) return 'agora';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `há ${hours} h`;
  return `há ${Math.round(hours / 24)} dias`;
}

const integer = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
export const num = (value: number | null | undefined) =>
  value === null || value === undefined ? '—' : integer.format(value);
export const ms = (value: number | null | undefined) =>
  value === null || value === undefined ? '—' : `${integer.format(value)} ms`;

/** Nome em português das ações e registros da trilha (dicionário em `@movivo/shared`). */
export { auditActionLabel as actionLabel, auditEntityLabel as entityLabel } from '@movivo/shared';
