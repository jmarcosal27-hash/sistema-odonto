// Contrato de acesso a dados do servidor MCP. A implementação real (supabase-store.ts) usa a service role
// e SEMPRE filtra por clinicId; os testes usam uma implementação em memória.
// Todos os métodos recebem clinicId vindo do TOKEN, nunca de argumentos da ferramenta.

export type TokenRow = { id: string; clinicId: string; name: string; scopes: string[]; expiresAt: string; revokedAt: string | null };

export type AuditEntry = {
  clinicId: string; tokenId: string | null; method: string; tool?: string;
  status: "ok" | "error" | "denied" | "rate_limited"; errorCode?: number; durationMs: number; argKeys?: string[]; ip?: string;
  /** Ferramenta de escrita (conta no limite menor de escritas). */
  isWrite?: boolean;
  /** Ids afetados por uma escrita (só identificadores, nunca valores de pacientes). */
  targetIds?: string[];
};

export type ApptRow = {
  id: string; date: string; time: string | null; durationMinutes: number; status: string; kind: string;
  title: string | null; patientId: string | null; patientName: string | null;
  professionalId: string | null; professionalName: string | null; procedures: string[]; notes: string | null;
};

export type PatientRow = {
  id: string; fullName: string; birthDate: string | null; sex: string | null; lastVisitAt: string | null; recallEnabled: boolean;
  cpf: string | null; phone: string | null; email: string | null; address: unknown; notes: string | null;
};

export type TreatmentRow = { date: string; procedure: string; priceCents: number; paymentStatus: string; clinicalStatus: string };
export type BudgetRow = { presentedAt: string; totalCents: number; status: string };
export type FinanceSummary = { receivedCents: number; overdueCents: number; overdueCount: number; upcomingCents: number; upcomingCount: number; expensesCents: number };
export type ProcedureRow = { id: string; specialty: string; group: string | null; name: string; priceCents: number | null; custom: boolean };

/** Linha crua de uma tabela (nomes de colunas do banco). */
export type Row = Record<string, unknown>;
/** Filtro genérico. A cláusula da clínica é sempre acrescentada pela implementação, nunca pelo chamador. */
export type Q = {
  eq?: Row; neq?: Row; in?: Record<string, unknown[]>; gte?: Record<string, string>; lte?: Record<string, string>;
  isNull?: string[]; notNull?: string[]; ilike?: Record<string, string>; order?: [string, boolean][]; limit?: number;
};

export interface McpStore {
  findToken(hash: string): Promise<TokenRow | null>;
  touchToken(id: string, atISO: string): Promise<void>;
  /** `writesOnly`: conta só chamadas de ferramentas de escrita (limite menor). */
  countCallsSince(tokenId: string, sinceISO: string, writesOnly?: boolean): Promise<number>;
  audit(entry: AuditEntry): Promise<void>;

  clinic(clinicId: string): Promise<{ name: string; timezone: string } | null>;
  /** Mesmo critério da função SQL clinic_active(): existe access_grants com expires_at > agora. Sem isso a clínica é só-leitura. */
  clinicActive(clinicId: string, atISO: string): Promise<boolean>;
  appointments(clinicId: string, q: { from: string; to: string; professional?: string; limit: number }): Promise<ApptRow[]>;
  pendingAppointments(clinicId: string, q: { today: string; since: string; limit: number }): Promise<ApptRow[]>;
  searchPatients(clinicId: string, name: string, limit: number): Promise<PatientRow[]>;
  patient(clinicId: string, id: string): Promise<PatientRow | null>;
  patientUpcoming(clinicId: string, patientId: string, today: string, limit: number): Promise<ApptRow[]>;
  patientTreatments(clinicId: string, patientId: string, limit: number): Promise<TreatmentRow[]>;
  patientBudgets(clinicId: string, patientId: string, limit: number): Promise<BudgetRow[]>;
  patientOpenBalance(clinicId: string, patientId: string, today: string): Promise<{ openCents: number; overdueCents: number }>;
  finance(clinicId: string, q: { from: string; to: string; today: string }): Promise<FinanceSummary>;
  procedures(clinicId: string, q: { search?: string; specialty?: string; limit: number }): Promise<ProcedureRow[]>;

  // Acesso genérico por tabela (leitura e escrita das ferramentas). Quem chama é o `boundDb` (db.ts), que fixa a
  // clínica do token, restringe as tabelas e protege papéis de dono. Nunca exponha estes métodos às ferramentas.
  rows(clinicId: string, table: string, q?: Q): Promise<Row[]>;
  insert(clinicId: string, table: string, rows: Row[]): Promise<Row[]>;
  update(clinicId: string, table: string, q: Q, patch: Row): Promise<Row[]>;
  remove(clinicId: string, table: string, q: Q): Promise<Row[]>;
  upsert(clinicId: string, table: string, rows: Row[], onConflict: string): Promise<Row[]>;
  clinicRow(clinicId: string): Promise<Row | null>;
  updateClinic(clinicId: string, patch: Row): Promise<void>;
}
