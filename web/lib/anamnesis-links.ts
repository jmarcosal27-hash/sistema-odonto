// Links e consultas puras da folha imprimível da anamnese (sem React, sem rede).
import type { AnamnesisRecord } from "./types.ts";

export type PrintTarget = { recordId: string } | { blankTemplateId: string };

/** "/pacientes/<id>/anamnese/imprimir?ficha=<recordId>" (preenchida) ou "?branco=<templateId>" (em branco). */
export function anamnesisPrintHref(patientId: string, target: PrintTarget): string {
  const base = `/pacientes/${encodeURIComponent(patientId)}/anamnese/imprimir`;
  return "recordId" in target ? `${base}?ficha=${encodeURIComponent(target.recordId)}` : `${base}?branco=${encodeURIComponent(target.blankTemplateId)}`;
}

/** Lê a query da rota de impressão. `ficha` tem prioridade sobre `branco`; vazio ou ausente = null. */
export function parsePrintQuery(search: string): { recordId: string } | { blankTemplateId: string } | null {
  const p = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const ficha = p.get("ficha")?.trim();
  if (ficha) return { recordId: ficha };
  const branco = p.get("branco")?.trim();
  if (branco) return { blankTemplateId: branco };
  return null;
}

/** Número da revisão: 0 = ficha original; 1 = corrige a original; etc. Segue revisionOf com proteção contra ciclo. */
export function revisionNumber(records: Pick<AnamnesisRecord, "id" | "revisionOf">[], record: Pick<AnamnesisRecord, "id" | "revisionOf">): number {
  const byId = new Map(records.map((r) => [r.id, r]));
  const seen = new Set<string>([record.id]);
  let n = 0, cur = record.revisionOf;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    n++;
    cur = byId.get(cur)?.revisionOf;
  }
  return n;
}
