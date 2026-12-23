// Lógica pura das Orientações / pós-operatório (sem React, sem rede, sem imports de valor:
// o teste roda direto no Node). Datas são datas civis yyyy-mm-dd, sem depender de fuso.
import type { PostopBlock, PostopBlockKind, PostopPeriod, PostopRecord, PostopTemplate } from "./types";

export type PostopTarget = "tooth" | "arch" | "none";
type Arch = "superior" | "inferior";

export const MAX_BLOCK_TEXT = 400;
export const WHATSAPP_LIMIT = 3500;

// ---------- dentes (FDI) ----------
const FDI_RANGES: [number, number][] = [[11, 18], [21, 28], [31, 38], [41, 48], [51, 55], [61, 65], [71, 75], [81, 85]];
export const isValidTooth = (n: number) => Number.isInteger(n) && FDI_RANGES.some(([a, b]) => n >= a && n <= b);

const PERM_NAMES = ["", "incisivo central", "incisivo lateral", "canino", "primeiro pré-molar", "segundo pré-molar", "primeiro molar", "segundo molar", "terceiro molar (siso)"];
const DECID_NAMES = ["", "incisivo central", "incisivo lateral", "canino", "primeiro molar", "segundo molar"];
// quadrante → [arcada, lado do paciente]
const QUADRANTS: Record<number, [string, string]> = {
  1: ["superior", "direito"], 2: ["superior", "esquerdo"], 3: ["inferior", "esquerdo"], 4: ["inferior", "direito"],
  5: ["superior", "direito"], 6: ["superior", "esquerdo"], 7: ["inferior", "esquerdo"], 8: ["inferior", "direito"],
};

/** Só a descrição, sem o número: "terceiro molar inferior esquerdo (siso)". */
function toothDesc(fdi: number): string | null {
  if (!isValidTooth(fdi)) return null;
  const q = Math.floor(fdi / 10), pos = fdi % 10;
  const [arch, side] = QUADRANTS[q];
  const deciduous = q >= 5;
  const base = (deciduous ? DECID_NAMES : PERM_NAMES)[pos];
  const siso = base.endsWith(" (siso)");
  const core = siso ? base.slice(0, -" (siso)".length) : base;
  return `${core} ${arch} ${side}${siso ? " (siso)" : ""}${deciduous ? " (dente de leite)" : ""}`;
}

/** "38 · terceiro molar inferior esquerdo (siso)"; null se o número não for um dente FDI. */
export function toothName(fdi: number): string | null {
  const d = toothDesc(fdi);
  return d === null ? null : `${fdi} · ${d}`;
}

const PERM_ORDER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28, 48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
const DECID_ORDER = [55, 54, 53, 52, 51, 61, 62, 63, 64, 65, 85, 84, 83, 82, 81, 71, 72, 73, 74, 75];
const TOOTH_RANK = new Map<number, number>([...PERM_ORDER, ...DECID_ORDER].map((n, i) => [n, i]));

/** Ordem clínica (18..11, 21..28, 48..41, 31..38, depois decíduos). Remove duplicatas e números inválidos. */
export function sortTeeth(list: number[]): number[] {
  return [...new Set(list)].filter(isValidTooth).sort((a, b) => TOOTH_RANK.get(a)! - TOOTH_RANK.get(b)!);
}

const joinPt = (items: string[]) => (items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`);

/** "dente 38 (terceiro molar ...)", "dentes 36 e 37 (...)", "dentes 36, 37 e 38", "arcada superior e inferior". */
export function describeTarget(teeth: number[], arches: Arch[]): string {
  const parts: string[] = [];
  const ts = sortTeeth(teeth);
  if (ts.length === 1) parts.push(`dente ${ts[0]} (${toothDesc(ts[0])})`);
  else if (ts.length === 2) parts.push(`dentes ${ts[0]} e ${ts[1]} (${toothDesc(ts[0])} e ${toothDesc(ts[1])})`);
  else if (ts.length > 2) parts.push(`dentes ${joinPt(ts.map(String))}`);
  const as = (["superior", "inferior"] as Arch[]).filter((a) => arches.includes(a));
  if (as.length === 1) parts.push(`arcada ${as[0]}`);
  else if (as.length === 2) parts.push("arcada superior e inferior");
  return joinPt(parts);
}

// ---------- períodos e blocos ----------
export const PERIOD_ORDER: PostopPeriod[] = ["primeiras_24h", "dias_2_3", "dias_4_7", "depois"];
export const KIND_ORDER: PostopBlockKind[] = ["fazer", "evitar", "procurar", "informacao"];
const PERIOD_LABELS: Record<PostopPeriod, string> = { primeiras_24h: "Primeiras 24 horas", dias_2_3: "Dias 2 e 3", dias_4_7: "Dias 4 a 7", depois: "Depois" };
export const KIND_LABELS: Record<PostopBlockKind, string> = { fazer: "O que fazer", evitar: "O que evitar", procurar: "Quando procurar a clínica", informacao: "Informações" };

export const periodLabel = (p: PostopPeriod) => PERIOD_LABELS[p];
export const kindLabel = (k: PostopBlockKind) => KIND_LABELS[k];

export interface PostopGroup { period: PostopPeriod; label: string; kinds: { kind: PostopBlockKind; label: string; blocks: PostopBlock[] }[] }

/** Agrupa por período (na ordem) e, dentro dele, por tipo (fazer, evitar, procurar, informacao). Vazios não aparecem. */
export function groupBlocks(blocks: PostopBlock[]): PostopGroup[] {
  const out: PostopGroup[] = [];
  for (const period of PERIOD_ORDER) {
    const kinds = KIND_ORDER
      .map((kind) => ({ kind, label: KIND_LABELS[kind], blocks: blocks.filter((b) => b.period === period && b.kind === kind) }))
      .filter((k) => k.blocks.length > 0);
    if (kinds.length) out.push({ period, label: PERIOD_LABELS[period], kinds });
  }
  return out;
}

/** Remove o bloco só deste documento. `undo(atual?)` reinsere o bloco na posição original. Imutável. */
export function removeBlock(record: PostopRecord, blockId: string): { record: PostopRecord; undo: (current?: PostopRecord) => PostopRecord } {
  const index = record.blocks.findIndex((b) => b.id === blockId);
  if (index < 0) return { record, undo: (current) => current ?? record };
  const removed = record.blocks[index];
  const next: PostopRecord = { ...record, blocks: record.blocks.filter((b) => b.id !== blockId) };
  const undo = (current: PostopRecord = next): PostopRecord => {
    if (current.blocks.some((b) => b.id === blockId)) return current;
    const blocks = [...current.blocks];
    blocks.splice(Math.min(index, blocks.length), 0, removed);
    return { ...current, blocks };
  };
  return { record: next, undo };
}

/** Troca o texto do bloco (com trim). Lança Error se vazio, longo demais (>400) ou bloco inexistente. */
export function editBlockText(record: PostopRecord, blockId: string, text: string): PostopRecord {
  const t = text.trim();
  if (!t) throw new Error("O texto da orientação não pode ficar vazio.");
  if (t.length > MAX_BLOCK_TEXT) throw new Error(`A orientação pode ter no máximo ${MAX_BLOCK_TEXT} caracteres.`);
  if (!record.blocks.some((b) => b.id === blockId)) throw new Error("Orientação não encontrada neste documento.");
  return { ...record, blocks: record.blocks.map((b) => (b.id === blockId ? { ...b, text: t } : b)) };
}

// ---------- criar a partir do modelo ----------
export interface InstantiateInput {
  patientId: string;
  issuedOn: string;
  procedureLabel?: string;
  teeth?: number[];
  arches?: Arch[];
  professionalName?: string;
  appointmentId?: string;
  /** Injetáveis (testes). */
  newId?: () => string;
  createdAt?: string;
}

const defaultId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);

/** Copia o modelo para um documento rascunho (ids novos, nenhuma referência compartilhada). Lança Error se faltar alvo. */
export function instantiateFromTemplate(template: PostopTemplate, input: InstantiateInput, target: PostopTarget): PostopRecord {
  if (!isValidDate(input.issuedOn)) throw new Error("Data de emissão inválida.");
  const newId = input.newId ?? defaultId;
  const rawTeeth = input.teeth ?? [];
  if (rawTeeth.some((n) => !isValidTooth(n))) throw new Error("Há um dente inválido na seleção.");
  const teeth = target === "tooth" ? sortTeeth(rawTeeth) : [];
  const arches = target === "arch" ? (["superior", "inferior"] as Arch[]).filter((a) => (input.arches ?? []).includes(a)) : [];
  if (target === "tooth" && !teeth.length) throw new Error("Selecione ao menos um dente.");
  if (target === "arch" && !arches.length) throw new Error("Selecione a arcada superior, a inferior ou ambas.");
  const label = (input.procedureLabel ?? "").trim() || template.name;
  const rec: PostopRecord = {
    id: newId(), patientId: input.patientId, templateId: template.id, templateName: template.name,
    procedureLabel: label, teeth, arches, intro: template.intro,
    blocks: template.blocks.map((b) => ({ id: newId(), period: b.period, kind: b.kind, text: b.text })),
    issuedOn: input.issuedOn, createdAt: input.createdAt ?? new Date().toISOString(),
  };
  if (input.professionalName) rec.professionalName = input.professionalName;
  if (input.appointmentId) rec.appointmentId = input.appointmentId;
  return rec;
}

// ---------- datas civis ----------
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
export function isValidDate(iso: string): boolean {
  const m = ISO_RE.exec(iso ?? "");
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
export const isValidTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t ?? "");

/** Soma n dias (pode ser negativo) a uma data civil yyyy-mm-dd. */
export function addDays(iso: string, n: number): string {
  const m = ISO_RE.exec(iso);
  if (!m || !isValidDate(iso)) throw new Error("Data inválida.");
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n));
  return `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

const WEEKDAYS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
export const weekdayName = (iso: string) => WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()];
export const dateBRCivil = (iso: string) => { const [y, m, d] = iso.split("-"); return `${d}/${m}/${y}`; };

/** "quinta-feira, 07/01/2027, às 09:30" (sem horário: "quinta-feira, 07/01/2027"). "" se a data for inválida. */
export function returnSummary(returnOn: string, returnTime?: string): string {
  if (!isValidDate(returnOn)) return "";
  const base = `${weekdayName(returnOn)}, ${dateBRCivil(returnOn)}`;
  return returnTime && isValidTime(returnTime) ? `${base}, às ${returnTime}` : base;
}

/** Pendências do retorno (lista vazia = ok). Retorno é opcional: sem data e sem hora não há erro. */
export function validateReturn(issuedOn: string, returnOn?: string, returnTime?: string): string[] {
  const errs: string[] = [];
  if (!returnOn && !returnTime) return errs;
  if (!returnOn) { errs.push("Informe a data do retorno ou remova o horário."); return errs; }
  if (!isValidDate(returnOn)) errs.push("A data do retorno é inválida.");
  else if (isValidDate(issuedOn) && returnOn < issuedOn) errs.push("O retorno não pode ser antes da data de emissão.");
  if (returnTime && !isValidTime(returnTime)) errs.push("O horário do retorno é inválido (use HH:MM).");
  return errs;
}

// ---------- WhatsApp ----------
/**
 * Texto simples com *negrito* do WhatsApp. Só usa o que está no documento. Nunca corta no meio de um bloco.
 * Os blocos "procurar" saem juntos num bloco final fixo, "Quando procurar atendimento" (sem repetir por período),
 * e nunca são cortados. Se o texto passar do limite, cortam-se primeiro as informações (do fim para o começo) e
 * depois o que fazer/evitar; se só restarem os "procurar", eles são mantidos mesmo acima do limite.
 * `truncated` indica que algum bloco informativo, de fazer ou de evitar ficou de fora.
 */
export function toWhatsappText(record: PostopRecord, clinicName: string, professionalLine?: string, limit = WHATSAPP_LIMIT): { text: string; truncated: boolean } {
  const head: string[] = [`*Orientações – ${record.procedureLabel}*`];
  if (clinicName.trim()) head.push(clinicName.trim());
  const target = describeTarget(record.teeth, record.arches);
  if (target) head.push(`Procedimento em: ${target}`);
  if (record.intro.trim()) head.push("", record.intro.trim());

  const tail: string[] = [];
  const med = record.medication?.trim();
  if (med) tail.push("", "*Medicação prescrita (conforme sua prescrição)*", med);
  const ret = record.returnOn && isValidDate(record.returnOn) ? returnSummary(record.returnOn, record.returnTime) : "";
  if (ret) tail.push("", `*Retorno:* ${ret}`);
  const note = record.note?.trim();
  if (note) tail.push("", `*Observação:* ${note}`);
  const pro = professionalLine?.trim();
  if (pro) tail.push("", pro);

  const flat: { period: PostopPeriod; kind: PostopBlockKind; text: string }[] = [];
  const urgent: string[] = [];
  for (const g of groupBlocks(record.blocks)) for (const k of g.kinds) for (const b of k.blocks) {
    const text = b.text.trim();
    if (!text) continue;
    if (k.kind === "procurar") urgent.push(text);
    else flat.push({ period: g.period, kind: k.kind, text });
  }

  // Ordem de corte: informações (do fim para o começo), depois fazer/evitar (do fim para o começo).
  const cutOrder = [
    ...flat.map((_, i) => i).filter((i) => flat[i].kind === "informacao").reverse(),
    ...flat.map((_, i) => i).filter((i) => flat[i].kind !== "informacao").reverse(),
  ];
  const render = (dropped: Set<number>) => {
    const body: string[] = [];
    let lastP: PostopPeriod | null = null, lastK: PostopBlockKind | null = null;
    flat.forEach((b, i) => {
      if (dropped.has(i)) return;
      if (b.period !== lastP) { body.push("", `*${PERIOD_LABELS[b.period]}*`); lastP = b.period; lastK = null; }
      if (b.kind !== lastK) { body.push(`_${KIND_LABELS[b.kind]}_`); lastK = b.kind; }
      body.push(`• ${b.text}`);
    });
    if (urgent.length) body.push("", "*Quando procurar atendimento*", ...urgent.map((t) => `• ${t}`));
    return [...head, ...body, ...tail].join("\n");
  };
  const dropped = new Set<number>();
  for (const i of cutOrder) {
    if (render(dropped).length <= limit) break;
    dropped.add(i);
  }
  return { text: render(dropped), truncated: dropped.size > 0 };
}

// ---------- validação ----------
/** Pendências para entregar (medicação e retorno são opcionais, mas um retorno informado precisa ser válido). */
export function validateForDelivery(record: PostopRecord, target: PostopTarget): string[] {
  const errs: string[] = [];
  if (target === "tooth" && !record.teeth.length) errs.push("Selecione ao menos um dente.");
  if (target === "tooth" && record.teeth.some((n) => !isValidTooth(n))) errs.push("Há um dente inválido na seleção.");
  if (target === "arch" && !record.arches.length) errs.push("Selecione a arcada superior, a inferior ou ambas.");
  if (!record.procedureLabel.trim()) errs.push("Informe o procedimento.");
  if (!record.blocks.length) errs.push("O documento não tem nenhuma orientação.");
  else {
    const empty = record.blocks.filter((b) => !b.text.trim()).length;
    if (empty) errs.push(empty === 1 ? "Há 1 orientação sem texto: preencha ou remova." : `Há ${empty} orientações sem texto: preencha ou remova.`);
    const long = record.blocks.filter((b) => b.text.trim().length > MAX_BLOCK_TEXT).length;
    if (long) errs.push(`Há orientações com mais de ${MAX_BLOCK_TEXT} caracteres: encurte o texto.`);
  }
  errs.push(...validateReturn(record.issuedOn, record.returnOn, record.returnTime));
  return errs;
}
