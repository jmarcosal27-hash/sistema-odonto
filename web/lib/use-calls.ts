"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { nextSeq, parseCalls, pushCall, type PublicCall } from "./agenda-calls";

const KEY = "smillicos.chamadas.v1";
const EVT = "so-calls";
const subscribe = (cb: () => void) => {
  const on = (e: Event) => { if (e.type === EVT || (e as StorageEvent).key === KEY) cb(); };
  window.addEventListener("storage", on); window.addEventListener(EVT, on);
  return () => { window.removeEventListener("storage", on); window.removeEventListener(EVT, on); };
};
const snapshot = () => window.localStorage.getItem(KEY) ?? "[]";

/**
 * Chamadas do painel. Ficam só neste navegador (a tela da recepção e a aba do painel conversam pelo evento `storage`).
 * Guarda APENAS o conteúdo público (ver lib/agenda-calls.ts), nunca a ficha do paciente.
 * Pareamento de TV por outro aparelho/nuvem ainda não existe.
 */
export function useCalls() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => "[]");
  const calls = useMemo(() => parseCalls(raw), [raw]);
  const add = useCallback((make: (seq: number) => PublicCall) => {
    const cur = parseCalls(window.localStorage.getItem(KEY));
    const existing = make(nextSeq(cur));
    const keep = cur.find((c) => c.id === existing.id);
    const call = keep ? { ...existing, seq: keep.seq } : existing; // repetir mantém a mesma senha
    window.localStorage.setItem(KEY, JSON.stringify(pushCall(cur, call, Date.now())));
    window.dispatchEvent(new Event(EVT));
  }, []);
  const clear = useCallback(() => { window.localStorage.removeItem(KEY); window.dispatchEvent(new Event(EVT)); }, []);
  return { calls, add, clear };
}
