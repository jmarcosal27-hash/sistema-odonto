// Preferências visuais da agenda, guardadas só neste navegador (não são dado clínico nem da clínica). Puro, sem imports.

export interface AgendaPrefs {
  zoom: "30" | "60";
  /** Largura mínima da coluna, em px. */
  colW: number;
  /** O que pinta o fundo do cartão. */
  colorBy: "pro" | "status";
  hideWeekend: boolean;
  /** Painel lateral (calendário, busca, profissionais) aberto. */
  side: boolean;
}

export const PREFS_KEY = "smillicos.agenda.prefs.v1";
export const COL_MIN = 140;
export const COL_MAX = 320;

export const DEFAULT_PREFS: AgendaPrefs = { zoom: "30", colW: 200, colorBy: "status", hideWeekend: false, side: true };

/** Lê o que estava salvo. Qualquer problema (vazio, JSON quebrado, tipo errado, fora da faixa) cai no padrão do campo, nunca lança. */
export function parsePrefs(raw: string | null | undefined): AgendaPrefs {
  let o: Record<string, unknown> = {};
  try { const v = raw ? JSON.parse(raw) : null; if (v && typeof v === "object" && !Array.isArray(v)) o = v as Record<string, unknown>; } catch { /* usa o padrão */ }
  const d = DEFAULT_PREFS;
  return {
    zoom: o.zoom === "30" || o.zoom === "60" ? o.zoom : d.zoom,
    colW: typeof o.colW === "number" && Number.isFinite(o.colW) ? Math.min(COL_MAX, Math.max(COL_MIN, Math.round(o.colW))) : d.colW,
    colorBy: o.colorBy === "pro" || o.colorBy === "status" ? o.colorBy : d.colorBy,
    hideWeekend: typeof o.hideWeekend === "boolean" ? o.hideWeekend : d.hideWeekend,
    side: typeof o.side === "boolean" ? o.side : d.side,
  };
}
