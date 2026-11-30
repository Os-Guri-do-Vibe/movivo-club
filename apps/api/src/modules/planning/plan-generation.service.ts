/**
 * Geração do plano integrado de um aluno: do onboarding concluído à primeira semana agendada.
 *
 *   estratégia (Motor de Objetivos) → blocos por modalidade → reconciliação híbrida →
 *   verificação determinística → nutrição → decisão do motor de políticas → publicação.
 *
 * Os agentes PROPÕEM; cada saída passa por validadores determinísticos e correção; a publicação
 * só acontece se o motor de políticas autorizar (senão abre um caso para a equipe). O que muda
 * o estado do aluno roda numa transação só, com os eventos no outbox.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { and, desc, eq, inArray, isNull, like, or, sql } from 'drizzle-orm';

import {
  type CoachedModality,
  type CoachingProposal,
  formatAgentFailure,
  POSTURE_REGION_LABELS,
  type GoalStrategy,
  type Mesocycle,
  type PostureRegion,
  type SessionPlan,
  type NutritionPlanStructure,
  type PlanSession,
  type TrainingPlanStructure,
} from '@movivo/shared';

import type { AgentContextSources } from '../../core/agents/agent-context';
import {
  AgentRunner,
  AgentTaskError,
  extractJson,
  type AgentRunResult,
  type PinnedModel,
} from '../../core/agents/agent-runner';
import type { AgentTask, StateSlice } from '../../core/agents/agent-task';
import {
  coachingProposals,
  domainEvents,
  exceptionCases,
  nutritionPlans,
  studentPreferences,
  trainingPlans,
} from '../../core/database/schema';
import {
  TenantDatabase,
  type TenantTransaction,
} from '../../core/database/tenant-database.service';
import { ExerciseCatalogProvider } from '../catalog/exercises/exercise-catalog-provider.service';
import { DecisionPipeline } from '../coaching/decision/decision-pipeline.service';
import { PhysiqueAssessmentService } from '../body-assessment/physique-assessment.service';
import { OutboxRelay } from '../domain-events/outbox-relay';
import { PublishedMethodologyReader } from '../methodology/published-methodology.reader';
import { StudentStateReader } from '../student-state/student-state.reader';
import { checkTrainingPlan, type PlanCheckContext } from './calc/plan-check';
import { withPaceReferences } from './calc/pace-reference';
import { nutritionRules, hybridRules, hyroxRules } from './calc/params';
import {
  externalSessionsOf,
  fallbackSessionPlan,
  hyroxInputOf,
  levelOf,
  mesocyclePhaseOf,
  nutritionInputOf,
  paceReferenceContextOf,
  planCheckContextOf,
  runningInputOf,
  scheduleContextOf,
  strategyInputOf,
  strengthInputOf,
  viableStrengthExercises,
  withCatalogNames,
} from './inputs';
import { PlanDelivery } from './plan-delivery.service';
import {
  goalStrategyOf,
  latestTrainingSessions,
  PlanPublisher,
  type ScheduleContext,
} from './plan-publisher.service';
import { parseStateView, type StateView } from './state-view';
import type { BlockOutput } from './tasks/blocks';
import { hybridTask, type HybridInput } from './tasks/hybrid';
import { trainingPreferencesTask } from './tasks/training-preferences';
import { EQUIPMENT_STYLE_KEY, MUSCLE_PREFERENCE_PREFIX, preferenceViolations } from './inputs';
import { hyroxTask } from './tasks/hyrox';
import { coordinatorInputOf, coordinatorTask, type CoordinatorOutput } from './tasks/coordinator';
import { FoodCandidatesService } from '../nutrition/food-candidates.service';
import {
  finalizeNutrition,
  nutritionOutputSchema,
  nutritionTask,
  type NutritionOutput,
} from './tasks/nutrition';
import { manualTrainingSkeleton, modalityName } from './manual-protocol';
import { runningTask } from './tasks/running';
import { strategyTask } from './tasks/strategy';
import { strengthTask } from './tasks/strength';

export const PLAN_STATE_SLICES: readonly StateSlice[] = [
  'identity',
  'goals',
  'availability',
  'restrictions',
  'preferences',
  'training',
  'body',
  'bodyComposition',
  'safety',
];

/** Próximo ciclo: a reavaliação do aluno e a análise dos agentes orientam os dois protocolos novos. */
export interface PlanRenewal {
  trainingInstruction: string;
  nutritionInstruction: string;
  /** Mesociclo de musculação do próximo ciclo, escolhido na reavaliação. */
  trainingMesocycle?: Mesocycle;
  /** Contexto para quem audita o protocolo na Fila (resumo do ciclo, pontos de saúde). */
  notes: string[];
}

export type PlanGenerationResult =
  | { status: 'PUBLISHED'; trainingPlanId: string; nutritionPlanId: string; linkSent: boolean }
  | { status: 'PENDING_REVIEW'; exceptionCaseIds: string[] }
  | { status: 'ADJUSTED'; planId: string }
  | { status: 'SKIPPED'; reason: 'SAFETY_SIGNAL' | 'ALREADY_PLANNED' | 'NO_ADJUSTMENT' }
  | { status: 'FAILED'; exceptionCaseId: string; reason: string };

const WEEKDAY_PT: Record<string, string> = {
  MON: 'segunda',
  TUE: 'terça',
  WED: 'quarta',
  THU: 'quinta',
  FRI: 'sexta',
  SAT: 'sábado',
  SUN: 'domingo',
};

/**
 * Instrução da rodada de correção: o que a verificação final reprovou e a semana real do aluno,
 * para o agente refazer a divisão (não só repetir a mesma com outra ordem).
 */
function repairInstructionOf(
  violations: readonly { message: string }[],
  context: PlanCheckContext,
): string {
  const days = [...new Set(context.windows.map((w) => w.weekday))]
    .map(
      (d) =>
        `${WEEKDAY_PT[d] ?? d} (até ${Math.max(...context.windows.filter((w) => w.weekday === d).map((w) => w.maxMinutes))} min)`,
    )
    .join(', ');
  return [
    'A versão anterior do plano foi reprovada na verificação final da agenda:',
    ...violations.map((v) => `- ${v.message}`),
    `Dias disponíveis do aluno: ${days}.`,
    'Refaça a divisão para caber nesses dias: duas sessões que carregam o mesmo grupo de inferiores (quadríceps, glúteo ou posterior de coxa) precisam de 48 h entre si, e a mesma sessão não se repete em dias seguidos. Distribua os grupos de perna entre as sessões ou reduza a frequência de uma sessão em vez de deixá-la sem dia.',
  ].join('\n');
}

/** Marca da última leitura do texto de preferências de treino (hash do texto lido). */
const TRAINING_TEXT_READ_KEY = 'training_text_read';

export class PlanningBlocked extends Error {
  constructor(
    readonly domain: 'TRAINING' | 'NUTRITION' | 'GENERAL',
    message: string,
  ) {
    super(message);
  }
}

/**
 * Alinhamento e simetria que a IA observou nas fotos, para o profissional que audita o protocolo.
 * Vão na justificativa do protocolo; ao aluno chegam como percepção, nunca como diagnóstico.
 */
export function physiqueNotesOf(view: StateView): string[] {
  const composition = view.bodyComposition;
  if (!composition) return [];
  const posture = composition.posture.map(
    (p) => `${POSTURE_REGION_LABELS[p.region as PostureRegion] ?? p.region}: ${p.finding}`,
  );
  const symmetry = composition.symmetry ? [`Simetria: ${composition.symmetry}`] : [];
  const lines = [...posture, ...symmetry];
  return lines.length === 0
    ? []
    : [`Avaliação postural por foto (leitura da IA, para auditoria): ${lines.join('; ')}.`];
}

/** Teto da saída reprovada guardada no caso (um bloco de treino completo fica bem abaixo). */
const MAX_REJECTED_OUTPUT_CHARS = 200_000;

/**
 * O que o caso de falha guarda para o diagnóstico: tarefa, todas as violações e a última saída
 * reprovada (como JSON quando der, senão o texto cru, cortado no teto).
 */
export function failureDiagnostics(error: AgentTaskError): Record<string, unknown> {
  const text = error.rejectedOutput;
  let rejectedOutput: unknown = null;
  if (text !== null) {
    try {
      rejectedOutput = extractJson(text);
    } catch {
      rejectedOutput = text.slice(0, MAX_REJECTED_OUTPUT_CHARS);
    }
  }
  if (JSON.stringify(rejectedOutput).length > MAX_REJECTED_OUTPUT_CHARS) {
    rejectedOutput = (text ?? '').slice(0, MAX_REJECTED_OUTPUT_CHARS);
  }
  return {
    taskId: error.taskId,
    violations: error.violations,
    modelRunIds: error.modelRunIds,
    rejectedOutput,
  };
}

/** Data de hoje no fuso do aluno (padrão: São Paulo). */
export function todayIn(timezone: string | null, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone ?? 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

@Injectable()
export class PlanGenerationService {
  constructor(
    private readonly db: TenantDatabase,
    private readonly runner: AgentRunner,
    private readonly stateReader: StudentStateReader,
    private readonly methodology: PublishedMethodologyReader,
    private readonly catalog: ExerciseCatalogProvider,
    private readonly pipeline: DecisionPipeline,
    private readonly publisher: PlanPublisher,
    private readonly foods: FoodCandidatesService,
    private readonly delivery: PlanDelivery,
    private readonly outbox: OutboxRelay,
    private readonly physique: PhysiqueAssessmentService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(PlanGenerationService.name);
  }

  /** Modelo fixado pela operação para os agentes desta geração (ver `withPinnedModel`). */
  private readonly pinned = new AsyncLocalStorage<PinnedModel>();

  /**
   * Roda `work` com todos os agentes de planejamento num único modelo, sem reserva de outro
   * fornecedor (ex.: regerar um protocolo só no DeepSeek). Vale só dentro desta chamada: outros
   * jobs em paralelo seguem a configuração do tier. A avaliação por foto (visão) não muda.
   */
  withPinnedModel<T>(model: PinnedModel | undefined, work: () => Promise<T>): Promise<T> {
    return model ? this.pinned.run(model, work) : work();
  }

  async generate(
    userId: string,
    options: { triggerEventId?: string | null; now?: Date; renewal?: PlanRenewal } = {},
  ): Promise<PlanGenerationResult> {
    const triggerEventId = options.triggerEventId ?? null;
    return this.withFailureCase(userId, triggerEventId, () =>
      this.run(userId, triggerEventId, options.now ?? new Date(), options.renewal),
    );
  }

  /**
   * Pedido de ajuste feito na fila: o caso encerrado traz a proposta (qual rascunho) e a orientação
   * do profissional (que só vive no banco, nunca na fila do Redis). O rascunho recusado vira
   * `SUPERSEDED` e os agentes refazem só aquele protocolo.
   */
  adjustFromCase(
    userId: string,
    exceptionCaseId: string,
    options: { triggerEventId?: string | null; now?: Date } = {},
  ): Promise<PlanGenerationResult> {
    return this.redoFromCase(userId, exceptionCaseId, 'ADJUSTMENT_REQUESTED', options);
  }

  /**
   * Regerar do zero, pedido na fila: mesmo caminho do ajuste, mas SEM orientação. O rascunho
   * recusado vira `SUPERSEDED` e os agentes montam outro protocolo daquele tipo a partir do
   * Estado do Aluno e da estratégia salva (o rascunho antigo não entra na entrada).
   */
  regenerateFromCase(
    userId: string,
    exceptionCaseId: string,
    options: { triggerEventId?: string | null; now?: Date } = {},
  ): Promise<PlanGenerationResult> {
    return this.redoFromCase(userId, exceptionCaseId, 'REGENERATION_REQUESTED', options);
  }

  private async redoFromCase(
    userId: string,
    exceptionCaseId: string,
    outcome: 'ADJUSTMENT_REQUESTED' | 'REGENERATION_REQUESTED',
    options: { triggerEventId?: string | null; now?: Date },
  ): Promise<PlanGenerationResult> {
    const request = await this.db.runAsSystem(async (tx) => {
      const [row] = await tx
        .select({ resolution: exceptionCases.resolution, action: coachingProposals.action })
        .from(exceptionCases)
        .innerJoin(
          coachingProposals,
          eq(coachingProposals.id, sql`(${exceptionCases.subject}->>'proposalId')::uuid`),
        )
        .where(and(eq(exceptionCases.id, exceptionCaseId), eq(exceptionCases.userId, userId)));
      const note = row?.resolution?.note;
      const action = row?.action;
      // Ajuste exige a orientação gravada no caso; a regeneração do zero não leva nenhuma.
      const instruction =
        outcome === 'ADJUSTMENT_REQUESTED' && typeof note === 'string' ? note : undefined;
      if (
        row?.resolution?.outcome !== outcome ||
        (outcome === 'ADJUSTMENT_REQUESTED' && instruction === undefined) ||
        (action?.type !== 'PUBLISH_TRAINING_PLAN' && action?.type !== 'PUBLISH_NUTRITION_PLAN')
      ) {
        return null;
      }
      const training = action.type === 'PUBLISH_TRAINING_PLAN';
      const table = training ? trainingPlans : nutritionPlans;
      await tx
        .update(table)
        .set({ status: 'SUPERSEDED' })
        .where(
          and(eq(table.id, action.planId), eq(table.userId, userId), eq(table.status, 'DRAFT')),
        );
      return { domain: training ? ('TRAINING' as const) : ('NUTRITION' as const), instruction };
    });
    if (!request) return { status: 'SKIPPED', reason: 'NO_ADJUSTMENT' };
    return this.adjust(userId, request.domain, request.instruction, {
      ...options,
      sourceCaseId: exceptionCaseId,
    });
  }

  /**
   * Encerrar um caso de falha na Fila tenta de novo o que falhou: a regeração ou o ajuste daquele
   * protocolo (com a mesma orientação, lida do caso de origem) ou, sem origem, a geração inicial.
   */
  async retryFromFailureCase(
    userId: string,
    failureCaseId: string,
    options: { triggerEventId?: string | null; now?: Date } = {},
  ): Promise<PlanGenerationResult> {
    const [failure] = await this.db.runAsSystem((tx) =>
      tx
        .select({ subject: exceptionCases.subject })
        .from(exceptionCases)
        .where(and(eq(exceptionCases.id, failureCaseId), eq(exceptionCases.userId, userId))),
    );
    const { sourceCaseId, redoDomain } = failure?.subject ?? {};
    if (sourceCaseId) {
      const [source] = await this.db.runAsSystem((tx) =>
        tx
          .select({ resolution: exceptionCases.resolution })
          .from(exceptionCases)
          .where(and(eq(exceptionCases.id, sourceCaseId), eq(exceptionCases.userId, userId))),
      );
      const outcome = source?.resolution?.outcome;
      if (outcome === 'ADJUSTMENT_REQUESTED' || outcome === 'REGENERATION_REQUESTED') {
        return this.redoFromCase(userId, sourceCaseId, outcome, options);
      }
    }
    if (redoDomain === 'TRAINING' || redoDomain === 'NUTRITION') {
      return this.adjust(userId, redoDomain, undefined, options);
    }
    return this.generate(userId, options);
  }

  /**
   * O aluno mudou a rotina pelo chat (dias, tempo por treino, modalidade nova): a disponibilidade
   * e as modalidades já estão no Estado do Aluno; a estratégia e os protocolos são refeitos a partir
   * de hoje com a orientação do pedido, que vive no evento (no banco, nunca na fila do Redis).
   */
  async regenerateForRoutine(
    userId: string,
    triggerEventId: string,
    options: { now?: Date } = {},
  ): Promise<PlanGenerationResult> {
    const [event] = await this.db.runAsSystem((tx) =>
      tx
        .select({ payload: domainEvents.payload })
        .from(domainEvents)
        .where(
          and(
            eq(domainEvents.id, triggerEventId),
            eq(domainEvents.userId, userId),
            eq(domainEvents.type, 'RoutineChangeRequested'),
          ),
        ),
    );
    if (!event) return { status: 'SKIPPED', reason: 'NO_ADJUSTMENT' };
    const instruction = String(event.payload.instruction ?? '').trim();
    const modality = event.payload.modalityAdded;
    const removed =
      typeof event.payload.modalitiesRemoved === 'string'
        ? event.payload.modalitiesRemoved.split(',').filter(Boolean)
        : [];
    return this.generate(userId, {
      triggerEventId,
      now: options.now,
      renewal: {
        trainingInstruction: `Mudança de rotina pedida pelo aluno no chat: ${instruction}`,
        nutritionInstruction:
          'Mantenha a base do plano alimentar atual; ajuste só o que o novo volume de treino pedir.',
        notes: [
          `Rotina alterada pelo aluno no chat: ${instruction}${
            typeof modality === 'string' ? ` (modalidade incluída: ${modalityName(modality)})` : ''
          }${removed.length > 0 ? ` (modalidade que saiu: ${removed.map(modalityName).join(', ')})` : ''}`,
        ],
      },
    });
  }

  /**
   * O aluno registrou, mudou, cancelou ou concluiu a prova-alvo (WhatsApp ou equipe). O objetivo já
   * tem a prova com a meta REALISTA (motor de viabilidade); a estratégia e os protocolos são refeitos
   * a partir de hoje com a orientação da fase. A orientação vive no evento (no banco).
   */
  async regenerateForRace(
    userId: string,
    triggerEventId: string,
    options: { now?: Date } = {},
  ): Promise<PlanGenerationResult> {
    const [event] = await this.db.runAsSystem((tx) =>
      tx
        .select({ payload: domainEvents.payload })
        .from(domainEvents)
        .where(
          and(
            eq(domainEvents.id, triggerEventId),
            eq(domainEvents.userId, userId),
            eq(domainEvents.type, 'RaceRegistered'),
          ),
        ),
    );
    if (!event) return { status: 'SKIPPED', reason: 'NO_ADJUSTMENT' };
    const renewal = raceRenewal(String(event.payload.change ?? 'REGISTERED'));
    return this.generate(userId, { triggerEventId, now: options.now, renewal });
  }

  /**
   * O profissional monta o protocolo de treino "do zero" com as modalidades que escolheu (o aluno
   * pediu outra modalidade, ou a geração falhou e não há protocolo entregue para editar). Vira um
   * rascunho na Fila, revisão obrigatória dele: edita no editor e libera para o aluno.
   */
  async createManualTrainingDraft(
    userId: string,
    modalities: readonly CoachedModality[],
    now: Date = new Date(),
  ): Promise<{ exceptionCaseId: string }> {
    const { state, view, today } = await this.readState(userId, now);
    if (!view.goal) throw new PlanningBlocked('TRAINING', 'o aluno não tem objetivo registrado');
    const [exercise] = viableStrengthExercises(
      view,
      levelOf(view, 'STRENGTH'),
      this.catalog.getAll(),
    );
    const structure = manualTrainingSkeleton(
      modalities,
      exercise ? { id: exercise.id, name: exercise.name } : null,
    );
    if (structure.sessions.length === 0) {
      throw new PlanningBlocked(
        'TRAINING',
        'nenhum exercício de musculação do catálogo é seguro para este aluno',
      );
    }
    const goalId = view.goal.goalId;
    return this.db.runAsSystem(async (tx) => {
      const { planId } = await this.publisher.createTrainingDraft(tx, {
        userId,
        goalId,
        structure,
        startsOn: today,
        methodologyVersions: {},
      });
      const decision = await this.pipeline.decide(tx, {
        userId,
        taskId: hybridTask.id,
        triggerEventId: null,
        stateVersion: state.version,
        modelRunId: null,
        professionalDraft: true,
        proposal: proposalOf(
          { type: 'PUBLISH_TRAINING_PLAN', planId },
          [structure.summary],
          [],
          { correctionRounds: 0 },
          'Aderência às sessões-chave nas primeiras quatro semanas.',
        ),
      });
      if (!decision.exceptionCaseId) throw new Error('o rascunho manual não abriu caso na fila');
      return { exceptionCaseId: decision.exceptionCaseId };
    });
  }

  /**
   * A geração do plano alimentar falhou e o aluno ainda não tem um entregue: a última proposta do
   * agente (reprovada na conferência) vira o rascunho que o profissional corrige no editor, com os
   * problemas apontados. `null` quando o caso não guardou uma proposta aproveitável.
   */
  async createNutritionDraftFromFailure(
    userId: string,
    failureCaseId: string,
    now: Date = new Date(),
  ): Promise<{ exceptionCaseId: string } | null> {
    const [failure] = await this.db.runAsSystem((tx) =>
      tx
        .select({ diagnostics: exceptionCases.diagnostics })
        .from(exceptionCases)
        .where(and(eq(exceptionCases.id, failureCaseId), eq(exceptionCases.userId, userId))),
    );
    const diagnostics = failure?.diagnostics as
      { taskId?: unknown; rejectedOutput?: unknown } | null | undefined;
    if (diagnostics?.taskId !== nutritionTask.id) return null;
    const parsed = nutritionOutputSchema.safeParse(diagnostics.rejectedOutput);
    if (!parsed.success) return null;

    const { state, view, today } = await this.readState(userId, now);
    if (!view.goal) return null;
    const strategy = await this.savedStrategy(userId, view.goal.goalId);
    const doc = await this.requireDomain('NUTRITION', 'NUTRITION');
    const input = nutritionInputOf(view, doc.parameters, {
      strategy: strategy?.energyStrategy ?? 'MAINTENANCE',
      sessions: await this.latestTrainingSessions(userId),
      enduranceFocus: (strategy?.modalityFocus[0] ?? 'STRENGTH') !== 'STRENGTH',
    });
    if (!input) return null;
    const fullInput = {
      ...input,
      foods: await this.foods.forStudent(userId, input.dietaryRestrictions),
      professionalInstruction: undefined,
    };
    const structure = finalizeNutrition(parsed.data, fullInput);
    const goalId = view.goal.goalId;
    return this.db.runAsSystem(async (tx) => {
      const { planId } = await this.publisher.createNutritionDraft(tx, {
        userId,
        goalId,
        structure,
        startsOn: today,
        methodologyVersions: { NUTRITION: doc.version },
      });
      const decision = await this.pipeline.decide(tx, {
        userId,
        taskId: nutritionTask.id,
        triggerEventId: null,
        stateVersion: state.version,
        modelRunId: null,
        professionalDraft: true,
        proposal: proposalOf(
          { type: 'PUBLISH_NUTRITION_PLAN', planId },
          [
            'Rascunho a partir da última proposta da IA, que não passou na conferência: corrija os pontos apontados antes de liberar.',
          ],
          [],
          { correctionRounds: 0 },
          'Registro de refeições e proteína na meta em pelo menos cinco dias por semana.',
        ),
      });
      if (!decision.exceptionCaseId) throw new Error('o rascunho manual não abriu caso na fila');
      return { exceptionCaseId: decision.exceptionCaseId };
    });
  }

  /**
   * Um especialista pede o ajuste do protocolo durante o acompanhamento semanal: o agente refaz o
   * treino ou a alimentação com a instrução dele, a partir da estratégia já salva. O rascunho
   * passa pelas políticas como qualquer outro (liberação automática com janela de revisão, ou
   * Fila do Profissional quando a política pede).
   */
  adjustByInstruction(
    userId: string,
    domain: 'TRAINING' | 'NUTRITION',
    instruction: string,
    options: { triggerEventId?: string | null; now?: Date } = {},
  ): Promise<PlanGenerationResult> {
    return this.adjust(userId, domain, instruction, options);
  }

  /**
   * Refaz só um dos protocolos (treino ou alimentação) a partir da estratégia já salva, com a
   * orientação do profissional que o revisou na fila ou sem nenhuma (regerar do zero). O novo
   * rascunho passa pelo motor de políticas como na geração inicial.
   */
  private async adjust(
    userId: string,
    domain: 'TRAINING' | 'NUTRITION',
    instruction: string | undefined,
    options: { triggerEventId?: string | null; now?: Date; sourceCaseId?: string } = {},
  ): Promise<PlanGenerationResult> {
    const triggerEventId = options.triggerEventId ?? null;
    return this.withFailureCase(
      userId,
      triggerEventId,
      async () => {
        // Retry ou reentrega do job para o MESMO pedido: se o rascunho já foi gravado, não refaz
        // (nem gasta modelo): só conclui o que faltar depois do commit (outbox e entrega).
        if (triggerEventId) {
          const taskId = domain === 'TRAINING' ? hybridTask.id : nutritionTask.id;
          const previous = await this.db.runAsSystem((tx) =>
            this.proposalForTrigger(tx, userId, triggerEventId, taskId),
          );
          if (previous) return this.finishAdjust(userId, domain, previous);
        }
        let read = await this.readState(userId, options.now ?? new Date());
        if (await this.readTrainingPreferences(userId, read.view)) {
          read = await this.readState(userId, options.now ?? new Date());
        }
        const { state, view, today } = read;
        if (!view.goal || !view.availability || view.training.modalities.length === 0) {
          throw new PlanningBlocked(domain, 'faltam objetivo, modalidades ou disponibilidade');
        }
        const strategy = await this.savedStrategy(userId, view.goal.goalId);
        if (!strategy)
          throw new PlanningBlocked(domain, 'o aluno ainda não tem estratégia definida');
        const ctx: DraftContext = {
          userId,
          goalId: view.goal.goalId,
          today,
          triggerEventId,
          stateVersion: state.version,
          // O pedido da Fila gera no máximo um rascunho por evento, mesmo com retry ou corrida.
          dedupeByTrigger: true,
        };

        const proposed =
          domain === 'TRAINING'
            ? await this.buildTraining(
                view,
                userId,
                strategy.modalityFocus,
                // Estratégia anterior à decisão de frequência: respaldo calculado em código.
                strategy.sessionPlan ??
                  fallbackSessionPlan(
                    view,
                    strategy.modalityFocus,
                    hybridRules((await this.requireDomain('HYBRID', 'TRAINING')).parameters),
                  ),
                today,
                instruction,
              ).then((built) => this.db.runAsSystem((tx) => this.proposeTraining(tx, ctx, built)))
            : await this.buildNutrition(
                view,
                userId,
                {
                  strategy: strategy.energyStrategy,
                  sessions: await this.latestTrainingSessions(userId),
                  enduranceFocus: strategy.modalityFocus[0] !== 'STRENGTH',
                },
                instruction,
              ).then((built) => this.db.runAsSystem((tx) => this.proposeNutrition(tx, ctx, built)));
        return this.finishAdjust(userId, domain, proposed);
      },
      { domain, sourceCaseId: options.sourceCaseId },
    );
  }

  /**
   * O que acontece depois do commit do rascunho. A chave da entrega é o plano: se o job repetir
   * esta etapa (a anterior caiu depois do commit), o aluno não recebe a mensagem duas vezes.
   */
  private async finishAdjust(
    userId: string,
    domain: 'TRAINING' | 'NUTRITION',
    proposed: Proposed,
  ): Promise<PlanGenerationResult> {
    await this.outbox.flushSoon();
    if (!proposed.activated) {
      return {
        status: 'PENDING_REVIEW',
        exceptionCaseIds: proposed.exceptionCaseId ? [proposed.exceptionCaseId] : [],
      };
    }
    await this.delivery.sendAfterPublish(userId, domain, proposed.planId);
    return { status: 'ADJUSTED', planId: proposed.planId };
  }

  /** Proposta de publicação já gravada para este evento e esta tarefa (ou `null`). */
  private async proposalForTrigger(
    tx: TenantTransaction,
    userId: string,
    triggerEventId: string,
    taskId: string,
  ): Promise<Proposed | null> {
    const [proposal] = await tx
      .select({ id: coachingProposals.id, action: coachingProposals.action })
      .from(coachingProposals)
      .where(
        and(
          eq(coachingProposals.userId, userId),
          eq(coachingProposals.triggerEventId, triggerEventId),
          eq(coachingProposals.taskId, taskId),
        ),
      )
      .orderBy(desc(coachingProposals.createdAt))
      .limit(1);
    const action = proposal?.action;
    if (
      !proposal ||
      (action?.type !== 'PUBLISH_TRAINING_PLAN' && action?.type !== 'PUBLISH_NUTRITION_PLAN')
    ) {
      return null;
    }
    const table = action.type === 'PUBLISH_TRAINING_PLAN' ? trainingPlans : nutritionPlans;
    const [plan] = await tx
      .select({ status: table.status })
      .from(table)
      .where(and(eq(table.id, action.planId), eq(table.userId, userId)));
    const [reviewCase] = await tx
      .select({ id: exceptionCases.id })
      .from(exceptionCases)
      .where(
        and(
          eq(exceptionCases.userId, userId),
          sql`${exceptionCases.subject}->>'proposalId' = ${proposal.id}`,
        ),
      )
      .limit(1);
    return {
      planId: action.planId,
      activated: plan?.status === 'ACTIVE',
      exceptionCaseId: reviewCase?.id ?? null,
    };
  }

  /**
   * Dentro da transação que cria o rascunho: serializa pedidos iguais (lock por evento+tarefa) e,
   * se outro já gravou a proposta, devolve a dele em vez de criar um segundo rascunho.
   */
  private async claimTrigger(
    tx: TenantTransaction,
    ctx: DraftContext,
    taskId: string,
  ): Promise<Proposed | null> {
    if (!ctx.dedupeByTrigger || !ctx.triggerEventId) return null;
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${`plan-redo:${ctx.userId}:${ctx.triggerEventId}:${taskId}`}))`,
    );
    return this.proposalForTrigger(tx, ctx.userId, ctx.triggerEventId, taskId);
  }

  /** Falha prevista (dado faltando, agente sem saída válida) vira caso na fila, não exceção. */
  private async withFailureCase(
    userId: string,
    triggerEventId: string | null,
    work: () => Promise<PlanGenerationResult>,
    redo?: { domain: 'TRAINING' | 'NUTRITION'; sourceCaseId?: string },
  ): Promise<PlanGenerationResult> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof PlanningBlocked || error instanceof AgentTaskError) {
        // Em português do dia a dia: nem o id da tarefa nem o caminho do campo vão ao painel.
        const summary =
          error instanceof AgentTaskError
            ? formatAgentFailure(error.taskId, error.violations)
            : `Não foi possível gerar o plano automaticamente: ${error.message}`;
        const reason = summary.replace('Não foi possível gerar o plano automaticamente: ', '');
        const domain =
          error instanceof PlanningBlocked ? error.domain : (redo?.domain ?? 'GENERAL');
        const exceptionCaseId = await this.db.runAsSystem((tx) =>
          this.pipeline.openFailureCase(tx, {
            userId,
            domain,
            summary,
            // Encerrar o caso refaz o MESMO pedido (`retryFromFailureCase`), não a geração inicial.
            subject: {
              triggerEventId: triggerEventId ?? 'manual',
              ...(redo ? { redoDomain: redo.domain } : {}),
              ...(redo?.sourceCaseId ? { sourceCaseId: redo.sourceCaseId } : {}),
            },
            priority: 'HIGH',
            ...(error instanceof AgentTaskError ? { diagnostics: failureDiagnostics(error) } : {}),
          }),
        );
        await this.outbox.flushSoon();
        this.logger.warn({ userId, reason }, 'geração do plano bloqueada; caso aberto');
        return { status: 'FAILED', exceptionCaseId, reason };
      }
      throw error;
    }
  }

  private sources(userId: string): AgentContextSources {
    return {
      methodology: (domains) => this.methodology.render(domains),
      state: (slices) => this.stateReader.read(userId, slices),
    };
  }

  private async execute<I, O>(
    task: AgentTask<I, O>,
    userId: string,
    input: I,
  ): Promise<AgentRunResult<O>> {
    const pinnedModel = this.pinned.getStore();
    return this.runner.run(task, input, {
      userId,
      sources: this.sources(userId),
      ...(pinnedModel ? { pinnedModel } : {}),
    });
  }

  private async readState(userId: string, now: Date) {
    const state = await this.stateReader.read(userId, PLAN_STATE_SLICES, now);
    const view = parseStateView(state.slices as Record<string, unknown>);
    const timezone = (state.slices.identity as { timezone?: string | null } | undefined)?.timezone;
    return { state, view, today: todayIn(timezone ?? null, now) };
  }

  private async run(
    userId: string,
    triggerEventId: string | null,
    now: Date,
    renewal?: PlanRenewal,
  ): Promise<PlanGenerationResult> {
    const first = await this.readState(userId, now);

    if (!first.view.goal) {
      throw new PlanningBlocked('GENERAL', 'o aluno não tem objetivo registrado');
    }
    if (first.view.training.modalities.length === 0 || !first.view.availability) {
      throw new PlanningBlocked('GENERAL', 'faltam modalidades ou disponibilidade na anamnese');
    }
    // Só a emergência impede a geração. Os demais sinais (PAR-Q de risco, dor, lesão) entram no
    // planejamento como restrição e o protocolo completo vai para a fila do profissional.
    if (first.view.safety.signals.some((s) => s.severity === 'EMERGENCY')) {
      return { status: 'SKIPPED', reason: 'SAFETY_SIGNAL' };
    }
    if (!renewal && (await this.alreadyPlanned(userId, first.view.goal.goalId))) {
      return { status: 'SKIPPED', reason: 'ALREADY_PLANNED' };
    }

    // Primeira avaliação: as fotos da anamnese viram avaliação física (grupos musculares, postura,
    // faixa de gordura) ANTES da estratégia, para treino, alimentação e recuperação partirem dela.
    // Falta de foto, de consentimento ou de leitura válida não trava o protocolo.
    const assessed = !renewal && (await this.physique.assessInitial(userId, first.today));
    // O texto livre de preferências de treino vira regra antes de montar (lido uma vez por texto).
    const preferencesRead = await this.readTrainingPreferences(userId, first.view);
    const { state, view, today } =
      assessed || preferencesRead ? await this.readState(userId, now) : first;
    if (!view.goal) throw new PlanningBlocked('GENERAL', 'o aluno não tem objetivo registrado');

    const nutritionDoc = await this.requireDomain('NUTRITION', 'NUTRITION');
    const hybridDoc = await this.requireDomain('HYBRID', 'TRAINING');

    // 1. Estratégia -------------------------------------------------------------------
    const strategyInput = strategyInputOf(
      view,
      nutritionRules(nutritionDoc.parameters),
      today,
      hybridRules(hybridDoc.parameters),
    );
    if (!strategyInput)
      throw new PlanningBlocked('GENERAL', 'dados insuficientes para a estratégia');
    const strategyRun = await this.execute(strategyTask, userId, strategyInput);
    const strategy = strategyRun.output;
    const goalId = view.goal.goalId;

    const strategyDecision = await this.db.runAsSystem(async (tx) => {
      const decision = await this.pipeline.decide(tx, {
        userId,
        taskId: strategyTask.id,
        triggerEventId,
        stateVersion: state.version,
        modelRunId: strategyRun.modelRunIds.at(-1) ?? null,
        proposal: proposalOf(
          { type: 'DEFINE_STRATEGY', goalId },
          strategy.strategy.rationale,
          strategy.strategy.openQuestions,
          strategyRun,
          `Reavaliar a estratégia em ${strategy.strategy.reviewAfterWeeks} semanas pelos indicadores definidos.`,
        ),
      });
      if (decision.verdict === 'EXECUTE') {
        await this.publisher.saveStrategy(tx, {
          userId,
          goalId,
          decisionId: decision.decisionId,
          strategy,
          today,
        });
        await this.pipeline.recordExecution(tx, {
          userId,
          decisionId: decision.decisionId,
          command: 'goals.save_strategy',
          status: 'SUCCEEDED',
          result: { goalId },
        });
      }
      return decision;
    });
    await this.outbox.flushSoon();
    if (strategyDecision.verdict !== 'EXECUTE') {
      return {
        status: 'PENDING_REVIEW',
        exceptionCaseIds: strategyDecision.exceptionCaseId
          ? [strategyDecision.exceptionCaseId]
          : [],
      };
    }

    // 2–4. Treino (blocos + integração + verificação) e alimentação ---------------------
    const focus = strategy.strategy.modalityFocus;
    // Quantas sessões e como se dividem: decisão da estratégia (já validada contra o teto e o descanso).
    const { sessionPlan } = strategy.strategy;
    const nutritionFor = (built: BuiltTraining) => ({
      strategy: strategy.strategy.energyStrategy,
      sessions: built.structure.sessions,
      enduranceFocus: built.activeFocus[0] !== 'STRENGTH',
    });
    const withRenewal = (instruction: string | undefined, base: string | undefined) =>
      [base, instruction].filter(Boolean).join('\n') || undefined;
    let training = await this.buildTraining(
      view,
      userId,
      focus,
      sessionPlan,
      today,
      renewal?.trainingInstruction,
      renewal?.trainingMesocycle,
    );
    let nutrition = await this.buildNutrition(
      view,
      userId,
      nutritionFor(training),
      renewal?.nutritionInstruction,
    );

    // 4b. Coordenador: parecer sobre o protocolo inteiro e uma rodada de ajuste, se pedir.
    const review = await this.coordinate(userId, strategy.strategy, training, nutrition);
    const notes = [
      ...(renewal?.notes ?? []),
      ...physiqueNotesOf(view),
      ...(review
        ? [`Coordenador: ${review.professionalNote}`]
        : [
            'Coordenador sem parecer nesta geração: confira a coerência entre treino e alimentação.',
          ]),
    ];
    const adjustments = [...(review?.adjustments ?? [])].sort((a) =>
      a.target === 'TRAINING' ? -1 : 1,
    );
    for (const adjustment of adjustments) {
      notes.push(
        `Ajuste pedido pelo coordenador (${adjustment.target}): ${adjustment.instruction}`,
      );
      if (adjustment.target === 'TRAINING') {
        training = await this.buildTraining(
          view,
          userId,
          focus,
          sessionPlan,
          today,
          withRenewal(adjustment.instruction, renewal?.trainingInstruction),
          renewal?.trainingMesocycle,
        );
      } else {
        nutrition = await this.buildNutrition(
          view,
          userId,
          nutritionFor(training),
          withRenewal(adjustment.instruction, renewal?.nutritionInstruction),
        );
      }
    }

    // 5. Decisão e publicação ---------------------------------------------------------
    const ctx: DraftContext = {
      userId,
      goalId,
      today,
      triggerEventId,
      stateVersion: state.version,
      notes,
    };
    const published = await this.db.runAsSystem(async (tx) => {
      const trainingDraft = await this.proposeTraining(tx, ctx, training);
      const nutritionDraft = await this.proposeNutrition(tx, ctx, nutrition);
      return {
        trainingPlanId: trainingDraft.planId,
        nutritionPlanId: nutritionDraft.planId,
        activated: trainingDraft.activated && nutritionDraft.activated,
        exceptionCaseIds: [trainingDraft.exceptionCaseId, nutritionDraft.exceptionCaseId].filter(
          (id): id is string => id !== null,
        ),
      };
    });
    await this.outbox.flushSoon();

    if (!published.activated) {
      return { status: 'PENDING_REVIEW', exceptionCaseIds: published.exceptionCaseIds };
    }
    // Idempotente pelo id do plano: repetir a geração não manda os protocolos duas vezes.
    const linkSent = await this.delivery.sendProtocols(userId, published.trainingPlanId);
    return {
      status: 'PUBLISHED',
      trainingPlanId: published.trainingPlanId,
      nutritionPlanId: published.nutritionPlanId,
      linkSent,
    };
  }

  /** Parecer do coordenador; sem saída válida, a geração segue e o profissional é avisado. */
  private async coordinate(
    userId: string,
    strategy: Pick<GoalStrategy, 'title' | 'energyStrategy' | 'modalityFocus'>,
    training: BuiltTraining,
    nutrition: BuiltNutrition,
  ): Promise<CoordinatorOutput | null> {
    try {
      const input = coordinatorInputOf(
        {
          title: strategy.title,
          energyStrategy: strategy.energyStrategy,
          modalityFocus: strategy.modalityFocus,
        },
        training.structure,
        nutrition.structure,
      );
      return (await this.execute(coordinatorTask, userId, input)).output;
    } catch (error) {
      if (!(error instanceof AgentTaskError)) throw error;
      this.logger.warn({ userId }, 'coordenador sem parecer válido; geração segue sem ele');
      return null;
    }
  }

  /**
   * Lê as preferências de treino escritas na anamnese e grava como preferência do aluno (grupo
   * evitado, estilo de equipamento). Só roda quando o texto é novo (marca com o hash). Devolve se
   * gravou algo (o estado precisa ser relido). Falha do agente não trava a geração.
   */
  private async readTrainingPreferences(userId: string, view: StateView): Promise<boolean> {
    const text = view.safety.records
      .filter(
        (r) => r.kind === 'NOTES' && /^(preferências de treino|prefere evitar):/i.test(r.summary),
      )
      .map((r) => r.summary)
      .join('\n')
      .slice(0, 1_000);
    if (!text) return false;
    const digest = createHash('sha256').update(text).digest('hex').slice(0, 16);
    const marker = view.preferences.find(
      (p) => p.domain === 'EXERCISE' && p.key === TRAINING_TEXT_READ_KEY,
    );
    if (marker?.value === digest) return false;
    let output: { avoidMuscleGroups: string[]; equipmentStyle: string | null };
    try {
      output = (await this.execute(trainingPreferencesTask, userId, { text })).output;
    } catch (error) {
      if (!(error instanceof AgentTaskError)) throw error;
      this.logger.warn({ userId }, 'preferências de treino sem leitura válida; geração segue');
      return false;
    }
    const rows = [
      ...output.avoidMuscleGroups.map((group) => ({
        key: `${MUSCLE_PREFERENCE_PREFIX}${group}`,
        value: 'DISLIKES',
      })),
      ...(output.equipmentStyle
        ? [{ key: EQUIPMENT_STYLE_KEY, value: output.equipmentStyle }]
        : []),
      { key: TRAINING_TEXT_READ_KEY, value: digest },
    ];
    await this.db.runAsSystem(async (tx) => {
      // A leitura anterior do texto (de outra versão da anamnese) é substituída por inteiro.
      await tx
        .update(studentPreferences)
        .set({ supersededAt: new Date() })
        .where(
          and(
            eq(studentPreferences.userId, userId),
            eq(studentPreferences.domain, 'EXERCISE'),
            isNull(studentPreferences.supersededAt),
            or(
              like(studentPreferences.key, `${MUSCLE_PREFERENCE_PREFIX}%`),
              inArray(studentPreferences.key, [EQUIPMENT_STYLE_KEY, TRAINING_TEXT_READ_KEY]),
            ),
          ),
        );
      await tx.insert(studentPreferences).values(
        rows.map((row) => ({
          userId,
          domain: 'EXERCISE' as const,
          key: row.key,
          value: row.value,
          strength: 'STRONG' as const,
          origin: 'DECLARED' as const,
          confidence: 85,
        })),
      );
    });
    this.logger.info(
      { userId, avoid: output.avoidMuscleGroups, style: output.equipmentStyle },
      'preferências de treino do texto livre registradas',
    );
    return true;
  }

  // --- Montagem -------------------------------------------------------------------------

  /** Blocos por modalidade → plano integrado → verificação determinística. */
  private async buildTraining(
    view: StateView,
    userId: string,
    focus: readonly CoachedModality[],
    sessionPlan: SessionPlan,
    today: string,
    instruction?: string,
    mesocycle?: Mesocycle,
  ): Promise<BuiltTraining> {
    const hybridDoc = await this.requireDomain('HYBRID', 'TRAINING');
    const external = externalSessionsOf(view);
    const allocation: Record<string, number> = Object.fromEntries(
      sessionPlan.byModality.map((item) => [item.modality, item.sessions]),
    );
    const activeFocus = focus.filter((m) => allocation[m] !== undefined);
    const domains = await this.requireFocusDomains(activeFocus);

    const runningParameters = domains['RUNNING']?.parameters;
    const checkContext = planCheckContextOf(
      view,
      activeFocus,
      hybridDoc.parameters,
      runningParameters,
      today,
      sessionPlan.weekly,
    );
    // Montagem: blocos por modalidade → plano integrado. Se a verificação final reprova (ex.: a
    // divisão não cabe na semana do aluno), o agente recebe as violações e refaz UMA vez antes
    // de o caso ir para a Fila — o mesmo ciclo de correção dos validadores de cada bloco.
    const assembleBlocks = async (blockInstruction: string | undefined) =>
      await Promise.all(
        activeFocus.map(async (modality, index) => ({
          modality,
          priority: index + 1,
          run: await this.buildBlock(modality, view, {
            userId,
            sessions: allocation[modality] ?? 1,
            priority: index + 1,
            today,
            primary: index === 0,
            domains,
            instruction: blockInstruction,
            mesocycle,
            otherCardio: {
              runningSessions: allocation['RUNNING'] ?? 0,
              externalMinutesPerWeek: external.sessions.reduce(
                (sum, session) => sum + session.estimatedMinutes * session.weeklyFrequency,
                0,
              ),
            },
          }),
        })),
      );
    let blocks: Awaited<ReturnType<typeof assembleBlocks>> = [];
    const assemble = async (blockInstruction: string | undefined) => {
      blocks = await assembleBlocks(blockInstruction);
      return this.integrate({
        userId,
        view,
        blocks,
        external,
        checkContext,
        today,
        instruction: blockInstruction,
      });
    };

    let structure = await assemble(instruction);
    let violations = checkTrainingPlan(structure, checkContext);
    let preferenceMisses = preferenceViolations(structure, view, this.catalog.getAll());
    if (violations.length > 0 || preferenceMisses.length > 0) {
      this.logger.warn(
        { userId, violations: [...violations, ...preferenceMisses].map((v) => v.message) },
        'plano reprovado na verificação final; nova rodada com as violações',
      );
      structure = await assemble(
        [
          instruction,
          violations.length > 0 ? repairInstructionOf(violations, checkContext) : undefined,
          preferenceMisses.length > 0
            ? [
                'A versão anterior não respeitou o que o aluno escreveu sobre como gosta de treinar:',
                ...preferenceMisses.map((v) => `- ${v.message}`),
              ].join('\n')
            : undefined,
        ]
          .filter(Boolean)
          .join('\n'),
      );
      violations = checkTrainingPlan(structure, checkContext);
      preferenceMisses = preferenceViolations(structure, view, this.catalog.getAll());
      // Preferência é pedido, não trava de segurança: o que sobrar vai como nota para a Fila.
      if (preferenceMisses.length > 0) {
        this.logger.warn(
          { userId, misses: preferenceMisses.map((v) => v.message) },
          'preferência de treino ainda não atendida depois da correção',
        );
      }
    }
    if (violations.length > 0) {
      throw new PlanningBlocked(
        'TRAINING',
        `o plano montado não passou na verificação final: ${violations
          .map((v) => v.message)
          .join('; ')}`,
      );
    }
    return {
      // O ritmo de referência entra depois da verificação: é cálculo, não decisão do agente.
      structure: withPaceReferences(structure, paceReferenceContextOf(view, runningParameters)),
      activeFocus,
      schedule: scheduleContextOf(view, hybridDoc.parameters, runningParameters),
      methodologyVersions: {
        HYBRID: hybridDoc.version,
        ...Object.fromEntries(Object.entries(domains).map(([d, doc]) => [d, doc.version])),
      },
      runs: blocks.map((b) => b.run),
    };
  }

  private async buildNutrition(
    view: StateView,
    userId: string,
    options: Parameters<typeof nutritionInputOf>[2],
    instruction?: string,
  ): Promise<BuiltNutrition> {
    const doc = await this.requireDomain('NUTRITION', 'NUTRITION');
    const input = nutritionInputOf(view, doc.parameters, options);
    if (!input) {
      throw new PlanningBlocked(
        'NUTRITION',
        'faltam peso, altura, idade ou sexo para o plano alimentar',
      );
    }
    const fullInput = {
      ...input,
      foods: await this.foods.forStudent(userId, input.dietaryRestrictions),
      professionalInstruction: instruction,
    };
    const run = await this.execute(nutritionTask, userId, fullInput);
    return { run, structure: finalizeNutrition(run.output, fullInput), version: doc.version };
  }

  /** Grava o rascunho de treino e pede a decisão; com `EXECUTE`, ativa e agenda na hora. */
  private async proposeTraining(
    tx: TenantTransaction,
    ctx: DraftContext,
    built: BuiltTraining,
  ): Promise<Proposed> {
    const previous = await this.claimTrigger(tx, ctx, hybridTask.id);
    if (previous) return previous;
    const { planId } = await this.publisher.createTrainingDraft(tx, {
      userId: ctx.userId,
      goalId: ctx.goalId,
      structure: built.structure,
      startsOn: ctx.today,
      methodologyVersions: built.methodologyVersions,
    });
    const decision = await this.pipeline.decide(tx, {
      userId: ctx.userId,
      taskId: hybridTask.id,
      triggerEventId: ctx.triggerEventId,
      stateVersion: ctx.stateVersion,
      modelRunId: built.runs.flatMap((r) => r.modelRunIds).at(-1) ?? null,
      proposal: proposalOf(
        { type: 'PUBLISH_TRAINING_PLAN', planId },
        [built.structure.summary, ...(ctx.notes ?? [])],
        [],
        built.runs[0] ?? { correctionRounds: 0 },
        'Aderência às sessões-chave nas primeiras quatro semanas.',
      ),
    });
    if (decision.verdict !== 'EXECUTE') {
      return { planId, activated: false, exceptionCaseId: decision.exceptionCaseId };
    }
    const result = await this.publisher.activateTraining(tx, {
      userId: ctx.userId,
      planId,
      structure: built.structure,
      startsOn: ctx.today,
      schedule: built.schedule,
      decisionId: decision.decisionId,
    });
    await this.pipeline.recordExecution(tx, {
      userId: ctx.userId,
      decisionId: decision.decisionId,
      command: 'training.publish_plan',
      status: 'SUCCEEDED',
      result: { planId, ...result },
    });
    return { planId, activated: true, exceptionCaseId: null };
  }

  private async proposeNutrition(
    tx: TenantTransaction,
    ctx: DraftContext,
    built: BuiltNutrition,
  ): Promise<Proposed> {
    const previous = await this.claimTrigger(tx, ctx, nutritionTask.id);
    if (previous) return previous;
    const { planId } = await this.publisher.createNutritionDraft(tx, {
      userId: ctx.userId,
      goalId: ctx.goalId,
      structure: built.structure,
      startsOn: ctx.today,
      methodologyVersions: { NUTRITION: built.version },
    });
    const decision = await this.pipeline.decide(tx, {
      userId: ctx.userId,
      taskId: nutritionTask.id,
      triggerEventId: ctx.triggerEventId,
      stateVersion: ctx.stateVersion,
      modelRunId: built.run.modelRunIds.at(-1) ?? null,
      proposal: proposalOf(
        { type: 'PUBLISH_NUTRITION_PLAN', planId },
        [built.run.output.summary, ...(ctx.notes ?? [])],
        [],
        built.run,
        'Registro de refeições e proteína na meta em pelo menos cinco dias por semana.',
      ),
    });
    if (decision.verdict !== 'EXECUTE') {
      return { planId, activated: false, exceptionCaseId: decision.exceptionCaseId };
    }
    await this.publisher.activateNutrition(tx, { userId: ctx.userId, planId });
    await this.pipeline.recordExecution(tx, {
      userId: ctx.userId,
      decisionId: decision.decisionId,
      command: 'nutrition.publish_plan',
      status: 'SUCCEEDED',
      result: { planId },
    });
    return { planId, activated: true, exceptionCaseId: null };
  }

  private async buildBlock(
    modality: CoachedModality,
    view: StateView,
    options: {
      userId: string;
      sessions: number;
      priority: number;
      today: string;
      primary: boolean;
      domains: Record<
        string,
        { version: number; parameters: Record<string, Record<string, unknown>> }
      >;
      instruction?: string;
      mesocycle?: Mesocycle;
      /** Corrida e esporte externo do plano: descontam da meta de cardio da musculação. */
      otherCardio?: { runningSessions: number; externalMinutesPerWeek: number };
    },
  ): Promise<AgentRunResult<BlockOutput>> {
    const { userId } = options;
    const professionalInstruction = options.instruction;
    if (modality === 'STRENGTH') {
      const input = strengthInputOf(view, options.domains['STRENGTH']?.parameters, {
        sessions: options.sessions,
        priority: options.priority,
        strengthIsPrimary: options.primary,
        catalog: this.catalog.getAll(),
        mesocycle: options.mesocycle,
        otherCardio: options.otherCardio,
      });
      if (!input)
        throw new PlanningBlocked(
          'TRAINING',
          'sem exercícios viáveis para o local e as limitações do aluno',
        );
      const run = await this.execute(strengthTask, userId, { ...input, professionalInstruction });
      return {
        ...run,
        output: { ...run.output, phases: [mesocyclePhaseOf(input, run.output.phases)] },
      };
    }
    if (modality === 'RUNNING') {
      const input = runningInputOf(view, {
        sessions: options.sessions,
        priority: options.priority,
        today: options.today,
        params: options.domains['RUNNING']?.parameters,
      });
      if (!input)
        throw new PlanningBlocked('TRAINING', 'dados insuficientes para o bloco de corrida');
      return this.execute(runningTask, userId, { ...input, professionalInstruction });
    }
    const hyroxParams = hyroxRules(options.domains['HYROX']?.parameters);
    const input = hyroxInputOf(view, hyroxParams, {
      sessions: options.sessions,
      priority: options.priority,
      today: options.today,
    });
    if (!input) throw new PlanningBlocked('TRAINING', 'dados insuficientes para o bloco de HYROX');
    return this.execute(hyroxTask, userId, { ...input, professionalInstruction });
  }

  /** Uma modalidade e nenhum esporte externo: o código monta. Senão, o planejador híbrido reconcilia. */
  private async integrate(input: {
    userId: string;
    view: StateView;
    blocks: { modality: CoachedModality; priority: number; run: AgentRunResult<BlockOutput> }[];
    external: ReturnType<typeof externalSessionsOf>;
    checkContext: PlanCheckContext;
    today: string;
    instruction?: string;
  }): Promise<TrainingPlanStructure> {
    const { blocks, external } = input;
    const catalog = this.catalog.getAll();
    const only = blocks[0];
    if (blocks.length === 1 && only && external.sessions.length === 0) {
      const block = only.run.output;
      return {
        summary: block.summary,
        modalityPriorities: [{ modality: only.modality, priority: 1 }],
        phases: block.phases,
        sessions: withCatalogNames(block.sessions, catalog),
      };
    }
    const hybridInput: HybridInput = {
      blocks: blocks.map((b) => ({
        modality: b.modality,
        priority: b.priority,
        block: { ...b.run.output, sessions: withCatalogNames(b.run.output.sessions, catalog) },
      })),
      externalSessions: external.sessions,
      availability: {
        maxSessionsPerWeek: input.checkContext.maxSessionsPerWeek,
        windows: input.checkContext.windows.map((w) => ({ ...w })),
        externalFixedDays: Object.fromEntries(
          Object.entries(external.fixedDays).map(([key, days]) => [key, [...days]]),
        ),
      },
      recentWeeklyLoad: input.checkContext.recentWeeklyLoad,
      startsOn: input.today,
      runningLevel: levelOf(input.view, 'RUNNING'),
      professionalInstruction: input.instruction,
    };
    const run = await this.execute(hybridTask, input.userId, hybridInput);
    // Musculação como foco principal: o mesociclo dela define a linha do tempo do plano.
    const strength = blocks.find((b) => b.modality === 'STRENGTH' && b.priority === 1);
    return strength ? { ...run.output, phases: strength.run.output.phases } : run.output;
  }

  // --- Pré-requisitos ---------------------------------------------------------------------

  private async requireDomain(
    domain: 'NUTRITION' | 'HYBRID' | 'STRENGTH' | 'RUNNING' | 'HYROX',
    area: 'TRAINING' | 'NUTRITION',
  ) {
    const doc = await this.methodology.publishedOf(domain);
    if (!doc) throw new PlanningBlocked(area, `a metodologia ${domain} ainda não foi publicada`);
    return doc;
  }

  private async requireFocusDomains(focus: readonly CoachedModality[]) {
    const out: Record<
      string,
      { version: number; parameters: Record<string, Record<string, unknown>> }
    > = {};
    for (const modality of focus) {
      const doc = await this.requireDomain(modality, 'TRAINING');
      out[modality] = { version: doc.version, parameters: doc.parameters };
    }
    // A corrida entra no plano híbrido mesmo quando não está no foco (regras de espaçamento).
    if (!out['RUNNING']) {
      const running = await this.methodology.publishedOf('RUNNING');
      if (running) out['RUNNING'] = { version: running.version, parameters: running.parameters };
    }
    return out;
  }

  private async alreadyPlanned(userId: string, goalId: string): Promise<boolean> {
    const [training] = await this.db.runAsSystem((tx) =>
      tx
        .select({ id: trainingPlans.id })
        .from(trainingPlans)
        .where(and(eq(trainingPlans.userId, userId), eq(trainingPlans.goalId, goalId)))
        .limit(1),
    );
    if (training) return true;
    const [nutrition] = await this.db.runAsSystem((tx) =>
      tx
        .select({ id: nutritionPlans.id })
        .from(nutritionPlans)
        .where(and(eq(nutritionPlans.userId, userId), eq(nutritionPlans.goalId, goalId)))
        .limit(1),
    );
    return nutrition !== undefined;
  }

  private savedStrategy(userId: string, goalId: string): Promise<GoalStrategy | null> {
    return this.db.runAsSystem((tx) => goalStrategyOf(tx, userId, goalId));
  }

  private latestTrainingSessions(userId: string): Promise<PlanSession[]> {
    return this.db.runAsSystem((tx) => latestTrainingSessions(tx, userId));
  }
}

interface DraftContext {
  userId: string;
  goalId: string;
  today: string;
  triggerEventId: string | null;
  stateVersion: number;
  /** Parecer do coordenador: vai na justificativa da proposta, para o profissional. */
  notes?: readonly string[];
  /** No máximo um rascunho por (evento, tarefa): pedido da Fila reentregue não duplica. */
  dedupeByTrigger?: boolean;
}

interface BuiltTraining {
  structure: TrainingPlanStructure;
  activeFocus: CoachedModality[];
  schedule: ScheduleContext;
  methodologyVersions: Record<string, number>;
  runs: AgentRunResult<BlockOutput>[];
}

interface BuiltNutrition {
  run: AgentRunResult<NutritionOutput>;
  /** Plano gravado: porções, nutrientes e trocas calculados a partir do rascunho do agente. */
  structure: NutritionPlanStructure;
  version: number;
}

interface Proposed {
  planId: string;
  activated: boolean;
  exceptionCaseId: string | null;
}

function proposalOf(
  action: CoachingProposal['action'],
  rationale: string[],
  assumptions: string[],
  run: Pick<AgentRunResult<unknown>, 'correctionRounds'>,
  expectedOutcome: string,
): CoachingProposal {
  return {
    action,
    rationale: rationale.slice(0, 6),
    evidence: [],
    assumptions: assumptions.slice(0, 5),
    uncertainty: run.correctionRounds >= 2 ? 'MEDIUM' : assumptions.length > 2 ? 'MEDIUM' : 'LOW',
    expectedOutcome,
  };
}

/** Orientação da renovação do plano por mudança na prova-alvo. */
export function raceRenewal(change: string): {
  trainingInstruction: string;
  nutritionInstruction: string;
  notes: string[];
} {
  if (change === 'COMPLETED') {
    return {
      trainingInstruction:
        'O aluno acabou de completar a prova-alvo: comece por 1 a 2 semanas de recuperação (volume reduzido, sem sessões de qualidade intensas, corrida leve e mobilidade) e depois retome a evolução.',
      nutritionInstruction:
        'Fase pós-prova: recuperação com energia de manutenção, sem restrição nos primeiros dias.',
      notes: ['Prova concluída: plano renovado com recuperação pós-prova.'],
    };
  }
  if (change === 'CANCELED') {
    return {
      trainingInstruction:
        'O aluno desistiu da prova: volte ao foco de evolução consistente, sem periodização para prova.',
      nutritionInstruction:
        'Mantenha a base do plano alimentar; sem a estratégia específica de prova.',
      notes: ['Prova cancelada pelo aluno: plano sem periodização para prova.'],
    };
  }
  return {
    trainingInstruction:
      'Prova-alvo registrada ou alterada pelo aluno no chat: periodize para a data da prova. A meta de tempo do objetivo já é a meta REALISTA calculada pela MOVIVO a partir do histórico do aluno: nunca prescreva ritmo mais rápido do que ela pede, e com meta de completar, foque em chegar à distância com segurança.',
    nutritionInstruction:
      'Ajuste a estratégia ao período de preparação para a prova (combustível para os treinos-chave); a suplementação da prova vem em protocolo próprio.',
    notes: ['Prova-alvo registrada ou alterada pelo aluno: plano refeito para a prova.'],
  };
}
