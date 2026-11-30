/**
 * Instrumentação do cliente — PostHog (US-0.5 / TASK-0.5.4).
 *
 * O Next.js 15.3+ executa este arquivo no browser antes da hidratação da aplicação.
 * É o ponto de entrada mais barato para analytics: não adiciona provider algum à
 * árvore React, então **nenhum** Server Component precisa virar client component só
 * para instrumentar — a home continua 100% RSC.
 *
 * Escopo desta sprint: STUB. Aqui só se inicializa o SDK e se capturam pageviews
 * automáticas. Os eventos de funil (`form_block_completed`, `protocol_sent`,
 * conversão de trial…) são das sprints de produto — Lucas §8 e Sofia §16.2 definem a
 * taxonomia; instrumentar antes de existir tela seria inventar contrato.
 *
 * Degradação graciosa: sem `NEXT_PUBLIC_POSTHOG_KEY` válida (ou com o placeholder do
 * `.env.example`), a função retorna sem inicializar nada. Analytics ausente nunca
 * pode derrubar a aplicação.
 *
 * LGPD (Alexandre/Sato): nenhum identificador direto é enviado. `person_profiles:
 * 'identified_only'` impede a criação de perfil para visitante anônimo, e o telefone
 * do titular — o identificador central do produto — jamais entra em propriedade de
 * evento. Desde 2026-11-29 o PostHog só carrega depois que a pessoa aceita cookies de
 * análise no banner (`components/cookie-consent.tsx`); a carga em si vive em
 * `lib/analytics/posthog.ts`.
 */
import { startAnalytics } from '@/lib/analytics/posthog';
import { publicEnv } from '@/lib/env';

if (publicEnv.posthog.key === undefined) {
  if (process.env.NODE_ENV !== 'production') {
    console.warn(
      '[analytics] NEXT_PUBLIC_POSTHOG_KEY ausente ou placeholder — PostHog desativado.',
    );
  }
} else {
  startAnalytics();
}
