"use client";

import { ask } from "@/components/confirm";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Trash2, Plus } from "lucide-react";
import { useDb, api, planTotal, itemTotal, activePatients, PAYMENT_METHODS, regionLabel } from "@/lib/store";
import { ADULT_LOWER, ADULT_UPPER, CHILD_LOWER, CHILD_UPPER, PHASES } from "@/lib/catalog";
import { money, parseMoney, age, dateBR, plural } from "@/lib/format";
import type { PlanItem, OdontogramTeeth, Phase, PaymentMethod, HofFace, HofShape } from "@/lib/types";
import { Button, Card, Segmented, PageSkeleton, Select, Input, Empty, Field, Textarea, cx } from "@/components/ui";
import { Odontogram } from "@/components/odontogram";
import { ToothDialog } from "@/components/tooth-dialog";
import { HofFaceogram } from "@/components/hof-faceogram";
import { HofDialog } from "@/components/hof-dialog";
import { hofRegionLabel, productText, doseSummary } from "@/lib/hof";
import { prepareFacePhoto } from "@/lib/face-photo";
import { HOF_ENABLED, TOXIN_TOOLS } from "@/lib/flags";
import { PatientPicker } from "@/components/patient-picker";
import { PatientForm } from "@/components/patient-form";
import { useAction } from "@/components/toast";
import { sameTeeth } from "@/lib/odontogram";

type Region = "all" | "ur" | "ul" | "ll" | "lr";

export default function Page() {
  return <Suspense fallback={<PageSkeleton />}><PlanEditor /></Suspense>;
}

function PlanEditor() {
  const db = useDb();
  const router = useRouter();
  const params = useSearchParams();
  const run = useAction();
  const [patientId, setPatientId] = useState<string | undefined>(params.get("paciente") ?? undefined);
  const [kind, setKind] = useState<"adult" | "child">("adult");
  const [region, setRegion] = useState<Region>("all");
  // No celular cabem ~8 dentes por linha com área de toque decente: começa por uma região.
  useEffect(() => { if (window.matchMedia("(max-width: 639px)").matches) setRegion("ur"); }, []);
  const [items, setItems] = useState<PlanItem[]>([]);
  // Rascunho do odontograma. Sem rascunho, a tela mostra o que está salvo no paciente (db.odontograms).
  const [draft, setDraft] = useState<{ pid?: string; teeth: OdontogramTeeth } | null>(null);
  const [savingMarks, setSavingMarks] = useState(false);
  const [tooth, setTooth] = useState<number | undefined>();
  const [dialog, setDialog] = useState(false);
  const [newPatient, setNewPatient] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);
  const [discount, setDiscount] = useState("");
  const [discountMode, setDiscountMode] = useState<"brl" | "pct">("brl");
  const [methods, setMethods] = useState<PaymentMethod[]>(["pix", "credit", "debit", "cash"]);
  const [notes, setNotes] = useState("");
  const [hofTab, setHofTab] = useState(false);
  const [hofFace, setHofFace] = useState<HofFace>("female");
  const [hofRegions, setHofRegions] = useState<string[]>([]);
  const [hofShapes, setHofShapes] = useState<HofShape[]>([]);
  const [hofDialog, setHofDialog] = useState(false);
  // Foto do faceograma: o id vai no item; a url local evita depender do link temporário do storage.
  const [hofPhoto, setHofPhoto] = useState<{ id: string; url: string }>();
  const [photoBusy, setPhotoBusy] = useState(false);

  const patient = db?.patients.find((p) => p.id === patientId);
  const saved = patientId ? db?.odontograms?.[patientId] : undefined;
  // Só se marca com paciente escolhido (setMarks trava sem ele); o rascunho vale apenas para o próprio paciente.
  const marks: OdontogramTeeth = draft && draft.pid === patientId ? draft.teeth : saved?.teeth ?? {};
  const marksDirty = draft !== null && !sameTeeth(marks, saved?.teeth);
  const dirty = items.length > 0 || marksDirty;
  const unavailable = !!db?.odontogramsUnavailable;
  const savingRef = useRef(false);
  const draftRef = useRef(draft);
  useEffect(() => { draftRef.current = draft; }, [draft]);

  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
  const [upper, lower] = useMemo(() => {
    const U = kind === "adult" ? ADULT_UPPER : CHILD_UPPER, L = kind === "adult" ? ADULT_LOWER : CHILD_LOWER;
    const half = U.length / 2;
    if (region === "ur") return [U.slice(0, half), []];
    if (region === "ul") return [U.slice(half), []];
    if (region === "lr") return [[], L.slice(0, half)];
    if (region === "ll") return [[], L.slice(half)];
    return [U, L];
  }, [kind, region]);

  if (!db) return <PageSkeleton />;
  const subtotal = planTotal(items);
  const discountCents = Math.min(subtotal, discountMode === "pct" ? Math.round(subtotal * (Number(discount.replace(",", ".")) || 0) / 100) : parseMoney(discount) ?? 0);
  const total = subtotal - discountCents;
  const undefinedCount = items.filter((i) => i.priceCents === undefined).length;

  const planned = new Set(items.flatMap((i) => (i.tooth ? [i.tooth] : [])));
  const openTooth = (n?: number) => { setTooth(n); setDialog(true); };
  const setMarks = (fn: (m: OdontogramTeeth) => OdontogramTeeth) => {
    if (!patientId) return;
    setDraft((d) => ({ pid: patientId, teeth: fn(d && d.pid === patientId ? d.teeth : saved?.teeth ?? {}) }));
  };
  /** Grava o odontograma no paciente. Chamado ao fechar o diálogo do dente, ao gerar o orçamento, ao trocar de paciente e pelo botão. */
  const saveMarks = async (announce = false) => {
    if (!patientId || !marksDirty || unavailable) return true;
    if (savingRef.current) return false; // sem salvar em paralelo; o laço abaixo reenvia o que mudou
    savingRef.current = true;
    setSavingMarks(true);
    let sent = marks, ok = false;
    try {
      for (;;) {
        ok = !!(await run(async () => { await api.odontogram.save(patientId, sent); return true; }, announce ? "Odontograma salvo" : undefined));
        const cur = draftRef.current;
        if (ok && cur && cur.pid === patientId && !sameTeeth(cur.teeth, sent)) { sent = cur.teeth; continue; } // sujou durante o envio
        break;
      }
    } finally { savingRef.current = false; setSavingMarks(false); }
    // só descarta o rascunho se continua igual ao enviado
    if (ok) setDraft((d) => (d && d.pid === patientId && sameTeeth(d.teeth, sent) ? null : d));
    return ok;
  };
  const pickPatient = async (id: string | undefined) => {
    if (id !== patientId && !(await saveMarks())) return; // não perde marcas ao trocar de paciente
    if (id !== patientId) {
      if (items.some((i) => i.hofPhotoId) && !(await ask({ title: "Trocar de paciente?", body: "Os itens de HOF marcados sobre a foto deste paciente saem do plano.", confirmLabel: "Trocar", danger: true }))) return;
      setItems((xs) => xs.filter((x) => !x.hofPhotoId));
      if (hofPhoto) setHofShapes([]);
      setHofPhoto(undefined);
    }
    setPatientId(id);
  };
  /** Marcações só fazem sentido sobre a imagem em que foram feitas: trocar a imagem apaga as ainda não adicionadas. */
  const confirmNewImage = async () => {
    if (hofShapes.length && !(await ask({ title: "Trocar a imagem do rosto?", body: "As marcações que ainda não foram adicionadas ao plano serão apagadas.", confirmLabel: "Trocar", danger: true }))) return false;
    setHofShapes([]);
    return true;
  };
  const sendPhoto = async (file: File) => {
    if (!patientId || !(await confirmNewImage())) return;
    setPhotoBusy(true);
    await run(async () => {
      const photo = await prepareFacePhoto(file, `Foto HOF ${dateBR(new Date().toISOString()).replaceAll("/", "-")}.jpg`);
      const id = await api.patientFiles.add(patientId, photo);
      setHofPhoto({ id, url: URL.createObjectURL(photo) });
      return true;
    });
    setPhotoBusy(false);
  };
  const updateItem = (id: string, patch: Partial<PlanItem>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const generate = async () => {
    setTried(true);
    if (!patientId || !items.length) return;
    if (!(await saveMarks())) return;
    setSaving(true);
    const budgetId = await run(async () => {
      return api.budgetsFromPlan.createBudget({ patientId, kind, validityDays: 30, items, discountCents, paymentMethods: methods, notes: notes || undefined });
    }, "Orçamento gerado.");
    setSaving(false);
    if (budgetId) { setItems([]); setDraft(null); setHofPhoto(undefined); setDiscount(""); setNotes(""); router.push(`/orcamentos?abrir=${budgetId}`); }
  };

  return (
    <div className="space-y-4">
      <Card className="grid justify-items-center gap-3 text-center md:grid-cols-[auto_1fr_auto] md:items-end md:justify-items-stretch md:text-left">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-ink-muted">Dentição</span>
          <Segmented label="Dentição" value={hofTab ? "hof" : kind}
            onChange={(v) => { if (v === "hof") { setHofTab(true); return; } setHofTab(false); setKind(v); setRegion("all"); }}
            options={[{ value: "adult", label: "Permanentes" }, { value: "child", label: "Decíduos" }, ...(HOF_ENABLED && !TOXIN_TOOLS ? [{ value: "hof" as const, label: "HOF" }] : [])]} />
        </div>
        <PatientPicker patients={activePatients(db)} value={patientId} onChange={pickPatient} onCreate={(name) => setNewPatient(name)} invalid={tried && !patientId} />
        {patient && <p className="text-xs text-ink-muted md:pb-3">{age(patient.birthDate) !== undefined ? `${age(patient.birthDate)} anos · ` : ""}{patient.phone ?? "sem telefone"}</p>}
      </Card>
      {tried && !patientId && <p role="alert" className="text-sm text-danger">Escolha ou cadastre o paciente antes de gerar o orçamento.</p>}

      {HOF_ENABLED && hofTab ? (
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold">Faceograma (HOF)</h2>
              <p className="text-xs text-ink-muted">Use a foto do paciente, marque os pontos de aplicação e adicione o procedimento.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {TOXIN_TOOLS && <a href="/hof/calculadora" target="_blank" rel="noopener" className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold text-brand hover:bg-brand-soft sm:min-h-9">Calculadora de toxina<span className="sr-only"> (abre em nova aba)</span></a>}
              <Button size="sm" disabled={(!hofRegions.length && !hofShapes.length) || photoBusy} onClick={() => setHofDialog(true)}><Plus className="size-4" />Adicionar procedimento</Button>
              {!hofRegions.length && !hofShapes.length && <p className="basis-full text-right text-xs text-ink-muted">Marque um ponto no rosto para liberar.</p>}
            </div>
          </div>
          <HofFaceogram face={hofFace} onFace={setHofFace} regions={hofRegions} shapes={hofShapes} onShapes={setHofShapes}
            onToggleRegion={(id) => setHofRegions((xs) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id]))}
            placedShapes={items.filter((i) => i.hof && i.hofPhotoId === hofPhoto?.id).flatMap((i) => i.hofMarks ?? [])}
            photo={{ url: hofPhoto?.url, hasPatient: !!patientId, busy: photoBusy, onFile: (f) => void sendPhoto(f), onRemove: () => void confirmNewImage().then((ok) => { if (ok) setHofPhoto(undefined); }) }} />
        </Card>
      ) : (
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-center gap-3 text-center sm:justify-between sm:text-left">
          <div>
            <h2 className="font-semibold">Odontograma</h2>
            <p className="text-xs text-ink-muted">Selecione um dente (ou use as setas do teclado) e marque a condição.</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {marksDirty
              ? <Button size="sm" onClick={() => saveMarks(true)} loading={savingMarks} disabled={!patientId || unavailable}>Salvar odontograma</Button>
              : saved && <p className="text-xs text-ink-muted">Odontograma salvo em {dateBR(saved.updatedAt)}</p>}
            {!patientId && <p role="status" className="text-xs text-warning">Escolha o paciente para marcar.</p>}
            {unavailable && <p role="alert" className="text-xs text-warning">Atualização pendente no banco: o odontograma não pode ser salvo ainda.</p>}
          </div>
          <Segmented size="sm" label="Região" value={region} onChange={setRegion}
            options={[{ value: "all", label: "Arcada inteira" }, { value: "ur", label: "Sup. direita" }, { value: "ul", label: "Sup. esquerda" }, { value: "ll", label: "Inf. esquerda" }, { value: "lr", label: "Inf. direita" }]} />
        </div>
        <Odontogram upper={upper} lower={lower} marks={marks} planned={planned}
          onConditions={(n, c) => setMarks((m) => ({ ...m, [n]: c }))} onSelect={openTooth} />
      </Card>
      )}

      <div className="sticky top-16 z-20 flex flex-wrap items-center justify-center gap-3 rounded-lg bg-surface-200 p-4 text-center shadow-md sm:justify-between sm:text-left">
        <div>
          <p className="text-xs text-ink-muted">Total do plano · vale por 30 dias</p>
          <p className="text-[22px] font-bold text-success tabular-nums">{money(total)}</p>
          {discountCents > 0 && <p className="text-xs text-ink-muted">{money(subtotal)} − desconto {money(discountCents)}</p>}
          {undefinedCount > 0 && <p className="text-xs text-warning">{undefinedCount} {undefinedCount === 1 ? "item" : "itens"} sem valor</p>}
        </div>
        <div className="flex flex-col items-center gap-1 sm:items-end">
          <Button size="lg" onClick={generate} loading={saving} disabled={!items.length || savingMarks} aria-describedby={items.length && patientId ? undefined : "gerar-dica"}>Gerar orçamento</Button>
          {!items.length ? <p id="gerar-dica" className="text-xs text-ink-muted">Clique num dente e escolha um procedimento para começar.</p>
            : !patientId && <p id="gerar-dica" className="text-xs text-warning">Falta escolher o paciente, no topo da tela.</p>}
        </div>
      </div>

      <section aria-labelledby="itens" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="itens" className="font-semibold">Itens do plano</h2>
          <div className="flex gap-2">
            <Button variant="soft" size="sm" onClick={() => openTooth(undefined)}><Plus className="size-4" />Item sem dente</Button>
            {dirty && <Button variant="secondary" size="sm" onClick={async () => { if (await confirmClear()) { setItems([]); setDraft(null); setHofPhoto(undefined); } }}><Trash2 className="size-4" />Limpar</Button>}
          </div>
        </div>
        {!items.length && <Card><Empty title="Nenhum item ainda" body="Clique num dente do odontograma para registrar o que encontrou e escolher o tratamento." /></Card>}
        {PHASES.map((ph, idx) => {
          const list = items.filter((i) => i.phase === ph.id);
          if (!list.length) return null;
          return (
            <div key={ph.id} className={`rounded-lg p-4 ${ph.tint}`}>
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="font-semibold"><span className="mr-2 inline-grid size-6 place-items-center rounded-full bg-surface-200 text-xs">{idx + 1}</span>{ph.label}</h3>
                <span className="font-semibold tabular-nums">{money(planTotal(list))}</span>
              </div>
              <p className="text-xs text-ink-muted ml-8">{ph.hint}</p>
              <ul className="mt-3 space-y-2">
                {list.map((it) => (
                  <li key={it.id} className="grid gap-2 rounded-md bg-surface-200 p-3 sm:grid-cols-[1fr_120px_64px_150px_auto] sm:items-center">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{it.procedureName}</p>
                      <p className="text-xs text-ink-muted first-letter:uppercase">{it.hof ? [(it.hofRegions ?? []).map(hofRegionLabel).join(", "), ...(TOXIN_TOOLS && doseSummary(it.hofMarks) ? [doseSummary(it.hofMarks)] : [productText(it), it.hofMarks?.length ? `${it.hofMarks.length} marcação(ões)` : ""])].filter(Boolean).join(" · ") : it.tooth ? `Dente ${it.tooth}` : it.region ? regionLabel(it.region) : "Geral"}{(it.quantity ?? 1) > 1 && it.priceCents !== undefined ? ` · ${money(itemTotal(it))}` : ""}</p>
                    </div>
                    <Input aria-label={`Valor unitário de ${it.procedureName}`} inputMode="decimal" placeholder="Valor"
                      defaultValue={it.priceCents !== undefined ? (it.priceCents / 100).toFixed(2).replace(".", ",") : ""}
                      onBlur={(e) => updateItem(it.id, { priceCents: parseMoney(e.target.value) })} />
                    <Input aria-label={`Quantidade de ${it.procedureName}`} type="number" min={1} max={99} value={it.quantity ?? 1}
                      onChange={(e) => updateItem(it.id, { quantity: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })} />
                    <Select aria-label="Etapa" value={it.phase} onChange={(e) => updateItem(it.id, { phase: e.target.value as Phase })}>
                      {PHASES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                    </Select>
                    <button type="button" aria-label={`Remover ${it.procedureName}`} onClick={() => setItems((xs) => xs.filter((x) => x.id !== it.id))}
                      className="justify-self-end rounded-md p-2 text-ink-muted hover:bg-surface-300 hover:text-danger"><Trash2 className="size-4" /></button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>

      {items.length > 0 && (
        <Card className="space-y-4">
          <h2 className="font-semibold">Condições do orçamento</h2>
          <div className="grid gap-3 sm:grid-cols-[auto_200px] sm:items-end">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-ink-muted">Desconto em</span>
              <Segmented size="sm" label="Tipo de desconto" value={discountMode} onChange={(v) => { setDiscountMode(v); setDiscount(""); }} options={[{ value: "brl", label: "R$" }, { value: "pct", label: "%" }]} />
            </div>
            <Field label={discountMode === "brl" ? "Desconto (R$)" : "Desconto (%)"}>{(id) => <Input id={id} inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" />}</Field>
          </div>
          <fieldset>
            <legend className="text-xs font-medium text-ink-muted mb-2">Formas de pagamento aceitas (saem no documento)</legend>
            <div className="flex flex-wrap gap-2">
              {PAYMENT_METHODS.map((m) => {
                const on = methods.includes(m.id);
                return (
                  <button key={m.id} type="button" aria-pressed={on} onClick={() => setMethods((xs) => (on ? xs.filter((x) => x !== m.id) : [...xs, m.id]))}
                    className={cx("rounded-md border h-8 px-3 text-sm", on ? "border-brand bg-brand-soft font-semibold" : "border-border-strong")}>{m.label}</button>
                );
              })}
            </div>
          </fieldset>
          <Field label="Observações no orçamento">{(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: valores para pagamento em até 30 dias" />}</Field>
        </Card>
      )}

      {patient && db.budgets.some((b) => b.patientId === patient.id) && (
        <p className="text-xs text-ink-muted">Este paciente já tem {plural(db.budgets.filter((b) => b.patientId === patient.id).length, "orçamento", "orçamentos")}. Gerar outro cria uma segunda opção — o primeiro não é alterado. Último em {dateBR(db.budgets.filter((b) => b.patientId === patient.id).at(-1)!.presentedAt)}.</p>
      )}

      <ToothDialog
        db={db} tooth={tooth} open={dialog} onClose={() => { setDialog(false); void saveMarks(); }}
        conditions={tooth ? marks[tooth] ?? [] : []}
        onConditions={(c) => tooth && setMarks((m) => ({ ...m, [tooth]: c }))}
        onAdd={(item) => { setItems((xs) => [...xs, item]); setDialog(false); void saveMarks(); }}
      />
      {HOF_ENABLED && hofDialog && (
        <HofDialog db={db} open onClose={() => setHofDialog(false)} photoId={hofPhoto?.id} face={hofFace} regions={hofRegions} marks={hofShapes}
          onAdd={(item) => { setItems((xs) => [...xs, item]); setHofRegions([]); setHofShapes([]); setHofDialog(false); }} />
      )}
      {newPatient !== null && (
        <PatientForm open initial={{ fullName: newPatient }} onClose={() => setNewPatient(null)} onSaved={(id) => void pickPatient(id)} />
      )}
    </div>
  );
}

function confirmClear() {
  return ask({ title: "Limpar este plano?", body: "Todos os itens deste plano e as marcações ainda não salvas são descartados. O odontograma já salvo do paciente continua como está.", confirmLabel: "Limpar plano", danger: true });
}
