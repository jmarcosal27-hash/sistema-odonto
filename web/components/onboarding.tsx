"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Check, Trash2 } from "lucide-react";
import { Modal, Button, Field, Input, Select, Toggle, cx } from "./ui";
import { useToast } from "./toast";
import { ask } from "./confirm";
import { api, useDb } from "@/lib/store";
import { BASE_PROCEDURES, FREQUENT_PROCEDURE_NAMES } from "@/lib/catalog";
import { CONVENIOS_DF, INSURER_TYPE_LABEL, normName } from "@/lib/convenios-presets";
import { PROFESSIONAL_COLORS } from "@/lib/agenda";
import { logoFromFile } from "@/lib/files";
import { parseMoney, todayISO } from "@/lib/format";
import { STEPS, WEEKDAYS, percent, useOnboarding, validHours, type DayHours, type StepId } from "@/lib/onboarding";

type Nav = { next: () => void; skip: () => void; back?: () => void; last: boolean; finish: () => Promise<void> };

/** Assistente de primeiros passos: 6 passos, todos puláveis e retomáveis (o progresso fica salvo). */
export function Onboarding({ open, onClose }: { open: boolean; onClose: () => void }) {
  const db = useDb();
  const { progress, goTo, markDone } = useOnboarding();
  const toast = useToast();
  if (!db || !progress) return null;
  const i = progress.current;
  const step = STEPS[i];
  const last = i === STEPS.length - 1;
  const finish = async () => {
    try {
      await api.account.updateProfile({ onboardingDone: true });
      toast("Primeiros passos concluídos.");
      onClose();
    } catch (e) { toast(e instanceof Error ? e.message : "Não foi possível concluir.", "error"); }
  };
  const nav: Nav = { next: () => (last ? void finish() : goTo(i + 1)), skip: () => (last ? void finish() : goTo(i + 1)), back: i ? () => goTo(i - 1) : undefined, last, finish };
  const done = (id: StepId) => markDone(id);

  const body: Record<StepId, ReactNode> = {
    clinic: <ClinicStep nav={nav} done={() => done("clinic")} />,
    team: <TeamStep nav={nav} done={() => done("team")} />,
    hours: <HoursStep nav={nav} done={() => done("hours")} />,
    prices: <PricesStep nav={nav} done={() => done("prices")} />,
    insurers: <InsurersStep nav={nav} done={() => done("insurers")} />,
    first: <FirstStep nav={nav} done={() => done("first")} />,
  };

  return (
    <Modal open={open} onClose={onClose} wide title={step.title} subtitle={`Passo ${i + 1} de ${STEPS.length} · pode pular e retomar quando quiser`}
      footer={<><Button variant="ghost" onClick={onClose}>Agora não</Button><span className="text-xs text-ink-muted">{percent(progress)}% concluído</span></>}>
      <ol className="mb-4 flex flex-wrap gap-1" aria-label="Passos">
        {STEPS.map((s, n) => (
          <li key={s.id}>
            <button type="button" onClick={() => goTo(n)} aria-current={n === i ? "step" : undefined}
              className={cx("inline-flex min-h-9 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold", n === i ? "bg-brand-soft text-brand" : "text-ink-muted hover:bg-surface-300")}>
              {progress.done.includes(s.id) ? <Check aria-hidden className="size-3.5 text-success" /> : <span aria-hidden className="tabular-nums">{n + 1}</span>}{s.title}
            </button>
          </li>
        ))}
      </ol>
      {body[step.id]}
    </Modal>
  );
}

function StepActions({ nav, onSave, busy, saveLabel }: { nav: Nav; onSave: () => void; busy?: boolean; saveLabel?: string }) {
  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
      <Button variant="ghost" disabled={!nav.back} onClick={nav.back}>Voltar</Button>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={nav.skip}>{nav.last ? "Pular e concluir" : "Pular"}</Button>
        <Button disabled={busy} onClick={onSave}>{saveLabel ?? (nav.last ? "Salvar e concluir" : "Salvar e continuar")}</Button>
      </div>
    </div>
  );
}

function useSaver(nav: Nav, done: () => void) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const save = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try { await fn(); done(); if (ok) toast(ok); nav.next(); }
    catch (e) { toast(e instanceof Error ? e.message : "Não foi possível salvar.", "error"); }
    finally { setBusy(false); }
  };
  return { busy, save };
}

type StepProps = { nav: Nav; done: () => void };

function ClinicStep({ nav, done }: StepProps) {
  const db = useDb()!;
  const toast = useToast();
  const { busy, save } = useSaver(nav, done);
  const [name, setName] = useState(db.profile.clinicName ?? "");
  const [contact, setContact] = useState(db.profile.contact ?? "");
  const [logo, setLogo] = useState(db.profile.logo);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome da clínica" hint="Aparece no topo das telas e nos documentos.">{(id, d) => <Input id={id} aria-describedby={d} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Clínica Sorriso" />}</Field>
        <Field label="Contato" hint="Telefone e endereço nos documentos.">{(id, d) => <Input id={id} aria-describedby={d} value={contact} onChange={(e) => setContact(e.target.value)} placeholder="(61) 99999-0000 · Asa Sul" />}</Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- data URL pequeno */}
        {logo ? <img src={logo} alt="Logo atual da clínica" className="h-14 w-auto max-w-32 rounded-md border border-border bg-white object-contain p-1" /> : <span className="text-sm text-ink-muted">Sem logo (opcional).</span>}
        <label className="inline-flex h-10 cursor-pointer items-center rounded-md bg-surface-300 px-4 text-sm font-semibold focus-within:outline focus-within:outline-2">
          Escolher logo
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value = "";
            if (!f) return;
            try { setLogo(await logoFromFile(f)); } catch (err) { toast(err instanceof Error ? err.message : "Não foi possível usar a imagem.", "error"); }
          }} />
        </label>
        {logo && <Button size="sm" variant="ghost" onClick={() => setLogo(undefined)}>Remover</Button>}
      </div>
      <StepActions nav={nav} busy={busy} onSave={() => void save(() => api.account.updateProfile({ clinicName: name.trim() || undefined, contact: contact.trim() || undefined, logo }))} />
    </div>
  );
}

function TeamStep({ nav, done }: StepProps) {
  const db = useDb()!;
  const toast = useToast();
  const { busy, save } = useSaver(nav, done);
  const [name, setName] = useState("");
  const add = async () => {
    const n = name.trim();
    if (!n) return;
    try {
      await api.professionals.save({ name: n, color: PROFESSIONAL_COLORS[db.professionals.length % PROFESSIONAL_COLORS.length], active: true });
      setName("");
    } catch (e) { toast(e instanceof Error ? e.message : "Não foi possível adicionar.", "error"); }
  };
  const del = async (id: string, who: string) => {
    if (!(await ask({ title: `Excluir ${who}?`, body: "Os agendamentos dele continuam, só ficam sem profissional.", confirmLabel: "Excluir", danger: true }))) return;
    try { await api.professionals.remove(id); } catch (e) { toast(e instanceof Error ? e.message : "Não foi possível excluir.", "error"); }
  };
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-muted">Cada profissional ganha uma coluna na agenda. Para excluir, use a lixeira. Convites para a equipe entrar no sistema ficam em Ajustes, em Equipe.</p>
      <ul className="space-y-1.5">
        {db.professionals.map((p) => (
          <li key={p.id} className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm"><span aria-hidden className="size-3.5 rounded-full" style={{ background: p.color }} /><span className="flex-1 truncate font-medium">{p.name}</span>
            <button type="button" aria-label={`Excluir ${p.name}`} onClick={() => void del(p.id, p.name)} className="grid size-10 place-items-center rounded-md text-danger hover:bg-danger-soft"><Trash2 aria-hidden className="size-4" /></button></li>
        ))}
        {!db.professionals.length && <li className="text-sm text-ink-muted">Nenhum profissional ainda.</li>}
      </ul>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <Field label="Novo profissional" className="min-w-56 flex-1">{(id) => <Input id={id} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Dra. Ana ou Cadeira 2" />}</Field>
        <Button type="submit" variant="secondary" disabled={!name.trim()}>Adicionar</Button>
      </form>
      <StepActions nav={nav} busy={busy} onSave={() => void save(async () => { if (name.trim()) await add(); })} />
    </div>
  );
}

function WeekEditor({ week, onChange }: { week: DayHours[]; onChange: (w: DayHours[]) => void }) {
  const set = (i: number, patch: Partial<DayHours>) => onChange(week.map((d, n) => (n === i ? { ...d, ...patch } : d)));
  return (
    <ul className="space-y-1.5">
      {week.map((d, i) => (
        <li key={WEEKDAYS[i]} className="flex flex-wrap items-center gap-2">
          <label className="flex min-h-10 w-32 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={d.open} onChange={(e) => set(i, { open: e.target.checked })} />{WEEKDAYS[i]}</label>
          {d.open
            ? <><Input aria-label={`${WEEKDAYS[i]}: abre às`} type="time" className="w-28" value={d.start} onChange={(e) => set(i, { start: e.target.value })} /><span className="text-sm text-ink-muted">até</span><Input aria-label={`${WEEKDAYS[i]}: fecha às`} type="time" className="w-28" value={d.end} onChange={(e) => set(i, { end: e.target.value })} /></>
            : <span className="text-sm text-ink-muted">Fechado</span>}
        </li>
      ))}
    </ul>
  );
}

function HoursStep({ nav, done }: StepProps) {
  const db = useDb()!;
  const { progress, setHours } = useOnboarding();
  const { busy, save } = useSaver(nav, done);
  const toast = useToast();
  const [draft, setDraft] = useState(progress!.hours);
  const [who, setWho] = useState("clinic");
  const own = who !== "clinic" && !!draft.professionals[who];
  const week = who === "clinic" ? draft.clinic : draft.professionals[who] ?? draft.clinic;
  const change = (w: DayHours[]) => setDraft(who === "clinic" ? { ...draft, clinic: w } : { ...draft, professionals: { ...draft.professionals, [who]: w } });
  const resetToClinic = () => { const rest = { ...draft.professionals }; delete rest[who]; setDraft({ ...draft, professionals: rest }); };
  return (
    <div className="space-y-4">
      <Field label="Horário de quem?">{(id) => <Select id={id} value={who} onChange={(e) => setWho(e.target.value)}><option value="clinic">Clínica (padrão)</option>{db.professionals.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>}</Field>
      {who !== "clinic" && (
        <Toggle checked={own} label="Horário próprio" hint="Desligado: segue o horário da clínica." onChange={(v) => (v ? change(draft.clinic.map((d) => ({ ...d }))) : resetToClinic())} />
      )}
      <fieldset disabled={who !== "clinic" && !own} className={cx(who !== "clinic" && !own && "opacity-50")}><legend className="sr-only">Dias e horários</legend><WeekEditor week={week} onChange={change} /></fieldset>
      <p className="text-xs text-ink-muted">Os horários ficam salvos neste aparelho por enquanto; a agenda ainda não os usa para bloquear marcações.</p>
      <StepActions nav={nav} busy={busy} onSave={() => {
        const err = validHours(draft.clinic) ?? Object.values(draft.professionals).map(validHours).find(Boolean);
        if (err) { toast(err, "error"); return; }
        void save(async () => setHours(draft));
      }} />
    </div>
  );
}

function PricesStep({ nav, done }: StepProps) {
  const db = useDb()!;
  const { busy, save } = useSaver(nav, done);
  const toast = useToast();
  // Sugestões sem valor: o preço é decisão da clínica, nunca obrigatório.
  const items = useMemo(() => FREQUENT_PROCEDURE_NAMES.map((n) => BASE_PROCEDURES.find((p) => p.name === n)).filter((p): p is NonNullable<typeof p> => !!p), []);
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(items.map((p) => [p.id, db.prices[p.id] ? (db.prices[p.id] / 100).toFixed(2).replace(".", ",") : ""])));
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-muted">Procedimentos mais comuns. Preencha só o que quiser: nenhum preço é obrigatório e a tabela completa fica em Tabela de preços.</p>
      <ul className="space-y-2">
        {items.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-2">
            <label htmlFor={`pr-${p.id}`} className="min-w-52 flex-1 text-sm font-medium">{p.name}</label>
            <Input id={`pr-${p.id}`} inputMode="decimal" className="w-36" placeholder="R$ 0,00" value={vals[p.id]} onChange={(e) => setVals({ ...vals, [p.id]: e.target.value })} />
          </li>
        ))}
      </ul>
      <StepActions nav={nav} busy={busy} onSave={() => {
        const bad = items.find((p) => vals[p.id].trim() && (parseMoney(vals[p.id]) ?? -1) < 0);
        if (bad) { toast(`Valor inválido em ${bad.name}.`, "error"); return; }
        void save(async () => {
          for (const p of items) {
            const raw = vals[p.id].trim();
            const cents = raw ? parseMoney(raw) : undefined;
            if (cents !== undefined && cents !== db.prices[p.id]) await api.catalog.setPrice(p.id, cents);
          }
        });
      }} />
    </div>
  );
}

function InsurersStep({ nav, done }: StepProps) {
  const db = useDb()!;
  const { busy, save } = useSaver(nav, done);
  const have = new Set(db.insurers.map((x) => normName(x.name)));
  const [sel, setSel] = useState<Set<string>>(new Set());
  const toggle = (n: string) => setSel((s) => { const x = new Set(s); if (!x.delete(n)) x.add(n); return x; });
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-muted">Lista sugerida para Brasília/DF, sem confirmação de rede nem registro na ANS. Os convênios entram desativados e você revisa em Convênios antes de usar. Pular não impede nada.</p>
      <ul className="grid gap-1 sm:grid-cols-2">
        {CONVENIOS_DF.map((c) => {
          const has = have.has(normName(c.name));
          return (
            <li key={c.name}>
              <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" className="size-5" disabled={has} checked={has || sel.has(c.name)} onChange={() => toggle(c.name)} />
                <span className="flex-1">{c.name}<span className="block text-xs text-ink-muted">{INSURER_TYPE_LABEL[c.type]}{has ? " · já cadastrado" : ""}</span></span></label>
            </li>
          );
        })}
      </ul>
      <StepActions nav={nav} busy={busy} onSave={() => void save(async () => { if (sel.size) await api.insurance.importPreset(CONVENIOS_DF.filter((c) => sel.has(c.name))); }, sel.size ? "Convênios adicionados (desativados até você revisar)." : undefined)} />
    </div>
  );
}

function FirstStep({ nav, done }: StepProps) {
  const db = useDb()!;
  const { busy, save } = useSaver(nav, done);
  const toast = useToast();
  const [patientId, setPatientId] = useState("new");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [schedule, setSchedule] = useState(false);
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState("09:00");
  const [pro, setPro] = useState("");
  const active = db.professionals.filter((p) => p.active);
  const creating = patientId === "new";
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-muted">Cadastre um paciente e, se quiser, já marque a primeira consulta. O cadastro completo (CPF, convênio, histórico) fica em Pacientes.</p>
      {db.patients.length > 0 && (
        <Field label="Paciente">{(id) => <Select id={id} value={patientId} onChange={(e) => setPatientId(e.target.value)}><option value="new">Cadastrar novo paciente</option>{db.patients.filter((p) => !p.archived).slice(0, 50).map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}</Select>}</Field>
      )}
      {creating && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome completo">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
          <Field label="Celular (WhatsApp)" hint="Sem celular não dá para enviar lembrete.">{(id, d) => <Input id={id} aria-describedby={d} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(61) 99999-0000" />}</Field>
        </div>
      )}
      <Toggle checked={schedule} onChange={setSchedule} label="Marcar a primeira consulta agora" />
      {schedule && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Dia">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
          <Field label="Hora">{(id) => <Input id={id} type="time" value={time} onChange={(e) => setTime(e.target.value)} />}</Field>
          {active.length > 0 && <Field label="Profissional">{(id) => <Select id={id} value={pro} onChange={(e) => setPro(e.target.value)}><option value="">Sem profissional</option>{active.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>}</Field>}
        </div>
      )}
      <StepActions nav={nav} busy={busy} onSave={() => {
        if (creating && !name.trim()) { toast("Informe o nome do paciente ou pule este passo.", "error"); return; }
        if (schedule && !date) { toast("Escolha o dia da consulta.", "error"); return; }
        void save(async () => {
          const id = creating ? await api.patients.create({ fullName: name.trim(), phone: phone.trim() || undefined }) : patientId;
          if (schedule) await api.appointments.save({ patientId: id, kind: "consultation", date, time, durationMinutes: 30, status: "to_confirm", professionalId: pro || undefined });
        }, schedule ? "Paciente e consulta salvos." : "Paciente salvo.");
      }} />
    </div>
  );
}
