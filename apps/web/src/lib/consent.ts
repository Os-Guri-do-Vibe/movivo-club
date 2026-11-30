/**
 * Consentimento de cookies (LGPD, guia de cookies da ANPD).
 *
 * Duas categorias, as que o site de fato usa:
 *  - **essenciais**: sessão, segurança, retomada do cadastro — sempre ativos, não pedem
 *    consentimento (base legal: execução do serviço / legítimo interesse);
 *  - **análise**: PostHog (visitas, cliques, rolagem). Só carrega depois do "aceito".
 *
 * A escolha fica no navegador (`localStorage`) com versão e data, para ser demonstrável e
 * para pedir de novo quando a política de cookies mudar (troca de `CONSENT_VERSION`).
 */
export const CONSENT_VERSION = '2026-11-29';
const KEY = 'movivo.cookie_consent';
export const CONSENT_EVENT = 'movivo:consent-changed';
export const OPEN_PREFERENCES_EVENT = 'movivo:open-cookie-preferences';

export interface CookieConsent {
  version: string;
  analytics: boolean;
  decidedAt: string;
}

export function readConsent(): CookieConsent | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<CookieConsent>;
    if (value.version !== CONSENT_VERSION || typeof value.analytics !== 'boolean') return null;
    return {
      version: value.version,
      analytics: value.analytics,
      decidedAt: String(value.decidedAt ?? ''),
    };
  } catch {
    return null;
  }
}

export function saveConsent(analytics: boolean): CookieConsent {
  const consent: CookieConsent = {
    version: CONSENT_VERSION,
    analytics,
    decidedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(consent));
  } catch {
    // Navegador sem armazenamento: a escolha vale só nesta página.
  }
  window.dispatchEvent(new CustomEvent<CookieConsent>(CONSENT_EVENT, { detail: consent }));
  return consent;
}

export function hasAnalyticsConsent(): boolean {
  return readConsent()?.analytics === true;
}

/** Abre o painel de preferências (link "Preferências de cookies" do rodapé). */
export function openCookiePreferences(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(OPEN_PREFERENCES_EVENT));
}
