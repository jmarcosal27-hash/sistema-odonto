// Cor manual e sessão de tratamento do agendamento. Puro, sem imports: usado por agenda.ts, pela tela e pelas duas camadas de dados.

export interface AppointmentSession { number: number; total: number; /** Item do plano de tratamento a que a sessão pertence. */ planItemId?: string }

export const MAX_SESSIONS = 60;

/** Cores manuais com nome (o nome é o texto alternativo do seletor; cor sozinha nunca é a única informação). */
export const MANUAL_COLORS: { hex: string; name: string }[] = [
  { hex: "#dbeafe", name: "Azul" }, { hex: "#dcfce7", name: "Verde" }, { hex: "#fef3c7", name: "Amarelo" }, { hex: "#fce7f3", name: "Rosa" },
  { hex: "#ede9fe", name: "Lilás" }, { hex: "#ffedd5", name: "Laranja" }, { hex: "#cffafe", name: "Turquesa" }, { hex: "#e5e7eb", name: "Cinza" },
];

/** Só as cores da lista valem (garante contraste do texto escuro nos dois temas e evita CSS arbitrário vindo de fora). */
export function checkColor(color: string | undefined | null): string | undefined {
  if (color === undefined || color === null || color === "") return undefined;
  const hit = MANUAL_COLORS.find((c) => c.hex.toLowerCase() === String(color).toLowerCase());
  if (!hit) throw new Error("Cor inválida. Escolha uma das cores da lista.");
  return hit.hex;
}

/** Sessão válida: inteiros, 1 ≤ número ≤ total ≤ 60. Sem sessão devolve undefined. */
export function checkSession(s: AppointmentSession | undefined | null): AppointmentSession | undefined {
  if (!s) return undefined;
  if (!Number.isInteger(s.number) || !Number.isInteger(s.total) || s.number < 1 || s.total < 1) throw new Error("Sessão inválida: use números inteiros a partir de 1.");
  if (s.total > MAX_SESSIONS) throw new Error(`No máximo ${MAX_SESSIONS} sessões por tratamento.`);
  if (s.number > s.total) throw new Error(`A sessão ${s.number} é maior que o total de ${s.total}.`);
  return { number: s.number, total: s.total, ...(s.planItemId ? { planItemId: s.planItemId } : {}) };
}

/** "Sessão 2 de 4" ou undefined. */
export const sessionLabel = (s?: AppointmentSession) => (s ? `Sessão ${s.number} de ${s.total}` : undefined);
