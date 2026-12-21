"use client";

import { useCallback, useSyncExternalStore } from "react";
import { agendaHref, parseAgendaSearch, type AgendaView } from "./agenda-navigation";
import { todayISO } from "./format";

const EVT = "so-agenda-url";
const subscribe = (cb: () => void) => { window.addEventListener("popstate", cb); window.addEventListener(EVT, cb); return () => { window.removeEventListener("popstate", cb); window.removeEventListener(EVT, cb); }; };
const snapshot = () => window.location.search;

/**
 * Visão e data da agenda vivem na URL (a fonte da verdade é a barra de endereço), então recarregar, voltar e avançar do
 * navegador funcionam. Sem laço: mudar o estado só escreve na URL, e a tela só lê da URL.
 * Usa o histórico do navegador direto (sem useSearchParams) para não exigir Suspense na página.
 */
export function useAgendaUrl() {
  const search = useSyncExternalStore(subscribe, snapshot, () => "");
  const { view, date } = parseAgendaSearch(search, todayISO());
  const go = useCallback((next: { view?: AgendaView; date?: string }) => {
    const cur = parseAgendaSearch(window.location.search, todayISO());
    const href = agendaHref(next.view ?? cur.view, next.date ?? cur.date, todayISO());
    if (href === window.location.pathname + window.location.search) return;
    window.history.pushState(null, "", href);
    window.dispatchEvent(new Event(EVT));
  }, []);
  return { view, day: date, setView: useCallback((v: AgendaView) => go({ view: v }), [go]), setDay: useCallback((d: string) => go({ date: d }), [go]), go };
}
