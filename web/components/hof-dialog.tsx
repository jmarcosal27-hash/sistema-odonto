"use client";

import { useState } from "react";
import type { Db, HofFace, HofShape, HofUnit, PlanItem } from "@/lib/types";
import { HOF_SPECIALTY_ID } from "@/lib/catalog";
import { HOF_SUGGESTED_PRICES, HOF_UNITS, hofRegionLabel, looksLikeToxin, markDoses, pointsWithoutDose, totalDose } from "@/lib/hof";
import { TOXIN_TOOLS } from "@/lib/flags";
import { allProcedures } from "@/lib/store";
import { parseMoney, uid } from "@/lib/format";
import { TriangleAlert } from "lucide-react";
import { Button, Field, Input, Modal, Select } from "./ui";

const asMoney = (c: number | undefined) => (c === undefined ? "" : (c / 100).toFixed(2).replace(".", ","));

/** Dados do item de HOF; as regiões e o desenho vêm do faceograma. */
export function HofDialog({ db, open, onClose, face, photoId, regions, marks, onAdd }: {
  db: Db; open: boolean; onClose: () => void; face: HofFace; photoId?: string; regions: string[]; marks: HofShape[]; onAdd: (item: PlanItem) => void;
}) {
  const procs = allProcedures(db).filter((p) => p.specialtyId === HOF_SPECIALTY_ID);
  const priceOf = (id: string) => { const p = procs.find((x) => x.id === id); return db.prices[id] ?? (p ? HOF_SUGGESTED_PRICES[p.name] : undefined); };
  const [procId, setProcId] = useState(procs[0]?.id ?? "");
  const [price, setPrice] = useState(asMoney(procs[0] ? priceOf(procs[0].id) : undefined));
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<HofUnit>("U");
  const [dentist, setDentist] = useState(db.profile.professionalName ?? "");
  const sumMode = TOXIN_TOOLS && markDoses(marks).length > 0;
  const sum = totalDose(marks);
  const without = TOXIN_TOOLS ? pointsWithoutDose(marks) : 0;
  const amountN = sumMode ? sum : Number(amount.replace(",", "."));
  const hasAmount = sumMode || amount.trim() !== "";
  const amountOk = sumMode || !hasAmount || (Number.isFinite(amountN) && amountN > 0 && amountN <= 9999);
  const proc = procs.find((p) => p.id === procId);
  const ready = !!proc && (regions.length > 0 || marks.length > 0) && amountOk;

  const choose = (id: string) => { setProcId(id); setPrice(asMoney(priceOf(id))); };
  const [tried, setTried] = useState(false);
  const add = () => {
    setTried(true);
    if (!proc || !ready) return;
    onAdd({
      id: uid(), hof: true, hofFace: face, hofPhotoId: photoId, hofRegions: regions, hofMarks: marks, conditions: [], procedureId: proc.id, procedureName: proc.name,
      phase: "esthetic", priceCents: parseMoney(price), quantity: 1, dentistName: dentist.trim() || undefined,
      ...(hasAmount ? { productAmount: Math.round(amountN * 100) / 100, productUnit: sumMode ? "U" as const : unit } : {}),
    });
  };

  return (
    <Modal open={open} onClose={onClose} title="Procedimento de HOF" subtitle="Os pontos vêm do faceograma; aqui entram produto, valor e profissional."
      footer={<><Button variant="ghost" onClick={onClose}>Fechar</Button><Button onClick={add}>Adicionar ao plano</Button></>}>
      <div className="space-y-4">
        <Field label="Procedimento" error={tried && !proc ? "Escolha um procedimento." : undefined}>{(id) => <Select id={id} value={procId} onChange={(e) => choose(e.target.value)}>{procs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>}</Field>
        <div>
          <p className="mb-1.5 text-sm font-semibold">Marcado no rosto</p>
          {regions.length || marks.length
            ? <p className="text-sm">{[regions.map(hofRegionLabel).join(", "), marks.length ? `${marks.length} ${marks.length === 1 ? "marcação" : "marcações"}` : ""].filter(Boolean).join(" · ")}</p>
            : <p role="alert" className="text-sm font-semibold text-danger">Feche e marque ao menos um ponto no rosto.</p>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Quantidade de produto" error={amountOk ? undefined : "Use um número entre 0 e 9999."} hint={sumMode ? "Soma das doses dos pontos" : "Opcional. Ex.: 20 U de toxina, 1 mL de preenchedor."}>
            {(id, d) => <Input id={id} aria-describedby={d} inputMode="decimal" value={sumMode ? String(sum).replace(".", ",") : amount} readOnly={sumMode} invalid={!amountOk} onChange={(e) => setAmount(e.target.value)} placeholder="0" />}
          </Field>
          <Field label="Unidade">{(id) => <Select id={id} value={sumMode ? "U" : unit} disabled={sumMode} onChange={(e) => setUnit(e.target.value as HofUnit)}>{HOF_UNITS.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}</Select>}</Field>
        </div>
        {without > 0 && (
          <p role="status" className="flex items-start gap-2 rounded-md border border-warning bg-warning-soft px-3 py-2 text-sm font-semibold">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{without} {without === 1 ? "ponto sem dose não entra" : "pontos sem dose não entram"} na soma. Você ainda pode salvar assim.
          </p>
        )}
        {sumMode && proc && (
          <p role="status" className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm ${looksLikeToxin(proc.name) ? "border-border bg-surface-300" : "border-warning bg-warning-soft font-semibold"}`}>
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {looksLikeToxin(proc.name)
              ? "A quantidade é a soma das doses dos pontos, em unidades (U)."
              : "Este procedimento não parece ser de toxina, mas a quantidade vem da soma das doses dos pontos, em unidades (U). Escolha o procedimento de toxina ou apague as doses dos pontos no faceograma."}
          </p>
        )}
        {TOXIN_TOOLS && <p className="text-sm"><a href="/hof/calculadora" target="_blank" rel="noopener" className="inline-flex min-h-11 items-center font-semibold text-brand underline">Calculadora de toxina<span className="sr-only"> (abre em nova aba, sem fechar esta janela)</span></a></p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Valor (R$)" hint="Em branco = definir depois">{(id, d) => <Input id={id} aria-describedby={d} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0,00" />}</Field>
          <Field label="Dentista">{(id) => <Input id={id} value={dentist} maxLength={120} onChange={(e) => setDentist(e.target.value)} placeholder="Nome do profissional" />}</Field>
        </div>
      </div>
    </Modal>
  );
}
