// Seringa da calculadora de toxina: leitura dos campos e memória da última seringa usada (só a seringa, nunca dose nem paciente).
// Sem imports de valor, para rodar direto no Node nos testes.
import { parseDecimal, parseWhole, toFieldText } from "./num-input.ts";

export interface SyringeFields { capacity: string; marks: string }
export const SYRINGE_KEY = "smillicos.toxin.syringe.v1";

export type SyringeRead =
  | { ok: true; syringe: { label: string; capacityMl: number; marks: number } }
  | { ok: false; capacityError?: string; marksError?: string };

/** Limites de sanidade iguais aos de lib/toxin.ts (não são doses). */
const MIN_CAPACITY_ML = 0.01;
const MAX_CAPACITY_ML = 20;
const MAX_MARKS = 1000;

export function readSyringe(f: SyringeFields): SyringeRead {
  const cap = parseDecimal(f.capacity);
  const marks = parseWhole(f.marks);
  const capacityError = !f.capacity.trim() ? "Informe a capacidade da seringa em mL."
    : cap === null || cap <= 0 ? "Digite só números maiores que zero, como 1 ou 0,5."
    : cap < MIN_CAPACITY_ML ? `A capacidade pode ser no mínimo ${String(MIN_CAPACITY_ML).replace(".", ",")} mL.`
    : cap > MAX_CAPACITY_ML ? `A capacidade pode ser no máximo ${MAX_CAPACITY_ML} mL.` : undefined;
  const marksError = !f.marks.trim() ? "Informe quantos risquinhos a seringa tem."
    : marks === null || marks < 1 ? "Digite um número inteiro de risquinhos, sem vírgula."
    : marks > MAX_MARKS ? `O número de risquinhos pode ser no máximo ${MAX_MARKS}.` : undefined;
  if (capacityError || marksError || cap === null || marks === null) return { ok: false, capacityError, marksError };
  return { ok: true, syringe: { label: `${toFieldText(cap)} mL, ${marks} risquinhos`, capacityMl: cap, marks } };
}

type Store = Pick<Storage, "getItem" | "setItem">;

/** Lê a última seringa. Qualquer dado estranho vira "nada guardado". */
export function loadSyringe(store: Store | null | undefined): SyringeFields | null {
  try {
    const raw = store?.getItem(SYRINGE_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as { capacityMl?: unknown; marks?: unknown };
    if (typeof o?.capacityMl !== "number" || typeof o?.marks !== "number") return null;
    const f = { capacity: toFieldText(o.capacityMl), marks: String(o.marks) };
    return readSyringe(f).ok ? f : null;
  } catch { return null; }
}

/** Guarda só capacidade e risquinhos, e só se forem válidos. Falha de armazenamento é ignorada. */
export function saveSyringe(store: Store | null | undefined, f: SyringeFields): boolean {
  const r = readSyringe(f);
  if (!r.ok) return false;
  try { store?.setItem(SYRINGE_KEY, JSON.stringify({ capacityMl: r.syringe.capacityMl, marks: r.syringe.marks })); return true; }
  catch { return false; }
}
