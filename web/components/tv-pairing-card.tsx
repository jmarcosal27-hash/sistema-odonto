"use client";

import { useCallback, useEffect, useState } from "react";
import { Monitor, Unplug } from "lucide-react";
import { useRemoteState } from "@/lib/store";
import { tvClaim, tvList, tvRevoke, type TvDevice } from "@/lib/tv-cloud";
import { MAX_TVS, isValidCode, normalizeCode, formatCode } from "@/lib/tv-pairing";
import { useToast } from "@/components/toast";
import { Button, Card, Field } from "@/components/ui";

/** Parear a TV da sala de espera (outro aparelho): digita o código que a TV mostra. Só na nuvem, para dono e recepção. */
export function TvPairingCard() {
  const remote = useRemoteState();
  const toast = useToast();
  const [list, setList] = useState<TvDevice[]>([]);
  const [code, setCode] = useState("");
  const [name, setName] = useState("TV da sala de espera");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const clinicId = remote?.status === "ready" ? remote.session.clinicId : null;
  const role = remote?.status === "ready" ? remote.session.role : null;

  const load = useCallback(async () => {
    if (!clinicId) return;
    try { setList(await tvList(clinicId)); setProblem(null); } catch (e) { setProblem(e instanceof Error ? e.message : "Não foi possível listar as TVs."); }
  }, [clinicId]);
  useEffect(() => { load(); }, [load]);

  if (!remote) {
    return <Card className="space-y-1 p-4"><h2 className="flex items-center gap-2 text-sm font-semibold"><Monitor aria-hidden className="size-4" />TV em outro aparelho</h2>
      <p className="text-xs text-ink-muted">Precisa da conta na nuvem. No modo demonstração, abra o painel da TV no mesmo navegador (botão acima).</p></Card>;
  }
  if (!clinicId || (role !== "owner" && role !== "receptionist")) return null;

  const pair = async () => {
    setBusy(true);
    try {
      const ok = await tvClaim(clinicId, code, name);
      if (!ok) { toast("Código inválido ou vencido. Confira o que a TV mostra.", "error"); return; }
      toast("TV pareada. As chamadas já aparecem nela."); setCode(""); await load();
    } catch (e) { toast(e instanceof Error ? e.message : "Não foi possível parear.", "error"); } finally { setBusy(false); }
  };
  const drop = async (t: TvDevice) => {
    try { await tvRevoke(t.id); toast(`${t.name} desconectada.`); await load(); } catch (e) { toast(e instanceof Error ? e.message : "Não foi possível desconectar.", "error"); }
  };

  return (
    <Card className="space-y-3 p-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><Monitor aria-hidden className="size-4" />TV em outro aparelho</h2>
      <ol className="list-decimal space-y-0.5 pl-5 text-xs text-ink-muted">
        <li>Na TV, abra o endereço <strong className="text-ink">{typeof window !== "undefined" ? `${window.location.origin}/painel-tv` : "/painel-tv"}</strong>.</li>
        <li>A TV mostra um código de 8 letras e números. Digite aqui.</li>
        <li>Pronto: cada paciente chamado aparece na TV. Ela só recebe o nome reduzido (ou senha) e o local.</li>
      </ol>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (isValidCode(code)) pair(); }}>
        <Field label="Código da TV">{(id) => <input id={id} value={code} onChange={(e) => setCode(formatCode(normalizeCode(e.target.value)))} inputMode="text" autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="ABCD-EFGH" maxLength={9}
          className="h-11 w-40 rounded-md border border-border-strong bg-surface-100 px-3 font-mono text-base uppercase tracking-widest" />}</Field>
        <Field label="Nome da TV">{(id) => <input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className="h-11 w-56 rounded-md border border-border-strong bg-surface-100 px-3 text-sm" />}</Field>
        <Button type="submit" loading={busy} disabled={!isValidCode(code) || list.length >= MAX_TVS}>Parear TV</Button>
      </form>
      {list.length >= MAX_TVS && <p className="text-xs text-warning">Limite de {MAX_TVS} TVs. Desconecte uma para parear outra.</p>}
      {problem && <p role="alert" className="text-xs text-danger">{problem}</p>}
      {list.length > 0 && (
        <ul className="space-y-1">{list.map((t) => (
          <li key={t.id} className="flex min-h-12 items-center justify-between gap-3 rounded-md border border-border px-3">
            <span className="min-w-0"><span className="block truncate text-sm font-semibold">{t.name}</span><span className="text-xs text-ink-muted">{t.lastSeenAt ? `Vista às ${new Date(t.lastSeenAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : "Ainda não conectou"}</span></span>
            <button type="button" onClick={() => drop(t)} className="inline-flex h-11 items-center gap-1.5 rounded-md px-3 text-sm font-semibold text-danger hover:bg-danger-soft"><Unplug aria-hidden className="size-4" />Desconectar</button>
          </li>))}</ul>
      )}
    </Card>
  );
}
