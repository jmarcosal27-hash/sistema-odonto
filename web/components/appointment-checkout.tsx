"use client";

import { useState } from "react";
import { TriangleAlert } from "lucide-react";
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
  const todo = procs.map((_, i) => i).filter((i) => !loggedOn[i] && !blocked(i));
  const invalid = todo.some((i) => cents[i] === undefined || cents[i]! < 0);
  const toLog = todo.filter((i) => (cents[i] ?? 0) > 0);
  const total = toLog.reduce((s, i) => s + cents[i]!, 0);
  // Item de preço zero não é pendência quando algo já foi lançado (senão o botão ficaria habilitado para sempre).
  const anyLogged = loggedOn.some(Boolean);
  const pendingAny = procs.some((_, i) => !loggedOn[i] && !(anyLogged && cents[i] === 0));
  const closeFree = total === 0; // nada a cobrar: só encerra o agendamento, com confirmação
  const needsConfirm = closeFree && pendingAny;
  const canSave = !invalid && (closeFree ? !needsConfirm || free : !received || !!method) && (pendingAny || a.status !== "done");

  const save = async () => {
    if (busy || !canSave) return;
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

  return (
    <Modal open onClose={onClose} title="Fechar e receber" subtitle={`${patient?.fullName ?? "Paciente"} · situação atual: ${STATUS_LABEL[a.status].toLowerCase()}`}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button onClick={save} loading={busy} disabled={!canSave}>{label}</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <ul className="space-y-3">
          {procs.map((p, i) => (
            <li key={i} className="space-y-2">
              {loggedOn[i]
                ? <div className="flex min-h-11 items-center justify-between gap-3 text-sm"><span>{p.name}</span><span className="text-ink-muted">Já registrado · lançado em {dateBR(loggedOn[i]!).slice(0, 5)}</span></div>
                : <>
                    {inBudget[i].length > 0 && (
                      <div role="alert" className="flex gap-2 rounded-md bg-warning-soft p-3 text-sm">
                        <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
                        <div className="space-y-2">
                          <p><span className="font-semibold">{p.name}</span> já está em orçamento autorizado. Receba pelo plano/parcelas do paciente para não cobrar em dobro.</p>
                          <Toggle checked={force.has(i)} onChange={(v) => setForce((s) => { const x = new Set(s); if (v) x.add(i); else x.delete(i); return x; })}
                            label="Lançar mesmo assim" hint="Só se este valor for à parte do orçamento." />
                        </div>
                      </div>
                    )}
                    {!blocked(i) && (
                      <Field label={p.name} error={cents[i] === undefined || cents[i]! < 0 ? "Informe um valor válido." : undefined} hint={cents[i] === 0 ? "Sem cobrança: este item não será lançado." : undefined}>
                        {(id, d) => <Input id={id} aria-describedby={d} inputMode="decimal" value={prices[i]} invalid={cents[i] === undefined || cents[i]! < 0}
                          onChange={(e) => setPrices((s) => s.map((v, k) => (k === i ? e.target.value : v)))} placeholder="0,00" />}
                      </Field>
                    )}
                  </>}
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between border-t border-border-strong pt-3 text-sm"><span className="font-semibold">Total a lançar</span><span className="font-semibold">{money(total)}</span></div>
        {closeFree ? (
          needsConfirm && <Toggle checked={free} onChange={setFree} label="Fechar sem cobrar" hint="Nada será lançado no caixa. Confirme para encerrar o atendimento sem valor." />
        ) : (
          <>
            <Toggle checked={received} onChange={setReceived} label="Já recebi" hint="Entra no caixa e no financeiro agora. Desligado, fica como a receber." />
            {received && (
              <Field label="Forma de pagamento" hint="Para parcelar, use o plano de tratamento do paciente.">
                {(id, d) => (
                  <Select id={id} aria-describedby={d} required value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                    <option value="" disabled>Selecione</option>
                    {PAYMENT_METHODS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </Select>
                )}
              </Field>
            )}
          </>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
