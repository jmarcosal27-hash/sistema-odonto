import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TOXIN_TOOLS } from "@/lib/flags";
import { HofMapa } from "@/components/hof-map";

export const metadata: Metadata = { title: "Mapa de aplicação" };

export default function Page() {
  if (!TOXIN_TOOLS) notFound();
  return <HofMapa />;
}
