"use client";

import { useState } from "react";
import { describeTarget, sortTeeth, toothName } from "@/lib/postop";
import { Segmented, cx } from "./ui";

// Ordem de quem olha o paciente de frente: o lado direito do paciente fica à esquerda da tela.
const PERM: { id: string; label: string; teeth: number[] }[] = [
  { id: "q1", label: "Superior, lado direito do paciente", teeth: [18, 17, 16, 15, 14, 13, 12, 11] },
  { id: "q2", label: "Superior, lado esquerdo do paciente", teeth: [21, 22, 23, 24, 25, 26, 27, 28] },
  { id: "q4", label: "Inferior, lado direito do paciente", teeth: [48, 47, 46, 45, 44, 43, 42, 41] },
  { id: "q3", label: "Inferior, lado esquerdo do paciente", teeth: [31, 32, 33, 34, 35, 36, 37, 38] },
];
const DECID: typeof PERM = [
  { id: "q5", label: "Superior, lado direito do paciente", teeth: [55, 54, 53, 52, 51] },
  { id: "q6", label: "Superior, lado esquerdo do paciente", teeth: [61, 62, 63, 64, 65] },
  { id: "q8", label: "Inferior, lado direito do paciente", teeth: [85, 84, 83, 82, 81] },
  { id: "q7", label: "Inferior, lado esquerdo do paciente", teeth: [71, 72, 73, 74, 75] },
];

/** Seletor de dentes FDI: toque para marcar. Cada dente é um botão com nome por extenso para leitor de tela. */
export function ToothPicker({ value, onChange, disabled }: { value: number[]; onChange: (v: number[]) => void; disabled?: boolean }) {
  const [set, setSet] = useState<"perm" | "decid">(value.some((n) => n >= 51) && !value.some((n) => n < 51) ? "decid" : "perm");
  const groups = set === "perm" ? PERM : DECID;
  const toggle = (n: number) => onChange(sortTeeth(value.includes(n) ? value.filter((x) => x !== n) : [...value, n]));
  const last = value.length ? toothName(value[value.length - 1]) : null;
  return (
    <div className="space-y-3">
      <Segmented label="Tipo de dentição" value={set} onChange={setSet} options={[{ value: "perm", label: "Permanentes" }, { value: "decid", label: "De leite" }]} />
      <p className="text-xs text-ink-muted">Como o dentista vê o paciente de frente: o lado direito do paciente fica à esquerda da tela.</p>
      <div className="-mx-3 grid gap-3 sm:mx-0 md:grid-cols-2">
        {groups.map((g) => (
          <fieldset key={g.id} className="min-w-0">
            <legend className="px-3 pb-1 text-xs font-semibold text-ink-muted sm:px-0">{g.label}</legend>
            <div className={cx("grid gap-px sm:gap-0.5", set === "perm" ? "grid-cols-8" : "grid-cols-5")}>
              {g.teeth.map((n) => {
                const on = value.includes(n);
                return (
                  <button key={n} type="button" disabled={disabled} aria-pressed={on} aria-label={`Dente ${toothName(n)}`} onClick={() => toggle(n)}
                    className={cx("grid min-h-11 min-w-0 place-items-center rounded-md border text-sm font-semibold tabular-nums transition-colors duration-150",
                      on ? "border-brand bg-brand text-on-brand" : "border-border-strong bg-surface-100 hover:bg-surface-300", "disabled:opacity-50")}>
                    <span aria-hidden>{on ? "✓" : ""}</span><span className="-mt-1.5">{n}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>
      <p aria-live="polite" className="min-h-10 rounded-md bg-surface-300 px-3 py-2 text-sm">
        {value.length ? <><span className="font-semibold">Selecionado:</span> {value.length === 1 ? (last ?? "") : describeTarget(value, [])}</> : "Nenhum dente selecionado."}
      </p>
    </div>
  );
}
