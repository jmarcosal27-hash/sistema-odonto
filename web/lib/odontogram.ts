// Odontograma salvo por paciente: marcações de condição de cada dente.
// Sem imports de valor de propósito: o teste de regressão roda direto no Node.
import type { ClinicalNote, OdontogramTeeth, ToothCondition } from "./types";

export const ODONTOGRAM_NOTE_PREFIX = "Odontograma atualizado em ";

const FDI_RANGES: [number, number][] = [[11, 18], [21, 28], [31, 38], [41, 48], [51, 55], [61, 65], [71, 75], [81, 85]];
export const isValidTooth = (n: number) => Number.isInteger(n) && FDI_RANGES.some(([a, b]) => n >= a && n <= b);

// Espelha a união ToothCondition de types.ts (o `satisfies` quebra o tsc se divergir).
const CONDITIONS = new Set<string>([
  "healthy", "erupting", "decayed", "failed_restoration", "fractured", "mobile",
  "restored", "has_endodontics", "has_prosthesis", "implant", "impacted", "missing",
] satisfies ToothCondition[]);

/** Normaliza o que vem da tela: só dentes FDI reais, só condições conhecidas, sem duplicatas, sem dentes vazios. */
export function cleanTeeth(input: unknown): OdontogramTeeth {
  const out: OdontogramTeeth = {};
  if (!input || typeof input !== "object") return out;
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    const n = Number(k);
    if (!isValidTooth(n) || !Array.isArray(v)) continue;
    const list = [...new Set(v.filter((c): c is ToothCondition => typeof c === "string" && CONDITIONS.has(c)))];
    if (list.length) out[n] = list;
  }
  return out;
}

/** Igualdade ignorando ordem das condições e dentes vazios. */
export function sameTeeth(a: OdontogramTeeth | undefined, b: OdontogramTeeth | undefined): boolean {
  const norm = (t?: OdontogramTeeth) =>
    JSON.stringify(Object.entries(cleanTeeth(t ?? {})).map(([k, v]) => [k, [...v].sort()]).sort((x, y) => Number(x[0]) - Number(y[0])));
  return norm(a) === norm(b);
}

/** Texto do histórico (uma nota por paciente por dia, para não encher o prontuário a cada dente). */
export const odontogramNoteBody = (dateBR: string) => `${ODONTOGRAM_NOTE_PREFIX}${dateBR}.`;

export const findOdontogramNote = (notes: ClinicalNote[], patientId: string, date: string) =>
  notes.find((n) => n.patientId === patientId && n.date === date && n.body.startsWith(ODONTOGRAM_NOTE_PREFIX));
