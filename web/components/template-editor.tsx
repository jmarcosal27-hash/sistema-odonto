"use client";

import { useState } from "react";
import type { MessageTemplate } from "@/lib/types";
import { api } from "@/lib/store";
import { Modal, Button, Field, Textarea } from "./ui";
import { MESSAGE_VARS_HINT, fillTemplate, type MessageVars } from "@/lib/messages";
import { useToast } from "./toast";

export function TemplateEditor({ template, onClose }: { template: MessageTemplate; onClose: () => void }) {
  const [body, setBody] = useState(template.body);
  const [tried, setTried] = useState(false);
  const toast = useToast();
  return (
    <Modal open onClose={onClose} title={template.kind === "confirmation" ? "Mensagem de confirmação" : "Mensagem de retorno"}
      subtitle={MESSAGE_VARS_HINT}
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button onClick={async () => { setTried(true); if (body.trim().length < 5) return; try { await api.account.updateTemplate({ kind: template.kind, body }); toast("Mensagem salva."); onClose(); } catch (e) { toast(e instanceof Error ? e.message : "Não foi possível salvar.", "error"); } }}>Salvar</Button></>}>
      <Field label="Texto" error={tried && body.trim().length < 5 ? "Escreva a mensagem (mínimo de 5 caracteres)." : undefined}>{(id) => <Textarea id={id} rows={6} value={body} onChange={(e) => setBody(e.target.value)} />}</Field>
    </Modal>
  );
}

/** Mantido por compatibilidade: a regra mora em lib/messages.ts. */
export const fill = (body: string, vars: MessageVars) => fillTemplate(body, vars);
