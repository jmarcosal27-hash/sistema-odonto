"use client";

import { useState } from "react";
import { useDb, activePatients } from "@/lib/store";
import { addDays, dateBR, todayISO } from "@/lib/format";
import { Button, Card, Field, Input, PageSkeleton, Textarea } from "./ui";
import { PatientPicker } from "./patient-picker";
import { Chips } from "./hof-choices";
import { DocPrint } from "./doc-print";

// Texto próprio, em linguagem simples. A dentista responsável deve revisar antes do uso.
const CUIDADOS = [
  "Fique com a cabeça erguida nas 4 primeiras horas: evite deitar ou abaixar a cabeça.",
  "Não massageie, aperte nem esfregue as áreas tratadas nas primeiras 24 horas.",
  "Evite exercício intenso, sauna e calor excessivo nas primeiras 24 horas.",
  "Evite maquiagem nas áreas tratadas nas primeiras horas.",
  "Evite outros procedimentos no rosto nos próximos 15 dias, a não ser que o profissional oriente.",
  "O efeito aparece aos poucos, em alguns dias, e fica completo por volta de 15 dias.",
  "Procure atendimento médico logo se tiver dificuldade para engolir, falar ou respirar, visão dupla ou embaçada, ou fraqueza fora da área tratada.",
].join("\n");

export function HofOrientacoes() {
  const db = useDb();
  const [patientId, setPatientId] = useState<string>();
  const [text, setText] = useState(CUIDADOS);
  const [days, setDays] = useState<string>("15");
  const [custom, setCustom] = useState("");
  const [next, setNext] = useState("");
  const [obs, setObs] = useState("");
  const [preview, setPreview] = useState(false);
  const [message, setMessage] = useState<string>();
  if (!db) return <PageSkeleton />;
  const patient = db.patients.find((p) => p.id === patientId);
  const today = todayISO();
  const returnOn = days === "outro" ? custom : addDays(today, Number(days));
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const doc = { professionalName: db.profile.professionalName, professionalCro: db.profile.cro, professionalCroUf: db.profile.croUf };
  const digits = (patient?.phone ?? "").replace(/\D/g, "");
  const canWhats = !!patient && patient.contactAllowed === true && digits.length >= 10;
  const msg = `Olá, ${patient?.fullName.split(" ")[0] ?? ""}! Lembrete do seu retorno${returnOn ? ` em ${dateBR(returnOn)}` : ""}${next ? ` e da próxima aplicação em ${dateBR(next)}` : ""}.`;

  if (preview) {
    return (
      <>
        <DocPrint db={db} title="Orientações pós-procedimento" issuedOn={today} patient={patient} doc={doc}>
          <ul className="list-disc space-y-1.5 pl-5 text-[15px] leading-6">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
          {returnOn && <p className="mt-5 text-sm"><strong>Retorno:</strong> {dateBR(returnOn)}</p>}
          {next && <p className="mt-1 text-sm"><strong>Próxima aplicação:</strong> {dateBR(next)}</p>}
          {obs.trim() && <p className="mt-3 whitespace-pre-wrap text-sm"><strong>Observações:</strong> {obs.trim()}</p>}
        </DocPrint>
        <button type="button" onClick={() => setPreview(false)} className="fixed bottom-4 left-4 z-30 h-11 rounded-pill border border-border-strong bg-surface-200 px-4 text-sm font-semibold shadow-md print:hidden">Voltar e editar</button>
      </>
    );
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Card><PatientPicker patients={activePatients(db)} value={patientId} onChange={setPatientId} /></Card>
      <Card className="space-y-2">
        <Field label="Cuidados pós-procedimento" hint="Um cuidado por linha. Vale só para esta orientação.">{(id, d) => <Textarea id={id} aria-describedby={d} rows={10} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
        <Button variant="ghost" size="sm" onClick={() => setText(CUIDADOS)}>Restaurar texto padrão</Button>
        <p className="text-xs text-ink-muted">Texto padrão a ser revisado pela dentista responsável antes do uso.</p>
      </Card>
      <Card className="space-y-3">
        <h2 className="font-semibold">Data de retorno</h2>
        <Chips label="Retorno" value={days} onChange={setDays} options={[{ value: "15", label: "15 dias" }, { value: "30", label: "30 dias" }, { value: "outro", label: "Personalizado" }]} />
        {days === "outro" && <Field label="Data do retorno">{(id) => <Input id={id} type="date" min={today} value={custom} onChange={(e) => setCustom(e.target.value)} />}</Field>}
        <Field label="Próxima aplicação (opcional)">{(id) => <Input id={id} type="date" min={today} value={next} onChange={(e) => setNext(e.target.value)} />}</Field>
        <Field label="Observações para o paciente (opcional)">{(id) => <Textarea id={id} rows={2} maxLength={1000} value={obs} onChange={(e) => setObs(e.target.value)} />}</Field>
        <Button size="lg" disabled={!patient || !lines.length} onClick={() => setPreview(true)}>Ver e imprimir (PDF)</Button>
      </Card>
      <Card className="space-y-2">
        <h2 className="font-semibold">Lembrete por WhatsApp</h2>
        {!patient ? <p className="text-sm text-ink-muted">Escolha o paciente.</p>
          : !canWhats ? <p className="text-sm text-ink-muted">Este paciente não tem telefone válido ou não autorizou contato. Nada é enviado sem isso.</p>
          : (
            <>
              <Field label="Mensagem (pode editar)">{(id) => <Textarea id={id} rows={3} value={message ?? msg} onChange={(e) => setMessage(e.target.value)} />}</Field>
              <a href={`https://wa.me/${digits.startsWith("55") ? digits : `55${digits}`}?text=${encodeURIComponent(message ?? msg)}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center rounded-md bg-brand px-5 font-semibold text-on-brand">Abrir no WhatsApp</a>
              <p className="text-xs text-ink-muted">Abre o WhatsApp com a mensagem pronta; você confere e envia.</p>
            </>
          )}
      </Card>
    </div>
  );
}
