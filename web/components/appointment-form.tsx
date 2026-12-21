"use client";

import { useId, useMemo, useRef, useState } from "react";
import { ArrowLeft, Banknote, CalendarDays, Check, Clock, Plus, Stethoscope, Timer, Trash2, TriangleAlert, UserRound, X, type LucideIcon } from "lucide-react";
import type { Appointment, AppointmentKind, AppointmentProcedure, AppointmentStatus } from "@/lib/types";
import { MANUAL_COLORS } from "@/lib/appointment-extras";
import { MAX_LABEL, MAX_PROCEDURES, MAX_REPEAT, STATUS_HINT, STATUS_LABEL, STATUS_ORDER, closedDayMessage, findConflict, outsideWorkingHours, nextFreeSlot, procedureTotals, repeatDates } from "@/lib/agenda";
import { allProcedures, api, useDb } from "@/lib/store";
import { dateBR, money, parseMoney, todayISO, plural } from "@/lib/format";
import { Modal, Button, Field, Input, Segmented, Select, Textarea, ErrorNote, cx } from "./ui";
import { StatusCheck } from "./agenda-status";
import { PatientPicker } from "./patient-picker";
import { PatientForm } from "./patient-form";
import { useToast } from "./toast";
import { ask } from "./confirm";
import { useAppointmentActions } from "./appointment-actions";

const DURATIONS = [15, 30, 45, 60, 90];
const FLOW: AppointmentStatus[] = ["to_confirm", "confirmed", "waiting", "in_service", "done"];
type Tab = "dados" | "sit" | "mais";

/** Campo contornado com ícone à esquerda (o rótulo do <Field> continua sobre a borda). */
function Ico({ icon: I, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return <div className="relative"><I aria-hidden className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-ink-muted" />{children}</div>;
}

/** Divisor de seção: texto e linha fina ("Procedimento 1 ———"). */
function Divider({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return <div className="flex items-center gap-3"><span className="text-sm font-semibold">{children}</span><span aria-hidden className="h-px flex-1 bg-border" />{action}</div>;
}

/** Linha editável: valor e duração como texto, para não brigar com a digitação. */
interface Row { k: number; name: string; price: string; minutes: string; procedureId?: string }
let rowKey = 0;
const toRow = (p?: AppointmentProcedure): Row => ({
  k: ++rowKey, name: p?.name ?? "", price: p ? (p.priceCents / 100).toFixed(2).replace(".", ",") : "", minutes: String(p?.durationMinutes ?? 30), procedureId: p?.procedureId,
});

export function AppointmentForm({ open, onClose, preset, editing }: {
  open: boolean; onClose: () => void; preset?: Partial<Appointment>; editing?: Appointment;
}) {
  const db = useDb();
  const toast = useToast();
  const actions = useAppointmentActions();
  const [a, setA] = useState<Partial<Appointment>>(() => editing ?? {
    kind: "consultation", date: todayISO(), durationMinutes: 30, status: "to_confirm",
    ...Object.fromEntries(Object.entries(preset ?? {}).filter(([, v]) => v !== undefined)),
  });
  const [rows, setRows] = useState<Row[]>(() => (editing?.procedures ?? []).map(toRow));
  const [repeat, setRepeat] = useState(false);
  const [weekly, setWeekly] = useState(true);
  const [every, setEvery] = useState("14");
  const [times, setTimes] = useState("4");
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newPatient, setNewPatient] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("dados");
  const uid = useId();
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});

  const personal = a.kind === "personal";
  const tabs: { id: Tab; label: string }[] = [{ id: "dados", label: "Atendimento" }, { id: "sit", label: "Situação" }, { id: "mais", label: "Mais" }];
  const onTabKey = (e: React.KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === tab);
    const k = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null;
    if (k === null) return;
    e.preventDefault();
    const next = tabs[(k + tabs.length) % tabs.length].id;
    setTab(next); tabRefs.current[next]?.focus();
  };
  // Erro de validação leva à aba onde o campo está.
  const fail = (t: Tab, msg?: string) => { setTab(t); if (msg) setError(msg); };
  const procs = useMemo<AppointmentProcedure[]>(() => personal ? [] : rows.filter((r) => r.name.trim()).map((r) => ({
    name: r.name.trim(), priceCents: parseMoney(r.price) ?? 0, durationMinutes: Math.round(Number(r.minutes)) || 0, ...(r.procedureId ? { procedureId: r.procedureId } : {}),
  })), [rows, personal]);
  const totals = procedureTotals(procs);
  const duration = procs.length ? Math.min(600, Math.max(5, totals.minutes)) : a.durationMinutes ?? 30;
  const dates = repeat && !editing && a.date ? repeatDates(a.date, weekly ? 7 : Number(every) || 1, Number(times) || 2) : a.date ? [a.date] : [];

  const conflicts = useMemo(() => {
    if (!db || !a.time || a.status === "cancelled") return [];
    return dates.flatMap((date) => {
      const c = findConflict(db, { id: editing?.id, date, time: a.time, durationMinutes: duration, status: a.status ?? "to_confirm", professionalId: a.professionalId, roomId: a.roomId });
      if (c) return [{ date, text: c.text }];
      const shut = closedDayMessage(db.holidays, { date, time: a.time, status: a.status ?? "to_confirm" });
      if (shut) return [{ date, text: shut }];
      // Fora do expediente do profissional também pede encaixe consciente (mesma regra que o salvar aplica).
      const off = outsideWorkingHours(db.professionals.find((p) => p.id === a.professionalId), { date, time: a.time, durationMinutes: duration, status: a.status ?? "to_confirm" });
      return off ? [{ date, text: off }] : [];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, a.time, a.status, a.professionalId, a.roomId, a.date, duration, repeat, weekly, every, times, editing?.id]);

  // Próximo horário livre para o mesmo profissional (sugestão quando falta horário ou há conflito).
  const suggestion = useMemo(() => {
    if (!db || !a.date) return null;
    return nextFreeSlot(db, { date: a.date, durationMinutes: duration, professionalId: a.professionalId, roomId: a.roomId, id: editing?.id, after: a.time });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, a.date, a.time, a.professionalId, a.roomId, duration, editing?.id, a.kind]);

  if (!db) return null;
  const set = (p: Partial<Appointment>) => setA((x) => ({ ...x, ...p }));
  const setRow = (k: number, p: Partial<Row>) => setRows((r) => r.map((x) => (x.k === k ? { ...x, ...p } : x)));
  const missing = personal ? !a.title?.trim() : !a.patientId;
  const catalog = allProcedures(db);
  const professionals = db.professionals.filter((p) => p.active || p.id === a.professionalId);

  // Nome igual ao do catálogo: preenche o valor de tabela (editável) e liga o procedimento.
  const pickName = (k: number, name: string) => {
    const hit = catalog.find((p) => p.name.toLowerCase() === name.trim().toLowerCase());
    setRow(k, { name, procedureId: hit?.id, ...(hit && db.prices[hit.id] !== undefined ? { price: (db.prices[hit.id] / 100).toFixed(2).replace(".", ",") } : {}) });
  };

  const save = async () => {
    setTried(true); setError(null);
    if (missing || !a.date) return fail("dados");
    // Cancelar é só mudar a situação, com confirmação.
    if (a.status === "cancelled" && editing && editing.status !== "cancelled" && !(await actions.confirmCancel(a, a.patientId ? db.patients.find((p) => p.id === a.patientId)?.fullName : a.title))) return;
    if (!a.time && a.status !== "cancelled" && !(await ask({ title: "Sem horário definido", body: `Este compromisso ficará "a definir" e não aparece na grade da agenda até ter horário.${suggestion ? ` O próximo horário livre é ${suggestion}.` : ""}`, confirmLabel: "Salvar sem horário", cancelLabel: "Voltar e definir" }))) { setTab("dados"); return; }
    if (rows.some((r) => r.name.trim() && !(Number(r.minutes) >= 1))) return fail("dados", "Informe a duração de cada procedimento (em minutos).");
    if (repeat && !editing && (!(Number(times) >= 2) || Number(times) > MAX_REPEAT)) return fail("mais", `Repita de 2 a ${MAX_REPEAT} vezes.`);
    if (conflicts.length && !a.forced) return setError(`${dates.length > 1 ? `${dateBR(conflicts[0].date)}: ` : ""}${conflicts[0].text}${conflicts.length > 1 ? ` (e mais ${plural(conflicts.length - 1, "data", "datas")} da série)` : ""} Marque "Forçar encaixe" para marcar mesmo assim.`);
    const base = { ...(a as Appointment), patientId: personal ? undefined : a.patientId, professionalId: a.professionalId || undefined, roomId: a.roomId || undefined,
      procedures: procs.length ? procs : undefined, durationMinutes: duration, label: a.label?.trim() || undefined, forced: a.forced || undefined };
    let saved = 0;
    try {
      // Série nova: valida todas as datas e grava tudo ou nada (nunca sobra metade).
      if (dates.length > 1 && !editing) { const whole: Omit<Appointment, "id"> & { id?: string } = { ...(base as Appointment) }; delete whole.id; await api.appointments.saveSeries(whole, dates); saved = dates.length; }
      else for (const date of dates) { await api.appointments.save({ ...base, date }); saved++; }
      const waiting = db.waitlist.filter((w) => w.status === "waiting" || w.status === "contacted").length;
      if (a.status === "cancelled" && editing?.status !== "cancelled" && a.time && waiting)
        toast(`Horário liberado. ${plural(waiting, "paciente", "pacientes")} na lista de espera — veja em Agenda › Lista de espera.`);
      else toast(dates.length > 1 ? `${dates.length} compromissos marcados.` : editing ? "Compromisso atualizado." : "Compromisso marcado.");
      onClose();
    } catch (e) {
      setError((e instanceof Error ? e.message : "Não foi possível salvar.") + (saved ? ` Já foram marcados ${saved} de ${dates.length}.` : ""));
    }
  };

  return (
    <>
      <Modal open={open} onClose={onClose} wide title="Atendimento" subtitle={editing ? "Editar compromisso" : "Novo compromisso"}
        footer={<>{editing && actions.canDelete && <Button variant="danger" className="mr-auto" onClick={() => void actions.remove(editing).then((ok) => { if (ok) onClose(); })}><Trash2 aria-hidden className="size-4" />Excluir agendamento</Button>}<Button variant="ghost" onClick={onClose}>Fechar</Button><Button onClick={() => void save()}>{editing ? "Salvar" : dates.length > 1 ? `Marcar ${dates.length}` : "Marcar"}</Button></>}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <button type="button" onClick={onClose} className="-ml-2 inline-flex h-11 items-center gap-1.5 rounded-md px-2 text-sm font-semibold text-ink-muted hover:bg-surface-300 hover:text-ink"><ArrowLeft aria-hidden className="size-4" />Voltar</button>
          <ErrorNote message={error} />
          <div role="tablist" aria-label="Seções do compromisso" className="flex gap-1 border-b border-border" onKeyDown={onTabKey}>
            {tabs.map((t) => (
              <button key={t.id} id={`${uid}-tab-${t.id}`} ref={(el) => { tabRefs.current[t.id] = el; }} type="button" role="tab" aria-selected={tab === t.id} aria-controls={`${uid}-panel-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1} onClick={() => setTab(t.id)}
                className={cx("-mb-px min-h-11 flex-1 whitespace-nowrap border-b-2 px-2 text-sm sm:flex-none sm:px-4", tab === t.id ? "border-brand font-semibold text-ink" : "border-transparent text-ink-muted hover:text-ink")}>{t.label}</button>
            ))}
          </div>
          {tabs.map((t) => (
            <div key={t.id} id={`${uid}-panel-${t.id}`} role="tabpanel" aria-labelledby={`${uid}-tab-${t.id}`} hidden={tab !== t.id} className="min-h-[22rem] space-y-5">
              {t.id === "dados" && <>
          <Segmented label="Tipo" value={a.kind as AppointmentKind} onChange={(v) => set({ kind: v })}
            options={[{ value: "consultation", label: "Consulta" }, { value: "return", label: "Retorno" }, { value: "personal", label: "Pessoal" }]} />
            {personal
              ? <Field label="Descrição" error={tried && missing ? "Dê um nome ao compromisso." : undefined}>{(id, d) => <Input id={id} aria-describedby={d} className="px-4" value={a.title ?? ""} onChange={(e) => set({ title: e.target.value })} placeholder="Ex.: curso, reunião, banco" />}</Field>
              : <PatientPicker patients={db.patients} value={a.patientId} onChange={(v) => set({ patientId: v })} onCreate={setNewPatient} error={tried && missing ? "Escolha um paciente." : undefined} icon={<UserRound />} />}
            {db.professionals.length > 0 && (
              <Field label="Profissional">
                {(id) => (
                  <Ico icon={UserRound}><Select id={id} className="pl-10" value={a.professionalId ?? ""} onChange={(e) => set({ professionalId: e.target.value || undefined })}>
                    <option value="">Sem profissional</option>
                    {professionals.map((p) => <option key={p.id} value={p.id}>{p.name}{p.active ? "" : " (inativo)"}</option>)}
                  </Select></Ico>
                )}
              </Field>
            )}
            {db.rooms.length > 0 && (
              <Field label="Sala">
                {(id) => (
                  <Select id={id} value={a.roomId ?? ""} onChange={(e) => set({ roomId: e.target.value || undefined })}>
                    <option value="">Sem sala definida</option>
                    {db.rooms.filter((r) => r.active || r.id === a.roomId).map((r) => <option key={r.id} value={r.id}>{r.name}{r.active ? "" : " (inativa)"}</option>)}
                  </Select>
                )}
              </Field>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Data" error={tried && !a.date ? "Informe a data." : undefined}>{(id, d) => <Ico icon={CalendarDays}><Input id={id} aria-describedby={d} className="pl-10" type="date" value={a.date ?? ""} onChange={(e) => set({ date: e.target.value })} /></Ico>}</Field>
              <Field label="Horário" hint="Em branco = a definir">{(id, d) => <Ico icon={Clock}><Input id={id} aria-describedby={d} className="pl-10" type="time" step={300} value={a.time ?? ""} onChange={(e) => set({ time: e.target.value || undefined })} /></Ico>}</Field>
            </div>
            {!a.time && a.status !== "cancelled" && (
              <p role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md bg-warning-soft px-3 py-2 text-sm"><TriangleAlert aria-hidden className="size-4 shrink-0" /><span><strong className="font-semibold">Sem horário definido.</strong> O compromisso fica fora da grade da agenda.</span>
                {suggestion && <button type="button" onClick={() => set({ time: suggestion })} className="min-h-9 rounded-md px-2 font-semibold text-brand hover:underline">Usar {suggestion} (próximo livre)</button>}</p>
            )}
              </>}
              {t.id === "dados" && <>
{!personal && (
              <fieldset className="space-y-4">
                <legend className="sr-only">Procedimentos</legend>
                <datalist id="agenda-procedimentos">{catalog.map((p) => <option key={p.id} value={p.name} />)}</datalist>
                {rows.map((r, i) => (
                  <div key={r.k} className="space-y-3">
                    <Divider action={<button type="button" aria-label={`Remover procedimento ${i + 1}`} onClick={() => setRows((x) => x.filter((y) => y.k !== r.k))}
                      className="grid size-11 place-items-center rounded-md text-ink-muted hover:bg-surface-300"><X aria-hidden className="size-5" /></button>}>Procedimento {i + 1}</Divider>
                    <Field label="Nome do procedimento">{(id) => <Ico icon={Stethoscope}><Input id={id} className="pl-10" list="agenda-procedimentos" maxLength={120} value={r.name} onChange={(e) => pickName(r.k, e.target.value)} placeholder="Ex.: Limpeza" /></Ico>}</Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Duração (min)">{(id) => <Ico icon={Timer}><Input id={id} className="pl-10" inputMode="numeric" value={r.minutes} onChange={(e) => setRow(r.k, { minutes: e.target.value.replace(/\D/g, "").slice(0, 3) })} /></Ico>}</Field>
                      <Field label="Preço (R$)">{(id) => <Ico icon={Banknote}><Input id={id} className="pl-10" inputMode="decimal" value={r.price} onChange={(e) => setRow(r.k, { price: e.target.value })} placeholder="0,00" /></Ico>}</Field>
                    </div>
                  </div>
                ))}
                {rows.length < MAX_PROCEDURES && <button type="button" onClick={() => setRows((r) => [...r, toRow()])} className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-1 text-sm font-semibold text-brand hover:underline"><Plus aria-hidden className="size-4" />{rows.length ? "Adicionar mais procedimentos" : "Adicionar procedimento"}</button>}
                {procs.length > 0 && (
                  <dl className="ml-auto w-full max-w-64 space-y-1 text-sm" aria-live="polite">
                    <div className="flex justify-between"><dt className="text-ink-muted">Duração</dt><dd className="tabular-nums">{totals.minutes} min</dd></div>
                    <div className="flex justify-between"><dt className="text-ink-muted">Subtotal</dt><dd className="tabular-nums">{money(totals.cents)}</dd></div>
                    <div className="flex justify-between border-t border-border pt-1 font-semibold"><dt>Total</dt><dd className="tabular-nums">{money(totals.cents)}</dd></div>
                  </dl>
                )}
              </fieldset>
            )}
            {procs.length === 0 && (
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium text-ink-muted">Duração</span>
                <div className="flex flex-wrap items-center gap-2">
                  <Segmented size="sm" label="Duração" value={String(a.durationMinutes)} onChange={(v) => set({ durationMinutes: Number(v) })}
                    options={DURATIONS.map((m) => ({ value: String(m), label: m < 60 ? `${m} min` : m === 60 ? "1 h" : "1h30" }))} />
                  <Input aria-label="Outra duração em minutos" type="number" min={5} max={480} step={5} className="w-24" value={a.durationMinutes ?? ""} onChange={(e) => set({ durationMinutes: Number(e.target.value) || 30 })} />
                </div>
              </div>
            )}
            {procs.length > 0 && <p className="text-xs text-ink-muted">A duração do agendamento é a soma dos procedimentos: {duration} min.</p>}
  
              </>}
              {t.id === "sit" && (
                <div className="space-y-3">
                  <p className="text-sm" aria-live="polite"><span className="text-ink-muted">Situação atual: </span><span className="font-semibold">{STATUS_LABEL[a.status as AppointmentStatus]}</span><span className="text-ink-muted"> · {STATUS_HINT[a.status as AppointmentStatus]}</span></p>
                  <p className="text-xs text-ink-muted">Fluxo: {FLOW.map((s) => STATUS_LABEL[s]).join(" → ")}. Faltou e Cancelado encerram o horário.</p>
                  <div role="group" aria-label="Situação" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {STATUS_ORDER.map((s) => (
                      <button key={s} type="button" aria-pressed={a.status === s} onClick={() => set({ status: s })}
                        className={cx("flex min-h-11 items-center gap-2 rounded-md border px-3 text-left text-sm", a.status === s ? "border-brand bg-brand-soft font-semibold" : "border-border bg-surface-200 hover:bg-surface-300")}>
                        <StatusCheck status={s} className="size-4 shrink-0" /><span className="truncate">{STATUS_LABEL[s]}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {t.id === "mais" && <>
            <Field label="Etiqueta" hint="Opcional. Aparece no cartão da agenda.">{(id, d) => <Input id={id} aria-describedby={d} maxLength={MAX_LABEL} value={a.label ?? ""} onChange={(e) => set({ label: e.target.value || undefined })} placeholder="Ex.: primeira consulta" />}</Field>
            <fieldset>
              <legend className="mb-1 text-sm font-medium">Cor do cartão</legend>
              <div role="radiogroup" aria-label="Cor do cartão na agenda" className="flex flex-wrap gap-1">
                <button type="button" role="radio" aria-checked={!a.color} onClick={() => set({ color: undefined })} className={cx("min-h-10 rounded-md border-2 px-3 text-xs", !a.color ? "border-ink font-semibold" : "border-border")}>Padrão (pela situação)</button>
                {MANUAL_COLORS.map((c) => (
                  <button key={c.hex} type="button" role="radio" aria-checked={a.color === c.hex} aria-label={`Cor ${c.name}`} title={c.name} onClick={() => set({ color: c.hex })}
                    className={cx("grid size-10 place-items-center rounded-md border-2", a.color === c.hex ? "border-ink" : "border-transparent")}>
                    <span className="grid size-6 place-items-center rounded-full border border-border-strong text-ink" style={{ background: c.hex }}>{a.color === c.hex && <Check aria-hidden className="size-4" />}</span>
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-ink-muted">Muda só o fundo do cartão. A situação continua pelo ícone e a barra lateral continua sendo a do profissional.</p>
            </fieldset>
            {!personal && (
              <fieldset className="grid grid-cols-2 gap-3">
                <legend className="mb-1 text-sm font-medium">Sessão do tratamento (opcional)</legend>
                <Field label="Esta é a sessão" hint="Em branco = sem sessão.">{(id) => <Input id={id} inputMode="numeric" value={a.session?.number ?? ""} onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, "").slice(0, 2)); set({ session: n ? { number: n, total: Math.max(a.session?.total ?? n, 1), planItemId: a.session?.planItemId } : undefined }); }} />}</Field>
                <Field label="de um total de">{(id) => <Input id={id} inputMode="numeric" value={a.session?.total ?? ""} disabled={!a.session} onChange={(e) => { const t = Number(e.target.value.replace(/\D/g, "").slice(0, 2)); if (a.session) set({ session: { ...a.session, total: t || a.session.number } }); }} />}</Field>
                {a.session && a.session.number > a.session.total && <p role="alert" className="col-span-2 text-sm text-danger">A sessão {a.session.number} é maior que o total de {a.session.total}.</p>}
              </fieldset>
            )}
            <Field label="Observações">{(id) => <Textarea id={id} value={a.notes ?? ""} onChange={(e) => set({ notes: e.target.value || undefined })} />}</Field>
            {!editing && (
              <fieldset className="space-y-3">
                <label className="flex min-h-10 items-center gap-2 text-sm font-semibold"><input type="checkbox" className="size-5" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} />Repetir este agendamento</label>
                {repeat && (
                  <div className="grid grid-cols-2 gap-3 rounded-md border border-border p-3">
                    <Field label="Frequência">
                      {(id) => <Select id={id} value={weekly ? "w" : "n"} onChange={(e) => setWeekly(e.target.value === "w")}><option value="w">Toda semana</option><option value="n">A cada N dias</option></Select>}
                    </Field>
                    {!weekly ? <Field label="A cada quantos dias">{(id) => <Input id={id} type="number" min={1} max={365} value={every} onChange={(e) => setEvery(e.target.value)} />}</Field> : <span />}
                    <Field label="Quantidade total" hint={`Contando este, de 2 a ${MAX_REPEAT}.`} className="col-span-2">{(id, d) => <Input id={id} aria-describedby={d} type="number" min={2} max={MAX_REPEAT} value={times} onChange={(e) => setTimes(e.target.value)} />}</Field>
                    {dates.length > 1 && <p className="col-span-2 text-xs text-ink-muted">Datas: {dates.map(dateBR).join(", ")}.</p>}
                  </div>
                )}
              </fieldset>
            )}
              </>}
            </div>
          ))}
          {(conflicts.length > 0 || a.forced) && (
            <div role="status" className="space-y-2 rounded-md border-2 border-warning bg-warning-soft p-3 text-sm">
              {conflicts.length > 0 && <p className="flex items-start gap-2 font-semibold"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{dates.length > 1 && `${dateBR(conflicts[0].date)}: `}{conflicts[0].text}{conflicts.length > 1 && ` Mais ${plural(conflicts.length - 1, "data", "datas")} da série também ${conflicts.length - 1 === 1 ? "bate" : "batem"}.`}</p>}
              {conflicts.length > 0 && suggestion && suggestion !== a.time && <button type="button" onClick={() => set({ time: suggestion })} className="min-h-9 rounded-md px-1 font-semibold text-brand hover:underline">Usar {suggestion} (próximo livre{a.professionalId ? " deste profissional" : ""})</button>}
              <label className="flex min-h-10 items-center gap-2 font-medium"><input type="checkbox" className="size-5" checked={!!a.forced} onChange={(e) => set({ forced: e.target.checked })} />Forçar encaixe (marcar mesmo assim)</label>
            </div>
          )}
          <button type="submit" hidden />
        </form>
      </Modal>
      {newPatient !== null && <PatientForm open initial={{ fullName: newPatient }} onClose={() => setNewPatient(null)} onSaved={(id) => set({ patientId: id })} />}
    </>
  );
}
