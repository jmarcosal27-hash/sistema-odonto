import assert from "node:assert/strict";
import { checkRoomName, roomIssue } from "./rooms.ts";
import { findConflict, prepareAppointment } from "./agenda.ts";

const rooms = [{ id: "r1", name: "Sala 1", active: true }, { id: "r2", name: "Sala 2", active: true }, { id: "r3", name: "Sala antiga", active: false }];

// Nome da sala.
assert.equal(checkRoomName("  Sala   3 ", rooms), "Sala 3", "limpa espaços");
assert.throws(() => checkRoomName("   ", rooms), /Dê um nome/);
assert.throws(() => checkRoomName("x".repeat(61), rooms), /até 60/);
assert.throws(() => checkRoomName("sala 1", rooms), /Já existe/, "ignora maiúsculas");
assert.equal(checkRoomName("Sala 1", rooms, "r1"), "Sala 1", "editar a própria sala não conflita consigo");

// Problemas de sala.
assert.equal(roomIssue(rooms, undefined), null, "sem sala: compatível com registros antigos");
assert.equal(roomIssue(rooms, "r1"), null);
assert.match(roomIssue(rooms, "zzz") ?? "", /não encontrada/);
assert.match(roomIssue(rooms, "r3") ?? "", /inativa/);
assert.equal(roomIssue(rooms, "r3", "r3"), null, "quem já estava na sala inativa continua editável");
assert.match(roomIssue(rooms, "r3", "r1") ?? "", /inativa/, "trocar para sala inativa não pode");
assert.match(roomIssue(undefined, "r1") ?? "", /não encontrada/);

// As quatro combinações de conflito (mesmo horário 09:00–09:30, dia 2026-12-21).
const D = "2026-12-21";
const ap = (o: Record<string, unknown>) => ({ id: "x", patientId: "p", kind: "consultation", date: D, time: "09:00", durationMinutes: 30, status: "confirmed", ...o }) as never;
const cand = (o: Record<string, unknown>) => ({ date: D, time: "09:00", durationMinutes: 30, status: "to_confirm", ...o }) as never;
const base = [ap({ id: "a", professionalId: "d1", roomId: "r1" })];
const db = { appointments: base, timeBlocks: [] as never[] };
assert.ok(findConflict(db, cand({ professionalId: "d1", roomId: "r2" })), "mesmo profissional, salas diferentes: conflito");
assert.match(findConflict(db, cand({ professionalId: "d2", roomId: "r1" }))?.text ?? "", /sala já está ocupada/, "profissionais diferentes, mesma sala: conflito");
assert.equal(findConflict(db, cand({ professionalId: "d2", roomId: "r2" })), null, "profissionais e salas diferentes: permitido");
assert.equal(findConflict(db, cand({ professionalId: "d2" })), null, "sem sala: não conflita por sala");
assert.equal(findConflict({ appointments: [ap({ id: "b", professionalId: "d1" })], timeBlocks: [] }, cand({ professionalId: "d2", roomId: "r1" })), null, "registro antigo sem sala não ocupa sala");
// Cancelada libera a sala; fim encostando não conflita; a própria reserva não conflita consigo mesma.
assert.equal(findConflict({ appointments: [ap({ id: "a", professionalId: "d1", roomId: "r1", status: "cancelled" })], timeBlocks: [] }, cand({ professionalId: "d2", roomId: "r1" })), null);
assert.equal(findConflict(db, cand({ professionalId: "d2", roomId: "r1", time: "09:30" })), null);
assert.equal(findConflict(db, cand({ id: "a", professionalId: "d2", roomId: "r1" })), null);
// Consulta sem horário não ocupa sala.
assert.equal(findConflict({ appointments: [ap({ id: "a", time: undefined, roomId: "r1" })], timeBlocks: [] }, cand({ professionalId: "d2", roomId: "r1" })), null);

// prepareAppointment: sala inativa/inexistente recusa; encaixe libera conflito de sala mas nunca sala inexistente.
const pros = [{ id: "d1", name: "A", color: "#2563eb", active: true }, { id: "d2", name: "B", color: "#16a34a", active: true }];
const full = { appointments: base, timeBlocks: [] as never[], professionals: pros, rooms };
const book = (o: Record<string, unknown>) => ({ patientId: "p", kind: "consultation", date: D, time: "09:00", durationMinutes: 30, status: "to_confirm", ...o }) as never;
assert.throws(() => prepareAppointment(full, book({ professionalId: "d2", roomId: "r1" })), /sala já está ocupada/);
assert.doesNotThrow(() => prepareAppointment(full, book({ professionalId: "d2", roomId: "r1", forced: true })), "encaixe consciente");
assert.doesNotThrow(() => prepareAppointment(full, book({ professionalId: "d2", roomId: "r2" })));
assert.throws(() => prepareAppointment(full, book({ professionalId: "d2", roomId: "r3", time: "11:00" })), /inativa/);
assert.throws(() => prepareAppointment(full, book({ professionalId: "d2", roomId: "zzz", forced: true })), /não encontrada/);
assert.doesNotThrow(() => prepareAppointment(full, book({ professionalId: "d2", roomId: "r3", status: "cancelled" })), "cancelar não exige sala ativa");
// Reagendar mantendo a sala inativa de antes é permitido.
const hist = { ...full, appointments: [ap({ id: "h", professionalId: "d1", roomId: "r3", time: "15:00" })] };
assert.doesNotThrow(() => prepareAppointment(hist, book({ id: "h", professionalId: "d1", roomId: "r3", time: "15:00", notes: "nota" })));
console.log("rooms: ok");
