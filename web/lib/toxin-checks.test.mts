import assert from "node:assert/strict";
import { brandsUsable, checkVerifier, isBrandVerified, nameTaken, sameNumbers, validateBrand } from "./toxin-checks.ts";

// Números FICTÍCIOS de teste: não são doses nem dados de bula.
const base = { name: " Marca X ", vialUnits: 10, dilutions: [{ label: " Dil A ", ml: 1 }], unitFactor: 1, notes: "  " };

// caminho feliz: aparar e omitir observações vazias
const ok = validateBrand(base);
assert.deepEqual(ok, { name: "Marca X", vialUnits: 10, dilutions: [{ label: "Dil A", ml: 1 }], unitFactor: 1 });
assert.equal(validateBrand({ ...base, notes: " oi " }).notes, "oi");

// nome
assert.throws(() => validateBrand({ ...base, name: "   " }), /nome/);
assert.throws(() => validateBrand({ ...base, name: "a".repeat(81) }), /80/);
assert.equal(validateBrand({ ...base, name: "a".repeat(80) }).name.length, 80);

// frasco
assert.throws(() => validateBrand({ ...base, vialUnits: 0 }), /frasco/);
assert.throws(() => validateBrand({ ...base, vialUnits: -1 }), /frasco/);
assert.throws(() => validateBrand({ ...base, vialUnits: Number.NaN }), /frasco/);
assert.throws(() => validateBrand({ ...base, vialUnits: Infinity }), /frasco/);
assert.throws(() => validateBrand({ ...base, vialUnits: 100001 }), /100000/);
assert.equal(validateBrand({ ...base, vialUnits: 100000 }).vialUnits, 100000);
assert.equal(validateBrand({ ...base, vialUnits: 0.01 }).vialUnits, 0.01);
assert.throws(() => validateBrand({ ...base, vialUnits: 0.001 }), /2 casas|mínimo/);
assert.throws(() => validateBrand({ ...base, vialUnits: 1e-320 }), /mínimo/);
assert.throws(() => validateBrand({ ...base, dilutions: [{ label: "a", ml: 1e-320 }] }), /mínimo/);
assert.throws(() => validateBrand({ ...base, dilutions: [{ label: "a", ml: 0.001 }] }), /mínimo|2 casas/);
assert.throws(() => validateBrand({ ...base, dilutions: [{ label: "a", ml: 1.234 }] }), /2 casas/);
assert.equal(validateBrand({ ...base, dilutions: [{ label: "a", ml: 0.01 }] }).dilutions[0].ml, 0.01);
// caracteres de controle e rótulos repetidos
assert.throws(() => validateBrand({ ...base, name: "Marca\nX" }), /quebra de linha/);
assert.throws(() => validateBrand({ ...base, name: "Marca\u0000X" }), /quebra de linha/);
assert.throws(() => validateBrand({ ...base, dilutions: [{ label: "A\tB", ml: 1 }] }), /quebra de linha/);
assert.throws(() => validateBrand({ ...base, dilutions: [{ label: "Dil", ml: 1 }, { label: " dil ", ml: 2 }] }), /diluição chamada/);
assert.equal(validateBrand({ ...base, dilutions: [{ label: "Dil", ml: 1 }, { label: "Outra", ml: 1 }] }).dilutions.length, 2);
assert.throws(() => validateBrand({ ...base, vialUnits: 1.005 }), /2 casas/);
assert.equal(validateBrand({ ...base, vialUnits: 12.34 }).vialUnits, 12.34);

// diluições
assert.throws(() => validateBrand({ ...base, dilutions: [] }), /ao menos uma/);
assert.throws(() => validateBrand({ ...base, dilutions: undefined as never }), /ao menos uma/);
assert.throws(() => validateBrand({ ...base, dilutions: Array.from({ length: 5 }, (_, i) => ({ label: `d${i}`, ml: 1 })) }), /no máximo 4/);
assert.equal(validateBrand({ ...base, dilutions: Array.from({ length: 4 }, (_, i) => ({ label: `d${i}`, ml: 1 })) }).dilutions.length, 4);
assert.throws(() => validateBrand({ ...base, dilutions: [{ label: "  ", ml: 1 }] }), /diluição 1/);
assert.throws(() => validateBrand({ ...base, dilutions: [{ label: "a".repeat(41), ml: 1 }] }), /40/);
assert.throws(() => validateBrand({ ...base, dilutions: [{ label: "a", ml: 0 }] }), /mL/);
assert.throws(() => validateBrand({ ...base, dilutions: [{ label: "a", ml: -2 }] }), /mL/);
assert.throws(() => validateBrand({ ...base, dilutions: [{ label: "a", ml: Number.NaN }] }), /mL/);
assert.throws(() => validateBrand({ ...base, dilutions: [{ label: "a", ml: 100.5 }] }), /100/);
assert.equal(validateBrand({ ...base, dilutions: [{ label: "a", ml: 100 }] }).dilutions[0].ml, 100);

// fator
assert.throws(() => validateBrand({ ...base, unitFactor: 0.009 }), /entre/);
assert.throws(() => validateBrand({ ...base, unitFactor: 100.01 }), /entre/);
assert.throws(() => validateBrand({ ...base, unitFactor: Number.NaN }), /fator/);
assert.throws(() => validateBrand({ ...base, unitFactor: 1.00001 }), /4 casas/);
assert.equal(validateBrand({ ...base, unitFactor: 0.01 }).unitFactor, 0.01);
assert.equal(validateBrand({ ...base, unitFactor: 100 }).unitFactor, 100);
assert.equal(validateBrand({ ...base, unitFactor: 2.5 }).unitFactor, 2.5);
assert.equal(validateBrand({ ...base, unitFactor: 1.2345 }).unitFactor, 1.2345);

// observações
assert.throws(() => validateBrand({ ...base, notes: "n".repeat(501) }), /500/);
assert.equal(validateBrand({ ...base, notes: "n".repeat(500) }).notes?.length, 500);

// quem conferiu
assert.equal(checkVerifier("  Dra. Teste "), "Dra. Teste");
assert.throws(() => checkVerifier(" a "), /nome/);
assert.throws(() => checkVerifier(""), /nome/);
assert.throws(() => checkVerifier("x".repeat(121)), /120/);
assert.equal(checkVerifier("x".repeat(120)).length, 120);

// conferida: precisa dos DOIS campos
assert.ok(isBrandVerified({ verifiedBy: "Dr. A", verifiedAt: "2026-12-01T10:00:00Z" }));
assert.ok(!isBrandVerified({ verifiedBy: "Dr. A" }));
assert.ok(!isBrandVerified({ verifiedAt: "2026-12-01T10:00:00Z" }));
assert.ok(!isBrandVerified({ verifiedBy: "  ", verifiedAt: "x" }));
assert.ok(!isBrandVerified(undefined) && !isBrandVerified(null) && !isBrandVerified({}));

// só as conferidas são usáveis
const list = [
  { id: "1", verifiedBy: "A", verifiedAt: "t" },
  { id: "2", verifiedBy: "A" },
  { id: "3" },
];
assert.deepEqual(brandsUsable(list).map((b) => b.id), ["1"]);
assert.deepEqual(brandsUsable(undefined), []);
assert.deepEqual(brandsUsable([]), []);

// mesmos números: observações não contam; qualquer número conta
const a = validateBrand(base);
assert.ok(sameNumbers(a, { ...a }));
assert.ok(sameNumbers(a, { ...a, name: " Marca X " }));
assert.ok(!sameNumbers(a, { ...a, name: "Marca Y" }));
assert.ok(!sameNumbers(a, { ...a, vialUnits: 11 }));
assert.ok(!sameNumbers(a, { ...a, unitFactor: 1.5 }));
assert.ok(!sameNumbers(a, { ...a, dilutions: [{ label: "Dil A", ml: 2 }] }));
assert.ok(!sameNumbers(a, { ...a, dilutions: [{ label: "Outra", ml: 1 }] }));
assert.ok(!sameNumbers(a, { ...a, dilutions: [...a.dilutions, { label: "B", ml: 1 }] }));

// nome repetido sem diferenciar maiúsculas
const brands = [{ id: "1", name: "Marca X" }, { id: "2", name: "Outra" }];
assert.ok(nameTaken(brands, " marca x "));
assert.ok(!nameTaken(brands, "marca x", "1")); // a própria marca
assert.ok(nameTaken(brands, "OUTRA", "1"));
assert.ok(!nameTaken(brands, "Nova"));

console.log("toxin-checks ok");
