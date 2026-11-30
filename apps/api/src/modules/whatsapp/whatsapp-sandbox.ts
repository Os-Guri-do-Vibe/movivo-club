/**
 * Sandbox do WhatsApp para testes locais com alunos fictícios. Números que começam com o
 * prefixo configurado (`WHATSAPP_SANDBOX_PHONE_PREFIX`) nunca recebem nada pela EvolutionAPI:
 * o transporte trata o envio como feito e o histórico ("Conversas") registra normalmente.
 * Fotos e áudios das mensagens injetadas ficam no Redis por uma hora, no lugar da mídia que a
 * EvolutionAPI guardaria. Desligado em produção (ver `AppConfigService.whatsappSandboxPrefix`).
 */
import type { Redis } from 'ioredis';

import type { RedisKeyBuilder } from '../../core/redis/redis-key.util';

/** Ids das mensagens injetadas no sandbox (a mídia delas vem do Redis, não da EvolutionAPI). */
export const SANDBOX_MESSAGE_PREFIX = 'SANDBOX-';
const MEDIA_TTL_SECONDS = 3_600;

export interface SandboxMedia {
  base64: string;
  mimetype: string;
}

export class WhatsappSandbox {
  constructor(
    /** Só dígitos (ex.: `5511900000`). */
    private readonly prefixDigits: string,
    private readonly redis: Redis,
    private readonly keys: RedisKeyBuilder,
  ) {}

  /** O número é de teste: nada sai pela EvolutionAPI. */
  isSandboxed(phone: string): boolean {
    return phone.replace(/\D/g, '').startsWith(this.prefixDigits);
  }

  isSandboxMessage(messageId: string): boolean {
    return messageId.startsWith(SANDBOX_MESSAGE_PREFIX);
  }

  private mediaKey(messageId: string): string {
    return this.keys.global('wa-sandbox-media', messageId.replace(/[^A-Za-z0-9-]/g, ''));
  }

  async storeMedia(messageId: string, media: SandboxMedia): Promise<void> {
    await this.redis.set(this.mediaKey(messageId), JSON.stringify(media), 'EX', MEDIA_TTL_SECONDS);
  }

  async media(messageId: string): Promise<SandboxMedia | null> {
    const raw = await this.redis.get(this.mediaKey(messageId));
    return raw ? (JSON.parse(raw) as SandboxMedia) : null;
  }
}
