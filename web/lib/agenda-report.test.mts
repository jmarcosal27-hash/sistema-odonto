import assert from "node:assert/strict";
import { buildReport, daysBetween, hoursText, pct, unionMinutes } from "./agenda-report.ts";

const ap = (o: Record<string, unknown>) => ({ id: Math.random().toString(), kind: "consultation", date: "2026-12-21", time: "09:00", durationMinutes: 60, status: "confirmed", professionalId: "d1", ...o }) as never;
const pro = (o: Record<string, unknown> = {}) => ({ id: "d1", name: "A", color: "#2563eb", active: true, ...o }) as never;
const F = { from: "2026-12-21", to: "2026-12-21" };

// União de minutos: sobreposição não soma duas vezes.
assert.equal(unionMinutes([[60, 120], [90, 150]]), 90);
assert.equal(unionMinutes([[60, 120], [60, 120]]), 60);
assert.equal(unionMinutes([[0, 10], [20, 30]]), 20);
assert.equal(unionMinutes([]), 0);
assert.equal(unionMinutes([[5, 5]]), 0);
assert.deepEqual(daysBetween("2026-12-30", "2027-01-02"), ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"], "virada de ano");
assert.equal(daysBetween("2026-12-02", "2026-12-01").length, 0);

// Contagens e taxa de faltas = faltas ÷ (atendidos + faltas); pessoais fora; cancelado não entra na taxa.
let r = buildReport({ appointments: [ap({ status: "done" }), ap({ status: "done" }), ap({ status: "done" }), ap({ status: "no_show" }), ap({ status: "cancelled" }), ap({ kind: "personal", status: "done" })], professionals: [pro()], timeBlocks: [] }, F);
assert.deepEqual([r.scheduled, r.done, r.noShow, r.cancelled], [5, 3, 1, 1]);
assert.equal(r.noShowRate, 0.25);
assert.equal(pct(r.noShowRate), "25%");
assert.equal(r.reschedules, null, "sem histórico: indisponível, nunca inventada");
r = buildReport({ appointments: [], professionals: [pro()], timeBlocks: [], rescheduleSince: "2026-12-01T00:00:00Z", rescheduleLog: [{ id: "1", appointmentId: "a", fromDate: "x", toDate: "y", at: "2026-12-21T10:00:00Z" }, { id: "2", appointmentId: "a", fromDate: "y", toDate: "z", at: "2026-12-21T11:00:00Z" }] }, F);
assert.equal(r.reschedules, 2, "remarcada duas vezes = duas");

// Denominador zero = indisponível.
r = buildReport({ appointments: [ap({ status: "confirmed" })], professionals: [pro()], timeBlocks: [] }, F);
assert.equal(r.noShowRate, null);
assert.equal(pct(null), "indisponível");

// Ocupação com janela legada 07–22 (900 min): 60 min reservados.
assert.equal(r.availableMinutes, 900);
assert.equal(r.bookedMinutes, 60);
assert.equal(r.freeMinutes, 840);
// Encaixe simultâneo não soma duas vezes e não passa de 100%.
r = buildReport({ appointments: [ap({}), ap({ forced: true })], professionals: [pro()], timeBlocks: [] }, F);
assert.equal(r.bookedMinutes, 60);
const full = buildReport({ appointments: [ap({ time: "07:00", durationMinutes: 900 }), ap({ time: "07:00", durationMinutes: 900, forced: true })], professionals: [pro()], timeBlocks: [] }, F);
assert.equal(full.occupancy, 1);
// Expediente com almoço e bloqueio descontados.
const wh = { 1: [{ start: "08:00", end: "12:00" }, { start: "14:00", end: "18:00" }] };
r = buildReport({ appointments: [], professionals: [pro({ workingHours: wh })], timeBlocks: [{ id: "b", date: "2026-12-21", startTime: "15:00", endTime: "16:00", reason: "x" }] as never }, F);
assert.equal(r.availableMinutes, 420, "480 de expediente − 60 de bloqueio");
// Encaixe fora do expediente não infla a ocupação.
r = buildReport({ appointments: [ap({ time: "12:00", durationMinutes: 60 })], professionals: [pro({ workingHours: wh })], timeBlocks: [] }, F);
assert.equal(r.bookedMinutes, 0);
// Feriado fechado: sem disponibilidade → ocupação indisponível.
r = buildReport({ appointments: [], professionals: [pro()], timeBlocks: [], holidays: [{ id: "h", date: "2026-12-21", name: "x", closed: true }] }, F);
assert.equal(r.occupancy, null);
// Consulta sem horário conta mas não ocupa minutos.
r = buildReport({ appointments: [ap({ time: undefined })], professionals: [pro()], timeBlocks: [] }, F);
assert.deepEqual([r.scheduled, r.bookedMinutes], [1, 0]);
// Filtros: profissional, sala, período (virada de mês).
const list = [ap({ professionalId: "d1", roomId: "r1" }), ap({ professionalId: "d2", roomId: "r2" }), ap({ date: "2027-01-02", professionalId: "d1" })];
const two = [pro(), pro({ id: "d2", name: "B" })];
assert.equal(buildReport({ appointments: list, professionals: two, timeBlocks: [] }, { from: "2026-12-21", to: "2027-01-02" }).scheduled, 3);
assert.equal(buildReport({ appointments: list, professionals: two, timeBlocks: [] }, { ...F, professionalId: "d2" }).scheduled, 1);
assert.equal(buildReport({ appointments: list, professionals: two, timeBlocks: [] }, { ...F, roomId: "r1" }).scheduled, 1);
// Profissional inativo fica fora da disponibilidade geral, mas o histórico dele conta.
r = buildReport({ appointments: [ap({ professionalId: "d2", status: "done" })], professionals: [pro(), pro({ id: "d2", active: false })], timeBlocks: [] }, F);
assert.equal(r.done, 1);
assert.equal(r.availableMinutes, 900);
// Sem nada.
r = buildReport({ appointments: [], professionals: [], timeBlocks: [] }, F);
assert.deepEqual([r.scheduled, r.noShowRate], [0, null]);
assert.equal(hoursText(135), "2 h 15 min");
assert.equal(pct(0.0333), "3,3%");
console.log("agenda-report: ok");
