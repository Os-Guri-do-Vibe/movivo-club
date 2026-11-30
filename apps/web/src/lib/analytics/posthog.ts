/**
 * Ponto único de carga do PostHog no navegador.
 *
 * O SDK só é baixado e inicializado quando (1) existe chave válida e (2) a pessoa aceitou
 * cookies de análise. Sem os dois, nada sai do navegador. Se a pessoa retirar o
 * consentimento depois, a captura para na hora e os identificadores locais são apagados.
 */
import type { PostHog } from 'posthog-js';

import { sanitizeAnalyticsProperties } from '@/lib/analytics-privacy';
import { CONSENT_EVENT, hasAnalyticsConsent, type CookieConsent } from '@/lib/consent';
import { publicEnv } from '@/lib/env';

let client: Promise<PostHog | null> | null = null;
let listening = false;

function init(): Promise<PostHog | null> {
  const key = publicEnv.posthog.key;
  if (!key || !hasAnalyticsConsent()) return Promise.resolve(null);
  client ??= import('posthog-js')
    .then(({ default: posthog }) => {
      posthog.init(key, {
        api_host: publicEnv.posthog.host,
        defaults: '2026-06-25',
        person_profiles: 'identified_only',
        /* `history_change`: o App Router navega no cliente, sem recarregar documento. */
        capture_pageview: 'history_change',
        capture_pageleave: 'if_capture_pageview',
        /* Gravação de sessão fica fora: o consentimento pedido é só de análise de uso. */
        disable_session_recording: true,
        autocapture: false,
        before_send: (event) =>
          event
            ? { ...event, properties: sanitizeAnalyticsProperties(event.properties ?? {}) }
            : event,
        /* O SDK nunca deve derrubar a página; erro de rede é ruído de analytics, não falha. */
        on_request_error: () => undefined,
      });
      posthog.opt_in_capturing();
      return posthog;
    })
    .catch(() => null);
  return client;
}

/** Chamado no boot do navegador: carrega se já houver consentimento e segue a escolha. */
export function startAnalytics(): void {
  if (typeof window === 'undefined') return;
  void init();
  if (listening) return;
  listening = true;
  window.addEventListener(CONSENT_EVENT, (event) => {
    const consent = (event as CustomEvent<CookieConsent>).detail;
    if (consent?.analytics) {
      void init().then((posthog) => posthog?.opt_in_capturing());
      return;
    }
    void client?.then((posthog) => {
      posthog?.opt_out_capturing();
      posthog?.reset();
    });
  });
}

/** Captura um evento se — e só se — o PostHog estiver ligado e consentido. */
export function captureEvent(name: string, properties?: Record<string, unknown>): void {
  if (!publicEnv.posthog.key || !hasAnalyticsConsent()) return;
  void init()
    .then((posthog) => posthog?.capture(name, properties))
    // Analytics nunca derruba a página nem a navegação.
    .catch(() => undefined);
}
