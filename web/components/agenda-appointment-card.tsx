"use client";

import { ChevronRight, Receipt, Zap } from "lucide-react";
import type { Appointment, AppointmentStatus, Professional } from "@/lib/types";
import { STATUS_LABEL, fmtMin, toMin } from "@/lib/agenda";
import { cardAria, cardText, linesFor, proColor, proTint } from "@/lib/agenda-card";
import { laneBox } from "@/lib/agenda-layout";
import { NEXT_ACTION, STATUS_CARD, StatusPopover, STATUS_NEXT } from "@/components/agenda-status";
import { cx } from "@/components/ui";

export type PlacedAppointment = Appointment & { lane: number; lanes: number };

/**
 * Cartão da grade. Fundo = situação (cor + ícone, nunca só cor); barra lateral = profissional.
 * O nome do paciente vem primeiro e não perde espaço para ícones: a situação ocupa 28 px no canto e a comanda só aparece
 * ao passar o mouse/focar (ou, no toque, quando o cartão tem 2 linhas ou mais).
 */
export function AgendaAppointmentCard({ a, who, what, pro, top, height, showPro, colorBy, compact, onOpen, onPick, onAdvance, onCheckout, onDelete }: {
  a: PlacedAppointment;
  /** Nome inteiro do paciente (ou título do compromisso pessoal). */
  who: string;
  /** Primeiro procedimento (+N) ou tipo da consulta. */
  what: string;
  pro?: Professional;
  top: number;
  height: number;
  /** Mostra o profissional no cartão (visão semana, onde a coluna é o dia). */
  showPro: boolean;
  colorBy: "pro" | "status";
  /** Visão Semana: texto enxuto. */
  compact?: boolean;
  onOpen: () => void;
  onPick: (s: AppointmentStatus) => void;
  /** Avança uma etapa do fluxo (confirmar, chegou, na cadeira, atendido) com um toque. */
  onAdvance?: () => void;
  /** Presente só com paciente e procedimentos: abre a comanda. */
  onCheckout?: () => void;
  /** Presente só para quem pode excluir (dono e recepção). */
  onDelete?: () => void;
}) {
  const personal = a.kind === "personal";
  const endTime = fmtMin(toMin(a.time!) + a.durationMinutes);
  const text = cardText({ who, personal, time: a.time!, endTime, what, height, proName: showPro ? pro?.name : undefined, label: a.label, forced: a.forced, compact });
  const aria = cardAria({ who, time: a.time!, endTime, what, minutes: a.durationMinutes, statusLabel: STATUS_LABEL[a.status], proName: pro?.name, forced: a.forced, label: a.label });
  const box = laneBox(a.lane, a.lanes);
  const canCheckout = !!onCheckout && (a.status === "in_service" || a.status === "done");
  const multi = linesFor(height) >= 2;
  const canAdvance = !!onAdvance && !personal && !!STATUS_NEXT[a.status];
  // Cor manual: troca só o fundo. Texto escuro fixo, porque as cores da lista são claras nos dois temas.
  const tinted = !!a.color && !personal;

  return (
    <div className="group absolute z-20" style={{ top, height, left: `calc(${box.left}% + 2px)`, width: `calc(${box.width}% - 4px)` }}>
      <button type="button" onClick={onOpen} aria-label={aria} title={aria}
        style={personal ? undefined : { borderLeftColor: proColor(pro?.color), borderLeftStyle: "solid", ...(tinted ? { background: a.color } : colorBy === "pro" ? { background: proTint(pro?.color) } : null) }}
        className={cx("absolute inset-0 overflow-hidden rounded-[4px] border-0 border-l-[3px] py-1 pl-2 text-left transition-shadow duration-150 hover:shadow-[var(--so-shadow-md)]", !multi && canAdvance ? "pr-14" : "pr-7",
          personal ? "border-ink-muted bg-surface-300" : !tinted && colorBy === "status" && STATUS_CARD[a.status],
          a.status === "in_service" && "ring-1 ring-brand", a.forced && "outline outline-2 outline-warning")}>
        {text.lines.map((line, i) => (
          <span key={i} className={cx("block truncate leading-4", i === 0 ? "text-xs font-semibold" : "text-xs text-ink", tinted && (i === 0 ? "!text-[#111827]" : "!text-[#374151]"), a.status === "no_show" && "line-through", a.status === "no_show" && i === 0 && !tinted && "text-ink-muted")}>
            {i === 0 && a.forced && <><Zap aria-hidden className="mr-0.5 inline size-3 text-warning" /><span className="sr-only">Encaixe. </span></>}{line}
          </span>
        ))}
      </button>
      {!personal && (
        <>
          <div className="absolute right-0.5 top-0.5 z-10"><StatusPopover status={a.status} who={who} onPick={onPick} onDelete={onDelete} onCheckout={onCheckout} /></div>
          {canAdvance && (
            <button type="button" onClick={onAdvance} aria-label={`${NEXT_ACTION[a.status]}: ${who}`} title={NEXT_ACTION[a.status]}
              className={cx("absolute z-10 grid size-6 place-items-center rounded border border-brand/40 bg-surface-100 text-brand hover:bg-brand-soft",
                multi ? "bottom-0.5 right-0.5" : "top-0.5 right-8",
                "after:absolute after:left-1/2 after:top-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2")}>
              <ChevronRight aria-hidden className="size-4" strokeWidth={2.5} />
            </button>
          )}
          {canCheckout && (
            <button type="button" onClick={onCheckout} aria-label={`Fechar e receber: ${who}`} title="Fechar e receber"
              className={cx("absolute right-0.5 z-10 grid size-6 place-items-center rounded text-ink-muted hover:bg-ink/10 hover:text-ink",
                "opacity-0 focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100",
                multi ? "bottom-0.5 right-7 [@media(hover:none)]:opacity-100" : canAdvance ? "top-0.5 right-[3.75rem]" : "top-0.5 right-7",
                "after:absolute after:left-1/2 after:top-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2")}>
              <Receipt aria-hidden className="size-3.5" strokeWidth={1.75} />
            </button>
          )}
        </>
      )}
    </div>
  );
}
