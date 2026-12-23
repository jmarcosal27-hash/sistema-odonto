// Regras de acesso por papel (clinic_members.role). Sem imports de execução: o middleware, o menu e os testes usam o mesmo arquivo.
// O servidor (RLS do Supabase) continua sendo a barreira real dos dados; aqui só se evita mostrar tela que o papel não pode usar.

export type Role = "owner" | "dentist" | "receptionist" | "finance";

export const ROLE_LABEL: Record<Role, string> = { owner: "Dono", dentist: "Dentista", receptionist: "Recepção", finance: "Financeiro" };

export const FINANCE_PATHS = ["/vendas", "/caixa", "/financeiro", "/convenios", "/indicadores"];
const CLINICAL_PATHS = ["/plano", "/protese", "/estoque", "/hof"];
const SETTINGS_PATHS = ["/ajustes"];

/** Rotas que exigem checagem de papel (o middleware só consulta o banco para elas). */
export const GUARDED_PATHS = [...FINANCE_PATHS, ...CLINICAL_PATHS, ...SETTINGS_PATHS];

const under = (path: string, base: string) => path === base || path.startsWith(base + "/");

/**
 * dono: tudo. Dentista: sem Financeiro. Recepção: sem Financeiro, Clínico avançado e Ajustes.
 * Financeiro: Financeiro, Ajustes pessoais e telas de recepção; sem plano e prótese.
 * Assinatura (/ajustes/conta) é só do dono.
 */
export function canAccess(role: Role | undefined | null, path: string): boolean {
  if (!role || role === "owner") return true; // sem papel conhecido (modo demonstração): sem bloqueio
  if (under(path, "/ajustes/conta")) return false;
  if (FINANCE_PATHS.some((p) => under(path, p))) return role === "finance";
  if (CLINICAL_PATHS.some((p) => under(path, p))) return role === "dentist";
  if (SETTINGS_PATHS.some((p) => under(path, p))) return role !== "receptionist";
  return true;
}

/** Modo nuvem: sem papel (erro na consulta ou sem vínculo ativo) NÃO libera rota protegida. */
export const canAccessStrict = (role: Role | undefined | null, path: string): boolean => !!role && canAccess(role, path);

export const isGuarded = (path: string) => GUARDED_PATHS.some((p) => under(path, p));

/** Primeira tela útil do papel, para redirecionar quem caiu em página sem acesso. */
export const homeFor = (role: Role | undefined | null) => (role === "finance" ? "/financeiro" : "/agenda");
