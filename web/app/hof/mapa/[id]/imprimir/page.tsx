"use client";

import { use, useEffect, useState } from "react";
import { api, useDb } from "@/lib/store";
import { DocPrint } from "@/components/doc-print";
import { FaceStage } from "@/components/hof-faceogram";
import { DoseLegend } from "@/components/hof-map";
import { formatUnits } from "@/lib/toxin";
import { TOXIN_PRESETS } from "@/lib/toxin-presets";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const db = useDb();
  const map = db?.hofMaps?.find((m) => m.id === id);
  const [photo, setPhoto] = useState<{ url?: string; failed?: boolean }>({});
  useEffect(() => {
    if (map?.photoId) api.patientFiles.url(map.photoId).then((url) => setPhoto({ url }), () => setPhoto({ failed: true }));
  }, [map?.photoId]);
  if (!db) return <p className="p-8">Carregando…</p>;
  if (!map) return <p className="p-8">Mapa não encontrado.</p>;
  const brand = TOXIN_PRESETS.find((b) => b.name === map.brand);
  const vial = brand?.vials.find((v) => v.units === map.vialUnits);
  const ml = vial?.ml[map.recon];
  return (
    <DocPrint db={db} title="Mapa de aplicação" issuedOn={map.appliedOn} patient={db.patients.find((p) => p.id === map.patientId)}
      doc={{ professionalName: db.profile.professionalName, professionalCro: db.profile.cro, professionalCroUf: db.profile.croUf }}>
      <p className="mb-3 text-sm">{map.brand} · frasco de {formatUnits(map.vialUnits)} U · reconstituição {map.recon}{ml ? ` (${formatUnits(ml)} mL)` : ""} · seringa de {formatUnits(map.syringeMl)} mL ({map.syringeMarks} risquinhos)</p>
      <div className="flex flex-wrap items-start gap-4">
        <div className="w-64 shrink-0">
          {photo.failed ? <p className="text-sm">A foto deste mapa não está mais disponível; os pontos não são desenhados sobre outro rosto.</p>
            : map.photoId && !photo.url ? <p className="text-sm">Carregando a foto…</p>
            : <FaceStage face={map.face} photoUrl={photo.url} shapes={map.points} />}
        </div>
        <div className="min-w-0 flex-1 basis-56">
          <DoseLegend points={map.points} input={brand && ml ? { vialUnits: map.vialUnits, diluentMl: ml, unitFactor: brand.factor } : undefined} syringe={{ label: "", capacityMl: map.syringeMl, marks: map.syringeMarks }} />
          {map.note && <p className="mt-3 whitespace-pre-wrap text-sm"><strong>Observações:</strong> {map.note}</p>}
        </div>
      </div>
    </DocPrint>
  );
}
