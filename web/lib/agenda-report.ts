// Relatório de agendamentos: contagens, taxa de faltas e ocupação. Puro.
// Remarcações NÃO têm número: o sistema ainda não guarda histórico de mudanças de data/hora, e inventar seria pior que dizer "indisponível".
import { dayWindows, LEGACY_END_MIN, LEGACY_START_MIN } from "./availability.ts";
import { closedHoliday } from "./holidays.ts";
import { shiftDay } from "./holidays.ts";
import type { Appointment, Professional, TimeBlock } from "./types";
import type { ClinicHoliday } from "./holidays.ts";
import { countReschedules, type RescheduleRec } from "./reschedules.ts";

export interface ReportFilters { from: string; to: string; professionalId?: string; roomId?: string }
export interface ReportInput { appointments: Appointment[]; professionals: Professional[]; timeBlocks: TimeBlock[]; holidays?: ClinicHoliday[]; rescheduleLog?: RescheduleRec[]; rescheduleSince?: string }
export interface Report {
  scheduled: number; done: number; noShow: number; cancelled: number;
  /** Faltas ÷ (atendidos + faltas). null = sem base de cálculo. */
  noShowRate: number | null;
  /** Minutos reservados ÷ minutos disponíveis, 0..1. null = sem disponibilidade no período. */
  occupancy: number | null;
  bookedMinutes: number; availableMinutes: number; freeMinutes: number;
  /** null = sem histórico confiável para o período (começa antes do registro). */
  reschedules: number | null;
  days: number;
}

type Span = [number, number];
/** União de intervalos (encaixes simultâneos não somam duas vezes). */
export function unionMinutes(spans: Span[]): number {
  const s = [...spans].filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let total = 0, curEnd = -Infinity, curStart = 0;
  for (const [a, b] of s) {
    if (a > curEnd) { if (curEnd > -Infinity) total += curEnd - curStart; curStart = a; curEnd = b; }
    else if (b > curEnd) curEnd = b;
  }
  return curEnd > -Infinity ? total + curEnd - curStart : 0;
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from, i = 0; d <= to && i < 400; d = shiftDay(d, 1), i++) out.push(d);
  return out;
}

/** Janelas de atendimento do profissional no dia, em intervalos [início, fim], já sem dias fechados por feriado. */
function windows(pro: Professional | undefined, date: string, holidays?: ClinicHoliday[]): Span[] {
  if (closedHoliday(date, holidays)) return [];
  const w = dayWindows(pro?.workingHours, date);
  return (w ?? [{ start: LEGACY_START_MIN, end: LEGACY_END_MIN }]).map((x): Span => [x.start, x.end]);
}
const subtract = (base: Span[], cut: Span[]): Span[] => {
  let cur = base;
  for (const [c0, c1] of cut) cur = cur.flatMap(([a, b]): Span[] => (c1 <= a || c0 >= b ? [[a, b]] : [...(c0 > a ? [[a, c0] as Span] : []), ...(c1 < b ? [[c1, b] as Span] : [])]));
  return cur;
};
const sum = (spans: Span[]) => spans.reduce((t, [a, b]) => t + (b - a), 0);

export function buildReport(input: ReportInput, f: ReportFilters): Report {
  const inRange = (d: string) => d >= f.from && d <= f.to;
  const mine = input.appointments.filter((a) => a.kind !== "personal" && inRange(a.date)
    && (!f.professionalId || a.professionalId === f.professionalId) && (!f.roomId || a.roomId === f.roomId));
  const count = (s: Appointment["status"]) => mine.filter((a) => a.status === s).length;
  const done = count("done"), noShow = count("no_show"), cancelled = count("cancelled");

  // Disponibilidade: por profissional (o escolhido, ou todos os ativos; sem nenhum cadastrado, um recurso único legado).
  const pros: (Professional | undefined)[] = f.professionalId ? [input.professionals.find((p) => p.id === f.professionalId)]
    : input.professionals.filter((p) => p.active).length ? input.professionals.filter((p) => p.active) : [undefined];
  const days = daysBetween(f.from, f.to);
  let booked = 0, available = 0;
  for (const pro of pros) for (const d of days) {
    const blocks = input.timeBlocks.filter((b) => b.date === d && (!b.professionalId || b.professionalId === pro?.id)).map((b): Span => [toMin(b.startTime), toMin(b.endTime)]);
    const avail = subtract(windows(pro, d, input.holidays), blocks);
    available += sum(avail);
    const spans = mine.filter((a) => a.date === d && a.time && a.status !== "cancelled" && (pro ? a.professionalId === pro.id : !a.professionalId))
      .map((a): Span => [toMin(a.time!), toMin(a.time!) + a.durationMinutes]);
    // só conta o que cai dentro da disponibilidade: encaixe fora do expediente não infla a taxa
    booked += unionMinutes(subtract(spans, subtract([[0, 1440]], avail)));
  }
  return {
    scheduled: mine.length, done, noShow, cancelled,
    noShowRate: done + noShow > 0 ? noShow / (done + noShow) : null,
    occupancy: available > 0 ? Math.min(1, booked / available) : null,
    bookedMinutes: booked, availableMinutes: available, freeMinutes: Math.max(0, available - booked),
    reschedules: countReschedules(input.rescheduleLog, input.rescheduleSince, f), days: days.length,
  };
}

export const pct = (v: number | null) => (v === null ? "indisponível" : `${Math.round(v * 1000) / 10}%`.replace(".", ","));
export const hoursText = (min: number) => `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`;
