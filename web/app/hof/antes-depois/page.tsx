import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TOXIN_TOOLS } from "@/lib/flags";
import { HofAntesDepois } from "@/components/hof-antes-depois";

export const metadata: Metadata = { title: "Antes e depois" };

export default function Page() {
  if (!TOXIN_TOOLS) notFound();
  return <HofAntesDepois />;
}
