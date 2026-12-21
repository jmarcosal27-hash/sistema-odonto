// Regras puras de salas/cadeiras. Sem imports de execução (roda no Node nos testes e nas duas camadas de dados).

export interface RoomLike { id: string; name: string; active: boolean }

export const MAX_ROOM_NAME = 60;

/** Nome limpo da sala. Lança em português se vazio, longo demais ou repetido (sem diferenciar maiúsculas e acentos de caixa). */
export function checkRoomName(name: string, others: RoomLike[], selfId?: string): string {
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean) throw new Error("Dê um nome à sala (ex.: Sala 1 ou Cadeira 2).");
  if (clean.length > MAX_ROOM_NAME) throw new Error(`O nome da sala pode ter até ${MAX_ROOM_NAME} caracteres.`);
  if (others.some((r) => r.id !== selfId && r.name.trim().toLowerCase() === clean.toLowerCase())) throw new Error("Já existe uma sala com esse nome.");
  return clean;
}

/**
 * Motivo de a sala não poder receber esta reserva, ou null se pode.
 * `previousRoomId`: a sala que o agendamento já tinha (editar sem trocar de sala, mesmo inativa, continua permitido).
 */
export function roomIssue(rooms: RoomLike[] | undefined, roomId: string | undefined, previousRoomId?: string): string | null {
  if (!roomId) return null;
  const room = rooms?.find((r) => r.id === roomId);
  if (!room) return "Sala não encontrada.";
  if (!room.active && previousRoomId !== roomId) return `${room.name} está inativa e não recebe novas reservas.`;
  return null;
}
