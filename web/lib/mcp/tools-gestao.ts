import { z } from "zod";
import { plainText } from "../patient-match.ts";
import { validateWorkingHours } from "../availability.ts";
import { hasScope } from "./scopes.ts";
import { ToolError, tool, type Tool, type ToolCtx, confirmar, D_DESTRUTIVA, D_RESPOSTA, uuid, txt, cents, reais, touch, str, num, procId } from "./kit.ts";

// Gestão: catálogo e preços (catalogo:write), ajustes da clínica (config:write) e equipe (equipe:write).
// LIMITES FIXOS, mesmo com acesso total: o MCP nunca lê nem altera tokens MCP, cobrança/assinatura, e-mail e senha de login,
// nem cria ou promove dono. Convites só para papéis não-dono; a linha do dono é intocável (ver db.ts).

const SPECIALTIES = ["geral", "dentistica", "endo", "perio", "cirurgia", "protese", "implante", "orto", "odontoped", "radio", "dtm", "estomato", "harmonizacao"] as const;
const ROLES = ["dentist", "receptionist", "finance"] as const;
const ROLE_LABEL: Record<string, string> = { owner: "Dono", dentist: "Dentista", receptionist: "Recepção", finance: "Financeiro" };

async function knownProcedure(ctx: ToolCtx, id: string) {
  if (id.startsWith("custom-")) { if (!(await ctx.db.one("custom_procedures", { eq: { id } }))) throw new ToolError("Procedimento não encontrado."); return; }
  if (!(await ctx.store.procedures(ctx.clinicId, { limit: 10_000 })).some((p) => p.id === id)) throw new ToolError("Procedimento não encontrado. Use listar_procedimentos para obter o id.");
}
async function currentSetting(ctx: ToolCtx, id: string) {
  const s = await ctx.db.one("procedure_settings", { eq: { procedure_id: id } });
  return { price: (s?.price_cents ?? null) as number | null, recall: (s?.recall_months ?? null) as number | null };
}
const maskEmail = (e: string | null) => (e ? e.replace(/^(.).*(@.*)$/, "$1***$2") : null);

export const GESTAO_TOOLS: Tool[] = [
  // ============ catálogo e preços ============
  tool({
    name: "criar_procedimento", write: true, scope: "catalogo:write",
    description: `Cadastra um procedimento personalizado na tabela da clínica. Especialidades: ${SPECIALTIES.join(", ")}. Antes, confira com listar_procedimentos se já existe um parecido (nome repetido na mesma especialidade devolve o existente). Depois defina o preço com definir_preco_procedimento.` + D_RESPOSTA,
    input: z.object({ nome: txt(120).refine((s) => s.length >= 2, "Nome muito curto."), especialidade: z.enum(SPECIALTIES) }).strict(),
    async run(a, ctx) {
      const same = (await ctx.db.rows("custom_procedures", { eq: { specialty_id: a.especialidade }, limit: 1000 })).find((p) => plainText(String(p.name)) === plainText(a.nome));
      if (same) { touch(ctx, same.id); return { ja_existia: true, procedimento: { id: same.id, nome: same.name, especialidade: a.especialidade } }; }
      const [r] = await ctx.db.insert("custom_procedures", { name: a.nome, specialty_id: a.especialidade });
      touch(ctx, r.id);
      return { ja_existia: false, procedimento: { id: r.id, nome: r.name, especialidade: a.especialidade } };
    },
  }),
  tool({
    name: "definir_preco_procedimento", write: true, scope: "catalogo:write",
    description: "Define (ou, com preco=null, remove) o preço de um procedimento da tabela da clínica, em reais. Use listar_procedimentos para obter o id. Informe ao dono o preço antigo e o novo." + D_RESPOSTA,
    input: z.object({ procedimento_id: procId, preco: z.number().min(0).max(1_000_000).nullable() }).strict(),
    async run(a, ctx) {
      await knownProcedure(ctx, a.procedimento_id);
      const cur = await currentSetting(ctx, a.procedimento_id);
      const r = await ctx.db.upsert("procedure_settings", { procedure_id: a.procedimento_id, price_cents: a.preco === null ? null : cents(a.preco), recall_months: cur.recall }, "clinic_id,procedure_id");
      touch(ctx, a.procedimento_id);
      return { procedimento_id: a.procedimento_id, preco_anterior: cur.price === null ? null : reais(cur.price), preco: r.price_cents == null ? null : reais(num(r.price_cents)) };
    },
  }),
  tool({
    name: "definir_retorno_procedimento", write: true, scope: "catalogo:write",
    description: "Define (ou, com meses=null, remove) em quantos meses o paciente deve retornar após um procedimento (lembrete de retorno), de 1 a 60.",
    input: z.object({ procedimento_id: procId, meses: z.number().int().min(1).max(60).nullable() }).strict(),
    async run(a, ctx) {
      await knownProcedure(ctx, a.procedimento_id);
      const cur = await currentSetting(ctx, a.procedimento_id);
      const r = await ctx.db.upsert("procedure_settings", { procedure_id: a.procedimento_id, recall_months: a.meses, price_cents: cur.price }, "clinic_id,procedure_id");
      touch(ctx, a.procedimento_id);
      return { procedimento_id: a.procedimento_id, meses: r.recall_months ?? null };
    },
  }),
  tool({
    name: "reajustar_precos", write: true, destructive: true, scope: "catalogo:write",
    description: "Reajusta TODOS os preços da tabela da clínica por um percentual (ex.: 10 sobe 10%, -5 reduz 5%; de -99 a 1000). Altera muitos preços de uma vez e não há desfazer automático (para desfazer, aplique o percentual inverso, sujeito a arredondamento). Informe o dono de quantos preços serão afetados." + D_DESTRUTIVA,
    input: z.object({ percentual: z.number().gt(-100).max(1000), confirmar }).strict(),
    async run(a, ctx) {
      const rows = (await ctx.db.rows("procedure_settings", { notNull: ["price_cents"], order: [["procedure_id", true]], limit: 5000 }));
      if (!rows.length) throw new ToolError("Não há preços cadastrados para reajustar.");
      const upd = rows.map((r) => ({ procedure_id: r.procedure_id, price_cents: Math.round(num(r.price_cents) * (1 + a.percentual / 100)), recall_months: r.recall_months ?? null }));
      await ctx.db.upsertMany("procedure_settings", upd, "clinic_id,procedure_id");
      touch(ctx, ...upd.map((u) => u.procedure_id));
      return { reajustados: upd.length, percentual: a.percentual };
    },
  }),

  // ============ ajustes da clínica ============
  tool({
    name: "ver_configuracoes", scope: "config:write",
    description: "Mostra os ajustes da clínica: nome, contato, cor dos documentos, modo de trabalho, especialidades ativas e as mensagens padrão (confirmação e retorno).",
    input: z.object({}).strict(),
    async run(_a, ctx) {
      const [c, t] = await Promise.all([ctx.db.clinicRow(), ctx.db.rows("message_templates", { limit: 5 })]);
      return { clinica: { nome: c?.name, contato: c?.contact ?? null, cor_documentos: c?.pdf_color ?? null, modo_trabalho: c?.work_mode, fuso: c?.timezone, especialidades_ativas: c?.active_specialty_ids }, mensagens: t.map((m) => ({ tipo: m.kind, texto: m.body })) };
    },
  }),
  tool({
    name: "atualizar_clinica", write: true, scope: "config:write",
    description: "Altera ajustes da clínica: nome, contato (telefone/endereço mostrado nos documentos), cor dos documentos (#RRGGBB), modo de trabalho (solo, in_clinic, owns_clinic) e especialidades ativas. O fuso horário, o plano/cobrança e o acesso de login NÃO podem ser mudados por aqui. A clínica não tem campo de horário de funcionamento: para fechar horários use criar_bloqueio." + D_RESPOSTA,
    input: z.object({
      nome: txt(120).optional(), contato: txt(300).optional(), cor_documentos: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Use #RRGGBB.").optional(),
      modo_trabalho: z.enum(["solo", "in_clinic", "owns_clinic"]).optional(), especialidades_ativas: z.array(z.enum(SPECIALTIES)).min(1).max(SPECIALTIES.length).optional(),
    }).strict(),
    async run(a, ctx) {
      const patch = Object.fromEntries(Object.entries({ name: a.nome, contact: a.contato, pdf_color: a.cor_documentos, work_mode: a.modo_trabalho, active_specialty_ids: a.especialidades_ativas }).filter(([, v]) => v !== undefined));
      if (!Object.keys(patch).length) throw new ToolError("Informe ao menos um ajuste.");
      await ctx.db.updateClinic(patch);
      const c = await ctx.db.clinicRow();
      touch(ctx, ctx.clinicId);
      return { clinica: { nome: c?.name, contato: c?.contact ?? null, cor_documentos: c?.pdf_color ?? null, modo_trabalho: c?.work_mode, especialidades_ativas: c?.active_specialty_ids }, campos_alterados: Object.keys(patch) };
    },
  }),
  tool({
    name: "atualizar_mensagem", write: true, scope: "config:write",
    description: "Altera a mensagem padrão enviada aos pacientes: `confirmation` (confirmação de consulta) ou `recall` (convite de retorno). Use {nome}, {data} e {hora} como marcadores. Entre 5 e 1000 caracteres.",
    input: z.object({ tipo: z.enum(["confirmation", "recall"]), texto: z.string().trim().min(5).max(1000) }).strict(),
    async run(a, ctx) {
      const r = await ctx.db.upsert("message_templates", { kind: a.tipo, body: a.texto }, "clinic_id,kind");
      return { tipo: r.kind, texto: r.body };
    },
  }),

  // ============ equipe ============
  tool({
    name: "listar_equipe", scope: "equipe:write",
    description: "Lista os membros da equipe (papel, situação, nome profissional e CRO). O e-mail de login aparece mascarado. O dono aparece, mas não pode ser alterado por aqui.",
    input: z.object({}).strict(),
    async run(_a, ctx) {
      const rows = await ctx.db.rows("clinic_members", { order: [["created_at", true]], limit: 100 });
      const full = hasScope(ctx.scopes, "sensivel:read");
      return { membros: rows.map((m) => ({ id: m.id, papel: m.role, papel_texto: ROLE_LABEL[String(m.role)] ?? m.role, situacao: m.status, nome_profissional: m.professional_name ?? null, cro: m.cro ?? null, convite_para: m.user_id ? null : full ? str(m.invited_email) : maskEmail(str(m.invited_email)) })) };
    },
  }),
  tool({
    name: "salvar_profissional", write: true, scope: "equipe:write",
    description: "Cadastra (sem id) ou edita (com id) um profissional da agenda (dentista ou cadeira), com nome e cor (#RRGGBB). Nome repetido é recusado. Não cria usuário nem login." + D_RESPOSTA,
    input: z.object({ id: uuid.optional(), nome: txt(80).optional(), cor: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Use #RRGGBB.").optional(), ativo: z.boolean().optional(),
      expediente: z.record(z.string(), z.array(z.object({ start: z.string(), end: z.string() }).strict())).nullable().optional().describe("Expediente semanal: chaves 0 (domingo) a 6 (sábado), cada uma com períodos {start,end} em HH:mm. Lista vazia = dia fechado; dia sem chave = não configurado; null apaga o expediente.") }).strict(),
    async run(a, ctx) {
      if (a.nome) {
        const dup = (await ctx.db.rows("professionals", { limit: 500 })).find((p) => p.id !== a.id && plainText(String(p.name)) === plainText(a.nome!));
        if (dup) throw new ToolError(`Já existe um profissional com esse nome (id ${dup.id}).`);
      }
      if (a.id) {
        if (a.expediente) { const bad = validateWorkingHours(a.expediente); if (bad) throw new ToolError(bad); }
        const patch = Object.fromEntries(Object.entries({ name: a.nome, color: a.cor, active: a.ativo, working_hours: a.expediente }).filter(([, v]) => v !== undefined));
        if (!Object.keys(patch).length) throw new ToolError("Informe o que alterar.");
        const rows = await ctx.db.update("professionals", { eq: { id: a.id } }, patch);
        if (!rows.length) throw new ToolError("Profissional não encontrado.");
        touch(ctx, a.id);
        return { profissional: { id: a.id, nome: rows[0].name, cor: rows[0].color, ativo: rows[0].active, expediente: rows[0].working_hours ?? null } };
      }
      if (!a.nome) throw new ToolError("Informe o nome do profissional.");
      if (a.expediente) { const bad = validateWorkingHours(a.expediente); if (bad) throw new ToolError(bad); }
      const [r] = await ctx.db.insert("professionals", { name: a.nome, color: a.cor ?? "#2563eb", active: a.ativo ?? true, ...(a.expediente ? { working_hours: a.expediente } : {}) });
      touch(ctx, r.id);
      return { profissional: { id: r.id, nome: r.name, cor: r.color, ativo: r.active, expediente: r.working_hours ?? null } };
    },
  }),
  tool({
    name: "remover_profissional", write: true, destructive: true, scope: "equipe:write",
    description: "Exclui um profissional da agenda. Os agendamentos dele NÃO são apagados (ficam sem profissional), mas os bloqueios de horário dele saem junto. Prefira desativar com salvar_profissional (ativo=false)." + D_DESTRUTIVA,
    input: z.object({ id: uuid, confirmar }).strict(),
    async run(a, ctx) {
      const rows = await ctx.db.remove("professionals", { eq: { id: a.id } });
      if (!rows.length) throw new ToolError("Profissional não encontrado.");
      touch(ctx, a.id);
      return { removido: true, nome: rows[0].name };
    },
  }),
  tool({
    name: "convidar_membro", write: true, destructive: true, scope: "equipe:write",
    description: "Convida uma pessoa para a equipe com o papel dentist (dentista), receptionist (recepção) ou finance (financeiro). Quem se cadastrar com esse e-mail passa a ver os dados da clínica conforme o papel: confirme com o dono o e-mail e o papel. NÃO existe convite de dono." + D_DESTRUTIVA,
    input: z.object({ email: z.string().trim().email().max(120), papel: z.enum(ROLES), nome_profissional: txt(120).optional(), confirmar }).strict(),
    async run(a, ctx) {
      const email = a.email.toLowerCase();
      const same = (await ctx.db.rows("clinic_members", { limit: 200 })).find((m) => str(m.invited_email)?.toLowerCase() === email && m.status !== "disabled");
      if (same) { touch(ctx, same.id); return { ja_existia: true, membro: { id: same.id, papel: same.role, situacao: same.status } }; }
      const [r] = await ctx.db.insert("clinic_members", { invited_email: email, role: a.papel, professional_name: a.nome_profissional ?? null });
      touch(ctx, r.id);
      return { ja_existia: false, membro: { id: r.id, papel: r.role, situacao: r.status } };
    },
  }),
  tool({
    name: "alterar_papel_membro", write: true, destructive: true, scope: "equipe:write",
    description: "Muda o papel de um membro da equipe entre dentist, receptionist e finance. Não altera o dono nem promove ninguém a dono. Muda o que a pessoa enxerga: confirme com o dono." + D_DESTRUTIVA,
    input: z.object({ id: uuid, papel: z.enum(ROLES), confirmar }).strict(),
    async run(a, ctx) {
      const rows = await ctx.db.update("clinic_members", { eq: { id: a.id } }, { role: a.papel });
      if (!rows.length) throw new ToolError("Membro não encontrado (o dono não pode ser alterado por aqui).");
      touch(ctx, a.id);
      return { membro: { id: a.id, papel: rows[0].role, situacao: rows[0].status } };
    },
  }),
  tool({
    name: "desativar_membro", write: true, destructive: true, scope: "equipe:write",
    description: "Remove o acesso de um membro da equipe (situação 'disabled'): ele deixa de entrar na clínica, mas o histórico dele fica. O dono não pode ser desativado." + D_DESTRUTIVA,
    input: z.object({ id: uuid, confirmar }).strict(),
    async run(a, ctx) {
      const rows = await ctx.db.update("clinic_members", { eq: { id: a.id } }, { status: "disabled" });
      if (!rows.length) throw new ToolError("Membro não encontrado (o dono não pode ser desativado).");
      touch(ctx, a.id);
      return { membro: { id: a.id, papel: rows[0].role, situacao: rows[0].status } };
    },
  }),
];
