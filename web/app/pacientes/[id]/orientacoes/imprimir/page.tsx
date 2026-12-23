"use client";

import { Suspense, use } from "react";
import { useSearchParams } from "next/navigation";
import { useDb } from "@/lib/store";
import { dateBR } from "@/lib/format";
import { APP_NAME } from "@/lib/brand";
import { ORIENTACOES } from "@/lib/flags";
import { describeTarget, returnSummary } from "@/lib/postop";
import { MedicationBox, POSTOP_FOOTER, PostopBlocks, reviewInfo } from "@/components/postop-doc";

// Orientações para imprimir ou salvar em PDF pelo navegador. Só documentos entregues.
function Print({ patientId }: { patientId: string }) {
  const rid = useSearchParams().get("r");
  const db = useDb();
  if (!ORIENTACOES) return <p className="p-8">Recurso indisponível.</p>;
  if (!db) return <p className="p-8">Carregando…</p>;
  const r = db.postopRecords.find((x) => x.id === rid && x.patientId === patientId);
  if (!r) return <p className="p-8">Orientação não encontrada.</p>;
  const patient = db.patients.find((p) => p.id === r.patientId);
  const color = db.profile.pdfColor ?? "var(--brand)";
  const cro = r.professionalName && r.professionalName === db.profile.professionalName && db.profile.cro ? `CRO ${db.profile.cro}${db.profile.croUf ? `/${db.profile.croUf}` : ""}` : "";
  const where = describeTarget(r.teeth, r.arches);
  // Entregue: vale o selo copiado na entrega. Rascunho (não entregue): marca "RASCUNHO" sempre, e o botão de imprimir fica desligado.
  const review = reviewInfo(db, r);
  const draftMark = !r.deliveredAt || review.unreviewed;
  return (
    <div className="min-h-dvh bg-surface-200 text-ink" style={{ colorScheme: "light" }}>
      <div className="print:hidden sticky top-0 z-10 flex flex-wrap items-center justify-end gap-3 bg-surface-300 p-3">
        {!r.deliveredAt && <p className="mr-auto text-sm font-semibold">Rascunho: entregue a orientação antes de imprimir.</p>}
        <button onClick={() => window.print()} disabled={!r.deliveredAt} className="inline-flex h-11 items-center rounded-pill bg-brand px-4 text-sm font-semibold text-on-brand disabled:cursor-not-allowed disabled:opacity-50">Imprimir ou salvar PDF</button>
      </div>
      <article className="relative mx-auto flex min-h-[27cm] max-w-3xl flex-col p-8 print:p-0">
        {draftMark && (
          <div aria-hidden className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center overflow-hidden">
            <span className="-rotate-30 whitespace-nowrap text-3xl font-bold uppercase tracking-widest text-ink/10 print:text-black/10 sm:text-4xl">{r.deliveredAt ? "Rascunho · modelo não revisado" : "Rascunho · não entregue"}</span>
          </div>
        )}
        <div className="relative z-10 flex flex-1 flex-col">
          <header className="flex items-start justify-between gap-4 border-b-4 pb-4" style={{ borderColor: color }}>
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- data URL pequeno */}
              {db.profile.logo && <img src={db.profile.logo} alt="" className="h-14 w-auto max-w-32 object-contain" />}
              <div>
                <h1 className="text-xl font-bold" style={{ color }}>{db.profile.clinicName || APP_NAME}</h1>
                {db.profile.contact && <p className="text-sm text-ink-muted">{db.profile.contact}</p>}
              </div>
            </div>
            <div className="text-right text-sm"><p className="font-semibold">Orientações</p><p>{dateBR(r.issuedOn)}</p></div>
          </header>
          <section className="space-y-0.5 py-4 text-sm">
            <p><span className="font-semibold">Paciente:</span> {patient?.fullName ?? "—"}</p>
            <p><span className="font-semibold">Profissional:</span> {r.professionalName || "—"}{cro && ` · ${cro}`}</p>
            <p><span className="font-semibold">Procedimento:</span> {r.procedureLabel}</p>
            {where && <p><span className="font-semibold">Local:</span> {where}</p>}
          </section>
          <div className="flex-1 space-y-5">
            {r.intro.trim() && <p className="whitespace-pre-wrap break-words text-sm">{r.intro}</p>}
            <PostopBlocks blocks={r.blocks} print />
            {r.medication && <MedicationBox text={r.medication} print />}
            {r.returnOn && <p className="break-inside-avoid rounded-md border-2 border-ink p-3 text-base font-bold">Retorno: {returnSummary(r.returnOn, r.returnTime)}</p>}
            {r.note && <p className="whitespace-pre-wrap break-words text-sm"><span className="font-semibold">Observação:</span> {r.note}</p>}
          </div>
          <footer className="mt-8 border-t border-border pt-2 text-center text-[11px] text-ink-muted">{!review.unreviewed && review.by && <p>Modelo revisado por {review.by} em {dateBR((review.at ?? "").slice(0, 10))}.</p>}<p>{POSTOP_FOOTER}</p></footer>
        </div>
      </article>
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense fallback={<p className="p-8">Carregando…</p>}><Print patientId={id} /></Suspense>;
}
