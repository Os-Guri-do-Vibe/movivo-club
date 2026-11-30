/**
 * Contratos da categoria Marketing do Control Center que dependem de período:
 *
 *  - **Tráfego do site** (`/control-center/marketing/web`): o que o PostHog mede no navegador —
 *    visitantes, páginas, origem, dispositivo, localização e engajamento da landing —, lido no
 *    servidor pela Query API do PostHog e servido pelo próprio painel. Ninguém precisa abrir o
 *    PostHog para ver o número.
 *  - **Insights de aquisição** (`/control-center/marketing/insights`): o que só o banco da MOVIVO
 *    sabe — cadastro concluído, trial, pagamento, plano contratado, tempo até converter.
 *
 * Os dois blocos têm a mesma janela (`periodDays`) e a mesma comparação com o período anterior
 * de igual duração, para que o funil completo (visitante → assinatura paga) feche numa conta só.
 */
import { z } from 'zod';

import { controlCenterMetaSchema, controlCenterMetricSchema } from './control-center.schema';

/** Janelas aceitas pelos painéis de Marketing. Qualquer outro valor cai no padrão (30). */
export const MARKETING_PERIOD_DAYS = [7, 30, 90] as const;
export type MarketingPeriodDays = (typeof MARKETING_PERIOD_DAYS)[number];
export const DEFAULT_MARKETING_PERIOD_DAYS: MarketingPeriodDays = 30;

export const marketingPeriodDaysSchema = z.union([z.literal(7), z.literal(30), z.literal(90)]);

/** Lê o `?days=` da rota sem lançar: valor fora da lista vira o padrão. */
export function parseMarketingPeriodDays(value: unknown): MarketingPeriodDays {
  const parsed = marketingPeriodDaysSchema.safeParse(Number(value));
  return parsed.success ? parsed.data : DEFAULT_MARKETING_PERIOD_DAYS;
}

/** Valor do período corrente e do período anterior de mesma duração. */
export const periodComparisonSchema = z.object({
  current: z.number().finite().nullable(),
  previous: z.number().finite().nullable(),
});
export type PeriodComparison = z.infer<typeof periodComparisonSchema>;

// --- Tráfego do site (PostHog) ----------------------------------------------------------------

/**
 * `OK`: dado lido agora (ou do cache de 15 min). `NOT_CONFIGURED`: falta a chave pessoal ou o
 * projeto do PostHog na API. `ERROR`: configurado, mas o PostHog recusou ou não respondeu.
 */
export const webAnalyticsStatusSchema = z.enum(['OK', 'NOT_CONFIGURED', 'ERROR']);
export type WebAnalyticsStatus = z.infer<typeof webAnalyticsStatusSchema>;

const nonNegativeInt = z.number().int().nonnegative();

export const webAnalyticsDailyPointSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  visitors: nonNegativeInt,
  pageviews: nonNegativeInt,
});
export type WebAnalyticsDailyPoint = z.infer<typeof webAnalyticsDailyPointSchema>;

/** Linha de um ranking (página, origem, país…). `visitors` = pessoas distintas. */
export const webAnalyticsRowSchema = z.object({
  value: z.string(),
  visitors: nonNegativeInt,
  views: nonNegativeInt,
});
export type WebAnalyticsRow = z.infer<typeof webAnalyticsRowSchema>;

export const webAnalyticsBreakdownsSchema = z.object({
  pages: z.array(webAnalyticsRowSchema),
  entryPages: z.array(webAnalyticsRowSchema),
  referrers: z.array(webAnalyticsRowSchema),
  utmSources: z.array(webAnalyticsRowSchema),
  utmMediums: z.array(webAnalyticsRowSchema),
  utmCampaigns: z.array(webAnalyticsRowSchema),
  countries: z.array(webAnalyticsRowSchema),
  regions: z.array(webAnalyticsRowSchema),
  devices: z.array(webAnalyticsRowSchema),
  browsers: z.array(webAnalyticsRowSchema),
  operatingSystems: z.array(webAnalyticsRowSchema),
});
export type WebAnalyticsBreakdowns = z.infer<typeof webAnalyticsBreakdownsSchema>;

/** Evento da landing agregado: quantas pessoas e quantas vezes. */
export const landingEventRowSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  visitors: nonNegativeInt,
  total: nonNegativeInt,
});
export type LandingEventRow = z.infer<typeof landingEventRowSchema>;

export const webAnalyticsLandingSchema = z.object({
  /** Pessoas que viram a home (`/`) no período — denominador do engajamento da landing. */
  landingVisitors: nonNegativeInt,
  /** Profundidade de leitura: seções da landing na ordem em que aparecem. */
  sections: z.array(landingEventRowSchema),
  /** Cliques em "começar" por posição do botão. */
  ctaClicks: z.array(landingEventRowSchema),
  /** Plano clicado na seção de preços (intenção, não contratação). */
  planSelections: z.array(landingEventRowSchema),
  /** Perguntas do FAQ abertas, pelo id estável da pergunta. */
  faqOpens: z.array(landingEventRowSchema),
  /** Saídas da landing rumo ao formulário (`form_started`). */
  formStarted: periodComparisonSchema,
  /** Pessoas que clicaram em qualquer CTA de começar. */
  ctaVisitors: periodComparisonSchema,
  instagramClicks: nonNegativeInt,
});
export type WebAnalyticsLanding = z.infer<typeof webAnalyticsLandingSchema>;

export const webExperimentSchema = z.object({
  id: z.number().int(),
  name: z.string().min(1),
  featureFlagKey: z.string().nullable(),
  status: z.enum(['DRAFT', 'RUNNING', 'COMPLETE']),
  startDate: z.string().nullable(),
  endDate: z.string().nullable(),
});
export type WebExperiment = z.infer<typeof webExperimentSchema>;

export const webAnalyticsKpisSchema = z.object({
  visitors: periodComparisonSchema,
  pageviews: periodComparisonSchema,
  sessions: periodComparisonSchema,
  /** Fração de 0 a 1: sessões com uma página só e menos de 10 s. */
  bounceRate: periodComparisonSchema,
  /** Duração média da sessão, em segundos. */
  avgSessionSeconds: periodComparisonSchema,
  pagesPerSession: periodComparisonSchema,
});
export type WebAnalyticsKpis = z.infer<typeof webAnalyticsKpisSchema>;

export const controlCenterWebAnalyticsResponseSchema = z.object({
  data: z.object({
    status: webAnalyticsStatusSchema,
    /** Por que não há dado (`NOT_CONFIGURED`/`ERROR`), já em PT-BR. */
    reason: z.string().nullable(),
    periodDays: marketingPeriodDaysSchema,
    /** Quando o PostHog foi consultado de fato (o cache pode servir uma leitura anterior). */
    fetchedAt: z.iso.datetime().nullable(),
    kpis: webAnalyticsKpisSchema.nullable(),
    daily: z.array(webAnalyticsDailyPointSchema),
    breakdowns: webAnalyticsBreakdownsSchema.nullable(),
    landing: webAnalyticsLandingSchema.nullable(),
    /** Experimentos do PostHog. `null` quando a chave não tem o escopo `experiment:read`. */
    experiments: z.array(webExperimentSchema).nullable(),
  }),
  meta: controlCenterMetaSchema,
});
export type ControlCenterWebAnalyticsResponse = z.infer<
  typeof controlCenterWebAnalyticsResponseSchema
>;

// --- Insights de aquisição (banco da MOVIVO) ------------------------------------------------

/**
 * Ponto diário publicável: contagem entre 1 e 9 sai como `null` ("menos de 10"), nunca como o
 * número — a mesma regra de k-anonimato de todo o pilar Marketing.
 */
const suppressibleCount = z
  .number()
  .int()
  .nonnegative()
  .nullable()
  .refine((value) => value === null || value === 0 || value >= 10, 'Célula entre 1 e 9.');

export const acquisitionPacePointSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  started: suppressibleCount,
  submitted: suppressibleCount,
});
export type AcquisitionPacePoint = z.infer<typeof acquisitionPacePointSchema>;

export const periodMetricSchema = z.object({
  current: controlCenterMetricSchema,
  previous: controlCenterMetricSchema,
});
export type PeriodMetric = z.infer<typeof periodMetricSchema>;

export const referrerRowSchema = z.object({
  host: z.string().min(1),
  count: z.number().int().min(10),
});

export const planMixRowSchema = z.object({
  plan: z.string().min(1),
  label: z.string().min(1),
  /** Plano escolhido ao entrar no cadastro. `null` = suprimido (n<10). */
  selected: suppressibleCount,
  /** Assinaturas em trial ou ativas nesse plano. `null` = suprimido (n<10). */
  contracted: suppressibleCount,
});
export type PlanMixRow = z.infer<typeof planMixRowSchema>;

export const controlCenterMarketingInsightsResponseSchema = z.object({
  data: z.object({
    periodDays: marketingPeriodDaysSchema,
    /** Coorte do período: cadastros iniciados nele e o que essa coorte já alcançou. */
    funnel: z.object({
      started: periodMetricSchema,
      submitted: periodMetricSchema,
      trialStarted: periodMetricSchema,
      paid: periodMetricSchema,
    }),
    pace: z.array(acquisitionPacePointSchema),
    /** Mediana entre abrir o formulário e enviar, em minutos, na coorte do período. */
    medianMinutesToSubmit: controlCenterMetricSchema,
    /** Mediana entre enviar o cadastro e o primeiro pagamento, em dias (proxy de conversão). */
    medianDaysToPaid: controlCenterMetricSchema,
    /** Domínio de onde veio quem iniciou o cadastro (só o host, nunca a URL). */
    referrers: z.array(referrerRowSchema),
    suppressedReferrers: nonNegativeInt,
    planMix: z.array(planMixRowSchema),
    minimumSegmentSize: z.literal(10),
  }),
  meta: controlCenterMetaSchema,
});
export type ControlCenterMarketingInsightsResponse = z.infer<
  typeof controlCenterMarketingInsightsResponseSchema
>;

// --- Taxonomia de eventos da landing ---------------------------------------------------------

/**
 * Eventos de CTA disparados pela landing (`apps/web/src/lib/landing/analytics.ts`), com o
 * rótulo da posição do botão. `startsTrial: false` é clique que não leva ao cadastro.
 */
export const LANDING_CTA_EVENTS = {
  hero_start_trial: { label: 'Abertura (topo)', startsTrial: true },
  nav_start_trial: { label: 'Menu superior', startsTrial: true },
  whatsapp_start_trial: { label: 'Seção WhatsApp', startsTrial: true },
  follow_up_start_trial: { label: 'Seção Acompanhamento', startsTrial: true },
  pricing_start_trial: { label: 'Seção de preços', startsTrial: true },
  sticky_mobile_start_trial: { label: 'Botão fixo no celular', startsTrial: true },
  final_start_trial: { label: 'Chamada final', startsTrial: true },
  footer_start_trial: { label: 'Rodapé', startsTrial: true },
  hero_learn_more: { label: 'Abertura (saiba mais)', startsTrial: false },
} as const satisfies Record<string, { label: string; startsTrial: boolean }>;
export type LandingCtaEventName = keyof typeof LANDING_CTA_EVENTS;

/** Seções da landing na ordem da página (evento `section_view_<id>`). */
export const LANDING_SECTION_LABELS = {
  hero: 'Abertura',
  problem: 'Problema',
  solution: 'Solução',
  how_it_works: 'Como funciona',
  whatsapp: 'WhatsApp',
  modalities: 'Modalidades',
  nutrition: 'Nutrição',
  follow_up: 'Acompanhamento',
  audience: 'Para quem é',
  pricing: 'Preços',
  trust: 'Confiança',
  faq: 'Perguntas frequentes',
} as const satisfies Record<string, string>;
export type LandingSectionId = keyof typeof LANDING_SECTION_LABELS;
