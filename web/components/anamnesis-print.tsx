"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { age, dateBR } from "@/lib/format";
import { APP_NAME } from "@/lib/brand";
import { ANAMNESIS_CHOICES, choiceOf } from "@/lib/catalog";
import { buildSummary, groupBySection, templateReviewState } from "@/lib/anamnesis-model";
import { revisionNumber } from "@/lib/anamnesis-links";
import { ANAMNESE_AVISO_DADOS, ANAMNESE_DECLARACAO } from "@/lib/content/anamnese-padrao";
import { api } from "@/lib/store";
import { signatureName } from "@/lib/hof-map";
import type { AnamnesisQuestion, AnamnesisRecord, AnamnesisSummaryKey, AnamnesisTemplate, Db, Patient } from "@/lib/types";

type Props = { db: Db; patient: Patient } & (
  | { mode: "filled"; record: AnamnesisRecord; template?: undefined }
  | { mode: "blank"; template: AnamnesisTemplate; record?: undefined }
);

const choiceLabel = (v?: string) => ANAMNESIS_CHOICES.find((c) => c.value === v)?.label ?? "";
const timeBR = (iso?: string) => (iso && iso.length > 10 ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "");

const LINE = "block h-6 border-b border-ink/70";

function Lines({ n }: { n: number }) {
  return <div aria-hidden>{Array.from({ length: n }, (_, i) => <span key={i} className={LINE} />)}</div>;
}

function BlankChoices({ yesno }: { yesno: boolean }) {
  if (!yesno) return <Lines n={1} />;
  return (
    <span className="whitespace-nowrap font-semibold">
      {["Sim", "Não", "Não sei"].map((l) => <span key={l} className="mr-3">☐ {l}</span>)}
    </span>
  );
}

/**
 * Folha A4 da anamnese, preenchida ou em branco. Cabeçalho (thead) e rodapé (tfoot) de tabela se repetem
 * em cada página impressa; a numeração "n / N" vem do @page. Só informa o que foi declarado.
 */
export function AnamnesisSheet(props: Props) {
  const { db, patient, mode } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  // Em tela estreita a prévia da folha A4 (210 mm) é reduzida para caber, em vez de rolar na horizontal. A impressão ignora o zoom.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const fit = () => setZoom(Math.min(1, Math.max(0.3, el.clientWidth / (210 * 96 / 25.4))));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const blank = mode === "blank";
  const record = props.record;
  const signatureId = record ? db.patientFiles.find((f) => f.patientId === patient.id && f.name === signatureName(record.id))?.id : undefined;
  const [signature, setSignature] = useState<string>();
  useEffect(() => { if (signatureId) api.patientFiles.url(signatureId).then(setSignature, () => setSignature(undefined)); }, [signatureId]);
  const template = blank ? props.template : db.anamnesisTemplates.find((t) => t.id === record!.templateId);
  const templateName = blank ? props.template.name : record!.templateName;
  const color = db.profile.pdfColor ?? "var(--brand)";
  const draftModel = template ? templateReviewState(template) === "draft" : false;

  const tplQ = new Map((template?.questions ?? []).map((q) => [q.id, q]));
  const questions: AnamnesisQuestion[] = blank
    ? props.template.questions
    : record!.answers.map((a) => ({ id: a.questionId, text: a.text, kind: a.kind, alert: a.alert, section: tplQ.get(a.questionId)?.section, help: tplQ.get(a.questionId)?.help }));
  const answerOf = new Map((record?.answers ?? []).map((a) => [a.questionId, a]));
  const summaryKeys: Record<string, AnamnesisSummaryKey> = {};
  for (const q of template?.questions ?? []) if (q.summaryKey) summaryKeys[q.id] = q.summaryKey;
  const summary = buildSummary(record?.answers ?? [], summaryKeys);
  const hasSummary = blank ? false : summary.items.length > 0 || summary.pendingKeys.length > 0;
  const groups = groupBySection(questions);

  const rev = record ? revisionNumber(db.anamnesisRecords, record) : 0;
  const years = age(patient.birthDate);
  const cro = db.profile.cro ? `CRO ${db.profile.cro}${db.profile.croUf ? `/${db.profile.croUf}` : ""}` : "";
  const proName = db.profile.professionalName || "Profissional";
  const clinic = db.profile.clinicName || APP_NAME;
  const collectedAt = record ? record.completedAt ?? record.createdAt : undefined;
  const footerText = `Modelo ${templateName}. Esta ficha registra informações declaradas e não é consentimento para procedimento, nem prontuário completo.`;

  const css = `
    @page { size: A4; margin: 12mm 12mm 16mm;
      @bottom-right { content: counter(page) " / " counter(pages); font: 9pt sans-serif; color: #111; }
    }
    @media print {
      html, body { background: #fff !important; }
      .anam-sheet { width: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; box-shadow: none !important; }
      .anam-sheet thead { display: table-header-group; }
      .anam-sheet tfoot { display: table-footer-group; }
      .anam-sheet { zoom: 1 !important; }
      .anam-wm { position: fixed !important; top: 42% !important; }
      .anam-above { position: relative; z-index: 20; background: #fff; }
    }
    .anam-sheet { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .anam-q { break-inside: avoid; page-break-inside: avoid; }
    .anam-sec h2 { break-after: avoid; page-break-after: avoid; }
    .anam-keep { break-inside: avoid; page-break-inside: avoid; }
  `;

  return (
    <div ref={wrapRef} className="anam-wrap overflow-x-auto pb-6 print:overflow-visible print:pb-0">
      <style>{css}</style>
      <div
        className="anam-sheet relative mx-auto box-border bg-white p-[12mm] text-[9.5pt] leading-snug text-black shadow-lg print:shadow-none"
        style={{ width: "210mm", minHeight: "297mm", colorScheme: "light", zoom, "--sheet-accent": color } as CSSProperties}
      >
        {draftModel && (
          <div aria-hidden className="anam-wm pointer-events-none absolute inset-x-0 top-[45%] z-10 select-none text-center text-[26pt] font-bold uppercase tracking-wide text-black/10" style={{ transform: "rotate(-30deg)" }}>
            Rascunho · modelo não revisado
          </div>
        )}
        <table className="w-full border-collapse">
          <thead>
            <tr><td className="pb-3">
              <div className="flex items-start justify-between gap-4 border-b-4 pb-2" style={{ borderColor: color }}>
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- data URL pequeno */}
                  {db.profile.logo && <img src={db.profile.logo} alt="" className="h-12 w-auto max-w-28 object-contain" />}
                  <div>
                    <p className="text-[13pt] font-bold" style={{ color }}>{clinic}</p>
                    <p className="text-[9.5pt]">{proName}{cro && ` · ${cro}`}</p>
                    {db.profile.contact && <p className="text-[9.5pt]">{db.profile.contact}</p>}
                  </div>
                </div>
                <p className="text-right text-[9.5pt] font-semibold">Anamnese odontológica<br /><span className="font-normal">{blank ? "Ficha em branco" : dateBR(record!.filledOn)}</span></p>
              </div>
            </td></tr>
          </thead>
          <tfoot>
            <tr><td className="pt-3">
              <p className="border-t border-ink/60 pt-1 text-[8.5pt] text-ink-muted" style={{ color: "#333" }}>{footerText}</p>
            </td></tr>
          </tfoot>
          <tbody>
            <tr><td>
              <h1 className="mb-2 text-[15pt] font-bold">Anamnese odontológica</h1>
              <div className="anam-keep mb-3 grid grid-cols-2 gap-x-6 gap-y-1 border border-ink/70 p-2">
                <p className="col-span-2"><b>Paciente:</b> {patient.fullName}</p>
                <p><b>Idade:</b> {years !== undefined ? `${years} anos` : blank ? "________" : "não informada"}</p>
                <p><b>Prontuário:</b> {patient.id.slice(0, 8)}</p>
                <p><b>Data da ficha:</b> {blank ? "____/____/________" : dateBR(record!.filledOn)}</p>
                {rev > 0 && <p><b>Revisão:</b> {rev}</p>}
                {record?.status === "draft" && <p className="col-span-2 font-bold">Rascunho: ficha ainda não concluída.</p>}
              </div>

              {hasSummary && (
                <section className="anam-keep mb-3 border-2 border-ink p-2">
                  <h2 className="mb-1 text-[10.5pt] font-bold">Para conferir antes do atendimento</h2>
                  <ul className="space-y-0.5">
                    {summary.items.map((i) => (
                      <li key={i.questionId}>
                        <b>{i.text}</b> — {i.status === "yes" ? "Sim" : i.status === "unknown" ? "Não sei" : "Conversa reservada"}
                        {i.detail ? `: ${i.detail}` : ""}
                      </li>
                    ))}
                    {summary.pendingKeys.length > 0 && <li>Sem resposta em {summary.pendingKeys.length} tema{summary.pendingKeys.length > 1 ? "s" : ""} de conferência.</li>}
                  </ul>
                </section>
              )}

              {groups.map((g) => {
                const twoCol = g.section === "identificacao";
                return (
                  <section key={g.label} className="anam-sec mb-3">
                    <h2 className="mb-1 border-b-2 pb-0.5 text-[10.5pt] font-bold uppercase tracking-wide" style={{ borderColor: color }}>{g.label}</h2>
                    <div className={twoCol ? "grid grid-cols-2 gap-x-6" : ""}>
                      {g.questions.map((q) => {
                        const a = answerOf.get(q.id);
                        const c = a ? choiceOf(a) : undefined;
                        const yes = q.kind === "yesno";
                        return (
                          <div key={q.id} className={`anam-q py-1 ${blank ? "" : "border-b border-ink/25"}`}>
                            <div className="flex items-start justify-between gap-3">
                              <p className="min-w-0 flex-1">{q.text}</p>
                              {yes && (blank ? <BlankChoices yesno /> : <p className="shrink-0 font-bold">{choiceLabel(c) || "Não respondida"}</p>)}
                            </div>
                            {q.help && blank && <p className="text-[8.5pt]" style={{ color: "#333" }}>{q.help}</p>}
                            {blank ? (yes ? (q.help || q.summaryKey || q.alert ? <Lines n={1} /> : null) : <Lines n={twoCol ? 1 : 2} />)
                              : a?.detail?.trim() ? <p className="mt-0.5 whitespace-pre-wrap pl-3">{yes ? "Detalhe: " : ""}{a.detail}</p>
                              : !yes ? <p className="mt-0.5 pl-3">Não respondida</p> : null}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}

              <section className="anam-keep mb-3">
                <h2 className="mb-1 border-b-2 pb-0.5 text-[10.5pt] font-bold uppercase tracking-wide" style={{ borderColor: color }}>Esclarecimentos do profissional</h2>
                <Lines n={4} />
              </section>

              <div className="anam-keep anam-above">
              <section className="mb-3 space-y-1.5 border border-ink/70 p-2">
                <p><b>Declaração.</b> {ANAMNESE_DECLARACAO}</p>
                <p><b>Seus dados.</b> {ANAMNESE_AVISO_DADOS}</p>
              </section>

              <section className="mt-4">
                <p className={signature ? "mb-16" : "mb-6"}><b>Data e hora da coleta:</b>{" "}
                  {collectedAt ? `${dateBR(collectedAt)}${timeBR(collectedAt) ? ` às ${timeBR(collectedAt)}` : ""}` : "____/____/________ às ____:____"}
                </p>
                <div className="grid grid-cols-2 gap-10 text-center">
                  {/* eslint-disable-next-line @next/next/no-img-element -- assinatura pequena, link temporário */}
                  <div className="relative border-t border-ink pt-1">{signature && <img src={signature} alt="Assinatura feita na tela" className="absolute inset-x-0 bottom-full mx-auto h-14 object-contain" />}{blank ? "Paciente ou responsável" : `${patient.fullName} (paciente ou responsável)`}</div>
                  <div className="border-t border-ink pt-1">{proName}{cro && <><br />{cro}</>}</div>
                </div>
              </section>
              </div>
            </td></tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
