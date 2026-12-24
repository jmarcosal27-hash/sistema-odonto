"use client";

import { useEffect, useState } from "react";
import { useDb, activePatients } from "@/lib/store";
import { prepareFacePhoto } from "@/lib/face-photo";
import { todayISO } from "@/lib/format";
import { Card, PageSkeleton } from "./ui";
import { PatientPicker } from "./patient-picker";
import { PhotoButtons } from "./hof-choices";
import { DocPrint } from "./doc-print";
import { useAction } from "./toast";

type Slot = { url: string };

/** Montagem de duas fotos para imprimir. As fotos NÃO são guardadas: ficam só na tela até fechar. */
export function HofAntesDepois() {
  const db = useDb();
  const run = useAction();
  const [patientId, setPatientId] = useState<string>();
  const [before, setBefore] = useState<Slot>();
  const [after, setAfter] = useState<Slot>();
  const [preview, setPreview] = useState(false);
  useEffect(() => () => { if (before) URL.revokeObjectURL(before.url); if (after) URL.revokeObjectURL(after.url); }, [before, after]);
  if (!db) return <PageSkeleton />;
  const patient = db.patients.find((p) => p.id === patientId);
  const pick = (set: (s: Slot) => void) => (f: File) => void run(async () => { set({ url: URL.createObjectURL(await prepareFacePhoto(f, "foto.jpg")) }); return true; });
  const doc = { professionalName: db.profile.professionalName, professionalCro: db.profile.cro, professionalCroUf: db.profile.croUf };
  const frame = (label: string, s?: Slot) => (
    <figure className="min-w-0 flex-1 space-y-1 text-center"><div className="aspect-[3/4] overflow-hidden rounded-md bg-surface-300">
      {/* eslint-disable-next-line @next/next/no-img-element -- imagem local temporária */}
      {s && <img src={s.url} alt={label} className="size-full object-cover" />}</div><figcaption className="text-sm font-semibold">{label}</figcaption></figure>
  );

  if (preview) {
    return (
      <>
        <DocPrint db={db} title="Antes e depois" issuedOn={todayISO()} patient={patient} doc={doc}><div className="flex gap-4">{frame("Antes", before)}{frame("Depois", after)}</div></DocPrint>
        <button type="button" onClick={() => setPreview(false)} className="fixed bottom-4 left-4 z-30 h-11 rounded-pill border border-border-strong bg-surface-200 px-4 text-sm font-semibold shadow-md print:hidden">Voltar e editar</button>
      </>
    );
  }
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Card className="space-y-2"><PatientPicker patients={activePatients(db)} value={patientId} onChange={setPatientId} label="Paciente (opcional)" />
        <p className="text-sm text-ink-muted">As fotos ficam só nesta tela e não são guardadas. Use somente com autorização do paciente.</p></Card>
      <Card className="space-y-3"><h2 className="font-semibold">Antes</h2>{frame("Antes", before)}<div className="flex flex-wrap justify-center gap-2"><PhotoButtons onFile={pick(setBefore)} /></div></Card>
      <Card className="space-y-3"><h2 className="font-semibold">Depois</h2>{frame("Depois", after)}<div className="flex flex-wrap justify-center gap-2"><PhotoButtons onFile={pick(setAfter)} /></div></Card>
      <button type="button" disabled={!before || !after} onClick={() => setPreview(true)} className="h-12 w-full rounded-pill bg-brand font-semibold text-on-brand disabled:opacity-40">Ver montagem e imprimir (PDF)</button>
    </div>
  );
}
