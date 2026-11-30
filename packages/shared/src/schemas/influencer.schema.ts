/**
 * Gestão de influenciadores (Marketing → Influenciadores).
 *
 * Um influenciador traz alunos por dois caminhos, e os dois contam como venda dele:
 *  - **link de afiliado**: `movivo.com.br/?ref=<codigo>` — o código fica gravado no primeiro
 *    toque do cadastro, como a origem de campanha;
 *  - **cupom de desconto**: o aluno digita (ou chega com) o cupom no checkout.
 * Quando os dois apontam para pessoas diferentes, o cupom vale (é a ação mais explícita).
 *
 * Comissão: sobre todo pagamento que **de fato entrou** de alunos atribuídos ao influenciador,
 * enquanto um contrato dele estiver vigente (decisão de 2026-11-28). Percentuais são guardados
 * em pontos-base inteiros (1250 = 12,5%), nunca em ponto flutuante.
 *
 * Todo código interno tem rótulo em PT-BR aqui — a tela nunca mostra o código cru.
 */
import { z } from 'zod';

import { adSpendEntrySchema, controlCenterMetaSchema } from './control-center.schema';
import { subscriptionPlanIdSchema } from './subscription.schema';

// --- Vocabulário ----------------------------------------------------------------------------

export const influencerStatusSchema = z.enum([
  'PROSPECT',
  'NEGOTIATING',
  'ACTIVE',
  'PAUSED',
  'ENDED',
]);
export type InfluencerStatus = z.infer<typeof influencerStatusSchema>;
export const INFLUENCER_STATUS_LABELS: Record<InfluencerStatus, string> = {
  PROSPECT: 'Prospecção',
  NEGOTIATING: 'Em negociação',
  ACTIVE: 'Ativo',
  PAUSED: 'Pausado',
  ENDED: 'Encerrado',
};

export const socialNetworkSchema = z.enum(['INSTAGRAM', 'TIKTOK', 'YOUTUBE', 'X', 'OTHER']);
export type SocialNetwork = z.infer<typeof socialNetworkSchema>;
export const SOCIAL_NETWORK_LABELS: Record<SocialNetwork, string> = {
  INSTAGRAM: 'Instagram',
  TIKTOK: 'TikTok',
  YOUTUBE: 'YouTube',
  X: 'X (Twitter)',
  OTHER: 'Outra',
};

export const couponDiscountTypeSchema = z.enum(['PERCENT', 'FIXED']);
export type CouponDiscountType = z.infer<typeof couponDiscountTypeSchema>;
export const COUPON_DISCOUNT_TYPE_LABELS: Record<CouponDiscountType, string> = {
  PERCENT: 'Porcentagem',
  FIXED: 'Valor fixo (R$)',
};

/** O desconto vale para o contrato todo ou só para a primeira cobrança (decisão por cupom). */
export const couponAppliesToSchema = z.enum(['FULL_CONTRACT', 'FIRST_CHARGE']);
export type CouponAppliesTo = z.infer<typeof couponAppliesToSchema>;
export const COUPON_APPLIES_TO_LABELS: Record<CouponAppliesTo, string> = {
  FULL_CONTRACT: 'Todas as cobranças do plano',
  FIRST_CHARGE: 'Só a primeira cobrança',
};

export const influencerContractStatusSchema = z.enum([
  'DRAFT',
  'AWAITING_SIGNATURE',
  'ACTIVE',
  'ENDED',
  'CANCELED',
]);
export type InfluencerContractStatus = z.infer<typeof influencerContractStatusSchema>;
export const INFLUENCER_CONTRACT_STATUS_LABELS: Record<InfluencerContractStatus, string> = {
  DRAFT: 'Rascunho',
  AWAITING_SIGNATURE: 'Aguardando assinatura',
  ACTIVE: 'Vigente',
  ENDED: 'Encerrado',
  CANCELED: 'Cancelado',
};
/** Contratos que geram comissão no período de vigência. */
export const COMMISSIONABLE_CONTRACT_STATUSES: readonly InfluencerContractStatus[] = [
  'ACTIVE',
  'ENDED',
];

export const deliverableKindSchema = z.enum([
  'FEED_POST',
  'REEL',
  'STORY',
  'VIDEO',
  'LIVE',
  'OTHER',
]);
export type DeliverableKind = z.infer<typeof deliverableKindSchema>;
export const DELIVERABLE_KIND_LABELS: Record<DeliverableKind, string> = {
  FEED_POST: 'Post no feed',
  REEL: 'Reels',
  STORY: 'Stories',
  VIDEO: 'Vídeo',
  LIVE: 'Live',
  OTHER: 'Outro',
};

export const deliverableStatusSchema = z.enum(['PENDING', 'DELIVERED', 'APPROVED']);
export type DeliverableStatus = z.infer<typeof deliverableStatusSchema>;
export const DELIVERABLE_STATUS_LABELS: Record<DeliverableStatus, string> = {
  PENDING: 'Pendente',
  DELIVERED: 'Entregue',
  APPROVED: 'Aprovado',
};

export const payoutStatusSchema = z.enum(['PENDING', 'PAID']);
export type PayoutStatus = z.infer<typeof payoutStatusSchema>;
export const PAYOUT_STATUS_LABELS: Record<PayoutStatus, string> = {
  PENDING: 'A pagar',
  PAID: 'Pago',
};

export const influencerEmailStatusSchema = z.enum(['SENT', 'FAILED']);
export type InfluencerEmailStatus = z.infer<typeof influencerEmailStatusSchema>;
export const INFLUENCER_EMAIL_STATUS_LABELS: Record<InfluencerEmailStatus, string> = {
  SENT: 'Enviado',
  FAILED: 'Falhou',
};

/** Como a venda chegou ao influenciador. */
export const attributionViaSchema = z.enum(['COUPON', 'LINK']);
export type AttributionVia = z.infer<typeof attributionViaSchema>;
export const ATTRIBUTION_VIA_LABELS: Record<AttributionVia, string> = {
  COUPON: 'Cupom',
  LINK: 'Link de afiliado',
};

// --- Regras de formato ----------------------------------------------------------------------

/** Código do link de afiliado (`?ref=`): minúsculas, números e hífen. */
export const REFERRAL_CODE_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
/** Código do cupom: maiúsculas e números, como o aluno digita. */
export const COUPON_CODE_PATTERN = /^[A-Z0-9]{4,24}$/;
/** Menor valor que o gateway aceita cobrar (R$ 5,00). Nenhum cupom derruba abaixo disso. */
export const MIN_CHARGE_CENTS = 500;

const isoDate = z.iso.date({ error: 'Informe uma data válida.' });
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use no máximo ${max} caracteres.`)
    .transform((value) => (value === '' ? null : value))
    .nullable()
    .optional();

/** Porcentagem digitada (0 a 100, até duas casas) → pontos-base inteiros. */
export const percentToBasisPoints = (percent: number): number => Math.round(percent * 100);
export const basisPointsToPercent = (bps: number): number => bps / 100;

const percentInput = z
  .number({ error: 'Informe a porcentagem.' })
  .min(0, 'A porcentagem não pode ser negativa.')
  .max(100, 'A porcentagem vai de 0 a 100.');

export const socialProfileSchema = z.object({
  network: socialNetworkSchema,
  handle: z.string().trim().min(1, 'Informe o perfil.').max(80),
  followers: z.number().int().nonnegative().max(1_000_000_000).nullable().optional(),
});
export type SocialProfile = z.infer<typeof socialProfileSchema>;

// --- Entradas -------------------------------------------------------------------------------

export const influencerInputSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome.').max(120),
  email: z
    .email({ error: 'E-mail inválido.' })
    .max(200)
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null)),
  phone: optionalText(30),
  status: influencerStatusSchema,
  referralCode: z
    .string()
    .trim()
    .toLowerCase()
    .regex(REFERRAL_CODE_PATTERN, 'Use de 3 a 40 letras minúsculas, números ou hífen.'),
  defaultCommissionPercent: percentInput,
  socialProfiles: z.array(socialProfileSchema).max(6).default([]),
  niche: optionalText(120),
  city: optionalText(120),
  /** Chave Pix para pagar a comissão. */
  pixKey: optionalText(140),
  /** CPF ou CNPJ para a nota/recibo da comissão. */
  taxId: optionalText(20),
  notes: optionalText(4000),
});
export type InfluencerInput = z.input<typeof influencerInputSchema>;

export const couponInputSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(COUPON_CODE_PATTERN, 'Use de 4 a 24 letras ou números, sem espaço.'),
    discountType: couponDiscountTypeSchema,
    /** PERCENT: porcentagem (ex.: 15). FIXED: centavos (ex.: 2000 = R$ 20,00). */
    discountValue: z.number().positive('O desconto precisa ser maior que zero.'),
    appliesTo: couponAppliesToSchema,
    /** `null` = vale para todos os planos. */
    plans: z.array(subscriptionPlanIdSchema).min(1).nullable().default(null),
    startsOn: isoDate.nullable().default(null),
    endsOn: isoDate.nullable().default(null),
    maxRedemptions: z.number().int().positive().nullable().default(null),
    active: z.boolean().default(true),
    /** Nome interno ("Black Friday 2026"). Obrigatório na prática para cupom da marca. */
    label: optionalText(120),
    /**
     * Só na tela geral de cupons: influenciador dono do cupom, ou `null` para cupom da
     * própria marca. Na ficha do influenciador o dono vem da rota.
     */
    influencerId: z.uuid().nullable().optional(),
  })
  .refine((value) => value.discountType !== 'PERCENT' || value.discountValue <= 90, {
    message: 'Desconto em porcentagem vai até 90%.',
    path: ['discountValue'],
  })
  .refine((value) => !value.startsOn || !value.endsOn || value.startsOn <= value.endsOn, {
    message: 'O fim precisa ser depois do início.',
    path: ['endsOn'],
  });
export type CouponInput = z.input<typeof couponInputSchema>;

export const deliverableSchema = z.object({
  id: z.uuid(),
  kind: deliverableKindSchema,
  description: z.string().trim().min(1, 'Descreva a entrega.').max(300),
  dueOn: isoDate.nullable(),
  status: deliverableStatusSchema,
  /** Link do post publicado. */
  url: z.url({ error: 'Link inválido.' }).max(500).nullable().optional(),
});
export type Deliverable = z.infer<typeof deliverableSchema>;

export const contractInputSchema = z
  .object({
    title: z.string().trim().min(2, 'Dê um nome ao contrato.').max(160),
    status: influencerContractStatusSchema,
    startsOn: isoDate,
    endsOn: isoDate.nullable().default(null),
    /** `null` = usa a comissão padrão do influenciador. */
    commissionPercent: percentInput.nullable().default(null),
    /** Cachê fixo do contrato, em centavos. */
    fixedFeeCents: z.number().int().nonnegative().max(100_000_000).default(0),
    paymentTerms: optionalText(1000),
    /** Link do contrato assinado (Clicksign, DocuSign, Google Drive…). */
    documentUrl: z.url({ error: 'Link inválido.' }).max(500).nullable().optional(),
    deliverables: z.array(deliverableSchema).max(60).default([]),
    notes: optionalText(4000),
  })
  .refine((value) => !value.endsOn || value.startsOn <= value.endsOn, {
    message: 'O fim precisa ser depois do início.',
    path: ['endsOn'],
  });
export type ContractInput = z.input<typeof contractInputSchema>;

export const payoutInputSchema = z
  .object({
    periodStart: isoDate,
    periodEnd: isoDate,
    amountCents: z.number().int().positive('Informe o valor.').max(100_000_000),
    notes: optionalText(500),
  })
  .refine((value) => value.periodStart <= value.periodEnd, {
    message: 'O fim precisa ser depois do início.',
    path: ['periodEnd'],
  });
export type PayoutInput = z.input<typeof payoutInputSchema>;

export const markPayoutPaidSchema = z.object({ paidOn: isoDate, reference: optionalText(200) });
export type MarkPayoutPaidInput = z.input<typeof markPayoutPaidSchema>;

export const influencerEmailInputSchema = z.object({
  subject: z.string().trim().min(2, 'Informe o assunto.').max(200),
  body: z.string().trim().min(2, 'Escreva a mensagem.').max(20_000),
});
export type InfluencerEmailInput = z.infer<typeof influencerEmailInputSchema>;

/** Cupom digitado no checkout. */
export const applyCouponSchema = z.object({
  code: z.string().trim().toUpperCase().min(1, 'Digite o cupom.').max(40),
});

// --- Respostas ------------------------------------------------------------------------------

export const influencerMetricsSchema = z.object({
  /** Cadastros abertos pelo link de afiliado. */
  linkSignups: z.number().int().nonnegative(),
  /** Usos do cupom no checkout. */
  couponRedemptions: z.number().int().nonnegative(),
  /** Alunos atribuídos com ao menos um pagamento que entrou. */
  paidCustomers: z.number().int().nonnegative(),
  /** Alunos atribuídos com assinatura ativa hoje. */
  activeCustomers: z.number().int().nonnegative(),
  /** Receita mensal recorrente estimada desses alunos ativos (centavos). */
  monthlyRecurringCents: z.number().int().nonnegative(),
  /** Receita que de fato entrou de alunos atribuídos, desde sempre (centavos). */
  revenueCents: z.number().int(),
  revenueByVia: z.object({ COUPON: z.number().int(), LINK: z.number().int() }),
  /** Receita dentro de contrato vigente — a base da comissão (centavos). */
  commissionableRevenueCents: z.number().int(),
  commissionEarnedCents: z.number().int(),
  commissionPaidCents: z.number().int().nonnegative(),
  /** Comissão gerada − comissão paga. */
  commissionBalanceCents: z.number().int(),
  /** Cachês fixos de contratos vigentes ou encerrados (centavos). */
  fixedFeesCents: z.number().int().nonnegative(),
  /** (cachê + comissão) ÷ pagantes. `null` sem pagante. */
  costPerCustomerCents: z.number().int().nullable(),
  /** receita ÷ (cachê + comissão). `null` sem custo. */
  returnOnCost: z.number().nullable(),
});
export type InfluencerMetrics = z.infer<typeof influencerMetricsSchema>;

export const influencerCouponSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  label: z.string().nullable().default(null),
  discountType: couponDiscountTypeSchema,
  discountValue: z.number(),
  appliesTo: couponAppliesToSchema,
  plans: z.array(subscriptionPlanIdSchema).nullable(),
  startsOn: z.string().nullable(),
  endsOn: z.string().nullable(),
  maxRedemptions: z.number().int().nullable(),
  active: z.boolean(),
  redemptions: z.number().int().nonnegative(),
  revenueCents: z.number().int(),
  createdAt: z.iso.datetime(),
});
export type InfluencerCoupon = z.infer<typeof influencerCouponSchema>;

export const influencerContractSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  status: influencerContractStatusSchema,
  startsOn: z.string(),
  endsOn: z.string().nullable(),
  commissionPercent: z.number().nullable(),
  fixedFeeCents: z.number().int(),
  paymentTerms: z.string().nullable(),
  documentUrl: z.string().nullable(),
  deliverables: z.array(deliverableSchema),
  notes: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type InfluencerContract = z.infer<typeof influencerContractSchema>;

export const influencerPayoutSchema = z.object({
  id: z.uuid(),
  periodStart: z.string(),
  periodEnd: z.string(),
  amountCents: z.number().int(),
  status: payoutStatusSchema,
  paidOn: z.string().nullable(),
  reference: z.string().nullable(),
  notes: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type InfluencerPayout = z.infer<typeof influencerPayoutSchema>;

export const influencerEmailSchema = z.object({
  id: z.uuid(),
  subject: z.string(),
  body: z.string(),
  status: influencerEmailStatusSchema,
  error: z.string().nullable(),
  sentByName: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type InfluencerEmail = z.infer<typeof influencerEmailSchema>;

export const monthlyRevenuePointSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  revenueCents: z.number().int(),
  commissionCents: z.number().int(),
});

export const influencerSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  status: influencerStatusSchema,
  referralCode: z.string(),
  defaultCommissionPercent: z.number(),
  socialProfiles: z.array(socialProfileSchema),
  niche: z.string().nullable(),
  city: z.string().nullable(),
  activeCoupons: z.array(z.string()),
  /** Contrato vigente hoje, se houver. */
  currentContract: z
    .object({ id: z.uuid(), title: z.string(), endsOn: z.string().nullable() })
    .nullable(),
  /** Entregas pendentes com prazo vencido, em todos os contratos. */
  lateDeliverables: z.number().int().nonnegative(),
  metrics: influencerMetricsSchema,
  createdAt: z.iso.datetime(),
});
export type InfluencerSummary = z.infer<typeof influencerSummarySchema>;

export const influencerDetailSchema = influencerSummarySchema.extend({
  pixKey: z.string().nullable(),
  taxId: z.string().nullable(),
  notes: z.string().nullable(),
  coupons: z.array(influencerCouponSchema),
  contracts: z.array(influencerContractSchema),
  payouts: z.array(influencerPayoutSchema),
  emails: z.array(influencerEmailSchema),
  monthly: z.array(monthlyRevenuePointSchema),
});
export type InfluencerDetail = z.infer<typeof influencerDetailSchema>;

export const influencersResponseSchema = z.object({
  data: z.object({
    influencers: z.array(influencerSummarySchema),
    totals: z.object({
      revenueCents: z.number().int(),
      commissionEarnedCents: z.number().int(),
      commissionBalanceCents: z.number().int(),
      paidCustomers: z.number().int().nonnegative(),
      activeInfluencers: z.number().int().nonnegative(),
    }),
    /** O e-mail sai pela plataforma? (Resend configurado.) */
    emailConfigured: z.boolean(),
    /** Endereço público do site, para montar o link de afiliado. */
    siteUrl: z.string(),
  }),
  meta: controlCenterMetaSchema,
});
export type InfluencersResponse = z.infer<typeof influencersResponseSchema>;

export const influencerDetailResponseSchema = z.object({
  data: z.object({
    influencer: influencerDetailSchema,
    emailConfigured: z.boolean(),
    siteUrl: z.string(),
  }),
  meta: controlCenterMetaSchema,
});
export type InfluencerDetailResponse = z.infer<typeof influencerDetailResponseSchema>;

// --- Modelos de e-mail ----------------------------------------------------------------------

/**
 * Modelos prontos. Variáveis: {{nome}}, {{link}}, {{cupom}}, {{comissao}}. A tela troca as
 * variáveis antes de enviar; o texto final é sempre revisado por quem envia.
 */
export const INFLUENCER_EMAIL_TEMPLATES = [
  {
    id: 'proposal',
    label: 'Proposta de parceria',
    subject: 'Parceria MOVIVO + {{nome}}',
    body: 'Oi, {{nome}}! Tudo bem?\n\nSou da MOVIVO, consultoria de treino e nutrição com acompanhamento pelo WhatsApp. Acompanhamos seu conteúdo e acreditamos que faz muito sentido para o nosso público.\n\nQueremos propor uma parceria: você teria um link e um cupom exclusivos para a sua audiência e receberia {{comissao}} de comissão sobre cada pagamento dos alunos que chegarem por você.\n\nPodemos conversar esta semana?\n\nUm abraço,\nEquipe MOVIVO',
  },
  {
    id: 'welcome',
    label: 'Boas-vindas com link e cupom',
    subject: 'Seu link e cupom MOVIVO estão prontos',
    body: 'Oi, {{nome}}! Bem-vindo(a) ao time de parceiros da MOVIVO.\n\nSeu link exclusivo: {{link}}\nSeu cupom: {{cupom}}\n\nTudo que chegar por esse link ou cupom fica registrado no seu nome, e sua comissão é de {{comissao}} sobre os pagamentos dos alunos indicados.\n\nQualquer dúvida, é só responder este e-mail.\n\nEquipe MOVIVO',
  },
  {
    id: 'deliverable_reminder',
    label: 'Lembrete de entrega',
    subject: 'Lembrete: próximas entregas da parceria MOVIVO',
    body: 'Oi, {{nome}}!\n\nPassando para lembrar das próximas entregas combinadas no nosso contrato. Se precisar de material, roteiro ou ajuste de data, é só responder.\n\nLembrando: seu link é {{link}} e seu cupom é {{cupom}}.\n\nObrigado!\nEquipe MOVIVO',
  },
  {
    id: 'results',
    label: 'Relatório de resultados',
    subject: 'Seus resultados com a MOVIVO',
    body: 'Oi, {{nome}}!\n\nQueremos compartilhar como a parceria está indo e agradecer pelo trabalho. Seguem os números do período:\n\n- \n\nSeguimos juntos!\nEquipe MOVIVO',
  },
] as const;
export type InfluencerEmailTemplateId = (typeof INFLUENCER_EMAIL_TEMPLATES)[number]['id'];

// --- Respostas auxiliares de Marketing (investimento e arquivamento) ------------------------

export const adSpendLedgerResponseSchema = z.object({
  data: z.object({ adSpend: z.array(adSpendEntrySchema) }),
});
export const adSpendWriteResponseSchema = z.object({ data: z.object({ adSpend: z.unknown() }) });
export const influencerArchiveResponseSchema = z.object({
  data: z.object({ archived: z.boolean() }),
});

// --- Cupons de desconto (tela geral: marca + influenciadores) ---------------------------------

export const couponListItemSchema = influencerCouponSchema.extend({
  /** `null` = cupom da própria marca. */
  influencerId: z.uuid().nullable(),
  influencerName: z.string().nullable(),
  /** Influenciador já excluído (arquivado): o nome aparece, a ficha não abre. */
  influencerArchived: z.boolean().default(false),
  /** Desconto concedido somando todos os usos (centavos). */
  discountGivenCents: z.number().int().nonnegative(),
});
export type CouponListItem = z.infer<typeof couponListItemSchema>;

export const couponsResponseSchema = z.object({
  data: z.object({
    coupons: z.array(couponListItemSchema),
    totals: z.object({
      active: z.number().int().nonnegative(),
      redemptions: z.number().int().nonnegative(),
      revenueCents: z.number().int(),
      discountGivenCents: z.number().int().nonnegative(),
    }),
    /** Influenciadores ativos, para escolher o dono de um cupom novo. */
    influencers: z.array(z.object({ id: z.uuid(), name: z.string() })),
    siteUrl: z.string(),
  }),
  meta: controlCenterMetaSchema,
});
export type CouponsResponse = z.infer<typeof couponsResponseSchema>;
