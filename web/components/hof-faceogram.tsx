"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Eraser, Maximize2, Minimize2, MousePointer2, MoveUpRight, Minus, CircleDot, Undo2, Trash2, TriangleAlert } from "lucide-react";
import type { HofFace, HofShape } from "@/lib/types";
import { HOF_COLORS, HOF_FACES, HOF_REGIONS, HOF_VIEW, cleanDose, doseProblem, hofFaceSrc, markDoses, pointsWithoutDose, setDose, totalDose } from "@/lib/hof";
import { TOXIN_TOOLS } from "@/lib/flags";
import { uid } from "@/lib/format";
import { Segmented, cx, lockBodyScroll } from "./ui";
import { PhotoButtons } from "./hof-choices";

type Tool = "select" | "point" | "arrow" | "line" | "erase";
type Pt = [number, number];

const TOOLS: { id: Tool; label: string; Icon: typeof Eraser }[] = [
  { id: "select", label: "Selecionar", Icon: MousePointer2 }, { id: "point", label: "Ponto", Icon: CircleDot },
  { id: "arrow", label: "Seta", Icon: MoveUpRight }, { id: "line", label: "Linha", Icon: Minus }, { id: "erase", label: "Borracha", Icon: Eraser },
];
const SHAPE_NAME = { point: "Ponto", arrow: "Seta", line: "Linha" } as const;

// Visual minimalista: traço fino, sem contorno escuro. Cor própria da marcação (padrão ciano).
const INK = "#00e5ff", AIM = "#ffd400", PLACED = "#ffffff";

const fmtDose = (d: number) => String(d).replace(".", ",");
const clampPt = ([x, y]: Pt): Pt => [Math.min(HOF_VIEW.w, Math.max(0, Math.round(x * 10) / 10)), Math.min(HOF_VIEW.h, Math.max(0, Math.round(y * 10) / 10))];

function ShapeView({ s, color, interactive, picked, label, onActivate }: {
  s: Pick<HofShape, "kind" | "points" | "color" | "dose">; color: string; interactive?: boolean; picked?: boolean; label?: string; onActivate?: () => void;
}) {
  const [a, b] = s.points;
  const c = s.color ?? color;
  const [x2, y2] = b ?? a;
  const ang = Math.atan2(y2 - a[1], x2 - a[0]), L = 4.5, W = 0.5;
  const head = s.kind === "arrow" ? `M${x2 - L * Math.cos(ang - W)} ${y2 - L * Math.sin(ang - W)} L${x2} ${y2} L${x2 - L * Math.cos(ang + W)} ${y2 - L * Math.sin(ang + W)}` : "";
  const ring = (x: number, y: number, r: number) => <circle cx={x} cy={y} r={r} fill="none" stroke={c} strokeWidth={0.5} strokeDasharray="1.2 1.2" strokeOpacity={0.9} />;
  const hit = s.kind === "point" ? <circle cx={a[0]} cy={a[1]} r={10} fill="transparent" /> : <path d={`M${a[0]} ${a[1]} L${x2} ${y2}`} stroke="transparent" strokeWidth={16} fill="none" />;
  return (
    <g
      style={{ pointerEvents: interactive ? "all" : "none", cursor: interactive ? "pointer" : undefined }}
      role={interactive ? "button" : undefined} tabIndex={interactive ? 0 : undefined} aria-label={interactive ? label : undefined} aria-pressed={interactive ? !!picked : undefined}
      onClick={interactive ? (e) => { e.stopPropagation(); onActivate?.(); } : undefined}
      onKeyDown={interactive ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onActivate?.(); } } : undefined}
      className="outline-none focus-visible:outline-1 focus-visible:outline-[#ff3d00]"
    >
      {hit}
      {s.kind === "point" ? (
        <>
          <circle cx={a[0]} cy={a[1]} r={2.8} fill="none" stroke="#fff" strokeOpacity={0.45} strokeWidth={0.4} />
          <circle cx={a[0]} cy={a[1]} r={s.dose !== undefined ? 4 : picked ? 2 : 1.6} fill={c} stroke={s.dose !== undefined ? "#fff" : undefined} strokeWidth={0.8} />
          {picked && ring(a[0], a[1], 4.6)}
          {TOXIN_TOOLS && s.dose !== undefined && (() => {
            const t = `${fmtDose(s.dose)} U`, w = t.length * 7.2 + 6, left = a[0] > HOF_VIEW.w - 60, x0 = left ? a[0] - 5 - w : a[0] + 5; // fonte 11,5 no desenho = cerca de 12 px num celular de 390 px
            return (
              <g aria-hidden pointerEvents="none">
                <rect x={x0} y={a[1] - 7.5} width={w} height={15} rx={3} fill="#111" fillOpacity={0.88} stroke="#fff" strokeOpacity={0.7} strokeWidth={0.3} />
                <text x={x0 + w / 2} y={a[1] + 4} textAnchor="middle" fontSize={11.5} fontWeight={700} fill="#fff" style={{ fontFamily: "system-ui, sans-serif" }}>{t}</text>
              </g>
            );
          })()}
        </>
      ) : (
        <>
          <path d={`M${a[0]} ${a[1]} L${x2} ${y2}`} fill="none" stroke={c} strokeWidth={picked ? 1.2 : 0.9} strokeLinecap="round" />
          {head && <path d={head} fill="none" stroke={c} strokeWidth={picked ? 1.2 : 0.9} strokeLinecap="round" strokeLinejoin="round" />}
          {picked && <>{ring(a[0], a[1], 3.4)}{ring(x2, y2, 3.4)}</>}
        </>
      )}
    </g>
  );
}

/** Silhueta neutra usada quando a imagem do rosto não existe. */
function Silhouette() {
  return (
    <svg viewBox="0 0 300 400" className="absolute inset-0 size-full" aria-hidden>
      <rect width="300" height="400" fill="#d8d4cf" />
      <path d="M60 400 Q70 350 120 340 L180 340 Q230 350 240 400 Z" fill="#b9b3ac" />
      <rect x="128" y="300" width="44" height="50" fill="#c6c0b9" />
      <ellipse cx="150" cy="190" rx="78" ry="108" fill="#c6c0b9" />
    </svg>
  );
}

/** Foto do paciente (ou rosto ilustrado) + camada SVG. Sem `interaction`, é só leitura (impressão e miniaturas). */
export function FaceStage({ face, photoUrl, shapes = [], placedShapes = [], interaction, className }: {
  face: HofFace; photoUrl?: string; shapes?: HofShape[]; placedShapes?: HofShape[]; className?: string;
  interaction?: {
    tool: Tool; color: string; onShapes: (next: HofShape[]) => void;
    picked?: string; onPick: (id: string | undefined, created?: boolean) => void;
  };
}) {
  const [missing, setMissing] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [draft, setDraft] = useState<{ kind: "arrow" | "line"; a: Pt; b: Pt } | null>(null);
  const [cursor, setCursor] = useState<Pt>([150, 200]);
  const [focused, setFocused] = useState(false);
  const descId = useId();

  // onError pode disparar antes da hidratação; confere de novo ao montar.
  useEffect(() => { setMissing(false); const el = img.current; if (el?.complete && el.naturalWidth === 0) setMissing(true); }, [face, photoUrl]);

  const tool = interaction?.tool ?? "select";
  const drawing = !!interaction && (tool === "point" || tool === "arrow" || tool === "line");
  const dragging = drawing && tool !== "point"; // só seta e linha travam a rolagem; o ponto entra no toque (click)
  const toView = (e: { clientX: number; clientY: number }): Pt => {
    const r = svg.current!.getBoundingClientRect();
    return clampPt([((e.clientX - r.left) / r.width) * HOF_VIEW.w, ((e.clientY - r.top) / r.height) * HOF_VIEW.h]);
  };
  const add = (kind: HofShape["kind"], points: Pt[]) => {
    if (!interaction) return;
    const id = uid();
    interaction.onShapes([...shapes, { id, kind, points, color: interaction.color }]);
    if (TOXIN_TOOLS && kind === "point") interaction.onPick(id, true); // abre o campo de dose do ponto novo e leva o foco para ele
  };
  const finish = (a: Pt, b: Pt, kind: "arrow" | "line") => { if (Math.hypot(a[0] - b[0], a[1] - b[1]) >= 6) add(kind, [a, b]); setDraft(null); };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!drawing) { interaction?.onPick(undefined); return; }
    if (tool === "point") return;
    e.preventDefault();
    const p = toView(e);
    svg.current?.setPointerCapture(e.pointerId);
    setDraft({ kind: tool as "arrow" | "line", a: p, b: p });
  };
  const onPointerMove = (e: React.PointerEvent) => { if (draft) setDraft({ ...draft, b: toView(e) }); };
  const onPointerUp = (e: React.PointerEvent) => { if (draft) finish(draft.a, toView(e), draft.kind); };

  // Alternativa de teclado ao desenho com ponteiro: setas movem a mira; Enter marca; Esc cancela.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!drawing) return;
    const step = e.shiftKey ? 15 : 5;
    const move: Record<string, Pt> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (move[e.key]) {
      e.preventDefault();
      const n = clampPt([cursor[0] + move[e.key][0], cursor[1] + move[e.key][1]]);
      setCursor(n);
      if (draft) setDraft({ ...draft, b: n });
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (tool === "point") add("point", [cursor]);
      else if (draft) finish(draft.a, cursor, draft.kind);
      else setDraft({ kind: tool as "arrow" | "line", a: cursor, b: cursor });
    } else if (e.key === "Escape" && draft) { e.preventDefault(); e.stopPropagation(); setDraft(null); }
  };

  const shapeHit = (id: string) => {
    if (tool === "erase") { interaction?.onShapes(shapes.filter((s) => s.id !== id)); interaction?.onPick(undefined); }
    else interaction?.onPick(interaction?.picked === id ? undefined : id);
  };
  const pickable = !!interaction && (tool === "select" || tool === "erase");

  return (
    <div className={cx("relative aspect-[3/4] w-full overflow-hidden rounded-lg bg-[#d8d4cf]", className)}>
      {missing ? <Silhouette /> : (
        // eslint-disable-next-line @next/next/no-img-element -- imagem estática pequena; precisa de onError para cair na silhueta
        <img ref={img} src={photoUrl ?? hofFaceSrc(face)} alt="" aria-hidden onError={() => setMissing(true)} className="absolute inset-0 size-full object-cover" />
      )}
      <svg
        ref={svg} viewBox={`0 0 ${HOF_VIEW.w} ${HOF_VIEW.h}`} className="absolute inset-0 size-full outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#ff3d00]"
        style={{ touchAction: dragging ? "none" : "manipulation", cursor: drawing ? "crosshair" : undefined }}
        role={drawing ? "application" : "group"} tabIndex={drawing ? 0 : undefined}
        aria-label={drawing ? `Área de desenho: ${TOOLS.find((t) => t.id === tool)?.label}` : "Faceograma"} aria-describedby={drawing ? descId : undefined}
        onClick={drawing && tool === "point" ? (e) => add("point", [toView(e)]) : undefined}
        onPointerDown={interaction ? onPointerDown : undefined} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => setDraft(null)}
        onKeyDown={interaction ? onKeyDown : undefined} onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); setDraft(null); }}
      >
        {placedShapes.map((s) => <ShapeView key={s.id} s={s} color={PLACED} />)}
        {shapes.map((s, i) => (
          <ShapeView key={s.id} s={s} color={interaction?.color ?? INK} interactive={pickable} picked={interaction?.picked === s.id}
            label={`${SHAPE_NAME[s.kind]} ${i + 1}${TOXIN_TOOLS && s.dose !== undefined ? `: ${fmtDose(s.dose)} U` : ""}${tool === "erase" ? ": apagar" : ""}`} onActivate={() => shapeHit(s.id)} />
        ))}
        {draft && <ShapeView s={{ kind: draft.kind, points: [draft.a, draft.b] }} color={interaction?.color ?? INK} />}
        {drawing && focused && <g aria-hidden pointerEvents="none" stroke={AIM} strokeWidth={0.6} fill="none"><circle cx={cursor[0]} cy={cursor[1]} r={5} /><circle cx={cursor[0]} cy={cursor[1]} r={0.6} fill={AIM} stroke="none" /></g>}
      </svg>
      {drawing && <p id={descId} className="sr-only">Use as setas do teclado para mover a mira (Shift anda mais). Enter marca; para seta e linha, Enter no início e de novo no fim. Esc cancela.</p>}
    </div>
  );
}

/** Campo de dose do ponto escolhido (só com TOXIN_TOOLS). Enter confirma, Esc volta ao valor salvo. */
function DoseEditor({ n, dose, onDose, focusOnMount }: { n: number; dose?: number; onDose: (d: number | undefined) => void; focusOnMount?: boolean }) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  // Só quando o ponto acabou de ser criado: escolher um ponto existente (inclusive pelo teclado) não rouba o foco.
  useEffect(() => { if (focusOnMount) field.current?.focus(); }, [focusOnMount]);
  const [text, setText] = useState(dose === undefined ? "" : fmtDose(dose));
  const [err, setErr] = useState<string | undefined>();
  const commit = () => {
    const t = text.trim();
    if (!t) { setErr(undefined); onDose(undefined); return; }
    const n = Number(t.replace(",", "."));
    const d = cleanDose(n);
    if (d === undefined) { setErr(doseProblem(n)); return; }
    setErr(undefined); setText(fmtDose(d)); onDose(d);
  };
  return (
    <div data-dose-field className="mx-auto flex w-full max-w-[26rem] flex-wrap items-end gap-2 rounded-lg border border-border-strong bg-surface-100 p-2.5">
      <div className="min-w-0 flex-1 basis-40">
        <label htmlFor={id} className="mb-1 block text-sm font-semibold">Dose neste ponto (U)<span className="sr-only"> (ponto {n})</span></label>
        <input id={id} ref={field} inputMode="decimal" autoComplete="off" value={text} placeholder="ex.: 4" aria-invalid={!!err || undefined} aria-describedby={err ? `${id}-e` : undefined}
          onChange={(e) => { setText(e.target.value); setErr(undefined); }} onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); commit(); }
            else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setText(dose === undefined ? "" : fmtDose(dose)); setErr(undefined); }
          }}
          className={cx("h-11 w-full rounded-md border bg-surface-200 px-3 text-base focus-visible:outline-2 focus-visible:outline-[#ff3d00]", err ? "border-danger" : "border-border-strong")} />
      </div>
      <button type="button" disabled={dose === undefined && !text} onClick={() => { setText(""); setErr(undefined); onDose(undefined); }}
        className="h-11 rounded-md border border-border-strong px-3 text-sm hover:bg-surface-300 disabled:opacity-40">Remover dose</button>
      {err && <p id={`${id}-e`} role="alert" className="basis-full text-sm font-semibold text-danger">{err}</p>}
    </div>
  );
}

/** Resumo das doses por ponto, com aviso de pontos sem dose. */
function DoseSummary({ shapes }: { shapes: HofShape[] }) {
  const withDose = markDoses(shapes).length, without = pointsWithoutDose(shapes);
  if (!withDose && !without) return null;
  return (
    <div className="mx-auto w-full max-w-[26rem] text-sm" aria-live="polite">
      <p className="font-semibold">Total: {fmtDose(totalDose(shapes))} U em {withDose} {withDose === 1 ? "ponto" : "pontos"}</p>
      {without > 0 && <p className="flex items-center gap-1.5 text-ink"><TriangleAlert className="size-4 shrink-0 text-warning" aria-hidden />{without} {without === 1 ? "ponto sem dose" : "pontos sem dose"}</p>}
    </div>
  );
}

/** Seletor de regiões e desenho, com alternador de rosto e tela cheia (por CSS, funciona também no iPhone). */
export function HofFaceogram({ face, onFace, regions, onToggleRegion, shapes, onShapes, placedShapes, photo }: {
  face: HofFace; onFace: (f: HofFace) => void; regions: string[]; onToggleRegion: (id: string) => void;
  shapes: HofShape[]; onShapes: (s: HofShape[]) => void; placedShapes: HofShape[];
  photo: { url?: string; hasPatient: boolean; busy: boolean; onFile: (f: File) => void; onRemove: () => void };
}) {
  const [tool, setTool] = useState<Tool>("point");
  const [picked, setPicked] = useState<string>();
  const [fresh, setFresh] = useState<string>(); // ponto recém-criado: seu campo de dose recebe o foco
  const [color, setColor] = useState<string>(HOF_COLORS[0].id);
  const [full, setFull] = useState(false);

  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!full) return;
    const prev = document.activeElement as HTMLElement | null;
    const box = boxRef.current;
    box?.querySelector<HTMLElement>("button")?.focus();
    // Captura na window + stopPropagation: Esc/Tab não chegam a um Modal que esteja por baixo.
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") { if ((e.target as HTMLElement | null)?.closest?.("[data-dose-field]")) return; e.stopPropagation(); setFull(false); return; }
      if (e.key !== "Tab" || !box) return;
      const f = Array.from(box.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex='-1'])"));
      if (!f.length) return;
      const a = f[0], z = f[f.length - 1];
      if (!box.contains(document.activeElement)) { e.preventDefault(); a.focus(); }
      else if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    window.addEventListener("keydown", k, true);
    const unlock = lockBodyScroll();
    return () => { window.removeEventListener("keydown", k, true); unlock(); prev?.focus(); };
  }, [full]);

  const pickedPoint = shapes.find((s) => s.id === picked && s.kind === "point");
  const pickColor = (c: string) => { setColor(c); if (picked) onShapes(shapes.map((s) => (s.id === picked ? { ...s, color: c } : s))); };
  const del = (id?: string) => { if (!id) return; onShapes(shapes.filter((s) => s.id !== id)); setPicked(undefined); };

  const content = (
    <div ref={boxRef} className={cx(full ? "fixed inset-0 z-[60] overflow-y-auto bg-surface-200 p-4" : "space-y-3")} {...(full ? { role: "dialog", "aria-modal": true, "aria-label": "Faceograma em tela cheia" } : {})}>
      <div className={cx("flex flex-wrap items-center gap-2", full && "mb-3")}>
        {!photo.url && <Segmented size="sm" label="Rosto" value={face} onChange={onFace} options={HOF_FACES.map((f) => ({ value: f.id, label: f.label }))} />}
        <button type="button" onClick={() => setFull(!full)} aria-label={full ? "Sair da tela cheia" : "Tela cheia"}
          className="ml-auto grid size-11 place-items-center rounded-pill border border-border-strong hover:bg-surface-300">
          {full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <PhotoButtons disabled={!photo.hasPatient || photo.busy} onFile={photo.onFile} onRemove={photo.url ? photo.onRemove : undefined} />
        <p role="status" className="basis-full text-center text-xs text-ink-muted">
          {photo.busy ? "Enviando a foto…" : !photo.hasPatient ? "Escolha o paciente no topo para usar a foto dele." : photo.url ? "A foto também fica guardada na ficha do paciente." : "Fotografe o rosto de frente, centralizado, com autorização do paciente."}
        </p>
      </div>

        <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Ferramentas de desenho">
          {TOOLS.map(({ id, label, Icon }) => (
            <button key={id} type="button" aria-label={label} aria-pressed={tool === id} title={label} onClick={() => setTool(id)}
              className={cx("inline-flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-md border px-2.5 text-sm", tool === id ? "border-ink bg-surface-300 font-semibold" : "border-border-strong hover:bg-surface-300")}>
              <Icon className="size-4" aria-hidden /><span className="hidden sm:inline">{label}</span>
            </button>
          ))}
          <button type="button" aria-label="Desfazer última marcação" disabled={!shapes.length} onClick={() => del(shapes.at(-1)?.id)}
            className="grid size-11 place-items-center rounded-md border border-border-strong hover:bg-surface-300 disabled:opacity-40"><Undo2 className="size-4" /></button>
          <button type="button" aria-label="Excluir marcação selecionada" disabled={!picked} onClick={() => del(picked)}
            className="grid size-11 place-items-center rounded-md border border-border-strong hover:bg-surface-300 disabled:opacity-40"><Trash2 className="size-4" /></button>
        </div>

        <div className="flex items-center gap-1.5" role="group" aria-label="Cor da marcação">
          <span className="text-xs font-semibold text-ink-muted">Cor</span>
          {HOF_COLORS.map((c) => (
            <button key={c.id} type="button" aria-label={c.label} aria-pressed={color === c.id} title={c.label} onClick={() => pickColor(c.id)}
              className={cx("grid size-11 place-items-center rounded-pill border", color === c.id ? "border-ink ring-2 ring-ink/30" : "border-border-strong")}>
              <span className="size-4 rounded-pill border border-black/20" style={{ background: c.id }} />
            </button>
          ))}
        </div>

      <div className="mx-auto w-full" style={{ maxWidth: full ? "min(100%, calc((100dvh - 14rem) * 0.75))" : "26rem" }}>
        <FaceStage face={face} photoUrl={photo.url} shapes={shapes} placedShapes={placedShapes}
          interaction={{ tool, color, onShapes, picked, onPick: (id, created) => { setPicked(id); setFresh(created ? id : undefined); } }} />
      </div>
      {TOXIN_TOOLS && pickedPoint && (
        <DoseEditor key={pickedPoint.id} focusOnMount={fresh === pickedPoint.id} n={shapes.indexOf(pickedPoint) + 1} dose={pickedPoint.dose} onDose={(d) => onShapes(setDose(shapes, pickedPoint.id, d))} />
      )}
      {TOXIN_TOOLS && <DoseSummary shapes={shapes} />}
      <p className="text-center text-xs text-ink-muted">
        Toque no rosto para marcar os pontos de aplicação. Marcações brancas já estão em outros itens.
      </p>

      <fieldset>
        <legend className="mb-1.5 text-xs font-semibold text-ink-muted">Regiões do item, opcional ({regions.length})</legend>
        <div className="flex flex-wrap gap-1.5">
          {HOF_REGIONS.map((r) => {
            const on = regions.includes(r.id);
            return (
              <button key={r.id} type="button" aria-pressed={on} onClick={() => onToggleRegion(r.id)}
                className={cx("h-11 rounded-pill border px-3 text-sm", on ? "border-brand bg-brand-soft font-semibold" : "border-border-strong hover:bg-surface-300")}>{r.label}</button>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
  // Portal no body: a tela cheia não fica presa a ancestral com transform/overflow.
  return full ? createPortal(content, document.body) : content;
}
