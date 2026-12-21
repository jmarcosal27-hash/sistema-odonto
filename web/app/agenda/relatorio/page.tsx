"use client";

import { useMemo, useState } from "react";
import { useDb } from "@/lib/store";
import { todayISO } from "@/lib/format";
import { shiftDay } from "@/lib/holidays";
import { buildReport, hoursText, pct } from "@/lib/agenda-report";
import { Card, Field, Input, PageSkeleton, Select } from "@/components/ui";
import { AgendaTabs } from "@/components/agenda-tabs";

export default function Page() {
  const db = useDb();
  const today = todayISO();
  const [from, setFrom] = useState(shiftDay(today, -29));
  const [to, setTo] = useState(today);
  const [pro, setPro] = useState("");
  const [room, setRoom] = useState("");
  const bad = !from || !to || from > to;
  const r = useMemo(() => (db && !bad ? buildReport({ appointments: db.appointments, professionals: db.professionals, timeBlocks: db.timeBlocks, holidays: db.holidays, rescheduleLog: db.rescheduleLog, rescheduleSince: db.rescheduleSince }, { from, to, professionalId: pro || undefined, roomId: room || undefined }) : null), [db, bad, from, to, pro, room]);
  if (!db) return <PageSkeleton />;
  const rows: [string, string, string][] = r ? [
    ["Agendamentos", String(r.scheduled), "Compromissos de pacientes no período, de qualquer situação."],
    ["Atendidos", String(r.done), "Situação “Atendido”."],
    ["Faltas", String(r.noShow), "Situação “Faltou”."],
    ["Cancelamentos", String(r.cancelled), "Situação “Cancelado”."],
    ["Taxa de faltas", pct(r.noShowRate), "Faltas ÷ (atendidos + faltas). Indisponível quando não houve atendidos nem faltas."],
    ["Ocupação", pct(r.occupancy), "Minutos reservados ÷ minutos disponíveis (expediente menos bloqueios e feriados fechados). Encaixes simultâneos contam uma vez."],
    ["Horário livre", r.availableMinutes ? hoursText(r.freeMinutes) : "indisponível", `Disponível: ${hoursText(r.availableMinutes)} · Reservado: ${hoursText(r.bookedMinutes)}.`],
    ["Remarcações", r.reschedules === null ? "indisponível" : String(r.reschedules), r.reschedules === null ? "O período começa antes do início do registro de remarcações; não há número confiável." : "Mudanças de data ou hora de agendamentos já existentes, contadas a partir do início do registro."],
  ] : [];
  return (
    <div className="space-y-4">
      <AgendaTabs />
      <Card className="p-4">
        <h1 className="mb-3 text-lg font-semibold">Relatório de agendamentos</h1>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="De">{(id) => <Input id={id} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
          <Field label="Até">{(id) => <Input id={id} type="date" value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
          <Field label="Profissional">{(id) => <Select id={id} value={pro} onChange={(e) => setPro(e.target.value)}><option value="">Todos</option>{db.professionals.map((p) => <option key={p.id} value={p.id}>{p.name}{p.active ? "" : " (inativo)"}</option>)}</Select>}</Field>
          <Field label="Sala">{(id) => <Select id={id} value={room} onChange={(e) => setRoom(e.target.value)}><option value="">Todas</option>{db.rooms.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>}</Field>
        </div>
        {bad && <p role="alert" className="mt-3 text-sm text-danger">Informe um período válido: a data inicial não pode ser depois da final.</p>}
      </Card>
      {r && (
        <Card className="p-4">
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {rows.slice(0, 7).map(([k, v]) => <div key={k} className="rounded-md border border-border p-3"><dt className="text-xs text-ink-muted">{k}</dt><dd className="text-2xl font-semibold tabular-nums">{v}</dd></div>)}
          </dl>
          <table className="mt-4 w-full text-sm">
            <caption className="mb-1 text-left text-xs text-ink-muted">Como cada número é calculado ({r.days} {r.days === 1 ? "dia" : "dias"})</caption>
            <thead className="sr-only"><tr><th scope="col">Indicador</th><th scope="col">Valor</th><th scope="col">Regra</th></tr></thead>
            <tbody>{rows.map(([k, v, d]) => <tr key={k} className="border-t border-border align-top"><th scope="row" className="py-1.5 pr-3 text-left font-semibold">{k}</th><td className="py-1.5 pr-3 tabular-nums">{v}</td><td className="py-1.5 text-ink-muted">{d}</td></tr>)}</tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
