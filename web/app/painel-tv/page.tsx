"use client";

import { useEffect, useState } from "react";
import { REMOTE } from "@/lib/supabase/client";
import { tvPoll } from "@/lib/tv-cloud";
import { POLL_MS, formatCode, type TvView } from "@/lib/tv-pairing";
import { CallDisplay } from "@/components/call-display";

/**
 * Painel para a TV da sala de espera, em outro aparelho (sem login). Mostra um código para a recepção digitar
 * (Agenda → Chamada → Parear TV) e, depois de pareada, só as chamadas públicas. Nunca dados de paciente.
 */
export default function Page() {
  const [view, setView] = useState<TvView | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!REMOTE) return;
    let stop = false, timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try { const v = await tvPoll(); if (!stop) { setView(v); setError(null); } }
      catch (e) { if (!stop) setError(e instanceof Error ? e.message : "Sem conexão."); }
      if (!stop) timer = setTimeout(tick, POLL_MS);
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, []);

  if (!REMOTE) return <main className="grid min-h-dvh place-items-center bg-ink p-8 text-center text-surface-200"><p className="max-w-xl text-2xl">O painel de TV em outro aparelho precisa da conta na nuvem. No modo demonstração, abra o painel no mesmo navegador da recepção (Agenda → Chamada).</p></main>;
  return (
    <main className="grid min-h-dvh bg-ink p-4 text-surface-200">
      {view?.kind === "paired" ? <div className="grid content-center gap-3"><CallDisplay calls={view.calls} />{error && <p role="status" className="text-center text-lg text-warning">Sem conexão. Tentando de novo…</p>}</div> : (
        <div className="grid place-content-center gap-6 text-center" role="region" aria-label="Pareamento da TV">
          {view?.kind === "pending" ? (
            <>
              <p className="text-2xl opacity-80">Na recepção, abra Agenda → Chamada → Parear TV e digite o código:</p>
              <p className="text-7xl font-bold tracking-widest tabular-nums sm:text-8xl" aria-label={`Código ${formatCode(view.code).split("").join(" ")}`}>{formatCode(view.code)}</p>
              <p className="text-lg opacity-70">O código vale 10 minutos e muda sozinho.</p>
            </>
          ) : <p className="text-3xl opacity-80">{error ?? "Conectando…"}</p>}
          {error && view && <p role="status" className="text-lg text-warning">Sem conexão. Tentando de novo…</p>}
        </div>
      )}
    </main>
  );
}
