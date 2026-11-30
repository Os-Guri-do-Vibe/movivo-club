/**
 * Travas determinísticas do roteamento da conversa (sem modelo): o que a classificação não pode
 * decidir sozinha. Achados do teste com as conversas reais do beta (2026-11-25):
 * - "Perfeito, combinado", "vou receber outro desse?" e "pena que o teste acabou" viravam
 *   pedido de revisão humana e congelavam o plano do aluno;
 * - "minha vó faleceu" virou pergunta de agenda;
 * - qualquer sinal de segurança devolvia a frase fixa de dor, até para sofrimento emocional.
 */
import type { SafetySignalKind } from '@movivo/shared';

import { fold } from '../planning/tasks/common';

/**
 * O aluno pediu, com todas as letras, uma pessoa (profissional, humano, equipe) ou contestou uma
 * decisão. Só isso abre revisão humana (LGPD art. 20); o resto vai para o especialista.
 */
export function isExplicitHumanRequest(text: string): boolean {
  const t = fold(text);
  return [
    /\b(falar|conversar|fala|falo|contato) com (um|uma|o|a|algum|alguma|alguem)? ?(profissional|humano|pessoa|personal|treinador|nutricionista|nutri|equipe|atendente|responsavel|especialista de verdade|leo)\b/,
    /\brevis(ao|ar|e) (humana|por (um|uma) (pessoa|profissional|humano))\b/,
    /\b(quero|preciso|gostaria|pode|poderia)\b[^.?!]{0,30}\b(profissional|personal|treinador|nutricionista|humano|pessoa|equipe)\b[^.?!]{0,25}\b(revis|avali|olh|analis|ver)/,
    /\b(pedir|pede|peca|pedi)\b[^.?!]{0,20}\b(profissional|personal|treinador|nutricionista|equipe|leo)\b[^.?!]{0,25}\b(revis|avali|olh|analis|ver)/,
    /\bnao quero (falar com )?(robo|ia|bot|maquina|inteligencia artificial)\b/,
    /\b(contesto|contestar|discordo da decisao|quero contestar)\b/,
  ].some((pattern) => pattern.test(t));
}

/**
 * Acontecimento de vida difícil: luto, doença ou internação de alguém próximo, término,
 * demissão. Vem antes de qualquer fluxo de agenda: primeiro acolher.
 */
export function isLifeEvent(text: string): boolean {
  const t = fold(text);
  return [
    /\b(faleceu|falecimento|falecida|falecido|morreu|velorio|enterro|sepultamento|estou de luto|to de luto|em luto)\b/,
    /\bperdi (o |a )?(meu|minha) (pai|mae|avo|irma|irmao|filho|filha|marido|esposa|namorad[oa]|amig[oa]|tio|tia|primo|prima|cachorro|cachorra|gato|gata|bebe)\b/,
    /\b(meu|minha) (pai|mae|avo|irma|irmao|filho|filha|marido|esposa|namorad[oa]|tio|tia)\b[^.?!]{0,30}\b(internad[oa]|hospitalizad[oa]|na uti|no hospital|com cancer|doente)\b/,
    /\b(terminei|terminou|acabou) (o |meu )?(namoro|casamento|relacionamento)\b|\bme separei\b|\bfui demitid[oa]\b/,
  ].some((pattern) => pattern.test(t));
}

/** A mensagem pede o link do treino (para juntar à resposta do especialista). */
export function asksForLink(text: string): boolean {
  return /\b(link|check ?in|checkin)\b/.test(fold(text));
}

/** Emergência clínica: mensagem fixa de pronto atendimento (uma vez; depois o especialista). */
export const EMERGENCY_KINDS: ReadonlySet<SafetySignalKind> = new Set([
  'CHEST_PAIN',
  'FAINTING_OR_DIZZINESS',
  'SHORTNESS_OF_BREATH',
  'ALLERGIC_REACTION',
]);

/** Dor e lesão: quem responde é o especialista de recuperação, nunca uma frase fixa. */
export const PAIN_KINDS: ReadonlySet<SafetySignalKind> = new Set([
  'SEVERE_PAIN',
  'PERSISTENT_PAIN',
  'NEW_INJURY',
]);

/** Assuntos clínicos que pedem o especialista de saúde (acolhe e orienta avaliação). */
export const CLINICAL_KINDS: ReadonlySet<SafetySignalKind> = new Set([
  'PREGNANCY',
  'RECENT_SURGERY',
  'MEDICATION_CHANGE',
  'EATING_DISORDER_SIGNS',
  'RAPID_WEIGHT_CHANGE',
]);

/**
 * Duração que o aluno escreveu ("durou 45 minutos", "1 hora e 20", "1h20", "uma hora", "1:15").
 * `null` sem duração plausível de treino (5 a 300 minutos).
 */
export function minutesOf(text: string): number | null {
  const t = fold(text)
    .replace(/\buma\b/g, '1')
    .replace(/\bmeia\b/g, '30');
  const hm = /\b(\d{1,2})\s*(?:h|hora|horas)\s*(?:e\s*)?(\d{1,2})?\s*(?:min|minutos?)?\b/.exec(t);
  const colon = /\b(\d{1,2}):(\d{2})\b/.exec(t);
  const onlyMin = /\b(\d{1,3})\s*(?:min|minutos?)\b/.exec(t);
  let minutes: number | null = null;
  if (hm) minutes = Number(hm[1]) * 60 + (hm[2] ? Number(hm[2]) : 0);
  else if (colon) minutes = Number(colon[1]) * 60 + Number(colon[2]);
  else if (onlyMin) minutes = Number(onlyMin[1]);
  if (minutes === null || minutes < 5 || minutes > 300) return null;
  return minutes;
}

/** O aluno fala de um treino que ficou aberto ("esqueci de finalizar", "não fechei o treino"). */
export function mentionsUnfinishedWorkout(text: string): boolean {
  return /\b(esqueci|esqueceu|nao)\b[^.?!]{0,25}\b(finaliz|fechar|fechei|encerr|terminar o check|parar a contagem|apertar o botao)|\bficou aberto\b/.test(
    fold(text),
  );
}

/**
 * O aluno diz que não fez o treino de hoje ("hoje não consegui realizar o treino", "pulei"). Com o
 * treino aberto, ele é encerrado como não feito em vez de perguntar a duração de novo (achado da
 * bateria 2: Gisele recebeu "quanto tempo durou?" depois de dizer que não treinou).
 */
export function saysWorkoutNotDone(text: string): boolean {
  return /\b((nao|n) (consegui|deu|fiz|fui|treinei|realizei|terminei|rolou)|pulei|faltei|desisti)\b/.test(
    fold(text),
  );
}
