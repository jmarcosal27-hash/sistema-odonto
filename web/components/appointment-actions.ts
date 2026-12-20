"use client";

import { useCallback } from "react";
import { canDeleteAppointment } from "@/lib/agenda";
import { api, useDb, useRemoteState } from "@/lib/store";
import { dateBR, money } from "@/lib/format";
import type { Appointment } from "@/lib/types";
import { ask } from "./confirm";
import { useToast } from "./toast";

/** Excluir e cancelar agendamento, sempre com confirmação. Excluir só para dono e recepção. */
export function useAppointmentActions() {
  const db = useDb();
  const remote = useRemoteState();
  const toast = useToast();
  const role = remote?.status === "ready" ? remote.session.role : undefined;
  const canDelete = canDeleteAppointment(role);

  /** Pergunta e exclui. Devolve true se excluiu. */
  const remove = useCallback(async (a: Appointment): Promise<boolean> => {
    if (!canDelete) { toast("Só o dono e a recepção excluem agendamentos.", "error"); return false; }
    const who = a.patientId ? db?.patients.find((p) => p.id === a.patientId)?.fullName : a.title;
    const logged = (db?.treatments ?? []).filter((t) => t.appointmentId === a.id);
    const total = logged.reduce((s, t) => s + t.priceCents, 0);
    const body = [
      `${who ?? "Compromisso"}, ${dateBR(a.date)}${a.time ? ` às ${a.time}` : ""}. Ele some da agenda e dos contadores; o evento "Compromisso marcado" some da linha do tempo do paciente, mas eventos antigos (sem vínculo com o agendamento) podem permanecer no histórico. Não dá para desfazer.`,
      logged.length ? `Atenção: ${logged.length === 1 ? "1 atendimento já lançado" : `${logged.length} atendimentos já lançados`} a partir dele (${money(total)}) continua no Caixa e no Financeiro. Para estornar, use o Caixa.` : "",
      "Para só liberar o horário e manter o histórico, use Cancelar consulta.",
    ].filter(Boolean).join(" ");
    if (!(await ask({ title: "Excluir agendamento?", body, confirmLabel: "Excluir agendamento", cancelLabel: "Voltar", danger: true }))) return false;
    try { await api.appointments.remove(a.id); toast("Agendamento excluído."); return true; }
    catch (e) { toast(e instanceof Error ? e.message : "Não foi possível excluir.", "error"); return false; }
  }, [canDelete, db, toast]);

  /** Cancelar consulta é só mudar a situação; pede confirmação e mantém o registro. */
  const confirmCancel = useCallback((a: Pick<Appointment, "time">, who?: string) => ask({
    title: "Cancelar consulta?", body: `${who ? `${who}: o` : "O"} horário${a.time ? ` das ${a.time}` : ""} fica livre e o registro continua no histórico com a situação Cancelado. Para apagar de vez, use Excluir agendamento.`,
    confirmLabel: "Cancelar consulta", cancelLabel: "Voltar", danger: true,
  }), []);

  return { canDelete, remove, confirmCancel };
}
