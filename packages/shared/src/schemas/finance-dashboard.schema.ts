/**
 * Financeiro do painel interno, em duas telas:
 *
 * - **Receita & Assinaturas**: dinheiro que entra e quem paga (receita recorrente, assinantes,
 *   recebido, cancelamentos, teste grátis e as listas que pedem ação, com o nome do aluno).
 * - **Resultado & Projeção**: recebido − custos = resultado, para onde vai o dinheiro,
 *   lançamento de despesas e projeção de 3 meses.
 *
 * Todo valor em dinheiro trafega em **centavos inteiros**. Rótulos em PT-BR natural ficam aqui
 * para a tela nunca mostrar código cru (`PAST_DUE`, `GATEWAY_PAGAMENTO`).
 */
import { z } from 'zod';

import { type ExpenseCategory, type ExpenseRecurrencePeriod } from '../enums/expense';
import { controlCenterMetaSchema, financialProjectionSchema } from './control-center.schema';

// --- Rótulos ------------------------------------------------------------------------------

export const PLAN_LABELS: Record<string, string> = {
  MONTHLY: 'Mensal',
  QUARTERLY: 'Trimestral',
  SEMIANNUAL: 'Semestral',
  ANNUAL: 'Anual',
};

export function planLabel(plan: string | null | undefined): string {
  if (!plan) return 'Sem plano';
  return PLAN_LABELS[plan] ?? 'Outro plano';
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CARD: 'Cartão de crédito',
  PIX: 'Pix',
  PIX_AUTOMATIC: 'Pix Automático',
  UNKNOWN: 'Ainda não escolhida',
};

export function paymentMethodLabel(method: string | null | undefined): string {
  return PAYMENT_METHOD_LABELS[method ?? 'UNKNOWN'] ?? 'Outra forma';
}

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  SETTLED: 'Pago',
  FAILED: 'Falhou',
  REFUNDED: 'Estornado',
  CHARGEBACK: 'Contestado no cartão',
};

export function paymentStatusLabel(status: string): string {
  return PAYMENT_STATUS_LABELS[status] ?? 'Outro';
}

/**
 * Motivos de cancelamento: parte é código gravado pelo sistema, parte é texto livre que o
 * aluno respondeu no WhatsApp. Código conhecido vira frase; texto livre aparece como veio.
 */
export const CANCEL_REASON_LABELS: Record<string, string> = {
  NAO_INFORMADO: 'Não informou o motivo',
  ARREPENDIMENTO: 'Desistiu nos 7 dias de arrependimento',
  ARREPENDIMENTO_ESTORNO_PENDENTE: 'Desistiu nos 7 dias (estorno pendente)',
  refund: 'Pagamento estornado',
  PRICE: 'Achou caro',
  PRECO: 'Achou caro',
  NO_TIME: 'Falta de tempo',
  FALTA_DE_TEMPO: 'Falta de tempo',
  NO_RESULTS: 'Não viu resultado',
  SEM_RESULTADO: 'Não viu resultado',
  INJURY: 'Lesão ou problema de saúde',
  LESAO: 'Lesão ou problema de saúde',
  OTHER: 'Outro motivo',
  OUTRO: 'Outro motivo',
};

export function cancelReasonLabel(reason: string): string {
  const known = CANCEL_REASON_LABELS[reason] ?? CANCEL_REASON_LABELS[reason.toUpperCase()];
  if (known) return known;
  if (/^[A-Z0-9_]+$/.test(reason)) return 'Outro motivo';
  const text = reason.trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  INFRA: 'Servidores e hospedagem',
  IA_LLM: 'Inteligência artificial',
  WHATSAPP: 'WhatsApp',
  GATEWAY_PAGAMENTO: 'Taxas de pagamento',
  MARKETING: 'Marketing e anúncios',
  JURIDICO_CONTABIL: 'Jurídico e contabilidade',
  FERRAMENTAS: 'Ferramentas e assinaturas',
  PESSOAS: 'Pessoas e salários',
  IMPOSTOS: 'Impostos',
  OUTROS: 'Outros',
};

/** Exemplo do que entra em cada categoria, mostrado no formulário de despesa. */
export const EXPENSE_CATEGORY_HINTS: Record<ExpenseCategory, string> = {
  INFRA: 'Servidor, banco de dados, domínio, armazenamento.',
  IA_LLM: 'Fatura da OpenAI, Anthropic ou outro provedor de IA.',
  WHATSAPP: 'Fatura do provedor de WhatsApp.',
  GATEWAY_PAGAMENTO: 'Mensalidade do Asaas. As taxas por cobrança já entram sozinhas.',
  MARKETING: 'Agência, brindes, eventos. Anúncios lançados em Campanhas já entram sozinhos.',
  JURIDICO_CONTABIL: 'Contador, advogado, registro de marca.',
  FERRAMENTAS: 'Assinaturas de software (e-mail, design, gestão).',
  PESSOAS: 'Salários, pró-labore, freelancers.',
  IMPOSTOS: 'DAS do Simples, ISS e outros tributos.',
  OUTROS: 'O que não se encaixa nas demais.',
};

export const EXPENSE_RECURRENCE_LABELS: Record<ExpenseRecurrencePeriod, string> = {
  MONTHLY: 'Todo mês',
  QUARTERLY: 'A cada 3 meses',
  YEARLY: 'Todo ano',
};

// --- Receita & Assinaturas ----------------------------------------------------------------

const month = z.string().regex(/^\d{4}-\d{2}$/);
const cents = z.number().int();

export const revenueMonthSchema = z.object({
  month,
  /** Receita recorrente mensal no fim do mês (ou hoje, no mês corrente). */
  mrrCents: cents,
  payingSubscribers: z.number().int().nonnegative(),
  newSubscribers: z.number().int().nonnegative(),
  canceled: z.number().int().nonnegative(),
  /** Bruto que entrou no mês, já descontados estornos. */
  receivedCents: cents,
  /** O mesmo, depois da taxa do meio de pagamento. */
  receivedNetCents: cents,
});
export type RevenueMonth = z.infer<typeof revenueMonthSchema>;

const studentRef = z.object({ userId: z.uuid().nullable(), name: z.string().nullable() });

export const revenueDashboardSchema = z.object({
  currentMonth: month,
  totals: z.object({
    mrrCents: cents,
    payingSubscribers: z.number().int().nonnegative(),
    pastDueSubscribers: z.number().int().nonnegative(),
    pastDueMrrCents: cents,
    trialing: z.number().int().nonnegative(),
    receivedThisMonthCents: cents,
    receivedNetThisMonthCents: cents,
    receivedLastMonthCents: cents,
    refundsThisMonthCents: cents,
    canceledThisMonth: z.number().int().nonnegative(),
    /** Cancelados no mês ÷ pagantes no início do mês. `null` sem base. */
    churnRatePercent: z.number().nullable(),
    /** Média dos últimos 3 meses fechados (base do valor por cliente). `null` sem base. */
    averageChurnPercent: z.number().nullable(),
    trialsEndedLast90d: z.number().int().nonnegative(),
    trialsConvertedLast90d: z.number().int().nonnegative(),
  }),
  monthly: z.array(revenueMonthSchema),
  movement: z.object({
    startMrrCents: cents,
    newMrrCents: cents,
    newCount: z.number().int().nonnegative(),
    churnedMrrCents: cents,
    churnedCount: z.number().int().nonnegative(),
    /** Troca de plano, cupom que acabou, reajuste: o que sobra para fechar a conta. */
    adjustmentsCents: cents,
    endMrrCents: cents,
  }),
  byPlan: z.array(z.object({ plan: z.string(), subscribers: z.number().int(), mrrCents: cents })),
  byPaymentMethod: z.array(z.object({ method: z.string(), subscribers: z.number().int() })),
  cancelReasons: z.array(
    z.object({ reason: z.string(), total: z.number().int(), last90Days: z.number().int() }),
  ),
  renewals: z.array(z.object({ month, subscriptions: z.number().int(), amountCents: cents })),
  cohorts: z.array(
    z.object({
      month,
      entered: z.number().int(),
      converted: z.number().int(),
      activeNow: z.number().int(),
    }),
  ),
  attention: z.object({
    pastDue: z.array(
      studentRef.extend({
        subscriptionId: z.uuid(),
        plan: z.string(),
        amountCents: cents,
        dueAt: z.string().nullable(),
        attempts: z.number().int(),
        method: z.string().nullable(),
      }),
    ),
    trialsEnding: z.array(
      studentRef.extend({
        subscriptionId: z.uuid(),
        plan: z.string(),
        endsAt: z.string(),
        lastMessageAt: z.string().nullable(),
      }),
    ),
    silentRenewals: z.array(
      studentRef.extend({
        subscriptionId: z.uuid(),
        plan: z.string(),
        amountCents: cents,
        renewsAt: z.string(),
        lastMessageAt: z.string().nullable(),
      }),
    ),
    orphanPayments: z.array(
      z.object({
        paymentId: z.uuid(),
        status: z.string(),
        amountCents: cents,
        occurredAt: z.string(),
      }),
    ),
  }),
  recentPayments: z.array(
    studentRef.extend({
      id: z.uuid(),
      occurredAt: z.string(),
      plan: z.string().nullable(),
      method: z.string().nullable(),
      status: z.string(),
      amountCents: cents,
      feeCents: cents,
    }),
  ),
});
export type RevenueDashboard = z.infer<typeof revenueDashboardSchema>;

export const revenueDashboardResponseSchema = z.object({
  data: revenueDashboardSchema,
  meta: controlCenterMetaSchema,
});
export type RevenueDashboardResponse = z.infer<typeof revenueDashboardResponseSchema>;

// --- Resultado & Projeção -----------------------------------------------------------------

export const resultMonthSchema = z.object({
  month,
  /** Bruto recebido (estornos já descontados). */
  revenueCents: cents,
  /** Despesas lançadas + anúncios + taxas do meio de pagamento. */
  costCents: cents,
  expensesCents: cents,
  adSpendCents: cents,
  paymentFeesCents: cents,
  resultCents: cents,
});
export type ResultMonth = z.infer<typeof resultMonthSchema>;

const categoryAmount = z.object({ category: z.string(), amountCents: cents });

export const expenseItemSchema = z.object({
  id: z.uuid(),
  occurredOn: z.string(),
  category: z.string(),
  supplier: z.string(),
  description: z.string(),
  amountCents: cents,
  isRecurring: z.boolean(),
  recurrencePeriod: z.string().nullable(),
  receiptRef: z.string().nullable(),
  /** Linha de estorno (valor negativo) aponta para a original. */
  reversesExpenseId: z.uuid().nullable(),
  /** A original já foi estornada: não pode ser estornada de novo. */
  reversed: z.boolean(),
  /** Gerada automaticamente a partir de uma despesa recorrente. */
  generated: z.boolean(),
  createdAt: z.string(),
});
export type ExpenseItem = z.infer<typeof expenseItemSchema>;

export const resultDashboardSchema = z.object({
  currentMonth: month,
  monthly: z.array(resultMonthSchema),
  costByCategoryMonth: z.array(categoryAmount),
  costByCategoryYear: z.array(categoryAmount),
  perSubscriber: z.object({
    payingSubscribers: z.number().int().nonnegative(),
    /** Receita recorrente ÷ pagantes. */
    revenueCents: cents.nullable(),
    /** Custos do mês ÷ pagantes. */
    costCents: cents.nullable(),
    /** Custo calculado de IA nos últimos 30 dias ÷ pagantes. */
    aiCostCents: cents.nullable(),
  }),
  ai: z.object({
    windowDays: z.number().int().positive(),
    costCents: cents.nullable(),
    unpricedJobs: z.number().int().nonnegative(),
    byModel: z.array(
      z.object({ model: z.string(), jobs: z.number().int(), costCents: cents.nullable() }),
    ),
  }),
  expenses: z.array(expenseItemSchema),
  projection: financialProjectionSchema,
});
export type ResultDashboard = z.infer<typeof resultDashboardSchema>;

export const resultDashboardResponseSchema = z.object({
  data: resultDashboardSchema,
  meta: controlCenterMetaSchema,
});
export type ResultDashboardResponse = z.infer<typeof resultDashboardResponseSchema>;

export const expenseWriteResponseSchema = z.object({
  data: z.object({ expense: z.object({ id: z.uuid() }).loose() }),
  meta: controlCenterMetaSchema,
});
