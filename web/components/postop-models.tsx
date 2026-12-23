"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/store";
import { dateBR, uid } from "@/lib/format";
import { isReviewed } from "@/lib/review";
import { MAX_AREA, MAX_BLOCKS, MAX_INTRO, MAX_NAME } from "@/lib/postop-checks";
import { MAX_BLOCK_TEXT, PERIOD_ORDER, KIND_ORDER, kindLabel, periodLabel } from "@/lib/postop";
import type { Db, PostopBlock, PostopBlockKind, PostopPeriod, PostopTemplate } from "@/lib/types";
import { Badge, Button, ErrorNote, Field, Input, Modal, Select, Textarea } from "./ui";
import { useToast } from "./toast";
import { ask } from "./confirm";

/** Modelos da clínica: ver, revisar, editar, criar e apagar. */
export function PostopModels({ db, readOnly, onClose }: { db: Db; readOnly: boolean; onClose: () => void }) {
  const toast = useToast();
  const [editing, setEditing] = useState<PostopTemplate | "new" | null>(null);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [reviewer, setReviewer] = useState("");
  const list = [...db.postopTemplates].sort((a, b) => a.area.localeCompare(b.area, "pt-BR") || a.name.localeCompare(b.name, "pt-BR"));
  /** Mostra o resultado e devolve true só se deu certo (para o formulário de revisão não fechar em caso de erro). */
  const act = (p: Promise<unknown>, ok: string) => p.then(() => { toast(ok); return true; }, (e: Error) => { toast(e.message, "error"); return false; });

  return (
    <>
      <Modal open={!editing} onClose={onClose} wide title="Modelos de orientação" subtitle="Revise cada modelo antes de usar com pacientes."
        footer={<><Button variant="secondary" disabled={readOnly} onClick={() => setEditing("new")}><Plus className="size-4" />Criar modelo próprio</Button><Button variant="secondary" onClick={onClose}>Fechar</Button></>}>
        {!list.length ? (
          <div className="space-y-3"><p className="text-sm">Nenhum modelo ainda.</p>
            <Button disabled={readOnly} onClick={() => void act(api.postop.seedHouseModels().then((n) => n), "Modelos padrão instalados.")}>Instalar modelos padrão</Button></div>
        ) : (
          <ul className="divide-y divide-border">
            {list.map((t) => (
              <li key={t.id} className="space-y-2 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{t.name} <span className="font-normal text-ink-muted">· {t.area || "Outros"} · {t.blocks.length} itens</span></span>
                  {isReviewed(t) ? <Badge tone="success">Revisado por {t.reviewedBy} em {dateBR(t.reviewedAt!.slice(0, 10))}</Badge> : <Badge tone="warning">Modelo não revisado</Badge>}
                </div>
                {reviewing === t.id ? (
                  <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (!reviewer.trim()) return; void act(api.postop.approveTemplate(t.id, reviewer.trim()), "Modelo marcado como revisado.").then((ok) => { if (ok) setReviewing(null); }); }}>
                    <Field label="Nome de quem revisou" className="min-w-52 flex-1">{(id) => <Input id={id} value={reviewer} maxLength={MAX_NAME} onChange={(e) => setReviewer(e.target.value)} />}</Field>
                    <Button type="submit" disabled={!reviewer.trim() || readOnly}>Confirmar revisão</Button>
                    <Button type="button" variant="secondary" onClick={() => setReviewing(null)}>Cancelar</Button>
                  </form>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(t)}>{readOnly ? "Ver" : "Editar"}</Button>
                    {!isReviewed(t) && <Button size="sm" variant="ghost" disabled={readOnly} onClick={() => { setReviewer(db.profile.professionalName ?? ""); setReviewing(t.id); }}>Marcar como revisado</Button>}
                    <Button size="sm" variant="ghost" disabled={readOnly} aria-label={`Apagar modelo ${t.name}`} onClick={async () => { if (await ask({ title: `Apagar o modelo “${t.name}”?`, body: "As orientações já criadas com ele continuam como estão.", confirmLabel: "Apagar", danger: true })) void act(api.postop.deleteTemplate(t.id), "Modelo apagado."); }}><Trash2 className="size-3.5" />Apagar</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Modal>
      {editing && <TemplateEditor template={editing === "new" ? undefined : editing} readOnly={readOnly} onClose={() => setEditing(null)} />}
    </>
  );
}

function TemplateEditor({ template, readOnly, onClose }: { template?: PostopTemplate; readOnly: boolean; onClose: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(template?.name ?? "");
  const [area, setArea] = useState(template?.area ?? "");
  const [intro, setIntro] = useState(template?.intro ?? "");
  const [blocks, setBlocks] = useState<PostopBlock[]>(template?.blocks ?? []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const patch = (id: string, p: Partial<PostopBlock>) => setBlocks((b) => b.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const save = async () => {
    setBusy(true); setError(null);
    try { await api.postop.saveTemplate({ id: template?.id, key: template?.key, name, area, intro, blocks }); toast(template ? "Modelo salvo." : "Modelo criado."); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : "Não deu para salvar."); }
    finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} wide title={template ? "Editar modelo" : "Novo modelo"}
      footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button onClick={() => void save()} loading={busy} disabled={readOnly}>Salvar modelo</Button></>}>
      <div className="space-y-4">
        {isReviewed(template) && <p className="rounded-md border border-warning bg-warning-soft p-2 text-sm font-semibold">Este modelo está revisado. Se você mudar o conteúdo, ele volta a “Modelo não revisado” até ser revisado de novo.</p>}
        <Field label="Nome do modelo">{(id) => <Input id={id} value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="Área (ex.: Cirurgia)">{(id) => <Input id={id} value={area} maxLength={MAX_AREA} onChange={(e) => setArea(e.target.value)} />}</Field>
        <Field label="Texto de abertura">{(id) => <Textarea id={id} value={intro} maxLength={MAX_INTRO} onChange={(e) => setIntro(e.target.value)} />}</Field>
        <div className="space-y-3">
          <h3 className="text-sm font-semibold">Orientações ({blocks.length}/{MAX_BLOCKS})</h3>
          {blocks.map((b, i) => (
            <div key={b.id} className="space-y-2 rounded-md border border-border p-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label={`Período do item ${i + 1}`}>{(id) => <Select id={id} value={b.period} onChange={(e) => patch(b.id, { period: e.target.value as PostopPeriod })}>{PERIOD_ORDER.map((p) => <option key={p} value={p}>{periodLabel(p)}</option>)}</Select>}</Field>
                <Field label={`Tipo do item ${i + 1}`}>{(id) => <Select id={id} value={b.kind} onChange={(e) => patch(b.id, { kind: e.target.value as PostopBlockKind })}>{KIND_ORDER.map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}</Select>}</Field>
              </div>
              <Field label={`Texto do item ${i + 1}`} hint={`${b.text.trim().length}/${MAX_BLOCK_TEXT} letras`}>{(id, d) => <Textarea id={id} aria-describedby={d} value={b.text} onChange={(e) => patch(b.id, { text: e.target.value })} />}</Field>
              <Button size="sm" variant="ghost" onClick={() => setBlocks((x) => x.filter((y) => y.id !== b.id))}><Trash2 className="size-3.5" />Remover item {i + 1}</Button>
            </div>
          ))}
          <Button variant="secondary" disabled={blocks.length >= MAX_BLOCKS} onClick={() => setBlocks((b) => [...b, { id: uid(), period: "primeiras_24h", kind: "fazer", text: "" }])}><Plus className="size-4" />Adicionar item</Button>
        </div>
        <ErrorNote message={error} />
      </div>
    </Modal>
  );
}
