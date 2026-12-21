import assert from "node:assert/strict";
import { checkHoliday, closedHoliday, easter, holidaysOnDate, nationalHolidays, shiftDay } from "./holidays.ts";

// Páscoa conhecida.
assert.equal(easter(2024), "2024-03-31");
assert.equal(easter(2025), "2025-04-20");
assert.equal(easter(2026), "2026-04-05");
assert.equal(easter(2027), "2027-03-28");
assert.equal(easter(2028), "2028-04-16");
assert.equal(easter(2038), "2038-04-25", "limite tardio");
assert.equal(easter(2285), "2285-03-22", "limite precoce");

// Soma de dias: virada de mês, ano e bissexto, sem fuso.
assert.equal(shiftDay("2026-12-31", 1), "2027-01-01");
assert.equal(shiftDay("2027-01-01", -1), "2026-12-31");
assert.equal(shiftDay("2028-02-28", 1), "2028-02-29");
assert.equal(shiftDay("2027-02-28", 1), "2027-03-01");
assert.equal(shiftDay("2026-03-01", -60), "2025-12-31");

// Calendário nacional de 2026 (regras móveis a partir da Páscoa de 5/4).
const n26 = nationalHolidays(2026);
const at = (label: string) => n26.find((h) => h.label.startsWith(label))?.date;
assert.equal(at("Sexta-feira Santa"), "2026-04-03");
assert.equal(at("Corpus Christi"), "2026-06-04");
assert.deepEqual(n26.filter((h) => h.label.startsWith("Carnaval")).map((h) => h.date), ["2026-02-16", "2026-02-17"]);
assert.equal(at("Tiradentes"), "2026-04-21");
assert.equal(at("Natal"), "2026-12-25");
assert.equal(at("Dia da Consciência Negra"), "2026-11-20");
assert.equal(n26.length, 13);
assert.ok(n26.every((h, i) => i === 0 || h.date >= n26[i - 1].date), "ordenado");
assert.ok(n26.every((h) => !h.closed && h.source === "nacional"), "feriado nacional só avisa, nunca fecha sozinho");
// Ano bissexto: Carnaval e Páscoa corretos (Páscoa 2028 = 16/4).
assert.deepEqual(nationalHolidays(2028).filter((h) => h.label.startsWith("Carnaval")).map((h) => h.date), ["2028-02-28", "2028-02-29"]);

// Dia a dia: nacional aparece no dia certo e em nenhum outro; virada de ano não desloca.
assert.deepEqual(holidaysOnDate("2026-12-25", []).map((h) => h.label), ["Natal"]);
assert.deepEqual(holidaysOnDate("2026-12-24", undefined), []);
assert.deepEqual(holidaysOnDate("2027-01-01", undefined).map((h) => h.label), ["Confraternização Universal"]);
assert.deepEqual(holidaysOnDate("2026-12-31", undefined), []);
assert.deepEqual(holidaysOnDate("lixo", undefined), []);
assert.deepEqual(holidaysOnDate("0001-01-01", undefined), [], "ano fora da faixa não quebra");

// Cadastro da clínica: municipal, recesso, e feriado nacional em que a clínica trabalha ou fecha.
const custom = [
  { id: "a", date: "2026-08-15", name: "Aniversário da cidade", closed: true },
  { id: "b", date: "2026-12-24", name: "Recesso de fim de ano", closed: true },
  { id: "c", date: "2026-12-25", name: "Natal", closed: false }, // a clínica trabalha no Natal
  { id: "d", date: "2026-11-02", name: "Ponte de Finados", closed: true }, // coincide com Finados, nome diferente
];
assert.deepEqual(holidaysOnDate("2026-08-15", custom).map((h) => [h.label, h.source, h.closed]), [["Aniversário da cidade", "clínica", true]]);
assert.equal(closedHoliday("2026-12-24", custom)?.name, "Recesso de fim de ano");
assert.equal(closedHoliday("2026-12-25", custom), undefined, "feriado aberto mantém a agenda disponível");
assert.equal(closedHoliday("2026-12-23", custom), undefined);
assert.equal(closedHoliday("2026-12-24", undefined), undefined);
assert.deepEqual(holidaysOnDate("2026-12-25", custom).map((h) => h.label), ["Natal"], "mesmo nome: não repete o nacional");
assert.deepEqual(holidaysOnDate("2026-11-02", custom).map((h) => h.label), ["Ponte de Finados", "Finados"], "feriados coincidentes aparecem os dois");
assert.equal(closedHoliday("2026-11-02", custom)?.name, "Ponte de Finados");

// Validação do cadastro.
assert.deepEqual(checkHoliday({ date: "2026-05-20", name: "  Santo   Padroeiro ", closed: true }, custom), { date: "2026-05-20", name: "Santo Padroeiro", closed: true });
assert.throws(() => checkHoliday({ date: "2026-05-20", name: " ", closed: true }, custom), /Dê um nome/);
assert.throws(() => checkHoliday({ date: "2026-05-20", name: "x".repeat(81), closed: true }, custom), /até 80/);
assert.throws(() => checkHoliday({ date: "2026-02-29", name: "Inexistente", closed: true }, custom), /Data inválida/, "29/02 em ano comum");
assert.doesNotThrow(() => checkHoliday({ date: "2028-02-29", name: "Bissexto", closed: false }, custom));
assert.throws(() => checkHoliday({ date: "20/05/2026", name: "X", closed: true }, custom), /Data inválida/);
assert.throws(() => checkHoliday({ date: "2026-12-24", name: "recesso de fim de ano", closed: true }, custom), /já está cadastrado/);
assert.doesNotThrow(() => checkHoliday({ date: "2026-12-24", name: "Recesso de fim de ano", closed: false }, custom, "b"), "editar o próprio registro");

console.log("holidays: ok");
