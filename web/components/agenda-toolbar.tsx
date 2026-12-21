"use client";

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Lock, Plus } from "lucide-react";
import { Button, Segmented } from "@/components/ui";
import { AgendaTabs } from "@/components/agenda-tabs";
import { plural } from "@/lib/format";

/**
 * Barra única da agenda: abas, navegação, título, visão e ações na mesma linha (quebra em duas só em telas estreitas).
 * Antes eram duas linhas (abas + barra dentro do cartão), o que escondia horários em notebooks.
 */
export function AgendaToolbar({ side, onToggleSide, label, total, view, onView, hideWeekend, onHideWeekend, onPrev, onNext, onToday, onBlock, onNew }: {
  side: boolean;
  onToggleSide: () => void;
  label: string;
  total: number;
  view: "day" | "week";
  onView: (v: "day" | "week") => void;
  hideWeekend: boolean;
  onHideWeekend: (v: boolean) => void;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  onBlock: () => void;
  onNew: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 sm:justify-start">
      <AgendaTabs compact />
      <div className="flex items-center gap-1">
        <button type="button" aria-label={side ? "Ocultar calendário e configurações" : "Mostrar calendário e configurações"} aria-expanded={side} title={side ? "Ocultar painel" : "Mostrar painel"} onClick={onToggleSide} className="hidden size-10 place-items-center rounded-md hover:bg-surface-300 xl:grid">{side ? <ChevronsLeft aria-hidden className="size-4" /> : <ChevronsRight aria-hidden className="size-4" />}</button>
        <button type="button" aria-label="Anterior" onClick={onPrev} className="grid size-10 place-items-center rounded-md hover:bg-surface-300"><ChevronLeft className="size-4" /></button>
        <button type="button" onClick={onToday} title="Atalho: T" aria-keyshortcuts="T" className="h-10 rounded-md border border-border-strong px-3 text-xs font-semibold hover:bg-surface-300">Hoje</button>
        <button type="button" aria-label="Próximo" onClick={onNext} className="grid size-10 place-items-center rounded-md hover:bg-surface-300"><ChevronRight className="size-4" /></button>
      </div>
      <h2 className="order-last w-full text-center text-sm font-semibold text-brand first-letter:uppercase sm:order-none sm:w-auto sm:min-w-0 sm:flex-1 sm:basis-48 sm:truncate sm:text-left" aria-live="polite">{label} <span className="font-normal text-ink-muted">· {plural(total, "compromisso", "compromissos")}</span></h2>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {view === "week" && <label className="flex min-h-10 items-center gap-1.5 text-xs"><input type="checkbox" className="size-5" checked={hideWeekend} onChange={(e) => onHideWeekend(e.target.checked)} />Sem fim de semana</label>}
        <Segmented size="sm" label="Visualização" value={view} onChange={onView} options={[{ value: "day", label: "Dia" }, { value: "week", label: "Semana" }]} />
        <Button size="sm" variant="secondary" onClick={onBlock}><Lock aria-hidden className="size-4" />Bloquear</Button>
        <Button size="sm" title="Nova consulta (atalho N)" aria-keyshortcuts="N" onClick={onNew}><Plus aria-hidden className="size-4" />Adicionar</Button>
      </div>
    </div>
  );
}
