// Feriados: calendário nacional calculado por regra (versionado, revisável) + feriados/recessos cadastrados pela clínica.
// Puro, sem imports de execução. Nenhuma data é "inventada": tudo sai da regra abaixo ou do cadastro da clínica.
//
// AVISO x FECHAMENTO: um feriado, por si só, é só um aviso na agenda. A clínica só "fecha" naquele dia se
// cadastrar o dia com closed = true. Fechado: não sugere horário e pede encaixe consciente para marcar.

export interface ClinicHoliday { id: string; date: string; name: string; /** true = a clínica não atende nesse dia */ closed: boolean }
export interface Holiday { date: string; label: string; /** "nacional" vem da regra; "clínica" do cadastro */ source: "nacional" | "clínica"; closed: boolean }

/** Versão da lista nacional. Mude quando a regra mudar (ex.: novo feriado federal) para ficar rastreável. */
export const NATIONAL_VERSION = "BR-2024";

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano). */
export function easter(year: number): string {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(year, month, day);
}

/** Soma dias a uma data yyyy-mm-dd sem depender do fuso (UTC puro). */
export function shiftDay(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** Feriados nacionais do ano. Carnaval e Corpus Christi são pontos facultativos (aparecem como aviso, nunca fecham sozinhos). */
export function nationalHolidays(year: number): Holiday[] {
  const e = easter(year);
  const fixed: [number, number, string][] = [
    [1, 1, "Confraternização Universal"], [4, 21, "Tiradentes"], [5, 1, "Dia do Trabalho"], [9, 7, "Independência do Brasil"],
    [10, 12, "Nossa Senhora Aparecida"], [11, 2, "Finados"], [11, 15, "Proclamação da República"], [11, 20, "Dia da Consciência Negra"], [12, 25, "Natal"],
  ];
  const list: Holiday[] = fixed.map(([m, d, label]) => ({ date: iso(year, m, d), label, source: "nacional", closed: false }));
  list.push({ date: shiftDay(e, -2), label: "Sexta-feira Santa", source: "nacional", closed: false });
  list.push({ date: shiftDay(e, -48), label: "Carnaval (ponto facultativo)", source: "nacional", closed: false });
  list.push({ date: shiftDay(e, -47), label: "Carnaval (ponto facultativo)", source: "nacional", closed: false });
  list.push({ date: shiftDay(e, 60), label: "Corpus Christi (ponto facultativo)", source: "nacional", closed: false });
  return list.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Tudo o que cai no dia: nacional + cadastro da clínica. Se a clínica cadastrou o mesmo dia, o cadastro dela manda
 * (inclusive o `closed`), e o nome nacional não é repetido.
 */
export function holidaysOnDate(date: string, custom: ClinicHoliday[] | undefined): Holiday[] {
  const own = (custom ?? []).filter((h) => h.date === date).map((h): Holiday => ({ date, label: h.name, source: "clínica", closed: h.closed }));
  const year = Number(date.slice(0, 4));
  if (!Number.isInteger(year) || year < 1900 || year > 2200) return own;
  const national = nationalHolidays(year).filter((h) => h.date === date && !own.some((o) => o.label.toLowerCase() === h.label.toLowerCase()));
  return [...own, ...national];
}

/** O dia está fechado por cadastro da clínica? Devolve o feriado/recesso que fecha, ou undefined. */
export function closedHoliday(date: string, custom: ClinicHoliday[] | undefined): ClinicHoliday | undefined {
  return (custom ?? []).find((h) => h.date === date && h.closed);
}

/** Valida o cadastro de um feriado da clínica. Devolve o registro limpo ou lança. */
export function checkHoliday(h: { date: string; name: string; closed: boolean }, others: ClinicHoliday[], selfId?: string): { date: string; name: string; closed: boolean } {
  const name = h.name.trim().replace(/\s+/g, " ");
  if (!name) throw new Error("Dê um nome ao feriado ou recesso.");
  if (name.length > 80) throw new Error("O nome pode ter até 80 caracteres.");
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(h.date);
  const ok = m && (() => { const t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return t.getUTCFullYear() === +m[1] && t.getUTCMonth() === +m[2] - 1 && t.getUTCDate() === +m[3]; })();
  if (!ok) throw new Error("Data inválida.");
  if (others.some((o) => o.id !== selfId && o.date === h.date && o.name.trim().toLowerCase() === name.toLowerCase())) throw new Error("Esse feriado já está cadastrado nesse dia.");
  return { date: h.date, name, closed: !!h.closed };
}
