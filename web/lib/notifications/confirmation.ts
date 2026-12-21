// Programação de confirmações (simulada). Puro: não envia, não guarda, não conhece rede.
// Reaproveita a mesma regra da aba Confirmar (needsConfirmation) para não haver duas ideias do que "precisa confirmar".
import { needsConfirmation } from "../agenda.ts";
import type { Appointment } from "../types";
import type { ConfirmationProvider } from "./provider.ts";

export type JobStatus = "pending" | "simulated" | "failed" | "cancelled" | "superseded";
export interface ConfirmationJob {
  id: string; appointmentId: string;
  /** Idempotência: agendamento + data + hora. Mudou a data/hora, mudou a chave. */
  key: string;
  /** Quando deve sair (ISO). */
  dueAt: string;
  status: JobStatus; attempts: number; lastError?: string;
}
export interface PlanAppt { id: string; patientId?: string; kind: Appointment["kind"]; status: Appointment["status"]; date: string; time?: string; durationMinutes: number }
export interface PlanPatient { id: string; phone?: string; /** false = pediu para não receber. undefined = sem registro (tratado como não autorizado). */ contactAllowed?: boolean }

export const MAX_ATTEMPTS = 3;
export const jobKey = (a: { id: string; date: string; time?: string }) => `${a.id}|${a.date}|${a.time ?? ""}`;
const startOf = (a: { date: string; time?: string }) => new Date(`${a.date}T${a.time ?? "00:00"}:00`);

export interface PlanInput { appointments: PlanAppt[]; patients: PlanPatient[]; jobs: ConfirmationJob[]; now: Date; leadHours?: number; readOnly?: boolean }
export interface Plan { create: { appointmentId: string; key: string; dueAt: string }[]; cancel: { jobId: string; status: "cancelled" | "superseded" }[] }

/**
 * Decide o que criar e o que invalidar. Regras:
 *  - só quem precisa de confirmação (mesma regra da aba Confirmar), com horário, telefone e autorização de contato explícita;
 *  - não repete: se já existe tarefa com a mesma chave (qualquer situação ativa ou concluída), nada novo;
 *  - remarcou (chave mudou) → a antiga vira "superseded"; cancelou/mudou de situação/sumiu → "cancelled";
 *  - acesso vencido (`readOnly`): não cria nada novo, mas ainda invalida o que ficou velho.
 */
export function planConfirmations(i: PlanInput): Plan {
  const lead = (i.leadHours ?? 24) * 3600_000;
  const byId = new Map(i.appointments.map((a) => [a.id, a]));
  const patient = new Map(i.patients.map((p) => [p.id, p]));
  const plan: Plan = { create: [], cancel: [] };

  for (const j of i.jobs) {
    if (j.status !== "pending") continue;
    const a = byId.get(j.appointmentId);
    if (!a || !needsConfirmation(a, i.now)) plan.cancel.push({ jobId: j.id, status: "cancelled" });
    else if (jobKey(a) !== j.key) plan.cancel.push({ jobId: j.id, status: "superseded" });
  }
  if (i.readOnly) return plan;

  const taken = new Set(i.jobs.filter((j) => j.status !== "cancelled" && j.status !== "superseded").map((j) => j.key));
  for (const a of i.appointments) {
    if (!a.time || !needsConfirmation(a, i.now)) continue;
    const p = a.patientId ? patient.get(a.patientId) : undefined;
    if (!p || !(p.phone ?? "").replace(/\D/g, "") || p.contactAllowed !== true) continue;
    const key = jobKey(a);
    if (taken.has(key)) continue;
    taken.add(key);
    const due = Math.max(startOf(a).getTime() - lead, i.now.getTime());
    plan.create.push({ appointmentId: a.id, key, dueAt: new Date(due).toISOString() });
  }
  return plan;
}

/**
 * Processa o que venceu. Resultado "simulated" NUNCA significa entregue. Falha tenta de novo até MAX_ATTEMPTS e depois fica "failed".
 * Cancelado/superado não é processado. Repetir a execução não reenvia o que já foi processado.
 */
export async function runDue(jobs: ConfirmationJob[], now: Date, provider: ConfirmationProvider, info: (j: ConfirmationJob) => { firstName: string; date: string; time: string } | undefined): Promise<ConfirmationJob[]> {
  const out: ConfirmationJob[] = [];
  for (const j of jobs) {
    if (j.status !== "pending" || Date.parse(j.dueAt) > now.getTime()) { out.push(j); continue; }
    const d = info(j);
    if (!d) { out.push({ ...j, status: "cancelled" }); continue; }
    const attempts = j.attempts + 1;
    const r = await provider.sendConfirmation({ key: j.key, appointmentId: j.appointmentId, channel: "whatsapp", ...d });
    out.push(r.ok ? { ...j, attempts, status: "simulated", lastError: undefined }
      : { ...j, attempts, status: attempts >= MAX_ATTEMPTS ? "failed" : "pending", lastError: (r.error ?? "falha").slice(0, 80) });
  }
  return out;
}

export const JOB_LABEL: Record<JobStatus, string> = { pending: "Pendente", simulated: "Simulado (não enviado de verdade)", failed: "Falhou", cancelled: "Cancelado", superseded: "Substituído por remarcação" };
