// Escopos do token MCP.
// Leitura: "sensivel:read" é um modificador (CPF, telefone completo, e-mail, endereço e observações livres) e
// "clinico:read" libera o que liga uma pessoa identificável a tratamento (procedimentos por paciente).
// Escrita: um escopo por área. O token age com o papel de DONO da clínica dentro das áreas liberadas.
// Um escopo ":write" inclui a leitura da própria área (a LLM precisa enxergar para alterar) e a busca de pacientes
// (pacientes:read), mas NUNCA os dados sensíveis (sensivel:read continua separado).

export const READ_SCOPES = ["agenda:read", "pacientes:read", "financeiro:read", "procedimentos:read", "clinico:read", "sensivel:read"] as const;
export const WRITE_SCOPES = ["agenda:write", "pacientes:write", "clinico:write", "financeiro:write", "catalogo:write", "config:write", "equipe:write"] as const;
export const SCOPES = [...READ_SCOPES, ...WRITE_SCOPES] as const;
export type Scope = (typeof SCOPES)[number];

export const DEFAULT_SCOPES: Scope[] = ["agenda:read", "pacientes:read", "procedimentos:read"];

/** Escopos de escrita que também concedem uma leitura. */
const IMPLIED_BY: Partial<Record<Scope, Scope[]>> = {
  "agenda:read": ["agenda:write"],
  "financeiro:read": ["financeiro:write"],
  "procedimentos:read": ["catalogo:write"],
  "clinico:read": ["clinico:write"],
  "pacientes:read": ["pacientes:write", "agenda:write", "clinico:write", "financeiro:write"],
};

export const SCOPE_LABELS: Record<Scope, { title: string; hint: string }> = {
  "agenda:read": { title: "Agenda (ver)", hint: "Consultas, horários, status e profissionais." },
  "pacientes:read": { title: "Pacientes (ver)", hint: "Busca e resumo (nome, idade, último atendimento). Sem CPF, telefone completo, e-mail, endereço ou procedimentos." },
  "financeiro:read": { title: "Financeiro (ver)", hint: "Resumo de recebimentos, a receber e despesas; saldo em aberto do paciente." },
  "procedimentos:read": { title: "Procedimentos (ver)", hint: "Catálogo e preços da clínica." },
  "clinico:read": { title: "Histórico clínico (ver)", hint: "Procedimentos de cada paciente, prontuário, odontograma, anamnese e documentos. Só ative se for imprescindível." },
  "sensivel:read": { title: "Dados sensíveis (ver)", hint: "CPF, telefone completo, e-mail, endereço, observações e títulos livres de compromissos. Só ative se for imprescindível." },
  "agenda:write": { title: "Agenda (alterar)", hint: "Marcar, remarcar, confirmar, cancelar e excluir consultas; bloqueios de horário; lista de espera." },
  "pacientes:write": { title: "Pacientes (alterar)", hint: "Cadastrar, editar e arquivar pacientes." },
  "clinico:write": { title: "Clínico (alterar)", hint: "Prontuário, odontograma, anamnese, receitas, atestados, documentos e trabalhos de prótese." },
  "financeiro:write": { title: "Financeiro (alterar)", hint: "Atendimentos, pagamentos, despesas, orçamentos, caixa, convênios, comissões e funil de vendas." },
  "catalogo:write": { title: "Procedimentos e preços (alterar)", hint: "Cadastrar procedimentos, mudar preços e reajustar a tabela." },
  "config:write": { title: "Ajustes da clínica (alterar)", hint: "Nome, contato, cor dos documentos, especialidades e mensagens padrão." },
  "equipe:write": { title: "Equipe (alterar)", hint: "Profissionais da agenda, convites e papéis da equipe (nunca o dono)." },
};

export const isScope = (s: string): s is Scope => (SCOPES as readonly string[]).includes(s);
export const isWriteScope = (s: string) => (WRITE_SCOPES as readonly string[]).includes(s);
export const hasScope = (scopes: readonly string[], s: Scope) => scopes.includes(s) || (IMPLIED_BY[s] ?? []).some((w) => scopes.includes(w));
/** Libera a ferramenta se o token tem QUALQUER um dos escopos listados. */
export const hasAnyScope = (scopes: readonly string[], need: Scope | readonly Scope[]) => (Array.isArray(need) ? need : [need as Scope]).some((s) => hasScope(scopes, s));
