"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, CheckCheck, RotateCcw, Hourglass } from "lucide-react";
import { cx } from "./ui";
import { useDb, recallInfo, activePatients } from "@/lib/store";
import { addDays, notStarted, todayISO } from "@/lib/format";

const TABS = [
  { href: "/agenda", label: "Calendário", icon: CalendarDays },
  { href: "/agenda/confirmar", label: "Confirmar", icon: CheckCheck },
  { href: "/agenda/retornos", label: "Retornos", icon: RotateCcw },
  { href: "/agenda/espera", label: "Espera", icon: Hourglass },
];

/** Pendências de cada aba, calculadas como o antigo painel "Para resolver" fazia. */
function useCounts(): Record<string, number> {
  const db = useDb();
  if (!db) return {};
  const today = todayISO();
  const live = db.appointments.filter((a) => a.status !== "cancelled");
  return {
    "/agenda": live.filter((a) => a.date === today && a.patientId && !notStarted(a) && ["to_confirm", "confirmed", "waiting"].includes(a.status)).length,
    "/agenda/confirmar": live.filter((a) => a.patientId && a.status === "to_confirm" && notStarted(a) && a.date <= addDays(today, 2)).length,
    "/agenda/retornos": activePatients(db).filter((p) => recallInfo(db, p)?.status === "pending").length,
    "/agenda/espera": db.waitlist.filter((w) => w.status === "waiting" || w.status === "contacted").length,
  };
}

export function AgendaTabs() {
  const path = usePathname();
  const counts = useCounts();
  return (
    <nav aria-label="Seções da agenda" className="sm:flex sm:justify-center">
      <ul className="grid grid-cols-4 rounded-md bg-surface-300 p-1 gap-1 sm:inline-flex">
        {TABS.map(({ href, label, icon: Icon }) => {
          const n = counts[href] ?? 0;
          return (
            <li key={href}>
              <Link href={href} aria-current={path === href ? "page" : undefined}
                className={cx("flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md h-9 px-1 text-[13px] sm:px-4 sm:text-sm font-semibold", path === href ? "bg-surface-200 shadow-sm" : "text-ink-muted hover:text-ink")}>
                <Icon aria-hidden className="hidden size-4 sm:block" />{label}
                {n > 0 && <><span aria-hidden className="min-w-5 rounded-md bg-brand-soft px-1.5 text-center text-[11px] font-bold leading-5 text-brand tabular-nums">{n}</span><span className="sr-only">, {n} {n > 1 ? "pendentes" : "pendente"}</span></>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
