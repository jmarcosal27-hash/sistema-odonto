import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TOXIN_TOOLS } from "@/lib/flags";
import { HofOrientacoes } from "@/components/hof-orientacoes";

export const metadata: Metadata = { title: "Orientações e retorno" };

export default function Page() {
  if (!TOXIN_TOOLS) notFound();
  return <HofOrientacoes />;
}
