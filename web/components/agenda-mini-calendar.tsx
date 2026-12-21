"use client";

import { useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card, cx } from "@/components/ui";
import { dateLong, fromISODate, plural, toISODate, todayISO } from "@/lib/format";
import { monthLabel } from "@/lib/agenda-layout";

/** Mini-calendário do mês: mostra o mês em uma linha ("Dez 2026") e um ponto nos dias com compromisso. */
export function AgendaMiniCalendar({ month, day, count, onSelect, onShift }: {
  /** yyyy-mm do mês exibido. */
  month: string;
  /** yyyy-mm-dd do dia selecionado. */
  day: string;
  /** Quantidade de compromissos do dia (para o ponto e para o leitor de tela). */
  count: (iso: string) => number;
  onSelect: (iso: string) => void;
  onShift: (months: number) => void;
}) {
  const cells = useMemo(() => {
    const first = fromISODate(month + "-01");
    const start = new Date(first); start.setDate(1 - first.getDay());
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return toISODate(d); });
  }, [month]);
  const today = todayISO();

  return (
    <Card className="hidden p-3 xl:block">
      <div className="mb-2 flex items-center justify-between gap-1">
        <h2 className="whitespace-nowrap font-semibold">{monthLabel(month)}</h2>
        <div className="flex gap-1">
          <button type="button" aria-label="Mês anterior" onClick={() => onShift(-1)} className="rounded-md p-1.5 hover:bg-surface-300"><ChevronLeft className="size-4" /></button>
          <button type="button" aria-label="Próximo mês" onClick={() => onShift(1)} className="rounded-md p-1.5 hover:bg-surface-300"><ChevronRight className="size-4" /></button>
        </div>
      </div>
      <div className="mb-1 grid grid-cols-7 text-center text-xs text-ink-muted" aria-hidden>{["D", "S", "T", "Q", "Q", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="grid grid-cols-7 gap-0.5">
        {cells.map((d) => {
          const n = count(d);
          return (
            <button key={d} type="button" onClick={() => onSelect(d)} aria-label={`${dateLong(d)}${n ? `, ${plural(n, "compromisso", "compromissos")}` : ""}`} aria-pressed={d === day}
              className={cx("relative grid h-7 place-items-center rounded-full text-xs",
                d.slice(0, 7) !== month && "text-ink-muted/60",
                d === day ? "bg-brand font-bold text-on-brand" : d === today ? "font-bold ring-1 ring-brand" : "hover:bg-surface-300")}>
              {Number(d.slice(8))}
              {n > 0 && d !== day && <span aria-hidden className="absolute bottom-0.5 size-1 rounded-full bg-brand" />}
            </button>
          );
        })}
      </div>
    </Card>
  );
}
