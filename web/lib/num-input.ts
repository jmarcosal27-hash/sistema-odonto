// Leitura de números digitados em português ("0,5" ou "0.5"). Sem imports: roda direto no Node nos testes.
// Aceita só dígitos com no máximo um separador decimal. Rejeita vazio, texto, negativo, notação científica,
// separador de milhar e qualquer coisa que não vire um número finito. Nunca devolve NaN.

const MAX_LEN = 12;
const FORMAT = /^(\d+[.,]?\d*|[.,]\d+)$/;

/** "2,5" -> 2.5; entrada inválida -> null. Zero é aceito aqui (quem chama decide se zero vale). */
export function parseDecimal(text: string | null | undefined): number | null {
  if (typeof text !== "string") return null;
  const t = text.trim();
  if (!t || t.length > MAX_LEN || !FORMAT.test(t)) return null;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** Inteiro sem casas ("100" sim, "10,5" e "10," não). */
export function parseWhole(text: string | null | undefined): number | null {
  const t = typeof text === "string" ? text.trim() : "";
  return /^\d{1,9}$/.test(t) ? Number(t) : null;
}

/** Número para campo de texto: vírgula, sem zeros sobrando ("2.5" -> "2,5"). */
export function toFieldText(n: number): string {
  return Number.isFinite(n) ? String(n).replace(".", ",") : "";
}
