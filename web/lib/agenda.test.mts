import assert from "node:assert/strict";
import { agendaPending, canDeleteAppointment, findConflict, hasEnded, needsOutcome, closedDayMessage, nextFreeSlot, outsideWorkingHours, prepareAppointment } from "./agenda.ts";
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

// ---------- WP-06: expediente, profissional inativo, encaixe ----------
{
  const HOURS = { 1: [{ start: "08:00", end: "12:00" }, { start: "14:00", end: "18:00" }], 6: [] };
  const pros = [
    { id: "d1", name: "Dra. Ana", color: "#2563eb", active: true, workingHours: HOURS },
    { id: "d2", name: "Dr. Beto", color: "#16a34a", active: true }, // sem expediente configurado
    { id: "d3", name: "Dr. Inativo", color: "#4b5563", active: false },
  ];
  const MON = "2026-12-21", SAT = "2026-12-26";
  const base = (o: Record<string, unknown>) => ({ patientId: "p1", kind: "consultation", date: MON, time: "09:00", durationMinutes: 30, status: "to_confirm", professionalId: "d1", ...o }) as never;
  const full = (appointments: never[] = []) => ({ appointments, timeBlocks: [] as never[], professionals: pros });

  // Dentro do expediente passa; almoço, estouro de fim e dia fechado recusam com mensagem clara.
  assert.doesNotThrow(() => prepareAppointment(full(), base({})));
  assert.throws(() => prepareAppointment(full(), base({ time: "13:00" })), /fora do expediente de Dra\. Ana \(08:00–12:00 e 14:00–18:00\)/);
  assert.throws(() => prepareAppointment(full(), base({ time: "11:30", durationMinutes: 60 })), /fora do expediente/);
  assert.throws(() => prepareAppointment(full(), base({ date: SAT })), /fechado/);
  assert.doesNotThrow(() => prepareAppointment(full(), base({ time: "11:30", durationMinutes: 30 })), "termina exatamente às 12:00");
  // Encaixe consciente fura o expediente; cancelado e sem horário nunca são barrados por expediente.
  assert.doesNotThrow(() => prepareAppointment(full(), base({ time: "13:00", forced: true })));
  assert.doesNotThrow(() => prepareAppointment(full(), base({ time: "13:00", status: "cancelled" })));
  assert.doesNotThrow(() => prepareAppointment(full(), base({ time: undefined })));
  // Sem expediente configurado (ou sem profissional) nada muda em relação ao comportamento antigo.
  assert.doesNotThrow(() => prepareAppointment(full(), base({ professionalId: "d2", time: "03:00" })));
  assert.doesNotThrow(() => prepareAppointment(full(), base({ professionalId: undefined, time: "23:00" })));
  // Domingo sem chave num expediente que tem outros dias: não configurado, não bloqueia.
  assert.doesNotThrow(() => prepareAppointment(full(), base({ date: "2026-12-27", time: "03:00" })));
  // Profissional inexistente continua recusado.
  assert.throws(() => prepareAppointment(full(), base({ professionalId: "zzz" })), /não encontrado/);

  // Inativo: novo agendamento recusado; quem já estava com ele continua editável; trocar para outro inativo é recusado.
  assert.throws(() => prepareAppointment(full(), base({ professionalId: "d3" })), /inativo/);
  const old = ap({ id: "old", date: MON, time: "10:00", professionalId: "d3" });
  assert.doesNotThrow(() => prepareAppointment(full([old]), base({ id: "old", professionalId: "d3", time: "10:00", notes: "só nota" })), "histórico editável");
  assert.throws(() => prepareAppointment(full([ap({ id: "o2", date: MON, time: "10:00", professionalId: "d2" })]), base({ id: "o2", professionalId: "d3", time: "10:00" })), /inativo/);
  assert.doesNotThrow(() => prepareAppointment(full(), base({ professionalId: "d3", status: "cancelled" })), "cancelar não precisa de profissional ativo");

  // Mensagem direta.
  assert.equal(outsideWorkingHours(pros[0], { date: MON, time: "09:00", durationMinutes: 30, status: "confirmed" }), null);
  assert.match(outsideWorkingHours(pros[0], { date: MON, time: "13:00", durationMinutes: 30, status: "confirmed" }) ?? "", /13:00 fica fora/);
  assert.equal(outsideWorkingHours(undefined, { date: MON, time: "13:00", durationMinutes: 30, status: "confirmed" }), null);

  // nextFreeSlot respeita o expediente: nunca sugere 13:00 (almoço), pula para 14:00 quando a manhã está cheia.
  const manha = [ap({ id: "m1", date: MON, time: "08:00", durationMinutes: 240, professionalId: "d1" })];
  assert.equal(nextFreeSlot({ appointments: manha, timeBlocks: [], professionals: pros }, { date: MON, durationMinutes: 30, professionalId: "d1" }), "14:00");
  assert.equal(nextFreeSlot({ appointments: [], timeBlocks: [], professionals: pros }, { date: MON, durationMinutes: 30, professionalId: "d1", after: "12:00" }), "14:00", "a partir do meio-dia, só 14:00");
  assert.equal(nextFreeSlot({ appointments: [], timeBlocks: [], professionals: pros }, { date: MON, durationMinutes: 60, professionalId: "d1", after: "17:30" }), null, "60 min depois das 17:30 não cabe");
  assert.equal(nextFreeSlot({ appointments: [], timeBlocks: [], professionals: pros }, { date: SAT, durationMinutes: 30, professionalId: "d1" }), null, "sábado fechado");
  assert.equal(nextFreeSlot({ appointments: [], timeBlocks: [], professionals: pros }, { date: MON, durationMinutes: 30, professionalId: "d2" }), "07:00", "sem expediente: janela antiga");
  assert.equal(nextFreeSlot({ appointments: [], timeBlocks: [] }, { date: MON, durationMinutes: 30 }), "07:00", "chamada antiga sem profissionais continua igual");
}

// ---------- WP-09: dia fechado por feriado/recesso ----------
{
  const hol = [{ id: "h1", date: "2026-12-24", name: "Recesso de fim de ano", closed: true }, { id: "h2", date: "2026-12-25", name: "Natal", closed: false }];
  const d = { appointments: [] as never[], timeBlocks: [] as never[], professionals: [{ id: "d1", name: "A", color: "#2563eb", active: true }], holidays: hol };
  const b = (o: Record<string, unknown>) => ({ patientId: "p1", kind: "consultation", date: "2026-12-24", time: "09:00", durationMinutes: 30, status: "to_confirm", professionalId: "d1", ...o }) as never;
  assert.throws(() => prepareAppointment(d, b({})), /fechada nesse dia \(Recesso de fim de ano\)/);
  assert.doesNotThrow(() => prepareAppointment(d, b({ forced: true })), "encaixe consciente no dia fechado");
  assert.doesNotThrow(() => prepareAppointment(d, b({ date: "2026-12-25" })), "feriado aberto mantém a agenda disponível");
  assert.doesNotThrow(() => prepareAppointment(d, b({ time: undefined })), "sem horário não bloqueia");
  assert.doesNotThrow(() => prepareAppointment(d, b({ status: "cancelled" })));
  assert.equal(closedDayMessage(undefined, { date: "2026-12-24", time: "09:00", status: "confirmed" }), null);
  assert.equal(nextFreeSlot(d, { date: "2026-12-24", durationMinutes: 30 }), null, "dia fechado: nenhuma sugestão");
  assert.equal(nextFreeSlot(d, { date: "2026-12-25", durationMinutes: 30 }), "07:00");
  assert.equal(nextFreeSlot({ appointments: [], timeBlocks: [] }, { date: "2026-12-24", durationMinutes: 30 }), "07:00", "sem lista de feriados nada muda");
}

console.log("agenda: ok");
