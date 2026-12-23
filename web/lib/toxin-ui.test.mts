// Testes de apresentação da calculadora. Números FICTÍCIOS.
import assert from "node:assert/strict";
import { calcDose } from "./toxin.ts";
import { vialLeftover, canShowMark, dilutionKey, findDilution, warningText } from "./toxin-ui.ts";

const syr = { label: "s", capacityMl: 1, marks: 100 };
const dil = { vialUnits: 40, diluentMl: 2, unitFactor: 1 };

{ // normal: mostra o risquinho
  const r = calcDose(dil, syr, 4);
  assert.equal(canShowMark(r), true);
}
{ // não cabe na seringa: não mostra "marque até"
  const r = calcDose(dil, { label: "s", capacityMl: 0.1, marks: 10 }, 4);
  assert.ok(r.warnings.some((w) => w.code === "exceeds_syringe"));
  assert.equal(canShowMark(r), false);
  for (const w of r.warnings) assert.ok(warningText(w, r).length > 10);
}
{ // maior que o frasco
  const r = calcDose(dil, { label: "s", capacityMl: 20, marks: 1000 }, 50);
  assert.ok(r.warnings.some((w) => w.code === "exceeds_vial"));
  assert.equal(canShowMark(r), false);
}
{ // volume menor que um risquinho
  const r = calcDose(dil, syr, 0.1);
  assert.ok(r.warnings.some((w) => w.code === "tiny_volume"));
  assert.equal(canShowMark(r), false);
}
{ // erro de arredondamento alto: ainda mostra, mas com aviso
  const r = calcDose(dil, { label: "s", capacityMl: 1, marks: 10 }, 0.7);
  assert.ok(r.warnings.some((w) => w.code === "rounding_error_high"));
  assert.match(warningText(r.warnings.find((w) => w.code === "rounding_error_high")!, r), /%/);
}
{ // entrada inválida
  const r = calcDose(dil, syr, 0);
  assert.equal(canShowMark(r), false);
  assert.equal(r.ok, false);
}
{ // canShowMark e exatamente !blocking (sem lógica duplicada)
  for (const d of [0, 0.1, 0.7, 4, 50]) for (const sy of [syr, { label: "s", capacityMl: 0.1, marks: 10 }]) {
    const r = calcDose(dil, sy, d);
    assert.equal(canShowMark(r), r.ok && !r.blocking);
  }
}
{ // chave de diluição
  const b = { id: "1", name: "n", vialUnits: 10, unitFactor: 1, createdAt: "", dilutions: [{ label: "A", ml: 1 }, { label: "A", ml: 2 }] };
  assert.equal(findDilution(b, dilutionKey({ label: "A", ml: 2 }))?.ml, 2);
  assert.equal(findDilution(b, dilutionKey({ label: "A", ml: 3 })), undefined);
  assert.equal(findDilution(undefined, "x"), undefined);
}
assert.equal(vialLeftover(25, 1, 40), 15);
assert.equal(vialLeftover(55, 2, 40), 25);
assert.equal(vialLeftover(80, 2, 40), 0);
assert.equal(vialLeftover(0.1 + 0.2, 1, 1), 0.7);
assert.equal(vialLeftover(10, 0, 40), 0);
assert.equal(vialLeftover(NaN, 1, 40), 0);
console.log("toxin-ui: ok");
