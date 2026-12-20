"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { Button, Card } from "./ui";
import { Onboarding } from "./onboarding";
import { STEPS, percent, useOnboarding } from "@/lib/onboarding";
import { useDb } from "@/lib/store";

/** Barra de progresso dos primeiros passos, em Ajustes. Abre o assistente no passo em que a pessoa parou. */
export function OnboardingProgress() {
  const db = useDb();
  const { progress, goTo } = useOnboarding();
  const [open, setOpen] = useState(false);
  if (!db || !progress) return null;
  const pct = percent(progress);
  const complete = pct === 100;
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Primeiros passos</h2>
          <p className="text-sm text-ink-muted">{complete ? "Tudo configurado. Dá para rever qualquer passo." : `${progress.done.length} de ${STEPS.length} passos feitos. Nada é obrigatório.`}</p>
        </div>
        <Button variant={complete ? "secondary" : "primary"} onClick={() => setOpen(true)}>{progress.done.length ? (complete ? "Rever passos" : "Continuar") : "Começar"}</Button>
      </div>
      <div role="progressbar" aria-label="Progresso dos primeiros passos" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2 overflow-hidden rounded-full bg-surface-300">
        <div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${pct}%` }} />
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {STEPS.map((s, i) => {
          const ok = progress.done.includes(s.id);
          return (
            <li key={s.id}>
              <button type="button" onClick={() => { goTo(i); setOpen(true); }} className="inline-flex min-h-8 items-center gap-1 font-medium text-ink-muted hover:text-ink">
                <Check aria-hidden className={ok ? "size-3.5 text-success" : "size-3.5 opacity-25"} />{s.title}<span className="sr-only">{ok ? " (feito)" : " (pendente)"}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <Onboarding open={open} onClose={() => setOpen(false)} />
    </Card>
  );
}
