"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Megaphone, CalendarDays, CheckCheck, RotateCcw, Hourglass } from "lucide-react";
import { cx } from "./ui";
import { useDb, recallInfo, activePatients } from "@/lib/store";
import { agendaPending } from "@/lib/agenda";

const TABS = [
  { href: "/agenda", label: "Calendário", icon: CalendarDays },
  { href: "/agenda/confirmar", label: "Confirmar", icon: CheckCheck },
  { href: "/agenda/retornos", label: "Retornos", icon: RotateCcw },
  { href: "/agenda/espera", label: "Espera", icon: Hourglass },
  { href: "/agenda/chamada", label: "Chamada", icon: Megaphone },
  { href: "/agenda/relatorio", label: "Relatório", icon: BarChart3 },
];

const BADGE: Record<string, string> = { "/agenda": "sem desfecho", "/agenda/confirmar": "a confirmar", "/agenda/retornos": "retornos pendentes", "/agenda/espera": "aguardando vaga" };

/** Pendências de cada aba, calculadas como o antigo painel "Para resolver" fazia. */
function useCounts(): Record<string, number> {
  const db = useDb();
  if (!db) return {};
  // Mesma regra da aba Confirmar e da ficha do paciente (lib/agenda.ts): consulta passada sem desfecho + a confirmar.
  const pending = agendaPending(db.appointments);
  return {
    "/agenda": pending.resolve.length,
    "/agenda/confirmar": pending.total,
    "/agenda/retornos": activePatients(db).filter((p) => recallInfo(db, p)?.status === "pending").length,
    "/agenda/espera": db.waitlist.filter((w) => w.status === "waiting" || w.status === "contacted").length,
  };
}

/** `compact`: sem ícones e sem centralizar, para dividir a linha com a barra da agenda. */
export function AgendaTabs({ compact = false }: { compact?: boolean } = {}) {
  const path = usePathname();
  const counts = useCounts();
  return (
    <nav aria-label="Seções da agenda" className={compact ? "min-w-0 max-w-full" : "sm:flex sm:justify-center"}>
      <ul className={cx("flex max-w-full gap-1 overflow-x-auto rounded-md bg-surface-300 p-1 [scrollbar-width:none] sm:inline-flex", !compact && "sm:justify-center")}>
        {TABS.map(({ href, label, icon: Icon }) => {
          const n = counts[href] ?? 0;
          return (
            <li key={href} className="shrink-0">
              <Link href={href} aria-current={path === href ? "page" : undefined} title={n > 0 ? `${n} ${BADGE[href] ?? "pendentes"}` : undefined}
                className={cx("flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md h-9 [@media(pointer:coarse)]:h-11 px-1 text-[13px] sm:px-4 sm:text-sm font-semibold", path === href ? "bg-surface-200 text-ink shadow-sm ring-1 ring-inset ring-border-strong" : "text-ink-muted hover:text-ink")}>
                <Icon aria-hidden className={cx("size-4", compact ? "hidden" : "hidden sm:block")} />{label}
                {n > 0 && <><span aria-hidden className="min-w-5 rounded-md bg-brand-soft px-1.5 text-center text-[11px] font-bold leading-5 text-brand tabular-nums">{n}</span><span className="sr-only">, {n} {n > 1 ? "pendentes" : "pendente"}</span></>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
