import { z } from "zod";
import { findDuplicates, digitsOf } from "../patient-match.ts";
import { isValidCpf } from "../format.ts";
import type { Row } from "./store.ts";
import { ToolError, tool, type Tool, type ToolCtx, confirmar, D_PACIENTE, D_DESTRUTIVA, D_RESPOSTA, isoDate, uuid, txt, needPatient, touch, patientEvent, formatCpf, esc, clean } from "./kit.ts";

// Pacientes: cadastro, edição e arquivamento. CPF duplicado bloqueia; nome/telefone parecidos avisam
// (lib/patient-match.ts, igual ao cadastro da tela). Não há exclusão definitiva: arquivar preserva o histórico.

const address = z.object({ cep: txt(9).optional(), rua: txt(120).optional(), numero: txt(15).optional(), complemento: txt(60).optional(), bairro: txt(80).optional(), cidade: txt(80).optional(), uf: txt(2).optional() }).strict();
const guardian = z.object({ nome: txt(120), telefone: txt(30).optional(), parentesco: txt(40).optional() }).strict();

const fields = {
  nome: txt(160), nascimento: isoDate, sexo: z.enum(["female", "male", "other"]), cpf: txt(14), telefone: txt(30), email: z.string().trim().email().max(120),
  endereco: address, responsavel: guardian, origem: txt(80), observacoes: z.string().trim().max(2000), retorno_ativo: z.boolean(),
};

const toRow = (a: Partial<{ [K in keyof typeof fields]: z.infer<(typeof fields)[K]> }>): Row => clean({
  full_name: a.nome, birth_date: a.nascimento, sex: a.sexo, phone: a.telefone, email: a.email, referral_source: a.origem, notes: a.observacoes, recall_enabled: a.retorno_ativo,
  address: a.endereco ? { cep: a.endereco.cep, street: a.endereco.rua, number: a.endereco.numero, complement: a.endereco.complemento, neighborhood: a.endereco.bairro, city: a.endereco.cidade, uf: a.endereco.uf?.toUpperCase() } : undefined,
  guardian: a.responsavel ? { name: a.responsavel.nome, phone: a.responsavel.telefone, relationship: a.responsavel.parentesco } : undefined,
});

function cpfOf(raw: string) {
  const d = digitsOf(raw);
  if (!isValidCpf(d)) throw new ToolError("CPF inválido. Confira os 11 dígitos com o dono.");
  return formatCpf(d);
}

/** Pacientes que podem ser a mesma pessoa (mesmo CPF, ou nome parecido), usando as regras do app. */
async function duplicates(ctx: ToolCtx, c: { id?: string; fullName: string; phone?: string; cpf?: string }) {
  const first = c.fullName.trim().split(/\s+/)[0] ?? "";
  const byName = first.length >= 2 ? await ctx.db.rows("patients", { ilike: { full_name: `%${esc(first)}%` }, limit: 300 }) : [];
  const byCpf = c.cpf ? await ctx.db.rows("patients", { eq: { cpf: c.cpf }, limit: 5 }) : [];
  const all = [...new Map([...byName, ...byCpf].map((r) => [r.id, r])).values()];
  return findDuplicates(all.map((r) => ({ id: String(r.id), fullName: String(r.full_name), phone: r.phone ? String(r.phone) : undefined, cpf: r.cpf ? String(r.cpf) : undefined, archived: !!r.archived_at })), c);
}

const out = (r: Row) => ({ id: r.id, nome: r.full_name, arquivado: !!r.archived_at, retorno_ativo: r.recall_enabled, criado_em: String(r.created_at ?? "").slice(0, 10) || undefined });

export const PACIENTES_TOOLS: Tool[] = [
  tool({
    name: "criar_paciente", write: true, scope: "pacientes:write",
    description: "Cadastra um novo paciente. Antes, use buscar_paciente: se já existir alguém com o mesmo nome, NÃO crie outro. CPF repetido é recusado; nome parecido ou telefone igual gera aviso (confirme com o dono e, se for outra pessoa, repita com ignorar_duplicidade=true). CPF aceita só números ou com pontuação." + D_RESPOSTA,
    input: z.object({
      nome: fields.nome, nascimento: fields.nascimento.optional(), sexo: fields.sexo.optional(), cpf: fields.cpf.optional(), telefone: fields.telefone.optional(), email: fields.email.optional(),
      endereco: fields.endereco.optional(), responsavel: fields.responsavel.optional(), origem: fields.origem.optional(), observacoes: fields.observacoes.optional(), retorno_ativo: fields.retorno_ativo.default(true),
      ignorar_duplicidade: z.boolean().default(false),
    }).strict(),
    async run(a, ctx) {
      const cpf = a.cpf ? cpfOf(a.cpf) : undefined;
      const dups = await duplicates(ctx, { fullName: a.nome, phone: a.telefone, cpf });
      const cpfDup = dups.find((d) => d.reason === "cpf");
      if (cpfDup) throw new ToolError(`Já existe um paciente com esse CPF (id ${(cpfDup.patient as { id: string }).id}). Não foi criado outro.`);
      if (dups.length && !a.ignorar_duplicidade) {
        throw new ToolError(`Possível duplicidade: ${dups.slice(0, 3).map((d) => `${d.patient.fullName} (id ${(d.patient as { id: string }).id}, ${d.text})`).join("; ")}. Se for a mesma pessoa, use esse id; se for outra, repita com ignorar_duplicidade=true.`);
      }
      const [row] = await ctx.db.insert("patients", { ...toRow(a), ...(cpf ? { cpf } : {}) });
      touch(ctx, row.id);
      await patientEvent(ctx, String(row.id), "created", "Cadastro criado");
      return { paciente: out(row) };
    },
  }),
  tool({
    name: "editar_paciente", write: true, scope: "pacientes:write",
    description: "Altera dados de um paciente (só os campos informados). Para limpar um campo, não use esta ferramenta: peça ao dono para fazer na tela." + D_PACIENTE + D_RESPOSTA,
    input: z.object({
      id: uuid, nome: fields.nome.optional(), nascimento: fields.nascimento.optional(), sexo: fields.sexo.optional(), cpf: fields.cpf.optional(), telefone: fields.telefone.optional(),
      email: fields.email.optional(), endereco: fields.endereco.optional(), responsavel: fields.responsavel.optional(), origem: fields.origem.optional(), observacoes: fields.observacoes.optional(), retorno_ativo: fields.retorno_ativo.optional(),
    }).strict(),
    async run({ id, ...a }, ctx) {
      await needPatient(ctx, id);
      const cpf = a.cpf ? cpfOf(a.cpf) : undefined;
      if (cpf) {
        const other = (await ctx.db.rows("patients", { eq: { cpf }, limit: 2 })).find((r) => r.id !== id);
        if (other) throw new ToolError("Já existe outro paciente com esse CPF.");
      }
      const patch = { ...toRow(a), ...(cpf ? { cpf } : {}) };
      if (!Object.keys(patch).length) throw new ToolError("Informe ao menos um campo para alterar.");
      const [row] = await ctx.db.update("patients", { eq: { id } }, patch);
      touch(ctx, id);
      return { paciente: out(row), campos_alterados: Object.keys(patch) };
    },
  }),
  tool({
    name: "arquivar_paciente", write: true, destructive: true, scope: "pacientes:write",
    description: "Arquivar um paciente: ele some das buscas e listas, mas o histórico fica guardado e dá para reativar. Não existe exclusão definitiva pelo MCP." + D_PACIENTE + D_DESTRUTIVA,
    input: z.object({ id: uuid, confirmar }).strict(),
    async run(a, ctx) {
      await needPatient(ctx, a.id);
      const [row] = await ctx.db.update("patients", { eq: { id: a.id } }, { archived_at: ctx.now.toISOString() });
      touch(ctx, a.id);
      return { paciente: out(row) };
    },
  }),
  tool({
    name: "reativar_paciente", write: true, scope: "pacientes:write",
    description: "Reativa um paciente arquivado (ele volta às buscas). Para achar o id, o dono precisa informar o nome e o cadastro arquivado ser localizado com listar_pacientes_arquivados.",
    input: z.object({ id: uuid }).strict(),
    async run(a, ctx) {
      await needPatient(ctx, a.id, { allowArchived: true });
      const [row] = await ctx.db.update("patients", { eq: { id: a.id } }, { archived_at: null });
      touch(ctx, a.id);
      return { paciente: out(row) };
    },
  }),
  tool({
    name: "listar_pacientes_arquivados", scope: ["pacientes:write", "pacientes:read"],
    description: "Busca pacientes ARQUIVADOS pelo nome (mínimo 2 letras), para reativar_paciente.",
    input: z.object({ nome: txt(80).refine((s) => s.length >= 2, "Mínimo 2 letras.") }).strict(),
    async run(a, ctx) {
      const rows = await ctx.db.rows("patients", { notNull: ["archived_at"], ilike: { full_name: `%${esc(a.nome)}%` }, order: [["full_name", true]], limit: 25 });
      return { total: rows.length, pacientes: rows.map(out) };
    },
  }),
];
