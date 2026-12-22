import assert from "node:assert/strict";
import { parsePublic, withBusy } from "./online-public.ts";
import { publicSlots } from "./online-booking.ts";

const PRO = "11111111-1111-4111-8111-111111111111";
const raw = {
  clinicName: "Clínica Teste", timezone: "America/Sao_Paulo", now: "2026-12-22T08:00:00", minNoticeHours: 12, maxDaysAhead: 30, stepMinutes: 30,
  procedures: [{ name: "Limpeza", durationMinutes: 30 }, { name: "Ruim", durationMinutes: 0 }, { name: "", durationMinutes: 30 }],
  professionals: [{ id: PRO, name: "Dra. Ana", workingHours: { "2": [{ start: "09:00", end: "12:00" }] } }, { id: "nao-uuid", name: "X" }],
  holidays: [{ date: "2026-12-25", name: "Natal", closed: true }, { date: "2026-02-31", name: "Falso", closed: true }],
};
const p = parsePublic(raw)!;
assert.equal(p.clinicName, "Clínica Teste");
assert.equal(p.cfg.procedures.length, 1, "procedimento sem duração ou sem nome é descartado");
assert.deepEqual(p.cfg.publishedProfessionalIds, [PRO], "id inválido é descartado");
assert.equal(p.db.holidays?.length, 1, "data inexistente é descartada");
assert.equal(parsePublic(null), null);
assert.equal(parsePublic({ ...raw, now: "ontem" }), null);

// terça 2026-12-29 (dow 2): 09:00–12:00; consulta ocupa 10:00, bloqueio 11:00–11:30
const db = withBusy(p.db, { appointments: [{ professionalId: PRO, date: "2026-12-29", time: "10:00", durationMinutes: 30 }, { date: "lixo" }], blocks: [{ professionalId: null, date: "2026-12-29", start: "11:00", end: "11:30" }] });
assert.equal(db.appointments.length, 1);
assert.equal(db.timeBlocks.length, 1);
const slots = publicSlots(db, p.cfg, { date: "2026-12-29", professionalId: PRO, durationMinutes: 30 }, p.now);
assert.deepEqual(slots, ["09:00", "09:30", "10:30", "11:30"]);
// antecedência: agora 08:00 de terça 22/12; quarta 23 não tem expediente => vazio; hoje não oferece o que está a menos de 12 h
assert.deepEqual(publicSlots(db, p.cfg, { date: "2026-12-22", professionalId: PRO, durationMinutes: 30 }, p.now), []);
// nada de dado interno no objeto público
assert.equal(JSON.stringify(db).includes("patient"), false);
console.log("ok online-public");
