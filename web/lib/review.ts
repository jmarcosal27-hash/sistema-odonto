// Regra pura de revisão clínica dos modelos (anamnese e orientações). Sem imports de valor: o teste roda direto no Node.
// Revisado = tem quem revisou e quando. Mudar o conteúdo do modelo derruba a revisão; salvar sem mudar mantém.

/** Chave estável do modelo de anamnese padrão v2 (índice único parcial no banco). */
export const ANAMNESE_V2_KEY = "padrao_v2";

export interface ReviewStamp { reviewedBy?: string; reviewedAt?: string }

export const isReviewed = (t: ReviewStamp | null | undefined) => !!(t?.reviewedBy?.trim() && t?.reviewedAt?.trim());

/** Comparação estrutural estável (ordem das chaves não importa; `undefined` e ausente são iguais). */
export function sameContent(a: unknown, b: unknown): boolean {
  return canon(a) === canon(b);
}

function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canon(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v) ?? "null";
}

/**
 * Carimbo de revisão depois de salvar: sem mudança de conteúdo preserva o que já estava gravado;
 * com mudança limpa (volta a "não revisado"). Nunca aceita carimbo de fora: só `approve` carimba.
 */
export function reviewAfterSave(previous: ReviewStamp | undefined, contentChanged: boolean): { reviewedBy?: string; reviewedAt?: string } {
  if (contentChanged || !isReviewed(previous)) return {};
  return { reviewedBy: previous!.reviewedBy, reviewedAt: previous!.reviewedAt };
}

/** Carimbo novo; recusa revisor vazio ou longo demais (a coluna aceita até 120). */
export function makeStamp(reviewer: string, now: string): { reviewedBy: string; reviewedAt: string } {
  const by = (reviewer ?? "").trim();
  if (!by) throw new Error("Informe quem está revisando o modelo.");
  if (by.length > 120) throw new Error("O nome de quem revisou é longo demais (máximo 120 letras).");
  return { reviewedBy: by, reviewedAt: now };
}

/**
 * Situação de revisão de um documento de orientação.
 * ENTREGUE: vale só o selo copiado no momento da entrega (editar/revisar/apagar o modelo depois não muda o documento); sem selo = não revisado.
 * RASCUNHO: vale o modelo atual; sem modelo (apagado) não dá para conferir, então conta como não revisado.
 */
export function recordReviewState(
  r: { deliveredAt?: string; templateReviewedBy?: string; templateReviewedAt?: string },
  currentTemplate: ReviewStamp | undefined | null,
): { unreviewed: boolean; by?: string; at?: string } {
  const src = r.deliveredAt ? { reviewedBy: r.templateReviewedBy, reviewedAt: r.templateReviewedAt } : currentTemplate;
  return isReviewed(src) ? { unreviewed: false, by: src!.reviewedBy, at: src!.reviewedAt } : { unreviewed: true };
}
