'use client';

import type { MouseEvent, ReactNode } from 'react';
import Link from 'next/link';

import type { SubscriptionPlanId } from '@movivo/shared';

import { cn } from '@/lib/utils';
import {
  trackLandingEvent,
  type LandingCtaEvent,
  type LandingEvent,
} from '@/lib/landing/analytics';
import { selectPlan, useSelectedPlan } from '@/lib/landing/plan-selection';
import { anamnesisHref } from '@/lib/landing/pricing';

import styles from './button.module.css';

type Variant = 'primary' | 'secondary';

type SharedProps = {
  children: ReactNode;
  variant?: Variant;
  size?: 'default' | 'compact';
  /** `block`: largura total só no mobile; `full`: sempre largura total. */
  width?: 'auto' | 'block' | 'full';
  /** Seções claras: borda e hover do secundário ajustados ao fundo Névoa. */
  onLight?: boolean;
  arrow?: boolean;
  className?: string;
};

export function buttonClassName({
  variant = 'primary',
  size = 'default',
  width = 'auto',
  onLight = false,
  className,
}: Omit<SharedProps, 'children' | 'arrow'>): string {
  return cn(
    styles.button,
    variant === 'primary' ? styles.primary : styles.secondary,
    size === 'compact' && styles.compact,
    width === 'block' && styles.block,
    width === 'full' && styles.fullWidth,
    onLight && styles.onLight,
    className,
  );
}

export function ArrowIcon() {
  return (
    <svg className={styles.arrow} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M4 10h11.5M11 5.5 15.5 10 11 14.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

type PulseLinkProps = SharedProps & {
  href: string;
  event?: LandingEvent;
  /** `false` quando quem chama já rastreia o clique (com propriedades próprias). */
  trackClick?: boolean;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
  ariaLabel?: string;
};

/** Link com a pele do Pulse Button. Rotas internas usam `next/link`; âncoras, `<a>`. */
export function PulseLink({
  href,
  event,
  trackClick = true,
  onClick,
  ariaLabel,
  children,
  arrow = true,
  ...style
}: PulseLinkProps) {
  function handleClick(clickEvent: MouseEvent<HTMLAnchorElement>) {
    if (event && trackClick) trackLandingEvent(event);
    onClick?.(clickEvent);
  }

  const content = (
    <>
      <span>{children}</span>
      {arrow ? <ArrowIcon /> : null}
    </>
  );
  const shared = {
    className: buttonClassName(style),
    onClick: handleClick,
    'aria-label': ariaLabel,
    'data-analytics-event': event,
  };

  return href.startsWith('/') ? (
    <Link href={href} {...shared}>
      {content}
    </Link>
  ) : (
    <a href={href} {...shared}>
      {content}
    </a>
  );
}

type TrialCtaProps = SharedProps & {
  event: LandingCtaEvent;
  /** Plano fixo (cartão da oferta). Sem ele, vale o escolhido nesta visita ou o mensal. */
  plan?: SubscriptionPlanId;
  /** Complemento só para leitor de tela (ex.: tradução de um rótulo em inglês). */
  srSuffix?: string;
  /** Rastreamento adicional do chamador (ex.: `pricing_select_*`). */
  onTrack?: () => void;
};

/** Plano dos CTAs sem período escolhido: o mensal (o período pode ser trocado no checkout). */
const DEFAULT_TRIAL_PLAN: SubscriptionPlanId = 'MONTHLY';

/**
 * CTA de início do trial: SEMPRE leva direto à anamnese (`/anamnese?plano=ID`, que persiste
 * o plano na sessão). Plano: o fixo do cartão da oferta → o escolhido nesta visita → o mensal.
 * `form_started` (evento de funil da US-1.5) dispara em todo clique, que sempre vai à anamnese.
 */
export function TrialCta({ event, plan, srSuffix, onTrack, children, ...rest }: TrialCtaProps) {
  const selected = useSelectedPlan();
  const target = plan ?? selected ?? DEFAULT_TRIAL_PLAN;

  function handleClick() {
    onTrack?.();
    trackLandingEvent(event, { plan: target });
    selectPlan(target);
    trackLandingEvent('form_started', { plan: target });
  }

  return (
    <PulseLink
      href={anamnesisHref(target)}
      event={event}
      trackClick={false}
      onClick={handleClick}
      {...rest}
    >
      {children}
      {srSuffix ? <span className="sr-only">{srSuffix}</span> : null}
    </PulseLink>
  );
}
