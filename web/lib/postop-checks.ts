// Validação de entrada das Orientações (modelos e documentos). Pura: sem React, sem rede.
import type { PostopBlock, PostopRecord } from "./types.ts";
import { MAX_BLOCK_TEXT, isValidDate, isValidTime, isValidTooth } from "./postop.ts";

export const MAX_BLOCKS = 40;
export const MAX_NAME = 120;
export const MAX_AREA = 120;
export const MAX_INTRO = 2000;
export const MAX_MEDICATION = 2000;
export const MAX_NOTE = 1000;
export const MAX_PROCEDURE_LABEL = 200;

const PERIODS = ["primeiras_24h", "dias_2_3", "dias_4_7", "depois"];
const KINDS = ["fazer", "evitar", "procurar", "informacao"];

export const ERR_DELIVERED_EDIT = "Orientação já entregue ao paciente não pode ser alterada: crie uma nova.";
export const ERR_DELIVERED_DELETE = "Orientação já entregue ao paciente não pode ser apagada: crie uma nova.";

export function checkBlocks(blocks: PostopBlock[], mkId: () => string): PostopBlock[] {
  if (!Array.isArray(blocks)) throw new Error("Orientações inválidas.");
  if (blocks.length > MAX_BLOCKS) throw new Error(`No máximo ${MAX_BLOCKS} itens de orientação.`);
  const seen = new Set<string>();
  return blocks.map((b) => {
    const text = (b.text ?? "").trim();
    if (!text) throw new Error("Há um item de orientação sem texto. Preencha ou remova.");
    if (text.length > MAX_BLOCK_TEXT) throw new Error(`Cada item pode ter no máximo ${MAX_BLOCK_TEXT} letras.`);
    if (!PERIODS.includes(b.period) || !KINDS.includes(b.kind)) throw new Error("Item de orientação com período ou tipo inválido.");
    let id = (b.id ?? "").trim() || mkId();
    if (seen.has(id)) id = mkId();
    seen.add(id);
    return { id, period: b.period, kind: b.kind, text };
  });
}

export interface TemplateInput { id?: string; key?: string; name: string; area: string; intro: string; blocks: PostopBlock[] }

export function checkPostopTemplate(t: TemplateInput, mkId: () => string): { name: string; area: string; intro: string; blocks: PostopBlock[] } {
  const name = (t.name ?? "").trim();
  if (!name) throw new Error("Dê um nome ao modelo.");
  if (name.length > MAX_NAME) throw new Error(`O nome pode ter no máximo ${MAX_NAME} letras.`);
  const area = (t.area ?? "").trim();
  if (area.length > MAX_AREA) throw new Error(`A área pode ter no máximo ${MAX_AREA} letras.`);
  const intro = (t.intro ?? "").trim();
  if (intro.length > MAX_INTRO) throw new Error(`O texto de abertura pode ter no máximo ${MAX_INTRO} letras.`);
  return { name, area, intro, blocks: checkBlocks(t.blocks, mkId) };
}

export type RecordInput = Omit<PostopRecord, "id" | "createdAt" | "deliveredAt"> & { id?: string };

export type CleanRecord = Omit<PostopRecord, "id" | "createdAt" | "deliveredAt">;

export function checkPostopRecord(r: RecordInput, mkId: () => string): CleanRecord {
  if (!r.patientId) throw new Error("Escolha o paciente.");
  const teeth = [...new Set(r.teeth ?? [])];
  if (teeth.length > 52 || teeth.some((n) => !isValidTooth(n))) throw new Error("Há um dente inválido. Use a numeração de 11 a 48 (ou 51 a 85 para dentes de leite).");
  const arches = [...new Set(r.arches ?? [])];
  if (arches.some((a) => a !== "superior" && a !== "inferior")) throw new Error("Arcada inválida.");
  const templateName = (r.templateName ?? "").trim();
  if (templateName.length > MAX_NAME) throw new Error(`O nome do modelo pode ter no máximo ${MAX_NAME} letras.`);
  const procedureLabel = (r.procedureLabel ?? "").trim();
  if (procedureLabel.length > MAX_PROCEDURE_LABEL) throw new Error(`O procedimento pode ter no máximo ${MAX_PROCEDURE_LABEL} letras.`);
  const intro = (r.intro ?? "").trim();
  if (intro.length > MAX_INTRO) throw new Error(`O texto de abertura pode ter no máximo ${MAX_INTRO} letras.`);
  const medication = (r.medication ?? "").trim();
  if (medication.length > MAX_MEDICATION) throw new Error(`A prescrição pode ter no máximo ${MAX_MEDICATION} letras.`);
  const note = (r.note ?? "").trim();
  if (note.length > MAX_NOTE) throw new Error(`A observação pode ter no máximo ${MAX_NOTE} letras.`);
  const professionalName = (r.professionalName ?? "").trim();
  if (professionalName.length > MAX_NAME) throw new Error(`O nome do profissional pode ter no máximo ${MAX_NAME} letras.`);
  if (!r.issuedOn || !isValidDate(r.issuedOn)) throw new Error("Data da orientação inválida.");
  if (r.returnOn && !isValidDate(r.returnOn)) throw new Error("Data do retorno inválida.");
  if (r.returnTime && !isValidTime(r.returnTime)) throw new Error("Horário do retorno inválido.");
  return {
    patientId: r.patientId, templateId: r.templateId || undefined, templateName, procedureLabel, teeth, arches, intro,
    blocks: checkBlocks(r.blocks, mkId),
    medication: medication || undefined, returnOn: r.returnOn || undefined, returnTime: r.returnOn ? r.returnTime || undefined : undefined,
    appointmentId: r.appointmentId || undefined, note: note || undefined, issuedOn: r.issuedOn, professionalName: professionalName || undefined,
  };
}

/** Leitura defensiva do jsonb vindo do banco: descarta itens malformados (sem texto, período/tipo fora da lista) em vez de quebrar a tela. */
export function sanitizeBlocks(raw: unknown): PostopBlock[] {
  if (!Array.isArray(raw)) return [];
  const out: PostopBlock[] = [];
  for (const b of raw) {
    if (!b || typeof b !== "object") continue;
    const x = b as Record<string, unknown>;
    if (typeof x.id !== "string" || !x.id || typeof x.text !== "string" || !x.text.trim()) continue;
    if (typeof x.period !== "string" || !PERIODS.includes(x.period) || typeof x.kind !== "string" || !KINDS.includes(x.kind)) continue;
    out.push({ id: x.id, period: x.period as PostopBlock["period"], kind: x.kind as PostopBlock["kind"], text: x.text });
    if (out.length >= MAX_BLOCKS) break;
  }
  return out;
}

/** Regras de entrega (o banco repete as mesmas no guard): devolve a mensagem do primeiro problema ou null. */
export function deliveryError(r: { blocks: unknown[]; procedureLabel: string; issuedOn: string; returnOn?: string }): string | null {
  if (!r.blocks.length) return "Orientação sem itens não pode ser entregue: inclua ao menos uma orientação.";
  if (!r.procedureLabel.trim()) return "Informe o procedimento antes de entregar a orientação.";
  if (r.returnOn && r.returnOn < r.issuedOn) return "A data do retorno não pode ser anterior à data da orientação.";
  return null;
}
