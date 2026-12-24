"use client";

import { useState } from "react";
import Link from "next/link";
import { FilePenLine, PenLine, Plus, Printer } from "lucide-react";
import { api, useDb, isReadOnly, activePatients } from "@/lib/store";
import { ANAMNESE_HOF } from "@/lib/content/anamnese-hof";
import { anamnesisPrintHref } from "@/lib/anamnesis-links";
import { signatureName } from "@/lib/hof-map";
import { dateBR, uid } from "@/lib/format";
import { choiceOf } from "@/lib/catalog";
import { Badge, Button, Card, PageSkeleton } from "./ui";
import { PatientPicker } from "./patient-picker";
import { FillFormV2, type FormTarget } from "./anamnesis-fill";
import { SignatureModal } from "./hof-signature";
import { useAction } from "./toast";

export function HofAnamnese() {
  const db = useDb();
  const run = useAction();
  const [patientId, setPatientId] = useState<string>();
  const [form, setForm] = useState<FormTarget | null>(null);
  const [signing, setSigning] = useState<string>();
  if (!db) return <PageSkeleton />;
  const patient = db.patients.find((p) => p.id === patientId);
  const template = db.anamnesisTemplates.find((t) => t.name === ANAMNESE_HOF.name);
  const readOnly = isReadOnly(db);
  const records = db.anamnesisRecords
    .filter((r) => r.patientId === patientId && r.templateName === ANAMNESE_HOF.name)
    .sort((a, b) => b.filledOn.localeCompare(a.filledOn) || b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Card className="space-y-3">
        <PatientPicker patients={activePatients(db)} value={patientId} onChange={setPatientId} />
        {!template ? (
          <div className="space-y-2">
            <p className="text-sm">O modelo de anamnese HOF ainda não foi criado nesta clínica. Depois de criar, a dentista pode revisar as perguntas em “Modelos”, na ficha do paciente.</p>
            <Button disabled={readOnly} onClick={() => void run(() => api.anamnesis.saveTemplate({ name: ANAMNESE_HOF.name, questions: ANAMNESE_HOF.questions.map((q) => ({ ...q, id: uid() })) }), "Modelo criado.")}>Criar modelo HOF</Button>
          </div>
        ) : (
          <Button disabled={!patient || readOnly} onClick={() => setForm({ kind: "new" })}><Plus aria-hidden className="size-4" />Nova anamnese HOF</Button>
        )}
      </Card>

      {patient && (
        <Card>
          <h2 className="font-semibold">Fichas de {patient.fullName}</h2>
          {!records.length ? <p className="mt-2 text-sm text-ink-muted">Nenhuma anamnese HOF ainda.</p> : (
            <ul className="mt-2 divide-y divide-border">
              {records.map((r) => {
                const alerts = r.answers.filter((a) => a.alert && choiceOf(a) === "yes");
                const signed = db.patientFiles.some((f) => f.patientId === patient.id && f.name === signatureName(r.id));
                return (
                  <li key={r.id} className="space-y-2 py-3 text-sm">
                    <p className="flex flex-wrap items-center gap-2"><span className="font-semibold">{dateBR(r.filledOn)}</span>
                      {r.status === "draft" && <Badge tone="warning">Rascunho</Badge>}
                      {alerts.length > 0 && <Badge tone="danger">{alerts.length} {alerts.length === 1 ? "alerta" : "alertas"}</Badge>}
                      {signed && <Badge tone="info">Assinada na tela</Badge>}
                    </p>
                    {alerts.length > 0 && <ul className="list-disc pl-5 text-danger">{alerts.map((a) => <li key={a.questionId}>{a.text}{a.detail ? ` — ${a.detail}` : ""}</li>)}</ul>}
                    <div className="flex flex-wrap gap-2">
                      {r.status === "draft"
                        ? <Button size="sm" variant="secondary" disabled={readOnly} onClick={() => setForm({ kind: "draft", record: r })}><FilePenLine aria-hidden className="size-3.5" />Continuar</Button>
                        : !signed && <Button size="sm" variant="secondary" disabled={readOnly} onClick={() => setSigning(r.id)}><PenLine aria-hidden className="size-3.5" />Assinar na tela</Button>}
                      <Link href={anamnesisPrintHref(patient.id, { recordId: r.id })} target="_blank" className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 font-semibold text-brand hover:bg-brand-soft"><Printer aria-hidden className="size-3.5" />Imprimir ou PDF</Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      {form && patient && <FillFormV2 key={form.kind === "new" ? "new" : form.record.id} templates={db.anamnesisTemplates} initialTemplateId={template?.id} patientId={patient.id} patient={patient} target={form} onClose={() => setForm(null)} />}
      {signing && patient && <SignatureModal name={patient.fullName} fileName={signatureName(signing)} onClose={() => setSigning(undefined)}
        onSave={(f) => run(async () => { await api.patientFiles.add(patient.id, f); setSigning(undefined); return true; }, "Assinatura guardada.")} />}
    </div>
  );
}
