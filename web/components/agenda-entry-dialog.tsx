"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import type { AgendaEntry, EntryKind, NewParam } from "@/lib/agenda-entries";
import type { Professional } from "@/lib/types";
import { MAX_TITLE, checkEntry } from "@/lib/agenda-entries";
import { api } from "@/lib/store";
import { Button, Field, Input, Modal, Segmented, Select } from "@/components/ui";
import { useAction } from "@/components/toast";

const TABS: { value: NewParam; label: string }[] = [
  { value: "appointment", label: "Agendamento" }, { value: "block", label: "Bloqueio" }, { value: "reminder", label: "Lembrete" }, { value: "event", label: "Evento" },
];

/**
 * Ponto de entrada único de "novo compromisso". Agendamento e Bloqueio chamam os fluxos que já existem (nada duplicado);
 * Lembrete e Evento têm o formulário simples daqui. Trocar de aba antes de salvar não perde o que foi digitado em Lembrete/Evento
 * (o rascunho fica neste componente; só o tipo muda).
 */
export function AgendaEntryDialog({ kind, preset, editing, professionals, onSwitch, onClose }: {
  kind: EntryKind;
  preset: { date: string; time?: string; professionalId?: string };
  editing?: AgendaEntry;
  professionals: Professional[];
  onSwitch: (to: "appointment" | "block") => void;
  onClose: () => void;
}) {
  const run = useAction();
  const [k, setK] = useState<EntryKind>(kind);
  const [title, setTitle] = useState(editing?.title ?? "");
  const [date, setDate] = useState(editing?.date ?? preset.date);
  const [allDay, setAllDay] = useState(editing?.allDay ?? false);
  const [time, setTime] = useState(editing?.time ?? preset.time ?? "");
  const [endTime, setEndTime] = useState(editing?.endTime ?? "");
  const [pro, setPro] = useState(editing?.professionalId ?? preset.professionalId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);

  const save = async () => {
    try { checkEntry({ kind: k, title, date, time, endTime, allDay, professionalId: pro }); } catch (e) { setError((e as Error).message); return; }
    setError(null);
    await run(() => api.entries.save({ id: editing?.id, kind: k, title, date, time, endTime, allDay, professionalId: pro }), editing ? "Item atualizado." : k === "reminder" ? "Lembrete criado." : "Evento criado.");
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={editing ? "Editar item" : "Novo compromisso"} subtitle="Lembretes e eventos não ocupam o horário de pacientes."
      footer={<>
        {editing ? (confirmDel
          ? <Button variant="danger" onClick={async () => { await run(() => api.entries.remove(editing.id), "Item excluído."); onClose(); }}>Confirmar exclusão</Button>
          : <Button variant="danger" onClick={() => setConfirmDel(true)}><Trash2 aria-hidden className="size-4" />Excluir</Button>) : <span />}
        <span className="flex flex-wrap gap-2">{editing && <Button variant="ghost" onClick={async () => { await run(() => api.entries.toggle(editing.id), editing.completed ? "Reaberto." : "Concluído."); onClose(); }}>{editing.completed ? "Reabrir" : "Marcar como concluído"}</Button>}<Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={save}>Salvar</Button></span>
      </>}>
      {!editing && <Segmented label="Tipo de compromisso" value={k} onChange={(v) => (v === "appointment" || v === "block" ? onSwitch(v) : setK(v))} options={TABS} />}
      <div className="mt-4 space-y-3">
        <Field label="Título" error={error && /título/i.test(error) ? error : undefined}>{(id, d) => <Input id={id} aria-describedby={d} maxLength={MAX_TITLE} autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder={k === "reminder" ? "Ex.: ligar para o laboratório" : "Ex.: curso de atualização"} />}</Field>
        <Field label="Data">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />Dia inteiro</label>
        {!allDay && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={k === "event" ? "Início" : "Horário (opcional)"}>{(id) => <Input id={id} type="time" value={time} onChange={(e) => setTime(e.target.value)} />}</Field>
            <Field label="Fim (opcional)">{(id) => <Input id={id} type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />}</Field>
          </div>
        )}
        {professionals.length > 0 && <Field label="Profissional (opcional)">{(id) => <Select id={id} value={pro} onChange={(e) => setPro(e.target.value)}><option value="">Todos / sem profissional</option>{professionals.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>}</Field>}
        {error && !/título/i.test(error) && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Modal>
  );
}
