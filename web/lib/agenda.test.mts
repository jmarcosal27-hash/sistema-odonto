import assert from "node:assert/strict";
import { agendaPending, canDeleteAppointment, findConflict, hasEnded, needsOutcome, nextFreeSlot } from "./agenda.ts";
import { findDuplicates, matchesPatientQuery, samePhone, similarNames } from "./patient-match.ts";

const db = (appointments: never[] = [], timeBlocks: never[] = []) => ({ appointments, timeBlocks });
const ap = (o: Record<string, unknown>) => ({ id: "x", patientId: "p1", kind: "consultation", date: "2026-12-20", time: "09:00", durationMinutes: 30, status: "to_confirm", ...o }) as never;
const now = new Date(2026, 11, 20, 10, 0); // 20/12/2026 10:00

// Conflito: mesmo profissional/horário bate; profissional diferente não; fim encostando não bate.
{
  const d = db([ap({ id: "a", time: "09:00", professionalId: "d1" })]);
  assert.ok(findConflict(d, { date: "2026-12-20", time: "09:15", durationMinutes: 30, status: "to_confirm", professionalId: "d1" }));
  assert.equal(findConflict(d, { date: "2026-12-20", time: "09:15", durationMinutes: 30, status: "to_confirm", professionalId: "d2" }), null);
  assert.equal(findConflict(d, { date: "2026-12-20", time: "09:30", durationMinutes: 30, status: "to_confirm", professionalId: "d1" }), null);
  assert.equal(findConflict(d, { id: "a", date: "2026-12-20", time: "09:00", durationMinutes: 30, status: "to_confirm", professionalId: "d1" }), null, "ignora o próprio");
  assert.equal(findConflict(d, { date: "2026-12-20", time: "", durationMinutes: 30, status: "to_confirm", professionalId: "d1" }), null, "sem horário não conflita");
}

// Próximo horário livre: pula ocupados e bloqueios.
{
  const d = db([ap({ id: "a", time: "07:00", durationMinutes: 60, professionalId: "d1" })], [{ id: "b", date: "2026-12-20", startTime: "08:00", endTime: "08:30", reason: "Almoço", professionalId: "d1" } as never]);
  assert.equal(nextFreeSlot(d, { date: "2026-12-20", durationMinutes: 30, professionalId: "d1" }), "08:30");
  assert.equal(nextFreeSlot(d, { date: "2026-12-20", durationMinutes: 30, professionalId: "d2" }), "07:00");
  assert.equal(nextFreeSlot(d, { date: "2026-12-20", durationMinutes: 30, professionalId: "d1", after: "10:10" }), "10:15");
  assert.equal(nextFreeSlot(d, { date: "2026-12-20", durationMinutes: 30, after: "21:45" }), null);
}

// Pendentes passadas: horário que acabou, sem desfecho.
{
  assert.equal(hasEnded({ date: "2026-12-20", time: "09:00", durationMinutes: 30 }, now), true);
  assert.equal(hasEnded({ date: "2026-12-20", time: "09:45", durationMinutes: 30 }, now), false);
  assert.equal(hasEnded({ date: "2026-12-20", durationMinutes: 30 }, now), false, "sem hora: só depois do dia");
  assert.equal(hasEnded({ date: "2026-12-19", durationMinutes: 30 }, now), true);
  assert.equal(needsOutcome(ap({}), now), true);
  assert.equal(needsOutcome(ap({ status: "done" }), now), false);
  assert.equal(needsOutcome(ap({ status: "no_show" }), now), false);
  assert.equal(needsOutcome(ap({ status: "cancelled" }), now), false);
  assert.equal(needsOutcome(ap({ patientId: undefined, kind: "personal" }), now), false);
  const list = [ap({ id: "1" }), ap({ id: "2", date: "2026-12-21", time: "09:00" }), ap({ id: "3", date: "2026-12-30" }), ap({ id: "4", patientId: "p2" }), ap({ id: "5", status: "confirmed", date: "2026-12-18" })];
  const all = agendaPending(list, now);
  assert.deepEqual(all.resolve.map((a: { id: string }) => a.id), ["5", "1", "4"]);
  assert.deepEqual(all.confirm.map((a: { id: string }) => a.id), ["2"], "3 fica fora da janela de 7 dias");
  assert.equal(all.total, 4);
  const one = agendaPending(list, now, { patientId: "p1" });
  assert.deepEqual(one.resolve.map((a: { id: string }) => a.id), ["5", "1"], "a ficha usa a mesma regra");
}

assert.equal(canDeleteAppointment("owner"), true);
assert.equal(canDeleteAppointment("receptionist"), true);
assert.equal(canDeleteAppointment("dentist"), false);
assert.equal(canDeleteAppointment("finance"), false);
assert.equal(canDeleteAppointment(undefined), true);

// Paciente duplicado e busca.
{
  const ps = [
    { id: "1", fullName: "Maria da Silva", phone: "(11) 98888-7777", cpf: "529.982.247-25" },
    { id: "2", fullName: "João Pereira", phone: "(11) 98888-7777" },
    { id: "3", fullName: "Ana Souza" },
  ];
  assert.equal(findDuplicates(ps, { fullName: "Outra Pessoa", cpf: "52998224725" })[0].reason, "cpf");
  assert.equal(findDuplicates(ps, { fullName: "Maria da Silva", phone: "11988887777" })[0].reason, "name_phone");
  assert.equal(findDuplicates(ps, { fullName: "Maria Silva da", phone: "11 98888-7777" })[0].reason, "name_phone");
  assert.equal(findDuplicates(ps, { fullName: "MARIA DA SILVA" })[0].reason, "name");
  assert.equal(findDuplicates(ps, { fullName: "Carlos Lima", phone: "11988887777" }).length, 0, "telefone da família não conta");
  assert.equal(findDuplicates(ps, { id: "1", fullName: "Maria da Silva", cpf: "52998224725" }).length, 0, "ignora o próprio na edição");
  assert.equal(similarNames("Jose Antonio Lima", "José Antônio Lima"), true);
  assert.equal(similarNames("Ana", "Ane"), false, "nomes curtos exigem igualdade");
  assert.equal(samePhone("(11) 98888-7777", "+55 11 8888-7777"), true);
  assert.equal(matchesPatientQuery(ps[0], "maría"), true);
  assert.equal(matchesPatientQuery(ps[0], "98888"), true);
  assert.equal(matchesPatientQuery(ps[0], "529.982"), true);
  assert.equal(matchesPatientQuery(ps[2], "98888"), false);
}
console.log("agenda: ok");
