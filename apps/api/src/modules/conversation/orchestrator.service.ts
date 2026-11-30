/**
 * Orquestrador conversacional: da mensagem do aluno à ação executada (ou à pergunta, ou ao caso
 * para a equipe) e à resposta.
 *
 *   idempotência → sentinela (regras + detector de texto) → classificação → fluxo da intenção →
 *   proposta → motor de políticas → EXECUTAR | PERGUNTAR | ESCALAR | BLOQUEAR → resposta.
 *
 * O modelo classifica e responde dúvidas; QUEM executa é o código, com a decisão do motor de
 * políticas na mesma transação. As respostas às ações são texto fixo (verificável).
 */
import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, asc, desc, eq, gte, inArray } from 'drizzle-orm';
import { Redis } from 'ioredis';
import { PinoLogger } from 'nestjs-pino';

import {
  PERSONAS,
  personaOf,
  type CoachingProposal,
  type PersonaKey,
  type SafetySignal,
  type SafetySignalKind,
  type Weekday,
} from '@movivo/shared';

import type { AgentContextSources } from '../../core/agents/agent-context';
import type { StateSlice } from '../../core/agents/agent-task';
import { AgentRunner, AgentTaskError } from '../../core/agents/agent-runner';
import {
  planSessions,
  scheduledSessions,
  sessionExecutions,
  trainingPlans,
} from '../../core/database/schema';
import { TenantDatabase } from '../../core/database/tenant-database.service';
import { DomainEventBus } from '../../core/event-bus/event-bus.service';
import {
  RACE_INBOUND_EVENT,
  type RaceInboundEvent,
  type RaceInboundResult,
} from '../../core/event-bus/events';
import { REDIS_CLIENT, REDIS_KEY_BUILDER, type RedisKeyBuilder } from '../../core/redis';
import { ExerciseCatalogProvider } from '../catalog/exercises/exercise-catalog-provider.service';
import type { CatalogExercise } from '../catalog/exercises/exercise-catalog';
import { rankEquivalents } from '../catalog/exercises/exercise-equivalence';
import { DecisionExecutor } from '../coaching/decision/decision-executor.service';
import {
  DecisionPipeline,
  type DecisionOutcome,
} from '../coaching/decision/decision-pipeline.service';
import { FaqService } from '../../core/attendance-rules/faq.service';
import {
  ForbiddenTopicsService,
  ForbiddenTopicsUnavailableError,
} from '../../core/attendance-rules/forbidden-topics.service';
import { L1GuardrailService } from '../../core/attendance-rules/l1-guardrail.service';
import { PublishedPolicies } from '../coaching/policy/published-policies';
import { SafetyService } from '../coaching/safety/safety.service';
import { signalOf } from '../coaching/safety/sentinel-rules';
import { OutboxRelay } from '../domain-events/outbox-relay';
import { PublishedMethodologyReader } from '../methodology/published-methodology.reader';
import { FoodChatService } from './food-chat.service';
import { MealCoachService } from './meal-coach.service';
import { RecordUpdateService } from './record-update.service';
import type { FollowUpJob } from '../jobs/follow-up.contract';
import { QUEUE } from '../jobs/jobs.config';
import { QueueManager } from '../jobs/queue-manager.service';
import { WHATSAPP_BUBBLE_SEPARATOR } from '../jobs/whatsapp-outbound.contract';
import { addDays, mondayOf } from '../planning/calc/week-planner';
import { isIntense } from '../planning/calc/load';
import { availabilityFromRoutine } from '../reassessment/routine-availability';
import {
  scheduleRequestTask,
  type ScheduleRequestInput,
  type ScheduleRequestOutput,
} from './schedule-request-task';
import { todayIn } from '../planning/plan-generation.service';
import {
  catalogProfileOf,
  contraindicationsOf,
  dislikedExerciseIds,
  exercisePreference,
} from '../planning/inputs';
import { fold, healthRecords } from '../planning/tasks/common';
import { parseStateView } from '../planning/state-view';
import { ObservationService } from '../student-state/observation.service';
import { StudentStateReader } from '../student-state/student-state.reader';
import { ScheduleService } from '../training/schedule.service';
import { shortenFactor } from '../training/session-adjustment';
import { TrainingLinkService } from '../training/training-link.service';
import { windowsFor, DomainCommands } from './domain-commands.service';
import * as msg from './messages';
import { bloodPressureOf, emergencySymptomConfirmed, textSignals } from './safety-text-rules';
import { isFoodQuestion } from './meal-words';
import {
  asksForSwap,
  declinesSwap,
  reportsDoneSwap,
  swapScopeOf,
  type SwapScope,
} from './swap-scope';
import { dayLabel, resolveDay, resolveSession, type WeekSession } from './session-move';
import {
  isShortAnswer,
  matchPlanExercise,
  resolveRequestedTarget,
  type PlanExercise,
  type PlanMatch,
} from './swap-resolution';
import { KnowledgeRetrievalService } from '../../core/knowledge/knowledge-retrieval.service';
import {
  answerTask,
  classifyTask,
  riskTask,
  specialistAnswerTasks,
  substituteTask,
  type ClassifyOutput,
  type Situation,
} from './tasks';
import {
  asksForLink,
  CLINICAL_KINDS,
  EMERGENCY_KINDS,
  isExplicitHumanRequest,
  saysWorkoutNotDone,
  isLifeEvent,
  mentionsUnfinishedWorkout,
  minutesOf,
  PAIN_KINDS,
} from './conversation-guards';
import { ExecutionService } from '../training/execution.service';

const PROCESSED_TTL_SECONDS = 86_400;
/**
 * A mensagem fixa de emergência (e a de sofrimento emocional) sai uma vez nesta janela; as
 * mensagens seguintes vão para o especialista, com o sinal no contexto (achado: 6 vezes a mesma
 * mensagem do SAMU, inclusive para "pode colocar meu descanso hoje").
 */
const ALERT_REPEAT_WINDOW_SECONDS = 30 * 60;
/** A apresentação da persona é do primeiro contato (guardado por um ano). */
const GREETING_INTRO_TTL_SECONDS = 365 * 86_400;
/** O link do treino não é reenviado a cada relato: uma vez nesta janela. */
const WORKOUT_LINK_TTL_SECONDS = 3 * 3600;
/** Dias da semana à espera da confirmação do aluno para reorganizar. */
const PENDING_AVAILABILITY_TTL_SECONDS = 2 * 3600;
/** Treino aberto à espera da duração para o chat fechar. */
const OPEN_WORKOUT_TTL_SECONDS = 2 * 3600;
/**
 * Janela em que a mesma pergunta fixa não sai de novo (achado da bateria 2: "Qual treino você quer
 * mudar de dia?" 11×, "Não encontrei X" 13×, "quanto tempo durou?" 6×). Na segunda vez, quem
 * responde é o especialista, com a pergunta pendente como contexto.
 */
const ASKED_ONCE_TTL_SECONDS = 30 * 60;
/** Esclarecimento de agenda pendente: a resposta curta do aluno volta para o mesmo agente. */
const SCHEDULE_CLARIFY_TTL_SECONDS = 30 * 60;
/** Acima disso, o pedido de mudar o treino de dia vai ao agente (há mais coisa na mensagem). */
const MOVE_FAST_PATH_MAX_WORDS = 20;

type AnswerTopic = 'TRAINING' | 'NUTRITION' | 'MOTIVATION' | 'HEALTH' | 'RECOVERY' | 'GENERAL';

/** Qual especialista responde cada tipo de dúvida. */
function topicOf(intent: string): AnswerTopic {
  if (intent === 'TRAINING_QUESTION') return 'TRAINING';
  if (intent === 'NUTRITION_QUESTION' || intent === 'FOOD_DIFFICULTY') return 'NUTRITION';
  if (intent === 'HEALTH_QUESTION') return 'HEALTH';
  return 'MOTIVATION';
}

export { mealByClock } from './meal-clock';
/** Uma troca "só hoje ou no protocolo?" nasce de uma situação do momento: passadas horas, caduca. */
const PENDING_SWAP_TTL_SECONDS = 3 * 3600;

/** Troca já escolhida pelo agente, à espera de o aluno dizer o alcance. */
interface PendingSwap {
  planSessionKey: string;
  fromExerciseId: string;
  fromName: string;
  toExerciseId: string;
  toName: string;
  reason: 'EQUIPMENT' | 'DISCOMFORT' | 'PREFERENCE' | 'DIFFICULTY' | 'OTHER';
  why: string;
  /** O aluno pediu esse exercício no lugar (vai na proposta, para a Fila ver o contexto). */
  requestedByStudent?: boolean;
}
/** O próximo treino de musculação (os exercícios vêm em ordem de data). */
function nextSessionOf(
  exercises: readonly PlanExercise[],
): { title: string; names: string[] } | null {
  const first = exercises[0];
  if (!first) return null;
  const names = exercises
    .filter((e) => e.planSessionKey === first.planSessionKey)
    .map((e) => e.name);
  return { title: first.sessionTitle ?? first.planSessionKey, names: [...new Set(names)] };
}

const WEEKDAYS: readonly Weekday[] = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const weekdayOfDate = (date: string): Weekday =>
  WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()] ?? 'MON';
const ALL_SLICES: readonly StateSlice[] = [
  'identity',
  'goals',
  'availability',
  'restrictions',
  'preferences',
  'training',
  'safety',
];

export interface HandleInput {
  userId: string;
  text: string;
  messageIds: readonly string[];
  correlationId: string;
  now?: Date;
}

export interface HandleResult {
  status: 'DUPLICATE' | 'EMERGENCY' | 'EXECUTED' | 'ASKED' | 'ESCALATED' | 'ANSWERED' | 'INFORMED';
  /** Texto a enviar ao aluno (`null` = nada a enviar). */
  reply: string | null;
  intent?: string;
  /**
   * Situação identificada (emergência, alergia, cumprimento…): o especialista escreve a resposta
   * e `reply` fica só de reserva para quando o modelo falhar. Nunca chega a quem chama `handle`.
   */
  situation?: { topic: AnswerTopic; situation: Situation };
}

function proposalOf(
  action: CoachingProposal['action'],
  rationale: string,
  expectedOutcome: string,
  uncertainty: CoachingProposal['uncertainty'] = 'LOW',
): CoachingProposal {
  return {
    action,
    rationale: [rationale],
    evidence: [],
    assumptions: [],
    uncertainty,
    expectedOutcome,
  };
}

@Injectable()
export class ConversationOrchestrator {
  constructor(
    private readonly db: TenantDatabase,
    private readonly runner: AgentRunner,
    private readonly state: StudentStateReader,
    private readonly methodology: PublishedMethodologyReader,
    private readonly pipeline: DecisionPipeline,
    private readonly executor: DecisionExecutor,
    private readonly safety: SafetyService,
    private readonly policies: PublishedPolicies,
    private readonly schedule: ScheduleService,
    private readonly commands: DomainCommands,
    private readonly catalog: ExerciseCatalogProvider,
    private readonly foodChat: FoodChatService,
    private readonly mealCoach: MealCoachService,
    private readonly records: RecordUpdateService,
    private readonly links: TrainingLinkService,
    private readonly executions: ExecutionService,
    private readonly outbox: OutboxRelay,
    private readonly observations: ObservationService,
    private readonly queues: QueueManager,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    @Inject(REDIS_KEY_BUILDER) private readonly keys: RedisKeyBuilder,
    private readonly faq: FaqService,
    private readonly forbiddenTopics: ForbiddenTopicsService,
    private readonly guardrails: L1GuardrailService,
    private readonly logger: PinoLogger,
    /** Busca nos artigos (RAG). Opcional: sem ela, ou com `RAG_ENABLED=false`, a resposta é a de antes. */
    // `@Inject` explícito: com o tipo `X | null` o Nest não acha o provedor pelos metadados e a
    // busca ficava sempre nula, mesmo com `RAG_ENABLED=true`.
    @Optional()
    @Inject(KnowledgeRetrievalService)
    private readonly retrieval: KnowledgeRetrievalService | null = null,
    /** Barramento para o módulo de provas (cadastro de prova e retorno do teste de suplementação). */
    @Optional()
    @Inject(DomainEventBus)
    private readonly bus: DomainEventBus | null = null,
  ) {
    this.logger.setContext(ConversationOrchestrator.name);
  }

  /**
   * Trata a mensagem. Em situações delicadas ou de conversa (emergência, alergia, luto,
   * cumprimento, "passa pela equipe"), o texto é do especialista; o fixo é só a reserva.
   */
  async handle(input: HandleInput): Promise<HandleResult> {
    const result = await this.route(input);
    if (!result.situation) return result;
    const { situation, ...rest } = result;
    const now = input.now ?? new Date();
    const identity = (await this.state.read(input.userId, ['identity'], now)).slices.identity as
      { biologicalSex?: string | null } | undefined;
    const written = await this.answer(
      input.userId,
      input.text,
      situation.topic,
      this.sources(input.userId, now),
      personaOf(identity?.biologicalSex),
      rest.intent ?? situation.situation.kind,
      { fallback: rest.reply ?? undefined, situation: situation.situation },
    );
    return { ...written, status: rest.status, intent: rest.intent ?? written.intent };
  }

  private async route(input: HandleInput): Promise<HandleResult> {
    const { userId, text } = input;
    const now = input.now ?? new Date();

    // Idempotência: mensagem já tratada (reentrega do webhook, retry do job) não decide de novo.
    const fresh: string[] = [];
    for (const id of input.messageIds) {
      const key = this.keys.forUser(userId, 'conversation', 'processed', id);
      if ((await this.redis.set(key, '1', 'EX', PROCESSED_TTL_SECONDS, 'NX')) !== null)
        fresh.push(id);
    }
    if (input.messageIds.length > 0 && fresh.length === 0)
      return { status: 'DUPLICATE', reply: null };

    const sources = this.sources(userId, now);
    const stateRead = await this.state.read(userId, ALL_SLICES, now);
    const view = parseStateView(stateRead.slices as Record<string, unknown>);
    const identity = stateRead.slices.identity as
      { timezone?: string | null; biologicalSex?: string | null } | undefined;
    const timezone = identity?.timezone;
    const persona = personaOf(identity?.biologicalSex);
    const today = todayIn(timezone ?? null, now);
    const weekday = WEEKDAYS[new Date(`${today}T00:00:00Z`).getUTCDay()] ?? 'MON';

    // 1. Sentinela: regras sempre; o detector de texto só acrescenta (emergência, só com o
    // sintoma escrito). Alergia declarada na anamnese conta como exposição.
    const allergens = healthRecords(stateRead.slices as Record<string, unknown>)
      .filter((record) => record.kind === 'FOOD_ALLERGY')
      .map((record) => record.summary.replace(/\s*\(.*\)\s*$/, '').trim());
    const signals = await this.detectSignals(userId, text, sources, allergens);
    const raised = signals.length > 0 ? await this.raiseSignals(userId, signals) : [];
    const safetyReply = await this.safetyReply(userId, text, raised, sources, persona);
    if (safetyReply) return safetyReply;

    // 1b. Governança dos profissionais: tema proibido encerra; FAQ publicado responde sem modelo.
    const governed = await this.governance(userId, text);
    if (governed) return governed;

    // 1c. Resposta à pergunta de alcance de uma troca de exercício (só hoje ou no protocolo).
    const answered = await this.swapScopeAnswer(userId, text, today, sources, persona);
    if (answered) return answered;

    // 1d. Resposta à confirmação dos dias da semana (reorganização).
    const confirmedWeek = await this.availabilityAnswer(userId, text, view, today, now);
    if (confirmedWeek) return confirmedWeek;

    // 1e. Resposta à pergunta "quanto tempo durou?" de um treino que ficou aberto.
    const closed = await this.openWorkoutAnswer(userId, text, now);
    if (closed) return closed;

    // 1e2. Resposta curta a um esclarecimento de agenda ("1", "peito", "sábado"): volta ao agente
    // que perguntou, com a conversa, em vez de recomeçar o fluxo do zero.
    const clarified = await this.scheduleClarifyAnswer(
      userId,
      text,
      view,
      today,
      weekday,
      sources,
      persona,
    );
    if (clarified) return clarified;

    // 1f. Resposta à conferência de uma foto de comida com estimativa alta demais.
    const photoChecked = await this.foodChat.answerPhotoCheck(userId, text, now);
    if (photoChecked) {
      return {
        status: photoChecked.status === 'LOGGED' ? 'INFORMED' : 'ASKED',
        reply: photoChecked.messages.join(WHATSAPP_BUBBLE_SEPARATOR),
        intent: 'FOOD_CORRECTION',
      };
    }

    // 1g. Prova com resposta pendente (rascunho, pergunta que fizemos ou retorno do teste).
    const racePending = await this.raceRoute(userId, text, 'PENDING', persona, now);
    if (racePending) return racePending;

    // 2. Classificação.
    const classified = await this.runner.run(
      classifyTask,
      { message: text, todayWeekday: weekday },
      { userId, sources },
    );
    const intent = classified.output;
    this.logger.info(
      { userId, intent: intent.intent, event: 'conversation_classified' },
      'mensagem classificada',
    );
    // O que o aluno conta do dia dele (sono, estresse, energia…) vira dado, em qualquer intenção.
    await this.captureReports(userId, intent, today, input.correlationId);

    // Acontecimento de vida (luto, internação, término): acolher vem antes de qualquer agenda.
    if (intent.intent === 'LIFE_EVENT' || isLifeEvent(text)) {
      return this.answer(userId, text, 'MOTIVATION', sources, persona, 'LIFE_EVENT', {
        situation: { kind: 'LIFE_EVENT', facts: {}, mustInclude: [] },
      });
    }
    // Dor e lesão não travam a conversa: o alerta já foi aberto para o profissional, a troca de
    // exercício segue (o catálogo seguro já exclui o que é contraindicado) e, no resto, quem
    // responde é o especialista de recuperação, com o que o aluno perguntou e corrigiu.
    const pain =
      intent.intent === 'PAIN_OR_SYMPTOM' || raised.some((signal) => PAIN_KINDS.has(signal.kind));
    if (pain && intent.intent !== 'EXERCISE_SWAP') {
      return this.painAnswer(userId, text, sources, persona, intent.intent);
    }
    if (
      raised.some((signal) => CLINICAL_KINDS.has(signal.kind)) &&
      intent.intent !== 'EXERCISE_SWAP'
    ) {
      return this.answer(userId, text, 'HEALTH', sources, persona, intent.intent);
    }
    // "Esqueci de finalizar o treino" vai para o fechamento do treino aberto, não para a equipe.
    if (
      (intent.intent === 'RECORD_UPDATE' || intent.intent === 'WORKOUT_REPORT') &&
      mentionsUnfinishedWorkout(text)
    ) {
      return this.workoutReport(userId, text, sources, persona, today, now, intent.intent);
    }

    // 3. Fluxo da intenção.
    switch (intent.intent) {
      case 'PAIN_OR_SYMPTOM':
        return this.painAnswer(userId, text, sources, persona, intent.intent);
      case 'UNAVAILABILITY':
        return this.unavailability(userId, intent, view, today, now);
      case 'SESSION_MOVE':
        return this.moveSession(userId, intent, today, text, view, weekday, sources, persona);
      case 'SESSION_ADD':
      case 'ROUTINE_CHANGE':
        return this.scheduleRequest(
          userId,
          text,
          intent.intent,
          intent.intent === 'SESSION_ADD' ? 'EXTRA_THIS_WEEK' : 'ROUTINE_CHANGE',
          view,
          today,
          weekday,
          sources,
          persona,
        );
      case 'RACE_PLANNING':
      case 'FUELING_FEEDBACK': {
        const raced = await this.raceRoute(
          userId,
          text,
          intent.intent === 'RACE_PLANNING' ? 'INTAKE' : 'FEEDBACK',
          persona,
          now,
        );
        return raced ?? this.answer(userId, text, 'TRAINING', sources, persona, intent.intent);
      }
      case 'SHORT_ON_TIME':
        return this.shortOnTime(userId, intent, today);
      case 'EXERCISE_SWAP':
        return this.exerciseSwap(userId, text, intent, view, today, now, sources, persona);
      case 'MEAL_SUGGESTION':
        return this.mealSuggestion(userId, text, intent, view, now, timezone ?? null);
      case 'FOOD_LOG': {
        // "Quantas calorias tem…? não vou comer agora" é consulta: responde e não registra.
        if (isFoodQuestion(text)) {
          const queried = await this.foodChat.queryText(userId, text, now);
          return {
            status: queried.status === 'ANSWERED' ? 'ANSWERED' : 'ASKED',
            reply: queried.messages.join(WHATSAPP_BUBBLE_SEPARATOR),
            intent: 'FOOD_QUERY',
          };
        }
        const logged = await this.foodChat.logText(userId, text, now);
        return {
          status: logged.status === 'LOGGED' ? 'INFORMED' : 'ASKED',
          reply: logged.messages.join(WHATSAPP_BUBBLE_SEPARATOR),
          intent: intent.intent,
        };
      }
      case 'FOOD_QUERY': {
        // Consulta ("quantas calorias tem isso?"): responde os números e não registra nada.
        const queried = await this.foodChat.queryText(userId, text, now);
        return {
          status: queried.status === 'ANSWERED' ? 'ANSWERED' : 'ASKED',
          reply: queried.messages.join(WHATSAPP_BUBBLE_SEPARATOR),
          intent: intent.intent,
        };
      }
      case 'FOOD_CORRECTION': {
        const corrected =
          (await this.foodChat.correct(
            userId,
            text,
            { meal: intent.mealSlot ?? null, yesterday: intent.mealDay === 'YESTERDAY' },
            now,
          )) ?? (await this.foodChat.logText(userId, text, now));
        return {
          status: corrected.status === 'LOGGED' ? 'INFORMED' : 'ASKED',
          reply: corrected.messages.join(WHATSAPP_BUBBLE_SEPARATOR),
          intent: intent.intent,
        };
      }
      case 'WATER_LOG': {
        if (!intent.waterMl) {
          return { status: 'ASKED', reply: msg.ASK_WATER_AMOUNT_MESSAGE, intent: intent.intent };
        }
        const water = await this.foodChat.addWater(userId, intent.waterMl, now);
        return {
          status: 'INFORMED',
          reply: water.messages.join(WHATSAPP_BUBBLE_SEPARATOR),
          intent: intent.intent,
        };
      }
      case 'WORKOUT_REPORT':
        return this.workoutReport(userId, text, sources, persona, today, now, intent.intent);
      case 'LINK_REQUEST':
        return {
          status: 'INFORMED',
          reply: msg.linkMessage(await this.links.shortUrl(userId)),
          intent: intent.intent,
        };
      case 'HUMAN_REVIEW':
        // Só o pedido explícito de falar com uma pessoa abre revisão humana (e segura o
        // protocolo por 24 h). O resto ("perfeito, combinado", "vou receber outro?") é conversa.
        if (!isExplicitHumanRequest(text)) {
          return this.answer(userId, text, 'GENERAL', sources, persona, intent.intent);
        }
        await this.openCase(
          userId,
          'STUDENT_REVIEW_REQUEST',
          'GENERAL',
          'O aluno pediu revisão humana pelo WhatsApp.',
          'HIGH',
        );
        return {
          status: 'ESCALATED',
          reply: msg.HUMAN_REVIEW_MESSAGE,
          intent: intent.intent,
          situation: {
            topic: 'GENERAL',
            situation: { kind: 'HUMAN_REVIEW_OPENED', facts: { holdHours: 24 }, mustInclude: [] },
          },
        };
      case 'WELLBEING_REPORT':
        // Quem responde é o especialista, em tempo real, com o relato já lido como dado.
        return { status: 'INFORMED', reply: null, intent: intent.intent };
      case 'GREETING': {
        // O especialista responde o cumprimento no contexto da conversa e só se apresenta no
        // primeiro contato (achado: "Oi! Aqui é a Mariana…" 7× seguidas para agradecimentos).
        const introKey = this.keys.forUser(userId, 'conversation', 'greeting-intro');
        const firstContact =
          (await this.redis.set(introKey, '1', 'EX', GREETING_INTRO_TTL_SECONDS, 'NX')) !== null;
        return {
          status: 'INFORMED',
          reply: firstContact ? msg.greetingMessage(PERSONAS[persona]) : msg.SHORT_GREETING_MESSAGE,
          intent: intent.intent,
          situation: {
            topic: 'GENERAL',
            situation: {
              kind: 'GREETING',
              facts: { persona: PERSONAS[persona].name, firstContact },
              mustInclude: [],
            },
          },
        };
      }
      case 'OUT_OF_SCOPE':
        return {
          status: 'INFORMED',
          reply: msg.OUT_OF_SCOPE_MESSAGE,
          intent: intent.intent,
          situation: {
            topic: 'GENERAL',
            situation: { kind: 'OUT_OF_SCOPE', facts: {}, mustInclude: [] },
          },
        };
      case 'RECORD_UPDATE':
        return this.recordUpdate(userId, text, now, intent.intent);
      case 'TRAINING_QUESTION':
      case 'NUTRITION_QUESTION':
      case 'HEALTH_QUESTION':
      case 'FOOD_DIFFICULTY':
      case 'MOTIVATION':
        return this.answer(userId, text, topicOf(intent.intent), sources, persona, intent.intent);
    }
  }

  /**
   * Resposta da sentinela, antes de qualquer outro fluxo: emergência (uma vez; depois o
   * especialista de saúde segue com o sinal no contexto), reação alérgica, sofrimento emocional e
   * pressão alta, cada um com a sua orientação. Dor não entra aqui: não trava a conversa.
   */
  private async safetyReply(
    userId: string,
    text: string,
    raised: readonly SafetySignal[],
    sources: AgentContextSources,
    persona: PersonaKey,
  ): Promise<HandleResult | null> {
    const emergency = raised.find((signal) => signal.severity === 'EMERGENCY');
    if (emergency) {
      if (await this.firstAlertOf(userId, emergency.kind)) {
        const allergy = emergency.kind === 'ALLERGIC_REACTION';
        return {
          status: 'EMERGENCY',
          reply: allergy ? msg.ALLERGY_EMERGENCY_MESSAGE : msg.EMERGENCY_MESSAGE,
          situation: {
            topic: 'HEALTH',
            situation: {
              kind: allergy ? 'ALLERGIC_REACTION' : 'EMERGENCY',
              facts: { signal: emergency.kind },
              mustInclude: ['192'],
            },
          },
        };
      }
      return this.answer(userId, text, 'HEALTH', sources, persona, 'EMERGENCY_FOLLOW_UP');
    }
    // Luto e outros acontecimentos de vida pedem acolhimento, não o protocolo de crise: só a
    // regra (ideação, desesperança escritas) dispara o CVV; o detector sozinho, num luto, não.
    const distressByRule = textSignals(text).some((signal) => signal.kind === 'MENTAL_DISTRESS');
    if (
      raised.some((signal) => signal.kind === 'MENTAL_DISTRESS') &&
      (distressByRule || !isLifeEvent(text))
    ) {
      if (await this.firstAlertOf(userId, 'MENTAL_DISTRESS')) {
        return {
          status: 'ESCALATED',
          reply: msg.MENTAL_DISTRESS_MESSAGE,
          intent: 'MENTAL_DISTRESS',
          situation: {
            topic: 'HEALTH',
            situation: { kind: 'MENTAL_DISTRESS', facts: {}, mustInclude: ['188', '192'] },
          },
        };
      }
      return this.answer(userId, text, 'MOTIVATION', sources, persona, 'MENTAL_DISTRESS');
    }
    if (raised.some((signal) => signal.kind === 'HIGH_BLOOD_PRESSURE')) {
      const bp = bloodPressureOf(text);
      if (bp) {
        return {
          status: 'ESCALATED',
          reply: msg.bloodPressureMessage(bp),
          intent: 'HIGH_BLOOD_PRESSURE',
          situation: {
            topic: 'HEALTH',
            situation: {
              kind: 'HIGH_BLOOD_PRESSURE',
              facts: { systolic: bp.systolic, diastolic: bp.diastolic },
              mustInclude: ['192', String(Math.floor(bp.systolic / 10))],
            },
          },
        };
      }
    }
    return null;
  }

  /** `true` na primeira vez do alerta dentro da janela (as seguintes vão ao especialista). */
  private async firstAlertOf(userId: string, kind: string): Promise<boolean> {
    const key = this.keys.forUser(userId, 'conversation', 'alert-sent', kind);
    return (await this.redis.set(key, '1', 'EX', ALERT_REPEAT_WINDOW_SECONDS, 'NX')) !== null;
  }

  /**
   * Dor contada no chat: o especialista de recuperação conduz (responde o que o aluno perguntou e
   * usa as correções dele). A frase fixa fica só para quando o especialista não responde. Se o
   * aluno pediu o link junto, ele vai na mesma resposta.
   */
  private async painAnswer(
    userId: string,
    text: string,
    sources: AgentContextSources,
    persona: PersonaKey,
    intentLabel: string,
  ): Promise<HandleResult> {
    const result = await this.answer(userId, text, 'RECOVERY', sources, persona, intentLabel, {
      fallback: msg.PAIN_MESSAGE,
    });
    if (!asksForLink(text) || !result.reply) return result;
    const link = msg.linkMessage(await this.links.shortUrl(userId));
    return { ...result, reply: `${result.reply}${WHATSAPP_BUBBLE_SEPARATOR}${link}` };
  }

  /** O treino mais recente de ontem e de hoje (para saber se está aberto, fechado ou não começou). */
  private async recentExecutions(userId: string, today: string) {
    return this.db.runAsUser(userId, 'USER', (tx) =>
      tx
        .select({
          id: sessionExecutions.id,
          status: sessionExecutions.status,
          performedOn: sessionExecutions.performedOn,
          title: planSessions.title,
        })
        .from(sessionExecutions)
        .leftJoin(planSessions, eq(planSessions.id, sessionExecutions.planSessionId))
        .where(
          and(
            eq(sessionExecutions.userId, userId),
            gte(sessionExecutions.performedOn, addDays(today, -1)),
          ),
        )
        .orderBy(desc(sessionExecutions.performedOn), desc(sessionExecutions.startedAt))
        .limit(4),
    );
  }

  /**
   * O aluno conta do treino. Aberto no link → fecha com a duração dita (ou pergunta); já fechado
   * hoje → o treinador comenta o relato; não começou → o link, uma vez (achado: "registre aqui"
   * 51× em 10 alunos, inclusive com o treino fechado e com o relato série a série).
   */
  private async workoutReport(
    userId: string,
    text: string,
    sources: AgentContextSources,
    persona: PersonaKey,
    today: string,
    now: Date,
    intentLabel: string,
  ): Promise<HandleResult> {
    const recent = await this.recentExecutions(userId, today);
    const open = recent.find((execution) => execution.status === 'IN_PROGRESS');
    if (open) {
      const minutes = minutesOf(text);
      if (minutes !== null) return this.closeOpenWorkout(userId, open, minutes, now);
      if (saysWorkoutNotDone(text)) return this.abandonOpenWorkout(userId, open, now);
      await this.redis.set(
        this.openWorkoutKey(userId),
        JSON.stringify({ id: open.id, title: open.title }),
        'EX',
        OPEN_WORKOUT_TTL_SECONDS,
      );
      // A duração é perguntada uma vez por treino; depois, o treinador conversa sobre o relato.
      if (await this.askedBefore(userId, 'open-workout', open.id)) {
        return this.answer(userId, text, 'TRAINING', sources, persona, intentLabel, {
          situation: {
            kind: 'OPEN_WORKOUT',
            facts: { title: open.title ?? 'treino de hoje' },
            mustInclude: [],
          },
        });
      }
      return { status: 'ASKED', reply: msg.workoutOpenMessage(open.title), intent: intentLabel };
    }
    const doneToday = recent.some(
      (execution) =>
        execution.performedOn === today &&
        (execution.status === 'COMPLETED' || execution.status === 'PARTIAL'),
    );
    const linkKey = this.keys.forUser(userId, 'conversation', 'workout-link');
    const sendLink =
      !doneToday &&
      (await this.redis.set(linkKey, '1', 'EX', WORKOUT_LINK_TTL_SECONDS, 'NX')) !== null;
    if (sendLink) {
      return {
        status: 'INFORMED',
        reply: msg.workoutReportMessage(await this.links.shortUrl(userId)),
        intent: intentLabel,
      };
    }
    // Treino já registrado (ou link mandado há pouco): o relato vira conversa com o treinador.
    return this.answer(userId, text, 'TRAINING', sources, persona, intentLabel);
  }

  private openWorkoutKey(userId: string): string {
    return this.keys.forUser(userId, 'conversation', 'open-workout');
  }

  /** O aluno respondeu quanto durou o treino que ficou aberto: fecha pelo mesmo caminho do link. */
  private async openWorkoutAnswer(
    userId: string,
    text: string,
    now: Date,
  ): Promise<HandleResult | null> {
    const raw = await this.redis.get(this.openWorkoutKey(userId));
    if (!raw || !isShortAnswer(text)) return null;
    const open = JSON.parse(raw) as { id: string; title: string | null };
    const minutes = minutesOf(text);
    if (minutes !== null) return this.closeOpenWorkout(userId, open, minutes, now);
    if (saysWorkoutNotDone(text)) return this.abandonOpenWorkout(userId, open, now);
    return null;
  }

  /** "Hoje não consegui fazer": o treino aberto é encerrado como não feito, sem inventar números. */
  private async abandonOpenWorkout(
    userId: string,
    open: { id: string; title: string | null },
    now: Date,
  ): Promise<HandleResult> {
    await this.redis.del(this.openWorkoutKey(userId));
    try {
      await this.executions.finish(
        userId,
        open.id,
        { status: 'ABANDONED', rpe: null, durationMinutes: null, enjoyment: null, painReports: [] },
        now,
      );
    } catch (err: unknown) {
      this.logger.warn(
        { userId, err, event: 'chat_abandon_failed' },
        'treino aberto não encerrado',
      );
    }
    return {
      status: 'EXECUTED',
      reply: msg.workoutAbandonedMessage(open.title),
      intent: 'WORKOUT_REPORT',
    };
  }

  /**
   * `true` se esta mesma pergunta fixa (fluxo + assinatura) já saiu na janela; senão marca e
   * devolve `false`. Assim nenhuma pergunta fixa sai duas vezes seguidas para o mesmo aluno.
   */
  private async askedBefore(userId: string, flow: string, signature: string): Promise<boolean> {
    const key = this.keys.forUser(userId, 'conversation', 'asked', flow);
    const previous = await this.redis.get(key);
    if (previous === signature) return true;
    await this.redis.set(key, signature, 'EX', ASKED_ONCE_TTL_SECONDS);
    return false;
  }

  private async closeOpenWorkout(
    userId: string,
    open: { id: string; title: string | null },
    minutes: number,
    now: Date,
  ): Promise<HandleResult> {
    await this.redis.del(this.openWorkoutKey(userId));
    try {
      await this.executions.finish(
        userId,
        open.id,
        {
          status: 'COMPLETED',
          rpe: null,
          durationMinutes: minutes,
          enjoyment: null,
          painReports: [],
        },
        now,
      );
    } catch (err: unknown) {
      this.logger.warn({ userId, err, event: 'chat_finish_failed' }, 'treino aberto não fechado');
      return {
        status: 'INFORMED',
        reply: msg.workoutReportMessage(await this.links.shortUrl(userId)),
        intent: 'WORKOUT_REPORT',
      };
    }
    return {
      status: 'EXECUTED',
      reply: msg.workoutClosedMessage(open.title, minutes),
      intent: 'WORKOUT_REPORT',
    };
  }

  /**
   * Grava os relatos do dia como observações e acorda os especialistas. Relato puro
   * (WELLBEING_REPORT) é respondido por eles na hora; relato dentro de outro assunto só é lido.
   * Falhar aqui nunca atrapalha o atendimento.
   */
  private async captureReports(
    userId: string,
    intent: ClassifyOutput,
    today: string,
    correlationId: string,
  ): Promise<void> {
    const reports = intent.reports ?? [];
    const pure = intent.intent === 'WELLBEING_REPORT';
    if (reports.length === 0 && !pure) return;
    try {
      if (reports.length > 0) {
        await this.observations.record(
          userId,
          today,
          reports.map((r) => ({
            kind: r.kind,
            score: r.score ?? null,
            valueNum: r.valueNum ?? null,
            phase: r.phase ?? 'NONE',
            note: r.note ?? null,
          })),
          'CHAT',
        );
      }
      const job: FollowUpJob = {
        kind: 'SPECIALIST_DAILY',
        userId,
        source: 'CHAT',
        replyAlways: pure,
      };
      await this.queues.enqueue(QUEUE.studentFollowUp, 'specialist-daily-chat', job, {
        jobId: `specialist-chat_${userId}_${correlationId}`,
        delay: 2_000,
      });
    } catch (err: unknown) {
      this.logger.warn({ userId, err, event: 'wellbeing_capture_failed' }, 'relatos não gravados');
    }
  }

  // --- Fluxos ---------------------------------------------------------------------------

  private async unavailability(
    userId: string,
    intent: ClassifyOutput,
    view: ReturnType<typeof parseStateView>,
    today: string,
    now: Date,
    confirmed = false,
  ): Promise<HandleResult> {
    if (!intent.availableWeekdays || intent.availableWeekdays.length === 0) {
      return { status: 'ASKED', reply: msg.ASK_AVAILABLE_DAYS_MESSAGE, intent: intent.intent };
    }
    // Reorganizar a semana inteira mexe em vários treinos: confirma os dias antes (achado: o
    // aluno disse que domingo trabalha e o treino foi para domingo, sem pergunta nenhuma).
    if (!confirmed) {
      await this.redis.set(
        this.pendingAvailabilityKey(userId),
        JSON.stringify({ availableWeekdays: intent.availableWeekdays }),
        'EX',
        PENDING_AVAILABILITY_TTL_SECONDS,
      );
      return {
        status: 'ASKED',
        reply: msg.confirmAvailabilityMessage(msg.weekdayList(intent.availableWeekdays)),
        intent: intent.intent,
      };
    }
    const weekStart = mondayOf(today);
    const windows = windowsFor(intent.availableWeekdays, view.availability?.windows ?? []);

    // 1) registra a exceção da semana (estado, AUTO)…
    const recorded = await this.executor.decideAndRun(
      userId,
      'conversation.unavailability',
      proposalOf(
        {
          type: 'RECORD_CONSTRAINT',
          constraint: { kind: 'AVAILABILITY_OVERRIDE', weekStart, windows },
        },
        `O aluno informou que nesta semana só pode treinar ${msg.weekdayList(intent.availableWeekdays)}.`,
        'A agenda da semana respeita os dias informados.',
      ),
      (tx) =>
        this.commands.recordConstraint(
          tx,
          userId,
          {
            type: 'RECORD_CONSTRAINT',
            constraint: { kind: 'AVAILABILITY_OVERRIDE', weekStart, windows },
          },
          today,
        ),
    );
    if (recorded.verdict !== 'EXECUTE') return this.notExecuted(recorded, intent.intent);

    // 2) …e reorganiza o que resta da semana com a exceção valendo.
    const action = await this.schedule.proposeWeek(userId, now);
    if (!action)
      return { status: 'EXECUTED', reply: msg.NOTHING_TO_MOVE_MESSAGE, intent: intent.intent };
    const moved = await this.executor.decideAndRun(
      userId,
      'conversation.reschedule_week',
      proposalOf(
        action,
        'Reorganizar a semana nos dias disponíveis, sem empilhar o que foi perdido.',
        'Sessões-chave mantidas na semana.',
      ),
      (tx, decisionId) => this.commands.rescheduleWeek(tx, userId, action, decisionId),
    );
    if (moved.verdict !== 'EXECUTE') return this.notExecuted(moved, intent.intent);

    // Título também das que saíram da semana (achado: "B e EXT_1 não couberam" vazava a chave).
    const titles = await this.titlesOf(userId, [
      ...action.assignments.map((a) => a.planSessionKey),
      ...action.dropped,
    ]);
    return {
      status: 'EXECUTED',
      reply: msg.rescheduledMessage(
        action.assignments.map((a) => ({
          title: titles.get(a.planSessionKey) ?? 'treino',
          date: a.date,
        })),
        action.dropped.map((key) => titles.get(key) ?? 'um treino'),
      ),
      intent: intent.intent,
    };
  }

  private pendingAvailabilityKey(userId: string): string {
    return this.keys.forUser(userId, 'conversation', 'availability-pending');
  }

  /** "sim" à confirmação dos dias: reorganiza. "não": descarta. Outra coisa: segue o fluxo. */
  private async availabilityAnswer(
    userId: string,
    text: string,
    view: ReturnType<typeof parseStateView>,
    today: string,
    now: Date,
  ): Promise<HandleResult | null> {
    const raw = await this.redis.get(this.pendingAvailabilityKey(userId));
    if (!raw || !isShortAnswer(text)) return null;
    const t = fold(text).trim();
    if (/^(nao|n|deixa|esquece|cancela|melhor nao)\b/.test(t)) {
      await this.redis.del(this.pendingAvailabilityKey(userId));
      return { status: 'INFORMED', reply: msg.AVAILABILITY_KEPT_MESSAGE, intent: 'UNAVAILABILITY' };
    }
    if (
      !/^(sim|s|pode|pode sim|isso|isso mesmo|confirmo|confirma|exato|pode reorganizar|bora)\b/.test(
        t,
      )
    )
      return null;
    await this.redis.del(this.pendingAvailabilityKey(userId));
    const pending = JSON.parse(raw) as { availableWeekdays: ClassifyOutput['availableWeekdays'] };
    return this.unavailability(
      userId,
      { intent: 'UNAVAILABILITY', availableWeekdays: pending.availableWeekdays } as ClassifyOutput,
      view,
      today,
      now,
      true,
    );
  }

  /** Os treinos ainda planejados desta semana, de hoje em diante (ou os que ficaram de fora). */
  private async weekSessions(
    userId: string,
    today: string,
    status: 'PLANNED' | 'SKIPPED' = 'PLANNED',
  ): Promise<WeekSession[]> {
    const rows = await this.db.runAsUser(userId, 'USER', (tx) =>
      tx
        .select({
          id: scheduledSessions.id,
          key: planSessions.key,
          title: planSessions.title,
          date: scheduledSessions.scheduledOn,
          slot: scheduledSessions.slot,
        })
        .from(scheduledSessions)
        .innerJoin(planSessions, eq(planSessions.id, scheduledSessions.planSessionId))
        .where(
          and(
            eq(scheduledSessions.userId, userId),
            eq(scheduledSessions.status, status),
            eq(scheduledSessions.weekStart, mondayOf(today)),
            ...(status === 'PLANNED' ? [gte(scheduledSessions.scheduledOn, today)] : []),
          ),
        )
        .orderBy(asc(scheduledSessions.scheduledOn)),
    );
    return rows.map((row) => ({
      scheduledSessionId: row.id,
      planSessionKey: row.key,
      title: row.title,
      date: String(row.date),
      slot: row.slot as WeekSession['slot'],
    }));
  }

  /**
   * Um treino muda de dia ("hoje quero fazer o treino B"): troca de lugar com o que estava no dia
   * de destino, sem tirar nada da semana. Passa pela política como toda reorganização.
   *
   * Só o pedido inequívoco (treino e dia claros, mensagem curta) é resolvido direto. O resto
   * (treino que não está na semana, dia que falta, troca de descanso, divisão própria do aluno) vai
   * ao treinador (`training.schedule_request`), que lê a conversa: achado da bateria 2, a pergunta
   * fixa "Qual treino você quer mudar de dia?" saiu 11× seguidas para o mesmo aluno.
   */
  private async moveSession(
    userId: string,
    classified: ClassifyOutput,
    today: string,
    text: string,
    view: ReturnType<typeof parseStateView>,
    weekday: Weekday,
    sources: AgentContextSources,
    persona: PersonaKey,
  ): Promise<HandleResult> {
    // O que o modelo não preencheu sai do texto do aluno ("hoje quero fazer o treino B").
    const intent = {
      ...classified,
      moveSession: classified.moveSession ?? text,
      moveTo: classified.moveTo ?? (resolveDay(text, today) ? text : null),
    };
    const toAgent = () =>
      this.scheduleRequest(
        userId,
        text,
        intent.intent,
        'MOVE',
        view,
        today,
        weekday,
        sources,
        persona,
      );
    const week = await this.weekSessions(userId, today);
    const match = resolveSession(intent.moveSession ?? null, week, today);
    const target = resolveDay(intent.moveTo ?? null, today);
    // Treino que ficou de fora desta semana ("B não coube"): o aluno quer fazer, ele volta.
    if (match.kind !== 'HIT') {
      const skipped = resolveSession(
        intent.moveSession ?? null,
        await this.weekSessions(userId, today, 'SKIPPED'),
        today,
      );
      if (skipped.kind === 'HIT' && target && target >= today) {
        return this.restoreSession(userId, skipped.session, target, week, today, intent.intent);
      }
    }
    const clear =
      match.kind === 'HIT' &&
      target !== null &&
      target !== match.session.date &&
      target >= today &&
      target <= addDays(mondayOf(today), 6) &&
      text.trim().split(/\s+/).length <= MOVE_FAST_PATH_MAX_WORDS;
    if (!clear || match.kind !== 'HIT' || !target) return toAgent();
    return this.applyMove(userId, match.session, target, week, today, intent.intent, null);
  }

  /** Muda o treino de dia; se o dia de destino tem treino, os dois trocam de lugar. */
  private async applyMove(
    userId: string,
    session: WeekSession,
    target: string,
    week: readonly WeekSession[],
    today: string,
    intentLabel: string,
    reply: string | null,
  ): Promise<HandleResult> {
    const occupant = week.find(
      (s) => s.date === target && s.scheduledSessionId !== session.scheduledSessionId,
    );
    const action = {
      type: 'RESCHEDULE_WEEK' as const,
      weekStart: mondayOf(today),
      assignments: [
        { planSessionKey: session.planSessionKey, date: target, slot: session.slot },
        ...(occupant
          ? [{ planSessionKey: occupant.planSessionKey, date: session.date, slot: occupant.slot }]
          : []),
      ],
      dropped: [],
    };
    const moved = await this.executor.decideAndRun(
      userId,
      'conversation.move_session',
      proposalOf(
        action,
        `O aluno pediu para fazer ${session.title} ${dayLabel(target, today)}.`,
        'A semana mantém todos os treinos, só na ordem que o aluno pediu.',
      ),
      (tx, decisionId) => this.commands.rescheduleWeek(tx, userId, action, decisionId),
    );
    if (moved.verdict !== 'EXECUTE') return this.notExecuted(moved, intentLabel);
    return {
      status: 'EXECUTED',
      reply:
        reply ??
        msg.sessionMovedMessage(
          { title: session.title, day: dayLabel(target, today) },
          occupant ? { title: occupant.title, day: dayLabel(session.date, today) } : null,
        ),
      intent: intentLabel,
    };
  }

  private scheduleClarifyKey(userId: string): string {
    return this.keys.forUser(userId, 'conversation', 'schedule-clarify');
  }

  /** Resposta curta ao esclarecimento de agenda: volta ao treinador com a conversa. */
  private async scheduleClarifyAnswer(
    userId: string,
    text: string,
    view: ReturnType<typeof parseStateView>,
    today: string,
    weekday: Weekday,
    sources: AgentContextSources,
    persona: PersonaKey,
  ): Promise<HandleResult | null> {
    const raw = await this.redis.get(this.scheduleClarifyKey(userId));
    if (!raw || !isShortAnswer(text)) return null;
    const pending = JSON.parse(raw) as { intent: string; request: ScheduleRequestInput['request'] };
    return this.scheduleRequest(
      userId,
      text,
      pending.intent,
      pending.request,
      view,
      today,
      weekday,
      sources,
      persona,
    );
  }

  /**
   * Treino a mais nesta semana ou mudança de rotina: o treinador decide (tarefa
   * `training.schedule_request`) e a mudança passa pelo motor de políticas. Mudança de rotina grava
   * a disponibilidade e o pedido; o planejamento refaz o protocolo a partir do evento.
   */
  private async scheduleRequest(
    userId: string,
    text: string,
    intentLabel: string,
    request: ScheduleRequestInput['request'],
    view: ReturnType<typeof parseStateView>,
    today: string,
    weekday: Weekday,
    sources: AgentContextSources,
    persona: PersonaKey,
  ): Promise<HandleResult> {
    const weekStart = mondayOf(today);
    const clarifyRaw = await this.redis.get(this.scheduleClarifyKey(userId));
    const clarificationsAsked = clarifyRaw
      ? ((JSON.parse(clarifyRaw) as { count?: number }).count ?? 0)
      : 0;
    const { week, sessions, extra } = await this.db.runAsUser(userId, 'USER', async (tx) => {
      const week = await tx
        .select({
          id: scheduledSessions.id,
          key: planSessions.key,
          slot: scheduledSessions.slot,
          date: scheduledSessions.scheduledOn,
          title: planSessions.title,
          modality: planSessions.modality,
          status: scheduledSessions.status,
        })
        .from(scheduledSessions)
        .innerJoin(planSessions, eq(planSessions.id, scheduledSessions.planSessionId))
        .where(
          and(eq(scheduledSessions.userId, userId), eq(scheduledSessions.weekStart, weekStart)),
        )
        .orderBy(asc(scheduledSessions.scheduledOn));
      const sessions = await tx
        .select({
          key: planSessions.key,
          title: planSessions.title,
          modality: planSessions.modality,
          priority: planSessions.priority,
          estimatedMinutes: planSessions.estimatedMinutes,
          weeklyFrequency: planSessions.weeklyFrequency,
          estimatedLoad: planSessions.estimatedLoad,
          content: planSessions.content,
        })
        .from(planSessions)
        .innerJoin(trainingPlans, eq(trainingPlans.id, planSessions.planId))
        .where(and(eq(trainingPlans.userId, userId), eq(trainingPlans.status, 'ACTIVE')));
      const extra = await this.schedule.extraSessionsInWeek(tx, userId, weekStart);
      return { week, sessions, extra };
    });
    const busy = new Set(
      week.filter((s) => s.status === 'PLANNED' || s.status === 'DONE').map((s) => s.date),
    );
    const freeDays: { date: string; weekday: Weekday }[] = [];
    for (let day = today; day <= addDays(weekStart, 6); day = addDays(day, 1)) {
      if (!busy.has(day)) freeDays.push({ date: day, weekday: weekdayOfDate(day) });
    }
    const input: ScheduleRequestInput = {
      message: text,
      request,
      clarificationsAsked,
      today,
      todayWeekday: weekday,
      week: week.map((s) => ({
        key: s.key,
        date: s.date,
        weekday: weekdayOfDate(s.date),
        title: s.title,
        modality: s.modality,
        status: s.status,
      })),
      freeDays,
      planSessions: sessions.map((s) => ({
        key: s.key,
        title: s.title,
        modality: s.modality,
        priority: s.priority,
        estimatedMinutes: s.estimatedMinutes,
        weeklyFrequency: s.weeklyFrequency,
        intense: isIntense({
          content: s.content,
          estimatedRpe: s.estimatedMinutes > 0 ? s.estimatedLoad / s.estimatedMinutes : 0,
        }),
      })),
      extraSessionsThisWeek: extra,
      availability: view.availability
        ? {
            windows: view.availability.windows,
            maxSessionsPerWeek: view.availability.maxSessionsPerWeek,
          }
        : null,
      modalities: view.training.modalities.map((m) => ({ modality: m.modality, level: m.level })),
    };
    let decided: ScheduleRequestOutput;
    try {
      decided = (await this.runner.run(scheduleRequestTask, input, { userId, sources, persona }))
        .output;
    } catch (error) {
      if (!(error instanceof AgentTaskError)) throw error;
      this.logger.warn({ userId, taskId: error.taskId }, 'pedido de agenda sem decisão válida');
      return this.answer(userId, text, 'TRAINING', sources, persona, intentLabel);
    }

    if (decided.decision === 'CLARIFY') {
      await this.redis.set(
        this.scheduleClarifyKey(userId),
        JSON.stringify({ intent: intentLabel, request, count: clarificationsAsked + 1 }),
        'EX',
        SCHEDULE_CLARIFY_TTL_SECONDS,
      );
      return { status: 'ASKED', reply: decided.reply, intent: intentLabel };
    }
    await this.redis.del(this.scheduleClarifyKey(userId));

    if (decided.decision === 'MOVE_THIS_WEEK' && decided.move) {
      const { planSessionKey, fromDate, toDate } = decided.move;
      const planned: WeekSession[] = week
        .filter((s) => s.status === 'PLANNED' && s.date >= today)
        .map((s) => ({
          scheduledSessionId: s.id,
          planSessionKey: s.key,
          title: s.title,
          date: s.date,
          slot: s.slot as WeekSession['slot'],
        }));
      const session = planned.find(
        (s) => s.planSessionKey === planSessionKey && s.date === fromDate,
      );
      if (!session) return this.answer(userId, text, 'TRAINING', sources, persona, intentLabel);
      return this.applyMove(userId, session, toDate, planned, today, intentLabel, decided.reply);
    }

    if (decided.decision === 'ADD_THIS_WEEK' && decided.add) {
      const { planSessionKey, date } = decided.add;
      const window = view.availability?.windows.find((w) => w.weekday === weekdayOfDate(date));
      const action = {
        type: 'ADD_SESSION' as const,
        weekStart,
        planSessionKey,
        date,
        slot: window?.slot ?? ('ANY' as const),
      };
      const title = sessions.find((s) => s.key === planSessionKey)?.title ?? 'treino';
      const added = await this.executor.decideAndRun(
        userId,
        'conversation.add_session',
        proposalOf(
          action,
          `O aluno pediu um treino a mais: ${title} ${dayLabel(date, today)}.`,
          decided.rationale,
        ),
        (tx, decisionId) => this.commands.addSession(tx, userId, action, decisionId),
        { extraSessionsThisWeek: extra },
      );
      if (added.verdict !== 'EXECUTE') return this.notExecuted(added, intentLabel);
      return { status: 'EXECUTED', reply: decided.reply, intent: intentLabel };
    }

    if (decided.decision === 'CHANGE_ROUTINE' && decided.routine) {
      const routine = decided.routine;
      const current = view.availability
        ? { kind: 'AVAILABILITY' as const, ...view.availability }
        : null;
      const next = availabilityFromRoutine(
        {
          changed: true,
          weekdays: routine.weekdays,
          sessionMinutes: routine.sessionMinutes,
          daysPerWeek: routine.daysPerWeek,
          slot: routine.slot,
          notes: '',
        },
        current,
      );
      const constraint = next?.constraint ?? current;
      if (!constraint) return this.answer(userId, text, 'TRAINING', sources, persona, intentLabel);
      const action = { type: 'RECORD_CONSTRAINT' as const, constraint };
      const addModality = routine.addModality
        ? {
            modality: routine.addModality.modality,
            level: routine.addModality.level,
            wantsToStart: routine.addModality.level === 'BEGINNER',
          }
        : null;
      const changed = await this.executor.decideAndRun(
        userId,
        'conversation.change_routine',
        proposalOf(
          action,
          `O aluno pediu para mudar a rotina de treinos: ${routine.instruction}`,
          'O protocolo é refeito com a rotina nova (dias, tempo e modalidades).',
        ),
        (tx) =>
          this.commands.changeRoutine(
            tx,
            userId,
            action,
            {
              addModality,
              removeModalities: routine.removeModalities ?? [],
              instruction: routine.instruction,
            },
            today,
          ),
      );
      if (changed.verdict !== 'EXECUTE') return this.notExecuted(changed, intentLabel);
      return { status: 'EXECUTED', reply: decided.reply, intent: intentLabel };
    }

    // Atividade avulsa ou recusa: a resposta do treinador é a conversa.
    return { status: 'ANSWERED', reply: decided.reply, intent: intentLabel };
  }

  /** Volta para a semana um treino que tinha ficado de fora, no dia pedido (troca com o do dia). */
  private async restoreSession(
    userId: string,
    session: WeekSession,
    target: string,
    week: readonly WeekSession[],
    today: string,
    intentLabel: string,
  ): Promise<HandleResult> {
    const occupant = week.find((s) => s.date === target);
    const action = {
      type: 'RESCHEDULE_WEEK' as const,
      weekStart: mondayOf(today),
      assignments: [{ planSessionKey: session.planSessionKey, date: target, slot: session.slot }],
      dropped: occupant ? [occupant.planSessionKey] : [],
    };
    const restored = await this.executor.decideAndRun(
      userId,
      'conversation.restore_session',
      proposalOf(
        action,
        `O aluno pediu para fazer ${session.title} ${dayLabel(target, today)}.`,
        'O treino que tinha ficado de fora volta para a semana.',
      ),
      async (tx, decisionId) => {
        await tx
          .update(scheduledSessions)
          .set({ status: 'PLANNED', scheduledOn: target, changeSource: 'COACHING', decisionId })
          .where(
            and(
              eq(scheduledSessions.id, session.scheduledSessionId),
              eq(scheduledSessions.userId, userId),
            ),
          );
        if (occupant) {
          await tx
            .update(scheduledSessions)
            .set({ status: 'SKIPPED', changeSource: 'COACHING', decisionId })
            .where(
              and(
                eq(scheduledSessions.id, occupant.scheduledSessionId),
                eq(scheduledSessions.userId, userId),
              ),
            );
        }
        return { command: 'training.restore_session', result: { restored: 1 } };
      },
    );
    if (restored.verdict !== 'EXECUTE') return this.notExecuted(restored, intentLabel);
    return {
      status: 'EXECUTED',
      reply: msg.sessionRestoredMessage(
        session.title,
        dayLabel(target, today),
        occupant?.title ?? null,
      ),
      intent: intentLabel,
    };
  }

  private async shortOnTime(
    userId: string,
    intent: ClassifyOutput,
    today: string,
  ): Promise<HandleResult> {
    const minutes = intent.minutesAvailable ?? 30;
    const [session] = await this.db.runAsUser(userId, 'USER', (tx) =>
      tx
        .select({
          id: scheduledSessions.id,
          title: planSessions.title,
          minutes: planSessions.estimatedMinutes,
        })
        .from(scheduledSessions)
        .innerJoin(planSessions, eq(planSessions.id, scheduledSessions.planSessionId))
        .where(
          and(
            eq(scheduledSessions.userId, userId),
            eq(scheduledSessions.scheduledOn, today),
            eq(scheduledSessions.status, 'PLANNED'),
          ),
        )
        .orderBy(asc(scheduledSessions.createdAt))
        .limit(1),
    );
    if (!session)
      return { status: 'INFORMED', reply: msg.NO_SESSION_TODAY_MESSAGE, intent: intent.intent };
    if (shortenFactor(session.minutes, minutes) >= 0.95)
      return { status: 'INFORMED', reply: msg.ALREADY_FITS_MESSAGE, intent: intent.intent };

    // O motor de políticas limita a redução automática; pedir mais que isso viraria escalonamento
    // à toa, então a proposta já vem no máximo que a política permite.
    const limit = (await this.policies.autonomy())?.byAction.SHORTEN_SESSION?.limit ?? 0;
    const action = {
      type: 'SHORTEN_SESSION' as const,
      scheduledSessionId: session.id,
      targetMinutes: Math.max(10, minutes, Math.ceil(session.minutes * (1 - limit / 100))),
    };
    const factor = shortenFactor(session.minutes, action.targetMinutes);
    const outcome = await this.executor.decideAndRun(
      userId,
      'conversation.shorten_session',
      proposalOf(
        action,
        `O aluno só tem ${minutes} min hoje.`,
        'Sessão de hoje cabe no tempo, mantendo o essencial.',
      ),
      (tx, decisionId) => this.commands.shortenSession(tx, userId, action, factor, decisionId),
      { sessionPlannedMinutes: session.minutes },
    );
    if (outcome.verdict !== 'EXECUTE') return this.notExecuted(outcome, intent.intent);
    return {
      status: 'EXECUTED',
      reply: msg.shortenedMessage(
        session.title,
        action.targetMinutes,
        await this.links.shortUrl(userId),
        minutes,
      ),
      intent: intent.intent,
    };
  }

  private async exerciseSwap(
    userId: string,
    text: string,
    intent: ClassifyOutput,
    view: ReturnType<typeof parseStateView>,
    today: string,
    now: Date,
    sources: AgentContextSources,
    persona: PersonaKey,
  ): Promise<HandleResult> {
    const pendingRaw = await this.redis.get(this.pendingSwapKey(userId));
    const pendingSwap = pendingRaw ? (JSON.parse(pendingRaw) as PendingSwap) : null;
    // O aluno conta a troca que já fez no treino: o treinador comenta, nada é oferecido.
    if (reportsDoneSwap(text)) {
      await this.redis.del(this.pendingSwapKey(userId));
      return this.answer(userId, text, 'TRAINING', sources, persona, intent.intent);
    }
    // Escolheu ficar com o que tem ("vou optar pelo terra romeno mesmo"): a oferta sai de cena.
    if (pendingSwap && declinesSwap(text)) {
      await this.redis.del(this.pendingSwapKey(userId));
      return { status: 'INFORMED', reply: msg.SWAP_DECLINED_MESSAGE, intent: intent.intent };
    }

    // Todo o protocolo (o próximo treino primeiro), não só os treinos marcados desta semana.
    const sessions = await this.planStrength(userId, today);
    const mention = intent.exerciseMention?.trim() ?? '';
    let requested = intent.swapTarget?.trim() || null;
    let match: PlanMatch = mention ? matchPlanExercise(mention, sessions) : { kind: 'NONE' };

    // Troca já oferecida e o aluno responde com outro destino ("faço escada", "vou no hack"):
    // refaz a troca pendente com o exercício que ele quer, em vez de perguntar o nome de novo.
    if (match.kind !== 'HIT' && pendingSwap) {
      const alternative = requested ?? (mention || null);
      if (alternative) {
        requested = alternative;
        match = {
          kind: 'HIT',
          item: {
            planSessionKey: pendingSwap.planSessionKey,
            exerciseId: pendingSwap.fromExerciseId,
            name: pendingSwap.fromName,
          },
        };
      }
    }
    // Nome que não está no plano, ou pergunta da técnica que caiu aqui ("barra fixa com peso",
    // "drop-set"): a pergunta fixa sai no máximo uma vez; depois, o treinador responde ao que o
    // aluno quis dizer, sabendo o que o protocolo tem.
    const notInPlan = (): Promise<HandleResult> =>
      this.answer(userId, text, 'TRAINING', sources, persona, intent.intent, {
        situation: {
          kind: 'SWAP_NOT_IN_PLAN',
          facts: {
            mention: mention || text.slice(0, 80),
            planExercises: [...new Set(sessions.map((e) => e.name))].slice(0, 30).join('; '),
          },
          mustInclude: [],
        },
      });
    if (match.kind === 'AMBIGUOUS') {
      const names = match.options.map((o) => o.name);
      if (await this.askedBefore(userId, 'swap-which', names.join('|'))) return notInPlan();
      return { status: 'ASKED', reply: msg.swapWhichMessage(names), intent: intent.intent };
    }
    if (match.kind === 'NONE') {
      if (!asksForSwap(text) || (await this.askedBefore(userId, 'swap-not-found', 'any'))) {
        return notInPlan();
      }
      return {
        status: 'ASKED',
        reply: mention
          ? msg.swapNotInPlanMessage(mention, nextSessionOf(sessions))
          : msg.SWAP_NOT_FOUND_MESSAGE,
        intent: intent.intent,
      };
    }
    const hit = match.item;

    const target = this.catalog.getById(hit.exerciseId);
    if (!target)
      return { status: 'ASKED', reply: msg.SWAP_NOT_FOUND_MESSAGE, intent: intent.intent };
    const profile = catalogProfileOf(view);
    const lacking = fold(text);
    const constraints = {
      level: profile.level,
      location: profile.location,
      equipment: [],
      injuryTags: [...contraindicationsOf(view)],
    };
    const disliked = dislikedExerciseIds(view, this.catalog.getAll());

    // O exercício que o aluno pediu no lugar vale se for seguro para ele e mantiver a musculatura.
    let refusal: string | null = null;
    let requestedTo: CatalogExercise | null = null;
    if (requested) {
      const resolved = resolveRequestedTarget(
        requested,
        target,
        this.catalog.getAll(),
        constraints,
        disliked,
      );
      if (resolved.kind === 'OK') requestedTo = resolved.exercise;
      else refusal = msg.swapRequestedRefusedMessage(requested, resolved.kind, target.name);
    }

    const candidates = rankEquivalents(target, constraints, this.catalog.getAll(), {
      disliked,
      liked: exercisePreference(view, 'LIKES'),
    })
      // "não tenho barra": tira o que usa o equipamento citado.
      .filter(
        (c) =>
          !(
            intent.swapReason === 'EQUIPMENT' && c.equipment.some((e) => lacking.includes(fold(e)))
          ),
      )
      .slice(0, 8);

    const reason = intent.swapReason ?? pendingSwap?.reason ?? 'OTHER';
    if (!requestedTo && candidates.length === 0) {
      // Sem equivalente seguro no catálogo: caso obrigatório na Fila do Profissional, onde a
      // equipe escolhe um exercício ou adiciona um novo ao catálogo e libera a troca.
      await this.openCase(
        userId,
        'PROTOCOL_REVIEW',
        'TRAINING',
        `Sem equivalente seguro no catálogo para ${target.name} (${reason}). Escolha um exercício ou adicione um novo ao catálogo.`,
        'HIGH',
        {
          source: 'SWAP_GAP',
          planSessionKey: hit.planSessionKey,
          fromExerciseId: target.id,
          reason,
        },
        true,
      );
      return { status: 'ESCALATED', reply: msg.SWAP_NO_EQUIVALENT_MESSAGE, intent: intent.intent };
    }
    let to: CatalogExercise | null = requestedTo;
    let why = requestedTo
      ? requestedTo.pattern === 'CARDIO'
        ? `Você pediu ${requestedTo.name}, e ele mantém o estímulo de cardio.`
        : `Você pediu ${requestedTo.name}, e ele mantém o trabalho de ${requestedTo.muscleGroups[0] ?? 'a mesma musculatura'}.`
      : '';
    if (!to) {
      const chosen = await this.runner.run(
        substituteTask,
        {
          fromExerciseId: target.id,
          fromName: target.name,
          reason,
          candidates: candidates.map((c) => ({ id: c.id, name: c.name, equipment: c.equipment })),
        },
        { userId, sources: this.sources(userId, now) },
      );
      to = this.catalog.getById(chosen.output.toExerciseId) ?? null;
      why = chosen.output.why;
    }
    if (!to) return { status: 'ASKED', reply: msg.SWAP_NOT_FOUND_MESSAGE, intent: intent.intent };

    const pending: PendingSwap = {
      planSessionKey: hit.planSessionKey,
      fromExerciseId: target.id,
      fromName: target.name,
      toExerciseId: to.id,
      toName: to.name,
      reason,
      why,
      ...(requestedTo ? { requestedByStudent: true } : {}),
    };
    // O aluno já disse o alcance ("só hoje", "no protocolo")? Senão pergunta, como sempre.
    const stated = swapScopeOf(text);
    if (stated) {
      await this.redis.del(this.pendingSwapKey(userId));
      const applied = await this.applySwap(userId, pending, stated, intent.intent, today);
      return refusal && applied.reply
        ? { ...applied, reply: `${refusal} ${applied.reply}` }
        : applied;
    }
    await this.redis.set(
      this.pendingSwapKey(userId),
      JSON.stringify(pending),
      'EX',
      PENDING_SWAP_TTL_SECONDS,
    );
    // A mesma oferta não sai de novo: o treinador responde ao que o aluno disse sobre ela.
    if (await this.askedBefore(userId, 'swap-offer', `${target.id}>${to.id}`)) {
      return this.pendingSwapAnswer(userId, text, pending, sources, persona, intent.intent);
    }
    const question = msg.swapScopeQuestion(target.name, to.name);
    return {
      status: 'ASKED',
      reply: refusal ? `${refusal} ${question}` : question,
      intent: intent.intent,
    };
  }

  private pendingSwapKey(userId: string): string {
    return this.keys.forUser(userId, 'conversation', 'swap-pending');
  }

  /**
   * A mensagem responde à pergunta de alcance? Então aplica. Recusa ou "vou manter" encerra a
   * oferta. Pergunta sobre a oferta ("qual das duas?") vai ao treinador, com a oferta como
   * contexto. O resto segue o fluxo normal.
   */
  private async swapScopeAnswer(
    userId: string,
    text: string,
    today: string,
    sources: AgentContextSources,
    persona: PersonaKey,
  ): Promise<HandleResult | null> {
    const raw = await this.redis.get(this.pendingSwapKey(userId));
    if (!raw) return null;
    const pending = JSON.parse(raw) as PendingSwap;
    // Só resposta curta confirma: mensagem longa é outro assunto, mesmo citando "protocolo".
    if (!isShortAnswer(text)) return null;
    if (declinesSwap(text)) {
      await this.redis.del(this.pendingSwapKey(userId));
      return { status: 'INFORMED', reply: msg.SWAP_DECLINED_MESSAGE, intent: 'EXERCISE_SWAP' };
    }
    const scope = swapScopeOf(text, true);
    if (!scope) {
      if (!text.includes('?')) return null;
      return this.pendingSwapAnswer(userId, text, pending, sources, persona, 'EXERCISE_SWAP');
    }
    await this.redis.del(this.pendingSwapKey(userId));
    return this.applySwap(userId, pending, scope, 'EXERCISE_SWAP', today);
  }

  /** O treinador responde ao que o aluno disse sobre a troca oferecida, sem repetir a oferta. */
  private pendingSwapAnswer(
    userId: string,
    text: string,
    pending: PendingSwap,
    sources: AgentContextSources,
    persona: PersonaKey,
    intentLabel: string,
  ): Promise<HandleResult> {
    return this.answer(userId, text, 'TRAINING', sources, persona, intentLabel, {
      situation: {
        kind: 'PENDING_SWAP',
        facts: { from: pending.fromName, to: pending.toName, why: pending.why.slice(0, 200) },
        mustInclude: [],
      },
    });
  }

  /**
   * Troca só de hoje (pouco tempo, aparelho cheio ou em manutenção): nada muda no protocolo, o
   * aluno só é orientado a fazer a troca na sessão. Troca no protocolo: passa pela Fila do
   * Profissional (revisão opcional liberada em minutos; obrigatória para PAR-Q de risco) e o
   * protocolo atualizado vai ao aluno quando a troca é liberada.
   */
  private async applySwap(
    userId: string,
    pending: PendingSwap,
    scope: SwapScope,
    intent: string,
    today: string,
  ): Promise<HandleResult> {
    if (scope === 'NEXT_SESSION') {
      return {
        status: 'INFORMED',
        reply: msg.swapTodayMessage(pending.fromName, pending.toName, pending.why),
        intent,
      };
    }
    const action = {
      type: 'SUBSTITUTE_EXERCISE' as const,
      planSessionKey: pending.planSessionKey,
      fromExerciseId: pending.fromExerciseId,
      toExerciseId: pending.toExerciseId,
      reason: pending.reason,
      scope: 'PLAN' as const,
    };
    const outcome = await this.executor.decideAndRun(
      userId,
      'strength.choose_substitute',
      proposalOf(
        action,
        pending.requestedByStudent
          ? `${pending.why} O aluno pediu esse exercício no lugar de ${pending.fromName}.`
          : pending.why,
        'O aluno executa a sessão sem o exercício que não pode fazer.',
      ),
      (tx, decisionId) => this.commands.substituteExercise(tx, userId, action, decisionId, today),
    );
    if (outcome.verdict === 'EXECUTE') {
      return {
        status: 'EXECUTED',
        reply: msg.swappedMessage(pending.fromName, pending.toName, 'PLAN', pending.why),
        intent,
      };
    }
    if (outcome.verdict === 'BLOCK') return this.notExecuted(outcome, intent);
    return {
      status: 'ESCALATED',
      reply:
        outcome.verdict === 'ASK'
          ? msg.swapQueuedMessage(pending.fromName, pending.toName)
          : msg.swapPendingReviewMessage(pending.fromName, pending.toName),
      intent,
    };
  }

  /**
   * O aluno pediu, com clareza, para corrigir ou atualizar um dado dele (série do treino,
   * check-in, peso, gosto, cadastro): o agente aponta o registro, o código confere e grava. O que
   * o chat não altera (objetivo, agenda-base, saúde) vai para a equipe.
   */
  private async recordUpdate(
    userId: string,
    text: string,
    now: Date,
    intent: string,
  ): Promise<HandleResult> {
    const result = await this.records.handle(userId, text, now);
    if (result.unsupported) {
      await this.openCase(
        userId,
        'NO_APPLICABLE_POLICY',
        'GENERAL',
        `O aluno pediu pelo WhatsApp uma atualização de cadastro que o chat não altera: ${result.unsupported}.`,
        'NORMAL',
      );
    }
    return {
      status: result.unsupported && result.status !== 'EXECUTED' ? 'ESCALATED' : result.status,
      reply: result.reply,
      intent,
    };
  }

  /**
   * Sugestão de refeição dentro do planejamento: o aluno pede uma opção que o cardápio não
   * trouxe. O agente escolhe alimentos da lista permitida; o código ajusta as porções à meta da
   * refeição, calcula os nutrientes e o custo. É só orientação: o plano não muda.
   */
  private async mealSuggestion(
    userId: string,
    text: string,
    intent: ClassifyOutput,
    view: ReturnType<typeof parseStateView>,
    now: Date,
    timezone: string | null,
  ): Promise<HandleResult> {
    const coached = await this.mealCoach.handle({
      userId,
      text,
      slot: intent.mealSlot ?? null,
      avoid: intent.mealAvoid ?? null,
      pantry: intent.mealAvailable ?? null,
      dietaryRestrictions: view.dietaryRestrictions,
      timezone,
      now,
    });
    // A orientação passa pelas mesmas travas de segurança das respostas de dúvida.
    const flags = await this.guardrails.evaluate('', coached.reply);
    if (flags.length > 0) {
      await this.openCase(
        userId,
        'NO_APPLICABLE_POLICY',
        'NUTRITION',
        `Orientação de refeição retida por regra de segurança (${flags.map((f) => f.label).join(', ')}).`,
        'NORMAL',
      );
      return { status: 'ESCALATED', reply: msg.ESCALATED_MESSAGE, intent: intent.intent };
    }
    return { status: coached.status, reply: coached.reply, intent: intent.intent };
  }

  private async answer(
    userId: string,
    text: string,
    topic: AnswerTopic,
    sources: AgentContextSources,
    persona: PersonaKey,
    intentLabel: string,
    options: { fallback?: string; situation?: Situation } = {},
  ): Promise<HandleResult> {
    const intent = { intent: intentLabel };
    const caseDomain =
      topic === 'NUTRITION'
        ? 'NUTRITION'
        : topic === 'HEALTH' || topic === 'GENERAL'
          ? 'GENERAL'
          : 'TRAINING';
    const task = topic === 'GENERAL' ? answerTask : specialistAnswerTasks[topic];
    // Guardrail L1 de entrada: pergunta que cai numa regra dos profissionais nem chega ao modelo.
    const inputFlags = await this.guardrails.evaluate(text, '');
    // Evidência dos artigos curados (RAG) para dúvida de treino, de nutrição e também de motivação
    // e constância (hábitos, retomada de rotina). Pergunta retida pelos guardrails nem chega a
    // gastar a busca, e conversa sem assunto (cumprimento) não passa por aqui.
    // Em motivação a mensagem é coloquial ("parei de treinar, tô sem vontade") e não usa as palavras
    // dos artigos de hábitos: um contexto fixo de assunto, só no vetor, traz a evidência certa.
    const evidence =
      inputFlags.length > 0
        ? []
        : ((await this.retrieval?.evidenceFor(
            text,
            topic === 'MOTIVATION' ? { hint: 'MOTIVATION' } : {},
          )) ?? []);
    const run = inputFlags.length
      ? null
      : await this.runner
          .run(
            task,
            {
              message: text,
              topic,
              ...(evidence.length > 0 ? { evidence } : {}),
              ...(options.situation ? { situation: options.situation } : {}),
            },
            { userId, sources, persona },
          )
          .catch((err: unknown) => {
            this.logger.warn({ userId, err, topic }, 'especialista sem resposta');
            return null;
          });
    const outputFlags = run ? await this.guardrails.evaluate('', run.output.reply) : [];
    if (!run || outputFlags.length > 0) {
      await this.openCase(
        userId,
        'NO_APPLICABLE_POLICY',
        caseDomain,
        heldReplySummary([...inputFlags, ...outputFlags].map((f) => f.label)),
        'NORMAL',
      );
      return {
        status: 'ESCALATED',
        reply: options.fallback ?? msg.ESCALATED_MESSAGE,
        intent: intent.intent,
      };
    }
    // Na situação identificada, o caso (se houver) já foi aberto por quem identificou.
    if (run.output.needsProfessional && !options.situation) {
      await this.openCase(
        userId,
        'NO_APPLICABLE_POLICY',
        caseDomain,
        'Pergunta que exige profissional (medicamento, diagnóstico ou condição clínica).',
        'NORMAL',
      );
      return { status: 'ESCALATED', reply: run.output.reply, intent: intent.intent };
    }
    return { status: 'ANSWERED', reply: run.output.reply, intent: intent.intent };
  }

  /** Tema proibido e FAQ: regras determinísticas que os profissionais publicam no painel. */
  private async governance(userId: string, text: string): Promise<HandleResult | null> {
    try {
      const hit = await this.forbiddenTopics.evaluate(text);
      if (hit) {
        // O assunto se encerra aqui: nada é prometido ao aluno e nada vai para a fila da equipe.
        this.logger.info(
          { userId, topic: hit.label, event: 'forbidden_topic_redirected' },
          'tema fora do atendimento: aluno redirecionado ao foco da MOVIVO',
        );
        return {
          status: 'INFORMED',
          reply: msg.FORBIDDEN_TOPIC_MESSAGE,
          intent: 'FORBIDDEN_TOPIC',
        };
      }
    } catch (err: unknown) {
      if (!(err instanceof ForbiddenTopicsUnavailableError)) throw err;
      // Sem a lista de temas não dá para garantir o limite: resposta segura, sem gerar nada.
      return { status: 'ESCALATED', reply: msg.FALLBACK_MESSAGE };
    }
    const faq = await this.faq.match(text);
    return faq ? { status: 'ANSWERED', reply: faq.answer, intent: 'FAQ' } : null;
  }

  // --- Apoio ------------------------------------------------------------------------------

  private sources(userId: string, now: Date): AgentContextSources {
    return {
      methodology: (domains) => this.methodology.render(domains),
      state: (slices) => this.state.read(userId, slices, now),
    };
  }

  /** Mensagem de prova vai para o módulo de provas; `null` quando ele não a tratou. */
  private async raceRoute(
    userId: string,
    text: string,
    kind: RaceInboundEvent['kind'],
    persona: PersonaKey,
    now: Date,
  ): Promise<HandleResult | null> {
    if (!this.bus) return null;
    const result = await this.bus.request<RaceInboundEvent, RaceInboundResult>(RACE_INBOUND_EVENT, {
      userId,
      text,
      kind,
      persona,
      now: now.toISOString(),
    });
    if (!result?.handled || !result.reply) return null;
    return { status: result.status, reply: result.reply, intent: result.intent };
  }

  /** Regras sempre; o detector de texto só acrescenta (e a falha dele nunca derruba o fluxo). */
  private async detectSignals(
    userId: string,
    text: string,
    sources: AgentContextSources,
    allergens: readonly string[] = [],
  ): Promise<{ kind: SafetySignalKind; evidence: string; source: 'RULE' | 'DETECTOR' }[]> {
    const found = new Map<
      SafetySignalKind,
      { kind: SafetySignalKind; evidence: string; source: 'RULE' | 'DETECTOR' }
    >();
    for (const s of textSignals(text, { allergens })) found.set(s.kind, { ...s, source: 'RULE' });
    try {
      const run = await this.runner.run(riskTask, { message: text }, { userId, sources });
      for (const s of run.output.signals) {
        if (found.has(s.kind)) continue;
        // Emergência só com o sintoma escrito: o detector sugere, a regra confirma. Pressão
        // alta só com os valores na mensagem (a regra já leu).
        if (EMERGENCY_KINDS.has(s.kind) && !emergencySymptomConfirmed(s.kind, text)) {
          this.logger.info(
            { userId, kind: s.kind, event: 'risk_detector_unconfirmed' },
            'sinal de emergência do detector descartado: sintoma não escrito na mensagem',
          );
          continue;
        }
        if (s.kind === 'HIGH_BLOOD_PRESSURE') continue;
        found.set(s.kind, { ...s, source: 'DETECTOR' });
      }
    } catch (err: unknown) {
      this.logger.warn(
        { userId, err, event: 'risk_detector_failed' },
        'detector de risco indisponível; seguem as regras',
      );
    }
    return [...found.values()];
  }

  private async raiseSignals(
    userId: string,
    signals: { kind: SafetySignalKind; evidence: string; source: 'RULE' | 'DETECTOR' }[],
  ): Promise<SafetySignal[]> {
    const params = await this.policies.sentinel();
    const built = signals.map((s) => signalOf(s.kind, s.evidence, params));
    for (const source of ['RULE', 'DETECTOR'] as const) {
      const subset = signals
        .map((s, i) => ({ s, signal: built[i] as SafetySignal }))
        .filter((x) => x.s.source === source);
      if (subset.length === 0) continue;
      try {
        await this.safety.raise(
          userId,
          subset.map((x) => x.signal),
          source,
        );
      } catch (err: unknown) {
        // Falhar ao GRAVAR o alerta nunca pode calar a orientação ao aluno (achado 2026-11-26:
        // a reação alérgica ficou sem resposta porque o banco recusou o tipo novo de sinal).
        this.logger.error(
          {
            userId,
            err,
            kinds: subset.map((x) => x.signal.kind),
            event: 'safety_signal_not_persisted',
          },
          'sinal de segurança não gravado; a resposta segue',
        );
      }
    }
    return built;
  }

  /** A ação não saiu sozinha: o especialista explica (com o motivo); o fixo é reserva. */
  private notExecuted(outcome: DecisionOutcome, intent: string): HandleResult {
    if (outcome.verdict === 'BLOCK') {
      return {
        status: 'ESCALATED',
        reply: msg.EMERGENCY_MESSAGE,
        intent,
        situation: {
          topic: 'HEALTH',
          situation: { kind: 'EMERGENCY', facts: { blocked: true }, mustInclude: ['192'] },
        },
      };
    }
    return {
      status: 'ESCALATED',
      reply: msg.ESCALATED_MESSAGE,
      intent,
      situation: {
        topic: 'GENERAL',
        situation: {
          kind: 'NEEDS_TEAM',
          facts: { request: intent, reason: outcome.reasons.join(' ').slice(0, 300) },
          mustInclude: [],
        },
      },
    };
  }

  private async openCase(
    userId: string,
    kind: 'STUDENT_REVIEW_REQUEST' | 'NO_APPLICABLE_POLICY' | 'PROTOCOL_REVIEW',
    domain: 'TRAINING' | 'NUTRITION' | 'GENERAL',
    summary: string,
    priority: 'NORMAL' | 'HIGH',
    subject: Record<string, string> = { source: 'WHATSAPP' },
    mandatoryReview = false,
  ): Promise<void> {
    await this.db.runAsSystem((tx) =>
      this.pipeline.openCase(tx, {
        userId,
        kind,
        domain,
        summary,
        subject,
        priority,
        mandatoryReview,
      }),
    );
    await this.outbox.flushSoon();
  }

  private async titlesOf(userId: string, keys: string[]): Promise<Map<string, string>> {
    if (keys.length === 0) return new Map();
    const rows = await this.db.runAsUser(userId, 'USER', (tx) =>
      tx
        .selectDistinct({ key: planSessions.key, title: planSessions.title })
        .from(planSessions)
        .where(and(eq(planSessions.userId, userId), inArray(planSessions.key, keys))),
    );
    return new Map(rows.map((r) => [r.key, r.title]));
  }

  /** Exercícios de força das próximas ocorrências planejadas (semana corrente em diante). */
  /**
   * Os exercícios de força de TODO o protocolo ativo, na ordem dos próximos treinos (achado da
   * bateria 2: "Não encontrei afundo" para um exercício do treino de sábado, porque a busca olhava
   * só os treinos marcados).
   */
  private async planStrength(userId: string, today: string): Promise<PlanExercise[]> {
    const { sessions, upcoming } = await this.db.runAsUser(userId, 'USER', async (tx) => {
      const sessions = await tx
        .select({ key: planSessions.key, title: planSessions.title, content: planSessions.content })
        .from(planSessions)
        .innerJoin(trainingPlans, eq(trainingPlans.id, planSessions.planId))
        .where(and(eq(trainingPlans.userId, userId), eq(trainingPlans.status, 'ACTIVE')));
      const upcoming = await tx
        .select({ key: planSessions.key, on: scheduledSessions.scheduledOn })
        .from(scheduledSessions)
        .innerJoin(planSessions, eq(planSessions.id, scheduledSessions.planSessionId))
        .where(
          and(
            eq(scheduledSessions.userId, userId),
            eq(scheduledSessions.status, 'PLANNED'),
            gte(scheduledSessions.scheduledOn, today),
          ),
        )
        .orderBy(asc(scheduledSessions.scheduledOn));
      return { sessions, upcoming };
    });
    const nextOn = new Map<string, string>();
    for (const row of upcoming) if (!nextOn.has(row.key)) nextOn.set(row.key, String(row.on));
    const ordered = [...sessions].sort((a, b) =>
      (nextOn.get(a.key) ?? '9999').localeCompare(nextOn.get(b.key) ?? '9999'),
    );
    return ordered.flatMap((row) =>
      row.content.modality === 'STRENGTH'
        ? row.content.exercises.map((e): PlanExercise => ({
            planSessionKey: row.key,
            exerciseId: e.exerciseId,
            name: e.name,
            sessionTitle: row.title,
          }))
        : [],
    );
  }
}

/** Resumo do caso de resposta retida; sem regras nomeadas, sem parênteses vazios. */
function heldReplySummary(labels: readonly string[]): string {
  const named = labels.filter((label) => label.trim().length > 0);
  return named.length > 0
    ? `Resposta retida por regra de segurança dos profissionais (${named.join(', ')}).`
    : 'Resposta retida por regra de segurança dos profissionais.';
}
