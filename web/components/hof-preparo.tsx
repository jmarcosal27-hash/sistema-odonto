"use client";

import { useState } from "react";
import { TOXIN_PRESETS } from "@/lib/toxin-presets";
import { formatUnits } from "@/lib/toxin";
import { Card } from "./ui";
import { Chips } from "./hof-choices";

const STEPS = [
  "Confira a marca, o lote e a validade do frasco.",
  "Aspire o volume de soro fisiológico 0,9% da sua diluição.",
  "Injete o soro devagar, escorrendo pela parede do frasco, sem fazer espuma.",
  "Misture girando de leve, sem sacudir, até dissolver.",
  "Anote no frasco a data e a hora da reconstituição.",
  "Guarde na geladeira (2 a 8 °C), sem congelar, e use em até 24 horas.",
];

export function HofPreparo() {
  const [name, setName] = useState<string>();
  const brand = TOXIN_PRESETS.find((b) => b.name === name);
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Card className="space-y-3">
        <h2 className="font-semibold">Marca</h2>
        <Chips label="Marca" value={name} onChange={setName} options={TOXIN_PRESETS.map((b) => ({ value: b.name, label: b.name }))} />
        {brand && (
          <table className="w-full text-sm tabular-nums">
            <thead><tr className="border-b border-border text-left text-ink-muted"><th className="py-1">Frasco</th><th>Seca</th><th>Molhada</th></tr></thead>
            <tbody>{brand.vials.map((v) => <tr key={v.units} className="border-b border-border"><td className="py-1.5 font-semibold">{v.units} U</td><td>{formatUnits(v.ml.seca)} mL</td><td>{formatUnits(v.ml.molhada)} mL</td></tr>)}</tbody>
          </table>
        )}
      </Card>
      <Card>
        <h2 className="mb-3 font-semibold">Como reconstituir</h2>
        <ol className="list-decimal space-y-2 pl-5 text-[15px] leading-6">{STEPS.map((s) => <li key={s}>{s}</li>)}</ol>
      </Card>
    </div>
  );
}
