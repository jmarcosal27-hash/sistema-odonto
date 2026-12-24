// Marcas, frascos e diluições prontos para a calculadora HOF.
// ATENÇÃO: lidos do app de referência da cliente em 2026-12-24, NÃO conferidos com as bulas.
// A dentista responsável precisa conferir esta tabela antes de publicar.

export type Recon = "seca" | "molhada";
export type Vial = { units: number; ml: Record<Recon, number> };
export type Preset = { name: string; factor: number; vials: Vial[] };

const v = (units: number, seca: number): Vial => ({ units, ml: { seca, molhada: seca * 2 } });
const U50 = v(50, 0.5), U100 = v(100, 1), U200 = v(200, 2);

/** `factor`: unidades da marca para 1 unidade padrão. */
export const TOXIN_PRESETS: Preset[] = [
  { name: "Botox", factor: 1, vials: [U50, U100, U200] },
  { name: "Xeomin", factor: 1, vials: [U100, U200] },
  { name: "Botulift", factor: 1, vials: [U50, U100, U200] },
  { name: "Botulim", factor: 1, vials: [U50, U100, U200] },
  { name: "Prosigne", factor: 1, vials: [U50, U100] },
  { name: "Nabota", factor: 1, vials: [U100] },
  { name: "Letybo", factor: 1, vials: [U50, U100, U200] },
  { name: "Dysport", factor: 2.5, vials: [v(300, 1.2), v(500, 2)] },
];

/** Seringas; a de 1 mL existe com risquinho de 1 em 1 (100) ou de 2 em 2 (50). */
export const SYRINGES = [
  { id: "0.3", label: "0,3 mL", capacityMl: 0.3, marks: 30 },
  { id: "0.5", label: "0,5 mL", capacityMl: 0.5, marks: 50 },
  { id: "1", label: "1 mL", capacityMl: 1, marks: 100 },
] as const;
