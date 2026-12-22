"use client";

import type { Appointment } from "@/lib/types";
import { monthCells } from "@/lib/agenda-navigation";
import { todayISO } from "@/lib/format";
import { cx } from "@/components/ui";
import { StatusCheck } from "@/components/agenda-status";

const HEAD = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const SHOWN = 2;

/**
 * Grade do mês. Cada dia mostra a quantidade, os dois primeiros compromissos e "+N". Clicar no dia abre a visão Dia.
 * Feriado e aniversariantes entram como marcação curta com texto acessível.
 */
export function AgendaMonth({ date, appts, nameOf, markers, onOpenDay }: {
  date: string;
  appts: (d: string) => Appointment[];
  nameOf: (a: Appointment) => string;
  /** Texto curto por dia (feriado, aniversariantes). */
  markers: (d: string) => string[];
  onOpenDay: (d: string) => void;
}) {
  const rows = monthCells(date);
  const today = todayISO();
  return (
    <div className="p-2" role="grid" aria-label="Calendário do mês">
      <div role="row" className="grid grid-cols-7 gap-px text-center text-xs font-semibold text-ink-muted">{HEAD.map((h) => <div key={h} role="columnheader" className="py-1">{h}</div>)}</div>
      <div className="grid gap-px rounded-md bg-border">
        {rows.map((row, r) => (
          <div key={r} role="row" className="grid grid-cols-7 gap-px">
            {row.map((c) => {
              const list = appts(c.date).filter((a) => a.time).sort((a, b) => (a.time! < b.time! ? -1 : 1));
              const extra = markers(c.date);
              const count = appts(c.date).length;
              return (
                <button key={c.date} type="button" role="gridcell" onClick={() => onOpenDay(c.date)}
                  aria-label={`${c.date.split("-").reverse().join("/")}, ${count === 0 ? "sem compromissos" : count === 1 ? "1 compromisso" : `${count} compromissos`}${extra.length ? `, ${extra.join(", ")}` : ""}`}
                  className={cx("flex min-h-24 flex-col items-stretch gap-0.5 bg-surface-200 p-1 text-left hover:bg-brand-soft focus-visible:bg-brand-soft", !c.inMonth && "bg-surface-300")}>
                  <span className="flex items-center justify-between">
                    <span className={cx("grid size-6 place-items-center rounded-full text-xs tabular-nums", c.date === today && "bg-brand font-semibold text-on-brand")}>{Number(c.date.slice(8))}</span>
                    {count > 0 && <span className="text-[11px] font-semibold text-brand">{count}</span>}
                  </span>
                  {extra.slice(0, 1).map((m) => <span key={m} className="truncate rounded-sm bg-warning-soft px-1 text-[11px]">{m}</span>)}
                  {list.length > 0 && <span aria-hidden className="flex flex-wrap gap-0.5 px-0.5 sm:hidden">{list.slice(0, 4).map((a) => <StatusCheck key={a.id} status={a.status} className="size-3.5" />)}</span>}
                  {list.slice(0, SHOWN).map((a) => <span key={a.id} className="max-sm:hidden truncate rounded-sm bg-surface-300 px-1 text-[11px]"><StatusCheck status={a.status} className="mr-0.5 inline size-3 align-[-1px]" /><span className="tabular-nums">{a.time}</span> {nameOf(a)}</span>)}
                  {count > SHOWN && <span className="max-sm:hidden px-1 text-[11px] font-semibold text-brand">+{count - SHOWN}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
