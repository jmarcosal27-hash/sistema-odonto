import assert from "node:assert/strict";
import { checkColor, checkSession, sessionLabel, MANUAL_COLORS } from "./appointment-extras.ts";
import { checkSeries, seriesProblem } from "./appointment-series.ts";
import { prepareAppointment, repeatDates, MAX_REPEAT } from "./agenda.ts";

// ---------- cor manual ----------
assert.equal(checkColor(undefined), undefined);
assert.equal(checkColor(""), undefined, "remover a cor restaura o padrão");
assert.equal(checkColor(null), undefined);
assert.equal(checkColor("#DBEAFE"), "#dbeafe", "aceita caixa diferente e devolve a da lista");
assert.throws(() => checkColor("#ff0000"), /Cor inválida/);
assert.throws(() => checkColor("red; background:url(x)"), /Cor inválida/, "nada de CSS arbitrário");
assert.ok(MANUAL_COLORS.every((c) => /^#[0-9a-f]{6}$/.test(c.hex) && c.name), "toda cor tem nome (texto alternativo)");
assert.equal(new Set(MANUAL_COLORS.map((c) => c.hex)).size, MANUAL_COLORS.length);

// ---------- sessão ----------
assert.equal(checkSession(undefined), undefined);
assert.deepEqual(checkSession({ number: 2, total: 4 }), { number: 2, total: 4 });
assert.deepEqual(checkSession({ number: 4, total: 4, planItemId: "i1" }), { number: 4, total: 4, planItemId: "i1" });
assert.throws(() => checkSession({ number: 5, total: 4 }), /maior que o total/, "sessão maior que o total");
assert.throws(() => checkSession({ number: 0, total: 4 }), /inválida/);
assert.throws(() => checkSession({ number: 1.5, total: 4 }), /inteiros/);
assert.throws(() => checkSession({ number: 1, total: 61 }), /No máximo 60/);
assert.equal(sessionLabel({ number: 2, total: 4 }), "Sessão 2 de 4");
assert.equal(sessionLabel(undefined), undefined);

// prepareAppointment aplica as duas validações e limpa o que não tem valor.
const pros = [{ id: "d1", name: "A", color: "#2563eb", active: true }];
const db = { appointments: [] as never[], timeBlocks: [] as never[], professionals: pros };
const base = { patientId: "p1", kind: "consultation", date: "2026-12-21", time: "09:00", durationMinutes: 30, status: "to_confirm", professionalId: "d1" } as never;
assert.throws(() => prepareAppointment(db, { ...base, color: "#123456" }), /Cor inválida/);
assert.throws(() => prepareAppointment(db, { ...base, session: { number: 9, total: 3 } }), /maior que o total/);
assert.equal(prepareAppointment(db, { ...base, color: "#fce7f3" }).color, "#fce7f3");
assert.equal(prepareAppointment(db, { ...base }).color, undefined, "consulta antiga sem campos novos continua válida");

// ---------- série: tudo ou nada ----------
const ap = (o: Record<string, unknown>) => ({ id: "x", patientId: "p9", kind: "consultation", date: "2026-12-21", time: "09:00", durationMinutes: 30, status: "confirmed", professionalId: "d1", ...o }) as never;
const dates4 = repeatDates("2026-12-21", 7, 4); // 21/12, 28/12, 04/01, 11/01
assert.deepEqual(dates4, ["2026-12-21", "2026-12-28", "2027-01-04", "2027-01-11"], "virada de ano");
let c = checkSeries(db, base, dates4);
assert.ok(c.ok && c.ready.length === 4, "série de 4 sem conflito: 4 ocorrências");
assert.equal(seriesProblem(c), undefined);

// Conflito na terceira ocorrência: nada fica pronto e a mensagem explica ANTES de gravar.
const conflictDb = { ...db, appointments: [ap({ id: "y", date: "2027-01-04", time: "09:15" })] };
c = checkSeries(conflictDb, base, dates4);
assert.equal(c.ok, false);
assert.deepEqual(c.items.map((x) => !!x.error), [false, false, true, false], "só a terceira falha");
assert.match(seriesProblem(c, (d) => `<${d}>`) ?? "", /Uma data da série tem problema: <2027-01-04>.*bate com outro compromisso.*Nada foi salvo/);
// Encaixe consciente libera a série inteira.
assert.ok(checkSeries(conflictDb, { ...base, forced: true }, dates4).ok);
// Duas conflitando: plural.
const two = { ...db, appointments: [ap({ id: "y", date: "2026-12-28", time: "09:00" }), ap({ id: "z", date: "2027-01-11", time: "09:00" })] };
assert.match(seriesProblem(checkSeries(two, base, dates4)) ?? "", /^2 datas da série têm problema/);
// Profissional inativo: toda a série cai (nada parcial).
const inativo = { ...db, professionals: [{ ...pros[0], active: false }] };
assert.equal(checkSeries(inativo, base, dates4).items.every((x) => !!x.error), true);
// Limites: 1 e 26 datas funcionam; a quantidade acima de 26 é barrada pelas camadas de dados (MAX_REPEAT).
assert.equal(checkSeries(db, base, repeatDates("2026-12-21", 1, 1)).ready.length, 1);
assert.equal(checkSeries(db, base, repeatDates("2026-01-01", 7, MAX_REPEAT)).ready.length, 26);
assert.equal(MAX_REPEAT, 26);
// 29 de fevereiro numa série diária atravessa o bissexto sem pular dia.
assert.deepEqual(repeatDates("2028-02-28", 1, 3), ["2028-02-28", "2028-02-29", "2028-03-01"]);
// A série não altera a agenda original (simulação em cópia).
assert.equal(db.appointments.length, 0);
// Cor e sessão passam por toda ocorrência.
const colored = checkSeries(db, { ...base, color: "#dcfce7", session: { number: 1, total: 4 } }, dates4);
assert.ok(colored.ready.every((r) => r.color === "#dcfce7" && r.session?.total === 4));

console.log("appointment-series: ok");
