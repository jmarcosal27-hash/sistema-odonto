"use client";

import { ask } from "@/components/confirm";
import { useState } from "react";
import Link from "next/link";
import { useDb, api } from "@/lib/store";
import { Button, Card, Field, Input, PageSkeleton, Segmented, Select, cx } from "@/components/ui";
import { useToast } from "@/components/toast";
import { TeamCard } from "@/components/team-card";
import { OnboardingProgress } from "@/components/onboarding-progress";
import { MessageTemplatesCard } from "@/components/message-templates-card";
import { McpCard } from "@/components/mcp-card";
import { ConfirmationSettings } from "@/components/confirmation-settings";
import { OnlineBookingSettings } from "@/components/online-booking-settings";
import type { Profile } from "@/lib/types";
import { maskCpf } from "@/lib/format";
import { logoFromFile } from "@/lib/files";
import { BILLING_ENABLED } from "@/lib/billing";
import { TOXIN_TOOLS } from "@/lib/flags";

const UFS = "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split(" ");

const COLORS = ["#6d4fd8", "#0f766e", "#8a5a00", "#b42318", "#1f1b2e"];
const COLOR_NAMES: Record<string, string> = { "#6d4fd8": "Roxo (padrão)", "#0f766e": "Verde-petróleo", "#8a5a00": "Mostarda", "#b42318": "Vermelho", "#1f1b2e": "Grafite" };

export default function Page() {
  const db = useDb();
  const toast = useToast();
  const [draft, setDraft] = useState<Partial<Profile>>({});
  if (!db) return <PageSkeleton />;
  const p = { ...db.profile, ...draft };
  const set = (x: Partial<Profile>) => setDraft((d) => ({ ...d, ...x }));
  const dirty = Object.keys(draft).length > 0;

  const download = (name: string, text: string, type: string) => {
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <nav aria-label="Ajustes" className="flex justify-center">
        <ul className="inline-flex rounded-md bg-surface-300 p-1 gap-1">
          <li><Link href="/ajustes" aria-current="page" className="inline-flex h-8 items-center rounded-md bg-surface-200 px-4 text-sm font-semibold shadow-sm">Ajustes</Link></li>
          {BILLING_ENABLED && <li><Link href="/ajustes/conta" className="inline-flex h-8 items-center rounded-md px-4 text-sm font-semibold text-ink-muted">Assinatura</Link></li>}
        </ul>
      </nav>

      <OnboardingProgress />

      <Card className="space-y-4">
        <h2 className="font-semibold">Seu perfil</h2>
        {!p.professionalName && <p className="rounded-md bg-warning-soft px-3 py-2 text-sm">Sem nome, o orçamento impresso sai sem identificação.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome da clínica" hint="Aparece no topo das telas e nos documentos impressos.">{(id, d) => <Input id={id} aria-describedby={d} maxLength={80} value={p.clinicName ?? ""} onChange={(e) => set({ clinicName: e.target.value })} placeholder="Ex.: Clínica Sorriso" />}</Field>
          <Field label="Nome profissional">{(id) => <Input id={id} value={p.professionalName ?? ""} onChange={(e) => set({ professionalName: e.target.value })} placeholder="Ex.: Dra. Camila Rocha" />}</Field>
          <div className="grid grid-cols-[1fr_7rem] gap-3 items-start">
            <Field label="CRO" hint="Obrigatório para receitas e atestados.">{(id, d) => <Input id={id} aria-describedby={d} inputMode="numeric" maxLength={8} value={p.cro ?? ""} onChange={(e) => set({ cro: e.target.value.replace(/\D/g, "") })} placeholder="Só números" />}</Field>
          <Field label="UF do CRO">{(id) => <Select id={id} value={p.croUf ?? ""} onChange={(e) => set({ croUf: e.target.value })}><option value="">—</option>{UFS.map((u) => <option key={u} value={u}>{u}</option>)}</Select>}</Field>
          </div>
          <Field label="CPF (opcional)" error={p.cpf && p.cpf.replace(/\D/g, "").length > 0 && p.cpf.replace(/\D/g, "").length < 11 ? "CPF incompleto: são 11 números." : undefined}>{(id) => <Input id={id} inputMode="numeric" autoComplete="off" value={maskCpf(p.cpf ?? "")} onChange={(e) => set({ cpf: e.target.value.replace(/\D/g, "").slice(0, 11) })} />}</Field>
          <Field label="Data de nascimento (opcional)">{(id) => <Input id={id} type="date" value={p.birthDate ?? ""} onChange={(e) => set({ birthDate: e.target.value })} />}</Field>
          <Field label="Contato no documento" className="sm:col-span-2">{(id) => <Input id={id} value={p.contact ?? ""} onChange={(e) => set({ contact: e.target.value })} placeholder="Telefone e endereço do consultório" />}</Field>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-ink-muted">Onde você atende</span>
          <Segmented label="Onde você atende" value={p.workMode} onChange={(v) => set({ workMode: v })}
            options={[{ value: "solo", label: "Consultório próprio" }, { value: "in_clinic", label: "Em clínica de terceiros" }, { value: "owns_clinic", label: "Clínica com equipe" }]} />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-ink-muted">Cor do orçamento impresso</span>
          <div className="flex gap-3" role="radiogroup" aria-label="Cor do documento">
            {COLORS.map((c) => <button key={c} type="button" role="radio" aria-checked={(p.pdfColor ?? COLORS[0]) === c} aria-label={COLOR_NAMES[c]} title={COLOR_NAMES[c]} onClick={() => set({ pdfColor: c })} style={{ background: c }} className={cx("size-9 rounded-full ring-offset-2", (p.pdfColor ?? COLORS[0]) === c && "ring-2 ring-ink")} />)}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-ink-muted">Logo nos documentos impressos (opcional)</span>
          <div className="flex flex-wrap items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- data URL pequeno */}
            {p.logo ? <img src={p.logo} alt="Logo atual da clínica" className="h-14 w-auto max-w-32 rounded-md border border-border bg-white object-contain p-1" /> : <span className="text-sm text-ink-muted">Sem logo.</span>}
            <label className="inline-flex h-10 cursor-pointer items-center rounded-md bg-surface-300 px-4 text-sm font-semibold focus-within:outline focus-within:outline-2">
              Escolher imagem
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={async (e) => {
                const f = e.target.files?.[0]; e.target.value = "";
                if (!f) return;
                try { set({ logo: await logoFromFile(f) }); } catch (err) { toast(err instanceof Error ? err.message : "Não foi possível usar a imagem.", "error"); }
              }} />
            </label>
            {p.logo && <Button type="button" size="sm" variant="ghost" onClick={() => set({ logo: undefined })}>Remover</Button>}
          </div>
          <p className="text-xs text-ink-muted">Só o dono da clínica troca o logo. Ele é reduzido para caber no documento.</p>
        </div>
        <div className="flex items-center justify-end gap-3">{!dirty && <span className="text-xs text-ink-muted">Nada alterado ainda</span>}<Button disabled={!dirty} onClick={async () => { try { await api.account.updateProfile(draft); setDraft({}); toast("Ajustes salvos."); } catch (e) { toast(e instanceof Error ? e.message : "Não foi possível salvar.", "error"); } }}>Salvar</Button></div>
      </Card>

      <TeamCard />

      <MessageTemplatesCard />
      <ConfirmationSettings />
      <OnlineBookingSettings />
      <McpCard />

      <Card className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Aparência</h2>
        <Segmented label="Tema" value={db.profile.theme === "dark" ? "dark" : "light"} onChange={(v) => api.account.updateProfile({ theme: v })} options={[{ value: "light", label: "Claro" }, { value: "dark", label: "Escuro" }]} />
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-semibold">Especialidades</h2><p className="text-sm text-ink-muted">{db.profile.activeSpecialtyIds.length} ativas</p></div>
        <Link href="/tabela" className="text-sm font-semibold text-brand">Escolher em Tabela de preços</Link>
      </Card>

      {TOXIN_TOOLS && (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-semibold">Marcas de toxina</h2><p className="text-sm text-ink-muted">Cadastre as marcas da clínica e confira os números antes de usar a calculadora.</p></div>
          <Link href="/ajustes/toxinas" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand">Abrir marcas de toxina</Link>
        </Card>
      )}

      <Card className="space-y-3">
        <h2 className="font-semibold">Seus dados</h2>
        <p className="text-sm text-ink-muted">Os dados são seus. Baixe uma cópia completa quando quiser.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => download("meus-dados.json", api.account.exportJson(), "application/json")}>Baixar tudo (JSON)</Button>
          <Link href="/pacientes" className="inline-flex h-10 items-center rounded-md bg-surface-300 px-4 text-sm font-semibold">Exportar pacientes (planilha)</Link>
        </div>
        <details className="rounded-md bg-surface-300 p-3 text-sm">
          <summary className="cursor-pointer font-semibold">Dados de exemplo</summary>
          <p className="mt-2 text-ink-muted">Esta versão de testes guarda tudo neste navegador e começa com pacientes fictícios.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => void ask({ title: "Começar do zero?", body: "Apaga pacientes, agenda, financeiro e documentos desta clínica. Não dá para desfazer.", confirmLabel: "Apagar tudo", danger: true, typeToConfirm: "APAGAR" }).then((ok) => { if (ok) void api.account.reset(false); })}>Começar do zero</Button>
            <Button size="sm" variant="ghost" onClick={() => void ask({ title: "Restaurar os dados de exemplo?", body: "Tudo o que está no sistema agora é substituído pelos dados de exemplo.", confirmLabel: "Substituir", danger: true }).then((ok) => { if (ok) void api.account.reset(true); })}>Restaurar exemplos</Button>
          </div>
        </details>
      </Card>
    </div>
  );
}
