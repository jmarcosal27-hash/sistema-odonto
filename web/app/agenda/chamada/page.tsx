"use client";

import { useState } from "react";
import Link from "next/link";
import { Megaphone, Monitor } from "lucide-react";
import { useDb, useRemoteState } from "@/lib/store";
import { tvClear, tvPublish } from "@/lib/tv-cloud";
import { useToast } from "@/components/toast";
import { TvPairingCard } from "@/components/tv-pairing-card";
import { makeCall, canCall, type CallMode } from "@/lib/agenda-calls";
import { todayISO } from "@/lib/format";
import { useCalls } from "@/lib/use-calls";
import { Button, Card, Empty, PageSkeleton, Segmented } from "@/components/ui";
import { AgendaTabs } from "@/components/agenda-tabs";
import { CallDisplay } from "@/components/call-display";

export default function Page() {
  const db = useDb();
  const { calls, add, clear } = useCalls();
  const remote = useRemoteState();
  const toast = useToast();
  const clinicId = remote?.status === "ready" && (remote.session.role === "owner" || remote.session.role === "receptionist") ? remote.session.clinicId : null;
  const [mode, setMode] = useState<CallMode>("name");
  if (!db) return <PageSkeleton />;
  const waiting = db.appointments.filter((a) => a.date === todayISO() && a.patientId && canCall(a.status)).sort((a, b) => (a.time ?? "").localeCompare(b.time ?? ""));
  const call = (id: string) => {
    const a = db.appointments.find((x) => x.id === id)!;
    const p = db.patients.find((x) => x.id === a.patientId);
    const place = db.rooms.find((r) => r.id === a.roomId)?.name ?? db.professionals.find((x) => x.id === a.professionalId)?.name;
    let made: ReturnType<typeof makeCall> | undefined;
    add((seq) => (made = makeCall({ id: a.id, seq, fullName: p?.fullName ?? "", mode, place, at: new Date().toISOString() })));
    // TV em outro aparelho: só o conteúdo público (PublicCall) vai para a nuvem.
    if (clinicId && made) tvPublish(clinicId, made).catch((e) => toast(e instanceof Error ? `A TV não recebeu a chamada: ${e.message}` : "A TV não recebeu a chamada.", "error"));
  };
  return (
    <div className="space-y-4">
      <AgendaTabs />
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-lg font-semibold">Chamada de pacientes</h1>
          <Link href="/agenda/chamada/painel" target="_blank" className="inline-flex h-11 items-center gap-2 rounded-md border border-border-strong px-3 text-sm font-semibold hover:bg-surface-300"><Monitor aria-hidden className="size-4" />Abrir painel da TV</Link>
        </div>
        <Segmented label="Como chamar" value={mode} onChange={setMode} options={[{ value: "name", label: "Primeiro nome + inicial" }, { value: "ticket", label: "Só senha" }]} />
        <p className="text-xs text-ink-muted">A TV mostra apenas o nome reduzido (ou a senha) e a sala. Nunca telefone, CPF, procedimento ou observações. Chamar não altera a situação do paciente. Para a TV em outro aparelho, use “TV em outro aparelho” abaixo; a aba “Abrir painel da TV” funciona só neste navegador.</p>
        {waiting.length === 0 ? <Empty title="Ninguém aguardando" body="Pacientes marcados como “Aguardando” na agenda aparecem aqui." /> : (
          <ul className="space-y-1">{waiting.map((a) => (
            <li key={a.id} className="flex min-h-12 items-center justify-between gap-3 rounded-md border border-border px-3">
              <span className="min-w-0"><span className="block truncate text-sm font-semibold">{db.patients.find((p) => p.id === a.patientId)?.fullName}</span><span className="text-xs text-ink-muted tabular-nums">{a.time ?? "sem horário"}</span></span>
              <Button type="button" onClick={() => call(a.id)}><Megaphone aria-hidden className="size-4" />{calls.some((c) => c.id === a.id) ? "Chamar de novo" : "Chamar"}</Button>
            </li>))}</ul>
        )}
      </Card>
      <TvPairingCard />
      <Card className="space-y-2 p-4">
        <div className="flex items-center justify-between"><h2 className="text-sm font-semibold">Pré-visualização do painel</h2><button type="button" onClick={() => { clear(); if (clinicId) tvClear(clinicId).catch(() => toast("A TV pareada não foi limpa.", "error")); }} disabled={!calls.length} className="h-11 rounded-md px-3 text-sm font-semibold hover:bg-surface-300 disabled:opacity-40">Limpar chamadas</button></div>
        <CallDisplay calls={calls} />
      </Card>
    </div>
  );
}
