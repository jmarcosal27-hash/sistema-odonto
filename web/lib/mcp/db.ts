import type { McpStore, Q, Row } from "./store.ts";

// Acesso a dados das ferramentas de escrita/leitura ampla. A clínica vem do TOKEN e fica presa aqui:
// as ferramentas nunca enxergam o clinicId nem passam outro. Tabelas fora da lista (mcp_tokens, mcp_audit_log,
// access_grants, stripe_events...) não existem para o MCP: LLM não vê token, cobrança nem auditoria.

export const TABLES = [
  "patients", "patient_events", "appointments", "time_blocks", "waitlist_entries", "recall_states", "professionals", "rooms", "clinic_holidays",
  "treatments", "installments", "expenses", "treatment_plans", "plan_items", "budgets",
  "clinical_notes", "odontograms", "anamnesis_templates", "anamnesis_records", "prescriptions", "prescription_items", "medications",
  "prescription_templates", "certificates", "custom_documents", "patient_files",
  "sales_stages", "opportunities", "opportunity_events", "sales_goals", "laboratories", "prosthesis_jobs", "prosthesis_events",
  "cash_movements", "cash_receipts", "cash_days", "commission_rules", "commission_payouts", "insurers", "insurer_prices", "billing_batches", "billing_items",
  "custom_procedures", "procedure_settings", "message_templates", "clinic_members",
] as const;
export type Table = (typeof TABLES)[number];

/** Tabelas só de leitura para o MCP (arquivos e pagamentos de comissão envolvem storage/transações próprias). */
const READ_ONLY: readonly Table[] = ["patient_files", "commission_payouts", "billing_batches", "billing_items"];

/** Colunas da clínica que o MCP pode alterar. Fuso, modo de prática, logo, cobrança e vínculo de dono ficam de fora. */
export const CLINIC_EDITABLE = ["name", "contact", "pdf_color", "work_mode", "active_specialty_ids"] as const;

export class DbError extends Error {}

export type BoundDb = {
  rows(table: Table, q?: Q): Promise<Row[]>;
  one(table: Table, q: Q): Promise<Row | null>;
  insert(table: Table, rows: Row | Row[]): Promise<Row[]>;
  update(table: Table, q: Q, patch: Row): Promise<Row[]>;
  remove(table: Table, q: Q): Promise<Row[]>;
  upsert(table: Table, row: Row, onConflict: string): Promise<Row>;
  upsertMany(table: Table, rows: Row[], onConflict: string): Promise<Row[]>;
  clinicRow(): Promise<Row | null>;
  updateClinic(patch: Row): Promise<void>;
};

const known = (t: string): t is Table => (TABLES as readonly string[]).includes(t);
const check = (t: string) => { if (!known(t)) throw new DbError("Tabela não permitida."); };
const writable = (t: Table) => { if (READ_ONLY.includes(t)) throw new DbError("Esta área é somente leitura pelo MCP."); };
const strip = (row: Row) => { const r = { ...row }; delete r.clinic_id; delete r.id; return r; };

/** Papéis que o MCP pode conceder (nunca "owner" nem valores desconhecidos). */
export const GRANTABLE_ROLES = ["dentist", "receptionist", "finance"] as const;

// Colunas que apontam para outra linha da MESMA clínica. Antes de gravar, cada id citado precisa existir na clínica do token:
// assim um id de outra clínica (vindo de argumento da LLM) nunca vira vínculo, mesmo que uma ferramenta esqueça de validar.
const FK_TABLE: Record<string, Table> = {
  patient_id: "patients", professional_id: "professionals", appointment_id: "appointments", treatment_id: "treatments", plan_id: "treatment_plans", plan_item_id: "plan_items",
  budget_id: "budgets", opportunity_id: "opportunities", stage_id: "sales_stages", prescription_id: "prescriptions", medication_id: "medications", insurer_id: "insurers",
  laboratory_id: "laboratories", job_id: "prosthesis_jobs",
};
const SOURCE_TABLE: Record<string, Table> = { treatment: "treatments", installment: "installments", movement: "cash_movements" };

export function boundDb(store: McpStore, clinicId: string): BoundDb {
  async function refs(rows: Row[]) {
    const want = new Map<Table, Set<string>>();
    const add = (t: Table, v: unknown) => {
      if (v === null || v === undefined) return;
      if (typeof v !== "string") throw new DbError("Referência inválida.");
      if (!want.has(t)) want.set(t, new Set());
      want.get(t)!.add(v);
    };
    for (const r of rows) {
      for (const [col, t] of Object.entries(FK_TABLE)) if (col in r) add(t, r[col]);
      if (typeof r.source_type === "string" && r.source_id != null) { const t = SOURCE_TABLE[r.source_type]; if (!t) throw new DbError("Origem inválida."); add(t, r.source_id); }
    }
    for (const [t, ids] of want) {
      const found = await store.rows(clinicId, t, { in: { id: [...ids] }, limit: ids.size });
      if (found.length !== ids.size) throw new DbError("Referência a um registro que não existe nesta clínica. Nada foi alterado.");
    }
  }
  const noOwner = (role: unknown) => { if (!(GRANTABLE_ROLES as readonly unknown[]).includes(role)) throw new DbError("Papel não permitido pelo MCP (só dentist, receptionist ou finance)."); };
  return {
    async rows(table, q) { check(table); return store.rows(clinicId, table, q); },
    async one(table, q) { check(table); return (await store.rows(clinicId, table, { ...q, limit: 1 }))[0] ?? null; },
    async insert(table, rows) {
      check(table); writable(table);
      const list = (Array.isArray(rows) ? rows : [rows]).map((r) => ({ ...r }));
      if (table === "clinic_members") {
        // Só convites: sem usuário, sem papel de dono, sempre pendente. A pessoa entra ao aceitar com o próprio login.
        for (const r of list) { noOwner(r.role); if (r.user_id) throw new DbError("Não é permitido criar dono nem vincular usuário pelo MCP."); r.status = "invited"; r.user_id = null; }
      }
      for (const r of list) delete r.id; // o id é sempre gerado pelo banco (nunca "sequestra" linha existente)
      await refs(list);
      return store.insert(clinicId, table, list.map((r) => ({ ...r, clinic_id: clinicId })));
    },
    async update(table, q, patch) {
      check(table); writable(table);
      const p = strip(patch);
      let query = q;
      if (table === "clinic_members") {
        if ("user_id" in p || "invited_email" in p) throw new DbError("Papel de dono, usuário e e-mail de login não podem ser alterados pelo MCP.");
        if ("role" in p) noOwner(p.role);
        if ("status" in p && p.status !== "disabled") throw new DbError("O MCP só pode desativar membros, nunca ativá-los.");
        query = { ...q, neq: { ...q.neq, role: "owner" } }; // linha do dono é intocável
      }
      await refs([p]);
      return store.update(clinicId, table, query, p);
    },
    async remove(table, q) {
      check(table); writable(table);
      if (table === "clinic_members") throw new DbError("Membros não são apagados pelo MCP: use a desativação.");
      return store.remove(clinicId, table, q);
    },
    async upsert(table, row, onConflict) {
      return (await this.upsertMany(table, [row], onConflict))[0];
    },
    async upsertMany(table, rows, onConflict) {
      check(table); writable(table);
      if (table === "clinic_members") throw new DbError("Operação não permitida.");
      const list = rows.map((r) => { const c = { ...r }; delete c.id; return c; });
      await refs(list);
      return store.upsert(clinicId, table, list.map((r) => ({ ...r, clinic_id: clinicId })), onConflict);
    },
    clinicRow() { return store.clinicRow(clinicId); },
    async updateClinic(patch) {
      const p: Row = {};
      for (const k of CLINIC_EDITABLE) if (k in patch) p[k] = patch[k];
      if (!Object.keys(p).length) throw new DbError("Nada a alterar.");
      await store.updateClinic(clinicId, p);
    },
  };
}
