import assert from "node:assert/strict";
import { cardAria, cardText, displayName, linesFor, proColor, proTint } from "./agenda-card.ts";

// Nome: curto, composto e muito longo.
assert.equal(displayName("Ana"), "Ana");
assert.equal(displayName("Ana Lima"), "Ana Lima");
assert.equal(displayName("Maria de Souza Oliveira"), "Maria Oliveira");
assert.equal(displayName("  Maria   de   Souza  "), "Maria Souza", "espaços extras são normalizados");
assert.equal(displayName("João Pedro da Silva Santos Nogueira Albuquerque"), "João Albuquerque");
assert.equal(displayName("Curso de implantes Zimmer", true), "Curso de implantes Zimmer", "pessoal mantém o título inteiro");
assert.equal(displayName("", false), "");

// Linhas por altura: consultas de 5, 15, 30, 60 e 120 min a 1,6 px/min (zoom 30 min), com a folga de 2 px do cartão.
const h = (min: number) => Math.max(28, min * 1.6 - 2);
assert.equal(linesFor(h(5)), 1);
assert.equal(linesFor(h(15)), 1, "15 min = 28 px: uma linha");
assert.equal(linesFor(h(30)), 2, "30 min = 46 px");
assert.equal(linesFor(h(60)), 3);
assert.equal(linesFor(h(120)), 3);
assert.equal(linesFor(0), 1, "nunca zero linhas");
assert.equal(linesFor(-10), 1);

const base = { who: "Maria de Souza Oliveira", personal: false, time: "09:00", endTime: "09:30", what: "Retorno" };

// 1 linha: horário e nome (o nome nunca some).
assert.deepEqual(cardText({ ...base, height: 28 }).lines, ["09:00 Maria Oliveira"]);
// 2 linhas: nome e "horário–fim · procedimento".
assert.deepEqual(cardText({ ...base, height: 46 }).lines, ["Maria Oliveira", "09:00–09:30 · Retorno"]);
// 3 linhas: acrescenta profissional e etiqueta; sem nenhum dos dois, fica em 2.
assert.deepEqual(cardText({ ...base, height: 90, proName: "Dra. Ana", label: "Orto" }).lines, ["Maria Oliveira", "09:00–09:30 · Retorno", "Dra. Ana · Orto"]);
assert.deepEqual(cardText({ ...base, height: 46, compact: true }).lines, ["Maria Oliveira", "09:00 Retorno"]);
assert.deepEqual(cardText({ ...base, height: 90 }).lines, ["Maria Oliveira", "09:00–09:30 · Retorno"]);
assert.deepEqual(cardText({ ...base, height: 90, label: "Urgência" }).lines.at(-1), "Urgência");
// Título do cartão guarda o nome inteiro; paciente sem cadastro cai em "Paciente".
assert.equal(cardText({ ...base, height: 46 }).title, "Maria de Souza Oliveira");
assert.deepEqual(cardText({ ...base, who: "Paciente", height: 46 }).lines[0], "Paciente");
// Compromisso pessoal e múltiplos procedimentos (o "+N" vem pronto em `what`).
assert.deepEqual(cardText({ ...base, who: "Curso de implantes", personal: true, what: "Pessoal", height: 46 }).lines, ["Curso de implantes", "09:00–09:30 · Pessoal"]);
assert.equal(cardText({ ...base, what: "Limpeza +2", height: 46 }).lines[1], "09:00–09:30 · Limpeza +2");

// Texto acessível leva tudo, inclusive o que o cartão corta.
assert.equal(
  cardAria({ who: "Maria de Souza Oliveira", time: "09:00", endTime: "09:30", what: "Retorno", minutes: 30, statusLabel: "Confirmado", proName: "Dra. Ana", forced: true, label: "Orto" }),
  "09:00 às 09:30, Maria de Souza Oliveira, Retorno, 30 minutos, confirmado, Dra. Ana, encaixe, etiqueta Orto",
);
assert.equal(cardAria({ who: "Ana", time: "10:00", endTime: "10:15", what: "Consulta", minutes: 15, statusLabel: "A confirmar" }), "10:00 às 10:15, Ana, Consulta, 15 minutos, a confirmar");

// Cor do profissional: válida, ausente e inválida.
assert.equal(proColor("#2563eb"), "#2563eb");
assert.equal(proColor(undefined), "var(--brand)");
assert.equal(proColor("azul"), "var(--brand)");
assert.equal(proColor("#12345"), "var(--brand)", "curto demais");
assert.equal(proColor("url(javascript:1)"), "var(--brand)", "nunca deixa texto livre entrar no estilo");
assert.ok(proTint("#2563eb").includes("#2563eb") && proTint("#2563eb").includes("14%"));
assert.ok(proTint("zzz").includes("var(--brand)"));

console.log("agenda-card: ok");
