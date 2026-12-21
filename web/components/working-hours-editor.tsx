"use client";

import { Copy, Plus, Trash2 } from "lucide-react";
import { MAX_INTERVALS_PER_DAY, WEEKDAY_LABELS, validateWorkingHours, type Weekday, type WorkingHours, type WorkingInterval } from "@/lib/availability";
import { Button } from "./ui";

type Mode = "unset" | "closed" | "open";
const modeOf = (list: WorkingInterval[] | undefined): Mode => (list === undefined ? "unset" : list.length ? "open" : "closed");
const DEFAULT_INTERVAL: WorkingInterval = { start: "08:00", end: "18:00" };
// Lista na ordem em que a recepção pensa a semana (segunda primeiro), mas as chaves seguem 0 = domingo.
const ORDER: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

/**
 * Editor semanal de expediente. Um cartão por dia (uma coluna, funciona no celular), com períodos de início/fim.
 * "Não configurado" mantém o comportamento antigo (a agenda não bloqueia nada); "Fechado" recusa marcações nesse dia.
 */
export function WorkingHoursEditor({ value, onChange }: { value: WorkingHours | undefined; onChange: (v: WorkingHours | undefined) => void }) {
  const wh = value ?? {};
  const error = validateWorkingHours(wh);
  const set = (day: Weekday, list: WorkingInterval[] | undefined) => {
    const next: WorkingHours = { ...wh };
    if (list === undefined) delete next[day]; else next[day] = list;
    onChange(Object.keys(next).length ? next : undefined);
  };
  const patch = (day: Weekday, i: number, part: Partial<WorkingInterval>) => set(day, (wh[day] ?? []).map((it, k) => (k === i ? { ...it, ...part } : it)));
  const copyFrom = (day: Weekday) => {
    const src = wh[day];
    if (!src) return;
    const next: WorkingHours = { ...wh };
    for (const d of [1, 2, 3, 4, 5] as Weekday[]) if (d !== day) next[d] = src.map((i) => ({ ...i }));
    onChange(next);
  };

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold">Expediente</legend>
      <p className="text-xs text-ink-muted">Dias sem configuração seguem a agenda aberta das 07:00 às 22:00. Marcar fora do expediente exige &ldquo;Forçar encaixe&rdquo;.</p>
      <ul className="space-y-2">
        {ORDER.map((day) => {
          const list = wh[day];
          const mode = modeOf(list);
          const label = WEEKDAY_LABELS[day];
          return (
            <li key={day} className="rounded-md border border-border p-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-20 text-sm font-medium">{label}</span>
                <select aria-label={`${label}: situação`} value={mode} onChange={(e) => {
                  const m = e.target.value as Mode;
                  set(day, m === "unset" ? undefined : m === "closed" ? [] : [{ ...DEFAULT_INTERVAL }]);
                }} className="h-10 min-w-0 flex-1 rounded-md border border-border-strong bg-surface-100 px-2 text-sm">
                  <option value="unset">Não configurado</option>
                  <option value="open">Atende</option>
                  <option value="closed">Fechado</option>
                </select>
                {mode === "open" && day >= 1 && day <= 5 && (
                  <button type="button" onClick={() => copyFrom(day)} title="Copiar estes períodos para segunda a sexta" aria-label={`Copiar os períodos de ${label} para segunda a sexta`} className="grid size-10 place-items-center rounded-md hover:bg-surface-300"><Copy aria-hidden className="size-4" /></button>
                )}
              </div>
              {mode === "open" && (
                <ul className="mt-2 space-y-1.5">
                  {list!.map((it, i) => (
                    <li key={i} className="flex flex-wrap items-center gap-2">
                      <label className="flex items-center gap-1 text-xs text-ink-muted">Das
                        <input type="time" aria-label={`${label}, período ${i + 1}: início`} value={it.start} onChange={(e) => patch(day, i, { start: e.target.value })} className="h-10 rounded-md border border-border-strong bg-surface-100 px-2 text-sm text-ink" /></label>
                      <label className="flex items-center gap-1 text-xs text-ink-muted">às
                        <input type="time" aria-label={`${label}, período ${i + 1}: fim`} value={it.end} onChange={(e) => patch(day, i, { end: e.target.value })} className="h-10 rounded-md border border-border-strong bg-surface-100 px-2 text-sm text-ink" /></label>
                      <button type="button" onClick={() => set(day, list!.filter((_, k) => k !== i))} aria-label={`Remover período ${i + 1} de ${label}`} className="grid size-10 place-items-center rounded-md text-danger hover:bg-danger-soft"><Trash2 aria-hidden className="size-4" /></button>
                    </li>
                  ))}
                  {list!.length < MAX_INTERVALS_PER_DAY && (
                    <li><Button type="button" size="sm" variant="ghost" onClick={() => set(day, [...list!, { start: "14:00", end: "18:00" }])}><Plus aria-hidden className="size-4" />Adicionar período (ex.: depois do almoço)</Button></li>
                  )}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </fieldset>
  );
}
