"use client";

import { useState } from "react";
import Link from "next/link";
import { ClipboardList, Copy, MessageCircle, Plus, Printer, Settings2 } from "lucide-react";
import { api, isReadOnly } from "@/lib/store";
import { dateBR, todayISO, whatsappLink } from "@/lib/format";
import { removeWithUndo, usePendingRemoval } from "@/lib/undo";
import { describeTarget, returnSummary, toWhatsappText } from "@/lib/postop";
import type { Db, PostopRecord } from "@/lib/types";
import { Badge, Button, Card, Modal } from "./ui";
import { useToast } from "./toast";
import { TOUCH } from "./touch";
import { MedicationBox, PostopBlocks, reviewInfo } from "./postop-doc";
import { PostopWizard } from "./postop-new";
import { PostopModels } from "./postop-models";

/** Seção "Orientações" da ficha do paciente (pós-operatório e cuidados). */
export function Postop({ db, patientId }: { db: Db; patientId: string }) {
  const toast = useToast();
  const hidden = usePendingRemoval();
  const readOnly = isReadOnly(db);
  const [wizard, setWizard] = useState<{ draft?: PostopRecord } | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [models, setModels] = useState(false);
  const records = db.postopRecords.filter((r) => r.patientId === patientId && !hidden.has(r.id))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const view = viewing ? db.postopRecords.find((r) => r.id === viewing) : undefined;

  const [duplicating, setDuplicating] = useState(false);
  const duplicate = (r: PostopRecord) => {
    if (duplicating) return; // trava duplo clique: sem isso saem duas cópias
    setDuplicating(true);
    const tpl = r.templateId ? db.postopTemplates.find((t) => t.id === r.templateId) : undefined;
    // A cópia é um documento NOVO: não herda medicação nem retorno (são dados daquele atendimento) nem o selo do documento antigo.
    const copy: PostopRecord = { ...r, id: "", issuedOn: todayISO(), deliveredAt: undefined, templateReviewedBy: undefined, templateReviewedAt: undefined, medication: undefined, returnOn: undefined, returnTime: undefined, createdAt: new Date().toISOString(), templateId: tpl?.id, appointmentId: undefined };
    api.postop.saveRecord({ ...copy, id: undefined }).then((id) => {
      toast("Cópia criada como rascunho. Confira a medicação e o retorno.");
      setViewing(null);
      setWizard({ draft: { ...copy, id } });
    }, (e) => toast(e.message, "error")).finally(() => setDuplicating(false));
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Orientações</h3>
        <span className="flex min-w-0 flex-wrap gap-1">
          <Button size="sm" className={TOUCH} disabled={readOnly} onClick={() => setWizard({})}><Plus className="size-4" />Nova orientação</Button>
          <Button size="sm" variant="ghost" className={TOUCH} onClick={() => setModels(true)}><Settings2 className="size-4" />Modelos</Button>
        </span>
      </div>
      <p className="mt-1 text-xs text-ink-muted">Cuidados depois do procedimento, em linguagem simples, para entregar ao paciente.</p>
      {!records.length ? (
        <p className="mt-3 text-sm text-ink-muted"><ClipboardList aria-hidden className="mr-1 inline size-4" />Nenhuma orientação ainda. Toque em “Nova orientação” depois de um procedimento.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {records.map((r) => {
            const where = describeTarget(r.teeth, r.arches);
            return (
              <li key={r.id} className="py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex flex-wrap items-center gap-2">
                    {r.deliveredAt ? <Badge tone="success">Entregue</Badge> : <Badge tone="warning">Rascunho</Badge>}
                    <span className="font-semibold">{r.procedureLabel}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-1">
                    <Button size="sm" variant="secondary" className={TOUCH} aria-label={`${r.deliveredAt ? "Abrir" : "Continuar"} orientação ${r.procedureLabel} de ${dateBR(r.issuedOn)}`} onClick={() => (r.deliveredAt ? setViewing(r.id) : setWizard({ draft: r }))}>{r.deliveredAt ? "Abrir" : "Continuar"}</Button>
                    <Button size="sm" variant="ghost" className={`${TOUCH} font-medium text-ink-muted`} disabled={readOnly || duplicating} aria-label={`Duplicar orientação ${r.procedureLabel} como nova`} onClick={() => duplicate(r)}>Duplicar</Button>
                    {!r.deliveredAt && <Button size="sm" variant="ghost" className={`${TOUCH} font-medium text-ink-muted`} disabled={readOnly} aria-label={`Apagar rascunho ${r.procedureLabel}`} onClick={() => removeWithUndo(r.id, "Rascunho apagado.", () => api.postop.deleteRecord(r.id), toast)}>Apagar</Button>}
                  </span>
                </div>
                <p className="mt-1 break-words text-ink-muted">
                  {[dateBR(r.issuedOn), where, r.returnOn && `retorno ${returnSummary(r.returnOn, r.returnTime)}`].filter(Boolean).join(" · ")}
                </p>
              </li>
            );
          })}
        </ul>
      )}
      {wizard && <PostopWizard db={db} patientId={patientId} draft={wizard.draft} onClose={() => setWizard(null)} onManageModels={() => setModels(true)}
        onDelivered={(id) => { setWizard(null); setViewing(id); }} />}
      {view && <PostopView db={db} record={view} onClose={() => setViewing(null)} onDuplicate={() => duplicate(view)} readOnly={readOnly || duplicating} />}
      {models && <PostopModels db={db} readOnly={readOnly} onClose={() => setModels(false)} />}
    </Card>
  );
}

/** Orientação entregue: somente leitura, com impressão e WhatsApp. */
function PostopView({ db, record, onClose, onDuplicate, readOnly }: { db: Db; record: PostopRecord; onClose: () => void; onDuplicate: () => void; readOnly: boolean }) {
  const toast = useToast();
  const patient = db.patients.find((p) => p.id === record.patientId);
  const pro = [record.professionalName, db.profile.cro && record.professionalName === db.profile.professionalName ? `CRO ${db.profile.cro}${db.profile.croUf ? `/${db.profile.croUf}` : ""}` : ""].filter(Boolean).join(" · ");
  const wa = toWhatsappText(record, db.profile.clinicName ?? "", pro || undefined);
  const canWa = patient?.contactAllowed === true && !!patient.phone?.replace(/\D/g, "");
  const why = !patient?.phone?.replace(/\D/g, "") ? "O paciente não tem telefone cadastrado." : "O paciente não autorizou contato por mensagem (ative em “Autorizou confirmação por mensagem”).";
  const copy = async () => {
    try { await navigator.clipboard.writeText(wa.text); toast(wa.truncated ? "Texto copiado, mas foi encurtado para caber no WhatsApp." : "Texto copiado."); }
    catch { toast("Não deu para copiar. Selecione o texto abaixo e copie.", "error"); }
  };
  const where = describeTarget(record.teeth, record.arches);
  const review = reviewInfo(db, record);
  return (
    <Modal open onClose={onClose} wide title={record.procedureLabel} subtitle={`${patient?.fullName ?? ""} · ${dateBR(record.issuedOn)}`}
      footer={<><Button variant="secondary" disabled={readOnly} onClick={onDuplicate}>Duplicar como nova</Button><Button variant="secondary" onClick={onClose}>Fechar</Button></>}>
      <div className="space-y-4">
        <p className="rounded-md bg-surface-300 p-3 text-sm">Orientação já entregue: só leitura. Para corrigir, crie uma nova.</p>
        <div className="flex flex-wrap gap-2">
          <Link href={`/pacientes/${record.patientId}/orientacoes/imprimir?r=${record.id}`} target="_blank" className="inline-flex h-11 items-center gap-2 rounded-md bg-brand px-5 text-[15px] font-semibold text-on-brand hover:bg-brand-hover"><Printer className="size-4" />Salvar PDF / Imprimir</Link>
          <Button variant="secondary" onClick={() => void copy()}><Copy className="size-4" />Copiar para WhatsApp</Button>
          {canWa && <a href={whatsappLink(patient!.phone, wa.text)} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-2 rounded-md border border-border-strong/50 bg-surface-100 px-5 text-[15px] font-semibold hover:bg-surface-300"><MessageCircle className="size-4" />Abrir no WhatsApp</a>}
        </div>
        {!canWa && <p className="text-sm text-ink-muted">Abrir no WhatsApp indisponível: {why} Você ainda pode copiar o texto.</p>}
        {wa.truncated && <p role="alert" className="rounded-md border border-warning bg-warning-soft p-2 text-sm font-semibold">O texto do WhatsApp ficou grande e foi encurtado: algumas orientações finais ficaram de fora. Entregue o PDF completo também.</p>}
        {review.unreviewed
          ? <p><Badge tone="warning">Modelo não revisado</Badge></p>
          : <p className="text-sm text-ink-muted">Modelo revisado por {review.by} em {dateBR((review.at ?? "").slice(0, 10))} (na data da entrega).</p>}
        {where && <p className="text-sm"><span className="font-semibold">Local:</span> {where}</p>}
        {record.intro.trim() && <p className="whitespace-pre-wrap break-words text-sm">{record.intro}</p>}
        <PostopBlocks blocks={record.blocks} />
        {record.medication && <MedicationBox text={record.medication} />}
        {record.returnOn && <p className="rounded-md border-2 border-brand p-3 text-sm font-bold">Retorno: {returnSummary(record.returnOn, record.returnTime)}</p>}
        {record.note && <p className="whitespace-pre-wrap break-words text-sm"><span className="font-semibold">Observação:</span> {record.note}</p>}
        <details className="text-sm"><summary className="min-h-11 cursor-pointer py-2 font-semibold">Ver texto do WhatsApp</summary><pre className="whitespace-pre-wrap break-words rounded-md bg-surface-300 p-3 text-xs">{wa.text}</pre></details>
      </div>
    </Modal>
  );
}
