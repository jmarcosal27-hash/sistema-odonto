// Validação e regras puras das marcas de toxina cadastradas pela clínica. Sem imports de valor: o teste roda direto no Node.
// NENHUM número clínico vive aqui: tudo que é de bula é digitado pela clínica. Os limites abaixo são só de formato (iguais aos do banco).

import type { ToxinBrand, ToxinDilution } from "./types.ts";

export const MAX_BRAND_NAME = 80;
export const MAX_DILUTION_LABEL = 40;
export const MAX_DILUTIONS = 4;
export const MAX_VIAL_UNITS = 100000;
export const MAX_DILUTION_ML = 100;
// Mínimos de sanidade (só evitam números microscópicos que estouram a conta; NÃO são dado clínico). Iguais aos do banco e da calculadora.
export const MIN_VIAL_UNITS = 0.01;
export const MIN_DILUTION_ML = 0.01;
export const MIN_UNIT_FACTOR = 0.01;
export const MAX_UNIT_FACTOR = 100;
export const MAX_NOTES = 500;
export const MAX_VERIFIER = 120;
export const MIN_VERIFIER = 2;

export interface BrandInput { id?: string; name: string; vialUnits: number; dilutions: ToxinDilution[]; unitFactor: number; notes?: string }
export interface CleanBrand { name: string; vialUnits: number; dilutions: ToxinDilution[]; unitFactor: number; notes?: string }

/** Número finito com no máximo `places` casas (tolerante a ruído de ponto flutuante). */
function hasAtMostDecimals(n: number, places: number): boolean {
  const f = 10 ** places;
  return Math.abs(n * f - Math.round(n * f)) < 1e-7;
}

/** Caractere de controle (inclui quebra de linha, tab e nulo). Espelha `~ '[[:cntrl:]]'` do banco. */
const hasControl = (t: string) => /[\u0000-\u001f\u007f-\u009f]/.test(t);

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Valida e normaliza uma marca (textos aparados). Lança Error com mensagem em português. */
export function validateBrand(input: BrandInput): CleanBrand {
  const name = (input?.name ?? "").trim();
  if (!name) throw new Error("Dê um nome à marca.");
  if (name.length > MAX_BRAND_NAME) throw new Error(`O nome da marca pode ter no máximo ${MAX_BRAND_NAME} letras.`);
  if (hasControl(name)) throw new Error("O nome da marca não pode ter quebra de linha nem caracteres invisíveis.");

  if (!isNum(input.vialUnits) || input.vialUnits <= 0) throw new Error("Informe as unidades por frasco (maior que zero), como está na bula.");
  if (input.vialUnits < MIN_VIAL_UNITS) throw new Error(`As unidades por frasco devem ser no mínimo ${String(MIN_VIAL_UNITS).replace(".", ",")}.`);
  if (input.vialUnits > MAX_VIAL_UNITS) throw new Error(`As unidades por frasco podem ser no máximo ${MAX_VIAL_UNITS}.`);
  if (!hasAtMostDecimals(input.vialUnits, 2)) throw new Error("As unidades por frasco aceitam no máximo 2 casas decimais.");

  if (!Array.isArray(input.dilutions) || input.dilutions.length < 1) throw new Error("Cadastre ao menos uma diluição.");
  if (input.dilutions.length > MAX_DILUTIONS) throw new Error(`Cadastre no máximo ${MAX_DILUTIONS} diluições.`);
  const dilutions = input.dilutions.map((d, i): ToxinDilution => {
    const label = (d?.label ?? "").trim();
    if (!label) throw new Error(`Dê um nome à diluição ${i + 1}.`);
    if (label.length > MAX_DILUTION_LABEL) throw new Error(`O nome da diluição pode ter no máximo ${MAX_DILUTION_LABEL} letras.`);
    if (hasControl(label)) throw new Error(`O nome da diluição ${i + 1} não pode ter quebra de linha nem caracteres invisíveis.`);
    if (!isNum(d.ml) || d.ml <= 0) throw new Error(`Informe os mL da diluição "${label}" (maior que zero).`);
    if (d.ml > MAX_DILUTION_ML) throw new Error(`Os mL da diluição "${label}" podem ser no máximo ${MAX_DILUTION_ML}.`);
    if (d.ml < MIN_DILUTION_ML) throw new Error(`Os mL da diluição "${label}" devem ser no mínimo ${String(MIN_DILUTION_ML).replace(".", ",")}.`);
    if (!hasAtMostDecimals(d.ml, 2)) throw new Error(`Os mL da diluição "${label}" aceitam no máximo 2 casas decimais.`);
    return { label, ml: d.ml };
  });
  const seen = new Set<string>();
  for (const d of dilutions) {
    const k = d.label.toLowerCase();
    if (seen.has(k)) throw new Error(`Já existe uma diluição chamada "${d.label}" nesta marca. Use nomes diferentes.`);
    seen.add(k);
  }

  if (!isNum(input.unitFactor)) throw new Error("Informe o fator de equivalência (use 1 se as unidades são iguais).");
  if (input.unitFactor < MIN_UNIT_FACTOR || input.unitFactor > MAX_UNIT_FACTOR) throw new Error(`O fator de equivalência deve ficar entre ${MIN_UNIT_FACTOR} e ${MAX_UNIT_FACTOR}.`);
  if (!hasAtMostDecimals(input.unitFactor, 4)) throw new Error("O fator de equivalência aceita no máximo 4 casas decimais.");

  const notes = (input.notes ?? "").trim();
  if (notes.length > MAX_NOTES) throw new Error(`As observações podem ter no máximo ${MAX_NOTES} letras.`);

  return { name, vialUnits: input.vialUnits, dilutions, unitFactor: input.unitFactor, ...(notes ? { notes } : {}) };
}

/** Nome de quem conferiu: 2 a 120 letras, aparado. */
export function checkVerifier(reviewer: string): string {
  const by = (reviewer ?? "").trim();
  if (by.length < MIN_VERIFIER) throw new Error("Informe o nome de quem está conferindo a marca.");
  if (by.length > MAX_VERIFIER) throw new Error(`O nome de quem conferiu pode ter no máximo ${MAX_VERIFIER} letras.`);
  return by;
}

type Stamp = Pick<ToxinBrand, "verifiedBy" | "verifiedAt">;

/** Conferida = tem quem conferiu E quando (os dois). */
export const isBrandVerified = (b: Partial<Stamp> | null | undefined): boolean => !!(b?.verifiedBy?.trim() && b?.verifiedAt?.trim());

/** Só as marcas conferidas podem entrar na calculadora. */
export const brandsUsable = <T extends Partial<Stamp>>(brands: T[] | null | undefined): T[] => (brands ?? []).filter((b) => isBrandVerified(b));

type Numbers = Pick<CleanBrand, "name" | "vialUnits" | "dilutions" | "unitFactor">;

/** Mesmos números (nome, frasco, diluições, fator)? Decide se editar derruba a conferência. Observações não contam. */
export function sameNumbers(a: Numbers, b: Numbers): boolean {
  if (a.name.trim() !== b.name.trim() || a.vialUnits !== b.vialUnits || a.unitFactor !== b.unitFactor) return false;
  if (a.dilutions.length !== b.dilutions.length) return false;
  return a.dilutions.every((d, i) => d.label.trim() === b.dilutions[i].label.trim() && d.ml === b.dilutions[i].ml);
}

/** Já existe outra marca com esse nome (sem diferenciar maiúsculas)? */
export function nameTaken(brands: Pick<ToxinBrand, "id" | "name">[], name: string, exceptId?: string): boolean {
  const k = name.trim().toLowerCase();
  return brands.some((b) => b.id !== exceptId && b.name.trim().toLowerCase() === k);
}

export const ERR_BRAND_DUPLICATE = "Já existe uma marca com esse nome nesta clínica.";
export const ERR_BRAND_CHANGED = "A marca foi alterada por outra pessoa. Recarregue e confira de novo.";
export const ERR_BRAND_NOT_FOUND = "Marca não encontrada.";
export const ERR_ONLY_CLINICAL = "Só o dono e o dentista cadastram e conferem marcas de toxina.";
