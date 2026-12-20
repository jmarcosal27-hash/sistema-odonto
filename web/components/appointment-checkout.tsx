"use client";

import { Fragment, useState } from "react";
import { ArrowLeft, Pencil, TriangleAlert, User } from "lucide-react";
import { api, budgetItemsFor, loggedForAppointment, PAYMENT_METHODS, useDb } from "@/lib/store";
import { dateBR, money, parseMoney, todayISO } from "@/lib/format";
import { STATUS_LABEL } from "@/lib/agenda";
import type { Appointment, PaymentMethod } from "@/lib/types";
import { Button, Field, Input, Modal, Select, Toggle } from "./ui";
import { useToast } from "./toast";

/**
 * Fechamento do atendimento a partir do card da agenda. O agendamento não tem vínculo com orçamento/parcelas,
 * então cada procedimento vira um atendimento avulso (api.treatments.log, o mesmo fluxo de "Registrar atendimento"),
 * que entra no Caixa e no Financeiro quando marcado como recebido. Sem parcelas aqui: parcelar é pelo plano do paciente.
 * Procedimento já em orçamento autorizado fica bloqueado por padrão (o valor já está nas parcelas; lançar soma em dobro).
 * Visual de "comanda": tabela de itens com seleção; a coluna Descontos é só informativa (não há desconto por item).
 */
export function AppointmentCheckout({ appointment: a, onClose }: { appointment: Appointment; onClose: () => void }) {
  const db = useDb();
  const toast = useToast();
  const procs = a.procedures ?? [];
  const [prices, setPrices] = useState(() => procs.map((p) => (p.priceCents / 100).toFixed(2).replace(".", ",")));
  const [received, setReceived] = useState(true);
  const [method, setMethod] = useState<PaymentMethod | "">("");
  const [force, setForce] = useState<Set<number>>(new Set());
  const [free, setFree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [off, setOff] = useState<Set<number>>(new Set()); // itens desmarcados na comanda
  const [editing, setEditing] = useState<number | null>(null);
  if (!db || !a.patientId) return null;
  const patientId = a.patientId;
  const patient = db.patients.find((p) => p.id === patientId);

  // Lançamento já feito: pelo vínculo com o agendamento; reserva (nuvem sem a migration) por paciente+dia+nome,
  // contando ocorrências para dois procedimentos iguais da mesma consulta não se bloquearem por engano.
  // O lançamento grava performedAt = hoje, então a reserva procura exatamente o mesmo dia (consulta de ontem fechada hoje também).
  const today = todayISO();
  // shortcut: reserva só vale para o mesmo dia; aplicar a migration 20261127000001 para trava definitiva
  const legacy = db.treatments.filter((t) => !t.appointmentId && t.patientId === patientId && t.performedAt === today && t.paymentStatus !== "budget");
  const loggedOn = procs.map((p, i) => {
    const linked = loggedForAppointment(db, a.id, i);
    if (linked) return linked.performedAt;
    const rank = procs.slice(0, i).filter((q) => q.name === p.name).length;
    const hits = legacy.filter((t) => t.procedureName === p.name);
    return rank < hits.length ? hits[rank].performedAt : undefined;
  });
  const inBudget = budgetItemsFor(db, patientId, procs);
  const blocked = (i: number) => !loggedOn[i] && inBudget[i].length > 0 && !force.has(i);
  const cents = prices.map((v) => parseMoney(v));
  const selectable = procs.map((_, i) => i).filter((i) => !loggedOn[i] && !blocked(i));
  const todo = selectable.filter((i) => !off.has(i));
  const invalid = todo.some((i) => cents[i] === undefined || cents[i]! < 0);
  const toLog = todo.filter((i) => (cents[i] ?? 0) > 0);
  const total = toLog.reduce((s, i) => s + cents[i]!, 0);
  // Item de preço zero não é pendência quando algo já foi lançado (senão o botão ficaria habilitado para sempre).
  const anyLogged = loggedOn.some(Boolean);
  const pendingAny = procs.some((_, i) => !loggedOn[i] && !(anyLogged && cents[i] === 0));
  const closeFree = total === 0; // nada a cobrar: só encerra o agendamento, com confirmação
  const needsConfirm = closeFree && pendingAny;
  const canSave = !invalid && (pendingAny || a.status !== "done");
  // Campo que falta: o botão fica ativo e o erro aparece escrito abaixo do campo (nada de botão mudo).
  const methodMissing = !closeFree && received && !method;
  const freeMissing = closeFree && needsConfirm && !free;

  const save = async () => {
    if (busy || !canSave) return;
    if (methodMissing || freeMissing) { setTried(true); return; }
    setBusy(true);
    const performedAt = todayISO(); // recalculado no clique: a tela pode ter ficado aberta desde ontem
    let n = 0, methodLost = false;
    try {
      for (const i of toLog) {
        const r = await api.treatments.log({
          patientId, procedureName: procs[i].name, procedureId: procs[i].procedureId, performedAt,
          priceCents: cents[i]!, paymentStatus: received ? "received" : "pending", clinicalStatus: "done",
          appointmentId: a.id, appointmentProcIndex: i, ...(received && method ? { paymentMethod: method } : {}),
        });
        if (received && !r.methodSaved) methodLost = true;
        n++;
      }
    } catch (e) {
      toast(`${n ? `${n} de ${toLog.length} registrados. ` : ""}${e instanceof Error ? e.message : "Algo deu errado."}`, "error");
      setBusy(false);
      return;
    }
    try {
      if (a.status !== "done") await api.appointments.setStatus(a.id, "done");
    } catch {
      toast(n ? "Valores lançados, mas a situação do agendamento não foi atualizada." : "Não foi possível atualizar a situação do agendamento.", "error");
      if (n) onClose(); else setBusy(false);
      return;
    }
    if (methodLost) toast("Atendimento lançado, mas a forma de pagamento não foi gravada. Ajuste no Caixa.", "error");
    else toast(closeFree ? "Atendimento fechado." : received ? "Atendimento fechado e recebido." : "Atendimento fechado, valor a receber.");
    onClose();
  };

  const label = closeFree ? "Fechar atendimento" : received ? `Receber ${money(total)}` : "Fechar sem receber";

  const allOn = selectable.length > 0 && todo.length === selectable.length;
  const toggleAll = () => setOff(allOn ? new Set(selectable) : new Set());
  const toggleOne = (i: number) => setOff((s) => { const x = new Set(s); if (x.has(i)) x.delete(i); else x.add(i); return x; });
  const cbox = "size-4 shrink-0 cursor-pointer accent-brand disabled:cursor-not-allowed";
  const th = "px-3 py-2 text-xs font-semibold text-ink-muted";

  return (
    <Modal open wide onClose={onClose} title="Fechar e receber" subtitle={`Situação atual: ${STATUS_LABEL[a.status].toLowerCase()}`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button onClick={save} loading={busy} disabled={!canSave}>{label}</Button></>}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div className="flex items-center gap-3">
          <button data-close type="button" onClick={onClose} aria-label="Voltar" className="grid size-9 shrink-0 place-items-center rounded-md text-ink-muted transition-colors hover:bg-surface-300"><ArrowLeft aria-hidden className="size-5" /></button>
          <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand"><User className="size-5" /></span>
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-brand">{patient?.fullName ?? "Paciente"}</p>
            <p className="text-sm text-ink-muted">Selecione os itens para gerar a fatura</p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-[34rem] border-collapse text-sm">
            <thead className="border-b border-border bg-surface-300/50">
              <tr>
                <th scope="col" className="w-10 px-3 py-2 text-left">
                  <input type="checkbox" className={cbox} aria-label="Selecionar todos" disabled={!selectable.length} checked={allOn}
                    ref={(el) => { if (el) el.indeterminate = todo.length > 0 && !allOn; }} onChange={toggleAll} />
                </th>
                <th scope="col" className={`${th} text-left`}>Data</th>
                <th scope="col" className={`${th} text-left`}>Descrição</th>
                <th scope="col" className={`${th} text-right`}>Qtd.</th>
                <th scope="col" className={`${th} text-right`}>Descontos (R$)</th>
                <th scope="col" className={`${th} text-right`}>Valor final (R$)</th>
              </tr>
            </thead>
            <tbody>
              {procs.map((p, i) => {
                if (loggedOn[i]) return (
                  <tr key={i} className="border-b border-border last:border-0">
                    <td className="px-3 py-3"><input type="checkbox" className={cbox} checked disabled aria-label={`${p.name}: já registrado`} /></td>
                    <td className="px-3 py-3 tabular-nums text-ink-muted">{dateBR(loggedOn[i]!).slice(0, 5)}</td>
                    <td className="px-3 py-3" colSpan={4}>{p.name} <span className="text-ink-muted">· Já registrado · lançado em {dateBR(loggedOn[i]!).slice(0, 5)}</span></td>
                  </tr>
                );
                const bad = cents[i] === undefined || cents[i]! < 0;
                const isBlocked = blocked(i);
                const on = !isBlocked && !off.has(i);
                const edit = editing === i || (bad && on);
                return (
                  <Fragment key={i}>
                    {inBudget[i].length > 0 && (
                      <tr className="border-b border-border"><td colSpan={6} className="p-2">
                        <div role="alert" className="flex gap-2 rounded-md bg-warning-soft p-3 text-sm">
                          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
                          <div className="space-y-2">
                            <p><span className="font-semibold">{p.name}</span> já está em orçamento autorizado. Receba pelo plano/parcelas do paciente para não cobrar em dobro.</p>
                            <Toggle checked={force.has(i)} onChange={(v) => setForce((s) => { const x = new Set(s); if (v) x.add(i); else x.delete(i); return x; })}
                              label="Lançar mesmo assim" hint="Só se este valor for à parte do orçamento." />
                          </div>
                        </div>
                      </td></tr>
                    )}
                    {!isBlocked && (
                      <tr className={`border-b border-border last:border-0 ${on ? "bg-brand-soft" : ""}`}>
                        <td className="px-3 py-3"><input type="checkbox" className={cbox} checked={on} onChange={() => toggleOne(i)} aria-label={`Selecionar ${p.name}`} /></td>
                        <td className="px-3 py-3 tabular-nums">{dateBR(a.date).slice(0, 5)}</td>
                        <td className="px-3 py-3">{p.name}{cents[i] === 0 && <span className="block text-xs text-ink-muted">Sem cobrança: este item não será lançado.</span>}</td>
                        <td className="px-3 py-3 text-right tabular-nums">1</td>
                        <td className="px-3 py-3 text-right tabular-nums text-ink-muted">0,00</td>
                        <td className="px-3 py-3">
                          <div className="flex items-center justify-end gap-1">
                            {edit
                              ? <Input autoFocus inputMode="decimal" className="h-9 w-28 text-right tabular-nums" aria-label={`Valor final de ${p.name}`} value={prices[i]} invalid={bad}
                                  aria-describedby={bad ? `err-${a.id}-${i}` : undefined} placeholder="0,00"
                                  onChange={(e) => setPrices((s) => s.map((v, k) => (k === i ? e.target.value : v)))}
                                  onBlur={() => setEditing(null)}
                                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setEditing(null); } }} />
                              : <span className="tabular-nums">{prices[i] || "0,00"}</span>}
                            <button type="button" onClick={() => setEditing(i)} aria-label={`Editar valor de ${p.name}`}
                              className="grid size-9 shrink-0 place-items-center rounded-md text-ink-muted transition-colors hover:bg-surface-300 hover:text-brand"><Pencil aria-hidden className="size-4" /></button>
                          </div>
                          {bad && <p id={`err-${a.id}-${i}`} className="mt-1 text-right text-xs font-semibold text-danger">Informe um valor válido.</p>}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        <dl className="ml-auto w-full max-w-xs space-y-1.5 text-sm">
          <div className="flex justify-between"><dt className="text-ink-muted">Subtotal</dt><dd className="tabular-nums">{money(total)}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-muted">Descontos</dt><dd className="tabular-nums">{money(0)}</dd></div>
          <div className="flex justify-between border-t border-border pt-2 text-base"><dt className="font-bold">Total</dt><dd className="font-bold tabular-nums">{money(total)}</dd></div>
        </dl>

        {closeFree ? (
          needsConfirm && <>
            <Toggle checked={free} onChange={setFree} label="Fechar sem cobrar" hint="Nada será lançado no caixa. Confirme para encerrar o atendimento sem valor." />
            {tried && freeMissing && <p role="alert" className="text-sm font-semibold text-danger">Marque &quot;Fechar sem cobrar&quot; para encerrar sem valor.</p>}
          </>
        ) : (
          <div className="space-y-4">
            <Toggle checked={received} onChange={setReceived} label="Já recebi" hint="Entra no caixa e no financeiro agora. Desligado, fica como a receber." />
            {received && (
              <Field label="Forma de pagamento" error={tried && methodMissing ? "Escolha a forma de pagamento." : undefined} hint="Para parcelar, use o plano de tratamento do paciente.">
                {(id, d) => (
                  <Select id={id} aria-describedby={d} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                    <option value="" disabled>Selecione</option>
                    {PAYMENT_METHODS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </Select>
                )}
              </Field>
            )}
          </div>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
