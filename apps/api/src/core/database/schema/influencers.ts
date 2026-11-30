/**
 * Gestão de influenciadores (Marketing → Influenciadores).
 *
 * Não é dado de saúde nem de aluno: é cadastro comercial de parceiros da marca. Sem RLS por
 * titular — o acesso é capability na API (`MARKETING_READ`/`MARKETING_WRITE`), igual a
 * `ad_spend`. Toda escrita passa pelo `AuditService` na mesma transação.
 *
 * Percentuais em pontos-base inteiros (1250 = 12,5%); dinheiro em centavos inteiros.
 *
 * "Excluir" influenciador é `archived_at`: o histórico de vendas, cupons e comissões que já
 * aconteceram continua conferível (e o cupom some do checkout na hora).
 */
import { sql } from 'drizzle-orm';
import {
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  varchar,
  boolean,
} from 'drizzle-orm/pg-core';
import {
  couponAppliesToSchema,
  couponDiscountTypeSchema,
  influencerContractStatusSchema,
  influencerEmailStatusSchema,
  influencerStatusSchema,
  payoutStatusSchema,
  type Deliverable,
  type SocialProfile,
} from '@movivo/shared';

import {
  checkOneOf,
  eventTimestamp,
  primaryKeyColumn,
  timestampColumns,
  userIdColumn,
} from './_shared';
import { staff } from './staff';
import { subscriptions } from './subscriptions';
import { users } from './users';

export const influencers = pgTable(
  'influencers',
  {
    id: primaryKeyColumn(),
    name: text('name').notNull(),
    email: varchar('email', { length: 200 }),
    phone: varchar('phone', { length: 30 }),
    status: varchar('status', { length: 20 }).notNull().default('PROSPECT'),
    /** Código do link de afiliado (`?ref=`). Único, inclusive entre arquivados. */
    referralCode: varchar('referral_code', { length: 40 }).notNull(),
    defaultCommissionBps: integer('default_commission_bps').notNull().default(0),
    socialProfiles: jsonb('social_profiles')
      .$type<SocialProfile[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    niche: varchar('niche', { length: 120 }),
    city: varchar('city', { length: 120 }),
    pixKey: varchar('pix_key', { length: 140 }),
    taxId: varchar('tax_id', { length: 20 }),
    notes: text('notes'),
    archivedAt: eventTimestamp('archived_at'),
    createdBy: uuid('created_by').references(() => staff.id, { onDelete: 'restrict' }),
    ...timestampColumns,
  },
  (table) => [
    uniqueIndex('uq_influencers_referral_code').on(table.referralCode),
    checkOneOf('ck_influencers_status', table.status, influencerStatusSchema.options),
  ],
);
export type InfluencerRow = typeof influencers.$inferSelect;

export const influencerCoupons = pgTable(
  'influencer_coupons',
  {
    id: primaryKeyColumn(),
    /** `NULL` = cupom da própria marca (campanha ou promoção), sem influenciador. */
    influencerId: uuid('influencer_id').references(() => influencers.id, { onDelete: 'restrict' }),
    /** Nome interno do cupom ("Black Friday 2026"). */
    label: varchar('label', { length: 120 }),
    /** Maiúsculo, como o aluno digita. Único na tabela inteira. */
    code: varchar('code', { length: 24 }).notNull(),
    discountType: varchar('discount_type', { length: 10 }).notNull(),
    /** PERCENT: pontos-base (1500 = 15%). FIXED: centavos. */
    discountValue: integer('discount_value').notNull(),
    appliesTo: varchar('applies_to', { length: 16 }).notNull(),
    /** `NULL` = todos os planos. */
    plans: jsonb('plans').$type<string[] | null>(),
    startsOn: date('starts_on'),
    endsOn: date('ends_on'),
    maxRedemptions: integer('max_redemptions'),
    active: boolean('active').notNull().default(true),
    /** Excluído com histórico de uso: some da lista e do checkout, o código fica livre. */
    deletedAt: eventTimestamp('deleted_at'),
    createdBy: uuid('created_by').references(() => staff.id, { onDelete: 'restrict' }),
    ...timestampColumns,
  },
  (table) => [
    uniqueIndex('uq_influencer_coupons_code')
      .on(table.code)
      .where(sql`${table.deletedAt} IS NULL`),
    index('idx_influencer_coupons_influencer').on(table.influencerId),
    checkOneOf('ck_influencer_coupons_type', table.discountType, couponDiscountTypeSchema.options),
    checkOneOf('ck_influencer_coupons_applies', table.appliesTo, couponAppliesToSchema.options),
  ],
);
export type InfluencerCouponRow = typeof influencerCoupons.$inferSelect;

/**
 * Uso de cupom numa assinatura. Uma assinatura tem no máximo um cupom. Guarda o preço de
 * tabela e o desconto no momento do uso — o preço do cupom pode mudar depois, o que o aluno
 * contratou não.
 */
export const couponRedemptions = pgTable(
  'coupon_redemptions',
  {
    id: primaryKeyColumn(),
    couponId: uuid('coupon_id')
      .notNull()
      .references(() => influencerCoupons.id, { onDelete: 'restrict' }),
    subscriptionId: uuid('subscription_id')
      .notNull()
      .references(() => subscriptions.id, { onDelete: 'restrict' }),
    userId: userIdColumn()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    plan: varchar('plan', { length: 16 }).notNull(),
    appliesTo: varchar('applies_to', { length: 16 }).notNull(),
    listTotalCents: integer('list_total_cents').notNull(),
    listMonthlyCents: integer('list_monthly_cents').notNull(),
    discountCents: integer('discount_cents').notNull(),
    redeemedAt: eventTimestamp('redeemed_at').notNull().defaultNow(),
    /** Cupom de "só a primeira cobrança": quando o preço voltou ao de tabela. */
    restoredAt: eventTimestamp('restored_at'),
    /** Aluno tirou o cupom antes de pagar. */
    removedAt: eventTimestamp('removed_at'),
  },
  (table) => [
    uniqueIndex('uq_coupon_redemptions_active_subscription')
      .on(table.subscriptionId)
      .where(sql`${table.removedAt} IS NULL`),
    index('idx_coupon_redemptions_coupon').on(table.couponId),
    index('idx_coupon_redemptions_user').on(table.userId),
  ],
);
export type CouponRedemptionRow = typeof couponRedemptions.$inferSelect;

export const influencerContracts = pgTable(
  'influencer_contracts',
  {
    id: primaryKeyColumn(),
    influencerId: uuid('influencer_id')
      .notNull()
      .references(() => influencers.id, { onDelete: 'restrict' }),
    title: text('title').notNull(),
    status: varchar('status', { length: 20 }).notNull().default('DRAFT'),
    startsOn: date('starts_on').notNull(),
    endsOn: date('ends_on'),
    /** `NULL` = comissão padrão do influenciador. */
    commissionBps: integer('commission_bps'),
    fixedFeeCents: integer('fixed_fee_cents').notNull().default(0),
    paymentTerms: text('payment_terms'),
    documentUrl: varchar('document_url', { length: 500 }),
    deliverables: jsonb('deliverables')
      .$type<Deliverable[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    notes: text('notes'),
    createdBy: uuid('created_by').references(() => staff.id, { onDelete: 'restrict' }),
    ...timestampColumns,
  },
  (table) => [
    index('idx_influencer_contracts_influencer').on(table.influencerId),
    checkOneOf(
      'ck_influencer_contracts_status',
      table.status,
      influencerContractStatusSchema.options,
    ),
  ],
);
export type InfluencerContractRow = typeof influencerContracts.$inferSelect;

export const influencerPayouts = pgTable(
  'influencer_payouts',
  {
    id: primaryKeyColumn(),
    influencerId: uuid('influencer_id')
      .notNull()
      .references(() => influencers.id, { onDelete: 'restrict' }),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    amountCents: integer('amount_cents').notNull(),
    status: varchar('status', { length: 10 }).notNull().default('PENDING'),
    paidOn: date('paid_on'),
    reference: varchar('reference', { length: 200 }),
    notes: text('notes'),
    createdBy: uuid('created_by').references(() => staff.id, { onDelete: 'restrict' }),
    ...timestampColumns,
  },
  (table) => [
    index('idx_influencer_payouts_influencer').on(table.influencerId),
    checkOneOf('ck_influencer_payouts_status', table.status, payoutStatusSchema.options),
  ],
);
export type InfluencerPayoutRow = typeof influencerPayouts.$inferSelect;

export const influencerEmails = pgTable(
  'influencer_emails',
  {
    id: primaryKeyColumn(),
    influencerId: uuid('influencer_id')
      .notNull()
      .references(() => influencers.id, { onDelete: 'restrict' }),
    toEmail: varchar('to_email', { length: 200 }).notNull(),
    subject: varchar('subject', { length: 200 }).notNull(),
    body: text('body').notNull(),
    status: varchar('status', { length: 10 }).notNull(),
    providerMessageId: varchar('provider_message_id', { length: 120 }),
    error: text('error'),
    sentBy: uuid('sent_by').references(() => staff.id, { onDelete: 'restrict' }),
    createdAt: eventTimestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('idx_influencer_emails_influencer').on(table.influencerId),
    checkOneOf('ck_influencer_emails_status', table.status, influencerEmailStatusSchema.options),
  ],
);
export type InfluencerEmailRow = typeof influencerEmails.$inferSelect;
