"use client";

// Chamadas ao banco do agendamento online (ver supabase/migrations/20261226000001_agendamento_online.sql e lib/online-booking.ts).
import { supabaseBrowser } from "./supabase/client";
import { parsePublic, withBusy, type PublicClinic } from "./online-public.ts";
import { addDaysISO, type OnlineConfig } from "./online-booking.ts";

export function onlineError(e: { message?: string; code?: string } | null | undefined): string {
  if (!e) return "Algo deu errado.";
  if (e.code === "PGRST202" || e.code === "42883" || e.code === "42P01") return "O agendamento online ainda não foi ativado no banco.";
  return "Não foi possível concluir agora. Tente de novo em instantes.";
}
const ymd = (d: Date) => addDaysISO(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, 0);

/** Visitante: o que a clínica oferece e as faixas ocupadas dos próximos dias. Null = não existe ou está desligada. */
export async function loadPublicClinic(slug: string): Promise<PublicClinic | null> {
  const sb = supabaseBrowser();
  const { data, error } = await sb.rpc("online_public", { p_slug: slug });
  if (error) throw new Error(onlineError(error));
  const base = parsePublic(data);
  if (!base) return null;
  const from = ymd(base.now);
  const { data: busy, error: e2 } = await sb.rpc("online_busy", { p_slug: slug, p_from: from, p_to: addDaysISO(from, Math.min(62, base.cfg.maxDaysAhead)) });
  if (e2) throw new Error(onlineError(e2));
  return { ...base, db: withBusy(base.db, busy) };
}

export async function bookOnline(slug: string, r: { token: string; name: string; phone: string; procedure: string; professionalId: string; date: string; time: string }): Promise<{ ok: boolean; duplicate?: boolean; message?: string }> {
  const { data, error } = await supabaseBrowser().rpc("online_book", { p_slug: slug, p_token: r.token, p_name: r.name, p_phone: r.phone, p_procedure: r.procedure, p_professional: r.professionalId, p_date: r.date, p_time: r.time });
  if (error) return { ok: false, message: onlineError(error) };
  const o = (data ?? {}) as Record<string, unknown>;
  return o.ok === true ? { ok: true, duplicate: o.duplicate === true } : { ok: false, message: typeof o.message === "string" ? o.message : "Não foi possível reservar." };
}

export interface OnlineSettingsRow { slug: string; enabled: boolean; cfg: OnlineConfig }

/** Recepção/dono: configuração da clínica (RLS: dono e recepção leem; só o dono grava). */
export async function loadSettings(clinicId: string): Promise<OnlineSettingsRow | null> {
  const { data, error } = await supabaseBrowser().from("online_booking_settings").select("*").eq("clinic_id", clinicId).maybeSingle();
  if (error) throw new Error(onlineError(error));
  if (!data) return null;
  const procedures = (Array.isArray(data.procedures) ? data.procedures : []) as { name: string; durationMinutes: number }[];
  return { slug: data.slug, enabled: data.enabled, cfg: { enabled: data.enabled, publishedProfessionalIds: data.published_professional_ids ?? [], procedures, minNoticeHours: data.min_notice_hours, maxDaysAhead: data.max_days_ahead, stepMinutes: data.step_minutes } };
}

export async function saveSettings(clinicId: string, s: OnlineSettingsRow): Promise<void> {
  const { error } = await supabaseBrowser().from("online_booking_settings").upsert({
    clinic_id: clinicId, slug: s.slug, enabled: s.enabled, procedures: s.cfg.procedures, published_professional_ids: s.cfg.publishedProfessionalIds,
    min_notice_hours: s.cfg.minNoticeHours, max_days_ahead: s.cfg.maxDaysAhead, step_minutes: s.cfg.stepMinutes,
  });
  if (error) throw new Error(error.code === "23505" ? "Esse endereço já está em uso. Escolha outro." : error.code === "23514" ? "Endereço inválido: use de 3 a 40 letras minúsculas, números ou hífen." : onlineError(error));
}
