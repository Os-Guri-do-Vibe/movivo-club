/**
 * Provas do aluno: o que ele quer correr, a avaliação de viabilidade da meta (feita pelo código,
 * nunca pelo modelo), o protocolo de suplementação da prova e os testes desse protocolo nos
 * treinos. A prova pode vir da anamnese, do WhatsApp (sem nova anamnese) ou da equipe.
 *
 * Regra do produto: a segurança fica acima do resultado. A meta declarada é registrada como o
 * aluno disse; o plano usa a meta RECOMENDADA, que nunca é mais rápida do que o histórico dele
 * sustenta. E nada é estreado no dia da prova: o protocolo é testado antes, nos treinos.
 */
import { z } from 'zod';

import { isoDateTimeSchema, uuidSchema } from '../common.schema';

// --- Prova ---------------------------------------------------------------------------------

export const raceKindSchema = z.enum(['ROAD_RUN', 'TRAIL_RUN', 'HYROX', 'OTHER_ENDURANCE']);
export type RaceKind = z.infer<typeof raceKindSchema>;

export const RACE_KIND_LABELS: Readonly<Record<RaceKind, string>> = {
  ROAD_RUN: 'Corrida de rua',
  TRAIL_RUN: 'Corrida de trilha',
  HYROX: 'HYROX',
  OTHER_ENDURANCE: 'Outra prova de resistência',
};

/** `A` é a prova-alvo (a que periodiza o plano); `B`/`C` são provas de apoio. */
export const racePrioritySchema = z.enum(['A', 'B', 'C']);
export type RacePriority = z.infer<typeof racePrioritySchema>;

export const raceStatusSchema = z.enum(['ACTIVE', 'COMPLETED', 'CANCELED']);
export type RaceStatus = z.infer<typeof raceStatusSchema>;

export const raceSourceSchema = z.enum(['ANAMNESIS', 'WHATSAPP', 'STAFF']);
export type RaceSource = z.infer<typeof raceSourceSchema>;

/** O que o aluno quer: completar a prova ou fazer um tempo. */
export const raceGoalTypeSchema = z.enum(['FINISH', 'TIME']);
export type RaceGoalType = z.infer<typeof raceGoalTypeSchema>;

export const raceClimateSchema = z.enum(['COOL', 'MILD', 'HOT', 'HOT_HUMID']);
export type RaceClimate = z.infer<typeof raceClimateSchema>;

export const RACE_CLIMATE_LABELS: Readonly<Record<RaceClimate, string>> = {
  COOL: 'Frio',
  MILD: 'Ameno',
  HOT: 'Quente',
  HOT_HUMID: 'Quente e úmido',
};

/** Marca de referência: o que o aluno já fez, de onde veio a informação. */
export const referencePerformanceSchema = z.object({
  distanceMeters: z.number().int().min(1_000).max(100_000),
  seconds: z.number().int().min(180).max(86_400),
  /** Quando foi feita (aproximado vale). */
  on: z.iso.date().optional(),
  /** `TEST`: o teste de calibração que a MOVIVO pediu num treino (esforço máximo sustentável). */
  source: z.enum(['DECLARED', 'EXECUTION', 'RACE_RESULT', 'TEST']),
});
export type ReferencePerformance = z.infer<typeof referencePerformanceSchema>;

/** Dados da prova, como o aluno (ou a equipe) informou. */
export const raceDetailsSchema = z.object({
  kind: raceKindSchema,
  name: z.string().trim().min(1).max(120),
  date: z.iso.date(),
  distanceMeters: z.number().int().min(1_000).max(250_000),
  /** Horário da largada (HH:MM), quando se sabe: organiza a refeição pré-prova. */
  startTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional(),
  elevationGainMeters: z.number().int().min(0).max(15_000).optional(),
  climate: raceClimateSchema.optional(),
  goalType: raceGoalTypeSchema,
  /** Meta de tempo DECLARADA pelo aluno (o plano usa a recomendada). */
  declaredTargetSeconds: z.number().int().min(180).max(172_800).optional(),
});
export type RaceDetails = z.infer<typeof raceDetailsSchema>;

// --- Avaliação de viabilidade ---------------------------------------------------------------

/** Quão provável é a meta declarada, comparada à projeção do aluno no dia da prova. */
export const raceTargetClassificationSchema = z.enum([
  'PROBABLE',
  'POSSIBLE',
  'IMPROBABLE',
  'INCOMPATIBLE',
  'UNKNOWN',
]);
export type RaceTargetClassification = z.infer<typeof raceTargetClassificationSchema>;

export const RACE_TARGET_CLASSIFICATION_LABELS: Readonly<Record<RaceTargetClassification, string>> =
  {
    PROBABLE: 'Provável',
    POSSIBLE: 'Possível',
    IMPROBABLE: 'Improvável',
    INCOMPATIBLE: 'Incompatível com o momento atual',
    UNKNOWN: 'Ainda sem dados para avaliar',
  };

/** Dá para chegar à distância com segurança no prazo? (independe da meta de tempo). */
export const raceReadinessSchema = z.enum(['READY', 'ACHIEVABLE', 'TIGHT', 'UNSAFE']);
export type RaceReadiness = z.infer<typeof raceReadinessSchema>;

export const RACE_READINESS_LABELS: Readonly<Record<RaceReadiness, string>> = {
  READY: 'Base pronta para a distância',
  ACHIEVABLE: 'Base alcançável no prazo',
  TIGHT: 'Prazo apertado: progressão no limite',
  UNSAFE: 'Prazo insuficiente para a distância com segurança',
};

/** Dado que falta para avaliar com precisão, e como a MOVIVO vai coletá-lo. */
export const raceDataGapKeySchema = z.enum([
  'RECENT_PERFORMANCE',
  'WEEKLY_VOLUME',
  'LONGEST_RUN',
  'RUN_HISTORY',
  'HEART_RATE',
  'BODY_WEIGHT',
  'SWEAT_RATE',
  'GI_TOLERANCE',
  'RACE_CONDITIONS',
]);
export type RaceDataGapKey = z.infer<typeof raceDataGapKeySchema>;

export const raceDataGapSchema = z.object({
  key: raceDataGapKeySchema,
  importance: z.enum(['ESSENTIAL', 'USEFUL']),
  collectBy: z.enum(['ASK', 'TEST_SESSION', 'FUELING_TRIAL', 'WEARABLE', 'CHECK_IN']),
  label: z.string().trim().min(1).max(200),
});
export type RaceDataGap = z.infer<typeof raceDataGapSchema>;

export const timeRangeSchema = z.object({
  fastSeconds: z.number().int().min(60).max(172_800),
  slowSeconds: z.number().int().min(60).max(172_800),
});
export type TimeRange = z.infer<typeof timeRangeSchema>;

export const raceRiskSchema = z.enum([
  'ACTIVE_PAIN_OR_INJURY',
  'SAFETY_SIGNAL',
  'VOLUME_JUMP',
  'LOW_CONSISTENCY',
  'NO_RUNNING_BASE',
  'AGE_RECOVERY',
  'HEAT',
]);
export type RaceRisk = z.infer<typeof raceRiskSchema>;

export const raceAlternativeSchema = z.object({
  kind: z.enum(['LATER_DATE', 'SHORTER_DISTANCE', 'RUN_WALK', 'FINISH_GOAL', 'ADJUSTED_TIME']),
  description: z.string().trim().min(1).max(240),
});
export type RaceAlternative = z.infer<typeof raceAlternativeSchema>;

/** Resultado do motor de viabilidade (determinístico, recalculado a cada semana). */
export const raceAssessmentSchema = z.object({
  computedAt: isoDateTimeSchema,
  weeksAvailable: z.number().int().min(0).max(260),
  confidence: z.enum(['LOW', 'MEDIUM', 'HIGH']),
  basis: z.object({
    reference: referencePerformanceSchema.nullable(),
    weeklyKm: z.number().min(0).max(400).nullable(),
    longestRunKm: z.number().min(0).max(250).nullable(),
    /** Semanas com corrida nas últimas 8 (consistência). */
    runningWeeksLast8: z.number().int().min(0).max(8),
    level: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']),
  }),
  /** Estimativa de hoje para a distância da prova. */
  currentEstimateSeconds: z.number().int().nullable(),
  /** Faixa projetada para o dia da prova, com a evolução plausível no prazo. */
  projectedRange: timeRangeSchema.nullable(),
  declaredTargetSeconds: z.number().int().nullable(),
  classification: raceTargetClassificationSchema,
  readiness: raceReadinessSchema,
  recommendedGoal: raceGoalTypeSchema,
  /** Meta que o plano usa (nunca mais rápida que a projeção sustenta). */
  recommendedTargetSeconds: z.number().int().nullable(),
  volume: z.object({
    currentWeeklyKm: z.number().min(0).max(400),
    requiredPeakWeeklyKm: z.number().min(0).max(400),
    reachablePeakWeeklyKm: z.number().min(0).max(400),
    requiredLongRunKm: z.number().min(0).max(250),
  }),
  /** Semanas mínimas para a distância com segurança, a partir da base de hoje. */
  minWeeksSafe: z.number().int().min(0).max(104),
  risks: z.array(raceRiskSchema).max(7),
  /** Por que a classificação, em frases curtas (para o aluno e para a equipe). */
  reasons: z.array(z.string().trim().min(1).max(300)).max(8),
  alternatives: z.array(raceAlternativeSchema).max(4),
  gaps: z.array(raceDataGapSchema).max(9),
});
export type RaceAssessment = z.infer<typeof raceAssessmentSchema>;

// --- Protocolo de suplementação da prova ----------------------------------------------------

/** Recursos ergogênicos que a metodologia de nutrição pode liberar para a prova. */
export const ergogenicSchema = z.enum(['CAFFEINE', 'SODIUM_BICARBONATE', 'NITRATE']);
export type Ergogenic = z.infer<typeof ergogenicSchema>;

export const ERGOGENIC_LABELS: Readonly<Record<Ergogenic, string>> = {
  CAFFEINE: 'Cafeína',
  SODIUM_BICARBONATE: 'Bicarbonato de sódio',
  NITRATE: 'Nitrato (suco de beterraba)',
};

const rangeSchema = z.object({ min: z.number().min(0), max: z.number().min(0) });
export type NumberRange = z.infer<typeof rangeSchema>;

/**
 * Limites calculados pelo código para ESTE aluno e ESTA prova, a partir da metodologia publicada.
 * O agente de nutrição escolhe dentro deles; o validador recusa o que sair.
 */
export const fuelingLimitsSchema = z.object({
  expectedMinutes: z.number().int().min(5).max(2_880),
  bodyMassKg: z.number().min(30).max(250).nullable(),
  carbGPerHour: rangeSchema,
  fluidMlPerHour: rangeSchema,
  sodiumMgPerHour: rangeSchema,
  carbLoading: z
    .object({ gPerKgPerDay: rangeSchema, days: z.number().int().min(1).max(3) })
    .nullable(),
  preRaceMeal: z.object({ carbGPerKg: rangeSchema, hoursBefore: rangeSchema }),
  /** Doses por recurso liberado (mg ou g totais para o peso do aluno). */
  ergogenics: z.array(
    z.object({ kind: ergogenicSchema, unit: z.enum(['mg', 'g']), dose: rangeSchema }),
  ),
  trialsRequired: z.number().int().min(0).max(6),
  /** Último teste até X dias antes da prova. */
  lastTrialDaysBefore: z.number().int().min(1).max(30),
  /** Prova perto demais para testar: só o que o aluno já usa, nada novo. */
  conservative: z.boolean(),
  /** Taxa de suor medida nos testes (ml/h), quando houver. */
  sweatRateMlPerHour: z.number().int().min(100).max(3_500).nullable(),
});
export type FuelingLimits = z.infer<typeof fuelingLimitsSchema>;

export const fuelingStepPhaseSchema = z.enum(['DAYS_BEFORE', 'RACE_MORNING', 'DURING', 'AFTER']);
export type FuelingStepPhase = z.infer<typeof fuelingStepPhaseSchema>;

export const FUELING_STEP_PHASE_LABELS: Readonly<Record<FuelingStepPhase, string>> = {
  DAYS_BEFORE: 'Dias antes',
  RACE_MORNING: 'Antes da largada',
  DURING: 'Durante a prova',
  AFTER: 'Depois da prova',
};

export const fuelingStepSchema = z.object({
  phase: fuelingStepPhaseSchema,
  /** Quando (ex.: "2 dias antes", "3 h antes da largada", "a cada 20 min"). */
  when: z.string().trim().min(1).max(60),
  instruction: z.string().trim().min(1).max(300),
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        amount: z.string().trim().min(1).max(60),
      }),
    )
    .max(6),
});
export type FuelingStep = z.infer<typeof fuelingStepSchema>;

/** Foco de cada etapa de teste: tolerância, alvo, recurso ergogênico e ensaio geral. */
export const fuelingTrialFocusSchema = z.enum(['TOLERANCE', 'TARGET', 'ERGOGENIC', 'REHEARSAL']);
export type FuelingTrialFocus = z.infer<typeof fuelingTrialFocusSchema>;

export const FUELING_TRIAL_FOCUS_LABELS: Readonly<Record<FuelingTrialFocus, string>> = {
  TOLERANCE: 'Tolerância (meia dose)',
  TARGET: 'Dose-alvo',
  ERGOGENIC: 'Recurso ergogênico',
  REHEARSAL: 'Ensaio geral da prova',
};

export const fuelingTrialPlanSchema = z.object({
  stage: z.number().int().min(1).max(6),
  focus: fuelingTrialFocusSchema,
  /** Em que treino o teste acontece. */
  session: z.enum(['LONG', 'QUALITY']),
  carbGPerHour: z.number().min(0).max(150),
  fluidMlPerHour: z.number().min(0).max(1_500),
  sodiumMgPerHour: z.number().min(0).max(2_000),
  ergogenic: ergogenicSchema.nullable(),
  instructions: z.string().trim().min(1).max(500),
});
export type FuelingTrialPlan = z.infer<typeof fuelingTrialPlanSchema>;

export const fuelingProtocolSchema = z.object({
  /** Em 2 a 4 frases, para o aluno, sem prometer resultado. */
  summary: z.string().trim().min(1).max(700),
  targets: z.object({
    carbGPerHour: z.number().min(0).max(150),
    fluidMlPerHour: z.number().min(0).max(1_500),
    sodiumMgPerHour: z.number().min(0).max(2_000),
  }),
  steps: z.array(fuelingStepSchema).min(2).max(16),
  ergogenics: z
    .array(
      z.object({
        kind: ergogenicSchema,
        /** Dose para o peso do aluno, com unidade (ex.: "200 mg", "21 g"). */
        dose: z.string().trim().min(1).max(40),
        timing: z.string().trim().min(1).max(120),
      }),
    )
    .max(3),
  trials: z.array(fuelingTrialPlanSchema).max(6),
  cautions: z.array(z.string().trim().min(1).max(250)).max(6),
  professionalNote: z.string().trim().min(1).max(800),
});
export type FuelingProtocol = z.infer<typeof fuelingProtocolSchema>;

/** `INITIAL` abre os testes nos treinos; `FINAL` é o protocolo da prova, refeito com os testes. */
export const fuelingProtocolStageSchema = z.enum(['INITIAL', 'FINAL']);
export type FuelingProtocolStage = z.infer<typeof fuelingProtocolStageSchema>;

export const fuelingProtocolStatusSchema = z.enum([
  /** Na fila do nutricionista: liberado sozinho ao fim da janela (ou obrigatório, no caso clínico). */
  'PENDING_REVIEW',
  'ACTIVE',
  'SUPERSEDED',
  'REJECTED',
]);
export type FuelingProtocolStatus = z.infer<typeof fuelingProtocolStatusSchema>;

// --- Testes nos treinos ---------------------------------------------------------------------

export const fuelingTrialStatusSchema = z.enum(['PLANNED', 'DONE', 'SKIPPED']);
export type FuelingTrialStatus = z.infer<typeof fuelingTrialStatusSchema>;

export const giSymptomSchema = z.enum([
  'NAUSEA',
  'BLOATING',
  'STOMACH_CRAMPS',
  'URGENCY',
  'REFLUX',
  'DIARRHEA',
  'JITTERS',
  'HEADACHE',
]);
export type GiSymptom = z.infer<typeof giSymptomSchema>;

export const GI_SYMPTOM_LABELS: Readonly<Record<GiSymptom, string>> = {
  NAUSEA: 'Náusea',
  BLOATING: 'Estufamento',
  STOMACH_CRAMPS: 'Cólica no estômago',
  URGENCY: 'Vontade urgente de ir ao banheiro',
  REFLUX: 'Refluxo/azia',
  DIARRHEA: 'Diarreia',
  JITTERS: 'Tremor ou agitação',
  HEADACHE: 'Dor de cabeça',
};

/** O que o aluno conta depois do treino com teste (página do treino ou WhatsApp). */
export const fuelingFeedbackSchema = z.object({
  followedPlan: z.enum(['FULL', 'PARTIAL', 'NO']),
  /** 0 = estômago tranquilo, 10 = muito desconforto. */
  giDistress: z.number().int().min(0).max(10),
  symptoms: z.array(giSymptomSchema).max(8),
  /** Energia no fim do treino: 1 = acabou, 5 = sobrou. */
  energyLate: z.number().int().min(1).max(5),
  muscleCramps: z.boolean(),
  weightBeforeKg: z.number().min(30).max(250).optional(),
  weightAfterKg: z.number().min(30).max(250).optional(),
  /** Líquido bebido durante o treino (ml), para a taxa de suor. */
  fluidTakenMl: z.number().int().min(0).max(6_000).optional(),
  durationMinutes: z.number().int().min(10).max(600).optional(),
  heat: raceClimateSchema.optional(),
  notes: z.string().trim().max(300).optional(),
});
export type FuelingFeedback = z.infer<typeof fuelingFeedbackSchema>;

// --- Leituras (painel e página do aluno) ----------------------------------------------------

export const fuelingTrialViewSchema = z.object({
  id: uuidSchema,
  stage: z.number().int(),
  focus: fuelingTrialFocusSchema,
  status: fuelingTrialStatusSchema,
  scheduledOn: z.iso.date().nullable(),
  plan: fuelingTrialPlanSchema,
  feedback: fuelingFeedbackSchema.nullable(),
  /** O que mudou no protocolo por causa deste teste. */
  adjustment: z.string().nullable(),
});
export type FuelingTrialView = z.infer<typeof fuelingTrialViewSchema>;

export const fuelingProtocolViewSchema = z.object({
  id: uuidSchema,
  version: z.number().int(),
  stage: fuelingProtocolStageSchema,
  status: fuelingProtocolStatusSchema,
  limits: fuelingLimitsSchema,
  protocol: fuelingProtocolSchema,
  /** Quando sai sozinho para o aluno, se o nutricionista não agir. */
  releaseAt: isoDateTimeSchema.nullable(),
  /** Caso clínico: só o nutricionista libera. */
  clinical: z.boolean(),
  exceptionCaseId: uuidSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type FuelingProtocolView = z.infer<typeof fuelingProtocolViewSchema>;

export const raceViewSchema = z.object({
  id: uuidSchema,
  status: raceStatusSchema,
  priority: racePrioritySchema,
  source: raceSourceSchema,
  details: raceDetailsSchema,
  reference: referencePerformanceSchema.nullable(),
  assessment: raceAssessmentSchema.nullable(),
  resultSeconds: z.number().int().nullable(),
  fueling: fuelingProtocolViewSchema.nullable(),
  trials: z.array(fuelingTrialViewSchema),
  createdAt: isoDateTimeSchema,
});
export type RaceView = z.infer<typeof raceViewSchema>;

/** Edição do protocolo pelo nutricionista na fila (valida contra os limites calculados). */
export const fuelingProtocolEditSchema = z.object({
  protocol: fuelingProtocolSchema,
});
export type FuelingProtocolEdit = z.infer<typeof fuelingProtocolEditSchema>;

// --- Utilidades -----------------------------------------------------------------------------

/** "1h25min", "47min30s", "3h05min". */
export function formatRaceTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h${String(m).padStart(2, '0')}min`;
  return s > 0 ? `${m}min${String(s).padStart(2, '0')}s` : `${m}min`;
}

/** "5 km", "21,1 km", "42,2 km". */
export function formatRaceDistance(meters: number): string {
  const km = meters / 1000;
  const text = Number.isInteger(km) ? String(km) : km.toFixed(1).replace('.', ',');
  return `${text} km`;
}

/** Ritmo médio em min/km ("5:40/km"). */
export function formatPacePerKm(seconds: number, meters: number): string {
  const perKm = Math.round(seconds / (meters / 1000));
  return `${Math.floor(perKm / 60)}:${String(perKm % 60).padStart(2, '0')}/km`;
}
