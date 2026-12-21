// Chamada de pacientes para o painel da sala de espera. Puro.
// Regra de privacidade: o painel só recebe `PublicCall` (primeiro nome + inicial do sobrenome, ou só a senha, e o local).
// Nunca CPF, telefone, nascimento, procedimento, observação ou financeiro: este módulo nem recebe esses campos.
export type CallMode = "name" | "ticket";
export interface PublicCall { id: string; seq: number; label: string; place?: string; at: string }

const SMALL = new Set(["da", "de", "do", "das", "dos", "e"]);
/** "Maria de Souza Lima" → "Maria S."; nome único → "Maria". Partículas (de, da...) não viram inicial. */
export function publicName(full: string): string {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "Paciente";
  const rest = parts.slice(1).filter((p) => !SMALL.has(p.toLowerCase()));
  const first = parts[0][0].toUpperCase() + parts[0].slice(1).toLowerCase();
  return rest.length ? `${first} ${rest[0][0].toUpperCase()}.` : first;
}

/** Só quem está na recepção (aguardando) pode ser chamado. */
export const canCall = (status: string) => status === "waiting";

/** Senha curta e estável por atendimento do dia: "A" + número sequencial. */
export const ticketOf = (seq: number) => `A${String(seq).padStart(3, "0")}`;

export function makeCall(input: { id: string; seq: number; fullName: string; mode: CallMode; place?: string; at: string }): PublicCall {
  return { id: input.id, seq: input.seq, label: input.mode === "ticket" ? `Senha ${ticketOf(input.seq)}` : publicName(input.fullName), place: input.place?.trim() || undefined, at: input.at };
}

/** Histórico curto: mais recente primeiro, no máximo `max`, e chamadas mais velhas que `maxAgeMs` somem. Repetir uma chamada a coloca de novo no topo sem duplicar. */
export function pushCall(list: PublicCall[], call: PublicCall, now: number, max = 6, maxAgeMs = 2 * 60 * 60 * 1000): PublicCall[] {
  return [call, ...list.filter((c) => c.id !== call.id)].filter((c) => now - Date.parse(c.at) <= maxAgeMs).slice(0, max);
}
export const nextSeq = (list: PublicCall[]) => list.reduce((m, c) => Math.max(m, c.seq), 0) + 1;

/** Lê o que veio do armazenamento sem confiar nele: formato errado vira lista vazia; só os campos públicos são mantidos. */
export function parseCalls(raw: string | null): PublicCall[] {
  try {
    const v = JSON.parse(raw ?? "[]");
    if (!Array.isArray(v)) return [];
    return v.filter((c) => c && typeof c.id === "string" && typeof c.label === "string" && typeof c.at === "string" && Number.isFinite(c.seq))
      .map((c) => ({ id: c.id, seq: Number(c.seq), label: String(c.label).slice(0, 60), place: typeof c.place === "string" ? c.place.slice(0, 60) : undefined, at: c.at }));
  } catch { return []; }
}
