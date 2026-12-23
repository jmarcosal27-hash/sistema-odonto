"use client";

import { use, useEffect, useState } from "react";
import { STATUS_LABEL } from "@/lib/agenda";
import Link from "next/link";
import { ArrowLeft, MessageCircle, Phone, CalendarPlus, Stethoscope, Pencil, Plus, Archive, Hourglass } from "lucide-react";
import { useDb, api, patientStatus, PAYMENT_METHODS } from "@/lib/store";
import { age, dateBR, dateShort, money, notStarted, todayISO, whatsappLink } from "@/lib/format";
import { agendaPending } from "@/lib/agenda";
import { ResolveList } from "@/components/resolve-list";
import { paidInstallments, receivedTreatments } from "@/lib/finance";
import { Avatar, Badge, Button, Card, Empty, Kpi, PageSkeleton, Segmented, Toggle } from "@/components/ui";
import { PatientForm } from "@/components/patient-form";
import { AppointmentForm } from "@/components/appointment-form";
import { TreatmentForm } from "@/components/treatment-form";
import { useToast, useAction } from "@/components/toast";
import { rememberPatient } from "@/lib/recent";
import { useHotkeys } from "@/lib/hotkeys";
import { useRouter } from "next/navigation";
import { ClinicalNotes } from "@/components/clinical-notes";
import { Anamnesis } from "@/components/anamnesis";
import { Documents } from "@/components/documents";
import { PatientFiles } from "@/components/patient-files";
import { Postop } from "@/components/postop";
import { ORIENTACOES } from "@/lib/flags";

const SEX = { female: "Feminino", male: "Masculino", other: "Outro" };
type Tab = "resumo" | "clinico" | "orientacoes" | "financeiro";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const db = useDb();
  const [edit, setEdit] = useState(false);
  const [schedule, setSchedule] = useState(false);
  const [treat, setTreat] = useState(false);
  const [tab, setTab] = useState<Tab>("resumo");
  const toast = useToast();
  const run = useAction();
  const router = useRouter();
  useHotkeys({ a: () => setSchedule(true), p: () => router.push(`/plano?paciente=${id}`) }, !!db);
  const exists = !!db?.patients.some((x) => x.id === id);
  useEffect(() => { if (exists) rememberPatient(id); }, [id, exists]);
  if (!db) return <PageSkeleton />;
  const p = db.patients.find((x) => x.id === id);
  if (!p) return <Card><Empty title="Paciente não encontrado" body="Ele pode ter sido removido ou o link está errado." action={<Link href="/pacientes" className="font-semibold text-brand">Voltar para pacientes</Link>} /></Card>;

  const budgets = db.budgets.filter((b) => b.patientId === id);
  const treatments = db.treatments.filter((t) => t.patientId === id).sort((a, b) => b.performedAt.localeCompare(a.performedAt));
  const upcoming = db.appointments.filter((a) => a.patientId === id && notStarted(a) && a.status !== "cancelled").sort((a, b) => (a.date + (a.time ?? "")).localeCompare(b.date + (b.time ?? "")));
  const { resolve: toResolve } = agendaPending(db.appointments, new Date(), { patientId: id }); // mesma regra do selo da agenda
  const events = db.events.filter((e) => e.patientId === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const installments = db.installments.filter((i) => i.patientId === id).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  // Pago = sem os recebimentos estornados no Caixa (mesma regra de Financeiro e Indicadores).
  const paid = receivedTreatments({ treatments, cashReceipts: db.cashReceipts }).reduce((s, t) => s + t.priceCents, 0)
    + paidInstallments({ installments, cashReceipts: db.cashReceipts }).reduce((s, i) => s + i.amountCents, 0);
  const due = treatments.filter((t) => t.paymentStatus === "pending").reduce((s, t) => s + t.priceCents, 0) + installments.filter((i) => !i.paidAt).reduce((s, i) => s + i.amountCents, 0);
  const inWaitlist = db.waitlist.some((w) => w.patientId === id && (w.status === "waiting" || w.status === "contacted"));
  const waiting = budgets.filter((b) => b.status === "presented").reduce((s, b) => s + b.totalCents, 0);
  const a = age(p.birthDate);
  const status = patientStatus(db, p);
  const addr = p.address && [p.address.street && `${p.address.street}${p.address.number ? ", " + p.address.number : ""}`, p.address.complement, p.address.neighborhood, p.address.city && `${p.address.city}${p.address.uf ? "/" + p.address.uf : ""}`, p.address.cep && `CEP ${p.address.cep}`].filter(Boolean).join(" · ");

  const actions = [
    p.phone && { label: "WhatsApp", icon: MessageCircle, href: whatsappLink(p.phone, `Olá, ${p.fullName.split(" ")[0]}!`) },
    p.phone && { label: "Ligar", icon: Phone, href: `tel:${p.phone.replace(/\D/g, "")}` },
  ].filter(Boolean) as { label: string; icon: typeof Phone; href: string }[];

  return (
    <div className="space-y-4">
      <Link href="/pacientes" className="inline-flex items-center gap-1 text-sm font-semibold text-brand"><ArrowLeft className="size-4" />Pacientes</Link>

      <Card className="flex flex-wrap items-center gap-4">
        <Avatar name={p.fullName} />
        <div className="flex-1 min-w-48">
          <h2 className="text-lg font-semibold leading-6 tracking-[-0.015em] break-words lg:sr-only">{p.fullName}</h2>
          <p className="text-sm text-ink-muted">{[a !== undefined && `${a} anos`, p.sex && SEX[p.sex], p.phone].filter(Boolean).join(" · ") || "Sem dados de contato"}</p>
          <div className="mt-1 flex flex-wrap gap-1">{p.archived && <Badge>Arquivado</Badge>}{inWaitlist && <Badge tone="info">Na lista de espera</Badge>}{{ in_treatment: <Badge tone="accent">Em tratamento</Badge>, open_budget: <Badge tone="warning">Orçamento em aberto</Badge>, seen: <Badge tone="success">Já atendido</Badge>, new: <Badge>Ainda não veio</Badge> }[status]}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {actions.map(({ label, icon: Icon, href }) => (
            <a key={label} href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-md border border-border-strong/70 bg-surface-100 px-4 text-sm font-semibold transition-colors duration-150 hover:bg-surface-300"><Icon className="size-4" />{label}</a>
          ))}
          <Button variant="secondary" size="sm" className="!h-10" aria-keyshortcuts="A" onClick={() => setSchedule(true)}><CalendarPlus className="size-4" />Agendar<kbd aria-hidden className="ml-1 hidden rounded-sm border border-current/30 px-1 text-[11px] font-medium leading-4 opacity-70 lg:inline">A</kbd></Button>
          <Link aria-keyshortcuts="P" href={`/plano?paciente=${p.id}`} className="inline-flex h-10 items-center gap-2 rounded-md bg-brand px-4 text-sm font-semibold text-on-brand transition-colors duration-150 hover:bg-brand-hover"><Stethoscope className="size-4" />Novo plano<kbd aria-hidden className="ml-1 hidden rounded-sm border border-current/30 px-1 text-[11px] font-medium leading-4 opacity-70 lg:inline">P</kbd></Link>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4 min-w-0">
          <Segmented label="Seção da ficha" value={tab} onChange={setTab}
            options={[{ value: "resumo", label: "Resumo" }, { value: "clinico", label: "Clínico" }, ...(ORIENTACOES ? [{ value: "orientacoes" as const, label: "Orientações" }] : []), { value: "financeiro", label: <>Financeiro{due ? <><span className="ml-1.5 hidden tabular-nums text-ink-muted sm:inline">· {money(due)}</span><span aria-hidden className="ml-1.5 inline-block size-1.5 rounded-full bg-warning align-middle sm:hidden" /><span className="sr-only sm:hidden">, {money(due)} a receber</span></> : null}</> }]} />
          {tab === "resumo" && <>
          {toResolve.length > 0 && (
            <Card className="space-y-2 border-2 border-warning bg-warning-soft">
              <h3 className="font-semibold">Resolver ({toResolve.length}): o paciente veio?</h3>
              <ResolveList items={toResolve} showPatient={false} />
            </Card>
          )}
          <Card>
            <div className="flex items-center justify-between"><h3 className="font-semibold">Próximos horários</h3><span className="flex flex-wrap justify-end gap-1">{!inWaitlist && !p.archived && <Button size="sm" variant="ghost" onClick={() => api.waitlist.add({ patientId: p.id, period: "any" }).then(() => toast("Adicionado à lista de espera."), (e) => toast(e.message, "error"))}><Hourglass className="size-4" />Lista de espera</Button>}</span></div>
            {!upcoming.length ? <p className="text-sm text-ink-muted mt-2">{toResolve.length ? "Nenhum horário futuro. Resolva as consultas acima." : "Nada marcado."}</p> : (
              <ul className="mt-3 space-y-2">
                {upcoming.map((ap) => (
                  <li key={ap.id} className="flex items-center gap-3">
                    <span className="grid size-12 place-items-center rounded-md bg-brand text-on-brand text-center leading-tight">
                      <span className="text-[11px] font-medium capitalize">{new Date(ap.date + "T12:00").toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")}</span>
                      <span className="text-lg font-bold">{ap.date.slice(8)}</span>
                    </span>
                    <span className="text-sm"><span className="font-semibold block">{dateShort(ap.date)} {ap.time ? `às ${ap.time}` : "· horário a definir"}</span>
                      <span className="text-ink-muted">{{ consultation: "Consulta", return: "Retorno", personal: "Pessoal" }[ap.kind]} · {ap.durationMinutes} min · {STATUS_LABEL[ap.status].toLowerCase()}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <h3 className="font-semibold">Linha do tempo</h3>
            <ol className="mt-3 space-y-3 border-l-2 border-border pl-4">
              {events.map((e) => (
                <li key={e.id} className="relative text-sm">
                  <span aria-hidden className="absolute -left-[21px] top-1.5 size-2.5 rounded-full bg-brand" />
                  <p>{e.label}</p><p className="text-xs text-ink-muted">{dateBR(e.createdAt)}</p>
                </li>
              ))}
            </ol>
          </Card>
          </>}
          {tab === "clinico" && <>
          <Card className="flex flex-wrap items-center justify-between gap-3">
            <div><h3 className="font-semibold">Odontograma e plano</h3><p className="text-sm text-ink-muted">Marque dentes, procedimentos e gere o orçamento.{db.odontograms?.[p.id] && <> Odontograma atualizado em {dateBR(db.odontograms[p.id].updatedAt)}.</>}</p></div>
            <Link href={`/plano?paciente=${p.id}`} className="inline-flex h-10 items-center gap-2 rounded-md border border-border-strong/70 bg-surface-100 px-4 text-sm font-semibold transition-colors duration-150 hover:bg-surface-300"><Stethoscope className="size-4" />Abrir odontograma</Link>
          </Card>
          <Anamnesis db={db} patientId={p.id} />
          <ClinicalNotes db={db} patientId={p.id} />
          <Documents db={db} patientId={p.id} />
          <PatientFiles db={db} patientId={p.id} />

          </>}
          {ORIENTACOES && tab === "orientacoes" && <Postop db={db} patientId={p.id} />}
          {tab === "financeiro" && <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Kpi tone="warning" label="Orçamento esperando" value={waiting ? money(waiting) : "—"} />
            <Kpi tone="success" label="Já pagou" value={money(paid)} />
            <Kpi label="Falta receber" value={due ? money(due) : "—"} />
            <Kpi label="Última visita" value={p.lastVisitAt ? dateShort(p.lastVisitAt.slice(0, 10)) : "—"} />
          </div>

          <Card>
            <div className="flex items-center justify-between"><h3 className="font-semibold">Orçamentos</h3><Link href={`/plano?paciente=${p.id}`} className="text-sm font-semibold text-brand">+ Novo plano</Link></div>
            {!budgets.length ? <p className="text-sm text-ink-muted mt-2">Nenhum orçamento ainda.</p> : (
              <ul className="mt-2 divide-y divide-border">
                {budgets.map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <span>{dateBR(b.presentedAt)} · <span className="font-semibold">{money(b.totalCents)}</span></span>
                    <span className="flex items-center gap-2">
                      {{ presented: <Badge tone="warning">Em aberto</Badge>, authorized: <Badge tone="success">Aprovado</Badge>, declined: <Badge>Recusado</Badge> }[b.status]}
                      <Link href={`/orcamentos/${b.id}/imprimir`} target="_blank" className="text-xs font-semibold text-brand">PDF</Link>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <div className="flex items-center justify-between"><h3 className="font-semibold">Atendimentos</h3><Button size="sm" variant="ghost" onClick={() => setTreat(true)}><Plus className="size-4" />Registrar</Button></div>
            {!treatments.length ? <p className="text-sm text-ink-muted mt-2">Nada aprovado ou registrado ainda.</p> : (
              <ul className="mt-2 divide-y divide-border">
                {treatments.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span className="min-w-0"><span className="font-medium">{t.procedureName}</span><span className="text-ink-muted"> · {dateBR(t.performedAt)}</span></span>
                    <span className="flex items-center gap-2"><span className="tabular-nums">{money(t.priceCents)}</span>
                      {t.paymentStatus === "received" ? <Badge tone="success">Recebido</Badge> : t.paymentStatus === "budget" ? <Badge>Cobrado no orçamento</Badge> : <button type="button" onClick={() => void run(() => api.treatments.update(t.id, { paymentStatus: "received" }), "Pagamento registrado.")} className="inline-flex min-h-11 items-center px-2 text-xs font-semibold text-brand">Marcar recebido</button>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {installments.length > 0 && (
            <Card>
              <h3 className="font-semibold">Parcelas</h3>
              <ul className="mt-2 divide-y divide-border">
                {installments.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span>{i.number}/{i.of} · vence {dateBR(i.dueDate)}{i.method ? ` · ${PAYMENT_METHODS.find((m) => m.id === i.method)?.label}` : ""}</span>
                    <span className="flex items-center gap-2"><span className="tabular-nums font-semibold">{money(i.amountCents)}</span>
                      {i.paidAt ? <Badge tone="success">Paga</Badge> : i.dueDate < todayISO() ? <Badge tone="danger">Vencida</Badge> : <Badge tone="warning">Em aberto</Badge>}
                      {!i.paidAt && <button type="button" onClick={() => api.installments.pay(i.id).then(() => toast("Parcela recebida."), (e) => toast(e.message, "error"))} className="inline-flex min-h-11 items-center px-2 text-xs font-semibold text-brand">Receber</button>}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          </>}
        </div>

        <aside className="space-y-4">
          <Card>
            <div className="flex items-center justify-between"><h3 className="font-semibold">Dados</h3><Button size="sm" variant="soft" onClick={() => setEdit(true)}><Pencil className="size-3.5" />Editar</Button></div>
            <dl className="mt-3 space-y-2 text-sm">
              {([["Nascimento", p.birthDate ? `${dateBR(p.birthDate)}${a !== undefined ? ` · ${a} anos` : ""}` : null], ["CPF", p.cpf], ["Celular", p.phone], ["E-mail", p.email], ["Endereço", addr], ["Responsável", p.guardian?.name && `${p.guardian.name}${p.guardian.relationship ? ` (${p.guardian.relationship})` : ""}${p.guardian.phone ? ` · ${p.guardian.phone}` : ""}`], ["Como conheceu", p.referralSource], ["Observações", p.notes]] as [string, string | null | undefined][])
                .map(([k, v]) => <div key={k}><dt className="text-xs text-ink-muted">{k}</dt><dd className="break-words">{v || "—"}</dd></div>)}
            </dl>
          </Card>
          <Card>
            <Toggle checked={p.recallEnabled} onChange={(v) => api.patients.update(p.id, { recallEnabled: v })} label="Lembrar de chamar de volta" hint="Aparece em Agenda › Retornos quando chegar a hora de voltar." />
            <Toggle checked={p.contactAllowed === true} onChange={(v) => api.patients.update(p.id, { contactAllowed: v })} label="Autorizou confirmação por mensagem" hint="Sem isso, a confirmação automática nunca é programada para este paciente." />
          </Card>
        </aside>
      </div>

      <div className="flex justify-end">
        <Button variant="ghost" size="sm" onClick={() => {
          const archiving = !p.archived;
          api.patients.archive(p.id, archiving).then(
            () => toast(archiving ? "Paciente arquivado. Ele sai das listas, mas o histórico fica guardado." : "Paciente reativado.", "ok",
              archiving ? { action: { label: "Desfazer", onClick: () => void api.patients.archive(p.id, false).then(() => toast("Paciente reativado.")) } } : undefined),
            (e) => toast(e.message, "error"));
        }}><Archive className="size-4" />{p.archived ? "Desarquivar" : "Arquivar paciente"}</Button>
      </div>

      {edit && <PatientForm open initial={p} onClose={() => setEdit(false)} />}
      {schedule && <AppointmentForm open onClose={() => setSchedule(false)} preset={{ patientId: p.id }} />}
      {treat && <TreatmentForm open onClose={() => setTreat(false)} patientId={p.id} />}
    </div>
  );
}
