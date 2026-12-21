"use client";

import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import type { ClinicHoliday } from "@/lib/holidays";
import { nationalHolidays, NATIONAL_VERSION } from "@/lib/holidays";
import { dateBR, todayISO } from "@/lib/format";
import { api } from "@/lib/store";
import { Badge, Button, Field, Input, Modal } from "./ui";
import { useAction, useToast } from "./toast";

/**
 * Feriados e recessos da clínica (só o dono). Feriado é um aviso na agenda; só vira fechamento se marcar "A clínica não atende".
 * Fechado: o app não sugere horário nesse dia e pede encaixe consciente para marcar.
 */
export function HolidayDialog({ holidays, onClose }: { holidays: ClinicHoliday[]; onClose: () => void }) {
  const run = useAction();
  const toast = useToast();
  const year = Number(todayISO().slice(0, 4));
  const [editing, setEditing] = useState<string | null>(null);
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [closed, setClosed] = useState(true);
  const [tried, setTried] = useState(false);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  const edit = (h?: ClinicHoliday) => { setEditing(h?.id ?? "new"); setDate(h?.date ?? ""); setName(h?.name ?? ""); setClosed(h?.closed ?? true); setTried(false); };
  const save = async () => {
    setTried(true);
    if (!name.trim() || !date) return;
    try {
      await api.holidays.save({ id: editing && editing !== "new" ? editing : undefined, date, name, closed });
      toast("Feriado salvo.");
      setEditing(null);
    } catch (e) { toast(e instanceof Error ? e.message : "Não foi possível salvar.", "error"); }
  };
  const sorted = [...holidays].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <Modal open onClose={onClose} title="Feriados e recessos" subtitle="Os feriados nacionais já aparecem como aviso. Cadastre os da sua cidade e os recessos."
      footer={<><span /><Button variant="ghost" onClick={onClose}>Fechar</Button></>}>
      <h3 className="text-sm font-semibold">Da clínica</h3>
      <ul className="mt-2 space-y-2">
        {sorted.map((h) => (
          <li key={h.id} className="flex flex-wrap items-center gap-2 rounded-md border border-border px-3 py-2">
            <span className="w-24 shrink-0 text-sm tabular-nums">{dateBR(h.date)}</span>
            <span className="min-w-0 flex-1 truncate font-medium">{h.name}</span>
            <Badge>{h.closed ? "Fechado" : "Aberto"}</Badge>
            {confirmDel === h.id ? (
              <>
                <Button size="sm" variant="danger" onClick={async () => { await run(() => api.holidays.remove(h.id), "Feriado excluído."); setConfirmDel(null); }}>Excluir</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmDel(null)}>Manter</Button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => edit(h)} aria-label={`Editar ${h.name}`} className="grid size-10 place-items-center rounded-md hover:bg-surface-300"><Pencil aria-hidden className="size-4" /></button>
                <button type="button" onClick={() => setConfirmDel(h.id)} aria-label={`Excluir ${h.name}`} className="grid size-10 place-items-center rounded-md text-danger hover:bg-danger-soft"><Trash2 aria-hidden className="size-4" /></button>
              </>
            )}
          </li>
        ))}
        {!sorted.length && <li className="text-sm text-ink-muted">Nenhum cadastrado.</li>}
      </ul>
      {editing === null
        ? <Button className="mt-3" variant="secondary" onClick={() => edit()}>Novo feriado ou recesso</Button>
        : (
          <form className="mt-3 space-y-3 rounded-md border border-border-strong p-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Data" error={tried && !date ? "Informe a data." : undefined}>{(id, d) => <Input id={id} aria-describedby={d} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
              <Field label="Nome" error={tried && !name.trim() ? "Informe o nome." : undefined}>{(id, d) => <Input id={id} aria-describedby={d} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Aniversário da cidade" />}</Field>
            </div>
            <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={closed} onChange={(e) => setClosed(e.target.checked)} />A clínica não atende neste dia (não sugere horário; marcar exige encaixe)</label>
            <div className="flex gap-2"><Button type="submit">Salvar</Button><Button type="button" variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button></div>
          </form>
        )}
      <details className="mt-4 rounded-md border border-border p-3">
        <summary className="min-h-10 cursor-pointer text-sm font-semibold">Feriados nacionais de {year} (aviso)</summary>
        <ul className="mt-2 space-y-1 text-sm">
          {nationalHolidays(year).map((h) => <li key={h.date + h.label} className="flex gap-3"><span className="w-24 shrink-0 tabular-nums text-ink-muted">{dateBR(h.date)}</span>{h.label}</li>)}
        </ul>
        <p className="mt-2 text-xs text-ink-muted">Calculados por regra (lista {NATIONAL_VERSION}). Para fechar num desses dias, cadastre o mesmo dia acima. Feriados estaduais e municipais não entram na lista nacional.</p>
      </details>
    </Modal>
  );
}
