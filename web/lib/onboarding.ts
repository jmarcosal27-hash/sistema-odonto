"use client";

// Progresso do assistente de primeiros passos e horários de funcionamento.
// Guardado neste navegador (localStorage), por clínica: não mexe no schema do Supabase nem no store principal.
// Pendência: levar para o banco (colunas jsonb em `clinics`) para o progresso e os horários valerem em qualquer aparelho. Ver docs/PENDENCIAS-T4-T13-T5.md.

import { useCallback, useSyncExternalStore } from "react";
import { REMOTE } from "./supabase/client";
import { useRemoteState } from "./store";

export const STEPS = [
  { id: "clinic", title: "Dados da clínica" },
  { id: "team", title: "Profissionais" },
  { id: "hours", title: "Horários" },
  { id: "prices", title: "Preços" },
  { id: "insurers", title: "Convênios" },
  { id: "first", title: "Primeiro paciente e consulta" },
] as const;
export type StepId = (typeof STEPS)[number]["id"];

export interface DayHours { open: boolean; start: string; end: string }
export interface Hours { clinic: DayHours[]; professionals: Record<string, DayHours[]> }
export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
export const defaultWeek = (): DayHours[] => WEEKDAYS.map((_, i) => ({ open: i >= 1 && i <= 5, start: "08:00", end: "18:00" }));

export interface Progress {
  /** Passos já salvos pelo usuário (pular não conta como feito). */
  done: StepId[];
  /** Último passo aberto, para retomar de onde parou. */
  current: number;
  /** "Agora não" no balão: some o balão, o progresso em Ajustes continua. */
  balloonDismissed: boolean;
  hours: Hours;
}

const fresh = (): Progress => ({ done: [], current: 0, balloonDismissed: false, hours: { clinic: defaultWeek(), professionals: {} } });

const listeners = new Set<() => void>();
const cache = new Map<string, Progress>();
const keyOf = (scope: string) => `smillicos-onboarding-v1:${scope}`;

export function validHours(w: DayHours[]): string | undefined {
  for (let i = 0; i < w.length; i++) if (w[i].open && !(w[i].start < w[i].end)) return `${WEEKDAYS[i]}: o fim precisa ser depois do início.`;
  return undefined;
}

function read(scope: string): Progress {
  const hit = cache.get(scope);
  if (hit) return hit;
  let p = fresh();
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(keyOf(scope)) : null;
    if (raw) {
      const j = JSON.parse(raw) as Partial<Progress>;
      p = { ...p, ...j, hours: { clinic: j.hours?.clinic?.length === 7 ? j.hours.clinic : p.hours.clinic, professionals: j.hours?.professionals ?? {} } };
      p.done = (Array.isArray(p.done) ? p.done : []).filter((d) => STEPS.some((s) => s.id === d));
      p.current = Math.min(STEPS.length - 1, Math.max(0, Number(p.current) || 0));
    }
  } catch { /* JSON ruim ou storage bloqueado: começa do zero */ }
  cache.set(scope, p);
  return p;
}

function write(scope: string, p: Progress) {
  cache.set(scope, p);
  try { localStorage.setItem(keyOf(scope), JSON.stringify(p)); } catch { /* storage cheio ou bloqueado */ }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Progresso do assistente da clínica atual + ações. `null` até o cliente montar (evita divergência de hidratação). */
export function useOnboarding() {
  const remote = useRemoteState();
  const scope = REMOTE ? (remote?.status === "ready" ? remote.session.clinicId : "") : "demo";
  const snap = useSyncExternalStore(subscribe, () => (scope ? read(scope) : null), () => null);
  const patch = useCallback((fn: (p: Progress) => Progress) => { if (scope) write(scope, fn(read(scope))); }, [scope]);
  const markDone = useCallback((id: StepId) => patch((p) => ({ ...p, done: p.done.includes(id) ? p.done : [...p.done, id] })), [patch]);
  const goTo = useCallback((i: number) => patch((p) => ({ ...p, current: Math.min(STEPS.length - 1, Math.max(0, i)) })), [patch]);
  const dismissBalloon = useCallback(() => patch((p) => ({ ...p, balloonDismissed: true })), [patch]);
  const setHours = useCallback((h: Hours) => patch((p) => ({ ...p, hours: h })), [patch]);
  const reset = useCallback(() => patch(() => fresh()), [patch]);
  return { progress: snap, markDone, goTo, dismissBalloon, setHours, reset };
}

export const percent = (p: Progress | null) => (p ? Math.round((p.done.length / STEPS.length) * 100) : 0);
