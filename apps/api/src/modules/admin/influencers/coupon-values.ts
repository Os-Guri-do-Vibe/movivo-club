/**
 * Conversão de cupom entre o formato da tela e o do banco, comum à ficha do influenciador e à
 * tela geral de cupons. Porcentagem vai para o banco em pontos-base (15% = 1500) e volta em
 * porcentagem; valor fixo fica em centavos dos dois lados.
 */
import {
  basisPointsToPercent,
  percentToBasisPoints,
  type couponInputSchema,
  type CouponAppliesTo,
  type CouponDiscountType,
  type SubscriptionPlanId,
} from '@movivo/shared';
import type { z } from 'zod';

import type { InfluencerCouponRow } from '../../../core/database/schema';

export function couponValues(input: z.output<typeof couponInputSchema>) {
  return {
    code: input.code,
    label: input.label ?? null,
    discountType: input.discountType,
    discountValue:
      input.discountType === 'PERCENT'
        ? percentToBasisPoints(input.discountValue)
        : Math.round(input.discountValue),
    appliesTo: input.appliesTo,
    plans: input.plans,
    startsOn: input.startsOn,
    endsOn: input.endsOn,
    maxRedemptions: input.maxRedemptions,
    active: input.active,
  };
}

export function couponView(coupon: InfluencerCouponRow) {
  const type = coupon.discountType as CouponDiscountType;
  return {
    id: coupon.id,
    code: coupon.code,
    label: coupon.label,
    discountType: type,
    // PERCENT volta em porcentagem (15), FIXED em centavos (2000).
    discountValue:
      type === 'PERCENT' ? basisPointsToPercent(coupon.discountValue) : coupon.discountValue,
    appliesTo: coupon.appliesTo as CouponAppliesTo,
    plans: (coupon.plans as SubscriptionPlanId[] | null) ?? null,
    startsOn: coupon.startsOn,
    endsOn: coupon.endsOn,
    maxRedemptions: coupon.maxRedemptions,
    active: coupon.active,
    createdAt: coupon.createdAt.toISOString(),
  };
}
