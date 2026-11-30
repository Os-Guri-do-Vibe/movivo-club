/**
 * A refeição e o dia que o ALUNO escreveu ("almocei isso", "lanche da tarde", "ontem comi
 * pizza") valem mais que o lembrete pendente, o palpite do modelo e o relógio (achado do teste
 * de 2026-11-25: 7 registros em 7 alunos foram para a refeição errada, e "ontem" foi para hoje).
 */
import type { MealSlot } from '@movivo/shared';

import { fold } from '../planning/tasks/common';

const MEAL_WORDS: ReadonlyArray<[RegExp, MealSlot]> = [
  [/\bcafe da manha\b|\bdesjejum\b/, 'BREAKFAST'],
  [/\blanche da manha\b|\blanchinho da manha\b/, 'MORNING_SNACK'],
  [/\blanche da tarde\b|\bcafe da tarde\b/, 'AFTERNOON_SNACK'],
  [/\balmoco\b|\balmocei\b|\balmocar\b/, 'LUNCH'],
  [/\bjantar\b|\bjantei\b|\bjanta\b/, 'DINNER'],
  [/\bceia\b/, 'SUPPER'],
  [/\bpre[- ]?treino\b/, 'PRE_WORKOUT'],
  [/\b(cafe |lanche |refeicao )?pos[- ]?(treino|corrida)\b/, 'POST_WORKOUT'],
  [/\blanche\b|\blanchei\b/, 'AFTERNOON_SNACK'],
  [/^cafe\b|\btomei (o |um )?cafe\b/, 'BREAKFAST'],
];

/** A refeição citada pelo aluno (a primeira que aparece no texto), ou `null`. */
export function mealSlotFromText(text: string | null | undefined): MealSlot | null {
  if (!text) return null;
  const t = fold(text).trim();
  let best: { at: number; slot: MealSlot } | null = null;
  for (const [pattern, slot] of MEAL_WORDS) {
    const match = pattern.exec(t);
    if (match && (best === null || match.index < best.at)) best = { at: match.index, slot };
  }
  return best?.slot ?? null;
}

/** O aluno conta uma refeição de ontem ("ontem foi aniversário, comi pizza"). */
export function mentionsYesterday(text: string | null | undefined): boolean {
  if (!text) return false;
  const t = fold(text);
  return /\bontem\b/.test(t) && !/\banteontem\b/.test(t);
}

/**
 * Pergunta de calorias ou nutrientes sem dizer que comeu: é consulta, não registro (achado: "quantas
 * calorias tem um açaí? não vou comer agora" virou registro e recebeu "aqui eu não informo calorias").
 */
export function isFoodQuestion(text: string): boolean {
  const t = fold(text);
  const asks =
    /\bquant[ao]s? (calorias|kcal|proteinas?|gramas de proteina|carboidratos?|gorduras?)\b|\bquanto (tem|da) de (proteina|caloria|carboidrato)|\bqual (a caloria|o valor nutricional)\b/.test(
      t,
    );
  const ate = /\b(comi|comeu|almocei|jantei|lanchei|tomei|bebi|registra|pode registrar)\b/.test(t);
  return asks && !ate;
}
