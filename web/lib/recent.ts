"use client";

/** Últimos pacientes abertos neste aparelho (só para atalhos na busca). */
const KEY = "smillicos:recent-patients";
const OLD_KEY = "smileos:recent-patients"; // nome antigo da marca: lido para migrar

export function recentPatients(): string[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string") : []; }
  catch { return []; }
}

export function rememberPatient(id: string) {
  try { localStorage.setItem(KEY, JSON.stringify([id, ...recentPatients().filter((x) => x !== id)].slice(0, 5))); localStorage.removeItem(OLD_KEY); }
  catch { /* sem armazenamento: só não lembra */ }
}
