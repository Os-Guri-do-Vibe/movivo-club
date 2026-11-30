import { agentProfileKeySchema } from '@movivo/shared';

const UUID_SEGMENT = '[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';

/** `ai/knowledge/upload` é multipart e tem rota própria (`control/ai/knowledge/upload/route.ts`). */
const STATIC_MUTATIONS = new Set([
  'ai/simulate',
  'ai/faq',
  'ai/faq/rollback',
  'ai/faq/retire',
  'ai/exercise-catalog',
  'ai/exercise-catalog/retire',
  'ai/exercise-catalog/favorite',
  'ai/exercise-catalog/unfavorite',
  'ai/guardrails',
  'ai/guardrails/rollback',
  'ai/guardrails/retire',
  'ai/forbidden-topics',
  'ai/forbidden-topics/submit',
  'ai/forbidden-topics/approve',
  'ai/forbidden-topics/retire',
  'ai/knowledge/review',
  'ai/taco/import',
  // Base de alimentos: criar (POST) — editar é PUT e excluir é `foods/:id/retire`.
  'ai/taco/foods',
  'integration/whatsapp/instance',
  // Desconectar o número (a API exige reconfirmação de identidade).
  'integration/whatsapp/logout',
  // Sino do painel: marcar todas as notificações como lidas.
  'exceptions/notifications/read',
  // Marketing: lançar investimento em anúncios e cadastrar influenciador.
  'marketing/ad-spend',
  'marketing/influencers',
  'marketing/coupons',
  // Financeiro → Resultado: lançar despesa (o estorno é `finance/expenses/:id/reverse`).
  'finance/expenses',
  // Sócios: nova composição (ou correção). O upload de documento tem rota própria.
  'partners',
  // Calendário editorial: criar post, registrar números do mês e pedir sugestão à IA.
  'marketing/social/posts',
  'marketing/social/metrics',
  'marketing/social/profiles',
  'marketing/social/ai/suggest',
  // Assistente de ideias: nova conversa e consentimento do conector (a API pede reconfirmação).
  'marketing/social/assistant/chats',
  'connector/consent',
  'system/cicd/dispatch',
  // Administração: convidar alguém para a equipe (a API exige reconfirmação).
  'staff/invite',
]);

const PARAMETERIZED_MUTATIONS = [
  new RegExp(`^ai/knowledge/${UUID_SEGMENT}/(?:retry|archive|delete)$`, 'i'),
  // Aba "Conversas": pausar/reativar a IA, enviar mensagem manual e marcar como lida.
  new RegExp(`^conversations/${UUID_SEGMENT}/(?:ai-attendance|messages|read)$`, 'i'),
  // Sistema → Scripts: execução manual forçada de um cron/rotina do catálogo (o id é validado
  // de novo no backend, que só executa o que está no catálogo).
  /^scripts\/[a-z0-9-]{1,80}\/run$/,
  // Fila de exceções: assumir, aprovar, recusar, encerrar, pedir ajuste do protocolo aos agentes,
  // regerá-lo do zero e avisar que a tela de revisão está aberta (a autorização por domínio é do
  // backend).
  new RegExp(
    `^exceptions/${UUID_SEGMENT}/(?:claim|approve|reject|resolve|request-adjustment|regenerate|review-hold|substitute)$`,
    'i',
  ),
  new RegExp(`^ai/taco/foods/${UUID_SEGMENT}/retire$`, 'i'),
  new RegExp(`^finance/expenses/${UUID_SEGMENT}/reverse$`, 'i'),
  new RegExp(`^partners/documents/${UUID_SEGMENT}/delete$`, 'i'),
  // Sistema → Filas & Jobs: reprocessar/descartar falha, reprocessar todas, pausar e retomar.
  /^system\/ops\/queues\/[a-z0-9-]{1,60}\/(?:retry-failed|pause|resume)$/,
  // Integrações & Chaves: testar e voltar para a do servidor (trocar é PUT, com reconfirmação).
  /^system\/secrets\/[A-Z][A-Z0-9_]{2,63}\/(?:test|remove)$/,
  // CI/CD: rodar de novo, cancelar e disparar deploy (a API exige reconfirmação).
  /^system\/cicd\/runs\/\d{1,20}\/(?:rerun|rerun-failed|cancel)$/,
  new RegExp(
    `^staff/${UUID_SEGMENT}/(?:resend-invite|deactivate|activate|reset-mfa|revoke-sessions)$`,
    'i',
  ),
  /^system\/ops\/queues\/[a-z0-9-]{1,60}\/jobs\/[\w:.%-]{1,200}\/(?:retry|remove)$/,
  new RegExp(`^marketing/social/posts/${UUID_SEGMENT}/(?:status|delete)$`, 'i'),
  new RegExp(`^marketing/social/media/${UUID_SEGMENT}/delete$`, 'i'),
  new RegExp(
    `^marketing/social/assistant/chats/${UUID_SEGMENT}/(?:messages|delete|ideas/save)$`,
    'i',
  ),
  new RegExp(`^connector/grants/${UUID_SEGMENT}/revoke$`, 'i'),
  /^marketing\/social\/profiles\/[A-Z][A-Z0-9_]{0,29}\/archive$/,
  // Protocolo montado pelo profissional (do zero ou a partir da falha) e modalidades novas.
  new RegExp(`^protocols/${UUID_SEGMENT}/(?:manual|modalities)$`, 'i'),
  // Estúdio de metodologia: abrir rascunho de um domínio e editar/testar/publicar/descartar.
  /^methodology\/domains\/[A-Z]{3,16}\/drafts$/,
  new RegExp(`^methodology/documents/${UUID_SEGMENT}/(?:update|test|publish|discard)$`, 'i'),
  new RegExp(`^methodology/documents/${UUID_SEGMENT}/test/cancel$`, 'i'),
  // Fichas dos agentes (só ADMIN no backend): abrir rascunho e editar/testar/publicar/descartar.
  // O agente vem da lista oficial (as personas têm underscore, como PERSONA_FEMALE).
  new RegExp(`^agents/profiles/(?:${agentProfileKeySchema.options.join('|')})/drafts$`),
  new RegExp(`^agents/profiles/documents/${UUID_SEGMENT}/(?:update|test|publish|discard)$`, 'i'),
  // Marketing: estornar investimento; influenciador (excluir, cupom, contrato, comissão, e-mail).
  new RegExp(`^marketing/ad-spend/${UUID_SEGMENT}/reverse$`, 'i'),
  new RegExp(
    `^marketing/influencers/${UUID_SEGMENT}/(?:archive|coupons|contracts|payouts|emails)$`,
    'i',
  ),
  new RegExp(`^marketing/influencers/payouts/${UUID_SEGMENT}/pay$`, 'i'),
  // Cupons de desconto: ativar, desativar e excluir.
  new RegExp(`^marketing/coupons/${UUID_SEGMENT}/(?:activate|deactivate|delete)$`, 'i'),
  // Provas: pedir aos agentes que refaçam o protocolo de suplementação com a instrução do CRN.
  new RegExp(`^races/fueling/${UUID_SEGMENT}/regenerate$`, 'i'),
];

/**
 * Escritas por PUT: rotas de nível de modelo, a edição do protocolo em revisão na fila e a
 * emenda do protocolo ativo do aluno.
 */
export function isAllowedControlPutPath(path: string): boolean {
  return (
    /^agents\/tiers\/(?:FAST|STANDARD|REASONING|VISION)$/.test(path) ||
    new RegExp(`^exceptions/${UUID_SEGMENT}/protocol$`, 'i').test(path) ||
    new RegExp(`^protocols/${UUID_SEGMENT}/(?:TRAINING|NUTRITION)$`, 'i').test(path) ||
    new RegExp(`^ai/taco/foods/${UUID_SEGMENT}$`, 'i').test(path) ||
    // Marketing: editar influenciador, cupom e contrato.
    new RegExp(`^marketing/influencers/(?:coupons/|contracts/)?${UUID_SEGMENT}$`, 'i').test(path) ||
    // Marketing: editar cupom na tela geral de cupons (marca ou influenciador).
    new RegExp(`^marketing/coupons/${UUID_SEGMENT}$`, 'i').test(path) ||
    // Sócios: dados, contato, CPF e vesting de uma pessoa.
    new RegExp(`^partners/people/${UUID_SEGMENT}$`, 'i').test(path) ||
    // Calendário editorial: editar post e o perfil da marca numa rede.
    new RegExp(`^marketing/social/posts/${UUID_SEGMENT}$`, 'i').test(path) ||
    new RegExp(`^marketing/social/assistant/chats/${UUID_SEGMENT}$`, 'i').test(path) ||
    /^marketing\/social\/profiles\/[A-Z][A-Z0-9_]{0,29}$/.test(path) ||
    // Integrações & Chaves: trocar uma chave (a API exige reconfirmação).
    /^system\/secrets\/[A-Z][A-Z0-9_]{2,63}$/.test(path) ||
    // Administração: mudar o papel de alguém da equipe.
    new RegExp(`^staff/${UUID_SEGMENT}/role$`, 'i').test(path) ||
    // Provas: o nutricionista edita o protocolo de suplementação em revisão.
    new RegExp(`^races/fueling/${UUID_SEGMENT}$`, 'i').test(path)
  );
}

/** O BFF nunca encaminha POST para um path que não esteja listado aqui. */
export function isAllowedControlMutationPath(path: string): boolean {
  return (
    STATIC_MUTATIONS.has(path) || PARAMETERIZED_MUTATIONS.some((pattern) => pattern.test(path))
  );
}
