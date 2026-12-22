"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Lock, Minus, Plus, Search, Settings2, SlidersHorizontal, Armchair, UserCog, UserRound, Zap } from "lucide-react";
import { api, isReadOnly, useDb, useRemoteState } from "@/lib/store";
import { canAccess } from "@/lib/roles";
import { addDays, dateBR, dateLong, fromISODate, toISODate, todayISO } from "@/lib/format";
import type { Appointment, Professional, TimeBlock } from "@/lib/types";
import { NO_PROFESSIONAL, STATUS_LABEL, STATUS_ORDER, fmtMin, layoutLanes, matchesPatient, toMin } from "@/lib/agenda";
import { cardBox, gridMinWidth, gridTemplate, minColumnWidth, neighborSlot } from "@/lib/agenda-layout";
import { Card, Input, PageSkeleton, Segmented, cx } from "@/components/ui";
import { unavailableRanges, weeklyGridWindow } from "@/lib/availability";
import { sessionLabel } from "@/lib/appointment-extras";
import { useAgendaUrl } from "@/lib/use-agenda-url";
import { parseAgendaSearch, shiftPeriod, monthCells } from "@/lib/agenda-navigation";
import { AgendaMonth } from "@/components/agenda-month";
import { AgendaProgram } from "@/components/agenda-program";
import { AgendaFiltersPanel } from "@/components/agenda-filters";
import { applyFilters, NO_ROOM, emptyFilters, procedureOptions, type AgendaFilters } from "@/lib/agenda-filters";
import { AgendaEntryDialog } from "@/components/agenda-entry-dialog";
import { entriesOn, parseNewParam, type AgendaEntry, type EntryKind } from "@/lib/agenda-entries";
import { AgendaAllDay } from "@/components/agenda-all-day";
import { birthdaysOnDay, untimedOf } from "@/lib/agenda-day-markers";
import { holidaysOnDate } from "@/lib/holidays";
import { HolidayDialog } from "@/components/holiday-dialog";
import { AgendaToolbar } from "@/components/agenda-toolbar";
import { AgendaQuickActions } from "@/components/agenda-quick-actions";
import { TreatmentForm } from "@/components/treatment-form";
import { CreateOpportunityDialog } from "@/components/sales-dialogs";
import { quickActions, slotHint, type QuickActionId } from "@/lib/agenda-actions";
import { DEFAULT_PREFS, PREFS_KEY, parsePrefs } from "@/lib/agenda-prefs";
import { AgendaMiniCalendar } from "@/components/agenda-mini-calendar";
import { AppointmentForm } from "@/components/appointment-form";
import { AppointmentCheckout } from "@/components/appointment-checkout";
import { AgendaNow } from "@/components/agenda-now";
import { buildNow } from "@/lib/agenda-now";
import { STATUS_NEXT, StatusCheck, proColor } from "@/components/agenda-status";
import { AgendaAppointmentCard } from "@/components/agenda-appointment-card";
import { ProfessionalsDialog } from "@/components/professionals-dialog";
import { RoomsDialog } from "@/components/rooms-dialog";
import { BlockDetail, BlockDialog } from "@/components/block-dialog";
import { useAction, useToast } from "@/components/toast";
import { useHotkeys } from "@/lib/hotkeys";
import { useAppointmentActions } from "@/components/appointment-actions";

const KIND = { consultation: "Consulta", return: "Retorno", personal: "Pessoal" };
const HATCH = "repeating-linear-gradient(135deg, transparent 0 5px, var(--border) 5px 6px)";
const initials = (n: string) => { const p = n.trim().split(/\s+/); return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase(); };

/** Uma coluna da grade. "pro" mostra um profissional (ou "Sem profissional"); "all" mostra todos juntos. */
interface Col { key: string; name: string; color?: string; mode: "pro" | "all" | "room" }

export default function Page() {
  const db = useDb();
  // Janela da grade: 07–22 (antiga), ampliada se algum expediente configurado passar disso. Fixa para a semana toda.
  const gridWin = weeklyGridWindow((db?.professionals ?? []).map((p) => p.workingHours));
  const START = gridWin.start / 60, END = gridWin.end / 60;
  const remote = useRemoteState();
  const run = useAction();
  const actions = useAppointmentActions();
  // Visão e data moram na URL (recarregar, voltar e avançar funcionam). A grade só conhece Dia e Semana.
  const { view: mode, day, setDay, setView, go } = useAgendaUrl();
  const view: "day" | "week" = mode === "week" ? "week" : "day";
  const [zoom, setZoom] = useState<"30" | "60">(DEFAULT_PREFS.zoom);
  const [colW, setColW] = useState(DEFAULT_PREFS.colW);
  const [side, setSide] = useState(DEFAULT_PREFS.side); // painel de calendário e busca (só em telas largas)
  const [groupBy, setGroupBy] = useState<"pro" | "room">("pro");
  const [colorBy, setColorBy] = useState<"pro" | "status">(DEFAULT_PREFS.colorBy);
  const [hideWeekend, setHideWeekend] = useState(DEFAULT_PREFS.hideWeekend);
  const [showSettings, setShowSettings] = useState(false);
  const [entryForm, setEntryForm] = useState<{ kind: EntryKind; preset: { date: string; time?: string; professionalId?: string }; editing?: AgendaEntry } | null>(null);
  const [filters, setFilters] = useState<AgendaFilters>(emptyFilters);
  const [managingRooms, setManagingRooms] = useState(false);
  const [managingHolidays, setManagingHolidays] = useState(false);
  const [treat, setTreat] = useState(false);
  const [sale, setSale] = useState(false);
  const prefsLoaded = useRef(false);
  const router = useRouter();
  const toast = useToast();
  const [month, setMonth] = useState(() => todayISO().slice(0, 7));
  const [form, setForm] = useState<{ preset?: Partial<Appointment>; editing?: Appointment } | null>(null);
  const [checkout, setCheckout] = useState<Appointment | null>(null);
  const [blockForm, setBlockForm] = useState<{ date: string; time?: string; professionalId?: string } | null>(null);
  const [blockView, setBlockView] = useState<TimeBlock | null>(null);
  const [managing, setManaging] = useState(false);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [query, setQuery] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const scroller = useRef<HTMLDivElement>(null);

  // Ajusta a altura da grade ao que sobra da janela (abaixo dela, só o respiro da página). Mínimo de 5 horas (5 x 96 px) mais o cabeçalho.
  useEffect(() => {
    // No desktop o respiro é pequeno; no celular a barra inferior (64 px) cobre o rodapé, então sobra mais.
    const fit = () => { const el = scroller.current; if (el) el.style.maxHeight = `${Math.max(320, window.innerHeight - el.getBoundingClientRect().top - (window.innerWidth >= 1024 ? 16 : 80))}px`; };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  });

  const hourPx = zoom === "30" ? 96 : 56;
  const ppm = hourPx / 60;
  const step = Number(zoom);
  const isOwner = !remote || (remote.status === "ready" && remote.session.role === "owner");

  // Atalho vindo do Início ou da busca (Ctrl+K): /agenda?nova=1 abre a marcação direto.
  useEffect(() => { if (new URLSearchParams(window.location.search).get("nova") === "1") setForm({ preset: { date: todayISO() } }); }, []);
  // Link direto /agenda?new=appointment|block|reminder|event (abre uma vez e tira o parâmetro da URL; sem dado de paciente).
  useEffect(() => {
    const u = new URL(window.location.href);
    const want = parseNewParam(u.searchParams.get("new"));
    if (!want) return;
    u.searchParams.delete("new");
    window.history.replaceState(null, "", u.pathname + u.search);
    const d = parseAgendaSearch(u.search, todayISO()).date;
    if (want === "appointment") setForm({ preset: { date: d } });
    else if (want === "block") setBlockForm({ date: d });
    else setEntryForm({ kind: want, preset: { date: d } });
  }, []);
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, []);
  // Preferências visuais ficam só neste navegador. Lê uma vez ao abrir; só grava depois de ler (senão o padrão apagaria o salvo).
  useEffect(() => {
    let raw: string | null = null;
    try { raw = localStorage.getItem(PREFS_KEY); } catch { /* navegação privada: usa o padrão */ }
    const p = parsePrefs(raw);
    setZoom(p.zoom); setColW(p.colW); setColorBy(p.colorBy); setHideWeekend(p.hideWeekend); setSide(p.side);
    prefsLoaded.current = true;
  }, []);
  useEffect(() => {
    if (!prefsLoaded.current) return;
    try { localStorage.setItem(PREFS_KEY, JSON.stringify({ zoom, colW, colorBy, hideWeekend, side })); } catch { /* sem armazenamento: segue sem salvar */ }
  }, [zoom, colW, colorBy, hideWeekend, side]);
  const ready = !!db;
  // Abre a grade perto da hora atual (uma hora antes); fora do expediente, às 8h.
  useEffect(() => {
    if (!ready || !scroller.current) return;
    const n = new Date(); const m = n.getHours() * 60 + n.getMinutes();
    let at = m >= START * 60 && m <= END * 60 ? Math.max(0, m / 60 - START - 1) : 8 - START;
    // Dia aberto (hoje ou outro, via URL): se a 1ª consulta dele vem antes desse ponto, começa por ela; o dia não pode parecer vazio.
    // Em outro dia que não hoje, a hora atual não serve de referência: começa pela 1ª consulta (ou às 8h).
    const todayStr = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
    if (day !== todayStr) at = 8 - START;
    const first = (db?.appointments ?? []).filter((a) => a.date === day && a.time && a.status !== "cancelled")
      .reduce<number | undefined>((acc, a) => { const [h, mm] = a.time!.split(":").map(Number); return Math.min(acc ?? Infinity, h + mm / 60); }, undefined);
    if (first !== undefined) at = Math.max(0, Math.min(at, first - START - 0.25));
    scroller.current.scrollTop = at * hourPx;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir a tela, não a cada mudança de dados
  }, [ready, hourPx]);
  useHotkeys({
    n: () => setForm({ preset: { date: day } }),
    t: () => setDay(todayISO()),
    d: () => setView("day"), s: () => setView("week"), m: () => setView("month"), p: () => setView("program"),
    arrowleft: () => setDay(shiftPeriod(mode, day, -1)),
    arrowright: () => setDay(shiftPeriod(mode, day, 1)),
  }, ready);

  // O mini-calendário acompanha o dia selecionado (setas, "Hoje", atalhos e busca mudam o dia, e o mês deve seguir).
  useEffect(() => { setMonth(day.slice(0, 7)); }, [day]);

  const matches = useMemo(() => {
    if (!db || query.trim().length < 2) return [];
    return db.appointments.filter((a) => a.patientId && matchesPatient(db.patients.find((p) => p.id === a.patientId), query))
      .sort((x, y) => (y.date + (y.time ?? "")).localeCompare(x.date + (x.time ?? ""))).slice(0, 15);
  }, [db, query]);

  if (!db) return <PageSkeleton label="Carregando agenda" />;

  const proOf = (id?: string) => db.professionals.find((p) => p.id === id);
  const isHidden = (pid?: string) => hidden.has(pid ?? NO_PROFESSIONAL);
  // Filtros (situação, paciente, procedimento, sala, cancelados) valem para as quatro visões; cancelados só aparecem se pedidos.
  const everyone = (d: string) => applyFilters(db.appointments.filter((a) => a.date === d), filters, db.patients);
  const live = (d: string) => everyone(d).filter((a) => !isHidden(a.professionalId));
  const monday = addDays(day, -((fromISODate(day).getDay() + 6) % 7));
  const days = view === "day" ? [day] : Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter((d) => !hideWeekend || ![0, 6].includes(fromISODate(d).getDay()));
  const whatOf = (a: Appointment) => a.procedures?.length ? a.procedures[0].name + (a.procedures.length > 1 ? ` +${a.procedures.length - 1}` : "") : KIND[a.kind];
  const name = (a: Appointment) => a.kind === "personal" ? a.title ?? "Compromisso pessoal" : db.patients.find((p) => p.id === a.patientId)?.fullName ?? "Paciente";
  const shiftMonth = (n: number) => { const d = fromISODate(month + "-01"); d.setMonth(d.getMonth() + n); setMonth(toISODate(d).slice(0, 7)); };
  const label = mode === "month" ? fromISODate(day).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }) : mode === "program" ? `Próximos 14 dias, a partir de ${fromISODate(day).toLocaleDateString("pt-BR", { day: "numeric", month: "short" })}` : view === "day" ? dateLong(day) : `${fromISODate(days[0]).toLocaleDateString("pt-BR", { day: "numeric", month: "short" })} a ${fromISODate(days[days.length - 1]).toLocaleDateString("pt-BR", { day: "numeric", month: "short", year: "numeric" })}`;
  const rangeDays = mode === "month" ? monthCells(day).flat().filter((c) => c.inMonth).map((c) => c.date) : mode === "program" ? Array.from({ length: 14 }, (_, i) => addDays(day, i)) : days;
  const hiddenCancelled = filters.showCancelled ? 0 : rangeDays.reduce((n, d) => n + db.appointments.filter((a) => a.date === d && a.status === "cancelled" && !isHidden(a.professionalId)).length, 0);
  const total = rangeDays.reduce((s, d) => s + live(d).length, 0);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const hours = Array.from({ length: END - START }, (_, i) => START + i);
  const hasPros = db.professionals.length > 0;
  const role = remote?.status === "ready" ? remote.session.role : undefined;
  // Cada ação abre o fluxo que já existe; nada é gravado a partir daqui.
  const pickAction = (id: QuickActionId) => {
    if (id === "appointment") setForm({ preset: { date: day } });
    else if (id === "block") setBlockForm({ date: day });
    else if (id === "reminder" || id === "event") setEntryForm({ kind: id, preset: { date: day } });
    else if (id === "treatment") setTreat(true);
    else if (id === "sale") setSale(true);
    else router.push("/agenda/espera");
  };

  // Colunas do dia: um profissional por coluna. Profissional inativo só aparece se tiver compromisso no dia.
  const dayColumns = (d: string): Col[] => {
    const appts = everyone(d);
    if (groupBy === "room" && db.rooms.some((r) => r.active)) {
      const rc: Col[] = db.rooms.filter((r) => !hidden.has(r.id) && (r.active || appts.some((a) => a.roomId === r.id))).map((r) => ({ key: r.id, name: r.name, mode: "room" as const }));
      if (appts.some((a) => !a.roomId)) rc.push({ key: NO_ROOM, name: "Sem sala", mode: "room" });
      return rc;
    }
    const cols: Col[] = db.professionals
      .filter((p) => !hidden.has(p.id) && (p.active || appts.some((a) => a.professionalId === p.id)))
      .map((p) => ({ key: p.id, name: p.name, color: p.color, mode: "pro" as const }));
    const loose = appts.some((a) => !a.professionalId);
    const activeCount = db.professionals.filter((p) => p.active).length;
    if (!hidden.has(NO_PROFESSIONAL) && (!activeCount || loose)) cols.push({ key: NO_PROFESSIONAL, name: hasPros ? "Sem profissional" : "Agenda", mode: "pro" });
    return cols;
  };
  const columns: { id: string; date: string; col: Col }[] = view === "week"
    ? days.map((d) => ({ id: d, date: d, col: { key: "all", name: "Todos", mode: "all" as const } }))
    : dayColumns(day).map((c) => ({ id: c.key, date: day, col: c }));
  const dayEmpty = view === "day" && columns.length === 0;

  const colAppts = (date: string, col: Col) => live(date).filter((a) => col.mode === "all" || (col.mode === "room" ? (a.roomId ?? NO_ROOM) === col.key : (a.professionalId ?? NO_PROFESSIONAL) === col.key));
  const colBlocks = (date: string, col: Col) => db.timeBlocks.filter((b) => {
    if (b.date !== date || isHidden(b.professionalId)) return false;
    if (col.mode === "all" || col.mode === "room") return col.mode === "all" || !b.professionalId; // por sala, só o bloqueio da clínica toda
    return !b.professionalId || b.professionalId === col.key;
  });
  const presetRoom = (col: Col) => (col.mode === "room" && col.key !== NO_ROOM ? col.key : undefined);
  const presetPro = (col: Col) => (col.mode === "pro" && col.key !== NO_PROFESSIONAL ? col.key : undefined);
  const toggle = (id: string) => setHidden((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // Dia por profissional: coluna larga o bastante para nome e sobrenome; no celular a grade rola na horizontal.
  // As colunas dividem a largura que sobra (1fr), com mínimo para não esmagar o nome; cabeçalho e corpo usam a mesma definição.
  const minCol = minColumnWidth(view, colW);
  const gridCols = gridTemplate(columns.length, minCol);
  const setStatus = async (a: Appointment, s: Appointment["status"]) => {
    if (s === "cancelled" && a.status !== "cancelled" && !(await actions.confirmCancel(a, name(a)))) return;
    const before = a.status;
    const ok = await run(async () => { await api.appointments.setStatus(a.id, s); return true; });
    if (!ok) return;
    // Desfazer por 6 s: volta à situação anterior (vale para Faltou, Atendido, Cancelar e avanço de etapa).
    toast(`${name(a)}: ${STATUS_LABEL[s].toLowerCase()}.`, "ok", { action: { label: "Desfazer", onClick: () => void run(() => api.appointments.setStatus(a.id, before), `${name(a)}: voltou para ${STATUS_LABEL[before].toLowerCase()}.`) } });
  };
  const advance = (a: Appointment) => { const n = STATUS_NEXT[a.status]; if (n) void setStatus(a, n); };
  
  const apptCard = (a: Appointment & { lane: number; lanes: number }, col: Col) => {
    const who = name(a);
    // Corta o que sai da janela das 7h às 22h. Inteiro fora dela continua aparecendo como antes (nunca esconder um agendamento).
    const { top, height } = cardBox(toMin(a.time!), a.durationMinutes, ppm, START * 60, END * 60)
      ?? { top: Math.max(0, (toMin(a.time!) - START * 60) * ppm), height: Math.max(28, a.durationMinutes * ppm - 2) };
    const what = (a.procedures?.length ? a.procedures[0].name + (a.procedures.length > 1 ? ` +${a.procedures.length - 1}` : "") : KIND[a.kind]) + (a.session ? ` · ${sessionLabel(a.session)}` : "");
    const canCheckout = a.kind !== "personal" && !!a.patientId && !!a.procedures?.length;
    return (
      <AgendaAppointmentCard key={a.id} a={a} who={who} what={what} pro={proOf(a.professionalId)} top={top} height={height} showPro={col.mode === "all"} colorBy={colorBy} compact={view === "week"}
        onOpen={() => setForm({ editing: a })} onPick={(s) => void setStatus(a, s)} onAdvance={() => advance(a)}
        onCheckout={canCheckout ? () => setCheckout(a) : undefined} onDelete={actions.canDelete ? () => void actions.remove(a) : undefined} />
    );
  };

  const searchBox = (id: string) => (
    <>
        <label htmlFor={id} className="mb-1 flex items-center gap-1 text-sm font-semibold"><Search aria-hidden className="size-4" />Buscar agendamento</label>
        <Input id={id} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nome ou telefone" />
        {query.trim().length >= 2 && (
          <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto" aria-live="polite" aria-label="Resultados da busca">
            {matches.map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => { go({ view: "day", date: a.date }); setForm({ editing: a }); }} className="flex min-h-10 w-full flex-col rounded-sm px-2 py-1 text-left text-xs hover:bg-surface-300">
                  <span className="font-semibold">{dateBR(a.date)}{a.time ? ` · ${a.time}` : ""} · {name(a)}</span>
                  <span className="text-ink-muted">{STATUS_LABEL[a.status]}{proOf(a.professionalId) ? ` · ${proOf(a.professionalId)!.name}` : ""}</span>
                </button>
              </li>
            ))}
            {!matches.length && <li className="px-2 text-xs text-ink-muted">Nenhum agendamento encontrado.</li>}
          </ul>
        )}
    </>
  );

  const filterPanel = (
    <Card className={cx("space-y-4 p-3", showFilters ? "block" : "hidden", "xl:block")}>
      <div className="hidden xl:block">{searchBox("busca-agenda")}</div>
      <div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Profissionais</h2>
          {isOwner && <button type="button" onClick={() => setManaging(true)} className="inline-flex h-10 items-center gap-1 rounded-md px-3 text-xs font-semibold text-brand hover:bg-brand-soft"><UserCog aria-hidden className="size-4" />Gerenciar</button>}
        </div>
        <ul>
          {db.professionals.map((p) => (
            <li key={p.id}><label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={!hidden.has(p.id)} onChange={() => toggle(p.id)} />
              <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: proColor(p.color) }} /><span className="min-w-0 flex-1 truncate">{p.name}</span>{!p.active && <span className="text-xs text-ink-muted">(inativo)</span>}</label></li>
          ))}
          <li><label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={!hidden.has(NO_PROFESSIONAL)} onChange={() => toggle(NO_PROFESSIONAL)} />
            <span aria-hidden className="size-3 rounded-full border border-dashed border-ink-muted" />Sem profissional</label></li>
        </ul>
        {!hasPros && <p className="mt-1 text-xs text-ink-muted">{isOwner ? "Cadastre os dentistas em Gerenciar para ver uma coluna por profissional." : "O dono da clínica cadastra os profissionais."}</p>}
        {isOwner && <button type="button" onClick={() => setManagingHolidays(true)} className="mt-1 ml-2 inline-flex h-10 items-center rounded-md px-1 text-xs font-semibold text-brand hover:bg-brand-soft">Feriados e recessos</button>}
        {isOwner && <button type="button" onClick={() => setManagingRooms(true)} className="mt-1 inline-flex h-10 items-center rounded-md px-1 text-xs font-semibold text-brand hover:bg-brand-soft">Salas e cadeiras{db.rooms.length ? ` (${db.rooms.length})` : ""}</button>}
      </div>
      <details className="group/leg rounded-md border border-border px-3 py-1">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-semibold">Legenda e atalhos<ChevronDown aria-hidden className="size-4 transition-transform group-open/leg:rotate-180" /></summary>
      <div className="space-y-1.5 pb-2 text-xs">
        <p className="sr-only">Legenda</p>
        {STATUS_ORDER.filter((s) => s !== "cancelled").map((s) => <p key={s} className="flex items-center gap-2"><StatusCheck status={s} />{STATUS_LABEL[s]}</p>)}
        <p className="text-ink-muted">Use o botão › do cartão (ou o ícone de situação) para avançar. A barra lateral do cartão é a cor do profissional.</p>
        <p className="flex items-center gap-2"><span aria-hidden className="h-3 w-5 rounded-sm border border-border-strong" style={{ backgroundImage: HATCH }} />Horário bloqueado</p>
        <p className="flex items-center gap-2"><Zap aria-hidden className="size-3.5 text-warning" />Encaixe (marcado sobre outro horário)</p>
      </div>
      <div className="hidden text-xs xl:block">
        <p className="text-sm font-semibold">Atalhos</p>
        <dl className="mt-1 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1">
          {([["N", "Nova consulta"], ["T", "Hoje"], ["← →", "Período anterior / próximo"], ["D S M P", "Dia, Semana, Mês, Programação"]] as const).map(([k, v]) => (
            <Fragment key={k}><dt><kbd className="rounded border border-border-strong bg-surface-200 px-1.5 py-0.5 font-mono text-[11px]">{k}</kbd></dt><dd className="text-ink-muted">{v}</dd></Fragment>
          ))}
        </dl>
      </div>
      </details>
      <AgendaFiltersPanel value={filters} onChange={setFilters} rooms={db.rooms} procedures={procedureOptions(db.appointments)} hiddenProfessionals={hidden.size} results={total} />
      <div className="border-t border-border pt-2">
        <button type="button" aria-expanded={showSettings} aria-controls="agenda-settings" onClick={() => setShowSettings((v) => !v)}
          className="flex h-11 w-full items-center justify-between rounded-md px-1 text-sm font-semibold hover:bg-surface-300">
          <span className="inline-flex items-center gap-2"><Settings2 aria-hidden className="size-4" />Configurações da agenda</span>
          <ChevronDown aria-hidden className={cx("size-4 transition-transform", showSettings && "rotate-180")} />
        </button>
        {showSettings && (
          <div id="agenda-settings" className="space-y-3 pt-2">
            <div>
              <label htmlFor="agenda-colw" className="mb-1 flex justify-between text-xs text-ink-muted"><span>Largura mínima das colunas</span><span className="tabular-nums">{colW}px</span></label>
              <input id="agenda-colw" type="range" min={140} max={320} step={10} value={colW} onChange={(e) => setColW(Number(e.target.value))} className="h-11 w-full accent-[var(--brand)]" />
            </div>
            <div className="space-y-1">
              <span id="agenda-step" className="text-xs text-ink-muted">Intervalo de tempo</span>
              <div role="group" aria-labelledby="agenda-step" className="flex items-center justify-between gap-1">
                <button type="button" aria-label="Diminuir intervalo" disabled={zoom === "30"} onClick={() => setZoom("30")} className="grid size-11 place-items-center rounded-md border border-border-strong hover:bg-surface-300 disabled:opacity-40"><Minus aria-hidden className="size-4" /></button>
                <span aria-live="polite" className="w-16 text-center text-sm font-semibold tabular-nums">{step} min</span>
                <button type="button" aria-label="Aumentar intervalo" disabled={zoom === "60"} onClick={() => setZoom("60")} className="grid size-11 place-items-center rounded-md border border-border-strong hover:bg-surface-300 disabled:opacity-40"><Plus aria-hidden className="size-4" /></button>
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-xs text-ink-muted">Cor de fundo dos agendamentos</span>
              {db.rooms.some((r) => r.active) && view === "day" && <div><Segmented size="sm" label="Agrupar colunas por" value={groupBy} onChange={setGroupBy} options={[{ value: "pro", label: "Profissional" }, { value: "room", label: "Sala" }]} /></div>}
              <div><Segmented size="sm" label="Cor de fundo dos agendamentos" value={colorBy} onChange={setColorBy} options={[{ value: "status", label: "Por situação" }, { value: "pro", label: "Por profissional" }]} /></div>
            </div>
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={hideWeekend} onChange={(e) => setHideWeekend(e.target.checked)} />Esconder fim de semana (visão Semana)</label>
            <p className="text-xs text-ink-muted">Estas escolhas ficam salvas só neste navegador.</p>
          </div>
        )}
      </div>
    </Card>
  );

  return (
    // A largura total vem do <main> (shell.tsx usa max-w-none na agenda).
    <div className="w-full space-y-2">
      <AgendaToolbar side={side} dateInHeader={mode === "day" && day === todayISO()} onToggleSide={() => setSide((v) => !v)} label={label} total={total} view={mode} onView={setView}
        onPrev={() => setDay(shiftPeriod(mode, day, -1))} onNext={() => setDay(shiftPeriod(mode, day, 1))} onToday={() => setDay(todayISO())} cancelled={hiddenCancelled} onShowCancelled={() => setFilters((f) => ({ ...f, showCancelled: true }))} readOnly={isReadOnly(db)} date={day} onPickDate={setDay}
        onBlock={() => setBlockForm({ date: day })} onNew={() => setForm({ preset: { date: day } })}
        more={<AgendaQuickActions actions={quickActions({ access: { treatments: canAccess(role, "/atendimentos"), sales: canAccess(role, "/vendas") }, readOnly: isReadOnly(db) })} onPick={pickAction} />} />
      <button type="button" onClick={() => setForm({ preset: { date: day } })} disabled={isReadOnly(db)} aria-label="Nova consulta" title="Nova consulta"
        className="fixed bottom-20 right-4 z-40 grid size-14 place-items-center rounded-full bg-brand text-on-brand shadow-lift hover:bg-brand-hover disabled:opacity-50 sm:hidden lg:bottom-6"><Plus aria-hidden className="size-6" /></button>
      <div className={cx("grid grid-cols-[minmax(0,1fr)] gap-3", side && "xl:grid-cols-[232px_minmax(0,1fr)]")}>
        <div className={cx("space-y-3 xl:self-start", !side && "xl:hidden")}>
          <AgendaMiniCalendar month={month} day={day} count={(d) => everyone(d).length} onSelect={setDay} onShift={shiftMonth} />
          <div className="flex items-start gap-2 xl:hidden">
            <div className="min-w-0 flex-1 [&>label]:sr-only">{searchBox("busca-agenda-m")}</div>
            <button type="button" aria-expanded={showFilters} aria-label="Profissionais, filtros e legenda" title="Profissionais, filtros e legenda" onClick={() => setShowFilters((v) => !v)}
              className="grid size-11 shrink-0 place-items-center rounded-md border border-border-strong"><SlidersHorizontal aria-hidden className="size-4" /></button>
          </div>
          {filterPanel}
        </div>

        <Card className="min-w-0 p-0 overflow-hidden">

          {mode === "month" && (
            <AgendaMonth date={day} appts={live} nameOf={name} onOpenDay={(d) => go({ view: "day", date: d })}
              markers={(d) => [...holidaysOnDate(d, db.holidays).map((h) => (h.closed ? `${h.label} (fechado)` : h.label)), ...(() => { const n = birthdaysOnDay(d, everyone(d), db.patients).length; return n ? [`${n} ${n === 1 ? "aniversariante" : "aniversariantes"}`] : []; })()]} />
          )}
          {mode === "program" && <AgendaProgram date={day} appts={live} nameOf={name} whatOf={whatOf} pros={db.professionals} rooms={db.rooms} onOpen={(a) => setForm({ editing: a })} onAdvance={advance} />}
          {mode === "day" && day === todayISO() && <AgendaNow s={buildNow(live(day).map((x) => ({ id: x.id, time: x.time, status: x.status, kind: x.kind, name: name(x) })), nowMin)} />}
          {(mode === "day" || mode === "week") && dayEmpty && <p className="p-6 text-center text-sm text-ink-muted">Todos os profissionais estão ocultos. Marque algum em &ldquo;Profissionais&rdquo;.</p>}
          {(mode === "day" || mode === "week") && !dayEmpty && total === 0 && (
            <p role="status" className="border-b border-border px-4 py-3 text-center text-sm text-ink-muted">
              {mode === "day" ? "Nenhuma consulta neste dia." : "Nenhuma consulta nesta semana."} Clique num horário livre ou em <strong className="text-ink">Nova consulta</strong> para marcar.
              {!hasPros && (isOwner ? <> <button type="button" onClick={() => setManaging(true)} className="min-h-11 rounded-md px-2 font-semibold text-brand hover:bg-brand-soft">Cadastrar dentistas</button> para ver uma coluna por dentista.</> : " O dono da clínica cadastra os dentistas para ver uma coluna por dentista.")}
            </p>
          )}
          {mode === "week" && !dayEmpty && <p className="border-b border-border px-3 py-1 text-xs text-ink-muted sm:hidden">Deslize para o lado para ver os outros dias.</p>}
          {(mode === "day" || mode === "week") && !dayEmpty && (
            <div ref={scroller} className="isolate overflow-auto">
              <div style={{ minWidth: gridMinWidth(columns.length, minCol) }}>
                <div className="sticky top-0 z-50 grid border-b border-border bg-surface-200" style={{ gridTemplateColumns: gridCols }}>
                  <div className="sticky left-0 z-40 bg-surface-200" />
                  {columns.map(({ id, date: d, col }) => {
                    const dayAppts = colAppts(d, col);
                    return (
                      <div key={id} className="border-l border-border">
                        <div className="px-2 py-1.5 text-center">
                          {view === "week"
                            ? (
                              <button type="button" onClick={() => go({ view: "day", date: d })} className={cx("min-h-10 text-xs font-semibold first-letter:uppercase", d === todayISO() && "text-brand")}>
                                {fromISODate(d).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")} <span className={cx("inline-grid size-6 place-items-center rounded-full", d === todayISO() && "bg-brand text-on-brand")}>{Number(d.slice(8))}</span>
                              </button>
                            )
                            : <div className="flex min-h-9 items-center justify-center gap-2" title={col.name}>
                              <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold"
                                style={col.key === NO_PROFESSIONAL || col.mode === "room" ? { background: "var(--surface-300)" } : { background: `color-mix(in srgb, ${proColor(col.color)} 28%, var(--surface-200))` }}>{col.mode === "room" ? <Armchair aria-hidden className="size-4" /> : col.key === NO_PROFESSIONAL ? <UserRound aria-hidden className="size-3.5" /> : initials(col.name)}</span>
                              <p className="flex max-w-full items-center gap-1.5 text-xs font-semibold"><span className="min-w-0 truncate">{col.name}</span><span className="shrink-0 font-normal text-ink-muted">{colAppts(d, col).length}</span></p>
                            </div>}
                          <AgendaAllDay holidays={columns[0]?.id === id ? holidaysOnDate(d, db.holidays).map((h) => ({ date: h.date, label: h.closed ? `${h.label} (fechado)` : h.label })) : []} birthdays={birthdaysOnDay(d, dayAppts, db.patients)} untimed={untimedOf(dayAppts)} entries={columns[0]?.id === id ? entriesOn(db.entries, d) : []} onOpenEntry={(e) => setEntryForm({ kind: e.kind, preset: { date: e.date }, editing: e })} nameOf={name} onOpen={(a) => setForm({ editing: a })} />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="relative">
                  <div className="grid" style={{ gridTemplateColumns: gridCols, height: (END - START) * hourPx }}>
                    <div className="sticky left-0 z-40 bg-surface-200">
                      {hours.map((h) => <span key={h} className={cx("absolute right-2 text-xs text-ink-muted tabular-nums", h > START ? "-translate-y-1/2" : "top-1")} style={h > START ? { top: (h - START) * hourPx } : undefined}>{`${String(h).padStart(2, "0")}:00`}</span>)}
                    </div>
                    {columns.map(({ id, date: d, col }) => {
                      const placed = layoutLanes(colAppts(d, col).filter((a) => a.time).map((a) => ({ ...a, start: toMin(a.time!), end: toMin(a.time!) + a.durationMinutes })));
                      return (
                        <div key={id} className="relative border-l border-border" role="group" aria-label={`${dateLong(d)}${view === "day" ? `, ${col.name}` : ""}`}>
                          {Array.from({ length: ((END - START) * 60) / step }, (_, i) => {
                            const min = START * 60 + i * step;
                            return (
                              <button key={i} type="button" data-slot disabled={isReadOnly(db)} aria-label={`Marcar ${dateLong(d)} às ${fmtMin(min)}${view === "day" ? `, ${col.name}` : ""}`} tabIndex={i === 0 ? 0 : -1}
                                onClick={() => setForm({ preset: { date: d, time: fmtMin(min), professionalId: presetPro(col), roomId: presetRoom(col) } })}
                                onKeyDown={(e) => {
                                  // Setas e Home/End andam entre os horários da coluna (só o primeiro horário da coluna entra na ordem do Tab, para os cartões ficarem a uma parada).
                                  const slots = Array.from(e.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>("button[data-slot]"));
                                  const to = neighborSlot(slots.indexOf(e.currentTarget), e.key, slots.length);
                                  if (to !== null) { e.preventDefault(); slots[to].focus(); slots[to].scrollIntoView({ block: "nearest" }); }
                                }}
                                className={cx("group/slot absolute inset-x-0 hover:bg-brand-soft/60 focus:bg-brand-soft", min % 60 === 0 ? "border-t border-border" : "border-t border-dotted border-border/60")}
                                style={{ top: i * step * ppm, height: step * ppm }}>
                                <span aria-hidden className="pointer-events-none hidden truncate px-2 text-left text-[11px] font-semibold text-brand group-hover/slot:block group-focus-visible/slot:block">+ {slotHint("free", fmtMin(min))}</span>
                              </button>
                            );
                          })}
                          {unavailableRanges(proOf(presetPro(col))?.workingHours, d, START * 60, END * 60).map((r) => (
                            <div key={`off-${r.start}`} aria-hidden title="Fora do expediente" className="pointer-events-none absolute inset-x-0 z-[5] bg-surface-300/50"
                              style={{ top: (r.start - START * 60) * ppm, height: (r.end - r.start) * ppm, backgroundImage: HATCH }} />
                          ))}
                          {colBlocks(d, col).map((b) => (
                            <button key={b.id} type="button" onClick={() => setBlockView(b)} aria-label={`Bloqueado das ${b.startTime} às ${b.endTime}: ${b.reason}${proOf(b.professionalId) ? `, ${proOf(b.professionalId)!.name}` : ", toda a clínica"}`}
                              className="absolute inset-x-0.5 z-10 overflow-hidden rounded-sm border border-border bg-surface-300 px-1 text-left text-[11px] text-ink-muted"
                              style={{ top: (toMin(b.startTime) - START * 60) * ppm, height: Math.max(20, (toMin(b.endTime) - toMin(b.startTime)) * ppm - 1), backgroundImage: HATCH }}>
                              <span className="inline-flex max-w-full items-center gap-1 rounded-sm bg-surface-300 px-1"><Lock aria-hidden className="size-3 shrink-0" /><span className="truncate">{b.reason}</span></span>
                            </button>
                          ))}
                          {d === todayISO() && nowMin >= START * 60 && nowMin <= END * 60 && (
                            <div aria-hidden className="pointer-events-none absolute inset-x-0 z-30 border-t border-brand" style={{ top: (nowMin - START * 60) * ppm }}>
                              <span className="absolute -left-1 -top-[5px] size-2 rounded-full bg-brand" />
                            </div>
                          )}
                          {placed.map((a) => apptCard(a, col))}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </Card>
      </div>
      {treat && <TreatmentForm open onClose={() => setTreat(false)} />}
      {sale && <CreateOpportunityDialog db={db} onClose={() => setSale(false)} onCreated={() => toast("Oportunidade criada em Vendas.")} />}
      {checkout && <AppointmentCheckout appointment={checkout} onClose={() => setCheckout(null)} />}
      {form && <AppointmentForm open onClose={() => setForm(null)} preset={form.preset} editing={form.editing} />}
      {entryForm && (
        <AgendaEntryDialog key={entryForm.editing?.id ?? entryForm.kind} kind={entryForm.kind} preset={entryForm.preset} editing={entryForm.editing} professionals={db.professionals}
          onSwitch={(to) => { const d = entryForm.preset.date; setEntryForm(null); if (to === "appointment") setForm({ preset: entryForm.preset }); else setBlockForm({ date: d }); }}
          onClose={() => setEntryForm(null)} />
      )}
      {blockForm && <BlockDialog db={db} preset={blockForm} onClose={() => setBlockForm(null)} />}
      {blockView && <BlockDetail block={blockView} professionalName={proOf(blockView.professionalId)?.name} onClose={() => setBlockView(null)} />}
      {managing && <ProfessionalsDialog professionals={db.professionals as Professional[]} onClose={() => setManaging(false)} />}
      {managingHolidays && <HolidayDialog holidays={db.holidays} onClose={() => setManagingHolidays(false)} />}
      {managingRooms && <RoomsDialog rooms={db.rooms} onClose={() => setManagingRooms(false)} />}
    </div>
  );
}

