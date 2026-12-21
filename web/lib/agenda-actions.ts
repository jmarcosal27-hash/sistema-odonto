// Ações rápidas da agenda: quais aparecem e quais ficam desativadas. Puro (sem React, sem imports de execução).
// Quem chama resolve o acesso por rota com `canAccess` (lib/roles.ts) e passa o resultado aqui.

export type QuickActionId = "appointment" | "block" | "reminder" | "event" | "treatment" | "sale" | "waitlist";

export interface QuickAction { id: QuickActionId; label: string; /** Motivo de estar desativada (aparece como dica). Sem isso, está ativa. */ disabled?: string }

export interface QuickActionContext {
  /** Papel pode abrir cada área? (Atendimentos é clínico; Vendas é financeiro.) */
  access: { treatments: boolean; sales: boolean };
  /** Acesso vencido: tudo continua visível, mas nada novo pode ser registrado. */
  readOnly: boolean;
}

const EXPIRED = "Acesso vencido: renove para registrar.";

/**
 * Lista final do menu, na ordem de uso. Ação de área sem acesso não aparece (não adianta mostrar o que o papel não abre).
 * Acesso vencido mantém os itens, desativados com o motivo.
 */
export function quickActions(ctx: QuickActionContext): QuickAction[] {
  const w = ctx.readOnly ? EXPIRED : undefined;
  const list: QuickAction[] = [
    { id: "appointment", label: "Novo agendamento", disabled: w },
    { id: "block", label: "Bloquear horário", disabled: w },
    { id: "reminder", label: "Novo lembrete", disabled: w },
    { id: "event", label: "Novo evento", disabled: w },
  ];
  if (ctx.access.treatments) list.push({ id: "treatment", label: "Novo atendimento", disabled: w });
  if (ctx.access.sales) list.push({ id: "sale", label: "Nova oportunidade de venda", disabled: w });
  list.push({ id: "waitlist", label: "Lista de espera" }); // só navega: continua disponível para consulta
  return list;
}

/** O atalho de teclado de uma letra só vale quando o foco não está num campo, menu ou janela aberta. */
export function hotkeyAllowed(target: { tagName?: string; isContentEditable?: boolean; role?: string | null }, dialogOpen: boolean): boolean {
  if (dialogOpen || target.isContentEditable) return false;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName ?? "")) return false;
  if (/^(radio|tab|option|menuitem|slider)$/.test(target.role ?? "")) return false;
  return true;
}

/** Estado de um horário da grade para a dica "Adicionar às HH:mm": livre mostra a dica; ocupado ou bloqueado não. */
export function slotHint(state: "free" | "busy" | "blocked", time: string): string | null {
  return state === "free" ? `Adicionar às ${time}` : null;
}
