import { z } from 'zod';

import {
  controlCenterMetaSchema,
  controlCenterMetricSchema,
  controlCenterPillarSchema,
  controlCenterPillarSummarySchema,
} from './control-center.schema';

/**
 * Visão Geral em formato de atalho (2026-11-30): o compilado de cada categoria do menu, para
 * o fundador ler o estado da empresa numa tela só e saltar direto para a tela onde age.
 *
 * Todo número aqui é o mesmo que a tela de destino mostra (mesma regra da US-7.8): o resumo
 * reaproveita os cálculos de cada painel e só soma contagens simples que não existem em outro
 * lugar. Todo atalho (`href`) aponta para uma rota real do menu.
 */

const dashboardHref = z.string().startsWith('/dashboard');

/** Tom de um número ou de uma fatia. `NEUTRAL` = sem julgamento (só distribuição). */
export const overviewToneSchema = z.enum(['NEUTRAL', 'OK', 'ATTENTION', 'CRITICAL']);
export type OverviewTone = z.infer<typeof overviewToneSchema>;

/** Indicador do topo com a variação contra o período anterior equivalente. */
export const overviewKpiSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  metric: controlCenterMetricSchema,
  /** Valor do período anterior na mesma unidade. `null` sem base (não há porcentagem). */
  previous: z.number().finite().nullable(),
  /** Base da comparação já escrita para leitura, ex.: "mês passado". */
  comparedTo: z.string().min(1),
  /** Direção boa: custo que cai é bom (`DOWN`), receita que sobe é boa (`UP`). */
  better: z.enum(['UP', 'DOWN']),
  href: dashboardHref,
});
export type OverviewKpi = z.infer<typeof overviewKpiSchema>;

/** Um número de uma aba. `text` substitui o número quando o estado não é numérico. */
export const overviewTileSchema = z.object({
  label: z.string().min(1),
  metric: controlCenterMetricSchema,
  text: z.string().min(1).nullable().default(null),
  tone: overviewToneSchema.default('NEUTRAL'),
  href: dashboardHref,
});
export type OverviewTile = z.infer<typeof overviewTileSchema>;

/** Fatia da barra de distribuição da aba. */
export const overviewSegmentSchema = z.object({
  label: z.string().min(1),
  value: z.number().finite().nonnegative(),
  tone: overviewToneSchema.default('NEUTRAL'),
});
export type OverviewSegment = z.infer<typeof overviewSegmentSchema>;

/**
 * Aba de uma categoria. Toda aba tem a MESMA forma (uma barra + quatro números): é o que deixa
 * os cartões da Visão Geral simétricos, qualquer que seja a categoria.
 */
export const overviewTabSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  href: dashboardHref,
  /** O que a barra mostra, ex.: "Situação das assinaturas". */
  caption: z.string().min(1),
  /** Como ler os valores da barra (moeda ou contagem). */
  segmentUnit: z.enum(['COUNT', 'BRL']).default('COUNT'),
  segments: z.array(overviewSegmentSchema),
  tiles: z.array(overviewTileSchema).length(4),
});
export type OverviewTab = z.infer<typeof overviewTabSchema>;

export const overviewCategorySchema = z.object({
  pillar: controlCenterPillarSchema,
  tabs: z.array(overviewTabSchema).min(1),
});
export type OverviewCategory = z.infer<typeof overviewCategorySchema>;

/** Mês da série de receita (12 meses, o corrente por último). */
export const overviewRevenueMonthSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  mrrCents: z.number().int(),
  receivedCents: z.number().int(),
  resultCents: z.number().int(),
  payingSubscribers: z.number().int().nonnegative(),
});
export type OverviewRevenueMonth = z.infer<typeof overviewRevenueMonthSchema>;

export const overviewDigestResponseSchema = z.object({
  data: z.object({
    /** Semáforo e motivo de cada pilar (os mesmos da US-7.8). */
    pillars: z.array(controlCenterPillarSummarySchema),
    kpis: z.array(overviewKpiSchema),
    /** Vazio quando o ator não lê o Financeiro. */
    revenue: z.array(overviewRevenueMonthSchema),
    categories: z.array(overviewCategorySchema),
  }),
  meta: controlCenterMetaSchema,
});
export type OverviewDigestResponse = z.infer<typeof overviewDigestResponseSchema>;
export type OverviewDigest = OverviewDigestResponse['data'];
