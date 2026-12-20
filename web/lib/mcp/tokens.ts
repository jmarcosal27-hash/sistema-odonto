import { createHash, randomBytes } from "node:crypto";

// Token de acesso MCP: "smo_" + 32 bytes aleatórios (base64url). Mostrado uma única vez; no banco só o SHA-256.
// Como o segredo tem 256 bits de entropia, SHA-256 simples basta (não é senha escolhida por humano).

export const TOKEN_PREFIX = "smo_";

export function generateToken() {
  const secret = randomBytes(32).toString("base64url");
  const token = TOKEN_PREFIX + secret;
  return { token, hash: hashToken(token), display: token.slice(0, TOKEN_PREFIX.length + 6) };
}

export const hashToken = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");

/** Extrai o token do cabeçalho Authorization: Bearer ...; devolve null se ausente ou em formato inválido. */
export function bearerToken(header: string | null | undefined): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(header?.trim() ?? "");
  if (!m) return null;
  const t = m[1];
  return t.startsWith(TOKEN_PREFIX) && t.length >= 40 && t.length <= 80 ? t : null;
}
