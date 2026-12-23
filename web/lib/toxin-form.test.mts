// Testes do aviso do fator e da conferência por redigitação. Números FICTÍCIOS.
import assert from "node:assert/strict";
import { FACTOR_STRONG_WARN_FACTOR, factorLevel, typedMatches, verifyCheck } from "./toxin-form.ts";

// fator: 1 não avisa; diferente de 1 pede conferência; muito longe de 1 avisa mais forte; inválido não avisa (o campo já erra)
assert.equal(FACTOR_STRONG_WARN_FACTOR, 10);
for (const t of ["1", "1,0", "1.00", " 1 "]) assert.equal(factorLevel(t), "none", t);
for (const t of ["", "  ", "abc", "-2", "0", "1e3"]) assert.equal(factorLevel(t), "none", t);
for (const t of ["2,5", "0,5", "10", "0,1", "3.2"]) assert.equal(factorLevel(t), "check", t);
for (const t of ["10,01", "11", "100", "0,05", "0,09"]) assert.equal(factorLevel(t), "strong", t);

// typedMatches: vírgula ou ponto; vazio, texto e número errado são distintos
assert.equal(typedMatches("2,5", 2.5), "ok");
assert.equal(typedMatches("2.5", 2.5), "ok");
assert.equal(typedMatches(" 50 ", 50), "ok");
assert.equal(typedMatches("", 50), "empty");
assert.equal(typedMatches("   ", 50), "empty");
assert.equal(typedMatches("abc", 50), "invalid");
assert.equal(typedMatches("5", 50), "wrong");
assert.equal(typedMatches("2,6", 2.5), "wrong");
assert.equal(typedMatches("0,1", 0.1), "ok");

// verifyCheck: só libera com tudo igual; lista o que falta
const brand = { vialUnits: 40, dilutions: [{ label: "Padrão", ml: 2 }, { label: "Concentrada", ml: 1.5 }] };
{
  const r = verifyCheck(brand, { vialUnits: "", dilutions: ["", ""] });
  assert.equal(r.ok, false);
  assert.equal(r.missing.length, 3);
  assert.ok(r.missing[0].includes("unidades por frasco"));
  assert.ok(r.missing[1].includes("Padrão") && r.missing[2].includes("Concentrada"));
}
{
  const r = verifyCheck(brand, { vialUnits: "40", dilutions: ["2", "1,6"] });
  assert.equal(r.ok, false);
  assert.deepEqual(r.dilutions, ["ok", "wrong"]);
  assert.equal(r.missing.length, 1);
  assert.ok(r.missing[0].includes("não confere"));
}
{
  const r = verifyCheck(brand, { vialUnits: "40,0", dilutions: ["2,0", "1.5"] });
  assert.equal(r.ok, true);
  assert.deepEqual(r.missing, []);
}
assert.equal(verifyCheck(brand, { vialUnits: "40", dilutions: ["2"] }).ok, false); // lista curta: a faltante conta como vazia
assert.equal(verifyCheck(brand, { vialUnits: "x", dilutions: ["2", "1,5"] }).vial, "invalid");

console.log("toxin-form: ok");
