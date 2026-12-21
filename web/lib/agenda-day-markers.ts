// Marcadores de dia inteiro da agenda (aniversários, feriados, compromissos sem horário). Puro, sem imports de execução.
// Feriados chegam de fora (WP-09); sem dados, nenhum feriado aparece: nunca inventar.

export interface MarkerPatient { id: string; fullName: string; birthDate?: string; archived?: boolean }
export interface MarkerAppointment { id: string; patientId?: string; kind: string; status: string; time?: string }
export interface Holiday { date: string; label: string }
export interface Birthday { patientId: string; name: string }

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/**
 * Dia e mês de `birthDate` iguais aos de `date`. Quem nasceu em 29/02 faz aniversário em 28/02 nos anos não bissextos.
 * Data de nascimento ausente, malformada ou no futuro (ano posterior ao da agenda) não conta.
 */
export function isBirthday(birthDate: string | undefined, date: string): boolean {
  const b = birthDate ? ISO.exec(birthDate) : null;
  const d = ISO.exec(date);
  if (!b || !d) return false;
  const [by, bm, bd] = [Number(b[1]), Number(b[2]), Number(b[3])];
  const [dy, dm, dd] = [Number(d[1]), Number(d[2]), Number(d[3])];
  if (by > dy) return false;
  const day = bm === 2 && bd === 29 && !isLeap(dy) ? 28 : bd;
  return bm === dm && day === dd;
}

/** Aniversariantes entre os pacientes agendados no dia. Cancelados, compromissos pessoais e pacientes arquivados ficam de fora. Sem repetir, em ordem alfabética. */
export function birthdaysOnDay(date: string, appointments: MarkerAppointment[], patients: MarkerPatient[]): Birthday[] {
  const byId = new Map(patients.map((p) => [p.id, p]));
  const seen = new Set<string>();
  const out: Birthday[] = [];
  for (const a of appointments) {
    if (a.kind === "personal" || a.status === "cancelled" || !a.patientId || seen.has(a.patientId)) continue;
    const p = byId.get(a.patientId);
    if (!p || p.archived || !isBirthday(p.birthDate, date)) continue;
    seen.add(p.id);
    out.push({ patientId: p.id, name: p.fullName });
  }
  return out.sort((x, y) => x.name.localeCompare(y.name, "pt-BR"));
}

/** Compromissos sem horário definido (ficam na faixa do dia, não na grade). Cancelados não entram. */
export function untimedOf<T extends MarkerAppointment>(appointments: T[]): T[] {
  return appointments.filter((a) => !a.time && a.status !== "cancelled");
}

/** Feriados do dia a partir de uma lista fornecida. Lista vazia ou data sem feriado: nada. */
export function holidaysOn(date: string, holidays: Holiday[] | undefined): Holiday[] {
  return (holidays ?? []).filter((h) => h.date === date);
}

/** Primeiro nome para chip estreito: "Maria de Souza" → "Maria". */
export const firstName = (full: string) => full.trim().split(/\s+/)[0] ?? "";
