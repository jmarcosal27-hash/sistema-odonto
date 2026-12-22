"use client";

import { useEffect, useState } from "react";
import { Globe } from "lucide-react";
import { useDb, useRemoteState } from "@/lib/store";
import { loadSettings, saveSettings } from "@/lib/online-cloud";
import { DEFAULT_CONFIG, type OnlineConfig } from "@/lib/online-booking";
import { useToast } from "@/components/toast";
import { Button, Card, Field, Toggle } from "@/components/ui";

const SLUG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const box = "h-11 rounded-md border border-border-strong bg-surface-100 px-3 text-sm";
const toLines = (c: OnlineConfig) => c.procedures.map((p) => `${p.name}; ${p.durationMinutes}`).join("\n");
function fromLines(t: string): { list: OnlineConfig["procedures"]; bad?: string } {
  const list: OnlineConfig["procedures"] = [];
  for (const raw of t.split("\n")) {
    const line = raw.trim(); if (!line) continue;
    const [name, min] = line.split(";").map((x) => x.trim());
    const d = Number(min);
    if (!name || !Number.isInteger(d) || d < 5 || d > 240) return { list, bad: `Linha inválida: "${line}". Use "Nome; minutos" (5 a 240).` };
    list.push({ name: name.slice(0, 120), durationMinutes: d });
  }
  if (list.length > 30) return { list, bad: "No máximo 30 procedimentos." };
  return { list };
}

/** Configuração do endereço público de agendamento online. Só o dono grava; só na nuvem. */
export function OnlineBookingSettings() {
  const remote = useRemoteState();
  const db = useDb();
  const toast = useToast();
  const clinicId = remote?.status === "ready" ? remote.session.clinicId : null;
  const isOwner = remote?.status === "ready" && remote.session.role === "owner";
  const [slug, setSlug] = useState("");
  const [cfg, setCfg] = useState<OnlineConfig>(DEFAULT_CONFIG);
  const [lines, setLines] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    if (!clinicId || !isOwner) return;
    loadSettings(clinicId).then((s) => { if (s) { setSlug(s.slug); setCfg(s.cfg); setLines(toLines(s.cfg)); setSaved(s.slug); } }).catch((e) => setProblem(e instanceof Error ? e.message : "Não foi possível carregar."));
  }, [clinicId, isOwner]);

  if (!remote) return <Card className="space-y-1 p-4"><h2 className="flex items-center gap-2 text-sm font-semibold"><Globe aria-hidden className="size-4" />Agendamento online</h2><p className="text-xs text-ink-muted">Precisa da conta na nuvem. No modo demonstração a página pública não recebe pedidos.</p></Card>;
  if (!clinicId || !isOwner || !db) return null;
  const pros = db.professionals.filter((p) => p.active);
  const link = typeof window !== "undefined" && SLUG.test(slug) ? `${window.location.origin}/agendar/${slug}` : null;

  const save = async () => {
    setProblem(null);
    if (!SLUG.test(slug)) { setProblem("Endereço inválido: use de 3 a 40 letras minúsculas, números ou hífen."); return; }
    const { list, bad } = fromLines(lines);
    if (bad) { setProblem(bad); return; }
    if (cfg.enabled && (!list.length || !cfg.publishedProfessionalIds.length)) { setProblem("Para ligar, informe ao menos um procedimento e um profissional."); return; }
    setBusy(true);
    try { await saveSettings(clinicId, { slug, enabled: cfg.enabled, cfg: { ...cfg, procedures: list } }); setSaved(slug); toast(cfg.enabled ? "Agendamento online salvo e ligado." : "Agendamento online salvo (desligado)."); }
    catch (e) { setProblem(e instanceof Error ? e.message : "Não foi possível salvar."); } finally { setBusy(false); }
  };
  const num = (k: "minNoticeHours" | "maxDaysAhead" | "stepMinutes", lo: number, hi: number) => (e: React.ChangeEvent<HTMLInputElement>) => setCfg((c) => ({ ...c, [k]: Math.min(hi, Math.max(lo, Math.round(Number(e.target.value) || lo))) }));

  return (
    <Card className="space-y-4 p-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><Globe aria-hidden className="size-4" />Agendamento online</h2>
      <p className="text-xs text-ink-muted">O paciente abre o seu endereço, escolhe o atendimento e um horário livre e informa nome e telefone. O pedido entra na agenda como <strong className="text-ink">a confirmar</strong>, reservando o horário; a recepção confirma. O visitante nunca vê agenda, pacientes nem motivos de bloqueio.</p>
      {problem && <p role="alert" className="rounded-md border border-danger bg-danger-soft p-2 text-sm text-danger">{problem}</p>}
      <Toggle checked={cfg.enabled} onChange={(v) => setCfg((c) => ({ ...c, enabled: v }))} label="Receber pedidos pela internet" hint="Desligar fecha o endereço na hora. Pedidos já feitos ficam na agenda." />
      <Field label="Endereço" hint={link ?? "Ex.: minha-clinica"}>{(id, d) => <input id={id} aria-describedby={d} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} maxLength={40} className={`${box} w-full max-w-sm`} />}</Field>
      <Field label="Atendimentos oferecidos" hint='Um por linha: nome; minutos. Ex.: "Avaliação; 30".'>{(id, d) => <textarea id={id} aria-describedby={d} rows={4} value={lines} onChange={(e) => setLines(e.target.value)} className="w-full max-w-sm rounded-md border border-border-strong bg-surface-100 p-3 text-sm" />}</Field>
      <fieldset className="space-y-1"><legend className="text-sm font-medium">Profissionais que aparecem</legend>
        {pros.length === 0 ? <p className="text-xs text-ink-muted">Cadastre dentistas na Agenda primeiro.</p> : pros.map((p) => (
          <label key={p.id} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={cfg.publishedProfessionalIds.includes(p.id)} onChange={(e) => setCfg((c) => ({ ...c, publishedProfessionalIds: e.target.checked ? [...c.publishedProfessionalIds, p.id] : c.publishedProfessionalIds.filter((x) => x !== p.id) }))} />{p.name}</label>
        ))}
        <p className="text-xs text-ink-muted">Os horários seguem o expediente, feriados e bloqueios de cada profissional.</p>
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <Field label="Antecedência mínima (horas)">{(id) => <input id={id} type="number" min={0} max={720} value={cfg.minNoticeHours} onChange={num("minNoticeHours", 0, 720)} className={`${box} w-32`} />}</Field>
        <Field label="Até quantos dias à frente">{(id) => <input id={id} type="number" min={1} max={180} value={cfg.maxDaysAhead} onChange={num("maxDaysAhead", 1, 180)} className={`${box} w-32`} />}</Field>
        <Field label="Intervalo entre horários (min)">{(id) => <input id={id} type="number" min={5} max={120} value={cfg.stepMinutes} onChange={num("stepMinutes", 5, 120)} className={`${box} w-32`} />}</Field>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3">
        {saved && link && <a href={link} target="_blank" rel="noreferrer" className="text-sm text-brand underline">Abrir página pública</a>}
        <Button onClick={save} loading={busy}>Salvar</Button>
      </div>
    </Card>
  );
}
