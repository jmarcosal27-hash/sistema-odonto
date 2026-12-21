/** Geometria da grade da agenda: puro, sem React, testável. As regras de negócio ficam em `agenda.ts`. */

/** Janela de horas da grade (mesma de `DAY_START_MIN`/`DAY_END_MIN` em agenda.ts). */
export const DAY_START_H = 7;
export const DAY_END_H = 22;

/** Largura da coluna de horários, fixa ao rolar na horizontal. */
export const TIME_COL_PX = 56;

/**
 * Colunas da grade: horários fixos + uma coluna por profissional/dia que divide a largura sobrando (`1fr`),
 * mas nunca fica mais estreita que `minCol` (aí a grade rola na horizontal). Cabeçalho e corpo usam a mesma string,
 * senão desalinham.
 */
export function gridTemplate(columns: number, minCol: number): string {
  const n = Math.max(0, Math.floor(columns));
  return n === 0 ? `${TIME_COL_PX}px` : `${TIME_COL_PX}px repeat(${n}, minmax(${Math.max(0, Math.round(minCol))}px, 1fr))`;
}

/** Largura mínima do conteúdo da grade: abaixo disso aparece a barra de rolagem horizontal. */
export function gridMinWidth(columns: number, minCol: number): number {
  return TIME_COL_PX + Math.max(0, Math.floor(columns)) * Math.max(0, Math.round(minCol));
}

/** Largura mínima de cada coluna: na semana as colunas são mais estreitas (7 dias dividem a tela). */
export function minColumnWidth(view: "day" | "week", colW: number): number {
  return view === "week" ? Math.round(colW * 0.6) : colW;
}

export interface CardBox { top: number; height: number }

/**
 * Posição vertical do cartão em pixels. Corta o que sai da janela visível da grade (compromisso que começa antes
 * da primeira hora ou termina depois da última) e garante altura mínima para o cartão continuar clicável.
 * Retorna null se o compromisso está inteiro fora da janela.
 */
export function cardBox(startMin: number, durationMin: number, ppm: number, windowStartMin: number, windowEndMin: number, minHeight = 28): CardBox | null {
  const end = startMin + Math.max(0, durationMin);
  if (end <= windowStartMin || startMin >= windowEndMin) return null;
  const from = Math.max(startMin, windowStartMin);
  const to = Math.min(end, windowEndMin);
  return { top: (from - windowStartMin) * ppm, height: Math.max(minHeight, (to - from) * ppm - 2) };
}

/** Posição horizontal de uma faixa (lane) quando cartões se sobrepõem: porcentagens da coluna. */
export function laneBox(lane: number, lanes: number): { left: number; width: number } {
  const n = Math.max(1, lanes);
  return { left: (Math.min(Math.max(0, lane), n - 1) / n) * 100, width: 100 / n };
}

const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const MONTHS_LONG = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

/** "2026-12" → "Dez 2026" (curto, cabe numa linha) ou "Dezembro 2026". */
export function monthLabel(ym: string, short = true): string {
  const [y, m] = ym.split("-").map(Number);
  const name = (short ? MONTHS : MONTHS_LONG)[(m || 1) - 1] ?? "";
  return `${name} ${y}`;
}

/** Índice do botão de horário vizinho para navegação por setas (null se sair da lista). */
export function neighborSlot(index: number, key: string, total: number): number | null {
  const next = key === "ArrowDown" ? index + 1 : key === "ArrowUp" ? index - 1 : key === "Home" ? 0 : key === "End" ? total - 1 : null;
  return next === null || next < 0 || next >= total ? null : next;
}
