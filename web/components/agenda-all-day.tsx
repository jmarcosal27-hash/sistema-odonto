"use client";

import { useState } from "react";
import { Bell, Cake, CalendarOff, CalendarClock, Clock } from "lucide-react";
import { entryLabel, type AgendaEntry } from "@/lib/agenda-entries";
import type { Appointment } from "@/lib/types";
import type { Birthday, Holiday } from "@/lib/agenda-day-markers";
import { firstName } from "@/lib/agenda-day-markers";
import { cx } from "@/components/ui";

const VISIBLE = 2;

/**
 * Faixa de dia inteiro de uma coluna: feriados, aniversariantes agendados e compromissos sem horário.
 * Vazia, não ocupa altura. Com mais de 2 itens mostra "+N" que expande (para não roubar a altura que o WP-01 devolveu).
 */
export function AgendaAllDay({ holidays, birthdays, untimed, entries = [], onOpenEntry, nameOf, onOpen }: {
  entries?: AgendaEntry[];
  onOpenEntry?: (e: AgendaEntry) => void;
  holidays: Holiday[];
  birthdays: Birthday[];
  untimed: Appointment[];
  nameOf: (a: Appointment) => string;
  onOpen: (a: Appointment) => void;
}) {
  const [all, setAll] = useState(false);
  type Item = { key: string; node: React.ReactNode };
  const items: Item[] = [
    ...holidays.map((h) => ({ key: `h-${h.date}-${h.label}`, node: (
      <span title={`Feriado: ${h.label}`} className="flex min-h-6 items-center gap-1 truncate rounded-sm bg-warning-soft px-1 text-[11px] text-ink">
        <CalendarOff aria-hidden className="size-3 shrink-0" /><span className="sr-only">Feriado: </span><span className="truncate">{h.label}</span>
      </span>) })),
    ...birthdays.map((b) => ({ key: `b-${b.patientId}`, node: (
      <span title={`Aniversário de ${b.name}`} className="flex min-h-6 items-center gap-1 truncate rounded-sm bg-brand-soft px-1 text-[11px] text-ink">
        <Cake aria-hidden className="size-3 shrink-0 text-brand" /><span className="sr-only">Aniversário de {b.name}</span><span aria-hidden className="truncate">{firstName(b.name)}</span>
      </span>) })),
    ...entries.map((e) => ({ key: `e-${e.id}`, node: (
      <button type="button" onClick={() => onOpenEntry?.(e)} title={entryLabel(e)} className={`flex min-h-6 w-full items-center gap-1 truncate rounded-sm bg-surface-300 px-1 text-left text-[11px] ${e.completed ? "line-through opacity-60" : ""}`}>
        {e.kind === "reminder" ? <Bell aria-hidden className="size-3 shrink-0" /> : <CalendarClock aria-hidden className="size-3 shrink-0" />}<span className="sr-only">{e.kind === "reminder" ? "Lembrete: " : "Evento: "}</span><span className="truncate">{e.time && !e.allDay ? `${e.time} ` : ""}{e.title}</span>
      </button>) })),
    ...untimed.map((a) => ({ key: `u-${a.id}`, node: (
      <button type="button" onClick={() => onOpen(a)} title={`${nameOf(a)} · horário a definir`} className="flex min-h-6 w-full items-center gap-1 truncate rounded-sm bg-surface-300 px-1 text-left text-[11px]">
        <Clock aria-hidden className="size-3 shrink-0" /><span className="sr-only">Horário a definir: </span><span className="truncate">{nameOf(a)}</span>
      </button>) })),
  ];
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, VISIBLE);
  const hidden = items.length - shown.length;
  return (
    <ul className="mt-1 space-y-0.5 text-left" aria-label="Dia inteiro">
      {shown.map((i) => <li key={i.key}>{i.node}</li>)}
      {(hidden > 0 || all) && items.length > VISIBLE && (
        <li><button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className={cx("min-h-6 w-full rounded-sm px-1 text-left text-[11px] font-semibold text-brand hover:bg-brand-soft")}>{all ? "Mostrar menos" : `+${hidden} no dia`}</button></li>
      )}
    </ul>
  );
}
