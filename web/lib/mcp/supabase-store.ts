import "server-only";
import { supabaseAdmin } from "@/lib/supabase/server";
import { BASE_PROCEDURES, SPECIALTIES } from "@/lib/catalog";
import { TABLES } from "./db";
import type { ApptRow, McpStore, PatientRow, ProcedureRow, Q, Row } from "./store";

// Implementação real do McpStore: service role (ignora RLS), por isso TODA consulta filtra por clinic_id
// recebido do token. Nunca aceite clinic_id vindo de argumentos de ferramenta.

/* eslint-disable @typescript-eslint/no-explicit-any */
const esc = (s: string) => s.replace(/\*/g, "").replace(/[\\%_]/g, (c) => "\\" + c);
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const must = (r: { data: any; error: { message: string } | null }): any => { if (r.error) throw new Error(r.error.message); return r.data; };

const APPT_COLS = "id,date,time,duration_minutes,status,kind,title,notes,patient_id,professional_id,procedures,patients(full_name),professionals(name)";
const apptRow = (r: any): ApptRow => ({
  id: r.id, date: r.date, time: r.time, durationMinutes: r.duration_minutes, status: r.status, kind: r.kind, title: r.title,
  patientId: r.patient_id, patientName: r.patients?.full_name ?? null, professionalId: r.professional_id, professionalName: r.professionals?.name ?? null,
  procedures: Array.isArray(r.procedures) ? r.procedures.map((p: any) => String(p?.name ?? "")).filter(Boolean).slice(0, 20) : [], notes: r.notes,
});
const patientRow = (r: any): PatientRow => ({
  id: r.id, fullName: r.full_name, birthDate: r.birth_date, sex: r.sex, lastVisitAt: r.last_visit_at, recallEnabled: r.recall_enabled,
  cpf: r.cpf, phone: r.phone, email: r.email, address: r.address, notes: r.notes,
});
const PATIENT_COLS = "id,full_name,birth_date,sex,last_visit_at,recall_enabled,cpf,phone,email,address,notes";
const sum = (rows: { amount_cents: number }[]) => rows.reduce((s, r) => s + r.amount_cents, 0);

export function supabaseMcpStore(): McpStore {
  const sb = supabaseAdmin();
  return {
    async findToken(hash) {
      const r = must(await sb.from("mcp_tokens").select("id,clinic_id,name,scopes,expires_at,revoked_at").eq("token_hash", hash).maybeSingle());
      return r ? { id: r.id, clinicId: r.clinic_id, name: r.name, scopes: r.scopes, expiresAt: r.expires_at, revokedAt: r.revoked_at } : null;
    },
    async touchToken(id, at) { must(await sb.from("mcp_tokens").update({ last_used_at: at }).eq("id", id)); },
    async countCallsSince(tokenId, since, writesOnly) {
      let cq = sb.from("mcp_audit_log").select("id", { count: "exact", head: true }).eq("token_id", tokenId).gte("created_at", since);
      if (writesOnly) cq = cq.eq("is_write", true);
      const r = await cq;
      if (r.error) throw new Error(r.error.message);
      return r.count ?? 0;
    },
    async audit(e) {
      must(await sb.from("mcp_audit_log").insert({ clinic_id: e.clinicId, token_id: e.tokenId, method: e.method, tool: e.tool ?? null, status: e.status, error_code: e.errorCode ?? null, duration_ms: e.durationMs, arg_keys: e.argKeys ?? [], ip: e.ip ?? null, is_write: !!e.isWrite, target_ids: e.targetIds ?? [] }));
    },
    async clinic(clinicId) {
      const r = must(await sb.from("clinics").select("name,timezone").eq("id", clinicId).maybeSingle());
      return r ? { name: r.name, timezone: r.timezone } : null;
    },
    async clinicActive(clinicId, at) {
      const r = must(await sb.from("access_grants").select("id").eq("clinic_id", clinicId).gt("expires_at", at).limit(1));
      return Array.isArray(r) && r.length > 0;
    },
    async appointments(clinicId, q) {
      let query = sb.from("appointments").select(APPT_COLS).eq("clinic_id", clinicId).gte("date", q.from).lte("date", q.to);
      if (q.professional) {
        const profs = must(await sb.from("professionals").select("id").eq("clinic_id", clinicId).ilike("name", `%${esc(q.professional)}%`).limit(20));
        if (!profs.length) return [];
        query = query.in("professional_id", profs.map((p: any) => p.id));
      }
      return must(await query.order("date").order("time", { nullsFirst: false }).limit(q.limit)).map(apptRow);
    },
    async pendingAppointments(clinicId, q) {
      const open = "(to_confirm,confirmed,waiting,in_service)";
      const rows = must(await sb.from("appointments").select(APPT_COLS).eq("clinic_id", clinicId).gte("date", q.since)
        .not("patient_id", "is", null).neq("kind", "personal")
        .or(`and(date.gte.${q.today},status.eq.to_confirm),and(date.lte.${q.today},status.in.${open})`).order("date").order("time", { nullsFirst: false }).limit(q.limit));
      return rows.map(apptRow);
    },
    async searchPatients(clinicId, name, limit) {
      return must(await sb.from("patients").select(PATIENT_COLS).eq("clinic_id", clinicId).is("archived_at", null).ilike("full_name", `%${esc(name)}%`).order("full_name").limit(limit)).map(patientRow);
    },
    async patient(clinicId, id) {
      const r = must(await sb.from("patients").select(PATIENT_COLS).eq("clinic_id", clinicId).eq("id", id).is("archived_at", null).maybeSingle());
      return r ? patientRow(r) : null;
    },
    async patientUpcoming(clinicId, patientId, today, limit) {
      return must(await sb.from("appointments").select(APPT_COLS).eq("clinic_id", clinicId).eq("patient_id", patientId).gte("date", today).not("status", "in", "(cancelled,no_show,done)").order("date").order("time").limit(limit)).map(apptRow);
    },
    async patientTreatments(clinicId, patientId, limit) {
      return must(await sb.from("treatments").select("performed_at,procedure_name,price_cents,payment_status,clinical_status").eq("clinic_id", clinicId).eq("patient_id", patientId).order("performed_at", { ascending: false }).limit(limit))
        .map((r: any) => ({ date: r.performed_at, procedure: r.procedure_name, priceCents: r.price_cents, paymentStatus: r.payment_status, clinicalStatus: r.clinical_status }));
    },
    async patientBudgets(clinicId, patientId, limit) {
      return must(await sb.from("budgets").select("presented_at,total_cents,status").eq("clinic_id", clinicId).eq("patient_id", patientId).order("presented_at", { ascending: false }).limit(limit))
        .map((r: any) => ({ presentedAt: r.presented_at, totalCents: r.total_cents, status: r.status }));
    },
    async patientOpenBalance(clinicId, patientId, today) {
      const rows = must(await sb.from("installments").select("amount_cents,due_date").eq("clinic_id", clinicId).eq("patient_id", patientId).is("paid_at", null).limit(2000)) as any[];
      return { openCents: sum(rows), overdueCents: sum(rows.filter((r) => r.due_date < today)) };
    },
    async finance(clinicId, q) {
      const [paid, open, exp] = await Promise.all([
        sb.from("installments").select("amount_cents").eq("clinic_id", clinicId).gte("paid_at", q.from).lte("paid_at", q.to).limit(5000),
        sb.from("installments").select("amount_cents,due_date").eq("clinic_id", clinicId).is("paid_at", null).lte("due_date", q.to).limit(5000),
        sb.from("expenses").select("amount_cents").eq("clinic_id", clinicId).eq("paid", true).gte("spent_at", q.from).lte("spent_at", q.to).limit(5000),
      ]);
      const openRows = must(open) as any[];
      const overdue = openRows.filter((r) => r.due_date < q.today), upcoming = openRows.filter((r) => r.due_date >= q.today && r.due_date >= q.from);
      return { receivedCents: sum(must(paid)), overdueCents: sum(overdue), overdueCount: overdue.length, upcomingCents: sum(upcoming), upcomingCount: upcoming.length, expensesCents: sum(must(exp)) };
    },
    async procedures(clinicId, q) {
      const [custom, settings] = await Promise.all([
        sb.from("custom_procedures").select("id,specialty_id,name").eq("clinic_id", clinicId).limit(1000),
        sb.from("procedure_settings").select("procedure_id,price_cents").eq("clinic_id", clinicId).limit(3000),
      ]);
      const price = new Map<string, number | null>(must(settings).map((s: any) => [s.procedure_id, s.price_cents]));
      const specName = new Map<string, string>(SPECIALTIES.map((s) => [s.id, s.name]));
      const all: ProcedureRow[] = [
        ...BASE_PROCEDURES.map((p) => ({ id: p.id, specialty: specName.get(p.specialtyId) ?? p.specialtyId, group: p.group ?? null, name: p.name, priceCents: price.get(p.id) ?? null, custom: false })),
        ...must(custom).map((p: any) => ({ id: p.id, specialty: specName.get(p.specialty_id) ?? p.specialty_id, group: null, name: p.name, priceCents: price.get(p.id) ?? null, custom: true })),
      ];
      const s = q.search ? norm(q.search) : null, sp = q.specialty ? norm(q.specialty) : null;
      return all.filter((p) => (!s || norm(p.name).includes(s)) && (!sp || norm(p.specialty).includes(sp))).slice(0, q.limit);
    },
    // ---- acesso genérico (só via boundDb): SEMPRE com clinic_id do token; tabela precisa estar na lista ----
    async rows(clinicId, table, q) {
      // O PostgREST corta em 1000 linhas por consulta: acima disso, lê por páginas (peça `order` estável).
      const want = q?.limit ?? 1000;
      if (want <= 1000) return must(await filtered(sb.from(guard(table)).select("*").eq("clinic_id", clinicId), q)) as Row[];
      const out: Row[] = [];
      for (let from = 0; out.length < want; from += 1000) {
        const page = must(await filtered(sb.from(guard(table)).select("*").eq("clinic_id", clinicId), { ...q, limit: undefined }).range(from, from + 999)) as Row[];
        out.push(...page);
        if (page.length < 1000) break;
      }
      return out.slice(0, want);
    },
    async insert(clinicId, table, rows) {
      if (!rows.length) return [];
      return must(await sb.from(guard(table)).insert(rows.map((r) => ({ ...r, clinic_id: clinicId }))).select()) as Row[];
    },
    async update(clinicId, table, q, patch) { return must(await filtered(sb.from(guard(table)).update(patch).eq("clinic_id", clinicId), q).select()) as Row[]; },
    async remove(clinicId, table, q) { return must(await filtered(sb.from(guard(table)).delete().eq("clinic_id", clinicId), q).select()) as Row[]; },
    async upsert(clinicId, table, rows, onConflict) {
      return must(await sb.from(guard(table)).upsert(rows.map((r) => ({ ...r, clinic_id: clinicId })), { onConflict }).select()) as Row[];
    },
    async clinicRow(clinicId) { return must(await sb.from("clinics").select("name,contact,pdf_color,work_mode,timezone,active_specialty_ids").eq("id", clinicId).maybeSingle()) as Row | null; },
    async updateClinic(clinicId, patch) { must(await sb.from("clinics").update(patch).eq("id", clinicId)); },
  };
}

const guard = (t: string) => { if (!(TABLES as readonly string[]).includes(t)) throw new Error("Tabela não permitida."); return t; };
/** Aplica os filtros genéricos (a cláusula da clínica já foi aplicada por quem chama). */
function filtered(query: any, q: Q = {}): any {
  let r = query;
  for (const [k, v] of Object.entries(q.eq ?? {})) r = r.eq(k, v);
  for (const [k, v] of Object.entries(q.neq ?? {})) r = r.neq(k, v);
  for (const [k, v] of Object.entries(q.in ?? {})) r = r.in(k, v);
  for (const [k, v] of Object.entries(q.gte ?? {})) r = r.gte(k, v);
  for (const [k, v] of Object.entries(q.lte ?? {})) r = r.lte(k, v);
  for (const k of q.isNull ?? []) r = r.is(k, null);
  for (const k of q.notNull ?? []) r = r.not(k, "is", null);
  for (const [k, v] of Object.entries(q.ilike ?? {})) r = r.ilike(k, v);
  for (const [k, asc] of q.order ?? []) r = r.order(k, { ascending: asc });
  if (q.limit && typeof r.limit === "function") r = r.limit(q.limit);
  return r;
}
