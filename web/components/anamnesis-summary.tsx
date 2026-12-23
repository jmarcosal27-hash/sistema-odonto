"use client";

import { ClipboardCheck } from "lucide-react";
import { buildSummary } from "@/lib/anamnesis-model";
import type { AnamnesisAnswer, AnamnesisQuestion, AnamnesisSummaryKey } from "@/lib/types";
import { Badge } from "./ui";

export const SUMMARY_KEY_LABELS: Record<AnamnesisSummaryKey, string> = {
  alergia: "Alergias",
  pressao: "Pressão",
  diabetes: "Diabetes",
  cardiaco: "Coração",
  anticoagulante: "Remédio para afinar o sangue",
  medicamentos: "Medicamentos em uso",
  gestacao: "Gravidez ou amamentação",
};

const STATUS: Record<"yes" | "unknown" | "private", { label: string; tone: "warning" | "info" | "accent" }> = {
  yes: { label: "Sim", tone: "warning" },
  unknown: { label: "Não sei", tone: "info" },
  private: { label: "Conversa reservada", tone: "accent" },
};

/** A resposta guardada não tem summaryKey: o mapa vem do modelo (perguntas com a mesma id). */
export const summaryKeysOf = (questions: AnamnesisQuestion[] | undefined): Record<string, AnamnesisSummaryKey> =>
  Object.fromEntries((questions ?? []).flatMap((q) => (q.summaryKey ? [[q.id, q.summaryKey] as const] : [])));

/** Quadro "Para conferir antes do atendimento". Só organiza o que o paciente informou. */
export function AnamnesisSummary({ answers, summaryKeys, className }: { answers: AnamnesisAnswer[]; summaryKeys: Record<string, AnamnesisSummaryKey>; className?: string }) {
  const { items, pendingKeys } = buildSummary(answers, summaryKeys);
  if (!Object.keys(summaryKeys).length) return null; // modelo sem chaves (antigo): nada para conferir
  return (
    <section aria-label="Para conferir antes do atendimento" className={`rounded-md border border-border bg-surface-100 px-3 py-3 text-sm ${className ?? ""}`}>
      <h4 className="flex items-center gap-2 font-semibold"><ClipboardCheck aria-hidden className="size-4 shrink-0 text-brand" />Para conferir antes do atendimento</h4>
      {items.length > 0 ? (
        <ul className="mt-2 space-y-2">
          {items.map((i) => (
            <li key={i.questionId}>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-medium">{SUMMARY_KEY_LABELS[i.key]}</span>
                <Badge tone={STATUS[i.status].tone}>{STATUS[i.status].label}</Badge>
              </span>
              <span className="mt-0.5 block min-w-0 break-words text-ink-muted">{i.detail ? i.detail : i.text}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-ink-muted">Nada a conferir até agora nas respostas.</p>
      )}
      {pendingKeys.length > 0 && (
        <p className="mt-2 font-medium">Faltou responder: <span className="font-normal text-ink-muted">{pendingKeys.map((k) => SUMMARY_KEY_LABELS[k]).join(", ")}</span></p>
      )}
      <p className="mt-2 text-xs text-ink-muted">Informado pelo paciente. Não é diagnóstico nem orientação de conduta.</p>
    </section>
  );
}
