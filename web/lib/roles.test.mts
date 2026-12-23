import assert from "node:assert/strict";
import { canAccess, canAccessStrict } from "./roles.ts";
import { fillTemplate, unknownVars, hasPhone } from "./messages.ts";

assert.equal(canAccess("receptionist", "/caixa"), false);
assert.equal(canAccess("receptionist", "/financeiro/relatorio"), false);
assert.equal(canAccess("receptionist", "/ajustes"), false);
assert.equal(canAccess("receptionist", "/agenda/confirmar"), true);
assert.equal(canAccess("receptionist", "/pacientes/abc"), true);
assert.equal(canAccess("dentist", "/caixa"), false);
assert.equal(canAccess("dentist", "/plano"), true);
assert.equal(canAccess("dentist", "/ajustes"), true);
assert.equal(canAccess("dentist", "/ajustes/conta"), false);
assert.equal(canAccess("finance", "/financeiro"), true);
assert.equal(canAccess("finance", "/plano"), false);
assert.equal(canAccess("owner", "/ajustes/conta"), true);
assert.equal(canAccess(undefined, "/caixa"), true);
assert.equal(canAccess("receptionist", "/caixas-fake"), true);
assert.equal(canAccessStrict(undefined, "/caixa"), false);
assert.equal(canAccessStrict(null, "/ajustes"), false);
assert.equal(canAccessStrict("owner", "/caixa"), true);
assert.equal(canAccessStrict("receptionist", "/caixa"), false);
assert.equal(canAccess("dentist", "/hof/calculadora"), true);
assert.equal(canAccess("receptionist", "/hof/calculadora"), false);
assert.equal(canAccess("finance", "/hof/calculadora"), false);
assert.equal(canAccessStrict("dentist", "/hof/calculadora"), true);
console.log("roles: ok");

assert.equal(fillTemplate("Oi {nome}, {data} {hora} com {profissional}", { nome: "Ana", data: "10/12", hora: "09:00", profissional: "Dra. Lu" }), "Oi Ana, 10/12 09:00 com Dra. Lu");
assert.equal(fillTemplate("{hora}", { nome: "A" }), "a combinar");
assert.deepEqual(unknownVars("Oi {nome} {nom} {x}"), ["{nom}", "{x}"]);
assert.equal(hasPhone("(61) 99999-0000"), true);
assert.equal(hasPhone("123"), false);
console.log("messages: ok");

// Estoque (WP-15): dono e dentista; recepção e financeiro não.
assert.equal(canAccess("owner", "/estoque"), true);
assert.equal(canAccess("dentist", "/estoque"), true);
assert.equal(canAccess("receptionist", "/estoque"), false);
assert.equal(canAccess("finance", "/estoque"), false);
assert.equal(canAccessStrict(undefined, "/estoque"), false);
