"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, CalendarClock, CalendarPlus, ChevronDown, ClipboardPlus, Hourglass, Lock, Handshake } from "lucide-react";
import type { QuickAction, QuickActionId } from "@/lib/agenda-actions";
import { cx } from "@/components/ui";

const ICON: Record<QuickActionId, typeof Lock> = { appointment: CalendarPlus, block: Lock, reminder: Bell, event: CalendarClock, treatment: ClipboardPlus, sale: Handshake, waitlist: Hourglass };

/**
 * Menu "Mais ações" da agenda. Cada item abre o fluxo que já existe (nada novo é gravado aqui).
 * Teclado: Enter/Seta para baixo abre, setas andam, Esc fecha e devolve o foco ao botão. Itens de 44 px.
 */
export function AgendaQuickActions({ actions: all, onPick }: { actions: QuickAction[]; onPick: (id: QuickActionId) => void }) {
  // Consulta e bloqueio já têm botão próprio na barra: no menu ficam só as ações que não têm.
  const actions = all.filter((a) => a.id !== "appointment" && a.id !== "block");
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);

  const close = (refocus = true) => { setOpen(false); if (refocus) trigger.current?.focus(); };

  useEffect(() => {
    if (!open) return;
    items.current.find((i) => i && !i.disabled)?.focus();
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const move = (e: React.KeyboardEvent, i: number) => {
    const live = items.current.filter((x): x is HTMLButtonElement => !!x && !x.disabled);
    const at = live.indexOf(items.current[i]!);
    const go = (k: number) => { e.preventDefault(); live[(k + live.length) % live.length]?.focus(); };
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(live.length - 1);
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "Tab") close(false);
  };

  return (
    <div ref={root} className="relative">
      <button ref={trigger} type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); setOpen(true); } }}
        className="inline-flex h-9 [@media(pointer:coarse)]:h-11 items-center gap-1 rounded-md border border-border-strong px-2.5 text-sm font-semibold hover:bg-surface-300">
        Mais<ChevronDown aria-hidden className={cx("size-4 transition-transform", open && "rotate-180")} /><span className="sr-only"> ações da agenda</span>
      </button>
      {open && (
        <div role="menu" aria-label="Ações da agenda" className="absolute right-0 top-full z-[70] mt-1 w-64 rounded-md border border-border-strong bg-surface-200 p-1 shadow-md">
          {actions.map((a, i) => {
            const Icon = ICON[a.id];
            return (
              <button key={a.id} ref={(el) => { items.current[i] = el; }} type="button" role="menuitem" disabled={!!a.disabled} title={a.disabled} onKeyDown={(e) => move(e, i)}
                onClick={() => { close(false); onPick(a.id); }}
                className="flex h-11 w-full items-center gap-2 rounded-sm px-3 text-left text-sm text-ink hover:bg-surface-300 focus-visible:bg-surface-300 disabled:cursor-not-allowed disabled:text-ink-muted disabled:hover:bg-transparent">
                <Icon aria-hidden className="size-4 shrink-0" />{a.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
