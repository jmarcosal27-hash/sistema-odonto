import assert from "node:assert/strict";
import { cleanDose, doseProblem, cleanMarks, checkHofItem, markDoses, totalDose, pointsWithoutDose, setDose, doseSummary, looksLikeToxin } from "./hof.ts";
import type { HofShape, PlanItem } from "./types.ts";

const pt = (id: string, dose?: unknown): HofShape => ({ id, kind: "point", points: [[10, 20]], ...(dose === undefined ? {} : { dose: dose as number }) });

// soma sem erro de ponto flutuante
assert.equal(totalDose([pt("a", 0.1), pt("b", 0.2)]), 0.3);
assert.equal(totalDose([pt("a", 0.1), pt("b", 0.2), pt("c", 0.7)]), 1);

// dose inválida descartada; válida arredondada
const cleaned = cleanMarks([pt("a", 0), pt("b", -1), pt("c", NaN), pt("d", Infinity), pt("e", "4"), pt("f", 10000), pt("g", 2.35), pt("h", 0.5), pt("i", 4)]);
assert.deepEqual(cleaned.map((m) => m.dose), [undefined, undefined, undefined, undefined, undefined, undefined, 2.35, 0.5, 4]);
assert.ok(!("dose" in cleaned[0]));
assert.equal(cleanMarks([pt("m", 9999)])[0].dose, 9999);

// setas e linhas ignoram dose
const arrow = { id: "s", kind: "arrow", points: [[0, 0], [5, 5]], dose: 5 } as HofShape;
assert.ok(!("dose" in cleanMarks([arrow])[0]));
assert.equal(totalDose([arrow]), 0);
assert.deepEqual(markDoses([arrow, pt("a", 3)]), [3]);
assert.equal(pointsWithoutDose([arrow, pt("a", 3), pt("b")]), 1);

// marcas antigas continuam iguais
assert.deepEqual(cleanMarks([pt("a")]), [{ id: "a", kind: "point", points: [[10, 20]] }]);

// 100 marcas ok, 101 erro
assert.equal(cleanMarks(Array.from({ length: 100 }, (_, i) => pt(`p${i}`, 1))).length, 100);
assert.throws(() => cleanMarks(Array.from({ length: 101 }, (_, i) => pt(`p${i}`, 1))));
assert.equal(totalDose(Array.from({ length: 100 }, (_, i) => pt(`p${i}`, 0.1))), 10);

// idempotência
const once = cleanMarks([pt("a", 2.35), pt("b", 1), arrow, pt("c")]);
assert.deepEqual(cleanMarks(once), once);

// setDose imutável
const base = [pt("a", 1), pt("b")];
const withB = setDose(base, "b", 2.5);
assert.equal(withB[1].dose, 2.5); assert.equal(base[1].dose, undefined); assert.notEqual(withB, base);
assert.ok(!("dose" in setDose(base, "a", undefined)[0]));
assert.ok(!("dose" in setDose(base, "a", -3)[0]));
assert.equal(setDose([arrow], "s", 3)[0].dose, 5 as number | undefined); // seta intacta

assert.equal(doseSummary([pt("a", 5), pt("b", 7.5), pt("c")]), "2 pontos · total 12,5 U (1 sem dose)");
assert.equal(doseSummary([pt("a", 5), pt("b", 7.5)]), "2 pontos · total 12,5 U");
assert.equal(doseSummary([pt("a", 5), pt("b"), pt("c")]), "1 ponto · total 5 U (2 sem dose)");

// mais de 2 casas: rejeitado, nunca arredondado em silêncio
assert.equal(cleanDose(2.345), undefined);
assert.equal(cleanDose(0.001), undefined);
assert.equal(cleanDose(2.35), 2.35);
assert.equal(cleanDose(0.1 + 0.2), 0.3); // ruído de ponto flutuante não conta como 3ª casa
assert.equal(doseProblem(2.345), "Use no máximo 2 casas decimais.");
assert.equal(doseProblem(0), "Use um número maior que 0 e até 9999.");
assert.equal(doseProblem(10000), "Use um número maior que 0 e até 9999.");
assert.equal(doseProblem(3), undefined);
assert.throws(() => cleanMarks([pt("g", 2.345)]), /2 casas/);
assert.equal(setDose([pt("a")], "a", 2.345)[0].dose, undefined);
assert.equal(doseSummary([pt("a")]), "");

// checkHofItem
const item = (over: Partial<PlanItem>): PlanItem => ({ id: "x", hof: true, hofRegions: ["testa"], conditions: [], ...over } as PlanItem);
const r = checkHofItem(item({ hofMarks: [pt("a", 0.1), pt("b", 0.2)], productAmount: 99, productUnit: "U" }));
assert.equal(r.productAmount, 0.3); assert.equal(r.productUnit, "U");
assert.equal(checkHofItem(item({ hofMarks: [pt("a", 4)] })).productAmount, 4);
assert.throws(() => checkHofItem(item({ hofMarks: [pt("a", 4)], productAmount: 1, productUnit: "mL" })), /Dose por ponto só vale em unidades \(U\)\./);
const old = checkHofItem(item({ hofMarks: [pt("a")], productAmount: 1, productUnit: "mL" }));
assert.equal(old.productAmount, 1); assert.equal(old.productUnit, "mL");
assert.equal(checkHofItem(item({})).productAmount, undefined);
// região é opcional quando há marcação
assert.deepEqual(checkHofItem(item({ hofRegions: [], hofMarks: [pt("a")], hofPhotoId: "f1" })).hofPhotoId, "f1");
assert.throws(() => checkHofItem(item({ hofRegions: [] })), /ao menos um ponto/);
console.log("hof.test ok");

// looksLikeToxin: só para aviso
assert.equal(looksLikeToxin("Toxina botulínica estética"), true);
assert.equal(looksLikeToxin("BOTOX testa"), true);
assert.equal(looksLikeToxin("Preenchimento labial"), false);
assert.equal(looksLikeToxin(undefined), false);
