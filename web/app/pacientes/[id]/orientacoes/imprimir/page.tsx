"use client";

import { Suspense, use, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDb } from "@/lib/store";
import { dateBR } from "@/lib/format";
import { APP_NAME } from "@/lib/brand";
import { ORIENTACOES } from "@/lib/flags";
import { describeTarget, returnSummary } from "@/lib/postop";
import { MedicationBox, POSTOP_FOOTER, PostopBlocks, reviewInfo } from "@/components/postop-doc";

// Orientações para imprimir ou salvar em PDF pelo navegador. Só documentos entregues.
// Mesma folha da anamnese: cabeçalho e rodapé em thead/tfoot (repetem em cada página), marca d'água fixa e "n / N" pelo @page.
function Print({ patientId }: { patientId: string }) {
  const rid = useSearchParams().get("r");
  const db = useDb();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []); // servidor e cliente mostram o mesmo texto na primeira passada
  if (!mounted) return <p className="p-8">Carregando…</p>;
  if (!ORIENTACOES) return <p className="p-8">Recurso indisponível.</p>;
  if (!db) return <p className="p-8">Carregando…</p>;
  const back = `/pacientes/${encodeURIComponent(patientId)}`;
  const r = db.postopRecords.find((x) => x.id === rid && x.patientId === patientId);
  if (!r) return <div className="p-8"><p>Orientação não encontrada.</p><Link href={back} className="mt-3 inline-block underline">Voltar ao paciente</Link></div>;
  const patient = db.patients.find((p) => p.id === r.patientId);
  const color = db.profile.pdfColor ?? "var(--brand)";
  const cro = r.professionalName && r.professionalName === db.profile.professionalName && db.profile.cro ? `CRO ${db.profile.cro}${db.profile.croUf ? `/${db.profile.croUf}` : ""}` : "";
  const where = describeTarget(r.teeth, r.arches);
  // Entregue: vale o selo copiado na entrega. Rascunho (não entregue): marca "RASCUNHO" sempre, e o botão de imprimir fica desligado.
  const review = reviewInfo(db, r);
  const draftMark = !r.deliveredAt || review.unreviewed;
  const css = `
    @page { size: A4; margin: 12mm 12mm 16mm;
      @bottom-right { content: counter(page) " / " counter(pages); font: 9pt sans-serif; color: #111; }
    }
    @media print {
      html, body { background: #fff !important; }
      .po-sheet { max-width: none !important; width: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; }
      .po-sheet thead { display: table-header-group; }
      .po-sheet tfoot { display: table-footer-group; }
      .po-wm { position: fixed !important; top: 38% !important; bottom: auto !important; left: 0 !important; right: 0 !important; height: auto !important; overflow: visible !important; }
    }
    .po-sheet { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  `;
  return (
    <div className="min-h-dvh bg-surface-200 text-ink" style={{ colorScheme: "light" }}>
      <style>{css}</style>
      <div className="print:hidden sticky top-0 z-20 flex flex-wrap items-center gap-x-4 gap-y-2 bg-surface-300 p-3">
        <Link href={back} className="flex h-11 items-center rounded-pill border border-border px-4 text-sm font-semibold">Voltar</Link>
        {!r.deliveredAt
          ? <p className="min-w-0 flex-1 basis-64 text-sm font-semibold">Rascunho: entregue a orientação antes de imprimir.</p>
          : <p className="min-w-0 flex-1 basis-64 text-sm">Na janela de impressão, marque &ldquo;Gráficos de plano de fundo&rdquo; e desmarque &ldquo;Cabeçalhos e rodapés&rdquo;.</p>}
        <button onClick={() => window.print()} disabled={!r.deliveredAt} className="inline-flex h-11 items-center rounded-pill bg-brand px-4 text-sm font-semibold text-on-brand disabled:cursor-not-allowed disabled:opacity-50">Imprimir ou salvar PDF</button>
      </div>
      <article className="po-sheet relative mx-auto max-w-3xl p-4 sm:p-8 print:p-0">
        {draftMark && (
          <div aria-hidden className="po-wm pointer-events-none absolute inset-0 z-10 flex select-none items-center justify-center overflow-hidden">
            <span className="-rotate-30 whitespace-nowrap text-2xl font-bold uppercase tracking-widest text-ink/10 print:text-black/10 sm:text-4xl">{r.deliveredAt ? "Rascunho · modelo não revisado" : "Rascunho · não entregue"}</span>
          </div>
        )}
        <table className="relative z-0 w-full border-collapse">
          <thead>
            <tr><td className="pb-3">
              <header className="flex items-start justify-between gap-4 border-b-4 pb-3" style={{ borderColor: color }}>
                <div className="flex min-w-0 items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- data URL pequeno */}
                  {db.profile.logo && <img src={db.profile.logo} alt="" className="h-14 w-auto max-w-32 object-contain" />}
                  <div className="min-w-0">
                    <h1 className="text-xl font-bold" style={{ color }}>{db.profile.clinicName || APP_NAME}</h1>
                    {db.profile.contact && <p className="text-sm text-ink-muted">{db.profile.contact}</p>}
                  </div>
                </div>
                <div className="shrink-0 text-right text-sm"><p className="font-semibold">Orientações</p><p>{dateBR(r.issuedOn)}</p><p className="max-w-48 truncate font-semibold">{patient?.fullName ?? ""}</p></div>
              </header>
            </td></tr>
          </thead>
          <tfoot>
            <tr><td className="pt-3">
              <footer className="border-t border-border pt-2 text-center text-[11px] text-ink-muted">{!review.unreviewed && review.by && <p>Modelo revisado por {review.by} em {dateBR((review.at ?? "").slice(0, 10))}.</p>}<p>{POSTOP_FOOTER}</p></footer>
            </td></tr>
          </tfoot>
          <tbody>
            <tr><td>
              <section className="space-y-0.5 pb-4 text-sm">
                <p><span className="font-semibold">Paciente:</span> {patient?.fullName ?? "—"}</p>
                <p><span className="font-semibold">Profissional:</span> {r.professionalName || "—"}{cro && ` · ${cro}`}</p>
                <p><span className="font-semibold">Procedimento:</span> {r.procedureLabel}</p>
                {where && <p><span className="font-semibold">Local:</span> {where}</p>}
              </section>
              <div className="space-y-5">
                {r.intro.trim() && <p className="whitespace-pre-wrap break-words text-sm">{r.intro}</p>}
                <PostopBlocks blocks={r.blocks} print />
                {r.medication && <MedicationBox text={r.medication} print />}
                {r.returnOn && <p className="break-inside-avoid rounded-md border-2 border-ink p-3 text-base font-bold">Retorno: {returnSummary(r.returnOn, r.returnTime)}</p>}
                {r.note && <p className="whitespace-pre-wrap break-words text-sm"><span className="font-semibold">Observação:</span> {r.note}</p>}
              </div>
            </td></tr>
          </tbody>
        </table>
      </article>
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Suspense fallback={<p className="p-8">Carregando…</p>}><Print patientId={id} /></Suspense>;
}
