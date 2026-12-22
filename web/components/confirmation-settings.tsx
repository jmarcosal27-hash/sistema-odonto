"use client";

import { MessageSquareDashed } from "lucide-react";
import { useDb } from "@/lib/store";
import { needsConfirmation } from "@/lib/agenda";
import { planConfirmations } from "@/lib/notifications/confirmation";
import { Card } from "@/components/ui";

/**
 * Prévia da confirmação automática. NADA é enviado e nenhuma fila é gravada: mostra o que a regra programaria hoje
 * (e por que o resto ficaria de fora), para a clínica decidir se vale pedir autorização de contato aos pacientes.
 */
export function ConfirmationSettings() {
  const db = useDb();
  if (!db) return null;
  const now = new Date();
  const appts = db.appointments.filter((a) => a.kind !== "personal" && a.time && needsConfirmation(a, now));
  const byPatient = new Map(db.patients.map((p) => [p.id, p]));
  const plan = planConfirmations({ appointments: db.appointments, patients: db.patients.map((p) => ({ id: p.id, phone: p.phone, contactAllowed: p.contactAllowed })), jobs: [], now });
  const noPhone = appts.filter((a) => !byPatient.get(a.patientId ?? "")?.phone).length;
  const noConsent = appts.filter((a) => byPatient.get(a.patientId ?? "")?.phone && byPatient.get(a.patientId ?? "")?.contactAllowed !== true).length;
  return (
    <Card className="space-y-2 p-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><MessageSquareDashed aria-hidden className="size-4" />Confirmação automática (simulação)</h2>
      <p className="text-xs text-ink-muted"><strong className="text-ink">Nada é enviado.</strong> Esta é só a base para uma integração futura com a API oficial do WhatsApp: não há conexão, credencial nem mensagem real. A prévia abaixo mostra o que seria programado agora.</p>
      <ul className="space-y-0.5 text-sm" aria-label="Prévia da programação">
        <li><strong>{plan.create.length}</strong> consulta(s) seriam programadas (a confirmar, com telefone e autorização).</li>
        <li><strong>{noConsent}</strong> ficariam de fora por falta de autorização de contato do paciente (marque na ficha dele).</li>
        <li><strong>{noPhone}</strong> ficariam de fora por falta de telefone.</li>
      </ul>
      <p className="text-xs text-ink-muted">Remarcar substitui a programação antiga; cancelar a consulta cancela a programação; compromisso pessoal nunca é programado.</p>
    </Card>
  );
}
