/**
 * De onde um cliente lê a chave: o valor fixo ou uma função lida a cada chamada. A função permite
 * trocar a chave pelo painel (Sistema → Integrações & Chaves) sem reiniciar a API.
 */
export type SecretSource = string | undefined | null | (() => string | undefined | null);

export function resolveSecret(source: SecretSource): string | undefined {
  const value = typeof source === 'function' ? source() : source;
  return value ?? undefined;
}
