"use client";

import { useRef, useState } from "react";
import { Button, Modal } from "./ui";

/** Assinatura com o dedo ou o mouse; devolve um PNG. */
export function SignatureModal({ name, fileName, onClose, onSave }: { name: string; fileName: string; onClose: () => void; onSave: (f: File) => Promise<unknown> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(true);
  const [saving, setSaving] = useState(false);
  const point = (e: React.PointerEvent) => {
    const c = canvas.current!, r = c.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height] as const;
  };
  const down = (e: React.PointerEvent) => {
    const g = canvas.current!.getContext("2d")!;
    canvas.current!.setPointerCapture(e.pointerId);
    drawing.current = true;
    g.lineWidth = 3; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = "#111";
    g.beginPath(); g.moveTo(...point(e));
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    const g = canvas.current!.getContext("2d")!;
    g.lineTo(...point(e)); g.stroke();
    setEmpty(false);
  };
  const clear = () => { const c = canvas.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); setEmpty(true); };
  const save = () => {
    setSaving(true);
    canvas.current!.toBlob((blob) => {
      if (!blob) return setSaving(false);
      void onSave(new File([blob], fileName, { type: "image/png" })).finally(() => setSaving(false));
    }, "image/png");
  };
  return (
    <Modal open onClose={onClose} title="Assinatura na tela" subtitle={`${name} assina abaixo, depois de ler a ficha e a declaração.`}
      footer={<><Button variant="ghost" onClick={clear}>Limpar</Button><Button loading={saving} disabled={empty} onClick={save}>Guardar assinatura</Button></>}>
      <canvas ref={canvas} width={800} height={300} aria-label="Área para assinar" className="w-full rounded-md border border-border-strong bg-white" style={{ touchAction: "none" }}
        onPointerDown={down} onPointerMove={move} onPointerUp={() => { drawing.current = false; }} onPointerCancel={() => { drawing.current = false; }} />
    </Modal>
  );
}
