import assert from "node:assert/strict";
import { birthdaysOnDay, firstName, holidaysOn, isBirthday, untimedOf } from "./agenda-day-markers.ts";

// Data de nascimento ausente, vazia ou malformada: nunca é aniversário.
assert.equal(isBirthday(undefined, "2026-12-21"), false);
assert.equal(isBirthday("", "2026-12-21"), false);
assert.equal(isBirthday("21/12/1990", "2026-12-21"), false);
assert.equal(isBirthday("1990-12-21", "21/12/2026"), false);
// Mesmo dia e mês, anos diferentes.
assert.equal(isBirthday("1991-12-21", "2026-12-21"), true);
assert.equal(isBirthday("1991-12-22", "2026-12-21"), false);
assert.equal(isBirthday("1991-11-21", "2026-12-21"), false, "mesmo dia, mês diferente");
// Nascido depois da data da agenda não conta (data de nascimento digitada errada, bebê de 2027).
assert.equal(isBirthday("2027-12-21", "2026-12-21"), false);
assert.equal(isBirthday("2026-12-21", "2026-12-21"), true, "nasceu no próprio dia");
// 29 de fevereiro: em ano bissexto é dia 29; nos demais, dia 28.
assert.equal(isBirthday("2000-02-29", "2028-02-29"), true);
assert.equal(isBirthday("2000-02-29", "2028-02-28"), false);
assert.equal(isBirthday("2000-02-29", "2026-02-28"), true);
assert.equal(isBirthday("2000-02-29", "2026-03-01"), false);
assert.equal(isBirthday("2000-02-29", "2100-02-28"), true, "2100 não é bissexto");
assert.equal(isBirthday("2000-02-28", "2026-02-28"), true, "quem nasceu em 28 não muda");
// Virada de ano: 31/12 e 01/01 são dias distintos.
assert.equal(isBirthday("1990-12-31", "2026-12-31"), true);
assert.equal(isBirthday("1990-12-31", "2027-01-01"), false);
assert.equal(isBirthday("1990-01-01", "2027-01-01"), true);

const patients = [
  { id: "p1", fullName: "Marina Teixeira", birthDate: "1991-12-21" },
  { id: "p2", fullName: "Ana Lima", birthDate: "1980-12-21" },
  { id: "p3", fullName: "Carlos Dias", birthDate: "1975-05-02" },
  { id: "p4", fullName: "Paulo Arquivado", birthDate: "1970-12-21", archived: true },
  { id: "p5", fullName: "Sem Data" },
];
const ap = (id: string, patientId: string | undefined, o: Record<string, unknown> = {}) => ({ id, patientId, kind: "consultation", status: "confirmed", time: "09:00", ...o });

// Dois aniversariantes no mesmo dia: em ordem alfabética.
assert.deepEqual(birthdaysOnDay("2026-12-21", [ap("a1", "p1"), ap("a2", "p2")], patients).map((b) => b.name), ["Ana Lima", "Marina Teixeira"]);
// Mesmo paciente com duas consultas aparece uma vez.
assert.equal(birthdaysOnDay("2026-12-21", [ap("a1", "p1"), ap("a2", "p1", { time: "14:00" })], patients).length, 1);
// Consulta cancelada, compromisso pessoal e paciente arquivado não contam.
assert.equal(birthdaysOnDay("2026-12-21", [ap("a1", "p1", { status: "cancelled" })], patients).length, 0);
assert.equal(birthdaysOnDay("2026-12-21", [ap("a1", "p1", { kind: "personal" })], patients).length, 0);
assert.equal(birthdaysOnDay("2026-12-21", [ap("a1", "p4")], patients).length, 0);
// Compromisso sem paciente, paciente que não existe mais e paciente sem data.
assert.equal(birthdaysOnDay("2026-12-21", [ap("a1", undefined), ap("a2", "zzz"), ap("a3", "p5")], patients).length, 0);
// Compromisso sem horário também sinaliza (o paciente está agendado no dia).
assert.equal(birthdaysOnDay("2026-12-21", [ap("a1", "p1", { time: undefined })], patients).length, 1);
// Aniversariante que não está agendado no dia não aparece (só os agendados).
assert.equal(birthdaysOnDay("2026-12-21", [ap("a1", "p3")], patients).length, 0);
assert.deepEqual(birthdaysOnDay("2026-12-21", [], patients), []);

// Sem horário: separa dos horários e ignora cancelados.
const list = [ap("a1", "p1"), ap("a2", "p2", { time: undefined }), ap("a3", "p3", { time: undefined, status: "cancelled" }), ap("a4", undefined, { time: "", kind: "personal" })];
assert.deepEqual(untimedOf(list).map((a) => a.id), ["a2", "a4"], "string vazia também é sem horário");

// Feriados: sem lista, nenhum (nunca inventar); com lista, só o dia certo.
assert.deepEqual(holidaysOn("2026-12-25", undefined), []);
assert.deepEqual(holidaysOn("2026-12-25", []), []);
assert.deepEqual(holidaysOn("2026-12-25", [{ date: "2026-12-25", label: "Natal" }, { date: "2026-12-24", label: "Véspera" }]), [{ date: "2026-12-25", label: "Natal" }]);

assert.equal(firstName("  Maria de Souza "), "Maria");
assert.equal(firstName(""), "");

console.log("agenda-day-markers: ok");
