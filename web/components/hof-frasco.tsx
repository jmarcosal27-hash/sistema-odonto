"use client";

import { useEffect, useState } from "react";
import { Trash2, TriangleAlert } from "lucide-react";
import { api, useDb, isReadOnly } from "@/lib/store";
import { TOXIN_PRESETS } from "@/lib/toxin-presets";
import { VIAL_HOURS, leftText, vialDiscardAt, vialState, type VialData } from "@/lib/hof-records";
import { dateBR } from "@/lib/format";
import { Button, Card, Field, Input, PageSkeleton } from "./ui";
import { Chips } from "./hof-choices";
import { useAction } from "./toast";

export function HofFrasco() {
  const db = useDb();
  const run = useAction();
  const [brand, setBrand] = useState<string>();
  const [lot, setLot] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [now, setNow] = useState(() => new Date().toISOString());
  useEffect(() => { const t = setInterval(() => setNow(new Date().toISOString()), 30_000); return () => clearInterval(t); }, []);
  if (!db) return <PageSkeleton />;
  const readOnly = isReadOnly(db);
  const vials = (db.hofRecords ?? []).filter((r) => r.kind === "vial").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const ok = !!brand && lot.trim().length > 0 && !readOnly;
  const save = () => run(async () => {
    const data: VialData = { brand: brand!, lot: lot.trim().slice(0, 60), expiresOn, openedAt: new Date().toISOString() };
    await api.hofRecords.add("vial", data);
    setBrand(undefined); setLot(""); setExpiresOn("");
    return true;
  }, "Frasco registrado.");

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Card className="space-y-3">
        <h2 className="font-semibold">Abrir novo frasco</h2>
        <Chips label="Marca" value={brand} onChange={setBrand} options={TOXIN_PRESETS.map((b) => ({ value: b.name, label: b.name }))} />
        <Field label="Lote">{(id) => <Input id={id} value={lot} maxLength={60} autoComplete="off" onChange={(e) => setLot(e.target.value)} />}</Field>
        <Field label="Validade do frasco (opcional)">{(id) => <Input id={id} type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} />}</Field>
        <p className="text-sm text-ink-muted">A data e a hora da reconstituição são registradas agora, ao confirmar.</p>
        <Button size="lg" disabled={!ok} onClick={() => void save()}>Registrar reconstituição agora</Button>
      </Card>

      <Card>
        <h2 className="font-semibold">Frascos registrados</h2>
        {!vials.length ? <p className="mt-2 text-sm text-ink-muted">Nenhum frasco registrado.</p> : (
          <ul className="mt-2 divide-y divide-border">
            {vials.map((r) => {
              const v = r.data as unknown as VialData, st = vialState(v.openedAt, now);
              return (
                <li key={r.id} className="space-y-1 py-3 text-sm">
                  <p className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold">{v.brand} · lote {v.lot}</span>
                    <Button size="sm" variant="ghost" disabled={readOnly} onClick={() => void run(() => api.hofRecords.remove(r.id), "Registro excluído.")}><Trash2 aria-hidden className="size-3.5" />Excluir</Button></p>
                  <p className="text-ink-muted">Reconstituído em {dateBR(v.openedAt.slice(0, 10))} às {new Date(v.openedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}{v.expiresOn ? ` · validade do frasco ${dateBR(v.expiresOn)}` : ""}</p>
                  {st.expired
                    ? <p className="flex items-center gap-2 font-semibold text-danger"><TriangleAlert aria-hidden className="size-4" />Passou de {VIAL_HOURS} horas. Não use.</p>
                    : <p className="font-semibold">Use em até {leftText(st.minutesLeft)} <span className="font-normal text-ink-muted">(até {new Date(vialDiscardAt(v.openedAt)).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })})</span></p>}
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-xs text-ink-muted">Prazo de {VIAL_HOURS} horas é a orientação geral; confira na bula da sua marca.</p>
      </Card>
    </div>
  );
}
