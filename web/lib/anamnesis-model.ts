// Lógica pura da Anamnese v2 (sem React, sem rede).
import type { AnamnesisAnswer, AnamnesisChoice, AnamnesisContext, AnamnesisQuestion, AnamnesisSectionId, AnamnesisSummaryKey, AnamnesisTemplate } from "./types.ts";
// Cópia local de choiceOf (catalog.ts importa sem extensão e não roda no teste com strip-types).
const choiceOf = (a: AnamnesisAnswer): AnamnesisChoice | undefined => a.answer ?? (a.yes === true ? "yes" : a.yes === false ? "no" : undefined);

export const SECTION_ORDER: AnamnesisSectionId[] = ["identificacao", "motivo", "alergias_medicamentos", "coracao_sangue", "saude_geral", "saude_bucal", "habitos"];

export const SECTION_LABELS: Record<AnamnesisSectionId, string> = {
  identificacao: "Identificação",
  motivo: "Motivo da consulta",
  alergias_medicamentos: "Alergias e medicamentos",
  coracao_sangue: "Coração, pressão e sangue",
  saude_geral: "Saúde geral",
  saude_bucal: "Saúde da boca",
  habitos: "Hábitos",
};

export const OTHER_LABEL = "Outras perguntas";

/** Ordem fixa do quadro "Para conferir antes do atendimento". */
export const SUMMARY_ORDER: AnamnesisSummaryKey[] = ["alergia", "pressao", "diabetes", "cardiaco", "anticoagulante", "medicamentos", "gestacao"];

export interface QuestionGroup { section: AnamnesisSectionId | null; label: string; questions: AnamnesisQuestion[] }

/** Agrupa na ordem das seções; sem seção vai para "Outras perguntas" no fim (ficha antiga = um grupo só). */
export function groupBySection(questions: AnamnesisQuestion[]): QuestionGroup[] {
  const groups: QuestionGroup[] = SECTION_ORDER
    .map((s) => ({ section: s as AnamnesisSectionId | null, label: SECTION_LABELS[s], questions: questions.filter((q) => q.section === s) }))
    .filter((g) => g.questions.length > 0);
  const others = questions.filter((q) => !q.section || !SECTION_ORDER.includes(q.section));
  if (others.length > 0) groups.push({ section: null, label: OTHER_LABEL, questions: others });
  return groups;
}

/** Mantém perguntas sem contexts ou com interseção; core nunca sai. */
export function filterByContext(questions: AnamnesisQuestion[], contexts: AnamnesisContext[]): AnamnesisQuestion[] {
  return questions.filter((q) => q.core === true || !q.contexts || q.contexts.length === 0 || q.contexts.some((c) => contexts.includes(c)));
}

export interface SummaryItem { key: AnamnesisSummaryKey; questionId: string; text: string; status: "yes" | "unknown" | "private"; detail?: string }
export interface Summary { items: SummaryItem[]; pendingKeys: AnamnesisSummaryKey[] }

/**
 * Quadro de conferência. O AnamnesisAnswer guardado não tem summaryKey, então a chave vem do
 * mapa opcional questionId→summaryKey (montado a partir do modelo); sem mapa, usa um campo
 * `summaryKey` na própria resposta, se existir. Só organiza o que o paciente respondeu:
 * nunca gera texto de diagnóstico ou conduta.
 */
export function buildSummary(answers: AnamnesisAnswer[], summaryKeys?: Record<string, AnamnesisSummaryKey>): Summary {
  const keyOf = (a: AnamnesisAnswer): AnamnesisSummaryKey | undefined =>
    summaryKeys?.[a.questionId] ?? (a as AnamnesisAnswer & { summaryKey?: AnamnesisSummaryKey }).summaryKey;
  const items: SummaryItem[] = [];
  const pending = new Set<AnamnesisSummaryKey>();
  for (const a of answers) {
    const key = keyOf(a);
    if (!key) continue;
    const c = choiceOf(a);
    if (c === "yes" || c === "unknown" || c === "private") items.push({ key, questionId: a.questionId, text: a.text, status: c, ...(a.detail ? { detail: a.detail } : {}) });
    else if (!c && a.kind === "yesno") pending.add(key);
  }
  const rank = (k: AnamnesisSummaryKey) => SUMMARY_ORDER.indexOf(k);
  items.sort((x, y) => rank(x.key) - rank(y.key)); // sort estável: mantém a ordem da ficha dentro da mesma chave
  return { items, pendingKeys: SUMMARY_ORDER.filter((k) => pending.has(k)) };
}

/** Compatível com o atual: resposta "sim" em pergunta marcada como alerta. */
export const alertsOf = (answers: AnamnesisAnswer[]): AnamnesisAnswer[] => answers.filter((a) => a.alert && choiceOf(a) === "yes");

export interface Progress { answered: number; total: number; bySection: Record<string, { answered: number; total: number }> }

/** Perguntas de sim/não contam com escolha; texto conta quando tem conteúdo. bySection usa "outras" para perguntas sem seção. */
export function progress(answers: AnamnesisAnswer[], questions: AnamnesisQuestion[]): Progress {
  const byId = new Map(answers.map((a) => [a.questionId, a]));
  const out: Progress = { answered: 0, total: questions.length, bySection: {} };
  for (const q of questions) {
    const a = byId.get(q.id);
    const done = !!a && (q.kind === "yesno" ? !!choiceOf(a) : !!a.detail?.trim());
    const s = q.section && SECTION_ORDER.includes(q.section) ? q.section : "outras";
    const b = (out.bySection[s] ??= { answered: 0, total: 0 });
    b.total++;
    if (done) { b.answered++; out.answered++; }
  }
  return out;
}

export function templateReviewState(t: Pick<AnamnesisTemplate, "reviewedBy" | "reviewedAt">): "reviewed" | "draft" {
  return t.reviewedBy?.trim() && t.reviewedAt?.trim() ? "reviewed" : "draft";
}

/** Minúsculas, sem acento, sem pontuação, espaços colapsados. */
export function normalizeQuestionText(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

export interface Migration { questions: AnamnesisQuestion[]; added: AnamnesisQuestion[]; kept: AnamnesisQuestion[]; custom: AnamnesisQuestion[] }

/**
 * Proposta de atualização do modelo da clínica para o padrão novo.
 * - pergunta antiga que casa (texto normalizado) com uma nova: vira a nova, mantendo o id antigo (respostas antigas seguem ligadas) -> kept
 * - nova sem par: entra -> added
 * - antiga sem par (personalizada): fica no fim; sem seção, vai para "saude_geral" -> custom
 * Idempotente: reaplicar sobre o resultado devolve as mesmas perguntas.
 */
export function migrateTemplateQuestions(oldQuestions: AnamnesisQuestion[], newDefaultQuestions: AnamnesisQuestion[]): Migration {
  const oldByText = new Map<string, AnamnesisQuestion>();
  for (const q of oldQuestions) { const k = normalizeQuestionText(q.text); if (!oldByText.has(k)) oldByText.set(k, q); }
  const used = new Set<AnamnesisQuestion>();
  const merged: AnamnesisQuestion[] = [], added: AnamnesisQuestion[] = [], kept: AnamnesisQuestion[] = [];
  for (const n of newDefaultQuestions) {
    const o = oldByText.get(normalizeQuestionText(n.text));
    if (o && !used.has(o)) { used.add(o); const q = { ...n, id: o.id }; merged.push(q); kept.push(q); }
    else { merged.push(n); added.push(n); }
  }
  const custom = oldQuestions.filter((q) => !used.has(q)).map((q) => (q.section ? q : { ...q, section: "saude_geral" as AnamnesisSectionId }));
  return { questions: [...merged, ...custom], added, kept, custom };
}
