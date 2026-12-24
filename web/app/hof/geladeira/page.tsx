import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TOXIN_TOOLS } from "@/lib/flags";
import { HofGeladeira } from "@/components/hof-geladeira";

export const metadata: Metadata = { title: "Controle da geladeira" };

export default function Page() {
  if (!TOXIN_TOOLS) notFound();
  return <HofGeladeira />;
}
