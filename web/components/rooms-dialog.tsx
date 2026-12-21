"use client";

import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import type { Room } from "@/lib/types";
import { MAX_ROOM_NAME } from "@/lib/rooms";
import { api } from "@/lib/store";
import { Badge, Button, Field, Input, Modal } from "./ui";
import { useAction, useToast } from "./toast";

/** Cadastro de salas e cadeiras da agenda. Só o dono abre. Prefira inativar a excluir: o histórico guarda a sala. */
export function RoomsDialog({ rooms, onClose }: { rooms: Room[]; onClose: () => void }) {
  const run = useAction();
  const toast = useToast();
  const [editing, setEditing] = useState<string | null>(null); // id, ou "new"
  const [name, setName] = useState("");
  const [active, setActive] = useState(true);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [tried, setTried] = useState(false);

  const edit = (r?: Room) => { setEditing(r?.id ?? "new"); setName(r?.name ?? ""); setActive(r?.active ?? true); setTried(false); };
  const save = async () => {
    setTried(true);
    if (!name.trim()) return;
    try {
      await api.rooms.save({ id: editing && editing !== "new" ? editing : undefined, name, active });
      toast("Sala salva.");
      setEditing(null);
    } catch (e) { toast(e instanceof Error ? e.message : "Não foi possível salvar.", "error"); }
  };

  return (
    <Modal open onClose={onClose} title="Salas e cadeiras" subtitle="Duas consultas não ocupam a mesma sala ao mesmo tempo."
      footer={<><span /><Button variant="ghost" onClick={onClose}>Fechar</Button></>}>
      <ul className="space-y-2">
        {rooms.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border border-border px-3 py-2">
            <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
            {!r.active && <Badge>Inativa</Badge>}
            {confirmDel === r.id ? (
              <>
                <span className="text-xs text-ink-muted">Os agendamentos ficam, sem sala. Para guardar o histórico, prefira inativar.</span>
                <Button size="sm" variant="danger" onClick={async () => { await run(() => api.rooms.remove(r.id), "Sala excluída."); setConfirmDel(null); }}>Excluir</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmDel(null)}>Manter</Button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => edit(r)} aria-label={`Editar ${r.name}`} className="grid size-10 place-items-center rounded-md hover:bg-surface-300"><Pencil aria-hidden className="size-4" /></button>
                <button type="button" onClick={() => setConfirmDel(r.id)} aria-label={`Excluir ${r.name}`} className="grid size-10 place-items-center rounded-md text-danger hover:bg-danger-soft"><Trash2 aria-hidden className="size-4" /></button>
              </>
            )}
          </li>
        ))}
        {!rooms.length && <li className="text-sm text-ink-muted">Nenhuma sala ainda. Sem salas, a agenda só controla o horário de cada profissional.</li>}
      </ul>
      {editing === null
        ? <Button className="mt-4" variant="secondary" onClick={() => edit()}>Nova sala</Button>
        : (
          <form className="mt-4 space-y-3 rounded-md border border-border-strong p-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <p className="text-sm font-semibold">{editing === "new" ? "Nova sala" : "Editar sala"}</p>
            <Field label="Nome" error={tried && !name.trim() ? "Informe o nome." : undefined}>
              {(id, d) => <Input id={id} aria-describedby={d} maxLength={MAX_ROOM_NAME} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Sala 1 ou Cadeira 2" />}
            </Field>
            <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={active} onChange={(e) => setActive(e.target.checked)} />Ativa (recebe novas reservas)</label>
            <div className="flex gap-2"><Button type="submit">Salvar</Button><Button type="button" variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button></div>
          </form>
        )}
    </Modal>
  );
}
