/**
 * Marketing → Cupons de desconto: todos os cupons num lugar só, os da própria marca (campanhas
 * e promoções, sem influenciador) e os de influenciadores. Criar e editar ficam aqui; o
 * checkout aplica qualquer um deles do mesmo jeito (`CouponService`).
 */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { couponInputSchema, type CouponsResponse } from '@movivo/shared';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type { z } from 'zod';

import { AppConfigService } from '../../../core/config';
import { couponRedemptions, influencerCoupons, influencers } from '../../../core/database/schema';
import {
  TenantDatabase,
  type TenantTransaction,
} from '../../../core/database/tenant-database.service';
import { strictSafeParse } from '../../../core/validation/strict-input';
import type { AuthenticatedUser } from '../../auth/jwt.strategy';
import { AuditService } from '../audit.service';
import { couponValues, couponView } from './coupon-values';

const TIMEZONE = 'America/Sao_Paulo' as const;

function num(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.round(parsed) : 0;
}

@Injectable()
export class CouponsAdminService {
  constructor(
    private readonly db: TenantDatabase,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
  ) {}

  async list(): Promise<CouponsResponse> {
    const data = await this.db.runAsSystem(async (tx) => {
      const rows = await tx
        .select({
          coupon: influencerCoupons,
          influencerName: influencers.name,
          influencerArchivedAt: influencers.archivedAt,
        })
        .from(influencerCoupons)
        .leftJoin(influencers, eq(influencers.id, influencerCoupons.influencerId))
        .where(isNull(influencerCoupons.deletedAt))
        .orderBy(desc(influencerCoupons.active), desc(influencerCoupons.createdAt));
      const stats = await tx.execute<{
        coupon_id: string;
        redemptions: number;
        discount: string;
        revenue: string;
      }>(sql`
        select c.id as coupon_id,
               (select count(*)::int from coupon_redemptions r
                 where r.coupon_id = c.id and r.removed_at is null) as redemptions,
               coalesce((select sum(r.discount_cents) from coupon_redemptions r
                          where r.coupon_id = c.id and r.removed_at is null), 0)::text as discount,
               coalesce((select sum(p.amount_cents) from coupon_redemptions r
                          join payments p on p.user_id = r.user_id and p.status <> 'FAILED'
                         where r.coupon_id = c.id and r.removed_at is null), 0)::text as revenue
        from influencer_coupons c
        where c.deleted_at is null
      `);
      const byId = new Map(stats.map((stat) => [stat.coupon_id, stat]));
      const coupons = rows.map(({ coupon, influencerName, influencerArchivedAt }) => {
        const stat = byId.get(coupon.id);
        return {
          ...couponView(coupon),
          influencerId: coupon.influencerId,
          influencerName,
          influencerArchived: influencerArchivedAt !== null,
          redemptions: num(stat?.redemptions),
          revenueCents: num(stat?.revenue),
          discountGivenCents: num(stat?.discount),
        };
      });
      const activeInfluencers = await tx
        .select({ id: influencers.id, name: influencers.name })
        .from(influencers)
        .where(isNull(influencers.archivedAt))
        .orderBy(influencers.name);
      return {
        coupons,
        totals: {
          active: coupons.filter((coupon) => coupon.active).length,
          redemptions: coupons.reduce((sum, coupon) => sum + coupon.redemptions, 0),
          revenueCents: coupons.reduce((sum, coupon) => sum + coupon.revenueCents, 0),
          discountGivenCents: coupons.reduce((sum, coupon) => sum + coupon.discountGivenCents, 0),
        },
        influencers: activeInfluencers,
        siteUrl: this.config.siteUrl,
      };
    });
    return {
      data,
      meta: {
        generatedAt: new Date().toISOString(),
        timezone: TIMEZONE,
        dataQuality: [
          'Usos = cupons aplicados no pagamento e não removidos pelo aluno.',
          'Receita = pagamentos que de fato entraram de quem usou o cupom, já descontados estornos.',
          'Desconto concedido = soma dos descontos no momento de cada uso.',
        ],
      },
    };
  }

  async create(actor: AuthenticatedUser, body: unknown) {
    const input = this.parse(body);
    await this.db.runAsSystem(async (tx) => {
      const influencerId = await this.ownerOf(tx, input.influencerId ?? null);
      const [row] = await this.uniqueGuard(() =>
        tx
          .insert(influencerCoupons)
          .values({ ...couponValues(input), influencerId, createdBy: actor.userId })
          .returning({ id: influencerCoupons.id }),
      );
      if (!row) throw new BadRequestException('Não foi possível criar o cupom.');
      await this.audit.append(tx, {
        actorId: actor.userId,
        userId: actor.userId,
        action: 'marketing.coupon.create',
        entityType: 'influencer_coupons',
        entityId: row.id,
        changes: { code: input.code, label: input.label ?? null, influencerId },
      });
    });
    return this.list();
  }

  async update(actor: AuthenticatedUser, couponId: string, body: unknown) {
    const input = this.parse(body);
    await this.db.runAsSystem(async (tx) => {
      const current = await this.findLive(tx, couponId);
      const requested = input.influencerId ?? null;
      // Manter o dono atual vale mesmo se ele foi excluído; trocar exige influenciador ativo.
      const influencerId =
        requested === current.influencerId ? requested : await this.ownerOf(tx, requested);
      await this.uniqueGuard(() =>
        tx
          .update(influencerCoupons)
          .set({ ...couponValues(input), influencerId })
          .where(eq(influencerCoupons.id, couponId)),
      );
      await this.audit.append(tx, {
        actorId: actor.userId,
        userId: actor.userId,
        action: 'marketing.coupon.update',
        entityType: 'influencer_coupons',
        entityId: couponId,
        changes: { code: input.code, active: input.active, influencerId },
      });
    });
    return this.list();
  }

  /**
   * Ativa ou desativa. Desativar tira o cupom do checkout na hora; quem já aplicou e ainda não
   * pagou perde o desconto ao pagar (`CouponService.dropIfUnavailable`); quem já pagou mantém o
   * preço contratado.
   */
  async setActive(actor: AuthenticatedUser, couponId: string, active: boolean) {
    await this.db.runAsSystem(async (tx) => {
      const coupon = await this.findLive(tx, couponId);
      if (active && coupon.influencerId) {
        // Cupom de influenciador excluído não volta a valer enquanto for dele: a venda iria para
        // quem não é mais parceiro. O caminho é passar o cupom para a marca (Editar).
        const [owner] = await tx
          .select({ name: influencers.name, archivedAt: influencers.archivedAt })
          .from(influencers)
          .where(eq(influencers.id, coupon.influencerId))
          .limit(1);
        if (!owner || owner.archivedAt) {
          throw new BadRequestException(
            `Este cupom é do influenciador ${owner?.name ?? 'excluído'}, que foi excluído. Para usar de novo, edite o cupom e escolha "Movivo" como dono.`,
          );
        }
      }
      await tx.update(influencerCoupons).set({ active }).where(eq(influencerCoupons.id, couponId));
      await this.audit.append(tx, {
        actorId: actor.userId,
        userId: actor.userId,
        action: active ? 'marketing.coupon.activate' : 'marketing.coupon.deactivate',
        entityType: 'influencer_coupons',
        entityId: couponId,
        changes: { code: coupon.code, active },
      });
    });
    return this.list();
  }

  /**
   * Exclui. Cupom nunca usado é apagado de vez. Cupom com qualquer uso (inclusive removido pelo
   * aluno) fica marcado como excluído: some da lista e do checkout, o código fica livre para
   * um cupom novo e o histórico de vendas e comissões continua conferível.
   */
  async remove(actor: AuthenticatedUser, couponId: string) {
    await this.db.runAsSystem(async (tx) => {
      const coupon = await this.findLive(tx, couponId);
      const [usage] = await tx
        .select({ total: sql<number>`count(*)::int` })
        .from(couponRedemptions)
        .where(eq(couponRedemptions.couponId, couponId));
      const used = (usage?.total ?? 0) > 0;
      if (used) {
        await tx
          .update(influencerCoupons)
          .set({ active: false, deletedAt: new Date() })
          .where(eq(influencerCoupons.id, couponId));
      } else {
        await tx.delete(influencerCoupons).where(eq(influencerCoupons.id, couponId));
      }
      await this.audit.append(tx, {
        actorId: actor.userId,
        userId: actor.userId,
        action: 'marketing.coupon.delete',
        entityType: 'influencer_coupons',
        entityId: couponId,
        changes: { code: coupon.code, keptHistory: used },
      });
    });
    return this.list();
  }

  /** Cupom que ainda existe (não excluído). */
  private async findLive(tx: TenantTransaction, couponId: string) {
    const [coupon] = await tx
      .select()
      .from(influencerCoupons)
      .where(and(eq(influencerCoupons.id, couponId), isNull(influencerCoupons.deletedAt)))
      .limit(1);
    if (!coupon) throw new NotFoundException('Cupom não encontrado.');
    return coupon;
  }

  /** Dono do cupom: influenciador ativo, ou `null` para cupom da marca. */
  private async ownerOf(tx: TenantTransaction, influencerId: string | null) {
    if (!influencerId) return null;
    const [row] = await tx
      .select({ id: influencers.id })
      .from(influencers)
      .where(and(eq(influencers.id, influencerId), isNull(influencers.archivedAt)))
      .limit(1);
    if (!row) throw new BadRequestException('Influenciador não encontrado.');
    return row.id;
  }

  private async uniqueGuard<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      const code =
        (error as { code?: string }).code ?? (error as { cause?: { code?: string } }).cause?.code;
      if (code === '23505') throw new ConflictException('Já existe um cupom com esse código.');
      throw error;
    }
  }

  private parse(body: unknown): z.output<typeof couponInputSchema> {
    const result = strictSafeParse(couponInputSchema, body);
    if (!result.success) {
      throw new BadRequestException({
        code: 'INVALID_INPUT',
        message: result.error.issues[0]?.message ?? 'Dados inválidos.',
        issues: result.error.issues,
      });
    }
    return result.data;
  }
}
