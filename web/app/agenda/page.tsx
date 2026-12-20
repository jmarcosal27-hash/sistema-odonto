"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Lock, Minus, Plus, Receipt, Search, SlidersHorizontal, UserCog, Zap } from "lucide-react";
import { api, useDb, useRemoteState } from "@/lib/store";
import { addDays, dateBR, dateLong, fromISODate, toISODate, todayISO, plural } from "@/lib/format";
import type { Appointment, Professional, TimeBlock } from "@/lib/types";
import { NO_PROFESSIONAL, STATUS_LABEL, STATUS_ORDER, fmtMin, layoutLanes, matchesPatient, toMin } from "@/lib/agenda";
import { Button, Card, Input, PageSkeleton, Segmented, cx } from "@/components/ui";
import { AgendaTabs } from "@/components/agenda-tabs";
import { AppointmentForm } from "@/components/appointment-form";
import { AppointmentCheckout } from "@/components/appointment-checkout";
import { STATUS_CARD, StatusCheck, StatusPopover, proColor, proTint } from "@/components/agenda-status";
import { ProfessionalsDialog } from "@/components/professionals-dialog";
import { BlockDetail, BlockDialog } from "@/components/block-dialog";
import { useAction } from "@/components/toast";
import { useHotkeys } from "@/lib/hotkeys";
import { useAppointmentActions } from "@/components/appointment-actions";

const START = 7, END = 22;
const KIND = { consultation: "Consulta", return: "Retorno", personal: "Pessoal" };
const HATCH = "repeating-linear-gradient(135deg, transparent 0 5px, var(--border) 5px 6px)";
const initials = (n: string) => { const p = n.trim().split(/\s+/); return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase(); };

/** Uma coluna da grade. "pro" mostra um profissional (ou "Sem profissional"); "all" mostra todos juntos. */
interface Col { key: string; name: string; color?: string; mode: "pro" | "all" }

export default function Page() {
  const db = useDb();
  const remote = useRemoteState();
  const run = useAction();
  const actions = useAppointmentActions();
  const [day, setDay] = useState(todayISO());
  const [view, setView] = useState<"day" | "week">("day");
  const [zoom, setZoom] = useState<"30" | "60">("30");
  const [colW, setColW] = useState(200);
  const [side, setSide] = useState(true); // painel de calendário e configurações (só em telas largas)
  const [colorBy, setColorBy] = useState<"pro" | "status">("pro");
  const [hideWeekend, setHideWeekend] = useState(false);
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

  // Ajusta a altura da grade ao que sobra da janela (abaixo dela, só o respiro da página).
  useEffect(() => {
    const fit = () => { const el = scroller.current; if (el) el.style.maxHeight = `${Math.max(448, window.innerHeight - el.getBoundingClientRect().top - 52)}px`; };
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
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, []);
  const ready = !!db;
  // Abre a grade perto da hora atual (uma hora antes); fora do expediente, às 8h.
  useEffect(() => {
    if (!ready || !scroller.current) return;
    const n = new Date(); const m = n.getHours() * 60 + n.getMinutes();
    let at = m >= START * 60 && m <= END * 60 ? Math.max(0, m / 60 - START - 1) : 8 - START;
    // Se há consulta hoje antes desse ponto, começa por ela: o dia não pode parecer vazio.
    const today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
    const first = (db?.appointments ?? []).filter((a) => a.date === today && a.time && a.status !== "cancelled")
      .reduce<number | undefined>((acc, a) => { const [h, mm] = a.time!.split(":").map(Number); return Math.min(acc ?? Infinity, h + mm / 60); }, undefined);
    if (first !== undefined) at = Math.max(0, Math.min(at, first - START - 0.25));
    scroller.current.scrollTop = at * hourPx;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir a tela, não a cada mudança de dados
  }, [ready, hourPx]);
  useHotkeys({
    n: () => setForm({ preset: { date: day } }),
    t: () => setDay(todayISO()),
    arrowleft: () => setDay(addDays(day, view === "day" ? -1 : -7)),
    arrowright: () => setDay(addDays(day, view === "day" ? 1 : 7)),
  }, ready);

  const grid = useMemo(() => {
    const first = fromISODate(month + "-01");
    const start = new Date(first); start.setDate(1 - first.getDay());
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return toISODate(d); });
  }, [month]);

  const matches = useMemo(() => {
    if (!db || query.trim().length < 2) return [];
    return db.appointments.filter((a) => a.patientId && matchesPatient(db.patients.find((p) => p.id === a.patientId), query))
      .sort((x, y) => (y.date + (y.time ?? "")).localeCompare(x.date + (x.time ?? ""))).slice(0, 15);
  }, [db, query]);

  if (!db) return <PageSkeleton label="Carregando agenda" />;

  const proOf = (id?: string) => db.professionals.find((p) => p.id === id);
  const isHidden = (pid?: string) => hidden.has(pid ?? NO_PROFESSIONAL);
  const everyone = (d: string) => db.appointments.filter((a) => a.date === d && a.status !== "cancelled");
  const live = (d: string) => everyone(d).filter((a) => !isHidden(a.professionalId));
  const monday = addDays(day, -((fromISODate(day).getDay() + 6) % 7));
  const days = view === "day" ? [day] : Array.from({ length: 7 }, (_, i) => addDays(monday, i)).filter((d) => !hideWeekend || ![0, 6].includes(fromISODate(d).getDay()));
  const name = (a: Appointment) => a.kind === "personal" ? a.title ?? "Compromisso pessoal" : db.patients.find((p) => p.id === a.patientId)?.fullName ?? "Paciente";
  const shiftMonth = (n: number) => { const d = fromISODate(month + "-01"); d.setMonth(d.getMonth() + n); setMonth(toISODate(d).slice(0, 7)); };
  const label = view === "day" ? dateLong(day) : `${fromISODate(days[0]).toLocaleDateString("pt-BR", { day: "numeric", month: "short" })} a ${fromISODate(days[days.length - 1]).toLocaleDateString("pt-BR", { day: "numeric", month: "short", year: "numeric" })}`;
  const total = days.reduce((s, d) => s + live(d).length, 0);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const hours = Array.from({ length: END - START }, (_, i) => START + i);
  const hasPros = db.professionals.length > 0;

  // Colunas do dia: um profissional por coluna. Profissional inativo só aparece se tiver compromisso no dia.
  const dayColumns = (d: string): Col[] => {
    const appts = everyone(d);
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

  const colAppts = (date: string, col: Col) => live(date).filter((a) => col.mode === "all" || (a.professionalId ?? NO_PROFESSIONAL) === col.key);
  const colBlocks = (date: string, col: Col) => db.timeBlocks.filter((b) => b.date === date && !isHidden(b.professionalId) && (col.mode === "all" || !b.professionalId || b.professionalId === col.key || (col.key === NO_PROFESSIONAL && !b.professionalId)));
  const presetPro = (col: Col) => (col.mode === "pro" && col.key !== NO_PROFESSIONAL ? col.key : undefined);
  const toggle = (id: string) => setHidden((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // Dia por profissional: coluna larga o bastante para nome e sobrenome; no celular a grade rola na horizontal.
  const minCol = view === "week" ? Math.round(colW * 0.6) : colW;
  const gridCols = `56px repeat(${columns.length}, ${minCol}px)`;
  const setStatus = async (a: Appointment, s: Appointment["status"]) => {
    if (s === "cancelled" && a.status !== "cancelled" && !(await actions.confirmCancel(a, name(a)))) return;
    await run(() => api.appointments.setStatus(a.id, s), `${name(a)}: ${STATUS_LABEL[s].toLowerCase()}.`);
  };
  
  const apptCard = (a: Appointment & { lane: number; lanes: number }, col: Col) => {
    const who = name(a);
    const top = Math.max(0, (toMin(a.time!) - START * 60) * ppm);
    const height = Math.max(28, a.durationMinutes * ppm - 2);
    const pro = proOf(a.professionalId);
    const what = a.procedures?.length ? a.procedures[0].name + (a.procedures.length > 1 ? ` +${a.procedures.length - 1}` : "") : KIND[a.kind];
    const personal = a.kind === "personal";
    const aria = `${a.time} ${who}, ${what}, ${a.durationMinutes} minutos, ${STATUS_LABEL[a.status].toLowerCase()}${pro ? `, ${pro.name}` : ""}${a.forced ? ", encaixe" : ""}${a.label ? `, etiqueta ${a.label}` : ""}`;
    const parts = who.trim().split(/\s+/);
    const shortName = personal || parts.length < 3 ? who : `${parts[0]} ${parts[parts.length - 1]}`; // nome e sobrenome
    return (
      <div key={a.id} className="absolute z-20" style={{ top, height, left: `calc(${(a.lane / a.lanes) * 100}% + 2px)`, width: `calc(${100 / a.lanes}% - 4px)` }}>
        <button type="button" onClick={() => setForm({ editing: a })} aria-label={aria} title={aria}
          style={personal || colorBy === "status" ? undefined : { background: proTint(pro?.color), borderLeftColor: proColor(pro?.color) }}
          className={cx("absolute inset-0 overflow-hidden rounded-[4px] border-0 border-l-[3px] py-1 pl-2 pr-14 text-left transition-shadow duration-150 hover:shadow-[var(--so-shadow-md)]",
            personal ? "border-ink-muted bg-surface-300" : colorBy === "status" && STATUS_CARD[a.status], a.status === "in_service" && "ring-1 ring-brand", a.forced && "outline outline-2 outline-warning")}>
          <span className={cx("block truncate text-xs leading-4", a.status === "no_show" && "text-ink-muted line-through")}>
            {a.forced && <Zap aria-hidden className="mr-0.5 inline size-3 text-warning" />}{a.forced && <span className="sr-only">Encaixe. </span>}<span className="font-bold">{a.time}</span> {shortName}
          </span>
          {height >= 40 && <span className="block truncate text-[11px] leading-4 text-ink-muted">{what}</span>}
          {col.mode === "all" && pro && height >= 56 && <span className="block truncate text-[11px] leading-4 text-ink-muted"><span aria-hidden className="mr-1 inline-block size-2 rounded-full align-middle" style={{ background: proColor(pro.color) }} />{pro.name}</span>}
        </button>
        {!personal && (
          <div className="absolute right-1 top-0.5 z-10 flex items-center">
            {a.patientId && a.procedures?.length && (a.status === "in_service" || a.status === "done") ? (
              <button type="button" onClick={() => setCheckout(a)} aria-label={`Comanda de ${who}`} title="Comanda"
                className="relative grid size-6 place-items-center rounded text-ink-muted hover:bg-ink/10 hover:text-ink after:absolute after:left-1/2 after:top-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2">
                <Receipt aria-hidden className="size-3.5" strokeWidth={1.75} />
              </button>
            ) : null}
            <StatusPopover status={a.status} who={who} onPick={(s) => void setStatus(a, s)} onDelete={actions.canDelete ? () => void actions.remove(a) : undefined} onCheckout={a.patientId && a.procedures?.length ? () => setCheckout(a) : undefined} />
          </div>
        )}
      </div>
    );
  };

  const filterPanel = (
    <Card className={cx("space-y-4 p-3", showFilters ? "block" : "hidden", "xl:block")}>
      <div className="space-y-3">
        <h2 className="text-sm font-semibold">Configurações</h2>
        <div>
          <label htmlFor="agenda-colw" className="mb-1 flex justify-between text-xs text-ink-muted"><span>Largura das colunas</span><span className="tabular-nums">{colW}px</span></label>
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
          <span className="text-xs text-ink-muted">Cores dos agendamentos</span>
          <div><Segmented size="sm" label="Cores dos agendamentos" value={colorBy} onChange={setColorBy} options={[{ value: "pro", label: "Por profissional" }, { value: "status", label: "Por status" }]} /></div>
        </div>
      </div>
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
      </div>
      <div>
        <label htmlFor="busca-agenda" className="mb-1 flex items-center gap-1 text-sm font-semibold"><Search aria-hidden className="size-4" />Buscar agendamento</label>
        <Input id="busca-agenda" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nome ou telefone" />
        {query.trim().length >= 2 && (
          <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto" aria-live="polite" aria-label="Resultados da busca">
            {matches.map((a) => (
              <li key={a.id}>
                <button type="button" onClick={() => { setDay(a.date); setView("day"); setForm({ editing: a }); }} className="flex min-h-10 w-full flex-col rounded-sm px-2 py-1 text-left text-xs hover:bg-surface-300">
                  <span className="font-semibold">{dateBR(a.date)}{a.time ? ` · ${a.time}` : ""} · {name(a)}</span>
                  <span className="text-ink-muted">{STATUS_LABEL[a.status]}{proOf(a.professionalId) ? ` · ${proOf(a.professionalId)!.name}` : ""}</span>
                </button>
              </li>
            ))}
            {!matches.length && <li className="px-2 text-xs text-ink-muted">Nenhum agendamento encontrado.</li>}
          </ul>
        )}
      </div>
      <div className="space-y-1.5 text-xs">
        <p className="text-sm font-semibold">Legenda</p>
        {STATUS_ORDER.filter((s) => s !== "cancelled").map((s) => <p key={s} className="flex items-center gap-2"><StatusCheck status={s} />{STATUS_LABEL[s]}</p>)}
        <p className="text-ink-muted">Clique no check do bloco para avançar: confirmar, chegada, atendimento, concluído.</p>
        <p className="flex items-center gap-2"><span aria-hidden className="h-3 w-5 rounded-sm border border-border-strong" style={{ backgroundImage: HATCH }} />Horário bloqueado</p>
        <p className="flex items-center gap-2"><Zap aria-hidden className="size-3.5 text-warning" />Encaixe (marcado sobre outro horário)</p>
      </div>
    </Card>
  );

  return (
    // A largura total vem do <main> (shell.tsx usa max-w-none na agenda).
    <div className="w-full space-y-4">
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 sm:justify-between">
        <AgendaTabs />
      </div>
      <div className={cx("grid gap-4", side && "xl:grid-cols-[232px_1fr]")}>
        <div className={cx("space-y-4 xl:max-h-[calc(100dvh-15.5rem)] xl:overflow-y-auto xl:pr-1", !side && "xl:hidden")}>
          <Card className="hidden p-3 xl:block">
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-semibold first-letter:uppercase">{fromISODate(month + "-01").toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</h2>
              <div className="flex gap-1">
                <button type="button" aria-label="Mês anterior" onClick={() => shiftMonth(-1)} className="rounded-md p-1.5 hover:bg-surface-300"><ChevronLeft className="size-4" /></button>
                <button type="button" aria-label="Próximo mês" onClick={() => shiftMonth(1)} className="rounded-md p-1.5 hover:bg-surface-300"><ChevronRight className="size-4" /></button>
              </div>
            </div>
            <div className="grid grid-cols-7 text-center text-xs text-ink-muted mb-1" aria-hidden>{["D", "S", "T", "Q", "Q", "S", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
            <div className="grid grid-cols-7 gap-0.5">
              {grid.map((d) => {
                const n = everyone(d).length;
                return (
                  <button key={d} type="button" onClick={() => setDay(d)} aria-label={`${dateLong(d)}${n ? `, ${plural(n, "compromisso", "compromissos")}` : ""}`} aria-pressed={d === day}
                    className={cx("relative grid h-7 place-items-center rounded-full text-xs",
                      d.slice(0, 7) !== month && "text-ink-muted/60",
                      d === day ? "bg-brand text-on-brand font-bold" : d === todayISO() ? "font-bold ring-1 ring-brand" : "hover:bg-surface-300")}>
                    {Number(d.slice(8))}
                    {n > 0 && d !== day && <span aria-hidden className="absolute bottom-0.5 size-1 rounded-full bg-brand" />}
                  </button>
                );
              })}
            </div>
          </Card>
          <button type="button" aria-expanded={showFilters} onClick={() => setShowFilters((v) => !v)}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-md border border-border-strong text-sm font-semibold xl:hidden">
            <SlidersHorizontal aria-hidden className="size-4" />Profissionais, busca e legenda
          </button>
          {filterPanel}
        </div>

        <Card className="min-w-0 p-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 border-b border-border p-3 sm:justify-start">
            <div className="flex items-center gap-1">
              <button type="button" aria-label={side ? "Ocultar calendário e configurações" : "Mostrar calendário e configurações"} aria-expanded={side} title={side ? "Ocultar painel" : "Mostrar painel"} onClick={() => setSide((v) => !v)} className="hidden size-10 place-items-center rounded-md hover:bg-surface-300 xl:grid">{side ? <ChevronsLeft aria-hidden className="size-4" /> : <ChevronsRight aria-hidden className="size-4" />}</button>
              <button type="button" aria-label="Anterior" onClick={() => setDay(addDays(day, view === "day" ? -1 : -7))} className="grid size-10 place-items-center rounded-md hover:bg-surface-300"><ChevronLeft className="size-4" /></button>
              <button type="button" onClick={() => setDay(todayISO())} title="Atalho: T" aria-keyshortcuts="T" className="rounded-md border border-border-strong h-10 px-3 text-xs font-semibold hover:bg-surface-300">Hoje</button>
              <button type="button" aria-label="Próximo" onClick={() => setDay(addDays(day, view === "day" ? 1 : 7))} className="grid size-10 place-items-center rounded-md hover:bg-surface-300"><ChevronRight className="size-4" /></button>
            </div>
            <h2 className="order-last w-full text-center text-sm font-semibold text-brand first-letter:uppercase sm:order-none sm:w-auto sm:min-w-48 sm:flex-1 sm:text-left" aria-live="polite">{label} <span className="font-normal text-ink-muted">· {plural(total, "compromisso", "compromissos")}</span></h2>
            <div className="flex flex-wrap items-center justify-center gap-2">
            {view === "week" && <label className="flex min-h-10 items-center gap-1.5 text-xs"><input type="checkbox" className="size-5" checked={hideWeekend} onChange={(e) => setHideWeekend(e.target.checked)} />Sem fim de semana</label>}
            <Segmented size="sm" label="Visualização" value={view} onChange={setView} options={[{ value: "day", label: "Dia" }, { value: "week", label: "Semana" }]} />
            <Button size="sm" variant="secondary" onClick={() => setBlockForm({ date: day })}><Lock aria-hidden className="size-4" />Bloquear</Button>
            <Button size="sm" title="Nova consulta (atalho N)" aria-keyshortcuts="N" onClick={() => setForm({ preset: { date: day } })}><Plus aria-hidden className="size-4" />Adicionar</Button>
            </div>
          </div>

          {dayEmpty && <p className="p-6 text-center text-sm text-ink-muted">Todos os profissionais estão ocultos. Marque algum em &ldquo;Profissionais&rdquo;.</p>}
          {!dayEmpty && (
            <div ref={scroller} className="isolate overflow-auto">
              <div style={{ minWidth: 56 + columns.length * minCol }}>
                <div className="sticky top-0 z-50 grid border-b border-border bg-surface-200" style={{ gridTemplateColumns: gridCols }}>
                  <div className="sticky left-0 z-40 bg-surface-200" />
                  {columns.map(({ id, date: d, col }) => {
                    const untimed = colAppts(d, col).filter((a) => !a.time);
                    return (
                      <div key={id} className="border-l border-border">
                        <div className="px-2 py-2 text-center">
                          {view === "week"
                            ? (
                              <button type="button" onClick={() => { setDay(d); setView("day"); }} className={cx("min-h-10 text-xs font-semibold first-letter:uppercase", d === todayISO() && "text-brand")}>
                                {fromISODate(d).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")} <span className={cx("inline-grid size-6 place-items-center rounded-full", d === todayISO() && "bg-brand text-on-brand")}>{Number(d.slice(8))}</span>
                              </button>
                            )
                            : <div className="flex flex-col items-center gap-1" title={col.name}>
                              <span aria-hidden className="grid size-9 place-items-center rounded-full text-xs font-bold"
                                style={col.key === NO_PROFESSIONAL ? { background: "var(--surface-300)" } : { background: `color-mix(in srgb, ${proColor(col.color)} 28%, var(--surface-200))` }}>{col.key === NO_PROFESSIONAL ? "?" : initials(col.name)}</span>
                              <p className="flex max-w-full items-center gap-1.5 text-xs font-semibold"><span className="min-w-0 truncate">{col.name}</span><span className="shrink-0 font-normal text-ink-muted">{colAppts(d, col).length}</span></p>
                            </div>}
                          {untimed.map((a) => (
                            <button key={a.id} type="button" onClick={() => setForm({ editing: a })} className="mt-1 block min-h-6 w-full truncate rounded-sm bg-surface-300 px-1 text-[11px]" title={`${name(a)} · horário a definir`}>
                              ⏱ {name(a)}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="relative">
                  <div className="grid" style={{ gridTemplateColumns: gridCols, height: (END - START) * hourPx }}>
                    <div className="sticky left-0 z-40 bg-surface-200">
                      {hours.map((h) => <span key={h} className={cx("absolute right-2 text-[10px] text-ink-muted tabular-nums", h > START ? "-translate-y-1/2" : "top-1")} style={h > START ? { top: (h - START) * hourPx } : undefined}>{`${h}:00`}</span>)}
                    </div>
                    {columns.map(({ id, date: d, col }) => {
                      const placed = layoutLanes(colAppts(d, col).filter((a) => a.time).map((a) => ({ ...a, start: toMin(a.time!), end: toMin(a.time!) + a.durationMinutes })));
                      return (
                        <div key={id} className="relative border-l border-border" role="group" aria-label={`${dateLong(d)}${view === "day" ? `, ${col.name}` : ""}`}>
                          {Array.from({ length: ((END - START) * 60) / step }, (_, i) => {
                            const min = START * 60 + i * step;
                            return (
                              <button key={i} type="button" aria-label={`Marcar ${dateLong(d)} às ${fmtMin(min)}${view === "day" ? `, ${col.name}` : ""}`} tabIndex={min % 60 === 0 ? 0 : -1}
                                onClick={() => setForm({ preset: { date: d, time: fmtMin(min), professionalId: presetPro(col) } })}
                                className={cx("absolute inset-x-0 hover:bg-brand-soft/60 focus:bg-brand-soft", min % 60 === 0 ? "border-t border-border" : "border-t border-dotted border-border/60")}
                                style={{ top: i * step * ppm, height: step * ppm }} />
                            );
                          })}
                          {colBlocks(d, col).map((b) => (
                            <button key={b.id} type="button" onClick={() => setBlockView(b)} aria-label={`Bloqueado das ${b.startTime} às ${b.endTime}: ${b.reason}${proOf(b.professionalId) ? `, ${proOf(b.professionalId)!.name}` : ", toda a clínica"}`}
                              className="absolute inset-x-0.5 z-10 overflow-hidden rounded-sm border border-border bg-surface-300 px-1 text-left text-[11px] text-ink-muted"
                              style={{ top: (toMin(b.startTime) - START * 60) * ppm, height: Math.max(20, (toMin(b.endTime) - toMin(b.startTime)) * ppm - 1), backgroundImage: HATCH }}>
                              <span className="inline-flex max-w-full items-center gap-1 rounded-sm bg-surface-300 px-1"><Lock aria-hidden className="size-3 shrink-0" /><span className="truncate">{b.reason}</span></span>
                            </button>
                          ))}
                          {d === todayISO() && nowMin >= START * 60 && nowMin <= END * 60 && (
                            <div aria-hidden className="pointer-events-none absolute inset-x-0 z-30 border-t border-danger" style={{ top: (nowMin - START * 60) * ppm }}>
                              <span className="absolute -left-1 -top-[5px] size-2 rounded-full bg-danger" />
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
      {checkout && <AppointmentCheckout appointment={checkout} onClose={() => setCheckout(null)} />}
      {form && <AppointmentForm open onClose={() => setForm(null)} preset={form.preset} editing={form.editing} />}
      {blockForm && <BlockDialog db={db} preset={blockForm} onClose={() => setBlockForm(null)} />}
      {blockView && <BlockDetail block={blockView} professionalName={proOf(blockView.professionalId)?.name} onClose={() => setBlockView(null)} />}
      {managing && <ProfessionalsDialog professionals={db.professionals as Professional[]} onClose={() => setManaging(false)} />}
    </div>
  );
}

