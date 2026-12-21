import assert from "node:assert/strict";
import { activeCount, applyFilters, emptyFilters, NO_ROOM, procedureOptions, resultsText } from "./agenda-filters.ts";

const patients = [
  { id: "p1", fullName: "José da Conceição", phone: "(11) 98888-7777", cpf: "123.456.789-09" },
  { id: "p2", fullName: "Maria Souza", phone: "(21) 97777-1111" },
  { id: "p3", fullName: "Zélia Álvares" },
];
const ap = (o: Record<string, unknown>) => ({ id: "x", kind: "consultation", date: "2026-12-21", time: "09:00", durationMinutes: 30, status: "confirmed", ...o }) as never;
const list = [
  ap({ id: "a1", patientId: "p1", status: "confirmed", roomId: "r1", procedures: [{ name: "Limpeza", priceCents: 0, durationMinutes: 30 }] }),
  ap({ id: "a2", patientId: "p2", status: "to_confirm", procedures: [{ name: "Clareamento", priceCents: 0, durationMinutes: 60 }, { name: "Limpeza", priceCents: 0, durationMinutes: 30 }] }),
  ap({ id: "a3", patientId: "p3", status: "cancelled", roomId: "r2" }),
  ap({ id: "a4", kind: "personal", title: "Curso", status: "confirmed", time: undefined }),
  ap({ id: "a5", patientId: "p1", status: "done", roomId: "r1", professionalId: "d9" }),
];
const ids = (f: ReturnType<typeof emptyFilters>) => applyFilters(list, f, patients).map((a) => a.id);

// Sem filtros: tudo, menos cancelados.
assert.deepEqual(ids(emptyFilters()), ["a1", "a2", "a4", "a5"]);
assert.equal(activeCount(emptyFilters()), 0);
// Cancelados só quando pedidos explicitamente.
assert.deepEqual(ids({ ...emptyFilters(), showCancelled: true }), ["a1", "a2", "a3", "a4", "a5"]);
assert.deepEqual(ids({ ...emptyFilters(), showCancelled: true, statuses: ["cancelled"] }), ["a3"]);
// Situação: uma ou várias (OU dentro do mesmo tipo).
assert.deepEqual(ids({ ...emptyFilters(), statuses: ["to_confirm"] }), ["a2"]);
assert.deepEqual(ids({ ...emptyFilters(), statuses: ["to_confirm", "done"] }), ["a2", "a5"]);
// Procedimento: um ou vários, sem diferenciar caixa; registro sem procedimento não passa.
assert.deepEqual(ids({ ...emptyFilters(), procedures: ["limpeza"] }), ["a1", "a2"]);
assert.deepEqual(ids({ ...emptyFilters(), procedures: ["CLAREAMENTO", "limpeza"] }), ["a1", "a2"]);
assert.deepEqual(ids({ ...emptyFilters(), procedures: ["Canal"] }), [], "zero resultados");
// Sala: específica, "sem sala" e registro antigo sem sala.
assert.deepEqual(ids({ ...emptyFilters(), rooms: ["r1"] }), ["a1", "a5"]);
assert.deepEqual(ids({ ...emptyFilters(), rooms: [NO_ROOM] }), ["a2", "a4"], "registro antigo sem sala aparece em 'sem sala'");
assert.deepEqual(ids({ ...emptyFilters(), rooms: ["r1", NO_ROOM] }), ["a1", "a2", "a4", "a5"]);
// Paciente: com e sem acento, caixa, telefone e CPF; compromisso pessoal (sem paciente) não casa.
assert.deepEqual(ids({ ...emptyFilters(), patient: "jose" }), ["a1", "a5"], "sem acento acha José");
assert.deepEqual(ids({ ...emptyFilters(), patient: "CONCEIÇÃO" }), ["a1", "a5"]);
assert.deepEqual(ids({ ...emptyFilters(), patient: "zelia" }), [], "a3 está cancelada");
assert.deepEqual(ids({ ...emptyFilters(), patient: "zelia", showCancelled: true }), ["a3"]);
assert.deepEqual(ids({ ...emptyFilters(), patient: "98888" }), ["a1", "a5"], "telefone");
assert.deepEqual(ids({ ...emptyFilters(), patient: "12345678909" }), ["a1", "a5"], "CPF só dígitos");
assert.deepEqual(ids({ ...emptyFilters(), patient: "   " }), ["a1", "a2", "a4", "a5"], "só espaços = sem filtro");
// Combinação (E entre tipos).
assert.deepEqual(ids({ ...emptyFilters(), patient: "jose", statuses: ["done"] }), ["a5"]);
assert.deepEqual(ids({ ...emptyFilters(), rooms: ["r1"], procedures: ["limpeza"], statuses: ["confirmed"] }), ["a1"]);
assert.deepEqual(ids({ ...emptyFilters(), rooms: ["r1"], procedures: ["clareamento"] }), []);
// Limpar = voltar ao estado inicial.
assert.deepEqual(ids(emptyFilters()), ["a1", "a2", "a4", "a5"]);
// Lista vazia.
assert.deepEqual(applyFilters([], { ...emptyFilters(), statuses: ["done"] }, patients), []);
// Paciente que não existe mais (id órfão) não quebra.
assert.deepEqual(applyFilters([ap({ id: "z", patientId: "sumiu" })], { ...emptyFilters(), patient: "x" }, patients), []);

// Contagem: cada tipo conta 1; profissionais ocultos contam 1.
assert.equal(activeCount({ ...emptyFilters(), statuses: ["done", "confirmed"], rooms: ["r1"] }), 2);
assert.equal(activeCount({ ...emptyFilters(), patient: " ", procedures: [] }), 0);
assert.equal(activeCount({ statuses: ["done"], procedures: ["x"], rooms: ["r"], patient: "m", showCancelled: true }, 2), 6);
assert.equal(activeCount(emptyFilters(), 1), 1);

// Opções de procedimento: sem repetir, sem diferenciar caixa, ordenadas.
assert.deepEqual(procedureOptions(list), ["Clareamento", "Limpeza"]);
assert.deepEqual(procedureOptions([]), []);
assert.equal(resultsText(0), "Nenhum compromisso com esses filtros.");
assert.equal(resultsText(1), "1 compromisso.");
assert.equal(resultsText(5), "5 compromissos.");

console.log("agenda-filters: ok");
