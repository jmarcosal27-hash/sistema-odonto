// Frasco aberto e geladeira: regras puras (sem React, sem rede).
import { vialExpiry, isVialExpired } from "./toxin.ts";

/** Validade de uma toxina reconstituída, em horas. É a orientação geral de uso; a bula da marca manda. */
export const VIAL_HOURS = 24;
/** Faixa de temperatura da geladeira, em °C. */
export const FRIDGE_MIN = 2, FRIDGE_MAX = 8;

export type VialData = { brand: string; lot: string; expiresOn: string; openedAt: string };

export const vialDiscardAt = (openedAtISO: string) => vialExpiry(openedAtISO, VIAL_HOURS);

/** Estado do frasco aberto agora: vencido, ou quantos minutos faltam. */
export function vialState(openedAtISO: string, nowISO: string): { expired: boolean; minutesLeft: number } {
  const end = vialDiscardAt(openedAtISO);
  if (!end || isVialExpired(end, nowISO)) return { expired: true, minutesLeft: 0 };
  return { expired: false, minutesLeft: Math.ceil((Date.parse(end) - Date.parse(nowISO)) / 60000) };
}

/** "5 h 20 min" ou "40 min". */
export function leftText(min: number): string {
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}

/** Lê "5,5" ou "5.5"; vazio ou inválido = null. Aceita de -30 a 60. */
export function parseTemp(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!/^-?\d+(\.\d)?$/.test(t)) return null;
  const n = Number(t);
  return n >= -30 && n <= 60 ? n : null;
}

export const tempOk = (c: number) => c >= FRIDGE_MIN && c <= FRIDGE_MAX;
