import assert from "node:assert/strict";
import { TOXIN_PRESETS } from "./toxin-presets.ts";
import { calcDose } from "./toxin.ts";

const marks = (name: string, units: number, recon: "seca" | "molhada", n: number, dose: number) => {
  const p = TOXIN_PRESETS.find((x) => x.name === name)!, vial = p.vials.find((x) => x.units === units)!;
  return calcDose({ vialUnits: units, diluentMl: vial.ml[recon], unitFactor: p.factor }, { label: "1 mL", capacityMl: 1, marks: n }, dose).marks;
};
// mesmos resultados vistos no app de referência
assert.equal(marks("Dysport", 300, "seca", 100, 4), 4);
assert.equal(marks("Dysport", 300, "seca", 100, 3.5), 3.5);
assert.equal(marks("Botox", 100, "molhada", 100, 3.5), 7);
assert.equal(marks("Botox", 100, "molhada", 50, 3.5), 3.5); // seringa de 2 em 2
assert.equal(marks("Dysport", 500, "molhada", 100, 4), 8);
console.log("toxin-presets ok");
