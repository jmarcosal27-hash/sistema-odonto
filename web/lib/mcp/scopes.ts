// Escopos do token MCP. Tudo é SOMENTE LEITURA nesta versão.
// "sensivel:read" é um modificador: libera CPF, telefone completo, e-mail, endereço e observações livres.
// "clinico:read" libera o que liga uma pessoa identificável a tratamento: procedimentos por paciente (agenda e histórico).
// Anamnese e prontuário (notas clínicas) não têm escopo nem ferramenta (próxima etapa, com consentimento explícito).

export const SCOPES = ["agenda:read", "pacientes:read", "financeiro:read", "procedimentos:read", "clinico:read", "sensivel:read"] as const;
export type Scope = (typeof SCOPES)[number];

export const DEFAULT_SCOPES: Scope[] = ["agenda:read", "pacientes:read", "procedimentos:read"];

export const SCOPE_LABELS: Record<Scope, { title: string; hint: string }> = {
  "agenda:read": { title: "Agenda", hint: "Consultas, horários, status e profissionais." },
  "pacientes:read": { title: "Pacientes", hint: "Busca e resumo (nome, idade, último atendimento). Sem CPF, telefone completo, e-mail, endereço ou procedimentos." },
  "financeiro:read": { title: "Financeiro", hint: "Resumo de recebimentos, a receber e despesas; saldo em aberto do paciente." },
  "procedimentos:read": { title: "Procedimentos", hint: "Catálogo e preços da clínica." },
  "clinico:read": { title: "Histórico clínico", hint: "Procedimentos de cada paciente (na agenda e no histórico de atendimentos). Só ative se for imprescindível." },
  "sensivel:read": { title: "Dados sensíveis", hint: "CPF, telefone completo, e-mail, endereço, observações e títulos livres de compromissos. Só ative se for imprescindível." },
};

export const isScope = (s: string): s is Scope => (SCOPES as readonly string[]).includes(s);
export const hasScope = (scopes: readonly string[], s: Scope) => scopes.includes(s);
