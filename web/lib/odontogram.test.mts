// Teste de regressão do odontograma salvo. Rodar: node --experimental-strip-types lib/odontogram.test.mts
import assert from "node:assert/strict";
import { cleanTeeth, sameTeeth, findOdontogramNote, odontogramNoteBody } from "./odontogram.ts";

// dente fora da faixa, condição não-texto e duplicata são descartados; dente vazio some
assert.deepEqual(cleanTeeth({ 16: ["decayed", "decayed"], 99: ["missing"], 26: [], abc: ["x"], 36: [1] }), { 16: ["decayed"] });
assert.deepEqual(cleanTeeth(null), {});
// FDI real: 19, 29, 56, 66, 76, 86, 49 não existem; 55 e 85 existem; condição desconhecida cai
assert.deepEqual(cleanTeeth({ 19: ["decayed"], 29: ["decayed"], 49: ["decayed"], 56: ["decayed"], 86: ["decayed"], 55: ["decayed"], 85: ["implant"], 30: ["decayed"], 1.5: ["decayed"] }), { 55: ["decayed"], 85: ["implant"] });
assert.deepEqual(cleanTeeth({ 16: ["decayed", "inventada", "missing"] }), { 16: ["decayed", "missing"] });

// ida e volta pelo JSON (é o que o localStorage/jsonb fazem) não muda nada
const teeth = cleanTeeth({ 16: ["decayed", "restored"], 26: ["missing"] });
assert.ok(sameTeeth(JSON.parse(JSON.stringify(teeth)), teeth));
// ordem das condições e dente vazio não contam como edição
assert.ok(sameTeeth({ 16: ["restored", "decayed"], 26: ["missing"], 11: [] }, teeth));
assert.ok(!sameTeeth({ 16: ["decayed"] }, teeth));
assert.ok(sameTeeth({}, undefined));

// uma nota de histórico por paciente por dia
const notes = [{ id: "n1", patientId: "p2", date: "2026-11-26", body: odontogramNoteBody("26/11/2026"), createdAt: "", updatedAt: "" }];
assert.equal(findOdontogramNote(notes, "p2", "2026-11-26")?.id, "n1");
assert.equal(findOdontogramNote(notes, "p2", "2026-11-27"), undefined);
assert.equal(findOdontogramNote(notes, "p1", "2026-11-26"), undefined);
console.log("odontogram: ok");
