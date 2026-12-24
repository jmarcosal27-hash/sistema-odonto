"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Eraser, Printer, Trash2, Undo2 } from "lucide-react";
import { api, useDb, isReadOnly, activePatients } from "@/lib/store";
import { DOSE_COLORS } from "@/lib/hof-map";
import { HOF_FACES, markDoses, totalDose } from "@/lib/hof";
import { prepareFacePhoto } from "@/lib/face-photo";
import { calcDose, formatUnits, type DilutionInput, type Syringe } from "@/lib/toxin";
import { canShowMark } from "@/lib/toxin-ui";
import { dateBR, todayISO } from "@/lib/format";
import type { HofFace, HofShape } from "@/lib/types";
import { Button, Card, Field, PageSkeleton, Segmented, Textarea, cx } from "./ui";
import { PatientPicker } from "./patient-picker";
import { FaceStage } from "./hof-faceogram";
import { DilutionSteps, PhotoButtons, resolveDilution, type Dilution } from "./hof-choices";
import { ask } from "./confirm";
import { useAction } from "./toast";

/** Legenda: quantos pontos de cada dose e até que risquinho puxar. */
export function DoseLegend({ points, input, syringe }: { points: HofShape[]; input?: DilutionInput; syringe?: Syringe }) {
  const rows = DOSE_COLORS.map((c) => ({ ...c, n: points.filter((p) => p.dose === c.dose).length })).filter((c) => c.n);
  if (!rows.length) return null;
  return (
    <table className="w-full text-sm tabular-nums">
      <thead><tr className="border-b border-border text-left text-ink-muted"><th className="py-1">Dose</th><th>Risquinhos</th><th className="text-right">Pontos</th></tr></thead>
      <tbody>
        {rows.map((c) => {
          const r = input && syringe ? calcDose(input, syringe, c.dose) : undefined;
          return (
            <tr key={c.dose} className="border-b border-border">
              <td className="py-1.5"><span aria-hidden className="mr-2 inline-block size-3 rounded-pill border border-black/20" style={{ background: c.color }} />{c.dose} U <span className="sr-only">({c.label})</span></td>
              <td>{r ? (canShowMark(r) ? formatUnits(r.marks) : "não use: confira frasco e seringa") : "—"}</td>
              <td className="text-right">{c.n}</td>
            </tr>
          );
        })}
      </tbody>
      <tfoot><tr><td className="py-1.5 font-semibold" colSpan={3}>Total: {formatUnits(totalDose(points))} U padrão em {markDoses(points).length} {markDoses(points).length === 1 ? "ponto" : "pontos"}</td></tr></tfoot>
    </table>
  );
}

export function HofMapa() {
  const db = useDb();
  const run = useAction();
  const [patientId, setPatientId] = useState<string>();
  const [dil, setDil] = useState<Dilution>({});
  const [face, setFace] = useState<HofFace>("female");
  const [photo, setPhoto] = useState<{ id: string; url: string }>();
  const [busy, setBusy] = useState(false);
  const [points, setPoints] = useState<HofShape[]>([]);
  const [dose, setDose] = useState(4);
  const [erase, setErase] = useState(false);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!points.length) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [points.length]);

  if (!db) return <PageSkeleton />;
  const readOnly = isReadOnly(db);
  const { brand, vial, input, syringe } = resolveDilution(dil);
  const color = DOSE_COLORS.find((c) => c.dose === dose)!.color;
  const maps = (db.hofMaps ?? []).filter((m) => m.patientId === patientId).sort((a, b) => b.appliedOn.localeCompare(a.appliedOn) || b.createdAt.localeCompare(a.createdAt));
  const ready = !!patientId && !!input && !!syringe && points.length > 0 && !readOnly && !busy;

  const reset = () => { setPoints([]); setPhoto(undefined); setNote(""); };
  const discard = async () => !points.length || (await ask({ title: "Apagar os pontos marcados?", body: "Os pontos que ainda não foram salvos se perdem.", confirmLabel: "Apagar", danger: true }));
  const pickPatient = async (id: string | undefined) => { if (id === patientId || !(await discard())) return; reset(); setPatientId(id); };
  const sendPhoto = async (file: File) => {
    if (!patientId || !(await discard())) return;
    setPoints([]); setBusy(true);
    await run(async () => {
      const img = await prepareFacePhoto(file, `Foto HOF ${todayISO()}.jpg`);
      const id = await api.patientFiles.add(patientId, img);
      setPhoto({ id, url: URL.createObjectURL(img) });
      return true;
    });
    setBusy(false);
  };
  const save = async () => {
    if (!patientId || !brand || !vial || !dil.recon || !syringe) return;
    setBusy(true);
    const ok = await run(async () => {
      await api.hofMaps.save({ patientId, appliedOn: todayISO(), brand: brand.name, vialUnits: vial.units, recon: dil.recon!, syringeMl: syringe.capacityMl, syringeMarks: syringe.marks, face, photoId: photo?.id, points, note: note.trim() || undefined });
      return true;
    }, "Mapa salvo na ficha do paciente.");
    if (ok) reset();
    setBusy(false);
  };

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Card><PatientPicker patients={activePatients(db)} value={patientId} onChange={(id) => void pickPatient(id)} /></Card>
      <DilutionSteps value={dil} onChange={setDil} />

      <Card className="space-y-3">
        <h2 className="font-semibold">Foto e marcação</h2>
        <div className="flex flex-wrap justify-center gap-2">
          <PhotoButtons disabled={!patientId || busy} onFile={(f) => void sendPhoto(f)} onRemove={photo ? () => void discard().then((ok) => { if (ok) reset(); }) : undefined} />
        </div>
        <p role="status" className="text-center text-xs text-ink-muted">{busy ? "Aguarde…" : !patientId ? "Escolha o paciente para usar a foto dele." : photo ? "A foto fica guardada na ficha do paciente." : "Fotografe de frente, com autorização do paciente, ou marque no rosto ilustrado."}</p>
        {!photo && <div className="flex justify-center"><Segmented size="sm" label="Rosto ilustrado" value={face} onChange={setFace} options={HOF_FACES.map((f) => ({ value: f.id, label: f.label }))} /></div>}

        <div role="group" aria-label="Dose do ponto" className="flex flex-wrap items-center justify-center gap-1.5">
          {DOSE_COLORS.map((c) => (
            <button key={c.dose} type="button" aria-pressed={!erase && dose === c.dose} aria-label={`${c.dose} U (${c.label})`} onClick={() => { setDose(c.dose); setErase(false); }}
              className={cx("flex h-12 min-w-12 flex-col items-center justify-center rounded-md border text-xs font-semibold", !erase && dose === c.dose ? "border-ink bg-surface-300 ring-2 ring-ink/30" : "border-border-strong")}>
              <span aria-hidden className="size-4 rounded-pill border border-black/20" style={{ background: c.color }} />{c.dose} U
            </button>
          ))}
          <button type="button" aria-label="Apagar ponto" aria-pressed={erase} onClick={() => setErase(!erase)} className={cx("grid size-12 place-items-center rounded-md border", erase ? "border-ink bg-surface-300 ring-2 ring-ink/30" : "border-border-strong")}><Eraser aria-hidden className="size-4" /></button>
          <button type="button" aria-label="Desfazer" disabled={!points.length} onClick={() => setPoints(points.slice(0, -1))} className="grid size-12 place-items-center rounded-md border border-border-strong disabled:opacity-40"><Undo2 aria-hidden className="size-4" /></button>
        </div>

        <FaceStage face={face} photoUrl={photo?.url} shapes={points}
          interaction={{ tool: erase ? "erase" : "point", color, onPick: () => {}, onShapes: (next) => setPoints(next.map((p) => (p.dose === undefined ? { ...p, dose } : p))) }} />
        <DoseLegend points={points} input={input} syringe={syringe} />
        <Field label="Observações (opcional)">{(id) => <Textarea id={id} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        <Button size="lg" disabled={!ready} loading={busy} onClick={() => void save()}>Salvar mapa</Button>
        {!ready && !busy && <p className="text-center text-xs text-ink-muted">Para salvar: paciente, frasco, reconstituição, seringa e ao menos um ponto.</p>}
      </Card>

      {patientId && maps.length > 0 && (
        <Card>
          <h2 className="font-semibold">Mapas salvos</h2>
          <ul className="mt-2 divide-y divide-border">
            {maps.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span><span className="font-semibold">{dateBR(m.appliedOn)}</span> · {m.brand} · {formatUnits(totalDose(m.points))} U</span>
                <span className="flex gap-1">
                  <Link href={`/hof/mapa/${m.id}/imprimir`} target="_blank" className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 font-semibold text-brand hover:bg-brand-soft"><Printer aria-hidden className="size-3.5" />PDF</Link>
                  <Button size="sm" variant="ghost" disabled={readOnly} onClick={() => void ask({ title: "Excluir este mapa?", body: "Não dá para desfazer.", confirmLabel: "Excluir", danger: true }).then((ok) => { if (ok) void run(() => api.hofMaps.remove(m.id), "Mapa excluído."); })}><Trash2 aria-hidden className="size-3.5" />Excluir</Button>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
