// Filtros da agenda (situação, procedimento, sala, paciente, cancelados). Puro. O filtro de profissional continua sendo a lista
// de profissionais da tela (já existente); aqui ele só entra na contagem. Os filtros NÃO são persistidos de propósito:
// filtro guardado faz parecer que a agenda está vazia. Nada de nome/CPF/telefone na URL.
import { matchesPatient, NO_PROFESSIONAL } from "./agenda.ts";
import type { Appointment, AppointmentStatus, Patient } from "./types";

export const NO_ROOM = "none";

export interface AgendaFilters {
  statuses: AppointmentStatus[];
  /** Nomes de procedimento (comparação sem diferenciar caixa). Vazio = todos. */
  procedures: string[];
  /** Ids de sala, ou NO_ROOM para "sem sala". Vazio = todas. */
  rooms: string[];
  /** Texto do paciente (nome sem acento, telefone ou CPF). */
  patient: string;
  /** Cancelados ficam de fora por padrão; aqui a pessoa pede para vê-los. */
  showCancelled: boolean;
}

export const emptyFilters = (): AgendaFilters => ({ statuses: [], procedures: [], rooms: [], patient: "", showCancelled: false });

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** Quantos filtros estão ligados (para o selo "N filtros"). `hiddenProfessionals` = profissionais desmarcados na lista. */
export function activeCount(f: AgendaFilters, hiddenProfessionals = 0): number {
  return (f.statuses.length ? 1 : 0) + (f.procedures.length ? 1 : 0) + (f.rooms.length ? 1 : 0) + (f.patient.trim() ? 1 : 0) + (f.showCancelled ? 1 : 0) + (hiddenProfessionals > 0 ? 1 : 0);
}

/**
 * Aplica os filtros. Combinam com E entre tipos e OU dentro do mesmo tipo. Sem nenhum filtro: devolve tudo que não é cancelado.
 * Compromisso pessoal (sem paciente) não passa por filtro de paciente, procedimento nem sala só se esses filtros estiverem ligados.
 */
export function applyFilters(list: Appointment[], f: AgendaFilters, patients: Pick<Patient, "id" | "fullName" | "phone" | "cpf">[]): Appointment[] {
  const byId = new Map(patients.map((p) => [p.id, p]));
  const procs = f.procedures.map(plain);
  const q = f.patient.trim();
  return list.filter((a) => {
    if (a.status === "cancelled" && !f.showCancelled) return false;
    if (f.statuses.length && !f.statuses.includes(a.status)) return false;
    if (procs.length && !(a.procedures ?? []).some((p) => procs.includes(plain(p.name)))) return false;
    if (f.rooms.length && !f.rooms.includes(a.roomId ?? NO_ROOM)) return false;
    if (q && !matchesPatient(a.patientId ? byId.get(a.patientId) : undefined, q)) return false;
    return true;
  });
}

/** Procedimentos que aparecem nos agendamentos (para as opções do filtro), sem repetir, em ordem alfabética. */
export function procedureOptions(list: Pick<Appointment, "procedures">[]): string[] {
  const seen = new Map<string, string>();
  for (const a of list) for (const p of a.procedures ?? []) { const k = plain(p.name); if (k && !seen.has(k)) seen.set(k, p.name.trim()); }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/** Resumo em texto para leitor de tela: "3 resultados" / "Nenhum resultado". */
export const resultsText = (n: number) => (n === 0 ? "Nenhum compromisso com esses filtros." : n === 1 ? "1 compromisso." : `${n} compromissos.`);

export { NO_PROFESSIONAL };
