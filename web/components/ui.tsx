"use client";

import { forwardRef, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { CircleAlert, Eye, EyeOff, X } from "lucide-react";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export { cx };

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "soft";
const variants: Record<ButtonVariant, string> = {
  primary: "border-transparent bg-brand text-on-brand shadow-[var(--so-btn-shine),0_1px_2px_rgba(31,27,46,0.2),0_4px_12px_-4px_rgba(109,79,216,0.45)] hover:bg-brand-hover",
  secondary: "bg-surface-100 text-ink border-border-strong/50 shadow-sm hover:bg-surface-300 hover:border-border-strong",
  ghost: "border-transparent text-brand hover:bg-brand-soft",
  danger: "border-transparent bg-danger text-on-brand hover:brightness-95",
  soft: "border-transparent bg-brand-soft text-ink hover:bg-surface-300",
};
// Alturas do design system: md 44px (toque), sm 36px (tabelas), lg 48px. Botão de ação é retangular; `pill` existe por compatibilidade, uso não recomendado.
const sizes = { sm: "h-9 px-4 text-sm", md: "h-11 px-5 text-[15px]", lg: "h-12 px-6 text-base" };

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant; size?: keyof typeof sizes; loading?: boolean; pill?: boolean;
}>(function Button({ variant = "primary", size = "md", loading, pill, className, children, disabled, ...rest }, ref) {
  return (
    <button
      ref={ref}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={cx("inline-flex items-center justify-center gap-2 border font-semibold whitespace-nowrap transition-[background-color,color,transform,box-shadow] duration-150 ease-out active:scale-[0.98] disabled:bg-surface-300 disabled:text-ink-muted disabled:border-transparent disabled:hover:bg-surface-300 disabled:cursor-not-allowed", pill ? "rounded-pill" : "rounded-md", variants[variant], sizes[size], className)}
      {...rest}
    >
      {loading && <span aria-hidden className="size-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />}
      {children}
    </button>
  );
});

export function Field({ label, error, hint, children, className }: { label: string; error?: string; hint?: string; children: (id: string, describedBy?: string) => ReactNode; className?: string }) {
  const id = useId();
  const descId = error || hint ? `${id}-desc` : undefined;
  const addedDesc = useRef(false); // true só se ESTE componente acrescentou o id em aria-describedby
  // O controle vem do render-prop: marca aria-invalid/aria-describedby mesmo quando quem chama não repassou.
  useEffect(() => {
    const el = document.getElementById(id);
    if (!el) return;
    if (error) {
      el.setAttribute("aria-invalid", "true");
      if (descId && !(el.getAttribute("aria-describedby") ?? "").split(/\s+/).includes(descId)) { el.setAttribute("aria-describedby", [el.getAttribute("aria-describedby"), descId].filter(Boolean).join(" ")); addedDesc.current = true; }
    } else if (addedDesc.current) {
      // O erro sumiu: tira só o id que adicionamos (se a dica usa o mesmo id, ele continua válido e fica).
      addedDesc.current = false;
      if (!hint) {
        const rest = (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((x) => x && x !== `${id}-desc`);
        if (rest.length) el.setAttribute("aria-describedby", rest.join(" ")); else el.removeAttribute("aria-describedby");
      }
      if (el.getAttribute("aria-invalid") === "true" && !el.hasAttribute("data-invalid-prop")) el.removeAttribute("aria-invalid");
    } else if (el.getAttribute("aria-invalid") === "true" && !el.hasAttribute("data-invalid-prop")) el.removeAttribute("aria-invalid");
  }, [error, hint, id, descId]);
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      {/* Campo contornado: o rótulo "corta" a borda de cima, como nos formulários de referência. */}
      <div className="relative pt-2">
        <label htmlFor={id} className="pointer-events-none absolute left-3 top-0 z-10 bg-surface-100 px-1.5 text-xs font-medium leading-4 text-ink-muted">{label}</label>
        {children(id, descId)}
      </div>
      {error ? <p id={descId} data-field-error data-for={id} role="alert" className="flex items-start gap-1.5 text-sm font-semibold text-danger"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{error}</p>
        : hint && <p id={descId} className="text-sm text-ink-muted">{hint}</p>}
    </div>
  );
}

const width = (c?: string) => (c && /(^|\s)(w-|flex-1)/.test(c) ? "" : "w-full");
const inputBase = "rounded-md border bg-surface-100 px-4 text-base text-ink shadow-sm transition-[border-color,box-shadow] duration-200 placeholder:text-ink-muted hover:border-ink-muted focus-visible:border-brand focus-visible:shadow-[0_0_0_4px_var(--brand-soft)] disabled:bg-surface-300 disabled:text-ink-muted";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function Input({ invalid, className, ...rest }, ref) {
    return <input ref={ref} aria-invalid={invalid || undefined} data-invalid-prop={invalid || undefined} className={cx(inputBase, width(className), /(^|\s)h-/.test(className ?? "") ? "" : "h-11", invalid ? "border-danger" : "border-border-strong", className)} {...rest} />;
  },
);

export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { invalid?: boolean }>(
  function PasswordInput({ className, ...rest }, ref) {
    const [shown, setShown] = useState(false);
    return (
      <div className="relative w-full">
        <Input ref={ref} {...rest} type={shown ? "text" : "password"} className={cx("pr-12", className)} />
        <button type="button" onClick={() => setShown((v) => !v)} aria-label={shown ? "Ocultar senha" : "Mostrar senha"} aria-pressed={shown}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-md text-ink-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-brand">
          {shown ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
        </button>
      </div>
    );
  },
);

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cx(inputBase, "so-select", width(className), "h-11 border-border-strong", className)} {...rest}>{children}</select>;
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx(inputBase, "w-full py-2 min-h-24 border-border-strong", className)} {...rest} />;
}

export function Badge({ tone = "neutral", children }: { tone?: "neutral" | "success" | "warning" | "danger" | "info" | "accent"; children: ReactNode }) {
  // Selo de status: fundo suave do estado, ponto na cor do estado e texto em caixa normal.
  const tones = {
    neutral: "bg-surface-300 text-ink-muted",
    success: "bg-success-soft text-success",
    warning: "bg-warning-soft text-warning",
    danger: "bg-danger-soft text-danger",
    info: "bg-surface-300 text-ink",
    accent: "bg-brand-soft text-brand",
  };
  return <span className={cx("inline-flex items-center gap-1.5 rounded-xs h-6 pl-2 pr-2.5 text-xs leading-none font-semibold whitespace-nowrap [&_svg]:size-3", tones[tone])}><span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />{children}</span>;
}

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4">
      <label htmlFor={id} className="text-sm">
        <span className="font-medium">{label}</span>
        {hint && <span className="block text-xs text-ink-muted">{hint}</span>}
      </label>
      <button
        id={id} type="button" role="switch" aria-checked={checked} disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx("relative inline-flex h-6 w-11 shrink-0 rounded-pill transition-colors duration-150 disabled:opacity-50", checked ? "bg-brand" : "bg-border-strong")}
      >
        <span className={cx("absolute top-0.5 size-5 rounded-full bg-surface-100 shadow-sm transition-all duration-150", checked ? "left-[22px]" : "left-0.5")} />
      </button>
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label, size = "md" }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; label: string; size?: "sm" | "md" }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full flex-wrap justify-center gap-1 rounded-md bg-surface-300 p-1">
      {options.map((o) => (
        <button
          key={o.value} type="button" role="radio" aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx("whitespace-nowrap rounded-xs font-semibold transition-colors duration-150 min-h-11 sm:min-h-0", size === "sm" ? "sm:h-8 px-3 text-xs" : "sm:h-9 px-4 text-sm",
            value === o.value ? "bg-surface-100 text-ink shadow-sm" : "text-ink-muted hover:text-ink")}
        >{o.label}</button>
      ))}
    </div>
  );
}

export function Card({ className, children, as: As = "section" }: { className?: string; children: ReactNode; as?: "section" | "div" | "article" }) {
  return <As className={cx("rounded-lg border border-border bg-surface-200 p-5 shadow-lift sm:p-6", className)}>{children}</As>;
}

export function Kpi({ label, value, sub, tone = "surface", valueClass }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "surface" | "success" | "info" | "warning" | "accent"; valueClass?: string }) {
  // Valor da folha: rótulo discreto, número grande em algarismos tabulares; o tom só colore o valor.
  const ink = { surface: "", success: "text-success", info: "", warning: "text-warning", accent: "text-brand" }[tone];
  return (
    <div className="min-w-0 rounded-lg border border-border bg-surface-200 px-5 pb-4 pt-4 shadow-lift transition-shadow duration-200 hover:shadow-hover">
      <p className="text-[13px] font-semibold text-ink-muted truncate">{label}</p>
      <p className={cx("mt-1 whitespace-nowrap text-lg leading-7 sm:text-2xl sm:leading-8 font-semibold tracking-[-0.02em] tabular-nums", ink, valueClass)}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-ink-muted">{sub}</p>}
    </div>
  );
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center gap-2 py-10 px-4">
      <p className="font-semibold">{title}</p>
      {body && <p className="text-sm text-ink-muted max-w-md">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx("animate-pulse rounded-md bg-surface-300", className)} />;
}

export function PageSkeleton({ label = "Carregando" }: { label?: string } = {}) {
  return (
    <div role="status" aria-label={label} className="space-y-4">
      <p className="text-sm font-semibold text-ink-muted">{label}…</p>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</div>
      <Skeleton className="h-64" />
    </div>
  );
}

// Trava de rolagem do body com contador: vários modais/drawer abertos juntos, e restaura o valor anterior (não "").
let scrollLocks = 0;
let scrollPrev = "";
export function lockBodyScroll() {
  if (scrollLocks++ === 0) { scrollPrev = document.body.style.overflow; document.body.style.overflow = "hidden"; }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--scrollLocks === 0) document.body.style.overflow = scrollPrev;
  };
}

// Pilha global de modais: só o do topo trata Esc/Tab; o resto da página fica inert enquanto houver modal.
type ModalEntry = { root: HTMLElement };
const modalStack: ModalEntry[] = [];
const inerted = new Set<HTMLElement>();
const SKIP_TAGS = /^(SCRIPT|STYLE|LINK|TEMPLATE|NEXT-ROUTE-ANNOUNCER)$/;
export const hasOpenModal = () => modalStack.length > 0;
function syncInert() {
  const top = modalStack[modalStack.length - 1]?.root;
  for (const el of Array.from(document.body.children) as HTMLElement[]) {
    if (SKIP_TAGS.test(el.tagName)) continue;
    const should = !!top && el !== top;
    if (should && !inerted.has(el) && !el.hasAttribute("inert")) { el.setAttribute("inert", ""); el.setAttribute("aria-hidden", "true"); inerted.add(el); }
    else if (!should && inerted.has(el)) { el.removeAttribute("inert"); el.removeAttribute("aria-hidden"); inerted.delete(el); }
  }
  if (!top) inerted.clear();
}

export function Modal({ open, onClose, title, subtitle, children, footer, wide }: { open: boolean; onClose: () => void; title: string; subtitle?: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const titleId = useId();
  const [mounted, setMounted] = useState(false); // createPortal só existe no cliente (SSR/hidratação não têm document)
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    if (!open || !mounted) return;
    const prev = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const entry: ModalEntry | null = rootRef.current ? { root: rootRef.current } : null;
    if (entry) { modalStack.push(entry); syncInert(); }
    const first = node?.querySelector<HTMLElement>("input, select, textarea, button:not([data-close])");
    (first ?? node)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (entry && modalStack[modalStack.length - 1] !== entry) return;
      if (e.key === "Escape") closeRef.current();
      if (e.key === "Tab" && node) {
        const f = Array.from(node.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])")).filter((x) => x !== node);
        if (!f.length) return;
        const a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    // Erro de campo novo (envio vazio): leva o foco ao primeiro campo com problema, sem fechar a janela.
    const obs = node ? new MutationObserver((muts) => {
      if (entry && modalStack[modalStack.length - 1] !== entry) return;
      const added = muts.flatMap((m) => Array.from(m.addedNodes)).filter((n): n is HTMLElement => n instanceof HTMLElement);
      const err = added.map((n) => (n.matches("[data-field-error]") ? n : n.querySelector<HTMLElement>("[data-field-error]"))).find(Boolean);
      if (!err) return;
      const target = document.getElementById(err.dataset.for ?? "");
      if (target && !(document.activeElement instanceof HTMLElement && target.parentElement?.contains(document.activeElement))) target.focus();
    }) : null;
    if (node) obs?.observe(node, { childList: true, subtree: true });
    // Foco não escapa da janela (ex.: clique fora ou Tab vindo do navegador).
    const onFocusIn = (e: FocusEvent) => {
      if (entry && modalStack[modalStack.length - 1] !== entry) return;
      if (node && e.target instanceof Node && !node.contains(e.target)) (node.querySelector<HTMLElement>("input, select, textarea, button:not([data-close])") ?? node).focus();
    };
    document.addEventListener("focusin", onFocusIn);
    const unlock = lockBodyScroll();
    return () => {
      obs?.disconnect();
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("keydown", onKey);
      unlock();
      if (entry) { modalStack.splice(modalStack.indexOf(entry), 1); syncInert(); }
      prev?.focus();
    };
  }, [open, mounted]);
  if (!open || !mounted) return null;
  // Portal no body: o modal nunca fica preso a um ancestral com transform/animação (causava caixa deslocada e cortada).
  return createPortal(
    <div ref={rootRef} data-modal-root className="fixed inset-0 z-50 flex items-end sm:items-center justify-center so-fade bg-brand-ink/50 backdrop-blur-sm p-0 sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        className={cx("so-pop outline-none w-full max-h-[92dvh] flex flex-col rounded-t-lg sm:rounded-lg border border-border bg-surface-200 shadow-md", wide ? "sm:max-w-2xl" : "sm:max-w-lg")}>
        <header className="flex items-start justify-between gap-4 pl-5 pr-3 pt-3.5 pb-3 border-b border-border">
          <div>
            <h2 id={titleId} className="pt-1.5 text-lg font-semibold tracking-[-0.015em]">{title}</h2>
            {subtitle && <p className="text-xs text-ink-muted mt-0.5">{subtitle}</p>}
          </div>
          <button data-close type="button" onClick={onClose} aria-label="Fechar" className="grid size-11 shrink-0 place-items-center rounded-md text-ink-muted transition-colors duration-150 hover:bg-surface-300"><X aria-hidden className="size-5" /></button>
        </header>
        <div className="overflow-y-auto px-5 py-4 flex-1">{children}</div>
        {footer && <footer className="flex items-center justify-between gap-3 border-t border-border px-5 py-3">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export function Avatar({ name }: { name: string }) {
  const parts = name.trim().split(/\s+/);
  const ini = ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
  return <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand">{ini}</span>;
}

export function ErrorNote({ message }: { message?: string | null }) {
  if (!message) return null;
  return <p role="alert" className="flex items-start gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm font-semibold text-danger"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{message}</p>;
}

/** Número de série do bloco: "Nº 000123", em algarismos tabulares. */
export function Serial({ n, className }: { n: number | string; className?: string }) {
  const digits = typeof n === "number" ? String(n).padStart(6, "0") : n;
  return <span className={cx("text-[11px] font-semibold tracking-[0.08em] text-ink-muted tabular-nums whitespace-nowrap", className)}>Nº {digits}</span>;
}

/** Título de folha: cabeçalho de seção com ação opcional à direita. */
export function SheetTitle({ id, children, aside, action }: { id?: string; children: ReactNode; aside?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h3 id={id} className="text-[17px] leading-6 font-semibold tracking-[-0.01em]">{children}</h3>
      {aside && <span className="text-xs text-ink-muted">{aside}</span>}
      {action && <span className="ml-auto text-sm font-semibold text-brand">{action}</span>}
    </div>
  );
}
