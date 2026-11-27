import { useId } from "react";
import type { ToothCondition } from "@/lib/types";
import { isUpperTooth, toothType, type ToothType } from "@/lib/teeth";

/**
 * Dente em SVG próprio, desenhado por tipo e posição (vista vestibular).
 * Quadro de desenho único: raiz para cima (y negativo), coroa para baixo, mesial em +x.
 * Arcada inferior = espelho vertical; lado esquerdo do paciente (quadrantes 2, 3, 6, 7) = espelho horizontal.
 * Só tokens de cor do tema (var(--...)), sem degradê. As condições são desenhadas no mesmo quadro.
 */
const INK = "var(--ink)", MUTED = "var(--ink-muted)", PAPER = "var(--surface-100)", FILL_ROOT = "var(--border)", GROOVE = "var(--border-strong)";
const BLUE = "var(--stage-blue)", RED = "var(--danger)", AMBER = "var(--warning)", GREEN = "var(--success)", GREEN_SOFT = "var(--success-soft)";

const isLeft = (n: number) => { const q = Math.floor(n / 10); return q === 2 || q === 3 || q === 6 || q === 7; };

/** Dimensões em unidades do viewBox (48 de largura): cw largura da coroa, ch altura da coroa, rl comprimento da raiz. */
interface Dim { cw: number; ch: number; rl: number }
const DIMS = {
  upper: [{ cw: 30, ch: 34, rl: 48 }, { cw: 24, ch: 30, rl: 44 }, { cw: 25, ch: 36, rl: 58 }, { cw: 25, ch: 27, rl: 44 }, { cw: 25, ch: 26, rl: 46 }, { cw: 40, ch: 25, rl: 40 }, { cw: 38, ch: 24, rl: 38 }, { cw: 34, ch: 22, rl: 34 }],
  lower: [{ cw: 18, ch: 32, rl: 46 }, { cw: 21, ch: 33, rl: 48 }, { cw: 24, ch: 36, rl: 58 }, { cw: 23, ch: 28, rl: 48 }, { cw: 24, ch: 26, rl: 48 }, { cw: 40, ch: 25, rl: 42 }, { cw: 37, ch: 24, rl: 40 }, { cw: 34, ch: 22, rl: 34 }],
  decUpper: [{ cw: 26, ch: 24, rl: 34 }, { cw: 22, ch: 22, rl: 32 }, { cw: 22, ch: 26, rl: 38 }, { cw: 34, ch: 20, rl: 30 }, { cw: 38, ch: 20, rl: 30 }],
  decLower: [{ cw: 15, ch: 22, rl: 32 }, { cw: 17, ch: 23, rl: 33 }, { cw: 20, ch: 25, rl: 38 }, { cw: 30, ch: 20, rl: 30 }, { cw: 36, ch: 20, rl: 30 }],
} satisfies Record<string, readonly Dim[]>;

interface Root { bx: number; bw: number; ax: number; len: number }
interface Geo { crown: string; roots: string[]; canals: string[]; grooves: string; hw: number; ch: number; rl: number; c: number }

const f = (v: number) => Math.round(v * 10) / 10;
const rootPath = ({ bx, bw, ax, len }: Root) =>
  `M${f(bx + bw)} 3C${f(bx + bw * 0.9)} ${f(-len * 0.4)} ${f(ax + bw * 0.3)} ${f(-len * 0.8)} ${f(ax)} ${f(-len)}C${f(ax - bw * 0.3)} ${f(-len * 0.8)} ${f(bx - bw * 0.9)} ${f(-len * 0.4)} ${f(bx - bw)} 3Z`;
const canalPath = ({ bx, ax, len }: Root) => `M${f(bx)} -2Q${f((bx + ax) / 2)} ${f(-len * 0.5)} ${f(ax)} ${f(-len * 0.88)}`;

function roots(type: ToothType, upper: boolean, unit: number, dec: boolean, c: number, rl: number): Root[] {
  const sp = (unit === 8 && !dec ? 0.35 : 1) * (dec ? 1.35 : 1); // 3º molar: raízes quase fundidas; decíduo: raízes abertas
  if (type === "incisor") return [{ bx: 0, bw: c * (upper ? 0.95 : 0.9), ax: -c * 0.2, len: rl }];
  if (type === "canine") return [{ bx: 0, bw: c, ax: -c * 0.15, len: rl }];
  if (type === "premolar") {
    if (upper && unit === 4) return [{ bx: c * 0.5, bw: c * 0.5, ax: c * 0.85, len: rl * 0.9 }, { bx: -c * 0.5, bw: c * 0.5, ax: -c * 0.85, len: rl * 0.85 }];
    return [{ bx: 0, bw: c * 0.95, ax: -c * 0.15, len: rl }];
  }
  if (upper) { // palatina (atrás, desenhada primeiro) + mésio e disto-vestibular
    return [
      { bx: 0, bw: c * 0.5, ax: c * 0.05, len: rl * 1.02 },
      { bx: c * 0.55, bw: c * 0.48, ax: c * (0.55 + 0.45 * sp), len: rl * 0.92 },
      { bx: -c * 0.55, bw: c * 0.48, ax: -c * (0.55 + 0.45 * sp), len: rl * 0.85 },
    ];
  }
  return [
    { bx: c * 0.5, bw: c * 0.5, ax: c * (0.55 + 0.35 * sp), len: rl },
    { bx: -c * 0.5, bw: c * 0.5, ax: -c * (0.55 + 0.3 * sp), len: rl * 0.95 },
  ];
}

/** Mesa oclusal com `cusps` cúspides de +x a -x; devolve o trecho do path e a posição das fissuras. */
function occlusal(hw: number, ch: number, cusps: number, single: boolean) {
  const xa = hw * 0.92;
  if (single) return { d: `Q${f(hw * 0.5)} ${f(ch * 0.95)} ${f(hw * 0.05)} ${f(ch)}Q${f(-hw * 0.5)} ${f(ch * 0.98)} ${f(-xa)} ${f(ch * 0.76)}`, grooves: [] as number[] };
  const step = (xa * 2) / cusps, grooves: number[] = [];
  let d = "";
  for (let i = 0; i < cusps; i++) {
    const x1 = xa - step * (i + 1), last = i === cusps - 1;
    d += `Q${f(xa - step * (i + 0.5))} ${f(ch * 1.1)} ${f(x1)} ${f(last ? ch * 0.76 : ch * 0.88)}`;
    if (!last) grooves.push(x1);
  }
  return { d, grooves };
}

function build(n: number): Geo {
  const upper = isUpperTooth(n), unit = n % 10, dec = n >= 50, type = toothType(n);
  const dims = dec ? (upper ? DIMS.decUpper : DIMS.decLower) : (upper ? DIMS.upper : DIMS.lower);
  const { cw, ch, rl } = dims[unit - 1] ?? dims[0];
  const hw = cw / 2;
  const c = hw * (type === "canine" ? 0.62 : type === "molar" ? (dec ? 0.74 : 0.8) : type === "premolar" ? 0.68 : 0.7);
  const top = `Q0 ${f(-ch * 0.1)} ${f(c)} 0Z`;
  let crown: string, grooves: number[] = [];
  if (type === "incisor") {
    crown = `M${f(c)} 0C${f(hw * 1.02)} ${f(ch * 0.3)} ${f(hw * 1.02)} ${f(ch * 0.72)} ${f(hw * 0.97)} ${f(ch * 0.97)}Q0 ${f(ch * 1.04)} ${f(-hw * 0.78)} ${f(ch * 0.97)}C${f(-hw)} ${f(ch * 0.92)} ${f(-hw * 1.06)} ${f(ch * 0.62)} ${f(-hw * 0.98)} ${f(ch * 0.42)}C${f(-hw * 0.92)} ${f(ch * 0.2)} ${f(-c * 1.1)} ${f(ch * 0.08)} ${f(-c)} 0${top}`;
  } else if (type === "canine") {
    crown = `M${f(c)} 0C${f(hw * 1.02)} ${f(ch * 0.2)} ${f(hw * 1.04)} ${f(ch * 0.5)} ${f(hw * 0.8)} ${f(ch * 0.7)}L${f(hw * 0.12)} ${f(ch)}C${f(-hw * 0.35)} ${f(ch * 0.9)} ${f(-hw * 0.8)} ${f(ch * 0.78)} ${f(-hw * 0.98)} ${f(ch * 0.52)}C${f(-hw * 1.04)} ${f(ch * 0.3)} ${f(-c * 1.1)} ${f(ch * 0.1)} ${f(-c)} 0${top}`;
  } else {
    const cusps = type === "premolar" ? 2 : dec ? (!upper && unit === 5 ? 3 : 2) : (!upper && unit === 6 ? 3 : 2);
    const occ = occlusal(hw, ch, cusps, type === "premolar" && !upper && unit === 4);
    grooves = occ.grooves;
    crown = `M${f(c)} 0C${f(hw * 1.02)} ${f(ch * 0.2)} ${f(hw * 1.04)} ${f(ch * 0.5)} ${f(hw * 0.92)} ${f(ch * 0.76)}${occ.d}C${f(-hw * 1.04)} ${f(ch * 0.5)} ${f(-hw * 1.02)} ${f(ch * 0.2)} ${f(-c)} 0${top}`;
  }
  const rs = roots(type, upper, unit, dec, c, rl);
  return {
    crown, hw, ch, rl, c,
    roots: rs.map(rootPath), canals: rs.map(canalPath),
    grooves: grooves.map((x) => `M${f(x)} ${f(ch * 0.86)}V${f(ch * 0.5)}`).join(""),
    
  };
}

const cache = new Map<number, Geo>();
const geo = (n: number) => { let g = cache.get(n); if (!g) { g = build(n); cache.set(n, g); } return g; };

const BLOB = "M0 -1 C.6 -1.1 1.1 -.5 .95 .1 C.9 .8 .3 1.1 -.3 .95 C-1 .8 -1.1 .1 -.8 -.5 C-.6 -.9 -.3 -1 0 -1 Z";
const blob = (x: number, y: number, rx: number, ry: number, k = 1) => {
  let i = 0;
  return BLOB.replace(/-?\d*\.?\d+/g, (v) => String(f(i++ % 2 ? y + parseFloat(v) * ry * k : x + parseFloat(v) * rx * k)));
};

export function ToothSvg({ n, conditions, className }: { n: number; conditions: ToothCondition[]; className?: string }) {
  const uid = useId().replace(/:/g, "");
  const id = (s: string) => `${s}${uid}`;
  const upper = isUpperTooth(n);
  const g = geo(n);
  const { hw, ch, rl, c } = g;
  const cw = hw * 2;
  const has = (k: ToothCondition) => conditions.includes(k);

  const missing = has("missing"), impacted = has("impacted"), implant = has("implant");
  const erupting = has("erupting"), healthy = has("healthy"), prosthesis = has("has_prosthesis");
  const ghost = missing || impacted;
  const outline = healthy ? GREEN : MUTED;
  const dash = ghost || erupting ? "3 2" : undefined;
  const sw = 1.4;

  const cy = ch * 0.5;
  const restoredShift = has("decayed") ? -cw * 0.14 : 0;
  const dx = has("restored") ? cw * 0.2 : 0, dy = has("restored") ? ch * 0.1 : 0;
  const frame = `scale(${isLeft(n) ? -1 : 1} ${upper ? 1 : -1})`;
  const vb = upper ? "-24 -62 48 100" : "-24 -38 48 100";
  const hw2 = Math.max(5, cw * 0.19), L = Math.min(rl * 0.95, 52);

  return (
    <svg viewBox={vb} className={className} aria-hidden focusable="false" strokeLinejoin="round" strokeLinecap="round">
      <defs>
        <clipPath id={id("c")}><path d={g.crown} /></clipPath>
        <clipPath id={id("rt")}>{g.roots.map((d, i) => <path key={i} d={d} />)}</clipPath>
        <clipPath id={id("all")}><path d={g.crown} />{g.roots.map((d, i) => <path key={i} d={d} />)}</clipPath>
      </defs>

      <g transform={frame}>
        <g opacity={ghost ? 0.42 : 1}>
          {/* raiz natural (some com implante) */}
          {!implant && g.roots.map((d, i) => <path key={i} d={d} fill={FILL_ROOT} stroke={outline} strokeWidth={sw} strokeDasharray={dash} />)}
          {!implant && has("has_endodontics") && !missing && (
            <g clipPath={`url(#${id("rt")})`} fill="none">
              {g.canals.map((d, i) => <path key={"h" + i} d={d} stroke={PAPER} strokeWidth={4.4} />)}
              {g.canals.map((d, i) => <path key={i} d={d} stroke={BLUE} strokeWidth={2.4} />)}
            </g>
          )}

          {/* implante: parafuso no lugar da raiz */}
          {implant && (
            <g>
              <path d={`M${-hw2 * 0.75} 4H${hw2 * 0.75}L${hw2 * 0.6} -12H${-hw2 * 0.6}Z`} fill={GROOVE} stroke={MUTED} strokeWidth={sw} />
              <path d={`M${-hw2} -12H${hw2}L${hw2 * 0.82} ${-L * 0.7}L${hw2 * 0.3} ${-L}H${-hw2 * 0.3}L${-hw2 * 0.82} ${-L * 0.7}Z`} fill={BLUE} stroke={INK} strokeWidth={sw} />
              {Array.from({ length: Math.max(0, Math.floor((L - 22) / 6)) }, (_, i) => 20 + i * 6).map((y) => (
                <path key={y} d={`M${-hw2 * 0.9} ${-y}L${hw2 * 0.9} ${-y - 2}`} stroke={PAPER} strokeWidth={1.3} />
              ))}
            </g>
          )}

          {/* coroa */}
          <path d={g.crown} fill={healthy ? GREEN_SOFT : PAPER} stroke={outline} strokeWidth={sw} strokeDasharray={dash} />
          {g.grooves && !ghost && <path d={g.grooves} fill="none" stroke={GROOVE} strokeWidth={0.9} opacity={0.7} />}

          <g clipPath={`url(#${id("c")})`}>
            {prosthesis && (
              <>
                <path d={g.crown} fill={BLUE} stroke={INK} strokeWidth={sw * 2} />
                <path d={`M${-hw * 0.5} ${ch * 0.25}V${ch * 0.7}`} stroke={PAPER} strokeWidth={3} opacity={0.45} />
                <path d={`M${-c} ${ch * 0.12}H${c}`} stroke={PAPER} strokeWidth={1.6} />
              </>
            )}
            {has("restored") && (
              <g>
                <path d={blob(restoredShift, cy, hw * 0.68, ch * 0.31)} fill={BLUE} stroke={PAPER} strokeWidth={2} />
                <path d={blob(restoredShift, cy, hw * 0.68, ch * 0.31, 0.8)} fill="none" stroke={INK} strokeWidth={0.9} />
              </g>
            )}
            {has("failed_restoration") && (
              <g>
                <path d={blob(0, cy, hw * 0.74, ch * 0.34)} fill={RED} stroke={INK} strokeWidth={1.6} />
                <path d={blob(0, cy, hw * 0.74, ch * 0.34, 0.7)} fill="none" stroke={PAPER} strokeWidth={1.2} strokeDasharray="3 2" />
              </g>
            )}
            {has("decayed") && (
              <g>
                <path d={blob(dx, cy + dy, hw * 0.54, ch * 0.24)} fill={RED} stroke={INK} strokeWidth={1.4} />
                <path d={blob(dx, cy + dy, hw * 0.54, ch * 0.24, 0.5)} fill={INK} opacity={0.85} />
              </g>
            )}
          </g>

          {/* câmara pulpar obturada */}
          {has("has_endodontics") && !implant && !missing && (
            <ellipse cx={0} cy={ch * 0.3} rx={hw * 0.22} ry={ch * 0.13} fill={BLUE} stroke={PAPER} strokeWidth={1.4} />
          )}

          {/* fratura: rachadura atravessando coroa e raiz */}
          {has("fractured") && (
            <g clipPath={`url(#${id("all")})`} fill="none">
              {(() => {
                const d = `M${hw * 0.3} ${ch * 0.98}L0 ${ch * 0.6}L${hw * 0.22} ${ch * 0.35}L${-hw * 0.06} ${ch * 0.05}L${hw * 0.08} ${-rl * 0.2}L${-hw * 0.12} ${-rl * 0.4}L0 ${-rl * 0.6}`;
                return (<><path d={d} stroke={INK} strokeWidth={4.2} /><path d={d} stroke={RED} strokeWidth={2.2} /></>);
              })()}
            </g>
          )}
        </g>

        {/* mobilidade: marcas laterais */}
        {has("mobile") && (
          <g stroke={AMBER} strokeWidth={2} fill="none">
            <path d={`M${-hw - 2} -6Q${-hw - 6} 8 ${-hw - 2} 22`} /><path d={`M${hw + 2} -6Q${hw + 6} 8 ${hw + 2} 22`} />
          </g>
        )}
        {missing && (
          <g fill="none" strokeLinecap="round">
            <path d="M-13 -22L13 6M13 -22L-13 6" stroke={PAPER} strokeWidth={6} />
            <path d="M-13 -22L13 6M13 -22L-13 6" stroke={MUTED} strokeWidth={3} />
          </g>
        )}
        {impacted && (
          <g fill="none">
            <path d="M0 -34V8M-8 0L0 8L8 0" stroke={PAPER} strokeWidth={6} />
            <path d="M0 -34V8M-8 0L0 8L8 0" stroke={MUTED} strokeWidth={3} />
          </g>
        )}
      </g>
    </svg>
  );
}
