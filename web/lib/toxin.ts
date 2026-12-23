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
/**
 * Resultado de calcDose. ATENCAO: ha dois grupos de campos parecidos.
 *  - "IDEAL" (exato, sem arredondar): brandUnits, ml, marks. E o que a conta pede, NAO e o que a seringa entrega.
 *  - "ENTREGUE" (o que a seringa realmente entrega ao puxar ate o risquinho inteiro): roundedMarks, roundedMl, roundedBrandUnits.
 * Para o usuario puxar a seringa, usar sempre o grupo ENTREGUE, junto com errorPct.
 */
export type DoseResult = {
  /** Entrada valida (avisos nao tornam ok falso). */
  ok: boolean;
  /** IDEAL: unidades da marca pedidas (dose desejada x fator). */
  brandUnits: number;
  /** IDEAL: volume exato em mL. */
  ml: number;
  /** IDEAL: risquinhos exatos (fracionario, ex.: 2,5). NAO e o risquinho a puxar. */
  marks: number;
  /** ENTREGUE: risquinho inteiro a puxar (o ideal arredondado, metade para cima). */
  roundedMarks: number;
  /** ENTREGUE: mL que a seringa tem ate esse risquinho. */
  roundedMl: number;
  /** ENTREGUE: unidades da marca realmente entregues nesse risquinho. */
  roundedBrandUnits: number;
  /** Diferenca percentual entre o entregue e o ideal ((roundedMarks - marks) / marks). */
  errorPct: number;
  fitsSyringe: boolean;
  warnings: Warning[];
  /**
   * true = NAO mostrar "puxe ate o risquinho": entrada invalida, nao cabe na seringa, passa do frasco,
   * volume menor que um risquinho, ou risquinho arredondado menor que 1.
   */
  blocking: boolean;
};
export type VialLife = { reconstitutedAt: string; hours: number };

// Limites de sanidade de entrada (nao sao doses).
const MAX_VIAL_UNITS = 100000;
const MAX_DILUENT_ML = 100;
const MAX_CAPACITY_ML = 20;
// Minimos de sanidade: so evitam numeros microscopicos (1e-320) que estouram a conta. NAO sao dado clinico.
export const MIN_VIAL_UNITS = 0.01;
export const MIN_DILUENT_ML = 0.01;
export const MIN_CAPACITY_ML = 0.01;
// Teto de horas de validade do frasco: so sanidade de entrada (1 ano), nao e regra clinica.
export const MAX_VIAL_HOURS = 24 * 365;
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

/** Diluicao e seringa dentro dos limites de sanidade? (usado tambem pelo plano de frasco) */
export function validInput(i: DilutionInput, s: Syringe): boolean {
  return (
    !!i && !!s &&
    posFinite(i.vialUnits) && i.vialUnits >= MIN_VIAL_UNITS && i.vialUnits <= MAX_VIAL_UNITS &&
    posFinite(i.diluentMl) && i.diluentMl >= MIN_DILUENT_ML && i.diluentMl <= MAX_DILUENT_ML &&
    posFinite(i.unitFactor) && i.unitFactor >= MIN_FACTOR && i.unitFactor <= MAX_FACTOR &&
    posFinite(s.capacityMl) && s.capacityMl >= MIN_CAPACITY_ML && s.capacityMl <= MAX_CAPACITY_ML &&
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
    warnings: [{ code: "invalid_input", message }], blocking: true,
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

    const nums = [brandUnits, ml, marks, roundedMarks, roundedMl, roundedBrandUnits, errorPct];
    if (!nums.every((n) => Number.isFinite(n))) return invalid("Nao foi possivel calcular com esses numeros.");
    const blocking = warnings.some((w) => w.code === "exceeds_syringe" || w.code === "exceeds_vial" || w.code === "tiny_volume") || roundedMarks < 1;
    return { ok: true, brandUnits, ml, marks, roundedMarks, roundedMl, roundedBrandUnits, errorPct, fitsSyringe, warnings, blocking };
  } catch {
    return invalid("Nao foi possivel calcular.");
  }
}

export type VialPlanResult = {
  /** Soma das unidades DESEJADAS (brandUnits, valor ideal) dos pontos calculados. Pontos com ok=false nao entram. */
  totalBrandUnits: number;
  /** Soma do que a seringa REALMENTE entrega (roundedBrandUnits) dos mesmos pontos. Usar para o plano de frasco. */
  deliveredBrandUnits: number;
  /** Unidades que sobram em UM frasco (so vale para 1 frasco). null quando allOk e falso: nao e confiavel. */
  vialUnitsLeft: number | null;
  /** Frascos necessarios. 0 SO quando a lista e realmente vazia; null quando allOk e falso: nao e confiavel. */
  vialsNeeded: number | null;
  perPoint: DoseResult[];
  /** Pontos que nao puderam ser calculados (ok=false). Tambem conta todos os pontos se a diluicao/seringa e invalida. */
  invalidCount: number;
  /** Pontos calculados, mas com resultado bloqueado ("nao use como esta"): nao cabe na seringa, passa do frasco etc. */
  blockedCount: number;
  /** true so quando diluicao/seringa sao validas E nenhum ponto e invalido ou bloqueado. Se false, a contagem de frascos nao e confiavel. */
  allOk: boolean;
};

/**
 * Soma das doses (com unitFactor) e quantos frascos. A soma de frascos usa as unidades DESEJADAS (brandUnits);
 * deliveredBrandUnits traz o que a seringa de fato entrega. Pontos invalidos nao entram na soma e tiram allOk.
 */
export function vialPlan(
  input: DilutionInput,
  syringe: Syringe,
  desiredUnitsList: number[],
): VialPlanResult {
  const list = Array.isArray(desiredUnitsList) ? desiredUnitsList : [];
  const perPoint = list.map((d) => calcDose(input, syringe, d));
  const total = clean(perPoint.reduce((a, r) => a + (r.ok ? r.brandUnits : 0), 0));
  const delivered = clean(perPoint.reduce((a, r) => a + (r.ok ? r.roundedBrandUnits : 0), 0));
  const invalidCount = perPoint.filter((r) => !r.ok).length;
  const blockedCount = perPoint.filter((r) => r.ok && r.blocking).length;
  const allOk = validInput(input, syringe) && invalidCount === 0 && blockedCount === 0;
  const vial = input && posFinite(input.vialUnits) ? input.vialUnits : 0;
  if (!allOk) {
    return { totalBrandUnits: total, deliveredBrandUnits: delivered, vialUnitsLeft: null, vialsNeeded: list.length ? null : 0, perPoint, invalidCount, blockedCount, allOk };
  }
  const vialUnitsLeft = vial > 0 ? clean(Math.max(0, vial - total)) : 0;
  const vialsNeeded = vial > 0 && total > 0 ? Math.ceil(clean(total / vial)) : 0;
  return { totalBrandUnits: total, deliveredBrandUnits: delivered, vialUnitsLeft, vialsNeeded, perPoint, invalidCount, blockedCount, allOk };
}

const ISO_STRICT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:?\d{2})$/;

/** ISO estrito COM fuso -> ms desde 1970; qualquer outra coisa (ou data que nao existe, como 30/02 e T24:00) -> null. */
function parseStrictISO(s: unknown): number | null {
  if (typeof s !== "string") return null;
  const m = ISO_STRICT.exec(s);
  if (!m) return null;
  const [y, mo, d, h, mi] = [m[1], m[2], m[3], m[4], m[5]].map(Number);
  const sec = m[6] === undefined ? 0 : Number(m[6]);
  const ms = m[7] === undefined ? 0 : Math.floor(Number(`0.${m[7]}`) * 1000);
  let offMin = 0;
  if (m[8] !== "Z") {
    const digits = m[8].slice(1).replace(":", "");
    const oh = Number(digits.slice(0, 2)), om = Number(digits.slice(2, 4));
    if (oh > 23 || om > 59) return null;
    offMin = (m[8][0] === "-" ? -1 : 1) * (oh * 60 + om);
  }
  if (mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59 || sec > 59) return null;
  const dt = new Date(0);
  dt.setUTCFullYear(y, mo - 1, d);
  dt.setUTCHours(h, mi, sec, ms);
  // Ida e volta: o calendario nao pode ter "consertado" nada (30/02 viraria 02/03).
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  const t = dt.getTime() - offMin * 60000;
  return Number.isFinite(t) ? t : null;
}

/** ISO de validade = reconstituicao + horas (parametro). So aceita ISO estrito com fuso; horas em (0, MAX_VIAL_HOURS]. Qualquer outra coisa -> "". */
export function vialExpiry(reconstitutedAtISO: string, hours: number): string {
  const t = parseStrictISO(reconstitutedAtISO);
  if (t === null || !posFinite(hours) || hours > MAX_VIAL_HOURS) return "";
  const d = new Date(t + Math.round(hours * 3600000));
  if (Number.isNaN(d.getTime()) || d.getUTCFullYear() > 9999 || d.getUTCFullYear() < 1000) return "";
  return d.toISOString();
}

/** Unidades restantes, nunca negativas. */
export function vialRemaining(units: number, used: number): number {
  if (!Number.isFinite(units) || !Number.isFinite(used)) return 0;
  return clean(Math.max(0, units - used));
}

/** Vencido quando agora >= validade. So ISO estrito com fuso; qualquer valor invalido (nos DOIS parametros) conta como vencido (lado seguro). */
export function isVialExpired(expiresAtISO: string, nowISO: string): boolean {
  const e = parseStrictISO(expiresAtISO);
  const n = parseStrictISO(nowISO);
  if (e === null || n === null) return true;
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

/** 1 casa, com sinal explicito (+ ou \u2212, o sinal de menos de verdade); zero sem sinal. */
export function formatPct(p: number): string {
  if (!Number.isFinite(p)) return "0,0%";
  const s = fixedHalfUp(p, 1);
  if (!/[1-9]/.test(s)) return "0,0%";
  return `${p < 0 ? "\u2212" : "+"}${s}%`;
}
