/**
 * Escritas do Financeiro (lançar e estornar despesa). Passam pelo BFF, que só encaminha os
 * caminhos liberados em `control-mutation-path.ts`; o backend exige `FINANCE_WRITE`.
 */
import { expenseWriteResponseSchema, type CreateExpenseInput } from '@movivo/shared';

import { call } from './marketing-api';

export function createExpense(input: CreateExpenseInput) {
  return call('POST', 'finance/expenses', expenseWriteResponseSchema, input);
}

export function reverseExpense(id: string, reason: string) {
  return call('POST', `finance/expenses/${id}/reverse`, expenseWriteResponseSchema, { reason });
}
