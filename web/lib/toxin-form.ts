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
