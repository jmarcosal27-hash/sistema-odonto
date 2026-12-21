// Histórico de remarcações. Puro. Conta só mudanças reais de data ou hora de um agendamento existente.
export interface RescheduleRec { id: string; appointmentId: string; fromDate: string; fromTime?: string; toDate: string; toTime?: string; at: string; professionalId?: string; roomId?: string }

/** Se `after` mudou data ou hora em relação a `before`, devolve o registro; senão null. Cancelado não conta (não é remarcação). */
export function detectReschedule(before: { id: string; date: string; time?: string; status: string; professionalId?: string; roomId?: string }, after: { date: string; time?: string; status: string }, at: string, id: string): RescheduleRec | null {
  if (before.status === "cancelled" || after.status === "cancelled") return null;
  if (before.date === after.date && (before.time ?? "") === (after.time ?? "")) return null;
  return { id, appointmentId: before.id, fromDate: before.date, fromTime: before.time, toDate: after.date, toTime: after.time, at, professionalId: before.professionalId, roomId: before.roomId };
}

/**
 * Remarcações no período (pela data de ORIGEM da mudança: `at`). Só há número confiável se o período começa depois do início do registro:
 * antes disso o histórico não existia, então devolve null (indisponível), nunca zero.
 */
export function countReschedules(log: RescheduleRec[] | undefined, since: string | undefined, f: { from: string; to: string; professionalId?: string; roomId?: string }): number | null {
  if (!log || !since || f.from < since.slice(0, 10)) return null;
  return log.filter((r) => { const d = r.at.slice(0, 10); return d >= f.from && d <= f.to && (!f.professionalId || r.professionalId === f.professionalId) && (!f.roomId || r.roomId === f.roomId); }).length;
}
