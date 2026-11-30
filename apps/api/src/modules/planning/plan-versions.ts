/**
 * Números de versão dos protocolos.
 *
 * - `version` é a sequência interna: todo rascunho ganha um (inclusive o que falhou ou foi
 *   regerado), e é o que mantém a unicidade por aluno.
 * - `deliveredVersion` é o V1, V2… que a equipe e o aluno veem: só avança quando um protocolo
 *   CHEGA ao aluno (vira `ACTIVE`): primeira entrega, troca de exercício no protocolo, emenda do
 *   profissional, novo ciclo. Editar ou regerar antes do envio não muda o número.
 *
 * Treino e alimentação têm sequências separadas (decisão de 2026-11-28).
 */
import { eq, sql } from 'drizzle-orm';

import { nutritionPlans, trainingPlans } from '../../core/database/schema';
import type { TenantTransaction } from '../../core/database/tenant-database.service';

export type PlanTableKind = 'training' | 'nutrition';

const tableOf = (kind: PlanTableKind) => (kind === 'training' ? trainingPlans : nutritionPlans);

/** Próxima sequência interna (rascunho novo ou versão nova direto ativa). */
export async function nextPlanVersion(
  tx: TenantTransaction,
  userId: string,
  kind: PlanTableKind,
): Promise<number> {
  const table = tableOf(kind);
  const [row] = await tx
    .select({ max: sql<number | null>`max(${table.version})` })
    .from(table)
    .where(eq(table.userId, userId));
  return Number(row?.max ?? 0) + 1;
}

/** Próximo V do aluno: o maior número já entregue + 1. */
export async function nextDeliveredVersion(
  tx: TenantTransaction,
  userId: string,
  kind: PlanTableKind,
): Promise<number> {
  const table = tableOf(kind);
  const [row] = await tx
    .select({ max: sql<number | null>`max(${table.deliveredVersion})` })
    .from(table)
    .where(eq(table.userId, userId));
  return Number(row?.max ?? 0) + 1;
}
