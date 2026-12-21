"use client";

import type { PublicCall } from "@/lib/agenda-calls";

/** Painel da TV: tipografia grande, contraste alto, sem som e sem animação obrigatória. Só conteúdo público. */
export function CallDisplay({ calls }: { calls: PublicCall[] }) {
  const [last, ...history] = calls;
  return (
    <div className="grid min-h-[70vh] content-center gap-8 rounded-lg bg-ink p-8 text-center text-surface-200" role="region" aria-label="Painel de chamada">
      {last ? (
        <div aria-live="assertive" aria-atomic="true">
          <p className="text-xl opacity-80">Chamando</p>
          <p className="my-4 text-7xl font-bold leading-tight sm:text-8xl">{last.label}</p>
          {last.place && <p className="text-4xl font-semibold">{last.place}</p>}
        </div>
      ) : <p className="text-3xl opacity-80">Aguardando chamadas</p>}
      {history.length > 0 && (
        <div>
          <p className="mb-2 text-lg opacity-70">Últimas chamadas</p>
          <ul className="flex flex-wrap justify-center gap-x-8 gap-y-2 text-2xl">{history.slice(0, 4).map((c) => <li key={c.id}>{c.label}{c.place ? ` · ${c.place}` : ""}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
