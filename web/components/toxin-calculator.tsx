"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { Check, CircleAlert, Eraser, Info, Plus, Trash2, TriangleAlert } from "lucide-react";
import { useDb } from "@/lib/store";
import { dateBR } from "@/lib/format";
import { parseDecimal } from "@/lib/num-input";
import { brandsUsable } from "@/lib/toxin-checks";
import { calcDose, concentration, formatMl, formatPct, formatUnits, vialPlan, type DilutionInput, type DoseResult, type Syringe } from "@/lib/toxin";
import { loadSyringe, readSyringe, saveSyringe, type SyringeFields } from "@/lib/toxin-syringe";
import { canShowMark, dilutionKey, findDilution, vialLeftover, warningText } from "@/lib/toxin-ui";
import type { ToxinBrand } from "@/lib/types";
import { Button, Card, Field, Input, PageSkeleton, cx } from "./ui";
import { TOUCH } from "./touch";

const MAX_POINTS = 40;

/** Aviso fixo da calculadora: não tem botão de fechar de propósito. */
function FixedNotice() {
  return (
    <p role="note" className="flex items-start gap-3 rounded-lg border border-warning bg-warning-soft px-4 py-3 text-sm leading-6">
      <Info aria-hidden className="mt-0.5 size-5 shrink-0" />
      <span><strong>Ferramenta de apoio ao cálculo.</strong> Confira sempre o resultado com a bula do fabricante e com o seu protocolo. A responsabilidade clínica é do dentista.</span>
    </p>
  );
}

/** Grupo de escolha única com botões grandes (radio nativo escondido: teclado e leitor de tela funcionam sozinhos). */
function Choice<T extends string>({ legend, value, onChange, options }: {
  legend: string; value: T | ""; onChange: (v: T) => void; options: { value: T; title: string; sub?: ReactNode }[];
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-semibold">{legend}</legend>
      <div className="grid gap-2">
        {options.map((o) => {
          const on = value === o.value;
          return (
            <label key={o.value} className={cx("relative flex min-h-14 cursor-pointer items-center gap-3 rounded-md border px-4 py-2 text-left has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus-ring", on ? "border-brand bg-brand-soft" : "border-border-strong bg-surface-100 hover:bg-surface-300")}>
              <input type="radio" name={legend} value={o.value} checked={on} onChange={() => onChange(o.value)} className="sr-only" />
              <span aria-hidden className={cx("grid size-6 shrink-0 place-items-center rounded-full border-2", on ? "border-brand bg-brand text-on-brand" : "border-border-strong")}>{on && <Check className="size-4" />}</span>
              <span className="min-w-0"><span className="block break-words font-semibold">{o.title}</span>{o.sub && <span className="block break-words text-sm text-ink-muted">{o.sub}</span>}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Indica que a escolha foi feita pelo sistema (ícone + texto, nunca só cor). */
function AutoNote({ children }: { children: ReactNode }) {
  return <p className="flex items-start gap-2 rounded-md bg-brand-soft px-3 py-2 text-sm font-semibold"><Info aria-hidden className="mt-0.5 size-4 shrink-0" />{children}</p>;
}

/** Resumo fixo do resultado no celular, logo acima da barra de abas. É aria-hidden de propósito: o cartão "Resultado"
 *  já tem aria-live e anuncia a mesma informação; repetir aqui faria o leitor de tela falar duas vezes. */
function MobileResultBar({ r }: { r: DoseResult }) {
  const ok = canShowMark(r);
  // Portal no body: o <main> tem animação de entrada (transform) e prenderia o "fixed" dentro dele.
  return createPortal(
    <div aria-hidden data-testid="toxin-mobile-bar" className={cx("fixed inset-x-0 bottom-[calc(4rem+1px+env(safe-area-inset-bottom))] z-20 flex min-h-12 items-center justify-center gap-2 border-t-2 px-4 py-2 text-center font-semibold shadow-[0_-6px_16px_-8px_rgba(31,27,46,0.25)] lg:hidden", ok ? "border-brand bg-brand-soft" : "border-danger bg-danger-soft text-danger")}>
      {ok ? <span className="tabular-nums">Risquinho {r.roundedMarks} · {formatMl(r.roundedMl)} mL</span> : <><CircleAlert aria-hidden className="size-5 shrink-0" />Não use este resultado</>}
    </div>,
    document.body,
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <Card className="space-y-3">
      <h2 className="flex items-center gap-2 font-semibold"><span aria-hidden className="grid size-7 place-items-center rounded-full bg-brand text-sm text-on-brand">{n}</span>{title}</h2>
      {children}
    </Card>
  );
}

/** Lista de avisos: ícone + texto, nunca só cor. */
function Warnings({ r }: { r: DoseResult }) {
  if (!r.warnings.length) return null;
  return (
    <ul className="space-y-2">
      {r.warnings.map((w) => (
        <li key={w.code} className="flex items-start gap-2 rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /><span><span className="sr-only">Aviso: </span>{warningText(w, r)}</span>
        </li>
      ))}
    </ul>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2"><dt className="text-sm text-ink-muted">{label}</dt><dd className="text-right font-semibold tabular-nums">{children}</dd></div>;
}

export function ToxinCalculator() {
  const db = useDb();
  const [brandId, setBrandId] = useState("");
  const [dilKey, setDilKey] = useState("");
  const [syr, setSyr] = useState<SyringeFields>({ capacity: "", marks: "" });
  const [syrLoaded, setSyrLoaded] = useState(false);
  const [dose, setDose] = useState("");
  const [planOpen, setPlanOpen] = useState(false);
  const [points, setPoints] = useState<string[]>([""]);

  // A última seringa vem do navegador (só capacidade e risquinhos).
  useEffect(() => {
    const saved = loadSyringe(typeof window === "undefined" ? null : window.localStorage);
    if (saved) setSyr(saved);
    setSyrLoaded(true);
  }, []);
  useEffect(() => { if (syrLoaded) saveSyringe(window.localStorage, syr); }, [syr, syrLoaded]);

  const usable = useMemo(() => brandsUsable(db?.toxinBrands ?? []), [db?.toxinBrands]);
  // Com uma só marca conferida (ou uma só diluição), ela já vem escolhida e a tela avisa que foi automático.
  const chosenBrand = usable.find((b) => b.id === brandId);
  const autoBrand = !chosenBrand && usable.length === 1;
  const brand: ToxinBrand | undefined = chosenBrand ?? (autoBrand ? usable[0] : undefined);
  const chosenDilution = findDilution(brand, dilKey);
  const autoDilution = !chosenDilution && brand?.dilutions.length === 1;
  const dilution = chosenDilution ?? (autoDilution ? brand?.dilutions[0] : undefined);
  const doseBox = useRef<HTMLDivElement>(null);
  const syringeRead = useMemo(() => readSyringe(syr), [syr]);
  const doseN = parseDecimal(dose);
  const doseText = dose.trim();

  const input = useMemo<DilutionInput | null>(() => (brand && dilution ? { vialUnits: brand.vialUnits, diluentMl: dilution.ml, unitFactor: brand.unitFactor } : null), [brand, dilution]);
  const syringe = useMemo<Syringe | null>(() => (syringeRead.ok ? syringeRead.syringe : null), [syringeRead]);
  const result = useMemo(() => (input && syringe && doseN !== null && doseN > 0 ? calcDose(input, syringe, doseN) : null), [input, syringe, doseN]);

  if (!db) return <PageSkeleton label="Carregando a calculadora" />;

  if (!usable.length) {
    const total = db.toxinBrands?.length ?? 0;
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <FixedNotice />
        <Card className="space-y-3 text-center">
          <h2 className="text-lg font-semibold">{total ? "Nenhuma marca conferida ainda" : "Nenhuma marca cadastrada ainda"}</h2>
          <p className="mx-auto max-w-prose text-[15px] leading-6">
            {total
              ? `Você tem ${total} ${total === 1 ? "marca cadastrada" : "marcas cadastradas"}, mas a calculadora só usa marcas conferidas por um dentista.`
              : "Para usar a calculadora, cadastre a marca com os números da bula do fabricante."}{" "}
            Depois de cadastrar, um dentista confere os números e marca a marca como conferida.
          </p>
          <div><Link href="/ajustes/toxinas" className={cx("inline-flex items-center justify-center rounded-md bg-brand px-5 font-semibold text-on-brand hover:bg-brand-hover", "h-11")}>Abrir “Marcas de toxina”</Link></div>
        </Card>
      </div>
    );
  }

  const factorNote = brand && brand.unitFactor !== 1 ? `1 unidade do seu protocolo = ${formatUnits(brand.unitFactor)} unidade(s) desta marca.` : null;
  const missing = [
    !brand && "escolher a marca", brand && !dilution && "escolher a diluição",
    !syringe && "informar a seringa (capacidade e risquinhos)",
    (doseN === null || doseN <= 0) && "digitar a dose desejada",
  ].filter(Boolean) as string[];

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <FixedNotice />
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="space-y-4">
          <Step n={1} title="Marca">
            <Choice legend="Marcas conferidas" value={brand?.id ?? ""} onChange={(id) => { setBrandId(id); setDilKey(""); }}
              options={usable.map((b) => ({ value: b.id, title: b.name, sub: <>Frasco de {formatUnits(b.vialUnits)} unidades · conferida por {b.verifiedBy} em {dateBR(b.verifiedAt)}</> }))} />
            {autoBrand && <AutoNote>Escolhida automaticamente: é a única marca conferida.</AutoNote>}
            <p className="text-sm text-ink-muted">Só aparecem marcas já conferidas. A marca e as unidades do frasco estão no rótulo da caixa e na bula. Para cadastrar ou conferir, use <Link href="/ajustes/toxinas" className="inline-flex min-h-11 items-center px-1 font-semibold text-brand underline">Marcas de toxina</Link>.</p>
          </Step>

          <Step n={2} title="Diluição">
            {brand ? (
              <Choice legend={`Diluições de ${brand.name}`} value={dilution ? dilutionKey(dilution) : ""} onChange={setDilKey}
                options={brand.dilutions.map((d) => ({ value: dilutionKey(d), title: d.label, sub: `${formatUnits(d.ml)} mL de diluente no frasco` }))} />
            ) : <p className="text-sm text-ink-muted">Escolha a marca primeiro.</p>}
            {autoDilution && <AutoNote>Escolhida automaticamente: é a única diluição cadastrada.</AutoNote>}
            <p className="text-sm text-ink-muted">Quantos mL de diluente vão no frasco está na bula. Só as diluições cadastradas e conferidas podem ser usadas.</p>
          </Step>

          <Step n={3} title="Seringa">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Capacidade (mL)" hint="Está escrita na seringa." error={syr.capacity && !syringeRead.ok ? syringeRead.capacityError : undefined}>
                {(id, d) => <Input id={id} aria-describedby={d} inputMode="decimal" autoComplete="off" value={syr.capacity} invalid={!!syr.capacity && !syringeRead.ok && !!syringeRead.capacityError} onChange={(e) => setSyr({ ...syr, capacity: e.target.value })} />}
              </Field>
              <Field label="Risquinhos" hint="Ex.: seringa de 1 mL com 100 risquinhos." error={syr.marks && !syringeRead.ok ? syringeRead.marksError : undefined}>
                {(id, d) => <Input id={id} aria-describedby={d} inputMode="numeric" autoComplete="off" value={syr.marks} invalid={!!syr.marks && !syringeRead.ok && !!syringeRead.marksError} onChange={(e) => setSyr({ ...syr, marks: e.target.value })} />}
              </Field>
            </div>
            <p className="text-sm text-ink-muted">Olhe a seringa que você vai usar: quantos mL ela comporta e quantos risquinhos tem no total. A última seringa usada fica guardada neste aparelho (só a seringa, nunca dose nem paciente).</p>
          </Step>

          <Step n={4} title="Dose desejada">
            <div ref={doseBox} className="flex items-start gap-2">
              <Field className="min-w-0 flex-1" label="Unidades do seu protocolo" error={doseText && doseN === null ? "Digite só números, como 4 ou 2,5." : doseText && doseN === 0 ? "A dose precisa ser maior que zero." : undefined} hint={factorNote ?? "É a dose que o seu protocolo manda aplicar. Ex.: 4."}>
                {(id, d) => <Input id={id} aria-describedby={d} inputMode="decimal" autoComplete="off" placeholder="ex.: 4" className="h-14 text-2xl font-semibold tabular-nums" value={dose} invalid={!!doseText && (doseN === null || doseN === 0)} onChange={(e) => setDose(e.target.value)} />}
              </Field>
              <Button type="button" variant="secondary" className={cx("mt-2 h-14 shrink-0", TOUCH)} disabled={!dose} onClick={() => { setDose(""); doseBox.current?.querySelector("input")?.focus(); }}><Eraser aria-hidden className="size-4" />Limpar dose</Button>
            </div>
          </Step>
        </div>

        <div className="space-y-4 lg:sticky lg:top-20">
          <Card className="space-y-3">
            <h2 className="font-semibold">Resultado</h2>
            <div aria-live="polite" aria-atomic="true" className="space-y-3">
              {!result ? (
                <p className="text-sm text-ink-muted">{missing.length ? `Falta ${missing.join(", ")}.` : "Calculando…"}</p>
              ) : (
                <ResultView r={result} syringe={syringe as Syringe} input={input as DilutionInput} brand={brand as ToxinBrand} />
              )}
            </div>
          </Card>
        </div>
      </div>

      {result && <><MobileResultBar r={result} /><div aria-hidden className="h-14 lg:hidden" /></>}

      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="font-semibold">Plano de frasco (opcional)</h2><p className="text-sm text-ink-muted">Some vários pontos para saber quantos frascos serão necessários. Nada é guardado.</p></div>
          <Button variant="secondary" aria-expanded={planOpen} onClick={() => setPlanOpen((v) => !v)}>{planOpen ? "Esconder" : "Abrir plano de frasco"}</Button>
        </div>
        {planOpen && <VialPlan input={input} syringe={syringe} brand={brand} points={points} setPoints={setPoints} />}
      </Card>
    </div>
  );
}

function ResultView({ r, syringe, input, brand }: { r: DoseResult; syringe: Syringe; input: DilutionInput; brand: ToxinBrand }) {
  const conc = concentration(input);
  const factor = brand.unitFactor;
  const showMark = canShowMark(r); // = r.ok && !r.blocking
  return (
    <>
      {showMark ? (
        <div className="rounded-lg border-2 border-brand bg-brand-soft px-4 py-4 text-center">
          <p className="text-sm font-semibold">Puxe a seringa até o risquinho</p>
          <p className="text-6xl font-bold leading-tight tabular-nums">{r.roundedMarks}</p>
          <p className="text-sm">de {syringe.marks} risquinhos · volume de <strong className="tabular-nums">{formatMl(r.roundedMl)} mL</strong></p>
          <p className="text-sm">entrega <strong className="tabular-nums">{formatUnits(r.roundedBrandUnits)} un. da marca</strong> · diferença <strong className="tabular-nums">{formatPct(r.errorPct)}</strong></p>
        </div>
      ) : r.ok ? (
        <p role="alert" className="flex items-start gap-2 rounded-lg border-2 border-danger bg-danger-soft px-4 py-3 font-semibold text-danger">
          <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />Não use este resultado como está. Leia os avisos abaixo e corrija a dose, a diluição ou a seringa.
        </p>
      ) : null}
      <Warnings r={r} />
      {r.ok && (
        <dl className="divide-y divide-border rounded-md border border-border px-3">
          {showMark && <Row label="Dose real depois de arredondar">{formatUnits(r.roundedBrandUnits)} un. da marca{factor !== 1 && <span className="block text-xs font-normal text-ink-muted">≈ {formatUnits(r.roundedBrandUnits / factor)} un. do seu protocolo</span>}</Row>}
          <Row label="Diferença por arredondar ao risquinho">{formatPct(r.errorPct)}</Row>
          <Row label="Concentração">{formatUnits(conc)} un. da marca por mL</Row>
          {showMark && <Row label="Valor exato, sem arredondar">{formatUnits(r.marks)} risquinhos · {formatMl(r.ml)} mL · {formatUnits(r.brandUnits)} un. da marca</Row>}
        </dl>
      )}
    </>
  );
}

function VialPlan({ input, syringe, brand, points, setPoints }: {
  input: DilutionInput | null; syringe: Syringe | null; brand: ToxinBrand | undefined; points: string[]; setPoints: (p: string[]) => void;
}) {
  const parsed = points.map((p) => ({ text: p.trim(), n: parseDecimal(p) }));
  const filled = parsed.filter((p) => p.text);
  const invalid = parsed.map((p) => !!p.text && (p.n === null || p.n <= 0));
  const anyInvalid = invalid.some(Boolean);
  const plan = useMemo(() => (input && syringe && !anyInvalid && filled.length ? vialPlan(input, syringe, filled.map((p) => p.n as number)) : null), [input, syringe, anyInvalid, filled]);
  if (!input || !syringe) return <p className="text-sm text-ink-muted">Escolha marca, diluição e seringa acima para usar o plano.</p>;
  const set = (i: number, v: string) => setPoints(points.map((p, k) => (k === i ? v : p)));
  const left = plan && brand && plan.allOk && plan.vialsNeeded !== null ? vialLeftover(plan.totalBrandUnits, plan.vialsNeeded, brand.vialUnits) : 0;
  const slot = parsed.map((p, i) => (p.text ? parsed.slice(0, i).filter((q) => q.text).length : -1));
  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {points.map((p, i) => {
          const pr = slot[i] >= 0 ? plan?.perPoint[slot[i]] : undefined;
          return (
            <li key={i} className="space-y-1">
              <div className="flex items-start gap-2">
                <Field label={`Ponto ${i + 1} (unidades)`} className="flex-1" error={invalid[i] ? "Digite só números maiores que zero." : undefined}>
                  {(id, d) => <Input id={id} aria-describedby={d} inputMode="decimal" autoComplete="off" value={p} invalid={invalid[i]} onChange={(e) => set(i, e.target.value)} />}
                </Field>
                <Button type="button" variant="ghost" className={cx("mt-2 shrink-0", TOUCH)} disabled={points.length === 1 && !p} aria-label={`Remover ponto ${i + 1}`} onClick={() => setPoints(points.length > 1 ? points.filter((_, x) => x !== i) : [""])}><Trash2 aria-hidden className="size-4" /></Button>
              </div>
              {pr && (
                <p className="text-sm tabular-nums">
                  {canShowMark(pr) ? <>Risquinho <strong>{pr.roundedMarks}</strong> · {formatMl(pr.roundedMl)} mL · erro {formatPct(pr.errorPct)}</> : <span className="font-semibold text-danger">Não use este ponto como está.</span>}
                  {pr.warnings.map((w) => <span key={w.code} className="mt-1 flex items-start gap-1.5 font-semibold text-danger"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /><span>{warningText(w, pr)}</span></span>)}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <Button type="button" variant="secondary" disabled={points.length >= MAX_POINTS} onClick={() => setPoints([...points, ""])}><Plus aria-hidden className="size-4" />Adicionar ponto</Button>
      <div aria-live="polite" className="rounded-md border border-border px-3 py-2">
        {anyInvalid ? <p className="flex items-start gap-2 text-sm font-semibold text-danger"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />Corrija os pontos marcados: sem isso o total não é calculado.</p>
          : !plan ? <p className="text-sm text-ink-muted">Digite a dose de cada ponto para ver o total.</p>
          : !plan.allOk ? (
            <div role="alert" className="space-y-1 text-sm font-semibold text-danger">
              <p className="flex items-start gap-2"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />Não é possível confiar na contagem de frascos: {plan.invalidCount > 0 ? `${plan.invalidCount} ${plan.invalidCount === 1 ? "ponto não pôde ser calculado" : "pontos não puderam ser calculados"}` : ""}{plan.invalidCount > 0 && plan.blockedCount > 0 ? " e " : ""}{plan.blockedCount > 0 ? `${plan.blockedCount} ${plan.blockedCount === 1 ? "ponto está marcado" : "pontos estão marcados"} como “não use”` : ""}.</p>
              <p className="font-normal text-ink">Corrija os pontos com aviso (ou remova-os) para ver o total e os frascos.  O total e a quantidade de frascos só aparecem quando todos os pontos estão sem aviso.</p>
            </div>
          ) : (
            <dl className="divide-y divide-border">
              <Row label="Total desejado">{formatUnits(plan.totalBrandUnits)} un. da marca</Row>
              <Row label="Total realmente entregue pela seringa">{formatUnits(plan.deliveredBrandUnits)} un. da marca</Row>
              <Row label="Frascos necessários">{plan.vialsNeeded}</Row>
              <Row label="Sobra no último frasco">{formatUnits(left)} un. da marca</Row>
            </dl>
          )}
      </div>
    </div>
  );
}
