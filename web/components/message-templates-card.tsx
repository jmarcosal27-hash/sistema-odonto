"use client";

import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { api, useDb } from "@/lib/store";
import { MESSAGE_VARS, MESSAGE_VARS_HINT, fillTemplate, unknownVars } from "@/lib/messages";
import type { MessageTemplate } from "@/lib/types";
import { Button, Card, Field, Textarea } from "./ui";
import { useToast } from "./toast";

const KINDS: { kind: MessageTemplate["kind"]; title: string; used: string }[] = [
  { kind: "confirmation", title: "Confirmação de consulta", used: "usada em Agenda > Confirmar" },
  { kind: "recall", title: "Lembrete de retorno", used: "usada em Agenda > Retornos" },
];

/** Modelos de mensagem num lugar só. O envio é por link do WhatsApp (wa.me): a pessoa clica e envia; não há envio automático. */
export function MessageTemplatesCard() {
  const db = useDb();
  const toast = useToast();
  const [draft, setDraft] = useState<Partial<Record<MessageTemplate["kind"], string>>>({});
  if (!db) return null;
  return (
    <Card className="space-y-4">
      <div>
        <h2 className="font-semibold flex items-center gap-2"><MessageCircle aria-hidden className="size-4" />Mensagens de WhatsApp</h2>
        <p className="text-sm text-ink-muted">{MESSAGE_VARS_HINT} O sistema abre o WhatsApp com a mensagem pronta; você confere e envia. Envio automático ainda não está disponível.</p>
      </div>
      {KINDS.map(({ kind, title, used }) => {
        const saved = db.templates.find((t) => t.kind === kind)?.body ?? "";
        const body = draft[kind] ?? saved;
        const unknown = unknownVars(body);
        const dirty = body !== saved;
        return (
          <div key={kind} className="space-y-2">
            <Field label={title} hint={used} error={unknown.length ? `Variável desconhecida: ${unknown.join(", ")}. Use ${MESSAGE_VARS.map((v) => `{${v}}`).join(", ")}.` : undefined}>
              {(id, d) => <Textarea id={id} aria-describedby={d} rows={3} value={body} onChange={(e) => setDraft({ ...draft, [kind]: e.target.value })} />}
            </Field>
            <p className="rounded-md bg-surface-300 px-3 py-2 text-xs text-ink-muted"><span className="font-semibold">Prévia: </span>{fillTemplate(body, { nome: "Marina", data: "12/03", hora: "09:00", profissional: db.profile.professionalName ?? "Dra. Camila" })}</p>
            <div className="flex justify-end">
              <Button size="sm" disabled={!dirty || body.trim().length < 5 || unknown.length > 0} onClick={async () => {
                try { await api.account.updateTemplate({ kind, body: body.trim() }); setDraft((d) => { const n = { ...d }; delete n[kind]; return n; }); toast("Mensagem salva."); }
                catch (e) { toast(e instanceof Error ? e.message : "Não foi possível salvar.", "error"); }
              }}>Salvar</Button>
            </div>
          </div>
        );
      })}
    </Card>
  );
}
