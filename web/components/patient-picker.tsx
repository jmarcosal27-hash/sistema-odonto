"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import type { Patient } from "@/lib/types";
import { CircleAlert } from "lucide-react";
import { matchesPatientQuery } from "@/lib/patient-match";
import { cx } from "./ui";

/** Combobox acessível: busca por nome, telefone ou CPF. Opcionalmente oferece criar novo. */
export function PatientPicker({ patients, value, onChange, onCreate, label = "Paciente", invalid, error, icon }: {
  patients: Patient[]; value?: string; onChange: (id: string | undefined) => void;
  onCreate?: (name: string) => void; label?: string; invalid?: boolean; /** Texto do erro, mostrado abaixo do campo (e leva o foco até ele). */ error?: string; icon?: ReactNode;
}) {
  const selected = patients.find((p) => p.id === value);
  const [q, setQ] = useState(selected?.fullName ?? "");
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const id = useId();

  const results = useMemo(() => {
    return patients.filter((p) => matchesPatientQuery(p, q)).slice(0, 8);
  }, [q, patients]);

  const showCreate = !!onCreate && q.trim().length > 1 && !patients.some((p) => p.fullName.trim().toLowerCase() === q.trim().toLowerCase());
  const total = results.length + (showCreate ? 1 : 0);

  const pick = (i: number) => {
    if (i < results.length) { onChange(results[i].id); setQ(results[i].fullName); }
    else if (showCreate) onCreate!(q.trim());
    setOpen(false);
  };

  return (
    <div className="relative pt-2">
      <label htmlFor={id} className={cx("pointer-events-none absolute left-3 top-0 z-10 bg-surface-100 px-1.5 text-xs font-medium leading-4", invalid || error ? "text-danger" : "text-ink-muted")}>{label}</label>
      {icon && <span aria-hidden className="pointer-events-none absolute left-3 top-[calc(0.5rem+22px)] z-10 -translate-y-1/2 text-ink-muted [&_svg]:size-4">{icon}</span>}
      <input
        id={id} role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={open && total ? `${id}-opt-${hi}` : undefined} aria-invalid={invalid || !!error || undefined} aria-describedby={error ? `${id}-err` : undefined}
        value={q} placeholder="Busque por nome, telefone ou CPF" autoComplete="off"
        onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); if (selected) onChange(undefined); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, total - 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
          if (e.key === "Enter" && open && total) { e.preventDefault(); pick(hi); }
          if (e.key === "Escape") setOpen(false);
        }}
        className={cx("h-11 w-full rounded-md border bg-surface-100 text-base text-ink placeholder:text-ink-muted focus-visible:border-brand",
          icon ? "pl-10 pr-4" : "px-4", invalid || error ? "border-danger" : "border-border-strong")}
      />
      {error && <p id={`${id}-err`} data-field-error data-for={id} role="alert" className="mt-1.5 flex items-start gap-1.5 text-sm font-semibold text-danger"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{error}</p>}
      {open && total > 0 && (
        <ul id={`${id}-list`} role="listbox" className="absolute top-full z-20 mt-1 w-full max-h-64 overflow-auto rounded-md bg-surface-200 shadow-md border border-border py-1">
          {results.map((p, i) => (
            <li key={p.id} id={`${id}-opt-${i}`} role="option" aria-selected={hi === i}
              onMouseDown={(e) => { e.preventDefault(); pick(i); }}
              className={cx("px-3 py-2 text-sm cursor-pointer", hi === i && "bg-surface-300")}>
              <span className="font-medium">{p.fullName}</span>
              {p.phone && <span className="text-ink-muted"> · {p.phone}</span>}
            </li>
          ))}
          {showCreate && (
            <li id={`${id}-opt-${results.length}`} role="option" aria-selected={hi === results.length}
              onMouseDown={(e) => { e.preventDefault(); pick(results.length); }}
              className={cx("px-3 py-2 text-sm cursor-pointer text-brand font-semibold", hi === results.length && "bg-surface-300")}>
              + Cadastrar “{q.trim()}”
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
