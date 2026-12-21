// Série de agendamentos: valida TODAS as datas antes de gravar qualquer uma (tudo ou nada). Puro.
import { prepareAppointment } from "./agenda.ts";
import type { Appointment, Db } from "./types";

export interface SeriesCheck {
  ok: boolean;
  /** Uma entrada por data, na ordem; `error` preenchido nas que não podem ser gravadas. */
  items: { date: string; error?: string }[];
  /** Agendamentos já limpos, prontos para gravar (só quando ok). */
  ready: (Omit<Appointment, "id">)[];
}

/**
 * Simula a série inteira contra a agenda atual. Cada ocorrência já validada passa a existir para a seguinte
 * (assim duas datas da própria série que se chocam também aparecem). Não grava nada.
 */
export function checkSeries(db: Pick<Db, "appointments" | "timeBlocks" | "professionals"> & { rooms?: Db["rooms"] }, base: Omit<Appointment, "id">, dates: string[]): SeriesCheck {
  const items: SeriesCheck["items"] = [];
  const ready: SeriesCheck["ready"] = [];
  const sim = { ...db, appointments: [...db.appointments] };
  dates.forEach((date, i) => {
    try {
      const one = prepareAppointment(sim, { ...base, date });
      ready.push(one);
      sim.appointments.push({ ...one, id: `__series_${i}` });
      items.push({ date });
    } catch (e) {
      items.push({ date, error: e instanceof Error ? e.message : "Agendamento inválido." });
    }
  });
  return { ok: items.every((x) => !x.error), items, ready };
}

/** Mensagem única para mostrar antes de gravar: lista as datas com problema. */
export function seriesProblem(check: SeriesCheck, fmt: (iso: string) => string = (d) => d): string | undefined {
  const bad = check.items.filter((x) => x.error);
  if (!bad.length) return undefined;
  const first = bad[0];
  return `${bad.length === 1 ? "Uma data da série tem problema" : `${bad.length} datas da série têm problema`}: ${fmt(first.date)}. ${first.error} Nada foi salvo; corrija ou marque "Forçar encaixe".`;
}
