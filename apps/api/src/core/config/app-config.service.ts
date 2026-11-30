/**
 * `AppConfigService` — única porta de acesso à configuração validada.
 *
 * Não usamos `@nestjs/config` de propósito: o `ConfigService` dele faz fallback para
 * `process.env` em tempo de leitura, o que reabriria a porta para um segredo entrar
 * por env direta sem passar pelo contrato `*_FILE` + Zod. Aqui a configuração é
 * imutável, tipada e resolvida uma única vez no boot.
 */
import { Injectable } from '@nestjs/common';

import { type AppConfig } from './env.schema';
import { SECRET_KEYS } from './resolve-file-secrets';

export interface DatabaseConfig {
  readonly host: string;
  readonly port: number;
  readonly database: string;
  readonly user: string;
  readonly password: string;
  readonly ssl: boolean;
  readonly sslCa: string | undefined;
  /** Sempre `false`: PgBouncer transaction mode proíbe prepared statements. */
  readonly prepare: false;
  readonly poolMax: number;
  readonly connectTimeoutSeconds: number;
}

export interface JwtConfig {
  readonly algorithm: 'RS256';
  readonly keyId: string;
  readonly privateKey: string;
  readonly publicKey: string;
  /** Chave pública N-1 por `kid`, para aceitar tokens da rotação anterior. */
  readonly previousPublicKey: { readonly keyId: string; readonly key: string } | undefined;
  /** TTLs na sintaxe do jsonwebtoken (`'15m'`, `'30d'`). */
  readonly accessTtl: string;
  readonly refreshTtl: string;
  /** TTL do refresh em segundos, derivado de `refreshTtl` (cookie maxAge / expiração). */
  readonly refreshTtlSeconds: number;
}

/**
 * Converte `15m`/`30d`/`3600s` em segundos. Aceita só o subconjunto que usamos
 * (s/m/h/d) — falhar cedo num formato inesperado é melhor que um `NaN` silencioso
 * virar cookie sem expiração.
 */
export function parseDurationSeconds(value: string): number {
  const match = /^(\d+)([smhd])$/.exec(value.trim());
  if (!match) throw new Error(`Duração inválida: "${value}". Use N seguido de s|m|h|d.`);
  const amount = Number(match[1]);
  const unit = match[2] as 's' | 'm' | 'h' | 'd';
  const factor = { s: 1, m: 60, h: 3600, d: 86_400 }[unit];
  return amount * factor;
}

export interface LlmConfig {
  readonly primaryModel: string;
  readonly fallbackModel: string;
  readonly secondaryFallbackModel: string;
  /** Modelo (DeepSeek) dos testes do painel. */
  readonly evalModel: string;
  readonly maxTokens: number;
  readonly timeoutMs: number;
  readonly userDailyMessageLimit: number;
  readonly dailyCostAlertBrl: number;
  readonly usdBrlRate: number;
  /** Chaves opcionais: `undefined` em dev/CI sem segredo. Segredos redigidos no snapshot. */
  readonly deepseekApiKey: string | undefined;
  readonly openaiApiKey: string | undefined;
  readonly anthropicApiKey: string | undefined;
  /** Gemini: só dado sem aluno (o adaptador recusa dado de saúde). */
  readonly geminiApiKey: string | undefined;
  readonly geminiModel: string;
  readonly geminiFallbackModel: string;
  readonly deepseekHealthDataApproved: boolean;
  readonly openaiHealthDataApproved: boolean;
  readonly anthropicHealthDataApproved: boolean;
}

export interface WhatsappConfig {
  /** Base pública dos links enviados por WhatsApp. */
  readonly publicSiteUrl: string;
  /** Destino do alerta de fila do profissional; `undefined` = alerta desligado. */
  readonly staffQueueAlertPhone: string | undefined;
}

export interface EvolutionConfig {
  readonly baseUrl: string;
  /** `undefined` em dev/CI sem segredo → painel mostra "não configurado". Segredo redigido. */
  readonly apiKey: string | undefined;
  /**
   * Segredo do webhook de ENTRADA (US-3.1-EVO), separado da `apiKey` de propósito.
   * `undefined` → todo inbound da EvolutionAPI é descartado fail-closed. Segredo redigido.
   */
  readonly webhookToken: string | undefined;
}

/**
 * Config da transcrição de áudio da IA (STT) — cascata (ADR-009, revisão
 * 2026-09-14): OpenAI é a perna PRIMÁRIA de produção, Groq é o FALLBACK automático, em
 * produção e local (`createAudioTranscription`, `core/audio/audio.module.ts`, monta as
 * duas pernas configuradas nessa ordem). Cada uma tem chave e gate de HEALTH próprios —
 * nenhuma "escolhe" a outra, as duas coexistem sempre que estiverem configuradas.
 */
export interface AudioTranscriptionConfig {
  /** Reaproveita `OPENAI_API_KEY`; `undefined` em dev/CI sem segredo. Segredo redigido. */
  readonly openaiApiKey: string | undefined;
  /** Atestado separado de `llm.openaiHealthDataApproved` — ver `env.schema.ts`. */
  readonly openaiHealthDataApproved: boolean;
  /** `undefined` sem segredo — a cascata segue funcionando só com a perna OpenAI. Segredo redigido. */
  readonly groqApiKey: string | undefined;
  /** Gate PRÓPRIO, simétrico ao da OpenAI — cascata nunca contorna o gate de nenhuma perna. */
  readonly groqHealthDataApproved: boolean;
  readonly maxDurationSeconds: number;
  readonly timeoutMs: number;
}

export interface PaymentConfig {
  readonly provider: 'MOCK' | 'ASAAS';
  readonly asaasApiUrl: 'https://api-sandbox.asaas.com/v3' | 'https://api.asaas.com/v3';
  readonly asaasApiKey: string | undefined;
  readonly asaasWebhookSecret: string | undefined;
  readonly timeoutMs: number;
  /** Dias de graça do `PAST_DUE` antes de restringir o acesso (US-4.2.3). */
  readonly pastDueGraceDays: number;
}

export interface RedisConfig {
  readonly sentinels: readonly { readonly host: string; readonly port: number }[];
  readonly masterName: string;
  readonly password: string;
  readonly sentinelPassword: string | undefined;
  readonly db: number;
  readonly tls: boolean;
  readonly tlsCa: string | undefined;
  readonly keyPrefix: string;
  readonly natMap: Readonly<Record<string, { host: string; port: number }>> | undefined;
}

export interface KnowledgeConfig {
  readonly openaiEmbeddingHealthDataApproved: boolean;
  readonly uploadMaxBytes: number;
}

export interface AvatarStorageConfig {
  readonly uploadDir: string;
  readonly uploadMaxBytes: number;
}

/** Chaves e ajustes que o painel pode trocar. Segredo de infraestrutura fica fora de propósito. */
export const PANEL_MANAGED_KEYS = [
  'DEEPSEEK_API_KEY',
  'ANTHROPIC_API_KEY',
  'OPENAI_API_KEY',
  'GROQ_API_KEY',
  'GEMINI_API_KEY',
  'GEMINI_MODEL',
  'GEMINI_FALLBACK_MODEL',
  'EVOLUTION_API_KEY',
  'EVOLUTION_WEBHOOK_TOKEN',
  'ASAAS_API_KEY',
  'ASAAS_WEBHOOK_SECRET',
  'RESEND_API_KEY',
  'POSTHOG_PERSONAL_API_KEY',
  'POSTHOG_PROJECT_ID',
  'STRAVA_CLIENT_SECRET',
  'STRAVA_WEBHOOK_VERIFY_TOKEN',
  'GITHUB_TOKEN',
  'GITHUB_REPOSITORY',
  'GRAFANA_OTLP_ENDPOINT',
  'GRAFANA_OTLP_INSTANCE_ID',
  'GRAFANA_OTLP_TOKEN',
] as const;
export type PanelManagedKey = (typeof PANEL_MANAGED_KEYS)[number];

@Injectable()
export class AppConfigService {
  /**
   * Valores definidos pelo painel (Sistema → Integrações & Chaves), já decifrados, só em
   * memória. Têm prioridade sobre o arquivo de segredo/variável de ambiente e valem só para as
   * chaves de `PANEL_MANAGED_KEYS` (banco, Redis, JWT e cifra nunca são trocados pela tela).
   */
  private readonly overrides = new Map<string, string>();
  private readonly config: AppConfig;

  constructor(private readonly raw: AppConfig) {
    this.config = new Proxy(raw, {
      get: (target, property, receiver) =>
        typeof property === 'string' && this.overrides.has(property)
          ? this.overrides.get(property)
          : Reflect.get(target, property, receiver),
    });
  }

  /** Aplica (ou remove, com `null`) um valor definido pelo painel. */
  setPanelOverride(key: PanelManagedKey, value: string | null): void {
    if (!(PANEL_MANAGED_KEYS as readonly string[]).includes(key)) {
      throw new Error(`chave não gerenciável pelo painel: ${key}`);
    }
    if (value === null) this.overrides.delete(key);
    else this.overrides.set(key, value);
  }

  /** De onde vem o valor em uso: painel, servidor (arquivo/ambiente) ou ausente. */
  sourceOf(key: PanelManagedKey): 'PANEL' | 'SERVER' | 'MISSING' {
    if (this.overrides.has(key)) return 'PANEL';
    const value = (this.raw as Record<string, unknown>)[key];
    return value === undefined || value === null || value === '' ? 'MISSING' : 'SERVER';
  }

  /** Valor efetivo de uma chave gerenciável (para teste de conexão). Nunca vai para log. */
  managedValue(key: PanelManagedKey): string | undefined {
    const value = (this.config as Record<string, unknown>)[key];
    return typeof value === 'string' && value !== '' ? value : undefined;
  }

  get nodeEnv(): AppConfig['NODE_ENV'] {
    return this.config.NODE_ENV;
  }

  get appEnv(): string {
    return this.config.APP_ENV;
  }

  get isProduction(): boolean {
    return this.config.NODE_ENV === 'production';
  }

  get timezone(): string {
    return this.config.TZ;
  }

  get httpBindHost(): string {
    return this.config.HTTP_BIND_HOST;
  }

  get httpPort(): number {
    return this.config.API_PORT;
  }

  get globalPrefix(): string {
    return this.config.API_GLOBAL_PREFIX;
  }

  get corsOrigins(): readonly string[] {
    return this.config.API_CORS_ORIGINS;
  }

  get logLevel(): AppConfig['LOG_LEVEL'] {
    return this.config.LOG_LEVEL;
  }

  get redactPii(): boolean {
    return this.config.LOG_REDACT_PII;
  }

  get database(): DatabaseConfig {
    return {
      host: this.config.DATABASE_HOST,
      port: this.config.DATABASE_PORT,
      database: this.config.DATABASE_NAME,
      user: this.config.DATABASE_USER,
      password: this.config.DATABASE_PASSWORD,
      ssl: this.config.DATABASE_SSL,
      sslCa: this.config.DATABASE_SSL_CA,
      prepare: false,
      poolMax: this.config.DATABASE_POOL_MAX,
      connectTimeoutSeconds: this.config.DATABASE_CONNECT_TIMEOUT_SECONDS,
    };
  }

  /**
   * Chave simétrica do `pgcrypto` (US-1.1 / Sato §7.3). Segredo: já é mascarada em
   * `redactedSnapshot()` (via `SECRET_KEYS`) e nunca deve ser logada por quem a consome.
   */
  get pgcryptoKey(): string {
    return this.config.PGCRYPTO_KEY;
  }

  get healthCipher() {
    return {
      provider: this.config.HEALTH_CIPHER_PROVIDER,
      keyId: this.config.HEALTH_CIPHER_KEY_ID,
      keyring: this.config.HEALTH_CIPHER_KEYRING
        ? (JSON.parse(this.config.HEALTH_CIPHER_KEYRING) as Record<string, string>)
        : undefined,
      vaultAddr: this.config.VAULT_ADDR,
      vaultToken: this.config.VAULT_TOKEN,
      vaultCa: this.config.VAULT_CA,
      vaultKey: this.config.VAULT_TRANSIT_KEY,
      vaultTimeoutMs: this.config.VAULT_TRANSIT_TIMEOUT_MS,
    };
  }

  /** Config do JWT RS256 (US-1.4 / Sato §9.1). As chaves são segredos redigidos no snapshot. */
  get jwt(): JwtConfig {
    const previous =
      this.config.JWT_PUBLIC_KEY_PREVIOUS && this.config.JWT_KEY_ID_PREVIOUS
        ? { keyId: this.config.JWT_KEY_ID_PREVIOUS, key: this.config.JWT_PUBLIC_KEY_PREVIOUS }
        : undefined;
    return {
      algorithm: this.config.JWT_ALGORITHM,
      keyId: this.config.JWT_KEY_ID,
      privateKey: this.config.JWT_PRIVATE_KEY,
      publicKey: this.config.JWT_PUBLIC_KEY,
      previousPublicKey: previous,
      accessTtl: this.config.JWT_ACCESS_TTL,
      refreshTtl: this.config.JWT_REFRESH_TTL,
      refreshTtlSeconds: parseDurationSeconds(this.config.JWT_REFRESH_TTL),
    };
  }

  /** MFA das contas internas (TOTP). */
  get mfa(): { readonly required: boolean; readonly issuer: string } {
    return { required: this.config.AUTH_MFA_REQUIRED, issuer: this.config.AUTH_MFA_ISSUER };
  }

  /** Config da camada de IA (US-2.2 / ADR-005-R2). Chaves são segredos redigidos no snapshot. */
  get llm(): LlmConfig {
    return {
      primaryModel: this.config.LLM_PRIMARY_MODEL,
      fallbackModel: this.config.LLM_FALLBACK_MODEL,
      secondaryFallbackModel: this.config.LLM_SECONDARY_FALLBACK_MODEL,
      evalModel: this.config.LLM_EVAL_MODEL,
      maxTokens: this.config.LLM_MAX_TOKENS,
      timeoutMs: this.config.LLM_TIMEOUT_MS,
      userDailyMessageLimit: this.config.LLM_USER_DAILY_MESSAGE_LIMIT,
      dailyCostAlertBrl: this.config.LLM_DAILY_COST_ALERT_BRL,
      usdBrlRate: this.config.LLM_USD_BRL_RATE,
      deepseekApiKey: this.config.DEEPSEEK_API_KEY,
      openaiApiKey: this.config.OPENAI_API_KEY,
      anthropicApiKey: this.config.ANTHROPIC_API_KEY,
      geminiApiKey: this.config.GEMINI_API_KEY,
      geminiModel: this.config.GEMINI_MODEL,
      geminiFallbackModel: this.config.GEMINI_FALLBACK_MODEL,
      deepseekHealthDataApproved: this.config.LLM_DEEPSEEK_HEALTH_DATA_APPROVED,
      openaiHealthDataApproved: this.config.LLM_OPENAI_HEALTH_DATA_APPROVED,
      anthropicHealthDataApproved: this.config.LLM_ANTHROPIC_HEALTH_DATA_APPROVED,
    };
  }

  /** Config pública do WhatsApp. */
  get whatsapp(): WhatsappConfig {
    return {
      publicSiteUrl: this.config.PUBLIC_SITE_URL,
      staffQueueAlertPhone: this.config.STAFF_QUEUE_ALERT_PHONE,
    };
  }

  /**
   * Config da EvolutionAPI. `apiKey` é segredo redigido.
   */
  get evolution(): EvolutionConfig {
    return {
      baseUrl: this.config.EVOLUTION_API_URL,
      apiKey: this.config.EVOLUTION_API_KEY,
      webhookToken: this.config.EVOLUTION_WEBHOOK_TOKEN,
    };
  }

  /** Config da transcrição de áudio da IA (US audio). Chaves são segredos redigidos. */
  get audioTranscription(): AudioTranscriptionConfig {
    return {
      openaiApiKey: this.config.OPENAI_API_KEY,
      openaiHealthDataApproved: this.config.STT_OPENAI_HEALTH_DATA_APPROVED,
      groqApiKey: this.config.GROQ_API_KEY,
      groqHealthDataApproved: this.config.STT_GROQ_HEALTH_DATA_APPROVED,
      maxDurationSeconds: this.config.AUDIO_TRANSCRIPTION_MAX_DURATION_SECONDS,
      timeoutMs: this.config.AUDIO_TRANSCRIPTION_TIMEOUT_MS,
    };
  }

  /** Base pública da própria API (callback de provedor externo). Nunca é o `apps/web`. */
  get apiPublicUrl(): string {
    return this.config.API_PUBLIC_URL;
  }

  /** Strava: `null` quando não configurado (integração desligada). Segredos redigidos. */
  get strava(): {
    readonly clientId: string;
    readonly clientSecret: string;
    readonly webhookVerifyToken: string;
  } | null {
    const { STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, STRAVA_WEBHOOK_VERIFY_TOKEN } = this.config;
    return STRAVA_CLIENT_ID && STRAVA_CLIENT_SECRET && STRAVA_WEBHOOK_VERIFY_TOKEN
      ? {
          clientId: STRAVA_CLIENT_ID,
          clientSecret: STRAVA_CLIENT_SECRET,
          webhookVerifyToken: STRAVA_WEBHOOK_VERIFY_TOKEN,
        }
      : null;
  }

  /**
   * Leitura do PostHog pelo painel de Marketing: `null` quando falta a chave pessoal ou o
   * projeto (painel mostra "não configurado"). A chave é segredo e nunca sai daqui para log.
   */
  get posthog(): {
    readonly personalApiKey: string;
    readonly projectId: string;
    readonly apiHost: string;
  } | null {
    const { POSTHOG_PERSONAL_API_KEY, POSTHOG_PROJECT_ID, POSTHOG_API_HOST } = this.config;
    return POSTHOG_PERSONAL_API_KEY && POSTHOG_PROJECT_ID
      ? {
          personalApiKey: POSTHOG_PERSONAL_API_KEY,
          projectId: POSTHOG_PROJECT_ID,
          apiHost: POSTHOG_API_HOST.replace(/\/+$/, ''),
        }
      : null;
  }

  /** Envio de e-mail (Resend). `apiKey` nula = envio desligado. Segredo nunca vai para log. */
  get email(): {
    readonly apiKey: string | null;
    readonly from: string;
    readonly replyTo: string | null;
  } {
    return {
      apiKey: this.config.RESEND_API_KEY ?? null,
      from: this.config.EMAIL_FROM,
      replyTo: this.config.EMAIL_REPLY_TO ?? null,
    };
  }

  /** GitHub Actions (Sistema → CI/CD). `null` = não configurado. Token nunca vai para log. */
  get github(): { readonly token: string; readonly repository: string } | null {
    const { GITHUB_TOKEN, GITHUB_REPOSITORY } = this.config;
    return GITHUB_TOKEN && GITHUB_REPOSITORY
      ? { token: GITHUB_TOKEN, repository: GITHUB_REPOSITORY }
      : null;
  }

  /** Grafana Cloud via OTLP. `null` = não configurado. Token nunca vai para log. */
  get grafana(): {
    readonly endpoint: string;
    readonly instanceId: string;
    readonly token: string;
  } | null {
    const { GRAFANA_OTLP_ENDPOINT, GRAFANA_OTLP_INSTANCE_ID, GRAFANA_OTLP_TOKEN } = this.config;
    return GRAFANA_OTLP_ENDPOINT && GRAFANA_OTLP_INSTANCE_ID && GRAFANA_OTLP_TOKEN
      ? {
          endpoint: GRAFANA_OTLP_ENDPOINT.replace(/\/+$/, ''),
          instanceId: GRAFANA_OTLP_INSTANCE_ID,
          token: GRAFANA_OTLP_TOKEN,
        }
      : null;
  }

  /** Endereço público do site (links de afiliado, checkout). */
  /** Painel interno (tela de autorização do conector MCP). */
  get adminPanelUrl(): string {
    return (this.config.ADMIN_PANEL_URL ?? this.config.PUBLIC_SITE_URL).replace(/\/+$/, '');
  }

  /** Conector (MCP): hosts aceitos como destino do login. */
  get mcpRedirectHosts(): readonly string[] {
    const hosts = this.config.MCP_OAUTH_REDIRECT_HOSTS.split(',')
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean);
    return this.isProduction ? hosts : [...hosts, 'localhost', '127.0.0.1'];
  }

  get siteUrl(): string {
    return this.config.PUBLIC_SITE_URL.replace(/\/+$/, '');
  }

  /** Config do RAG: liga/desliga e piso de similaridade, top-K e candidatos da busca. */
  /** Pré-visualização de cartões sem treino gravado (só a demonstração local). */
  /**
   * Prefixo dos números do sandbox do WhatsApp (só dígitos), ou `null` desligado. Nunca liga em
   * produção, mesmo que a variável apareça lá por engano.
   */
  get whatsappSandboxPrefix(): string | null {
    const prefix = this.config.WHATSAPP_SANDBOX_PHONE_PREFIX;
    if (!prefix || this.config.APP_ENV === 'production') return null;
    return prefix.replace(/\D/g, '');
  }

  get shareCardPreviewEnabled(): boolean {
    return this.config.SHARE_CARD_PREVIEW_ENABLED;
  }

  get rag(): {
    readonly enabled: boolean;
    readonly proactiveEnabled: boolean;
    readonly minCosine: number;
    readonly rerankMinScore: number;
    readonly topK: number;
    readonly candidates: number;
  } {
    return {
      enabled: this.config.RAG_ENABLED,
      proactiveEnabled: this.config.RAG_PROACTIVE_ENABLED,
      minCosine: this.config.RAG_MIN_COSINE,
      rerankMinScore: this.config.RAG_RERANK_MIN_SCORE,
      topK: this.config.RAG_TOP_K,
      candidates: this.config.RAG_CANDIDATES,
    };
  }

  get knowledge(): KnowledgeConfig {
    return {
      openaiEmbeddingHealthDataApproved:
        this.config.KNOWLEDGE_OPENAI_EMBEDDING_HEALTH_DATA_APPROVED,
      uploadMaxBytes: this.config.KNOWLEDGE_UPLOAD_MAX_BYTES,
    };
  }

  /** Diretório da mídia (áudio/imagem) das conversas do WhatsApp — cifrada, disco da VPS (MVP). */
  get conversationMediaDir(): string {
    return this.config.CONVERSATION_MEDIA_DIR;
  }

  /** Foto de perfil das contas internas do dashboard — disco persistente da VPS (MVP). */
  get avatarStorage(): AvatarStorageConfig {
    return {
      uploadDir: this.config.AVATAR_UPLOAD_DIR,
      uploadMaxBytes: this.config.AVATAR_UPLOAD_MAX_BYTES,
    };
  }

  /**
   * URL pública e absoluta da foto de perfil a partir do nome do arquivo salvo
   * (`staff.avatar_path`), ou `null` quando a conta não tem avatar. Usada tanto por
   * `GET /auth/me` (header do dashboard) quanto por `GET /account/profile` (tela Minha
   * Conta) — centralizada aqui para as duas rotas nunca divergirem na montagem da URL.
   */
  avatarUrl(avatarPath: string | null): string | null {
    if (!avatarPath) return null;
    return `${this.apiPublicUrl}/${this.globalPrefix}/account/avatar/${avatarPath}`;
  }

  /** Config de pagamento (US-4.1). Chaves são segredos redigidos no snapshot. */
  get payment(): PaymentConfig {
    return {
      provider: this.config.PAYMENT_PROVIDER,
      asaasApiUrl: this.config.ASAAS_API_URL,
      asaasApiKey: this.config.ASAAS_API_KEY,
      asaasWebhookSecret: this.config.ASAAS_WEBHOOK_SECRET,
      timeoutMs: this.config.ASAAS_TIMEOUT_MS,
      pastDueGraceDays: this.config.SUBSCRIPTION_PAST_DUE_GRACE_DAYS,
    };
  }

  get redis(): RedisConfig {
    return {
      sentinels: this.config.REDIS_SENTINEL_HOSTS,
      masterName: this.config.REDIS_SENTINEL_MASTER_NAME,
      password: this.config.REDIS_PASSWORD,
      sentinelPassword: this.config.REDIS_SENTINEL_PASSWORD ?? this.config.REDIS_PASSWORD,
      db: this.config.REDIS_DB,
      tls: this.config.REDIS_TLS_ENABLED,
      tlsCa: this.config.REDIS_TLS_CA,
      keyPrefix: this.config.REDIS_KEY_PREFIX,
      natMap: this.config.REDIS_NAT_MAP,
    };
  }

  /**
   * Snapshot seguro para log de boot e diagnóstico.
   *
   * Segredos são omitidos **por construção** (a partir de `SECRET_KEYS`), não por
   * disciplina de quem escreve o código — exigência de `docs/SECURITY.md` §2.1.10. Nunca
   * exponha este objeto em `/health`: ele é para log interno de boot.
   */
  redactedSnapshot(): Record<string, unknown> {
    const secretKeys: readonly string[] = SECRET_KEYS;
    const snapshot: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(this.config)) {
      snapshot[key] = secretKeys.includes(key) ? '[REDACTED]' : value;
    }
    return snapshot;
  }
}
