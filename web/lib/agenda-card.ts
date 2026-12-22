// Apresentação do cartão de agendamento: puro, sem React nem imports de execução (roda direto no Node nos testes).

/** Cor do profissional (hex salvo no cadastro); sem cor válida cai no violeta da marca. */
export const proColor = (c?: string) => (c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : "var(--brand)");

/** Fundo do bloco quando a cor vem do profissional: 14% da cor sobre a folha, para o texto manter contraste AA nos dois temas. */
export const proTint = (c?: string) => `color-mix(in srgb, ${proColor(c)} 14%, var(--surface-200))`;

/** "Maria de Souza Oliveira" vira "Maria Oliveira": nome e último sobrenome. Compromisso pessoal mantém o título inteiro. */
export function displayName(full: string, personal = false): string {
  const t = full.trim().replace(/\s+/g, " ");
  if (personal) return t;
  const parts = t.split(" ");
  return parts.length < 3 ? t : `${parts[0]} ${parts[parts.length - 1]}`;
}

/** Quantas linhas cabem: 1 linha abaixo de 40 px, 2 até 63, 3 a partir de 64. Nunca 0. */
export function linesFor(height: number): 1 | 2 | 3 {
  return height >= 64 ? 3 : height >= 40 ? 2 : 1;
}

export interface CardInput {
  /** Nome inteiro do paciente (ou título do compromisso pessoal). */
  who: string;
  personal: boolean;
  /** HH:mm de início e de fim. */
  time: string;
  endTime: string;
  /** Primeiro procedimento (+N) ou o tipo da consulta. */
  what: string;
  height: number;
  /** Nome do profissional, quando a coluna não deixa isso óbvio (visão semana). */
  proName?: string;
  label?: string;
  /** Coluna estreita (visão Semana): a 2ª linha traz só a hora de início, para o procedimento caber. */
  compact?: boolean;
  forced?: boolean;
}

export interface CardText { lines: string[]; title: string }

/**
 * Texto do cartão por altura. O nome sempre vem primeiro e nunca some:
 *  1 linha:  "09:00 Maria Oliveira"
 *  2 linhas: "Maria Oliveira" / "09:00–09:30 · Retorno"
 *  3 linhas: + profissional (ou etiqueta)
 */
export function cardText(c: CardInput): CardText {
  const name = displayName(c.who, c.personal);
  const n = linesFor(c.height);
  const when = `${c.time}–${c.endTime}`;
  const lines: string[] = [];
  if (n === 1) lines.push(`${c.time} ${name}`);
  else {
    lines.push(name);
    lines.push(c.compact ? `${c.time} ${c.what}` : `${when} · ${c.what}`);
    if (n === 3) { const extra = [c.proName, c.label].filter(Boolean).join(" · "); if (extra) lines.push(extra); }
  }
  return { lines, title: c.who };
}

/** Texto completo para leitor de tela e dica: tudo o que o cartão mostra, mesmo quando cortado. */
export function cardAria(c: Pick<CardInput, "who" | "time" | "endTime" | "what" | "proName" | "label" | "forced"> & { statusLabel: string; minutes: number }): string {
  return [`${c.time} às ${c.endTime}`, c.who, c.what, `${c.minutes} minutos`, c.statusLabel.toLowerCase(), c.proName, c.forced ? "encaixe" : "", c.label ? `etiqueta ${c.label}` : ""].filter(Boolean).join(", ");
}
