import { useId } from "react";
import type { ToothCondition } from "@/lib/types";
import { isUpperTooth, toothType, type ToothType } from "@/lib/teeth";

/**
 * Dente em SVG próprio, desenhado por tipo e posição (vista vestibular).
 * Quadro de desenho único: raiz para cima (y negativo), coroa para baixo, mesial em +x.
 * Arcada inferior = espelho vertical; lado esquerdo do paciente (quadrantes 2, 3, 6, 7) = espelho horizontal.
 * Só tokens de cor do tema (var(--...)), sem degradê. As condições são desenhadas no mesmo quadro.
 */
const INK = "var(--ink)", MUTED = "var(--ink-muted)", PAPER = "var(--surface-100)", GROOVE = "var(--border-strong)";
const BLUE = "var(--stage-blue)", RED = "var(--danger)", AMBER = "var(--warning)", GREEN = "var(--success)", GREEN_SOFT = "var(--success-soft)";

const isLeft = (n: number) => { const q = Math.floor(n / 10); return q === 2 || q === 3 || q === 6 || q === 7; };

/** Dimensões em unidades do viewBox (48 de largura): cw largura da coroa, ch altura da coroa, rl comprimento da raiz. */
interface Dim { cw: number; ch: number; rl: number }
const DIMS = {
  decUpper: [{ cw: 26, ch: 24, rl: 34 }, { cw: 22, ch: 22, rl: 32 }, { cw: 22, ch: 26, rl: 38 }, { cw: 34, ch: 20, rl: 30 }, { cw: 38, ch: 20, rl: 30 }],
  decLower: [{ cw: 15, ch: 22, rl: 32 }, { cw: 17, ch: 23, rl: 33 }, { cw: 20, ch: 25, rl: 38 }, { cw: 30, ch: 20, rl: 30 }, { cw: 36, ch: 20, rl: 30 }],
} satisfies Record<string, readonly Dim[]>;

interface Root { bx: number; bw: number; ax: number; len: number }
interface Geo { crown: string; roots: string[]; canals: string[]; grooves: string; hw: number; ch: number; rl: number; c: number }

const f = (v: number) => Math.round(v * 10) / 10;
const SX = 1.15, SY = 1.1;
/** Aplica uma função aos pares (x, y) de um path (aceita H/V: o eixo ausente fica fixo). */
function mapPath(d: string, fn: (x: number, y: number) => [number, number]) {
  let out = "", cmd = "", buf: number[] = [];
  for (const m of d.matchAll(/([A-Za-z])|(-?\d*\.?\d+)/g)) {
    if (m[1]) { out += m[1]; cmd = m[1].toUpperCase(); buf = []; continue; }
    buf.push(parseFloat(m[2]));
    if (cmd === "V") { out += `${f(fn(0, buf[0])[1])} `; buf = []; }
    else if (cmd === "H") { out += `${f(fn(buf[0], 0)[0])} `; buf = []; }
    else if (buf.length === 2) { const [x, y] = fn(buf[0], buf[1]); out += `${f(x)} ${f(y)} `; buf = []; }
  }
  return out.replace(/ ([A-Za-z])/g, "$1").trim();
}

const rootPath =({ bx, bw, ax, len }: Root) =>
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
  if (!dec) {
    const sp = PERM[upper ? "upper" : "lower"][unit - 1] ?? PERM.upper[0];
    // Coroa maior (x1.15 largura, x1.1 altura) e raízes alargadas igual, sem degrau no colo; raízes levemente curvas (molar: divergentes).
    const molar = type === "molar", amt = molar ? 4.5 : 3;
    const shape = (d: string, dir: number) => mapPath(d, (x, y) => [x * SX + (y < 0 ? dir * amt * Math.min(1, -y / sp.rl) ** 2 : 0), y]);
    const side = (d: string) => {
      const xs = (d.match(/-?\d*\.?\d+/g) ?? []).filter((_, i) => i % 2 === 0).map(Number);
      const m = xs.reduce((a, b) => a + b, 0) / xs.length;
      return molar ? (Math.abs(m) < 2 ? 0.4 : Math.sign(m)) : -1;
    };
    return {
      crown: mapPath(sp.crown, (x, y) => [x * SX, y * SY]), grooves: mapPath(sp.grooves ?? "", (x, y) => [x * SX, y * SY]),
      roots: sp.roots.map((r) => shape(r[0], side(r[0]))), canals: sp.roots.map((r) => shape(r[1], side(r[0]))),
      hw: sp.hw * SX, ch: sp.ch * SY, rl: sp.rl, c: sp.c * SX,
    };
  }
  const dims = upper ? DIMS.decUpper : DIMS.decLower;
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

/**
 * Permanentes: um desenho autoral por tipo/posição. Quadro: colo em y=0, coroa até y=ch, raiz até y=-rl, mesial em +x.
 * hw = meia-largura da coroa, c = meia-largura do colo; roots = [contorno, canal].
 */
interface Spec { hw: number; ch: number; rl: number; c: number; crown: string; roots: [string, string][]; grooves?: string }
const PERM = {
  upper: [
    { hw: 15, ch: 35, rl: 50, c: 10, crown: "M-9.5 0C-12.5 9-15 20-14.6 28.5Q-14.2 34-8.5 34.6L8.5 34.6Q14.8 34 15 27.5C15.2 18 12.5 8 10 0Z",
      roots: [["M-9 1C-8.5 -14-5.5 -33-2.5 -47.5Q-1 -50 1 -46C5.5 -33 9 -14 9.8 1Z", "M0 -2Q-1 -22-1.5 -42"]] },
    { hw: 12, ch: 31, rl: 46, c: 8, crown: "M-7.5 0C-10 8-12 18-11.8 25.5Q-11.4 30.5-6.5 31L6.5 31Q11.6 30.5 12 24C12.2 16 10 7 8 0Z",
      roots: [["M-7.2 1C-7 -13-5 -30-4 -43Q-2.5 -46-0.5 -42C3 -30 7 -13 7.8 1Z", "M0 -2Q-1.5 -20-3 -39"]] },
    { hw: 12.5, ch: 37, rl: 60, c: 9, crown: "M-8 0C-11 7-12.5 16-12.4 23L-9 29Q-3 35 0.5 37Q4 35 9.5 29L12 22C12.6 14 11 6 9 0Z",
      roots: [["M-7.5 1C-7.5 -16-6 -38-2.5 -57Q-1 -60 0.5 -56C4 -38 8 -16 8.8 1Z", "M0 -2Q-1 -25-2 -52"]] },
    { hw: 12.5, ch: 28, rl: 44, c: 8.5, crown: "M-8 0C-10.5 5-12.4 12-12.3 19Q-12 25-7 26.5Q-3 28 0 26Q3 28 7 26.5Q12 25 12.3 19C12.4 12 10.5 5 8 0Z",
      roots: [["M-8 1C-8.5 -12-9.5 -26-9.5 -38Q-8 -42-6 -37C-4 -28-1.5 -20 0 -16C1.5 -20 4 -28 6.5 -38Q8.5 -42 10 -37C9.5 -25 9 -12 8 1Z", "M-4 -2Q-6 -18-7.5 -34M4 -2Q6 -18 8 -34"]], grooves: "M0 26V15" },
    { hw: 12.5, ch: 27, rl: 46, c: 8.5, crown: "M-8 0C-10.5 5-12.2 11-12.2 18Q-12 24-7 25.5Q-3 27 0 25Q3 27 7 25.5Q12 24 12.4 18C12.4 11 10.5 5 8 0Z",
      roots: [["M-7.5 1C-7.5 -12-6 -28-3.5 -42Q-1.5 -46 0.5 -42C4 -28 7.5 -12 8 1Z", "M0 -2Q-1 -22-2 -38"]], grooves: "M0 25V14" },
    { hw: 20, ch: 26, rl: 42, c: 14, crown: "M-14 0C-17 4-20 10-20 16Q-20 23-14 24.5Q-9 26-5 24Q0 22.5 5 24Q9 26 14 24.5Q20 23 20 16C20 10 17 4 14 0Z",
      roots: [["M-4 1C-4.5 -14-3.5 -28-1 -40Q1 -43 3 -40C5 -28 5.5 -14 5 1Z", "M0 -2Q0 -20 1 -37"],
        ["M5 1C7 -12 11 -24 15 -37Q17.5 -40 18.5 -36C18.5 -24 16 -12 14 1Z", "M9 -2Q12 -18 16 -34"],
        ["M-14 1C-15 -12-17 -24-18 -36Q-16.5 -40-14 -36C-10 -24-7.5 -12-5 1Z", "M-9 -2Q-12 -18-16 -33"]], grooves: "M-5 24V12M5 24V12" },
    { hw: 19, ch: 24, rl: 38, c: 13, crown: "M-13 0C-16 4-19 9-19 15Q-19 22-13 23.5Q-8 25-4 23Q0 21.5 4 23Q8 25 13 23.5Q19 22 19 15C19 9 16 4 13 0Z",
      roots: [["M-4 1C-4 -14-2 -28 0 -36Q2 -38 3.5 -35C4.5 -24 5 -12 4.5 1Z", "M0 -2Q0 -18 1 -33"],
        ["M4 1C6 -12 8 -24 11 -35Q13 -38 14.5 -34C14.5 -22 13.5 -11 13 1Z", "M8 -2Q10 -16 12 -32"],
        ["M-13 1C-13.5 -12-14 -24-14.5 -34Q-13 -38-11 -34C-8 -24-6.5 -12-4.5 1Z", "M-8 -2Q-11 -16-13 -31"]], grooves: "M-4 23V12M4 23V12" },
    { hw: 17, ch: 22, rl: 34, c: 12, crown: "M-12 0C-14.5 4-17 9-17 14Q-17 20-12 21.5Q-7 23-3 21.5Q0 20 3 21.5Q7 23 12 21.5Q17 20 17 14C17 9 14.5 4 12 0Z",
      roots: [["M-11 1C-11 -10-12 -22-15 -31Q-12.5 -34-9.5 -31C-6 -23-3 -14 0 -9C3 -16 7 -26 11 -29Q13.5 -29 13 -26C11.5 -16 11.5 -8 11 1Z", "M0 -2Q-3 -14-11 -29"]], grooves: "M0 21V11" },
  ],
  lower: [
    { hw: 9, ch: 32, rl: 47, c: 6.5, crown: "M-6.5 0C-8 8-9 18-9 27Q-9 31.5-5 32L5 32Q9 31.5 9 27C9 18 8 8 6.5 0Z",
      roots: [["M-6 1C-6 -14-4.5 -32-2 -45Q0 -48 1.5 -44C4 -32 6.5 -14 6.5 1Z", "M0 -2Q-0.5 -22-0.5 -42"]] },
    { hw: 10.5, ch: 33, rl: 49, c: 7.5, crown: "M-7.5 0C-9.5 8-10.5 18-10.5 27.5Q-10.5 32-6 32.5L6 32.5Q10.5 32 10.5 27C10.5 18 9.5 8 7.5 0Z",
      roots: [["M-7 1C-7 -14-5.5 -32-3.5 -46Q-1.5 -49 0.5 -45C4 -32 7.5 -14 7.5 1Z", "M0 -2Q-1 -22-2 -44"]] },
    { hw: 12, ch: 36, rl: 60, c: 7.5, crown: "M-7.5 0C-10 7-12 15-12 23L-8 29Q-3 34 0 36Q3 34 8 29L12 22C12 14 10 6 7.5 0Z",
      roots: [["M-7 1C-7 -16-5.5 -38-2.5 -56Q-1 -59 0.5 -55C3.5 -38 7.5 -16 8 1Z", "M0 -2Q-1 -25-2 -52"]] },
    { hw: 11.5, ch: 28, rl: 49, c: 7.5, crown: "M-7.5 0C-10 6-11.5 13-11.4 19Q-11 25-6.5 26.5Q-3 28 1 26Q5 24.5 8 25.5Q11.5 24 11.5 18C11.5 11 9.5 5 7.5 0Z",
      roots: [["M-7 1C-7 -14-5.5 -32-3 -46Q-1 -49 1 -45C4 -32 7 -14 7.5 1Z", "M0 -2Q-1 -22-2 -44"]] },
    { hw: 12, ch: 27, rl: 49, c: 8, crown: "M-8 0C-10.5 5-12 11-12 18Q-11.8 24-7 25.5Q-3 27 0 25.5Q3 27 7 25.5Q12 24 12.2 18C12.2 11 10.5 5 8 0Z",
      roots: [["M-7.5 1C-7.5 -14-6 -32-3.5 -46Q-1.5 -49 0.5 -45C4 -32 7.5 -14 8 1Z", "M0 -2Q-1 -22-2 -44"]], grooves: "M0 25V14" },
    { hw: 20, ch: 26, rl: 44, c: 14, crown: "M-14 0C-17 4-20 10-20 16Q-20 23-15 24.5Q-11 26-8 24Q-4 22.5 0 24Q4 25.5 8 24Q11 26 15 24.5Q20 23 20 16C20 10 17 4 14 0Z",
      roots: [["M2 1C3 -12 6 -26 9 -38Q10.5 -43 13 -39C15 -28 15 -12 14 1Z", "M8 -2Q10 -18 12 -37"],
        ["M-14 1C-15 -12-14.5 -28-12.5 -40Q-10 -44-7.5 -38C-5.5 -26-3.5 -12-2 1Z", "M-8 -2Q-11 -18-11 -38"]], grooves: "M-8 24V12M0 23V12M8 24V12" },
    { hw: 18.5, ch: 25, rl: 42, c: 13, crown: "M-13 0C-16 4-18.5 10-18.5 16Q-18.5 22.5-13 24Q-9 25.5-4 23.5Q0 22 4 23.5Q9 25.5 13 24Q18.5 22.5 18.5 16C18.5 10 16 4 13 0Z",
      roots: [["M2 1C3 -12 5 -25 8 -36Q9.5 -41 12 -37C13.5 -26 13.5 -12 13 1Z", "M7 -2Q9 -18 11 -35"],
        ["M-13 1C-14 -12-13.5 -26-12 -37Q-9.5 -42-7 -36C-5 -25-3 -12-2 1Z", "M-7 -2Q-10 -18-10 -36"]], grooves: "M-4 23V12M4 23V12" },
    { hw: 17, ch: 22, rl: 36, c: 12, crown: "M-12 0C-14.5 4-17 9-17 14Q-17 20-12 21.5Q-7 23-3 21.5Q0 20 3 21.5Q7 23 12 21.5Q17 20 17 14C17 9 14.5 4 12 0Z",
      roots: [["M-11 1C-11 -10-11 -22-9 -33Q-6 -37-3 -32C0 -22 3 -12 4 -8C6 -16 9 -26 12 -31Q14 -31 13.5 -27C12 -16 11.5 -8 11 1Z", "M0 -2Q-4 -14-7 -31"]], grooves: "M0 21V11" },
  ],
} satisfies Record<string, Spec[]>;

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
  const outline = healthy ? GREEN : ghost ? MUTED : GROOVE;
  const dash = ghost || erupting ? "3 2" : undefined;
  const sw = 1.3;

  const cy = ch * 0.5;
  const restoredShift = has("decayed") ? -cw * 0.14 : 0;
  const dx = has("restored") ? cw * 0.2 : 0, dy = has("restored") ? ch * 0.1 : 0;
  const frame = `scale(${isLeft(n) ? -1 : 1} ${upper ? 1 : -1})`;
  const vb = upper ? "-26 -62 52 106" : "-26 -42 52 106";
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
          {!implant && g.roots.map((d, i) => <path key={i} d={d} fill={PAPER} stroke={outline} strokeWidth={sw} strokeDasharray={dash} />)}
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
