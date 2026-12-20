"use client";

import { Check, UserX } from "lucide-react";
import type { Appointment } from "@/lib/types";
import { STATUS_LABEL } from "@/lib/agenda";
import { api, useDb } from "@/lib/store";
import { dateShort } from "@/lib/format";
import { Button } from "./ui";
import { useAction } from "./toast";

/** Consultas que já passaram e seguem sem desfecho: um toque em Compareceu ou Faltou resolve. */
export function ResolveList({ items, showPatient = true }: { items: Appointment[]; showPatient?: boolean }) {
  const db = useDb();
  const run = useAction();
  if (!db || !items.length) return null;
  return (
    <ul className="space-y-2">
      {items.map((a) => {
        const p = db.patients.find((x) => x.id === a.patientId);
        const who = p?.fullName ?? "Paciente";
        return (
          <li key={a.id} className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface-100 p-3">
            <span className="w-24 text-sm font-semibold tabular-nums">{dateShort(a.date)}{a.time ? ` ${a.time}` : ""}</span>
            <span className="min-w-40 flex-1 text-sm">
              {showPatient && <span className="block truncate font-semibold">{who}</span>}
              <span className="text-xs text-ink-muted">{a.kind === "return" ? "Retorno" : "Consulta"} · {a.durationMinutes} min · ainda consta como {STATUS_LABEL[a.status].toLowerCase()}</span>
            </span>
            <span className="flex gap-2">
              <Button size="sm" variant="secondary" aria-label={`${who}: compareceu`} onClick={() => void run(() => api.appointments.setStatus(a.id, "done"), `${who}: atendido.`)}><Check aria-hidden className="size-4" />Compareceu</Button>
              <Button size="sm" variant="secondary" aria-label={`${who}: faltou`} onClick={() => void run(() => api.appointments.setStatus(a.id, "no_show"), `${who}: faltou.`)}><UserX aria-hidden className="size-4" />Faltou</Button>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
