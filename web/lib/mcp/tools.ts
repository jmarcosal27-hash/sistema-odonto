import { z } from "zod";
import type { ApptRow, PatientRow } from "./store.ts";
import { hasAnyScope, hasScope } from "./scopes.ts";
import { needsConfirmation, needsOutcome } from "../agenda.ts";
import {
  ToolError, tool, isoDate, range, reais, todayIn, addDays, clinicNow, type Tool, type ToolCtx,
} from "./kit.ts";
import { AGENDA_TOOLS } from "./tools-agenda.ts";
import { PACIENTES_TOOLS } from "./tools-pacientes.ts";
import { FINANCEIRO_TOOLS } from "./tools-financeiro.ts";
import { CLINICO_TOOLS } from "./tools-clinico.ts";
import { GESTAO_TOOLS } from "./tools-gestao.ts";

// Ferramentas MCP. Leituras (abaixo) e escritas por área (tools-*.ts). Cada uma declara o escopo exigido e valida a
// entrada com zod .strict(). O clinicId vem SEMPRE do token (ctx), nunca da entrada. Saídas minimizam dados pessoais.

export { ToolError, todayIn };
export type { ToolCtx };

const ageOf = (birth: string | null, today: string) => {
  if (!birth) return null;
  const y = Number(today.slice(0, 4)) - Number(birth.slice(0, 4));
  return today.slice(5) < birth.slice(5) ? y - 1 : y;
};
const maskPhone = (p: string | null) => { const d = p?.replace(/\D/g, "") ?? ""; return d.length >= 4 ? `***${d.slice(-4)}` : null; };

// Nome do paciente só com pacientes:read; procedimentos só com clinico:read; título livre e observações só com sensivel:read.
function apptOut(a: ApptRow, ctx: ToolCtx) {
  const sensitive = hasScope(ctx.scopes, "sensivel:read");
  return {
    id: a.id, data: a.date, hora: a.time?.slice(0, 5) ?? null, duracao_min: a.durationMinutes, status: a.status, tipo: a.kind,
    paciente_id: a.patientId, profissional: a.professionalName,
    ...(hasScope(ctx.scopes, "pacientes:read") ? { paciente: a.patientName } : {}),
    ...(hasScope(ctx.scopes, "clinico:read") ? { procedimentos: a.procedures } : {}),
    ...(sensitive && a.title ? { titulo: a.title } : {}),
    ...(sensitive && a.notes ? { observacoes: a.notes } : {}),
  };
}

function patientOut(p: PatientRow, today: string, sensitive: boolean) {
  return {
    id: p.id, nome: p.fullName, idade: ageOf(p.birthDate, today), sexo: p.sex, ultimo_atendimento: p.lastVisitAt, retorno_ativo: p.recallEnabled,
    telefone: sensitive ? p.phone : maskPhone(p.phone),
    ...(sensitive ? { cpf: p.cpf, email: p.email, endereco: p.address, observacoes: p.notes } : {}),
  };
}

const sens = (ctx: ToolCtx) => hasScope(ctx.scopes, "sensivel:read");
const clin = (ctx: ToolCtx) => hasScope(ctx.scopes, "clinico:read");

const READ_TOOLS: Tool[] = [
  tool({
    name: "listar_agenda",
    description: "Lista consultas da agenda da clínica. Informe `data` (um dia) ou `de` e `ate` (máx. 62 dias); sem nada, usa hoje. Filtro opcional por nome de profissional.",
    scope: "agenda:read",
    input: z.object({ data: isoDate.optional(), de: isoDate.optional(), ate: isoDate.optional(), profissional: z.string().trim().min(1).max(80).optional() }).strict(),
    async run(a, ctx) {
      const today = todayIn(ctx.timezone, ctx.now);
      const from = a.data ?? a.de ?? today, to = a.data ?? a.ate ?? from;
      range(from, to);
      const rows = await ctx.store.appointments(ctx.clinicId, { from, to, professional: a.profissional, limit: 201 });
      return { de: from, ate: to, total: Math.min(rows.length, 200), truncado: rows.length > 200, consultas: rows.slice(0, 200).map((r) => apptOut(r, ctx)) };
    },
  }),
  tool({
    name: "buscar_paciente",
    description: "Busca pacientes pelo nome (mínimo 2 letras). Retorna id, idade e último atendimento. Telefone vem mascarado; CPF, e-mail e endereço só com escopo de dados sensíveis.",
    scope: "pacientes:read",
    input: z.object({ nome: z.string().trim().min(2).max(80), limite: z.number().int().min(1).max(25).default(10) }).strict(),
    async run(a, ctx) {
      const today = todayIn(ctx.timezone, ctx.now);
      const rows = await ctx.store.searchPatients(ctx.clinicId, a.nome, a.limite);
      return { total: rows.length, pacientes: rows.map((p) => patientOut(p, today, sens(ctx))) };
    },
  }),
  tool({
    name: "resumo_paciente",
    description: "Resumo de um paciente pelo id: dados básicos, próximas consultas, orçamentos e saldo (escopo financeiro) e últimos atendimentos com procedimentos (escopo clinico:read).",
    scope: "pacientes:read",
    input: z.object({ id: z.string().uuid() }).strict(),
    async run(a, ctx) {
      const today = todayIn(ctx.timezone, ctx.now);
      const p = await ctx.store.patient(ctx.clinicId, a.id);
      if (!p) throw new ToolError("Paciente não encontrado.");
      const [upcoming, treatments, budgets] = await Promise.all([
        hasScope(ctx.scopes, "agenda:read") ? ctx.store.patientUpcoming(ctx.clinicId, p.id, today, 5) : Promise.resolve(null),
        clin(ctx) ? ctx.store.patientTreatments(ctx.clinicId, p.id, 10) : Promise.resolve([]),
        hasScope(ctx.scopes, "financeiro:read") ? ctx.store.patientBudgets(ctx.clinicId, p.id, 5) : Promise.resolve(null),
      ]);
      const fin = hasScope(ctx.scopes, "financeiro:read") ? await ctx.store.patientOpenBalance(ctx.clinicId, p.id, today) : null;
      return {
        paciente: patientOut(p, today, sens(ctx)),
        proximas_consultas: upcoming ? upcoming.map((r) => apptOut(r, ctx)) : "requer escopo agenda:read",
        ultimos_atendimentos: !clin(ctx) ? "requer escopo clinico:read" : treatments.map((t) => ({ data: t.date, procedimento: t.procedure, status_clinico: t.clinicalStatus, ...(fin ? { valor: reais(t.priceCents), pagamento: t.paymentStatus } : {}) })),
        orcamentos: budgets ? budgets.map((b) => ({ apresentado_em: b.presentedAt.slice(0, 10), total: reais(b.totalCents), status: b.status })) : "requer escopo financeiro:read",
        financeiro: fin ? { em_aberto: reais(fin.openCents), vencido: reais(fin.overdueCents) } : "requer escopo financeiro:read",
      };
    },
  }),
  tool({
    name: "listar_consultas_pendentes",
    description: "Consultas de paciente que precisam de ação: a confirmar nos próximos 7 dias e passadas sem desfecho (a confirmar, confirmadas, na espera ou na cadeira, já encerradas). Mesmas regras da tela Agenda. `dias_passados` limita a janela do passado (padrão 30).",
    scope: "agenda:read",
    input: z.object({ dias_passados: z.number().int().min(1).max(90).default(30) }).strict(),
    async run(a, ctx) {
      const today = todayIn(ctx.timezone, ctx.now);
      const local = clinicNow(ctx.timezone, ctx.now);
      const FETCH = 1000;
      const rows = await ctx.store.pendingAppointments(ctx.clinicId, { today, since: addDays(today, -a.dias_passados), limit: FETCH });
      // Filtros ANTES do corte: só então limita a 200 (o corte não pode esconder pendências reais).
      const slot = (r: ApptRow) => ({ date: r.date, time: r.time?.slice(0, 5), durationMinutes: r.durationMinutes, status: r.status as Parameters<typeof needsOutcome>[0]["status"], patientId: r.patientId ?? undefined, kind: r.kind as Parameters<typeof needsOutcome>[0]["kind"] });
      const resolve = rows.filter((r) => needsOutcome(slot(r), local));
      const confirm = rows.filter((r) => needsConfirmation(slot(r), local));
      return {
        hoje: today, truncado: rows.length >= FETCH || resolve.length > 200 || confirm.length > 200,
        a_confirmar: confirm.slice(0, 200).map((r) => apptOut(r, ctx)),
        passadas_sem_desfecho: resolve.slice(0, 200).map((r) => apptOut(r, ctx)),
      };
    },
  }),
  tool({
    name: "resumo_financeiro",
    description: "Resumo financeiro do período (máx. 62 dias; padrão: mês corrente até hoje): recebido, vencido em aberto, a vencer, despesas pagas e saldo. Valores em reais.",
    scope: "financeiro:read",
    input: z.object({ de: isoDate.optional(), ate: isoDate.optional() }).strict(),
    async run(a, ctx) {
      const today = todayIn(ctx.timezone, ctx.now);
      const from = a.de ?? today.slice(0, 8) + "01", to = a.ate ?? today;
      range(from, to);
      const f = await ctx.store.finance(ctx.clinicId, { from, to, today });
      return {
        de: from, ate: to, recebido: reais(f.receivedCents), despesas: reais(f.expensesCents), saldo: reais(f.receivedCents - f.expensesCents),
        vencido_em_aberto: { valor: reais(f.overdueCents), parcelas: f.overdueCount },
        a_vencer_no_periodo: { valor: reais(f.upcomingCents), parcelas: f.upcomingCount },
      };
    },
  }),
  tool({
    name: "listar_procedimentos",
    description: "Catálogo de procedimentos da clínica (base + personalizados) com preço quando definido. Filtros opcionais: `busca` (texto) e `especialidade`.",
    scope: "procedimentos:read",
    input: z.object({ busca: z.string().trim().min(1).max(80).optional(), especialidade: z.string().trim().min(1).max(40).optional(), limite: z.number().int().min(1).max(100).default(50) }).strict(),
    async run(a, ctx) {
      const rows = await ctx.store.procedures(ctx.clinicId, { search: a.busca, specialty: a.especialidade, limit: a.limite });
      return { total: rows.length, procedimentos: rows.map((r) => ({ id: r.id, especialidade: r.specialty, grupo: r.group, nome: r.name, preco: r.priceCents == null ? null : reais(r.priceCents), personalizado: r.custom })) };
    },
  }),
];

const ALL_SCOPES = ["agenda:read", "pacientes:read", "financeiro:read", "procedimentos:read", "clinico:read", "sensivel:read", "agenda:write", "pacientes:write", "clinico:write", "financeiro:write", "catalogo:write", "config:write", "equipe:write"] as const;

const INFO_TOOL: Tool = tool({
  name: "informacoes_clinica",
  description: "Informa o nome da clínica, o fuso horário, a data e a hora de HOJE no fuso da clínica e o dia da semana. Chame primeiro sempre que o dono falar em datas relativas (hoje, amanhã, sexta, semana que vem) para converter em AAAA-MM-DD.",
  scope: ALL_SCOPES,
  input: z.object({}).strict(),
  async run(_a, ctx) {
    const c = await ctx.store.clinic(ctx.clinicId);
    const today = todayIn(ctx.timezone, ctx.now);
    const local = clinicNow(ctx.timezone, ctx.now);
    const dias = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
    return { clinica: c?.name ?? null, fuso: ctx.timezone, hoje: today, dia_da_semana: dias[new Date(today + "T00:00:00Z").getUTCDay()], hora_agora: `${String(local.getHours()).padStart(2, "0")}:${String(local.getMinutes()).padStart(2, "0")}`, amanha: addDays(today, 1) };
  },
});

export const TOOLS: Tool[] = [INFO_TOOL, ...READ_TOOLS, ...AGENDA_TOOLS, ...PACIENTES_TOOLS, ...FINANCEIRO_TOOLS, ...CLINICO_TOOLS, ...GESTAO_TOOLS];

export const WRITE_TOOL_NAMES = new Set(TOOLS.filter((t) => t.write).map((t) => t.name));

export function toolDefs(scopes: readonly string[]) {
  return TOOLS.filter((t) => hasAnyScope(scopes, t.scope)).map((t) => {
    const inputSchema = { ...(z.toJSONSchema(t.input) as Record<string, unknown>) };
    delete inputSchema.$schema;
    return {
      name: t.name, description: t.description, inputSchema,
      annotations: { readOnlyHint: !t.write, destructiveHint: !!t.destructive, idempotentHint: !t.write, openWorldHint: false },
    };
  });
}
