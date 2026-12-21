// Regras puras da agenda (sem React nem acesso a dados). Usadas pela tela, pelo formulário
// e pelas duas camadas de dados (store local e remote), para as regras serem uma só.
// Só importa tipos e ./availability.ts (também puro): os testes rodam este arquivo direto no Node.

import type { Appointment, AppointmentProcedure, AppointmentStatus, Db, Professional, Room } from "./types";
import { roomIssue } from "./rooms.ts";
import { closedHoliday, type ClinicHoliday } from "./holidays.ts";
import { checkColor, checkSession } from "./appointment-extras.ts";
import { describeDay, dayWindows, fitsWorkingHours, LEGACY_END_MIN, LEGACY_START_MIN } from "./availability.ts";

export const STATUS_ORDER: AppointmentStatus[] = ["to_confirm", "confirmed", "waiting", "in_service", "done", "no_show", "cancelled"];

/** Nome do status para leitura em tela e por leitor de tela. */
export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  to_confirm: "A confirmar", confirmed: "Confirmado", waiting: "Aguardando", in_service: "Em atendimento",
  done: "Atendido", no_show: "Faltou", cancelled: "Cancelado",
};

/** Texto de apoio: o que o status quer dizer na rotina da clínica. */
export const STATUS_HINT: Record<AppointmentStatus, string> = {
  to_confirm: "ainda sem resposta do paciente", confirmed: "paciente confirmou", waiting: "paciente na recepção",
  in_service: "paciente na cadeira", done: "atendimento concluído", no_show: "paciente não veio", cancelled: "horário liberado",
};

export const PROFESSIONAL_COLORS = ["#2563eb", "#16a34a", "#d97706", "#9333ea", "#dc2626", "#0891b2", "#db2777", "#4b5563"];
export const NO_PROFESSIONAL = "none";

export const MAX_PROCEDURES = 20;
export const MAX_LABEL = 30;
export const MAX_REPEAT = 26;
export const MAX_BLOCK_DAYS = 60;

export const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
export const fmtMin = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

function shiftDate(iso: string, days: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

/** Datas de uma série: a primeira e mais `times - 1`, a cada `everyDays` dias (semanal = 7). */
export function repeatDates(start: string, everyDays: number, times: number): string[] {
  const n = Math.max(1, Math.min(MAX_REPEAT, Math.floor(times)));
  const step = Math.max(1, Math.floor(everyDays));
  return Array.from({ length: n }, (_, i) => shiftDate(start, i * step));
}

/** Dias de um bloqueio de vários dias, de `from` a `until` (inclusive). */
export function blockDates(from: string, until: string, skipWeekend: boolean): string[] {
  const out: string[] = [];
  for (let d = from; d <= until && out.length < MAX_BLOCK_DAYS + 1; d = shiftDate(d, 1)) {
    const [y, m, day] = d.split("-").map(Number);
    const dow = new Date(y, m - 1, day).getDay();
    if (!skipWeekend || (dow !== 0 && dow !== 6)) out.push(d);
  }
  return out;
}

export function procedureTotals(list?: AppointmentProcedure[]) {
  return { minutes: (list ?? []).reduce((s, p) => s + p.durationMinutes, 0), cents: (list ?? []).reduce((s, p) => s + p.priceCents, 0) };
}

/** Confere e limpa a lista de procedimentos (mesmas regras do CHECK do banco). */
export function checkProcedures(list: AppointmentProcedure[] | undefined): AppointmentProcedure[] | undefined {
  if (!list?.length) return undefined;
  if (list.length > MAX_PROCEDURES) throw new Error(`No máximo ${MAX_PROCEDURES} procedimentos por agendamento.`);
  return list.map((p) => {
    const name = p.name.trim();
    if (!name || name.length > 120) throw new Error("Todo procedimento precisa de nome (até 120 caracteres).");
    if (!Number.isInteger(p.priceCents) || p.priceCents < 0) throw new Error(`Valor inválido em ${name}.`);
    if (!Number.isInteger(p.durationMinutes) || p.durationMinutes < 1 || p.durationMinutes > 600) throw new Error(`A duração de ${name} precisa ficar entre 1 e 600 minutos.`);
    return { name, priceCents: p.priceCents, durationMinutes: p.durationMinutes, ...(p.procedureId ? { procedureId: p.procedureId } : {}) };
  });
}

export type Conflict = { kind: "appointment" | "block"; time: string; text: string };

type Candidate = Pick<Appointment, "date" | "time" | "durationMinutes" | "status" | "professionalId"> & { id?: string; roomId?: string };

/**
 * Compromisso ou bloqueio que bate com o horário. A comparação é por profissional:
 * dois dentistas podem atender no mesmo horário; sem profissional conta como um só recurso.
 * Bloqueio sem profissional vale para a clínica toda.
 */
export function findConflict(db: Pick<Db, "appointments" | "timeBlocks">, a: Candidate): Conflict | null {
  if (!a.time || a.status === "cancelled") return null;
  const start = toMin(a.time), end = start + a.durationMinutes;
  // Dois recursos podem bater: o profissional (mesmo dentista, ou os dois sem profissional) e a sala (só se as duas reservas têm sala).
  const overlaps = db.appointments.filter((x) => x.id !== a.id && x.date === a.date && x.time && x.status !== "cancelled" && toMin(x.time) < end && start < toMin(x.time) + x.durationMinutes);
  const clash = overlaps.find((x) => (x.professionalId ?? "") === (a.professionalId ?? ""));
  if (clash) return { kind: "appointment", time: clash.time!, text: `Esse horário bate com outro compromisso às ${clash.time}.` };
  const roomClash = a.roomId ? overlaps.find((x) => x.roomId === a.roomId) : undefined;
  if (roomClash) return { kind: "appointment", time: roomClash.time!, text: `A sala já está ocupada às ${roomClash.time}.` };
  const block = db.timeBlocks.find((b) => b.date === a.date && (!b.professionalId || b.professionalId === a.professionalId)
    && toMin(b.startTime) < end && start < toMin(b.endTime));
  if (block) return { kind: "block", time: block.startTime, text: `Esse horário está bloqueado (${block.reason}, ${block.startTime} às ${block.endTime}).` };
  return null;
}

/** Mensagem se o dia está fechado por feriado/recesso cadastrado pela clínica; null caso contrário. Sem horário ou cancelado: nunca bloqueia. */
export function closedDayMessage(holidays: ClinicHoliday[] | undefined, a: Pick<Appointment, "date" | "time" | "status">): string | null {
  if (!a.time || a.status === "cancelled") return null;
  const h = closedHoliday(a.date, holidays);
  return h ? `A clínica está fechada nesse dia (${h.name}).` : null;
}

/**
 * Mensagem se o atendimento cai fora do expediente configurado do profissional; null caso contrário.
 * Sem profissional, sem horário, cancelado ou sem expediente configurado para o dia: nunca bloqueia.
 */
export function outsideWorkingHours(pro: Pick<Professional, "name" | "workingHours"> | undefined, a: Pick<Appointment, "date" | "time" | "durationMinutes" | "status">): string | null {
  if (!pro || !a.time || a.status === "cancelled") return null;
  if (fitsWorkingHours(pro.workingHours, a.date, toMin(a.time), a.durationMinutes)) return null;
  return `${a.time} fica fora do expediente de ${pro.name} (${describeDay(pro.workingHours, a.date)}).`;
}

/**
 * Valida e limpa um agendamento antes de gravar. Compartilhado pelas duas camadas de dados.
 * Encaixe (`forced`) ignora conflito de horário, mas nunca profissional inexistente.
 */
export function prepareAppointment<T extends Omit<Appointment, "id"> & { id?: string }>(db: Pick<Db, "appointments" | "timeBlocks" | "professionals"> & { rooms?: Room[]; holidays?: ClinicHoliday[] }, a: T): T {
  const pro = a.professionalId ? db.professionals.find((p) => p.id === a.professionalId) : undefined;
  if (a.professionalId && !pro) throw new Error("Profissional não encontrado.");
  // Profissional inativo não recebe agenda nova. Quem já está marcado com ele continua editável (histórico), desde que não troque para outro inativo.
  const before = a.id ? db.appointments.find((x) => x.id === a.id) : undefined;
  if (pro && !pro.active && before?.professionalId !== pro.id && a.status !== "cancelled") throw new Error(`${pro.name} está inativo e não recebe novos agendamentos.`);
  if (a.status !== "cancelled") { const bad = roomIssue(db.rooms, a.roomId, before?.roomId); if (bad) throw new Error(bad); }
  const procedures = checkProcedures(a.procedures);
  const label = a.label?.trim().slice(0, MAX_LABEL) || undefined;
  const out = { ...a, procedures, label, forced: a.forced || undefined, color: checkColor(a.color), session: checkSession(a.session) } as T;
  if (procedures) out.durationMinutes = Math.min(600, Math.max(5, procedureTotals(procedures).minutes));
  if (!out.forced) {
    const clash = findConflict(db, out);
    if (clash) throw new Error(`${clash.text} Marque "Forçar encaixe" para marcar mesmo assim.`);
    const closed = closedDayMessage(db.holidays, out);
    if (closed) throw new Error(`${closed} Marque "Forçar encaixe" para marcar mesmo assim.`);
    const off = outsideWorkingHours(pro, out);
    if (off) throw new Error(`${off} Marque "Forçar encaixe" para marcar mesmo assim.`);
  }
  return out;
}

/** Cartões que se sobrepõem dividem a largura da coluna, lado a lado (encaixes ficam visíveis). */
export function layoutLanes<T extends { start: number; end: number }>(items: T[]): (T & { lane: number; lanes: number })[] {
  const sorted = [...items].sort((x, y) => x.start - y.start || y.end - x.end);
  const out: (T & { lane: number; lanes: number })[] = [];
  let cluster: { item: T; lane: number }[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;
  const flush = () => { cluster.forEach((c) => out.push({ ...c.item, lane: c.lane, lanes: laneEnds.length })); cluster = []; laneEnds = []; clusterEnd = -1; };
  for (const it of sorted) {
    if (cluster.length && it.start >= clusterEnd) flush();
    let lane = laneEnds.findIndex((e) => e <= it.start);
    if (lane < 0) { lane = laneEnds.length; laneEnds.push(it.end); } else laneEnds[lane] = it.end;
    cluster.push({ item: it, lane });
    clusterEnd = Math.max(clusterEnd, it.end);
  }
  flush();
  return out;
}

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Busca por nome do paciente (sem acento nem caixa), telefone ou CPF (só dígitos). */
export function matchesPatient(patient: { fullName: string; phone?: string; cpf?: string } | undefined, query: string) {
  const q = query.trim();
  if (!q || !patient) return false;
  const digits = q.replace(/\D/g, "");
  if (digits.length >= 3 && ((patient.phone ?? "").replace(/\D/g, "").includes(digits) || (patient.cpf ?? "").replace(/\D/g, "").includes(digits))) return true;
  return plain(patient.fullName).includes(plain(q));
}

export const activeProfessionals = (list: Professional[]) => list.filter((p) => p.active);

// ---------- Pendências do dia a dia: "Resolver" (consulta passada sem desfecho) e "Confirmar" ----------

/** Situações em que o paciente ainda não teve desfecho (nem atendido, nem faltou, nem cancelado). */
export const OPEN_STATUSES: AppointmentStatus[] = ["to_confirm", "confirmed", "waiting", "in_service"];

type Slot = Pick<Appointment, "date" | "time" | "durationMinutes" | "status"> & { patientId?: string; kind?: Appointment["kind"] };

const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** O horário do compromisso já passou? Sem hora definida, só depois do dia inteiro. */
export function hasEnded(a: Pick<Appointment, "date" | "time" | "durationMinutes">, now = new Date()): boolean {
  const today = isoOf(now);
  if (a.date !== today) return a.date < today;
  if (!a.time) return false;
  return toMin(a.time) + a.durationMinutes <= toMin(hhmm(now));
}

/** Consulta de paciente que já passou e segue sem Compareceu/Faltou (a confirmar, confirmada, na espera ou na cadeira). */
export function needsOutcome(a: Slot, now = new Date()): boolean {
  return !!a.patientId && a.kind !== "personal" && OPEN_STATUSES.includes(a.status) && hasEnded(a, now);
}

/** Ainda a confirmar e dentro da janela (padrão: hoje e os próximos 2 dias), sem ter começado. */
export function needsConfirmation(a: Slot, now = new Date(), windowDays = 7): boolean {
  if (!a.patientId || a.kind === "personal" || a.status !== "to_confirm" || needsOutcome(a, now)) return false;
  const limit = new Date(now.getFullYear(), now.getMonth(), now.getDate() + windowDays);
  return a.date <= isoOf(limit);
}

const byDateTime = <T extends { date: string; time?: string }>(x: T, y: T) => (x.date + (x.time ?? "")).localeCompare(y.date + (y.time ?? ""));

/**
 * Fonte única das pendências da agenda: o selo das abas, a aba Confirmar, a lista "Resolver"
 * e a ficha do paciente usam este resultado (só muda o filtro por paciente).
 */
export function agendaPending<T extends Slot & { id: string }>(list: T[], now = new Date(), opts: { patientId?: string; confirmDays?: number } = {}) {
  const mine = opts.patientId ? list.filter((a) => a.patientId === opts.patientId) : list;
  const resolve = mine.filter((a) => needsOutcome(a, now)).sort(byDateTime);
  const confirm = mine.filter((a) => needsConfirmation(a, now, opts.confirmDays)).sort(byDateTime);
  return { resolve, confirm, total: resolve.length + confirm.length };
}

// ---------- Horário livre ----------

export const DAY_START_MIN = LEGACY_START_MIN;
export const DAY_END_MIN = LEGACY_END_MIN;

/**
 * Primeiro horário livre do dia (para o mesmo profissional), de `after` em diante, em passos de 15 min.
 * Com `professionals` e um profissional de expediente configurado, só sugere dentro do expediente (nunca no almoço);
 * sem configuração vale a janela antiga 07:00–22:00.
 */
export function nextFreeSlot(db: Pick<Db, "appointments" | "timeBlocks"> & { professionals?: Professional[]; holidays?: ClinicHoliday[] }, q: { date: string; durationMinutes: number; professionalId?: string; roomId?: string; id?: string; after?: string; step?: number }): string | null {
  if (closedHoliday(q.date, db.holidays)) return null; // dia fechado: não sugere horário
  const step = q.step ?? 15;
  const dur = Math.max(5, q.durationMinutes);
  const pro = q.professionalId ? db.professionals?.find((p) => p.id === q.professionalId) : undefined;
  const windows = dayWindows(pro?.workingHours, q.date) ?? [{ start: DAY_START_MIN, end: DAY_END_MIN }];
  const from = q.after ? Math.ceil(toMin(q.after) / step) * step : 0;
  for (const w of windows) {
    for (let start = Math.max(Math.ceil(w.start / step) * step, from); start + dur <= w.end; start += step) {
      const time = fmtMin(start);
      if (!findConflict(db, { id: q.id, date: q.date, time, durationMinutes: dur, status: "to_confirm", professionalId: q.professionalId, roomId: q.roomId })) return time;
    }
  }
  return null;
}

// ---------- Exclusão ----------

/** Quem pode excluir agendamento: dono e recepção. Sem papel conhecido (modo demonstração) vale como dono. */
export function canDeleteAppointment(role: string | undefined | null): boolean {
  return !role || role === "owner" || role === "receptionist";
}
