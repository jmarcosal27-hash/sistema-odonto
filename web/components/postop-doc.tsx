"use client";

import { useState } from "react";
import { CircleAlert, Info, TriangleAlert, Ban, Check } from "lucide-react";
import { MAX_BLOCK_TEXT, groupBlocks } from "@/lib/postop";
import { recordReviewState } from "@/lib/review";
import type { PostopBlock, PostopBlockKind, PostopRecord } from "@/lib/types";
import { Button, Textarea, cx } from "./ui";

export const POSTOP_FOOTER = "Orientações de apoio. Não substituem a consulta, o prontuário nem a receita.";
export const MEDICATION_LABEL = "Medicação prescrita (conforme a prescrição do seu dentista)";

const KIND_STYLE: Record<PostopBlockKind, { icon: typeof Check; label: string }> = {
  fazer: { icon: Check, label: "O que fazer" },
  evitar: { icon: Ban, label: "O que evitar" },
  procurar: { icon: TriangleAlert, label: "Procure o consultório se…" },
  informacao: { icon: Info, label: "Informações" },
};

/** Blocos do documento agrupados por período e tipo. "Procurar" tem caixa, ícone e rótulo próprios (nunca só cor). */
export function PostopBlocks({ blocks, print, onEdit, onRemove, disabled }: {
  blocks: PostopBlock[]; print?: boolean;
  onEdit?: (id: string, text: string) => string | null;
  onRemove?: (id: string) => void;
  disabled?: boolean;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const groups = groupBlocks(blocks.filter((b) => b && typeof b.text === "string" && b.text.trim()));
  const editable = !!onEdit && !print;
  if (!groups.length) return <p className="text-sm text-ink-muted">Nenhuma orientação neste documento.</p>;
  return (
    <div className="space-y-5">
      {groups.map((g) => (
        <section key={g.period} className="break-inside-avoid-page">
          <h4 className={cx("border-b pb-1 text-base font-bold", print ? "border-ink" : "border-border")}>{g.label}</h4>
          <div className="mt-2 space-y-3">
            {g.kinds.map((k) => {
              const { icon: Icon, label } = KIND_STYLE[k.kind];
              const alert = k.kind === "procurar";
              return (
                <div key={k.kind} className={cx(alert && (print ? "rounded-md border-2 border-ink p-3" : "rounded-md border-2 border-danger bg-danger-soft p-3"), "break-inside-avoid")}>
                  <p className={cx("flex items-center gap-1.5 text-sm font-bold", alert && !print && "text-danger")}>
                    <Icon aria-hidden className="size-4 shrink-0" />{label}
                  </p>
                  <ul className="mt-1.5 space-y-1.5">
                    {k.blocks.map((b) => (
                      <li key={b.id} className="text-sm">
                        {editable && editing === b.id ? (
                          <div className="space-y-2 rounded-md border border-border-strong bg-surface-100 p-2">
                            <label className="block text-xs font-semibold" htmlFor={`pb-${b.id}`}>Texto da orientação</label>
                            <Textarea id={`pb-${b.id}`} value={draft} maxLength={MAX_BLOCK_TEXT + 50} onChange={(e) => { setDraft(e.target.value); setError(null); }} />
                            <p className="text-xs text-ink-muted">{draft.trim().length}/{MAX_BLOCK_TEXT} letras</p>
                            {error && <p role="alert" className="text-xs font-semibold text-danger">{error}</p>}
                            <div className="flex flex-wrap gap-2">
                              <Button size="sm" onClick={() => { const err = onEdit!(b.id, draft); if (err) setError(err); else setEditing(null); }}>Salvar texto</Button>
                              <Button size="sm" variant="secondary" onClick={() => setEditing(null)}>Cancelar</Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-start justify-between gap-x-3">
                            <span className="min-w-0 flex-1 basis-56 break-words">{b.text}</span>
                            {editable && (
                              <span className="flex shrink-0 gap-1">
                                <button type="button" disabled={disabled} onClick={() => { setEditing(b.id); setDraft(b.text); setError(null); }} aria-label={`Editar texto: ${b.text.slice(0, 40)}`} className="inline-flex min-h-11 items-center px-2 text-xs font-semibold text-brand disabled:opacity-50">Editar texto</button>
                                <button type="button" disabled={disabled} onClick={() => onRemove?.(b.id)} aria-label={`Remover: ${b.text.slice(0, 40)}`} className="inline-flex min-h-11 items-center px-2 text-xs font-semibold text-danger disabled:opacity-50">Remover</button>
                              </span>
                            )}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Caixa da medicação transcrita pelo profissional. */
export function MedicationBox({ text, print }: { text: string; print?: boolean }) {
  return (
    <div className={cx("rounded-md border-2 p-3 break-inside-avoid", print ? "border-ink" : "border-brand bg-brand-soft")}>
      <p className="flex items-center gap-1.5 text-sm font-bold"><CircleAlert aria-hidden className="size-4 shrink-0" />{MEDICATION_LABEL}</p>
      <p className="mt-1 whitespace-pre-wrap break-words text-sm">{text}</p>
    </div>
  );
}


type ReviewDb = { postopTemplates?: { id: string; reviewedBy?: string; reviewedAt?: string }[] };

/** Situação de revisão do documento. Entregue: vale o selo copiado na entrega; rascunho: vale o modelo atual (ver recordReviewState). */
export function reviewInfo(db: ReviewDb, r: Pick<PostopRecord, "templateId" | "deliveredAt" | "templateReviewedBy" | "templateReviewedAt">) {
  const t = r.templateId ? (db.postopTemplates ?? []).find((x) => x.id === r.templateId) : undefined;
  return recordReviewState(r, t);
}

/** Documento sem revisão confirmada do modelo (deve levar a marca "não revisado"). */
export function isUnreviewed(db: ReviewDb, r: Pick<PostopRecord, "templateId" | "deliveredAt" | "templateReviewedBy" | "templateReviewedAt">) {
  return reviewInfo(db, r).unreviewed;
}
