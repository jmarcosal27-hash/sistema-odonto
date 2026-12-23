// Calculo puro de diluicao e uso de toxina botulinica.
// Nenhum dado clinico embutido: marca, volumes, fatores e validade vem sempre da entrada.
// As unicas constantes aqui sao limites de sanidade de entrada e tolerancias numericas.
// Sem imports de valor, sem rede, sem Date.now.

export type Syringe = { label: string; capacityMl: number; marks: number };
export type DilutionInput = { vialUnits: number; diluentMl: number; unitFactor: number };
export type Warning = {
  code: "exceeds_syringe" | "exceeds_vial" | "rounding_error_high" | "tiny_volume" | "invalid_input";
  message: string;
};
export type DoseResult = {
  ok: boolean;
  brandUnits: number;
  ml: number;
  marks: number;
  roundedMarks: number;
  roundedMl: number;
  roundedBrandUnits: number;
  errorPct: number;
  fitsSyringe: boolean;
  warnings: Warning[];
};
export type VialLife = { reconstitutedAt: string; hours: number };

// Limites de sanidade de entrada (nao sao doses).
const MAX_VIAL_UNITS = 100000;
const MAX_DILUENT_ML = 100;
const MAX_CAPACITY_ML = 20;
const MAX_MARKS = 1000;
const MAX_DESIRED = 100000;
const MIN_FACTOR = 0.01;
const MAX_FACTOR = 100;
// Aviso quando o arredondamento ao risquinho muda a dose em mais que isso (%).
const ROUNDING_WARN_PCT = 5;
// Tolerancia para x,5 que o ponto flutuante deixou em x,4999999999.
const EPS = 1e-9;

/** Remove ruido de ponto flutuante (0,1+0,2 -> 0,3). */
function clean(x: number): number {
  return Number(x.toPrecision(12));
}

function posFinite(x: unknown): x is number {
  return typeof x === "number" && Number.isFinite(x) && x > 0;
}

/** Metade para cima, deterministico, tolerante a ruido de ponto flutuante. */
function roundHalfUp(x: number): number {
  return Math.floor(x + 0.5 + EPS);
}

function validInput(i: DilutionInput, s: Syringe): boolean {
  return (
    !!i && !!s &&
    posFinite(i.vialUnits) && i.vialUnits <= MAX_VIAL_UNITS &&
    posFinite(i.diluentMl) && i.diluentMl <= MAX_DILUENT_ML &&
    posFinite(i.unitFactor) && i.unitFactor >= MIN_FACTOR && i.unitFactor <= MAX_FACTOR &&
    posFinite(s.capacityMl) && s.capacityMl <= MAX_CAPACITY_ML &&
    Number.isInteger(s.marks) && s.marks >= 1 && s.marks <= MAX_MARKS
  );
}

/** Unidades da marca por mL = vialUnits / diluentMl. Entrada invalida -> 0. */
export function concentration(i: DilutionInput): number {
  if (!i || !posFinite(i.vialUnits) || !posFinite(i.diluentMl)) return 0;
  return clean(i.vialUnits / i.diluentMl);
}

function invalid(message: string): DoseResult {
  return {
    ok: false, brandUnits: 0, ml: 0, marks: 0, roundedMarks: 0, roundedMl: 0,
    roundedBrandUnits: 0, errorPct: 0, fitsSyringe: false,
    warnings: [{ code: "invalid_input", message }],
  };
}

/**
 * Dose desejada (unidades do protocolo) -> unidades da marca, mL e risquinhos.
 * ok = entrada valida (avisos nao tornam ok falso). Nunca lanca.
 */
export function calcDose(input: DilutionInput, syringe: Syringe, desiredUnits: number): DoseResult {
  try {
    if (!posFinite(desiredUnits) || desiredUnits > MAX_DESIRED) return invalid("Dose desejada invalida.");
    if (!validInput(input, syringe)) return invalid("Dados de diluicao ou seringa invalidos.");
    const { vialUnits, diluentMl, unitFactor } = input;
    const { capacityMl, marks: nMarks } = syringe;

    const brandUnits = clean(desiredUnits * unitFactor);
    // Uma unica divisao de produtos para minimizar erro acumulado.
    const exactMarks = (desiredUnits * unitFactor * diluentMl * nMarks) / (vialUnits * capacityMl);
    const ml = clean((desiredUnits * unitFactor * diluentMl) / vialUnits);
    const marks = clean(exactMarks);
    const roundedMarks = roundHalfUp(marks);
    const roundedMl = clean((roundedMarks * capacityMl) / nMarks);
    const roundedBrandUnits = clean((roundedMarks * capacityMl * vialUnits) / (nMarks * diluentMl));
    const errorPct = marks > 0 ? clean(((roundedMarks - marks) / marks) * 100) : 0;
    const fitsSyringe = ml <= capacityMl;

    const warnings: Warning[] = [];
    if (!fitsSyringe) warnings.push({ code: "exceeds_syringe", message: "Volume maior que a capacidade da seringa." });
    if (brandUnits > vialUnits) warnings.push({ code: "exceeds_vial", message: "Dose maior que as unidades do frasco." });
    if (Math.abs(errorPct) > ROUNDING_WARN_PCT) {
      warnings.push({ code: "rounding_error_high", message: `Arredondamento ao risquinho altera o volume em ${formatPct(errorPct)}.` });
    }
    if (marks < 1) warnings.push({ code: "tiny_volume", message: "Volume menor que um risquinho da seringa." });

    return { ok: true, brandUnits, ml, marks, roundedMarks, roundedMl, roundedBrandUnits, errorPct, fitsSyringe, warnings };
  } catch {
    return invalid("Nao foi possivel calcular.");
  }
}

/** Soma das doses (com unitFactor) e quantos frascos. Pontos invalidos nao entram na soma. */
export function vialPlan(
  input: DilutionInput,
  syringe: Syringe,
  desiredUnitsList: number[],
): { totalBrandUnits: number; vialUnitsLeft: number; vialsNeeded: number; perPoint: DoseResult[] } {
  const list = Array.isArray(desiredUnitsList) ? desiredUnitsList : [];
  const perPoint = list.map((d) => calcDose(input, syringe, d));
  const total = clean(perPoint.reduce((a, r) => a + (r.ok ? r.brandUnits : 0), 0));
  const vial = input && posFinite(input.vialUnits) ? input.vialUnits : 0;
  const vialUnitsLeft = vial > 0 ? clean(Math.max(0, vial - total)) : 0;
  const vialsNeeded = vial > 0 && total > 0 ? Math.ceil(clean(total / vial)) : 0;
  return { totalBrandUnits: total, vialUnitsLeft, vialsNeeded, perPoint };
}

/** ISO de validade = reconstituicao + horas (parametro). Entrada invalida -> "". */
export function vialExpiry(reconstitutedAtISO: string, hours: number): string {
  const t = Date.parse(reconstitutedAtISO);
  if (!Number.isFinite(t) || !posFinite(hours)) return "";
  const end = t + Math.round(hours * 3600000);
  const d = new Date(end);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

/** Unidades restantes, nunca negativas. */
export function vialRemaining(units: number, used: number): number {
  if (!Number.isFinite(units) || !Number.isFinite(used)) return 0;
  return clean(Math.max(0, units - used));
}

/** Vencido quando agora >= validade. Datas invalidas contam como vencido (lado seguro). */
export function isVialExpired(expiresAtISO: string, nowISO: string): boolean {
  const e = Date.parse(expiresAtISO);
  const n = Date.parse(nowISO);
  if (!Number.isFinite(e) || !Number.isFinite(n)) return true;
  return n >= e;
}

function fixedHalfUp(x: number, digits: number): string {
  const f = 10 ** digits;
  const v = Math.floor(clean(Math.abs(x)) * f + 0.5 + EPS) / f;
  return v.toFixed(digits).replace(".", ",");
}

/** pt-BR, virgula: 3 casas abaixo de 1 mL, 2 casas a partir de 1 mL. */
export function formatMl(ml: number): string {
  if (!Number.isFinite(ml)) return "0,00";
  const s = fixedHalfUp(ml, Math.abs(ml) < 1 ? 3 : 2);
  return ml < 0 && /[1-9]/.test(s) ? `-${s}` : s;
}

/** Ate 2 casas, sem zeros a direita, virgula decimal, sem separador de milhar. */
export function formatUnits(u: number): string {
  if (!Number.isFinite(u)) return "0";
  const s = fixedHalfUp(u, 2);
  const t = s.includes(",") ? s.replace(/0+$/, "").replace(/,$/, "") : s;
  return u < 0 && /[1-9]/.test(t) ? `-${t}` : t;
}

/** 1 casa, com sinal explicito (+/-); zero sem sinal. */
export function formatPct(p: number): string {
  if (!Number.isFinite(p)) return "0,0%";
  const s = fixedHalfUp(p, 1);
  if (!/[1-9]/.test(s)) return "0,0%";
  return `${p < 0 ? "-" : "+"}${s}%`;
}
