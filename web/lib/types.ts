import type { WorkingHours } from "./availability";
import type { AppointmentSession } from "./appointment-extras";
import type { ClinicHoliday } from "./holidays";
import type { AgendaEntry } from "./agenda-entries";
import type { RescheduleRec } from "./reschedules";
import type { Lot, Movement, Product } from "./inventory";

export type ToothCondition =
  | "healthy" | "erupting" | "decayed" | "failed_restoration" | "fractured"
  | "mobile" | "restored" | "has_endodontics" | "has_prosthesis" | "implant"
  | "impacted" | "missing";

export type Phase = "urgency" | "oral_prep" | "rehab" | "esthetic" | "maintenance";

export interface Address {
  cep?: string; street?: string; number?: string; complement?: string;
  neighborhood?: string; city?: string; uf?: string;
}

export interface Guardian { name: string; phone?: string; relationship?: string }

export interface Patient {
  id: string;
  fullName: string;
  birthDate?: string; // yyyy-mm-dd
  sex?: "female" | "male" | "other";
  cpf?: string;
  phone?: string;
  email?: string;
  address?: Address;
  guardian?: Guardian;
  referralSource?: string;
  notes?: string;
  recallEnabled: boolean;
  /** Autorizou receber confirmação por mensagem. Ausente = ninguém perguntou = não autorizado (nada é programado). */
  contactAllowed?: boolean;
  /** Convênio do paciente (vazio = particular), número da carteirinha e validade. */
  insurerId?: string;
  insuranceCard?: string;
  insuranceValidUntil?: string; // yyyy-mm-dd
  archived?: boolean;
  lastVisitAt?: string; // ISO
  createdAt: string;
}

export interface PatientEvent {
  id: string;
  patientId: string;
  kind: "created" | "plan_created" | "budget_presented" | "budget_authorized"
    | "treatment_done" | "payment_received" | "appointment_scheduled";
  label: string;
  createdAt: string;
  /** Evento de agendamento: sai da linha do tempo junto com o agendamento excluído. */
  appointmentId?: string;
}

export interface Specialty { id: string; name: string }

export interface Procedure {
  id: string;
  specialtyId: string;
  group: string;
  name: string;
  custom?: boolean;
}

export type Region = "upper" | "lower" | "both";

/** Anotação desenhada no faceograma. Coordenadas no viewBox 0 0 300 400 (ponto = 1 par, seta e linha = 2). */
export interface HofShape {
  id: string;
  kind: "point" | "arrow" | "line";
  points: [number, number][];
  color?: string; // #rrggbb; sem cor usa o padrão do faceograma
  /** Dose neste ponto, em unidades (toxina). Opcional; o total do item é a soma dos pontos com dose. */
  dose?: number;
}

/** Diluição cadastrada pela clínica para uma marca: rótulo livre e volume de diluente em mL. Nada vem pronto. */
export interface ToxinDilution { label: string; ml: number }

/** Marca de toxina cadastrada pela clínica. Os números vêm da bula e só valem depois de conferidos por dentista (verifiedBy/At). */
export interface ToxinBrand {
  id: string;
  name: string;
  vialUnits: number; // unidades por frasco
  dilutions: ToxinDilution[]; // 1 a 4
  /** Quantas unidades desta marca equivalem a 1 unidade do protocolo da clínica (1 = iguais). */
  unitFactor: number;
  notes?: string;
  verifiedBy?: string;
  verifiedAt?: string; // ISO; preenchido pelo servidor
  createdAt: string;
  /** ISO da última edição de CONTEÚDO (números ou observações); conferir não muda. Serve para a conferência não valer sobre números que mudaram. */
  updatedAt: string;
}

export type HofUnit = "U" | "mL" | "seringa";
export type HofFace = "female" | "male";

export interface PlanItem {
  id: string;
  /** Item de harmonização orofacial: usa os campos hof* e product*. Fichas antigas não têm nenhum deles. */
  hof?: boolean;
  hofFace?: HofFace;
  hofRegions?: string[]; // ids de HOF_REGIONS
  hofMarks?: HofShape[];
  hofPhotoId?: string; // foto do paciente (patient_files) sob as marcações
  productAmount?: number;
  productUnit?: HofUnit;
  dentistName?: string;
  tooth?: number; // FDI
  region?: Region; // item de arcada, sem dente específico
  conditions: ToothCondition[];
  procedureId?: string;
  procedureName?: string;
  phase: Phase;
  priceCents?: number; // valor unitário
  quantity?: number; // padrão 1
}

export type PaymentMethod = "pix" | "credit" | "debit" | "cash" | "transfer" | "boleto" | "other";

export interface TreatmentPlan {
  id: string;
  patientId: string;
  kind: "adult" | "child";
  validityDays: number;
  items: PlanItem[];
  discountCents?: number;
  paymentMethods?: PaymentMethod[];
  notes?: string;
  status: "draft" | "budgeted" | "authorized";
  createdAt: string;
}

export interface Budget {
  id: string;
  planId: string;
  patientId: string;
  subtotalCents?: number;
  discountCents?: number;
  totalCents: number;
  status: "presented" | "authorized" | "declined";
  authorizedItemIds: string[];
  presentedAt: string;
  authorizedAt?: string;
}

export interface Treatment {
  id: string;
  patientId: string;
  budgetId?: string;
  planItemId?: string;
  procedureName: string;
  performedAt: string; // yyyy-mm-dd
  procedureId?: string;
  priceCents: number;
  /** "budget": o pagamento é controlado pelas parcelas do orçamento. */
  paymentStatus: "pending" | "received" | "budget";
  clinicalStatus: "in_progress" | "done";
  createdAt: string;
  /** Origem: agendamento e posição do procedimento nele. Dedupe do fechamento da agenda; atendimentos antigos não têm. */
  appointmentId?: string;
  appointmentProcIndex?: number;
}

export interface Installment {
  id: string;
  budgetId: string;
  patientId: string;
  number: number; // 1..n
  of: number;
  dueDate: string; // yyyy-mm-dd
  amountCents: number;
  method?: PaymentMethod;
  paidAt?: string; // yyyy-mm-dd
}

export interface Expense {
  id: string;
  category: string;
  description?: string;
  amountCents: number;
  spentAt: string; // yyyy-mm-dd (vencimento)
  recurring: boolean;
  paid?: boolean; // undefined = pago (dados antigos)
}

export type RecallStatus = "pending" | "contacted" | "scheduled" | "dismissed";

export interface RecallState {
  status: RecallStatus;
  dueAt: string; // a qual retorno este estado se refere
  updatedAt: string;
}

export type WaitlistStatus = "waiting" | "contacted" | "placed" | "removed";

export interface WaitlistEntry {
  id: string;
  patientId: string;
  period: "morning" | "afternoon" | "any";
  notes?: string;
  status: WaitlistStatus;
  createdAt: string;
}

export type AppointmentKind = "consultation" | "return" | "personal";
/** `waiting` = paciente na recepção; `in_service` = na cadeira. */
export type AppointmentStatus = "to_confirm" | "confirmed" | "waiting" | "in_service" | "done" | "cancelled" | "no_show";

/** Dentista ou cadeira da clínica: uma coluna na agenda do dia. */
export interface Professional {
  id: string;
  name: string;
  color: string; // #rrggbb
  active: boolean;
  /** Expediente semanal. Ausente = não configurado (vale o comportamento antigo, sem bloqueio). Ver lib/availability.ts. */
  workingHours?: WorkingHours;
}

/** Sala ou cadeira: o recurso físico, separado de quem atende. Inativar preserva o histórico. */
export interface Room {
  id: string;
  name: string;
  active: boolean;
}

/** Procedimento previsto no agendamento. Duração e valor entram na soma do agendamento. */
export interface AppointmentProcedure { name: string; priceCents: number; durationMinutes: number; procedureId?: string }

/** Horário bloqueado (almoço, folga, manutenção). Um bloqueio por dia; sem profissional = clínica toda. */
export interface TimeBlock {
  id: string;
  professionalId?: string;
  date: string; // yyyy-mm-dd
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  reason: string;
}

export interface Appointment {
  id: string;
  patientId?: string;
  title?: string; // for personal
  kind: AppointmentKind;
  date: string; // yyyy-mm-dd
  time?: string; // HH:mm, undefined = a definir
  durationMinutes: number;
  status: AppointmentStatus;
  notes?: string;
  /** Agendamentos antigos não têm profissional: aparecem na coluna "Sem profissional". */
  professionalId?: string;
  /** Vários procedimentos: a duração do agendamento é a soma deles. */
  procedures?: AppointmentProcedure[];
  label?: string;
  /** Encaixe: foi marcado por cima de outro compromisso ou bloqueio de propósito. */
  forced?: boolean;
  /** Sala/cadeira. Opcional (registros antigos e clínicas sem salas ficam sem). */
  roomId?: string;
  /** Cor manual do cartão (uma das MANUAL_COLORS); substitui só o fundo, nunca a barra do profissional nem o ícone de situação. */
  color?: string;
  /** Id da série (agendamentos criados juntos). Cada ocorrência continua independente. */
  seriesId?: string;
  /** "Sessão x de y" do tratamento. */
  session?: AppointmentSession;
}

export interface MessageTemplate { kind: "confirmation" | "recall"; body: string }

export interface Profile {
  professionalName?: string;
  cro?: string;
  croUf?: string; // 2 letras
  cpf?: string; // só dígitos (opcional)
  birthDate?: string; // yyyy-mm-dd (opcional)
  workMode: "solo" | "in_clinic" | "owns_clinic";
  contact?: string;
  pdfColor?: string;
  theme: "system" | "light" | "dark";
  activeSpecialtyIds: string[];
  onboardingDone: boolean;
  clinicName?: string;
  /** Logo da clínica como data URL (reduzida no navegador); impressa no cabeçalho dos documentos. */
  logo?: string;
}

export interface Access {
  plan: string;
  startsAt: string;
  expiresAt: string;
  email: string;
}

/** Condições marcadas por dente (número FDI). Dente sem marcação não aparece. */
export type OdontogramTeeth = Record<number, ToothCondition[]>;
/** Odontograma salvo de um paciente (um por paciente; o histórico fica nas notas de evolução). */
export interface OdontogramRecord { teeth: OdontogramTeeth; updatedAt: string }

/** Nota de evolução clínica: o que foi feito ou observado numa consulta. */
export interface ClinicalNote {
  id: string;
  patientId: string;
  treatmentId?: string; // atendimento ligado (opcional)
  date: string; // yyyy-mm-dd
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface AnamnesisQuestion {
  id: string;
  text: string;
  kind: "yesno" | "text";
  /** Resposta "sim" vira alerta na ficha (ex.: alergia, anticoagulante). */
  alert?: boolean;
  /** Seção da ficha (modelo v2). Sem seção = modelo antigo, lista plana. */
  section?: AnamnesisSectionId;
  /** Contextos em que a pergunta aparece; ausente = em todos. Perguntas de base nunca saem da ficha. */
  contexts?: AnamnesisContext[];
  /** Pergunta de base: pode ter o texto adaptado, mas não sai da ficha. */
  core?: boolean;
  /** Entra no quadro "Para conferir antes do atendimento" quando a resposta pede conversa. */
  summaryKey?: AnamnesisSummaryKey;
  /** Texto de apoio curto, em linguagem simples. */
  help?: string;
}

export type AnamnesisSectionId = "identificacao" | "motivo" | "alergias_medicamentos" | "coracao_sangue" | "saude_geral" | "saude_bucal" | "habitos";
export type AnamnesisContext = "geral" | "cirurgia" | "hof" | "orto";
export type AnamnesisSummaryKey = "alergia" | "pressao" | "diabetes" | "medicamentos" | "anticoagulante" | "gestacao" | "cardiaco";

export interface AnamnesisTemplate {
  id: string; name: string; questions: AnamnesisQuestion[]; createdAt: string;
  /** Chave estável de modelo da casa (ex. "padrao_v2"); modelos próprios não têm. */
  key?: string;
  /** Quem revisou clinicamente o modelo. Sem isso, a interface mostra "modelo não revisado" e o PDF sai com marca d'água de rascunho. */
  reviewedBy?: string; reviewedAt?: string;
}

/** Resposta guardada com cópia do texto da pergunta (o modelo pode mudar depois). */
/** Resposta explícita. Sem resposta = campo ausente (nunca vira "não"). */
export type AnamnesisChoice = "yes" | "no" | "unknown" | "na" | "private";

/** `yes` é o formato antigo (sim/não); fichas novas gravam `answer` e mantêm `yes` só para sim e não. */
export interface AnamnesisAnswer { questionId: string; text: string; kind: AnamnesisQuestion["kind"]; alert?: boolean; answer?: AnamnesisChoice; yes?: boolean; detail?: string }

export interface AnamnesisRecord {
  id: string;
  patientId: string;
  templateId?: string;
  templateName: string;
  answers: AnamnesisAnswer[];
  filledOn: string; // yyyy-mm-dd
  createdAt: string;
  /** Rascunho edita livremente; concluída é imutável (correção = nova revisão). */
  status: "draft" | "completed";
  /** Ficha concluída que esta revisão corrige. */
  revisionOf?: string;
  completedAt?: string;
  completedBy?: string;
}

export type MedicationRoute = "internal" | "external";

/** Medicamento da clínica: só nomes já usados por ela (a lista começa vazia). */
export interface Medication {
  id: string;
  name: string;
  route: MedicationRoute;
  controlled: boolean;
  unit?: string;
  defaultPosology?: string;
  createdAt: string;
}

export interface PrescriptionItem {
  id: string;
  medicationId?: string;
  name: string;
  quantity?: number;
  unit?: string;
  posology: string;
  route: MedicationRoute;
  /** Só sinaliza: o SmillicOS não gera receita de controle especial válida. */
  controlled: boolean;
}

/** Dados do profissional ficam copiados no documento (snapshot da emissão). */
interface ProfessionalSnapshot { professionalName?: string; professionalCro?: string; professionalCroUf?: string }

export interface Prescription extends ProfessionalSnapshot {
  id: string;
  patientId: string;
  issuedOn: string; // yyyy-mm-dd
  notes?: string;
  items: PrescriptionItem[];
  createdAt: string;
  updatedAt: string;
}

export interface PrescriptionTemplate { id: string; name: string; items: Omit<PrescriptionItem, "id" | "medicationId">[]; createdAt: string }

export interface Certificate extends ProfessionalSnapshot {
  id: string;
  patientId: string;
  issuedOn: string; // yyyy-mm-dd
  startsOn: string; // yyyy-mm-dd
  kind: "days" | "hours";
  amount: number;
  cid?: string;
  /** CID só entra com o consentimento do paciente. */
  cidConsent: boolean;
  purpose?: string;
  createdAt: string;
  updatedAt: string;
}

/** Documento de texto livre (minuta) com título próprio. */
export interface CustomDocument extends ProfessionalSnapshot {
  id: string;
  patientId: string;
  title: string;
  body: string;
  issuedOn: string; // yyyy-mm-dd
  createdAt: string;
  updatedAt: string;
}

export const FILE_MIMES = ["image/png", "image/jpeg", "image/webp", "application/pdf"] as const;

/** Arquivo do paciente. Na nuvem o conteúdo fica no storage privado; na demonstração, em `dataUrl`. */
/** Frasco aberto, geladeira ou temperatura (os campos de `data` dependem do `kind`; ver lib/hof-records.ts). */
export interface HofRecord {
  id: string;
  kind: "vial" | "fridge" | "temp";
  data: Record<string, string | number>;
  createdAt: string;
}

/** Mapa de aplicação de toxina (doses em unidades padrão). */
export interface HofMap {
  id: string;
  patientId: string;
  appliedOn: string; // yyyy-mm-dd
  brand: string;
  vialUnits: number;
  recon: "seca" | "molhada";
  syringeMl: number;
  syringeMarks: number;
  face: HofFace;
  photoId?: string;
  points: HofShape[];
  note?: string;
  createdAt: string;
}

export interface PatientFile {
  id: string;
  patientId: string;
  name: string;
  mime: (typeof FILE_MIMES)[number];
  sizeBytes: number;
  createdAt: string;
  dataUrl?: string;
}

/** Etapa do funil de vendas. As quatro padrão têm `kind` e não podem ser excluídas nem mudar de tipo; as criadas pela clínica não têm. */
export type SalesStageKind = "open" | "in_progress" | "won" | "lost";

export interface SalesStage {
  id: string;
  name: string;
  position: number;
  kind?: SalesStageKind;
}

/** Oportunidade do funil. Orçamentos criam a sua automaticamente (`budgetId`); as demais são manuais. */
export interface Opportunity {
  id: string;
  patientId: string;
  stageId: string;
  budgetId?: string;
  title: string;
  valueCents: number;
  responsible?: string;
  label?: string;
  createdAt: string;
  updatedAt: string;
  stageChangedAt: string;
}

/** Comentário do usuário (até 255 caracteres) ou linha do histórico (mudança de etapa, criação). */
export interface OpportunityEvent {
  id: string;
  opportunityId: string;
  kind: "comment" | "stage" | "system";
  body: string;
  authorName?: string;
  createdAt: string;
}

export const MAX_COMMENT = 255;

/** Controle de prótese: trabalho enviado a um laboratório. A etapa é fixa (o fluxo é sempre o mesmo). */
export type ProsthesisStage = "pre_lab" | "sent" | "lab" | "scheduled" | "done";
export type ProsthesisKind = "crown" | "total" | "ppr" | "veneer" | "protocol" | "splint" | "other";

export interface Laboratory {
  id: string;
  name: string;
  phone?: string;
  notes?: string;
}

export interface ProsthesisJob {
  id: string;
  patientId: string;
  stage: ProsthesisStage;
  /** Profissional responsável (texto livre ou nome de um membro). */
  professional: string;
  description: string;
  kind: ProsthesisKind;
  /** Dente(s) ou região, texto livre curto. */
  teeth?: string;
  /** Cor ou escala. */
  shade?: string;
  laboratoryId?: string;
  sentOn?: string; // yyyy-mm-dd
  dueOn?: string; // previsão de retorno, yyyy-mm-dd
  costCents?: number;
  notes?: string;
  label?: string;
  /** Retrabalho: o serviço voltou para refazer ou ajustar, sempre com motivo. */
  isReturn: boolean;
  returnReason?: string;
  createdAt: string;
  updatedAt: string;
  stageChangedAt: string;
}

export interface ProsthesisEvent {
  id: string;
  jobId: string;
  kind: "comment" | "stage" | "system";
  body: string;
  authorName?: string;
  createdAt: string;
}

/** Forma de pagamento no caixa: as de PaymentMethod mais convênio. */
export type CashMethod = PaymentMethod | "insurance";
/** Lançamento manual do caixa (entrada ou saída) ou saída de comissão paga. Nunca é apagado: só estornado. */
export interface CashMovement {
  id: string;
  kind: "in" | "out";
  date: string; // yyyy-mm-dd
  amountCents: number;
  method: CashMethod;
  category: string;
  description?: string;
  patientId?: string;
  professionalId?: string;
  payoutId?: string;
  /** Entrada de repasse de convênio: lote de faturamento de origem. */
  billingBatchId?: string;
  reversedAt?: string;
  reversalReason?: string;
}
/** Dados extras de um recebimento que já existe (parcela paga ou atendimento recebido): dentista, forma e estorno. */
export interface CashReceiptMeta {
  id: string;
  sourceType: "installment" | "treatment";
  sourceId: string;
  professionalId?: string;
  method?: CashMethod;
  reversedAt?: string;
  reversalReason?: string;
}
/** Abertura e fechamento do caixa de um dia. Fechado = fixo. */
export interface CashDay { id: string; day: string; openingCents: number; countedCents?: number; closedAt?: string; notes?: string }
/** procedureKey "" = regra padrão do dentista; senão, override para aquele procedimento. Percentuais 0 a 100. */
export interface CommissionRule { id: string; professionalId: string; procedureKey: string; percent: number; labCostPercent: number }
export interface CommissionPayoutItem { sourceType: "installment" | "treatment"; sourceId: string; amountCents: number }
export interface CommissionPayout {
  id: string;
  professionalId?: string;
  professionalName: string;
  periodFrom: string;
  periodTo: string;
  amountCents: number;
  paidOn: string;
  items: CommissionPayoutItem[];
}

export interface Db {
  version: number;
  cashMovements: CashMovement[];
  cashReceipts: CashReceiptMeta[];
  cashDays: CashDay[];
  commissionRules: CommissionRule[];
  commissionPayouts: CommissionPayout[];
  patients: Patient[];
  events: PatientEvent[];
  customProcedures: Procedure[];
  prices: Record<string, number>;
  plans: TreatmentPlan[];
  budgets: Budget[];
  treatments: Treatment[];
  expenses: Expense[];
  appointments: Appointment[];
  templates: MessageTemplate[];
  profile: Profile;
  access: Access;
  installments: Installment[];
  waitlist: WaitlistEntry[];
  recall: Record<string, RecallState>; // por paciente
  recallMonths: Record<string, number>; // por procedimento; padrão 6
  clinicalNotes: ClinicalNote[];
  odontograms: Record<string, OdontogramRecord>; // por paciente
  /** Tabela odontograms ausente no banco (migration pendente): a tela desabilita o salvamento. */
  odontogramsUnavailable?: boolean;
  anamnesisTemplates: AnamnesisTemplate[];
  toxinBrands: ToxinBrand[];
  postopTemplates: PostopTemplate[];
  postopRecords: PostopRecord[];
  anamnesisRecords: AnamnesisRecord[];
  medications: Medication[];
  prescriptions: Prescription[];
  prescriptionTemplates: PrescriptionTemplate[];
  certificates: Certificate[];
  customDocuments: CustomDocument[];
  patientFiles: PatientFile[];
  hofMaps?: HofMap[];
  hofRecords?: HofRecord[];
  salesStages: SalesStage[];
  opportunities: Opportunity[];
  opportunityEvents: OpportunityEvent[];
  /** Meta de vendas por mês ("yyyy-mm"), em centavos. */
  salesGoals: Record<string, number>;
  laboratories: Laboratory[];
  prosthesisJobs: ProsthesisJob[];
  prosthesisEvents: ProsthesisEvent[];
  professionals: Professional[];
  rooms: Room[];
  /** Feriados e recessos cadastrados pela clínica (os nacionais saem da regra em lib/holidays.ts). */
  holidays: ClinicHoliday[];
  /** Lembretes e eventos da agenda (não ocupam horário de paciente). */
  entries: AgendaEntry[];
  /** Histórico de remarcações e quando ele começou (antes disso não há número confiável). */
  rescheduleLog: RescheduleRec[];
  /** Estoque por lote (dono e dentista). Saldo = soma das movimentações. */
  inventoryProducts: Product[];
  inventoryLots: Lot[];
  inventoryMovements: Movement[];
  rescheduleSince?: string;
  timeBlocks: TimeBlock[];
  insurers: Insurer[];
  insurerPrices: InsurerPrice[];
  billingBatches: BillingBatch[];
  billingItems: BillingItem[];
}

/** Convênios: cadastro da clínica, tabela de repasse e faturamento por lote. Valores em centavos. */
export interface Insurer {
  id: string;
  name: string;
  type: "odonto" | "saude_odonto" | "autogestao";
  ansCode?: string;
  active: boolean;
  /** Dias entre o envio do lote e o pagamento. */
  paymentDays: number;
  /** Dia do mês em que o lote fecha (1 a 31). */
  closingDay: number;
  /** Glosa média esperada, em % (0 a 100). */
  defaultGlossPercent: number;
  contact?: string;
  notes?: string;
  /** Veio da lista sugerida e ainda não foi revisado. */
  suggested?: boolean;
}
/** Repasse por procedimento. procedureKey = id do procedimento do catálogo ou o nome normalizado. */
export interface InsurerPrice { id: string; insurerId: string; procedureKey: string; procedureName: string; priceCents: number }
export type BillingBatchStatus = "draft" | "sent" | "paid" | "partial" | "glossed";
export interface BillingBatch {
  id: string;
  insurerId: string;
  year: number;
  month: number; // 1..12
  status: BillingBatchStatus;
  protocol?: string;
  sentOn?: string;
  expectedOn?: string;
  /** Quanto do valor pago já virou entrada no caixa. */
  cashedCents: number;
  createdAt: string;
}
export type BillingItemStatus = "pending" | "paid" | "partial" | "glossed";
export interface BillingItem {
  id: string;
  batchId: string;
  treatmentId?: string;
  patientId: string;
  cardNumber?: string;
  procedureName: string;
  professionalName?: string;
  performedAt: string;
  billedCents: number;
  paidCents: number;
  glossCents: number;
  glossReason?: string;
  status: BillingItemStatus;
}


// ---------- Orientações / pós-operatório ----------
export type PostopPeriod = "primeiras_24h" | "dias_2_3" | "dias_4_7" | "depois";
export type PostopBlockKind = "fazer" | "evitar" | "procurar" | "informacao";

/** Um item de orientação, removível pelo profissional (remover não apaga o modelo, só deste documento). */
export interface PostopBlock { id: string; period: PostopPeriod; kind: PostopBlockKind; text: string }

export interface PostopTemplate {
  id: string;
  /** Chave estável do modelo da casa (ex. "extracao_simples"); modelos próprios da clínica não têm. */
  key?: string;
  name: string;
  area: string;
  /** Texto de abertura em linguagem simples. */
  intro: string;
  blocks: PostopBlock[];
  /** Sem medicamento nem dose: a prescrição é transcrita pelo profissional em cada documento. */
  reviewedBy?: string; reviewedAt?: string;
  createdAt: string;
}

/** Documento entregue ao paciente. Depois de entregue, é imutável (correção = novo documento). */
export interface PostopRecord {
  id: string;
  patientId: string;
  templateId?: string;
  templateName: string;
  procedureLabel: string;
  /** Dentes FDI (11–48, 51–85) ou arcadas ("superior", "inferior"). */
  teeth: number[];
  arches: ("superior" | "inferior")[];
  intro: string;
  blocks: PostopBlock[];
  /** Transcrita pelo profissional; o sistema nunca sugere. */
  medication?: string;
  returnOn?: string; // yyyy-mm-dd
  returnTime?: string; // HH:MM
  appointmentId?: string;
  note?: string;
  issuedOn: string; // yyyy-mm-dd
  deliveredAt?: string;
  professionalName?: string;
  /** Selo de revisão do modelo no momento da entrega (cópia gravada pelo banco). Vazio = o modelo não estava revisado. Só vale para documento entregue. */
  templateReviewedBy?: string; templateReviewedAt?: string;
  createdAt: string;
}
