// Formulário de marca de toxina: converte os textos digitados e devolve uma mensagem por campo.
// Os limites e as mensagens vêm de validateBrand (uma fonte só). Os valores "neutros" abaixo só servem para
// validar um campo de cada vez; não são dados clínicos e nunca são gravados nem mostrados.
import { parseDecimal } from "./num-input.ts";
import { MAX_DILUTIONS, validateBrand, type BrandInput } from "./toxin-checks.ts";

export interface BrandForm { name: string; vialUnits: string; unitFactor: string; notes: string; dilutions: { label: string; ml: string }[] }
export interface BrandFormErrors { name?: string; vialUnits?: string; unitFactor?: string; notes?: string; dilutions: { label?: string; ml?: string }[]; list?: string }
export type BrandFormResult = { ok: true; input: BrandInput } | { ok: false; errors: BrandFormErrors };

const NEUTRAL = { name: "x", vialUnits: 1, unitFactor: 1, dilutions: [{ label: "x", ml: 1 }] };
const NOT_NUMBER = "Digite só números, usando vírgula ou ponto para casas decimais.";

function msg(f: () => unknown): string | undefined {
  try { f(); return undefined; } catch (e) { return e instanceof Error ? e.message : "Valor inválido."; }
}

export const emptyBrandForm = (): BrandForm => ({ name: "", vialUnits: "", unitFactor: "1", notes: "", dilutions: [{ label: "", ml: "" }] });

export function parseBrandForm(f: BrandForm, id?: string): BrandFormResult {
  const vial = parseDecimal(f.vialUnits);
  const factor = parseDecimal(f.unitFactor);
  const rows = f.dilutions.map((d) => ({ label: d.label, ml: parseDecimal(d.ml) }));
  const errors: BrandFormErrors = {
    name: msg(() => validateBrand({ ...NEUTRAL, name: f.name })),
    vialUnits: vial === null ? (f.vialUnits.trim() ? NOT_NUMBER : "Informe as unidades por frasco, como está na bula.") : msg(() => validateBrand({ ...NEUTRAL, vialUnits: vial })),
    unitFactor: factor === null ? (f.unitFactor.trim() ? NOT_NUMBER : "Informe o fator (use 1 se as unidades são iguais).") : msg(() => validateBrand({ ...NEUTRAL, unitFactor: factor })),
    notes: msg(() => validateBrand({ ...NEUTRAL, notes: f.notes })),
    dilutions: rows.map((r, i) => {
      if (rows.length > MAX_DILUTIONS) return {};
      const others = rows.map((_, k) => (k === i ? { label: r.label, ml: r.ml ?? 1 } : { label: "x", ml: 1 }));
      const label = msg(() => validateBrand({ ...NEUTRAL, dilutions: others }));
      const ml = r.ml === null ? (f.dilutions[i].ml.trim() ? NOT_NUMBER : "Informe os mL de diluente.") : undefined;
      // A mensagem de validateBrand cita rótulo e mL juntos; separa pelo campo que o texto menciona.
      const labelOnly = label && /nome|letras/i.test(label) ? label : undefined;
      const mlOnly = ml ?? (label && !labelOnly ? label : undefined);
      return { label: labelOnly, ml: mlOnly };
    }),
    list: f.dilutions.length < 1 ? "Cadastre ao menos uma diluição." : f.dilutions.length > MAX_DILUTIONS ? `Cadastre no máximo ${MAX_DILUTIONS} diluições.` : undefined,
  };
  const bad = errors.name || errors.vialUnits || errors.unitFactor || errors.notes || errors.list || errors.dilutions.some((d) => d.label || d.ml);
  if (bad || vial === null || factor === null || rows.some((r) => r.ml === null)) return { ok: false, errors };
  const input: BrandInput = { ...(id ? { id } : {}), name: f.name, vialUnits: vial, unitFactor: factor, notes: f.notes, dilutions: rows.map((r) => ({ label: r.label, ml: r.ml as number })) };
  const all = msg(() => validateBrand(input));
  return all ? { ok: false, errors: { ...errors, list: all } } : { ok: true, input };
}

// ---- Aviso do fator de equivalência -------------------------------------------------------------
// Limiar de sanidade do AVISO (não bloqueia e não é dado clínico): fator muito distante de 1 costuma ser engano de digitação.
export const FACTOR_STRONG_WARN_FACTOR = 10;
export type FactorLevel = "none" | "check" | "strong";

/** "none": vazio, inválido (o campo já mostra o erro) ou exatamente 1. "check": diferente de 1, confirmar na bula.
 *  "strong": maior que 10 vezes ou menor que 1/10 de 1. Só orienta; nunca impede salvar. */
export function factorLevel(text: string): FactorLevel {
  const n = parseDecimal(text);
  if (n === null || n <= 0 || n === 1) return "none";
  return n > FACTOR_STRONG_WARN_FACTOR || n < 1 / FACTOR_STRONG_WARN_FACTOR ? "strong" : "check";
}

// ---- Conferência: quem confere redigita os números da bula ----------------------------------------
export type TypedMatch = "empty" | "invalid" | "wrong" | "ok";

/** Compara o que foi digitado (vírgula ou ponto) com o número cadastrado. */
export function typedMatches(text: string, expected: number): TypedMatch {
  if (!text.trim()) return "empty";
  const n = parseDecimal(text);
  if (n === null) return "invalid";
  return Math.abs(n - expected) <= 1e-9 * Math.max(1, Math.abs(expected)) ? "ok" : "wrong";
}

export interface VerifyCheck { vial: TypedMatch; dilutions: TypedMatch[]; ok: boolean; missing: string[] }

/** Confere os números redigitados com os cadastrados e lista, em português simples, o que ainda falta. */
export function verifyCheck(brand: { vialUnits: number; dilutions: { label: string; ml: number }[] }, typed: { vialUnits: string; dilutions: string[] }): VerifyCheck {
  const vial = typedMatches(typed.vialUnits, brand.vialUnits);
  const dilutions = brand.dilutions.map((d, i) => typedMatches(typed.dilutions[i] ?? "", d.ml));
  const say = (m: TypedMatch, what: string): string | null =>
    m === "ok" ? null : m === "empty" ? `digitar ${what}` : m === "invalid" ? `corrigir ${what} (só números)` : `${what} digitado não confere com o cadastro: confira a bula ou edite a marca`;
  const missing = [
    say(vial, "as unidades por frasco"),
    ...brand.dilutions.map((d, i) => say(dilutions[i], `os mL da diluição “${d.label}”`)),
  ].filter((x): x is string => x !== null);
  return { vial, dilutions, ok: missing.length === 0, missing };
}
