"use client";

import { useRef, type ReactNode } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Lock, Plus } from "lucide-react";
import { Button, Segmented, cx } from "@/components/ui";
import { AgendaTabs } from "@/components/agenda-tabs";
import { plural } from "@/lib/format";
import { AGENDA_VIEWS, type AgendaView } from "@/lib/agenda-navigation";

/**
 * Barra única da agenda: abas, navegação, título, visão e ações na mesma linha (quebra em duas só em telas estreitas).
 * Antes eram duas linhas (abas + barra dentro do cartão), o que escondia horários em notebooks.
 */
export function AgendaToolbar({ side, dateInHeader, onToggleSide, label, total, view, onView, onPrev, onNext, onToday, onBlock, onNew, more, date, onPickDate, cancelled, onShowCancelled, readOnly }: {
  side: boolean;
  /** A data já está no cabeçalho da página (visão Dia em tela larga): a barra mostra só a contagem. */
  dateInHeader?: boolean;
  onToggleSide: () => void;
  label: string;
  total: number;
  view: AgendaView;
  onView: (v: AgendaView) => void;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  onBlock: () => void;
  onNew: () => void;
  /** Menu de ações extras, ao lado de Adicionar. */
  more?: ReactNode;
  /** Dia atual (yyyy-mm-dd) e seletor de data nativo para telas sem mini-calendário (celular e tablet). */
  /** Cancelados escondidos no período; o botão os mostra (filtro "mostrar cancelados"). */
  cancelled?: number;
  onShowCancelled?: () => void;
  /** Acesso vencido: marcar e bloquear ficam desligados (a agenda segue para consulta). */
  readOnly?: boolean;
  date?: string;
  onPickDate?: (iso: string) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const open = () => { const el = picker.current; if (!el) return; try { el.showPicker(); } catch { el.focus(); el.click(); } };
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 sm:justify-start">
      <div className="flex min-w-0 max-w-full basis-full justify-center sm:justify-start"><AgendaTabs compact /></div>
      <div className="flex items-center gap-1">
        <button type="button" aria-label={side ? "Ocultar calendário e configurações" : "Mostrar calendário e configurações"} aria-expanded={side} title={side ? "Ocultar painel" : "Mostrar painel"} onClick={onToggleSide} className="hidden size-10 place-items-center rounded-md hover:bg-surface-300 xl:grid">{side ? <ChevronsLeft aria-hidden className="size-4" /> : <ChevronsRight aria-hidden className="size-4" />}</button>
        <button type="button" aria-label="Anterior" onClick={onPrev} className="grid size-10 [@media(pointer:coarse)]:size-11 place-items-center rounded-md hover:bg-surface-300"><ChevronLeft className="size-4" /></button>
        <button type="button" onClick={onToday} title="Atalho: T" aria-keyshortcuts="T" className="h-10 [@media(pointer:coarse)]:h-11 rounded-md border border-border-strong px-3 text-xs font-semibold hover:bg-surface-300">Hoje</button>
        <button type="button" aria-label="Próximo" onClick={onNext} className="grid size-10 [@media(pointer:coarse)]:size-11 place-items-center rounded-md hover:bg-surface-300"><ChevronRight className="size-4" /></button>
      </div>
      <h2 className="order-last w-full text-center text-sm font-semibold text-ink first-letter:uppercase sm:order-none sm:w-auto sm:min-w-0 sm:flex-1 sm:basis-48 sm:truncate sm:text-left" aria-live="polite"><span className={dateInHeader ? "md:sr-only" : undefined}>{onPickDate && date ? (<><button type="button" onClick={open} aria-label={`${label}. Escolher outra data`} className="inline-flex min-h-11 items-center rounded-md px-2 underline decoration-dotted underline-offset-4 hover:bg-surface-300 xl:min-h-0 xl:pointer-events-none xl:px-0 xl:no-underline">{label}<CalendarDays aria-hidden className="ml-1.5 size-4 shrink-0 text-ink-muted xl:hidden" /></button><input ref={picker} type="date" tabIndex={-1} aria-hidden value={date} onChange={(e) => e.target.value && onPickDate(e.target.value)} className="pointer-events-none absolute size-0 opacity-0" /></>) : label}</span> <span className="whitespace-nowrap font-normal text-ink-muted"><span aria-hidden className={cx("hidden", dateInHeader ? "sm:inline md:hidden" : "sm:inline")}>· </span>{plural(total, "compromisso", "compromissos")}</span>{!!cancelled && onShowCancelled && <button type="button" onClick={onShowCancelled} className="ml-2 min-h-8 [@media(pointer:coarse)]:min-h-11 rounded-md px-2 text-xs font-semibold text-brand hover:bg-brand-soft">{plural(cancelled, "cancelado", "cancelados")}: mostrar</button>}</h2>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Segmented size="sm" label="Visualização" value={view} onChange={onView} options={AGENDA_VIEWS} />
        <Button size="sm" variant="secondary" onClick={onBlock} disabled={readOnly} title={readOnly ? "Acesso vencido: renove para registrar" : undefined}><Lock aria-hidden className="size-4" />Bloquear</Button>
        <Button size="sm" className="max-sm:hidden" disabled={readOnly} title={readOnly ? "Acesso vencido: renove para registrar" : "Nova consulta (atalho N)"} aria-keyshortcuts="N" onClick={onNew}><Plus aria-hidden className="size-4" />Nova consulta</Button>
        {more}
      </div>
    </div>
  );
}
