// Textos e regras de apresentação da calculadora de toxina. Sem números clínicos: tudo vem da marca cadastrada.
import type { DoseResult, Warning } from "./toxin.ts";
import { formatMl, formatPct, formatUnits } from "./toxin.ts";
import type { ToxinBrand, ToxinDilution } from "./types.ts";

/** Aviso em português com acento, a partir do código (as mensagens da conta não têm acento). */
export function warningText(w: Warning, r: DoseResult): string {
  switch (w.code) {
    case "exceeds_syringe": return `O volume (${formatMl(r.ml)} mL) é maior que a capacidade da seringa. Use outra seringa ou divida a dose.`;
    case "exceeds_vial": return `A dose (${formatUnits(r.brandUnits)} unidades da marca) é maior que as unidades de um frasco. Confira o que foi digitado.`;
    case "rounding_error_high": return `O risquinho mais próximo muda a dose em ${formatPct(r.errorPct)}. Considere outra seringa, com mais risquinhos.`;
    case "tiny_volume": return "O volume é menor que um risquinho da seringa. Não dá para medir com precisão nesta seringa.";
    case "invalid_input": return "Algum dado está inválido. Confira marca, diluição, seringa e dose.";
  }
}

/** Pode mostrar "marque até o risquinho"? Não mostra quando a leitura seria enganosa. */
export function canShowMark(r: DoseResult): boolean {
  if (!r.ok) return false;
  return !r.warnings.some((w) => w.code === "exceeds_syringe" || w.code === "exceeds_vial" || w.code === "tiny_volume") && r.roundedMarks >= 1;
}

/** Chave estável de uma diluição (rótulo + mL), para a escolha não trocar sozinha se a marca for editada. */
export const dilutionKey = (d: ToxinDilution) => `${d.label}\u0000${d.ml}`;

export const findDilution = (b: ToxinBrand | undefined, key: string): ToxinDilution | undefined => b?.dilutions.find((d) => dilutionKey(d) === key);

/** Sobra no último frasco aberto: frascos necessários x unidades do frasco - total usado. (vialPlan.vialUnitsLeft só vale para 1 frasco.) */
export function vialLeftover(totalBrandUnits: number, vialsNeeded: number, vialUnits: number): number {
  if (!(vialUnits > 0) || !(vialsNeeded > 0) || !Number.isFinite(totalBrandUnits)) return 0;
  return Math.max(0, Number((vialsNeeded * vialUnits - totalBrandUnits).toPrecision(12)));
}
