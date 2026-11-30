/**
 * Protocolo de treino montado pelo profissional "do zero": um esqueleto válido, com uma sessão de
 * exemplo por modalidade escolhida, que ele ajusta no editor da Fila antes de liberar. Serve para
 * o aluno que pediu outra modalidade (ou combinação) e para quando a geração automática falhou e
 * ainda não há protocolo entregue para editar.
 */
import type { CoachedModality, PlanSession, TrainingPlanStructure } from '@movivo/shared';

const MODALITY_NAME: Readonly<Record<CoachedModality, string>> = {
  STRENGTH: 'Musculação',
  RUNNING: 'Corrida',
  HYROX: 'HYROX',
};

/** Nome da modalidade em português (código desconhecido vira "outra modalidade"). */
export function modalityName(modality: string): string {
  return (MODALITY_NAME as Record<string, string>)[modality] ?? 'outra modalidade';
}

/** Ordem de prioridade estável: a escolhida primeiro, sem repetir. */
export function uniqueModalities(modalities: readonly CoachedModality[]): CoachedModality[] {
  return [...new Set(modalities)].slice(0, 3);
}

/** Lista legível ("Musculação e Corrida"). */
export function modalitiesLabel(modalities: readonly CoachedModality[]): string {
  const names = modalities.map((m) => MODALITY_NAME[m]);
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`;
}

function strengthSession(exercise: { id: string; name: string }): PlanSession {
  return {
    key: 'STR_A',
    title: 'Força A',
    purpose: 'Sessão de força montada pelo profissional.',
    priority: 'KEY',
    weeklyFrequency: 1,
    estimatedMinutes: 45,
    estimatedRpe: 6,
    content: {
      modality: 'STRENGTH',
      focus: 'Corpo inteiro',
      exercises: [
        {
          exerciseId: exercise.id,
          name: exercise.name,
          sets: 3,
          reps: { min: 8, max: 12 },
          loadStrategy: 'DOUBLE_PROGRESSION',
          rir: 2,
          restSeconds: 90,
        },
      ],
    },
  };
}

const RUNNING_SESSION: PlanSession = {
  key: 'RUN_A',
  title: 'Corrida leve',
  purpose: 'Base aeróbia montada pelo profissional.',
  priority: 'KEY',
  weeklyFrequency: 1,
  estimatedMinutes: 35,
  estimatedRpe: 4,
  content: {
    modality: 'RUNNING',
    kind: 'EASY',
    workoutType: 'EASY_RUN',
    terrain: 'ANY',
    segments: [
      { type: 'WARMUP', durationSeconds: 600, target: { by: 'ZONE', zone: 'Z1' } },
      { type: 'STEADY', durationSeconds: 1_200, target: { by: 'ZONE', zone: 'Z2' } },
      { type: 'COOLDOWN', durationSeconds: 300, target: { by: 'ZONE', zone: 'Z1' } },
    ],
  },
};

const HYROX_SESSION: PlanSession = {
  key: 'HYX_A',
  title: 'HYROX: base',
  purpose: 'Corrida e estações montadas pelo profissional.',
  priority: 'KEY',
  weeklyFrequency: 1,
  estimatedMinutes: 40,
  estimatedRpe: 6,
  content: {
    modality: 'HYROX',
    kind: 'ENGINE',
    rounds: 2,
    blocks: [
      { type: 'RUN', distanceMeters: 1_000, target: { by: 'ZONE', zone: 'Z2' } },
      { type: 'STATION', station: 'SKIERG', distanceMeters: 500 },
      { type: 'STATION', station: 'WALL_BALLS', reps: 20 },
      { type: 'REST', durationSeconds: 90 },
    ],
  },
};

/**
 * Esqueleto com as modalidades escolhidas, na ordem de prioridade. Musculação precisa de um
 * exercício do catálogo seguro para o aluno (o primeiro da lista); sem nenhum, ela fica de fora.
 */
export function manualTrainingSkeleton(
  modalities: readonly CoachedModality[],
  strengthExercise: { id: string; name: string } | null,
): TrainingPlanStructure {
  const chosen = uniqueModalities(modalities).filter(
    (m) => m !== 'STRENGTH' || strengthExercise !== null,
  );
  const sessions = chosen.flatMap((modality): PlanSession[] => {
    if (modality === 'STRENGTH') return strengthExercise ? [strengthSession(strengthExercise)] : [];
    return [modality === 'RUNNING' ? RUNNING_SESSION : HYROX_SESSION];
  });
  return {
    summary: `Protocolo de ${modalitiesLabel(chosen)} montado pelo profissional.`,
    modalityPriorities: chosen.map((modality, index) => ({ modality, priority: index + 1 })),
    phases: [
      {
        name: 'Bloco inicial',
        focus: 'Protocolo montado pelo profissional.',
        weeks: 4,
        endsWithDeload: false,
      },
    ],
    sessions,
  };
}
