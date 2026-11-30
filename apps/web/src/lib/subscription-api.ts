/** Cliente HTTP do checkout transparente e do portal de assinatura. */
import type {
  CheckoutLinkResult,
  CheckoutPaymentResult,
  CheckoutSummary,
  CreateCheckoutBody,
  RefundResult,
} from '@movivo/shared';

import { publicEnv } from './env';

const BASE = publicEnv.apiUrl;

/** Centavos inteiros → BRL (nativo, sem dependência). */
export function formatBRL(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
}

export type ManageAction = 'cancel' | 'pause' | 'resume';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, { ...init, cache: 'no-store' });
  if (!response.ok) throw new Error(`request_failed_${response.status}`);
  return (await response.json()) as T;
}

async function post<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function getCheckoutSummary(token: string): Promise<CheckoutSummary> {
  return request<CheckoutSummary>(`/subscription/checkout/${encodeURIComponent(token)}`);
}

export function startCheckoutPayment(
  token: string,
  body: CreateCheckoutBody,
): Promise<CheckoutPaymentResult> {
  return post<CheckoutPaymentResult>(
    `/subscription/checkout/${encodeURIComponent(token)}/payment`,
    body,
  );
}

/** Cancela / pausa / retoma a assinatura self-service (US-4.5). */
export function manageSubscription(
  token: string,
  action: ManageAction,
): Promise<{ status: string }> {
  return post<{ status: string }>(`/subscription/${encodeURIComponent(token)}/${action}`);
}

/** Arrependimento (CDC art. 49): estorno integral em até 7 dias da contratação. */
export function requestRefund(token: string): Promise<RefundResult> {
  return post<RefundResult>(`/subscription/${encodeURIComponent(token)}/refund`);
}

/** Link novo do checkout (recompra), a partir do portal do próprio titular. */
export function getCheckoutLink(token: string): Promise<CheckoutLinkResult> {
  return post<CheckoutLinkResult>(`/subscription/${encodeURIComponent(token)}/checkout-link`);
}

/** Página pública: pede um link novo pelo celular. A resposta nunca revela quem é cliente. */
export function requestAccessLink(phone: string): Promise<{ accepted: true }> {
  return post<{ accepted: true }>('/subscription/access-link', { phone });
}

/** Link curto vencido: o botão reenvia um novo ao WhatsApp do dono, sem digitar nada. */
export function renewExpiredLink(code: string): Promise<{ accepted: true }> {
  return post<{ accepted: true }>('/subscription/link-renewal', { code });
}

/** Erro com a mensagem que o servidor escreveu para o aluno (ex.: "Este cupom expirou."). */
async function postWithMessage<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const value = (await response.json().catch(() => null)) as { message?: unknown } | null;
  if (!response.ok) {
    const message =
      typeof value?.message === 'string' && value.message.length < 200
        ? value.message
        : 'Não foi possível aplicar o cupom agora.';
    throw new Error(message);
  }
  return value as T;
}

/** Aplica o cupom do influenciador; devolve o checkout já com o desconto. */
export function applyCheckoutCoupon(token: string, code: string): Promise<CheckoutSummary> {
  return postWithMessage<CheckoutSummary>(
    `/subscription/checkout/${encodeURIComponent(token)}/coupon`,
    { code },
  );
}

export function removeCheckoutCoupon(token: string): Promise<CheckoutSummary> {
  return postWithMessage<CheckoutSummary>(
    `/subscription/checkout/${encodeURIComponent(token)}/coupon/remove`,
  );
}
