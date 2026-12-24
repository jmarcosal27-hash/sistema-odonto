"use client";

import { useState } from "react";
import { Minus, Plus, TriangleAlert } from "lucide-react";
import { calcDose, formatMl, formatUnits } from "@/lib/toxin";
import { canShowMark, warningText } from "@/lib/toxin-ui";
import { DilutionSteps, Step, resolveDilution, type Dilution } from "./hof-choices";

/** Calculadora por toque: cada passo aparece depois do anterior; nada para digitar. */
export function HofCalculator() {
  const [dil, setDil] = useState<Dilution>({});
  const [dose, setDose] = useState(4);
  const { brand, vial, syringe } = resolveDilution(dil);
  const recon = dil.recon;
  const r = brand && vial && recon && syringe ? calcDose({ vialUnits: vial.units, diluentMl: vial.ml[recon], unitFactor: brand.factor }, syringe, dose) : undefined;
  const between = !!r && Math.abs(r.marks - Math.round(r.marks)) > 1e-6;

  return (
    <div className="mx-auto max-w-xl space-y-4">
      {brand && brand.factor !== 1 && <p role="note" className="rounded-pill bg-brand-soft px-4 py-2 text-center text-sm font-semibold">Unidades padrão: 1 U equivale a cerca de {formatUnits(brand.factor)} U de {brand.name}.</p>}
      <DilutionSteps value={dil} onChange={setDil} />
      {vial && recon && syringe && (
        <Step n={5} title="Unidades desejadas (padrão)">
          <div className="flex items-center justify-center gap-5">
            <button type="button" aria-label="Diminuir meia unidade" disabled={dose <= 0.5} onClick={() => setDose(dose - 0.5)} className="grid size-14 place-items-center rounded-pill border border-border-strong disabled:opacity-40"><Minus aria-hidden /></button>
            <output className="min-w-20 text-center text-4xl font-bold tabular-nums">{formatUnits(dose)}</output>
            <button type="button" aria-label="Aumentar meia unidade" disabled={dose >= 100} onClick={() => setDose(dose + 0.5)} className="grid size-14 place-items-center rounded-pill border border-border-strong disabled:opacity-40"><Plus aria-hidden /></button>
          </div>
        </Step>
      )}
      <div aria-live="polite" className="space-y-2">
        {r && canShowMark(r) && (
          <div className="rounded-lg bg-brand px-4 py-5 text-center text-on-brand">
            <p className="text-sm font-semibold uppercase">Resultado</p>
            <p className="text-6xl font-bold leading-tight tabular-nums">{formatUnits(r.marks)}</p>
            <p className="font-semibold">{r.marks === 1 ? "risquinho" : "risquinhos"}</p>
            <p className="text-sm tabular-nums">{formatMl(r.ml)} mL · {formatUnits(dose)} U padrão{brand && brand.factor !== 1 ? ` (equivale a ${formatUnits(r.brandUnits)} U de ${brand.name})` : ""}</p>
          </div>
        )}
        {r && between && <p role="status" className="flex gap-2 rounded-md border border-warning bg-warning-soft px-3 py-2 text-sm font-semibold"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />A dose cai entre dois risquinhos. Uma seringa de 0,3 ou 0,5 mL é mais precisa.</p>}
        {r && r.warnings.filter((w) => w.code !== "rounding_error_high").map((w) => (
          <p key={w.code} className="flex gap-2 rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm font-semibold text-danger"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{warningText(w, r)}</p>
        ))}
      </div>
      <p className="text-center text-xs text-ink-muted">Depois de reconstituída: geladeira (2 a 8 °C), não congelar, usar em até 24 horas.<br />Ferramenta de apoio. Confira com a bula; não substitui o julgamento clínico.</p>
    </div>
  );
}
