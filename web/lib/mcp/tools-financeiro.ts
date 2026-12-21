import { z } from "zod";
import { isValidTooth } from "../odontogram.ts";
import { plainText } from "../patient-match.ts";
import type { Row } from "./store.ts";
import { hasScope } from "./scopes.ts";
import {
  ToolError, tool, type Tool, type ToolCtx, confirmar, D_PACIENTE, D_DATA, D_DESTRUTIVA, D_RESPOSTA, isoDate, uuid, txt, reaisIn, cents, reais, todayIn, addDays, addMonths,
  needPatient, need, patientEvent, touchVisit, touch, str, num, range, MAX_BATCH, procId,
} from "./kit.ts";

// Financeiro: atendimentos, parcelas, despesas, orçamentos, caixa, convênios, comissões e funil de vendas.
// As RPCs do app (create_budget/authorize_budget) dependem do login do usuário e não rodam com a service role,
// então a mesma lógica é refeita aqui com desfazer em caso de falha (não é uma transação única).
// Valores entram e saem em REAIS; no banco ficam em centavos.

const METHODS = ["pix", "credit", "debit", "cash", "transfer", "boleto", "other"] as const;
const CASH_METHODS = [...METHODS, "insurance"] as const;
const PHASES = ["urgency", "oral_prep", "rehab", "esthetic", "maintenance"] as const;
const showNames = (ctx: ToolCtx) => hasScope(ctx.scopes, "pacientes:read");
const showProc = (ctx: ToolCtx) => hasScope(ctx.scopes, "clinico:read");

async function names(ctx: ToolCtx, rows: Row[], key = "patient_id") {
  if (!showNames(ctx)) return new Map<unknown, unknown>();
  const ids = [...new Set(rows.map((r) => r[key]).filter(Boolean))];
  return new Map((await ctx.db.rows("patients", { in: { id: ids }, limit: 500 })).map((p) => [p.id, p.full_name]));
}

/** Nome sem sufixo de dente/quantidade, para casar item de orçamento com lançamento avulso. */
const baseName = (n: string) => plainText(n.replace(/\s*·.*$/, "").replace(/\s*\(×\d+\)\s*$/, ""));

// ---------- regras puras do orçamento (testadas) ----------
export function splitInstallments(totalCents: number, n: number, firstDue: string): { number: number; of: number; due: string; amount: number }[] {
  const count = Math.max(1, Math.min(24, Math.floor(n)));
  const base = Math.floor(totalCents / count);
  return Array.from({ length: count }, (_, i) => ({ number: i + 1, of: count, due: addMonths(firstDue, i), amount: i === count - 1 ? totalCents - base * (count - 1) : base }));
}
/** Valor dos itens escolhidos com o desconto proporcional (igual à RPC authorize_budget). */
export function authorizedTotal(allSubtotal: number, chosenSubtotal: number, discountCents: number) {
  return chosenSubtotal - (allSubtotal > 0 ? Math.round((discountCents * chosenSubtotal) / allSubtotal) : 0);
}
function itemLabel(pi: Row) {
  const where = pi.tooth_fdi ? ` · dente ${pi.tooth_fdi}` : pi.region === "upper" ? " · arcada superior" : pi.region === "lower" ? " · arcada inferior" : pi.region === "both" ? " · ambas as arcadas" : "";
  return `${pi.procedure_name ?? "Procedimento"}${where}${num(pi.quantity) > 1 ? ` (×${pi.quantity})` : ""}`;
}
const lineCents = (pi: Row) => num(pi.price_cents) * num(pi.quantity);

const treatOut = (r: Row, ctx: ToolCtx, pn?: Map<unknown, unknown>) => ({
  id: r.id, paciente_id: r.patient_id, ...(pn && pn.has(r.patient_id) ? { paciente: pn.get(r.patient_id) } : {}), data: r.performed_at, valor: reais(num(r.price_cents)),
  pagamento: r.payment_status, situacao_clinica: r.clinical_status, ...(showProc(ctx) ? { procedimento: r.procedure_name } : {}),
});
const instOut = (r: Row, pn?: Map<unknown, unknown>) => ({
  id: r.id, paciente_id: r.patient_id, ...(pn && pn.has(r.patient_id) ? { paciente: pn.get(r.patient_id) } : {}), parcela: `${r.number}/${r.of_total}`, vencimento: r.due_date,
  valor: reais(num(r.amount_cents)), pago_em: r.paid_at ?? null, forma: r.method ?? null, orcamento_id: r.budget_id,
});

export const FINANCEIRO_TOOLS: Tool[] = [
  // ============ leituras ============
  tool({
    name: "listar_atendimentos", scope: "financeiro:read",
    description: "Lista atendimentos/lançamentos (procedimentos realizados ou em andamento) com valor e situação do pagamento. Filtros: paciente_id, de/ate (data, máx. 62 dias; padrão: últimos 30 dias). O nome do procedimento só aparece com o escopo clínico.",
    input: z.object({ paciente_id: uuid.optional(), de: isoDate.optional(), ate: isoDate.optional(), pagamento: z.enum(["pending", "received", "budget"]).optional(), limite: z.number().int().min(1).max(100).default(50) }).strict(),
    async run(a, ctx) {
      const today = todayIn(ctx.timezone, ctx.now), to = a.ate ?? today, from = a.de ?? addDays(to, -30);
      range(from, to);
      const rows = await ctx.db.rows("treatments", { eq: { ...(a.paciente_id ? { patient_id: a.paciente_id } : {}), ...(a.pagamento ? { payment_status: a.pagamento } : {}) }, gte: { performed_at: from }, lte: { performed_at: to }, order: [["performed_at", false]], limit: a.limite });
      const pn = await names(ctx, rows);
      return { de: from, ate: to, total: rows.length, atendimentos: rows.map((r) => treatOut(r, ctx, pn)) };
    },
  }),
  tool({
    name: "listar_parcelas", scope: "financeiro:read",
    description: "Lista parcelas de orçamentos (a receber e recebidas). `situacao`: aberta, vencida ou paga. Filtros: paciente_id e vencimento de/ate (máx. 62 dias; padrão: de 30 dias atrás a 30 dias à frente).",
    input: z.object({ paciente_id: uuid.optional(), situacao: z.enum(["aberta", "vencida", "paga"]).optional(), de: isoDate.optional(), ate: isoDate.optional(), limite: z.number().int().min(1).max(100).default(50) }).strict(),
    async run(a, ctx) {
      const today = todayIn(ctx.timezone, ctx.now), from = a.de ?? addDays(today, -30), to = a.ate ?? addDays(today, 30);
      range(from, to);
      const rows = await ctx.db.rows("installments", {
        eq: a.paciente_id ? { patient_id: a.paciente_id } : undefined, gte: { due_date: from }, lte: { due_date: a.situacao === "vencida" && !a.ate ? addDays(today, -1) : to },
        ...(a.situacao === "paga" ? { notNull: ["paid_at"] } : a.situacao ? { isNull: ["paid_at"] } : {}), order: [["due_date", true]], limit: a.limite,
      });
      const pn = await names(ctx, rows);
      return { de: from, ate: to, total: rows.length, parcelas: rows.map((r) => instOut(r, pn)) };
    },
  }),
  tool({
    name: "listar_despesas", scope: "financeiro:read",
    description: "Lista despesas da clínica no período (máx. 62 dias; padrão: mês corrente). `paga`: true/false para filtrar.",
    input: z.object({ de: isoDate.optional(), ate: isoDate.optional(), paga: z.boolean().optional(), limite: z.number().int().min(1).max(100).default(50) }).strict(),
    async run(a, ctx) {
      const today = todayIn(ctx.timezone, ctx.now), from = a.de ?? today.slice(0, 8) + "01", to = a.ate ?? today;
      range(from, to);
      const rows = await ctx.db.rows("expenses", { eq: a.paga === undefined ? undefined : { paid: a.paga }, gte: { spent_at: from }, lte: { spent_at: to }, order: [["spent_at", false]], limit: a.limite });
      return { de: from, ate: to, total: rows.length, despesas: rows.map((r) => ({ id: r.id, categoria: r.category, descricao: r.description ?? null, valor: reais(num(r.amount_cents)), data: r.spent_at, paga: r.paid, recorrente: r.recurring })) };
    },
  }),
  tool({
    name: "listar_orcamentos", scope: "financeiro:read",
    description: "Lista orçamentos (apresentado, aprovado ou recusado) com total e itens. Filtros: paciente_id e status (presented, authorized, declined).",
    input: z.object({ paciente_id: uuid.optional(), status: z.enum(["presented", "authorized", "declined"]).optional(), limite: z.number().int().min(1).max(50).default(20) }).strict(),
    async run(a, ctx) {
      const rows = await ctx.db.rows("budgets", { eq: { ...(a.paciente_id ? { patient_id: a.paciente_id } : {}), ...(a.status ? { status: a.status } : {}) }, order: [["presented_at", false]], limit: a.limite });
      const [items, pn] = await Promise.all([ctx.db.rows("plan_items", { in: { plan_id: rows.map((r) => r.plan_id) }, order: [["position", true]], limit: 1000 }), names(ctx, rows)]);
      return {
        total: rows.length, orcamentos: rows.map((b) => ({
          id: b.id, paciente_id: b.patient_id, ...(pn.has(b.patient_id) ? { paciente: pn.get(b.patient_id) } : {}), status: b.status, apresentado_em: String(b.presented_at).slice(0, 10),
          subtotal: reais(num(b.subtotal_cents)), desconto: reais(num(b.discount_cents)), total: reais(num(b.total_cents)),
          itens: items.filter((i) => i.plan_id === b.plan_id).map((i) => ({ id: i.id, ...(showProc(ctx) ? { procedimento: itemLabel(i) } : {}), fase: i.phase, valor: reais(lineCents(i)) })),
        })),
      };
    },
  }),
  tool({
    name: "listar_caixa", scope: "financeiro:read",
    description: "Mostra o caixa do período (máx. 62 dias; padrão: hoje): movimentos manuais de entrada e saída, estornados inclusive, e a abertura/fechamento de cada dia.",
    input: z.object({ de: isoDate.optional(), ate: isoDate.optional() }).strict(),
    async run(a, ctx) {
      const today = todayIn(ctx.timezone, ctx.now), from = a.de ?? today, to = a.ate ?? from;
      range(from, to);
      const [mov, days] = await Promise.all([
        ctx.db.rows("cash_movements", { gte: { occurred_on: from }, lte: { occurred_on: to }, order: [["occurred_on", true]], limit: 300 }),
        ctx.db.rows("cash_days", { gte: { day: from }, lte: { day: to }, order: [["day", true]], limit: 100 }),
      ]);
      return {
        de: from, ate: to,
        movimentos: mov.map((m) => ({ id: m.id, tipo: m.kind === "in" ? "entrada" : "saida", data: m.occurred_on, valor: reais(num(m.amount_cents)), forma: m.method, categoria: m.category, descricao: m.description ?? null, estornado: !!m.reversed_at })),
        dias: days.map((d) => ({ dia: d.day, abertura: reais(num(d.opening_cents)), contado: d.counted_cents == null ? null : reais(num(d.counted_cents)), fechado: !!d.closed_at })),
      };
    },
  }),
  tool({
    name: "listar_convenios", scope: "financeiro:read",
    description: "Lista os convênios cadastrados (prazo de pagamento, fechamento, glosa padrão) e a tabela de valores de cada um.",
    input: z.object({}).strict(),
    async run(_a, ctx) {
      const [ins, prices] = await Promise.all([ctx.db.rows("insurers", { order: [["name", true]], limit: 200 }), ctx.db.rows("insurer_prices", { limit: 3000 })]);
      return { convenios: ins.map((i) => ({ id: i.id, nome: i.name, tipo: i.type, ativo: i.active, prazo_pagamento_dias: i.payment_days, dia_fechamento: i.closing_day, glosa_padrao_pct: num(i.default_gloss_percent), valores: prices.filter((p) => p.insurer_id === i.id).map((p) => ({ chave: p.procedure_key, procedimento: p.procedure_name, valor: reais(num(p.price_cents)) })) })) };
    },
  }),
  tool({
    name: "listar_vendas", scope: "financeiro:read",
    description: "Funil de vendas (kanban): etapas e oportunidades com valor, e a meta do mês. Filtro opcional por etapa.",
    input: z.object({ etapa_id: uuid.optional() }).strict(),
    async run(a, ctx) {
      const [stages, opps, goals] = await Promise.all([
        ctx.db.rows("sales_stages", { order: [["position", true]], limit: 50 }),
        ctx.db.rows("opportunities", { eq: a.etapa_id ? { stage_id: a.etapa_id } : undefined, order: [["created_at", false]], limit: 200 }),
        ctx.db.rows("sales_goals", { order: [["month", false]], limit: 3 }),
      ]);
      const pn = await names(ctx, opps);
      return {
        etapas: stages.map((s) => ({ id: s.id, nome: s.name, tipo: s.kind ?? null })),
        oportunidades: opps.map((o) => ({ id: o.id, titulo: o.title, valor: reais(num(o.value_cents)), etapa_id: o.stage_id, paciente_id: o.patient_id, ...(pn.has(o.patient_id) ? { paciente: pn.get(o.patient_id) } : {}), responsavel: o.responsible_name ?? null, orcamento_id: o.budget_id ?? null })),
        metas: goals.map((g) => ({ mes: String(g.month).slice(0, 7), meta: reais(num(g.goal_cents)) })),
      };
    },
  }),

  // ============ atendimentos e pagamentos ============
  tool({
    name: "lancar_atendimento", write: true, scope: "financeiro:write",
    description: "Lança um atendimento (procedimento realizado) para um paciente, com valor e situação do pagamento (pending = a receber, received = já recebido; com forma_pagamento quando recebido). Se o paciente tem orçamento aprovado com esse procedimento em aberto, o valor já está nas parcelas: lançar de novo cobraria em dobro, então a ferramenta recusa; use atualizar_atendimento no item do orçamento. Atendimento idêntico já lançado não é duplicado." + D_PACIENTE + D_DATA + D_RESPOSTA,
    input: z.object({
      paciente_id: uuid, procedimento: txt(120), procedimento_id: procId.optional(), data: isoDate.optional(), valor: reaisIn,
      pagamento: z.enum(["pending", "received"]).default("pending"), situacao_clinica: z.enum(["in_progress", "done"]).default("done"), forma_pagamento: z.enum(METHODS).optional(),
      permitir_repetido: z.boolean().default(false), ignorar_orcamento: z.boolean().default(false),
    }).strict(),
    async run(a, ctx) {
      await needPatient(ctx, a.paciente_id);
      const date = a.data ?? todayIn(ctx.timezone, ctx.now);
      if (a.forma_pagamento && a.pagamento !== "received") throw new ToolError("A forma de pagamento só vale para atendimento já recebido.");
      const same = (await ctx.db.rows("treatments", { eq: { patient_id: a.paciente_id, performed_at: date, price_cents: cents(a.valor) }, limit: 20 })).find((t) => plainText(String(t.procedure_name)) === plainText(a.procedimento));
      if (same && !a.permitir_repetido) { touch(ctx, same.id); return { ja_existia: true, atendimento: treatOut(same, ctx), aviso: "Já havia um atendimento idêntico neste dia. Se for outro igual, repita com permitir_repetido=true." }; }
      if (!a.ignorar_orcamento) {
        const open = await ctx.db.rows("treatments", { eq: { patient_id: a.paciente_id, payment_status: "budget", clinical_status: "in_progress" }, limit: 200 });
        const hit = open.find((t) => (a.procedimento_id && t.procedure_id === a.procedimento_id) || baseName(String(t.procedure_name)) === baseName(a.procedimento));
        if (hit) throw new ToolError(`Esse procedimento já está num orçamento aprovado do paciente (atendimento ${hit.id}) e o valor já foi cobrado nas parcelas. Para dar baixa clínica use atualizar_atendimento com situacao_clinica="done". Se for mesmo um serviço extra, repita com ignorar_orcamento=true.`);
      }
      const [row] = await ctx.db.insert("treatments", { patient_id: a.paciente_id, procedure_id: a.procedimento_id ?? null, procedure_name: a.procedimento, performed_at: date, price_cents: cents(a.valor), payment_status: a.pagamento, clinical_status: a.situacao_clinica });
      touch(ctx, row.id, a.paciente_id);
      if (a.forma_pagamento) { try { await ctx.db.insert("cash_receipts", { source_type: "treatment", source_id: row.id, method: a.forma_pagamento }); } catch { /* o atendimento já foi gravado */ } }
      await touchVisit(ctx, a.paciente_id, date);
      await patientEvent(ctx, a.paciente_id, "treatment_done", `${a.procedimento} realizado`);
      if (a.pagamento === "received") await patientEvent(ctx, a.paciente_id, "payment_received", "Pagamento registrado");
      return { ja_existia: false, atendimento: treatOut(row, ctx) };
    },
  }),
  tool({
    name: "atualizar_atendimento", write: true, scope: "financeiro:write",
    description: "Muda a situação de pagamento (pending, received), a situação clínica (in_progress, done) ou a data de um atendimento existente (id vindo de listar_atendimentos)." + D_RESPOSTA,
    input: z.object({ id: uuid, pagamento: z.enum(["pending", "received"]).optional(), situacao_clinica: z.enum(["in_progress", "done"]).optional(), data: isoDate.optional() }).strict(),
    async run(a, ctx) {
      const t = await need(ctx, "treatments", a.id, "Atendimento");
      const patch: Row = {};
      if (a.pagamento) { if (t.payment_status === "budget") throw new ToolError("O pagamento deste item vem das parcelas do orçamento. Registre o pagamento da parcela (registrar_pagamento)."); patch.payment_status = a.pagamento; }
      if (a.situacao_clinica) patch.clinical_status = a.situacao_clinica;
      if (a.data) patch.performed_at = a.data;
      if (!Object.keys(patch).length) throw new ToolError("Informe o que mudar.");
      const [row] = await ctx.db.update("treatments", { eq: { id: a.id } }, patch);
      touch(ctx, a.id);
      if (a.situacao_clinica === "done") await touchVisit(ctx, String(t.patient_id), a.data ?? todayIn(ctx.timezone, ctx.now));
      if (t.payment_status === "pending" && a.pagamento === "received") await patientEvent(ctx, String(t.patient_id), "payment_received", `Recebido: ${t.procedure_name}`);
      return { atendimento: treatOut(row, ctx) };
    },
  }),
  tool({
    name: "registrar_pagamento", write: true, scope: "financeiro:write",
    description: "Dá baixa (marca como paga) em uma parcela de orçamento, com data e forma de pagamento. Use listar_parcelas para achar o id. Se a parcela já estiver paga, nada muda." + D_DATA + D_RESPOSTA,
    input: z.object({ parcela_id: uuid, data: isoDate.optional(), forma: z.enum(METHODS).optional() }).strict(),
    async run(a, ctx) {
      const i = await need(ctx, "installments", a.parcela_id, "Parcela");
      if (i.paid_at) { touch(ctx, a.parcela_id); return { ja_estava_paga: true, parcela: instOut(i) }; }
      const [row] = await ctx.db.update("installments", { eq: { id: a.parcela_id } }, { paid_at: a.data ?? todayIn(ctx.timezone, ctx.now), ...(a.forma ? { method: a.forma } : {}) });
      touch(ctx, a.parcela_id);
      await patientEvent(ctx, String(i.patient_id), "payment_received", `Parcela ${i.number}/${i.of_total} recebida`);
      return { ja_estava_paga: false, parcela: instOut(row) };
    },
  }),
  tool({
    name: "desfazer_pagamento", write: true, destructive: true, scope: "financeiro:write",
    description: "Desfaz a baixa de uma parcela (volta a ficar em aberto). Para estornar com motivo no caixa use estornar_recebimento." + D_DESTRUTIVA,
    input: z.object({ parcela_id: uuid, confirmar }).strict(),
    async run(a, ctx) {
      await need(ctx, "installments", a.parcela_id, "Parcela");
      const [row] = await ctx.db.update("installments", { eq: { id: a.parcela_id } }, { paid_at: null });
      touch(ctx, a.parcela_id);
      return { parcela: instOut(row) };
    },
  }),

  // ============ despesas ============
  tool({
    name: "registrar_despesa", write: true, scope: "financeiro:write",
    description: "Registra uma despesa da clínica (aluguel, material, laboratório...). Despesa idêntica no mesmo dia não é duplicada." + D_DATA + D_RESPOSTA,
    input: z.object({ categoria: txt(60), descricao: txt(200).optional(), valor: reaisIn.refine((v) => v > 0, "O valor precisa ser maior que zero."), data: isoDate.optional(), paga: z.boolean().default(true), recorrente: z.boolean().default(false) }).strict(),
    async run(a, ctx) {
      const date = a.data ?? todayIn(ctx.timezone, ctx.now);
      const same = (await ctx.db.rows("expenses", { eq: { spent_at: date, amount_cents: cents(a.valor), category: a.categoria }, limit: 10 })).find((e) => (str(e.description) ?? "") === (a.descricao ?? ""));
      if (same) { touch(ctx, same.id); return { ja_existia: true, despesa: { id: same.id, valor: reais(num(same.amount_cents)), data: same.spent_at, paga: same.paid } }; }
      const [row] = await ctx.db.insert("expenses", { category: a.categoria, description: a.descricao ?? null, amount_cents: cents(a.valor), spent_at: date, recurring: a.recorrente, paid: a.paga });
      touch(ctx, row.id);
      return { ja_existia: false, despesa: { id: row.id, categoria: row.category, valor: reais(num(row.amount_cents)), data: row.spent_at, paga: row.paid } };
    },
  }),
  tool({
    name: "atualizar_despesa", write: true, scope: "financeiro:write",
    description: "Marca uma despesa como paga ou não paga.", input: z.object({ id: uuid, paga: z.boolean() }).strict(),
    async run(a, ctx) {
      const rows = await ctx.db.update("expenses", { eq: { id: a.id } }, { paid: a.paga });
      if (!rows.length) throw new ToolError("Despesa não encontrada.");
      touch(ctx, a.id);
      return { despesa: { id: a.id, paga: rows[0].paid, valor: reais(num(rows[0].amount_cents)) } };
    },
  }),
  tool({
    name: "excluir_despesa", write: true, destructive: true, scope: "financeiro:write",
    description: "Exclui definitivamente uma despesa." + D_DESTRUTIVA, input: z.object({ id: uuid, confirmar }).strict(),
    async run(a, ctx) {
      const rows = await ctx.db.remove("expenses", { eq: { id: a.id } });
      if (!rows.length) throw new ToolError("Despesa não encontrada.");
      touch(ctx, a.id);
      return { excluida: true, categoria: rows[0].category, valor: reais(num(rows[0].amount_cents)), data: rows[0].spent_at };
    },
  }),

  // ============ orçamentos ============
  tool({
    name: "criar_orcamento", write: true, scope: "financeiro:write",
    description: `Cria um plano de tratamento com orçamento apresentado (até ${MAX_BATCH} itens). Cada item: procedimento (nome exato; veja listar_procedimentos), dente (FDI 11 a 85) ou regiao (upper/lower/both), fase, valor unitário em reais (se omitido e houver procedimento_id, usa o preço da tabela) e quantidade. Desconto em reais. Orçamento idêntico criado há pouco não é duplicado.` + D_PACIENTE + D_RESPOSTA,
    input: z.object({
      paciente_id: uuid, tipo: z.enum(["adult", "child"]).default("adult"), validade_dias: z.number().int().min(1).max(365).default(30), desconto: reaisIn.default(0),
      formas_pagamento: z.array(z.enum(METHODS)).max(7).default([]), observacoes: txt(500).optional(),
      itens: z.array(z.object({
        procedimento: txt(120), procedimento_id: procId.optional(), dente: z.number().int().refine(isValidTooth, "Dente FDI inválido.").optional(), regiao: z.enum(["upper", "lower", "both"]).optional(),
        fase: z.enum(PHASES).default("rehab"), valor: reaisIn.optional(), quantidade: z.number().int().min(1).max(99).default(1),
      }).strict()).min(1).max(MAX_BATCH),
    }).strict(),
    async run(a, ctx) {
      await needPatient(ctx, a.paciente_id);
      const settings = await ctx.db.rows("procedure_settings", { in: { procedure_id: a.itens.map((i) => i.procedimento_id).filter(Boolean) }, limit: 100 });
      const price = (i: (typeof a.itens)[number]) => (i.valor !== undefined ? cents(i.valor) : i.procedimento_id ? (settings.find((s) => s.procedure_id === i.procedimento_id)?.price_cents as number | null | undefined) ?? null : null);
      const items = a.itens.map((i, position) => ({ position, tooth_fdi: i.dente ?? null, region: i.dente ? null : i.regiao ?? null, conditions: [] as string[], procedure_id: i.procedimento_id ?? null, procedure_name: i.procedimento, phase: i.fase, price_cents: price(i), quantity: i.quantidade }));
      const subtotal = items.reduce((s, i) => s + (i.price_cents ?? 0) * i.quantity, 0);
      const discount = Math.min(cents(a.desconto), subtotal), total = subtotal - discount;
      const recent = (await ctx.db.rows("budgets", { eq: { patient_id: a.paciente_id, status: "presented", total_cents: total }, order: [["presented_at", false]], limit: 3 })).find((b) => ctx.now.getTime() - Date.parse(String(b.presented_at)) < 10 * 60_000);
      if (recent) { touch(ctx, recent.id); return { ja_existia: true, orcamento: { id: recent.id, total: reais(total), status: recent.status } }; }
      const [plan] = await ctx.db.insert("treatment_plans", { patient_id: a.paciente_id, kind: a.tipo, validity_days: a.validade_dias, discount_cents: discount, payment_methods: a.formas_pagamento, notes: a.observacoes ?? null, status: "budgeted" });
      try {
        const planItems = await ctx.db.insert("plan_items", items.map((i) => ({ ...i, plan_id: plan.id })));
        const [b] = await ctx.db.insert("budgets", { plan_id: plan.id, patient_id: a.paciente_id, subtotal_cents: subtotal, discount_cents: discount, total_cents: total });
        touch(ctx, b.id, plan.id, a.paciente_id);
        await patientEvent(ctx, a.paciente_id, "plan_created", "Plano de tratamento montado");
        await patientEvent(ctx, a.paciente_id, "budget_presented", "Orçamento apresentado");
        return { ja_existia: false, orcamento: { id: b.id, status: b.status, subtotal: reais(subtotal), desconto: reais(discount), total: reais(total), itens: planItems.map((i) => ({ id: i.id, procedimento: itemLabel(i), valor: reais(lineCents(i)) })) } };
      } catch (e) {
        await ctx.db.remove("treatment_plans", { eq: { id: plan.id } }).catch(() => undefined); // desfaz (itens e orçamento saem em cascata)
        throw e;
      }
    },
  }),
  tool({
    name: "autorizar_orcamento", write: true, scope: "financeiro:write",
    description: "Aprova um orçamento apresentado (todos os itens ou só os escolhidos em itens_ids), gerando os atendimentos e as parcelas (1 a 24). Pergunte ao dono: quais itens, em quantas parcelas, a data da primeira e a forma de pagamento. Orçamento já respondido é recusado." + D_DATA + D_RESPOSTA,
    input: z.object({ orcamento_id: uuid, itens_ids: z.array(uuid).min(1).max(MAX_BATCH).optional(), parcelas: z.number().int().min(1).max(24).default(1), primeiro_vencimento: isoDate.optional(), forma: z.enum(METHODS).optional(), pago_agora: z.boolean().default(false) }).strict(),
    async run(a, ctx) {
      const b = await need(ctx, "budgets", a.orcamento_id, "Orçamento");
      if (b.status !== "presented") throw new ToolError("Este orçamento já foi respondido (aprovado ou recusado).");
      const items = await ctx.db.rows("plan_items", { eq: { plan_id: b.plan_id }, order: [["position", true]], limit: 200 });
      const chosen = a.itens_ids ? items.filter((i) => a.itens_ids!.includes(String(i.id))) : items;
      if (a.itens_ids && chosen.length !== new Set(a.itens_ids).size) throw new ToolError("Algum item informado não pertence a este orçamento. Veja listar_orcamentos.");
      if (!chosen.length) throw new ToolError("Escolha pelo menos um item.");
      const all = items.reduce((s, i) => s + lineCents(i), 0), sub = chosen.reduce((s, i) => s + lineCents(i), 0);
      const total = authorizedTotal(all, sub, num(b.discount_cents));
      const today = todayIn(ctx.timezone, ctx.now);
      const plan = splitInstallments(total, a.parcelas, a.primeiro_vencimento ?? today);
      const chosenIds = chosen.map((i) => String(i.id));
      const [row] = await ctx.db.update("budgets", { eq: { id: a.orcamento_id, status: "presented" } }, { status: "authorized", authorized_item_ids: chosenIds, authorized_at: ctx.now.toISOString() });
      if (!row) throw new ToolError("Este orçamento já foi respondido.");
      try {
        await ctx.db.update("treatment_plans", { eq: { id: b.plan_id } }, { status: "authorized" });
        await ctx.db.insert("treatments", chosen.map((i) => ({ patient_id: b.patient_id, budget_id: b.id, plan_item_id: i.id, procedure_id: i.procedure_id ?? null, procedure_name: itemLabel(i), price_cents: lineCents(i), payment_status: "budget", clinical_status: "in_progress" })));
        const inst = await ctx.db.insert("installments", plan.map((p) => ({ budget_id: b.id, patient_id: b.patient_id, number: p.number, of_total: p.of, due_date: p.due, amount_cents: p.amount, method: a.forma ?? null, paid_at: a.pago_agora && p.number === 1 ? today : null })));
        touch(ctx, b.id, b.patient_id);
        await patientEvent(ctx, String(b.patient_id), "budget_authorized", (chosen.length === items.length ? "Orçamento aprovado" : `Orçamento aprovado em parte (${chosen.length} de ${items.length} itens)`) + (plan.length > 1 ? ` em ${plan.length}x` : ""));
        return { orcamento: { id: b.id, status: "authorized", total: reais(total), itens_aprovados: chosen.length, de_itens: items.length }, parcelas: inst.map((i) => instOut(i)) };
      } catch (e) {
        // desfaz o que foi criado e reabre o orçamento
        await ctx.db.remove("installments", { eq: { budget_id: b.id } }).catch(() => undefined);
        await ctx.db.remove("treatments", { eq: { budget_id: b.id } }).catch(() => undefined);
        await ctx.db.update("budgets", { eq: { id: b.id } }, { status: "presented", authorized_item_ids: [], authorized_at: null }).catch(() => undefined);
        await ctx.db.update("treatment_plans", { eq: { id: b.plan_id } }, { status: "budgeted" }).catch(() => undefined);
        throw e;
      }
    },
  }),
  tool({
    name: "recusar_orcamento", write: true, scope: "financeiro:write",
    description: "Marca um orçamento apresentado como recusado pelo paciente (não apaga nada).", input: z.object({ orcamento_id: uuid }).strict(),
    async run(a, ctx) {
      const b = await need(ctx, "budgets", a.orcamento_id, "Orçamento");
      if (b.status !== "presented") throw new ToolError("Este orçamento já foi respondido.");
      await ctx.db.update("budgets", { eq: { id: a.orcamento_id, status: "presented" } }, { status: "declined" });
      touch(ctx, a.orcamento_id);
      return { orcamento: { id: a.orcamento_id, status: "declined" } };
    },
  }),

  // ============ caixa ============
  tool({
    name: "lancar_movimento_caixa", write: true, scope: "financeiro:write",
    description: "Lança uma entrada ou saída avulsa no caixa (troco inicial, retirada, material...). Movimento idêntico no mesmo dia não é duplicado, a menos que permitir_repetido=true." + D_DATA + D_RESPOSTA,
    input: z.object({ tipo: z.enum(["in", "out"]), valor: reaisIn.refine((v) => v > 0, "O valor precisa ser maior que zero."), forma: z.enum(CASH_METHODS).default("cash"), categoria: txt(60), descricao: txt(200).optional(), data: isoDate.optional(), paciente_id: uuid.optional(), profissional_id: uuid.optional(), permitir_repetido: z.boolean().default(false) }).strict(),
    async run(a, ctx) {
      const date = a.data ?? todayIn(ctx.timezone, ctx.now);
      if (a.paciente_id) await needPatient(ctx, a.paciente_id);
      if (a.profissional_id) await need(ctx, "professionals", a.profissional_id, "Profissional");
      const same = (await ctx.db.rows("cash_movements", { eq: { occurred_on: date, kind: a.tipo, amount_cents: cents(a.valor), category: a.categoria }, isNull: ["reversed_at"], limit: 10 })).find((m) => (str(m.description) ?? "") === (a.descricao ?? ""));
      if (same && !a.permitir_repetido) { touch(ctx, same.id); return { ja_existia: true, movimento: { id: same.id, tipo: same.kind, valor: reais(num(same.amount_cents)), data: same.occurred_on } }; }
      const [row] = await ctx.db.insert("cash_movements", { kind: a.tipo, occurred_on: date, amount_cents: cents(a.valor), method: a.forma, category: a.categoria, description: a.descricao ?? null, patient_id: a.paciente_id ?? null, professional_id: a.profissional_id ?? null });
      touch(ctx, row.id);
      return { ja_existia: false, movimento: { id: row.id, tipo: row.kind, valor: reais(num(row.amount_cents)), forma: row.method, categoria: row.category, data: row.occurred_on } };
    },
  }),
  tool({
    name: "estornar_recebimento", write: true, destructive: true, scope: "financeiro:write",
    description: "Estorna (cancela com motivo) um movimento de caixa, um recebimento de parcela ou de atendimento. O registro fica marcado como estornado, não é apagado. `origem`: movement, installment ou treatment." + D_DESTRUTIVA,
    input: z.object({ origem: z.enum(["movement", "installment", "treatment"]), id: uuid, motivo: txt(200).refine((s) => s.length >= 3, "Diga o motivo do estorno."), confirmar }).strict(),
    async run(a, ctx) {
      const at = ctx.now.toISOString();
      if (a.origem === "movement") {
        const rows = await ctx.db.update("cash_movements", { eq: { id: a.id }, isNull: ["reversed_at"] }, { reversed_at: at, reversal_reason: a.motivo });
        if (!rows.length) throw new ToolError("Lançamento não encontrado ou já estornado.");
        touch(ctx, a.id);
        return { estornado: true, origem: a.origem, id: a.id };
      }
      await need(ctx, a.origem === "installment" ? "installments" : "treatments", a.id, "Registro");
      const ex = await ctx.db.one("cash_receipts", { eq: { source_type: a.origem, source_id: a.id } });
      if (ex?.reversed_at) throw new ToolError("Recebimento já estornado.");
      if (ex) await ctx.db.update("cash_receipts", { eq: { id: ex.id } }, { reversed_at: at, reversal_reason: a.motivo });
      else await ctx.db.insert("cash_receipts", { source_type: a.origem, source_id: a.id, reversed_at: at, reversal_reason: a.motivo });
      touch(ctx, a.id);
      return { estornado: true, origem: a.origem, id: a.id };
    },
  }),
  tool({
    name: "abrir_caixa", write: true, scope: "financeiro:write",
    description: "Abre (ou corrige a abertura de) o caixa de um dia com o valor inicial em dinheiro.", input: z.object({ dia: isoDate, valor_abertura: reaisIn }).strict(),
    async run(a, ctx) {
      const r = await ctx.db.upsert("cash_days", { day: a.dia, opening_cents: cents(a.valor_abertura) }, "clinic_id,day");
      touch(ctx, r.id);
      return { dia: a.dia, abertura: reais(num(r.opening_cents)) };
    },
  }),
  tool({
    name: "fechar_caixa", write: true, scope: "financeiro:write",
    description: "Fecha o caixa de um dia informando o valor contado na gaveta (confira com o dono antes).", input: z.object({ dia: isoDate, valor_contado: reaisIn, observacoes: txt(300).optional() }).strict(),
    async run(a, ctx) {
      const r = await ctx.db.upsert("cash_days", { day: a.dia, counted_cents: cents(a.valor_contado), closed_at: ctx.now.toISOString(), notes: a.observacoes ?? null }, "clinic_id,day");
      touch(ctx, r.id);
      return { dia: a.dia, contado: reais(num(r.counted_cents)), fechado: true };
    },
  }),

  // ============ convênios e comissões ============
  tool({
    name: "salvar_convenio", write: true, scope: "financeiro:write",
    description: "Cadastra ou edita um convênio. Sem `id`, cria (recusa nome repetido); com `id`, altera os campos informados.",
    input: z.object({
      id: uuid.optional(), nome: txt(80).optional(), tipo: z.enum(["odonto", "saude_odonto", "autogestao"]).optional(), codigo_ans: txt(20).optional(), ativo: z.boolean().optional(),
      prazo_pagamento_dias: z.number().int().min(0).max(365).optional(), dia_fechamento: z.number().int().min(1).max(31).optional(), glosa_padrao_pct: z.number().min(0).max(100).optional(), contato: txt(200).optional(), observacoes: txt(1000).optional(),
    }).strict(),
    async run(a, ctx) {
      const row = { name: a.nome, type: a.tipo, ans_code: a.codigo_ans, active: a.ativo, payment_days: a.prazo_pagamento_dias, closing_day: a.dia_fechamento, default_gloss_percent: a.glosa_padrao_pct, contact: a.contato, notes: a.observacoes };
      const patch = Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined));
      if (a.nome) {
        const dup = (await ctx.db.rows("insurers", { limit: 500 })).find((x) => x.id !== a.id && plainText(String(x.name)) === plainText(a.nome!));
        if (dup) throw new ToolError("Já existe um convênio com esse nome.");
      }
      if (a.id) {
        const rows = await ctx.db.update("insurers", { eq: { id: a.id } }, patch);
        if (!rows.length) throw new ToolError("Convênio não encontrado.");
        touch(ctx, a.id);
        return { convenio: { id: a.id, nome: rows[0].name, ativo: rows[0].active } };
      }
      if (!a.nome || !a.tipo) throw new ToolError("Para criar, informe nome e tipo.");
      const [r] = await ctx.db.insert("insurers", { active: true, payment_days: 30, closing_day: 30, default_gloss_percent: 0, ...patch });
      touch(ctx, r.id);
      return { convenio: { id: r.id, nome: r.name, ativo: r.active } };
    },
  }),
  tool({
    name: "salvar_preco_convenio", write: true, scope: "financeiro:write",
    description: "Define o valor que um convênio paga por um procedimento (cria ou atualiza).",
    input: z.object({ convenio_id: uuid, procedimento: txt(120), procedimento_id: procId.optional(), valor: reaisIn }).strict(),
    async run(a, ctx) {
      await need(ctx, "insurers", a.convenio_id, "Convênio");
      const key = a.procedimento_id || plainText(a.procedimento);
      const r = await ctx.db.upsert("insurer_prices", { insurer_id: a.convenio_id, procedure_key: key, procedure_name: a.procedimento, price_cents: cents(a.valor) }, "insurer_id,procedure_key");
      touch(ctx, r.id, a.convenio_id);
      return { convenio_id: a.convenio_id, procedimento: a.procedimento, valor: reais(num(r.price_cents)) };
    },
  }),
  tool({
    name: "salvar_regra_comissao", write: true, scope: "financeiro:write",
    description: "Define o percentual de comissão de um profissional (regra padrão, ou exceção para um procedimento). Percentuais de 0 a 100 com até 2 casas.",
    input: z.object({ profissional_id: uuid, procedimento: z.string().trim().max(120).default(""), percentual: z.number().min(0).max(100), custo_lab_pct: z.number().min(0).max(100).default(0) }).strict(),
    async run(a, ctx) {
      await need(ctx, "professionals", a.profissional_id, "Profissional");
      const key = a.procedimento.trim();
      const same = (await ctx.db.rows("commission_rules", { eq: { professional_id: a.profissional_id }, limit: 500 })).find((r) => plainText(String(r.procedure_key)) === plainText(key));
      const values = { percent: a.percentual, lab_cost_percent: a.custo_lab_pct };
      const r = same ? (await ctx.db.update("commission_rules", { eq: { id: same.id } }, values))[0] : await ctx.db.upsert("commission_rules", { professional_id: a.profissional_id, procedure_key: key, ...values }, "clinic_id,professional_id,procedure_key");
      touch(ctx, r.id, a.profissional_id);
      return { regra: { profissional_id: a.profissional_id, procedimento: key || "(padrão)", percentual: num(r.percent), custo_lab_pct: num(r.lab_cost_percent) } };
    },
  }),

  // ============ funil de vendas ============
  tool({
    name: "criar_oportunidade", write: true, scope: "financeiro:write",
    description: "Cria uma oportunidade no funil de vendas (etapa 'Em aberto') para um paciente." + D_PACIENTE,
    input: z.object({ paciente_id: uuid, titulo: txt(120), valor: reaisIn.default(0), responsavel: txt(120).optional() }).strict(),
    async run(a, ctx) {
      await needPatient(ctx, a.paciente_id);
      const stage = await ctx.db.one("sales_stages", { eq: { kind: "open" } });
      if (!stage) throw new ToolError("Etapas do funil não encontradas.");
      const same = (await ctx.db.rows("opportunities", { eq: { patient_id: a.paciente_id, stage_id: stage.id, title: a.titulo }, limit: 1 }))[0];
      if (same) { touch(ctx, same.id); return { ja_existia: true, oportunidade: { id: same.id, titulo: same.title } }; }
      const [r] = await ctx.db.insert("opportunities", { patient_id: a.paciente_id, stage_id: stage.id, title: a.titulo, value_cents: cents(a.valor), responsible_name: a.responsavel ?? null });
      touch(ctx, r.id, a.paciente_id);
      return { ja_existia: false, oportunidade: { id: r.id, titulo: r.title, valor: reais(num(r.value_cents)), etapa_id: r.stage_id } };
    },
  }),
  tool({
    name: "mover_oportunidade", write: true, scope: "financeiro:write",
    description: "Move uma oportunidade para outra etapa do funil (ids em listar_vendas).", input: z.object({ oportunidade_id: uuid, etapa_id: uuid }).strict(),
    async run(a, ctx) {
      await need(ctx, "sales_stages", a.etapa_id, "Etapa");
      const rows = await ctx.db.update("opportunities", { eq: { id: a.oportunidade_id } }, { stage_id: a.etapa_id });
      if (!rows.length) throw new ToolError("Oportunidade não encontrada.");
      touch(ctx, a.oportunidade_id);
      return { oportunidade: { id: a.oportunidade_id, etapa_id: a.etapa_id, titulo: rows[0].title } };
    },
  }),
  tool({
    name: "comentar_oportunidade", write: true, scope: "financeiro:write",
    description: "Adiciona um comentário a uma oportunidade do funil.", input: z.object({ oportunidade_id: uuid, texto: txt(255) }).strict(),
    async run(a, ctx) {
      await need(ctx, "opportunities", a.oportunidade_id, "Oportunidade");
      const [r] = await ctx.db.insert("opportunity_events", { opportunity_id: a.oportunidade_id, kind: "comment", body: a.texto });
      touch(ctx, r.id, a.oportunidade_id);
      return { comentario_id: r.id };
    },
  }),
  tool({
    name: "definir_meta_vendas", write: true, scope: "financeiro:write",
    description: "Define a meta de vendas de um mês (AAAA-MM) em reais. Valor 0 REMOVE a meta e exige confirmar=true depois do sim claro do dono.", input: z.object({ mes: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use AAAA-MM."), valor: reaisIn, confirmar }).strict(),
    async run(a, ctx) {
      const month = `${a.mes}-01`;
      if (a.valor === 0 && a.confirmar !== true) throw new ToolError("Remover a meta exige confirmação: pergunte ao dono e repita com confirmar=true. Nada foi alterado.");
      if (a.valor === 0) { await ctx.db.remove("sales_goals", { eq: { month } }); return { mes: a.mes, meta: null }; }
      await ctx.db.upsert("sales_goals", { month, goal_cents: cents(a.valor), updated_at: ctx.now.toISOString() }, "clinic_id,month");
      return { mes: a.mes, meta: a.valor };
    },
  }),
];
