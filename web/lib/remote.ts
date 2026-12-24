"use client";

// Camada de dados REAL (Supabase). Mesmas funções e mesmo formato `Db` da
// camada de demonstração, para as telas não mudarem. Toda permissão é checada
// no banco (RLS + RPCs); aqui só montamos as chamadas.
//
// Estratégia: carrega os dados da clínica inteira (em páginas de 1000 linhas, pois o
// PostgREST corta em 1000 por consulta) e recarrega após cada escrita. Bom para
// consultórios e clínicas pequenas; trocar por consultas por tela quando uma clínica
// passar de alguns milhares de pacientes.

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  HofRecord, HofMap, AnamnesisAnswer, AnamnesisQuestion, AnamnesisRecord, AnamnesisTemplate, Certificate, ClinicalNote, CustomDocument, Medication, PatientFile, Prescription, PrescriptionItem, PrescriptionTemplate,
  Appointment, Budget, Db, Expense, Installment, MessageTemplate, Patient, PatientEvent, PaymentMethod,
  PlanItem, Procedure, Profile, RecallState, RecallStatus, Treatment, TreatmentPlan, WaitlistEntry,
  CashMethod, CashMovement, CashReceiptMeta, CashDay, CommissionRule, CommissionPayout, CommissionPayoutItem,
  Opportunity, OpportunityEvent, SalesStage, Laboratory, ProsthesisEvent, ProsthesisJob, Professional, Room, TimeBlock, AppointmentProcedure,
  PostopRecord, PostopTemplate, ToxinBrand,
} from "./types";
import { MAX_COMMENT } from "./types";
import { BILLING_ENABLED } from "./billing";
import { ANAMNESE_V2_KEY, makeStamp, sameContent } from "./review";
import { ERR_DELIVERED_DELETE, ERR_DELIVERED_EDIT, checkPostopRecord, checkPostopTemplate, sanitizeBlocks, type RecordInput, type TemplateInput } from "./postop-checks";
import { POSOP_MODELOS } from "./content/posop-modelos";
import { ANAMNESE_PADRAO_V2 } from "./content/anamnese-padrao";
import { ERR_BRAND_CHANGED, ERR_BRAND_DUPLICATE, ERR_BRAND_NOT_FOUND, ERR_ONLY_CLINICAL, checkVerifier, nameTaken, sameNumbers, validateBrand, type BrandInput } from "./toxin-checks";
import { normalizeQuestionText } from "./anamnesis-model";
import { supabaseBrowser } from "./supabase/client";
import { dateBR, todayISO, uid } from "./format";
import { cleanTeeth, ODONTOGRAM_NOTE_PREFIX, odontogramNoteBody } from "./odontogram";
import { BASE_PROCEDURES, HOF_SPECIALTY_ID, hasUnanswered } from "./catalog";
import { HOF_ENABLED } from "./flags";
import { normalizeJob, normalizeLab, type JobInput } from "./prosthesis";
import { checkHofItem, cleanMarks } from "./hof";
import { baseProcedureName, checkMovement, checkRule, sameRuleKey } from "./cash";
import { batchStatus, checkItemAmounts, itemStatus, itemsFromTreatments, expectedPayment, normalizeInsurer, eligibleTreatments, type InsurerInput } from "./convenios";
import { normName } from "./convenios-presets";
import type { BillingBatch, BillingItem, Insurer, InsurerPrice, OdontogramTeeth } from "./types";
import { MAX_BLOCK_DAYS, MAX_REPEAT, canDeleteAppointment, prepareAppointment, toMin } from "./agenda";
import { checkSeries, seriesProblem } from "./appointment-series";
import { normalizeWorkingHours, validateWorkingHours, type WorkingHours } from "./availability";
import { checkRoomName } from "./rooms";
import { checkHoliday, type ClinicHoliday } from "./holidays";
import { checkEntry, type AgendaEntry, type EntryDraft } from "./agenda-entries";
import type { RescheduleRec } from "./reschedules";
import { checkLot, checkStockMove, lotBalance, type MovementKind } from "./inventory";
import { EXT, MAX_FILE_BYTES, checkFile } from "./files";

export interface Session { userId: string; email: string; clinicId: string; role: "owner" | "dentist" | "receptionist" | "finance"; memberId: string }
export type RemoteState = { status: "loading" } | { status: "no-clinic"; email: string } | { status: "ready"; db: Db; session: Session } | { status: "error"; message: string };

type Row = Record<string, unknown>;
const s = (v: unknown) => (v === null || v === undefined ? undefined : String(v));

/** Dados de um atendimento avulso: origem no agendamento e forma de pagamento (só vale com paymentStatus "received"). */
export type TreatmentLogInput = Omit<Treatment, "id" | "createdAt"> & { nextAppointmentDate?: string; paymentMethod?: PaymentMethod };
export type TreatmentLogResult = { id: string; methodSaved: boolean };

const METHODS: readonly string[] = ["pix", "credit", "debit", "cash", "transfer", "boleto", "other"];

/** Valida data, origem e forma de pagamento (igual na demonstração e na nuvem). */
export function checkTreatmentInput(db: Db, t: TreatmentLogInput) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.performedAt) || Number.isNaN(Date.parse(t.performedAt))) throw new Error("Data do atendimento inválida.");
  if (t.paymentMethod !== undefined && !METHODS.includes(t.paymentMethod)) throw new Error("Forma de pagamento inválida.");
  if (t.appointmentId !== undefined || t.appointmentProcIndex !== undefined) {
    if (!t.appointmentId || !Number.isInteger(t.appointmentProcIndex) || t.appointmentProcIndex! < 0) throw new Error("Origem do atendimento inválida.");
    if (loggedForAppointment(db, t.appointmentId, t.appointmentProcIndex!)) throw new Error("Esse procedimento já foi lançado para este agendamento.");
  }
}

/** Atendimento já lançado para este agendamento e posição do procedimento (nuvem sem a coluna: sempre undefined). */
export const loggedForAppointment = (db: Db, appointmentId: string, procIndex: number): Treatment | undefined =>
  db.treatments.find((t) => t.appointmentId === appointmentId && t.appointmentProcIndex === procIndex);

/**
 * Para cada procedimento, os itens de orçamento autorizado do paciente ainda não executados que correspondem a ele
 * (mesmo procedureId ou mesmo nome sem sufixo de dente/quantidade). Alinhado por índice com `procs`.
 * Esses itens já têm o valor cobrado nas parcelas: lançar avulso soma em dobro.
 */
export function budgetItemsFor(db: Db, patientId: string, procs: { name: string; procedureId?: string }[]): Treatment[][] {
  const open = db.treatments.filter((t) => t.patientId === patientId && t.paymentStatus === "budget" && t.clinicalStatus === "in_progress"
    && db.budgets.some((b) => b.id === t.budgetId && b.status === "authorized"));
  return procs.map((p) => open.filter((t) => (p.procedureId && t.procedureId === p.procedureId) || baseProcedureName(t.procedureName) === baseProcedureName(p.name)));
}

/** Ids a reajustar: tudo que tem preço, menos HOF enquanto a harmonização estiver desligada. */
export function adjustablePriceIds(db: Db): string[] {
  const hof = HOF_ENABLED ? new Set<string>() : new Set([...BASE_PROCEDURES, ...db.customProcedures].filter((p) => p.specialtyId === HOF_SPECIALTY_ID).map((p) => p.id));
  return Object.keys(db.prices).filter((id) => !hof.has(id));
}

function friendly(e: { message?: string; code?: string } | null): Error {
  const m = e?.message ?? "Algo deu errado.";
  if (e?.code === "42501" || /row-level security|permission/i.test(m)) return new Error("Sem permissão para isso — ou o acesso da clínica venceu (modo só leitura).");
  if (e?.code === "23505" && /treatments_appointment_proc_uq/.test(m)) return new Error("Esse procedimento já foi lançado para este agendamento.");
  if (e?.code === "23505") return new Error(/cpf/i.test(m) ? "Já existe um paciente com esse CPF." : "Esse registro já existe.");
  if (e?.code === "23514") return new Error("Algum valor está fora do permitido. Confira os campos.");
  return new Error(m);
}

async function q<T>(p: PromiseLike<{ data: T; error: { message: string; code?: string } | null }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw friendly(error);
  return data;
}

/** No banco os procedimentos do agendamento usam snake_case (jsonb validado por CHECK). */
function mapProcedures(v: unknown): AppointmentProcedure[] | undefined {
  if (!Array.isArray(v) || !v.length) return undefined;
  return v.map((p: Row) => ({ name: p.name as string, priceCents: p.price_cents as number, durationMinutes: p.duration_minutes as number, procedureId: s(p.procedure_id) }));
}

/** Tabela inexistente (migration não aplicada): PostgREST devolve PGRST205; o Postgres, 42P01. */
export function isMissingTable(e: { code?: string; raw?: string; message?: string } | null | undefined) {
  if (!e) return false;
  if (e.code === "PGRST205" || e.code === "42P01") return true;
  return /could not find the table|relation .* does not exist/i.test(e.raw ?? e.message ?? "");
}

const PAGE = 1000;
const NO_ROWS = "Sem permissão para isso, ou o item já não existe. Só o dono ou quem criou pode alterar ou excluir.";

/** Lê todas as linhas da clínica numa tabela, página por página, com ordem estável. */
async function loadAll(sb: SupabaseClient, table: string, clinicId: string, order: [string, boolean][] = [["id", true]]): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const base = sb.from(table).select("*").eq("clinic_id", clinicId);
    const ordered = order.reduce((b, [col, asc]) => b.order(col, { ascending: asc }), base);
    const { data, error } = await ordered.range(from, from + PAGE - 1);
    if (error) throw Object.assign(friendly(error), { code: error.code, raw: error.message });
    out.push(...((data ?? []) as Row[]));
    if (!data || data.length < PAGE) return out;
  }
}

// Sessão e vínculo do último carregamento completo. Recarregar depois de uma escrita reaproveita isso e
// pula 3 viagens em série (getUser, claim_invites, membro): era o atraso que se sentia ao salvar qualquer coisa.
let known: { user: { id: string; email?: string }; member: Row } | null = null;

export async function loadRemote(sb: SupabaseClient = supabaseBrowser(), fast = false): Promise<RemoteState> {
  let user: { id: string; email?: string };
  let m: Row;
  // getSession lê o token local (sem rede): se a sessão mudou ou sumiu, cai no caminho completo.
  if (fast && known && (await sb.auth.getSession()).data.session?.user.id !== known.user.id) known = null;
  let cur: Row | undefined;
  if (fast && known) {
    const rows = await q(sb.from("clinic_members").select("*").eq("id", known.member.id).eq("status", "active").limit(1));
    cur = (rows as Row[])[0];
    if (!cur) known = null; // membro sumiu ou foi desativado: confirma pelo caminho completo antes de dizer "sem clínica"
  }
  if (fast && known && cur) {
    user = known.user;
    m = known.member = cur;
  } else {
    const { data: { user: u } } = await sb.auth.getUser();
    if (!u) { known = null; return { status: "error", message: "Sessão expirada. Entre de novo." }; }
    user = u;
    const { error: claimError } = await sb.rpc("claim_invites");
    if (claimError) return { status: "error", message: friendly(claimError).message };
    // Ordem determinística (idêntica em middleware.ts e app/api/mcp-tokens): vínculo mais antigo, desempate por clinic_id.
    const members = await q(sb.from("clinic_members").select("*").eq("user_id", user.id).eq("status", "active").order("created_at", { ascending: true }).order("clinic_id", { ascending: true }).limit(1));
    const first = (members as Row[])[0];
    if (!first) { known = null; return { status: "no-clinic", email: user.email ?? "" }; }
    m = first;
    known = { user, member: m };
  }
  const c = m.clinic_id as string;
  const by = (t: string, order?: [string, boolean][]) => loadAll(sb, t, c, order);

  // Módulos da Onda C: se a migration ainda não foi aplicada (tabela não existe), o resto do app segue funcionando
  // e a tela do módulo avisa. Qualquer outro erro (rede, permissão, coluna) sobe: lista vazia esconderia saldo errado.
  const optional = (t: string, order?: [string, boolean][]) => by(t, order).catch((e: { code?: string; raw?: string }) => {
    if (isMissingTable(e)) return [] as Row[];
    throw e;
  });

  let odoMissing = false;
  const [clinic, grants, patients, events, custom, settings, plans, items, budgets, inst, treatments, expenses, appts, templates, waitlist, recall, notes, anaTemplates, anaRecords, meds, rxs, rxItems, rxTemplates, certs, customDocs, files, stages, opps, oppEvents, goals, labs, pjobs, pevents, pros, tblocks, cmov, crec, cdays, crules, cpay, cpitems, insR, insPR, bbR, biR, odoR, roomR, holR, entR, chgR, invP, invL, invM, postopT, postopR, toxinR, hofMapR, hofRecR] =
    await Promise.all([
      q(sb.from("clinics").select("*").eq("id", c).single()), by("access_grants", [["expires_at", false], ["id", true]]),
      by("patients"), by("patient_events"), by("custom_procedures"), by("procedure_settings", [["procedure_id", true]]),
      by("treatment_plans"), by("plan_items", [["position", true], ["id", true]]), by("budgets"), by("installments"),
      by("treatments"), m.role === "owner" || m.role === "finance" ? by("expenses") : Promise.resolve([] as Row[]),
      by("appointments"), by("message_templates", [["kind", true]]), by("waitlist_entries"), by("recall_states", [["patient_id", true]]),
      by("clinical_notes", [["note_date", false], ["id", true]]), by("anamnesis_templates", [["created_at", true], ["id", true]]),
      by("anamnesis_records", [["filled_on", false], ["id", true]]),
      by("medications", [["name", true], ["id", true]]), by("prescriptions", [["issued_on", false], ["id", true]]),
      by("prescription_items", [["position", true], ["id", true]]), by("prescription_templates", [["name", true], ["id", true]]),
      by("certificates", [["issued_on", false], ["id", true]]),
      by("custom_documents", [["issued_on", false], ["id", true]]), by("patient_files", [["created_at", false], ["id", true]]),
      optional("sales_stages", [["position", true], ["id", true]]), optional("opportunities", [["created_at", false], ["id", true]]),
      optional("opportunity_events", [["created_at", true], ["id", true]]), optional("sales_goals", [["month", true]]),
      optional("laboratories", [["name", true], ["id", true]]), optional("prosthesis_jobs", [["created_at", false], ["id", true]]),
      optional("prosthesis_events", [["created_at", true], ["id", true]]),
      optional("professionals", [["name", true], ["id", true]]), optional("time_blocks", [["date", true], ["start_time", true], ["id", true]]),
      // Caixa e comissões: o banco só devolve o que o papel pode ver (dono/financeiro tudo; dentista vinculado, a própria comissão).
      optional("cash_movements", [["occurred_on", true], ["id", true]]), optional("cash_receipts", [["id", true]]), optional("cash_days", [["day", true], ["id", true]]),
      optional("commission_rules", [["id", true]]), optional("commission_payouts", [["paid_on", true], ["id", true]]), optional("commission_payout_items", [["id", true]]),
      // Convênios e faturamento (migration 20261116000007); se ainda não aplicada, as listas vêm vazias.
      optional("insurers", [["name", true], ["id", true]]), optional("insurer_prices", [["procedure_name", true], ["id", true]]),
      optional("billing_batches", [["year", false], ["month", false], ["id", true]]), optional("billing_items", [["performed_on", true], ["id", true]]),
      // Odontograma salvo (migration 20261126000001); se ainda não aplicada, vem vazio e salvar avisa o erro.
      by("odontograms", [["id", true]]).catch((e: { code?: string; raw?: string }) => {
        if (isMissingTable(e)) { odoMissing = true; return [] as Row[]; }
        throw e;
      }),
      // Salas (migration 20261222000002); se ainda não aplicada, a lista vem vazia.
      optional("rooms", [["name", true], ["id", true]]),
      // Feriados e recessos da clínica (migration 20261222000004); se ainda não aplicada, a lista vem vazia.
      optional("clinic_holidays", [["date", true], ["id", true]]),
      // Lembretes e eventos (migration 20261223000001); se ainda não aplicada, a lista vem vazia.
      optional("agenda_entries", [["date", true], ["id", true]]),
      // Histórico de remarcações (migration 20261224000001); sem a tabela, o relatório mostra "indisponível".
      optional("appointment_changes", [["created_at", true], ["id", true]]),
      // Estoque (migration 20261224000002); só dono e dentista leem. Sem a tabela ou sem permissão, vem vazio.
      optional("inventory_products", [["name", true], ["id", true]]), optional("inventory_lots", [["created_at", true], ["id", true]]), optional("inventory_movements", [["created_at", true], ["id", true]]),
      // Orientações / pós-operatório (migration 20261229000001); sem a tabela, a lista vem vazia.
      optional("postop_templates", [["name", true], ["id", true]]), optional("postop_records", [["issued_on", false], ["created_at", false], ["id", true]]),
      // Marcas de toxina (migration 20261230000001); sem a tabela, a lista vem vazia.
      optional("toxin_brands", [["name", true], ["id", true]]), optional("hof_maps", [["created_at", false], ["id", true]]), optional("hof_records", [["created_at", false], ["id", true]]),
    ]);
  const cl = clinic as Row;
  const g = (grants as Row[])[0];
  const itemsByPlan = new Map<string, PlanItem[]>();
  for (const r of items as Row[]) {
    const list = itemsByPlan.get(r.plan_id as string) ?? [];
    list.push({
      id: r.id as string, tooth: (r.tooth_fdi as number) ?? undefined, region: (r.region as PlanItem["region"]) ?? undefined,
      conditions: (r.conditions as PlanItem["conditions"]) ?? [], procedureId: s(r.procedure_id), procedureName: s(r.procedure_name),
      phase: r.phase as PlanItem["phase"], priceCents: (r.price_cents as number) ?? undefined, quantity: r.quantity as number,
      ...(r.hof ? {
        hof: true, hofFace: (r.hof_face as PlanItem["hofFace"]) ?? undefined, hofRegions: (r.hof_regions as string[]) ?? [],
        hofPhotoId: (r.hof_photo_id as string | null) ?? undefined,
        hofMarks: (r.hof_marks as PlanItem["hofMarks"]) ?? [], productAmount: r.product_amount === null ? undefined : Number(r.product_amount),
        productUnit: (r.product_unit as PlanItem["productUnit"]) ?? undefined, dentistName: s(r.dentist_name),
      } : {}),
    });
    itemsByPlan.set(r.plan_id as string, list);
  }

  const rxItemsBy = new Map<string, PrescriptionItem[]>();
  for (const r of rxItems as Row[]) {
    const list = rxItemsBy.get(r.prescription_id as string) ?? [];
    list.push({
      id: r.id as string, medicationId: s(r.medication_id), name: r.name as string, quantity: r.quantity === null ? undefined : Number(r.quantity),
      unit: s(r.unit), posology: r.posology as string, route: r.route as PrescriptionItem["route"], controlled: r.controlled as boolean,
    });
    rxItemsBy.set(r.prescription_id as string, list);
  }
  const snap = (r: Row) => ({ professionalName: s(r.professional_name), professionalCro: s(r.professional_cro), professionalCroUf: s(r.professional_cro_uf) });

  const db: Db = {
    version: 10,
    patients: (patients as Row[]).map((r): Patient => ({
      id: r.id as string, fullName: r.full_name as string, birthDate: s(r.birth_date), sex: (r.sex as Patient["sex"]) ?? undefined,
      cpf: s(r.cpf), phone: s(r.phone), email: s(r.email), address: (r.address as Patient["address"]) ?? undefined,
      guardian: (r.guardian as Patient["guardian"]) ?? undefined, referralSource: s(r.referral_source), notes: s(r.notes),
      recallEnabled: r.recall_enabled as boolean, contactAllowed: typeof r.contact_allowed === "boolean" ? r.contact_allowed : undefined, insurerId: s(r.insurer_id), insuranceCard: s(r.insurance_card), insuranceValidUntil: s(r.insurance_valid_until), archived: !!r.archived_at || undefined, lastVisitAt: s(r.last_visit_at), createdAt: r.created_at as string,
    })),
    events: (events as Row[]).map((r): PatientEvent => ({ id: r.id as string, patientId: r.patient_id as string, kind: r.kind as PatientEvent["kind"], label: r.label as string, createdAt: r.created_at as string, appointmentId: s(r.appointment_id) })),
    customProcedures: (custom as Row[]).map((r): Procedure => ({ id: r.id as string, specialtyId: r.specialty_id as string, group: "Meus procedimentos", name: r.name as string, custom: true })),
    prices: Object.fromEntries((settings as Row[]).filter((r) => r.price_cents !== null).map((r) => [r.procedure_id as string, r.price_cents as number])),
    recallMonths: Object.fromEntries((settings as Row[]).filter((r) => r.recall_months !== null).map((r) => [r.procedure_id as string, r.recall_months as number])),
    plans: (plans as Row[]).map((r): TreatmentPlan => ({
      id: r.id as string, patientId: r.patient_id as string, kind: r.kind as TreatmentPlan["kind"], validityDays: r.validity_days as number,
      items: itemsByPlan.get(r.id as string) ?? [], discountCents: r.discount_cents as number, paymentMethods: r.payment_methods as PaymentMethod[],
      notes: s(r.notes), status: r.status as TreatmentPlan["status"], createdAt: r.created_at as string,
    })),
    budgets: (budgets as Row[]).map((r): Budget => ({
      id: r.id as string, planId: r.plan_id as string, patientId: r.patient_id as string, subtotalCents: r.subtotal_cents as number,
      discountCents: r.discount_cents as number, totalCents: r.total_cents as number, status: r.status as Budget["status"],
      authorizedItemIds: r.authorized_item_ids as string[], presentedAt: r.presented_at as string, authorizedAt: s(r.authorized_at),
    })),
    installments: (inst as Row[]).map((r): Installment => ({
      id: r.id as string, budgetId: r.budget_id as string, patientId: r.patient_id as string, number: r.number as number, of: r.of_total as number,
      dueDate: r.due_date as string, amountCents: r.amount_cents as number, method: (r.method as PaymentMethod) ?? undefined, paidAt: s(r.paid_at),
    })),
    treatments: (treatments as Row[]).map((r): Treatment => ({
      id: r.id as string, patientId: r.patient_id as string, budgetId: s(r.budget_id), planItemId: s(r.plan_item_id), procedureId: s(r.procedure_id),
      procedureName: r.procedure_name as string, performedAt: r.performed_at as string, priceCents: r.price_cents as number,
      paymentStatus: r.payment_status as Treatment["paymentStatus"], clinicalStatus: r.clinical_status as Treatment["clinicalStatus"], createdAt: r.created_at as string,
      appointmentId: s(r.appointment_id), appointmentProcIndex: r.appointment_proc_index == null ? undefined : Number(r.appointment_proc_index),
    })),
    expenses: (expenses as Row[]).map((r): Expense => ({
      id: r.id as string, category: r.category as string, description: s(r.description), amountCents: r.amount_cents as number,
      spentAt: r.spent_at as string, recurring: r.recurring as boolean, paid: r.paid as boolean,
    })),
    appointments: (appts as Row[]).map((r): Appointment => ({
      id: r.id as string, patientId: s(r.patient_id), title: s(r.title), kind: r.kind as Appointment["kind"], date: r.date as string,
      time: r.time ? String(r.time).slice(0, 5) : undefined, durationMinutes: r.duration_minutes as number,
      status: r.status as Appointment["status"], notes: s(r.notes),
      professionalId: s(r.professional_id), procedures: mapProcedures(r.procedures), label: s(r.label), forced: r.forced ? true : undefined, roomId: s(r.room_id), color: s(r.color), seriesId: s(r.series_id), session: r.treatment_session ? (r.treatment_session as Appointment["session"]) : undefined,
    })),
    professionals: (pros as Row[]).map((r): Professional => ({
      id: r.id as string, name: r.name as string, color: r.color as string, active: r.active as boolean,
      // Vindo do banco: se estiver malformado (editado por fora), ignora em vez de travar a agenda inteira.
      ...(r.working_hours && !validateWorkingHours(r.working_hours) ? { workingHours: r.working_hours as WorkingHours } : {}),
    })),
    cashMovements: (cmov as Row[]).map((r): CashMovement => ({
      id: r.id as string, kind: r.kind as CashMovement["kind"], date: r.occurred_on as string, amountCents: r.amount_cents as number, method: r.method as CashMethod,
      category: r.category as string, description: s(r.description), patientId: s(r.patient_id), professionalId: s(r.professional_id), payoutId: s(r.payout_id),
      billingBatchId: s(r.billing_batch_id), reversedAt: s(r.reversed_at), reversalReason: s(r.reversal_reason),
    })),
    cashReceipts: (crec as Row[]).map((r): CashReceiptMeta => ({
      id: r.id as string, sourceType: r.source_type as CashReceiptMeta["sourceType"], sourceId: r.source_id as string, professionalId: s(r.professional_id),
      method: (s(r.method) as CashMethod | undefined), reversedAt: s(r.reversed_at), reversalReason: s(r.reversal_reason),
    })),
    cashDays: (cdays as Row[]).map((r): CashDay => ({
      id: r.id as string, day: r.day as string, openingCents: r.opening_cents as number,
      countedCents: r.counted_cents === null || r.counted_cents === undefined ? undefined : (r.counted_cents as number), closedAt: s(r.closed_at), notes: s(r.notes),
    })),
    commissionRules: (crules as Row[]).map((r): CommissionRule => ({
      id: r.id as string, professionalId: r.professional_id as string, procedureKey: r.procedure_key as string, percent: Number(r.percent), labCostPercent: Number(r.lab_cost_percent),
    })),
    commissionPayouts: (cpay as Row[]).map((r): CommissionPayout => ({
      id: r.id as string, professionalId: s(r.professional_id), professionalName: r.professional_name as string, periodFrom: r.period_from as string, periodTo: r.period_to as string,
      amountCents: r.amount_cents as number, paidOn: r.paid_on as string,
      items: (cpitems as Row[]).filter((i) => i.payout_id === r.id).map((i): CommissionPayoutItem => ({ sourceType: i.source_type as CommissionPayoutItem["sourceType"], sourceId: i.source_id as string, amountCents: i.amount_cents as number })),
    })),
    insurers: (insR as Row[]).map((r): Insurer => ({
      id: r.id as string, name: r.name as string, type: r.type as Insurer["type"], ansCode: s(r.ans_code), active: r.active as boolean,
      paymentDays: r.payment_days as number, closingDay: r.closing_day as number, defaultGlossPercent: Number(r.default_gloss_percent),
      contact: s(r.contact), notes: s(r.notes), suggested: (r.suggested as boolean) || undefined,
    })),
    insurerPrices: (insPR as Row[]).map((r): InsurerPrice => ({ id: r.id as string, insurerId: r.insurer_id as string, procedureKey: r.procedure_key as string, procedureName: r.procedure_name as string, priceCents: r.price_cents as number })),
    billingBatches: (bbR as Row[]).map((r): BillingBatch => ({
      id: r.id as string, insurerId: r.insurer_id as string, year: r.year as number, month: r.month as number, status: r.status as BillingBatch["status"],
      protocol: s(r.protocol), sentOn: s(r.sent_on), expectedOn: s(r.expected_on), cashedCents: r.cashed_cents as number, createdAt: r.created_at as string,
    })),
    billingItems: (biR as Row[]).map((r): BillingItem => ({
      id: r.id as string, batchId: r.batch_id as string, treatmentId: s(r.treatment_id), patientId: r.patient_id as string, cardNumber: s(r.card_number),
      procedureName: r.procedure_name as string, professionalName: s(r.professional_name), performedAt: r.performed_on as string, billedCents: r.billed_cents as number,
      paidCents: r.paid_cents as number, glossCents: r.gloss_cents as number, glossReason: s(r.gloss_reason), status: r.status as BillingItem["status"],
    })),
    rescheduleSince: (chgR as Row[]).find((r) => r.kind === "start")?.created_at as string | undefined,
    rescheduleLog: (chgR as Row[]).filter((r) => r.kind === "reschedule").map((r): RescheduleRec => ({ id: r.id as string, appointmentId: r.appointment_id as string, fromDate: String(r.from_date).slice(0, 10), fromTime: r.from_time ? String(r.from_time).slice(0, 5) : undefined, toDate: String(r.to_date).slice(0, 10), toTime: r.to_time ? String(r.to_time).slice(0, 5) : undefined, at: r.created_at as string, professionalId: (r.professional_id as string | null) ?? undefined, roomId: (r.room_id as string | null) ?? undefined })),
    inventoryProducts: (invP as Row[]).map((r) => ({ id: r.id as string, name: r.name as string, unit: r.unit as string, minStock: r.min_stock as number, active: !!r.active })),
    inventoryLots: (invL as Row[]).map((r) => ({ id: r.id as string, productId: r.product_id as string, code: r.code as string, expiresOn: r.expires_on ? String(r.expires_on).slice(0, 10) : undefined, receivedOn: String(r.received_on).slice(0, 10) })),
    inventoryMovements: (invM as Row[]).map((r) => ({ id: r.id as string, lotId: r.lot_id as string, kind: r.kind as MovementKind, qty: r.qty as number, reason: (r.reason as string) ?? "", at: r.created_at as string, by: (r.created_by as string | null) ?? undefined })),
    entries: (entR as Row[]).map((r): AgendaEntry => ({ id: r.id as string, kind: r.kind as AgendaEntry["kind"], title: r.title as string, date: String(r.date).slice(0, 10), time: r.start_time ? String(r.start_time).slice(0, 5) : undefined, endTime: r.end_time ? String(r.end_time).slice(0, 5) : undefined, allDay: !!r.all_day, professionalId: (r.professional_id as string | null) ?? undefined, completed: !!r.completed })),
    holidays: (holR as Row[]).map((r): ClinicHoliday => ({ id: r.id as string, date: String(r.date).slice(0, 10), name: r.name as string, closed: !!r.closed })),
    rooms: (roomR as Row[]).map((r): Room => ({ id: r.id as string, name: r.name as string, active: r.active as boolean })),
    timeBlocks: (tblocks as Row[]).map((r): TimeBlock => ({
      id: r.id as string, professionalId: s(r.professional_id), date: r.date as string,
      startTime: String(r.start_time).slice(0, 5), endTime: String(r.end_time).slice(0, 5), reason: r.reason as string,
    })),
    templates: (templates as Row[]).map((r): MessageTemplate => ({ kind: r.kind as MessageTemplate["kind"], body: r.body as string })),
    waitlist: (waitlist as Row[]).map((r): WaitlistEntry => ({
      id: r.id as string, patientId: r.patient_id as string, period: r.period as WaitlistEntry["period"], notes: s(r.notes),
      status: r.status as WaitlistEntry["status"], createdAt: r.created_at as string,
    })),
    recall: Object.fromEntries((recall as Row[]).map((r) => [r.patient_id as string, { status: r.status as RecallStatus, dueAt: r.due_at as string, updatedAt: r.updated_at as string } satisfies RecallState])),
    clinicalNotes: (notes as Row[]).map((r): ClinicalNote => ({
      id: r.id as string, patientId: r.patient_id as string, treatmentId: s(r.treatment_id), date: r.note_date as string,
      body: r.body as string, createdAt: r.created_at as string, updatedAt: r.updated_at as string,
    })),
    odontograms: Object.fromEntries((odoR as Row[]).map((r) => [r.patient_id as string, { teeth: (r.teeth as OdontogramTeeth) ?? {}, updatedAt: r.updated_at as string }])),
    odontogramsUnavailable: odoMissing,
    hofRecords: (hofRecR as Row[]).map((r): HofRecord => ({ id: r.id as string, kind: r.kind as HofRecord["kind"], data: (r.data as HofRecord["data"]) ?? {}, createdAt: r.created_at as string })),
    hofMaps: (hofMapR as Row[]).map((r): HofMap => ({
      id: r.id as string, patientId: r.patient_id as string, appliedOn: r.applied_on as string, brand: r.brand as string,
      vialUnits: Number(r.vial_units), recon: r.recon as HofMap["recon"], syringeMl: Number(r.syringe_ml), syringeMarks: Number(r.syringe_marks),
      face: r.face as HofMap["face"], photoId: (r.photo_id as string | null) ?? undefined, points: (r.points as HofMap["points"]) ?? [],
      note: (r.note as string | null) ?? undefined, createdAt: r.created_at as string,
    })),
    toxinBrands: (toxinR as Row[]).map((r): ToxinBrand => ({
      id: r.id as string, name: r.name as string, vialUnits: Number(r.vial_units), unitFactor: Number(r.unit_factor),
      dilutions: Array.isArray(r.dilutions) ? (r.dilutions as Row[]).map((d) => ({ label: String(d.label ?? ""), ml: Number(d.ml) })) : [],
      notes: s(r.notes), verifiedBy: s(r.verified_by), verifiedAt: s(r.verified_at), createdAt: r.created_at as string,
      updatedAt: (r.updated_at as string) ?? (r.created_at as string),
    })),
    postopTemplates: (postopT as Row[]).map((r): PostopTemplate => ({
      id: r.id as string, key: s(r.key), name: r.name as string, area: (r.area as string) ?? "", intro: (r.intro as string) ?? "",
      blocks: sanitizeBlocks(r.blocks), reviewedBy: s(r.reviewed_by), reviewedAt: s(r.reviewed_at), createdAt: r.created_at as string,
    })),
    postopRecords: (postopR as Row[]).map((r): PostopRecord => ({
      id: r.id as string, patientId: r.patient_id as string, templateId: s(r.template_id), templateName: (r.template_name as string) ?? "",
      procedureLabel: (r.procedure_label as string) ?? "", teeth: (r.teeth as number[]) ?? [], arches: (r.arches as PostopRecord["arches"]) ?? [],
      intro: (r.intro as string) ?? "", blocks: sanitizeBlocks(r.blocks), medication: s(r.medication), returnOn: s(r.return_on),
      returnTime: s(r.return_time)?.slice(0, 5), appointmentId: s(r.appointment_id), note: s(r.note), issuedOn: r.issued_on as string,
      deliveredAt: s(r.delivered_at), professionalName: s(r.professional_name),
      templateReviewedBy: s(r.template_reviewed_by), templateReviewedAt: s(r.template_reviewed_at), createdAt: r.created_at as string,
    })),
    anamnesisTemplates: (anaTemplates as Row[]).map((r): AnamnesisTemplate => ({
      id: r.id as string, key: s(r.key), name: r.name as string, questions: r.questions as AnamnesisQuestion[], createdAt: r.created_at as string,
      reviewedBy: s(r.reviewed_by), reviewedAt: s(r.reviewed_at),
    })),
    anamnesisRecords: (anaRecords as Row[]).map((r): AnamnesisRecord => ({
      id: r.id as string, patientId: r.patient_id as string, templateId: s(r.template_id), templateName: r.template_name as string,
      answers: r.answers as AnamnesisAnswer[], filledOn: r.filled_on as string, createdAt: r.created_at as string,
      status: r.status as AnamnesisRecord["status"], revisionOf: s(r.revision_of), completedAt: s(r.completed_at), completedBy: s(r.completed_by),
    })),
    medications: (meds as Row[]).map((r): Medication => ({
      id: r.id as string, name: r.name as string, route: r.route as Medication["route"], controlled: r.controlled as boolean,
      unit: s(r.unit), defaultPosology: s(r.default_posology), createdAt: r.created_at as string,
    })),
    prescriptions: (rxs as Row[]).map((r): Prescription => ({
      id: r.id as string, patientId: r.patient_id as string, ...snap(r), issuedOn: r.issued_on as string, notes: s(r.notes),
      items: rxItemsBy.get(r.id as string) ?? [], createdAt: r.created_at as string, updatedAt: r.updated_at as string,
    })),
    prescriptionTemplates: (rxTemplates as Row[]).map((r): PrescriptionTemplate => ({
      id: r.id as string, name: r.name as string, items: r.items as PrescriptionTemplate["items"], createdAt: r.created_at as string,
    })),
    certificates: (certs as Row[]).map((r): Certificate => ({
      id: r.id as string, patientId: r.patient_id as string, ...snap(r), issuedOn: r.issued_on as string, startsOn: r.starts_on as string,
      kind: r.kind as Certificate["kind"], amount: r.amount as number, cid: s(r.cid), cidConsent: r.cid_consent as boolean,
      purpose: s(r.purpose), createdAt: r.created_at as string, updatedAt: r.updated_at as string,
    })),
    customDocuments: (customDocs as Row[]).map((r): CustomDocument => ({
      id: r.id as string, patientId: r.patient_id as string, ...snap(r), title: r.title as string, body: r.body as string,
      issuedOn: r.issued_on as string, createdAt: r.created_at as string, updatedAt: r.updated_at as string,
    })),
    patientFiles: (files as Row[]).map((r): PatientFile => ({
      id: r.id as string, patientId: r.patient_id as string, name: r.name as string, mime: r.mime as PatientFile["mime"],
      sizeBytes: r.size_bytes as number, createdAt: r.created_at as string,
    })),
    salesStages: (stages as Row[]).map((r): SalesStage => ({ id: r.id as string, name: r.name as string, position: r.position as number, kind: (r.kind as SalesStage["kind"]) ?? undefined })),
    opportunities: (opps as Row[]).map((r): Opportunity => ({
      id: r.id as string, patientId: r.patient_id as string, stageId: r.stage_id as string, budgetId: s(r.budget_id), title: r.title as string,
      valueCents: r.value_cents as number, responsible: s(r.responsible_name), label: s(r.label),
      createdAt: r.created_at as string, updatedAt: r.updated_at as string, stageChangedAt: r.stage_changed_at as string,
    })),
    opportunityEvents: (oppEvents as Row[]).map((r): OpportunityEvent => ({
      id: r.id as string, opportunityId: r.opportunity_id as string, kind: r.kind as OpportunityEvent["kind"], body: r.body as string,
      authorName: s(r.author_name), createdAt: r.created_at as string,
    })),
    salesGoals: Object.fromEntries((goals as Row[]).map((r) => [String(r.month).slice(0, 7), r.goal_cents as number])),
    laboratories: (labs as Row[]).map((r): Laboratory => ({ id: r.id as string, name: r.name as string, phone: s(r.phone), notes: s(r.notes) })),
    prosthesisJobs: (pjobs as Row[]).map((r): ProsthesisJob => ({
      id: r.id as string, patientId: r.patient_id as string, stage: r.stage as ProsthesisJob["stage"], professional: r.professional_name as string,
      description: r.description as string, kind: r.kind as ProsthesisJob["kind"], teeth: s(r.teeth), shade: s(r.shade), laboratoryId: s(r.laboratory_id),
      sentOn: s(r.sent_on), dueOn: s(r.due_on), costCents: r.cost_cents === null ? undefined : Number(r.cost_cents), notes: s(r.notes), label: s(r.label),
      isReturn: r.is_return as boolean, returnReason: s(r.return_reason), createdAt: r.created_at as string, updatedAt: r.updated_at as string, stageChangedAt: r.stage_changed_at as string,
    })),
    prosthesisEvents: (pevents as Row[]).map((r): ProsthesisEvent => ({
      id: r.id as string, jobId: r.job_id as string, kind: r.kind as ProsthesisEvent["kind"], body: r.body as string, authorName: s(r.author_name), createdAt: r.created_at as string,
    })),
    profile: {
      logo: s(cl.logo_data), professionalName: s(m.professional_name), cro: s(m.cro), croUf: s(m.cro_uf), cpf: s(m.cpf), birthDate: s(m.birth_date), workMode: cl.work_mode as Profile["workMode"], contact: s(cl.contact),
      pdfColor: s(cl.pdf_color), theme: m.theme as Profile["theme"], activeSpecialtyIds: cl.active_specialty_ids as string[],
      onboardingDone: cl.onboarding_done as boolean, clinicName: cl.name as string,
    },
    access: {
      plan: (g?.plan as string) ?? "—", startsAt: (g?.starts_at as string) ?? new Date().toISOString(),
      expiresAt: (g?.expires_at as string) ?? new Date(0).toISOString(), email: user.email ?? "",
    },
  };
  return { status: "ready", db, session: { userId: user.id, email: user.email ?? "", clinicId: c, role: m.role as Session["role"], memberId: m.id as string } };
}

/** Funções de escrita. `ctx()` dá cliente, sessão e cache atuais; `refresh()` recarrega depois. */
/** Colunas básicas de um agendamento já validado (sem clinic_id/dentist_id, que vêm da sessão). */
function apptRow(a: Omit<Appointment, "id">) {
  return {
    patient_id: a.patientId ?? null, title: a.title ?? null, kind: a.kind, date: a.date, time: a.time ?? null,
    duration_minutes: a.durationMinutes, status: a.status, notes: a.notes ?? null,
    professional_id: a.professionalId ?? null, label: a.label ?? null, forced: !!a.forced,
    procedures: (a.procedures ?? []).map((p) => ({ name: p.name, price_cents: p.priceCents, duration_minutes: p.durationMinutes, ...(p.procedureId ? { procedure_id: p.procedureId } : {}) })),
    ...(a.roomId ? { room_id: a.roomId } : {}),
  };
}

/**
 * Colunas das migrations novas (cor manual, sessão). Só entram quando há valor (ou havia, para poder limpar),
 * assim o app continua gravando antes de as migrations serem aplicadas.
 */
function extraCols(a: Pick<Appointment, "color" | "session">, before: Pick<Appointment, "color" | "session"> | undefined) {
  return {
    ...(a.color !== undefined || before?.color ? { color: a.color ?? null } : {}),
    ...(a.session !== undefined || before?.session ? { treatment_session: a.session ?? null } : {}),
  };
}

export function makeRemoteApi(ctx: () => { sb: SupabaseClient; session: Session; db: Db }, refresh: () => Promise<void>) {
  const run = async <T>(fn: () => Promise<T>) => { const r = await fn(); await refresh(); return r; };
  /** Mesma regra do modo demonstração: acesso vencido = só consulta. */
  const guardWrite = () => {
    const { db } = ctx();
    if (BILLING_ENABLED && new Date(db.access.expiresAt).getTime() < Date.now()) throw new Error("Seu acesso venceu. Seus dados continuam aqui para consulta; renove para voltar a registrar.");
  };
  const onlyClinical = () => {
    const { session } = ctx();
    if (session.role !== "owner" && session.role !== "dentist") throw new Error("Só o dono e o dentista mexem em orientações e modelos.");
  };
  const MIGRATION_MSG = "Este recurso ainda não está disponível na sua conta (atualização do banco pendente). Fale com o suporte.";
  const missingSchema = (e: { code?: string; raw?: string; message?: string }) => isMissingTable(e) || e.code === "PGRST204" || e.code === "42703" || /column .* does not exist|could not find the .* column/i.test(e.raw ?? e.message ?? "");
  /** Como q(), mas coluna/tabela que falta (migration de orientações pendente) vira a mensagem padrão de atualização pendente. */
  const pq = async <T,>(p: PromiseLike<{ data: T; error: { message: string; code?: string } | null }>): Promise<T> => {
    const { data, error } = await p;
    if (error) throw missingSchema(error) ? new Error(MIGRATION_MSG) : friendly(error);
    return data;
  };
  const ev = (patientId: string, kind: PatientEvent["kind"], label: string) => {
    const { sb, session } = ctx();
    return q(sb.from("patient_events").insert({ clinic_id: session.clinicId, patient_id: patientId, kind, label }));
  };
  /** Evento "Compromisso marcado" ligado ao agendamento (a exclusão leva o evento junto). Sem a migration 20261220000001, grava sem o vínculo. */
  const evForAppointment = async (patientId: string, appointmentId?: string) => {
    const { sb, session } = ctx();
    const row = { clinic_id: session.clinicId, patient_id: patientId, kind: "appointment_scheduled", label: "Compromisso marcado" };
    if (!appointmentId) return q(sb.from("patient_events").insert(row));
    const res = await sb.from("patient_events").insert({ ...row, appointment_id: appointmentId });
    if (res.error && (res.error.code === "PGRST204" || res.error.code === "42703")) return q(sb.from("patient_events").insert(row));
    if (res.error) throw friendly(res.error);
  };
  const touchVisit = async (patientId: string | undefined, date: string) => {
    if (!patientId) return;
    const { sb, db } = ctx();
    const p = db.patients.find((x) => x.id === patientId);
    if (p && (!p.lastVisitAt || p.lastVisitAt.slice(0, 10) < date)) await q(sb.from("patients").update({ last_visit_at: date }).eq("id", patientId));
    await q(sb.from("recall_states").delete().eq("patient_id", patientId));
  };
  const patientRow = (p: Partial<Patient>) => {
    const out: Row = {};
    const map: [keyof Patient, string][] = [["fullName", "full_name"], ["birthDate", "birth_date"], ["sex", "sex"], ["cpf", "cpf"], ["phone", "phone"],
      ["email", "email"], ["address", "address"], ["guardian", "guardian"], ["referralSource", "referral_source"], ["notes", "notes"], ["recallEnabled", "recall_enabled"], ["contactAllowed", "contact_allowed"],
      ["insurerId", "insurer_id"], ["insuranceCard", "insurance_card"], ["insuranceValidUntil", "insurance_valid_until"]];
    for (const [k, col] of map) if (k in p) out[col] = p[k] ?? null;
    return out;
  };

  // paciente e etapa não mudam por aqui: o banco recusa troca de paciente e a etapa muda só por moveJob
  const jobRow = (f: ReturnType<typeof normalizeJob>) => ({
    patient_id: f.patientId, professional_name: f.professional, description: f.description, kind: f.kind, teeth: f.teeth ?? null, shade: f.shade ?? null,
    laboratory_id: f.laboratoryId ?? null, sent_on: f.sentOn ?? null, due_on: f.dueOn ?? null, cost_cents: f.costCents ?? null, notes: f.notes ?? null,
    label: f.label ?? null, is_return: f.isReturn, return_reason: f.returnReason ?? null,
  });

  return {
    patients: {
      create: (input: Partial<Patient>) => run(async () => {
        const { sb, session } = ctx();
        // Responsável = quem cadastra (dono/dentista). O banco reforça isso para dentistas.
        const dentist = session.role === "dentist" || session.role === "owner" ? { dentist_id: session.userId } : {};
        const row = (await q(sb.from("patients").insert({ ...patientRow(input), ...dentist, clinic_id: session.clinicId }).select("id").single())) as Row;
        await ev(row.id as string, "created", "Cadastro criado");
        return row.id as string;
      }),
      update: (id: string, patch: Partial<Patient>) => run(async () => { await q(ctx().sb.from("patients").update(patientRow(patch)).eq("id", id)); }),
      archive: (id: string, archived: boolean) => run(async () => { await q(ctx().sb.from("patients").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", id)); }),
      importRows: (rows: Partial<Patient>[]) => run(async () => {
        const { sb, session, db } = ctx();
        const errors: string[] = []; const ok: Row[] = [];
        rows.forEach((r, i) => {
          if (!r.fullName?.trim()) return errors.push(`Linha ${i + 2}: sem nome`);
          if (r.cpf && db.patients.some((p) => p.cpf === r.cpf)) return errors.push(`Linha ${i + 2}: CPF já cadastrado`);
          ok.push({ ...patientRow({ ...r, fullName: r.fullName.trim() }), clinic_id: session.clinicId,
            ...(session.role === "dentist" || session.role === "owner" ? { dentist_id: session.userId } : {}) });
        });
        for (let i = 0; i < ok.length; i += 500) await q(sb.from("patients").insert(ok.slice(i, i + 500)));
        return { created: ok.length, errors };
      }),
    },

    /** Plano + itens + orçamento numa única transação (RPC create_budget). */
    plans: {
      saveAsBudget: (planJson: string) => run(async () => {
        const { sb, session } = ctx();
        const p = JSON.parse(planJson) as Omit<TreatmentPlan, "id" | "createdAt" | "status">;
        return (await q(sb.rpc("create_budget", {
          p_clinic: session.clinicId, p_patient: p.patientId, p_kind: p.kind, p_validity: p.validityDays,
          p_discount: p.discountCents ?? 0, p_methods: p.paymentMethods ?? [], p_notes: p.notes ?? null,
          p_items: p.items.map(checkHofItem).map((i) => ({ tooth: i.tooth ?? null, region: i.region ?? null, conditions: i.conditions, procedure_id: i.procedureId ?? null,
            procedure_name: i.procedureName ?? null, phase: i.phase, price_cents: i.priceCents ?? null, quantity: i.quantity ?? 1,
            ...(i.hof ? { hof: true, hof_face: i.hofFace, hof_regions: i.hofRegions, hof_marks: i.hofMarks, hof_photo_id: i.hofPhotoId ?? null, product_amount: i.productAmount ?? null,
              product_unit: i.productUnit ?? null, dentist_name: i.dentistName ?? null } : {}) })),
        }))) as string;
      }),
    },

    budgets: {
      authorize: (budgetId: string, itemIds: string[] | undefined, payment: { installments: number; firstDue: string; method?: PaymentMethod; paidNow?: boolean }) => run(async () => {
        const { sb, db } = ctx();
        const b = db.budgets.find((x) => x.id === budgetId);
        const plan = b && db.plans.find((p) => p.id === b.planId);
        await q(sb.rpc("authorize_budget", {
          p_budget: budgetId, p_item_ids: itemIds ?? plan?.items.map((i) => i.id) ?? [], p_installments: payment.installments,
          p_first_due: payment.firstDue, p_method: payment.method ?? null, p_paid_now: !!payment.paidNow,
        }));
      }),
      decline: (budgetId: string) => run(async () => { await q(ctx().sb.rpc("decline_budget", { p_budget: budgetId })); }),
    },

    installments: {
      pay: (id: string, method?: PaymentMethod, date = todayISO()) => run(async () => {
        const { sb, db } = ctx();
        await q(sb.from("installments").update({ paid_at: date, ...(method ? { method } : {}) }).eq("id", id));
        const i = db.installments.find((x) => x.id === id);
        if (i) await ev(i.patientId, "payment_received", `Parcela ${i.number}/${i.of} recebida`);
      }),
      unpay: (id: string) => run(async () => { await q(ctx().sb.from("installments").update({ paid_at: null }).eq("id", id)); }),
    },

    treatments: {
      log: (input: TreatmentLogInput) => run(async (): Promise<TreatmentLogResult> => {
        const { sb, session, db } = ctx();
        const { nextAppointmentDate, paymentMethod, ...t } = input;
        checkTreatmentInput(db, input);
        const row: Row = {
          clinic_id: session.clinicId, patient_id: t.patientId, dentist_id: session.userId, procedure_id: t.procedureId ?? null,
          procedure_name: t.procedureName, performed_at: t.performedAt, price_cents: t.priceCents, payment_status: t.paymentStatus, clinical_status: t.clinicalStatus,
        };
        const insert = (r: Row) => sb.from("treatments").insert(r).select("id").single();
        let res = await insert(t.appointmentId ? { ...row, appointment_id: t.appointmentId, appointment_proc_index: t.appointmentProcIndex } : row);
        // Migration 20261127000001 ainda não aplicada: grava sem a origem (a UI segue com a checagem por paciente/dia/nome).
        if (res.error && t.appointmentId && (res.error.code === "PGRST204" || res.error.code === "42703")) res = await insert(row);
        if (res.error) throw friendly(res.error);
        const id = (res.data as Row).id as string;
        let methodSaved = true;
        if (paymentMethod && t.paymentStatus === "received") {
          // Mesmo lugar do fluxo de recebimento (cash.setReceipt): o caixa lê a forma em cash_receipts. Falha aqui não desfaz o atendimento.
          const { error } = await sb.from("cash_receipts").insert({ clinic_id: session.clinicId, source_type: "treatment", source_id: id, method: paymentMethod });
          methodSaved = !error;
        }
        // O atendimento já está gravado: falha nos passos abaixo não pode propagar, senão run() pula o refresh()
        // e o cache local fica sem o atendimento (permitindo lançar de novo). Nada aqui lança, então run() sempre atualiza.
        try { await touchVisit(t.patientId, t.performedAt); } catch { /* secundário */ }
        try {
          await ev(t.patientId, "treatment_done", `${t.procedureName} realizado`);
          if (t.paymentStatus === "received") await ev(t.patientId, "payment_received", "Pagamento registrado");
        } catch { /* secundário */ }
        if (nextAppointmentDate) {
          try {
            await q(sb.from("appointments").insert({ clinic_id: session.clinicId, patient_id: t.patientId, dentist_id: session.userId, kind: "return", date: nextAppointmentDate, duration_minutes: 30 }));
            await ev(t.patientId, "appointment_scheduled", "Retorno agendado");
          } catch { /* retorno não agendado não desfaz o atendimento */ }
        }
        return { id, methodSaved };
      }),
      update: (id: string, patch: Partial<Treatment>) => run(async () => {
        const { sb, db } = ctx();
        const t = db.treatments.find((x) => x.id === id);
        const row: Row = {};
        if (patch.paymentStatus) row.payment_status = patch.paymentStatus;
        if (patch.clinicalStatus) row.clinical_status = patch.clinicalStatus;
        if (patch.performedAt) row.performed_at = patch.performedAt;
        await q(sb.from("treatments").update(row).eq("id", id));
        if (t && patch.clinicalStatus === "done") await touchVisit(t.patientId, todayISO());
        if (t && t.paymentStatus === "pending" && patch.paymentStatus === "received") await ev(t.patientId, "payment_received", `Recebido: ${t.procedureName}`);
      }),
    },

    appointments: {
      /** Série: valida todas as datas e grava numa ÚNICA inserção (uma requisição = tudo ou nada). */
      saveSeries: (base: Omit<Appointment, "id">, dates: string[]) => run(async () => {
        const { sb, session, db } = ctx();
        if (dates.length < 1 || dates.length > MAX_REPEAT) throw new Error(`Uma série tem de 1 a ${MAX_REPEAT} datas.`);
        const check = checkSeries(db, base, dates);
        if (!check.ok) throw new Error(seriesProblem(check, dateBR));
        const seriesId = dates.length > 1 ? crypto.randomUUID() : undefined;
        const rows = check.ready.map((a) => ({ ...apptRow(a), ...(seriesId ? { series_id: seriesId } : {}), ...extraCols(a, undefined), clinic_id: session.clinicId, dentist_id: session.userId }));
        const made = await q(sb.from("appointments").insert(rows).select("id"));
        if (base.patientId) await evForAppointment(base.patientId, (made as Row[] | null)?.[0]?.id as string | undefined);
        if (base.patientId && base.status !== "cancelled" && dates.some((d) => d >= todayISO())) {
          await q(sb.from("waitlist_entries").update({ status: "placed" }).eq("patient_id", base.patientId).in("status", ["waiting", "contacted"]));
        }
      }),
      save: (input: Omit<Appointment, "id"> & { id?: string }) => run(async () => {
        const { sb, session, db } = ctx();
        const a = prepareAppointment(db, input);
        const row = { patient_id: a.patientId ?? null, title: a.title ?? null, kind: a.kind, date: a.date, time: a.time ?? null,
          duration_minutes: a.durationMinutes, status: a.status, notes: a.notes ?? null,
          professional_id: a.professionalId ?? null, label: a.label ?? null, forced: !!a.forced,
          // room_id só vai quando há sala (ou havia): gravar nome/horário continua funcionando antes da migration das salas.
          ...(a.roomId !== undefined || db.appointments.find((x) => x.id === a.id)?.roomId ? { room_id: a.roomId ?? null } : {}),
          ...extraCols(a, db.appointments.find((x) => x.id === a.id)),
          procedures: (a.procedures ?? []).map((p) => ({ name: p.name, price_cents: p.priceCents, duration_minutes: p.durationMinutes, ...(p.procedureId ? { procedure_id: p.procedureId } : {}) })) };
        if (a.id) await q(sb.from("appointments").update(row).eq("id", a.id));
        else {
          const made = await q(sb.from("appointments").insert({ ...row, clinic_id: session.clinicId, dentist_id: session.userId }).select("id"));
          if (a.patientId) await evForAppointment(a.patientId, (made as Row[] | null)?.[0]?.id as string | undefined);
        }
        if (a.patientId && a.status !== "cancelled" && a.date >= todayISO()) {
          await q(sb.from("waitlist_entries").update({ status: "placed" }).eq("patient_id", a.patientId).in("status", ["waiting", "contacted"]));
        }
        if (a.status === "done") await touchVisit(a.patientId, a.date);
      }),
      remove: (id: string) => run(async () => {
        const { sb, session } = ctx();
        if (!canDeleteAppointment(session.role)) throw new Error("Só o dono e a recepção excluem agendamentos. Use Cancelar consulta para liberar o horário.");
        // Lançamentos financeiros feitos a partir dele ficam (treatments.appointment_id vira nulo no banco).
        const rows = await q(sb.from("appointments").delete().eq("id", id).eq("clinic_id", session.clinicId).select("id"));
        if (!rows?.length) throw new Error("Não foi possível excluir: agendamento não encontrado ou sem permissão.");
      }),
      setStatus: (id: string, status: Appointment["status"]) => run(async () => {
        const { sb, db } = ctx();
        await q(sb.from("appointments").update({ status }).eq("id", id));
        const a = db.appointments.find((x) => x.id === id);
        if (a && status === "done") await touchVisit(a.patientId, a.date);
      }),
    },

    inventory: {
      saveProduct: (p: { id?: string; name: string; unit: string; minStock: number; active?: boolean }) => run(async () => {
        const { sb, session, db } = ctx();
        const name = p.name.trim(), unit = p.unit.trim();
        if (!name || name.length > 80) throw new Error("Informe o nome do material (até 80 letras).");
        if (!unit || unit.length > 20) throw new Error("Informe a unidade (ex.: un, caixa, tubete).");
        if (!Number.isInteger(p.minStock) || p.minStock < 0) throw new Error("O estoque mínimo deve ser um número inteiro, zero ou mais.");
        if (db.inventoryProducts.some((x) => x.id !== p.id && x.name.trim().toLowerCase() === name.toLowerCase())) throw new Error("Já existe um material com esse nome.");
        const row = { name, unit, min_stock: p.minStock, ...(p.active === undefined ? {} : { active: p.active }) };
        if (p.id) { const rows = await q(sb.from("inventory_products").update(row).eq("id", p.id).select("id")); if (!rows?.length) throw new Error("Sem permissão para o estoque."); }
        else await q(sb.from("inventory_products").insert({ ...row, clinic_id: session.clinicId }));
      }),
      addLot: (l: { productId: string; code: string; expiresOn?: string; qty: number }) => run(async () => {
        const { sb, session, db } = ctx();
        checkLot(l, db.inventoryLots);
        checkStockMove({ kind: "in", qty: l.qty, reason: "" }, { id: "", productId: l.productId, code: l.code, expiresOn: l.expiresOn, receivedOn: "" }, 0, new Date().toISOString().slice(0, 10));
        const made = await q(sb.from("inventory_lots").insert({ clinic_id: session.clinicId, product_id: l.productId, code: l.code.trim(), expires_on: l.expiresOn || null }).select("id"));
        const id = (made as Row[])?.[0]?.id as string | undefined;
        if (!id) throw new Error("Não foi possível criar o lote.");
        await q(sb.rpc("inventory_move", { p_lot: id, p_kind: "in", p_qty: l.qty, p_reason: "Entrada do lote" }));
      }),
      move: (m: { lotId: string; kind: MovementKind; qty: number; reason: string }) => run(async () => {
        const { sb, db } = ctx();
        const lot = db.inventoryLots.find((x) => x.id === m.lotId);
        if (!lot) throw new Error("Lote não encontrado.");
        checkStockMove(m, lot, lotBalance(db.inventoryMovements, lot.id), new Date().toISOString().slice(0, 10)); // aviso rápido; quem decide de verdade é o banco (trava o lote)
        await q(sb.rpc("inventory_move", { p_lot: m.lotId, p_kind: m.kind, p_qty: m.qty, p_reason: m.reason.trim() }));
      }),
    },

    entries: {
      save: (e: EntryDraft) => run(async () => {
        const { sb, session } = ctx();
        const c = checkEntry(e);
        const row = { kind: c.kind, title: c.title, date: c.date, start_time: c.time ?? null, end_time: c.endTime ?? null, all_day: c.allDay, professional_id: c.professionalId ?? null };
        if (e.id) {
          const rows = await q(sb.from("agenda_entries").update(row).eq("id", e.id).select("id"));
          if (!rows?.length) throw new Error("Não foi possível salvar este item.");
        } else await q(sb.from("agenda_entries").insert({ ...row, clinic_id: session.clinicId }));
      }),
      toggle: (id: string) => run(async () => {
        const { sb, db } = ctx();
        const cur = db.entries.find((x) => x.id === id);
        if (cur) await q(sb.from("agenda_entries").update({ completed: !cur.completed }).eq("id", id));
      }),
      remove: (id: string) => run(async () => { await q(ctx().sb.from("agenda_entries").delete().eq("id", id)); }),
    },

    holidays: {
      save: (h: { id?: string; date: string; name: string; closed: boolean }) => run(async () => {
        const { sb, session, db } = ctx();
        const clean = checkHoliday(h, db.holidays, h.id);
        if (h.id) {
          const rows = await q(sb.from("clinic_holidays").update(clean).eq("id", h.id).select("id"));
          if (!rows?.length) throw new Error("Sem permissão para isso. Só o dono da clínica gerencia os feriados.");
        } else await q(sb.from("clinic_holidays").insert({ ...clean, clinic_id: session.clinicId }));
      }),
      remove: (id: string) => run(async () => {
        const rows = await q(ctx().sb.from("clinic_holidays").delete().eq("id", id).select("id"));
        if (!rows?.length) throw new Error("Sem permissão para isso. Só o dono da clínica gerencia os feriados.");
      }),
    },

    rooms: {
      save: (r: { id?: string; name: string; active: boolean }) => run(async () => {
        const { sb, session, db } = ctx();
        const name = checkRoomName(r.name, db.rooms, r.id);
        const row = { name, active: r.active };
        if (r.id) {
          const rows = await q(sb.from("rooms").update(row).eq("id", r.id).select("id"));
          if (!rows?.length) throw new Error("Sem permissão para isso. Só o dono da clínica gerencia as salas.");
        } else await q(sb.from("rooms").insert({ ...row, clinic_id: session.clinicId }));
      }),
      remove: (id: string) => run(async () => {
        const rows = await q(ctx().sb.from("rooms").delete().eq("id", id).select("id"));
        if (!rows?.length) throw new Error("Sem permissão para isso. Só o dono da clínica gerencia as salas.");
      }),
    },

    professionals: {
      save: (p: { id?: string; name: string; color: string; active: boolean; workingHours?: WorkingHours | null }) => run(async () => {
        const { sb, session } = ctx();
        const name = p.name.trim();
        if (!name) throw new Error("Dê um nome ao profissional.");
        // working_hours só vai na gravação quando o expediente foi tocado (undefined = não mexe), assim salvar nome/cor
        // continua funcionando mesmo antes de a migration do expediente ser aplicada.
        const hours = p.workingHours === undefined ? undefined : normalizeWorkingHours(p.workingHours) ?? null;
        const row = { name, color: p.color, active: p.active, ...(hours !== undefined ? { working_hours: hours } : {}) };
        if (p.id) {
          const rows = await q(sb.from("professionals").update(row).eq("id", p.id).select("id"));
          if (!rows?.length) throw new Error("Sem permissão para isso. Só o dono da clínica gerencia os profissionais.");
        } else await q(sb.from("professionals").insert({ ...row, clinic_id: session.clinicId }));
      }),
      remove: (id: string) => run(async () => {
        const rows = await q(ctx().sb.from("professionals").delete().eq("id", id).select("id"));
        if (!rows?.length) throw new Error("Sem permissão para isso. Só o dono da clínica gerencia os profissionais.");
      }),
    },

    timeBlocks: {
      create: (b: { professionalId?: string; dates: string[]; startTime: string; endTime: string; reason: string }) => run(async () => {
        const { sb, session } = ctx();
        const reason = b.reason.trim() || "Bloqueio";
        if (!b.startTime || !b.endTime || toMin(b.endTime) <= toMin(b.startTime)) throw new Error("O fim precisa ser depois do início.");
        if (!b.dates.length || b.dates.length > MAX_BLOCK_DAYS) throw new Error(`Escolha de 1 a ${MAX_BLOCK_DAYS} dias.`);
        await q(sb.from("time_blocks").insert(b.dates.map((date) => ({ clinic_id: session.clinicId, professional_id: b.professionalId ?? null, date, start_time: b.startTime, end_time: b.endTime, reason }))));
      }),
      remove: (id: string) => run(async () => {
        const rows = await q(ctx().sb.from("time_blocks").delete().eq("id", id).select("id"));
        if (!rows?.length) throw new Error(NO_ROWS);
      }),
    },

    waitlist: {
      add: (e: Omit<WaitlistEntry, "id" | "createdAt" | "status">) => run(async () => {
        const { sb, session, db } = ctx();
        if (db.waitlist.some((x) => x.patientId === e.patientId && (x.status === "waiting" || x.status === "contacted"))) throw new Error("Esse paciente já está na lista de espera.");
        await q(sb.from("waitlist_entries").insert({ clinic_id: session.clinicId, patient_id: e.patientId, period: e.period, notes: e.notes ?? null }));
      }),
      setStatus: (id: string, status: WaitlistEntry["status"]) => run(async () => { await q(ctx().sb.from("waitlist_entries").update({ status }).eq("id", id)); }),
    },

    recall: {
      setStatus: (patientId: string, status: RecallStatus, dueAt: string) => run(async () => {
        const { sb, session } = ctx();
        await q(sb.from("recall_states").upsert({ clinic_id: session.clinicId, patient_id: patientId, status, due_at: dueAt, updated_at: new Date().toISOString() }));
      }),
    },

    expenses: {
      create: (e: Omit<Expense, "id">) => run(async () => {
        await q(ctx().sb.from("expenses").insert({ clinic_id: ctx().session.clinicId, category: e.category, description: e.description ?? null,
          amount_cents: e.amountCents, spent_at: e.spentAt, recurring: e.recurring, paid: e.paid ?? true }));
      }),
      setPaid: (id: string, paid: boolean) => run(async () => { await q(ctx().sb.from("expenses").update({ paid }).eq("id", id)); }),
      remove: (id: string) => run(async () => { await q(ctx().sb.from("expenses").delete().eq("id", id)); }),
    },

    // Convênios: mesmas regras da camada local (./convenios); o banco repete os limites e o isolamento entre clínicas.
    insurance: {
      saveInsurer: (f: InsurerInput) => run(async () => {
        const { sb, session, db } = ctx();
        const r = normalizeInsurer(f);
        if (db.insurers.some((x) => x.id !== f.id && normName(x.name) === normName(r.name))) throw new Error("Já existe um convênio com esse nome.");
        const row = { name: r.name, type: r.type, ans_code: r.ansCode ?? null, active: r.active, payment_days: r.paymentDays, closing_day: r.closingDay,
          default_gloss_percent: r.defaultGlossPercent, contact: r.contact ?? null, notes: r.notes ?? null, suggested: !!f.suggested };
        if (f.id) {
          const rows = await q(sb.from("insurers").update(row).eq("id", f.id).select("id"));
          if (!rows?.length) throw new Error("Sem permissão para isso.");
        } else await q(sb.from("insurers").insert({ ...row, clinic_id: session.clinicId }));
      }),
      importPreset: (list: { name: string; type: InsurerInput["type"]; ans?: string }[]) => run(async () => {
        const { sb, session, db } = ctx();
        const have = new Set(db.insurers.map((x) => normName(x.name)));
        const rows = list.filter((p) => !have.has(normName(p.name)) && have.add(normName(p.name)))
          .map((p) => ({ clinic_id: session.clinicId, name: p.name, type: p.type, ans_code: p.ans || null, active: false, suggested: true }));
        if (rows.length) await q(sb.from("insurers").insert(rows));
        return rows.length;
      }),
      removeInsurer: (id: string) => run(async () => {
        const { sb, db } = ctx();
        if (db.billingBatches.some((b) => b.insurerId === id)) throw new Error("Este convênio tem lotes de faturamento. Desative em vez de excluir.");
        const rows = await q(sb.from("insurers").delete().eq("id", id).select("id"));
        if (!rows?.length) throw new Error("Sem permissão para isso. Só o dono da clínica exclui convênios.");
      }),
      savePrice: (insurerId: string, procedureKey: string, procedureName: string, priceCents: number) => run(async () => {
        if (!Number.isInteger(priceCents) || priceCents < 0) throw new Error("Informe um valor válido.");
        const { sb, session } = ctx();
        await q(sb.from("insurer_prices").upsert({ clinic_id: session.clinicId, insurer_id: insurerId, procedure_key: procedureKey, procedure_name: procedureName, price_cents: priceCents }, { onConflict: "insurer_id,procedure_key" }));
      }),
      removePrice: (insurerId: string, procedureKey: string) => run(async () => {
        const rows = await q(ctx().sb.from("insurer_prices").delete().eq("insurer_id", insurerId).eq("procedure_key", procedureKey).select("id"));
        if (!rows?.length) throw new Error("Sem permissão para isso. Só o dono da clínica remove valores.");
      }),
      createBatch: (insurerId: string, year: number, month: number, treatmentIds: string[], professionalName?: string) => run(async () => {
        const { sb, session, db } = ctx();
        const ins = db.insurers.find((x) => x.id === insurerId);
        if (!ins) throw new Error("Convênio não encontrado.");
        const ok = new Set(treatmentIds);
        const list = eligibleTreatments(db, insurerId, year, month).filter((t) => ok.has(t.id));
        if (!list.length) throw new Error("Escolha ao menos um atendimento para faturar.");
        const b = (await q(sb.from("billing_batches").insert({ clinic_id: session.clinicId, insurer_id: insurerId, year, month }).select("id").single())) as Row;
        try {
          await q(sb.from("billing_items").insert(itemsFromTreatments(db, ins, list, professionalName).map((i) => ({
            clinic_id: session.clinicId, batch_id: b.id, treatment_id: i.treatmentId ?? null, patient_id: i.patientId, card_number: i.cardNumber ?? null,
            procedure_name: i.procedureName, professional_name: i.professionalName ?? null, performed_on: i.performedAt, billed_cents: i.billedCents }))));
        } catch (e) { await sb.from("billing_batches").delete().eq("id", b.id as string); throw e; } // dono apaga; se não puder, sobra lote vazio em rascunho
        return b.id as string;
      }),
      submitBatch: (id: string, protocol: string, sentOn: string) => run(async () => {
        const { sb, db } = ctx();
        const b = db.billingBatches.find((x) => x.id === id);
        if (!b) throw new Error("Lote não encontrado.");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(sentOn)) throw new Error("Informe a data de envio.");
        const ins = db.insurers.find((x) => x.id === b.insurerId);
        const rows = await q(sb.from("billing_batches").update({ protocol: protocol.trim().slice(0, 60) || null, sent_on: sentOn, expected_on: expectedPayment(sentOn, ins?.paymentDays ?? 30),
          status: batchStatus(sentOn, db.billingItems.filter((i) => i.batchId === id)) }).eq("id", id).select("id"));
        if (!rows?.length) throw new Error("Sem permissão para isso.");
      }),
      updateItem: (id: string, f: { paidCents: number; glossCents: number; glossReason?: string }) => run(async () => {
        const { sb, db } = ctx();
        const it = db.billingItems.find((x) => x.id === id);
        if (!it) throw new Error("Item não encontrado.");
        checkItemAmounts(it.billedCents, f.paidCents, f.glossCents, f.glossReason);
        const b = db.billingBatches.find((x) => x.id === it.batchId);
        if (!b?.sentOn) throw new Error("Marque o lote como enviado antes de registrar pagamento.");
        const status = itemStatus(it.billedCents, f.paidCents, f.glossCents);
        // O banco recalcula o status do item e do lote (gatilhos), enxergando todos os itens mesmo no modo dividido.
        const rows = await q(sb.from("billing_items").update({ paid_cents: f.paidCents, gloss_cents: f.glossCents, gloss_reason: f.glossCents > 0 ? f.glossReason?.trim().slice(0, 300) : null, status }).eq("id", id).select("id"));
        if (!rows?.length) throw new Error("Sem permissão para isso.");
      }),
      /** Lança no caixa o que o convênio pagou e ainda não entrou. O banco trava o lote e calcula o valor: nunca duplica. */
      cashBatch: (id: string) => run(async () => {
        const { sb } = ctx();
        return (await q(sb.rpc("cash_billing_batch", { p_batch: id, p_on: todayISO() }))) as number;
      }),
      removeBatch: (id: string) => run(async () => {
        const rows = await q(ctx().sb.from("billing_batches").delete().eq("id", id).select("id"));
        if (!rows?.length) throw new Error("Sem permissão para isso. Só o dono da clínica exclui lotes.");
      }),
    },

    // Caixa: lê de parcelas/atendimentos/despesas; aqui só o que é do caixa. Estorno marca o registro, nunca apaga.
    cash: {
      addMovement: (m: Omit<CashMovement, "id" | "reversedAt" | "reversalReason">) => run(async () => {
        const bad = checkMovement(m); if (bad) throw new Error(bad);
        await q(ctx().sb.from("cash_movements").insert({ clinic_id: ctx().session.clinicId, kind: m.kind, occurred_on: m.date, amount_cents: m.amountCents, method: m.method,
          category: m.category.trim(), description: m.description?.trim() || null, patient_id: m.patientId ?? null, professional_id: m.professionalId ?? null }));
      }),
      reverse: (source: "installment" | "treatment" | "movement", id: string, reason: string) => run(async () => {
        const r = reason.trim(); if (r.length < 3) throw new Error("Diga o motivo do estorno.");
        const at = new Date().toISOString();
        if (source === "movement") {
          const rows = await q(ctx().sb.from("cash_movements").update({ reversed_at: at, reversal_reason: r }).eq("id", id).is("reversed_at", null).select("id"));
          if (!(rows as Row[]).length) throw new Error("Lançamento não encontrado ou já estornado.");
          return;
        }
        const { sb, session } = ctx();
        const ex = ((await q(sb.from("cash_receipts").select("id,reversed_at").eq("source_type", source).eq("source_id", id))) as Row[])[0];
        if (ex?.reversed_at) throw new Error("Recebimento já estornado.");
        if (ex) await q(sb.from("cash_receipts").update({ reversed_at: at, reversal_reason: r }).eq("id", ex.id as string));
        else await q(sb.from("cash_receipts").insert({ clinic_id: session.clinicId, source_type: source, source_id: id, reversed_at: at, reversal_reason: r }));
      }),
      setReceipt: (sourceType: "installment" | "treatment", sourceId: string, patch: { professionalId?: string; method?: CashMethod }) => run(async () => {
        const { sb, session } = ctx();
        const row: Row = {};
        if ("professionalId" in patch) row.professional_id = patch.professionalId || null;
        if ("method" in patch) row.method = patch.method ?? null;
        const ex = ((await q(sb.from("cash_receipts").select("id,reversed_at").eq("source_type", sourceType).eq("source_id", sourceId))) as Row[])[0];
        if (ex?.reversed_at) throw new Error("Recebimento estornado não pode ser alterado.");
        if (ex) await q(sb.from("cash_receipts").update(row).eq("id", ex.id as string));
        else await q(sb.from("cash_receipts").insert({ clinic_id: session.clinicId, source_type: sourceType, source_id: sourceId, ...row }));
      }),
      openDay: (day: string, openingCents: number) => run(async () => {
        if (!Number.isInteger(openingCents) || openingCents < 0) throw new Error("Valor de abertura inválido.");
        await q(ctx().sb.from("cash_days").upsert({ clinic_id: ctx().session.clinicId, day, opening_cents: openingCents }, { onConflict: "clinic_id,day" }));
      }),
      closeDay: (day: string, countedCents: number, notes?: string) => run(async () => {
        if (!Number.isInteger(countedCents) || countedCents < 0) throw new Error("Valor contado inválido.");
        await q(ctx().sb.from("cash_days").upsert({ clinic_id: ctx().session.clinicId, day, counted_cents: countedCents, closed_at: new Date().toISOString(), notes: notes?.trim() || null }, { onConflict: "clinic_id,day" }));
      }),
      saveRule: (r: Omit<CommissionRule, "id">) => run(async () => {
        const bad = checkRule(r); if (bad) throw new Error(bad);
        const { sb, session } = ctx();
        const key = r.procedureKey.trim();
        // Chave comparada sem maiúsculas/acento: reaproveita a regra existente (e apaga duplicatas antigas) em vez de criar outra.
        const mine = ((await q(sb.from("commission_rules").select("id,procedure_key").eq("professional_id", r.professionalId))) ?? []) as { id: string; procedure_key: string }[];
        const same = mine.filter((x) => sameRuleKey(x.procedure_key, key));
        const values = { percent: r.percent, lab_cost_percent: r.labCostPercent };
        if (same.length) {
          const rows = await q(sb.from("commission_rules").update(values).eq("id", same[0].id).select("id"));
          if (!rows?.length) throw new Error(NO_ROWS);
          if (same.length > 1) await q(sb.from("commission_rules").delete().in("id", same.slice(1).map((x) => x.id)));
        } else {
          await q(sb.from("commission_rules").upsert({ clinic_id: session.clinicId, professional_id: r.professionalId, procedure_key: key, ...values }, { onConflict: "clinic_id,professional_id,procedure_key" }));
        }
      }),
      removeRule: (id: string) => run(async () => {
        const { sb } = ctx();
        const t = (await q(sb.from("commission_rules").select("professional_id,procedure_key").eq("id", id).limit(1)))?.[0] as { professional_id: string; procedure_key: string } | undefined;
        if (!t) { await q(sb.from("commission_rules").delete().eq("id", id)); return; }
        // Apaga também as grafias duplicadas da mesma exceção, senão a "removida" continuaria valendo.
        const mine = ((await q(sb.from("commission_rules").select("id,procedure_key").eq("professional_id", t.professional_id))) ?? []) as { id: string; procedure_key: string }[];
        const ids = mine.filter((x) => x.id === id || sameRuleKey(x.procedure_key, t.procedure_key)).map((x) => x.id);
        await q(sb.from("commission_rules").delete().in("id", ids.length ? ids : [id]));
      }),
      // Uma transação no banco (RPC pay_commission): pagamento, itens e saída do caixa entram juntos ou nada entra.
      // Os itens têm índice único: um recebimento nunca entra em dois pagamentos.
      payCommission: (p: { professionalId: string; periodFrom: string; periodTo: string; paidOn: string; method: CashMethod; items: CommissionPayoutItem[] }) => run(async () => {
        const { sb, session, db } = ctx();
        const total = p.items.reduce((t, i) => t + i.amountCents, 0);
        if (!p.items.length || total <= 0) throw new Error("Nada a pagar.");
        if (!db.professionals.some((x) => x.id === p.professionalId)) throw new Error("Dentista não encontrado.");
        await q(sb.rpc("pay_commission", { p_clinic: session.clinicId, p_professional: p.professionalId, p_period_from: p.periodFrom, p_period_to: p.periodTo,
          p_paid_on: p.paidOn, p_method: p.method, p_items: p.items.map((i) => ({ source_type: i.sourceType, source_id: i.sourceId, amount_cents: i.amountCents })) }));
      }),
    },

    // Criar e mover oportunidade por orçamento é feito por gatilhos no banco; aqui só o que a pessoa faz no funil.
    // O histórico de mudança de etapa também é gravado pelo banco (gatilho em opportunities).
    sales: {
      createOpportunity: (o: { patientId: string; title: string; valueCents: number; responsible?: string }) => run(async () => {
        const { sb, session, db } = ctx();
        const title = o.title.trim();
        if (!title) throw new Error("Dê um título à oportunidade.");
        const stage = db.salesStages.find((x) => x.kind === "open");
        if (!stage) throw new Error("Etapas do funil não encontradas. A atualização do banco de dados (vendas) já foi aplicada?");
        const row = (await q(sb.from("opportunities").insert({ clinic_id: session.clinicId, patient_id: o.patientId, stage_id: stage.id, title,
          value_cents: o.valueCents, responsible_name: o.responsible?.trim() || null }).select("id").single())) as Row;
        return row.id as string;
      }),
      updateOpportunity: (id: string, patch: { title?: string; valueCents?: number; responsible?: string; label?: string }) => run(async () => {
        const row: Row = {};
        if (patch.title !== undefined) row.title = patch.title.trim();
        if (patch.valueCents !== undefined) row.value_cents = patch.valueCents;
        if ("responsible" in patch) row.responsible_name = patch.responsible?.trim() || null;
        if ("label" in patch) row.label = patch.label?.trim() || null;
        const rows = await q(ctx().sb.from("opportunities").update(row).eq("id", id).select("id"));
        if (!rows?.length) throw new Error(NO_ROWS);
      }),
      moveOpportunity: (id: string, stageId: string) => run(async () => {
        const rows = await q(ctx().sb.from("opportunities").update({ stage_id: stageId }).eq("id", id).select("id"));
        if (!rows?.length) throw new Error(NO_ROWS);
      }),
      addComment: (opportunityId: string, body: string) => run(async () => {
        const { sb, session } = ctx();
        const text = body.trim();
        if (!text) throw new Error("Escreva o comentário.");
        if (text.length > MAX_COMMENT) throw new Error(`O comentário pode ter até ${MAX_COMMENT} caracteres.`);
        await q(sb.from("opportunity_events").insert({ clinic_id: session.clinicId, opportunity_id: opportunityId, kind: "comment", body: text }));
      }),
      createStage: (name: string) => run(async () => {
        const { sb, session, db } = ctx();
        const n = name.trim();
        if (!n) throw new Error("Dê um nome à etapa.");
        await q(sb.from("sales_stages").insert({ clinic_id: session.clinicId, name: n, position: Math.max(-1, ...db.salesStages.map((x) => x.position)) + 1 }));
      }),
      renameStage: (id: string, name: string) => run(async () => {
        const n = name.trim();
        if (!n) throw new Error("Dê um nome à etapa.");
        const rows = await q(ctx().sb.from("sales_stages").update({ name: n }).eq("id", id).select("id"));
        if (!rows?.length) throw new Error("Sem permissão para isso. Só o dono da clínica muda as etapas.");
      }),
      deleteStage: (id: string, moveToId?: string) => run(async () => { await q(ctx().sb.rpc("delete_sales_stage", { p_stage: id, p_move_to: moveToId ?? null })); }),
      setGoal: (month: string, cents: number) => run(async () => {
        const { sb, session } = ctx();
        if (cents === 0) await q(sb.from("sales_goals").delete().eq("clinic_id", session.clinicId).eq("month", `${month}-01`));
        else await q(sb.from("sales_goals").upsert({ clinic_id: session.clinicId, month: `${month}-01`, goal_cents: cents, updated_at: new Date().toISOString() }));
      }),
    },

    // Histórico de etapa e de criação é gravado pelo banco (gatilhos em prosthesis_jobs); aqui só o que a pessoa faz.
    prosthesis: {
      createLab: (input: { name: string; phone?: string; notes?: string }) => run(async () => {
        const { sb, session } = ctx();
        const l = normalizeLab(input);
        const row = (await q(sb.from("laboratories").insert({ clinic_id: session.clinicId, name: l.name, phone: l.phone ?? null, notes: l.notes ?? null }).select("id").single())) as Row;
        return row.id as string;
      }),
      updateLab: (id: string, input: { name: string; phone?: string; notes?: string }) => run(async () => {
        const l = normalizeLab(input);
        const rows = await q(ctx().sb.from("laboratories").update({ name: l.name, phone: l.phone ?? null, notes: l.notes ?? null }).eq("id", id).select("id"));
        if (!rows?.length) throw new Error(NO_ROWS);
      }),
      deleteLab: (id: string) => run(async () => { await q(ctx().sb.from("laboratories").delete().eq("id", id)); }),
      createJob: (input: JobInput) => run(async () => {
        const { sb, session } = ctx();
        const f = normalizeJob(input);
        const row = (await q(sb.from("prosthesis_jobs").insert({ clinic_id: session.clinicId, ...jobRow(f) }).select("id").single())) as Row;
        return row.id as string;
      }),
      updateJob: (id: string, input: JobInput) => run(async () => {
        const rows = await q(ctx().sb.from("prosthesis_jobs").update(jobRow(normalizeJob(input))).eq("id", id).select("id"));
        if (!rows?.length) throw new Error(NO_ROWS);
      }),
      moveJob: (id: string, stage: ProsthesisJob["stage"]) => run(async () => {
        const rows = await q(ctx().sb.from("prosthesis_jobs").update({ stage }).eq("id", id).select("id"));
        if (!rows?.length) throw new Error(NO_ROWS);
      }),
      addComment: (jobId: string, body: string) => run(async () => {
        const { sb, session } = ctx();
        const t = body.trim();
        if (!t) throw new Error("Escreva o comentário.");
        if (t.length > MAX_COMMENT) throw new Error(`O comentário pode ter até ${MAX_COMMENT} caracteres.`);
        await q(sb.from("prosthesis_events").insert({ clinic_id: session.clinicId, job_id: jobId, kind: "comment", body: t }));
      }),
      deleteJob: (id: string) => run(async () => {
        const rows = await q(ctx().sb.from("prosthesis_jobs").delete().eq("id", id).select("id"));
        if (!rows?.length) throw new Error(NO_ROWS);
      }),
    },

    clinicalNotes: {
      save: (n: { id?: string; patientId: string; treatmentId?: string; date: string; body: string }) => run(async () => {
        const { sb, session } = ctx();
        const body = n.body.trim();
        if (!body) throw new Error("Escreva a evolução antes de salvar.");
        const row = { treatment_id: n.treatmentId ?? null, note_date: n.date, body, updated_at: new Date().toISOString() };
        if (n.id) await q(sb.from("clinical_notes").update(row).eq("id", n.id));
        else await q(sb.from("clinical_notes").insert({ ...row, clinic_id: session.clinicId, patient_id: n.patientId }));
      }),
      remove: (id: string) => run(async () => { await q(ctx().sb.from("clinical_notes").delete().eq("id", id)); }),
    },

    odontogram: {
      save: (patientId: string, teeth: OdontogramTeeth) => run(async () => {
        const { sb, session } = ctx();
        const now = new Date().toISOString(), today = todayISO();
        await q(sb.from("odontograms").upsert({ clinic_id: session.clinicId, patient_id: patientId, teeth: cleanTeeth(teeth), updated_at: now }, { onConflict: "patient_id" }));
        // Histórico: uma nota por paciente por dia. Consulta fresca ao banco (o db local pode estar velho).
        // shortcut: sem constraint única no banco, dois salvamentos simultâneos de abas diferentes ainda podem duplicar; a tela já serializa os da mesma aba.
        const found = await q(sb.from("clinical_notes").select("id").eq("patient_id", patientId).eq("note_date", today).like("body", `${ODONTOGRAM_NOTE_PREFIX}%`).limit(1)) as Row[];
        if (found[0]) await q(sb.from("clinical_notes").update({ updated_at: now }).eq("id", found[0].id as string));
        else await q(sb.from("clinical_notes").insert({ clinic_id: session.clinicId, patient_id: patientId, note_date: today, body: odontogramNoteBody(dateBR(today)) }));
      }),
    },

    anamnesis: {
      saveTemplate: (t: { id?: string; name: string; questions: AnamnesisQuestion[]; reviewedBy?: string; reviewedAt?: string }) => run(async () => {
        guardWrite();
        const { sb, session, db } = ctx();
        const name = t.name.trim();
        if (name.length < 2) throw new Error("Dê um nome ao modelo.");
        const questions = t.questions.filter((x) => x.text.trim()).map((x) => ({ ...x, text: x.text.trim() }));
        if (!questions.length) throw new Error("Adicione pelo menos uma pergunta.");
        if (t.id) {
          // Mudou o conteúdo (ou não sabemos o que havia antes): manda o carimbo nulo SEMPRE, sem depender do cache. O gatilho do banco zera de qualquer jeito.
          // Sem mudança: não manda as colunas de revisão (o selo fica como está).
          const before = db.anamnesisTemplates.find((x) => x.id === t.id);
          const changed = !before || !sameContent({ name: before.name, questions: before.questions }, { name, questions });
          await pq(sb.from("anamnesis_templates").update({ name, questions, ...(changed ? { reviewed_by: null, reviewed_at: null } : {}) }).eq("id", t.id));
        } else await q(sb.from("anamnesis_templates").insert({ clinic_id: session.clinicId, name, questions }));
      }),
      approveTemplate: (id: string, reviewer: string) => run(async () => {
        guardWrite(); onlyClinical();
        const stamp = makeStamp(reviewer, new Date().toISOString());
        const res = await ctx().sb.from("anamnesis_templates").update({ reviewed_by: stamp.reviewedBy, reviewed_at: stamp.reviewedAt }).eq("id", id).select("id");
        if (res.error) throw missingSchema(res.error) ? new Error(MIGRATION_MSG) : friendly(res.error);
        if (!res.data?.length) throw new Error(NO_ROWS);
      }),
      /** Instala o "Anamnese padrão" (v2) sem revisão; se já existe modelo com esse nome, devolve o id dele. */
      installV2: () => run(async () => {
        guardWrite(); onlyClinical();
        const { sb, session } = ctx();
        const nameKey = normalizeQuestionText(ANAMNESE_PADRAO_V2.name);
        // Procura no banco (não no cache): primeiro pela chave estável, depois, em modelo antigo sem chave, pelo nome.
        const find = async () => {
          const found = await pq(sb.from("anamnesis_templates").select("id,name,key").eq("clinic_id", session.clinicId)) as Row[];
          const hit = found.find((x) => x.key === ANAMNESE_V2_KEY) ?? found.find((x) => normalizeQuestionText(String(x.name)) === nameKey);
          return hit ? (hit.id as string) : undefined;
        };
        const have = await find();
        if (have) return have;
        const questions = ANAMNESE_PADRAO_V2.questions.map((x) => ({ ...x, id: uid() }));
        const res = await sb.from("anamnesis_templates").insert({ clinic_id: session.clinicId, key: ANAMNESE_V2_KEY, name: ANAMNESE_PADRAO_V2.name, questions }).select("id");
        if (res.error) {
          // Outra aba/pessoa instalou ao mesmo tempo (índice único clinic_id+key): é sucesso, devolve o que já existe.
          if (res.error.code === "23505") { const again = await find(); if (again) return again; }
          throw missingSchema(res.error) ? new Error(MIGRATION_MSG) : friendly(res.error);
        }
        return (res.data as Row[])[0].id as string;
      }),
      removeTemplate: (id: string) => run(async () => { await q(ctx().sb.from("anamnesis_templates").delete().eq("id", id)); }),
      /** Cria ou atualiza um rascunho; `complete` conclui (o banco trava a ficha e só dono/dentista concluem). */
      saveRecord: (r: { id?: string; patientId: string; templateId?: string; templateName: string; answers: AnamnesisAnswer[]; filledOn: string; revisionOf?: string; complete?: boolean }) => run(async () => {
        const { sb, session } = ctx();
        if (!r.answers.length) throw new Error("A ficha está vazia.");
        if (r.complete && hasUnanswered(r.answers)) throw new Error("Responda todas as perguntas de sim ou não antes de concluir.");
        const status = r.complete ? "completed" : "draft";
        const body = { template_id: r.templateId ?? null, template_name: r.templateName, answers: r.answers, filled_on: r.filledOn, status };
        if (r.id) {
          const rows = await q(sb.from("anamnesis_records").update(body).eq("id", r.id).select("id"));
          if (!(rows as Row[]).length) throw new Error(NO_ROWS);
        } else {
          await q(sb.from("anamnesis_records").insert({ ...body, clinic_id: session.clinicId, patient_id: r.patientId, revision_of: r.revisionOf ?? null }));
        }
      }),
      removeRecord: (id: string) => run(async () => { await q(ctx().sb.from("anamnesis_records").delete().eq("id", id)); }),
    },

    postop: {
      seedHouseModels: () => run(async () => {
        guardWrite(); onlyClinical();
        const { sb, session } = ctx();
        // Lê as chaves direto do banco (o cache pode estar velho); o índice único (clinic_id, key) cobre corrida entre abas.
        const missing = async () => {
          const have = new Set(((await pq(sb.from("postop_templates").select("key").eq("clinic_id", session.clinicId).not("key", "is", null))) as Row[]).map((r) => r.key as string));
          return POSOP_MODELOS.filter((m) => !have.has(m.key!)).map((m) => ({ clinic_id: session.clinicId, key: m.key, name: m.name, area: m.area, intro: m.intro, blocks: m.blocks }));
        };
        let rows = await missing();
        if (!rows.length) return 0;
        let res = await sb.from("postop_templates").insert(rows);
        if (res.error?.code === "23505") {
          // Corrida com outra aba: 23505 não é erro. Recarrega as chaves e tenta só o que ainda falta; se perder de novo, outro já instalou (0 novos).
          rows = await missing();
          if (!rows.length) return 0;
          res = await sb.from("postop_templates").insert(rows);
          if (res.error?.code === "23505") return 0;
        }
        if (res.error) throw missingSchema(res.error) ? new Error(MIGRATION_MSG) : friendly(res.error);
        return rows.length;
      }),
      saveTemplate: (t: TemplateInput) => run(async () => {
        guardWrite(); onlyClinical();
        const { sb, session, db } = ctx();
        const clean = checkPostopTemplate(t, uid);
        if (t.id) {
          // Mudou o conteúdo (ou não há cópia local para comparar): carimbo nulo sempre. O gatilho do banco zera de qualquer jeito (defesa em profundidade).
          const before = db.postopTemplates.find((x) => x.id === t.id);
          const changed = !before || !sameContent({ name: before.name, area: before.area, intro: before.intro, blocks: before.blocks }, clean);
          const rows = await pq(sb.from("postop_templates").update({ ...clean, ...(changed ? { reviewed_by: null, reviewed_at: null } : {}) }).eq("id", t.id).select("id")) as Row[];
          if (!rows.length) throw new Error(NO_ROWS);
          return t.id;
        }
        const rows = await pq(sb.from("postop_templates").insert({ clinic_id: session.clinicId, ...(t.key ? { key: t.key } : {}), ...clean }).select("id")) as Row[];
        return rows[0].id as string;
      }),
      approveTemplate: (id: string, reviewer: string) => run(async () => {
        guardWrite(); onlyClinical();
        const stamp = makeStamp(reviewer, new Date().toISOString());
        // reviewed_at e reviewed_by_user são do servidor (gatilho); aqui só vai o nome digitado.
        const rows = await pq(ctx().sb.from("postop_templates").update({ reviewed_by: stamp.reviewedBy, reviewed_at: stamp.reviewedAt }).eq("id", id).select("id")) as Row[];
        if (!rows.length) throw new Error(NO_ROWS);
      }),
      deleteTemplate: (id: string) => run(async () => {
        guardWrite(); onlyClinical();
        const rows = await pq(ctx().sb.from("postop_templates").delete().eq("id", id).select("id")) as Row[];
        if (!rows.length) throw new Error(NO_ROWS);
      }),
      /** Upsert de RASCUNHO. O banco também recusa alterar documento entregue. */
      saveRecord: (r: RecordInput) => run(async () => {
        guardWrite(); onlyClinical();
        const { sb, session, db } = ctx();
        const clean = checkPostopRecord(r, uid);
        const row = {
          template_id: clean.templateId ?? null, template_name: clean.templateName, procedure_label: clean.procedureLabel, teeth: clean.teeth, arches: clean.arches,
          intro: clean.intro, blocks: clean.blocks, medication: clean.medication ?? null, return_on: clean.returnOn ?? null, return_time: clean.returnTime ?? null,
          appointment_id: clean.appointmentId ?? null, note: clean.note ?? null, issued_on: clean.issuedOn, professional_name: clean.professionalName ?? null,
        };
        if (r.id) {
          if (db.postopRecords.find((x) => x.id === r.id)?.deliveredAt) throw new Error(ERR_DELIVERED_EDIT);
          const rows = await pq(sb.from("postop_records").update(row).eq("id", r.id).eq("patient_id", clean.patientId).is("delivered_at", null).select("id")) as Row[];
          if (!rows.length) throw new Error("Orientação não encontrada ou já entregue ao paciente.");
          return r.id;
        }
        const rows = await pq(sb.from("postop_records").insert({ ...row, clinic_id: session.clinicId, patient_id: clean.patientId }).select("id")) as Row[];
        return rows[0].id as string;
      }),
      deliverRecord: (id: string) => run(async () => {
        guardWrite(); onlyClinical();
        if (ctx().db.postopRecords.find((x) => x.id === id)?.deliveredAt) throw new Error(ERR_DELIVERED_EDIT);
        // delivered_at/delivered_by e o selo do modelo são gravados pelo guard do banco (aqui vai só o gatilho da transição).
        const rows = await pq(ctx().sb.from("postop_records").update({ delivered_at: new Date().toISOString() }).eq("id", id).is("delivered_at", null).select("id")) as Row[];
        if (!rows.length) throw new Error("Orientação não encontrada ou já entregue ao paciente.");
      }),
      deleteRecord: (id: string) => run(async () => {
        guardWrite(); onlyClinical();
        if (ctx().db.postopRecords.find((x) => x.id === id)?.deliveredAt) throw new Error(ERR_DELIVERED_DELETE);
        const rows = await pq(ctx().sb.from("postop_records").delete().eq("id", id).select("id")) as Row[];
        if (!rows.length) throw new Error(NO_ROWS);
      }),
    },

    toxins: {
      /** Cria ou edita uma marca. Mudar algum número (nome, frasco, diluições, fator) zera a conferência no banco; mudar só as observações não. */
      saveBrand: (b: BrandInput) => run(async () => {
        guardWrite();
        if (ctx().session.role !== "owner" && ctx().session.role !== "dentist") throw new Error(ERR_ONLY_CLINICAL);
        const { sb, session, db } = ctx();
        const clean = validateBrand(b);
        const list = db.toxinBrands ?? [];
        const before = b.id ? list.find((x) => x.id === b.id) : undefined;
        if (b.id && !before) throw new Error(ERR_BRAND_NOT_FOUND);
        if (nameTaken(list, clean.name, before?.id)) throw new Error(ERR_BRAND_DUPLICATE);
        const row = { name: clean.name, vial_units: clean.vialUnits, dilutions: clean.dilutions, unit_factor: clean.unitFactor, notes: clean.notes ?? null };
        const dup = (e: { code?: string }) => e.code === "23505";
        if (before) {
          // Mudou número: manda o carimbo nulo SEMPRE (o gatilho do banco zera de qualquer jeito). Sem mudança de número, não mexe nas colunas de conferência.
          const res = await sb.from("toxin_brands").update({ ...row, ...(sameNumbers(before, clean) ? {} : { verified_by: null, verified_at: null }) }).eq("id", before.id).select("id");
          if (res.error) throw dup(res.error) ? new Error(ERR_BRAND_DUPLICATE) : missingSchema(res.error) ? new Error(MIGRATION_MSG) : friendly(res.error);
          if (!res.data?.length) throw new Error(NO_ROWS);
          return before.id;
        }
        const res = await sb.from("toxin_brands").insert({ clinic_id: session.clinicId, ...row }).select("id");
        if (res.error) throw dup(res.error) ? new Error(ERR_BRAND_DUPLICATE) : missingSchema(res.error) ? new Error(MIGRATION_MSG) : friendly(res.error);
        return (res.data as Row[])[0].id as string;
      }),
      /**
       * Confere a marca. A data e o usuário são do servidor (gatilho); aqui só vai o nome digitado.
       * Concorrência otimista: só confere se a marca ainda está como a tela mostrava (updated_at igual). Conferir não muda updated_at;
       * qualquer mudança de números ou observações muda (gatilho), então 0 linhas = alguém editou no meio.
       */
      verifyBrand: (id: string, reviewer: string, expectedUpdatedAt: string) => run(async () => {
        guardWrite();
        if (ctx().session.role !== "owner" && ctx().session.role !== "dentist") throw new Error(ERR_ONLY_CLINICAL);
        const by = checkVerifier(reviewer);
        if (!expectedUpdatedAt) throw new Error(ERR_BRAND_CHANGED);
        const rows = await pq(ctx().sb.from("toxin_brands").update({ verified_by: by, verified_at: new Date().toISOString() }).eq("id", id).eq("updated_at", expectedUpdatedAt).select("id")) as Row[];
        if (!rows.length) {
          await refresh().catch(() => undefined); // mostra a marca como está agora
          throw new Error(ERR_BRAND_CHANGED);
        }
      }),
      deleteBrand: (id: string) => run(async () => {
        guardWrite();
        if (ctx().session.role !== "owner" && ctx().session.role !== "dentist") throw new Error(ERR_ONLY_CLINICAL);
        const rows = await pq(ctx().sb.from("toxin_brands").delete().eq("id", id).select("id")) as Row[];
        if (!rows.length) throw new Error(NO_ROWS);
      }),
    },

    prescriptions: {
      save: (r: { id?: string; patientId: string; issuedOn: string; notes?: string; items: Omit<PrescriptionItem, "id" | "medicationId">[] }) => run(async () => {
        const { sb, session, db } = ctx();
        const prof = db.profile;
        const items = r.items.map((it) => {
          const med = db.medications.find((m) => m.name.toLowerCase() === it.name.trim().toLowerCase());
          return { medication_id: med?.id ?? null, name: it.name, quantity: it.quantity ?? null, unit: it.unit ?? null, posology: it.posology, route: it.route, controlled: it.controlled };
        });
        await q(sb.rpc("save_prescription", {
          p_id: r.id ?? null, p_clinic: session.clinicId, p_patient: r.patientId, p_issued_on: r.issuedOn, p_notes: r.notes ?? null,
          p_prof_name: prof.professionalName ?? null, p_prof_cro: prof.cro ?? null, p_prof_cro_uf: prof.croUf ?? null, p_items: items,
        }));
      }),
      remove: (id: string) => run(async () => { await q(ctx().sb.from("prescriptions").delete().eq("id", id)); }),
    },

    medications: {
      upsert: (m: { name: string; route: Medication["route"]; controlled: boolean; unit?: string; defaultPosology?: string }) => run(async () => {
        const { sb, session } = ctx();
        const name = m.name.trim();
        if (!name) throw new Error("Informe o nome do medicamento.");
        const fields = { route: m.route, controlled: m.controlled, unit: m.unit?.trim() || null, default_posology: m.defaultPosology?.trim() || null };
        // Consulta o banco (o cache local pode estar velho); ilike sem curingas = igual sem diferenciar maiúsculas, como no modo demo.
        const found = await q(sb.from("medications").select("id").ilike("name", name.replace(/[\\%_]/g, "\\$&")).limit(1));
        const cur = found?.[0] as { id: string } | undefined;
        if (cur) {
          const rows = await q(sb.from("medications").update(fields).eq("id", cur.id).select("id"));
          if (!rows?.length) throw new Error(NO_ROWS);
        } else await q(sb.from("medications").insert({ clinic_id: session.clinicId, name, ...fields }));
      }),
      update: (id: string, m: { name: string; route: Medication["route"]; controlled: boolean; unit?: string; defaultPosology?: string }) => run(async () => {
        const name = m.name.trim();
        if (!name) throw new Error("Informe o nome do medicamento.");
        const rows = await q(ctx().sb.from("medications").update({ name, route: m.route, controlled: m.controlled, unit: m.unit?.trim() || null, default_posology: m.defaultPosology?.trim() || null }).eq("id", id).select("id"));
        if (!rows?.length) throw new Error(NO_ROWS);
      }),
      importPresets: (items: { name: string; route: Medication["route"]; controlled: boolean; unit?: string; posology: string }[]) => run(async () => {
        const { sb, session, db } = ctx();
        const have = new Set(db.medications.map((x) => x.name.trim().toLowerCase()));
        const rows = items.filter((it) => !have.has(it.name.toLowerCase())).map((it) => ({ clinic_id: session.clinicId, name: it.name, route: it.route, controlled: it.controlled, unit: it.unit ?? null, default_posology: it.posology }));
        if (rows.length) await q(sb.from("medications").insert(rows));
        return rows.length;
      }),
      remove: (id: string) => run(async () => {
        const rows = await q(ctx().sb.from("medications").delete().eq("id", id).select("id"));
        if (!rows?.length) throw new Error(NO_ROWS);
      }),
    },

    prescriptionTemplates: {
      rename: (id: string, name: string) => run(async () => {
        const n = name.trim();
        if (n.length < 2) throw new Error("Dê um nome ao modelo.");
        const rows = await q(ctx().sb.from("prescription_templates").update({ name: n }).eq("id", id).select("id"));
        if (!rows?.length) throw new Error(NO_ROWS);
      }),
      save: (t: { name: string; items: PrescriptionTemplate["items"] }) => run(async () => {
        const { sb, session } = ctx();
        const name = t.name.trim();
        if (name.length < 2) throw new Error("Dê um nome ao modelo.");
        await q(sb.from("prescription_templates").insert({ clinic_id: session.clinicId, name, items: t.items }));
      }),
      remove: (id: string) => run(async () => {
        const rows = await q(ctx().sb.from("prescription_templates").delete().eq("id", id).select("id"));
        if (!rows?.length) throw new Error(NO_ROWS);
      }),
    },

    certificates: {
      save: (c: { id?: string; patientId: string; issuedOn: string; startsOn: string; kind: Certificate["kind"]; amount: number; cid?: string; cidConsent: boolean; purpose?: string }) => run(async () => {
        const { sb, session, db } = ctx();
        const cid = c.cid?.trim() || null;
        if (cid && !c.cidConsent) throw new Error("O CID só pode constar com o consentimento do paciente.");
        const row = { issued_on: c.issuedOn, starts_on: c.startsOn, kind: c.kind, amount: c.amount, cid, cid_consent: !!cid, purpose: c.purpose?.trim() || null };
        if (c.id) await q(sb.from("certificates").update(row).eq("id", c.id));
        else await q(sb.from("certificates").insert({ ...row, clinic_id: session.clinicId, patient_id: c.patientId,
          professional_name: db.profile.professionalName ?? null, professional_cro: db.profile.cro ?? null, professional_cro_uf: db.profile.croUf ?? null }));
      }),
      remove: (id: string) => run(async () => { await q(ctx().sb.from("certificates").delete().eq("id", id)); }),
    },

    customDocuments: {
      save: (d: { id?: string; patientId: string; issuedOn: string; title: string; body: string }) => run(async () => {
        const { sb, session, db } = ctx();
        const title = d.title.trim(), body = d.body.trim();
        if (!title) throw new Error("Dê um título ao documento.");
        if (!body) throw new Error("Escreva o texto do documento.");
        if (d.id) {
          const rows = await q(sb.from("custom_documents").update({ title, body, issued_on: d.issuedOn }).eq("id", d.id).select("id"));
          if (!rows?.length) throw new Error(NO_ROWS);
        } else await q(sb.from("custom_documents").insert({ clinic_id: session.clinicId, patient_id: d.patientId, title, body, issued_on: d.issuedOn,
          professional_name: db.profile.professionalName ?? null, professional_cro: db.profile.cro ?? null, professional_cro_uf: db.profile.croUf ?? null }));
      }),
      remove: (id: string) => run(async () => {
        const rows = await q(ctx().sb.from("custom_documents").delete().eq("id", id).select("id"));
        if (!rows?.length) throw new Error(NO_ROWS);
      }),
    },

    hofRecords: {
      add: (kind: HofRecord["kind"], data: HofRecord["data"]) => run(async () => {
        guardWrite(); onlyClinical();
        const { sb, session } = ctx();
        await pq(sb.from("hof_records").insert({ clinic_id: session.clinicId, kind, data }));
      }),
      remove: (id: string) => run(async () => {
        guardWrite(); onlyClinical();
        const rows = await pq(ctx().sb.from("hof_records").delete().eq("id", id).select("id")) as Row[];
        if (!rows.length) throw new Error(NO_ROWS);
      }),
    },

    hofMaps: {
      save: (m: Omit<HofMap, "id" | "createdAt">) => run(async () => {
        guardWrite(); onlyClinical();
        const { sb, session } = ctx();
        await pq(sb.from("hof_maps").insert({ clinic_id: session.clinicId, patient_id: m.patientId, applied_on: m.appliedOn, brand: m.brand, vial_units: m.vialUnits,
          recon: m.recon, syringe_ml: m.syringeMl, syringe_marks: m.syringeMarks, face: m.face, photo_id: m.photoId ?? null, points: cleanMarks(m.points), note: m.note ?? null }));
      }),
      remove: (id: string) => run(async () => {
        guardWrite(); onlyClinical();
        const rows = await pq(ctx().sb.from("hof_maps").delete().eq("id", id).select("id")) as Row[];
        if (!rows.length) throw new Error(NO_ROWS);
      }),
    },

    // Bucket privado "patient-files"; caminho <clinica>/<paciente>/<uuid>.<ext>. Se a linha falhar, o objeto é desfeito.
    patientFiles: {
      add: (patientId: string, file: File) => run(async () => {
        const { sb, session } = ctx();
        const mime = checkFile(file, MAX_FILE_BYTES);
        const path = `${session.clinicId}/${patientId}/${crypto.randomUUID()}.${EXT[mime]}`;
        const up = await sb.storage.from("patient-files").upload(path, file, { contentType: mime, upsert: false });
        if (up.error) throw friendly(up.error);
        const ins = await sb.from("patient_files").insert({ clinic_id: session.clinicId, patient_id: patientId, name: file.name.slice(0, 200), mime, size_bytes: file.size, storage_path: path }).select("id").single();
        if (ins.error) { await sb.storage.from("patient-files").remove([path]); throw friendly(ins.error); }
        return ins.data.id as string;
      }),
      // Apaga o objeto ANTES da linha: a política do storage consulta a linha para saber quem enviou.
      remove: (id: string) => run(async () => {
        const { sb } = ctx();
        const row = (await q(sb.from("patient_files").select("storage_path").eq("id", id).limit(1)) as Row[])[0];
        if (!row) throw new Error(NO_ROWS);
        const rm = await sb.storage.from("patient-files").remove([row.storage_path as string]);
        if (rm.error) throw friendly(rm.error);
        if (!rm.data?.length) throw new Error(NO_ROWS);
        const rows = await q(sb.from("patient_files").delete().eq("id", id).select("id"));
        if (!rows?.length) throw new Error(NO_ROWS);
      }),
      url: async (id: string) => {
        const { sb } = ctx();
        const row = (await q(sb.from("patient_files").select("storage_path").eq("id", id).limit(1)) as Row[])[0];
        if (!row) throw new Error("Arquivo não encontrado.");
        const { data, error } = await sb.storage.from("patient-files").createSignedUrl(row.storage_path as string, 60);
        if (error || !data) throw new Error("Não foi possível abrir o arquivo.");
        return data.signedUrl;
      },
    },

    catalog: {
      createCustomProcedure: (name: string, specialtyId: string) => run(async () => {
        const row = (await q(ctx().sb.from("custom_procedures").insert({ clinic_id: ctx().session.clinicId, name, specialty_id: specialtyId }).select("id").single())) as Row;
        return row.id as string;
      }),
      setPrice: (procedureId: string, cents: number | undefined) => run(async () => {
        const { sb, session, db } = ctx();
        await q(sb.from("procedure_settings").upsert({ clinic_id: session.clinicId, procedure_id: procedureId, price_cents: cents ?? null, recall_months: db.recallMonths[procedureId] ?? null }));
      }),
      setRecallMonths: (procedureId: string, months: number | undefined) => run(async () => {
        const { sb, session, db } = ctx();
        await q(sb.from("procedure_settings").upsert({ clinic_id: session.clinicId, procedure_id: procedureId, recall_months: months ?? null, price_cents: db.prices[procedureId] ?? null }));
      }),
      adjustAllPrices: (percent: number) => run(async () => {
        if (!Number.isFinite(percent) || percent <= -100 || percent > 1000) throw new Error("Percentual inválido: informe um valor maior que -100% e até 1000%.");
        const { sb, session, db } = ctx();
        const rows = adjustablePriceIds(db).map((id) => ({ clinic_id: session.clinicId, procedure_id: id, price_cents: Math.round(db.prices[id] * (1 + percent / 100)), recall_months: db.recallMonths[id] ?? null }));
        if (rows.length) await q(sb.from("procedure_settings").upsert(rows));
        return rows.length;
      }),
    },

    account: {
      updateProfile: (patch: Partial<Profile>) => run(async () => {
        const { sb, session } = ctx();
        const member: Row = {}, clinic: Row = {};
        if ("professionalName" in patch) member.professional_name = patch.professionalName ?? null;
        if ("cro" in patch) member.cro = patch.cro ?? null;
        if ("croUf" in patch) member.cro_uf = patch.croUf ?? null;
        if ("cpf" in patch) member.cpf = patch.cpf ?? null;
        if ("birthDate" in patch) member.birth_date = patch.birthDate ?? null;
        if ("theme" in patch) member.theme = patch.theme;
        if ("workMode" in patch) clinic.work_mode = patch.workMode;
        if ("contact" in patch) clinic.contact = patch.contact ?? null;
        if ("pdfColor" in patch) clinic.pdf_color = patch.pdfColor ?? null;
        if ("activeSpecialtyIds" in patch) clinic.active_specialty_ids = patch.activeSpecialtyIds;
        if ("onboardingDone" in patch) clinic.onboarding_done = patch.onboardingDone;
        if ("clinicName" in patch) clinic.name = patch.clinicName;
        if ("logo" in patch) clinic.logo_data = patch.logo ?? null;
        // Linha de equipe só muda por RPC (nome, CRO, UF, CPF, nascimento e tema); papel e status ficam fora do alcance do membro.
        if (Object.keys(member).length) {
          const cur = ctx().db.profile;
          await q(sb.rpc("update_my_profile", {
            p_professional_name: "professional_name" in member ? member.professional_name : cur.professionalName ?? null,
            p_cro: "cro" in member ? member.cro : cur.cro ?? null,
            p_theme: "theme" in member ? member.theme : cur.theme,
            p_cro_uf: "cro_uf" in member ? member.cro_uf : cur.croUf ?? null,
            p_cpf: "cpf" in member ? member.cpf : cur.cpf ?? null,
            p_birth_date: "birth_date" in member ? member.birth_date : cur.birthDate ?? null,
          }));
        }
        if (Object.keys(clinic).length) {
          if (session.role !== "owner") throw new Error("Só o dono da clínica muda esses ajustes.");
          await q(sb.from("clinics").update(clinic).eq("id", session.clinicId));
        }
      }),
      updateTemplate: (t: MessageTemplate) => run(async () => {
        await q(ctx().sb.from("message_templates").upsert({ clinic_id: ctx().session.clinicId, kind: t.kind, body: t.body }));
      }),
    },
  };
}
