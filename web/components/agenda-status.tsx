"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, CheckCheck, Circle, CircleCheck, Stethoscope, Trash2, UserX, X } from "lucide-react";
import type { AppointmentStatus } from "@/lib/types";
import { STATUS_LABEL } from "@/lib/agenda";
import { cx } from "./ui";

/** Próximo passo do fluxo da recepção: confirmou, chegou, na cadeira, atendido. Atendido/faltou/cancelado não avançam. */
export const STATUS_NEXT: Partial<Record<AppointmentStatus, AppointmentStatus>> = {
  to_confirm: "confirmed", confirmed: "waiting", waiting: "in_service", in_service: "done",
};

/** Rótulo da próxima ação no menu da situação (e para leitor de tela). */
export const NEXT_ACTION: Partial<Record<AppointmentStatus, string>> = {
  to_confirm: "Confirmar", confirmed: "Marcou chegada", waiting: "Iniciar atendimento", in_service: "Concluir",
};

/** Cor do profissional (hex salvo no cadastro); sem cor válida cai no violeta da marca. */
export const proColor = (c?: string) => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : "var(--brand)");

/** Fundo do bloco: 14% da cor do profissional sobre a folha, para o texto `ink` manter contraste AA nos dois temas. */
export const proTint = (c?: string) => `color-mix(in srgb, ${proColor(c)} 14%, var(--surface-200))`;

/** Área de toque de 44px sem aumentar o visual (WCAG 2.5.5); só sobrepõe o entorno do botão. */
const TOUCH = "relative after:absolute after:left-1/2 after:top-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2";

/** Marca do fluxo no bloco: a confirmar (círculo), confirmado (✓), chegou (✓✓), na cadeira (estetoscópio: forma distinta, não só cor), atendido (✓ cheio), faltou (pessoa riscada), cancelado (✗). */
export function StatusCheck({ status, className }: { status: AppointmentStatus; className?: string }) {
  const c = cx("size-4", className);
  if (status === "confirmed") return <Check aria-hidden className={cx(c, "text-brand")} strokeWidth={3} />;
  if (status === "waiting") return <CheckCheck aria-hidden className={cx(c, "text-warning")} strokeWidth={2.5} />;
  if (status === "in_service") return <Stethoscope aria-hidden className={cx(c, "text-brand")} strokeWidth={2.5} />;
  if (status === "done") return <CircleCheck aria-hidden className={cx(c, "fill-success text-on-brand")} />;
  if (status === "no_show") return <UserX aria-hidden className={cx(c, "text-danger")} />;
  if (status === "cancelled") return <X aria-hidden className={cx(c, "text-ink-muted")} />;
  return <Circle aria-hidden className={cx(c, "text-ink-muted")} strokeDasharray="3 3" />;
}

/** Estilo do cartão na grade. Cancelado não aparece na grade (a busca ainda o encontra). */
export const STATUS_CARD: Record<AppointmentStatus, string> = {
  to_confirm: "bg-surface-200 border-dashed border-brand",
  confirmed: "bg-brand-soft border-brand/35",
  waiting: "bg-warning-soft border-warning/40",
  in_service: "bg-surface-200 border-brand ring-1 ring-brand",
  done: "bg-success-soft border-success/35",
  no_show: "bg-danger-soft border-danger/35",
  cancelled: "bg-surface-300 border-ink-muted/40",
};

/** Bolinha do status (legenda, menu e cartão). */
export const STATUS_DOT: Record<AppointmentStatus, string> = {
  to_confirm: "border-2 border-dashed border-brand bg-surface-200",
  confirmed: "bg-brand",
  waiting: "bg-warning",
  in_service: "bg-brand-violet",
  done: "bg-success",
  no_show: "bg-danger",
  cancelled: "bg-ink-muted",
};

export function StatusDot({ status, className }: { status: AppointmentStatus; className?: string }) {
  return <span aria-hidden className={cx("inline-block size-3 shrink-0 rounded-full", STATUS_DOT[status], className)} />;
}

const MENU_W = 220, ITEM_H = 44;

/** Ações do menu: próxima etapa em destaque, reabrir (se já encerrado), depois Faltou e Cancelar. */
function statusActions(status: AppointmentStatus, canCheckout?: boolean, canDelete?: boolean) {
  const next = STATUS_NEXT[status];
  const list: { to: AppointmentStatus; label: string; main?: boolean; checkout?: boolean; del?: boolean }[] = [];
  // Em atendimento, "Fechar e receber" substitui "Concluir" (ambos levam a "done"); evita duas ações iguais.
  const checkoutReplacesNext = canCheckout && status === "in_service";
  if (next && !checkoutReplacesNext) list.push({ to: next, label: NEXT_ACTION[status]!, main: true });
  if (canCheckout && (status === "in_service" || status === "done")) list.push({ to: "done", label: "Fechar e receber", main: status === "in_service", checkout: true });
  if (status === "done" || status === "no_show" || status === "cancelled") list.push({ to: "confirmed", label: "Reabrir como confirmado", main: true });
  if (status !== "no_show" && status !== "done") list.push({ to: "no_show", label: "Faltou" });
  if (status !== "cancelled") list.push({ to: "cancelled", label: "Cancelar consulta" });
  if (canDelete) list.push({ to: status, label: "Excluir agendamento", del: true });
  return list;
}

/** Controle discreto no canto do cartão: mostra o check da situação atual e abre um menu curto com a próxima ação. */
export function StatusPopover({ status, who, onPick, onCheckout, onDelete, disabled, className }: {
  status: AppointmentStatus; who: string; onPick: (s: AppointmentStatus) => void; /** Presente só para quem pode excluir (dono e recepção). */ onDelete?: () => void; /** Presente só com paciente e procedimentos: mostra "Fechar e receber". */ onCheckout?: () => void; disabled?: boolean; className?: string;
}) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const open = pos !== null;
  const actions = statusActions(status, !!onCheckout, !!onDelete);

  const close = (refocus = true) => { setPos(null); if (refocus) trigger.current?.focus(); };
  const show = () => {
    const r = trigger.current!.getBoundingClientRect();
    const h = actions.length * ITEM_H + 8;
    const top = r.bottom + 4 + h > window.innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4;
    setPos({ top, left: Math.max(8, Math.min(r.right - MENU_W, window.innerWidth - MENU_W - 8)) });
  };

  useEffect(() => {
    if (!open) return;
    items.current[0]?.focus();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!trigger.current?.contains(t) && !items.current.some((i) => i?.contains(t))) setPos(null);
    };
    const away = () => setPos(null);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", away, true);
    window.addEventListener("resize", away);
    return () => { document.removeEventListener("pointerdown", onDown); window.removeEventListener("scroll", away, true); window.removeEventListener("resize", away); };
  }, [open]);

  const move = (e: React.KeyboardEvent, i: number) => {
    const n = actions.length;
    const go = (k: number) => { e.preventDefault(); items.current[(k + n) % n]?.focus(); };
    if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(n - 1);
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "Tab") close(false);
  };

  return (
    <>
      <button ref={trigger} type="button" disabled={disabled} aria-haspopup="menu" aria-expanded={open}
        aria-label={`Situação de ${who}: ${STATUS_LABEL[status]}. Abrir ações`}
        title={`${STATUS_LABEL[status]}${NEXT_ACTION[status] ? ` · próxima: ${NEXT_ACTION[status]}` : ""}`}
        onClick={(e) => { e.stopPropagation(); if (open) close(false); else show(); }}
        onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); show(); } }}
        className={cx(TOUCH, "grid size-6 place-items-center rounded hover:bg-ink/10 disabled:opacity-50", open && "bg-ink/10", className)}>
        <StatusCheck status={status} className="size-3.5" />
      </button>
      {open && createPortal(
        <div role="menu" aria-label={`Situação de ${who}: ${STATUS_LABEL[status]}`} style={{ position: "fixed", top: pos.top, left: pos.left, width: MENU_W }}
          className="z-[70] rounded-md border border-border-strong bg-surface-200 p-1 shadow-md">
          {actions.map((x, i) => (
            <button key={x.del ? "delete" : x.checkout ? "checkout" : x.to} ref={(el) => { items.current[i] = el; }} type="button" role="menuitem"
              onKeyDown={(e) => move(e, i)}
              onClick={() => { close(); if (x.del) onDelete?.(); else if (x.checkout) onCheckout?.(); else onPick(x.to); }}
              style={{ height: ITEM_H }}
              className={cx("flex w-full items-center gap-2 rounded-sm px-3 text-left text-sm hover:bg-surface-300", x.main ? "bg-brand-soft font-semibold text-ink" : x.del || x.to === "cancelled" ? "text-danger" : "text-ink")}>
              {x.del ? <Trash2 aria-hidden className="size-4" /> : <StatusCheck status={x.to} className="size-4" />}{x.label}
            </button>
          ))}
        </div>, document.body)}
    </>
  );
}
