"use client";

import { useState } from "react";
import { AlertTriangle, Boxes, Plus } from "lucide-react";
import { api, useDb } from "@/lib/store";
import { todayISO, dateBR } from "@/lib/format";
import { alerts, daysToExpire, isExpired, lotBalance, productBalance, suggestLot, type Product } from "@/lib/inventory";
import { Badge, Button, Card, Empty, Field, Input, Modal, PageSkeleton, Segmented } from "@/components/ui";
import { useAction } from "@/components/toast";

const KIND = { in: "Entrada", out: "Saída", adjust: "Ajuste" } as const;

export default function Page() {
  const db = useDb();
  const run = useAction();
  const today = todayISO();
  const [dlg, setDlg] = useState<null | { t: "product"; p?: Product } | { t: "lot"; productId: string } | { t: "move"; lotId: string }>(null);
  if (!db) return <PageSkeleton />;
  const list = alerts(db.inventoryProducts, db.inventoryLots, db.inventoryMovements, today);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-xl font-semibold"><Boxes aria-hidden className="size-5" />Estoque</h1>
        <Button onClick={() => setDlg({ t: "product" })}><Plus aria-hidden className="size-4" />Novo material</Button>
      </div>
      {list.length > 0 && (
        <Card as="section" className="space-y-1 p-3">
          <h2 className="sr-only">Alertas do estoque</h2>
          {list.map((a, i) => <p key={i} className="flex items-start gap-2 text-sm"><AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" /><span><strong>{a.kind === "low" ? "Estoque baixo" : a.kind === "expired" ? "Vencido" : "A vencer"}:</strong> {a.text}</span></p>)}
        </Card>
      )}
      {db.inventoryProducts.length === 0 ? <Card><Empty title="Nenhum material cadastrado" body="Cadastre um material, depois registre a entrada por lote com validade." /></Card> : db.inventoryProducts.map((p) => {
        const lots = db.inventoryLots.filter((l) => l.productId === p.id);
        const bal = productBalance(db.inventoryLots, db.inventoryMovements, p.id, today);
        const expiredQty = productBalance(db.inventoryLots, db.inventoryMovements, p.id) - bal;
        const next = suggestLot(db.inventoryLots, db.inventoryMovements, p.id, today);
        return (
          <Card key={p.id} className="space-y-2 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="font-semibold">{p.name}{!p.active && <span className="ml-2 text-xs font-normal text-ink-muted">(inativo)</span>}</h2><p className="text-sm text-ink-muted">Saldo utilizável: <strong className="tabular-nums text-ink">{bal}</strong> {p.unit}{expiredQty > 0 ? ` (+${expiredQty} vencido, não usar)` : ""} · mínimo {p.minStock}{next ? ` · usar primeiro: lote ${next.code}` : ""}</p></div>
              <span className="flex gap-2"><Button size="sm" variant="ghost" onClick={() => setDlg({ t: "product", p })}>Editar</Button><Button size="sm" onClick={() => setDlg({ t: "lot", productId: p.id })}>Entrada de lote</Button></span>
            </div>
            {lots.length > 0 && (
              <ul className="divide-y divide-border rounded-md border border-border">
                {lots.map((l) => { const b = lotBalance(db.inventoryMovements, l.id); const d = daysToExpire(l, today); return (
                  <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm">
                    <span className="w-28 font-semibold">Lote {l.code}</span>
                    <span className="tabular-nums">{b} {p.unit}</span>
                    <span className="text-ink-muted">{l.expiresOn ? `validade ${dateBR(l.expiresOn)}` : "sem validade"}</span>
                    {isExpired(l, today) ? <Badge>Vencido</Badge> : d !== null && d <= 30 ? <Badge>{d === 0 ? "Vence hoje" : `Vence em ${d} d`}</Badge> : null}
                    <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setDlg({ t: "move", lotId: l.id })}>Movimentar</Button>
                  </li>); })}
              </ul>
            )}
          </Card>
        );
      })}
      {dlg?.t === "product" && <ProductDialog p={dlg.p} onClose={() => setDlg(null)} run={run} />}
      {dlg?.t === "lot" && <LotDialog productId={dlg.productId} onClose={() => setDlg(null)} run={run} />}
      {dlg?.t === "move" && <MoveDialog lotId={dlg.lotId} onClose={() => setDlg(null)} run={run} />}
    </div>
  );
}

type Run = ReturnType<typeof useAction>;
const num = (s: string) => (s.trim() === "" ? NaN : Number(s));

function ProductDialog({ p, onClose, run }: { p?: Product; onClose: () => void; run: Run }) {
  const [name, setName] = useState(p?.name ?? ""); const [unit, setUnit] = useState(p?.unit ?? "un"); const [min, setMin] = useState(String(p?.minStock ?? 0)); const [active, setActive] = useState(p?.active ?? true);
  return (
    <Modal open onClose={onClose} title={p ? "Editar material" : "Novo material"} footer={<><span /><span className="flex gap-2"><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={async () => { if (await run(async () => { await api.inventory.saveProduct({ id: p?.id, name, unit, minStock: num(min), active }); return true; }, "Material salvo.")) onClose(); }}>Salvar</Button></span></>}>
      <div className="space-y-3">
        <Field label="Nome">{(id) => <Input id={id} autoFocus value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="Unidade" hint="Menor unidade que você conta: un, tubete, caixa…">{(id, d) => <Input id={id} aria-describedby={d} value={unit} onChange={(e) => setUnit(e.target.value)} />}</Field>
        <Field label="Estoque mínimo" hint="Número inteiro. Abaixo disso aparece o alerta.">{(id, d) => <Input id={id} aria-describedby={d} inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value)} />}</Field>
        {p && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={active} onChange={(e) => setActive(e.target.checked)} />Material ativo</label>}
      </div>
    </Modal>
  );
}

function LotDialog({ productId, onClose, run }: { productId: string; onClose: () => void; run: Run }) {
  const [code, setCode] = useState(""); const [exp, setExp] = useState(""); const [qty, setQty] = useState("");
  return (
    <Modal open onClose={onClose} title="Entrada de lote" footer={<><span /><span className="flex gap-2"><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={async () => { if (await run(async () => { await api.inventory.addLot({ productId, code, expiresOn: exp || undefined, qty: num(qty) }); return true; }, "Lote registrado.")) onClose(); }}>Registrar entrada</Button></span></>}>
      <div className="space-y-3">
        <Field label="Código do lote">{(id) => <Input id={id} autoFocus value={code} onChange={(e) => setCode(e.target.value)} />}</Field>
        <Field label="Validade (opcional)">{(id) => <Input id={id} type="date" value={exp} onChange={(e) => setExp(e.target.value)} />}</Field>
        <Field label="Quantidade recebida">{(id) => <Input id={id} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />}</Field>
      </div>
    </Modal>
  );
}

function MoveDialog({ lotId, onClose, run }: { lotId: string; onClose: () => void; run: Run }) {
  const db = useDb()!;
  const lot = db.inventoryLots.find((l) => l.id === lotId)!;
  const [kind, setKind] = useState<"in" | "out" | "adjust">("out"); const [qty, setQty] = useState(""); const [reason, setReason] = useState(""); const [sign, setSign] = useState<"-" | "+">("-");
  const n = num(qty);
  // O sinal é pelo tipo: entrada +, saída −; no ajuste a pessoa escolhe. Quantidade digitada é sempre positiva.
  const signed = kind === "in" ? n : kind === "out" ? -n : sign === "-" ? -n : n;
  return (
    <Modal open onClose={onClose} title={`Movimentar lote ${lot.code}`} subtitle={`Saldo atual: ${lotBalance(db.inventoryMovements, lot.id)}`} footer={<><span /><span className="flex gap-2"><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={async () => { if (await run(async () => { await api.inventory.move({ lotId, kind, qty: signed, reason }); return true; }, "Movimentação registrada.")) onClose(); }}>Registrar</Button></span></>}>
      <div className="space-y-3">
        <Segmented label="Tipo" value={kind} onChange={setKind} options={(Object.keys(KIND) as (keyof typeof KIND)[]).map((k) => ({ value: k, label: KIND[k] }))} />
        {kind === "adjust" && <Segmented label="Sentido do ajuste" value={sign} onChange={setSign} options={[{ value: "-", label: "Tirar do saldo" }, { value: "+", label: "Somar ao saldo" }]} />}
        <Field label="Quantidade">{(id) => <Input id={id} autoFocus inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />}</Field>
        <Field label={kind === "adjust" ? "Justificativa (obrigatória)" : "Motivo (opcional)"}>{(id) => <Input id={id} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        <p className="text-xs text-ink-muted">Erros se corrigem com um novo ajuste: o histórico nunca é editado.</p>
      </div>
    </Modal>
  );
}
