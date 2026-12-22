// Pareamento da TV da sala de espera com a recepção (outro aparelho). Regras puras, sem rede.
//
// Fluxo: a TV pede um código curto (vale 10 min) e guarda um segredo só dela; a recepção, logada, digita o código; a TV então
// passa a receber, por consulta periódica, SÓ as chamadas públicas (ver lib/agenda-calls.ts) da clínica que a pareou.
// O banco guarda apenas o hash do segredo. A TV nunca tem sessão de usuário, não lê nenhuma tabela e não vê paciente.
import { parseCalls, type PublicCall } from "./agenda-calls.ts";

/** Sem I, O, 0, 1 (confundem na TV). 32 símbolos: um byte aleatório % 32 não tem viés. */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 8;
export const CODE_TTL_MS = 10 * 60 * 1000;
export const MAX_TVS = 5;
export const POLL_MS = 3000;

export function codeFromBytes(bytes: ArrayLike<number>): string {
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}
export const secretFromBytes = (bytes: ArrayLike<number>): string => Array.from({ length: bytes.length }, (_, i) => bytes[i].toString(16).padStart(2, "0")).join("");

/** O que a pessoa digitou → só os símbolos do alfabeto, em maiúsculas ("abcd-efgh" → "ABCDEFGH"). */
export const normalizeCode = (raw: string): string => raw.toUpperCase().split("").filter((c) => CODE_ALPHABET.includes(c)).join("").slice(0, CODE_LENGTH);
export const isValidCode = (raw: string): boolean => normalizeCode(raw).length === CODE_LENGTH && raw.replace(/[\s-]/g, "").length === CODE_LENGTH;
/** "ABCDEFGH" → "ABCD-EFGH" (para ler na TV e digitar na recepção). */
export const formatCode = (code: string): string => (code.length === CODE_LENGTH ? `${code.slice(0, 4)}-${code.slice(4)}` : code);

export type TvView =
  | { kind: "pending"; code: string; expiresAt: number }
  | { kind: "paired"; name: string; calls: PublicCall[] }
  | { kind: "lost" }; // desconectada, código vencido ou aparelho desconhecido: pedir um código novo

/** Lê a resposta do banco sem confiar nela. Qualquer coisa fora do formato vira "lost" (a TV pede código novo). */
export function parsePoll(raw: unknown, now: number): TvView {
  if (!raw || typeof raw !== "object") return { kind: "lost" };
  const r = raw as Record<string, unknown>;
  if (r.status === "pending" && typeof r.code === "string" && typeof r.expires_at === "string") {
    const expiresAt = Date.parse(r.expires_at);
    const code = normalizeCode(r.code);
    if (code.length === CODE_LENGTH && Number.isFinite(expiresAt) && expiresAt > now) return { kind: "pending", code, expiresAt };
    return { kind: "lost" };
  }
  if (r.status === "paired") {
    const name = typeof r.name === "string" ? r.name.slice(0, 40) : "TV";
    return { kind: "paired", name, calls: parseCalls(JSON.stringify(Array.isArray(r.calls) ? r.calls : [])) };
  }
  return { kind: "lost" };
}
