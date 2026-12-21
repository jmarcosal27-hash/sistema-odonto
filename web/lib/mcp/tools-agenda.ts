import { z } from "zod";
import type { Appointment, AppointmentProcedure, AppointmentStatus, Professional, TimeBlock, Room } from "../types.ts";
import { validateWorkingHours, type WorkingHours } from "../availability.ts";
import { buildReport, daysBetween } from "../agenda-report.ts";
import { blockDates, canDeleteAppointment, MAX_BLOCK_DAYS, prepareAppointment, STATUS_LABEL, toMin } from "../agenda.ts";
import type { Row } from "./store.ts";
import {
  ToolError, tool, type Tool, type ToolCtx, confirmar, D_PACIENTE, D_DATA, D_DESTRUTIVA, D_RESPOSTA, isoDate, hhmm, uuid, txt, cents, todayIn, addDays,
  needPatient, need, patientEvent, touchVisit, touch, str, MAX_BATCH, range, procId,
} from "./kit.ts";

// Agenda: consultas, bloqueios, lista de espera e profissionais (leitura). As regras de conflito de horário vêm de lib/agenda.ts,
// as mesmas da tela. O token age como dono: `canDeleteAppointment("owner")` é verdadeiro.

const STATUS = ["to_confirm", "confirmed", "waiting", "in_service", "done", "no_show", "cancelled"] as const;

const mapProcs = (v: unknown): AppointmentProcedure[] | undefined =>
  Array.isArray(v) && v.length ? v.map((p: Row) => ({ name: String(p.name), priceCents: Number(p.price_cents), durationMinutes: Number(p.duration_minutes), procedureId: p.procedure_id ? String(p.procedure_id) : undefined })) : undefined;
const toAppt = (r: Row): Appointment => ({
  id: String(r.id), patientId: str(r.patient_id) ?? undefined, title: str(r.title) ?? undefined, kind: r.kind as Appointment["kind"], date: String(r.date),
  time: r.time ? String(r.time).slice(0, 5) : undefined, durationMinutes: Number(r.duration_minutes), status: r.status as AppointmentStatus, notes: str(r.notes) ?? undefined,
  professionalId: str(r.professional_id) ?? undefined, procedures: mapProcs(r.procedures), label: str(r.label) ?? undefined, forced: r.forced ? true : undefined, roomId: str(r.room_id) ?? undefined,
});
const toRoom = (r: Row): Room => ({ id: String(r.id), name: String(r.name), active: !!r.active });
const toBlock = (r: Row): TimeBlock => ({ id: String(r.id), professionalId: str(r.professional_id) ?? undefined, date: String(r.date), startTime: String(r.start_time).slice(0, 5), endTime: String(r.end_time).slice(0, 5), reason: String(r.reason) });
const toPro = (r: Row): Professional => ({ id: String(r.id), name: String(r.name), color: String(r.color), active: !!r.active, ...(r.working_hours && !validateWorkingHours(r.working_hours) ? { workingHours: r.working_hours as WorkingHours } : {}) });

/** Dados que as regras de conflito precisam: compromissos e bloqueios do dia e a lista de profissionais da clínica. */
async function agendaDb(ctx: ToolCtx, dates: string[]) {
  const [appointments, blocks, pros, rooms, hols] = await Promise.all([
    ctx.db.rows("appointments", { in: { date: dates }, limit: 2000 }), ctx.db.rows("time_blocks", { in: { date: dates }, limit: 2000 }), ctx.db.rows("professionals", { limit: 500 }),
    ctx.db.rows("rooms", { limit: 200 }), ctx.db.rows("clinic_holidays", { limit: 500 }),
  ]);
  return { appointments: appointments.map(toAppt), timeBlocks: blocks.map(toBlock), professionals: pros.map(toPro), rooms: rooms.map(toRoom), holidays: hols.map((h) => ({ id: String(h.id), date: String(h.date).slice(0, 10), name: String(h.name), closed: !!h.closed })) };
}

/** Profissional por id ou por nome (nome exato sem acento/caixa, ou único que contenha o texto). */
async function resolvePro(ctx: ToolCtx, id?: string, name?: string): Promise<string | undefined> {
  if (id) { await need(ctx, "professionals", id, "Profissional"); return id; }
  if (!name) return undefined;
  const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const all = (await ctx.db.rows("professionals", { limit: 500 })).filter((p) => p.active);
  const exact = all.filter((p) => plain(String(p.name)) === plain(name));
  const hit = exact.length ? exact : all.filter((p) => plain(String(p.name)).includes(plain(name)));
  if (hit.length === 1) return String(hit[0].id);
  throw new ToolError(hit.length ? `Mais de um profissional combina com "${name}": ${hit.map((p) => p.name).join(", ")}. Use profissional_id (listar_profissionais).` : `Profissional "${name}" não encontrado. Veja listar_profissionais.`);
}

async function summary(ctx: ToolCtx, r: Row) {
  const [p, pro] = await Promise.all([r.patient_id ? ctx.db.one("patients", { eq: { id: r.patient_id } }) : null, r.professional_id ? ctx.db.one("professionals", { eq: { id: r.professional_id } }) : null]);
  return {
    id: r.id, data: r.date, hora: r.time ? String(r.time).slice(0, 5) : null, duracao_min: r.duration_minutes, situacao: r.status, situacao_texto: STATUS_LABEL[r.status as AppointmentStatus] ?? r.status, tipo: r.kind,
    paciente_id: r.patient_id ?? null, paciente: p?.full_name ?? null, profissional_id: r.professional_id ?? null, profissional: pro?.name ?? null,
    procedimentos: mapProcs(r.procedures)?.map((x) => x.name) ?? [], encaixe: !!r.forced,
  };
}

const procIn = z.object({ nome: txt(120), valor: z.number().min(0).max(1_000_000).default(0), duracao_min: z.number().int().min(1).max(600).default(30), procedimento_id: procId.optional() }).strict();
const rowProcs = (list?: z.infer<typeof procIn>[]) => (list ?? []).map((p) => ({ name: p.nome, price_cents: cents(p.valor), duration_minutes: p.duracao_min, ...(p.procedimento_id ? { procedure_id: p.procedimento_id } : {}) }));

export const AGENDA_TOOLS: Tool[] = [
  tool({
    name: "listar_salas",
    description: "Lista as salas/cadeiras cadastradas na agenda, com id e se estão ativas. Use para obter o sala_id antes de marcar uma consulta numa sala específica. Duas consultas no mesmo horário não podem usar a mesma sala.",
    scope: ["agenda:read", "agenda:write"], input: z.object({}).strict(),
    async run(_a, ctx) { return { salas: (await ctx.db.rows("rooms", { order: [["name", true]], limit: 200 })).map((r) => ({ id: r.id, nome: r.name, ativa: r.active })) }; },
  }),

  tool({
    name: "relatorio_agenda",
    description: "Números agregados da agenda num período de até 62 dias: agendamentos, atendidos, faltas, cancelamentos, taxa de faltas, ocupação e horário livre. Só totais: não devolve nomes de pacientes nem dados clínicos ou financeiros. Taxa e ocupação vêm nulas quando não há base de cálculo. Remarcações não estão disponíveis por aqui (remarcacoes sempre nulo).",
    scope: ["agenda:read", "agenda:write"],
    input: z.object({ de: isoDate, ate: isoDate, profissional_id: uuid.optional(), sala_id: uuid.optional() }).strict(),
    async run(a, ctx) {
      const dates = daysBetween(a.de, a.ate);
      if (!dates.length) throw new ToolError("A data inicial não pode ser depois da final.");
      if (dates.length > 62) throw new ToolError("Período máximo: 62 dias.");
      if (a.profissional_id) await need(ctx, "professionals", a.profissional_id, "Profissional");
      if (a.sala_id) await need(ctx, "rooms", a.sala_id, "Sala");
      const db = await agendaDb(ctx, dates);
      const r = buildReport(db, { from: a.de, to: a.ate, professionalId: a.profissional_id, roomId: a.sala_id });
      return { periodo: { de: a.de, ate: a.ate, dias: r.days }, agendamentos: r.scheduled, atendidos: r.done, faltas: r.noShow, cancelamentos: r.cancelled, taxa_de_faltas: r.noShowRate, ocupacao: r.occupancy, minutos_reservados: r.bookedMinutes, minutos_disponiveis: r.availableMinutes, minutos_livres: r.freeMinutes, remarcacoes: null };
    },
  }),

  tool({
    name: "listar_profissionais",
    description: "Lista os profissionais (dentistas ou cadeiras) cadastrados na agenda, com id, cor e se estão ativos. Use para obter o profissional_id antes de marcar ou bloquear horários.",
    scope: ["agenda:read", "agenda:write"], input: z.object({}).strict(),
    async run(_a, ctx) { return { profissionais: (await ctx.db.rows("professionals", { order: [["name", true]], limit: 200 })).map((p) => ({ id: p.id, nome: p.name, cor: p.color, ativo: p.active, expediente: p.working_hours ?? null })) }; },
  }),
  tool({
    name: "listar_bloqueios",
    description: "Lista os bloqueios de horário (folgas, reuniões, férias) num período de até 62 dias. Sem datas, usa de hoje em diante por 30 dias.",
    scope: ["agenda:read", "agenda:write"],
    input: z.object({ de: isoDate.optional(), ate: isoDate.optional() }).strict(),
    async run(a, ctx) {
      const today = todayIn(ctx.timezone, ctx.now), from = a.de ?? today, to = a.ate ?? addDays(from, 30);
      range(from, to);
      const rows = await ctx.db.rows("time_blocks", { gte: { date: from }, lte: { date: to }, order: [["date", true], ["start_time", true]], limit: 300 });
      return { de: from, ate: to, bloqueios: rows.map((b) => ({ id: b.id, data: b.date, inicio: String(b.start_time).slice(0, 5), fim: String(b.end_time).slice(0, 5), motivo: b.reason, profissional_id: b.professional_id ?? null })) };
    },
  }),
  tool({
    name: "listar_lista_espera",
    description: "Lista pacientes na lista de espera (aguardando encaixe) com período preferido e situação.",
    scope: ["agenda:read", "agenda:write"], input: z.object({ situacao: z.enum(["waiting", "contacted", "placed", "removed"]).optional() }).strict(),
    async run(a, ctx) {
      const rows = await ctx.db.rows("waitlist_entries", { eq: a.situacao ? { status: a.situacao } : undefined, in: a.situacao ? undefined : { status: ["waiting", "contacted"] }, order: [["created_at", true]], limit: 200 });
      const names = new Map((await ctx.db.rows("patients", { in: { id: rows.map((r) => r.patient_id) }, limit: 200 })).map((p) => [p.id, p.full_name]));
      return { total: rows.length, itens: rows.map((r) => ({ id: r.id, paciente_id: r.patient_id, paciente: names.get(r.patient_id) ?? null, periodo: r.period, situacao: r.status, observacoes: r.notes ?? null })) };
    },
  }),

  tool({
    name: "marcar_consulta", write: true, scope: "agenda:write",
    description: "Marca uma consulta, retorno ou compromisso pessoal na agenda, respeitando conflitos de horário e bloqueios (a mesma regra da tela). Se já existir o mesmo agendamento (mesmo paciente, dia, hora e profissional), devolve o existente sem duplicar." + D_PACIENTE + D_DATA +
      " Se o horário estiver ocupado, informe o dono e ofereça outro horário; só use forcar_encaixe=true se o dono pedir um encaixe." + D_RESPOSTA,
    input: z.object({
      paciente_id: uuid.optional(), tipo: z.enum(["consultation", "return", "personal"]).default("consultation"), titulo: txt(120).optional(),
      data: isoDate, hora: hhmm, duracao_min: z.number().int().min(5).max(600).default(30),
      profissional_id: uuid.optional(), profissional: txt(80).optional(), sala_id: uuid.optional(), procedimentos: z.array(procIn).max(20).optional(),
      observacoes: txt(1000).optional(), etiqueta: txt(30).optional(), forcar_encaixe: z.boolean().default(false),
    }).strict(),
    async run(a, ctx) {
      if (a.tipo !== "personal" && !a.paciente_id) throw new ToolError("Informe o paciente (paciente_id) para consultas e retornos.");
      if (a.tipo === "personal" && !a.titulo) throw new ToolError("Compromisso pessoal precisa de um título.");
      if (a.paciente_id) await needPatient(ctx, a.paciente_id);
      const professionalId = await resolvePro(ctx, a.profissional_id, a.profissional);
      if (a.sala_id) await need(ctx, "rooms", a.sala_id, "Sala");
      // Idempotência: o mesmo agendamento não é criado duas vezes (tentativa repetida da LLM).
      const same = await ctx.db.rows("appointments", { eq: { date: a.data, ...(a.paciente_id ? { patient_id: a.paciente_id } : {}), kind: a.tipo }, neq: { status: "cancelled" }, limit: 50 });
      const dup = same.find((r) => String(r.time ?? "").slice(0, 5) === a.hora && (str(r.professional_id) ?? "") === (professionalId ?? "") && (a.paciente_id || r.title === a.titulo));
      if (dup) { touch(ctx, dup.id); return { ja_existia: true, consulta: await summary(ctx, dup) }; }
      const cand: Omit<Appointment, "id"> = {
        patientId: a.paciente_id, title: a.titulo, kind: a.tipo, date: a.data, time: a.hora, durationMinutes: a.duracao_min, status: "to_confirm", notes: a.observacoes,
        professionalId, roomId: a.sala_id, procedures: a.procedimentos?.map((p) => ({ name: p.nome, priceCents: cents(p.valor), durationMinutes: p.duracao_min, procedureId: p.procedimento_id })),
        label: a.etiqueta, forced: a.forcar_encaixe || undefined,
      };
      let ready: Omit<Appointment, "id">;
      try { ready = prepareAppointment(await agendaDb(ctx, [a.data]), cand); } catch (e) { throw new ToolError(e instanceof Error ? e.message : "Agendamento inválido."); }
      const [row] = await ctx.db.insert("appointments", {
        patient_id: ready.patientId ?? null, title: ready.title ?? null, kind: ready.kind, date: ready.date, time: ready.time ?? null, duration_minutes: ready.durationMinutes,
        status: "to_confirm", notes: ready.notes ?? null, professional_id: ready.professionalId ?? null, label: ready.label ?? null, forced: !!ready.forced, procedures: rowProcs(a.procedimentos),
        ...(ready.roomId ? { room_id: ready.roomId } : {}),
      });
      touch(ctx, row.id, a.paciente_id);
      if (a.paciente_id) {
        await patientEvent(ctx, a.paciente_id, "appointment_scheduled", "Compromisso marcado", String(row.id));
        if (a.data >= todayIn(ctx.timezone, ctx.now)) await ctx.db.update("waitlist_entries", { eq: { patient_id: a.paciente_id }, in: { status: ["waiting", "contacted"] } }, { status: "placed" });
      }
      return { ja_existia: false, consulta: await summary(ctx, row) };
    },
  }),

  tool({
    name: "remarcar_consulta", write: true, scope: "agenda:write",
    description: "Muda a data, a hora, a duração ou o profissional de uma consulta existente, checando conflitos e bloqueios. Descubra o id com listar_agenda." + D_DATA + " Consultas encerradas ou canceladas não são remarcadas por aqui. Se houver conflito, avise o dono e ofereça outro horário." + D_RESPOSTA,
    input: z.object({ id: uuid, data: isoDate.optional(), hora: hhmm.optional(), duracao_min: z.number().int().min(5).max(600).optional(), profissional_id: uuid.optional(), sala_id: uuid.optional(), forcar_encaixe: z.boolean().default(false) }).strict(),
    async run(a, ctx) {
      const cur = await need(ctx, "appointments", a.id, "Consulta");
      if (cur.status === "done" || cur.status === "cancelled" || cur.status === "no_show") throw new ToolError("Esta consulta já foi encerrada ou cancelada. Marque uma nova consulta.");
      if (a.data === undefined && a.hora === undefined && a.duracao_min === undefined && a.profissional_id === undefined && a.sala_id === undefined) throw new ToolError("Informe o que mudar: data, hora, duracao_min, profissional_id ou sala_id.");
      if (a.sala_id) await need(ctx, "rooms", a.sala_id, "Sala");
      if (a.profissional_id) await need(ctx, "professionals", a.profissional_id, "Profissional");
      const next = toAppt({ ...cur, date: a.data ?? cur.date, time: a.hora ?? cur.time, duration_minutes: a.duracao_min ?? cur.duration_minutes, professional_id: a.profissional_id ?? cur.professional_id, room_id: a.sala_id ?? cur.room_id, forced: a.forcar_encaixe || cur.forced });
      let ready: Appointment;
      try { ready = prepareAppointment(await agendaDb(ctx, [next.date]), next); } catch (e) { throw new ToolError(e instanceof Error ? e.message : "Agendamento inválido."); }
      const [row] = await ctx.db.update("appointments", { eq: { id: a.id } }, { date: ready.date, time: ready.time ?? null, duration_minutes: ready.durationMinutes, professional_id: ready.professionalId ?? null, forced: !!ready.forced, ...(a.sala_id ? { room_id: a.sala_id } : {}) });
      touch(ctx, a.id);
      return { consulta: await summary(ctx, row) };
    },
  }),

  tool({
    name: "mudar_situacao_consulta", write: true, scope: "agenda:write",
    description: "Muda a situação de uma consulta: to_confirm (a confirmar), confirmed (confirmada), waiting (na espera), in_service (na cadeira), done (realizada), no_show (faltou) ou cancelled (cancelada). Use listar_agenda ou listar_consultas_pendentes para achar o id." + D_RESPOSTA,
    input: z.object({ id: uuid, situacao: z.enum(STATUS) }).strict(),
    async run(a, ctx) {
      const cur = await need(ctx, "appointments", a.id, "Consulta");
      const [row] = await ctx.db.update("appointments", { eq: { id: a.id } }, { status: a.situacao });
      touch(ctx, a.id);
      if (a.situacao === "done") await touchVisit(ctx, str(cur.patient_id), String(cur.date));
      return { consulta: await summary(ctx, row) };
    },
  }),

  tool({
    name: "cancelar_consulta", write: true, scope: "agenda:write",
    description: "Cancela uma consulta (libera o horário, mantém o registro no histórico). Não apaga nada. Para apagar de vez use excluir_consulta." + D_RESPOSTA,
    input: z.object({ id: uuid }).strict(),
    async run(a, ctx) {
      await need(ctx, "appointments", a.id, "Consulta");
      const [row] = await ctx.db.update("appointments", { eq: { id: a.id } }, { status: "cancelled" });
      touch(ctx, a.id);
      return { consulta: await summary(ctx, row) };
    },
  }),

  tool({
    name: "excluir_consulta", write: true, destructive: true, scope: "agenda:write",
    description: "Exclui DEFINITIVAMENTE um agendamento (não dá para desfazer). Prefira cancelar_consulta, que preserva o histórico." + D_DESTRUTIVA,
    input: z.object({ id: uuid, confirmar }).strict(),
    async run(a, ctx) {
      if (!canDeleteAppointment("owner")) throw new ToolError("Sem permissão.");
      const cur = await need(ctx, "appointments", a.id, "Consulta");
      const info = await summary(ctx, cur);
      const rows = await ctx.db.remove("appointments", { eq: { id: a.id } });
      if (!rows.length) throw new ToolError("Não foi possível excluir.");
      touch(ctx, a.id);
      return { excluida: true, consulta: info };
    },
  }),

  tool({
    name: "criar_bloqueio", write: true, scope: "agenda:write",
    description: `Bloqueia um horário na agenda (folga, reunião, férias) em um ou vários dias (até ${MAX_BATCH}). Informe \`datas\` OU \`de\` e \`ate\` (opcional pular_fim_de_semana). Sem profissional, vale para a clínica toda. Bloqueios iguais já existentes são ignorados.` + D_DATA + D_RESPOSTA,
    input: z.object({
      datas: z.array(isoDate).min(1).max(MAX_BATCH).optional(), de: isoDate.optional(), ate: isoDate.optional(), pular_fim_de_semana: z.boolean().default(false),
      hora_inicio: hhmm, hora_fim: hhmm, motivo: txt(80).default("Bloqueio"), profissional_id: uuid.optional(),
    }).strict(),
    async run(a, ctx) {
      if (toMin(a.hora_fim) <= toMin(a.hora_inicio)) throw new ToolError("A hora final precisa ser depois da inicial.");
      let dates = a.datas ?? (a.de && a.ate ? blockDates(a.de, a.ate, a.pular_fim_de_semana) : []);
      if (!dates.length) throw new ToolError("Informe `datas` ou `de` e `ate`.");
      if (dates.length > Math.min(MAX_BATCH, MAX_BLOCK_DAYS)) throw new ToolError(`No máximo ${MAX_BATCH} dias por vez.`);
      dates = [...new Set(dates)];
      if (a.profissional_id) await need(ctx, "professionals", a.profissional_id, "Profissional");
      const have = await ctx.db.rows("time_blocks", { in: { date: dates }, limit: 2000 });
      const fresh = dates.filter((d) => !have.some((b) => b.date === d && String(b.start_time).slice(0, 5) === a.hora_inicio && String(b.end_time).slice(0, 5) === a.hora_fim && (str(b.professional_id) ?? "") === (a.profissional_id ?? "")));
      const rows = fresh.length ? await ctx.db.insert("time_blocks", fresh.map((date) => ({ professional_id: a.profissional_id ?? null, date, start_time: a.hora_inicio, end_time: a.hora_fim, reason: a.motivo }))) : [];
      touch(ctx, ...rows.map((r) => r.id));
      return { criados: rows.length, ja_existiam: dates.length - fresh.length, bloqueios: rows.map((b) => ({ id: b.id, data: b.date })) };
    },
  }),
  tool({
    name: "remover_bloqueio", write: true, destructive: true, scope: "agenda:write",
    description: "Remove um bloqueio de horário (use listar_bloqueios para achar o id). Os horários voltam a ficar livres." + D_DESTRUTIVA,
    input: z.object({ id: uuid, confirmar }).strict(),
    async run(a, ctx) {
      const rows = await ctx.db.remove("time_blocks", { eq: { id: a.id } });
      if (!rows.length) throw new ToolError("Bloqueio não encontrado.");
      touch(ctx, a.id);
      return { removido: true, data: rows[0].date, inicio: String(rows[0].start_time).slice(0, 5), fim: String(rows[0].end_time).slice(0, 5) };
    },
  }),

  tool({
    name: "adicionar_lista_espera", write: true, scope: "agenda:write",
    description: "Coloca um paciente na lista de espera (para encaixe quando abrir um horário). Se já estiver na lista, devolve a entrada existente." + D_PACIENTE + D_RESPOSTA,
    input: z.object({ paciente_id: uuid, periodo: z.enum(["morning", "afternoon", "any"]).default("any"), observacoes: txt(300).optional() }).strict(),
    async run(a, ctx) {
      await needPatient(ctx, a.paciente_id);
      const ex = (await ctx.db.rows("waitlist_entries", { eq: { patient_id: a.paciente_id }, in: { status: ["waiting", "contacted"] }, limit: 1 }))[0];
      if (ex) { touch(ctx, ex.id); return { ja_existia: true, id: ex.id, periodo: ex.period, situacao: ex.status }; }
      const [row] = await ctx.db.insert("waitlist_entries", { patient_id: a.paciente_id, period: a.periodo, notes: a.observacoes ?? null });
      touch(ctx, row.id, a.paciente_id);
      return { ja_existia: false, id: row.id, periodo: row.period, situacao: row.status };
    },
  }),
  tool({
    name: "atualizar_lista_espera", write: true, scope: "agenda:write",
    description: "Muda a situação de uma entrada da lista de espera: waiting (aguardando), contacted (contatado), placed (encaixado) ou removed (removido).",
    input: z.object({ id: uuid, situacao: z.enum(["waiting", "contacted", "placed", "removed"]) }).strict(),
    async run(a, ctx) {
      const rows = await ctx.db.update("waitlist_entries", { eq: { id: a.id } }, { status: a.situacao });
      if (!rows.length) throw new ToolError("Entrada não encontrada.");
      touch(ctx, a.id);
      return { id: a.id, situacao: rows[0].status };
    },
  }),
];
