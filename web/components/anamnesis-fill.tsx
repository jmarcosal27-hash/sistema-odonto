"use client";

import { useId, useMemo, useState } from "react";
import { api } from "@/lib/store";
import { ANAMNESIS_CHOICES, choiceOf, hasUnanswered } from "@/lib/catalog";
import { filterByContext, groupBySection, progress, templateReviewState } from "@/lib/anamnesis-model";
import { todayISO } from "@/lib/format";
import type { AnamnesisAnswer, AnamnesisChoice, AnamnesisContext, AnamnesisQuestion, AnamnesisRecord, AnamnesisTemplate } from "@/lib/types";
import { Button, ErrorNote, Field, Input, Modal, Segmented, Select, Textarea } from "./ui";
import { AnamnesisSummary, summaryKeysOf } from "./anamnesis-summary";

export type FormTarget = { kind: "new" } | { kind: "draft"; record: AnamnesisRecord } | { kind: "revision"; record: AnamnesisRecord };

const CONTEXTS: { value: AnamnesisContext; label: string }[] = [
  { value: "geral", label: "Clínica geral" }, { value: "cirurgia", label: "Cirurgia" }, { value: "hof", label: "HOF" }, { value: "orto", label: "Ortodontia" },
];

const sectionKey = (s: string | null | undefined) => s ?? "outras";
/** Sim e "Não sei" pedem um detalhe; as outras respostas não. */
const wantsDetail = (c: AnamnesisChoice | undefined) => c === "yes" || c === "unknown";

/** Pergunta como aparece na ficha: o texto vem da cópia guardada na ficha; seção e ajuda vêm do modelo, se ele ainda existir. */
const toQuestions = (answers: AnamnesisAnswer[], tpl: AnamnesisTemplate | undefined): AnamnesisQuestion[] => {
  const byId = new Map((tpl?.questions ?? []).map((q) => [q.id, q]));
  return answers.map((a) => ({ id: a.questionId, text: a.text, kind: a.kind, alert: a.alert, section: byId.get(a.questionId)?.section, help: byId.get(a.questionId)?.help }));
};

const fromQuestions = (qs: AnamnesisQuestion[]): AnamnesisAnswer[] => qs.map((q) => ({ questionId: q.id, text: q.text, kind: q.kind, alert: q.alert || undefined }));

export function FillFormV2({ templates, patientId, target, onClose }: { templates: AnamnesisTemplate[]; patientId: string; target: FormTarget; onClose: () => void }) {
  const record = target.kind === "new" ? undefined : target.record;
  const prefix = useId();
  const [templateId, setTemplateId] = useState(record?.templateId ?? templates.find((t) => t.questions.some((q) => q.section))?.id ?? templates[0]?.id ?? "");
  const [context, setContext] = useState<AnamnesisContext>("geral");
  const [date, setDate] = useState(target.kind === "draft" ? target.record.filledOn : todayISO());
  const [choice, setChoice] = useState<Record<string, AnamnesisChoice | undefined>>(() => Object.fromEntries((record?.answers ?? []).map((a) => [a.questionId, choiceOf(a)])));
  const [detail, setDetail] = useState<Record<string, string>>(() => Object.fromEntries((record?.answers ?? []).map((a) => [a.questionId, a.detail ?? ""])));
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<"draft" | "complete" | null>(null);
  const tpl = templates.find((t) => t.id === templateId);

  // rascunho e revisão usam a cópia das perguntas guardada na ficha; modelo (filtrado pelo contexto) só vale para ficha nova
  const questions = useMemo(
    () => (record ? toQuestions(record.answers, tpl) : tpl ? filterByContext(tpl.questions, [context]) : []),
    [record, tpl, context],
  );
  const base = useMemo(() => (record ? record.answers : fromQuestions(questions)), [record, questions]);
  const live: AnamnesisAnswer[] = base.map((a) => ({ ...a, answer: a.kind === "yesno" ? choice[a.questionId] : undefined, yes: undefined, detail: detail[a.questionId]?.trim() || undefined }));
  const incomplete = hasUnanswered(live);
  const groups = groupBySection(questions);
  const prog = progress(live, questions);
  const summaryKeys = useMemo(() => summaryKeysOf(tpl?.questions), [tpl]);
  const pct = prog.total ? Math.round((prog.answered / prog.total) * 100) : 0;
  const secId = (s: string | null) => `${prefix}-sec-${sectionKey(s)}`.replace(/:/g, "");
  const goTo = (s: string | null) => document.getElementById(secId(s))?.scrollIntoView({ behavior: "smooth", block: "start" });

  const pick = (id: string) => { setTemplateId(id); setChoice({}); setDetail({}); };

  const save = async (complete: boolean) => {
    setTried(true);
    if (!base.length || (complete && incomplete)) return;
    const answers: AnamnesisAnswer[] = base.map((a) => {
      const c = choice[a.questionId];
      const text = detail[a.questionId]?.trim();
      return {
        questionId: a.questionId, text: a.text, kind: a.kind, alert: a.alert,
        answer: a.kind === "yesno" ? c : undefined,
        yes: c === "yes" ? true : c === "no" ? false : undefined, // formato antigo, só para sim e não
        detail: text && (a.kind === "text" || wantsDetail(c)) ? text : undefined,
      };
    });
    setSaving(complete ? "complete" : "draft"); setError(null);
    try {
      await api.anamnesis.saveRecord({
        id: target.kind === "draft" ? target.record.id : undefined, patientId, templateId: record?.templateId ?? tpl?.id,
        templateName: record?.templateName ?? tpl?.name ?? "", answers, filledOn: date,
        revisionOf: target.kind === "revision" ? target.record.id : undefined, complete,
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar.");
      setSaving(null);
    }
  };

  const title = target.kind === "revision" ? "Revisar anamnese" : target.kind === "draft" ? "Continuar rascunho" : "Preencher anamnese";
  const unreviewed = tpl && templateReviewState(tpl) === "draft";
  return (
    <Modal open wide onClose={onClose} title={title}
      subtitle={target.kind === "revision" ? "A ficha original continua guardada. Esta será uma nova ficha, ligada a ela." : "Salve como rascunho para continuar depois. Ao concluir, a ficha não pode mais ser alterada."}
      footer={<div className="flex w-full flex-wrap items-center justify-end gap-2">
        <Button variant="ghost" className="mr-auto" onClick={onClose}>Cancelar</Button>
        <Button variant="soft" loading={saving === "draft"} disabled={saving === "complete"} onClick={() => void save(false)}>Salvar rascunho</Button>
        <Button loading={saving === "complete"} disabled={saving === "draft"} onClick={() => void save(true)}>Concluir ficha</Button>
      </div>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(false); }}>
        <ErrorNote message={error} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {!record ? (
            <Field label="Modelo">
              {(id) => <Select id={id} value={templateId} onChange={(e) => pick(e.target.value)}>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>}
            </Field>
          ) : <p className="self-end text-sm text-ink-muted">{record.templateName}</p>}
          <Field label="Data">{(id) => <Input id={id} type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />}</Field>
        </div>
        {!record && (
          <div className="space-y-1">
            <p className="text-sm font-medium">Tipo de atendimento</p>
            <Segmented label="Tipo de atendimento" value={context} onChange={setContext} options={CONTEXTS} />
            <p className="text-xs text-ink-muted">As perguntas se ajustam ao atendimento. As perguntas de base aparecem sempre.</p>
          </div>
        )}
        {unreviewed && <p role="note" className="rounded-md bg-warning-soft px-3 py-2 text-sm"><strong>Modelo não revisado.</strong> Um dentista da clínica ainda não conferiu estas perguntas. Dá para preencher normalmente.</p>}

        <AnamnesisSummary answers={live} summaryKeys={summaryKeys} />

        {tried && incomplete && <ErrorNote message="Para concluir, responda todas as perguntas de sim ou não. Dá para salvar como rascunho sem responder." />}

        {prog.total > 0 && (
          <div className="sticky top-0 z-10 -mx-5 space-y-2 border-b border-border bg-surface-200 px-5 pb-2 pt-3">
            <div className="flex items-center gap-3 text-sm">
              <span className="whitespace-nowrap font-medium" aria-live="polite">{prog.answered} de {prog.total} respondidas</span>
              <div role="progressbar" aria-label="Progresso da ficha" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2 flex-1 overflow-hidden rounded-pill bg-surface-300">
                <div className="h-full rounded-pill bg-brand transition-[width] duration-200" style={{ width: `${pct}%` }} />
              </div>
            </div>
            {groups.length > 1 && (
              <>
                <Select aria-label="Ir para a seção" className="sm:hidden" value="" onChange={(e) => { const g = groups.find((x) => sectionKey(x.section) === e.target.value); if (g) goTo(g.section); }}>
                  <option value="" disabled>Ir para a seção…</option>
                  {groups.map((g) => { const b = prog.bySection[sectionKey(g.section)]; return <option key={sectionKey(g.section)} value={sectionKey(g.section)}>{g.label} ({b?.answered ?? 0}/{b?.total ?? 0})</option>; })}
                </Select>
                <nav aria-label="Seções da ficha" className="hidden gap-1 overflow-x-auto sm:flex">
                  {groups.map((g) => { const b = prog.bySection[sectionKey(g.section)]; return (
                    <button key={sectionKey(g.section)} type="button" onClick={() => goTo(g.section)}
                      className="min-h-11 shrink-0 rounded-md bg-surface-300 px-3 text-sm font-medium hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-brand">
                      {g.label} <span className="text-ink-muted">{b?.answered ?? 0}/{b?.total ?? 0}</span>
                    </button>
                  ); })}
                </nav>
              </>
            )}
          </div>
        )}

        {groups.map((g) => {
          const b = prog.bySection[sectionKey(g.section)];
          const hid = `${secId(g.section)}-h`;
          return (
            <section key={sectionKey(g.section)} id={secId(g.section)} aria-labelledby={hid} className="scroll-mt-28 space-y-3">
              <div className="flex items-baseline justify-between gap-3 border-b border-border pb-1">
                <h3 id={hid} className="text-base font-semibold">{g.label}</h3>
                <span className="whitespace-nowrap text-xs text-ink-muted">{b?.answered ?? 0} de {b?.total ?? 0} respondidas</span>
              </div>
              {g.questions.map((q) => (
                <QuestionField key={q.id} q={q} choice={choice[q.id]} detail={detail[q.id] ?? ""}
                  onChoice={(v) => setChoice((s) => ({ ...s, [q.id]: v }))} onDetail={(v) => setDetail((s) => ({ ...s, [q.id]: v }))} />
              ))}
            </section>
          );
        })}
        {!groups.length && <p className="text-sm text-ink-muted">Este modelo não tem perguntas para este tipo de atendimento.</p>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function QuestionField({ q, choice, detail, onChoice, onDetail }: { q: AnamnesisQuestion; choice: AnamnesisChoice | undefined; detail: string; onChoice: (c: AnamnesisChoice) => void; onDetail: (t: string) => void }) {
  const id = useId();
  const helpId = q.help ? `${id}-help` : undefined;
  const help = q.help ? <p id={helpId} className="text-xs text-ink-muted">{q.help}</p> : null;
  if (q.kind === "text") {
    return (
      <div className="space-y-1.5">
        <label htmlFor={id} className="block text-sm font-medium">{q.text}</label>
        {help}
        {q.section === "identificacao"
          ? <Input id={id} maxLength={300} aria-describedby={helpId} value={detail} onChange={(e) => onDetail(e.target.value)} />
          : <Textarea id={id} rows={3} maxLength={2000} aria-describedby={helpId} value={detail} onChange={(e) => onDetail(e.target.value)} />}
      </div>
    );
  }
  return (
    <fieldset aria-describedby={helpId} className="space-y-2 rounded-md border border-border p-3">
      <legend className="px-1 text-sm font-medium">{q.text}</legend>
      {help}
      <div className="flex flex-wrap gap-x-4" role="radiogroup" aria-label={q.text}>
        {ANAMNESIS_CHOICES.map(({ value, label }) => (
          <label key={value} className="inline-flex min-h-11 items-center gap-2 text-sm">
            <input type="radio" name={`q-${id}`} checked={choice === value} onChange={() => onChoice(value)} className="size-5 accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" />{label}
          </label>
        ))}
      </div>
      {wantsDetail(choice) && <Input aria-label={`Detalhes: ${q.text}`} value={detail} maxLength={500} onChange={(e) => onDetail(e.target.value)} placeholder={choice === "yes" ? "Quais? Detalhes (opcional)" : "O que você lembra? (opcional)"} />}
    </fieldset>
  );
}

const choiceLabel = (c: AnamnesisChoice | undefined) => ANAMNESIS_CHOICES.find((x) => x.value === c)?.label ?? "Não respondida";

function AnswerLine({ a }: { a: AnamnesisAnswer }) {
  const c = choiceOf(a);
  return (
    <div>
      <dt className="text-xs text-ink-muted">{a.text}</dt>
      <dd className="whitespace-pre-wrap break-words">
        {a.kind === "yesno"
          ? <>{c === "yes" ? <strong className={a.alert ? "text-danger" : undefined}>Sim</strong> : choiceLabel(c)}{a.detail ? ` — ${a.detail}` : ""}</>
          : a.detail || "—"}
      </dd>
    </div>
  );
}

/** Leitura da ficha. Com seções (modelo novo) agrupa por seção; ficha antiga segue em lista plana. */
export function RecordBody({ record, template }: { record: AnamnesisRecord; template?: AnamnesisTemplate }) {
  const qs = toQuestions(record.answers, template);
  const groups = groupBySection(qs);
  const sectioned = groups.some((g) => g.section);
  if (!sectioned) return <dl className="mt-2 space-y-2">{record.answers.map((a) => <AnswerLine key={a.questionId} a={a} />)}</dl>;
  const byId = new Map(record.answers.map((a) => [a.questionId, a]));
  return (
    <div className="mt-2 space-y-4">
      {groups.map((g) => (
        <section key={sectionKey(g.section)} aria-label={g.label}>
          <h4 className="border-b border-border pb-1 text-sm font-semibold">{g.label}</h4>
          <dl className="mt-2 space-y-2">{g.questions.map((q) => { const a = byId.get(q.id); return a ? <AnswerLine key={q.id} a={a} /> : null; })}</dl>
        </section>
      ))}
    </div>
  );
}
