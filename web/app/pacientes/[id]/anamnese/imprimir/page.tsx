"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useDb } from "@/lib/store";
import { parsePrintQuery } from "@/lib/anamnesis-links";
import { AnamnesisSheet } from "@/components/anamnesis-print";

// Folha A4 da anamnese para imprimir / salvar como PDF pelo navegador (preenchida: ?ficha=, em branco: ?branco=).
// O shell some em rotas /imprimir (components/shell.tsx); a autenticação é a do middleware, como nas demais.
export default function PrintAnamnesis({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const db = useDb();
  const [search, setSearch] = useState<string | null>(null);
  useEffect(() => setSearch(window.location.search), []);
  if (!db || search === null) return <p className="p-8">Carregando…</p>;

  const target = parsePrintQuery(search);
  const patient = db.patients.find((p) => p.id === id);
  const back = `/pacientes/${encodeURIComponent(id)}`;
  const msg = (text: string) => (
    <div className="p-8"><p>{text}</p><Link href={back} className="mt-3 inline-block underline">Voltar ao paciente</Link></div>
  );
  if (!patient) return msg("Paciente não encontrado.");
  if (!target) return msg("Ficha não indicada. Abra a impressão pela anamnese do paciente.");

  let sheet;
  if ("recordId" in target) {
    const record = db.anamnesisRecords.find((r) => r.id === target.recordId && r.patientId === id);
    if (!record) return msg("Ficha de anamnese não encontrada.");
    sheet = <AnamnesisSheet db={db} patient={patient} mode="filled" record={record} />;
  } else {
    const template = db.anamnesisTemplates.find((t) => t.id === target.blankTemplateId);
    if (!template) return msg("Modelo de anamnese não encontrado.");
    sheet = <AnamnesisSheet db={db} patient={patient} mode="blank" template={template} />;
  }

  return (
    <div className="min-h-dvh bg-surface-200 text-ink" style={{ colorScheme: "light" }}>
      <div className="print:hidden sticky top-0 z-20 flex flex-wrap items-center gap-x-4 gap-y-2 bg-surface-300 p-3">
        <Link href={back} className="flex h-11 items-center rounded-pill border border-border px-4 text-sm font-semibold">Voltar</Link>
        <p className="min-w-0 flex-1 basis-64 text-sm">Na janela de impressão, marque &ldquo;Gráficos de plano de fundo&rdquo; e desmarque &ldquo;Cabeçalhos e rodapés&rdquo;.</p>
        <button onClick={() => window.print()} className="h-11 rounded-pill bg-brand px-4 text-sm font-semibold text-on-brand">Imprimir ou salvar PDF</button>
      </div>
      <div className="p-3 print:p-0">{sheet}</div>
    </div>
  );
}
