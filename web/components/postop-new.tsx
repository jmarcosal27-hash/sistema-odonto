"use client";

import { useMemo, useRef, useState } from "react";
import { CalendarPlus, Search } from "lucide-react";
import { api, isReadOnly } from "@/lib/store";
import { dateBR, todayISO } from "@/lib/format";
import { POSOP_TARGET } from "@/lib/content/posop-modelos";
import { addDays, isValidTooth, describeTarget, editBlockText, instantiateFromTemplate, removeBlock, returnSummary, validateForDelivery, type PostopTarget } from "@/lib/postop";
import { isReviewed } from "@/lib/review";
import { MAX_MEDICATION, MAX_NOTE, MAX_PROCEDURE_LABEL } from "@/lib/postop-checks";
import type { Db, PostopRecord, PostopTemplate } from "@/lib/types";
import { Badge, Button, ErrorNote, Field, Input, Modal, Segmented, Textarea, Toggle } from "./ui";
import { useToast } from "./toast";
import { ask } from "./confirm";
import { MedicationBox, PostopBlocks, isUnreviewed } from "./postop-doc";
import { ToothPicker } from "./postop-teeth";
import { TOUCH } from "./touch";

type Step = "modelo" | "onde" | "receita" | "retorno" | "previa";
const STEPS: { id: Step; label: string }[] = [
  { id: "modelo", label: "Modelo" }, { id: "onde", label: "Onde" }, { id: "receita", label: "Medicação" }, { id: "retorno", label: "Retorno" }, { id: "previa", label: "Prévia" },
];
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const GENERIC = new Set(["dente", "dentes", "direta", "direto", "indireta", "simples", "tratamento", "procedimento", "sessao"]);
/** "… dente 11" no nome do último atendimento: dente FDI válido ou undefined. */
const toothFromName = (s: string) => { const m = /dente\s+(\d{2})/i.exec(s); return m && isValidTooth(+m[1]) ? +m[1] : undefined; };
const targetOf = (t: PostopTemplate | null): PostopTarget | "custom" => (t?.key ? (POSOP_TARGET[t.key] ?? "none") : "custom");

/** Nova orientação em passos curtos; também abre um rascunho existente direto na prévia. */
export function PostopWizard({ db, patientId, draft, onClose, onDelivered, onManageModels }: {
  db: Db; patientId: string; draft?: PostopRecord; onClose: () => void; onDelivered: (id: string) => void; onManageModels: () => void;
}) {
  const toast = useToast();
  const readOnly = isReadOnly(db);
  const patient = db.patients.find((p) => p.id === patientId);
  const [step, setStep] = useState<Step>(draft ? "previa" : "modelo");
  const [template, setTemplate] = useState<PostopTemplate | null>(() => (draft?.templateId ? db.postopTemplates.find((t) => t.id === draft.templateId) ?? null : null));
  const [customTarget, setCustomTarget] = useState<PostopTarget>(draft ? (draft.teeth.length ? "tooth" : draft.arches.length ? "arch" : "none") : "none");
  const [teeth, setTeeth] = useState<number[]>(draft?.teeth ?? []);
  const [arches, setArches] = useState<("superior" | "inferior")[]>(draft?.arches ?? []);
  const [label, setLabel] = useState(draft?.procedureLabel ?? "");
  const [med, setMed] = useState(draft?.medication ?? "");
  const [returnOn, setReturnOn] = useState(draft?.returnOn ?? "");
  const [returnTime, setReturnTime] = useState(draft?.returnTime ?? "");
  const [note, setNote] = useState(draft?.note ?? "");
  const [schedule, setSchedule] = useState(false);
  const [scheduledKey, setScheduledKey] = useState("");
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [rec, setRec] = useState<PostopRecord | null>(draft ?? null);
  const [savedId, setSavedId] = useState<string | undefined>(draft?.id);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [gate, setGate] = useState(false); // confirmação de entrega de modelo não revisado
  const lock = useRef(false); // trava síncrona: dois cliques no mesmo instante não criam dois documentos

  const kind = targetOf(template);
  const target: PostopTarget = kind === "custom" ? customTarget : kind;
  const first: Step = draft ? "receita" : "modelo";
  const idx = STEPS.findIndex((s) => s.id === step);

  const full: PostopRecord | null = rec && {
    ...rec, procedureLabel: label.trim() || rec.procedureLabel, teeth: target === "tooth" ? teeth : [], arches: target === "arch" ? arches : [],
    medication: med.trim() || undefined, returnOn: returnOn || undefined, returnTime: returnOn ? returnTime || undefined : undefined, note: note.trim() || undefined,
  };

  const lastTreatment = useMemo(() => db.treatments.filter((t) => t.patientId === patientId).sort((a, b) => b.performedAt.localeCompare(a.performedAt))[0], [db.treatments, patientId]);
  const suggestion = useMemo(() => {
    if (!lastTreatment) return undefined;
    const words = norm(lastTreatment.procedureName).split(/[^a-z0-9]+/).filter((w) => w.length > 4 && !GENERIC.has(w));
    return db.postopTemplates.find((t) => words.some((w) => norm(t.name).includes(w)));
  }, [lastTreatment, db.postopTemplates]);

  const templates = useMemo(() => {
    const n = norm(q.trim());
    return db.postopTemplates.filter((t) => !n || norm(t.name).includes(n) || norm(t.area).includes(n));
  }, [db.postopTemplates, q]);
  const areas = useMemo(() => {
    const m = new Map<string, PostopTemplate[]>();
    for (const t of templates) { const a = t.area.trim() || "Outros"; m.set(a, [...(m.get(a) ?? []), t]); }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b, "pt-BR"));
  }, [templates]);

  const someReviewed = db.postopTemplates.some((t) => isReviewed(t));
  const anyUnreviewed = db.postopTemplates.some((t) => !isReviewed(t));
  const allUnreviewed = anyUnreviewed && !someReviewed;

  const pick = (t: PostopTemplate) => {
    if (template?.id !== t.id) { setRec(null); const pre = lastTreatment ? toothFromName(lastTreatment.procedureName) : undefined; setTeeth(pre && suggestion?.id === t.id && t.key && POSOP_TARGET[t.key] === "tooth" ? [pre] : []); setArches([]); setLabel(t.name); }
    setTemplate(t); setErrors([]); setStep("onde");
  };

  const pullRx = () => {
    const rx = db.prescriptions.filter((r) => r.patientId === patientId).sort((a, b) => b.issuedOn.localeCompare(a.issuedOn) || b.createdAt.localeCompare(a.createdAt))[0];
    if (!rx) return toast("Este paciente ainda não tem receita.", "error");
    const lines = rx.items.map((i) => [i.name, i.quantity !== undefined ? `${i.quantity}${i.unit ? ` ${i.unit}` : ""}` : i.unit].filter(Boolean).join(", ") + (i.posology ? `: ${i.posology}` : ""));
    setMed(lines.join("\n").slice(0, MAX_MEDICATION));
    toast(`Texto puxado da receita de ${dateBR(rx.issuedOn)}. Revise e corrija se precisar.`);
  };

  const needTarget = () => {
    if (target === "tooth" && !teeth.length) return "Selecione ao menos um dente.";
    if (target === "arch" && !arches.length) return "Selecione a arcada superior, a inferior ou ambas.";
    if (!label.trim()) return "Informe o procedimento.";
    return "";
  };

  const next = () => {
    setErrors([]);
    if (step === "onde") { const e = needTarget(); if (e) return setErrors([e]); }
    if (step === "retorno") {
      if (returnOn && !/^\d{4}-\d{2}-\d{2}$/.test(returnOn)) return setErrors(["Data do retorno inválida."]);
      if (!returnOn && returnTime) return setErrors(["Informe a data do retorno ou remova o horário."]);
      if (schedule && (!returnOn || !returnTime)) return setErrors(["Para marcar na agenda, informe a data e o horário."]);
      if (!rec) {
        try {
          setRec(instantiateFromTemplate(template!, { patientId, issuedOn: todayISO(), procedureLabel: label.trim(), teeth, arches, professionalName: db.profile.professionalName?.trim() || undefined }, target));
        } catch (e) { return setErrors([e instanceof Error ? e.message : "Não deu para montar o documento."]); }
      }
    }
    setStep(STEPS[idx + 1].id);
  };

  const back = () => { setErrors([]); if (step !== first) setStep(STEPS[idx - 1].id); };

  const onEdit = (id: string, text: string) => {
    try { setRec((r) => (r ? editBlockText(r, id, text) : r)); return null; } catch (e) { return e instanceof Error ? e.message : "Texto inválido."; }
  };
  const onRemove = (id: string) => {
    if (!rec) return;
    const { record, undo } = removeBlock(rec, id);
    setRec(record);
    toast("Orientação removida deste documento.", "ok", { ms: 8000, action: { label: "Desfazer", onClick: () => setRec((cur) => (cur ? undo(cur) : cur)) } });
  };

  const ensureSchedule = async (): Promise<boolean> => {
    if (!schedule) return true;
    if (!returnOn || !returnTime) { setScheduleError("Para marcar na agenda, informe a data e o horário do retorno."); return false; }
    const key = `${returnOn} ${returnTime}`;
    if (scheduledKey === key) return true;
    try {
      await api.appointments.save({ patientId, kind: "return", date: returnOn, time: returnTime, durationMinutes: 30, status: "to_confirm", label: `Retorno · ${label.trim()}`.slice(0, 30) });
      setScheduledKey(key); setScheduleError(null);
      toast(`Retorno marcado na agenda: ${returnSummary(returnOn, returnTime)}.`);
      return true;
    } catch (e) { setScheduleError(e instanceof Error ? e.message.replace(/\s*Marque "Forçar encaixe".*$/, "") : "Não deu para marcar na agenda."); return false; }
  };

  // Ordem de propósito: SALVA o documento primeiro e só depois cria o agendamento de retorno. Se o salvamento falhar, nada foi agendado;
  // se o agendamento falhar, o rascunho já está salvo, o erro aparece na prévia e a pessoa escolhe "Salvar sem agendar" ou outro horário
  // (o horário já agendado fica lembrado em scheduledKey, então tentar de novo não duplica).
  const persist = async (): Promise<string | null> => {
    if (!full) return null;
    const id = await api.postop.saveRecord({ ...full, id: savedId });
    setSavedId(id);
    if (!(await ensureSchedule())) return null;
    return id;
  };

  const saveDraft = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true); setErrors([]);
    try { const id = await persist(); if (id) { toast("Rascunho salvo."); onClose(); } }
    catch (e) { setErrors([e instanceof Error ? e.message : "Não deu para salvar."]); }
    finally { lock.current = false; setBusy(false); }
  };

  const doDeliver = async () => {
    if (!full || lock.current) return;
    lock.current = true;
    setBusy(true); setErrors([]);
    try {
      const id = await persist();
      if (!id) return;
      await api.postop.deliverRecord(id);
      toast("Orientação entregue.");
      onDelivered(id);
    } catch (e) { setErrors([e instanceof Error ? e.message : "Não deu para entregar."]); }
    finally { lock.current = false; setBusy(false); }
  };

  const deliver = async () => {
    if (!full || lock.current) return;
    const errs = validateForDelivery(full, target);
    if (errs.length) return setErrors(errs);
    // Modelo não revisado: a confirmação própria avisa da marca de rascunho e oferece revisar antes.
    if (isUnreviewed(db, full)) { setGate(true); return; }
    if (!(await ask({ title: "Entregar ao paciente?", body: "Depois de entregue o documento não pode mais ser alterado. Para corrigir, crie uma nova orientação.", confirmLabel: "Entregar" }))) return;
    await doDeliver();
  };

  const footer = (
    <div className="flex w-full flex-col gap-2">
      {errors.length > 0 && <div className="space-y-1">{errors.map((e) => <ErrorNote key={e} message={e} />)}</div>}
      <div className="flex w-full items-center justify-between gap-3">
      <div>{step !== first && <Button variant="secondary" onClick={back} disabled={busy}>Voltar</Button>}</div>
      <div className="flex flex-wrap justify-end gap-2">
        {step === "previa" ? (<>
          <Button variant="secondary" onClick={() => void saveDraft()} loading={busy} disabled={readOnly}>Salvar rascunho</Button>
          <Button onClick={() => void deliver()} loading={busy} disabled={readOnly}>Entregar ao paciente</Button>
        </>) : step !== "modelo" && <Button onClick={next}>{step === "retorno" ? "Ver prévia" : "Continuar"}</Button>}
      </div>
      </div>
    </div>
  );

  return (
    <Modal open onClose={onClose} wide title={draft ? "Orientação (rascunho)" : "Nova orientação"} subtitle={`${patient?.fullName ?? ""} · passo ${idx + 1} de ${STEPS.length}: ${STEPS[idx].label}`} footer={footer}>
      <ol aria-label="Passos" className="mb-4 flex gap-1">
        {STEPS.map((s, i) => <li key={s.id} aria-current={s.id === step ? "step" : undefined} className={`h-1.5 flex-1 rounded-pill ${i <= idx ? "bg-brand" : "bg-border"}`}><span className="sr-only">{s.label}</span></li>)}
      </ol>

      {step === "modelo" && (
        <div className="space-y-4">
          {!db.postopTemplates.length ? (
            <div className="space-y-3 rounded-md border border-border p-4">
              <p className="text-sm">A clínica ainda não tem modelos de orientação. Instale os modelos padrão e depois revise cada um.</p>
              <Button disabled={readOnly} onClick={() => void api.postop.seedHouseModels().then((n) => toast(`${n} modelos instalados.`), (e) => toast(e.message, "error"))}>Instalar modelos padrão</Button>
            </div>
          ) : (<>
            <Field label="Buscar modelo">{(id) => <div className="relative"><Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" /><Input id={id} className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ex.: siso, implante, clareamento" /></div>}</Field>
            {suggestion && !q && (
              <p className="text-sm">Último atendimento: <span className="font-semibold">{lastTreatment!.procedureName}</span>. <button type="button" onClick={() => pick(suggestion)} className="inline-flex min-h-11 items-center font-semibold text-brand underline">Usar o modelo “{suggestion.name}”</button></p>
            )}
            {anyUnreviewed && <p role="note" className="rounded-md bg-warning-soft px-3 py-2 text-sm"><strong>{allUnreviewed ? "Os modelos ainda não foram revisados." : "Alguns modelos ainda não foram revisados."}</strong> Um dentista da clínica precisa conferir o texto. O PDF de um modelo não revisado sai com a marca de rascunho.</p>}
            {!areas.length && <p className="text-sm text-ink-muted">Nenhum modelo com esse nome.</p>}
            {areas.map(([area, list]) => (
              <section key={area}>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{area}</h3>
                <ul className="mt-1 space-y-2">
                  {list.map((t) => (
                    <li key={t.id}>
                      <button type="button" onClick={() => pick(t)} className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 rounded-md border border-border-strong bg-surface-100 px-3 py-2 text-left text-sm font-semibold hover:bg-surface-300">
                        <span>{t.name}</span>{!isReviewed(t) && someReviewed && <span className="text-xs font-semibold text-warning">Não revisado</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>)}
          <button type="button" onClick={onManageModels} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand">Ver e editar modelos</button>
        </div>
      )}

      {step === "onde" && template && (
        <div className="space-y-4">
          <p className="text-sm"><span className="font-semibold">Modelo:</span> {template.name} {isReviewed(template) ? null : <Badge tone="warning">Modelo não revisado</Badge>}</p>
          <Field label="Procedimento (aparece no documento)">{(id) => <Input id={id} value={label} maxLength={MAX_PROCEDURE_LABEL} onChange={(e) => setLabel(e.target.value)} />}</Field>
          {kind === "custom" && <Segmented label="Onde foi o procedimento" value={customTarget} onChange={setCustomTarget} options={[{ value: "none", label: "Não se aplica" }, { value: "tooth", label: "Dente" }, { value: "arch", label: "Arcada" }]} />}
          {target === "tooth" && <ToothPicker value={teeth} onChange={(v) => { setTeeth(v); setErrors([]); }} />}
          {target === "arch" && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold">Arcada</legend>
              {(["superior", "inferior"] as const).map((a) => (
                <label key={a} className="flex min-h-11 items-center gap-3 rounded-md border border-border-strong bg-surface-100 px-3 text-sm font-semibold">
                  <input type="checkbox" className="size-5 accent-[var(--brand)]" checked={arches.includes(a)} onChange={(e) => setArches(e.target.checked ? [...arches, a] : arches.filter((x) => x !== a))} />Arcada {a}
                </label>
              ))}
            </fieldset>
          )}
          {target === "none" && <p className="text-sm text-ink-muted">Este modelo não precisa de dente nem de arcada.</p>}
        </div>
      )}

      {step === "receita" && (
        <div className="space-y-3">
          <Field label="Medicação prescrita (opcional)" hint="Escreva exatamente como prescreveu. O sistema nunca sugere remédio nem dose.">
            {(id, d) => <Textarea id={id} aria-describedby={d} className="min-h-32" value={med} maxLength={MAX_MEDICATION} onChange={(e) => setMed(e.target.value)} />}
          </Field>
          <Button variant="secondary" onClick={() => (!med.trim() ? pullRx() : void ask({ title: "Substituir o texto?", body: "O que está escrito será trocado pelo texto da última receita.", confirmLabel: "Substituir" }).then((ok) => ok && pullRx()))}>Puxar da última receita</Button>
        </div>
      )}

      {step === "retorno" && (
        <div className="space-y-4">
          <div>
            <p className="text-sm font-semibold">Retorno (opcional)</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {[7, 15, 30].map((n) => <Button key={n} variant="secondary" onClick={() => setReturnOn(addDays(todayISO(), n))}>{n} dias</Button>)}
              {returnOn && <Button variant="ghost" onClick={() => { setReturnOn(""); setReturnTime(""); setSchedule(false); }}>Sem retorno</Button>}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Data do retorno">{(id) => <Input id={id} type="date" value={returnOn} min={todayISO()} onChange={(e) => setReturnOn(e.target.value)} />}</Field>
            <Field label="Horário">{(id) => <Input id={id} type="time" value={returnTime} onChange={(e) => setReturnTime(e.target.value)} />}</Field>
          </div>
          {returnOn && <p className="text-sm font-semibold">{returnSummary(returnOn, returnTime)}</p>}
          <Toggle checked={schedule} onChange={(v) => { setSchedule(v); setScheduleError(null); }} label="Marcar retorno na agenda" hint="Cria um retorno na agenda ao salvar. Se o horário não puder ser usado, você escolhe salvar sem agendar." />
          {scheduleError && <p role="alert" className="rounded-md border border-danger bg-danger-soft p-3 text-sm font-semibold"><CalendarPlus aria-hidden className="mr-1 inline size-4" />{scheduleError}</p>}
          <Field label="Observação (opcional)">{(id) => <Textarea id={id} value={note} maxLength={MAX_NOTE} onChange={(e) => setNote(e.target.value)} />}</Field>
        </div>
      )}

      {step === "previa" && full && (
        <div className="space-y-4">
          <div className="rounded-md border border-border bg-surface-100 p-3 text-sm">
            <p className="font-semibold">{full.procedureLabel}</p>
            {describeTarget(full.teeth, full.arches) && <p>{describeTarget(full.teeth, full.arches)}</p>}
            <p className="text-ink-muted">{dateBR(full.issuedOn)}</p>
            {isUnreviewed(db, full) && (
              <div className="mt-2 space-y-1">
                <p><Badge tone="warning">Modelo não revisado</Badge> <span className="text-xs">A impressão leva a marca “RASCUNHO · modelo não revisado”.</span></p>
                {template && <Button size="sm" variant="secondary" className={TOUCH} onClick={onManageModels}>Revisar o modelo agora</Button>}
              </div>
            )}
          </div>
          {full.intro.trim() && <p className="whitespace-pre-wrap break-words text-sm">{full.intro}</p>}
          <PostopBlocks blocks={full.blocks} onEdit={onEdit} onRemove={onRemove} disabled={busy} />
          {full.medication && <MedicationBox text={full.medication} />}
          {full.returnOn && <p className="rounded-md border-2 border-brand p-3 text-sm font-bold">Retorno: {returnSummary(full.returnOn, full.returnTime)}</p>}
          {schedule && <p className="text-sm">{scheduledKey ? "Retorno já marcado na agenda." : "O retorno será marcado na agenda ao salvar."}</p>}
          {full.note && <p className="whitespace-pre-wrap break-words text-sm"><span className="font-semibold">Observação:</span> {full.note}</p>}
          {scheduleError && (
            <div role="alert" className="space-y-2 rounded-md border border-danger bg-danger-soft p-3 text-sm">
              <p className="font-semibold">Não foi possível marcar na agenda: {scheduleError}</p>
              <Button size="sm" variant="secondary" className={TOUCH} onClick={() => { setSchedule(false); setScheduleError(null); }}>Salvar sem agendar</Button>
              <p className="text-xs">Depois toque em salvar de novo. Ou volte e escolha outro horário.</p>
            </div>
          )}
        </div>
      )}

      {gate && (
        <Modal open onClose={() => setGate(false)} title="Entregar ao paciente?"
          footer={<div className="flex w-full flex-wrap items-center justify-end gap-2">
            <Button variant="ghost" className="mr-auto" onClick={() => setGate(false)}>Cancelar</Button>
            <Button variant="secondary" onClick={() => { setGate(false); onManageModels(); }}>Revisar o modelo agora</Button>
            <Button onClick={() => { setGate(false); void doDeliver(); }}>Entregar mesmo assim</Button>
          </div>}>
          <div className="space-y-2 text-[15px] leading-6">
            <p>Este modelo ainda não foi revisado: o PDF sairá com a marca de rascunho. Entregar mesmo assim?</p>
            <p className="text-sm text-ink-muted">Depois de entregue o documento não pode mais ser alterado. Para corrigir, crie uma nova orientação.</p>
          </div>
        </Modal>
      )}
    </Modal>
  );
}
