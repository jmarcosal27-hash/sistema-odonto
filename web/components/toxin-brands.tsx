"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleAlert, Pencil, Plus, ShieldCheck, Trash2, TriangleAlert } from "lucide-react";
import { api, useDb, useRemoteState } from "@/lib/store";
import { dateBR } from "@/lib/format";
import { ERR_BRAND_CHANGED, MAX_BRAND_NAME, MAX_DILUTIONS, MAX_DILUTION_LABEL, MAX_NOTES, MAX_VERIFIER, MIN_VERIFIER, isBrandVerified, nameTaken, sameNumbers, validateBrand } from "@/lib/toxin-checks";
import { concentration, formatUnits } from "@/lib/toxin";
import { emptyBrandForm, factorLevel, parseBrandForm, verifyCheck, type BrandForm } from "@/lib/toxin-form";
import { toFieldText } from "@/lib/num-input";
import type { ToxinBrand } from "@/lib/types";
import { Button, Card, Empty, ErrorNote, Field, Input, Modal, PageSkeleton, Textarea, cx } from "./ui";
import { useToast } from "./toast";
import { ask } from "./confirm";
import { TOUCH } from "./touch";

const toForm = (b: ToxinBrand): BrandForm => ({
  name: b.name, vialUnits: toFieldText(b.vialUnits), unitFactor: toFieldText(b.unitFactor), notes: b.notes ?? "",
  dilutions: b.dilutions.map((d) => ({ label: d.label, ml: toFieldText(d.ml) })),
});

/** Selo de conferência: ícone + texto, nunca só cor. */
function Seal({ b }: { b: ToxinBrand }) {
  return isBrandVerified(b)
    ? <span className="inline-flex items-start gap-1.5 rounded-xs bg-success-soft px-2 py-1 text-sm font-semibold text-success"><ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0" /><span className="break-words">Conferida por {b.verifiedBy} em {dateBR(b.verifiedAt)}</span></span>
    : <span className="inline-flex items-start gap-1.5 rounded-xs bg-warning-soft px-2 py-1 text-sm font-semibold text-warning"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /><span>Falta conferir</span></span>;
}

export function ToxinBrands() {
  const db = useDb();
  const remote = useRemoteState();
  const toast = useToast();
  const [editing, setEditing] = useState<ToxinBrand | "new" | null>(null);
  const [verifying, setVerifying] = useState<ToxinBrand | null>(null);
  if (!db) return <PageSkeleton label="Carregando as marcas" />;

  // Demonstração não tem papéis. Na nuvem só dono e dentista escrevem e conferem (o banco confere de novo).
  const role = remote?.status === "ready" ? remote.session.role : undefined;
  const canEdit = !remote || role === "owner" || role === "dentist";
  const brands = [...(db.toxinBrands ?? [])].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const pending = brands.filter((b) => !isBrandVerified(b)).length;

  const remove = async (b: ToxinBrand) => {
    const ok = await ask({
      title: `Apagar a marca “${b.name}”?`,
      body: "Ela some da calculadora. Planos e orçamentos já feitos não mudam: eles guardam só as doses digitadas em cada ponto, não a marca. Não dá para desfazer.",
      confirmLabel: "Apagar marca", danger: true,
    });
    if (!ok) return;
    try { await api.toxins.deleteBrand(b.id); toast("Marca apagada."); } catch (e) { toast(e instanceof Error ? e.message : "Não foi possível apagar.", "error"); }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <Card className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold">Marcas de toxina da clínica</h2>
            <p className="mt-1 max-w-prose text-[15px] leading-6 text-ink-muted">
              Digite os números exatamente como estão na bula do fabricante. Antes de usar, um dentista precisa conferir cada marca. A calculadora só mostra marcas conferidas.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/hof/calculadora" className="inline-flex h-11 items-center rounded-md border border-border-strong/50 bg-surface-100 px-5 text-[15px] font-semibold hover:bg-surface-300">Abrir a calculadora</Link>
            {canEdit && <Button onClick={() => setEditing("new")}><Plus aria-hidden className="size-4" />Cadastrar marca</Button>}
          </div>
        </div>
        {!canEdit && <p role="note" className="flex items-start gap-2 rounded-md bg-surface-300 px-3 py-2 text-sm"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />Só o dono e o dentista cadastram e conferem marcas. Você pode consultar a lista.</p>}
        {pending > 0 && <p role="status" className="flex items-start gap-2 rounded-md bg-warning-soft px-3 py-2 text-sm font-semibold"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{pending === 1 ? "1 marca ainda não foi conferida e não aparece na calculadora." : `${pending} marcas ainda não foram conferidas e não aparecem na calculadora.`}</p>}
      </Card>

      {!brands.length ? (
        <Card><Empty title="Nenhuma marca cadastrada" body={canEdit ? "Use o botão “Cadastrar marca” no alto da página e digite os números da bula. Depois de cadastrar, um dentista confere e a marca passa a aparecer na calculadora." : "Quando o dono ou um dentista cadastrar as marcas, elas aparecem aqui."} /></Card>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {brands.map((b) => (
            <li key={b.id}>
              <Card as="article" className="h-full space-y-3">
                <div className="space-y-2"><h3 className="break-words text-[17px] font-semibold">{b.name}</h3><Seal b={b} /></div>
                <dl className="divide-y divide-border text-sm">
                  <div className="flex flex-wrap justify-between gap-x-3 py-2"><dt className="text-ink-muted">Unidades por frasco</dt><dd className="font-semibold tabular-nums">{formatUnits(b.vialUnits)}</dd></div>
                  <div className="flex flex-wrap justify-between gap-x-3 py-2"><dt className="text-ink-muted">Fator de equivalência</dt><dd className="font-semibold tabular-nums">{formatUnits(b.unitFactor)}</dd></div>
                  <div className="py-2"><dt className="text-ink-muted">Diluições</dt><dd><ul className="mt-1 space-y-0.5">{b.dilutions.map((d, i) => <li key={i} className="flex flex-wrap justify-between gap-x-3"><span className="break-words">{d.label}</span><span className="font-semibold tabular-nums">{formatUnits(d.ml)} mL</span></li>)}</ul></dd></div>
                  {b.notes && <div className="py-2"><dt className="text-ink-muted">Observações</dt><dd className="mt-1 whitespace-pre-line break-words">{b.notes}</dd></div>}
                </dl>
                {canEdit && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                    {!isBrandVerified(b) && <Button size="sm" variant="primary" className={TOUCH} onClick={() => setVerifying(b)}><ShieldCheck aria-hidden className="size-4" />Marcar como conferida</Button>}
                    <Button size="sm" variant="ghost" className={TOUCH} aria-label={`Editar ${b.name}`} onClick={() => setEditing(b)}><Pencil aria-hidden className="size-4" />Editar</Button>
                    <Button size="sm" variant="secondary" className={cx(TOUCH, "ml-auto border-danger/40 text-danger hover:bg-danger-soft")} aria-label={`Apagar ${b.name}`} onClick={() => void remove(b)}><Trash2 aria-hidden className="size-4" />Apagar</Button>
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}

      {editing && <BrandDialog brand={editing === "new" ? undefined : editing} all={brands} onClose={() => setEditing(null)} />}
      {verifying && <VerifyDialog brand={verifying} onClose={() => setVerifying(null)} />}
    </div>
  );
}

function BrandDialog({ brand, all, onClose }: { brand?: ToxinBrand; all: ToxinBrand[]; onClose: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<BrandForm>(brand ? toForm(brand) : emptyBrandForm());
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsed = parseBrandForm(f, brand?.id);
  const errs = parsed.ok ? null : parsed.errors;
  const taken = nameTaken(all, f.name, brand?.id) ? "Já existe uma marca com esse nome nesta clínica." : undefined;
  const show = <T,>(m: T | undefined) => (tried ? m : undefined);

  // Mudar nome, frasco, diluição ou fator tira a conferência (o banco faz o mesmo).
  let willUnverify = false;
  if (brand && isBrandVerified(brand) && parsed.ok) {
    try { willUnverify = !sameNumbers(brand, validateBrand(parsed.input)); } catch { willUnverify = false; }
  }

  const setDil = (i: number, k: "label" | "ml", v: string) => setF({ ...f, dilutions: f.dilutions.map((d, x) => (x === i ? { ...d, [k]: v } : d)) });
  const submit = async () => {
    setTried(true); setError(null);
    if (!parsed.ok || taken || saving) return;
    setSaving(true);
    try { await api.toxins.saveBrand(parsed.input); toast(brand ? (willUnverify ? "Marca salva. Falta conferir de novo." : "Marca salva.") : "Marca cadastrada. Falta conferir."); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível salvar."); setSaving(false); }
  };

  return (
    <Modal open onClose={onClose} wide title={brand ? "Editar marca" : "Cadastrar marca"} subtitle="Use os números da bula do fabricante."
      footer={<><Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="toxin-brand-form" loading={saving}>Salvar marca</Button></>}>
      <form id="toxin-brand-form" noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {willUnverify && <p role="alert" className="flex items-start gap-2 rounded-md border border-warning bg-warning-soft px-3 py-2 text-sm font-semibold"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />Mudar nome, unidades, diluições ou fator remove a conferência. Um dentista terá de conferir de novo antes de a marca voltar à calculadora.</p>}
        <ErrorNote message={error ?? (tried ? errs?.list : null)} />
        <Field label="Nome da marca" error={show(errs?.name ?? taken)}>{(id, d) => <Input id={id} aria-describedby={d} maxLength={MAX_BRAND_NAME} autoComplete="off" invalid={!!show(errs?.name ?? taken)} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
        <Field label="Unidades por frasco" hint="Como está na bula." error={show(errs?.vialUnits)}>{(id, d) => <Input id={id} aria-describedby={d} inputMode="decimal" autoComplete="off" invalid={!!show(errs?.vialUnits)} value={f.vialUnits} onChange={(e) => setF({ ...f, vialUnits: e.target.value })} />}</Field>

        <fieldset className="space-y-3">
          <legend className="mb-1 text-sm font-semibold">Diluições (de 1 a {MAX_DILUTIONS})</legend>
          <p className="text-sm text-ink-muted">Cada diluição tem um nome (por exemplo, “Padrão”) e quantos mL de diluente vão no frasco.</p>
          {f.dilutions.map((d, i) => (
            <div key={i} className="grid grid-cols-[1fr_6.5rem_auto] items-start gap-2">
              <Field label={`Nome da diluição ${i + 1}`} error={show(errs?.dilutions[i]?.label)}>{(id, dd) => <Input id={id} aria-describedby={dd} maxLength={MAX_DILUTION_LABEL} autoComplete="off" invalid={!!show(errs?.dilutions[i]?.label)} value={d.label} onChange={(e) => setDil(i, "label", e.target.value)} />}</Field>
              <Field label="mL" error={show(errs?.dilutions[i]?.ml)}>{(id, dd) => <Input id={id} aria-describedby={dd} inputMode="decimal" autoComplete="off" invalid={!!show(errs?.dilutions[i]?.ml)} value={d.ml} onChange={(e) => setDil(i, "ml", e.target.value)} />}</Field>
              <Button type="button" variant="ghost" className={cx("mt-2 px-3", TOUCH)} disabled={f.dilutions.length <= 1} aria-label={`Remover a diluição ${i + 1}`} onClick={() => setF({ ...f, dilutions: f.dilutions.filter((_, x) => x !== i) })}><Trash2 aria-hidden className="size-4" /></Button>
            </div>
          ))}
          <Button type="button" variant="secondary" disabled={f.dilutions.length >= MAX_DILUTIONS} onClick={() => setF({ ...f, dilutions: [...f.dilutions, { label: "", ml: "" }] })}><Plus aria-hidden className="size-4" />Adicionar diluição</Button>
        </fieldset>

        <Field label="Fator de equivalência de unidades" error={show(errs?.unitFactor)}
          hint="Deixe 1 se as unidades da marca valem o mesmo que as do seu protocolo. Se não valem, digite quantas unidades desta marca correspondem a 1 unidade do seu protocolo. Se não tiver certeza, peça a um dentista para conferir.">
          {(id, d) => <Input id={id} aria-describedby={d} inputMode="decimal" autoComplete="off" invalid={!!show(errs?.unitFactor)} value={f.unitFactor} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setF({ ...f, unitFactor: e.target.value })} />}
        </Field>
        {factorLevel(f.unitFactor) !== "none" && (
          <p role="note" className={cx("flex items-start gap-2 rounded-md border px-3 py-2 text-sm", factorLevel(f.unitFactor) === "strong" ? "border-danger bg-danger-soft font-semibold" : "border-warning bg-warning-soft")}>
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span>{factorLevel(f.unitFactor) === "strong" ? "Esse fator está muito longe de 1. Confira se não foi engano de digitação e confirme na bula antes de salvar." : "O fator é diferente de 1. Confirme na bula do fabricante que esse valor está certo."}</span>
          </p>
        )}
        <Field label="Observações (opcional)" hint="Não remove a conferência se for a única coisa que mudar." error={show(errs?.notes)}>{(id, d) => <Textarea id={id} aria-describedby={d} maxLength={MAX_NOTES} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />}</Field>
      </form>
    </Modal>
  );
}

/** A pessoa que confere redigita os números da bula (não ficam à vista), digita o próprio nome (nunca pré-preenchido) e assume a responsabilidade. */
function VerifyDialog({ brand, onClose }: { brand: ToxinBrand; onClose: () => void }) {
  const toast = useToast();
  const [by, setBy] = useState("");
  const [checked, setChecked] = useState(false);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false); // a marca mudou: os números mostrados aqui não valem mais
  const [vial, setVial] = useState("");
  const [seen, setSeen] = useState<string[]>([]); // campos que já perderam o foco: só então aparece "não confere"
  const see = (k: string) => setSeen((x) => (x.includes(k) ? x : [...x, k]));
  const [mls, setMls] = useState<string[]>(() => brand.dilutions.map(() => ""));
  const check = verifyCheck(brand, { vialUnits: vial, dilutions: mls });
  const nameBad = by.trim().length < MIN_VERIFIER;
  const missing = [...check.missing, ...(nameBad ? ["digitar o nome de quem está conferindo"] : []), ...(!checked ? ["marcar a caixa de responsabilidade"] : []), ...(stale ? ["fechar e abrir a conferência de novo (a marca mudou)"] : [])];
  const ready = missing.length === 0;
  const mark = (m: string) => (m === "wrong" || m === "invalid" ? "Não confere com o cadastro." : undefined);
  const submit = async () => {
    setTried(true); setError(null);
    if (!ready || saving) return;
    setSaving(true);
    try {
      // Passa o carimbo de edição que ESTA tela mostra: se mudou no meio, o servidor recusa.
      await api.toxins.verifyBrand(brand.id, by.trim(), brand.updatedAt);
      toast("Marca conferida."); onClose();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Não foi possível conferir.";
      if (msg === ERR_BRAND_CHANGED) setStale(true); // os dados já foram recarregados; feche e abra de novo
      setError(msg === ERR_BRAND_CHANGED ? `${msg} Feche esta janela e abra a conferência de novo.` : msg);
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Marcar como conferida" subtitle={brand.name}
      footer={<><Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button><Button type="submit" form="toxin-verify-form" loading={saving} disabled={!ready} aria-describedby="toxin-verify-missing">Confirmar conferência</Button></>}>
      <form id="toxin-verify-form" noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div className="space-y-1 rounded-md bg-surface-300 px-3 py-2 text-sm">
          <p className="font-semibold">Abra a bula do fabricante e digite os números abaixo, sem olhar o cadastro.</p>
          <p>O sistema compara o que você digitar com o que foi cadastrado. Fator de equivalência cadastrado: <strong className="tabular-nums">{formatUnits(brand.unitFactor)}</strong>{brand.unitFactor !== 1 && ", diferente de 1: confirme na bula."}</p>
        </div>
        <ErrorNote message={error} />
        <Field label="Unidades por frasco (na bula)" error={seen.includes("v") ? mark(check.vial) : undefined}>
          {(id, d) => <Input id={id} aria-describedby={d} inputMode="decimal" autoComplete="off" invalid={check.vial === "wrong" || check.vial === "invalid"} value={vial} onBlur={() => see("v")} onChange={(e) => setVial(e.target.value)} />}
        </Field>
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">mL de diluente de cada diluição</legend>
          {brand.dilutions.map((d, i) => (
            <div key={i} className="space-y-1">
              <Field label={`“${d.label}”: mL de diluente`} error={seen.includes(`d${i}`) ? mark(check.dilutions[i]) : undefined}>
                {(id, dd) => <Input id={id} aria-describedby={dd} inputMode="decimal" autoComplete="off" invalid={check.dilutions[i] === "wrong" || check.dilutions[i] === "invalid"} value={mls[i]} onBlur={() => see(`d${i}`)} onChange={(e) => setMls(mls.map((x, k) => (k === i ? e.target.value : x)))} />
                }
              </Field>
              <p className="text-sm text-ink-muted">Concentração: <strong className="tabular-nums text-ink">{formatUnits(concentration({ vialUnits: brand.vialUnits, diluentMl: d.ml, unitFactor: brand.unitFactor }))}</strong> unidades por mL (pelo cadastro)</p>
            </div>
          ))}
        </fieldset>
        <Field label="Nome de quem conferiu" error={tried && nameBad ? "Informe o nome de quem está conferindo." : undefined}>
          {(id, d) => <Input id={id} aria-describedby={d} maxLength={MAX_VERIFIER} autoComplete="off" invalid={tried && nameBad} value={by} onChange={(e) => setBy(e.target.value)} />}
        </Field>
        <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-border-strong bg-surface-100 px-3 py-2 text-sm">
          <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-brand" />
          <span>Conferi todos esses números com a bula do fabricante e me responsabilizo por esta conferência.</span>
        </label>
        <div id="toxin-verify-missing" aria-live="polite" className="text-sm">
          {ready
            ? <p className="flex items-start gap-2 font-semibold text-success"><ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0" />Tudo confere. Já pode confirmar a conferência.</p>
            : <div className="flex items-start gap-2 rounded-md bg-warning-soft px-3 py-2"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /><div><p className="font-semibold">O botão “Confirmar conferência” libera depois de:</p><ul className="list-disc pl-5">{missing.map((m) => <li key={m}>{m}</li>)}</ul></div></div>}
        </div>
      </form>
    </Modal>
  );
}
