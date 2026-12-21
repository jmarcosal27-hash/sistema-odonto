// Navegação da agenda pela URL: visão + data. Puro (só importa ./holidays.ts, também puro). Sem dado pessoal na URL.
import { shiftDay } from "./holidays.ts";

export type AgendaView = "day" | "week" | "month" | "program";
export const AGENDA_VIEWS: { value: AgendaView; label: string }[] = [
  { value: "day", label: "Dia" }, { value: "week", label: "Semana" }, { value: "month", label: "Mês" }, { value: "program", label: "Programação" },
];
/** Quantos dias a Programação cobre a partir da data. */
export const PROGRAM_DAYS = 14;

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Data yyyy-mm-dd que existe de verdade no calendário (30/02 e 2026-13-01 não valem). */
export function isRealDate(s: string | null | undefined): s is string {
  const m = s ? ISO.exec(s) : null;
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1900 || y > 2200) return false;
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

/** Lê "?view=month&date=2026-12-21". Visão desconhecida vira Dia; data inválida ou ausente vira hoje. Parâmetros extras são ignorados. */
export function parseAgendaSearch(search: string, today: string): { view: AgendaView; date: string } {
  const q = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const v = q.get("view");
  const view = AGENDA_VIEWS.some((x) => x.value === v) ? (v as AgendaView) : "day";
  const d = q.get("date");
  return { view, date: isRealDate(d) ? d : today };
}

/** Endereço da agenda. O estado padrão (Dia de hoje) fica "/agenda" limpo; sem nome, telefone ou CPF na URL. */
export function agendaHref(view: AgendaView, date: string, today: string): string {
  if (view === "day" && date === today) return "/agenda";
  return `/agenda?view=${view}&date=${date}`;
}

/** Anterior/próximo período: dia ±1, semana ±7, mês ±1 mês (31/01 + 1 mês = fim de fevereiro), programação ±14. */
export function shiftPeriod(view: AgendaView, date: string, dir: -1 | 1): string {
  if (view === "day") return shiftDay(date, dir);
  if (view === "week") return shiftDay(date, 7 * dir);
  if (view === "program") return shiftDay(date, PROGRAM_DAYS * dir);
  const [y, m, d] = date.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + dir, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/** Semanas do mês (domingo primeiro, como o mini calendário): 4 a 6 linhas de 7 dias, com os dias vizinhos marcados. */
export function monthCells(date: string): { date: string; inMonth: boolean }[][] {
  const [y, m] = date.split("-").map(Number);
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const start = shiftDay(`${y}-${String(m).padStart(2, "0")}-01`, -firstDow);
  const rows = Math.ceil((firstDow + daysInMonth) / 7);
  return Array.from({ length: rows }, (_, r) => Array.from({ length: 7 }, (_, c) => {
    const d = shiftDay(start, r * 7 + c);
    return { date: d, inMonth: d.slice(0, 7) === date.slice(0, 7) };
  }));
}

/** Intervalo [from, to] (inclusive) da Programação. */
export function programRange(date: string): { from: string; to: string } {
  return { from: date, to: shiftDay(date, PROGRAM_DAYS - 1) };
}
