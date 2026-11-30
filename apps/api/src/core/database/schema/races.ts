/**
 * Provas do aluno, o protocolo de suplementação de cada prova e os testes desse protocolo nos
 * treinos. A avaliação de viabilidade é calculada pelo código e guardada com a prova (é
 * recalculada a cada semana); a meta que o plano usa é a recomendada, nunca a declarada crua.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import {
  fuelingProtocolStageSchema,
  fuelingProtocolStatusSchema,
  fuelingTrialFocusSchema,
  fuelingTrialStatusSchema,
  raceGoalTypeSchema,
  raceKindSchema,
  racePrioritySchema,
  raceSourceSchema,
  raceStatusSchema,
  raceTargetClassificationSchema,
  type FuelingFeedback,
  type FuelingLimits,
  type FuelingProtocol,
  type FuelingTrialPlan,
  type RaceAssessment,
  type RaceDetails,
  type ReferencePerformance,
} from '@movivo/shared';

import {
  checkOneOf,
  eventTimestamp,
  primaryKeyColumn,
  timestampColumns,
  userIdColumn,
} from './_shared';
import { exceptionCases } from './coaching';
import { scheduledSessions, sessionExecutions } from './training';
import { users } from './users';

const ownerColumn = () =>
  userIdColumn()
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' });

export const studentRaces = pgTable(
  'student_races',
  {
    id: primaryKeyColumn(),
    userId: ownerColumn(),
    status: varchar('status', { length: 16 }).notNull().default('ACTIVE'),
    priority: varchar('priority', { length: 1 }).notNull().default('A'),
    source: varchar('source', { length: 16 }).notNull(),
    kind: varchar('kind', { length: 24 }).notNull(),
    raceDate: date('race_date').notNull(),
    distanceMeters: integer('distance_meters').notNull(),
    goalType: varchar('goal_type', { length: 8 }).notNull(),
    /** Nome, largada, altimetria, clima e meta declarada, como o aluno informou. */
    details: jsonb('details').$type<RaceDetails>().notNull(),
    /** Marca de referência que o aluno contou (a das execuções é lida na hora). */
    reference: jsonb('reference').$type<ReferencePerformance>(),
    assessment: jsonb('assessment').$type<RaceAssessment>(),
    /** Coluna própria para a fila e os relatórios filtrarem sem abrir o JSON. */
    classification: varchar('classification', { length: 16 }),
    recommendedTargetSeconds: integer('recommended_target_seconds'),
    resultSeconds: integer('result_seconds'),
    /** Treino escolhido para o teste de calibração (quando falta marca recente). */
    calibrationSessionId: uuid('calibration_session_id').references(() => scheduledSessions.id, {
      onDelete: 'set null',
    }),
    calibrationRemindedAt: eventTimestamp('calibration_reminded_at'),
    ...timestampColumns,
  },
  (t) => [
    index('idx_student_races_user').on(t.userId, t.status, t.raceDate),
    // Uma prova-alvo por vez: é ela que periodiza o plano.
    uniqueIndex('uq_student_races_active_a')
      .on(t.userId)
      .where(sql`${t.status} = 'ACTIVE' AND ${t.priority} = 'A'`),
    checkOneOf('ck_student_races_status', t.status, raceStatusSchema.options),
    checkOneOf('ck_student_races_priority', t.priority, racePrioritySchema.options),
    checkOneOf('ck_student_races_source', t.source, raceSourceSchema.options),
    checkOneOf('ck_student_races_kind', t.kind, raceKindSchema.options),
    checkOneOf('ck_student_races_goal_type', t.goalType, raceGoalTypeSchema.options),
    checkOneOf(
      'ck_student_races_classification',
      t.classification,
      raceTargetClassificationSchema.options,
    ),
  ],
);

export const raceFuelingProtocols = pgTable(
  'race_fueling_protocols',
  {
    id: primaryKeyColumn(),
    userId: ownerColumn(),
    raceId: uuid('race_id')
      .notNull()
      .references(() => studentRaces.id, { onDelete: 'cascade' }),
    version: smallint('version').notNull(),
    /** `INITIAL` abre os testes; `FINAL` é o da prova, refeito com o que os testes mostraram. */
    stage: varchar('stage', { length: 8 }).notNull(),
    status: varchar('status', { length: 16 }).notNull(),
    limits: jsonb('limits').$type<FuelingLimits>().notNull(),
    protocol: jsonb('protocol').$type<FuelingProtocol>().notNull(),
    /** Caso clínico: o nutricionista libera (sem liberação automática). */
    clinical: boolean('clinical').notNull().default(false),
    exceptionCaseId: uuid('exception_case_id').references(() => exceptionCases.id, {
      onDelete: 'set null',
    }),
    releaseAt: eventTimestamp('release_at'),
    releasedAt: eventTimestamp('released_at'),
    ...timestampColumns,
  },
  (t) => [
    uniqueIndex('uq_race_fueling_protocols_version').on(t.raceId, t.version),
    index('idx_race_fueling_protocols_user').on(t.userId, t.status),
    checkOneOf('ck_race_fueling_protocols_status', t.status, fuelingProtocolStatusSchema.options),
    checkOneOf('ck_race_fueling_protocols_stage', t.stage, fuelingProtocolStageSchema.options),
  ],
);

export const fuelingTrials = pgTable(
  'fueling_trials',
  {
    id: primaryKeyColumn(),
    userId: ownerColumn(),
    raceId: uuid('race_id')
      .notNull()
      .references(() => studentRaces.id, { onDelete: 'cascade' }),
    protocolId: uuid('protocol_id')
      .notNull()
      .references(() => raceFuelingProtocols.id, { onDelete: 'cascade' }),
    stage: smallint('stage').notNull(),
    focus: varchar('focus', { length: 16 }).notNull(),
    status: varchar('status', { length: 16 }).notNull().default('PLANNED'),
    plan: jsonb('plan').$type<FuelingTrialPlan>().notNull(),
    /** Treino da agenda que recebe o teste (escolhido entre os longões e as sessões-chave). */
    scheduledSessionId: uuid('scheduled_session_id').references(() => scheduledSessions.id, {
      onDelete: 'set null',
    }),
    scheduledOn: date('scheduled_on'),
    executionId: uuid('execution_id').references(() => sessionExecutions.id, {
      onDelete: 'set null',
    }),
    feedback: jsonb('feedback').$type<FuelingFeedback>(),
    /** O que mudou no protocolo por causa deste teste, em português. */
    adjustment: varchar('adjustment', { length: 600 }),
    /** Lembrete da véspera enviado (uma vez). */
    remindedAt: eventTimestamp('reminded_at'),
    /** Pedido de retorno enviado depois do treino (uma vez). */
    feedbackRequestedAt: eventTimestamp('feedback_requested_at'),
    completedAt: eventTimestamp('completed_at'),
    ...timestampColumns,
  },
  (t) => [
    uniqueIndex('uq_fueling_trials_stage').on(t.protocolId, t.stage),
    index('idx_fueling_trials_user_day').on(t.userId, t.scheduledOn),
    checkOneOf('ck_fueling_trials_focus', t.focus, fuelingTrialFocusSchema.options),
    checkOneOf('ck_fueling_trials_status', t.status, fuelingTrialStatusSchema.options),
  ],
);
