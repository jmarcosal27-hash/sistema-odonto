import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Calculator, CalendarCheck, ClipboardList, Droplets, FlaskConical, Images, MapPin, Refrigerator, Tags, TriangleAlert } from "lucide-react";
import { TOXIN_TOOLS } from "@/lib/flags";

export const metadata: Metadata = { title: "HOF" };

// Só entra aqui o que já funciona.
const TOOLS = [
  { href: "/hof/orientacoes", label: "Orientações e retorno", hint: "Cuidados, retorno e lembrete", Icon: CalendarCheck },
  { href: "/hof/frasco", label: "Frasco aberto", hint: "Validade depois de reconstituir", Icon: Droplets },
  { href: "/hof/geladeira", label: "Geladeira", hint: "Registro de temperatura", Icon: Refrigerator },
  { href: "/tabela", label: "Procedimentos e preços", hint: "Tabela de preços da clínica", Icon: Tags },
  { href: "/hof/antes-depois", label: "Antes e depois", hint: "Montagem de duas fotos", Icon: Images },
  { href: "/hof/intercorrencias", label: "Intercorrências", hint: "Guia rápido e emergência", Icon: TriangleAlert },
  { href: "/hof/mapa", label: "Mapa de aplicação", hint: "Pontos e doses na foto", Icon: MapPin },
  { href: "/hof/anamnese", label: "Anamnese", hint: "Ficha HOF com assinatura", Icon: ClipboardList },
  { href: "/hof/calculadora", label: "Calculadora", hint: "Reconstituição e risquinhos", Icon: Calculator },
  { href: "/hof/preparo", label: "Preparo do frasco", hint: "Volume de soro e passo a passo", Icon: FlaskConical },
];

export default function Page() {
  if (!TOXIN_TOOLS) notFound();
  return (
    <ul className="mx-auto grid max-w-3xl gap-3 sm:grid-cols-2">
      {TOOLS.map(({ href, label, hint, Icon }) => (
        <li key={href}>
          <Link href={href} className="flex min-h-20 items-center gap-3 rounded-lg border border-border bg-surface-100 p-4 hover:bg-surface-300">
            <span className="grid size-11 shrink-0 place-items-center rounded-md bg-brand-soft text-brand"><Icon aria-hidden className="size-5" /></span>
            <span><span className="block font-semibold">{label}</span><span className="block text-sm text-ink-muted">{hint}</span></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
