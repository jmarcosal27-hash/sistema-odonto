"use client";

// Chamadas ao banco do pareamento da TV (ver supabase/migrations/20261225000001_tv_pareamento.sql e lib/tv-pairing.ts).
import { supabaseBrowser } from "./supabase/client";
import type { PublicCall } from "./agenda-calls.ts";
import { parsePoll, secretFromBytes, type TvView } from "./tv-pairing.ts";

const KEY = "smillicos.tv.v1";
interface Creds { id: string; secret: string }

const readCreds = (): Creds | null => {
  try { const v = JSON.parse(window.localStorage.getItem(KEY) ?? "null"); return v && typeof v.id === "string" && typeof v.secret === "string" ? v : null; } catch { return null; }
};
const sha256Hex = async (s: string) => secretFromBytes(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))));

/** Erro do banco → frase para a tela. Função ausente = migration ainda não aplicada. */
export function tvError(e: { message?: string; code?: string } | null | undefined): string {
  if (!e) return "Algo deu errado.";
  if (e.code === "PGRST202" || e.code === "42883" || e.code === "42P01") return "O pareamento de TV ainda não foi ativado no banco desta clínica.";
  return e.message || "Algo deu errado.";
}

/** TV: pede um código novo (e guarda o segredo só neste aparelho). */
async function requestNew(): Promise<void> {
  const secret = secretFromBytes(crypto.getRandomValues(new Uint8Array(32)));
  const { data, error } = await supabaseBrowser().rpc("tv_request", { p_secret_hash: await sha256Hex(secret) });
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row?.device_id) throw new Error(tvError(error));
  window.localStorage.setItem(KEY, JSON.stringify({ id: row.device_id, secret }));
}

/** TV: situação atual. Sem credencial, vencida ou desconectada, pede um código novo e já devolve o estado "aguardando". */
export async function tvPoll(): Promise<TvView> {
  let creds = readCreds();
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!creds) { await requestNew(); creds = readCreds(); }
    if (!creds) throw new Error("Não foi possível guardar o pareamento neste navegador.");
    const { data, error } = await supabaseBrowser().rpc("tv_poll", { p_device: creds.id, p_secret: creds.secret });
    if (error) throw new Error(tvError(error));
    const view = parsePoll(data, Date.now());
    if (view.kind !== "lost") return view;
    window.localStorage.removeItem(KEY); creds = null; // vencido, desconectado ou desconhecido: recomeça com código novo
  }
  throw new Error("Não foi possível obter um código. Recarregue a página.");
}

export interface TvDevice { id: string; name: string; lastSeenAt?: string; claimedAt?: string; revoked: boolean }

/** Recepção: parear. Devolve false se o código não vale. */
export async function tvClaim(clinicId: string, code: string, name: string): Promise<boolean> {
  const { data, error } = await supabaseBrowser().rpc("tv_claim", { p_clinic: clinicId, p_code: code, p_name: name });
  if (error) throw new Error(tvError(error));
  return !!data;
}
export async function tvList(clinicId: string): Promise<TvDevice[]> {
  const { data, error } = await supabaseBrowser().from("tv_devices").select("id,name,last_seen_at,claimed_at,revoked_at").eq("clinic_id", clinicId).is("revoked_at", null).order("claimed_at", { ascending: true });
  if (error) throw new Error(tvError(error));
  return ((data ?? []) as Record<string, string | null>[]).map((r) => ({ id: String(r.id), name: String(r.name), lastSeenAt: r.last_seen_at ?? undefined, claimedAt: r.claimed_at ?? undefined, revoked: !!r.revoked_at }));
}
export async function tvRevoke(id: string): Promise<void> {
  const { error } = await supabaseBrowser().rpc("tv_revoke", { p_device: id });
  if (error) throw new Error(tvError(error));
}
export async function tvPublish(clinicId: string, c: PublicCall): Promise<void> {
  const { error } = await supabaseBrowser().rpc("tv_publish", { p_clinic: clinicId, p_call_id: c.id, p_seq: c.seq, p_label: c.label, p_place: c.place ?? null });
  if (error) throw new Error(tvError(error));
}
export async function tvClear(clinicId: string): Promise<void> {
  const { error } = await supabaseBrowser().rpc("tv_clear", { p_clinic: clinicId });
  if (error) throw new Error(tvError(error));
}
