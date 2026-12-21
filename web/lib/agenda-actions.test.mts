import assert from "node:assert/strict";
import { hotkeyAllowed, quickActions, slotHint } from "./agenda-actions.ts";

const ids = (c: Parameters<typeof quickActions>[0]) => quickActions(c).map((a) => a.id);

// Dono e demonstração (sem papel): vê tudo.
assert.deepEqual(ids({ access: { treatments: true, sales: true }, readOnly: false }), ["appointment", "block", "reminder", "event", "treatment", "sale", "waitlist"]);
// Dentista: atendimentos sim, vendas (financeiro) não.
assert.deepEqual(ids({ access: { treatments: true, sales: false }, readOnly: false }), ["appointment", "block", "reminder", "event", "treatment", "waitlist"]);
// Recepção: nem atendimento clínico nem venda.
assert.deepEqual(ids({ access: { treatments: false, sales: false }, readOnly: false }), ["appointment", "block", "reminder", "event", "waitlist"]);
// Financeiro: vendas sim, atendimento clínico não.
assert.deepEqual(ids({ access: { treatments: false, sales: true }, readOnly: false }), ["appointment", "block", "reminder", "event", "sale", "waitlist"]);

// Acesso vencido: mantém os itens, desativa o que grava e dá o motivo; a lista de espera só navega.
{
  const list = quickActions({ access: { treatments: true, sales: true }, readOnly: true });
  assert.equal(list.length, 7);
  for (const a of list) {
    if (a.id === "waitlist") assert.equal(a.disabled, undefined, "só navega");
    else assert.match(a.disabled ?? "", /Acesso vencido/);
  }
}
assert.ok(quickActions({ access: { treatments: true, sales: true }, readOnly: false }).every((a) => !a.disabled));

// Atalho (N, T): não dispara em campo de texto, menu, aba, nem com janela aberta.
assert.equal(hotkeyAllowed({ tagName: "BODY" }, false), true);
assert.equal(hotkeyAllowed({ tagName: "INPUT" }, false), false);
assert.equal(hotkeyAllowed({ tagName: "TEXTAREA" }, false), false);
assert.equal(hotkeyAllowed({ tagName: "SELECT" }, false), false);
assert.equal(hotkeyAllowed({ tagName: "DIV", isContentEditable: true }, false), false);
assert.equal(hotkeyAllowed({ tagName: "BUTTON", role: "menuitem" }, false), false);
assert.equal(hotkeyAllowed({ tagName: "BUTTON", role: "tab" }, false), false);
assert.equal(hotkeyAllowed({ tagName: "BODY" }, true), false, "janela aberta");
assert.equal(hotkeyAllowed({ tagName: "BUTTON", role: null }, false), true);

// Dica da célula: só horário livre.
assert.equal(slotHint("free", "09:30"), "Adicionar às 09:30");
assert.equal(slotHint("busy", "09:30"), null);
assert.equal(slotHint("blocked", "09:30"), null);

console.log("agenda-actions: ok");
