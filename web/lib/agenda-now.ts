/** Resumo "agora na clínica" do dia: quem está na cadeira, quem espera e quem é o próximo. Regra pura (sem React). */
export interface NowAppt { id: string; time?: string; status: string; kind?: string; name: string; }
export interface NowSummary {
  inChair: string[];
  waiting: string[];
  /** Próximo paciente ainda não chegado, a partir do horário atual. */
  next?: { time: string; name: string };
  /** Consultas de hoje que já passaram do horário sem chegada (confirmadas ou a confirmar). */
  late: number;
}

const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

export function buildNow(appts: NowAppt[], nowMin: number): NowSummary {
  const real = appts.filter((a) => a.kind !== "personal");
  const byTime = (a: NowAppt, b: NowAppt) => toMin(a.time ?? "00:00") - toMin(b.time ?? "00:00");
  const inChair = real.filter((a) => a.status === "in_service").sort(byTime).map((a) => a.name);
  const waiting = real.filter((a) => a.status === "waiting").sort(byTime).map((a) => a.name);
  const pending = real.filter((a) => (a.status === "confirmed" || a.status === "to_confirm") && a.time).sort(byTime);
  const nextA = pending.find((a) => toMin(a.time!) >= nowMin);
  return { inChair, waiting, next: nextA ? { time: nextA.time!, name: nextA.name } : undefined, late: pending.filter((a) => toMin(a.time!) < nowMin).length };
}
