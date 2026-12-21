// Expediente do profissional (dias e períodos de atendimento). Puro, sem imports de execução:
// é usado pela tela, pelas duas camadas de dados (store local e remote) e pelo MCP, para a regra ser uma só.
//
// Três situações por dia da semana (0 = domingo … 6 = sábado):
//   - chave ausente        → "não configurado": vale o comportamento antigo (grade 07:00–22:00, sem bloqueio de marcação)
//   - chave com lista vazia → dia explicitamente fechado
//   - chave com períodos    → só atende dentro deles (dá para ter almoço: dois períodos no mesmo dia)

export interface WorkingInterval { start: string; end: string }
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type WorkingHours = Partial<Record<Weekday, WorkingInterval[]>>;

export const LEGACY_START_MIN = 7 * 60;
export const LEGACY_END_MIN = 22 * 60;
export const MAX_INTERVALS_PER_DAY = 4;
export const WEEKDAY_LABELS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Dia da semana de uma data yyyy-mm-dd, sem depender do fuso do navegador. Data inexistente (30/02) ou malformada: null. */
export function weekdayOf(date: string): Weekday | null {
  const m = ISO.exec(date);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return t.getUTCDay() as Weekday;
}

/**
 * Valida a estrutura inteira. Devolve a primeira mensagem de erro (em português) ou undefined se estiver tudo certo.
 * Períodos tocando um no outro (12:00 fim, 12:00 início) são aceitos; sobrepostos, não.
 */
export function validateWorkingHours(wh: unknown): string | undefined {
  if (wh === undefined || wh === null) return undefined;
  if (typeof wh !== "object" || Array.isArray(wh)) return "Expediente em formato inválido.";
  for (const [k, list] of Object.entries(wh as Record<string, unknown>)) {
    if (!/^[0-6]$/.test(k)) return `Dia da semana inválido: ${k}.`;
    const label = WEEKDAY_LABELS[Number(k)];
    if (!Array.isArray(list)) return `${label}: formato inválido.`;
    if (list.length > MAX_INTERVALS_PER_DAY) return `${label}: no máximo ${MAX_INTERVALS_PER_DAY} períodos por dia.`;
    const parsed: [number, number][] = [];
    for (const it of list as Partial<WorkingInterval>[]) {
      if (!it || typeof it.start !== "string" || typeof it.end !== "string" || !HHMM.test(it.start) || !HHMM.test(it.end)) return `${label}: use horários no formato HH:mm.`;
      const [s, e] = [minutes(it.start), minutes(it.end)];
      if (s >= e) return `${label}: o fim (${it.end}) precisa ser depois do início (${it.start}).`;
      parsed.push([s, e]);
    }
    parsed.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < parsed.length; i++) if (parsed[i][0] < parsed[i - 1][1]) return `${label}: os períodos ${hhmm(parsed[i - 1][0])}–${hhmm(parsed[i - 1][1])} e ${hhmm(parsed[i][0])}–${hhmm(parsed[i][1])} se sobrepõem.`;
  }
  return undefined;
}

/** Cópia ordenada e sem lixo, pronta para gravar. Lança se for inválida. Vazio/ausente vira undefined (= não configurado). */
export function normalizeWorkingHours(wh: WorkingHours | null | undefined): WorkingHours | undefined {
  if (!wh) return undefined;
  const err = validateWorkingHours(wh);
  if (err) throw new Error(err);
  const out: WorkingHours = {};
  for (const k of Object.keys(wh)) {
    const day = Number(k) as Weekday;
    out[day] = [...(wh[day] ?? [])].sort((a, b) => a.start.localeCompare(b.start)).map((i) => ({ start: i.start, end: i.end }));
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Períodos de atendimento do dia, em minutos.
 *   null  → não configurado (vale o comportamento antigo)
 *   []    → dia fechado
 */
export function dayWindows(wh: WorkingHours | undefined | null, date: string): { start: number; end: number }[] | null {
  const day = weekdayOf(date);
  if (day === null || !wh) return null;
  const list = wh[day];
  if (!list) return null;
  return [...list].map((i) => ({ start: minutes(i.start), end: minutes(i.end) })).sort((a, b) => a.start - b.start);
}

/**
 * O atendimento (início + duração) cabe inteiro num período do expediente?
 * Sem configuração para o dia: sempre true (não bloqueia clínicas que nunca configuraram).
 */
export function fitsWorkingHours(wh: WorkingHours | undefined | null, date: string, startMin: number, durationMin: number): boolean {
  const w = dayWindows(wh, date);
  if (w === null) return true;
  return w.some((p) => startMin >= p.start && startMin + durationMin <= p.end);
}

/** Texto curto do expediente do dia para mensagens: "08:00–12:00 e 14:00–18:00" ou "fechado". */
export function describeDay(wh: WorkingHours | undefined | null, date: string): string {
  const w = dayWindows(wh, date);
  if (w === null) return "sem expediente configurado";
  return w.length ? w.map((p) => `${hhmm(p.start)}–${hhmm(p.end)}`).join(" e ") : "fechado";
}

/**
 * Trechos fora do expediente dentro de [from, to) (para hachurar a grade). Sem configuração: nenhum trecho
 * (a grade antiga já termina nos limites legados). Dia fechado: o intervalo todo.
 */
export function unavailableRanges(wh: WorkingHours | undefined | null, date: string, from: number, to: number): { start: number; end: number }[] {
  const w = dayWindows(wh, date);
  if (w === null) return [];
  const out: { start: number; end: number }[] = [];
  let cursor = from;
  for (const p of w) {
    if (p.end <= cursor) continue;
    if (p.start >= to) break;
    if (p.start > cursor) out.push({ start: cursor, end: Math.min(p.start, to) });
    cursor = Math.max(cursor, p.end);
  }
  if (cursor < to) out.push({ start: cursor, end: to });
  return out;
}

/**
 * Janela da grade: a legada (07–22) ampliada para caber qualquer expediente configurado, arredondada para a hora.
 * Assim um dentista que atende às 06:00 ou até 23:00 não fica fora da tela.
 */
export function gridWindow(list: (WorkingHours | undefined | null)[], date: string): { start: number; end: number } {
  let start = LEGACY_START_MIN, end = LEGACY_END_MIN;
  for (const wh of list) for (const p of dayWindows(wh, date) ?? []) {
    start = Math.min(start, Math.floor(p.start / 60) * 60);
    end = Math.max(end, Math.ceil(p.end / 60) * 60);
  }
  return { start, end };
}

/** Horário-padrão do onboarding (um DayHours por dia, domingo primeiro) → expediente. Dia fechado vira lista vazia. */
export function fromDayHours(week: { open: boolean; start: string; end: string }[]): WorkingHours {
  const out: WorkingHours = {};
  week.slice(0, 7).forEach((d, i) => { out[i as Weekday] = d.open ? [{ start: d.start, end: d.end }] : []; });
  return out;
}

/**
 * Janela da grade estável para a semana toda: a legada (07–22) ampliada para caber qualquer dia de qualquer expediente.
 * Estável de propósito: a grade não "pula" de altura ao trocar de dia.
 */
export function weeklyGridWindow(list: (WorkingHours | undefined | null)[]): { start: number; end: number } {
  let start = LEGACY_START_MIN, end = LEGACY_END_MIN;
  for (const wh of list) for (const day of [0, 1, 2, 3, 4, 5, 6] as Weekday[]) for (const i of wh?.[day] ?? []) {
    start = Math.min(start, Math.floor(minutes(i.start) / 60) * 60);
    end = Math.max(end, Math.ceil(minutes(i.end) / 60) * 60);
  }
  return { start, end };
}
