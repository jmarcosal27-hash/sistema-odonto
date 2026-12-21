// Regras do agendamento online (SEM rota pública, SEM banco: só a lógica). Puro.
// Decisões: a solicitação entra como "a confirmar" e RESERVA o horário (a recepção confirma); o visitante só vê horários livres,
// nunca agenda, paciente, bloqueio ou profissional não publicado. Quem expuser isso na internet precisa ainda de: validação no servidor
// com estas funções, limite de requisições, e reserva transacional no banco (a checagem aqui sozinha não evita corrida entre duas pessoas).
import { closedDayMessage, findConflict, outsideWorkingHours, toMin, fmtMin } from "./agenda.ts";
import { dayWindows, LEGACY_END_MIN, LEGACY_START_MIN } from "./availability.ts";
import { isRealDate } from "./agenda-navigation.ts";
import type { Appointment, Professional, TimeBlock } from "./types";
import type { ClinicHoliday } from "./holidays.ts";

export interface OnlineProcedure { name: string; durationMinutes: number }
export interface OnlineConfig {
  enabled: boolean;
  /** Só estes profissionais aparecem para o público. */
  publishedProfessionalIds: string[];
  procedures: OnlineProcedure[];
  minNoticeHours: number;
  maxDaysAhead: number;
  stepMinutes: number;
}
export interface OnlineDb { appointments: Appointment[]; timeBlocks: TimeBlock[]; professionals: Professional[]; holidays?: ClinicHoliday[] }
export interface OnlineRequest { token: string; name: string; phone: string; procedure: string; professionalId: string; date: string; time: string }

export const DEFAULT_CONFIG: OnlineConfig = { enabled: false, publishedProfessionalIds: [], procedures: [], minNoticeHours: 12, maxDaysAhead: 30, stepMinutes: 30 };
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const TOKEN = /^[A-Za-z0-9-]{16,64}$/;
const stamp = (date: string, min: number) => new Date(`${date}T${fmtMin(min)}:00`).getTime();
export const addDaysISO = (d: string, n: number) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };

/** O que o público pode ver de uma clínica: nada de ids internos além do necessário para reservar. */
export interface PublicOffer { professionals: { id: string; name: string }[]; procedures: OnlineProcedure[]; maxDaysAhead: number }
export function publicOffer(db: Pick<OnlineDb, "professionals">, cfg: OnlineConfig): PublicOffer | null {
  if (!cfg.enabled) return null;
  return { professionals: db.professionals.filter((p) => p.active && cfg.publishedProfessionalIds.includes(p.id)).map((p) => ({ id: p.id, name: p.name })), procedures: cfg.procedures, maxDaysAhead: cfg.maxDaysAhead };
}

/** Motivo de o horário não poder ser reservado, ou null se pode. Mesmas regras da agenda interna. */
export function slotProblem(db: OnlineDb, cfg: OnlineConfig, q: { date: string; time: string; durationMinutes: number; professionalId: string }, now: Date): string | null {
  if (!cfg.enabled) return "Agendamento online indisponível.";
  const pro = db.professionals.find((p) => p.id === q.professionalId);
  if (!pro || !pro.active || !cfg.publishedProfessionalIds.includes(pro.id)) return "Profissional indisponível.";
  if (!isRealDate(q.date) || !HHMM.test(q.time)) return "Data ou horário inválido.";
  const start = stamp(q.date, toMin(q.time));
  if (start < now.getTime() + cfg.minNoticeHours * 3600_000) return "Horário com antecedência insuficiente.";
  if (start > now.getTime() + cfg.maxDaysAhead * 86400_000) return "Data além do período disponível.";
  const draft = { date: q.date, time: q.time, durationMinutes: q.durationMinutes, status: "to_confirm" as const, professionalId: pro.id };
  if (closedDayMessage(db.holidays, draft) || outsideWorkingHours(pro, draft) || findConflict(db, draft)) return "Horário indisponível.";
  // Para o público, dia sem expediente configurado é dia fechado quando o profissional tem expediente em outros dias (a agenda interna é mais frouxa).
  if (pro.workingHours && dayWindows(pro.workingHours, q.date) === null) return "Horário indisponível.";
  // sem expediente nenhum cadastrado, o público só vê a janela padrão (nunca madrugada)
  if (!pro.workingHours && (toMin(q.time) < LEGACY_START_MIN || toMin(q.time) + q.durationMinutes > LEGACY_END_MIN)) return "Horário indisponível.";
  return null;
}

/** Horários livres de um dia. Resposta pública: só "HH:mm". Mensagem de motivo nunca sai daqui para o visitante. */
export function publicSlots(db: OnlineDb, cfg: OnlineConfig, q: { date: string; professionalId: string; durationMinutes: number }, now: Date): string[] {
  const pro = db.professionals.find((p) => p.id === q.professionalId);
  const windows = dayWindows(pro?.workingHours, q.date) ?? [{ start: LEGACY_START_MIN, end: LEGACY_END_MIN }];
  const out: string[] = [];
  const step = Math.max(5, cfg.stepMinutes);
  for (const w of windows) for (let m = Math.ceil(w.start / step) * step; m + q.durationMinutes <= w.end; m += step) {
    const time = fmtMin(m);
    if (!slotProblem(db, cfg, { ...q, time }, now)) out.push(time);
  }
  return out;
}

export type Clean = Omit<OnlineRequest, "token"> & { token: string; durationMinutes: number };
/** Valida o pedido do visitante. Lança Error com texto seguro para mostrar. Não confia em nada que veio do navegador. */
export function validateRequest(raw: unknown, cfg: OnlineConfig): Clean {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const s = (k: string) => (typeof r[k] === "string" ? (r[k] as string).trim() : "");
  const name = s("name").replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 80) throw new Error("Informe seu nome.");
  const phone = s("phone").replace(/\D/g, "");
  if (phone.length < 10 || phone.length > 13) throw new Error("Informe um telefone com DDD.");
  const token = s("token");
  if (!TOKEN.test(token)) throw new Error("Pedido inválido. Atualize a página e tente de novo.");
  const proc = cfg.procedures.find((p) => p.name === s("procedure"));
  if (!proc) throw new Error("Escolha um procedimento.");
  if (!cfg.publishedProfessionalIds.includes(s("professionalId"))) throw new Error("Escolha um profissional.");
  if (!isRealDate(s("date")) || !HHMM.test(s("time"))) throw new Error("Escolha data e horário.");
  return { token, name, phone, procedure: proc.name, professionalId: s("professionalId"), date: s("date"), time: s("time"), durationMinutes: proc.durationMinutes };
}

/** Como o pedido se relaciona com os pacientes já cadastrados. Ambíguo NÃO vincula sozinho: a recepção decide. */
export function matchPatient(patients: { id: string; fullName: string; phone?: string }[], name: string, phone: string): { kind: "none" } | { kind: "one"; patientId: string } | { kind: "ambiguous" } {
  const d = phone.replace(/\D/g, "");
  const same = patients.filter((p) => (p.phone ?? "").replace(/\D/g, "").endsWith(d.slice(-10)) && d.length >= 10);
  if (!same.length) return { kind: "none" };
  const plain = (x: string) => x.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const byName = same.filter((p) => plain(p.fullName) === plain(name));
  if (byName.length === 1) return { kind: "one", patientId: byName[0].id };
  return { kind: "ambiguous" };
}

/**
 * Pedido final: revalida tudo (o horário pode ter sido ocupado durante o preenchimento) e devolve a marcação "a confirmar" com origem online.
 * Repetir o mesmo token devolve a marcação que já existe (não duplica).
 */
export function resolveBooking(db: OnlineDb & { onlineRequests?: { token: string; appointmentId: string }[] }, cfg: OnlineConfig, req: Clean, now: Date): { ok: true; duplicate: boolean; appointmentId?: string; draft?: Omit<Appointment, "id"> } | { ok: false; message: string } {
  const prior = db.onlineRequests?.find((x) => x.token === req.token);
  if (prior) return { ok: true, duplicate: true, appointmentId: prior.appointmentId };
  const bad = slotProblem(db, cfg, req, now);
  if (bad) return { ok: false, message: bad === "Horário indisponível." ? "Esse horário acabou de ser ocupado. Escolha outro." : bad };
  return { ok: true, duplicate: false, draft: { kind: "consultation", date: req.date, time: req.time, durationMinutes: req.durationMinutes, status: "to_confirm", professionalId: req.professionalId, procedures: [{ name: req.procedure, priceCents: 0, durationMinutes: req.durationMinutes }], notes: "Solicitado pelo agendamento online" } as Omit<Appointment, "id"> };
}
