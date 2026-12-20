"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, KeyRound, PlugZap } from "lucide-react";
import { REMOTE } from "@/lib/supabase/client";
import { DEFAULT_SCOPES, SCOPES, SCOPE_LABELS, type Scope } from "@/lib/mcp/scopes";
import { Badge, Button, Card, Field, Input, Select, Toggle } from "./ui";
import { useToast } from "./toast";

type TokenRow = { id: string; name: string; token_prefix: string; scopes: string[]; expires_at: string; revoked_at: string | null; last_used_at: string | null };
type AuditRow = { id: number; token_id: string | null; method: string; tool: string | null; status: string; created_at: string };

const fmt = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

/** Conexão do SmillicOS com uma LLM via MCP (somente leitura). Só o dono gera/revoga tokens. Plugar em Ajustes: <McpCard />. */
export function McpCard() {
  const toast = useToast();
  const [tokens, setTokens] = useState<TokenRow[] | null>(null);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [denied, setDenied] = useState(false);
  const [name, setName] = useState("Claude");
  const [days, setDays] = useState("90");
  const [scopes, setScopes] = useState<Scope[]>(DEFAULT_SCOPES);
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null); // token em texto: só na memória desta tela, uma vez
  const [url, setUrl] = useState("https://SEU-DOMINIO/api/mcp");

  useEffect(() => { setUrl(`${window.location.origin}/api/mcp`); }, []);

  const load = useCallback(async () => {
    const r = await fetch("/api/mcp-tokens", { cache: "no-store" });
    if (r.status === 403) { setDenied(true); return; }
    if (!r.ok) { toast("Não foi possível carregar os acessos MCP.", "error"); return; }
    const j = await r.json();
    setTokens(j.tokens); setAudit(j.audit);
  }, [toast]);
  useEffect(() => { if (REMOTE) void load(); }, [load]);

  if (!REMOTE) {
    return (
      <Card className="space-y-2">
        <h2 className="font-semibold flex items-center gap-2"><PlugZap aria-hidden className="size-4" />Conectar a uma IA (MCP)</h2>
        <p className="text-sm text-ink-muted">O MCP só funciona no modo nuvem (com a clínica na nuvem). No modo demonstração os dados ficam só neste navegador e não podem ser expostos.</p>
      </Card>
    );
  }
  if (denied) {
    return (
      <Card className="space-y-2">
        <h2 className="font-semibold flex items-center gap-2"><PlugZap aria-hidden className="size-4" />Conectar a uma IA (MCP)</h2>
        <p className="text-sm text-ink-muted">Só o dono da clínica pode gerenciar o acesso de IAs aos dados.</p>
      </Card>
    );
  }

  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); toast(`${what} copiado.`); } catch { toast("Não foi possível copiar. Selecione e copie manualmente.", "error"); }
  };
  const generate = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/mcp-tokens", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, scopes, expiresInDays: Number(days) }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Falha ao gerar.");
      setFresh(j.token); await load();
    } catch (e) { toast(e instanceof Error ? e.message : "Falha ao gerar.", "error"); } finally { setBusy(false); }
  };
  const revoke = async (id: string) => {
    if (!window.confirm("Revogar este acesso? A IA conectada perde o acesso imediatamente.")) return;
    const r = await fetch(`/api/mcp-tokens?id=${id}`, { method: "DELETE" });
    if (!r.ok) { toast("Não foi possível revogar.", "error"); return; }
    toast("Acesso revogado."); await load();
  };
  const toggle = (s: Scope, on: boolean) => setScopes((cur) => (on ? [...new Set([...cur, s])] : cur.filter((x) => x !== s)));

  const shown = fresh ?? "SEU_TOKEN";
  const cmd = `claude mcp add --transport http smillicos ${url} --header "Authorization: Bearer ${shown}"`;
  const desktop = JSON.stringify({ mcpServers: { smillicos: { command: "npx", args: ["-y", "mcp-remote", url, "--header", `Authorization: Bearer ${shown}`] } } }, null, 2);
  const now = Date.now();

  return (
    <Card className="space-y-5">
      <div>
        <h2 className="font-semibold flex items-center gap-2"><PlugZap aria-hidden className="size-4" />Conectar a uma IA (MCP)</h2>
        <p className="text-sm text-ink-muted">Permite que uma IA (como o Claude) <strong>consulte</strong> dados da sua clínica. Somente leitura: ela não altera nada. Os dados de pacientes saem do SmillicOS para o provedor da IA; ative só o que for necessário e revogue quando não precisar mais.</p>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">Endereço do servidor</p>
        <div className="flex gap-2">
          <Input readOnly value={url} aria-label="Endereço do servidor MCP" onFocus={(e) => e.currentTarget.select()} />
          <Button variant="secondary" onClick={() => copy(url, "Endereço")} aria-label="Copiar endereço"><Copy aria-hidden className="size-4" /></Button>
        </div>
      </div>

      <div className="space-y-3 rounded-md border border-border-strong p-4">
        <p className="text-sm font-semibold flex items-center gap-2"><KeyRound aria-hidden className="size-4" />Novo acesso</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome">{(id) => <Input id={id} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />}</Field>
          <Field label="Validade">{(id) => (
            <Select id={id} value={days} onChange={(e) => setDays(e.target.value)}>
              <option value="30">30 dias</option><option value="90">90 dias</option><option value="180">180 dias</option><option value="365">1 ano</option>
            </Select>
          )}</Field>
        </div>
        <div className="space-y-1">
          {SCOPES.map((s) => <Toggle key={s} checked={scopes.includes(s)} onChange={(v) => toggle(s, v)} label={SCOPE_LABELS[s].title} hint={SCOPE_LABELS[s].hint} />)}
        </div>
        <div className="flex justify-end">
          <Button loading={busy} disabled={!name.trim() || scopes.length === 0} onClick={generate}>Gerar token</Button>
        </div>
      </div>

      {fresh && (
        <div role="alert" className="space-y-3 rounded-md border border-warning bg-surface-300 p-4">
          <p className="text-sm font-semibold">Copie agora: este token não será mostrado de novo.</p>
          <div className="flex gap-2">
            <Input readOnly value={fresh} aria-label="Token gerado" onFocus={(e) => e.currentTarget.select()} />
            <Button variant="secondary" onClick={() => copy(fresh, "Token")} aria-label="Copiar token"><Copy aria-hidden className="size-4" /></Button>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setFresh(null)}>Já copiei, ocultar</Button>
        </div>
      )}

      <div className="space-y-2">
        <p className="text-sm font-semibold">Como conectar no Claude</p>
        <p className="text-xs text-ink-muted">Claude Code (terminal):</p>
        <pre className="overflow-x-auto rounded-md bg-surface-300 p-3 text-xs">{cmd}</pre>
        <Button size="sm" variant="secondary" onClick={() => copy(cmd, "Comando")}>Copiar comando</Button>
        <p className="text-xs text-ink-muted">Claude Desktop (arquivo claude_desktop_config.json; requer Node.js):</p>
        <pre className="overflow-x-auto rounded-md bg-surface-300 p-3 text-xs">{desktop}</pre>
        <Button size="sm" variant="secondary" onClick={() => copy(desktop, "Configuração")}>Copiar configuração</Button>
        <p className="text-xs text-ink-muted">Conectores personalizados do claude.ai exigem login OAuth, que ainda não está disponível (próxima etapa).</p>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">Acessos</p>
        {tokens === null ? <p className="text-sm text-ink-muted">Carregando…</p> : tokens.length === 0 ? <p className="text-sm text-ink-muted">Nenhum acesso criado.</p> : (
          <ul className="divide-y divide-border-strong rounded-md border border-border-strong">
            {tokens.map((t) => {
              const expired = Date.parse(t.expires_at) <= now;
              return (
                <li key={t.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{t.name} <span className="font-mono text-xs text-ink-muted">{t.token_prefix}…</span></p>
                    <p className="text-xs text-ink-muted">{t.scopes.map((s) => SCOPE_LABELS[s as Scope]?.title ?? s).join(", ")} · expira {fmt(t.expires_at)} · {t.last_used_at ? `usado ${fmt(t.last_used_at)}` : "nunca usado"}</p>
                  </div>
                  {t.revoked_at ? <Badge tone="danger">Revogado</Badge> : expired ? <Badge tone="warning">Expirado</Badge> : <Badge tone="success">Ativo</Badge>}
                  {!t.revoked_at && <Button size="sm" variant="secondary" onClick={() => revoke(t.id)}>Revogar</Button>}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {audit.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold">Últimas chamadas (auditoria)</summary>
          <ul className="mt-2 space-y-1 text-xs text-ink-muted">
            {audit.map((a) => <li key={a.id}>{fmt(a.created_at)} · {a.tool ?? a.method} · {a.status}</li>)}
          </ul>
        </details>
      )}
    </Card>
  );
}
