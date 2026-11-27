"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  LayoutGrid, Stethoscope, FileText, ClipboardCheck, Users, CalendarDays, BarChart3, Tags,
  Settings, CircleHelp, Search, Sun, Moon, Monitor, Menu, X, LogOut, TrendingUp, Handshake, FlaskConical, Wallet, IdCard, ChevronDown,
} from "lucide-react";
import { cx, hasOpenModal, lockBodyScroll } from "./ui";
import { ToastProvider } from "./toast";
import { HelpModal } from "./help-modal";
import { Onboarding } from "./onboarding";
import { useDb, api, isReadOnly, useRemoteState } from "@/lib/store";
import { REMOTE, supabaseBrowser } from "@/lib/supabase/client";
import { CreateClinic } from "./create-clinic";
import { CommandPalette } from "./command-palette";
import { ConfirmHost } from "./confirm";
import { Logo, LogoIcon } from "./logo";

// `sub` = item recuado sob o anterior. Tudo que é dinheiro fica no grupo "Financeiro".
type NavItem = { href: string; label: string; icon: typeof LayoutGrid; sub?: boolean };
type NavGroup = { id: string; label: string; items: NavItem[] };
const GROUPS: NavGroup[] = [
  { id: "clinica", label: "Clínica", items: [
    { href: "/agenda", label: "Agenda", icon: CalendarDays },
    { href: "/pacientes", label: "Pacientes", icon: Users },
    { href: "/plano", label: "Plano de tratamento", icon: Stethoscope, sub: true },
    { href: "/orcamentos", label: "Orçamentos", icon: FileText, sub: true },
    { href: "/atendimentos", label: "Atendimentos", icon: ClipboardCheck, sub: true },
  ] },
  { id: "comercial", label: "Comercial", items: [{ href: "/vendas", label: "Vendas", icon: Handshake }] },
  { id: "financeiro", label: "Financeiro", items: [
    { href: "/financeiro", label: "Financeiro", icon: BarChart3 },
    { href: "/caixa", label: "Caixa", icon: Wallet },
    { href: "/convenios", label: "Convênios", icon: IdCard },
  ] },
  { id: "laboratorio", label: "Laboratório", items: [{ href: "/protese", label: "Controle de prótese", icon: FlaskConical }] },
  { id: "gestao", label: "Gestão", items: [
    { href: "/indicadores", label: "Indicadores", icon: TrendingUp },
    { href: "/tabela", label: "Tabela de preços", icon: Tags },
  ] },
];
const GROUPS_KEY = "smillicos:nav-fechados";

// Barra inferior do celular: o que a recepção e o dentista abrem o dia inteiro.
const TABS: NavItem[] = [
  { href: "/agenda", label: "Agenda", icon: CalendarDays },
  { href: "/pacientes", label: "Pacientes", icon: Users },
  { href: "/caixa", label: "Caixa", icon: Wallet },
];

const TITLES: [string, string][] = [
  ["/indicadores", "Indicadores"], ["/atendimentos/parados", "Tratamentos parados"], ["/plano", "Plano de tratamento"], ["/orcamentos", "Orçamentos"], ["/vendas", "Vendas"], ["/protese", "Controle de prótese"], ["/atendimentos", "Atendimentos"],
  ["/pacientes", "Pacientes"], ["/agenda", "Agenda"], ["/financeiro", "Financeiro"], ["/caixa", "Caixa"], ["/convenios", "Convênios"],
  ["/tabela", "Tabela de preços"], ["/ajustes/conta", "Sua assinatura"], ["/ajustes", "Ajustes"],
];

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const db = useDb();
  const remote = useRemoteState();
  const [drawer, setDrawer] = useState(false);
  const [help, setHelp] = useState(false);
  const [helpQ, setHelpQ] = useState<string>();
  const [onboard, setOnboard] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [search, setSearch] = useState(false);
  const [closed, setClosed] = useState<string[]>([]);
  const theme = db?.profile.theme ?? "system";
  const wide = path.startsWith("/agenda");
  const maxW = wide ? "max-w-none" : "max-w-[68rem]";

  const uid = useId();
  const drawerRef = useRef<HTMLElement>(null);
  useEffect(() => { setDrawer(false); }, [path]);
  // Drawer mobile: foco entra e volta, Esc fecha (se não houver modal por cima), Tab fica preso, body sem rolagem.
  useEffect(() => {
    if (!drawer) return;
    const prev = document.activeElement as HTMLElement | null;
    const node = drawerRef.current;
    const focusables = () => Array.from(node?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? []);
    (focusables()[0] ?? node)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (hasOpenModal()) return;
      if (e.key === "Escape") setDrawer(false);
      if (e.key === "Tab") {
        const f = focusables();
        if (!f.length) return;
        const a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    const unlock = lockBodyScroll();
    return () => { document.removeEventListener("keydown", onKey); unlock(); prev?.focus(); };
  }, [drawer]);
  useEffect(() => { setMounted(true); }, []);
  // Lembra grupos recolhidos; localStorage pode estar bloqueado (modo privado), então falha em silêncio.
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(GROUPS_KEY) ?? "[]"); if (Array.isArray(v)) setClosed(v.filter((x) => typeof x === "string")); } catch {}
  }, []);
  // O grupo da rota ativa sempre abre sozinho.
  useEffect(() => {
    const g = GROUPS.find((x) => x.items.some((i) => isActive(path, i.href)));
    if (g) setClosed((c) => (c.includes(g.id) ? c.filter((x) => x !== g.id) : c));
  }, [path]);
  const toggleGroup = (id: string) => setClosed((c) => {
    const n = c.includes(id) ? c.filter((x) => x !== id) : [...c, id];
    try { localStorage.setItem(GROUPS_KEY, JSON.stringify(n)); } catch {}
    return n;
  });
  // Atalhos: Ctrl/Cmd+K abre a busca geral; "/" foca a busca da tela (ou abre a geral); "?" abre a ajuda (fora de campos de texto).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearch(true); }
      else if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === "/") {
        e.preventDefault();
        // Na tela com busca própria, "/" foca essa busca; nas demais, abre a busca geral.
        const field = document.querySelector<HTMLInputElement>('#conteudo input[type="search"], #conteudo input[aria-label^="Buscar"]');
        if (field) { field.focus(); field.select(); } else setSearch(true);
      }
      else if (!typing && e.key === "?") { e.preventDefault(); setHelp(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
  }, [theme]);

  if (path.endsWith("/imprimir") || path.startsWith("/entrar") || path.startsWith("/auth") || path === "/privacidade" || path === "/termos") return <ToastProvider>{children}</ToastProvider>;
  if (remote?.status === "no-clinic") return <ToastProvider><CreateClinic email={remote.email} /></ToastProvider>;
  if (remote?.status === "error") return <ToastProvider><main className="grid min-h-dvh place-items-center p-6 text-center"><div className="space-y-3"><p className="font-semibold">{remote.message}</p><a href="/entrar" className="font-semibold text-brand">Entrar de novo</a></div></main></ToastProvider>;
  const todayLong = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const patientId = path.match(/^\/pacientes\/([^/]+)$/)?.[1];
  const title = (mounted && patientId && db?.patients.find((p) => p.id === patientId)?.fullName) || (TITLES.find(([p]) => path.startsWith(p))?.[1] ?? "SmillicOS");
  const nextTheme = theme === "system" ? "light" : theme === "light" ? "dark" : "system";
  const ThemeIcon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;

  // `ctx` prefixa os ids: o menu é renderizado no aside e no drawer, e id duplicado quebra aria-controls.
  const renderNav = (ctx: string) => (
    <nav aria-label="Principal" className="flex flex-col h-full">
      <div className="px-3 pt-4 pb-3"><Logo width={136} onDark /></div>
      <div className="flex-1 overflow-y-auto px-2">
        <div className="py-1">
          {GROUPS.map((g) => {
            const open = !closed.includes(g.id);
            const hasActive = g.items.some((i) => isActive(path, i.href));
            return (
              <section key={g.id} className="pt-2">
                <h2>
                  <button type="button" aria-expanded={open} aria-controls={`${uid}-${ctx}-${g.id}`} onClick={() => toggleGroup(g.id)}
                    className={cx("flex h-10 w-full items-center justify-between rounded-md px-3 text-[11px] font-semibold uppercase tracking-[0.08em] transition-colors duration-150 hover:bg-rail-hover hover:text-rail-ink", hasActive && !open ? "text-brand-violet" : "text-rail-muted")}>
                    {g.label}
                    <ChevronDown aria-hidden className={cx("size-3.5 transition-transform duration-200", !open && "-rotate-90")} />
                  </button>
                </h2>
                <ul id={`${uid}-${ctx}-${g.id}`} hidden={!open} className={cx("space-y-0.5", !mounted && "invisible")}>
                  {g.items.map((it) => <li key={it.href}><NavLink it={it} path={path} /></li>)}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
      <div className="mx-2 px-0 py-3 border-t border-rail-line space-y-0.5">
        <NavLink it={{ href: "/ajustes", label: "Ajustes", icon: Settings }} path={path} />
        <button type="button" onClick={() => { setDrawer(false); setHelp(true); }} className="flex w-full items-center gap-3 rounded-md px-3 h-11 text-sm text-rail-ink transition-colors duration-150 hover:bg-rail-hover">
          <CircleHelp aria-hidden className="size-[18px]" />Como funciona
        </button>
        <button type="button" onClick={() => logout()} className="flex w-full items-center gap-3 rounded-md px-3 h-11 text-sm text-rail-muted transition-colors duration-150 hover:bg-rail-hover hover:text-rail-ink">
          <LogOut aria-hidden className="size-[18px]" />Sair
        </button>
      </div>
    </nav>
  );

  return (
    <ToastProvider>
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[70] focus:rounded-md focus:bg-surface-200 focus:px-4 focus:py-3 focus:font-semibold focus:text-ink focus:shadow-md">Pular para o conteúdo</a>
      <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
        <aside className="hidden lg:block sticky top-0 h-dvh border-r border-rail-line bg-rail text-rail-ink">{renderNav("aside")}</aside>

        {drawer && (
          <div className="so-fade lg:hidden fixed inset-0 z-40 bg-brand-ink/60 backdrop-blur-sm" onClick={() => setDrawer(false)}>
            <aside ref={drawerRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Menu" className="so-fade h-full w-72 max-w-[85vw] bg-rail text-rail-ink" onClick={(e) => e.stopPropagation()}>
              <button type="button" aria-label="Fechar menu" onClick={() => setDrawer(false)} className="absolute left-[min(18rem,85vw)] top-3 ml-2 grid size-11 place-items-center rounded-md bg-surface-200 shadow-sm"><X aria-hidden className="size-5" /></button>
              {renderNav("drawer")}
            </aside>
          </div>
        )}

        <div className="min-w-0 flex flex-col">
          <header className="sticky top-0 z-30 border-b border-border bg-paper/85 px-4 backdrop-blur-md supports-[not(backdrop-filter:blur(1px))]:bg-paper lg:px-8">
            <div className={`mx-auto flex ${maxW} items-center gap-2 py-2.5 lg:py-3.5`}>
            <button type="button" aria-label="Abrir menu" onClick={() => setDrawer(true)} className="lg:hidden grid size-11 place-items-center rounded-md transition-colors duration-150 hover:bg-surface-300"><Menu aria-hidden className="size-5" /></button>
            <LogoIcon size={32} className="hidden sm:block lg:hidden shrink-0 rounded-md" />
            <div className="min-w-0 flex-1 flex items-baseline gap-3">
              <h1 className="text-xl lg:text-[28px] lg:leading-9 font-semibold tracking-[-0.025em] truncate">{title}</h1>
              <p className="hidden md:block min-w-0 truncate text-sm text-ink-muted first-letter:uppercase">{[todayLong, mounted && db?.profile.clinicName].filter(Boolean).join(" · ")}</p>
            </div>
            <button type="button" onClick={() => setSearch(true)} aria-label="Buscar paciente, tela ou ação (Ctrl+K)" aria-keyshortcuts="Control+K"
              className="hidden md:inline-flex h-10 w-64 items-center gap-2 rounded-md border border-border bg-surface-100 px-3 text-sm text-ink-muted shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-border-strong hover:shadow-lift">
              <Search aria-hidden className="size-4" /><span className="flex-1 text-left">Buscar paciente…</span><kbd className="rounded-sm border border-border bg-surface-300 px-1.5 text-[11px] font-medium">Ctrl K</kbd>
            </button>
            <button type="button" aria-label="Buscar" onClick={() => setSearch(true)} className="md:hidden grid size-11 place-items-center rounded-md transition-colors duration-150 hover:bg-surface-300"><Search aria-hidden className="size-5" /></button>
            <IconBtn className="hidden sm:grid" label={`Tema: ${theme === "system" ? "do sistema" : theme === "light" ? "claro" : "escuro"}. Trocar`}
              onClick={() => db && api.account.updateProfile({ theme: nextTheme })}><ThemeIcon className="size-5" /></IconBtn>
            <IconBtn label="Ajuda" onClick={() => setHelp(true)}><CircleHelp className="size-5" /></IconBtn>
            </div>
          </header>

          {db && isReadOnly(db) && (
            <div role="status" className={`mx-4 lg:mx-auto lg:w-[calc(100%-4rem)] ${maxW.replace("max-w-","lg:max-w-")} mt-4 rounded-lg bg-warning-soft px-4 py-2.5 text-sm`}>
              Seu acesso venceu. Tudo continua visível, mas para registrar algo novo é preciso <Link href="/ajustes/conta" className="font-semibold underline">renovar</Link>.
            </div>
          )}
          {db && !db.profile.onboardingDone && path === "/agenda" && (
            <div className={`mx-4 lg:mx-auto lg:w-[calc(100%-4rem)] ${maxW.replace("max-w-","lg:max-w-")} mt-4 relative flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface-200 py-3 pl-4 pr-14 shadow-lift`}>
              <div className="flex-1 min-w-48">
                <p className="text-sm font-semibold">Deixe o sistema com a sua cara</p>
                <p className="text-xs text-ink-muted">Quatro perguntas rápidas e você já sai montando o primeiro plano.</p>
              </div>
              <button type="button" onClick={() => setOnboard(true)} className="rounded-md bg-brand text-on-brand h-11 px-5 text-sm font-semibold shadow-[var(--so-btn-shine),0_1px_2px_rgba(31,27,46,0.2)] transition-colors duration-200 hover:bg-brand-hover">Começar</button>
              <button type="button" aria-label="Dispensar" onClick={() => api.account.updateProfile({ onboardingDone: true })} className="absolute right-1.5 top-1.5 sm:top-1/2 sm:-translate-y-1/2 grid size-11 place-items-center rounded-md text-ink-muted transition-colors duration-150 hover:bg-surface-300"><X aria-hidden className="size-4" /></button>
            </div>
          )}

          <main id="conteudo" key={path} className={`so-enter flex-1 px-4 lg:px-8 pb-28 lg:pb-12 pt-5 lg:pt-7 w-full mx-auto ${wide ? "max-w-none" : "max-w-6xl"}`}>{children}</main>
        </div>
      </div>
      <nav aria-label="Atalhos" className="lg:hidden fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface-200/90 shadow-[0_-8px_24px_-12px_rgba(31,27,46,0.14)] backdrop-blur-md pb-[env(safe-area-inset-bottom)]">
        <ul className="grid grid-cols-4">
          {TABS.map((it) => {
            const on = isActive(path, it.href);
            const Icon = it.icon;
            return (
              <li key={it.href}>
                <Link href={it.href} aria-current={on ? "page" : undefined} className={cx("flex h-16 flex-col items-center justify-center gap-1 text-[12px] font-medium transition-colors duration-150", on ? "text-brand" : "text-ink-muted hover:text-ink")}>
                  <span className={cx("grid h-7 w-12 place-items-center rounded-md transition-colors duration-150", on && "bg-brand-soft")}><Icon aria-hidden className="size-5" /></span>{it.label}
                </Link>
              </li>
            );
          })}
          <li>
            <button type="button" onClick={() => setDrawer(true)} className="flex h-16 w-full flex-col items-center justify-center gap-1 text-[12px] font-medium text-ink-muted hover:text-ink">
              <span className="grid h-7 w-12 place-items-center"><Menu aria-hidden className="size-5" /></span>Mais
            </button>
          </li>
        </ul>
      </nav>
      <CommandPalette open={search} onClose={() => setSearch(false)} onHelp={(q) => { setHelpQ(q); setHelp(true); }} />
      <ConfirmHost />
      <HelpModal open={help} path={path} question={helpQ} onClose={() => { setHelp(false); setHelpQ(undefined); }} onStartTour={() => { setHelp(false); setOnboard(true); }} />
      <Onboarding open={onboard} onClose={() => setOnboard(false)} />
    </ToastProvider>
  );
}

function NavLink({ it, path }: { it: NavItem; path: string }) {
  const active = isActive(path, it.href);
  const Icon = it.icon;
  return (
    <Link href={it.href} aria-current={active ? "page" : undefined}
      className={cx("relative flex items-center gap-3 rounded-md px-3 text-sm transition-[background-color,color,box-shadow] duration-200", it.sub ? "ml-6 h-10 text-[13px] before:absolute before:-left-3 before:top-1/2 before:h-px before:w-2 before:bg-rail-line" : "h-11",
        active ? "bg-rail-active font-semibold text-brand-ink shadow-[0_1px_2px_rgba(0,0,0,0.3),0_6px_16px_-6px_rgba(0,0,0,0.5)]" : it.sub ? "text-rail-muted hover:bg-rail-hover hover:text-rail-ink" : "text-rail-ink hover:bg-rail-hover")}>
      {!it.sub && <Icon aria-hidden className={cx("size-[18px]", active ? "text-brand-violet" : "text-rail-muted")} />}{it.label}
    </Link>
  );
}

function IconBtn({ label, onClick, children, className }: { label: string; onClick: () => void; children: ReactNode; className?: string }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} className={`${className ?? "grid"} size-11 place-items-center rounded-md transition-colors duration-150 hover:bg-surface-300`}>{children}</button>;
}

async function logout() {
  if (REMOTE) await supabaseBrowser().auth.signOut({ scope: "local" });
  window.location.href = REMOTE ? "/entrar" : "/";
}
