import assert from "node:assert/strict";
import { canCall, makeCall, nextSeq, parseCalls, publicName, pushCall, ticketOf } from "./agenda-calls.ts";

assert.equal(publicName("Maria de Souza Lima"), "Maria S.");
assert.equal(publicName("  joão   DA silva "), "João S.");
assert.equal(publicName("Ana"), "Ana");
assert.equal(publicName("Zélia da"), "Zélia", "só partícula depois do nome");
assert.equal(publicName(""), "Paciente");
assert.equal(ticketOf(7), "A007");
assert.equal(canCall("waiting"), true);
for (const s of ["to_confirm", "confirmed", "in_service", "done", "cancelled", "no_show"]) assert.equal(canCall(s), false, s);

const t0 = Date.parse("2026-12-21T10:00:00Z");
const at = (min: number) => new Date(t0 + min * 60000).toISOString();
const c = (id: string, seq: number, m: number) => makeCall({ id, seq, fullName: "Maria de Souza", mode: "name", place: " Sala 1 ", at: at(m) });
// Privacidade: o objeto público só tem os campos permitidos.
assert.deepEqual(Object.keys(c("a", 1, 0)).sort(), ["at", "id", "label", "place", "seq"]);
assert.equal(c("a", 1, 0).label, "Maria S.");
assert.equal(c("a", 1, 0).place, "Sala 1");
assert.equal(makeCall({ id: "a", seq: 3, fullName: "Maria de Souza", mode: "ticket", at: at(0) }).label, "Senha A003", "modo senha não revela nome");
assert.doesNotMatch(JSON.stringify(makeCall({ id: "a", seq: 3, fullName: "Maria de Souza", mode: "ticket", at: at(0) })), /Maria/);
// Histórico: topo, sem duplicar na repetição, limite e validade.
let l = pushCall([], c("a", 1, 0), t0);
l = pushCall(l, c("b", 2, 1), t0 + 60000);
l = pushCall(l, c("a", 1, 2), t0 + 120000);
assert.deepEqual(l.map((x) => x.id), ["a", "b"], "repetir move para o topo, sem duplicar");
let big = l; for (let i = 0; i < 10; i++) big = pushCall(big, c("n" + i, 10 + i, 3), t0 + 180000);
assert.equal(big.length, 6);
assert.deepEqual(pushCall([c("old", 1, 0)], c("new", 2, 200), t0 + 200 * 60000).map((x) => x.id), ["new"], "mais de 2 h some");
assert.equal(nextSeq([]), 1);
assert.equal(nextSeq(l), 3);
// Entrada do armazenamento não é confiável.
assert.deepEqual(parseCalls(null), []);
assert.deepEqual(parseCalls("{ruim"), []);
assert.deepEqual(parseCalls('{"a":1}'), []);
assert.deepEqual(parseCalls('[{"id":1}]'), []);
const dirty = parseCalls(JSON.stringify([{ id: "x", seq: 1, label: "Ana", at: at(0), cpf: "123", phone: "9" }]));
assert.deepEqual(Object.keys(dirty[0]).sort(), ["at", "id", "label", "place", "seq"], "campos extras (cpf, telefone) são descartados");
console.log("agenda-calls: ok");
