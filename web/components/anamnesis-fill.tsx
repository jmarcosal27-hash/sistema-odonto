"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CircleAlert } from "lucide-react";
import { api } from "@/lib/store";
import { ANAMNESIS_CHOICES, choiceOf, hasUnanswered } from "@/lib/catalog";
import { filterByContext, groupBySection, progress, templateReviewState } from "@/lib/anamnesis-model";
import { dateBR, todayISO } from "@/lib/format";
import type { AnamnesisAnswer, AnamnesisChoice, AnamnesisContext, AnamnesisQuestion, AnamnesisRecord, AnamnesisTemplate, Patient } from "@/lib/types";
import { Button, Field, Input, Modal, Segmented, Select, Textarea } from "./ui";
import { useToast } from "./toast";
import { AnamnesisSummary, summaryKeysOf } from "./anamnesis-summary";

export type FormTarget = { kind: "new" } | { kind: "draft"; record: AnamnesisRecord } | { kind: "revision"; record: AnamnesisRecord };

const CONTEXTS: { value: AnamnesisContext; label: string }[] = [
  { value: "geral", label: "Clínica geral" }, { value: "cirurgia", label: "Cirurgia" }, { value: "hof", label: "HOF" }, { value: "orto", label: "Ortodontia" },
];

const motion = (): ScrollBehavior => (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

/** Identificação já conhecida do paciente (só em ficha nova; a pessoa pode corrigir). */
const prefillOf = (tpl: AnamnesisTemplate | undefined, patient: Pick<Patient, "fullName" | "birthDate" | "phone"> | undefined): Record<string, string> => {
  if (!tpl || !patient) return {};
  const out: Record<string, string> = {};
  for (const q of tpl.questions) {
    if (q.section !== "identificacao" || q.kind !== "text") continue;
    const t = q.text.toLowerCase();
    const v = t.includes("nome") ? patient.fullName : t.includes("nascimento") ? (patient.birthDate ? dateBR(patient.birthDate) : "") : t.includes("telefone") ? patient.phone ?? "" : "";
    if (v?.trim()) out[q.id] = v.trim();
  }
  return out;
};

const sectionKey = (s: string | null | undefined) => s ?? "outras";
/** Sim e "Não sei" pedem um detalhe; as outras respostas não. */
const wantsDetail = (c: AnamnesisChoice | undefined) => c === "yes" || c === "unknown";

/** Pergunta como aparece na ficha: o texto vem da cópia guardada na ficha; seção e ajuda vêm do modelo, se ele ainda existir. */
const toQuestions = (answers: AnamnesisAnswer[], tpl: AnamnesisTemplate | undefined): AnamnesisQuestion[] => {
  const byId = new Map((tpl?.questions ?? []).map((q) => [q.id, q]));
  return answers.map((a) => ({ id: a.questionId, text: a.text, kind: a.kind, alert: a.alert, section: byId.get(a.questionId)?.section, help: byId.get(a.questionId)?.help }));
};

const fromQuestions = (qs: AnamnesisQuestion[]): AnamnesisAnswer[] => qs.map((q) => ({ questionId: q.id, text: q.text, kind: q.kind, alert: q.alert || undefined }));

export function FillFormV2({ templates, initialTemplateId, patientId, patient, target, onClose }: { templates: AnamnesisTemplate[]; initialTemplateId?: string; patientId: string; patient?: Pick<Patient, "fullName" | "birthDate" | "phone">; target: FormTarget; onClose: () => void }) {
  const record = target.kind === "new" ? undefined : target.record;
  const prefix = useId();
  const toast = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const [barEl, setBarEl] = useState<HTMLDivElement | null>(null);
  const [barH, setBarH] = useState(112);
  const [templateId, setTemplateId] = useState(record?.templateId ?? initialTemplateId ?? templates.find((t) => t.questions.some((q) => q.section))?.id ?? templates[0]?.id ?? "");
  const [context, setContext] = useState<AnamnesisContext>("geral");
  const [date, setDate] = useState(target.kind === "draft" ? target.record.filledOn : todayISO());
  const [choice, setChoice] = useState<Record<string, AnamnesisChoice | undefined>>(() => Object.fromEntries((record?.answers ?? []).map((a) => [a.questionId, choiceOf(a)])));
  const [detail, setDetail] = useState<Record<string, string>>(() => record ? Object.fromEntries(record.answers.map((a) => [a.questionId, a.detail ?? ""])) : prefillOf(templates.find((t) => t.id === (initialTemplateId ?? templates.find((x) => x.questions.some((q) => q.section))?.id ?? templates[0]?.id)), patient));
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
  const goTo = (s: string | null) => document.getElementById(secId(s))?.scrollIntoView({ behavior: motion(), block: "start" });
  const pendingIds = base.filter((a) => a.kind === "yesno" && !choice[a.questionId]).map((a) => a.questionId);
  const pendingSet = new Set(tried ? pendingIds : []);
  const anyChoice = live.some((a) => !!choiceOf(a));
  const savingRef = useRef(false);

  // a barra fixa tem altura variável (seções, tela estreita): o recuo de rolagem acompanha o tamanho real
  useEffect(() => {
    const el = barEl;
    if (!el || typeof ResizeObserver === "undefined") return;
    setBarH(Math.ceil(el.getBoundingClientRect().height));
    const ro = new ResizeObserver(() => setBarH(Math.ceil(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [barEl]);

  const goToFirstPending = () => {
    const id = pendingIds[0];
    const box = id ? formRef.current?.querySelector<HTMLElement>(`[data-qid="${CSS.escape(id)}"]`) : null;
    if (!box) return;
    box.scrollIntoView({ behavior: motion(), block: "center" });
    box.querySelector<HTMLElement>("input")?.focus({ preventScroll: true });
  };

  const pick = (id: string) => { setTemplateId(id); setChoice({}); setDetail(record ? {} : prefillOf(templates.find((t) => t.id === id), patient)); };

  const save = async (complete: boolean) => {
    if (savingRef.current) return;
    setTried(true);
    if (!base.length) return;
    if (complete && incomplete) { requestAnimationFrame(goToFirstPending); return; }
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
    savingRef.current = true; setSaving(complete ? "complete" : "draft"); setError(null);
    try {
      await api.anamnesis.saveRecord({
        id: target.kind === "draft" ? target.record.id : undefined, patientId, templateId: record?.templateId ?? tpl?.id,
        templateName: record?.templateName ?? tpl?.name ?? "", answers, filledOn: date,
        revisionOf: target.kind === "revision" ? target.record.id : undefined, complete,
      });
      toast(complete ? "Ficha concluída." : "Rascunho salvo.");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível salvar.");
      setSaving(null);
    } finally { savingRef.current = false; }
  };

  const title = target.kind === "revision" ? "Revisar anamnese" : target.kind === "draft" ? "Continuar rascunho" : "Preencher anamnese";
  const unreviewed = tpl && templateReviewState(tpl) === "draft";
  return (
    <Modal open wide onClose={onClose} title={title}
      subtitle={target.kind === "revision" ? "A ficha original continua guardada. Esta será uma nova ficha, ligada a ela." : "Salve como rascunho para continuar depois. Ao concluir, a ficha não pode mais ser alterada."}
      footer={<div className="flex w-full flex-col gap-2">
        {(error || (tried && incomplete && pendingIds.length > 0)) && (
          <div role="alert" className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {error
              ? <span>{error}</span>
              : <span>Faltam {pendingIds.length} {pendingIds.length === 1 ? "resposta" : "respostas"}.{" "}
                  <button type="button" onClick={goToFirstPending} className="min-h-11 font-semibold underline underline-offset-2 sm:min-h-0">Ir para a primeira</button></span>}
          </div>
        )}
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          <Button variant="ghost" className="mr-auto px-2! text-sm! sm:px-5! sm:text-[15px]!" onClick={onClose}>Cancelar</Button>
          <Button variant="soft" className="px-3! text-sm! sm:px-5! sm:text-[15px]!" loading={saving === "draft"} disabled={saving === "complete"} onClick={() => void save(false)}>Salvar rascunho</Button>
          <Button className="px-3! text-sm! sm:px-5! sm:text-[15px]!" loading={saving === "complete"} disabled={saving === "draft"} onClick={() => void save(true)}>Concluir ficha</Button>
        </div>
      </div>}>
      {/* Enter num campo não salva nem fecha: só os botões do rodapé salvam */}
      <form ref={formRef} className="space-y-4" onSubmit={(e) => e.preventDefault()}>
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

        {anyChoice
          ? <AnamnesisSummary answers={live} summaryKeys={summaryKeys} />
          : Object.keys(summaryKeys).length > 0 && <p className="rounded-md border border-border bg-surface-100 px-3 py-2 text-sm text-ink-muted"><strong className="font-semibold text-ink">Para conferir:</strong> nada respondido ainda.</p>}

        {prog.total > 0 && (
          <div ref={setBarEl} className="sticky -top-4 z-10 -mx-5 -mt-4 space-y-2 border-b border-border bg-surface-200 px-5 pb-2 pt-7 shadow-[0_6px_6px_-6px_rgba(0,0,0,0.15)]">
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
            <section key={sectionKey(g.section)} id={secId(g.section)} aria-labelledby={hid} style={{ scrollMarginTop: barH + 8 }} className="space-y-3">
              <div className="flex items-baseline justify-between gap-3 border-b border-border pb-1">
                <h3 id={hid} className="text-base font-semibold">{g.label}</h3>
                <span className="whitespace-nowrap text-xs text-ink-muted">{b?.answered ?? 0} de {b?.total ?? 0} respondidas</span>
              </div>
              {g.questions.map((q) => (
                <QuestionField key={q.id} q={q} missing={pendingSet.has(q.id)} barH={barH} choice={choice[q.id]} detail={detail[q.id] ?? ""}
                  onChoice={(v) => setChoice((s) => ({ ...s, [q.id]: v }))} onDetail={(v) => setDetail((s) => ({ ...s, [q.id]: v }))} />
              ))}
            </section>
          );
        })}
        {!groups.length && <p className="text-sm text-ink-muted">Este modelo não tem perguntas para este tipo de atendimento.</p>}
      </form>
    </Modal>
  );
}

function QuestionField({ q, choice, detail, missing, barH, onChoice, onDetail }: { q: AnamnesisQuestion; missing?: boolean; barH: number; choice: AnamnesisChoice | undefined; detail: string; onChoice: (c: AnamnesisChoice) => void; onDetail: (t: string) => void }) {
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
    <fieldset data-qid={q.id} aria-describedby={helpId} aria-invalid={missing || undefined} style={{ scrollMarginTop: barH + 8 }}
      className={`space-y-2 rounded-md border p-3 ${missing ? "border-2 border-danger" : "border-border"}`}>
      <legend className="px-1 text-sm font-medium">{q.text}</legend>
      {help}
      {missing && <p className="flex items-center gap-1.5 text-sm font-semibold text-danger"><CircleAlert aria-hidden className="size-4 shrink-0" />Falta responder</p>}
      <div className="flex flex-wrap gap-x-4">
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

const isEmptyText = (a: AnamnesisAnswer) => a.kind === "text" && !a.detail?.trim();

/** Perguntas de texto sem resposta ficam recolhidas, só com a contagem. */
function EmptyTexts({ answers }: { answers: AnamnesisAnswer[] }) {
  if (!answers.length) return null;
  return (
    <details className="text-sm">
      <summary className="flex min-h-11 cursor-pointer items-center text-ink-muted">{answers.length} {answers.length === 1 ? "pergunta sem resposta" : "perguntas sem resposta"}</summary>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink-muted">{answers.map((a) => <li key={a.questionId} className="break-words">{a.text}</li>)}</ul>
    </details>
  );
}

/** Leitura da ficha. Com seções (modelo novo) agrupa por seção; ficha antiga segue em lista plana. */
export function RecordBody({ record, template }: { record: AnamnesisRecord; template?: AnamnesisTemplate }) {
  const qs = toQuestions(record.answers, template);
  const groups = groupBySection(qs);
  const sectioned = groups.some((g) => g.section);
  const empty = record.answers.filter(isEmptyText);
  if (!sectioned) return <div className="mt-2 space-y-2"><dl className="space-y-2">{record.answers.filter((a) => !isEmptyText(a)).map((a) => <AnswerLine key={a.questionId} a={a} />)}</dl><EmptyTexts answers={empty} /></div>;
  const byId = new Map(record.answers.map((a) => [a.questionId, a]));
  return (
    <div className="mt-2 space-y-4">
      {groups.map((g) => {
        const shown = g.questions.flatMap((q) => { const a = byId.get(q.id); return a && !isEmptyText(a) ? [a] : []; });
        if (!shown.length) return null;
        return (
          <section key={sectionKey(g.section)} aria-label={g.label}>
            <h4 className="border-b border-border pb-1 text-sm font-semibold">{g.label}</h4>
            <dl className="mt-2 space-y-2">{shown.map((a) => <AnswerLine key={a.questionId} a={a} />)}</dl>
          </section>
        );
      })}
      <EmptyTexts answers={empty} />
    </div>
  );
}
