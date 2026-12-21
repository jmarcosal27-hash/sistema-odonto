import assert from "node:assert/strict";
import { AGENDA_VIEWS, agendaHref, isRealDate, monthCells, parseAgendaSearch, programRange, shiftPeriod } from "./agenda-navigation.ts";

const TODAY = "2026-12-21";

// Datas reais.
assert.ok(isRealDate("2028-02-29") && isRealDate("2026-12-31"));
for (const bad of ["2026-02-29", "2026-02-30", "2026-13-01", "2026-00-10", "2026-12-32", "21/12/2026", "", null, undefined, "2026-1-5", "1800-01-01", "2300-01-01"]) assert.equal(isRealDate(bad as never), false, String(bad));

// URL → estado: padrão, visão inválida, data inexistente, parâmetros extras, com e sem "?".
assert.deepEqual(parseAgendaSearch("", TODAY), { view: "day", date: TODAY });
assert.deepEqual(parseAgendaSearch("?view=month&date=2026-05-10", TODAY), { view: "month", date: "2026-05-10" });
assert.deepEqual(parseAgendaSearch("view=program&date=2027-01-01", TODAY), { view: "program", date: "2027-01-01" });
assert.deepEqual(parseAgendaSearch("?view=semestre&date=2026-05-10", TODAY), { view: "day", date: "2026-05-10" }, "visão inválida vira Dia");
assert.deepEqual(parseAgendaSearch("?view=week&date=2026-02-30", TODAY), { view: "week", date: TODAY }, "data inexistente vira hoje");
assert.deepEqual(parseAgendaSearch("?view=week&date=<script>", TODAY), { view: "week", date: TODAY });
assert.deepEqual(parseAgendaSearch("?paciente=Maria&view=day&x=1", TODAY), { view: "day", date: TODAY }, "extras ignorados");
assert.deepEqual(parseAgendaSearch("?view=WEEK", TODAY), { view: "day", date: TODAY }, "caixa importa");
assert.equal(AGENDA_VIEWS.length, 4);

// Estado → URL: ida e volta, e nada pessoal.
assert.equal(agendaHref("day", TODAY, TODAY), "/agenda");
assert.equal(agendaHref("day", "2026-12-22", TODAY), "/agenda?view=day&date=2026-12-22");
assert.equal(agendaHref("month", TODAY, TODAY), "/agenda?view=month&date=2026-12-21");
for (const v of AGENDA_VIEWS) for (const d of ["2026-12-21", "2028-02-29", "2027-01-01"]) {
  const href = agendaHref(v.value, d, TODAY);
  assert.deepEqual(parseAgendaSearch(href.includes("?") ? href.slice(href.indexOf("?")) : "", TODAY), { view: v.value, date: href === "/agenda" ? TODAY : d }, `${v.value} ${d}`);
}

// Deslocamento de período.
assert.equal(shiftPeriod("day", "2026-12-31", 1), "2027-01-01");
assert.equal(shiftPeriod("day", "2027-01-01", -1), "2026-12-31");
assert.equal(shiftPeriod("week", "2026-12-28", 1), "2027-01-04", "semana atravessa dois anos");
assert.equal(shiftPeriod("month", "2026-01-31", 1), "2026-02-28", "31/01 + 1 mês cai no fim de fevereiro");
assert.equal(shiftPeriod("month", "2028-01-31", 1), "2028-02-29", "bissexto");
assert.equal(shiftPeriod("month", "2026-12-15", 1), "2027-01-15", "dezembro para janeiro");
assert.equal(shiftPeriod("month", "2027-01-15", -1), "2026-12-15", "janeiro para dezembro");
assert.equal(shiftPeriod("month", "2026-03-31", -1), "2026-02-28");
assert.equal(shiftPeriod("program", "2026-12-21", 1), "2027-01-04");
assert.equal(shiftPeriod("program", "2026-12-21", -1), "2026-12-07");

// Grade do mês: domingo primeiro; 4, 5 ou 6 semanas; sempre 7 por linha; dias vizinhos marcados.
const feb26 = monthCells("2026-02-10"); // fev/2026 começa no domingo e tem 28 dias: exatamente 4 semanas
assert.equal(feb26.length, 4);
assert.equal(feb26[0][0].date, "2026-02-01");
assert.ok(feb26.flat().every((c) => c.inMonth));
const dez26 = monthCells("2026-12-21"); // dez/2026 começa numa terça
assert.equal(dez26.length, 5);
assert.equal(dez26[0][0].date, "2026-11-29");
assert.equal(dez26[0][0].inMonth, false);
assert.equal(dez26[0][2].date, "2026-12-01");
assert.equal(dez26.at(-1)!.at(-1)!.date, "2027-01-02");
const aug26 = monthCells("2026-08-01"); // ago/2026 começa no sábado e tem 31 dias: 6 semanas
assert.equal(aug26.length, 6);
assert.ok([feb26, dez26, aug26].every((g) => g.every((row) => row.length === 7)));
const flat = dez26.flat();
assert.equal(new Set(flat.map((c) => c.date)).size, flat.length, "sem datas repetidas");
assert.equal(flat.filter((c) => c.inMonth).length, 31);
assert.equal(monthCells("2028-02-10").flat().filter((c) => c.inMonth).length, 29, "fevereiro bissexto");
assert.equal(monthCells("2027-01-01")[0][0].date, "2026-12-27", "janeiro puxa dias de dezembro do ano anterior");

// Programação: 14 dias, inclusive.
assert.deepEqual(programRange("2026-12-21"), { from: "2026-12-21", to: "2027-01-03" });
assert.deepEqual(programRange("2028-02-20"), { from: "2028-02-20", to: "2028-03-04" });

console.log("agenda-navigation: ok");
