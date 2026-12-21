import assert from "node:assert/strict";
import { countReschedules, detectReschedule } from "./reschedules.ts";

const b = { id: "a1", date: "2026-12-21", time: "09:00", status: "confirmed", professionalId: "d1" };
assert.equal(detectReschedule(b, { date: "2026-12-21", time: "09:00", status: "confirmed" }, "t", "r"), null, "nada mudou");
assert.equal(detectReschedule(b, { date: "2026-12-21", time: "09:00", status: "waiting" }, "t", "r"), null, "só situação mudou");
const r = detectReschedule(b, { date: "2026-12-22", time: "09:00", status: "confirmed" }, "2026-12-21T10:00:00Z", "r1")!;
assert.deepEqual([r.fromDate, r.toDate, r.professionalId], ["2026-12-21", "2026-12-22", "d1"]);
assert.ok(detectReschedule(b, { date: "2026-12-21", time: "10:00", status: "confirmed" }, "t", "r"), "só a hora");
assert.ok(detectReschedule(b, { date: "2026-12-21", time: undefined, status: "confirmed" }, "t", "r"), "virou sem horário");
assert.equal(detectReschedule(b, { date: "2026-12-25", time: "09:00", status: "cancelled" }, "t", "r"), null, "cancelar não é remarcar");
// Duas remarcações = duas contagens; antes do início do registro = indisponível.
const log = [r, { ...r, id: "r2", at: "2026-12-22T09:00:00Z" }, { ...r, id: "r3", at: "2026-12-23T09:00:00Z", professionalId: "d2", roomId: "s1" }];
const F = { from: "2026-12-21", to: "2026-12-31" };
assert.equal(countReschedules(log, "2026-12-21T00:00:00Z", F), 3);
assert.equal(countReschedules(log, "2026-12-21T00:00:00Z", { ...F, professionalId: "d1" }), 2);
assert.equal(countReschedules(log, "2026-12-21T00:00:00Z", { ...F, roomId: "s1" }), 1);
assert.equal(countReschedules(log, "2026-12-21T00:00:00Z", { from: "2026-12-22", to: "2026-12-22" }), 1);
assert.equal(countReschedules(log, "2026-12-21T00:00:00Z", { from: "2026-12-01", to: "2026-12-31" }), null, "período começa antes do registro");
assert.equal(countReschedules(undefined, "2026-12-21", F), null);
assert.equal(countReschedules(log, undefined, F), null);
assert.equal(countReschedules([], "2026-12-21", F), 0, "com registro e sem mudança é zero de verdade");
console.log("reschedules: ok");
