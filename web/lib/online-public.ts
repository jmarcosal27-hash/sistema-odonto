// Traduz as respostas públicas do banco (online_public / online_busy) para as regras de lib/online-booking.ts. Puro e defensivo:
// a resposta vem da rede, então nada é confiado; o que não bate com o formato é descartado. Sem dados de paciente em lugar nenhum.
import { normalizeWorkingHours } from "./availability.ts";
import { isRealDate } from "./agenda-navigation.ts";
import type { OnlineConfig, OnlineDb, OnlineProcedure } from "./online-booking.ts";
import type { Professional } from "./types";

export interface PublicClinic { clinicName: string; cfg: OnlineConfig; db: OnlineDb; /** relógio da clínica, lido como horário local do navegador (só serve para comparar) */ now: Date }
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const int = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : d);

export function parsePublic(raw: unknown): PublicClinic | null {
  if (!raw || typeof raw !== "object") return null;
  const r = obj(raw);
  const pros: Professional[] = arr(r.professionals).flatMap((x) => {
    const p = obj(x);
    if (typeof p.id !== "string" || !UUID.test(p.id) || typeof p.name !== "string") return [];
    return [{ id: p.id, name: p.name.slice(0, 80), color: "#2563eb", active: true, workingHours: normalizeWorkingHours(p.workingHours as never) }];
  });
  const procedures: OnlineProcedure[] = arr(r.procedures).flatMap((x) => {
    const p = obj(x);
    const d = int(p.durationMinutes, 5, 240, 0);
    return typeof p.name === "string" && p.name.trim() && d ? [{ name: p.name.slice(0, 120), durationMinutes: d }] : [];
  });
  const holidays = arr(r.holidays).flatMap((x) => {
    const h = obj(x);
    return typeof h.date === "string" && isRealDate(h.date) ? [{ id: `${h.date}-${String(h.name ?? "").slice(0, 40)}`, date: h.date, name: String(h.name ?? "Feriado").slice(0, 80), closed: h.closed !== false }] : [];
  });
  const nowRaw = typeof r.now === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(r.now) ? new Date(r.now) : null;
  if (!nowRaw || Number.isNaN(nowRaw.getTime())) return null;
  return {
    clinicName: typeof r.clinicName === "string" ? r.clinicName.slice(0, 120) : "Clínica",
    cfg: { enabled: true, publishedProfessionalIds: pros.map((p) => p.id), procedures, minNoticeHours: int(r.minNoticeHours, 0, 720, 12), maxDaysAhead: int(r.maxDaysAhead, 1, 180, 30), stepMinutes: int(r.stepMinutes, 5, 120, 30) },
    db: { appointments: [], timeBlocks: [], professionals: pros, holidays },
    now: nowRaw,
  };
}

/** Junta as faixas ocupadas ao banco público. Sem id real, sem paciente, sem motivo. */
export function withBusy(base: OnlineDb, raw: unknown): OnlineDb {
  const r = obj(raw);
  const appointments = arr(r.appointments).flatMap((x, i) => {
    const a = obj(x);
    if (typeof a.date !== "string" || !isRealDate(a.date) || typeof a.time !== "string" || !HHMM.test(a.time)) return [];
    return [{ id: `busy-${i}`, kind: "consultation" as const, date: a.date, time: a.time, durationMinutes: int(a.durationMinutes, 5, 600, 30), status: "confirmed" as const, professionalId: typeof a.professionalId === "string" ? a.professionalId : undefined }];
  });
  const timeBlocks = arr(r.blocks).flatMap((x, i) => {
    const b = obj(x);
    if (typeof b.date !== "string" || !isRealDate(b.date) || typeof b.start !== "string" || !HHMM.test(b.start) || typeof b.end !== "string" || !HHMM.test(b.end)) return [];
    return [{ id: `block-${i}`, professionalId: typeof b.professionalId === "string" ? b.professionalId : undefined, date: b.date, startTime: b.start, endTime: b.end, reason: "" }];
  });
  return { ...base, appointments, timeBlocks };
}
