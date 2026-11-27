"use client";

import { useCallback, useEffect, useState } from "react";
import { REMOTE, supabaseBrowser } from "@/lib/supabase/client";
import { useRemoteState } from "@/lib/store";
import { Badge, Button, Card, ErrorNote, Field, Input, Select, SheetTitle } from "./ui";
import { ask } from "./confirm";
import { useToast } from "./toast";

type Member = { id: string; user_id: string | null; invited_email: string | null; role: string; status: string; professional_name: string | null };

const ROLES: Record<string, string> = { owner: "Dono", dentist: "Dentista", receptionist: "Recepção", finance: "Financeiro" };
const INVITABLE = ["dentist", "receptionist", "finance"] as const;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Equipe da clínica: o dono convida por e-mail; a pessoa entra com esse e-mail e o convite vira acesso (RPC claim_invites). */
export function TeamCard() {
  const state = useRemoteState();
  const toast = useToast();
  const [rows, setRows] = useState<Member[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<(typeof INVITABLE)[number]>("dentist");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  const session = state?.status === "ready" ? state.session : null;
  const clinicId = session?.clinicId;
  const myRole = session?.role;

  const load = useCallback(async () => {
    if (!clinicId || myRole !== "owner") return;
    const { data, error: e } = await supabaseBrowser().from("clinic_members")
      .select("id,user_id,invited_email,role,status,professional_name").eq("clinic_id", clinicId).order("created_at");
    if (e) setError(e.message); else { setError(null); setRows(data as Member[]); }
  }, [clinicId, myRole]);
  useEffect(() => { void load(); }, [load]);

  if (!REMOTE || session?.role !== "owner") return null;

  const invalidEmail = !EMAIL.test(email.trim());
  const duplicate = !!rows?.some((r) => (r.invited_email ?? "").toLowerCase() === email.trim().toLowerCase());

  const invite = async () => {
    setTried(true);
    if (invalidEmail || duplicate || busy) return;
    setBusy(true);
    const { error: e } = await supabaseBrowser().from("clinic_members").insert({
      clinic_id: clinicId, invited_email: email.trim().toLowerCase(), role, status: "invited", professional_name: name.trim() || null,
    });
    setBusy(false);
    if (e) { toast(e.message, "error"); return; }
    toast("Convite criado. Peça para a pessoa entrar no sistema com esse e-mail.");
    setEmail(""); setName(""); setTried(false);
    await load();
  };

  const toggle = async (m: Member) => {
    const next = m.status === "disabled" ? "active" : "disabled";
    setRows((r) => r && r.map((x) => (x.id === m.id ? { ...x, status: next } : x)));
    const { error: e } = await supabaseBrowser().from("clinic_members").update({ status: next }).eq("id", m.id);
    if (e) toast(e.message, "error");
    await load();
  };

  const remove = async (m: Member) => {
    const who = m.professional_name || m.invited_email || "esta pessoa";
    if (!(await ask({ title: `Remover ${who}?`, body: "Ela perde o acesso à clínica. Os registros já feitos continuam.", confirmLabel: "Remover", danger: true }))) return;
    setRows((r) => r && r.filter((x) => x.id !== m.id));
    const { error: e } = await supabaseBrowser().from("clinic_members").delete().eq("id", m.id);
    if (e) toast(e.message, "error");
    await load();
  };

  return (
    <Card className="space-y-4">
      <SheetTitle aside="Quem pode entrar no sistema desta clínica">Equipe</SheetTitle>
      <ErrorNote message={error} />
      <ul className="space-y-2">
        {rows?.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-2 rounded-md border border-border px-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{m.professional_name || m.invited_email || "Sem nome"}</span>
              {m.invited_email && m.professional_name && <span className="block truncate text-xs text-ink-muted">{m.invited_email}</span>}
            </span>
            <Badge tone="neutral">{ROLES[m.role] ?? m.role}</Badge>
            {m.status === "invited" && <Badge tone="warning">Convite pendente</Badge>}
            {m.status === "disabled" && <Badge tone="danger">Desativado</Badge>}
            {m.role !== "owner" && m.user_id !== session?.userId && (
              <>
                {m.status !== "invited" && <Button size="sm" variant="secondary" onClick={() => void toggle(m)}>{m.status === "disabled" ? "Reativar" : "Desativar"}</Button>}
                <Button size="sm" variant="ghost" onClick={() => void remove(m)}>{m.status === "invited" ? "Cancelar convite" : "Remover"}</Button>
              </>
            )}
          </li>
        ))}
        {rows && !rows.length && <li className="text-sm text-ink-muted">Ninguém ainda.</li>}
        {!rows && !error && <li className="text-sm text-ink-muted">Carregando…</li>}
      </ul>

      <form className="grid gap-3 rounded-md border border-border-strong p-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void invite(); }}>
        <p className="text-sm font-semibold sm:col-span-2">Convidar pessoa</p>
        <Field label="E-mail" error={tried ? (invalidEmail ? "Informe um e-mail válido." : duplicate ? "Esse e-mail já está na equipe." : undefined) : undefined}>
          {(id, d) => <Input id={id} aria-describedby={d} type="email" maxLength={120} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="dentista@email.com" />}
        </Field>
        <Field label="Nome (opcional)">
          {(id) => <Input id={id} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Dra. Ana" />}
        </Field>
        <Field label="Função">
          {(id) => <Select id={id} value={role} onChange={(e) => setRole(e.target.value as typeof role)}>{INVITABLE.map((r) => <option key={r} value={r}>{ROLES[r]}</option>)}</Select>}
        </Field>
        <div className="flex items-end"><Button type="submit" loading={busy}>Enviar convite</Button></div>
      </form>
    </Card>
  );
}
