import assert from "node:assert/strict";
import { alerts, checkLot, checkStockMove, daysToExpire, isExpired, lotBalance, productBalance, suggestLot, type Lot, type Movement, type Product } from "./inventory.ts";

const today = "2026-12-21";
const P: Product[] = [{ id: "p1", name: "Luva M", unit: "un", minStock: 100, active: true }, { id: "p2", name: "Anestésico", unit: "tubete", minStock: 10, active: true }, { id: "p3", name: "Velho", unit: "un", minStock: 50, active: false }];
const L: Lot[] = [
  { id: "l1", productId: "p1", code: "A1", expiresOn: "2026-12-21", receivedOn: "2026-01-10" },
  { id: "l2", productId: "p1", code: "B2", expiresOn: "2027-06-30", receivedOn: "2026-03-01" },
  { id: "l3", productId: "p2", code: "X", expiresOn: "2026-12-10", receivedOn: "2026-02-01" },
  { id: "l4", productId: "p2", code: "Y", receivedOn: "2026-05-01" },
];
const mv = (id: string, lotId: string, kind: Movement["kind"], qty: number, reason = ""): Movement => ({ id, lotId, kind, qty, reason, at: "2026-12-01T10:00:00Z" });
const M: Movement[] = [mv("1", "l1", "in", 40), mv("2", "l2", "in", 100), mv("3", "l2", "out", -30), mv("4", "l3", "in", 5), mv("5", "l4", "in", 20)];

// Saldos: entrada soma, saída reduz, histórico é a origem.
assert.equal(lotBalance(M, "l2"), 70);
assert.equal(productBalance(L, M, "p1"), 110);
assert.equal(productBalance(L, M, "p2"), 25);
assert.equal(productBalance(L, M, "p2", today), 20, "com a data, lote vencido (5) fica de fora");
assert.equal(productBalance(L, M, "p1", today), 110, "validade do próprio dia ainda conta");
assert.equal(productBalance(L, M, "nada"), 0);

// Validade: o próprio dia ainda vale; amanhã de manhã vence; sem validade nunca.
assert.equal(isExpired(L[0], today), false);
assert.equal(isExpired(L[0], "2026-12-22"), true);
assert.equal(isExpired(L[3], "2099-01-01"), false);
assert.equal(daysToExpire(L[0], today), 0);
assert.equal(daysToExpire(L[1], today), 191);
assert.equal(daysToExpire(L[3], today), null);
assert.equal(daysToExpire({ expiresOn: "2027-01-02" }, "2026-12-30"), 3, "virada de ano");

// Movimentações.
const ok = (m: Parameters<typeof checkStockMove>[0], lot = L[1], bal = 70) => checkStockMove(m, lot, bal, today);
assert.doesNotThrow(() => ok({ kind: "in", qty: 10, reason: "" }));
assert.doesNotThrow(() => ok({ kind: "out", qty: -70, reason: "" }), "esvaziar exatamente");
assert.throws(() => ok({ kind: "out", qty: -71, reason: "" }), /Saldo insuficiente: o lote tem 70/);
for (const qty of [0, 1.5, NaN, Infinity, 2_000_000]) assert.throws(() => ok({ kind: "in", qty, reason: "" }), /inteira/);
assert.throws(() => ok({ kind: "in", qty: -1, reason: "" }), /positiva/);
assert.throws(() => ok({ kind: "out", qty: 1, reason: "" }), /negativa/);
assert.throws(() => ok({ kind: "adjust", qty: -2, reason: "  " }), /justificativa/);
assert.doesNotThrow(() => ok({ kind: "adjust", qty: -2, reason: "quebrou" }));
assert.throws(() => checkStockMove({ kind: "in", qty: 1, reason: "" }, L[1], 0, today, true), /Acesso vencido/);
// Lote vencido: sai só como descarte (ajuste).
assert.throws(() => checkStockMove({ kind: "out", qty: -1, reason: "" }, L[2], 5, today), /vencido/);
assert.doesNotThrow(() => checkStockMove({ kind: "adjust", qty: -5, reason: "descarte" }, L[2], 5, today));
// Duas retiradas "simultâneas" aplicadas em sequência sobre o saldo real: a segunda é recusada (o banco precisa garantir o mesmo com trava).
let bal = lotBalance(M, "l2");
checkStockMove({ kind: "out", qty: -50, reason: "" }, L[1], bal, today); bal -= 50;
assert.throws(() => checkStockMove({ kind: "out", qty: -50, reason: "" }, L[1], bal, today), /Saldo insuficiente/);
// Correção por movimentação compensatória (não edita o passado).
const fixed = [...M, mv("6", "l2", "adjust", -5, "contagem"), mv("7", "l2", "adjust", 5, "estorno da contagem")];
assert.equal(lotBalance(fixed, "l2"), 70);

// Lotes.
assert.throws(() => checkLot({ productId: "p1", code: " a1 " }, L), /Já existe/);
assert.doesNotThrow(() => checkLot({ productId: "p2", code: "A1" }, L), "mesmo código em outro produto pode");
assert.throws(() => checkLot({ productId: "p1", code: "  " }, L), /código/);
assert.throws(() => checkLot({ productId: "p1", code: "N", expiresOn: "2026-02-30" }, L), /Validade/);
assert.throws(() => checkLot({ productId: "p1", code: "N", expiresOn: "21/12/2026" }, L), /Validade/);
assert.doesNotThrow(() => checkLot({ productId: "p1", code: "N", expiresOn: "2028-02-29" }, L), "bissexto");

// Alertas: baixo (p1 110 ≥ 100 não; p2 25 ≥ 10 não), vencido com saldo, vence em 30 dias; inativo ignorado; lote zerado ignorado.
let a = alerts(P, L, M, today);
assert.deepEqual(a.map((x) => x.kind).sort(), ["expired", "expiring"]);
assert.match(a.find((x) => x.kind === "expiring")!.text, /vence hoje/);
assert.match(a.find((x) => x.kind === "expired")!.text, /vencido há 11 dias/);
a = alerts(P, L, [...M, mv("8", "l2", "out", -70)], today);
assert.ok(a.some((x) => x.kind === "low" && x.productId === "p1"), "agora p1 tem 40 < 100");
assert.ok(!a.some((x) => x.productId === "p3"), "produto inativo não alerta");
assert.equal(alerts(P, L, [...M, mv("9", "l3", "adjust", -5, "descarte")], today).some((x) => x.lotId === "l3"), false, "lote zerado não alerta");

// Sugestão de lote: o que vence primeiro, ignorando vencido e zerado; sem validade por último.
assert.equal(suggestLot(L, M, "p1", today)?.id, "l1");
assert.equal(suggestLot(L, M, "p1", "2026-12-22")?.id, "l2", "l1 venceu");
assert.equal(suggestLot(L, M, "p2", today)?.id, "l4", "l3 vencido, sobra o sem validade");
assert.equal(suggestLot(L, [], "p1", today), undefined, "sem saldo");
console.log("inventory: ok");
