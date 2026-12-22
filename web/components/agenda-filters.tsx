"use client";

import { useState } from "react";
import { ChevronDown, Filter, X } from "lucide-react";
import type { AppointmentStatus, Room } from "@/lib/types";
import { STATUS_LABEL, STATUS_ORDER } from "@/lib/agenda";
import { NO_ROOM, activeCount, emptyFilters, resultsText, type AgendaFilters } from "@/lib/agenda-filters";
import { Input, cx } from "@/components/ui";

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/**
 * Filtros da agenda. Painel recolhível com contagem visível mesmo fechado. Os filtros valem para Dia, Semana, Mês e Programação.
 * Não ficam salvos: ao recarregar a agenda volta completa. O selo "N filtros ativos" fica sempre à vista para ninguém achar que a agenda está vazia.
 */
export function AgendaFiltersPanel({ value, onChange, rooms, procedures, hiddenProfessionals, results }: {
  value: AgendaFilters;
  onChange: (f: AgendaFilters) => void;
  rooms: Room[];
  procedures: string[];
  hiddenProfessionals: number;
  results: number;
}) {
  const [open, setOpen] = useState(false);
  const n = activeCount(value, hiddenProfessionals);
  return (
    <div className="border-t border-border pt-2">
      <button type="button" aria-expanded={open} aria-controls="agenda-filters" onClick={() => setOpen((v) => !v)} className="flex h-11 w-full items-center justify-between rounded-md px-1 text-sm font-semibold hover:bg-surface-300">
        <span className="inline-flex items-center gap-2"><Filter aria-hidden className="size-4" />Filtros{n > 0 && <span className="rounded-full bg-brand px-2 text-xs font-semibold text-on-brand" aria-label={`${n} ${n === 1 ? "filtro ativo" : "filtros ativos"}`}>{n}</span>}</span>
        <ChevronDown aria-hidden className={cx("size-4 transition-transform", open && "rotate-180")} />
      </button>
      <p role="status" aria-live="polite" className={cx("px-1 text-xs", n > 0 ? "font-semibold text-brand" : "sr-only")}>{n > 0 ? resultsText(results) : ""}</p>
      {open && (
        <div id="agenda-filters" className="space-y-3 pt-2">
          <fieldset>
            <legend className="mb-1 text-xs text-ink-muted">Situação</legend>
            <div className="space-y-0.5">
              {STATUS_ORDER.filter((s) => s !== "cancelled").map((s) => (
                <label key={s} className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={value.statuses.includes(s)} onChange={() => onChange({ ...value, statuses: toggle<AppointmentStatus>(value.statuses, s) })} />{STATUS_LABEL[s]}</label>
              ))}
              <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={value.showCancelled} onChange={(e) => onChange({ ...value, showCancelled: e.target.checked, statuses: e.target.checked ? value.statuses : value.statuses.filter((s) => s !== "cancelled") })} />Mostrar cancelados</label>
            </div>
          </fieldset>
          <div>
            <label htmlFor="filtro-paciente" className="mb-1 block text-xs text-ink-muted">Paciente</label>
            <Input id="filtro-paciente" type="search" value={value.patient} onChange={(e) => onChange({ ...value, patient: e.target.value })} placeholder="Nome, telefone ou CPF" />
          </div>
          {procedures.length > 0 && (
            <fieldset>
              <legend className="mb-1 text-xs text-ink-muted">Procedimento</legend>
              <div className="max-h-40 space-y-0.5 overflow-y-auto">
                {procedures.map((p) => <label key={p} className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={value.procedures.includes(p)} onChange={() => onChange({ ...value, procedures: toggle(value.procedures, p) })} /><span className="truncate">{p}</span></label>)}
              </div>
            </fieldset>
          )}
          {rooms.length > 0 && (
            <fieldset>
              <legend className="mb-1 text-xs text-ink-muted">Sala</legend>
              <div className="space-y-0.5">
                {rooms.map((r) => <label key={r.id} className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={value.rooms.includes(r.id)} onChange={() => onChange({ ...value, rooms: toggle(value.rooms, r.id) })} />{r.name}{!r.active && <span className="text-xs text-ink-muted">(inativa)</span>}</label>)}
                <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={value.rooms.includes(NO_ROOM)} onChange={() => onChange({ ...value, rooms: toggle(value.rooms, NO_ROOM) })} />Sem sala</label>
              </div>
            </fieldset>
          )}
          <button type="button" disabled={n === 0} onClick={() => onChange(emptyFilters())} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md border border-border-strong text-sm font-semibold hover:bg-surface-300 disabled:opacity-40"><X aria-hidden className="size-4" />Limpar filtros</button>
          <p className="text-xs text-ink-muted">Para ocultar um profissional, desmarque-o na lista acima. Os filtros não ficam salvos.</p>
        </div>
      )}
    </div>
  );
}
