/**
 * Troca de exercício pelo WhatsApp: qual exercício do plano o aluno citou e qual ele pediu no
 * lugar (determinístico; o modelo só extrai as palavras do aluno).
 *
 * Achados do teste com as conversas do beta (2026-11-25):
 * - o nome exigia TODAS as palavras citadas dentro do nome do exercício ("leg 45" não achava
 *   "Leg Press 45º"; uma palavra a mais derrubava o resto) e, sem acerto, a mesma pergunta se
 *   repetia sem dizer o que o treino tem;
 * - o exercício que o aluno pedia no lugar ("troca a mesa flexora por stiff") nunca entrava
 *   na escolha: o agente via só a lista de equivalentes e escolhia outro.
 */
import { catalogSearchTerms, searchCatalog } from '../catalog/exercises/exercise-catalog-search';
import type { CatalogExercise } from '../catalog/exercises/exercise-catalog';
import { isViable, type SubstitutionConstraints } from '../catalog/exercises/exercise-substitution';
import { normalizeForMatch } from '../../core/attendance-rules/text-normalize';

export interface PlanExercise {
  planSessionKey: string;
  exerciseId: string;
  name: string;
  /** Título da sessão (para listar ao aluno o que o treino tem). */
  sessionTitle?: string;
}

export type PlanMatch =
  | { kind: 'HIT'; item: PlanExercise }
  | { kind: 'AMBIGUOUS'; options: PlanExercise[] }
  | { kind: 'NONE' };

/**
 * Apelidos de academia que o catálogo não usa no nome (vistos nas conversas do beta). A busca
 * procura o apelido E o nome do catálogo.
 */
const ALIASES: ReadonlyArray<[RegExp, string]> = [
  [/\bstiff\b/, 'terra pernas estendidas'],
  [/\brdl\b/, 'terra romeno'],
  [/\bfrances\b/, 'extensao triceps acima cabeca'],
  [/\btriceps testa\b/, 'extensao triceps barra'],
  [/\bpeck ?deck\b/, 'voador'],
  [/\bescada\b/, 'simulador escadas'],
  [/\bbike\b|\bbicicleta\b/, 'air bike'],
  [/\bremo\b/, 'maquina remo'],
  [/\barticulado\b/, 'agachamento hack maquina'],
];

/** O texto do aluno com os apelidos traduzidos para o vocabulário do catálogo. */
export function withAliases(text: string): string {
  const folded = normalizeForMatch(text);
  const extra = ALIASES.filter(([re]) => re.test(folded)).map(([, name]) => name);
  return extra.length > 0 ? `${text} ${extra.join(' ')}` : text;
}

/** Termos que não distinguem um exercício de outro. */
const GENERIC = new Set(['exercicio', 'exercicios', 'treino', 'maquina', 'aparelho']);

function termsOf(text: string): string[] {
  return catalogSearchTerms(text).filter((t) => t.length >= 2 && !GENERIC.has(t));
}

function wordsOf(text: string): string[] {
  return normalizeForMatch(text).split(' ').filter(Boolean);
}

/** Uma palavra do aluno casa com uma do nome: igual, prefixo (3+ letras) ou plural. */
function termHits(term: string, word: string): boolean {
  if (term === word) return true;
  if (term.length >= 3 && (word.startsWith(term) || term.startsWith(word)) && word.length >= 3)
    return true;
  return term.replace(/s$/, '') === word.replace(/s$/, '');
}

function scoreOf(terms: readonly string[], name: string): number {
  const words = wordsOf(name);
  return terms.filter((term) => words.some((word) => termHits(term, word))).length;
}

/**
 * Palavras que só qualificam o exercício (posição, lado, equipamento). Sozinhas não identificam
 * nada (achado da bateria 2: "flexão lateral" virou Elevação Lateral, "flexora em pé" virou Coice
 * no Cabo em Pé e "cadeira flexora unilateral" virou Cadeira Abdutora "a pedido" da aluna).
 */
const MODIFIERS = new Set([
  'lateral',
  'unilateral',
  'bilateral',
  'alternado',
  'alternada',
  'pe',
  'sentado',
  'sentada',
  'deitado',
  'deitada',
  'inclinado',
  'inclinada',
  'declinado',
  'declinada',
  'reto',
  'reta',
  'frontal',
  'curvado',
  'curvada',
  'supinado',
  'supinada',
  'pronado',
  'pronada',
  'aberto',
  'aberta',
  'fechado',
  'fechada',
  'barra',
  'halter',
  'halteres',
  'cabo',
  'polia',
  'smith',
  'livre',
  'cadeira',
  'mesa',
  'banco',
  'corda',
  'elastico',
  'peso',
  'corporal',
]);

/** Termos que de fato dizem qual é o exercício (o que sobra tirando os modificadores). */
function headTermsOf(terms: readonly string[]): string[] {
  return terms.filter((term) => !MODIFIERS.has(term));
}

/**
 * O nome casa com o que o aluno disse: se ele usou uma palavra que identifica o exercício
 * ("flexora", "supino"), ela precisa estar no nome; modificador sozinho não basta.
 */
function headMatches(terms: readonly string[], name: string): boolean {
  const heads = headTermsOf(terms);
  if (heads.length === 0) return true;
  return scoreOf(heads, name) > 0;
}

/**
 * O exercício do plano que o aluno citou. Acerto = a maior parte das palavras dele casa com o
 * nome e nenhum outro exercício empata; empate entre nomes diferentes = pergunta qual.
 */
export function matchPlanExercise(mention: string, exercises: readonly PlanExercise[]): PlanMatch {
  const terms = termsOf(withAliases(mention));
  if (terms.length === 0) return { kind: 'NONE' };
  const unique = new Map<string, PlanExercise>();
  for (const item of exercises) if (!unique.has(item.exerciseId)) unique.set(item.exerciseId, item);
  const scored = [...unique.values()]
    .map((item) => ({ item, score: scoreOf(terms, item.name) }))
    .filter((s) => s.score > 0 && headMatches(terms, s.item.name))
    .sort((a, b) => b.score - a.score);
  const best = scored[0];
  if (!best) return { kind: 'NONE' };
  const needed = terms.length <= 2 ? 1 : Math.ceil(terms.length / 2);
  if (best.score < needed) return { kind: 'NONE' };
  const tied = scored.filter((s) => s.score === best.score);
  if (tied.length === 1) return { kind: 'HIT', item: best.item };
  return { kind: 'AMBIGUOUS', options: tied.slice(0, 3).map((s) => s.item) };
}

export type RequestedTarget =
  | { kind: 'OK'; exercise: CatalogExercise }
  /** Contraindicado para o aluno, fora do nível ou do local de treino. */
  | { kind: 'UNSAFE'; exercise: CatalogExercise }
  /** Trabalha outra musculatura: não mantém o estímulo do exercício que sai. */
  | { kind: 'DIFFERENT_MUSCLE'; exercise: CatalogExercise }
  | { kind: 'NOT_FOUND' };

/**
 * O exercício que o aluno pediu no lugar. Vale se existe no catálogo, é seguro para ele (o
 * mesmo `isViable` da oferta de equivalentes) e treina ao menos um grupo muscular do que sai.
 * O padrão de movimento pode mudar: "stiff no lugar da mesa flexora" é pedido legítimo.
 */
export function resolveRequestedTarget(
  requested: string,
  from: CatalogExercise,
  catalog: readonly CatalogExercise[],
  constraints: SubstitutionConstraints,
  disliked: ReadonlySet<string> = new Set(),
): RequestedTarget {
  const query = withAliases(requested);
  const terms = termsOf(query);
  const found = searchCatalog(catalog, query, 8).filter(
    (e) => e.id !== from.id && scoreOf(terms, e.name) > 0 && headMatches(terms, e.name),
  );
  if (found.length === 0) return { kind: 'NOT_FOUND' };
  const sharesMuscle = (e: CatalogExercise) =>
    from.pattern === 'CARDIO'
      ? e.pattern === 'CARDIO'
      : e.muscleGroups.some((group) => from.muscleGroups.includes(group));
  const safe = found.filter((e) => isViable(e, constraints) && !disliked.has(e.id));
  const good = safe.find(sharesMuscle);
  if (good) return { kind: 'OK', exercise: good };
  const first = found[0] as CatalogExercise;
  if (safe.length === 0) return { kind: 'UNSAFE', exercise: first };
  return { kind: 'DIFFERENT_MUSCLE', exercise: safe[0] as CatalogExercise };
}

/**
 * Só uma resposta curta confirma a troca pendente. Mensagem longa é outro assunto, mesmo que
 * cite "protocolo" (achado: "…junto com o protocolo, quais foram as cargas…" gravou a troca).
 */
export const MAX_SCOPE_ANSWER_WORDS = 8;

export function isShortAnswer(text: string): boolean {
  return wordsOf(text).length <= MAX_SCOPE_ANSWER_WORDS;
}
