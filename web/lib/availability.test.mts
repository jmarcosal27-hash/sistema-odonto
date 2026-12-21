import assert from "node:assert/strict";
import { describeDay, dayWindows, fitsWorkingHours, fromDayHours, gridWindow, weeklyGridWindow, normalizeWorkingHours, unavailableRanges, validateWorkingHours, weekdayOf, type WorkingHours } from "./availability.ts";

// Dia da semana: sem depender do fuso; data inexistente ou malformada não passa.
assert.equal(weekdayOf("2026-12-21"), 1); // segunda
assert.equal(weekdayOf("2026-12-20"), 0);
assert.equal(weekdayOf("2026-12-26"), 6);
assert.equal(weekdayOf("2027-01-01"), 5, "virada de ano");
assert.equal(weekdayOf("2028-02-29"), 2, "bissexto");
assert.equal(weekdayOf("2026-02-29"), null, "29/02 em ano comum");
assert.equal(weekdayOf("2026-04-31"), null);
assert.equal(weekdayOf("21/12/2026"), null);
assert.equal(weekdayOf(""), null);

// Expediente típico: manhã e tarde, segunda a sexta; sábado fechado de propósito; domingo sem configuração.
const wh: WorkingHours = {
  1: [{ start: "08:00", end: "12:00" }, { start: "14:00", end: "18:00" }],
  2: [{ start: "14:00", end: "18:00" }, { start: "08:00", end: "12:00" }], // fora de ordem
  6: [],
};
const MON = "2026-12-21", TUE = "2026-12-22", SAT = "2026-12-26", SUN = "2026-12-27", WED = "2026-12-23";
assert.equal(validateWorkingHours(wh), undefined);
assert.deepEqual(dayWindows(wh, MON), [{ start: 480, end: 720 }, { start: 840, end: 1080 }]);
assert.deepEqual(dayWindows(wh, TUE), [{ start: 480, end: 720 }, { start: 840, end: 1080 }], "ordena");
assert.deepEqual(dayWindows(wh, SAT), [], "sábado explicitamente fechado");
assert.equal(dayWindows(wh, SUN), null, "domingo não configurado");
assert.equal(dayWindows(undefined, MON), null);
assert.equal(dayWindows(wh, "2026-02-30"), null);

// Critérios do plano: 13:00 é almoço; 60 min às 11:30 estoura o expediente.
assert.equal(fitsWorkingHours(wh, MON, 13 * 60, 30), false, "almoço");
assert.equal(fitsWorkingHours(wh, MON, 11 * 60 + 30, 60), false, "ultrapassa 12:00");
assert.equal(fitsWorkingHours(wh, MON, 11 * 60, 60), true, "termina exatamente às 12:00");
assert.equal(fitsWorkingHours(wh, MON, 8 * 60, 30), true);
assert.equal(fitsWorkingHours(wh, MON, 7 * 60 + 30, 30), false, "antes de abrir");
assert.equal(fitsWorkingHours(wh, MON, 11 * 60 + 45, 30 + 150), false, "atravessa o almoço inteiro");
assert.equal(fitsWorkingHours(wh, SAT, 9 * 60, 30), false, "dia fechado");
assert.equal(fitsWorkingHours(wh, SUN, 3 * 60, 30), true, "não configurado: não bloqueia");
assert.equal(fitsWorkingHours(undefined, MON, 3 * 60, 30), true);
assert.equal(fitsWorkingHours(wh, WED, 3 * 60, 30), true, "quarta sem chave");

// Mensagens.
assert.equal(describeDay(wh, MON), "08:00–12:00 e 14:00–18:00");
assert.equal(describeDay(wh, SAT), "fechado");
assert.equal(describeDay(wh, SUN), "sem expediente configurado");

// Hachura: o que está fora do expediente dentro da janela da grade.
assert.deepEqual(unavailableRanges(wh, MON, 420, 1320), [{ start: 420, end: 480 }, { start: 720, end: 840 }, { start: 1080, end: 1320 }]);
assert.deepEqual(unavailableRanges(wh, SAT, 420, 1320), [{ start: 420, end: 1320 }], "dia fechado: tudo");
assert.deepEqual(unavailableRanges(wh, SUN, 420, 1320), [], "não configurado: nada");
assert.deepEqual(unavailableRanges({ 1: [{ start: "06:00", end: "23:00" }] }, MON, 420, 1320), [], "expediente maior que a janela");
assert.deepEqual(unavailableRanges({ 1: [{ start: "09:00", end: "10:00" }] }, MON, 540, 600), [], "janela igual ao expediente");

// Janela da grade cresce para caber expedientes fora do padrão, nunca encolhe.
assert.deepEqual(gridWindow([undefined], MON), { start: 420, end: 1320 });
assert.deepEqual(gridWindow([wh], MON), { start: 420, end: 1320 });
assert.deepEqual(gridWindow([{ 1: [{ start: "05:30", end: "23:15" }] }], MON), { start: 300, end: 1440 });
assert.deepEqual(gridWindow([{ 1: [{ start: "05:30", end: "23:15" }] }, wh], TUE), { start: 420, end: 1320 }, "outro dia não influencia");

// Janela estável da semana: qualquer dia alarga, nada encolhe, 24:00 é o teto.
assert.deepEqual(weeklyGridWindow([]), { start: 420, end: 1320 });
assert.deepEqual(weeklyGridWindow([wh, undefined]), { start: 420, end: 1320 });
assert.deepEqual(weeklyGridWindow([{ 6: [{ start: "05:00", end: "13:30" }] }, wh]), { start: 300, end: 1320 });
assert.deepEqual(weeklyGridWindow([{ 0: [{ start: "20:00", end: "23:59" }] }]), { start: 420, end: 1440 });

// Validação.
const bad = (x: unknown) => validateWorkingHours(x);
assert.match(bad({ 1: [{ start: "12:00", end: "08:00" }] }) ?? "", /depois do início/);
assert.match(bad({ 1: [{ start: "08:00", end: "08:00" }] }) ?? "", /depois do início/);
assert.match(bad({ 1: [{ start: "08:00", end: "12:00" }, { start: "11:00", end: "15:00" }] }) ?? "", /se sobrepõem/);
assert.match(bad({ 1: [{ start: "14:00", end: "18:00" }, { start: "08:00", end: "13:00" }, { start: "12:30", end: "14:30" }] }) ?? "", /se sobrepõem/);
assert.equal(bad({ 1: [{ start: "08:00", end: "12:00" }, { start: "12:00", end: "15:00" }] }), undefined, "encostar é permitido");
assert.match(bad({ 1: [{ start: "8:00", end: "12:00" }] }) ?? "", /HH:mm/);
assert.match(bad({ 1: [{ start: "24:00", end: "25:00" }] }) ?? "", /HH:mm/);
assert.match(bad({ 1: [{ start: "08:60", end: "09:00" }] }) ?? "", /HH:mm/);
assert.match(bad({ 7: [] }) ?? "", /inválido/);
assert.match(bad({ x: [] }) ?? "", /inválido/);
assert.match(bad({ 1: "oi" }) ?? "", /inválido/);
assert.match(bad({ 1: [null] }) ?? "", /HH:mm/);
assert.match(bad({ 1: [{ start: 800, end: 900 }] }) ?? "", /HH:mm/);
assert.match(bad([]) ?? "", /inválido/);
assert.match(bad("x") ?? "", /inválido/);
assert.match(bad({ 1: Array.from({ length: 5 }, (_, i) => ({ start: `0${i}:00`, end: `0${i}:30` })) }) ?? "", /no máximo/);
assert.equal(bad(undefined), undefined);
assert.equal(bad(null), undefined);
assert.equal(bad({}), undefined);

// Normalização: ordena, copia, descarta vazio total.
const n = normalizeWorkingHours(wh)!;
assert.deepEqual(n[2], [{ start: "08:00", end: "12:00" }, { start: "14:00", end: "18:00" }]);
assert.deepEqual(n[6], [], "fechado continua fechado");
assert.notEqual(n[1], wh[1], "é cópia");
assert.equal(normalizeWorkingHours({}), undefined);
assert.equal(normalizeWorkingHours(null), undefined);
assert.equal(normalizeWorkingHours(undefined), undefined);
assert.throws(() => normalizeWorkingHours({ 1: [{ start: "10:00", end: "09:00" }] }), /depois do início/);

// Horário do onboarding vira expediente (domingo primeiro, fechado = lista vazia).
const fromOnb = fromDayHours([
  { open: false, start: "08:00", end: "18:00" }, { open: true, start: "08:00", end: "18:00" }, { open: true, start: "09:00", end: "17:00" },
  { open: true, start: "08:00", end: "18:00" }, { open: true, start: "08:00", end: "18:00" }, { open: true, start: "08:00", end: "18:00" }, { open: false, start: "08:00", end: "12:00" },
]);
assert.deepEqual(fromOnb[0], []);
assert.deepEqual(fromOnb[2], [{ start: "09:00", end: "17:00" }]);
assert.deepEqual(fromOnb[6], []);
assert.equal(validateWorkingHours(fromOnb), undefined);

console.log("availability: ok");
