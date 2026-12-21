// Lembretes e eventos da agenda (não ocupam horário do paciente nem geram conflito). Puro.
import { isRealDate } from "./agenda-navigation.ts";

export type EntryKind = "reminder" | "event";
export interface AgendaEntry {
  id: string; kind: EntryKind; title: string; date: string;
  time?: string; endTime?: string; allDay: boolean; professionalId?: string; completed?: boolean;
}
export type EntryDraft = Omit<AgendaEntry, "id" | "completed"> & { id?: string };

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const MAX_TITLE = 80;

/** Valida e normaliza. Dia inteiro descarta os horários; título é obrigatório; fim depois do início. Lança Error com texto para a pessoa. */
export function checkEntry(d: EntryDraft): Omit<AgendaEntry, "id" | "completed"> {
  const title = d.title.trim().replace(/\s+/g, " ");
  if (!title) throw new Error("Dê um título.");
  if (title.length > MAX_TITLE) throw new Error(`O título pode ter até ${MAX_TITLE} caracteres.`);
  if (d.kind !== "reminder" && d.kind !== "event") throw new Error("Tipo inválido.");
  if (!isRealDate(d.date)) throw new Error("Data inválida.");
  const base = { kind: d.kind, title, date: d.date, allDay: !!d.allDay, professionalId: d.professionalId || undefined };
  if (base.allDay) return { ...base, time: undefined, endTime: undefined };
  if (d.time && !HHMM.test(d.time)) throw new Error("Horário inválido.");
  if (d.endTime && !HHMM.test(d.endTime)) throw new Error("Horário final inválido.");
  if (d.endTime && !d.time) throw new Error("Informe o horário de início.");
  if (d.time && d.endTime && d.endTime <= d.time) throw new Error("O fim precisa ser depois do início.");
  if (d.kind === "event" && !d.time) throw new Error("Evento precisa de horário ou de dia inteiro.");
  return { ...base, time: d.time || undefined, endTime: d.endTime || undefined };
}

/** Entradas do dia (ordem: dia inteiro primeiro, depois por horário). `professionalId` opcional filtra; sem profissional vale para todas as colunas. */
export function entriesOn(list: AgendaEntry[], date: string): AgendaEntry[] {
  return list.filter((e) => e.date === date).sort((a, b) => Number(b.allDay) - Number(a.allDay) || (a.time ?? "").localeCompare(b.time ?? "") || a.title.localeCompare(b.title, "pt-BR"));
}
export const entryLabel = (e: AgendaEntry) => `${e.kind === "reminder" ? "Lembrete" : "Evento"}: ${e.title}${e.time && !e.allDay ? ` às ${e.time}` : ""}${e.completed ? " (concluído)" : ""}`;

/** Parâmetro `new` da URL: só valores conhecidos; qualquer outro é ignorado. */
export type NewParam = "appointment" | "block" | "reminder" | "event";
export const parseNewParam = (v: string | null): NewParam | null => (v === "appointment" || v === "block" || v === "reminder" || v === "event" ? v : null);
