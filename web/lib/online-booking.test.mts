import assert from "node:assert/strict";
import { DEFAULT_CONFIG, matchPatient, publicOffer, publicSlots, resolveBooking, slotProblem, validateRequest, type OnlineConfig } from "./online-booking.ts";

const now = new Date("2026-12-21T08:00:00"); // segunda
const cfg: OnlineConfig = { ...DEFAULT_CONFIG, enabled: true, publishedProfessionalIds: ["d1"], procedures: [{ name: "Limpeza", durationMinutes: 30 }], minNoticeHours: 12, maxDaysAhead: 30, stepMinutes: 30 };
const wh = { 1: [{ start: "08:00", end: "12:00" }, { start: "14:00", end: "18:00" }], 2: [{ start: "08:00", end: "10:00" }] };
const pro = (o: object = {}) => ({ id: "d1", name: "Dra. A", color: "#000", active: true, workingHours: wh, ...o });
const db = (o: Record<string, unknown> = {}) => ({ appointments: [], timeBlocks: [], professionals: [pro(), pro({ id: "d2", name: "Dr. B" })], holidays: [], ...o }) as never;
const q = (o: object = {}) => ({ date: "2026-12-28", professionalId: "d1", durationMinutes: 30, ...o });

// Oferta pública: só publicados e ativos; desligado = nada.
assert.deepEqual(publicOffer(db(), cfg)?.professionals, [{ id: "d1", name: "Dra. A" }]);
assert.equal(publicOffer(db(), { ...cfg, enabled: false }), null);
assert.deepEqual(publicOffer(db({ professionals: [pro({ active: false })] }), cfg)?.professionals, []);
const off = JSON.stringify(publicOffer(db(), cfg));
assert.doesNotMatch(off, /workingHours|color|appointments/, "resposta pública sem dado interno");

// Horários: respeita expediente (almoço fora), passo de 30 min.
const s = publicSlots(db(), cfg, q(), now);
assert.equal(s[0], "08:00");
assert.ok(!s.includes("12:00") && !s.includes("13:30") && s.includes("14:00") && s.includes("17:30") && !s.includes("18:00"));
assert.deepEqual(publicSlots(db(), cfg, q({ date: "2026-12-29" }), now), ["08:00", "08:30", "09:00", "09:30"], "terça só até 10h");
assert.deepEqual(publicSlots(db(), cfg, q({ date: "2026-12-27" }), now), [], "domingo sem expediente");
// Ocupado, bloqueado, encaixe e cancelado.
const busy = { id: "x", kind: "consultation", date: "2026-12-28", time: "08:00", durationMinutes: 60, status: "confirmed", professionalId: "d1" };
assert.ok(!publicSlots(db({ appointments: [busy] }), cfg, q(), now).slice(0, 2).includes("08:30"));
assert.equal(publicSlots(db({ appointments: [busy] }), cfg, q(), now)[0], "09:00");
assert.equal(publicSlots(db({ appointments: [{ ...busy, status: "cancelled" }] }), cfg, q(), now)[0], "08:00", "cancelado libera");
assert.equal(publicSlots(db({ timeBlocks: [{ id: "b", professionalId: "d1", date: "2026-12-28", startTime: "08:00", endTime: "10:00", reason: "Segredo" }] }), cfg, q(), now)[0], "10:00");
assert.doesNotMatch(JSON.stringify(publicSlots(db({ timeBlocks: [{ id: "b", date: "2026-12-28", startTime: "08:00", endTime: "10:00", reason: "Segredo" }] }), cfg, q(), now)), /Segredo/, "motivo do bloqueio nunca vaza");
// Feriado fechado.
assert.deepEqual(publicSlots(db({ holidays: [{ id: "h", date: "2026-12-28", name: "Recesso", closed: true }] }), cfg, q(), now), []);
// Antecedência mínima e máxima; virada de dia.
assert.equal(slotProblem(db(), cfg, { ...q({ date: "2026-12-21" }), time: "10:00" }, now), "Horário com antecedência insuficiente.");
assert.equal(slotProblem(db(), cfg, { ...q({ date: "2026-12-21" }), time: "14:00" }, now), "Horário com antecedência insuficiente.", "14h hoje é só 6 h depois");
assert.equal(slotProblem(db(), cfg, { ...q({ date: "2026-12-22" }), time: "09:00" }, now), null, "amanhã 9h (25 h) pode");
assert.equal(slotProblem(db(), cfg, { ...q({ date: "2027-02-15" }), time: "09:00" }, now), "Data além do período disponível.");
assert.equal(slotProblem(db(), cfg, { ...q({ date: "2026-02-30" }), time: "09:00" }, now), "Data ou horário inválido.");
assert.equal(slotProblem(db(), cfg, { ...q(), time: "9:00" }, now), "Data ou horário inválido.");
// Profissional não publicado, inativo, inexistente; online desligado.
assert.equal(slotProblem(db(), cfg, { ...q({ professionalId: "d2" }), time: "09:00" }, now), "Profissional indisponível.");
assert.equal(slotProblem(db({ professionals: [pro({ active: false })] }), cfg, { ...q(), time: "09:00" }, now), "Profissional indisponível.");
assert.equal(slotProblem(db(), cfg, { ...q({ professionalId: "zzz" }), time: "09:00" }, now), "Profissional indisponível.");
assert.equal(slotProblem(db(), { ...cfg, enabled: false }, { ...q(), time: "09:00" }, now), "Agendamento online indisponível.");
// Sem expediente nenhum: janela padrão 7–22, nunca madrugada.
const noWh = db({ professionals: [pro({ workingHours: undefined })] });
assert.equal(slotProblem(noWh, cfg, { ...q(), time: "03:00" }, now), "Horário indisponível.");
assert.equal(slotProblem(noWh, cfg, { ...q(), time: "21:45" }, now), "Horário indisponível.", "termina depois das 22h");
assert.equal(slotProblem(noWh, cfg, { ...q(), time: "10:00" }, now), null);

// Validação do pedido: entrada não confiável.
const good = { token: "abcdefgh-1234-5678", name: "  Ana   Souza ", phone: "(11) 98888-7777", procedure: "Limpeza", professionalId: "d1", date: "2026-12-28", time: "09:00" };
const v = validateRequest(good, cfg);
assert.deepEqual([v.name, v.phone, v.durationMinutes], ["Ana Souza", "11988887777", 30]);
for (const bad of [null, "x", [], {}, { ...good, name: "A" }, { ...good, name: "x".repeat(81) }, { ...good, phone: "123" }, { ...good, token: "curto" }, { ...good, token: "a b c d e f g h i j k l" }, { ...good, procedure: "Implante" }, { ...good, procedure: "limpeza" }, { ...good, professionalId: "d2" }, { ...good, date: "2026-13-01" }, { ...good, time: "25:00" }, { ...good, name: 5 }])
  assert.throws(() => validateRequest(bad, cfg), Error);

// Paciente existente: telefone + nome iguais vincula; telefone repetido sem nome único é ambíguo; sem telefone igual, nenhum.
const pts = [{ id: "p1", fullName: "Ana Souza", phone: "(11) 98888-7777" }, { id: "p2", fullName: "Bia Lima", phone: "11 98888-7777" }, { id: "p3", fullName: "Zé", phone: "21 97777-0000" }];
assert.deepEqual(matchPatient(pts, "ana souza", "11988887777"), { kind: "one", patientId: "p1" });
assert.deepEqual(matchPatient(pts, "Carla", "11988887777"), { kind: "ambiguous" });
assert.deepEqual(matchPatient(pts, "Zé", "21977770000"), { kind: "one", patientId: "p3" });
assert.deepEqual(matchPatient(pts, "Ana", "31900000000"), { kind: "none" });
assert.deepEqual(matchPatient(pts, "Ana", "123"), { kind: "none" }, "telefone curto nunca casa");

// Reserva: revalida (horário ocupado durante o preenchimento), devolve rascunho "a confirmar" e é idempotente.
const r1 = resolveBooking(db(), cfg, v, now);
assert.ok(r1.ok && !r1.duplicate && r1.draft?.status === "to_confirm" && r1.draft.professionalId === "d1" && r1.draft.time === "09:00");
const taken = { id: "x", kind: "consultation", date: "2026-12-28", time: "09:00", durationMinutes: 30, status: "confirmed", professionalId: "d1" };
const r2 = resolveBooking(db({ appointments: [taken] }), cfg, v, now);
assert.deepEqual(r2, { ok: false, message: "Esse horário acabou de ser ocupado. Escolha outro." });
const r3 = resolveBooking({ ...db({ appointments: [taken] }), onlineRequests: [{ token: v.token, appointmentId: "ap9" }] } as never, cfg, v, now);
assert.deepEqual(r3, { ok: true, duplicate: true, appointmentId: "ap9" }, "reenvio com o mesmo token não duplica");
assert.equal(resolveBooking(db(), { ...cfg, enabled: false }, v, now).ok, false);
// Mesma pessoa reservando o mesmo horário: a primeira vence (a segunda vê o horário ocupado).
const after = db({ appointments: [{ ...taken, id: "novo", status: "to_confirm" }] });
assert.equal(resolveBooking(after, cfg, { ...v, token: "outrotoken-123456789" }, now).ok, false, "to_confirm também reserva o horário");
console.log("online-booking: ok");

