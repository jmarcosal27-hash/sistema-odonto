import assert from "node:assert/strict";
import { anamnesisPrintHref, parsePrintQuery, revisionNumber } from "./anamnesis-links.ts";

assert.equal(anamnesisPrintHref("p1", { recordId: "r1" }), "/pacientes/p1/anamnese/imprimir?ficha=r1");
assert.equal(anamnesisPrintHref("p1", { blankTemplateId: "t 1" }), "/pacientes/p1/anamnese/imprimir?branco=t%201");

assert.deepEqual(parsePrintQuery("?ficha=r1"), { recordId: "r1" });
assert.deepEqual(parsePrintQuery("branco=t1"), { blankTemplateId: "t1" });
assert.deepEqual(parsePrintQuery("?ficha=r1&branco=t1"), { recordId: "r1" });
assert.deepEqual(parsePrintQuery("?ficha=&branco=t1"), { blankTemplateId: "t1" });
assert.equal(parsePrintQuery(""), null);
assert.equal(parsePrintQuery("?x=1"), null);
// ida e volta
assert.deepEqual(parsePrintQuery(anamnesisPrintHref("p", { recordId: "a b/c" }).split("?")[1]), { recordId: "a b/c" });

const recs = [{ id: "a" }, { id: "b", revisionOf: "a" }, { id: "c", revisionOf: "b" }, { id: "x", revisionOf: "y" }, { id: "y", revisionOf: "x" }];
assert.equal(revisionNumber(recs, recs[0]), 0);
assert.equal(revisionNumber(recs, recs[1]), 1);
assert.equal(revisionNumber(recs, recs[2]), 2);
assert.equal(revisionNumber(recs, recs[3]), 1); // ciclo não trava
assert.equal(revisionNumber(recs, { id: "z", revisionOf: "ausente" }), 1);
console.log("anamnesis-links ok");
