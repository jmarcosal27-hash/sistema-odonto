// Testes de leitura de números, seringa e formulário de marca. Todos os números e nomes aqui são FICTÍCIOS.
import assert from "node:assert/strict";
import { parseDecimal, parseWhole, toFieldText } from "./num-input.ts";
import { SYRINGE_KEY, loadSyringe, readSyringe, saveSyringe } from "./toxin-syringe.ts";
import { emptyBrandForm, parseBrandForm } from "./toxin-form.ts";

// parseDecimal: vírgula e ponto, rejeita o resto
assert.equal(parseDecimal("0,5"), 0.5);
assert.equal(parseDecimal("0.5"), 0.5);
assert.equal(parseDecimal(" 12 "), 12);
assert.equal(parseDecimal(",5"), 0.5);
assert.equal(parseDecimal("3,"), 3);
for (const bad of ["", "  ", "abc", "-1", "1e3", "1,2,3", "1.000,5", "1 5", "Infinity", "NaN", "0x10", "+2", "1,5e2", "9".repeat(20)]) assert.equal(parseDecimal(bad), null, bad);
assert.equal(parseDecimal(undefined), null);
assert.equal(parseDecimal(null), null);
assert.equal(parseWhole("40"), 40);
for (const bad of ["4,5", "4.5", "4,", "", "-4", "1e2", "x"]) assert.equal(parseWhole(bad), null, bad);
assert.equal(toFieldText(2.5), "2,5");
assert.equal(toFieldText(NaN), "");

// readSyringe
{
  const r = readSyringe({ capacity: "0,7", marks: "35" });
  assert.equal(r.ok, true);
  if (r.ok) { assert.equal(r.syringe.capacityMl, 0.7); assert.equal(r.syringe.marks, 35); }
  const bad = readSyringe({ capacity: "", marks: "3,5" });
  assert.equal(bad.ok, false);
  if (!bad.ok) { assert.ok(bad.capacityError); assert.ok(bad.marksError); }
  assert.equal(readSyringe({ capacity: "0", marks: "10" }).ok, false);
  assert.equal(readSyringe({ capacity: "21", marks: "10" }).ok, false);
  assert.equal(readSyringe({ capacity: "0,009", marks: "10" }).ok, false);
  assert.equal(readSyringe({ capacity: "0,01", marks: "10" }).ok, true);
  assert.equal(readSyringe({ capacity: "1", marks: "0" }).ok, false);
  assert.equal(readSyringe({ capacity: "1", marks: "1001" }).ok, false);
}

// memória da seringa: guarda só capacidade e risquinhos
{
  const mem = new Map<string, string>();
  const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  assert.equal(loadSyringe(store), null);
  assert.equal(saveSyringe(store, { capacity: "0,3", marks: "30" }), true);
  assert.deepEqual(JSON.parse(mem.get(SYRINGE_KEY)!), { capacityMl: 0.3, marks: 30 });
  assert.deepEqual(loadSyringe(store), { capacity: "0,3", marks: "30" });
  assert.equal(saveSyringe(store, { capacity: "abc", marks: "30" }), false);
  assert.deepEqual(loadSyringe(store), { capacity: "0,3", marks: "30" });
  mem.set(SYRINGE_KEY, "{lixo");
  assert.equal(loadSyringe(store), null);
  mem.set(SYRINGE_KEY, JSON.stringify({ capacityMl: "1", marks: 10, dose: 5 }));
  assert.equal(loadSyringe(store), null);
  mem.set(SYRINGE_KEY, JSON.stringify({ capacityMl: -1, marks: 10 }));
  assert.equal(loadSyringe(store), null);
  assert.equal(loadSyringe(null), null);
  assert.equal(saveSyringe({ getItem: () => null, setItem: () => { throw new Error("cheio"); } }, { capacity: "1", marks: "10" }), false);
}

// formulário de marca
{
  const empty = parseBrandForm(emptyBrandForm());
  assert.equal(empty.ok, false);
  if (!empty.ok) { assert.ok(empty.errors.name); assert.ok(empty.errors.vialUnits); assert.ok(empty.errors.dilutions[0].label); assert.ok(empty.errors.dilutions[0].ml); assert.equal(empty.errors.unitFactor, undefined); }

  const good = parseBrandForm({ name: " Marca Teste Fictícia ", vialUnits: "37,5", unitFactor: "1", notes: "", dilutions: [{ label: "Diluição A", ml: "1,5" }, { label: "Diluição B", ml: "2" }] }, "abc");
  assert.equal(good.ok, true);
  if (good.ok) { assert.equal(good.input.id, "abc"); assert.equal(good.input.vialUnits, 37.5); assert.equal(good.input.dilutions[0].ml, 1.5); }

  const text = parseBrandForm({ name: "M", vialUnits: "abc", unitFactor: "1e2", notes: "", dilutions: [{ label: "A", ml: "x" }] });
  assert.equal(text.ok, false);
  if (!text.ok) { assert.ok(text.errors.vialUnits); assert.ok(text.errors.unitFactor); assert.ok(text.errors.dilutions[0].ml); assert.equal(text.errors.dilutions[0].label, undefined); }

  const second = parseBrandForm({ name: "M", vialUnits: "10", unitFactor: "1", notes: "", dilutions: [{ label: "A", ml: "1" }, { label: "", ml: "2" }] });
  assert.equal(second.ok, false);
  if (!second.ok) { assert.equal(second.errors.dilutions[0].label, undefined); assert.match(second.errors.dilutions[1].label ?? "", /2/); }

  const zero = parseBrandForm({ name: "M", vialUnits: "0", unitFactor: "0", notes: "", dilutions: [{ label: "A", ml: "0" }] });
  assert.equal(zero.ok, false);
  if (!zero.ok) { assert.ok(zero.errors.vialUnits); assert.ok(zero.errors.unitFactor); assert.ok(zero.errors.dilutions[0].ml); }

  const five = parseBrandForm({ name: "M", vialUnits: "10", unitFactor: "1", notes: "", dilutions: [1, 2, 3, 4, 5].map((n) => ({ label: `D${n}`, ml: "1" })) });
  assert.equal(five.ok, false);
  if (!five.ok) assert.ok(five.errors.list);
}
console.log("toxin-input: ok");
