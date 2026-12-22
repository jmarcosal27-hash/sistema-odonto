"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { REMOTE } from "@/lib/supabase/client";
import { bookOnline, loadPublicClinic } from "@/lib/online-cloud";
import { addDaysISO, publicSlots, validateRequest } from "@/lib/online-booking";
import type { PublicClinic } from "@/lib/online-public";
import { Button, Field, cx } from "@/components/ui";

const input = "h-12 w-full rounded-md border border-border-strong bg-surface-100 px-3 text-base text-ink";
const dayLabel = (d: string) => new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }).format(new Date(`${d}T12:00:00`));
const longDay = (d: string) => new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${d}T12:00:00`));
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const maskPhone = (v: string) => { const d = v.replace(/\D/g, "").slice(0, 11); return d.length <= 2 ? d : d.length <= 6 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : d.length <= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`; };

/** Fluxo do paciente: procedimento → profissional → dia → horário → nome e telefone. A reserva fica "a confirmar" até a recepção confirmar. */
export function OnlineBookingForm() {
  const slug = String(useParams<{ slug: string }>()?.slug ?? "");
  const [clinic, setClinic] = useState<PublicClinic | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [procedure, setProcedure] = useState("");
  const [professionalId, setProfessionalId] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<{ date: string; time: string } | null>(null);
  const token = useRef("");
  const problemRef = useRef<HTMLParagraphElement>(null);

  const load = useCallback(async () => {
    try { setClinic(await loadPublicClinic(slug)); setLoadError(null); } catch (e) { setLoadError(e instanceof Error ? e.message : "Não foi possível carregar."); }
  }, [slug]);
  useEffect(() => { token.current = crypto.randomUUID(); if (REMOTE) load(); }, [load]);
  useEffect(() => { if (problem) problemRef.current?.focus(); }, [problem]);

  const proc = clinic?.cfg.procedures.find((p) => p.name === procedure);
  const pros = useMemo(() => clinic?.db.professionals ?? [], [clinic]);
  useEffect(() => { if (pros.length === 1 && !professionalId) setProfessionalId(pros[0].id); }, [pros, professionalId]);

  const days = useMemo(() => {
    if (!clinic || !proc || !professionalId) return [];
    const start = ymd(clinic.now), out: { date: string; slots: string[] }[] = [];
    for (let i = 0; i <= clinic.cfg.maxDaysAhead && out.length < 21; i++) {
      const d = addDaysISO(start, i);
      const slots = publicSlots(clinic.db, clinic.cfg, { date: d, professionalId, durationMinutes: proc.durationMinutes }, clinic.now);
      if (slots.length) out.push({ date: d, slots });
    }
    return out;
  }, [clinic, proc, professionalId]);
  const slots = days.find((d) => d.date === date)?.slots ?? [];

  if (!REMOTE) return <Shell><p className="text-ink-muted">O agendamento online precisa da conta na nuvem da clínica. Esta é a versão de demonstração e não recebe pedidos.</p></Shell>;
  if (loadError) return <Shell><p role="alert" className="text-danger">{loadError}</p><Button className="mt-4" onClick={load}>Tentar de novo</Button></Shell>;
  if (clinic === undefined) return <Shell><p role="status" className="text-ink-muted">Carregando horários…</p></Shell>;
  if (clinic === null || !clinic.cfg.procedures.length || !pros.length) return <Shell><p>Este endereço não está recebendo pedidos de horário agora. Fale com a clínica por telefone.</p></Shell>;

  if (done) return (
    <Shell title={clinic.clinicName}>
      <div role="status" className="space-y-3 rounded-lg border border-border-strong bg-surface-100 p-5">
        <p className="flex items-center gap-2 text-lg font-semibold"><CheckCircle2 aria-hidden className="size-6 text-success" />Pedido enviado</p>
        <p>Você pediu <strong>{longDay(done.date)}, às {done.time}</strong>. O horário fica reservado para você, mas <strong>ainda não está confirmado</strong>: a clínica vai entrar em contato pelo telefone informado.</p>
        <p className="text-sm text-ink-muted">Para alterar ou cancelar, ligue para a clínica.</p>
      </div>
    </Shell>
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!clinic || busy) return;
    setProblem(null);
    let clean;
    try { clean = validateRequest({ token: token.current, name, phone, procedure, professionalId, date, time }, clinic.cfg); } catch (err) { setProblem(err instanceof Error ? err.message : "Confira os dados."); return; }
    setBusy(true);
    const r = await bookOnline(slug, clean);
    setBusy(false);
    if (r.ok) { setDone({ date: clean.date, time: clean.time }); return; }
    setProblem(r.message ?? "Não foi possível reservar.");
    setTime("");
    load(); // o horário pode ter sido ocupado: recarrega as faixas livres
  }

  return (
    <Shell title={clinic.clinicName}>
      <form onSubmit={submit} className="space-y-6" noValidate>
        <p className="text-ink-muted">Escolha o atendimento e o horário. A clínica confirma o seu pedido por telefone.</p>
        {problem && <p ref={problemRef} tabIndex={-1} role="alert" className="rounded-md border border-danger bg-danger-soft p-3 text-danger">{problem}</p>}

        <fieldset className="space-y-2"><legend className="font-semibold">1. Atendimento</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {clinic.cfg.procedures.map((p) => <Choice key={p.name} on={procedure === p.name} onClick={() => { setProcedure(p.name); setDate(""); setTime(""); }}>{p.name}<span className="block text-sm font-normal text-ink-muted">{p.durationMinutes} min</span></Choice>)}
          </div>
        </fieldset>

        {proc && pros.length > 1 && <fieldset className="space-y-2"><legend className="font-semibold">2. Profissional</legend>
          <div className="grid gap-2 sm:grid-cols-2">{pros.map((p) => <Choice key={p.id} on={professionalId === p.id} onClick={() => { setProfessionalId(p.id); setDate(""); setTime(""); }}>{p.name}</Choice>)}</div>
        </fieldset>}

        {proc && professionalId && <fieldset className="space-y-2"><legend className="font-semibold">{pros.length > 1 ? "3" : "2"}. Dia</legend>
          {days.length === 0 ? <p className="text-ink-muted">Sem horários livres nos próximos dias. Ligue para a clínica.</p> : (
            <div className="flex flex-wrap gap-2">{days.map((d) => <Choice key={d.date} on={date === d.date} onClick={() => { setDate(d.date); setTime(""); }} compact>{dayLabel(d.date)}</Choice>)}</div>
          )}
        </fieldset>}

        {date && <fieldset className="space-y-2"><legend className="font-semibold">Horário em {longDay(date)}</legend>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{slots.map((s) => <Choice key={s} on={time === s} onClick={() => setTime(s)} compact>{s}</Choice>)}</div>
        </fieldset>}

        {time && <div className="space-y-4">
          <Field label="Seu nome completo">{(id) => <input id={id} className={input} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />}</Field>
          <Field label="Telefone com DDD" hint="Usamos só para confirmar o seu horário.">{(id, d) => <input id={id} aria-describedby={d} className={input} type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(maskPhone(e.target.value))} />}</Field>
          <Button type="submit" size="lg" className="w-full" loading={busy}>Pedir {time} em {dayLabel(date)}</Button>
        </div>}
      </form>
    </Shell>
  );
}

function Choice({ on, onClick, children, compact }: { on: boolean; onClick: () => void; children: React.ReactNode; compact?: boolean }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className={cx("min-h-12 rounded-md border px-4 py-2 text-left font-semibold", compact && "text-center", on ? "border-brand bg-brand text-on-brand" : "border-border-strong bg-surface-100 text-ink hover:bg-surface-300")}>{children}{on && <span className="sr-only"> (escolhido)</span>}</button>;
}
function Shell({ title, children }: { title?: string; children: React.ReactNode }) {
  return <main className="mx-auto min-h-dvh max-w-2xl bg-surface-200 p-4 text-ink sm:p-8"><h1 className="mb-4 text-2xl font-bold">{title ?? "Agendar consulta"}</h1>{children}</main>;
}
