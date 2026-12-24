"use client";

import { useState } from "react";
import { Trash2, TriangleAlert } from "lucide-react";
import { api, useDb, isReadOnly } from "@/lib/store";
import { FRIDGE_MAX, FRIDGE_MIN, parseTemp, tempOk } from "@/lib/hof-records";
import { dateBR, todayISO } from "@/lib/format";
import { Button, Card, Field, Input, PageSkeleton } from "./ui";
import { useAction } from "./toast";

type Fridge = { name: string; thermometer?: string };
type Temp = { fridgeId: string; day: string; celsius: number };

export function HofGeladeira() {
  const db = useDb();
  const run = useAction();
  const [name, setName] = useState("");
  const [thermo, setThermo] = useState("");
  const [fridgeId, setFridgeId] = useState<string>();
  const [value, setValue] = useState("");
  const [day, setDay] = useState(todayISO());
  if (!db) return <PageSkeleton />;
  const readOnly = isReadOnly(db);
  const fridges = (db.hofRecords ?? []).filter((r) => r.kind === "fridge");
  const current = fridges.find((f) => f.id === fridgeId) ?? fridges[0];
  const temps = (db.hofRecords ?? []).filter((r) => r.kind === "temp" && (r.data as unknown as Temp).fridgeId === current?.id)
    .sort((a, b) => (b.data as unknown as Temp).day.localeCompare((a.data as unknown as Temp).day) || b.createdAt.localeCompare(a.createdAt));
  const c = parseTemp(value);

  return (
    <div className="mx-auto max-w-xl space-y-4">
      {!fridges.length ? (
        <Card className="space-y-3">
          <h2 className="font-semibold">Cadastrar geladeira</h2>
          <Field label="Nome ou local">{(id) => <Input id={id} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Geladeira da sala 2" />}</Field>
          <Field label="Tipo de termômetro (opcional)">{(id) => <Input id={id} value={thermo} maxLength={80} onChange={(e) => setThermo(e.target.value)} placeholder="Ex.: máxima e mínima" />}</Field>
          <Button disabled={!name.trim() || readOnly} onClick={() => void run(async () => { await api.hofRecords.add("fridge", { name: name.trim(), ...(thermo.trim() ? { thermometer: thermo.trim() } : {}) } satisfies Fridge); setName(""); setThermo(""); return true; }, "Geladeira cadastrada.")}>Salvar geladeira</Button>
        </Card>
      ) : (
        <>
          {fridges.length > 1 && (
            <Field label="Geladeira">{(id) => <select id={id} className="h-11 w-full rounded-md border border-border-strong bg-surface-200 px-3" value={current?.id} onChange={(e) => setFridgeId(e.target.value)}>{fridges.map((f) => <option key={f.id} value={f.id}>{(f.data as unknown as Fridge).name}</option>)}</select>}</Field>
          )}
          <Card className="space-y-3">
            <h2 className="font-semibold">Registrar temperatura · {(current.data as unknown as Fridge).name}</h2>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Data">{(id) => <Input id={id} type="date" value={day} max={todayISO()} onChange={(e) => setDay(e.target.value)} />}</Field>
              <Field label="Temperatura (°C)" error={value && c === null ? "Digite só números, como 5,5." : undefined}>{(id, d) => <Input id={id} aria-describedby={d} inputMode="decimal" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} />}</Field>
            </div>
            {c !== null && !tempOk(c) && <p role="alert" className="flex items-start gap-2 text-sm font-semibold text-danger"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />Fora da faixa de {FRIDGE_MIN} a {FRIDGE_MAX} °C. Confira os frascos guardados e a geladeira.</p>}
            <Button disabled={c === null || !day || readOnly} onClick={() => void run(async () => { await api.hofRecords.add("temp", { fridgeId: current.id, day, celsius: c! } satisfies Temp); setValue(""); return true; }, "Temperatura registrada.")}>Registrar</Button>
          </Card>
          <Card>
            <h2 className="font-semibold">Registros</h2>
            {!temps.length ? <p className="mt-2 text-sm text-ink-muted">Nenhuma temperatura registrada.</p> : (
              <ul className="mt-2 divide-y divide-border">
                {temps.map((r) => {
                  const t = r.data as unknown as Temp, ok = tempOk(t.celsius);
                  return (
                    <li key={r.id} className="flex items-center justify-between gap-2 py-2 text-sm tabular-nums">
                      <span>{dateBR(t.day)}</span>
                      <span className={ok ? "font-semibold" : "font-semibold text-danger"}>{String(t.celsius).replace(".", ",")} °C{ok ? "" : " · fora da faixa"}</span>
                      <Button size="sm" variant="ghost" aria-label={`Excluir registro de ${dateBR(t.day)}`} disabled={readOnly} onClick={() => void run(() => api.hofRecords.remove(r.id), "Registro excluído.")}><Trash2 aria-hidden className="size-3.5" /></Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </>
      )}
      {fridges.length > 0 && <Button variant="ghost" size="sm" disabled={readOnly} onClick={() => void run(() => api.hofRecords.remove(current.id), "Geladeira excluída.")}>Excluir esta geladeira (os registros dela ficam)</Button>}
    </div>
  );
}
