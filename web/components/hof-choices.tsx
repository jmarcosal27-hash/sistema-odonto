"use client";

import { useRef, type ReactNode } from "react";
import { Camera, ImagePlus } from "lucide-react";
import { SYRINGES, TOXIN_PRESETS, type Recon } from "@/lib/toxin-presets";
import { formatUnits } from "@/lib/toxin";
import { Card, cx } from "./ui";

/** Escolha única por toque (botões grandes). */
export function Chips<T extends string | number>({ label, value, onChange, options }: {
  label: string; value: T | undefined; onChange: (v: T) => void; options: { value: T; label: string }[];
}) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-2">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={cx("min-h-12 rounded-pill border px-3 text-[15px] font-semibold", value === o.value ? "border-brand bg-brand text-on-brand" : "border-border-strong bg-surface-100 hover:bg-surface-300")}>{o.label}</button>
      ))}
    </div>
  );
}

const photoButton = "inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border-strong px-3 text-sm font-semibold hover:bg-surface-300 disabled:opacity-40";

/** Câmera (input com `capture`: abre a câmera do celular sem pedir permissão ao site) ou galeria. */
export function PhotoButtons({ disabled, onFile, onRemove }: { disabled?: boolean; onFile: (f: File) => void; onRemove?: () => void }) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const choose = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = ""; // permite escolher o mesmo arquivo de novo
    if (f) onFile(f);
  };
  return (
    <>
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={choose} />
      <input ref={gallery} type="file" accept="image/*" className="hidden" onChange={choose} />
      <button type="button" className={photoButton} disabled={disabled} onClick={() => camera.current?.click()}><Camera className="size-4" aria-hidden />Tirar foto</button>
      <button type="button" className={photoButton} disabled={disabled} onClick={() => gallery.current?.click()}><ImagePlus className="size-4" aria-hidden />Escolher da galeria</button>
      {onRemove && <button type="button" className={photoButton} disabled={disabled} onClick={onRemove}>Remover foto</button>}
    </>
  );
}

export type Dilution = { name?: string; units?: number; recon?: Recon; syringeId?: string; twoByTwo?: "sim" | "nao" };

/** Resolve a escolha: só devolve `syringe` quando tudo está definido (na de 1 mL, a marcação é obrigatória). */
export function resolveDilution(d: Dilution) {
  const brand = TOXIN_PRESETS.find((b) => b.name === d.name);
  const vial = brand?.vials.find((v) => v.units === d.units) ?? (brand?.vials.length === 1 ? brand.vials[0] : undefined);
  const base = SYRINGES.find((s) => s.id === d.syringeId);
  const syringe = !base ? undefined : base.id !== "1" ? base : d.twoByTwo ? { ...base, marks: d.twoByTwo === "sim" ? 50 : 100 } : undefined;
  const input = brand && vial && d.recon ? { vialUnits: vial.units, diluentMl: vial.ml[d.recon], unitFactor: brand.factor } : undefined;
  return { brand, vial, input, syringe };
}

export function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <Card className="space-y-3">
      <h2 className="flex items-center gap-2 font-semibold"><span aria-hidden className="grid size-7 place-items-center rounded-full bg-brand text-sm text-on-brand">{n}</span>{title}</h2>
      {children}
    </Card>
  );
}

/** Passos 1 a 4: marca, frasco, reconstituição e seringa. */
export function DilutionSteps({ value, onChange }: { value: Dilution; onChange: (d: Dilution) => void }) {
  const { brand, vial } = resolveDilution(value);
  return (
    <>
      <Step n={1} title="Marca">
        <Chips label="Marca" value={value.name} onChange={(name) => onChange({ ...value, name, units: undefined, recon: undefined })} options={TOXIN_PRESETS.map((b) => ({ value: b.name, label: b.name }))} />
      </Step>
      {brand && (
        <Step n={2} title="Frasco">
          <Chips label="Frasco" value={vial?.units} onChange={(units) => onChange({ ...value, units })} options={brand.vials.map((v) => ({ value: v.units, label: `${v.units} U` }))} />
          {vial && brand.factor !== 1 && <p className="text-sm text-ink-muted">Este frasco rende {formatUnits(vial.units / brand.factor)} unidades padrão.</p>}
        </Step>
      )}
      {vial && (
        <Step n={3} title="Reconstituição">
          <Chips<Recon> label="Reconstituição" value={value.recon} onChange={(recon) => onChange({ ...value, recon })} options={[{ value: "seca", label: "Seca" }, { value: "molhada", label: "Molhada" }]} />
          {value.recon && <p className="text-sm">Reconstituir com <strong>{formatUnits(vial.ml[value.recon])} mL</strong> de soro fisiológico 0,9%.</p>}
        </Step>
      )}
      {vial && value.recon && (
        <Step n={4} title="Seringa">
          <Chips label="Seringa" value={value.syringeId} onChange={(syringeId) => onChange({ ...value, syringeId, twoByTwo: undefined })} options={SYRINGES.map((s) => ({ value: s.id as string, label: s.label }))} />
          {value.syringeId === "1" && (
            <>
              <p className="text-sm font-semibold">Sua seringa de 1 mL é marcada de 2 em 2?</p>
              <Chips<"sim" | "nao"> label="Marcação da seringa" value={value.twoByTwo} onChange={(twoByTwo) => onChange({ ...value, twoByTwo })} options={[{ value: "sim", label: "Sim, de 2 em 2" }, { value: "nao", label: "Não, de 1 em 1" }]} />
            </>
          )}
        </Step>
      )}
    </>
  );
}
