import { Stethoscope, Armchair, Clock3 } from "lucide-react";
import type { NowSummary } from "@/lib/agenda-now";
import { plural } from "@/lib/format";

/** Faixa "agora na clínica" no topo do Dia de hoje: quem está na cadeira, quem espera na recepção e o próximo paciente. */
export function AgendaNow({ s }: { s: NowSummary }) {
  const list = (n: string[]) => (n.length > 2 ? `${n.slice(0, 2).join(", ")} +${n.length - 2}` : n.join(", "));
  const idle = !s.inChair.length && !s.waiting.length && !s.next && !s.late;
  if (idle) return null;
  return (
    <section aria-label="Agora na clínica" className="flex flex-wrap gap-x-5 gap-y-1.5 border-b border-border bg-surface-200 px-4 py-2.5 text-sm">
      <p className="flex min-w-0 items-center gap-1.5"><Stethoscope aria-hidden className="size-4 shrink-0 text-brand" /><span className="text-ink-muted">Na cadeira:</span> <strong className="min-w-0 truncate">{s.inChair.length ? list(s.inChair) : "ninguém"}</strong></p>
      <p className="flex min-w-0 items-center gap-1.5"><Armchair aria-hidden className="size-4 shrink-0 text-warning" /><span className="text-ink-muted">Aguardando:</span> <strong className="min-w-0 truncate">{s.waiting.length ? `${s.waiting.length} · ${list(s.waiting)}` : "ninguém"}</strong></p>
      <p className="flex min-w-0 items-center gap-1.5"><Clock3 aria-hidden className="size-4 shrink-0 text-ink-muted" /><span className="text-ink-muted">Próximo:</span> <strong className="min-w-0 truncate">{s.next ? `${s.next.time} ${s.next.name}` : "nenhum hoje"}</strong></p>
      {s.late > 0 && <p className="text-warning font-semibold">{plural(s.late, "atrasado, sem chegada", "atrasados, sem chegada")}</p>}
    </section>
  );
}
