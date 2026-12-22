"use client";

import type { Appointment, Professional, Room } from "@/lib/types";
import { STATUS_LABEL, fmtMin, toMin } from "@/lib/agenda";
import { sessionLabel } from "@/lib/appointment-extras";
import { programRange } from "@/lib/agenda-navigation";
import { shiftDay } from "@/lib/holidays";
import { dateLong } from "@/lib/format";
import { cx } from "@/components/ui";
import { NEXT_ACTION, STATUS_NEXT, StatusCheck } from "@/components/agenda-status";

/**
 * Programação: lista cronológica dos próximos 14 dias, agrupada por data, com grupo próprio para "sem horário".
 * Boa no celular (uma coluna). Cada linha abre o mesmo formulário da grade.
 */
export function AgendaProgram({ date, appts, nameOf, whatOf, pros, rooms, onOpen, onAdvance }: {
  date: string;
  appts: (d: string) => Appointment[];
  nameOf: (a: Appointment) => string;
  whatOf: (a: Appointment) => string;
  pros: Professional[];
  rooms: Room[];
  onOpen: (a: Appointment) => void;
  onAdvance?: (a: Appointment) => void;
}) {
  const { from } = programRange(date);
  const days = Array.from({ length: 14 }, (_, i) => shiftDay(from, i)).map((d) => ({ d, list: appts(d) })).filter((x) => x.list.length);
  if (!days.length) return <p className="p-6 text-center text-sm text-ink-muted">Nenhum compromisso nos próximos 14 dias.</p>;
  return (
    <div className="divide-y divide-border">
      {days.map(({ d, list }) => {
        const timed = list.filter((a) => a.time).sort((a, b) => toMin(a.time!) - toMin(b.time!));
        const untimed = list.filter((a) => !a.time);
        return (
          <section key={d} aria-label={dateLong(d)} className="p-3">
            <h3 className="mb-2 text-sm font-semibold first-letter:uppercase">{dateLong(d)} <span className="font-normal text-ink-muted">({list.length})</span></h3>
            <ul className="space-y-1">
              {timed.map((a) => <Row key={a.id} a={a} when={`${a.time}–${fmtMin(toMin(a.time!) + a.durationMinutes)}`} nameOf={nameOf} whatOf={whatOf} pros={pros} rooms={rooms} onOpen={onOpen} onAdvance={onAdvance} />)}
              {untimed.length > 0 && <li className="pt-1 text-xs font-semibold text-ink-muted">Horário a definir</li>}
              {untimed.map((a) => <Row key={a.id} a={a} when="a definir" nameOf={nameOf} whatOf={whatOf} pros={pros} rooms={rooms} onOpen={onOpen} onAdvance={onAdvance} />)}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Row({ a, when, nameOf, whatOf, pros, rooms, onOpen, onAdvance }: { onAdvance?: (a: Appointment) => void; a: Appointment; when: string; nameOf: (a: Appointment) => string; whatOf: (a: Appointment) => string; pros: Professional[]; rooms: Room[]; onOpen: (a: Appointment) => void }) {
  const pro = pros.find((p) => p.id === a.professionalId);
  const room = rooms.find((r) => r.id === a.roomId);
  const detail = [whatOf(a), sessionLabel(a.session), pro?.name, room?.name].filter(Boolean).join(" · ");
  return (
    <li className="flex items-stretch gap-1.5">
      <button type="button" onClick={() => onOpen(a)} className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 rounded-md border border-border px-3 py-1.5 text-left hover:bg-surface-300">
        <span className="w-24 shrink-0 text-xs tabular-nums text-ink-muted">{when}</span>
        <span className="min-w-0 flex-1 basis-40"><span className="block truncate text-sm font-semibold">{nameOf(a)}</span><span className="block truncate text-xs text-ink-muted">{detail}</span></span>
        <span className={cx("inline-flex shrink-0 items-center gap-1 text-xs", a.status === "no_show" && "line-through")}><StatusCheck status={a.status} className="size-3.5" />{STATUS_LABEL[a.status]}{a.forced ? " · encaixe" : ""}</span>
      </button>
      {onAdvance && a.kind !== "personal" && STATUS_NEXT[a.status] && (
        <button type="button" onClick={() => onAdvance(a)} aria-label={`${NEXT_ACTION[a.status]}: ${nameOf(a)}`}
          className="min-h-11 shrink-0 rounded-md border border-brand/40 px-3 text-xs font-semibold text-brand hover:bg-brand-soft">{NEXT_ACTION[a.status]}</button>
      )}
    </li>
  );
}
