import assert from "node:assert/strict";
import { checkEntry, entriesOn, entryLabel, parseNewParam } from "./agenda-entries.ts";

const d = (o: object = {}) => ({ kind: "reminder", title: "Ligar para o laboratório", date: "2026-12-21", allDay: false, ...o }) as never;
assert.equal(checkEntry(d()).title, "Ligar para o laboratório");
assert.equal(checkEntry(d({ title: "  vários    espaços " })).title, "vários espaços");
assert.throws(() => checkEntry(d({ title: "   " })), /título/);
assert.throws(() => checkEntry(d({ title: "x".repeat(81) })), /80/);
assert.throws(() => checkEntry(d({ date: "2026-02-30" })), /Data/);
assert.throws(() => checkEntry(d({ kind: "outro" })), /Tipo/);
// Horários.
assert.throws(() => checkEntry(d({ time: "25:00" })), /Horário/);
assert.throws(() => checkEntry(d({ time: "10:00", endTime: "9:5" })), /final/);
assert.throws(() => checkEntry(d({ time: "10:00", endTime: "10:00" })), /depois/);
assert.throws(() => checkEntry(d({ endTime: "10:00" })), /início/);
assert.throws(() => checkEntry(d({ kind: "event" })), /horário ou de dia inteiro/);
assert.equal(checkEntry(d({ kind: "event", time: "08:00", endTime: "10:00" })).endTime, "10:00");
assert.equal(checkEntry(d()).time, undefined, "lembrete pode não ter horário");
// Dia inteiro descarta horários inválidos ou não.
const all = checkEntry(d({ kind: "event", allDay: true, time: "99:99", endTime: "x" }));
assert.deepEqual([all.allDay, all.time, all.endTime], [true, undefined, undefined]);
assert.equal(checkEntry(d({ professionalId: "" })).professionalId, undefined);
// Ordem do dia.
const l = [
  { id: "1", kind: "event", title: "B", date: "2026-12-21", time: "10:00", allDay: false },
  { id: "2", kind: "reminder", title: "A", date: "2026-12-21", allDay: true },
  { id: "3", kind: "reminder", title: "Z", date: "2026-12-22", allDay: true },
  { id: "4", kind: "event", title: "C", date: "2026-12-21", time: "08:00", allDay: false },
] as never[];
assert.deepEqual(entriesOn(l, "2026-12-21").map((e: { id: string }) => e.id), ["2", "4", "1"]);
assert.deepEqual(entriesOn(l, "2027-01-01"), []);
assert.equal(entryLabel({ id: "1", kind: "event", title: "Curso", date: "x", time: "08:00", allDay: false, completed: true }), "Evento: Curso às 08:00 (concluído)");
// Link direto: só valores conhecidos.
for (const v of ["appointment", "block", "reminder", "event"]) assert.equal(parseNewParam(v), v);
for (const v of [null, "", "x", "APPOINTMENT", "../etc"]) assert.equal(parseNewParam(v), null);
console.log("agenda-entries: ok");
