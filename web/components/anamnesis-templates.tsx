"use client";

import { useId, useState } from "react";
import { api } from "@/lib/store";
import { migrateTemplateQuestions, templateReviewState } from "@/lib/anamnesis-model";
import { ANAMNESE_PADRAO_V2 } from "@/lib/content/anamnese-padrao";
import { dateBR, uid } from "@/lib/format";
import type { AnamnesisTemplate } from "@/lib/types";
import { Badge, Button, ErrorNote, Field, Input, Modal } from "./ui";
import { useToast } from "./toast";

/** Modelo antigo = nenhuma pergunta com seção. */
export const isLegacyTemplate = (t: AnamnesisTemplate) => !t.questions.some((q) => q.section);

/** Selo do modelo: revisado (com quem e quando) ou não revisado. */
export function ReviewSeal({ template }: { template: AnamnesisTemplate }) {
  if (templateReviewState(template) === "reviewed") {
    return <Badge tone="success">Revisado por {template.reviewedBy} em {dateBR((template.reviewedAt ?? "").slice(0, 10))}</Badge>;
  }
  return <Badge tone="warning">Modelo não revisado</Badge>;
}

/** Campos da revisão (anamnese e orientações): nome começa vazio, "Usar meu nome" é opcional e a caixa de responsabilidade habilita o botão. */
export function ReviewFields({ myName, reviewer, onReviewer, checked, onChecked, tried }: {
  myName?: string; reviewer: string; onReviewer: (v: string) => void; checked: boolean; onChecked: (v: boolean) => void; tried?: boolean;
}) {
  const id = useId();
  const invalid = reviewer.trim().length < 2;
  return (
    <div className="space-y-3">
      <Field label="Nome de quem revisou" error={tried && invalid ? "Informe o nome de quem revisou." : undefined}>
        {(fid, d) => <Input id={fid} aria-describedby={d} value={reviewer} maxLength={120} autoComplete="off" invalid={tried && invalid} onChange={(e) => onReviewer(e.target.value)} />}
      </Field>
      {myName?.trim() && reviewer.trim() !== myName.trim() && (
        <button type="button" onClick={() => onReviewer(myName.trim())} className="inline-flex min-h-11 items-center rounded-md px-2 text-sm font-semibold text-brand hover:bg-brand-soft">Usar meu nome ({myName.trim()})</button>
      )}
      <label htmlFor={id} className="flex min-h-11 items-start gap-3 rounded-md border border-border-strong bg-surface-100 px-3 py-2 text-sm">
        <input id={id} type="checkbox" checked={checked} onChange={(e) => onChecked(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" />
        <span>Li todas as perguntas/itens deste modelo e me responsabilizo por esta revisão.</span>
      </label>
    </div>
  );
}

/** Pede o nome de quem revisou e carimba o modelo. O servidor decide quem pode. */
export function ReviewModal({ template, defaultReviewer, onClose }: { template: AnamnesisTemplate; defaultReviewer: string; onClose: () => void }) {
  const toast = useToast();
  const [reviewer, setReviewer] = useState(""); // nunca pré-preenchido: quem revisa digita ou escolhe "Usar meu nome"
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const ok = reviewer.trim().length >= 2 && checked;
  const save = async () => {
    if (!ok || saving) return;
    setSaving(true); setError(null);
    try { await api.anamnesis.approveTemplate(template.id, reviewer.trim()); toast("Modelo marcado como revisado."); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível marcar como revisado."); setSaving(false); }
  };
  return (
    <Modal open onClose={onClose} title="Marcar modelo como revisado" subtitle={template.name}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={saving} disabled={!ok} onClick={() => void save()}>Marcar como revisado</Button></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); }}>
        <p className="text-sm">Confirme que um dentista da clínica leu as perguntas deste modelo e concorda com elas. Se o modelo mudar depois, ele volta a ficar como não revisado.</p>
        <ErrorNote message={error} />
        <ReviewFields myName={defaultReviewer} reviewer={reviewer} onReviewer={setReviewer} checked={checked} onChecked={setChecked} />
      </form>
    </Modal>
  );
}

/** Mostra o que muda antes de atualizar um modelo antigo para o padrão novo. Perguntas personalizadas ficam. */
export function UpdateModal({ template, onClose }: { template: AnamnesisTemplate; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const m = migrateTemplateQuestions(template.questions, ANAMNESE_PADRAO_V2.questions.map((q) => ({ ...q, id: uid() })));
  const apply = async () => {
    setSaving(true); setError(null);
    try { await api.anamnesis.saveTemplate({ id: template.id, name: template.name, questions: m.questions }); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível atualizar."); setSaving(false); }
  };
  return (
    <Modal open wide onClose={onClose} title="Atualizar para o modelo novo" subtitle={template.name}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={saving} onClick={() => void apply()}>Atualizar modelo</Button></>}>
      <div className="space-y-4 text-sm">
        <p>O modelo novo tem seções, textos de apoio e perguntas por tipo de atendimento. Veja o que vai acontecer com o seu modelo. As fichas já preenchidas não mudam.</p>
        <ErrorNote message={error} />
        <dl className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-md bg-surface-300 px-2 py-2"><dd className="text-lg font-semibold">{m.added.length}</dd><dt className="text-xs text-ink-muted">perguntas novas</dt></div>
          <div className="rounded-md bg-surface-300 px-2 py-2"><dd className="text-lg font-semibold">{m.kept.length}</dd><dt className="text-xs text-ink-muted">suas perguntas mantidas</dt></div>
          <div className="rounded-md bg-surface-300 px-2 py-2"><dd className="text-lg font-semibold">{m.custom.length}</dd><dt className="text-xs text-ink-muted">personalizadas mantidas</dt></div>
        </dl>
        {m.custom.length > 0 && (
          <div>
            <p className="font-semibold">Suas perguntas personalizadas (ficam no fim, em Saúde geral)</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">{m.custom.map((q) => <li key={q.id} className="break-words">{q.text}</li>)}</ul>
          </div>
        )}
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Ver as {m.added.length} perguntas que serão adicionadas</summary>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">{m.added.map((q) => <li key={q.id} className="break-words">{q.text}</li>)}</ul>
        </details>
        <p className="text-ink-muted">Depois de atualizar, o modelo aparece como &quot;não revisado&quot; até um dentista conferir.</p>
      </div>
    </Modal>
  );
}
